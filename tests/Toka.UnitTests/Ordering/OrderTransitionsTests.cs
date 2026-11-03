using Toka.Api.Features.Ordering;

namespace Toka.UnitTests.Ordering;

public sealed class OrderTransitionsTests
{
    [Theory]
    [InlineData(OrderStatus.Placed, OrderStatus.Accepted)]
    [InlineData(OrderStatus.Accepted, OrderStatus.Preparing)]
    [InlineData(OrderStatus.Preparing, OrderStatus.Ready)]
    [InlineData(OrderStatus.Placed, OrderStatus.Rejected)]
    [InlineData(OrderStatus.Accepted, OrderStatus.Rejected)]
    public void The_kitchen_moves_an_order_forward_or_rejects_it_early(OrderStatus from, OrderStatus to)
    {
        OrderTransitions.Allowed(FulfilmentMethod.Takeaway, from, to).ShouldBeTrue();
    }

    [Fact]
    public void A_takeaway_is_completed_when_collected()
    {
        OrderTransitions.Allowed(FulfilmentMethod.Takeaway, OrderStatus.Ready, OrderStatus.Completed).ShouldBeTrue();
        OrderTransitions.Allowed(FulfilmentMethod.Takeaway, OrderStatus.Ready, OrderStatus.OutForDelivery).ShouldBeFalse();
    }

    [Fact]
    public void A_delivery_goes_out_before_it_is_completed()
    {
        OrderTransitions.Allowed(FulfilmentMethod.Delivery, OrderStatus.Ready, OrderStatus.Completed).ShouldBeFalse();
        OrderTransitions.Allowed(FulfilmentMethod.Delivery, OrderStatus.Ready, OrderStatus.OutForDelivery).ShouldBeTrue();
        OrderTransitions.Allowed(FulfilmentMethod.Delivery, OrderStatus.OutForDelivery, OrderStatus.Completed).ShouldBeTrue();
    }

    [Theory]
    [InlineData(OrderStatus.PendingPayment, OrderStatus.Accepted)]
    [InlineData(OrderStatus.Preparing, OrderStatus.Rejected)]
    [InlineData(OrderStatus.Completed, OrderStatus.Ready)]
    public void Orders_never_skip_back_or_are_rejected_once_cooking(OrderStatus from, OrderStatus to)
    {
        OrderTransitions.Allowed(FulfilmentMethod.Delivery, from, to).ShouldBeFalse();
    }
}
