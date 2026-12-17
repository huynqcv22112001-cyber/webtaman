using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;

namespace Store.Core.Domain.Rules;

public sealed record PayOsVerificationOutcome(
    bool IsPaidInFull,
    long PreviousPaidAmountVnd,
    long UpdatedPaidAmountVnd,
    PaymentStatus ResultingPaymentStatus,
    bool AutoConfirmedOrder,
    string AuditNote);

public static class ShippingAndPaymentFlowRules
{
    public const int MinWeightGrams = 10;
    public const int MaxWeightGrams = 100_000;
    public const int MinDimensionCm = 1;
    public const int MaxDimensionCm = 200;

    /// <summary>
    /// Ensures the order is eligible to enter warehouse packing (confirm weight & dimensions):
    /// - VietQR: must have full payment confirmed (e.g., via PayOS) before packing/waybill.
    /// - COD: must be confirmed by Tâm An staff (not New/Cancelled/Completed/Returned) with complete address.
    /// </summary>
    public static void EnsureReadyForPacking(Order order)
    {
        if (order.OperationalStatus is OrderOperationalStatus.Cancelled
            or OrderOperationalStatus.Completed
            or OrderOperationalStatus.Returned)
        {
            throw new DomainException(
                errorCode: "ORDER_NOT_PACKABLE",
                title: "Đơn hàng không thể đóng gói",
                detail: $"Đơn {order.PublicOrderCode} đang ở trạng thái {order.OperationalStatus}, không thể xác nhận đóng gói.",
                statusCode: 409);
        }

        EnsureShippingAddressComplete(order);

        if (order.PaymentMethod == PaymentMethod.VietQr)
        {
            if (order.PaymentStatus != PaymentStatus.Paid || order.PaidAmountVnd < order.TotalVnd)
            {
                throw new DomainException(
                    errorCode: "VIETQR_PAYMENT_NOT_CONFIRMED",
                    title: "Đơn VietQR chưa xác nhận thanh toán đủ",
                    detail: $"Đơn VietQR {order.PublicOrderCode} mới ghi nhận {order.PaidAmountVnd:N0} ₫ / {order.TotalVnd:N0} ₫. Hệ thống giữ trạng thái Chờ thanh toán cho tới khi PayOS xác nhận đủ trước khi đóng gói & tạo vận đơn.",
                    statusCode: 409);
            }
        }
        else if (order.PaymentMethod == PaymentMethod.Cod)
        {
            if (order.OperationalStatus == OrderOperationalStatus.New)
            {
                throw new DomainException(
                    errorCode: "COD_ORDER_NOT_CONFIRMED",
                    title: "Đơn COD chưa được xác nhận",
                    detail: $"Vui lòng xác nhận đơn COD {order.PublicOrderCode} và địa chỉ giao hàng trước khi đóng gói và tạo vận đơn.",
                    statusCode: 409);
            }
        }
    }

    /// <summary>
    /// Computes the COD collection amount to transmit to Nhanh.vn / carrier:
    /// - VietQR prepaid (verified paid in full): 0 VND.
    /// - COD: remaining amount due on the order (TotalVnd - PaidAmountVnd, clamped >= 0).
    /// </summary>
    public static long ComputeCodAmountToSend(Order order)
    {
        EnsureReadyForPacking(order);

        if (order.PaymentMethod == PaymentMethod.VietQr)
        {
            return 0L;
        }

        return Math.Max(0L, order.TotalVnd - order.PaidAmountVnd);
    }

    public static void ValidatePackageMeasurements(int weightGrams, int lengthCm, int widthCm, int heightCm)
    {
        if (weightGrams < MinWeightGrams || weightGrams > MaxWeightGrams)
        {
            throw new DomainException(
                errorCode: "INVALID_PACKAGE_WEIGHT",
                title: "Cân nặng kiện hàng không hợp lệ",
                detail: $"Cân nặng kiện hàng phải từ {MinWeightGrams}g đến {MaxWeightGrams:N0}g.",
                statusCode: 400);
        }

        if (lengthCm < MinDimensionCm || lengthCm > MaxDimensionCm
            || widthCm < MinDimensionCm || widthCm > MaxDimensionCm
            || heightCm < MinDimensionCm || heightCm > MaxDimensionCm)
        {
            throw new DomainException(
                errorCode: "INVALID_PACKAGE_DIMENSIONS",
                title: "Kích thước kiện hàng không hợp lệ",
                detail: $"Chiều dài, rộng, cao kiện hàng phải từ {MinDimensionCm} cm đến {MaxDimensionCm} cm.",
                statusCode: 400);
        }
    }

    /// <summary>
    /// Applies a verified PayOS transfer amount to a VietQR order.
    /// Keeps PaymentStatus at PendingTransferConfirmation until PaidAmountVnd >= TotalVnd.
    /// </summary>
    public static PayOsVerificationOutcome ApplyVerifiedPayOsPayment(
        Order order,
        long receivedAmountVnd,
        string? transactionReference,
        DateTimeOffset utcNow)
    {
        if (order.PaymentMethod != PaymentMethod.VietQr)
        {
            throw new DomainException(
                errorCode: "NOT_VIETQR_ORDER",
                title: "Đơn hàng không dùng phương thức VietQR",
                detail: $"Đơn {order.PublicOrderCode} không phải đơn VietQR.",
                statusCode: 409);
        }

        if (order.OperationalStatus == OrderOperationalStatus.Cancelled)
        {
            throw new DomainException(
                errorCode: "ORDER_CANCELLED",
                title: "Đơn hàng đã hủy",
                detail: $"Đơn {order.PublicOrderCode} đã bị hủy, không thể xác nhận thanh toán.",
                statusCode: 409);
        }

        var previousPaid = order.PaidAmountVnd;
        var isSameTransaction = !string.IsNullOrWhiteSpace(transactionReference)
            && string.Equals(order.PaymentTransactionReference, transactionReference.Trim(), StringComparison.OrdinalIgnoreCase);

        if (!isSameTransaction && receivedAmountVnd > 0)
        {
            order.PaidAmountVnd = previousPaid + receivedAmountVnd;
        }

        if (!string.IsNullOrWhiteSpace(transactionReference))
        {
            order.PaymentTransactionReference = transactionReference.Trim();
        }

        order.UpdatedAtUtc = utcNow;

        if (order.PaidAmountVnd >= order.TotalVnd)
        {
            order.PaymentStatus = PaymentStatus.Paid;
            order.PaymentConfirmedAtUtc ??= utcNow;

            var autoConfirmed = false;
            if (order.OperationalStatus == OrderOperationalStatus.New)
            {
                order.OperationalStatus = OrderOperationalStatus.Confirmed;
                autoConfirmed = true;
            }

            var refSuffix = string.IsNullOrWhiteSpace(order.PaymentTransactionReference)
                ? string.Empty
                : $" (Mã GD: {order.PaymentTransactionReference})";

            return new PayOsVerificationOutcome(
                IsPaidInFull: true,
                PreviousPaidAmountVnd: previousPaid,
                UpdatedPaidAmountVnd: order.PaidAmountVnd,
                ResultingPaymentStatus: PaymentStatus.Paid,
                AutoConfirmedOrder: autoConfirmed,
                AuditNote: $"PayOS xác nhận đã thanh toán đủ {order.PaidAmountVnd:N0} ₫{refSuffix} · Thu hộ COD gửi hãng = 0 ₫.");
        }

        order.PaymentStatus = PaymentStatus.PendingTransferConfirmation;
        var remaining = order.TotalVnd - order.PaidAmountVnd;

        return new PayOsVerificationOutcome(
            IsPaidInFull: false,
            PreviousPaidAmountVnd: previousPaid,
            UpdatedPaidAmountVnd: order.PaidAmountVnd,
            ResultingPaymentStatus: PaymentStatus.PendingTransferConfirmation,
            AutoConfirmedOrder: false,
            AuditNote: $"PayOS ghi nhận chuyển khoản {receivedAmountVnd:N0} ₫ (tổng đã nhận {order.PaidAmountVnd:N0} ₫ / {order.TotalVnd:N0} ₫, còn thiếu {remaining:N0} ₫) · Giữ trạng thái Chờ thanh toán.");
    }

    public static long ComputeNetCodReceivableVnd(Shipment shipment) =>
        shipment.CodCollectedAmountVnd
        - shipment.CarrierShippingFeeVnd
        - shipment.CarrierCodFeeVnd
        - shipment.ReturnFeeVnd;

    public static (ShipmentDeliveryStatus DeliveryStatus, string VietnameseLabel) MapNhanhStatus(string? rawStatus)
    {
        var normalized = (rawStatus ?? string.Empty).Trim().ToLowerInvariant();
        return normalized switch
        {
            "new" or "confirming" or "confirmed" or "packing" or "packed" or "waybillcreated" or "created"
                => (ShipmentDeliveryStatus.WaybillCreated, "Đã tạo vận đơn"),
            "pickup" or "picked" or "pickedup" or "picked_up"
                => (ShipmentDeliveryStatus.PickedUp, "Hãng đã lấy hàng"),
            "shipping" or "intransit" or "in_transit" or "transporting"
                => (ShipmentDeliveryStatus.InTransit, "Đang trung chuyển"),
            "delivering" or "outfordelivery" or "out_for_delivery"
                => (ShipmentDeliveryStatus.OutForDelivery, "Đang giao tới khách"),
            "success" or "delivered" or "completed"
                => (ShipmentDeliveryStatus.Delivered, "Hãng giao thành công"),
            "failed" or "deliveryfailed" or "delivery_failed" or "carrierfail"
                => (ShipmentDeliveryStatus.DeliveryFailed, "Giao hàng thất bại"),
            "returning" or "return_in_transit"
                => (ShipmentDeliveryStatus.Returning, "Đang hoàn hàng về kho"),
            "returned" or "return_success"
                => (ShipmentDeliveryStatus.Returned, "Đã hoàn hàng về kho"),
            "canceled" or "cancelled" or "aborted" or "carriercanceled"
                => (ShipmentDeliveryStatus.Cancelled, "Vận đơn đã hủy"),
            _ => (ShipmentDeliveryStatus.InTransit, string.IsNullOrWhiteSpace(rawStatus) ? "Đang cập nhật từ hãng" : rawStatus.Trim())
        };
    }

    public static string BuildExternalOrderId(string publicOrderCode) =>
        $"{publicOrderCode.Trim().ToUpperInvariant()}-P1";

    private static void EnsureShippingAddressComplete(Order order)
    {
        if (string.IsNullOrWhiteSpace(order.RecipientName)
            || string.IsNullOrWhiteSpace(order.RecipientPhone)
            || string.IsNullOrWhiteSpace(order.ProvinceName)
            || string.IsNullOrWhiteSpace(order.DistrictName)
            || string.IsNullOrWhiteSpace(order.WardName)
            || string.IsNullOrWhiteSpace(order.StreetAddress))
        {
            throw new DomainException(
                errorCode: "INCOMPLETE_SHIPPING_ADDRESS",
                title: "Thiếu thông tin giao hàng",
                detail: $"Đơn {order.PublicOrderCode} chưa đầy đủ thông tin người nhận hoặc địa chỉ giao hàng.",
                statusCode: 400);
        }
    }
}
