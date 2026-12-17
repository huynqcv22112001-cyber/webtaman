import type {
  PaymentMethod,
  VietQrInstructionDto,
} from './checkout';

export type OrderOperationalStatus =
  | 'New'
  | 'Confirmed'
  | 'Packing'
  | 'HandedToCarrier'
  | 'Completed'
  | 'Cancelled'
  | 'Returned';

export type PaymentStatus =
  | 'PendingCod'
  | 'PendingTransferConfirmation'
  | 'Paid'
  | 'CodCollectedPendingReconciliation';

export type ShipmentDeliveryStatus =
  | 'WaybillCreated'
  | 'PickedUp'
  | 'InTransit'
  | 'OutForDelivery'
  | 'Delivered'
  | 'DeliveryFailed'
  | 'Returning'
  | 'Returned'
  | 'Cancelled';

export type CodReconciliationStatus =
  | 'NotApplicable'
  | 'PendingCollection'
  | 'CollectedByCarrier'
  | 'PendingReconciliation'
  | 'Settled'
  | 'ReturnIncurred';

export interface OrderLineItemDto {
  sku: string;
  productName: string;
  unitPriceVnd: number;
  quantity: number;
  lineType: 'Purchase' | 'Gift';
  lineTotalVnd: number;
}

export interface OrderStatusHistoryDto {
  status: OrderOperationalStatus;
  recordedAtUtc: string;
  updatedBySource: string;
  note: string | null;
}

export interface ShipmentDto {
  carrierName: string;
  trackingNumber: string;
  createdAtUtc: string;
  updatedAtUtc?: string;
  deliveryStatus?: ShipmentDeliveryStatus;
  carrierStatusCode?: string | null;
  carrierStatusLabel?: string | null;
  carrierUpdatedAtUtc?: string | null;
  codAmountVnd?: number;
  codReconciliationStatus?: CodReconciliationStatus;
  returnFeeVnd?: number;
  isActive?: boolean;
}

export interface OrderLookupRequest {
  publicOrderCode: string;
  recipientPhone: string;
}

export interface OrderLookupResponse {
  publicOrderCode: string;
  recipientName: string;
  shippingAddressSummary: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  createdAtUtc: string;
  items: OrderLineItemDto[];
  statusHistory: OrderStatusHistoryDto[];
  shipments: ShipmentDto[];
  vietQr?: VietQrInstructionDto | null;
  paidAmountVnd?: number;
  packageWeightGrams?: number | null;
  packageLengthCm?: number | null;
  packageWidthCm?: number | null;
  packageHeightCm?: number | null;
}
