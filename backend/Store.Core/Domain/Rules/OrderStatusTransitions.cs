using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Rules;

public static class OrderStatusTransitions
{
    private static readonly IReadOnlyDictionary<OrderOperationalStatus, OrderOperationalStatus[]> AllowedTransitions =
        new Dictionary<OrderOperationalStatus, OrderOperationalStatus[]>
        {
            [OrderOperationalStatus.New] = [OrderOperationalStatus.Confirmed, OrderOperationalStatus.Cancelled],
            [OrderOperationalStatus.Confirmed] = [OrderOperationalStatus.Packing, OrderOperationalStatus.Cancelled],
            [OrderOperationalStatus.Packing] = [OrderOperationalStatus.HandedToCarrier, OrderOperationalStatus.Cancelled],
            [OrderOperationalStatus.HandedToCarrier] = [OrderOperationalStatus.Completed, OrderOperationalStatus.Returned],
            [OrderOperationalStatus.Completed] = [],
            [OrderOperationalStatus.Cancelled] = [],
            [OrderOperationalStatus.Returned] = []
        };

    public static bool CanTransition(OrderOperationalStatus from, OrderOperationalStatus to) =>
        AllowedTransitions.TryGetValue(from, out var nextStates) && nextStates.Contains(to);

    public static PaymentStatus GetInitialPaymentStatus(PaymentMethod method) =>
        method switch
        {
            PaymentMethod.Cod => PaymentStatus.PendingCod,
            PaymentMethod.VietQr => PaymentStatus.PendingTransferConfirmation,
            _ => throw new ArgumentOutOfRangeException(nameof(method), method, "Unsupported payment method.")
        };
}
