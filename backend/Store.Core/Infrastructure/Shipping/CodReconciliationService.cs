using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;

namespace Store.Core.Infrastructure.Shipping;

public sealed record NhanhWebhookEventInput(
    string? NhanhOrderId,
    string? ExternalOrderId,
    string? CarrierCode,
    string? StatusCode,
    string? StatusDescription,
    long? CodCollectedAmountVnd,
    long? CarrierShippingFeeVnd,
    long? CarrierCodFeeVnd,
    long? ReturnFeeVnd,
    DateTimeOffset? EventTimeUtc);

public sealed record CodReconciliationUpdateInput(
    CodReconciliationStatus NextStage,
    long? CodCollectedAmountVnd,
    long? CarrierShippingFeeVnd,
    long? CarrierCodFeeVnd,
    long? ReturnFeeVnd,
    ReconciliationSource? ReconciliationSource,
    string? BankStatementReference,
    string? Note);

public static class ShipmentLifecycleUpdater
{
    /// <summary>
    /// Applies a carrier status webhook from Nhanh.vn onto the order + shipment:
    /// - Updates carrier tracking status for customer & admin visibility.
    /// - When COD order is delivered: records COD collected and moves to PendingReconciliation
    ///   (Order.PaymentStatus = CodCollectedPendingReconciliation, NOT Paid, until bank statement confirms).
    /// - When COD delivery fails / returns: tracks return status & incurred return fees.
    /// </summary>
    public static OrderStatusHistory ApplyNhanhWebhook(
        Order order,
        Shipment shipment,
        NhanhWebhookEventInput webhook,
        DateTimeOffset utcNow)
    {
        var (deliveryStatus, defaultLabel) = ShippingAndPaymentFlowRules.MapNhanhStatus(webhook.StatusCode);
        var label = string.IsNullOrWhiteSpace(webhook.StatusDescription)
            ? defaultLabel
            : webhook.StatusDescription.Trim();

        shipment.DeliveryStatus = deliveryStatus;
        shipment.CarrierStatusCode = string.IsNullOrWhiteSpace(webhook.StatusCode)
            ? deliveryStatus.ToString()
            : webhook.StatusCode.Trim();
        shipment.CarrierStatusLabel = label;
        shipment.CarrierUpdatedAtUtc = webhook.EventTimeUtc ?? utcNow;

        if (webhook.CarrierShippingFeeVnd is >= 0)
        {
            shipment.CarrierShippingFeeVnd = webhook.CarrierShippingFeeVnd.Value;
        }

        if (webhook.CarrierCodFeeVnd is >= 0)
        {
            shipment.CarrierCodFeeVnd = webhook.CarrierCodFeeVnd.Value;
        }

        if (webhook.ReturnFeeVnd is >= 0)
        {
            shipment.ReturnFeeVnd = webhook.ReturnFeeVnd.Value;
        }

        string auditNote;

        if (deliveryStatus == ShipmentDeliveryStatus.Delivered)
        {
            if (order.OperationalStatus == OrderOperationalStatus.HandedToCarrier)
            {
                order.OperationalStatus = OrderOperationalStatus.Completed;
            }

            if (shipment.CodAmountVnd > 0)
            {
                var collected = webhook.CodCollectedAmountVnd is > 0
                    ? webhook.CodCollectedAmountVnd.Value
                    : shipment.CodAmountVnd;

                shipment.CodCollectedAmountVnd = collected;
                shipment.CodCollectedAtUtc ??= shipment.CarrierUpdatedAtUtc ?? utcNow;

                // Keep Settled if already reconciled; otherwise move to PendingReconciliation (NOT Paid!).
                if (shipment.CodReconciliationStatus != CodReconciliationStatus.Settled)
                {
                    shipment.CodReconciliationStatus = CodReconciliationStatus.PendingReconciliation;
                    order.PaymentStatus = PaymentStatus.CodCollectedPendingReconciliation;
                }

                auditNote = $"[{shipment.CarrierName} · {shipment.TrackingNumber}] {label}. Hãng xác nhận đã thu COD {collected:N0} ₫ — đang chờ đối soát tiền về tài khoản.";
            }
            else
            {
                auditNote = $"[{shipment.CarrierName} · {shipment.TrackingNumber}] {label} (đơn trả trước VietQR · COD = 0 ₫).";
            }
        }
        else if (deliveryStatus is ShipmentDeliveryStatus.DeliveryFailed or ShipmentDeliveryStatus.Returning or ShipmentDeliveryStatus.Returned)
        {
            if (shipment.CodAmountVnd > 0 && shipment.CodReconciliationStatus != CodReconciliationStatus.Settled)
            {
                shipment.CodReconciliationStatus = CodReconciliationStatus.ReturnIncurred;
            }

            if (deliveryStatus == ShipmentDeliveryStatus.Returned
                && order.OperationalStatus == OrderOperationalStatus.HandedToCarrier)
            {
                order.OperationalStatus = OrderOperationalStatus.Returned;
            }

            var returnFeeText = shipment.ReturnFeeVnd > 0
                ? $" · Phí hoàn phát sinh: {shipment.ReturnFeeVnd:N0} ₫"
                : string.Empty;

            auditNote = $"[{shipment.CarrierName} · {shipment.TrackingNumber}] {label}{returnFeeText}.";
        }
        else
        {
            auditNote = $"[{shipment.CarrierName} · {shipment.TrackingNumber}] Cập nhật từ hãng: {label}.";
        }

        shipment.UpdatedAtUtc = utcNow;
        order.UpdatedAtUtc = utcNow;

        return new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = order.OperationalStatus,
            RecordedAtUtc = utcNow,
            UpdatedBySource = "webhook:nhanhvn",
            Note = auditNote.Length <= 500 ? auditNote : auditNote[..500]
        };
    }

    /// <summary>
    /// Updates COD reconciliation stage for a COD shipment:
    /// 1. CollectedByCarrier: carrier confirmed COD collected (order stays CodCollectedPendingReconciliation).
    /// 2. PendingReconciliation: matched tracking number, collected amount & fees (still CodCollectedPendingReconciliation).
    /// 3. Settled: confirmed against company bank statement -> PaymentStatus becomes Paid.
    /// 4. ReturnIncurred: failed COD delivery -> records return status & incurred return fees.
    /// </summary>
    public static OrderStatusHistory ApplyCodReconciliationUpdate(
        Order order,
        Shipment shipment,
        CodReconciliationUpdateInput input,
        string actorSource,
        DateTimeOffset utcNow)
    {
        if (shipment.CodAmountVnd <= 0 && order.PaymentMethod == PaymentMethod.VietQr)
        {
            throw new DomainException(
                errorCode: "COD_RECONCILIATION_NOT_APPLICABLE",
                title: "Đơn VietQR không có tiền thu hộ COD",
                detail: $"Đơn {order.PublicOrderCode} thanh toán trước VietQR (COD gửi hãng = 0 ₫), không cần đối soát COD.",
                statusCode: 409);
        }

        if (input.CodCollectedAmountVnd is < 0
            || input.CarrierShippingFeeVnd is < 0
            || input.CarrierCodFeeVnd is < 0
            || input.ReturnFeeVnd is < 0)
        {
            throw new DomainException(
                errorCode: "INVALID_RECONCILIATION_AMOUNT",
                title: "Số tiền hoặc phí không hợp lệ",
                detail: "Số tiền thu hộ và các khoản phí vận chuyển/hoàn hàng phải lớn hơn hoặc bằng 0.",
                statusCode: 400);
        }

        if (input.CodCollectedAmountVnd.HasValue)
        {
            shipment.CodCollectedAmountVnd = input.CodCollectedAmountVnd.Value;
        }

        if (input.CarrierShippingFeeVnd.HasValue)
        {
            shipment.CarrierShippingFeeVnd = input.CarrierShippingFeeVnd.Value;
        }

        if (input.CarrierCodFeeVnd.HasValue)
        {
            shipment.CarrierCodFeeVnd = input.CarrierCodFeeVnd.Value;
        }

        if (input.ReturnFeeVnd.HasValue)
        {
            shipment.ReturnFeeVnd = input.ReturnFeeVnd.Value;
        }

        if (input.ReconciliationSource.HasValue && input.ReconciliationSource.Value != ReconciliationSource.None)
        {
            shipment.ReconciliationSource = input.ReconciliationSource.Value;
        }

        var bankRef = string.IsNullOrWhiteSpace(input.BankStatementReference)
            ? null
            : input.BankStatementReference.Trim();
        var note = string.IsNullOrWhiteSpace(input.Note) ? null : input.Note.Trim();

        if (bankRef is not null)
        {
            shipment.BankStatementReference = bankRef;
        }

        if (note is not null)
        {
            shipment.ReconciliationNote = note;
        }

        var sourceLabel = shipment.ReconciliationSource == ReconciliationSource.DirectCarrier
            ? "trực tiếp với hãng"
            : "qua Nhanh.vn";

        string auditNote;

        switch (input.NextStage)
        {
            case CodReconciliationStatus.CollectedByCarrier:
                if (shipment.CodCollectedAmountVnd <= 0)
                {
                    shipment.CodCollectedAmountVnd = shipment.CodAmountVnd;
                }
                shipment.CodReconciliationStatus = CodReconciliationStatus.CollectedByCarrier;
                shipment.CodCollectedAtUtc ??= utcNow;
                order.PaymentStatus = PaymentStatus.CodCollectedPendingReconciliation;
                auditNote = $"Hãng xác nhận đã thu COD {shipment.CodCollectedAmountVnd:N0} ₫ (Mã vận đơn {shipment.TrackingNumber}) · Chờ đối soát.";
                break;

            case CodReconciliationStatus.PendingReconciliation:
                if (shipment.CodCollectedAmountVnd <= 0)
                {
                    shipment.CodCollectedAmountVnd = shipment.CodAmountVnd;
                }
                shipment.CodReconciliationStatus = CodReconciliationStatus.PendingReconciliation;
                shipment.CodCollectedAtUtc ??= utcNow;
                shipment.ReconciledAtUtc = utcNow;
                order.PaymentStatus = PaymentStatus.CodCollectedPendingReconciliation;
                var netPending = ShippingAndPaymentFlowRules.ComputeNetCodReceivableVnd(shipment);
                auditNote = $"Chờ đối soát COD {sourceLabel} · Mã {shipment.TrackingNumber} · Thu {shipment.CodCollectedAmountVnd:N0} ₫ · Phí VC {shipment.CarrierShippingFeeVnd:N0} ₫ · Thực nhận dự kiến {netPending:N0} ₫.";
                break;

            case CodReconciliationStatus.Settled:
                if (string.IsNullOrWhiteSpace(shipment.BankStatementReference))
                {
                    throw new DomainException(
                        errorCode: "BANK_STATEMENT_REFERENCE_REQUIRED",
                        title: "Thiếu mã sao kê tài khoản công ty",
                        detail: "Vui lòng nhập mã giao dịch / số tham chiếu sao kê tài khoản công ty trước khi xác nhận Tiền COD đã về tài khoản.",
                        statusCode: 400);
                }
                if (shipment.CodCollectedAmountVnd <= 0)
                {
                    shipment.CodCollectedAmountVnd = shipment.CodAmountVnd;
                }
                shipment.CodReconciliationStatus = CodReconciliationStatus.Settled;
                shipment.CodCollectedAtUtc ??= utcNow;
                shipment.ReconciledAtUtc ??= utcNow;
                shipment.SettledAtUtc = utcNow;

                order.PaidAmountVnd = Math.Max(order.PaidAmountVnd, order.TotalVnd);
                order.PaymentStatus = PaymentStatus.Paid;
                order.PaymentConfirmedAtUtc = utcNow;
                order.PaymentTransactionReference = shipment.BankStatementReference;

                var netSettled = ShippingAndPaymentFlowRules.ComputeNetCodReceivableVnd(shipment);
                auditNote = $"Tiền COD đã về tài khoản ({sourceLabel}) · Sao kê: {shipment.BankStatementReference} · Thu {shipment.CodCollectedAmountVnd:N0} ₫ · Thực nhận {netSettled:N0} ₫.";
                break;

            case CodReconciliationStatus.ReturnIncurred:
                shipment.CodReconciliationStatus = CodReconciliationStatus.ReturnIncurred;
                if (order.PaymentStatus != PaymentStatus.Paid)
                {
                    order.PaymentStatus = PaymentStatus.PendingCod;
                }
                auditNote = $"Theo dõi hoàn hàng COD · Mã {shipment.TrackingNumber} · Phí phát sinh: {shipment.ReturnFeeVnd:N0} ₫.";
                break;

            default:
                throw new DomainException(
                    errorCode: "INVALID_COD_RECONCILIATION_STAGE",
                    title: "Trạng thái đối soát COD không hợp lệ",
                    detail: $"Không hỗ trợ chuyển sang trạng thái đối soát '{input.NextStage}'.",
                    statusCode: 400);
        }

        if (!string.IsNullOrWhiteSpace(note))
        {
            auditNote = $"{auditNote} Ghi chú: {note}";
        }

        shipment.UpdatedAtUtc = utcNow;
        order.UpdatedAtUtc = utcNow;

        return new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = order.OperationalStatus,
            RecordedAtUtc = utcNow,
            UpdatedBySource = actorSource,
            Note = auditNote.Length <= 500 ? auditNote : auditNote[..500]
        };
    }
}
