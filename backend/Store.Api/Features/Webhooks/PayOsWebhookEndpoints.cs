using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Payments;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Api.Features.Webhooks;

public sealed record PayOsWebhookAckResponse(
    bool Success,
    string Message,
    string? PublicOrderCode = null,
    PaymentStatus? PaymentStatus = null,
    long? PaidAmountVnd = null,
    long? CodAmountToSendVnd = null);

public sealed class PayOsWebhookEndpoints : IEndpoint
{
    private static readonly Regex OrderCodePattern = new(@"TA-\d{8}-[A-Z0-9]{4,}", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/webhooks")
            .WithTags("Webhooks");

        group.MapPost("/payos", HandlePayOsWebhookAsync)
            .WithName("PayOsWebhook")
            .WithSummary("Receive and verify PayOS VietQR payment confirmation webhooks. Keeps VietQR orders pending until paid in full.")
            .Produces<PayOsWebhookAckResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    private static async Task<IResult> HandlePayOsWebhookAsync(
        PayOsWebhookPayload payload,
        IPayOsService payOsService,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        if (payload.Data is null)
        {
            throw new DomainException(
                errorCode: "PAYOS_INVALID_PAYLOAD",
                title: "Dữ liệu webhook PayOS không hợp lệ",
                detail: "Thiếu trường data trong webhook PayOS.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (!payOsService.VerifyWebhookSignature(payload))
        {
            throw new DomainException(
                errorCode: "PAYOS_INVALID_SIGNATURE",
                title: "Chữ ký webhook PayOS không hợp lệ",
                detail: "Xác thực HMAC-SHA256 chữ ký PayOS thất bại. Trạng thái thanh toán được giữ nguyên.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        if (!payload.Success || (!string.IsNullOrWhiteSpace(payload.Code) && payload.Code != "00"))
        {
            return TypedResults.Ok(new PayOsWebhookAckResponse(
                Success: true,
                Message: "PayOS reported non-success event; order payment status unchanged."));
        }

        var order = await FindOrderForPayOsWebhookAsync(dbContext, payload.Data, cancellationToken);
        if (order is null)
        {
            throw new DomainException(
                errorCode: "ORDER_NOT_FOUND",
                title: "Không tìm thấy đơn hàng tương ứng webhook PayOS",
                detail: $"Không tìm thấy đơn hàng khớp orderCode={payload.Data.OrderCode}.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var utcNow = DateTimeOffset.UtcNow;
        var outcome = ShippingAndPaymentFlowRules.ApplyVerifiedPayOsPayment(
            order: order,
            receivedAmountVnd: payload.Data.Amount,
            transactionReference: payload.Data.Reference ?? payload.Data.PaymentLinkId,
            utcNow: utcNow);

        var history = new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = order.OperationalStatus,
            RecordedAtUtc = utcNow,
            UpdatedBySource = "webhook:payos",
            Note = outcome.AuditNote.Length <= 500 ? outcome.AuditNote : outcome.AuditNote[..500]
        };

        dbContext.OrderStatusHistories.Add(history);
        order.StatusHistory.Add(history);

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(new PayOsWebhookAckResponse(
            Success: true,
            Message: outcome.IsPaidInFull
                ? "PayOS đã xác nhận thanh toán đủ; số tiền thu hộ gửi hãng = 0đ."
                : "Đã ghi nhận một phần thanh toán; giữ trạng thái Chờ thanh toán cho tới khi nhận đủ.",
            PublicOrderCode: order.PublicOrderCode,
            PaymentStatus: order.PaymentStatus,
            PaidAmountVnd: order.PaidAmountVnd,
            CodAmountToSendVnd: outcome.IsPaidInFull ? 0L : null));
    }

    private static async Task<Order?> FindOrderForPayOsWebhookAsync(
        StoreDbContext dbContext,
        PayOsWebhookData data,
        CancellationToken cancellationToken)
    {
        if (data.OrderCode > 0)
        {
            var byPayOsCode = await dbContext.Orders
                .Include(o => o.StatusHistory)
                .FirstOrDefaultAsync(o => o.PayOsOrderCode == data.OrderCode, cancellationToken);

            if (byPayOsCode is not null)
            {
                return byPayOsCode;
            }
        }

        if (!string.IsNullOrWhiteSpace(data.Description))
        {
            var match = OrderCodePattern.Match(data.Description);
            if (match.Success)
            {
                var publicCode = match.Value.ToUpperInvariant();
                return await dbContext.Orders
                    .Include(o => o.StatusHistory)
                    .FirstOrDefaultAsync(o => o.PublicOrderCode.ToUpper() == publicCode, cancellationToken);
            }
        }

        return null;
    }
}
