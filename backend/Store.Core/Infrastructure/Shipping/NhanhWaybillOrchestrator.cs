using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Persistence;

namespace Store.Core.Infrastructure.Shipping;

public sealed record CreateWaybillOptionsInput(
    int? CarrierId,
    string CarrierName,
    int? CarrierServiceId,
    string? CarrierServiceName,
    int? WeightGrams,
    int? LengthCm,
    int? WidthCm,
    int? HeightCm,
    ReconciliationSource? ReconciliationSource,
    string? IdempotencyKey,
    string? Note);

public sealed record WaybillCreationOutcome(
    Order Order,
    Shipment Shipment,
    bool IsIdempotentReplay,
    bool RecoveredFromNhanhLookup,
    bool IsSimulated);

public interface INhanhWaybillOrchestrator
{
    Task<WaybillCreationOutcome> CreateOrRecoverWaybillAsync(
        Guid orderId,
        CreateWaybillOptionsInput input,
        string actorSource,
        CancellationToken cancellationToken = default);
}

public sealed class NhanhWaybillOrchestrator : INhanhWaybillOrchestrator
{
    private readonly StoreDbContext _dbContext;
    private readonly INhanhVnClient _nhanhClient;
    private readonly IOptionsMonitor<NhanhVnOptions> _nhanhOptions;

    public NhanhWaybillOrchestrator(
        StoreDbContext dbContext,
        INhanhVnClient nhanhClient,
        IOptionsMonitor<NhanhVnOptions> nhanhOptions)
    {
        _dbContext = dbContext;
        _nhanhClient = nhanhClient;
        _nhanhOptions = nhanhOptions;
    }

    public async Task<WaybillCreationOutcome> CreateOrRecoverWaybillAsync(
        Guid orderId,
        CreateWaybillOptionsInput input,
        string actorSource,
        CancellationToken cancellationToken = default)
    {
        var carrierName = (input.CarrierName ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(carrierName) || carrierName.Length > 120)
        {
            throw new DomainException(
                errorCode: "INVALID_CARRIER_NAME",
                title: "Đơn vị vận chuyển không hợp lệ",
                detail: "Vui lòng chọn hãng vận chuyển hợp lệ (GHN, GHTK, J&T Express...).",
                statusCode: 400);
        }

        var order = await _dbContext.Orders
            .AsSplitQuery()
            .Include(o => o.Items)
            .Include(o => o.StatusHistory)
            .Include(o => o.Shipments)
            .FirstOrDefaultAsync(o => o.Id == orderId, cancellationToken);

        if (order is null)
        {
            throw new DomainException(
                errorCode: "ORDER_NOT_FOUND",
                title: "Không tìm thấy đơn hàng",
                detail: $"Không tìm thấy đơn hàng với mã '{orderId}'.",
                statusCode: 404);
        }

        var (outcome, newShipment, newHistories) = await ResolveAndApplyWaybillAsync(
            order,
            input,
            actorSource,
            cancellationToken);

        if (newShipment is not null)
        {
            _dbContext.Shipments.Add(newShipment);
        }

        foreach (var h in newHistories)
        {
            _dbContext.OrderStatusHistories.Add(h);
        }

        if (!outcome.IsIdempotentReplay)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        return outcome;
    }

    public async Task<(WaybillCreationOutcome Outcome, Shipment? AddedShipment, IReadOnlyList<OrderStatusHistory> AddedHistories)>
        ResolveAndApplyWaybillAsync(
            Order order,
            CreateWaybillOptionsInput input,
            string actorSource,
            CancellationToken cancellationToken = default)
    {
        var carrierName = (input.CarrierName ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(carrierName) || carrierName.Length > 120)
        {
            throw new DomainException(
                errorCode: "INVALID_CARRIER_NAME",
                title: "Đơn vị vận chuyển không hợp lệ",
                detail: "Vui lòng chọn hãng vận chuyển hợp lệ (GHN, GHTK, J&T Express...).",
                statusCode: 400);
        }

        // 1. Idempotency & single-active-waybill-per-parcel guarantee:
        // If an active waybill already exists for this order, return it immediately without creating a duplicate.
        var existingActive = order.Shipments
            .OrderByDescending(s => s.CreatedAtUtc)
            .FirstOrDefault(s => s.IsActive && s.DeliveryStatus != ShipmentDeliveryStatus.Cancelled);

        if (existingActive is not null)
        {
            return (
                new WaybillCreationOutcome(
                    Order: order,
                    Shipment: existingActive,
                    IsIdempotentReplay: true,
                    RecoveredFromNhanhLookup: false,
                    IsSimulated: false),
                null,
                Array.Empty<OrderStatusHistory>());
        }

        // 2. Enforce VietQR paid / COD confirmed & compute exact COD amount to send (0đ for paid VietQR, remaining due for COD).
        var codAmountVnd = ShippingAndPaymentFlowRules.ComputeCodAmountToSend(order);

        // 3. Require confirmed parcel weight & dimensions (use request values or previously confirmed order measurements).
        var weightGrams = input.WeightGrams ?? order.PackageWeightGrams ?? 0;
        var lengthCm = input.LengthCm ?? order.PackageLengthCm ?? 0;
        var widthCm = input.WidthCm ?? order.PackageWidthCm ?? 0;
        var heightCm = input.HeightCm ?? order.PackageHeightCm ?? 0;

        if (weightGrams <= 0 || lengthCm <= 0 || widthCm <= 0 || heightCm <= 0)
        {
            throw new DomainException(
                errorCode: "PACKAGE_MEASUREMENTS_REQUIRED",
                title: "Chưa xác nhận cân nặng và kích thước kiện hàng",
                detail: "Kho cần đóng gói và xác nhận cân nặng (g) cùng kích thước Dài × Rộng × Cao (cm) trước khi tạo mã vận đơn.",
                statusCode: 400);
        }

        ShippingAndPaymentFlowRules.ValidatePackageMeasurements(weightGrams, lengthCm, widthCm, heightCm);

        var utcNow = DateTimeOffset.UtcNow;
        order.PackageWeightGrams = weightGrams;
        order.PackageLengthCm = lengthCm;
        order.PackageWidthCm = widthCm;
        order.PackageHeightCm = heightCm;
        order.PackageConfirmedAtUtc ??= utcNow;

        var externalOrderId = ShippingAndPaymentFlowRules.BuildExternalOrderId(order.PublicOrderCode);

        // 4. Lost-response recovery ("Yêu cầu gửi lặp hoặc mất phản hồi: Tra cứu mã đơn, mỗi kiện có một mã hiệu lực"):
        // Always look up the external order ID on Nhanh.vn before creating a new waybill.
        var recovered = await _nhanhClient.FindOrderByExternalIdAsync(externalOrderId, cancellationToken);
        NhanhWaybillResult waybillResult;
        var recoveredFromLookup = false;

        if (recovered is not null)
        {
            waybillResult = recovered;
            recoveredFromLookup = true;
        }
        else
        {
            var command = new NhanhCreateWaybillCommand(
                ExternalOrderId: externalOrderId,
                PublicOrderCode: order.PublicOrderCode,
                RecipientName: order.RecipientName,
                RecipientPhone: order.RecipientPhone,
                ProvinceName: order.ProvinceName,
                DistrictName: order.DistrictName,
                WardName: order.WardName,
                StreetAddress: order.StreetAddress,
                CarrierId: input.CarrierId,
                CarrierName: carrierName,
                CarrierServiceId: input.CarrierServiceId,
                CarrierServiceName: input.CarrierServiceName,
                WeightGrams: weightGrams,
                LengthCm: lengthCm,
                WidthCm: widthCm,
                HeightCm: heightCm,
                CodAmountVnd: codAmountVnd,
                OrderTotalVnd: order.TotalVnd,
                CustomerNote: input.Note ?? order.Note,
                Items: order.Items.Select(i => new NhanhOrderItemPayload(
                    Sku: i.ProductSku,
                    Name: i.ProductNameSnapshot,
                    Quantity: i.Quantity,
                    PriceVnd: i.UnitPriceVnd)).ToList());

            waybillResult = await _nhanhClient.CreateWaybillAsync(command, cancellationToken);
        }

        var reconciliationSource = ResolveReconciliationSource(codAmountVnd, input.ReconciliationSource);
        var codReconciliationStatus = codAmountVnd > 0
            ? CodReconciliationStatus.PendingCollection
            : CodReconciliationStatus.NotApplicable;

        // Deactivate any previous cancelled/inactive shipments just to be defensive.
        foreach (var old in order.Shipments.Where(s => s.IsActive))
        {
            old.IsActive = false;
            old.UpdatedAtUtc = utcNow;
        }

        var shipment = new Shipment
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            CarrierId = waybillResult.CarrierId ?? input.CarrierId,
            CarrierName = string.IsNullOrWhiteSpace(waybillResult.CarrierName) ? carrierName : waybillResult.CarrierName,
            CarrierServiceId = input.CarrierServiceId,
            CarrierServiceName = waybillResult.CarrierServiceName ?? input.CarrierServiceName,
            TrackingNumber = waybillResult.CarrierCode,
            NhanhOrderId = waybillResult.NhanhOrderId,
            ExternalOrderId = externalOrderId,
            IdempotencyKey = string.IsNullOrWhiteSpace(input.IdempotencyKey) ? externalOrderId : input.IdempotencyKey.Trim(),
            IsActive = true,
            WeightGrams = weightGrams,
            LengthCm = lengthCm,
            WidthCm = widthCm,
            HeightCm = heightCm,
            CodAmountVnd = codAmountVnd,
            DeliveryStatus = ShipmentDeliveryStatus.WaybillCreated,
            CarrierStatusCode = waybillResult.RawStatusCode ?? "WaybillCreated",
            CarrierStatusLabel = "Đã tạo vận đơn",
            CarrierUpdatedAtUtc = utcNow,
            CarrierShippingFeeVnd = waybillResult.ShippingFeeVnd,
            CodReconciliationStatus = codReconciliationStatus,
            ReconciliationSource = reconciliationSource,
            LabelPrintUrl = waybillResult.LabelPrintUrl,
            CreatedAtUtc = utcNow,
            UpdatedAtUtc = utcNow
        };

        order.Shipments.Add(shipment);

        var addedHistories = new List<OrderStatusHistory>();

        // Move order into HandedToCarrier (waybill created & ready for carrier pickup) cleanly.
        if (order.OperationalStatus == OrderOperationalStatus.Confirmed)
        {
            var packingEntry = new OrderStatusHistory
            {
                Id = Guid.NewGuid(),
                OrderId = order.Id,
                Status = OrderOperationalStatus.Packing,
                RecordedAtUtc = utcNow,
                UpdatedBySource = actorSource,
                Note = $"Kho xác nhận kiện {weightGrams:N0}g ({lengthCm}×{widthCm}×{heightCm} cm) sẵn sàng gửi."
            };
            order.StatusHistory.Add(packingEntry);
            addedHistories.Add(packingEntry);
        }

        if (order.OperationalStatus is OrderOperationalStatus.Confirmed or OrderOperationalStatus.Packing)
        {
            order.OperationalStatus = OrderOperationalStatus.HandedToCarrier;
        }

        var recoveryTag = recoveredFromLookup ? " (khôi phục từ tra cứu Nhanh.vn)" : string.Empty;
        var waybillNote = $"Đã tạo vận đơn {shipment.CarrierName} · Mã {shipment.TrackingNumber}{recoveryTag} · Thu hộ COD: {codAmountVnd:N0} ₫ · Kiện {weightGrams:N0}g ({lengthCm}×{widthCm}×{heightCm} cm).";

        var historyEntry = new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = order.OperationalStatus,
            RecordedAtUtc = utcNow,
            UpdatedBySource = actorSource,
            Note = waybillNote.Length <= 500 ? waybillNote : waybillNote[..500]
        };

        order.StatusHistory.Add(historyEntry);
        addedHistories.Add(historyEntry);
        order.UpdatedAtUtc = utcNow;

        return (
            new WaybillCreationOutcome(
                Order: order,
                Shipment: shipment,
                IsIdempotentReplay: false,
                RecoveredFromNhanhLookup: recoveredFromLookup,
                IsSimulated: waybillResult.IsSimulated),
            shipment,
            addedHistories);
    }

    private ReconciliationSource ResolveReconciliationSource(
        long codAmountVnd,
        ReconciliationSource? requested)
    {
        if (codAmountVnd <= 0)
        {
            return ReconciliationSource.None;
        }

        if (requested.HasValue && requested.Value != ReconciliationSource.None)
        {
            return requested.Value;
        }

        return string.Equals(
            _nhanhOptions.CurrentValue.DefaultReconciliationSource,
            nameof(ReconciliationSource.DirectCarrier),
            StringComparison.OrdinalIgnoreCase)
            ? ReconciliationSource.DirectCarrier
            : ReconciliationSource.NhanhVn;
    }
}
