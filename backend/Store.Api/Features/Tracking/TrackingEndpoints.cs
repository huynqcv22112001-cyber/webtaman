using Microsoft.EntityFrameworkCore;
using Store.Api.Features.Orders;
using Store.Core.Domain.Exceptions;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Api.Features.Tracking;

public sealed class TrackingEndpoints : IEndpoint
{
    public const string OrderLookupRateLimitPolicy = "OrderLookupPolicy";

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/orders")
            .WithTags("Tracking");

        group.MapPost("/lookup", HandleLookupOrderAsync)
            .RequireRateLimiting(OrderLookupRateLimitPolicy)
            .WithName("LookupOrder")
            .WithSummary("Look up an order's line items, operational/payment statuses, timeline, and shipment tracking.")
            .Produces<OrderLookupResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status429TooManyRequests);
    }

    private static async Task<IResult> HandleLookupOrderAsync(
        OrderLookupRequest request,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var code = request.PublicOrderCode?.Trim().ToUpperInvariant() ?? string.Empty;
        if (string.IsNullOrEmpty(code))
        {
            throw new DomainException(
                errorCode: "VALIDATION_ERROR",
                title: "Thiếu mã đơn hàng",
                detail: "Vui lòng nhập mã đơn hàng cần tra cứu.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var normalizedPhone = OrdersEndpoints.NormalizeAndValidateVietnamesePhone(request.RecipientPhone);

        var order = await dbContext.Orders
            .AsNoTracking()
            .Include(o => o.Items)
            .Include(o => o.StatusHistory)
            .Include(o => o.Shipments)
            .FirstOrDefaultAsync(
                o => o.PublicOrderCode.ToUpper() == code && o.RecipientPhone == normalizedPhone,
                cancellationToken);

        if (order is null)
        {
            // Intentionally return a single unified message whether the code or phone fails to match.
            throw new DomainException(
                errorCode: "ORDER_LOOKUP_NOT_FOUND",
                title: "Không tìm thấy đơn hàng",
                detail: "Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại đã nhập. Vui lòng kiểm tra lại.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var addressSummary = string.Join(
            ", ",
            new[] { order.StreetAddress, order.WardName, order.DistrictName, order.ProvinceName }
                .Where(s => !string.IsNullOrWhiteSpace(s)));

        return TypedResults.Ok(new OrderLookupResponse(
            PublicOrderCode: order.PublicOrderCode,
            RecipientName: order.RecipientName,
            ShippingAddressSummary: addressSummary,
            PaymentMethod: order.PaymentMethod,
            OperationalStatus: order.OperationalStatus,
            PaymentStatus: order.PaymentStatus,
            SubtotalVnd: order.SubtotalVnd,
            ShippingFeeVnd: order.ShippingFeeVnd,
            TotalVnd: order.TotalVnd,
            CreatedAtUtc: order.CreatedAtUtc,
            Items: order.Items
                .OrderBy(i => i.LineType)
                .ThenBy(i => i.ProductSku)
                .Select(i => new OrderLineItemDto(
                    Sku: i.ProductSku,
                    ProductName: i.ProductNameSnapshot,
                    UnitPriceVnd: i.UnitPriceVnd,
                    Quantity: i.Quantity,
                    LineType: i.LineType,
                    LineTotalVnd: i.LineTotalVnd))
                .ToList(),
            StatusHistory: order.StatusHistory
                .OrderBy(h => h.RecordedAtUtc)
                .Select(h => new OrderStatusHistoryDto(
                    Status: h.Status,
                    RecordedAtUtc: h.RecordedAtUtc,
                    UpdatedBySource: h.UpdatedBySource,
                    Note: h.Note))
                .ToList(),
            Shipments: order.Shipments
                .OrderByDescending(s => s.IsActive)
                .ThenByDescending(s => s.CreatedAtUtc)
                .Select(s => new ShipmentDto(
                    CarrierName: s.CarrierName,
                    TrackingNumber: s.TrackingNumber,
                    CreatedAtUtc: s.CreatedAtUtc,
                    DeliveryStatus: s.DeliveryStatus,
                    CarrierStatusCode: s.CarrierStatusCode,
                    CarrierStatusLabel: s.CarrierStatusLabel,
                    CarrierUpdatedAtUtc: s.CarrierUpdatedAtUtc,
                    CodAmountVnd: s.CodAmountVnd,
                    CodReconciliationStatus: s.CodReconciliationStatus,
                    ReturnFeeVnd: s.ReturnFeeVnd,
                    IsActive: s.IsActive))
                .ToList(),
            PaidAmountVnd: order.PaidAmountVnd,
            PackageWeightGrams: order.PackageWeightGrams,
            PackageLengthCm: order.PackageLengthCm,
            PackageWidthCm: order.PackageWidthCm,
            PackageHeightCm: order.PackageHeightCm));
    }
}
