using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Shipping;
using Store.Core.Web;

namespace Store.Api.Features.Webhooks;

public sealed record NhanhWebhookRequest(
    string? Event,
    string? WebhooksVerifyToken,
    NhanhWebhookDataDto? Data);

public sealed record NhanhWebhookDataDto(
    string? OrderId,
    string? ShopOrderId,
    string? CarrierCode,
    string? Status,
    string? StatusName,
    string? Description,
    long? CodAmount,
    long? MoneyCollected,
    long? ShipFee,
    long? CodFee,
    long? ReturnFee,
    DateTimeOffset? UpdatedAtUtc);

public sealed record NhanhWebhookAckResponse(
    bool Success,
    string Message,
    string? PublicOrderCode = null,
    string? TrackingNumber = null,
    ShipmentDeliveryStatus? DeliveryStatus = null,
    OrderOperationalStatus? OperationalStatus = null,
    PaymentStatus? PaymentStatus = null,
    CodReconciliationStatus? CodReconciliationStatus = null);

public sealed class NhanhVnWebhookEndpoints : IEndpoint
{
    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/webhooks")
            .WithTags("Webhooks");

        group.MapPost("/nhanhvn", HandleNhanhVnWebhookAsync)
            .WithName("NhanhVnWebhook")
            .WithSummary("Receive delivery status and COD collection webhooks from Nhanh.vn and synchronize tracking & COD reconciliation state.")
            .Produces<NhanhWebhookAckResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    private static async Task<IResult> HandleNhanhVnWebhookAsync(
        NhanhWebhookRequest request,
        INhanhVnClient nhanhClient,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        if (!nhanhClient.VerifyWebhookToken(request.WebhooksVerifyToken))
        {
            throw new DomainException(
                errorCode: "NHANHVN_INVALID_WEBHOOK_TOKEN",
                title: "Xác thực webhook Nhanh.vn thất bại",
                detail: "webhooksVerifyToken không khớp cấu hình Store:NhanhVn:SecretKey.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        if (request.Data is null)
        {
            throw new DomainException(
                errorCode: "NHANHVN_INVALID_PAYLOAD",
                title: "Dữ liệu webhook Nhanh.vn không hợp lệ",
                detail: "Thiếu trường data trong webhook Nhanh.vn.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var data = request.Data;
        var shipment = await FindShipmentAsync(dbContext, data, cancellationToken);
        if (shipment is null)
        {
            throw new DomainException(
                errorCode: "SHIPMENT_NOT_FOUND",
                title: "Không tìm thấy vận đơn tương ứng",
                detail: $"Không tìm thấy vận đơn khớp orderId='{data.OrderId}', shopOrderId='{data.ShopOrderId}', carrierCode='{data.CarrierCode}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var utcNow = DateTimeOffset.UtcNow;
        var webhookInput = new NhanhWebhookEventInput(
            NhanhOrderId: data.OrderId,
            ExternalOrderId: data.ShopOrderId,
            CarrierCode: data.CarrierCode,
            StatusCode: data.Status,
            StatusDescription: data.StatusName ?? data.Description,
            CodCollectedAmountVnd: data.MoneyCollected ?? data.CodAmount,
            CarrierShippingFeeVnd: data.ShipFee,
            CarrierCodFeeVnd: data.CodFee,
            ReturnFeeVnd: data.ReturnFee,
            EventTimeUtc: data.UpdatedAtUtc);

        var historyEntry = ShipmentLifecycleUpdater.ApplyNhanhWebhook(
            order: shipment.Order,
            shipment: shipment,
            webhook: webhookInput,
            utcNow: utcNow);

        dbContext.OrderStatusHistories.Add(historyEntry);
        shipment.Order.StatusHistory.Add(historyEntry);

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(new NhanhWebhookAckResponse(
            Success: true,
            Message: "Đã đồng bộ trạng thái vận đơn từ Nhanh.vn.",
            PublicOrderCode: shipment.Order.PublicOrderCode,
            TrackingNumber: shipment.TrackingNumber,
            DeliveryStatus: shipment.DeliveryStatus,
            OperationalStatus: shipment.Order.OperationalStatus,
            PaymentStatus: shipment.Order.PaymentStatus,
            CodReconciliationStatus: shipment.CodReconciliationStatus));
    }

    private static async Task<Store.Core.Domain.Entities.Shipment?> FindShipmentAsync(
        StoreDbContext dbContext,
        NhanhWebhookDataDto data,
        CancellationToken cancellationToken)
    {
        var query = dbContext.Shipments
            .Include(s => s.Order)
                .ThenInclude(o => o.StatusHistory);

        if (!string.IsNullOrWhiteSpace(data.CarrierCode))
        {
            var tracking = data.CarrierCode.Trim();
            var byTracking = await query
                .OrderByDescending(s => s.IsActive)
                .ThenByDescending(s => s.CreatedAtUtc)
                .FirstOrDefaultAsync(s => s.TrackingNumber == tracking, cancellationToken);
            if (byTracking is not null)
            {
                return byTracking;
            }
        }

        if (!string.IsNullOrWhiteSpace(data.OrderId))
        {
            var nhanhId = data.OrderId.Trim();
            var byNhanhId = await query
                .OrderByDescending(s => s.IsActive)
                .ThenByDescending(s => s.CreatedAtUtc)
                .FirstOrDefaultAsync(s => s.NhanhOrderId == nhanhId, cancellationToken);
            if (byNhanhId is not null)
            {
                return byNhanhId;
            }
        }

        if (!string.IsNullOrWhiteSpace(data.ShopOrderId))
        {
            var extId = data.ShopOrderId.Trim();
            var byExtId = await query
                .OrderByDescending(s => s.IsActive)
                .ThenByDescending(s => s.CreatedAtUtc)
                .FirstOrDefaultAsync(
                    s => s.ExternalOrderId == extId || s.Order.PublicOrderCode == extId,
                    cancellationToken);
            if (byExtId is not null)
            {
                return byExtId;
            }
        }

        return null;
    }
}
