/**
 * Exact copy of `packages/core/migrations/0001_initial.sql` exported as a pure string constant
 * so tests, CLI tools, and Workers runtime code can reference it without `node:fs`.
 * Verified for exact equality against `migrations/0001_initial.sql` in `tests/db/schemaAndSeed.test.ts`.
 */
export const INITIAL_MIGRATION_SQL = `-- Tâm An StoreWeb & Admin Console — Cloudflare D1 (SQLite) Initial Schema
-- 15 tables mirrored 1:1 from StoreDbContext (ASP.NET Core / PostgreSQL)
-- Cloudflare D1 wraps each migration file in an implicit transaction automatically.

PRAGMA foreign_keys = ON;

-- 1. products
CREATE TABLE IF NOT EXISTS products (
    id                  TEXT    PRIMARY KEY NOT NULL,
    sku                 TEXT    NOT NULL,
    slug                TEXT    NOT NULL,
    name                TEXT    NOT NULL,
    type                TEXT    NOT NULL,
    usage_needs_json    TEXT    NOT NULL DEFAULT '[]',
    dimensions_label    TEXT    NULL,
    short_description   TEXT    NULL,
    description         TEXT    NULL,
    usage_guide         TEXT    NULL,
    warranty_info       TEXT    NULL,
    suitable_items_json TEXT    NOT NULL DEFAULT '[]',
    detail_tabs_json    TEXT    NOT NULL DEFAULT '[]',
    price_vnd           INTEGER NULL,
    is_sample_price     INTEGER NOT NULL DEFAULT 0,
    sale_status         TEXT    NOT NULL DEFAULT 'Available',
    stock_quantity      INTEGER NOT NULL DEFAULT 0,
    low_stock_threshold INTEGER NOT NULL DEFAULT 10,
    display_order       INTEGER NOT NULL DEFAULT 0,
    created_at_utc      TEXT    NOT NULL,
    updated_at_utc      TEXT    NOT NULL,
    CONSTRAINT ck_products_price_vnd_non_negative CHECK (price_vnd IS NULL OR price_vnd >= 0),
    CONSTRAINT ck_products_stock_quantity_non_negative CHECK (stock_quantity >= 0),
    CONSTRAINT ck_products_low_stock_threshold_non_negative CHECK (low_stock_threshold >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_products_sku ON products (sku);
CREATE UNIQUE INDEX IF NOT EXISTS ux_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS ix_products_type_display_order ON products (type, display_order);

-- 2. product_images
CREATE TABLE IF NOT EXISTS product_images (
    id          TEXT    PRIMARY KEY NOT NULL,
    product_id  TEXT    NOT NULL,
    image_url   TEXT    NOT NULL,
    alt_text    TEXT    NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    is_primary  INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_product_images_products_product_id
        FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_product_images_product_id_sort_order
    ON product_images (product_id, sort_order);

-- 3. combo_items
CREATE TABLE IF NOT EXISTS combo_items (
    combo_sku     TEXT    NOT NULL,
    component_sku TEXT    NOT NULL,
    quantity      INTEGER NOT NULL,
    sort_order    INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT pk_combo_items PRIMARY KEY (combo_sku, component_sku),
    CONSTRAINT ck_combo_items_quantity_positive CHECK (quantity > 0),
    CONSTRAINT fk_combo_items_products_combo_sku
        FOREIGN KEY (combo_sku) REFERENCES products (sku) ON DELETE CASCADE,
    CONSTRAINT fk_combo_items_products_component_sku
        FOREIGN KEY (component_sku) REFERENCES products (sku) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_combo_items_component_sku
    ON combo_items (component_sku);

-- 4. inventory_movements
CREATE TABLE IF NOT EXISTS inventory_movements (
    id                TEXT    PRIMARY KEY NOT NULL,
    product_id        TEXT    NOT NULL,
    product_sku       TEXT    NOT NULL,
    movement_type     TEXT    NOT NULL,
    quantity_delta    INTEGER NOT NULL,
    stock_before      INTEGER NOT NULL,
    stock_after       INTEGER NOT NULL,
    reference_code    TEXT    NULL,
    note              TEXT    NULL,
    created_by_source TEXT    NOT NULL DEFAULT 'system',
    created_at_utc    TEXT    NOT NULL,
    CONSTRAINT ck_inventory_movements_stock_before_non_negative CHECK (stock_before >= 0),
    CONSTRAINT ck_inventory_movements_stock_after_non_negative CHECK (stock_after >= 0),
    CONSTRAINT fk_inventory_movements_products_product_id
        FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_inventory_movements_product_id_created_at_utc
    ON inventory_movements (product_id, created_at_utc);
CREATE INDEX IF NOT EXISTS ix_inventory_movements_created_at_utc
    ON inventory_movements (created_at_utc);

-- 5. orders
CREATE TABLE IF NOT EXISTS orders (
    id                            TEXT    PRIMARY KEY NOT NULL,
    public_order_code             TEXT    NOT NULL,
    idempotency_key               TEXT    NOT NULL,
    request_hash                  TEXT    NOT NULL,
    recipient_name                TEXT    NOT NULL,
    recipient_phone               TEXT    NOT NULL,
    province_code                 TEXT    NOT NULL,
    province_name                 TEXT    NOT NULL,
    district_code                 TEXT    NOT NULL,
    district_name                 TEXT    NOT NULL,
    ward_code                     TEXT    NOT NULL,
    ward_name                     TEXT    NOT NULL,
    street_address                TEXT    NOT NULL,
    note                          TEXT    NULL,
    ad_attribution_json           TEXT    NULL,
    meta_purchase_payload         TEXT    NULL,
    meta_next_attempt_utc         TEXT    NULL,
    payment_method                TEXT    NOT NULL,
    subtotal_vnd                  INTEGER NOT NULL,
    shipping_fee_vnd              INTEGER NOT NULL,
    total_vnd                     INTEGER NOT NULL,
    paid_amount_vnd               INTEGER NOT NULL DEFAULT 0,
    payos_order_code              INTEGER NULL,
    payos_payment_link_id         TEXT    NULL,
    payos_checkout_url            TEXT    NULL,
    payos_qr_code                 TEXT    NULL,
    payment_confirmed_at_utc      TEXT    NULL,
    payment_transaction_reference TEXT    NULL,
    package_weight_grams          INTEGER NULL,
    package_length_cm             INTEGER NULL,
    package_width_cm              INTEGER NULL,
    package_height_cm             INTEGER NULL,
    package_confirmed_at_utc      TEXT    NULL,
    operational_status            TEXT    NOT NULL DEFAULT 'New',
    payment_status                TEXT    NOT NULL,
    created_at_utc                TEXT    NOT NULL,
    updated_at_utc                TEXT    NOT NULL,
    CONSTRAINT ck_orders_subtotal_vnd_non_negative CHECK (subtotal_vnd >= 0),
    CONSTRAINT ck_orders_shipping_fee_vnd_non_negative CHECK (shipping_fee_vnd >= 0),
    CONSTRAINT ck_orders_total_vnd_non_negative CHECK (total_vnd >= 0),
    CONSTRAINT ck_orders_paid_amount_vnd_non_negative CHECK (paid_amount_vnd >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_public_order_code
    ON orders (public_order_code);
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_idempotency_key
    ON orders (idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_payos_order_code
    ON orders (payos_order_code) WHERE payos_order_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_orders_created_at_utc
    ON orders (created_at_utc);
CREATE INDEX IF NOT EXISTS ix_orders_meta_next_attempt_utc
    ON orders (meta_next_attempt_utc);

-- 6. order_items
CREATE TABLE IF NOT EXISTS order_items (
    id                    TEXT    PRIMARY KEY NOT NULL,
    order_id              TEXT    NOT NULL,
    product_sku           TEXT    NOT NULL,
    product_name_snapshot TEXT    NOT NULL,
    unit_price_vnd        INTEGER NOT NULL,
    quantity              INTEGER NOT NULL,
    line_type             TEXT    NOT NULL DEFAULT 'Purchase',
    line_total_vnd        INTEGER NOT NULL,
    CONSTRAINT ck_order_items_quantity_positive CHECK (quantity > 0),
    CONSTRAINT ck_order_items_unit_price_vnd_non_negative CHECK (unit_price_vnd >= 0),
    CONSTRAINT ck_order_items_line_total_vnd_non_negative CHECK (line_total_vnd >= 0),
    CONSTRAINT ck_order_items_gift_zero_price CHECK (line_type <> 'Gift' OR unit_price_vnd = 0),
    CONSTRAINT fk_order_items_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_order_items_order_id
    ON order_items (order_id);

-- 7. order_status_history
CREATE TABLE IF NOT EXISTS order_status_history (
    id                TEXT PRIMARY KEY NOT NULL,
    order_id          TEXT NOT NULL,
    status            TEXT NOT NULL,
    recorded_at_utc   TEXT NOT NULL,
    updated_by_source TEXT NOT NULL,
    note              TEXT NULL,
    CONSTRAINT fk_order_status_history_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_order_status_history_order_id_recorded_at_utc
    ON order_status_history (order_id, recorded_at_utc);

-- 8. shipments
CREATE TABLE IF NOT EXISTS shipments (
    id                        TEXT    PRIMARY KEY NOT NULL,
    order_id                  TEXT    NOT NULL,
    carrier_id                INTEGER NULL,
    carrier_name              TEXT    NOT NULL,
    carrier_service_id        INTEGER NULL,
    carrier_service_name      TEXT    NULL,
    tracking_number           TEXT    NOT NULL,
    nhanh_order_id            TEXT    NULL,
    external_order_id         TEXT    NULL,
    idempotency_key           TEXT    NULL,
    is_active                 INTEGER NOT NULL DEFAULT 1,
    weight_grams              INTEGER NOT NULL DEFAULT 0,
    length_cm                 INTEGER NOT NULL DEFAULT 0,
    width_cm                  INTEGER NOT NULL DEFAULT 0,
    height_cm                 INTEGER NOT NULL DEFAULT 0,
    cod_amount_vnd            INTEGER NOT NULL DEFAULT 0,
    delivery_status           TEXT    NOT NULL DEFAULT 'WaybillCreated',
    carrier_status_code       TEXT    NULL,
    carrier_status_label      TEXT    NULL,
    carrier_updated_at_utc    TEXT    NULL,
    cod_collected_amount_vnd  INTEGER NOT NULL DEFAULT 0,
    carrier_shipping_fee_vnd  INTEGER NOT NULL DEFAULT 0,
    carrier_cod_fee_vnd       INTEGER NOT NULL DEFAULT 0,
    return_fee_vnd            INTEGER NOT NULL DEFAULT 0,
    cod_reconciliation_status TEXT    NOT NULL DEFAULT 'NotApplicable',
    reconciliation_source     TEXT    NOT NULL DEFAULT 'None',
    bank_statement_reference  TEXT    NULL,
    reconciliation_note       TEXT    NULL,
    cod_collected_at_utc      TEXT    NULL,
    reconciled_at_utc         TEXT    NULL,
    settled_at_utc            TEXT    NULL,
    label_print_url           TEXT    NULL,
    created_at_utc            TEXT    NOT NULL,
    updated_at_utc            TEXT    NOT NULL,
    CONSTRAINT ck_shipments_cod_amount_non_negative CHECK (cod_amount_vnd >= 0),
    CONSTRAINT ck_shipments_cod_collected_non_negative CHECK (cod_collected_amount_vnd >= 0),
    CONSTRAINT ck_shipments_carrier_shipping_fee_non_negative CHECK (carrier_shipping_fee_vnd >= 0),
    CONSTRAINT ck_shipments_carrier_cod_fee_non_negative CHECK (carrier_cod_fee_vnd >= 0),
    CONSTRAINT ck_shipments_return_fee_non_negative CHECK (return_fee_vnd >= 0),
    CONSTRAINT fk_shipments_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_shipments_order_id
    ON shipments (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_shipments_order_id_active
    ON shipments (order_id) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS ix_shipments_tracking_number
    ON shipments (tracking_number);
CREATE INDEX IF NOT EXISTS ix_shipments_nhanh_order_id
    ON shipments (nhanh_order_id) WHERE nhanh_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_shipments_external_order_id
    ON shipments (external_order_id) WHERE external_order_id IS NOT NULL;

-- 9. admin_users
CREATE TABLE IF NOT EXISTS admin_users (
    id                TEXT    PRIMARY KEY NOT NULL,
    username          TEXT    NOT NULL,
    display_name      TEXT    NOT NULL,
    password_hash     TEXT    NOT NULL,
    role              TEXT    NOT NULL DEFAULT 'Admin',
    is_active         INTEGER NOT NULL DEFAULT 1,
    created_at_utc    TEXT    NOT NULL,
    updated_at_utc    TEXT    NOT NULL,
    last_login_at_utc TEXT    NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_admin_users_username
    ON admin_users (username);

-- 10. storefront_settings
CREATE TABLE IF NOT EXISTS storefront_settings (
    id             TEXT PRIMARY KEY NOT NULL,
    content_json   TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
);

-- 11. info_pages
CREATE TABLE IF NOT EXISTS info_pages (
    id              TEXT    PRIMARY KEY NOT NULL,
    slug            TEXT    NOT NULL,
    nav_label       TEXT    NOT NULL,
    title           TEXT    NOT NULL,
    eyebrow         TEXT    NOT NULL,
    lead            TEXT    NOT NULL,
    approval_notice TEXT    NULL,
    sections_json   TEXT    NOT NULL DEFAULT '[]',
    sort_order      INTEGER NOT NULL DEFAULT 0,
    is_published    INTEGER NOT NULL DEFAULT 1,
    created_at_utc  TEXT    NOT NULL,
    updated_at_utc  TEXT    NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_info_pages_slug
    ON info_pages (slug);
CREATE INDEX IF NOT EXISTS ix_info_pages_sort_order
    ON info_pages (sort_order);

-- 12. wholesale_settings
CREATE TABLE IF NOT EXISTS wholesale_settings (
    id                  TEXT PRIMARY KEY NOT NULL,
    hero_eyebrow        TEXT NOT NULL,
    hero_title          TEXT NOT NULL,
    hero_subtitle       TEXT NOT NULL,
    catalog_heading     TEXT NOT NULL,
    catalog_subtitle    TEXT NOT NULL,
    price_column_label  TEXT NOT NULL,
    cart_eyebrow        TEXT NOT NULL,
    cart_title          TEXT NOT NULL,
    shipping_fee_label  TEXT NOT NULL,
    total_sub_label     TEXT NOT NULL,
    footnote            TEXT NOT NULL,
    checkout_eyebrow    TEXT NOT NULL,
    checkout_notice     TEXT NOT NULL,
    payment_badges_json TEXT NOT NULL DEFAULT '["VietQR","COD"]',
    groups_json         TEXT NOT NULL DEFAULT '[]',
    updated_at_utc      TEXT NOT NULL
);

-- 13. wholesale_tiers
CREATE TABLE IF NOT EXISTS wholesale_tiers (
    id               TEXT    PRIMARY KEY NOT NULL,
    tier_key         TEXT    NOT NULL,
    label            TEXT    NOT NULL,
    range_label      TEXT    NOT NULL,
    description      TEXT    NOT NULL,
    min_quantity     INTEGER NOT NULL,
    shipping_fee_vnd INTEGER NOT NULL,
    is_free_shipping INTEGER NOT NULL DEFAULT 0,
    notice_reached   TEXT    NULL,
    sort_order       INTEGER NOT NULL DEFAULT 0,
    is_active        INTEGER NOT NULL DEFAULT 1,
    updated_at_utc   TEXT    NOT NULL,
    CONSTRAINT ck_wholesale_tiers_min_quantity_positive CHECK (min_quantity >= 1),
    CONSTRAINT ck_wholesale_tiers_shipping_fee_non_negative CHECK (shipping_fee_vnd >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_wholesale_tiers_tier_key
    ON wholesale_tiers (tier_key);
CREATE INDEX IF NOT EXISTS ix_wholesale_tiers_active_min_quantity
    ON wholesale_tiers (is_active, min_quantity);

-- 14. wholesale_products
CREATE TABLE IF NOT EXISTS wholesale_products (
    id                TEXT    PRIMARY KEY NOT NULL,
    sku               TEXT    NOT NULL,
    group_id          TEXT    NOT NULL,
    name              TEXT    NOT NULL,
    unit              TEXT    NOT NULL,
    image_url         TEXT    NOT NULL,
    default_price_vnd INTEGER NOT NULL,
    tier_prices_json  TEXT    NOT NULL DEFAULT '{}',
    sort_order        INTEGER NOT NULL DEFAULT 0,
    is_active         INTEGER NOT NULL DEFAULT 1,
    updated_at_utc    TEXT    NOT NULL,
    CONSTRAINT ck_wholesale_products_default_price_non_negative CHECK (default_price_vnd >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_wholesale_products_sku
    ON wholesale_products (sku);
CREATE INDEX IF NOT EXISTS ix_wholesale_products_group_sort_order
    ON wholesale_products (group_id, sort_order);

-- 15. wholesale_sample_orders
CREATE TABLE IF NOT EXISTS wholesale_sample_orders (
    id             TEXT    PRIMARY KEY NOT NULL,
    code           TEXT    NOT NULL,
    request_hash   TEXT    NOT NULL,
    snapshot_json  TEXT    NOT NULL,
    method         TEXT    NOT NULL,
    total_vnd      INTEGER NOT NULL,
    created_at_utc TEXT    NOT NULL,
    CONSTRAINT ck_wholesale_sample_orders_total_vnd_non_negative CHECK (total_vnd >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_wholesale_sample_orders_code
    ON wholesale_sample_orders (code);
CREATE INDEX IF NOT EXISTS ix_wholesale_sample_orders_created_at_utc
    ON wholesale_sample_orders (created_at_utc);
`;

/**
 * Exact copy of `packages/core/migrations/0002_product_reviews_and_sold.sql` exported as a pure string constant.
 * Verified for exact equality against `migrations/0002_product_reviews_and_sold.sql` in `tests/db/schemaAndSeed.test.ts`.
 */
export const REVIEWS_AND_SOLD_MIGRATION_SQL = `-- Tâm An StoreWeb & Admin Console — Product Sold Count Offset & Customer Reviews (Shopee-style)
-- Cloudflare D1 wraps each migration file in an implicit transaction automatically.

-- 1. Add admin-configurable baseline sold count offset to products
ALTER TABLE products
    ADD COLUMN sold_count_offset INTEGER NOT NULL DEFAULT 0 CHECK (sold_count_offset >= 0);

-- 2. Index on order_items to speed up per-SKU sold quantity aggregation
CREATE INDEX IF NOT EXISTS ix_order_items_sku_line_type_order_id
    ON order_items (product_sku, line_type, order_id);

-- 3. product_reviews table
CREATE TABLE IF NOT EXISTS product_reviews (
    id                   TEXT    PRIMARY KEY NOT NULL,
    product_id           TEXT    NOT NULL,
    order_id             TEXT    NULL,
    order_code_snapshot  TEXT    NULL,
    reviewer_name        TEXT    NOT NULL,
    reviewer_phone       TEXT    NULL,
    rating               INTEGER NOT NULL,
    variant_label        TEXT    NULL,
    comment              TEXT    NOT NULL DEFAULT '',
    images_json          TEXT    NOT NULL DEFAULT '[]',
    is_verified_purchase INTEGER NOT NULL DEFAULT 0,
    helpful_count        INTEGER NOT NULL DEFAULT 0,
    status               TEXT    NOT NULL DEFAULT 'Pending',
    shop_reply           TEXT    NULL,
    shop_replied_at_utc  TEXT    NULL,
    created_at_utc       TEXT    NOT NULL,
    updated_at_utc       TEXT    NOT NULL,
    CONSTRAINT ck_product_reviews_rating_range CHECK (rating >= 1 AND rating <= 5),
    CONSTRAINT ck_product_reviews_helpful_non_negative CHECK (helpful_count >= 0),
    CONSTRAINT ck_product_reviews_status_valid CHECK (status IN ('Pending', 'Published', 'Hidden')),
    CONSTRAINT fk_product_reviews_products_product_id
        FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT fk_product_reviews_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_product_reviews_product_status_created
    ON product_reviews (product_id, status, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS ix_product_reviews_status_created
    ON product_reviews (status, created_at_utc DESC);
CREATE UNIQUE INDEX IF NOT EXISTS ux_product_reviews_order_product
    ON product_reviews (order_id, product_id) WHERE order_id IS NOT NULL;
`;

export const ALL_MIGRATION_SQL_SCRIPTS = [
  INITIAL_MIGRATION_SQL,
  REVIEWS_AND_SOLD_MIGRATION_SQL,
] as const;
