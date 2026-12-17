using Store.Core.Domain.Enums;
using Store.Core.Domain.Rules;

namespace Store.Api.Tests.Domain;

public sealed class OrderStatusTransitionsTests
{
    [Theory]
    [InlineData(OrderOperationalStatus.New, OrderOperationalStatus.Confirmed)]
    [InlineData(OrderOperationalStatus.New, OrderOperationalStatus.Cancelled)]
    [InlineData(OrderOperationalStatus.Confirmed, OrderOperationalStatus.Packing)]
    [InlineData(OrderOperationalStatus.Confirmed, OrderOperationalStatus.Cancelled)]
    [InlineData(OrderOperationalStatus.Packing, OrderOperationalStatus.HandedToCarrier)]
    [InlineData(OrderOperationalStatus.Packing, OrderOperationalStatus.Cancelled)]
    [InlineData(OrderOperationalStatus.HandedToCarrier, OrderOperationalStatus.Completed)]
    public void CanTransition_ValidTransitions_ReturnsTrue(
        OrderOperationalStatus from,
        OrderOperationalStatus to)
    {
        Assert.True(OrderStatusTransitions.CanTransition(from, to));
    }

    [Theory]
    [InlineData(OrderOperationalStatus.New, OrderOperationalStatus.New)]
    [InlineData(OrderOperationalStatus.New, OrderOperationalStatus.Packing)]
    [InlineData(OrderOperationalStatus.New, OrderOperationalStatus.HandedToCarrier)]
    [InlineData(OrderOperationalStatus.New, OrderOperationalStatus.Completed)]
    [InlineData(OrderOperationalStatus.Confirmed, OrderOperationalStatus.New)]
    [InlineData(OrderOperationalStatus.Confirmed, OrderOperationalStatus.Completed)]
    [InlineData(OrderOperationalStatus.Packing, OrderOperationalStatus.Confirmed)]
    [InlineData(OrderOperationalStatus.Packing, OrderOperationalStatus.Completed)]
    [InlineData(OrderOperationalStatus.HandedToCarrier, OrderOperationalStatus.Cancelled)]
    [InlineData(OrderOperationalStatus.HandedToCarrier, OrderOperationalStatus.Packing)]
    [InlineData(OrderOperationalStatus.Completed, OrderOperationalStatus.Cancelled)]
    [InlineData(OrderOperationalStatus.Completed, OrderOperationalStatus.New)]
    [InlineData(OrderOperationalStatus.Cancelled, OrderOperationalStatus.Confirmed)]
    [InlineData(OrderOperationalStatus.Cancelled, OrderOperationalStatus.New)]
    public void CanTransition_InvalidTransitions_ReturnsFalse(
        OrderOperationalStatus from,
        OrderOperationalStatus to)
    {
        Assert.False(OrderStatusTransitions.CanTransition(from, to));
    }

    [Fact]
    public void GetInitialPaymentStatus_Cod_ReturnsPendingCod()
    {
        var status = OrderStatusTransitions.GetInitialPaymentStatus(PaymentMethod.Cod);

        Assert.Equal(PaymentStatus.PendingCod, status);
    }

    [Fact]
    public void GetInitialPaymentStatus_VietQr_ReturnsPendingTransferConfirmation()
    {
        var status = OrderStatusTransitions.GetInitialPaymentStatus(PaymentMethod.VietQr);

        Assert.Equal(PaymentStatus.PendingTransferConfirmation, status);
    }
}
