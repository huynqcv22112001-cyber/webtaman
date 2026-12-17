export type ProductType = 'Combo' | 'SingleBag' | 'Pump' | 'Accessory';

export type UsageNeed = string;

export type ProductSaleStatus = 'Available' | 'OutOfStock' | 'PendingPrice' | 'Discontinued';

export interface ProductImageDto {
  imageUrl: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductSuitableItemDto {
  icon: string;
  label: string;
}

export interface ProductDetailTabDto {
  id: string;
  title: string;
  content: string;
}

export interface ComboComponentDto {
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  quantity: number;
  sortOrder?: number;
  stockQuantity?: number;
}

export interface ProductSummaryDto {
  id: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  usageNeeds: UsageNeed[];
  dimensionsLabel: string | null;
  shortDescription: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  stockQuantity: number;
  displayOrder: number;
  primaryImage: ProductImageDto | null;
  comboComponents?: ComboComponentDto[];
  suitableItems?: ProductSuitableItemDto[];
}

export interface ProductDetailDto extends ProductSummaryDto {
  description: string | null;
  usageGuide: string | null;
  warrantyInfo: string | null;
  images: ProductImageDto[];
  comboComponents: ComboComponentDto[];
  relatedProducts?: ProductSummaryDto[];
  detailTabs?: ProductDetailTabDto[];
}

export interface ProductListResponse {
  items: ProductSummaryDto[];
  totalCount: number;
}
