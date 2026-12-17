# Wave 2 / Track C3 — Admin Worker Phần 2: Products, Images, CMS, Info Pages, Wholesale & Media (28 routes + `/uploads/*`)

- **Wave:** `Wave 2` — chạy **SONG SONG** với Track C1 và Track C2.
- **Phụ thuộc:** Wave 1 (Track B1, B2, B3) đã hoàn tất và pass tests.
- **Mục tiêu:** Cài đặt **28 API quản lý danh mục, ảnh sản phẩm, CMS, trang thông tin, bán sỉ, upload media** và route phục vụ ảnh **`GET /uploads/*`** (dùng `KvMediaStorage` tạm bỏ qua R2) trong `workers/admin`, kèm bộ integration test trên `@cloudflare/vitest-pool-workers`.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `workers/admin/src/routes/products.ts`
- `workers/admin/src/routes/productImages.ts`
- `workers/admin/src/routes/storefrontCms.ts`
- `workers/admin/src/routes/infoPages.ts`
- `workers/admin/src/routes/wholesale.ts`
- `workers/admin/src/routes/media.ts`
- `workers/admin/src/routes/uploads.ts`
- `workers/admin/src/registerCatalogCms.ts` (đăng ký toàn bộ routes thuộc Track C3 vào `app` sử dụng `requireAdmin` từ `../middleware/auth.ts`)
- `workers/admin/tests/catalog-cms/productsAndImages.test.ts`
- `workers/admin/tests/catalog-cms/cmsAndWholesale.test.ts`

### Cấm sửa
- `workers/admin/src/index.ts` (đã wiring sẵn từ Wave 0)
- `workers/admin/src/middleware/auth.ts` và `workers/admin/src/registerCoreOps.ts` (thuộc Track C2 — chỉ import `requireAdmin`, không sửa file)
- Các file route của Track C2 (`health.ts`, `auth.ts`, `dashboard.ts`, `dailyOperations.ts`, `reports.ts`, `orders.ts`, `inventory.ts`)
- `workers/store/**`, `packages/core/**`, `frontend/**`, `admin-frontend/**`, `backend/**`

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `backend/Store.Admin.Api/Features/Admin/AdminEndpoints.cs` (các phần Products CRUD, Reorder, Product Images upload/URL/update/primary/delete)
- `backend/Store.Admin.Api/Features/Admin/AdminDailyOperationsEndpoints.cs` (route `PATCH /api/admin/products/{id:guid}/pricing-status`)
- `backend/Store.Admin.Api/Features/Admin/AdminCmsAndWholesaleEndpoints.cs`
- `backend/Store.Admin.Api/Features/Admin/AdminCmsAndWholesaleDtos.cs`
- `admin-frontend/src/shared/api/adminApi.ts` (đối chiếu chính xác contract request/response của từng method)

---

## 3. Danh sách đầy đủ 28 API + `/uploads/*` cần cài đặt

Tất cả route dưới `/api/admin/*` đều gắn middleware `requireAdmin`.

### 3.1 Sản phẩm & Ảnh sản phẩm (12 routes)

| # | Method & Route | Chi tiết nghiệp vụ chính |
|---|---|---|
| 1 | `GET /api/admin/products` | Lọc `type?`, `saleStatus?`, `search?` (gồm cả `Discontinued`). Kèm tồn kho hiệu dụng BOM cho Combo |
| 2 | `GET /api/admin/products/:id` | Chi tiết `AdminProductDetailDto` (`images`, `comboComponents`, `suitableItems`, `detailTabs`) |
| 3 | `POST /api/admin/products` | Tạo mới (`201`). Validate unique `sku`/`slug` (`409`). Nếu không phải `Combo` và `stockQuantity > 0`, ghi thêm `inventory_movements` (`Import`). Nếu là `Combo`, đồng bộ `combo_items` |
| 4 | `PUT /api/admin/products/:id` | Cập nhật sản phẩm. **Chặn đổi SKU (`409 PRODUCT_SKU_IMMUTABLE`)**. Đồng bộ `combo_items`. Nếu tồn kho vật lý đổi, ghi `inventory_movements` (`Adjustment`) |
| 5 | `DELETE /api/admin/products/:id` | Chặn xóa nếu đang nằm trong Combo (`409 PRODUCT_USED_IN_COMBO`) hoặc từng xuất hiện trong đơn hàng (`409 PRODUCT_USED_IN_ORDERS`). Xóa DB xong thì best-effort xóa các file `/uploads/...` tương ứng trong `MEDIA_KV` (`204`) |
| 6 | `PATCH /api/admin/products/reorder` | Cập nhật hàng loạt `displayOrder` trong D1 batch (`204`) |
| 7 | `PATCH /api/admin/products/:id/pricing-status` | Cập nhật nhanh `{ priceVnd, isSamplePrice, saleStatus }` (từ `AdminDailyOperationsEndpoints.cs`) |
| 8 | `POST /api/admin/products/:id/images` | Nhận `multipart/form-data` (`file`, `altText?`, `isPrimary?`). Validate đuôi/MIME/10MB qua `packages/core/storage`, lưu vào `MEDIA_KV` với key `uploads/products/{safeSku}-{uuid32}{ext}`, chèn `product_images`, nếu `isPrimary` thì unset các ảnh khác (`201`) |
| 9 | `POST /api/admin/products/:id/images/url` | Nhận `{ imageUrl, altText?, isPrimary? }`. Validate `imageUrl` bắt đầu bằng `/`, `https://`, hoặc `http://` (`201`) |
| 10 | `PATCH /api/admin/products/:id/images/:imageId` | Cập nhật `altText` / `sortOrder`, trả lại danh sách `AdminProductImageDto[]` đã sắp xếp |
| 11 | `PATCH /api/admin/products/:id/images/:imageId/primary` | Đặt `isPrimary = true` cho `imageId` và `false` cho các ảnh còn lại của sản phẩm, trả `AdminProductImageDto[]` |
| 12 | `DELETE /api/admin/products/:id/images/:imageId` | Xóa bản ghi DB; nếu vừa xóa ảnh primary thì tự thăng cấp ảnh có `sortOrder` nhỏ nhất lên primary; best-effort xóa key trên `MEDIA_KV` nếu `imageUrl` bắt đầu bằng `/uploads/` (`204`) |

### 3.2 CMS Storefront & Trang thông tin (6 routes)

| # | Method & Route | Chi tiết nghiệp vụ chính |
|---|---|---|
| 13 | `GET /api/admin/storefront` | Đọc `storefront_settings` (`id = "default"`), fallback `StorefrontDefaults` — **giữ đủ cả review chưa publish** |
| 14 | `PUT /api/admin/storefront` | Validate & sanitize `{ content: StorefrontContentDocument }`, upsert `storefront_settings` (`id = "default"`) |
| 15 | `GET /api/admin/info-pages` | Liệt kê tất cả `info_pages` (cả nháp lẫn đã xuất bản) theo `sort_order, title` |
| 16 | `POST /api/admin/info-pages` | Tạo mới (`201`). Trùng slug → `409 INFO_PAGE_SLUG_CONFLICT` |
| 17 | `PUT /api/admin/info-pages/:id` | Cập nhật (`200`, `404`, `409 INFO_PAGE_SLUG_CONFLICT`) |
| 18 | `DELETE /api/admin/info-pages/:id` | Xóa (`204`, `404`) |

### 3.3 Quản trị Bán sỉ & Upload Media (10 routes + `/uploads/*`)

| # | Method & Route | Chi tiết nghiệp vụ chính |
|---|---|---|
| 19 | `GET /api/admin/wholesale` | Trả `AdminWholesaleOverviewDto`: `settings`, `tiers`, `products`, `ordersCount` |
| 20 | `PUT /api/admin/wholesale/settings` | Cập nhật singleton `wholesale_settings` (yêu cầu `groups` không rỗng) |
| 21 | `POST /api/admin/wholesale/tiers` | Tạo mốc sỉ (`201`). Chặn trùng `tierKey` và chặn trùng `minQuantity` giữa các mốc active (`409`) |
| 22 | `PUT /api/admin/wholesale/tiers/:id` | Cập nhật mốc sỉ. **Chặn tắt mốc active cuối cùng (`409`)**. Nếu đổi `tierKey`, **tự động migrate đổi key tương ứng bên trong `wholesale_products.tier_prices_json`** |
| 23 | `DELETE /api/admin/wholesale/tiers/:id` | Xóa mốc sỉ. **Chặn xóa mốc active cuối cùng (`409`)** |
| 24 | `POST /api/admin/wholesale/products` | Tạo sản phẩm sỉ (`201`), kiểm tra unique `sku` |
| 25 | `PUT /api/admin/wholesale/products/:id` | Cập nhật sản phẩm sỉ (`200`), kiểm tra unique `sku` |
| 26 | `DELETE /api/admin/wholesale/products/:id` | Xóa sản phẩm sỉ (`204`, `404`) |
| 27 | `POST /api/admin/media/upload` | Nhận `multipart/form-data` (`file`, `folder?`). Lưu vào `MEDIA_KV` dưới `uploads/{folder}/{safeBase<=40}-{uuid32}{ext}` (`folder` trong `cms\|guides\|reviews\|wholesale\|showcase\|products`, mặc định `cms`). Trả `201 { imageUrl, fileName, folder }` |
| 28 | `GET /api/admin/wholesale/orders` | Lấy tối đa 100 đơn `wholesale_sample_orders` mới nhất kèm `snapshot` JSON đã parse |
| + | `GET /uploads/*` *(Anonymous)* | Phục vụ ảnh upload từ `KvMediaStorage(env.MEDIA_KV)` kèm `caches.default` + `Cache-Control: public, max-age=604800` để trang Admin xem preview ảnh ngay sau khi upload |

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track C3)

- [ ] Toàn bộ integration tests trong `workers/admin/tests/catalog-cms/` pass 100% trên `@cloudflare/vitest-pool-workers`:
  - Products CRUD, chặn đổi SKU (`409`), chặn xóa SKU đang dùng trong Combo/Đơn hàng (`409`), reorder, quick pricing-status.
  - Upload ảnh sản phẩm multipart → đọc lại được `200` từ `GET /uploads/products/...` → set primary → xóa ảnh (tự thăng cấp primary mới & xóa khỏi `MEDIA_KV`).
  - Thêm ảnh sản phẩm bằng URL, từ chối URL không hợp lệ (`javascript:...`).
  - CMS get/put & Info pages CRUD (gồm slug conflict `409`).
  - Wholesale tiers CRUD: chặn xóa/tắt mốc active cuối cùng, kiểm tra tự động đổi key trong `wholesale_products.tier_prices_json` khi rename `tierKey`.
  - Generic `/api/admin/media/upload` cho thư mục `cms`/`reviews`/không hợp lệ (rơi về `cms`).
- [ ] Không chạm vào bất kỳ file nào của Track C2 hay `workers/admin/src/index.ts`.
- [ ] `npm run typecheck` và `npm run test:admin` (phần `catalog-cms`) pass sạch.
