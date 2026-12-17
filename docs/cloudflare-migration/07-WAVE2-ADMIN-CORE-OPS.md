# Wave 2 / Track C2 — Admin Worker Phần 1: Auth, Dashboard, Orders, Shipping/COD & Inventory (21 routes)

- **Wave:** `Wave 2` — chạy **SONG SONG** với Track C1 và Track C3.
- **Phụ thuộc:** Wave 1 (Track B1, B2, B3) đã hoàn tất và pass tests.
- **Mục tiêu:** Cài đặt middleware xác thực Cookie Admin (`requireAdmin`) và toàn bộ **21 API vận hành cốt lõi** của `workers/admin` (Health, Auth, Dashboard, Daily Operations, Reports, Orders, Packing, Nhanh Waybill, COD Reconciliation, Inventory), kèm bộ integration test trên `@cloudflare/vitest-pool-workers`.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `workers/admin/src/middleware/auth.ts` (thay stub Wave 0 bằng bản cài đặt đầy đủ `requireAdmin` + sliding cookie renewal)
- `workers/admin/src/config.ts` (đọc `env` sang `AdminRuntimeConfig`)
- `workers/admin/src/routes/health.ts`
- `workers/admin/src/routes/auth.ts`
- `workers/admin/src/routes/dashboard.ts`
- `workers/admin/src/routes/dailyOperations.ts`
- `workers/admin/src/routes/reports.ts`
- `workers/admin/src/routes/orders.ts`
- `workers/admin/src/routes/inventory.ts`
- `workers/admin/src/registerCoreOps.ts` (đăng ký toàn bộ routes thuộc Track C2 vào `app`)
- `workers/admin/tests/core-ops/authAndDashboard.test.ts`
- `workers/admin/tests/core-ops/ordersAndInventory.test.ts`
- `workers/admin/tests/core-ops/dailyOperations.test.ts`

### Cấm sửa
- `workers/admin/src/index.ts` (đã wiring sẵn từ Wave 0)
- `workers/admin/src/registerCatalogCms.ts` và toàn bộ route files của Track C3 (`products.ts`, `productImages.ts`, `storefrontCms.ts`, `infoPages.ts`, `wholesale.ts`, `media.ts`, `uploads.ts`)
- `workers/store/**`, `packages/core/**`, `frontend/**`, `admin-frontend/**`, `backend/**`

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `backend/Store.Admin.Api/Program.cs`
- `backend/Store.Admin.Api/Features/Health/AdminHealthEndpoints.cs`
- `backend/Store.Admin.Api/Features/Admin/AdminEndpoints.cs` (các phần Auth, Dashboard, Orders, Shipments, Package, Waybill, COD Reconciliation, Inventory, Reports)
- `backend/Store.Admin.Api/Features/Admin/AdminDtos.cs`
- `backend/Store.Admin.Api/Features/Admin/AdminDailyOperationsEndpoints.cs` (trừ `PATCH /products/{id}/pricing-status` thuộc Track C3!)
- `backend/Store.Admin.Api/Features/Admin/AdminDailyOperationsDtos.cs`
- `backend/Store.Core/Infrastructure/Shipping/NhanhWaybillOrchestrator.cs`
- `backend/Store.Api.Tests/Api/AdminDailyOperationsTests.cs`
- `backend/Store.Api.Tests/Api/AdminEndpointsSmokeTests.cs`

---

## 3. Danh sách đầy đủ 21 API cần cài đặt

### 3.1 Middleware xác thực (`workers/admin/src/middleware/auth.ts`)
- Đọc cookie `taman_admin_session` (tên lấy từ `env.ADMIN_COOKIE_NAME`), xác thực chữ ký HMAC-SHA256 với `env.ADMIN_SESSION_SECRET`.
- Kiểm tra nhanh tài khoản trong `admin_users` (hoặc ở `/auth/me` kiểm tra bắt buộc `is_active = 1`; khi bị khóa/xóa thì clear cookie và trả `401`).
- Nếu chưa đăng nhập / cookie hết hạn / sai chữ ký → trả `401` `application/problem+json` với `errorCode: "ADMIN_UNAUTHORIZED"` (không redirect 302).
- Nếu sai role (không phải `"Admin"`) → trả `403` `application/problem+json` với `errorCode: "ADMIN_FORBIDDEN"`.
- Hỗ trợ sliding expiration 12 giờ: tự gửi lại `Set-Cookie` nếu token đã qua 50% hạn sử dụng.

### 3.2 Các nhóm route (21 routes)

| Nhóm | Method & Route | Chi tiết nghiệp vụ chính |
|---|---|---|
| **Health (2)** | `GET /api/health/live`<br>`GET /api/health/ready` | `service: "Store.Admin.Api"`; `/ready` chạy `SELECT 1` trên `env.DB` (`200` / `503`) |
| **Auth (3)** | `POST /api/admin/auth/login` *(Anonymous)*<br>`POST /api/admin/auth/logout`<br>`GET /api/admin/auth/me` | Login chuẩn hóa lowercase username, kiểm `is_active = 1`, verify password bằng `security/password.ts`, cập nhật `last_login_at_utc`, set `HttpOnly; Secure; SameSite=Lax` cookie, trả `AdminProfileDto`. Logout xóa cookie (`204`). `/me` kiểm tra lại user active trong D1 |
| **Dashboard & Reports (3)** | `GET /api/admin/dashboard/summary`<br>`GET /api/admin/dashboard/daily-operations`<br>`GET /api/admin/reports/overview` | Tính ngày/tháng theo **múi giờ Việt Nam UTC+7** (`Asia/Ho_Chi_Minh`) khớp chính xác C#. Daily Operations hỗ trợ `?date=yyyy-MM-dd`, trả doanh thu VietQR/COD, tối đa 200 đơn trong ngày, top 12 SKU, cảnh báo thiếu/dư kho theo tốc độ bán 7 ngày. Reports hỗ trợ `?fromUtc&toUtc` (mặc định 30 ngày), top 10 SKU |
| **Orders, Shipping & COD (9)** | `GET /api/admin/orders`<br>`GET /api/admin/orders/:id`<br>`PATCH /api/admin/orders/:id/status`<br>`PATCH /api/admin/orders/:id/payment`<br>`POST /api/admin/orders/:id/shipments`<br>`PATCH /api/admin/orders/:id/package`<br>`POST /api/admin/orders/:id/waybill`<br>`GET /api/admin/orders/:id/waybill/label`<br>`PATCH /api/admin/orders/:id/shipments/:shipmentId/cod-reconciliation` | - Lọc status/paymentStatus/paymentMethod/search + phân trang (`page=1, pageSize=20, max=100`).<br>- `PATCH /status`: validate state machine; **khi chuyển sang `Cancelled` bắt buộc hoàn lại tồn kho vật lý** dựa trên bản ghi `OrderDeduction` (fallback bung `order_items`), lật `OutOfStock → Available` nếu `price_vnd > 0`, ghi `OrderCancellationRestore` trong cùng D1 batch.<br>- `PATCH /payment`: chặn đánh dấu `Paid` cho đơn `Cancelled` (`409`).<br>- `PATCH /package`: validate VietQR đã `Paid` / COD đã `Confirmed`, lưu kích thước/cân nặng, chuyển `Confirmed → Packing`.<br>- `POST /waybill`: chống tạo trùng vận đơn active (idempotent replay + tra `externalOrderId = "{CODE}-P1"` trên Nhanh.vn trước khi gọi `add`), chuyển `HandedToCarrier`, trả `CreateNhanhWaybillResponse`.<br>- `GET /waybill/label`: trả `WaybillLabelDto` (`404 WAYBILL_NOT_CREATED`).<br>- `PATCH /cod-reconciliation`: chạy `applyCodReconciliation`, yêu cầu `bankStatementReference` khi `Settled` |
| **Inventory (4)** | `GET /api/admin/inventory`<br>`POST /api/admin/inventory/:productId/adjust`<br>`POST /api/admin/inventory/receipts`<br>`GET /api/admin/inventory/movements` | - `/inventory`: lọc `type`, `stockState` (`InStock`/`LowStock`/`OutOfStock`), `search` (tiếng Việt); trả danh sách vật lý + tồn kho suy diễn BOM cho Combo kèm `bottleneckComponentSku`.<br>- `/adjust`: từ chối `Combo` (`409 COMBO_STOCK_IS_DERIVED`); xử lý `Import`/`Export`/`Adjustment`, `autoSyncSaleStatus`, ghi `inventory_movements`.<br>- `/receipts`: phiếu nhập kho nhiều dòng nguyên tử trong D1 batch, tự sinh mã `PN-YYYYMMDD-XXXX` nếu thiếu (`201`).<br>- `/movements`: phân trang (`page=1, pageSize=25, max=100`), lọc `productId`, `movementType`, `search` |

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track C2)

- [ ] Toàn bộ integration tests trong `workers/admin/tests/core-ops/` pass 100% trên `@cloudflare/vitest-pool-workers`:
  - Chưa đăng nhập gọi `/api/admin/orders` trả `401` `application/problem+json` (`ADMIN_UNAUTHORIZED`).
  - Login thành công trả `Set-Cookie: taman_admin_session=...; HttpOnly; SameSite=Lax`, gọi `/auth/me` trả `200`, logout xóa cookie.
  - Toàn bộ luồng đơn hàng: xác nhận → đóng gói (chặn VietQR chưa paid) → tạo vận đơn Nhanh sandbox (gọi 2 lần idempotent, không tạo trùng) → in nhãn → đối soát COD `Settled`.
  - Hủy đơn hoàn đúng tồn kho vật lý (kể cả đơn mua Combo) và ghi `OrderCancellationRestore`.
  - Phiếu nhập kho nhiều dòng & điều chỉnh kho từ chối Combo (`409 COMBO_STOCK_IS_DERIVED`).
  - Dashboard summary & Daily operations khớp múi giờ UTC+7.
- [ ] Không chạm vào bất kỳ file nào của Track C3 hay `workers/admin/src/index.ts`.
- [ ] `npm run typecheck` và `npm run test:admin` (phần `core-ops`) pass sạch.
