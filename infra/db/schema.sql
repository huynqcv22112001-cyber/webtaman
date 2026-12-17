-- =============================================================================
-- Tâm An StoreWeb — PostgreSQL 17 Schema Reference
-- =============================================================================
-- Lưu ý:
--   Cấu trúc bảng thực tế được EF Core Migrations (backend/Store.Core) tạo và
--   cập nhật tự động khi container store-api / admin-api khởi động.
--   File này dùng để tra cứu cấu trúc bảng, khóa ngoại, ràng buộc và các giá trị
--   hợp lệ khi bạn thêm / sửa dữ liệu trực tiếp qua Adminer, DBeaver hoặc psql.
-- =============================================================================

-- 1. Bảng sản phẩm (Combo, Túi lẻ, Bơm hút)
CREATE TABLE IF NOT EXISTS products (
    id                uuid                     NOT NULL,
    sku               character varying(64)    NOT NULL,
    slug              character varying(128)   NOT NULL,
    name              character varying(200)   NOT NULL,
    type              character varying(32)    NOT NULL, -- 'Combo' | 'SingleBag' | 'Pump'
    usage_needs       text[]                   NOT NULL, -- Mảng: ARRAY['bedding', 'wardrobe', 'travel']
    dimensions_label  character varying(64)    NULL,
    short_description character varying(500)   NULL,
    description       text                     NULL,
    usage_guide       text                     NULL,
    warranty_info     text                     NULL,
    price_vnd         bigint                   NULL,     -- NULL khi PendingPrice (chưa duyệt giá)
    is_sample_price   boolean                  NOT NULL, -- true = Giá mẫu, false = Giá đã duyệt
    sale_status         character varying(32)    NOT NULL, -- 'Available' | 'OutOfStock' | 'PendingPrice' | 'Discontinued'
    stock_quantity      integer                  NOT NULL DEFAULT 0,
    low_stock_threshold integer                  NOT NULL DEFAULT 10,
    display_order       integer                  NOT NULL,
    created_at_utc      timestamp with time zone NOT NULL,
    updated_at_utc      timestamp with time zone NOT NULL,
    CONSTRAINT pk_products PRIMARY KEY (id),
    CONSTRAINT ak_products_sku UNIQUE (sku),
    CONSTRAINT ck_products_price_vnd_non_negative CHECK (price_vnd IS NULL OR price_vnd >= 0),
    CONSTRAINT ck_products_stock_quantity_non_negative CHECK (stock_quantity >= 0),
    CONSTRAINT ck_products_low_stock_threshold_non_negative CHECK (low_stock_threshold >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_products_sku ON products (sku);
CREATE UNIQUE INDEX IF NOT EXISTS ux_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS ix_products_type_display_order ON products (type, display_order);

-- 2. Bảng hình ảnh sản phẩm
CREATE TABLE IF NOT EXISTS product_images (
    id          uuid                   NOT NULL,
    product_id  uuid                   NOT NULL,
    image_url   character varying(512) NOT NULL, -- VD: '/uploads/products/ten-anh.jpg' hoặc URL đầy đủ
    alt_text    character varying(256) NOT NULL,
    sort_order  integer                NOT NULL,
    is_primary  boolean                NOT NULL,
    CONSTRAINT pk_product_images PRIMARY KEY (id),
    CONSTRAINT fk_product_images_products_product_id
        FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_product_images_product_id_sort_order
    ON product_images (product_id, sort_order);

-- 3. Bảng thành phần bên trong Combo
CREATE TABLE IF NOT EXISTS combo_items (
    combo_sku     character varying(64) NOT NULL,
    component_sku character varying(64) NOT NULL,
    quantity      integer               NOT NULL,
    sort_order    integer               NOT NULL,
    CONSTRAINT pk_combo_items PRIMARY KEY (combo_sku, component_sku),
    CONSTRAINT ck_combo_items_quantity_positive CHECK (quantity > 0),
    CONSTRAINT fk_combo_items_products_combo_sku
        FOREIGN KEY (combo_sku) REFERENCES products (sku) ON DELETE CASCADE,
    CONSTRAINT fk_combo_items_products_component_sku
        FOREIGN KEY (component_sku) REFERENCES products (sku) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_combo_items_component_sku ON combo_items (component_sku);

-- 4. Bảng đơn hàng bán lẻ
CREATE TABLE IF NOT EXISTS orders (
    id                 uuid                     NOT NULL,
    public_order_code  character varying(32)    NOT NULL, -- VD: TA-20261208-ABCD
    idempotency_key    character varying(128)   NOT NULL,
    request_hash       character varying(128)   NOT NULL,
    recipient_name     character varying(150)   NOT NULL,
    recipient_phone    character varying(20)    NOT NULL, -- Lưu dạng chuỗi để giữ số 0 đầu
    province_code      character varying(32)    NOT NULL,
    province_name      character varying(120)   NOT NULL,
    district_code      character varying(32)    NOT NULL,
    district_name      character varying(120)   NOT NULL,
    ward_code          character varying(32)    NOT NULL,
    ward_name          character varying(120)   NOT NULL,
    street_address     character varying(300)   NOT NULL,
    note               character varying(1000)  NULL,
    payment_method     character varying(32)    NOT NULL, -- 'Cod' | 'VietQr'
    subtotal_vnd       bigint                   NOT NULL,
    shipping_fee_vnd   bigint                   NOT NULL,
    total_vnd          bigint                   NOT NULL,
    paid_amount_vnd    bigint                   NOT NULL DEFAULT 0,
    payos_order_code   bigint                   NULL,
    payos_payment_link_id character varying(128) NULL,
    payos_checkout_url character varying(500)   NULL,
    payos_qr_code      character varying(1000)  NULL,
    payment_confirmed_at_utc timestamp with time zone NULL,
    payment_transaction_reference character varying(128) NULL,
    package_weight_grams integer                NULL,
    package_length_cm  integer                  NULL,
    package_width_cm   integer                  NULL,
    package_height_cm  integer                  NULL,
    package_confirmed_at_utc timestamp with time zone NULL,
    operational_status character varying(32)    NOT NULL, -- 'New' | 'Confirmed' | 'Packing' | 'HandedToCarrier' | 'Completed' | 'Cancelled' | 'Returned'
    payment_status     character varying(48)    NOT NULL, -- 'PendingCod' | 'PendingTransferConfirmation' | 'Paid' | 'CodCollectedPendingReconciliation'
    created_at_utc     timestamp with time zone NOT NULL,
    updated_at_utc     timestamp with time zone NOT NULL,
    CONSTRAINT pk_orders PRIMARY KEY (id),
    CONSTRAINT ck_orders_subtotal_vnd_non_negative CHECK (subtotal_vnd >= 0),
    CONSTRAINT ck_orders_shipping_fee_vnd_non_negative CHECK (shipping_fee_vnd >= 0),
    CONSTRAINT ck_orders_total_vnd_non_negative CHECK (total_vnd >= 0),
    CONSTRAINT ck_orders_paid_amount_vnd_non_negative CHECK (paid_amount_vnd >= 0)
);
CREATE INDEX IF NOT EXISTS ix_orders_created_at_utc ON orders (created_at_utc);
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_idempotency_key ON orders (idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_public_order_code ON orders (public_order_code);
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_payos_order_code ON orders (payos_order_code) WHERE payos_order_code IS NOT NULL;

-- 5. Bảng chi tiết dòng hàng & dòng quà tặng của đơn
CREATE TABLE IF NOT EXISTS order_items (
    id                    uuid                   NOT NULL,
    order_id              uuid                   NOT NULL,
    product_sku           character varying(64)  NOT NULL,
    product_name_snapshot character varying(200) NOT NULL,
    unit_price_vnd        bigint                 NOT NULL,
    quantity              integer                NOT NULL,
    line_type             character varying(32)  NOT NULL, -- 'Purchase' | 'Gift'
    line_total_vnd        bigint                 NOT NULL,
    CONSTRAINT pk_order_items PRIMARY KEY (id),
    CONSTRAINT ck_order_items_gift_zero_price CHECK (line_type <> 'Gift' OR unit_price_vnd = 0),
    CONSTRAINT ck_order_items_line_total_vnd_non_negative CHECK (line_total_vnd >= 0),
    CONSTRAINT ck_order_items_quantity_positive CHECK (quantity > 0),
    CONSTRAINT ck_order_items_unit_price_vnd_non_negative CHECK (unit_price_vnd >= 0),
    CONSTRAINT fk_order_items_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_order_items_order_id ON order_items (order_id);

-- 6. Bảng lịch sử trạng thái đơn hàng
CREATE TABLE IF NOT EXISTS order_status_history (
    id                uuid                     NOT NULL,
    order_id          uuid                     NOT NULL,
    status            character varying(32)    NOT NULL,
    recorded_at_utc   timestamp with time zone NOT NULL,
    updated_by_source character varying(64)    NOT NULL,
    note              character varying(500)   NULL,
    CONSTRAINT pk_order_status_history PRIMARY KEY (id),
    CONSTRAINT fk_order_status_history_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_order_status_history_order_id_recorded_at_utc
    ON order_status_history (order_id, recorded_at_utc);

-- 7. Bảng thông tin vận chuyển, mã vận đơn Nhanh.vn & đối soát COD
CREATE TABLE IF NOT EXISTS shipments (
    id                        uuid                     NOT NULL,
    order_id                  uuid                     NOT NULL,
    carrier_id                integer                  NULL,
    carrier_name              character varying(120)   NOT NULL,
    carrier_service_id        integer                  NULL,
    carrier_service_name      character varying(120)   NULL,
    tracking_number           character varying(120)   NOT NULL,
    nhanh_order_id            character varying(64)    NULL,
    external_order_id         character varying(64)    NULL,
    idempotency_key           character varying(128)   NULL,
    is_active                 boolean                  NOT NULL DEFAULT true,
    weight_grams              integer                  NOT NULL DEFAULT 0,
    length_cm                 integer                  NOT NULL DEFAULT 0,
    width_cm                  integer                  NOT NULL DEFAULT 0,
    height_cm                 integer                  NOT NULL DEFAULT 0,
    cod_amount_vnd            bigint                   NOT NULL DEFAULT 0,
    delivery_status           character varying(32)    NOT NULL DEFAULT 'WaybillCreated',
    carrier_status_code       character varying(64)    NULL,
    carrier_status_label      character varying(200)   NULL,
    carrier_updated_at_utc    timestamp with time zone NULL,
    cod_collected_amount_vnd  bigint                   NOT NULL DEFAULT 0,
    carrier_shipping_fee_vnd  bigint                   NOT NULL DEFAULT 0,
    carrier_cod_fee_vnd       bigint                   NOT NULL DEFAULT 0,
    return_fee_vnd            bigint                   NOT NULL DEFAULT 0,
    cod_reconciliation_status character varying(32)    NOT NULL DEFAULT 'NotApplicable',
    reconciliation_source     character varying(32)    NOT NULL DEFAULT 'None',
    bank_statement_reference  character varying(128)   NULL,
    reconciliation_note       character varying(500)   NULL,
    cod_collected_at_utc      timestamp with time zone NULL,
    reconciled_at_utc         timestamp with time zone NULL,
    settled_at_utc            timestamp with time zone NULL,
    label_print_url           character varying(500)   NULL,
    created_at_utc            timestamp with time zone NOT NULL,
    updated_at_utc            timestamp with time zone NOT NULL,
    CONSTRAINT pk_shipments PRIMARY KEY (id),
    CONSTRAINT ck_shipments_cod_amount_non_negative CHECK (cod_amount_vnd >= 0),
    CONSTRAINT ck_shipments_cod_collected_non_negative CHECK (cod_collected_amount_vnd >= 0),
    CONSTRAINT ck_shipments_carrier_shipping_fee_non_negative CHECK (carrier_shipping_fee_vnd >= 0),
    CONSTRAINT ck_shipments_carrier_cod_fee_non_negative CHECK (carrier_cod_fee_vnd >= 0),
    CONSTRAINT ck_shipments_return_fee_non_negative CHECK (return_fee_vnd >= 0),
    CONSTRAINT fk_shipments_orders_order_id
        FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_shipments_order_id ON shipments (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_shipments_order_id_active ON shipments (order_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS ix_shipments_tracking_number ON shipments (tracking_number);
CREATE INDEX IF NOT EXISTS ix_shipments_nhanh_order_id ON shipments (nhanh_order_id) WHERE nhanh_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_shipments_external_order_id ON shipments (external_order_id) WHERE external_order_id IS NOT NULL;

-- 8. Bảng tài khoản quản trị viên
CREATE TABLE IF NOT EXISTS admin_users (
    id                uuid                     NOT NULL,
    username          character varying(64)    NOT NULL,
    display_name      character varying(120)   NOT NULL,
    password_hash     character varying(512)   NOT NULL,
    role              character varying(32)    NOT NULL,
    is_active         boolean                  NOT NULL,
    created_at_utc    timestamp with time zone NOT NULL,
    updated_at_utc    timestamp with time zone NOT NULL,
    last_login_at_utc timestamp with time zone NULL,
    CONSTRAINT pk_admin_users PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_admin_users_username ON admin_users (username);

-- 9. Bảng thẻ kho / lịch sử xuất nhập tồn
CREATE TABLE IF NOT EXISTS inventory_movements (
    id                uuid                     NOT NULL,
    product_id        uuid                     NOT NULL,
    product_sku       character varying(64)    NOT NULL,
    movement_type     character varying(40)    NOT NULL, -- 'InitialSeed' | 'Import' | 'Export' | 'Adjustment' | 'OrderDeduction' | 'OrderCancellationRestore'
    quantity_delta    integer                  NOT NULL,
    stock_before      integer                  NOT NULL,
    stock_after       integer                  NOT NULL,
    reference_code    character varying(64)    NULL,
    note              character varying(500)   NULL,
    created_by_source character varying(64)    NOT NULL,
    created_at_utc    timestamp with time zone NOT NULL,
    CONSTRAINT pk_inventory_movements PRIMARY KEY (id),
    CONSTRAINT ck_inventory_movements_stock_before_non_negative CHECK (stock_before >= 0),
    CONSTRAINT ck_inventory_movements_stock_after_non_negative CHECK (stock_after >= 0),
    CONSTRAINT fk_inventory_movements_products_product_id
        FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_inventory_movements_created_at_utc ON inventory_movements (created_at_utc);
CREATE INDEX IF NOT EXISTS ix_inventory_movements_product_id_created_at_utc
    ON inventory_movements (product_id, created_at_utc);
