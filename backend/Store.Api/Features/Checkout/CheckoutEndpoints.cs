using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Api.Features.Checkout;

public sealed class CheckoutEndpoints : IEndpoint
{
    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/checkout")
            .WithTags("Checkout");

        group.MapPost("/quote", HandleQuoteAsync)
            .WithName("QuoteCheckout")
            .WithSummary("Calculate server-side line totals, single-bag gift lines, shipping fee, and enabled payment methods.")
            .Produces<CheckoutQuoteResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict);
    }

    private static async Task<IResult> HandleQuoteAsync(
        CheckoutQuoteRequest request,
        StoreDbContext dbContext,
        IOrderPricingService pricingService,
        IOptionsMonitor<PaymentMethodsOptions> paymentOptions,
        CancellationToken cancellationToken)
    {
        var requestedItems = (request.Items ?? [])
            .Select(i => new PricingRequestItem(i.Sku ?? string.Empty, i.Quantity))
            .ToList();

        if (requestedItems.Count == 0)
        {
            throw new DomainException(
                errorCode: "CART_EMPTY",
                title: "Giỏ hàng đang trống",
                detail: "Vui lòng chọn ít nhất một sản phẩm để tính giá hoặc đặt hàng.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var catalogProducts = await dbContext.Products
            .AsNoTracking()
            .Include(p => p.ComboComponents)
            .ToListAsync(cancellationToken);

        var catalogBySku = catalogProducts.ToDictionary(
            p => p.Sku,
            p => p,
            StringComparer.OrdinalIgnoreCase);

        var destination = BuildShippingDestination(request.ShippingAddress);
        var pricing = pricingService.Calculate(requestedItems, catalogBySku, destination);

        var payments = paymentOptions.CurrentValue;
        var availableMethods = new List<PaymentMethodInfoDto>
        {
            new(
                Method: PaymentMethod.Cod,
                Label: "Thanh toán khi nhận hàng (COD)",
                Description: "Kiểm tra kiện hàng và thanh toán trực tiếp cho đơn vị vận chuyển theo đúng tổng tiền đã xác nhận.",
                IsEnabled: payments.EnableCod),
            new(
                Method: PaymentMethod.VietQr,
                Label: "Chuyển khoản VietQR",
                Description: "Hiển thị mã QR cùng số tiền và mã đơn làm nội dung chuyển khoản sau khi đặt. Trạng thái sẽ chuyển sang Đã thanh toán sau khi cửa hàng đối soát.",
                IsEnabled: payments.EnableVietQr)
        };

        return TypedResults.Ok(new CheckoutQuoteResponse(
            PurchaseLines: pricing.PurchaseLines.Select(ToQuoteLineDto).ToList(),
            GiftLines: pricing.GiftLines.Select(ToQuoteLineDto).ToList(),
            QualifyingSingleBagCount: pricing.QualifyingSingleBagCount,
            GiftThresholdSingleBags: pricing.GiftThresholdSingleBags,
            SubtotalVnd: pricing.SubtotalVnd,
            ShippingFeeVnd: pricing.ShippingFeeVnd,
            IsShippingFeeSample: pricing.IsShippingFeeSample,
            TotalVnd: pricing.TotalVnd,
            AvailablePaymentMethods: availableMethods));
    }

    internal static ShippingDestination? BuildShippingDestination(ShippingAddressInput? address)
    {
        if (address is null)
        {
            return null;
        }

        var province = !string.IsNullOrWhiteSpace(address.ProvinceCode)
            ? address.ProvinceCode.Trim()
            : address.ProvinceName?.Trim();
        var district = !string.IsNullOrWhiteSpace(address.DistrictCode)
            ? address.DistrictCode.Trim()
            : address.DistrictName?.Trim();
        var ward = !string.IsNullOrWhiteSpace(address.WardCode)
            ? address.WardCode.Trim()
            : address.WardName?.Trim();

        return new ShippingDestination(province, district, ward);
    }

    internal static QuoteLineItemDto ToQuoteLineDto(PricingLineItem item) =>
        new(
            Sku: item.Sku,
            ProductName: item.ProductName,
            UnitPriceVnd: item.UnitPriceVnd,
            Quantity: item.Quantity,
            LineType: item.LineType,
            LineTotalVnd: item.LineTotalVnd,
            IsSamplePrice: item.IsSamplePrice,
            AvailableStock: item.AvailableStock);
}
