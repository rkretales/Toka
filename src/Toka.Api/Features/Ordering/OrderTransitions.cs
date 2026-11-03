namespace Toka.Api.Features.Ordering;

/// <summary>
/// R37: Placed → Accepted → Preparing → Ready → Out for delivery → Completed (Delivery), or
/// Ready → Completed (Takeaway). The kitchen may reject an Order until it starts cooking it.
/// </summary>
public static class OrderTransitions
{
    public static bool Allowed(FulfilmentMethod method, OrderStatus from, OrderStatus to) => (from, to) switch
    {
        (OrderStatus.Placed, OrderStatus.Accepted) => true,
        (OrderStatus.Placed or OrderStatus.Accepted, OrderStatus.Rejected) => true,
        (OrderStatus.Accepted, OrderStatus.Preparing) => true,
        (OrderStatus.Preparing, OrderStatus.Ready) => true,
        (OrderStatus.Ready, OrderStatus.Completed) => method == FulfilmentMethod.Takeaway,
        (OrderStatus.Ready, OrderStatus.OutForDelivery) => method == FulfilmentMethod.Delivery,
        (OrderStatus.OutForDelivery, OrderStatus.Completed) => true,
        _ => false,
    };
}
