# Wave 3 / Track D — Tích hợp, Provision Cloudflare, Deploy lên `baobitaman.asia` & Kiểm thử Production

- **Wave:** `Wave 3` (luồng cuối — chạy **1 luồng chốt** sau khi toàn bộ Wave 1 và Wave 2 đã hoàn tất).
- **Phụ thuộc:** Track B1, B2, B3, B4, C1, C2, C3 đều đã pass test riêng lẻ.
- **Mục tiêu:** Chạy kiểm thử tích hợp chéo toàn hệ thống, tạo tài nguyên Cloudflare thật (`D1` + `KV` — **chưa dùng R2**), migrate + seed dữ liệu, cấu hình Secrets + Custom Domains (`baobitaman.asia`, `www.baobitaman.asia`, `admin.baobitaman.asia`) + WAF Rate Limit, deploy 2 Workers và nghiệm thu trực tiếp trên production.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `workers/store/wrangler.jsonc` (điền `database_id` thật của `taman-db`, `id` thật của `MEDIA_KV`, cấu hình `routes` Custom Domain `baobitaman.asia`)
- `workers/admin/wrangler.jsonc` (điền cùng `database_id` & `MEDIA_KV` `id`, cấu hình `routes` Custom Domain `admin.baobitaman.asia`)
- `tests/e2e/crossWorkerFlow.test.ts` (test luồng liên thông Storefront tạo đơn → Admin xác nhận/đóng gói/hủy → Storefront thấy tồn kho cập nhật)
- `docs/cloudflare-migration/RUNBOOK-OPERATIONS-AND-R2.md` (tài liệu vận hành, backup/Time Travel D1, rotate secret, và hướng dẫn cắm R2 sau này)

---

## 2. Quy trình thực hiện từng bước

### Bước 1 — Kiểm thử tích hợp toàn monorepo trên Local
1. Chạy `npm run build:fe` (với `VITE_PUBLIC_SITE_URL=https://baobitaman.asia`) và `npm run build:admin-fe` (với `VITE_STOREFRONT_URL=https://baobitaman.asia`).
2. Chạy `npm run cf:types && npm run typecheck && npm test` (đảm bảo 100% unit + integration tests của `core`, `store`, `admin` pass).
3. Chạy test liên thông (`tests/e2e/crossWorkerFlow.test.ts`) dùng chung 1 D1 & 1 KV local:
   - Storefront `POST /api/orders` → kiểm tra tồn kho giảm → Admin `GET /api/admin/orders` thấy đơn mới → Admin `PATCH /status` sang `Cancelled` → Storefront `GET /api/products` thấy tồn kho khôi phục đúng.
   - Admin `POST /api/admin/products/:id/images` upload ảnh → Storefront `GET /uploads/products/...` trả `200` đúng `Content-Type` và binary.
4. Chạy dry-run build gói deploy:
   - `npx wrangler deploy --dry-run` trong `workers/store`
   - `npx wrangler deploy --dry-run` trong `workers/admin`

### Bước 2 — Provision tài nguyên trên Cloudflare Account (`fc9daccace47d1aafef0fabca012f317`)
*(Có thể tạo qua Cloudflare MCP `execute` hoặc `npx wrangler` — không bật R2 ở bước này.)*
1. **Tạo D1 Database:**
   - Tên: `taman-db` (gợi ý location hint `apac` để gần người dùng Việt Nam!).
   - Lấy `database_id` điền vào `workers/store/wrangler.jsonc` và `workers/admin/wrangler.jsonc`.
2. **Tạo Workers KV Namespace (tạm thay R2):**
   - Tên: `taman-media-kv` (binding `MEDIA_KV`).
   - Lấy `id` điền vào cả 2 `wrangler.jsonc`.
3. **Áp dụng Migrations & Seed lên D1 Remote:**
   - Chạy `wrangler d1 migrations apply taman-db --remote`.
   - Chạy seed dữ liệu ban đầu (16 sản phẩm, 17 ảnh, 19 BOM, 7 trang thông tin, CMS, 2 mốc sỉ, 11 SKU sỉ).
   - Tạo tài khoản Admin production với **mật khẩu mạnh** (tuyệt đối không dùng `TamAnAdmin@Dev123`).
   - *(Nếu trước đó bạn chọn migrate dữ liệu từ DB cũ thay vì seed mặc định: chạy script export/import và kiểm tra tổng số dòng từng bảng.)*

### Bước 3 — Nạp Workers Secrets (không commit vào Git!)
Dùng `npx wrangler secret put <NAME>` cho từng Worker (tuyệt đối không ghi vào `wrangler.jsonc`):
- **`taman-admin` (bắt buộc):**
  - `ADMIN_SESSION_SECRET` (chuỗi ngẫu nhiên >= 32 bytes base64)
- **`taman-store` & `taman-admin` (tùy chọn theo các dịch vụ đã bật):**
  - VietQR: `VIETQR_BANK_BIN`, `VIETQR_BANK_NAME`, `VIETQR_ACCOUNT_NUMBER`, `VIETQR_ACCOUNT_NAME`
  - PayOS (nếu bật): `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`
  - Nhanh.vn (nếu chạy live): `NHANH_APP_ID`, `NHANH_BUSINESS_ID`, `NHANH_ACCESS_TOKEN`, `NHANH_SECRET_KEY`, `NHANH_DEPOT_ID`
  - Meta CAPI (nếu bật): `META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN`

### Bước 4 — Gắn Custom Domains, Redirect & WAF trên Zone `baobitaman.asia`
Zone ID đã xác minh: `bd4e576b8f761b14f981d7151375729d`.
1. Cấu hình Custom Domains trong `wrangler.jsonc` (Cloudflare tự tạo bản ghi DNS và cấp chứng chỉ SSL Universal):
   - `workers/store/wrangler.jsonc`:
     ```jsonc
     "routes": [
       { "pattern": "baobitaman.asia", "custom_domain": true }
     ]
     ```
   - `workers/admin/wrangler.jsonc`:
     ```jsonc
     "routes": [
       { "pattern": "admin.baobitaman.asia", "custom_domain": true }
     ]
     ```
2. Cấu hình **`www.baobitaman.asia` → 301 Redirect sang `https://baobitaman.asia`** (tạo DNS proxied placeholder `AAAA 100::` cho `www` + Cloudflare Single Redirect Rule giữ nguyên path & query).
3. Cấu hình **1 WAF Rate Limiting Rule (miễn phí trên gói Free)** cho zone `baobitaman.asia`:
   - Điều kiện: `http.host eq "baobitaman.asia" and http.request.method eq "POST" and http.request.uri.path eq "/api/orders/lookup"`
   - Ngưỡng: `10 requests / 10 seconds` hoặc `10 requests / 60 seconds` (tùy ngưỡng gói Free hỗ trợ), hành động: `block` (`429`).
4. *(Tùy chọn nếu bạn chốt ở Master Plan)*: Bật **Cloudflare Access** (Zero Trust Free 50 user) bảo vệ `admin.baobitaman.asia` bằng OTP email.

### Bước 5 — Deploy & Smoke Test Production
1. Deploy `taman-store`: `cd workers/store && npx wrangler deploy`.
2. Deploy `taman-admin`: `cd workers/admin && npx wrangler deploy`.
3. Chạy checklist xác minh trực tiếp:
   - [ ] `GET https://baobitaman.asia/api/health/ready` → `200 Ready`
   - [ ] `GET https://admin.baobitaman.asia/api/health/ready` → `200 Ready`
   - [ ] `GET https://www.baobitaman.asia/` → `301` tới `https://baobitaman.asia/`
   - [ ] `GET https://baobitaman.asia/api/admin/orders` → không lộ API quản trị (`404`)
   - [ ] `GET https://baobitaman.asia/` & `/san-pham` → hiển thị đủ sản phẩm, ảnh tải `200`, `og:image` trỏ `https://baobitaman.asia/images/home/share-tam-an.jpg`
   - [ ] Đặt 1 đơn hàng test trên `https://baobitaman.asia` → tra cứu được tại `/tra-cuu-don`
   - [ ] Đăng nhập `https://admin.baobitaman.asia` → xem Dashboard, Daily Operations, kiểm tra đơn test, thử hủy đơn (xác nhận kho tự hoàn lại), thử upload 1 ảnh rồi kiểm tra mở được ảnh đó trên cả 2 domain, sau đó xóa ảnh test
   - [ ] Kiểm tra Workers Logs & Traces trên Cloudflare Dashboard: không có lỗi 5xx, thời gian CPU nằm gọn dưới ngưỡng 10 ms của gói Free.

---

## 3. Lộ trình cắm Cloudflare R2 sau này (khi bạn sẵn sàng bật R2)

Nhờ thiết kế interface `MediaStorage` ngay từ Wave 0, khi muốn chuyển từ `MEDIA_KV` sang **R2 (10 GB Free, \$0 egress)** chỉ cần 4 bước nhỏ:
1. Bật R2 trên Cloudflare Dashboard và tạo bucket `taman-media`.
2. Thêm `packages/core/src/storage/r2MediaStorage.ts` (~30 dòng cài đặt `MediaStorage`).
3. Thêm binding `r2_buckets: [{ binding: "MEDIA_BUCKET", bucket_name: "taman-media" }]` vào `workers/store/wrangler.jsonc` và `workers/admin/wrangler.jsonc`, đổi factory chọn `R2MediaStorage` (có thể đọc fallback `MEDIA_KV` trong giai đoạn chuyển tiếp hoặc copy toàn bộ key `uploads/*` từ KV sang R2 rồi xóa KV).
4. Không cần sửa bất kỳ dòng code nào ở `frontend/`, `admin-frontend/` hay các route API.
