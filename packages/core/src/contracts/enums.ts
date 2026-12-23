export const PRODUCT_TYPES = ['Combo', 'SingleBag', 'Pump', 'Accessory'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const PRODUCT_SALE_STATUSES = [
  'Available',
  'OutOfStock',
  'PendingPrice',
  'Discontinued',
] as const;
export type ProductSaleStatus = (typeof PRODUCT_SALE_STATUSES)[number];

export const PAYMENT_METHODS = ['Cod', 'VietQr'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ORDER_OPERATIONAL_STATUSES = [
  'New',
  'Confirmed',
  'Packing',
  'HandedToCarrier',
  'Completed',
  'Cancelled',
  'Returned',
] as const;
export type OrderOperationalStatus = (typeof ORDER_OPERATIONAL_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'PendingCod',
  'PendingTransferConfirmation',
  'Paid',
  'CodCollectedPendingReconciliation',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const SHIPMENT_DELIVERY_STATUSES = [
  'WaybillPending',
  'WaybillCreated',
  'PickedUp',
  'InTransit',
  'OutForDelivery',
  'Delivered',
  'DeliveryFailed',
  'Returning',
  'Returned',
  'Cancelled',
] as const;
export type ShipmentDeliveryStatus = (typeof SHIPMENT_DELIVERY_STATUSES)[number];

export const COD_RECONCILIATION_STATUSES = [
  'NotApplicable',
  'PendingCollection',
  'CollectedByCarrier',
  'PendingReconciliation',
  'Settled',
  'ReturnIncurred',
] as const;
export type CodReconciliationStatus = (typeof COD_RECONCILIATION_STATUSES)[number];

export const RECONCILIATION_SOURCES = ['None', 'NhanhVn', 'DirectCarrier'] as const;
export type ReconciliationSource = (typeof RECONCILIATION_SOURCES)[number];

export const ORDER_ITEM_LINE_TYPES = ['Purchase', 'Gift'] as const;
export type OrderItemLineType = (typeof ORDER_ITEM_LINE_TYPES)[number];

export const INVENTORY_MOVEMENT_TYPES = [
  'InitialSeed',
  'Import',
  'Export',
  'Adjustment',
  'OrderDeduction',
  'OrderCancellationRestore',
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const STOCK_STATES = ['InStock', 'LowStock', 'OutOfStock'] as const;
export type StockState = (typeof STOCK_STATES)[number];

export const ALLOWED_UPLOAD_FOLDERS = [
  'cms',
  'guides',
  'reviews',
  'wholesale',
  'showcase',
  'products',
] as const;
export type UploadFolder = (typeof ALLOWED_UPLOAD_FOLDERS)[number];

export const PRODUCT_REVIEW_STATUSES = ['Pending', 'Published', 'Hidden'] as const;
export type ProductReviewStatus = (typeof PRODUCT_REVIEW_STATUSES)[number];

export type UsageNeed = string;
