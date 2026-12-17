namespace Store.Core.Domain.Enums;

public enum ProductType
{
    Combo = 1,
    SingleBag = 2,
    Pump = 3,
    Accessory = 4
}

public enum ProductSaleStatus
{
    Available = 1,
    OutOfStock = 2,
    PendingPrice = 3,
    Discontinued = 4
}

public enum PaymentMethod
{
    Cod = 1,
    VietQr = 2
}

public enum OrderOperationalStatus
{
    New = 1,
    Confirmed = 2,
    Packing = 3,
    HandedToCarrier = 4,
    Completed = 5,
    Cancelled = 6,
    Returned = 7
}

public enum PaymentStatus
{
    PendingCod = 1,
    PendingTransferConfirmation = 2,
    Paid = 3,
    CodCollectedPendingReconciliation = 4
}

public enum ShipmentDeliveryStatus
{
    WaybillCreated = 1,
    PickedUp = 2,
    InTransit = 3,
    OutForDelivery = 4,
    Delivered = 5,
    DeliveryFailed = 6,
    Returning = 7,
    Returned = 8,
    Cancelled = 9
}

public enum CodReconciliationStatus
{
    NotApplicable = 0,
    PendingCollection = 1,
    CollectedByCarrier = 2,
    PendingReconciliation = 3,
    Settled = 4,
    ReturnIncurred = 5
}

public enum ReconciliationSource
{
    None = 0,
    NhanhVn = 1,
    DirectCarrier = 2
}

public enum OrderItemLineType
{
    Purchase = 1,
    Gift = 2
}

public enum InventoryMovementType
{
    InitialSeed = 1,
    Import = 2,
    Export = 3,
    Adjustment = 4,
    OrderDeduction = 5,
    OrderCancellationRestore = 6
}
