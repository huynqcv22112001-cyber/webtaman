import type {
  CodReconciliationStatus,
  InventoryMovementType,
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSaleStatus,
  ProductType,
  ReconciliationSource,
  ShipmentDeliveryStatus,
  StockState,
} from '@/shared/types';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export const ORDER_STATUS_META: Record<
  OrderOperationalStatus,
  { label: string; shortLabel: string; tone: BadgeTone; description: string }
> = {
  New: {
    label: 'Đơn mới',
    shortLabel: 'Mới',
    tone: 'info',
    description: 'Khách vừa đặt, chờ nhân viên xác nhận đơn và địa chỉ.',
  },
  Confirmed: {
    label: 'Đã xác nhận',
    shortLabel: 'Đã xác nhận',
    tone: 'info',
    description: 'Đơn hợp lệ, sẵn sàng chuyển sang kho đóng gói.',
  },
  Packing: {
    label: 'Đang đóng gói',
    shortLabel: 'Đóng gói',
    tone: 'warning',
    description: 'Kho đang soạn hàng, kiểm đủ túi lẻ và bơm quà 0 ₫ nếu đạt ngưỡng.',
  },
  HandedToCarrier: {
    label: 'Đã bàn giao vận chuyển',
    shortLabel: 'Đang giao',
    tone: 'warning',
    description: 'Đã giao cho đơn vị vận chuyển và cập nhật mã vận đơn.',
  },
  Completed: {
    label: 'Hoàn tất',
    shortLabel: 'Hoàn tất',
    tone: 'success',
    description: 'Khách đã nhận hàng và hoàn tất quy trình vận hành.',
  },
  Cancelled: {
    label: 'Đã hủy',
    shortLabel: 'Đã hủy',
    tone: 'danger',
    description: 'Đơn đã hủy, không tiếp tục giao hàng.',
  },
  Returned: {
    label: 'Hoàn hàng',
    shortLabel: 'Hoàn hàng',
    tone: 'danger',
    description: 'Giao thất bại và hoàn hàng về kho Tâm An, cần theo dõi phí phát sinh.',
  },
};

export const ORDER_STATUS_ORDER: OrderOperationalStatus[] = [
  'New',
  'Confirmed',
  'Packing',
  'HandedToCarrier',
  'Completed',
  'Returned',
  'Cancelled',
];

/**
 * Mirrors backend OrderStatusTransitions.cs rules.
 */
export const ALLOWED_NEXT_ORDER_STATUSES: Record<
  OrderOperationalStatus,
  OrderOperationalStatus[]
> = {
  New: ['Confirmed', 'Cancelled'],
  Confirmed: ['Packing', 'Cancelled'],
  Packing: ['HandedToCarrier', 'Cancelled'],
  HandedToCarrier: ['Completed', 'Returned'],
  Completed: [],
  Returned: [],
  Cancelled: [],
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; shortLabel: string; tone: BadgeTone }
> = {
  PendingCod: {
    label: 'Chờ thu hộ COD',
    shortLabel: 'Chờ thu COD',
    tone: 'neutral',
  },
  PendingTransferConfirmation: {
    label: 'Chờ thanh toán VietQR',
    shortLabel: 'Chờ TT VietQR',
    tone: 'warning',
  },
  CodCollectedPendingReconciliation: {
    label: 'Đã thu COD · Chờ đối soát',
    shortLabel: 'Chờ đối soát COD',
    tone: 'warning',
  },
  Paid: {
    label: 'Đã thanh toán',
    shortLabel: 'Đã thanh toán',
    tone: 'success',
  },
};

export const SHIPMENT_DELIVERY_STATUS_META: Record<
  ShipmentDeliveryStatus,
  { label: string; tone: BadgeTone }
> = {
  WaybillPending: { label: 'Đang tạo vận đơn', tone: 'warning' },
  WaybillCreated: { label: 'Đã tạo vận đơn', tone: 'info' },
  PickedUp: { label: 'Hãng đã lấy hàng', tone: 'info' },
  InTransit: { label: 'Đang trung chuyển', tone: 'warning' },
  OutForDelivery: { label: 'Đang giao tới khách', tone: 'warning' },
  Delivered: { label: 'Giao thành công', tone: 'success' },
  DeliveryFailed: { label: 'Giao thất bại', tone: 'danger' },
  Returning: { label: 'Đang hoàn hàng', tone: 'danger' },
  Returned: { label: 'Đã hoàn hàng', tone: 'danger' },
  Cancelled: { label: 'Đã hủy vận đơn', tone: 'neutral' },
};

export const COD_RECONCILIATION_STATUS_META: Record<
  CodReconciliationStatus,
  { label: string; tone: BadgeTone }
> = {
  NotApplicable: { label: 'Không thu hộ (COD = 0đ)', tone: 'success' },
  PendingCollection: { label: 'Chờ hãng thu COD', tone: 'neutral' },
  CollectedByCarrier: { label: 'Hãng đã thu COD', tone: 'warning' },
  PendingReconciliation: { label: 'Chờ đối soát COD', tone: 'warning' },
  Settled: { label: 'Tiền COD đã về tài khoản', tone: 'success' },
  ReturnIncurred: { label: 'Hoàn hàng · Theo dõi phí', tone: 'danger' },
};

export const RECONCILIATION_SOURCE_META: Record<ReconciliationSource, string> = {
  None: 'Không áp dụng',
  NhanhVn: 'Đối soát với Nhanh.vn (bảng giá Nhanh.vn)',
  DirectCarrier: 'Đối soát trực tiếp với hãng (tài khoản vận chuyển riêng)',
};

export const PAYMENT_METHOD_META: Record<
  PaymentMethod,
  { label: string; shortLabel: string; tone: BadgeTone }
> = {
  Cod: {
    label: 'Thanh toán khi nhận hàng (COD)',
    shortLabel: 'COD',
    tone: 'neutral',
  },
  VietQr: {
    label: 'Chuyển khoản VietQR',
    shortLabel: 'VietQR',
    tone: 'info',
  },
};

export const PRODUCT_TYPE_META: Record<
  ProductType,
  { label: string; tone: BadgeTone }
> = {
  Combo: { label: 'Combo', tone: 'info' },
  SingleBag: { label: 'Túi lẻ', tone: 'neutral' },
  Pump: { label: 'Bơm hút', tone: 'success' },
  Accessory: { label: 'Phụ kiện', tone: 'warning' },
};

export const PRODUCT_SALE_STATUS_META: Record<
  ProductSaleStatus,
  { label: string; tone: BadgeTone }
> = {
  Available: { label: 'Đang mở bán', tone: 'success' },
  OutOfStock: { label: 'Tạm hết hàng', tone: 'danger' },
  PendingPrice: { label: 'Chờ duyệt giá', tone: 'warning' },
  Discontinued: { label: 'Ngừng kinh doanh', tone: 'neutral' },
};

export const USAGE_NEED_META: Record<string, string> = {
  bedding: 'Cất chăn ga',
  wardrobe: 'Dọn tủ quần áo',
  travel: 'Du lịch',
};

export const STOCK_STATE_META: Record<
  StockState,
  { label: string; shortLabel: string; tone: BadgeTone }
> = {
  InStock: { label: 'Còn hàng ổn định', shortLabel: 'Còn hàng', tone: 'success' },
  LowStock: { label: 'Sắp hết hàng', shortLabel: 'Sắp hết', tone: 'warning' },
  OutOfStock: { label: 'Hết hàng (0)', shortLabel: 'Hết hàng', tone: 'danger' },
};

export const INVENTORY_MOVEMENT_TYPE_META: Record<
  InventoryMovementType,
  { label: string; tone: BadgeTone }
> = {
  InitialSeed: { label: 'Khởi tạo tồn kho', tone: 'neutral' },
  Import: { label: 'Nhập hàng vào kho', tone: 'success' },
  Export: { label: 'Xuất kho / Hủy lỗi', tone: 'warning' },
  Adjustment: { label: 'Kiểm kê kho', tone: 'info' },
  OrderDeduction: { label: 'Trừ tự động theo đơn', tone: 'danger' },
  OrderCancellationRestore: { label: 'Hoàn kho do hủy đơn', tone: 'success' },
};

export function formatMovementActorLabel(source: string | null | undefined): string {
  const normalized = (source ?? '').trim().toLowerCase();
  if (!normalized) return 'Hệ thống';
  if (normalized.includes('order') || normalized.includes('checkout') || normalized.includes('cancel')) {
    return 'Hệ thống đơn hàng';
  }
  if (normalized.includes('seed')) {
    return 'Khởi tạo dữ liệu';
  }
  if (normalized.includes('admin')) {
    return 'Quản trị viên';
  }
  return source ?? 'Hệ thống';
}
