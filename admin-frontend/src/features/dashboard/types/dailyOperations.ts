import type {
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSaleStatus,
  ProductType,
} from '@/shared/types';

export type StockAlertGroup = 'Shortage' | 'Overstock';
export type StockAlertType = 'OutOfStock' | 'LowStock' | 'Overstock';
export type StockAlertRecommendedAction =
  | 'Restock'
  | 'ClearanceOrExport'
  | 'SetPriceAndOpen';

export interface AdminDailyRevenueChannelDto {
  paymentMethod: PaymentMethod;
  ordersCount: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  revenueVnd: number;
  paidRevenueVnd: number;
}

export interface AdminTodayRevenueSummaryDto {
  dateLabel: string;
  fromUtc: string;
  toUtc: string;
  totalOrdersCount: number;
  validOrdersCount: number;
  pendingOrdersCount: number;
  handedToCarrierCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  grossRevenueVnd: number;
  subtotalRevenueVnd: number;
  shippingFeeRevenueVnd: number;
  paidRevenueVnd: number;
  unpaidRevenueVnd: number;
  cancelledValueVnd: number;
  averageOrderValueVnd: number;
  totalItemsSold: number;
  paymentBreakdown: AdminDailyRevenueChannelDto[];
}

export interface AdminTodayOrderItemDto {
  id: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  itemsCount: number;
  itemsPreview: string;
  trackingNumber: string | null;
  createdAtUtc: string;
}

export interface AdminTopTodayItemDto {
  rank: number;
  productId: string | null;
  sku: string;
  productName: string;
  type: ProductType | null;
  dimensionsLabel: string | null;
  primaryImageUrl: string | null;
  quantitySold: number;
  ordersCount: number;
  revenueVnd: number;
  revenueSharePercent: number;
  currentStockQuantity: number | null;
  lowStockThreshold: number | null;
  saleStatus: ProductSaleStatus | null;
}

export interface AdminStockAlertItemDto {
  productId: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  primaryImageUrl: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  soldToday: number;
  soldLast7Days: number;
  estimatedStockValueVnd: number;
  alertGroup: StockAlertGroup;
  alertType: StockAlertType;
  recommendedAction: StockAlertRecommendedAction;
  suggestedRestockQuantity: number;
  reason: string;
  updatedAtUtc: string;
}

export interface AdminStockAlertsSummaryDto {
  outOfStockCount: number;
  lowStockCount: number;
  shortageCount: number;
  overstockCount: number;
  overstockUnits: number;
  overstockValueVnd: number;
  totalAttentionCount: number;
  items: AdminStockAlertItemDto[];
}

export interface AdminDailyOperationsDto {
  revenue: AdminTodayRevenueSummaryDto;
  todayOrders: AdminTodayOrderItemDto[];
  topItemsToday: AdminTopTodayItemDto[];
  stockAlerts: AdminStockAlertsSummaryDto;
}

export interface QuickUpdateProductPricingStatusRequest {
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
}
