using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Store.Admin.Api.Features.Admin;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Payments;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Shipping;

namespace Store.Api.Tests.Domain;

/// <summary>
/// Handover verification suite covering all required scenarios in "Tâm An × Nhanh.vn — Luồng tạo vận đơn VietQR và COD":
/// 1. VietQR chờ xác nhận: giữ Chờ thanh toán đến khi xác nhận đủ, COD gửi hãng = 0đ.
/// 2. Yêu cầu gửi lặp hoặc mất phản hồi: tra cứu mã đơn, mỗi kiện có một mã hiệu lực.
/// 3. COD giao xong, tiền chưa về: đã thu COD, vẫn chờ đối soát cho đến khi khớp sao kê.
/// 4. COD giao thất bại: theo dõi trạng thái hoàn hàng và phí phát sinh.
/// </summary>
public sealed class VietQrCodNhanhFlowTests
{
    [Fact]
    public void VietQr_PartialPayOsPayment_KeepsPendingPaymentAndBlocksWaybill()
    {
        var order = CreateSampleOrder(PaymentMethod.VietQr, totalVnd: 295_400);
        var now = DateTimeOffset.UtcNow;

        // Partial payment (100,000 / 295,400) must NOT mark order as Paid.
        var partialOutcome = ShippingAndPaymentFlowRules.ApplyVerifiedPayOsPayment(
            order,
            receivedAmountVnd: 100_000,
            transactionReference: "PAYOS-TX-01",
            utcNow: now);

        Assert.False(partialOutcome.IsPaidInFull);
        Assert.Equal(PaymentStatus.PendingTransferConfirmation, order.PaymentStatus);
        Assert.Equal(100_000, order.PaidAmountVnd);
        Assert.Equal(OrderOperationalStatus.New, order.OperationalStatus);

        var ex = Assert.Throws<DomainException>(() => ShippingAndPaymentFlowRules.ComputeCodAmountToSend(order));
        Assert.Equal("VIETQR_PAYMENT_NOT_CONFIRMED", ex.ErrorCode);

        // Remaining payment completes total -> Paid + auto-confirmed + COD to carrier = 0đ.
        var finalOutcome = ShippingAndPaymentFlowRules.ApplyVerifiedPayOsPayment(
            order,
            receivedAmountVnd: 195_400,
            transactionReference: "PAYOS-TX-02",
            utcNow: now.AddMinutes(2));

        Assert.True(finalOutcome.IsPaidInFull);
        Assert.True(finalOutcome.AutoConfirmedOrder);
        Assert.Equal(PaymentStatus.Paid, order.PaymentStatus);
        Assert.Equal(295_400, order.PaidAmountVnd);
        Assert.Equal(OrderOperationalStatus.Confirmed, order.OperationalStatus);
        Assert.Equal(0L, ShippingAndPaymentFlowRules.ComputeCodAmountToSend(order));
    }

    [Fact]
    public void PayOs_WebhookSignatureVerification_AcceptsValidAndRejectsTampered()
    {
        const string checksumKey = "test_payos_checksum_key_2026";
        var options = new StaticOptionsMonitor<PayOsOptions>(new PayOsOptions
        {
            Enabled = true,
            ClientId = "cid",
            ApiKey = "akey",
            ChecksumKey = checksumKey
        });
        var service = new PayOsService(new DummyHttpClientFactory(), options, NullLogger<PayOsService>.Instance);

        var data = new PayOsWebhookData(
            OrderCode: 173426123400001,
            Amount: 295_400,
            Description: "TA-20261215-ABCD",
            AccountNumber: "19038889999",
            Reference: "FT26349000123",
            TransactionDateTime: "2026-12-15 14:20:00",
            Currency: "VND",
            PaymentLinkId: "plink_001",
            Code: "00",
            Desc: "success",
            CounterAccountBankId: null,
            CounterAccountBankName: null,
            CounterAccountName: null,
            CounterAccountNumber: null,
            VirtualAccountName: null,
            VirtualAccountNumber: null);

        var validSig = PayOsService.ComputeWebhookDataSignature(data, checksumKey);
        Assert.True(service.VerifyWebhookSignature(new PayOsWebhookPayload("00", "success", true, data, validSig)));

        // Tamper amount without recomputing signature -> must fail
        var tamperedData = data with { Amount = 999_999 };
        Assert.False(service.VerifyWebhookSignature(new PayOsWebhookPayload("00", "success", true, tamperedData, validSig)));
        Assert.False(service.VerifyWebhookSignature(new PayOsWebhookPayload("00", "success", true, data, "invalid_hex")));
    }

    [Fact]
    public async Task WaybillCreation_DuplicateRequestAndLostResponse_GuaranteesSingleActiveCarrierCode()
    {
        // Case A: Lost response recovery — Nhanh.vn already created the waybill on an earlier call
        // whose response never reached Website Tâm An. Retry MUST look up by externalOrderId first
        // and recover the existing carrierCode without creating a second waybill.
        var order = CreateSampleOrder(PaymentMethod.Cod, totalVnd: 299_000);
        order.OperationalStatus = OrderOperationalStatus.Packing;
        order.PackageWeightGrams = 950;
        order.PackageLengthCm = 32;
        order.PackageWidthCm = 24;
        order.PackageHeightCm = 14;

        var fakeNhanh = new StubNhanhVnClient
        {
            PreExistingOnNhanh = new NhanhWaybillResult(
                NhanhOrderId: "NH-RECOVERED-77",
                CarrierCode: "GHN88294012VN",
                CarrierName: "Giao Hàng Nhanh (GHN)",
                CarrierId: 2,
                CarrierServiceName: "Chuẩn",
                ShippingFeeVnd: 28_000,
                RawStatusCode: "WaybillCreated",
                LabelPrintUrl: null,
                IsSimulated: false)
        };

        var orchestrator = CreateOrchestrator(fakeNhanh);
        var input = new CreateWaybillOptionsInput(
            CarrierId: 2,
            CarrierName: "Giao Hàng Nhanh (GHN)",
            CarrierServiceId: null,
            CarrierServiceName: "Chuẩn",
            WeightGrams: null,
            LengthCm: null,
            WidthCm: null,
            HeightCm: null,
            ReconciliationSource: ReconciliationSource.NhanhVn,
            IdempotencyKey: null,
            Note: null);

        var (firstOutcome, _, _) = await orchestrator.ResolveAndApplyWaybillAsync(order, input, "admin:kho");

        Assert.False(firstOutcome.IsIdempotentReplay);
        Assert.True(firstOutcome.RecoveredFromNhanhLookup);
        Assert.Equal(1, fakeNhanh.FindCallCount);
        Assert.Equal(0, fakeNhanh.CreateCallCount);
        Assert.Equal("GHN88294012VN", firstOutcome.Shipment.TrackingNumber);
        Assert.Equal(299_000L, firstOutcome.Shipment.CodAmountVnd);
        Assert.Single(order.Shipments, s => s.IsActive);

        // Case B: Duplicate request after active waybill is saved -> immediate idempotent replay, no Nhanh calls.
        var (secondOutcome, addedOnReplay, _) = await orchestrator.ResolveAndApplyWaybillAsync(order, input, "admin:kho");

        Assert.True(secondOutcome.IsIdempotentReplay);
        Assert.Null(addedOnReplay);
        Assert.Equal("GHN88294012VN", secondOutcome.Shipment.TrackingNumber);
        Assert.Equal(1, fakeNhanh.FindCallCount);
        Assert.Equal(0, fakeNhanh.CreateCallCount);
        Assert.Single(order.Shipments, s => s.IsActive);
    }

    [Fact]
    public async Task WaybillCreation_VietQrPaidOrder_SendsZeroCodAmountToNhanh()
    {
        var order = CreateSampleOrder(PaymentMethod.VietQr, totalVnd: 295_400);
        order.PaymentStatus = PaymentStatus.Paid;
        order.PaidAmountVnd = 295_400;
        order.OperationalStatus = OrderOperationalStatus.Packing;

        var fakeNhanh = new StubNhanhVnClient();
        var orchestrator = CreateOrchestrator(fakeNhanh);

        var input = new CreateWaybillOptionsInput(
            CarrierId: 5,
            CarrierName: "Giao Hàng Tiết Kiệm (GHTK)",
            CarrierServiceId: null,
            CarrierServiceName: null,
            WeightGrams: 700,
            LengthCm: 28,
            WidthCm: 20,
            HeightCm: 10,
            ReconciliationSource: null,
            IdempotencyKey: null,
            Note: null);

        var (outcome, _, _) = await orchestrator.ResolveAndApplyWaybillAsync(order, input, "admin:kho");

        Assert.Equal(1, fakeNhanh.CreateCallCount);
        Assert.NotNull(fakeNhanh.LastCreateCommand);
        Assert.Equal(0L, fakeNhanh.LastCreateCommand!.CodAmountVnd);
        Assert.Equal(0L, outcome.Shipment.CodAmountVnd);
        Assert.Equal(CodReconciliationStatus.NotApplicable, outcome.Shipment.CodReconciliationStatus);
        Assert.Equal(OrderOperationalStatus.HandedToCarrier, order.OperationalStatus);
    }

    [Fact]
    public void CodDelivered_BeforeBankSettlement_RemainsCollectedPendingReconciliationUntilBankStatement()
    {
        var order = CreateSampleOrder(PaymentMethod.Cod, totalVnd: 299_000);
        order.OperationalStatus = OrderOperationalStatus.HandedToCarrier;

        var shipment = new Shipment
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            CarrierName = "Giao Hàng Nhanh (GHN)",
            TrackingNumber = "GHN11223344VN",
            IsActive = true,
            CodAmountVnd = 299_000,
            DeliveryStatus = ShipmentDeliveryStatus.OutForDelivery,
            CodReconciliationStatus = CodReconciliationStatus.PendingCollection,
            ReconciliationSource = ReconciliationSource.NhanhVn,
            Order = order
        };
        order.Shipments.Add(shipment);

        var deliveredAt = DateTimeOffset.UtcNow;

        // 1. Nhanh.vn webhook reports carrier delivered & collected COD -> money NOT in bank yet!
        ShipmentLifecycleUpdater.ApplyNhanhWebhook(
            order,
            shipment,
            new NhanhWebhookEventInput(
                NhanhOrderId: "NH1001",
                ExternalOrderId: "TA-20261215-TEST-P1",
                CarrierCode: "GHN11223344VN",
                StatusCode: "Success",
                StatusDescription: "Giao hàng thành công",
                CodCollectedAmountVnd: 299_000,
                CarrierShippingFeeVnd: 28_000,
                CarrierCodFeeVnd: 3_000,
                ReturnFeeVnd: null,
                EventTimeUtc: deliveredAt),
            deliveredAt);

        Assert.Equal(OrderOperationalStatus.Completed, order.OperationalStatus);
        Assert.Equal(ShipmentDeliveryStatus.Delivered, shipment.DeliveryStatus);
        Assert.Equal(299_000L, shipment.CodCollectedAmountVnd);
        Assert.Equal(CodReconciliationStatus.PendingReconciliation, shipment.CodReconciliationStatus);
        Assert.Equal(PaymentStatus.CodCollectedPendingReconciliation, order.PaymentStatus);
        Assert.Equal(0L, order.PaidAmountVnd);

        // Verify daily revenue calculator keeps this order in UnpaidRevenueVnd (waiting reconciliation)
        var dailyOps = AdminDailyOperationsCalculator.BuildDailyOperations(
            dateLabel: "2026-12-15",
            fromUtc: deliveredAt.AddHours(-1),
            toUtc: deliveredAt.AddHours(1),
            todayOrders: [order],
            allProducts: [],
            soldLast7DaysBySku: new Dictionary<string, int>());
        Assert.Equal(0L, dailyOps.Revenue.PaidRevenueVnd);
        Assert.Equal(299_000L, dailyOps.Revenue.UnpaidRevenueVnd);

        // 2. Trying to settle without bank statement reference MUST fail.
        var missingRefEx = Assert.Throws<DomainException>(() =>
            ShipmentLifecycleUpdater.ApplyCodReconciliationUpdate(
                order,
                shipment,
                new CodReconciliationUpdateInput(
                    NextStage: CodReconciliationStatus.Settled,
                    CodCollectedAmountVnd: 299_000,
                    CarrierShippingFeeVnd: 28_000,
                    CarrierCodFeeVnd: 3_000,
                    ReturnFeeVnd: 0,
                    ReconciliationSource: ReconciliationSource.NhanhVn,
                    BankStatementReference: null,
                    Note: null),
                "admin:ketoan",
                deliveredAt.AddDays(1)));
        Assert.Equal("BANK_STATEMENT_REFERENCE_REQUIRED", missingRefEx.ErrorCode);

        // 3. Bank statement matches -> Settled & Order becomes Paid!
        ShipmentLifecycleUpdater.ApplyCodReconciliationUpdate(
            order,
            shipment,
            new CodReconciliationUpdateInput(
                NextStage: CodReconciliationStatus.Settled,
                CodCollectedAmountVnd: 299_000,
                CarrierShippingFeeVnd: 28_000,
                CarrierCodFeeVnd: 3_000,
                ReturnFeeVnd: 0,
                ReconciliationSource: ReconciliationSource.NhanhVn,
                BankStatementReference: "VCB-SK-20261216-8891",
                Note: "Khớp sao kê tài khoản công ty"),
            "admin:ketoan",
            deliveredAt.AddDays(1));

        Assert.Equal(CodReconciliationStatus.Settled, shipment.CodReconciliationStatus);
        Assert.Equal(PaymentStatus.Paid, order.PaymentStatus);
        Assert.Equal(299_000L, order.PaidAmountVnd);
        Assert.Equal(268_000L, ShippingAndPaymentFlowRules.ComputeNetCodReceivableVnd(shipment));
        Assert.Equal("VCB-SK-20261216-8891", shipment.BankStatementReference);
    }

    [Fact]
    public void CodDeliveryFailed_ReturnedWebhook_TracksReturnStatusAndReturnFeeWithoutMarkingPaid()
    {
        var order = CreateSampleOrder(PaymentMethod.Cod, totalVnd: 299_000);
        order.OperationalStatus = OrderOperationalStatus.HandedToCarrier;

        var shipment = new Shipment
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            CarrierName = "J&T Express",
            TrackingNumber = "JT99887766VN",
            IsActive = true,
            CodAmountVnd = 299_000,
            DeliveryStatus = ShipmentDeliveryStatus.OutForDelivery,
            CodReconciliationStatus = CodReconciliationStatus.PendingCollection,
            ReconciliationSource = ReconciliationSource.DirectCarrier,
            Order = order
        };
        order.Shipments.Add(shipment);

        var now = DateTimeOffset.UtcNow;
        ShipmentLifecycleUpdater.ApplyNhanhWebhook(
            order,
            shipment,
            new NhanhWebhookEventInput(
                NhanhOrderId: "NH2002",
                ExternalOrderId: "TA-20261215-TEST-P1",
                CarrierCode: "JT99887766VN",
                StatusCode: "Returned",
                StatusDescription: "Khách từ chối nhận, đã hoàn hàng về kho",
                CodCollectedAmountVnd: 0,
                CarrierShippingFeeVnd: 30_000,
                CarrierCodFeeVnd: 0,
                ReturnFeeVnd: 15_000,
                EventTimeUtc: now),
            now);

        Assert.Equal(OrderOperationalStatus.Returned, order.OperationalStatus);
        Assert.Equal(ShipmentDeliveryStatus.Returned, shipment.DeliveryStatus);
        Assert.Equal(CodReconciliationStatus.ReturnIncurred, shipment.CodReconciliationStatus);
        Assert.Equal(PaymentStatus.PendingCod, order.PaymentStatus);
        Assert.Equal(15_000L, shipment.ReturnFeeVnd);
        Assert.Equal(0L, shipment.CodCollectedAmountVnd);
    }

    private static Order CreateSampleOrder(PaymentMethod paymentMethod, long totalVnd) =>
        new()
        {
            Id = Guid.NewGuid(),
            PublicOrderCode = "TA-20261215-TEST",
            IdempotencyKey = Guid.NewGuid().ToString("N"),
            RequestHash = "hash",
            RecipientName = "Nguyễn Minh Anh",
            RecipientPhone = "0912345678",
            ProvinceCode = "01",
            ProvinceName = "Thành phố Hà Nội",
            DistrictCode = "005",
            DistrictName = "Quận Cầu Giấy",
            WardCode = "00166",
            WardName = "Phường Dịch Vọng Hậu",
            StreetAddress = "Số 28 ngõ 85 Xuân Thủy",
            PaymentMethod = paymentMethod,
            SubtotalVnd = totalVnd - 30_000,
            ShippingFeeVnd = 30_000,
            TotalVnd = totalVnd,
            OperationalStatus = OrderOperationalStatus.New,
            PaymentStatus = OrderStatusTransitions.GetInitialPaymentStatus(paymentMethod),
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };

    private static NhanhWaybillOrchestrator CreateOrchestrator(INhanhVnClient client)
    {
        var dbOptions = new DbContextOptionsBuilder<StoreDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=5432;Database=unused_unit_test;Username=u;Password=p")
            .Options;
        var dbContext = new StoreDbContext(dbOptions);
        var nhanhOptions = new StaticOptionsMonitor<NhanhVnOptions>(new NhanhVnOptions());
        return new NhanhWaybillOrchestrator(dbContext, client, nhanhOptions);
    }

    private sealed class StubNhanhVnClient : INhanhVnClient
    {
        public NhanhWaybillResult? PreExistingOnNhanh { get; set; }
        public int FindCallCount { get; private set; }
        public int CreateCallCount { get; private set; }
        public NhanhCreateWaybillCommand? LastCreateCommand { get; private set; }

        public Task<NhanhWaybillResult?> FindOrderByExternalIdAsync(string externalOrderId, CancellationToken cancellationToken = default)
        {
            FindCallCount += 1;
            return Task.FromResult(PreExistingOnNhanh);
        }

        public Task<NhanhWaybillResult> CreateWaybillAsync(NhanhCreateWaybillCommand command, CancellationToken cancellationToken = default)
        {
            CreateCallCount += 1;
            LastCreateCommand = command;
            return Task.FromResult(new NhanhWaybillResult(
                NhanhOrderId: "NH-CREATED-01",
                CarrierCode: "GHTK55667788VN",
                CarrierName: command.CarrierName,
                CarrierId: command.CarrierId,
                CarrierServiceName: command.CarrierServiceName,
                ShippingFeeVnd: 26_000,
                RawStatusCode: "WaybillCreated",
                LabelPrintUrl: null,
                IsSimulated: false));
        }

        public bool VerifyWebhookToken(string? providedToken) => true;
    }

    private sealed class StaticOptionsMonitor<T>(T currentValue) : IOptionsMonitor<T>
    {
        public T CurrentValue => currentValue;
        public T Get(string? name) => currentValue;
        public IDisposable? OnChange(Action<T, string?> listener) => null;
    }

    private sealed class DummyHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new();
    }
}
