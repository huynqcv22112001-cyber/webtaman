-- Tâm An StoreWeb & Admin Console — Product Sold Count Offset & Customer Reviews (Shopee-style)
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
