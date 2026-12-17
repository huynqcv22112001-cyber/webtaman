# Wave 2 / Track C1 — Storefront Worker (`taman-store`: 15 API + Cron + `/uploads/*`)

- **Wave:** `Wave 2` — chạy **SONG SONG** với Track C2 và Track C3.
- **Phụ thuộc:** Wave 1 (Track B1, B2, B3) đã hoàn tất và pass tests.
- **Mục tiêu:** Cài đặt toàn bộ **15 Storefront API routes**, route phục vụ ảnh **`GET /uploads/*`** (từ `MEDIA_KV` + Edge Cache), và **Cron Trigger `scheduled()`** thay thế `PurchaseDispatcher` trong `workers/store`, kèm bộ integration test trên Workers runtime (`@cloudflare/vitest-pool-workers` + D1 local + KV local).

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `workers/store/src/index.ts` (Hono app + `fetch` + `scheduled` handler, `satisfies ExportedHandler<Env>`)
- `workers/store/src/config.ts` (đọc `env` sang `StoreRuntimeConfig`)
- `workers/store/src/routes/health.ts`
- `workers/store/src/routes/catalog.ts`
- `workers/store/src/routes/checkout.ts`
- `workers/store/src/routes/orders.ts`
- `workers/store/src/routes/tracking.ts`
- `workers/store/src/routes/content.ts`
- `workers/store/src/routes/wholesale.ts`
- `workers/store/src/routes/meta.ts`
- `workers/store/src/routes/webhooks.ts`
- `workers/store/src/routes/uploads.ts`
- `workers/store/src/jobs/purchaseDispatcher.ts`
- `workers/store/tests/storefrontSmoke.test.ts`
- `workers/store/tests/ordersAndWebhooks.test.ts`

### Cấm sửa
- `workers/admin/**` (Track C2 & C3)
- `packages/core/**` (trừ khi báo bug cần vá riêng, không sửa ngang trong lúc C2/C3 đang chạy)
- `frontend/**`, `admin-frontend/**`, `backend/**`

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `backend/Store.Api/Program.cs`
- `backend/Store.Api/Features/Health/HealthEndpoints.cs`
- `backend/Store.Api/Features/Catalog/CatalogEndpoints.cs`, `CatalogDtos.cs`
- `backend/Store.Api/Features/Checkout/CheckoutEndpoints.cs`, `CheckoutDtos.cs`, `DatabaseGiftPolicy.cs`
- `backend/Store.Api/Features/Orders/OrdersEndpoints.cs`, `OrderDtos.cs`
- `backend/Store.Api/Features/Tracking/TrackingEndpoints.cs`, `TrackingDtos.cs`
- `backend/Store.Api/Features/Content/StorefrontContentEndpoints.cs`
- `backend/Store.Api/Features/Wholesale/WholesaleEndpoints.cs`
- `backend/Store.Api/Features/Marketing/MetaEvents.cs`, `PurchaseDispatcher.cs`
- `backend/Store.Api/Features/Webhooks/PayOsWebhookEndpoints.cs`, `NhanhVnWebhookEndpoints.cs`
- `backend/Store.Api.Tests/Api/BaseEndpointsSmokeTests.cs`

---

## 3. Danh sách đầy đủ 15 API + `/uploads/*` + Cron cần cài đặt

| # | Method & Route | Chi tiết nghiệp vụ & bất biến cần giữ chính xác |
|---|---|---|
| 1 | `GET /api/health/live` | Trả `200` `{ status: "Live", service: "Store.Api", utcNow }` |
| 2 | `GET /api/health/ready` | Chạy `SELECT 1` trên `env.DB`. `200` `{ status: "Ready", database: "Connected", ... }` hoặc `503` `NotReady` |
| 3 | `GET /api/products` | Query `type?`, `need?`. Loại `Discontinued`. Tính tồn kho BOM động cho `Combo`. Trả `{ items, totalCount }` |
| 4 | `GET /api/products/:slug` | Tìm không phân biệt hoa/thường theo `slug` (loại `Discontinued`). Trả đủ `images`, `comboComponents`, top 4 `relatedProducts`, `suitableItems`, `detailTabs`. `404 PRODUCT_NOT_FOUND` |
| 5 | `POST /api/checkout/quote` | Tính giá server-side dùng `OrderPricingRules` + đọc live gift rule từ `storefront_settings` (`home.singleBagSection`) fallback `env` vars. Trả `CheckoutQuoteResponse` kèm `availablePaymentMethods` |
| 6 | `POST /api/orders` | Validate input → chuẩn hóa SĐT → tính `requestHash` (SHA-256) → kiểm tra `idempotencyKey` (trùng hash → `200` replay; khác hash → `409 IDEMPOTENCY_CONFLICT`) → đối chiếu `confirmedTotalVnd` (`409 ORDER_TOTAL_CHANGED` kèm `expectedTotalVnd`) → trừ kho BOM nguyên tử + ghi `orders`, `order_items`, `order_status_history`, `inventory_movements` (`OrderDeduction`) trong **1 `env.DB.batch([...])`** → gọi PayOS ngoài batch (nếu `VietQr`) rồi update cột PayOS → đẩy gửi Meta CAPI tức thì bằng `c.executionCtx.waitUntil(...)` (nếu bật) → trả `201 CreateOrderResponse` kèm `vietQr` và `purchaseEventId = order.id` |
| 7 | `POST /api/orders/lookup` | Chuẩn hóa SĐT VN 10 số, tìm theo `publicOrderCode` + `recipientPhone`. Không khớp trả thống nhất `404 ORDER_LOOKUP_NOT_FOUND` (không lộ đơn có tồn tại hay không) |
| 8 | `GET /api/storefront/content` | Đọc `storefront_settings` (`id = "default"`), fallback `StorefrontDefaults`, **lọc `reviews` chỉ giữ `isPublished === true`** |
| 9 | `GET /api/info-pages` | Danh sách `info_pages` có `is_published = 1`, sắp xếp `sort_order, title` (fallback defaults) |
| 10 | `GET /api/info-pages/:slug` | Chi tiết `info_page` đã publish kèm `sections` JSON parsed. `404 INFO_PAGE_NOT_FOUND` |
| 11 | `GET /api/wholesale/config` | Đọc `wholesale_settings` + `wholesale_tiers` (active) + `wholesale_products` (active), fallback defaults |
| 12 | `POST /api/wholesale/sample-orders` | Idempotent theo `key` + `requestHash` (`409` nếu lệch payload). Validate mốc sỉ, đơn giá từng dòng và tổng tiền (`409` khi lệch giá). Lưu `wholesale_sample_orders`, trả `{ code, total, method }` |
| 13 | `POST /api/meta/events` | Chỉ cho phép `PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout` + `id` UUID. Gửi Meta Graph CAPI (`204` nếu disabled hoặc OK, `400` invalid, `502` upstream lỗi) |
| 14 | `POST /api/webhooks/payos` | Verify chữ ký HMAC-SHA256 (`401 PAYOS_INVALID_SIGNATURE`). Tìm đơn theo `payOsOrderCode` hoặc regex `TA-\d{8}-[A-Z0-9]{4,}` trong `description`. Gọi `applyVerifiedPayOsPayment` + ghi `order_status_history` (`webhook:payos`). Trả `200 PayOsWebhookAckResponse` |
| 15 | `POST /api/webhooks/nhanhvn` | Verify `webhooksVerifyToken` constant-time (`401 NHANHVN_INVALID_WEBHOOK_TOKEN`). Tìm shipment theo `carrierCode` → `nhanh_order_id` → `external_order_id`/`public_order_code`. Gọi `applyNhanhWebhook` + ghi `order_status_history` (`webhook:nhanhvn`). Trả `200 NhanhWebhookAckResponse` |
| 16 | `GET /uploads/*` | Đọc từ `KvMediaStorage(env.MEDIA_KV)` qua `serveUploadFromStorage` (có `caches.default` + `Cache-Control: public, max-age=604800`). Không tìm thấy trả `404` |
| Cron | `scheduled()` (`*/2 * * * *`) | Thay `PurchaseDispatcher`: nếu có `META_PIXEL_ID` & `META_CAPI_ACCESS_TOKEN`, chọn tối đa 20 đơn có `meta_next_attempt_utc <= now`, lease 2 phút nguyên tử (`UPDATE ... WHERE id = ? AND meta_next_attempt_utc <= ?`), bỏ qua & xóa payload nếu đơn quá 7 ngày, gửi Graph CAPI và xóa payload/nextAttempt khi thành công |

### Ràng buộc bảo mật & Workers Best Practices
- **Tách biệt cổng:** `workers/store` tuyệt đối không đăng ký bất kỳ route `/api/admin/*` nào.
- Mọi route API không khớp trả `404` JSON `application/problem+json` (không rơi về `index.html` đối với `/api/*`).
- Dùng `c.executionCtx.waitUntil(...)` đúng receiver (không destructure `const { waitUntil } = ctx`).
- Structured JSON logging cho lỗi và webhook events (`console.log(JSON.stringify({...}))`).

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track C1)

- [ ] Toàn bộ integration tests trong `workers/store/tests/` chạy trên `@cloudflare/vitest-pool-workers` + D1/KV local pass 100%:
  - Health live/ready, catalog list/filter/detail, checkout quote (túi lẻ đủ 6 tặng bơm, combo không tính túi lẻ), tạo đơn trừ kho BOM, idempotency replay 200 & conflict 409, order lookup đúng/sai SĐT.
  - CMS content lọc review unpublished, info-pages, wholesale config & sample-orders idempotency.
  - PayOS webhook (thanh toán 1 phần giữ trạng thái, thanh toán đủ chuyển `Paid` + `Confirmed`, chữ ký sai trả `401`).
  - Nhanh.vn webhook (cập nhật giao hàng, đơn COD sang `CodCollectedPendingReconciliation` chưa sang `Paid`).
  - Cron `scheduled()` gửi thành công & xóa `meta_purchase_payload` với mocked `fetch`.
  - Xác nhận gọi `/api/admin/orders` trên `taman-store` trả `404`.
- [ ] `wrangler types` & `npm run typecheck` pass sạch.
- [ ] `npx wrangler deploy --dry-run` trong `workers/store` pass không lỗi.
