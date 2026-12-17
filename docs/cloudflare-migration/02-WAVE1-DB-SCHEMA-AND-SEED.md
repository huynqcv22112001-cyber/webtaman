# Wave 1 / Track B1 — Cloudflare D1 Schema, Migrations & Seeders

- **Wave:** `Wave 1` — chạy **SONG SONG** với Track B2, B3, B4.
- **Phụ thuộc:** Chỉ cần `Wave 0` hoàn tất.
- **Mục tiêu:** Chuyển toàn bộ 15 bảng của `StoreDbContext` sang SQL migration chuẩn Cloudflare D1 (SQLite) + Drizzle ORM schema + bộ 4 Seeder idempotent giống hệt dữ liệu mẫu C#, kèm helper transaction/batch an toàn cho D1.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `packages/core/migrations/0001_initial.sql` (và các file migration bổ sung nếu tách seed/index)
- `packages/core/drizzle.config.ts`
- `packages/core/src/db/schema.ts` (định nghĩa đủ 15 bảng bằng `drizzle-orm/sqlite-core`)
- `packages/core/src/db/client.ts` (factory `createDb(d1: D1Database)` + helper `chunkBatch`, lỗi ràng buộc SQLite)
- `packages/core/src/db/index.ts`
- `packages/core/seed/storefrontDefaults.ts` (port 1-1 từ `StorefrontDefaults.cs`)
- `packages/core/seed/catalogSeedData.ts` (16 SKU, 17 `product_images`, 19 `combo_items`, `SEED-INIT`)
- `packages/core/seed/wholesaleSeedData.ts` (settings + 2 tiers + 11 wholesale products)
- `packages/core/seed/runSeed.ts` (hàm `seedDatabase(d1, options)` idempotent chạy được cả trong test, local D1, lẫn remote D1)
- `packages/core/tests/db/schemaAndSeed.test.ts`

### Cấm sửa
- `packages/core/src/domain/**` (Track B2)
- `packages/core/src/integrations/**`, `src/security/**`, `src/storage/**` (Track B3)
- `frontend/**`, `admin-frontend/**` (Track B4)
- `workers/**`, `backend/**`

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `backend/Store.Core/Infrastructure/Persistence/StoreDbContext.cs`
- Toàn bộ file trong `backend/Store.Core/Infrastructure/Persistence/Configurations/*.cs`
- Toàn bộ entity trong `backend/Store.Core/Domain/Entities/*.cs`
- Toàn bộ seeder trong `backend/Store.Core/Infrastructure/Persistence/Seed/`:
  - `CatalogSeeder.cs`
  - `AdminUserSeeder.cs`
  - `StorefrontContentSeeder.cs`
  - `WholesaleSeeder.cs`
  - `StorefrontDefaults.cs`
- `infra/db/schema.sql` (tham khảo tên cột)

---

## 3. Công việc chi tiết

### 3.1 Thiết kế 15 bảng chuẩn D1/SQLite (`0001_initial.sql` & `schema.ts`)

Bật `PRAGMA foreign_keys = ON` và đảm bảo đủ **15 bảng** đúng tên cột snake_case (trừ `wholesale_sample_orders` chọn thống nhất snake_case trong D1 mới vì đây là DB mới hoàn toàn):

1. `products`:
   - PK `id TEXT PRIMARY KEY` (UUID), `sku TEXT NOT NULL UNIQUE`, `slug TEXT NOT NULL UNIQUE`, `name`, `type`, `usage_needs_json TEXT NOT NULL DEFAULT '[]'`, `dimensions_label`, `short_description`, `description`, `usage_guide`, `warranty_info`, `suitable_items_json TEXT NOT NULL DEFAULT '[]'`, `detail_tabs_json TEXT NOT NULL DEFAULT '[]'`, `price_vnd INTEGER CHECK (price_vnd IS NULL OR price_vnd >= 0)`, `is_sample_price INTEGER NOT NULL DEFAULT 0`, `sale_status TEXT NOT NULL`, **`stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0)`**, `low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0)`, `display_order INTEGER NOT NULL DEFAULT 0`, `created_at_utc TEXT NOT NULL`, `updated_at_utc TEXT NOT NULL`.
   - Index: `ix_products_type_display_order (type, display_order)`.
2. `product_images`:
   - PK `id TEXT`, FK `product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE`, `image_url`, `alt_text`, `sort_order`, `is_primary INTEGER NOT NULL DEFAULT 0`.
   - Index: `(product_id, sort_order)`.
3. `combo_items`:
   - Composite PK `(combo_sku, component_sku)`.
   - FK `combo_sku REFERENCES products(sku) ON DELETE CASCADE`, FK `component_sku REFERENCES products(sku) ON DELETE RESTRICT`, `quantity INTEGER NOT NULL CHECK (quantity > 0)`, `sort_order`.
   - Index: `component_sku`.
4. `inventory_movements`:
   - PK `id TEXT`, FK `product_id REFERENCES products(id) ON DELETE CASCADE`, `product_sku`, `movement_type`, `quantity_delta`, `stock_before CHECK (stock_before >= 0)`, `stock_after CHECK (stock_after >= 0)`, `reference_code`, `note`, `created_by_source`, `created_at_utc`.
   - Indexes: `(product_id, created_at_utc)`, `(created_at_utc)`.
5. `orders`:
   - PK `id TEXT`, `public_order_code TEXT NOT NULL UNIQUE`, `idempotency_key TEXT NOT NULL UNIQUE`, `request_hash TEXT NOT NULL`, thông tin người nhận & địa chỉ (giữ `recipient_phone` dạng `TEXT` để không mất số `0` đầu), `note`, `ad_attribution_json`, `meta_purchase_payload`, `meta_next_attempt_utc`, `payment_method`, `subtotal_vnd`, `shipping_fee_vnd`, `total_vnd`, `paid_amount_vnd`, các cột PayOS (`payos_order_code`, `payos_payment_link_id`, `payos_checkout_url`, `payos_qr_code`, `payment_confirmed_at_utc`, `payment_transaction_reference`), các cột đóng gói (`package_weight_grams`, `package_length_cm`, `package_width_cm`, `package_height_cm`, `package_confirmed_at_utc`), `operational_status`, `payment_status`, `created_at_utc`, `updated_at_utc`.
   - Partial unique index: `CREATE UNIQUE INDEX ux_orders_payos_order_code ON orders(payos_order_code) WHERE payos_order_code IS NOT NULL`.
   - Indexes: `(created_at_utc)`, `(meta_next_attempt_utc)`.
6. `order_items`:
   - PK `id TEXT`, FK `order_id REFERENCES orders(id) ON DELETE CASCADE`, `product_sku`, `product_name_snapshot`, `unit_price_vnd CHECK (unit_price_vnd >= 0)`, `quantity CHECK (quantity > 0)`, `line_type`, `line_total_vnd`, `CHECK (line_type <> 'Gift' OR unit_price_vnd = 0)`.
   - Index: `(order_id)`.
7. `order_status_history`:
   - PK `id TEXT`, FK `order_id REFERENCES orders(id) ON DELETE CASCADE`, `status`, `recorded_at_utc`, `updated_by_source`, `note`.
   - Index: `(order_id, recorded_at_utc)`.
8. `shipments`:
   - PK `id TEXT`, FK `order_id REFERENCES orders(id) ON DELETE CASCADE`, toàn bộ cột carrier/Nhanh/dimensions/COD/reconciliation/timestamps/label.
   - **Partial unique index cực quan trọng:** `CREATE UNIQUE INDEX ux_shipments_order_id_active ON shipments(order_id) WHERE is_active = 1` (dùng `1`, không dùng `true`!).
   - Indexes: `(tracking_number)`, partial `(nhanh_order_id) WHERE nhanh_order_id IS NOT NULL`, partial `(external_order_id) WHERE external_order_id IS NOT NULL`.
9. `admin_users`:
   - PK `id TEXT`, `username TEXT NOT NULL UNIQUE`, `display_name`, `password_hash`, `role TEXT NOT NULL DEFAULT 'Admin'`, `is_active INTEGER NOT NULL DEFAULT 1`, `created_at_utc`, `updated_at_utc`, `last_login_at_utc`.
10. `storefront_settings`: PK `id TEXT PRIMARY KEY` (singleton `"default"`), `content_json TEXT NOT NULL`, `updated_at_utc TEXT NOT NULL`.
11. `info_pages`: PK `id TEXT`, `slug TEXT NOT NULL UNIQUE`, `nav_label`, `title`, `eyebrow`, `lead`, `approval_notice`, `sections_json`, `sort_order`, `is_published INTEGER NOT NULL DEFAULT 1`, `created_at_utc`, `updated_at_utc`. Index `(sort_order)`.
12. `wholesale_settings`: PK `id TEXT PRIMARY KEY` (singleton `"default"`), toàn bộ các cột hero/catalog/cart/checkout + `payment_badges_json` + `groups_json` + `updated_at_utc`.
13. `wholesale_tiers`: PK `id TEXT`, `tier_key TEXT NOT NULL UNIQUE`, `label`, `range_label`, `description`, `min_quantity CHECK (min_quantity >= 1)`, `shipping_fee_vnd CHECK (shipping_fee_vnd >= 0)`, `is_free_shipping`, `notice_reached`, `sort_order`, `is_active`, `updated_at_utc`. Index `(is_active, min_quantity)`.
14. `wholesale_products`: PK `id TEXT`, `sku TEXT NOT NULL UNIQUE`, `group_id`, `name`, `unit`, `image_url`, `default_price_vnd CHECK (default_price_vnd >= 0)`, `tier_prices_json`, `sort_order`, `is_active`, `updated_at_utc`. Index `(group_id, sort_order)`.
15. `wholesale_sample_orders`: PK `id TEXT` (chính là idempotency key UUID), `code TEXT NOT NULL UNIQUE`, `request_hash TEXT NOT NULL`, `snapshot_json TEXT NOT NULL`, `method TEXT NOT NULL`, `total_vnd INTEGER NOT NULL`, `created_at_utc TEXT NOT NULL`.

### 3.2 Chiến lược chống âm kho nguyên tử trên D1
- Xuất helper trong `packages/core/src/db/client.ts` để các Worker dùng chung khi trừ kho:
  - D1 `db.batch([...])` chạy toàn bộ câu lệnh trong **1 transaction SQLite duy nhất**; nếu câu lệnh `UPDATE products SET stock_quantity = stock_quantity - ? ...` vi phạm `CHECK (stock_quantity >= 0)` hoặc `changes === 0`, ném lỗi chuẩn `INSUFFICIENT_STOCK` (`409`).
  - Lưu ý giới hạn D1: không vượt quá **100 bound parameters mỗi câu SQL** — tách câu bulk insert nếu vượt giới hạn.

### 3.3 Bộ 4 Seeder Idempotent (`packages/core/seed/`)
- Chuyển chính xác 100% dữ liệu từ 4 Seeder C#:
  - `CatalogSeeder`: 16 sản phẩm (giữ nguyên fixed UUID, SKU, slug, giá, `usage_needs`, `suitable_items_json`), 17 ảnh sản phẩm, 19 dòng BOM `combo_items`, và bản ghi `InitialSeed` (`SEED-INIT`).
  - `StorefrontContentSeeder`: singleton `storefront_settings` (`id = "default"`) và 7 `info_pages` (`danh-gia`, `gioi-thieu`, `lien-he`, `giao-hang`, `doi-tra`, `bao-mat`, `dieu-khoan`).
  - `WholesaleSeeder`: singleton `wholesale_settings`, 2 mốc sỉ (`tier-1` 10–29 cái ship 25k, `tier-2` 30+ freeship), 11 sản phẩm sỉ.
  - `AdminUserSeeder`: nhận callback `hashPassword` (truyền từ `security/password.ts` ở tầng gọi để B1 không phụ thuộc cài đặt B3!), chỉ tạo nếu `username` chưa tồn tại.
- Chạy `seedDatabase()` 2 lần liên tiếp phải **idempotent hoàn toàn** (không lỗi UNIQUE, không nhân đôi dữ liệu hay `inventory_movements`).

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track B1)

- [ ] `0001_initial.sql` áp dụng sạch lên D1 local (`wrangler d1 migrations apply taman-db --local`) không lỗi cú pháp hay FK.
- [ ] Unit/DB test `packages/core/tests/db/schemaAndSeed.test.ts` pass:
  - Tạo đủ 15 bảng & verify các ràng buộc `CHECK (stock_quantity >= 0)`, partial unique index `ux_shipments_order_id_active`, `ux_orders_payos_order_code`, `Gift` price = 0.
  - Chạy `seedDatabase()` 2 lần liên tiếp: đếm đúng 16 products, 17 product_images, 19 combo_items, 7 info_pages, 2 wholesale_tiers, 11 wholesale_products, 1 storefront_settings, 1 wholesale_settings, không nhân đôi `InitialSeed`.
- [ ] `npm run typecheck` pass sạch.
