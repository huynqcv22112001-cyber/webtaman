import { relations, sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import type {
  CodReconciliationStatus,
  InventoryMovementType,
  OrderItemLineType,
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ProductReviewStatus,
  ProductSaleStatus,
  ProductType,
  ReconciliationSource,
  ShipmentDeliveryStatus,
} from '../contracts/enums.ts';

export const STOREFRONT_SETTING_DEFAULT_ID = 'default';
export const WHOLESALE_SETTING_DEFAULT_ID = 'default';
export const ADMIN_DEFAULT_ROLE = 'Admin';

// 1. products
export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey().notNull(),
    sku: text('sku').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    type: text('type').$type<ProductType>().notNull(),
    usageNeedsJson: text('usage_needs_json').notNull().default('[]'),
    dimensionsLabel: text('dimensions_label'),
    shortDescription: text('short_description'),
    description: text('description'),
    usageGuide: text('usage_guide'),
    warrantyInfo: text('warranty_info'),
    suitableItemsJson: text('suitable_items_json').notNull().default('[]'),
    detailTabsJson: text('detail_tabs_json').notNull().default('[]'),
    priceVnd: integer('price_vnd'),
    isSamplePrice: integer('is_sample_price', { mode: 'boolean' }).notNull().default(false),
    saleStatus: text('sale_status').$type<ProductSaleStatus>().notNull().default('Available'),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(10),
    soldCountOffset: integer('sold_count_offset').notNull().default(0),
    displayOrder: integer('display_order').notNull().default(0),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    uniqueIndex('ux_products_sku').on(table.sku),
    uniqueIndex('ux_products_slug').on(table.slug),
    index('ix_products_type_display_order').on(table.type, table.displayOrder),
    check('ck_products_price_vnd_non_negative', sql`${table.priceVnd} IS NULL OR ${table.priceVnd} >= 0`),
    check('ck_products_stock_quantity_non_negative', sql`${table.stockQuantity} >= 0`),
    check('ck_products_low_stock_threshold_non_negative', sql`${table.lowStockThreshold} >= 0`),
    check('ck_products_sold_count_offset_non_negative', sql`${table.soldCountOffset} >= 0`),
  ],
);

// 2. product_images
export const productImages = sqliteTable(
  'product_images',
  {
    id: text('id').primaryKey().notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    imageUrl: text('image_url').notNull(),
    altText: text('alt_text').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('ix_product_images_product_id_sort_order').on(table.productId, table.sortOrder)],
);

// 3. combo_items
export const comboItems = sqliteTable(
  'combo_items',
  {
    comboSku: text('combo_sku')
      .notNull()
      .references(() => products.sku, { onDelete: 'cascade' }),
    componentSku: text('component_sku')
      .notNull()
      .references(() => products.sku, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    primaryKey({ name: 'pk_combo_items', columns: [table.comboSku, table.componentSku] }),
    index('ix_combo_items_component_sku').on(table.componentSku),
    check('ck_combo_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

// 4. inventory_movements
export const inventoryMovements = sqliteTable(
  'inventory_movements',
  {
    id: text('id').primaryKey().notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    productSku: text('product_sku').notNull(),
    movementType: text('movement_type').$type<InventoryMovementType>().notNull(),
    quantityDelta: integer('quantity_delta').notNull(),
    stockBefore: integer('stock_before').notNull(),
    stockAfter: integer('stock_after').notNull(),
    referenceCode: text('reference_code'),
    note: text('note'),
    createdBySource: text('created_by_source').notNull().default('system'),
    createdAtUtc: text('created_at_utc').notNull(),
  },
  (table) => [
    index('ix_inventory_movements_product_id_created_at_utc').on(
      table.productId,
      table.createdAtUtc,
    ),
    index('ix_inventory_movements_created_at_utc').on(table.createdAtUtc),
    check('ck_inventory_movements_stock_before_non_negative', sql`${table.stockBefore} >= 0`),
    check('ck_inventory_movements_stock_after_non_negative', sql`${table.stockAfter} >= 0`),
  ],
);

// 5. orders
export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey().notNull(),
    publicOrderCode: text('public_order_code').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    recipientName: text('recipient_name').notNull(),
    recipientPhone: text('recipient_phone').notNull(),
    provinceCode: text('province_code').notNull(),
    provinceName: text('province_name').notNull(),
    districtCode: text('district_code').notNull(),
    districtName: text('district_name').notNull(),
    wardCode: text('ward_code').notNull(),
    wardName: text('ward_name').notNull(),
    streetAddress: text('street_address').notNull(),
    note: text('note'),
    adAttributionJson: text('ad_attribution_json'),
    metaPurchasePayload: text('meta_purchase_payload'),
    metaNextAttemptUtc: text('meta_next_attempt_utc'),
    paymentMethod: text('payment_method').$type<PaymentMethod>().notNull(),
    subtotalVnd: integer('subtotal_vnd').notNull(),
    shippingFeeVnd: integer('shipping_fee_vnd').notNull(),
    totalVnd: integer('total_vnd').notNull(),
    paidAmountVnd: integer('paid_amount_vnd').notNull().default(0),
    payOsOrderCode: integer('payos_order_code'),
    payOsPaymentLinkId: text('payos_payment_link_id'),
    payOsCheckoutUrl: text('payos_checkout_url'),
    payOsQrCode: text('payos_qr_code'),
    paymentConfirmedAtUtc: text('payment_confirmed_at_utc'),
    paymentTransactionReference: text('payment_transaction_reference'),
    packageWeightGrams: integer('package_weight_grams'),
    packageLengthCm: integer('package_length_cm'),
    packageWidthCm: integer('package_width_cm'),
    packageHeightCm: integer('package_height_cm'),
    packageConfirmedAtUtc: text('package_confirmed_at_utc'),
    operationalStatus: text('operational_status')
      .$type<OrderOperationalStatus>()
      .notNull()
      .default('New'),
    paymentStatus: text('payment_status').$type<PaymentStatus>().notNull(),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    uniqueIndex('ux_orders_public_order_code').on(table.publicOrderCode),
    uniqueIndex('ux_orders_idempotency_key').on(table.idempotencyKey),
    uniqueIndex('ux_orders_payos_order_code')
      .on(table.payOsOrderCode)
      .where(sql`${table.payOsOrderCode} IS NOT NULL`),
    index('ix_orders_created_at_utc').on(table.createdAtUtc),
    index('ix_orders_meta_next_attempt_utc').on(table.metaNextAttemptUtc),
    check('ck_orders_subtotal_vnd_non_negative', sql`${table.subtotalVnd} >= 0`),
    check('ck_orders_shipping_fee_vnd_non_negative', sql`${table.shippingFeeVnd} >= 0`),
    check('ck_orders_total_vnd_non_negative', sql`${table.totalVnd} >= 0`),
    check('ck_orders_paid_amount_vnd_non_negative', sql`${table.paidAmountVnd} >= 0`),
  ],
);

// 6. order_items
export const orderItems = sqliteTable(
  'order_items',
  {
    id: text('id').primaryKey().notNull(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productSku: text('product_sku').notNull(),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    unitPriceVnd: integer('unit_price_vnd').notNull(),
    quantity: integer('quantity').notNull(),
    lineType: text('line_type').$type<OrderItemLineType>().notNull().default('Purchase'),
    lineTotalVnd: integer('line_total_vnd').notNull(),
  },
  (table) => [
    index('ix_order_items_order_id').on(table.orderId),
    check('ck_order_items_quantity_positive', sql`${table.quantity} > 0`),
    check('ck_order_items_unit_price_vnd_non_negative', sql`${table.unitPriceVnd} >= 0`),
    check('ck_order_items_line_total_vnd_non_negative', sql`${table.lineTotalVnd} >= 0`),
    check(
      'ck_order_items_gift_zero_price',
      sql`${table.lineType} <> 'Gift' OR ${table.unitPriceVnd} = 0`,
    ),
  ],
);

// 7. order_status_history
export const orderStatusHistory = sqliteTable(
  'order_status_history',
  {
    id: text('id').primaryKey().notNull(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').$type<OrderOperationalStatus>().notNull(),
    recordedAtUtc: text('recorded_at_utc').notNull(),
    updatedBySource: text('updated_by_source').notNull(),
    note: text('note'),
  },
  (table) => [
    index('ix_order_status_history_order_id_recorded_at_utc').on(
      table.orderId,
      table.recordedAtUtc,
    ),
  ],
);

// 8. shipments
export const shipments = sqliteTable(
  'shipments',
  {
    id: text('id').primaryKey().notNull(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    carrierId: integer('carrier_id'),
    carrierName: text('carrier_name').notNull(),
    carrierServiceId: integer('carrier_service_id'),
    carrierServiceName: text('carrier_service_name'),
    trackingNumber: text('tracking_number').notNull(),
    nhanhOrderId: text('nhanh_order_id'),
    externalOrderId: text('external_order_id'),
    idempotencyKey: text('idempotency_key'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    weightGrams: integer('weight_grams').notNull().default(0),
    lengthCm: integer('length_cm').notNull().default(0),
    widthCm: integer('width_cm').notNull().default(0),
    heightCm: integer('height_cm').notNull().default(0),
    codAmountVnd: integer('cod_amount_vnd').notNull().default(0),
    deliveryStatus: text('delivery_status')
      .$type<ShipmentDeliveryStatus>()
      .notNull()
      .default('WaybillCreated'),
    carrierStatusCode: text('carrier_status_code'),
    carrierStatusLabel: text('carrier_status_label'),
    carrierUpdatedAtUtc: text('carrier_updated_at_utc'),
    codCollectedAmountVnd: integer('cod_collected_amount_vnd').notNull().default(0),
    carrierShippingFeeVnd: integer('carrier_shipping_fee_vnd').notNull().default(0),
    carrierCodFeeVnd: integer('carrier_cod_fee_vnd').notNull().default(0),
    returnFeeVnd: integer('return_fee_vnd').notNull().default(0),
    codReconciliationStatus: text('cod_reconciliation_status')
      .$type<CodReconciliationStatus>()
      .notNull()
      .default('NotApplicable'),
    reconciliationSource: text('reconciliation_source')
      .$type<ReconciliationSource>()
      .notNull()
      .default('None'),
    bankStatementReference: text('bank_statement_reference'),
    reconciliationNote: text('reconciliation_note'),
    codCollectedAtUtc: text('cod_collected_at_utc'),
    reconciledAtUtc: text('reconciled_at_utc'),
    settledAtUtc: text('settled_at_utc'),
    labelPrintUrl: text('label_print_url'),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    index('ix_shipments_order_id').on(table.orderId),
    uniqueIndex('ux_shipments_order_id_active')
      .on(table.orderId)
      .where(sql`${table.isActive} = 1`),
    index('ix_shipments_tracking_number').on(table.trackingNumber),
    index('ix_shipments_nhanh_order_id')
      .on(table.nhanhOrderId)
      .where(sql`${table.nhanhOrderId} IS NOT NULL`),
    index('ix_shipments_external_order_id')
      .on(table.externalOrderId)
      .where(sql`${table.externalOrderId} IS NOT NULL`),
    check('ck_shipments_cod_amount_non_negative', sql`${table.codAmountVnd} >= 0`),
    check('ck_shipments_cod_collected_non_negative', sql`${table.codCollectedAmountVnd} >= 0`),
    check('ck_shipments_carrier_shipping_fee_non_negative', sql`${table.carrierShippingFeeVnd} >= 0`),
    check('ck_shipments_carrier_cod_fee_non_negative', sql`${table.carrierCodFeeVnd} >= 0`),
    check('ck_shipments_return_fee_non_negative', sql`${table.returnFeeVnd} >= 0`),
  ],
);

// 9. admin_users
export const adminUsers = sqliteTable(
  'admin_users',
  {
    id: text('id').primaryKey().notNull(),
    username: text('username').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default(ADMIN_DEFAULT_ROLE),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
    lastLoginAtUtc: text('last_login_at_utc'),
  },
  (table) => [uniqueIndex('ux_admin_users_username').on(table.username)],
);

// 10. storefront_settings
export const storefrontSettings = sqliteTable('storefront_settings', {
  id: text('id').primaryKey().notNull(),
  contentJson: text('content_json').notNull(),
  updatedAtUtc: text('updated_at_utc').notNull(),
});

// 11. info_pages
export const infoPages = sqliteTable(
  'info_pages',
  {
    id: text('id').primaryKey().notNull(),
    slug: text('slug').notNull(),
    navLabel: text('nav_label').notNull(),
    title: text('title').notNull(),
    eyebrow: text('eyebrow').notNull(),
    lead: text('lead').notNull(),
    approvalNotice: text('approval_notice'),
    sectionsJson: text('sections_json').notNull().default('[]'),
    sortOrder: integer('sort_order').notNull().default(0),
    isPublished: integer('is_published', { mode: 'boolean' }).notNull().default(true),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    uniqueIndex('ux_info_pages_slug').on(table.slug),
    index('ix_info_pages_sort_order').on(table.sortOrder),
  ],
);

// 12. wholesale_settings
export const wholesaleSettings = sqliteTable('wholesale_settings', {
  id: text('id').primaryKey().notNull(),
  heroEyebrow: text('hero_eyebrow').notNull(),
  heroTitle: text('hero_title').notNull(),
  heroSubtitle: text('hero_subtitle').notNull(),
  catalogHeading: text('catalog_heading').notNull(),
  catalogSubtitle: text('catalog_subtitle').notNull(),
  priceColumnLabel: text('price_column_label').notNull(),
  cartEyebrow: text('cart_eyebrow').notNull(),
  cartTitle: text('cart_title').notNull(),
  shippingFeeLabel: text('shipping_fee_label').notNull(),
  totalSubLabel: text('total_sub_label').notNull(),
  footnote: text('footnote').notNull(),
  checkoutEyebrow: text('checkout_eyebrow').notNull(),
  checkoutNotice: text('checkout_notice').notNull(),
  paymentBadgesJson: text('payment_badges_json').notNull().default('["VietQR","COD"]'),
  groupsJson: text('groups_json').notNull().default('[]'),
  updatedAtUtc: text('updated_at_utc').notNull(),
});

// 13. wholesale_tiers
export const wholesaleTiers = sqliteTable(
  'wholesale_tiers',
  {
    id: text('id').primaryKey().notNull(),
    tierKey: text('tier_key').notNull(),
    label: text('label').notNull(),
    rangeLabel: text('range_label').notNull(),
    description: text('description').notNull(),
    minQuantity: integer('min_quantity').notNull(),
    shippingFeeVnd: integer('shipping_fee_vnd').notNull(),
    isFreeShipping: integer('is_free_shipping', { mode: 'boolean' }).notNull().default(false),
    noticeReached: text('notice_reached'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    uniqueIndex('ux_wholesale_tiers_tier_key').on(table.tierKey),
    index('ix_wholesale_tiers_active_min_quantity').on(table.isActive, table.minQuantity),
    check('ck_wholesale_tiers_min_quantity_positive', sql`${table.minQuantity} >= 1`),
    check('ck_wholesale_tiers_shipping_fee_non_negative', sql`${table.shippingFeeVnd} >= 0`),
  ],
);

// 14. wholesale_products
export const wholesaleProducts = sqliteTable(
  'wholesale_products',
  {
    id: text('id').primaryKey().notNull(),
    sku: text('sku').notNull(),
    groupId: text('group_id').notNull(),
    name: text('name').notNull(),
    unit: text('unit').notNull(),
    imageUrl: text('image_url').notNull(),
    defaultPriceVnd: integer('default_price_vnd').notNull(),
    tierPricesJson: text('tier_prices_json').notNull().default('{}'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    uniqueIndex('ux_wholesale_products_sku').on(table.sku),
    index('ix_wholesale_products_group_sort_order').on(table.groupId, table.sortOrder),
    check('ck_wholesale_products_default_price_non_negative', sql`${table.defaultPriceVnd} >= 0`),
  ],
);

// 15. wholesale_sample_orders
export const wholesaleSampleOrders = sqliteTable(
  'wholesale_sample_orders',
  {
    id: text('id').primaryKey().notNull(),
    code: text('code').notNull(),
    requestHash: text('request_hash').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
    method: text('method').notNull(),
    totalVnd: integer('total_vnd').notNull(),
    createdAtUtc: text('created_at_utc').notNull(),
  },
  (table) => [
    uniqueIndex('ux_wholesale_sample_orders_code').on(table.code),
    index('ix_wholesale_sample_orders_created_at_utc').on(table.createdAtUtc),
    check('ck_wholesale_sample_orders_total_vnd_non_negative', sql`${table.totalVnd} >= 0`),
  ],
);

// 16. product_reviews
export const productReviews = sqliteTable(
  'product_reviews',
  {
    id: text('id').primaryKey().notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    orderId: text('order_id').references(() => orders.id, { onDelete: 'set null' }),
    orderCodeSnapshot: text('order_code_snapshot'),
    reviewerName: text('reviewer_name').notNull(),
    reviewerPhone: text('reviewer_phone'),
    rating: integer('rating').notNull(),
    variantLabel: text('variant_label'),
    comment: text('comment').notNull().default(''),
    imagesJson: text('images_json').notNull().default('[]'),
    isVerifiedPurchase: integer('is_verified_purchase', { mode: 'boolean' })
      .notNull()
      .default(false),
    helpfulCount: integer('helpful_count').notNull().default(0),
    status: text('status').$type<ProductReviewStatus>().notNull().default('Pending'),
    shopReply: text('shop_reply'),
    shopRepliedAtUtc: text('shop_replied_at_utc'),
    createdAtUtc: text('created_at_utc').notNull(),
    updatedAtUtc: text('updated_at_utc').notNull(),
  },
  (table) => [
    index('ix_product_reviews_product_status_created').on(
      table.productId,
      table.status,
      table.createdAtUtc,
    ),
    index('ix_product_reviews_status_created').on(table.status, table.createdAtUtc),
    uniqueIndex('ux_product_reviews_order_product')
      .on(table.orderId, table.productId)
      .where(sql`${table.orderId} IS NOT NULL`),
    check('ck_product_reviews_rating_range', sql`${table.rating} >= 1 AND ${table.rating} <= 5`),
    check('ck_product_reviews_helpful_non_negative', sql`${table.helpfulCount} >= 0`),
    check(
      'ck_product_reviews_status_valid',
      sql`${table.status} IN ('Pending', 'Published', 'Hidden')`,
    ),
  ],
);

// Drizzle relational definitions
export const productsRelations = relations(products, ({ many }) => ({
  images: many(productImages),
  comboComponents: many(comboItems, { relationName: 'comboProduct' }),
  usedInCombos: many(comboItems, { relationName: 'componentProduct' }),
  inventoryMovements: many(inventoryMovements),
  reviews: many(productReviews),
}));

export const productReviewsRelations = relations(productReviews, ({ one }) => ({
  product: one(products, {
    fields: [productReviews.productId],
    references: [products.id],
  }),
  order: one(orders, {
    fields: [productReviews.orderId],
    references: [orders.id],
  }),
}));

export const productImagesRelations = relations(productImages, ({ one }) => ({
  product: one(products, {
    fields: [productImages.productId],
    references: [products.id],
  }),
}));

export const comboItemsRelations = relations(comboItems, ({ one }) => ({
  comboProduct: one(products, {
    fields: [comboItems.comboSku],
    references: [products.sku],
    relationName: 'comboProduct',
  }),
  componentProduct: one(products, {
    fields: [comboItems.componentSku],
    references: [products.sku],
    relationName: 'componentProduct',
  }),
}));

export const inventoryMovementsRelations = relations(inventoryMovements, ({ one }) => ({
  product: one(products, {
    fields: [inventoryMovements.productId],
    references: [products.id],
  }),
}));

export const ordersRelations = relations(orders, ({ many }) => ({
  items: many(orderItems),
  statusHistory: many(orderStatusHistory),
  shipments: many(shipments),
  reviews: many(productReviews),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));

export const orderStatusHistoryRelations = relations(orderStatusHistory, ({ one }) => ({
  order: one(orders, {
    fields: [orderStatusHistory.orderId],
    references: [orders.id],
  }),
}));

export const shipmentsRelations = relations(shipments, ({ one }) => ({
  order: one(orders, {
    fields: [shipments.orderId],
    references: [orders.id],
  }),
}));

export const schema = {
  products,
  productImages,
  comboItems,
  inventoryMovements,
  orders,
  orderItems,
  orderStatusHistory,
  shipments,
  adminUsers,
  storefrontSettings,
  infoPages,
  wholesaleSettings,
  wholesaleTiers,
  wholesaleProducts,
  wholesaleSampleOrders,
  productReviews,
  productsRelations,
  productReviewsRelations,
  productImagesRelations,
  comboItemsRelations,
  inventoryMovementsRelations,
  ordersRelations,
  orderItemsRelations,
  orderStatusHistoryRelations,
  shipmentsRelations,
};

export const ALL_TABLE_NAMES = [
  'products',
  'product_images',
  'combo_items',
  'inventory_movements',
  'orders',
  'order_items',
  'order_status_history',
  'shipments',
  'admin_users',
  'storefront_settings',
  'info_pages',
  'wholesale_settings',
  'wholesale_tiers',
  'wholesale_products',
  'wholesale_sample_orders',
  'product_reviews',
] as const;

export type TableName = (typeof ALL_TABLE_NAMES)[number];

// Inferred Select / Insert row types for all 15 tables
export type ProductRow = typeof products.$inferSelect;
export type NewProductRow = typeof products.$inferInsert;

export type ProductImageRow = typeof productImages.$inferSelect;
export type NewProductImageRow = typeof productImages.$inferInsert;

export type ComboItemRow = typeof comboItems.$inferSelect;
export type NewComboItemRow = typeof comboItems.$inferInsert;

export type InventoryMovementRow = typeof inventoryMovements.$inferSelect;
export type NewInventoryMovementRow = typeof inventoryMovements.$inferInsert;

export type OrderRow = typeof orders.$inferSelect;
export type NewOrderRow = typeof orders.$inferInsert;

export type OrderItemRow = typeof orderItems.$inferSelect;
export type NewOrderItemRow = typeof orderItems.$inferInsert;

export type OrderStatusHistoryRow = typeof orderStatusHistory.$inferSelect;
export type NewOrderStatusHistoryRow = typeof orderStatusHistory.$inferInsert;

export type ShipmentRow = typeof shipments.$inferSelect;
export type NewShipmentRow = typeof shipments.$inferInsert;

export type AdminUserRow = typeof adminUsers.$inferSelect;
export type NewAdminUserRow = typeof adminUsers.$inferInsert;

export type StorefrontSettingRow = typeof storefrontSettings.$inferSelect;
export type NewStorefrontSettingRow = typeof storefrontSettings.$inferInsert;

export type InfoPageRow = typeof infoPages.$inferSelect;
export type NewInfoPageRow = typeof infoPages.$inferInsert;

export type WholesaleSettingRow = typeof wholesaleSettings.$inferSelect;
export type NewWholesaleSettingRow = typeof wholesaleSettings.$inferInsert;

export type WholesaleTierRow = typeof wholesaleTiers.$inferSelect;
export type NewWholesaleTierRow = typeof wholesaleTiers.$inferInsert;

export type WholesaleProductRow = typeof wholesaleProducts.$inferSelect;
export type NewWholesaleProductRow = typeof wholesaleProducts.$inferInsert;

export type WholesaleSampleOrderRow = typeof wholesaleSampleOrders.$inferSelect;
export type NewWholesaleSampleOrderRow = typeof wholesaleSampleOrders.$inferInsert;

export type ProductReviewRow = typeof productReviews.$inferSelect;
export type NewProductReviewRow = typeof productReviews.$inferInsert;
