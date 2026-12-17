# Master Plan — Chuyển đổi `webtaman` sang Cloudflare Free Stack (Chạy đa luồng song song)

> **Trạng thái:** Chỉ lập kế hoạch — **chưa thực thi code hay tạo tài nguyên Cloudflare**.  
> **Mục tiêu:** Chuyển toàn bộ dự án **Tâm An — StoreWeb & Admin Console** từ ASP.NET Core (.NET 10) + PostgreSQL + Docker sang **100% Cloudflare Free** (chạy 24/7 ở mức **\$0/tháng**, không cần VPS, **tạm bỏ qua R2**, không cần thẻ thanh toán) và gắn lên domain **`baobitaman.asia`** + **`admin.baobitaman.asia`**.

---

## 1. Kiến trúc đích & Quyết định cố định (bắt buộc tuân thủ ở mọi luồng)

1. **Giữ nguyên `backend/` (C#) và `infra/`** trong toàn bộ quá trình migrate để đối chiếu nghiệp vụ; không xóa cho đến khi production ổn định.
2. **Tách độc lập 2 Cloudflare Workers (same-origin cho từng cổng):**
   - `taman-store` → `baobitaman.asia` (`www.baobitaman.asia` redirect 301 về apex): phục vụ `frontend/dist` (Static Assets — miễn phí không giới hạn), 15 Storefront API, `/uploads/*`, và Cron Trigger thay `PurchaseDispatcher`.
   - `taman-admin` → `admin.baobitaman.asia`: phục vụ `admin-frontend/dist` (Static Assets — miễn phí không giới hạn), 49 Admin API, Cookie Auth (`SameSite=Lax; HttpOnly; Secure`), và `/uploads/*`.
3. **Database dùng chung:** 1 Cloudflare **D1** database (`taman-db`, SQLite, Free 5 GB) chứa đủ **15 bảng**. Toàn bộ cột thời gian `*_utc` chuẩn hóa lưu chuỗi **ISO-8601 UTC** (`TEXT`).
4. **Lưu trữ ảnh (tạm bỏ qua R2):**
   - Ảnh có sẵn (`frontend/public/images/*` + ảnh sản phẩm mặc định) đi kèm **Workers Static Assets** (miễn phí, không giới hạn băng thông).
   - Ảnh upload mới từ Admin dùng **Workers KV (`MEDIA_KV`, Free 1 GB)** + **Cloudflare Edge Cache (`caches.default`)** ẩn sau interface `MediaStorage` (`put/get/delete`). Khi cần bật **R2** sau này chỉ thêm `R2MediaStorage` (~30 dòng) + 1 binding mà không đổi API hay Frontend.
5. **Giữ nguyên 100% hợp đồng API với 2 Frontend:**
   - JSON `camelCase`, enum serialize dạng chuỗi (`"Available"`, `"PendingCod"`, ...).
   - Mọi lỗi trả chuẩn **RFC 7807 `application/problem+json`** có `status`, `title`, `detail`, `type`, `instance`, `errorCode`, `traceId` (và các field mở rộng như `expectedTotalVnd`).
6. **Chuẩn Cloudflare Workers:**
   - Dùng **`wrangler.jsonc` + `@cloudflare/vite-plugin`** (tương thích ngay Node `v22.17.1` hiện có trên máy và đúng hướng dẫn Hono + React SPA của Cloudflare).
   - `compatibility_date`: ngày tạo mới nhất (`2026-12-17`), `compatibility_flags: ["nodejs_compat"]`.
   - Bắt buộc bật `observability.enabled = true`, `observability.logs.enabled = true`, `observability.traces.enabled = true`.
   - `assets.not_found_handling = "single-page-application"`, `assets.run_worker_first = ["/api/*", "/uploads/*"]`.
   - Dùng `wrangler types` để sinh type `Env` — không viết tay `interface Env` lệch config.
   - Tôn trọng giới hạn **10 ms CPU / request** trên Workers Free (không dùng vòng lặp nặng; dùng Web Crypto native cho HMAC/SHA-256/PBKDF2).

---

## 2. Sơ đồ phân luồng song song (Execution DAG)

```mermaid
flowchart TD
    W0["Wave 0 — 01-WAVE0-FOUNDATION-AND-CONTRACTS.md (1 luồng nền)"]

    W0 --> B1["Wave 1 — Track B1: 02-WAVE1-DB-SCHEMA-AND-SEED.md"]
    W0 --> B2["Wave 1 — Track B2: 03-WAVE1-DOMAIN-RULES-AND-TESTS.md"]
    W0 --> B3["Wave 1 — Track B3: 04-WAVE1-INTEGRATIONS-AUTH-MEDIA.md"]
    W0 --> B4["Wave 1 — Track B4: 05-WAVE1-FRONTEND-ADAPTATION.md"]

    B1 --> C1["Wave 2 — Track C1: 06-WAVE2-STOREFRONT-WORKER.md"]
    B2 --> C1
    B3 --> C1

    B1 --> C2["Wave 2 — Track C2: 07-WAVE2-ADMIN-CORE-OPS.md"]
    B2 --> C2
    B3 --> C2

    B1 --> C3["Wave 2 — Track C3: 08-WAVE2-ADMIN-CATALOG-CMS-WHOLESALE.md"]
    B2 --> C3
    B3 --> C3

    B4 --> D["Wave 3 — Track D: 09-WAVE3-INTEGRATION-DEPLOY-AND-VERIFY.md"]
    C1 --> D
    C2 --> D
    C3 --> D
```

### Tóm tắt tiến độ theo Wave

| Wave | Số luồng chạy ĐỒNG THỜI | Danh sách file kế hoạch | Điều kiện bắt đầu |
|---|---:|---|---|
| **Wave 0** | **1 luồng** | [01-WAVE0-FOUNDATION-AND-CONTRACTS.md](./01-WAVE0-FOUNDATION-AND-CONTRACTS.md) | Bắt đầu ngay (sau khi chốt các quyết định ở Mục 5) |
| **Wave 1** | **4 luồng song song** | [02-WAVE1-DB-SCHEMA-AND-SEED.md](./02-WAVE1-DB-SCHEMA-AND-SEED.md)<br>[03-WAVE1-DOMAIN-RULES-AND-TESTS.md](./03-WAVE1-DOMAIN-RULES-AND-TESTS.md)<br>[04-WAVE1-INTEGRATIONS-AUTH-MEDIA.md](./04-WAVE1-INTEGRATIONS-AUTH-MEDIA.md)<br>[05-WAVE1-FRONTEND-ADAPTATION.md](./05-WAVE1-FRONTEND-ADAPTATION.md) | Wave 0 hoàn tất & `npm run typecheck` pass |
| **Wave 2** | **3 luồng song song** | [06-WAVE2-STOREFRONT-WORKER.md](./06-WAVE2-STOREFRONT-WORKER.md)<br>[07-WAVE2-ADMIN-CORE-OPS.md](./07-WAVE2-ADMIN-CORE-OPS.md)<br>[08-WAVE2-ADMIN-CATALOG-CMS-WHOLESALE.md](./08-WAVE2-ADMIN-CATALOG-CMS-WHOLESALE.md) | Wave 1 (B1, B2, B3) hoàn tất & tests pass |
| **Wave 3** | **1 luồng chốt** | [09-WAVE3-INTEGRATION-DEPLOY-AND-VERIFY.md](./09-WAVE3-INTEGRATION-DEPLOY-AND-VERIFY.md) | Toàn bộ Wave 1 (gồm B4) & Wave 2 (C1, C2, C3) hoàn tất |

---

## 3. Ma trận sở hữu file (File Ownership Matrix — Chống xung đột tuyệt đối)

Mỗi luồng **CHỈ ĐƯỢC phép tạo/sửa** các file thuộc phạm vi của mình. Nhờ Wave 0 tạo sẵn các file ghép nối (`index.ts`, barrel exports, stub `register*Routes`), các luồng chạy song song trong Wave 1 và Wave 2 **không bao giờ sửa chung 1 file**.

| Track | Phạm vi file ĐƯỢC sở hữu | File CẤM sửa (thuộc luồng khác) |
|---|---|---|
| **Wave 0** | Root `package.json`, `tsconfig.base.json`, `.gitignore` (thêm `.dev.vars`/`.wrangler`), `packages/core/package.json`, `packages/core/src/contracts/**`, `packages/core/src/http/**`, `packages/core/src/index.ts`, skeleton `workers/store/package.json`, `workers/store/wrangler.jsonc`, `workers/admin/package.json`, `workers/admin/wrangler.jsonc`, `workers/admin/src/index.ts` (đăng ký sẵn 2 stub `registerCoreOpsRoutes` & `registerCatalogCmsRoutes`) | Không viết SQL migration, không sửa `frontend/`, `admin-frontend/`, `backend/` |
| **B1 (DB & Seed)** | `packages/core/migrations/**`, `packages/core/drizzle.config.ts`, `packages/core/src/db/**`, `packages/core/seed/**`, `packages/core/tests/db/**` | `src/domain/**`, `src/integrations/**`, `src/security/**`, `src/storage/**`, `workers/**`, `frontend/**`, `admin-frontend/**` |
| **B2 (Domain)** | `packages/core/src/domain/**`, `packages/core/tests/domain/**` | `src/db/**`, `migrations/**`, `src/integrations/**`, `src/security/**`, `src/storage/**`, `workers/**`, `frontend/**`, `admin-frontend/**` |
| **B3 (Integrations/Auth/Media)** | `packages/core/src/integrations/**`, `packages/core/src/security/**`, `packages/core/src/storage/**`, `packages/core/tests/integrations/**` | `src/db/**`, `src/domain/**`, `workers/**`, `frontend/**`, `admin-frontend/**` |
| **B4 (Frontends)** | `frontend/**`, `admin-frontend/**` | `packages/**`, `workers/**`, `backend/**` |
| **C1 (Storefront Worker)** | `workers/store/src/**`, `workers/store/tests/**` (trừ config gốc nếu không cần bổ sung route test) | `workers/admin/**`, `packages/core/**` (trừ báo bug), `frontend/**`, `admin-frontend/**` |
| **C2 (Admin Core Ops)** | `workers/admin/src/middleware/**`, `workers/admin/src/routes/health.ts`, `auth.ts`, `dashboard.ts`, `dailyOperations.ts`, `reports.ts`, `orders.ts`, `inventory.ts`, `workers/admin/src/registerCoreOps.ts`, `workers/admin/tests/core-ops/**` | `workers/admin/src/index.ts`, `workers/admin/src/registerCatalogCms.ts`, các file route của C3, `workers/store/**` |
| **C3 (Admin Catalog/CMS/Wholesale)** | `workers/admin/src/routes/products.ts`, `productImages.ts`, `storefrontCms.ts`, `infoPages.ts`, `wholesale.ts`, `media.ts`, `uploads.ts`, `workers/admin/src/registerCatalogCms.ts`, `workers/admin/tests/catalog-cms/**` | `workers/admin/src/index.ts`, `workers/admin/src/registerCoreOps.ts`, `workers/admin/src/middleware/**`, các file route của C2, `workers/store/**` |
| **D (Deploy & Verify)** | `workers/*/wrangler.jsonc` (điền `database_id`, KV `id`, `routes`/Custom Domains), `tests/e2e/**`, tài liệu vận hành & runbook nâng cấp R2 | Không refactor lại nghiệp vụ trừ khi sửa bug phát hiện khi tích hợp |

---

## 4. Hướng dẫn cách chạy đồng thời nhiều luồng (cho bạn hoặc nhiều AI agent)

1. **Bước 1 (Chạy đơn):** Giao [01-WAVE0-FOUNDATION-AND-CONTRACTS.md](./01-WAVE0-FOUNDATION-AND-CONTRACTS.md) cho 1 luồng chạy trước. Xác nhận `npm install` và `npm run typecheck` pass, commit tạo mốc `wave-0-foundation`.
2. **Bước 2 (Mở 4 cửa sổ/agent song song — có thể dùng git worktree hoặc chạy chung branch vì không trùng file):**
   - Luồng 1 đọc `00-MASTER-PLAN.md` + `02-WAVE1-DB-SCHEMA-AND-SEED.md`
   - Luồng 2 đọc `00-MASTER-PLAN.md` + `03-WAVE1-DOMAIN-RULES-AND-TESTS.md`
   - Luồng 3 đọc `00-MASTER-PLAN.md` + `04-WAVE1-INTEGRATIONS-AUTH-MEDIA.md`
   - Luồng 4 đọc `00-MASTER-PLAN.md` + `05-WAVE1-FRONTEND-ADAPTATION.md`
   - Khi cả 4 xong, chạy `npm run typecheck && npm test`, commit mốc `wave-1-core-and-fe`.
3. **Bước 3 (Mở 3 cửa sổ/agent song song):**
   - Luồng 1 đọc `00-MASTER-PLAN.md` + `06-WAVE2-STOREFRONT-WORKER.md`
   - Luồng 2 đọc `00-MASTER-PLAN.md` + `07-WAVE2-ADMIN-CORE-OPS.md`
   - Luồng 3 đọc `00-MASTER-PLAN.md` + `08-WAVE2-ADMIN-CATALOG-CMS-WHOLESALE.md`
   - Khi cả 3 xong, chạy toàn bộ integration tests, commit mốc `wave-2-workers-ready`.
4. **Bước 4 (Chạy đơn):** Giao [09-WAVE3-INTEGRATION-DEPLOY-AND-VERIFY.md](./09-WAVE3-INTEGRATION-DEPLOY-AND-VERIFY.md) để provision D1/KV trên Cloudflare, migrate + seed remote, cấu hình secrets & domain `baobitaman.asia` / `admin.baobitaman.asia`, deploy và chạy smoke test production.

### Mẫu prompt ngắn để giao cho từng luồng AI

```text
Đọc docs/cloudflare-migration/00-MASTER-PLAN.md và docs/cloudflare-migration/<TEN-FILE-LUONG>.md.
Chỉ làm đúng phạm vi và File Ownership của luồng đó, không sửa file thuộc luồng khác.
Đối chiếu chính xác logic với các file nguồn C#/Frontend được liệt kê.
Chạy đầy đủ lệnh kiểm tra trong phần Definition of Done trước khi báo xong.
```

---

## 5. Các lựa chọn nên chốt trước khi chạy Wave 0

- [ ] **Ảnh upload mới (tạm bỏ qua R2):** Dùng **Workers KV (`MEDIA_KV`, Free 1 GB)** sau interface `MediaStorage` (mặc định trong plan) hay tạm tắt upload binary và chỉ giữ thêm ảnh bằng URL?
- [ ] **Dữ liệu ban đầu trên D1:** Bắt đầu từ **seed mặc định** (16 SKU, 7 trang thông tin, 11 SKU sỉ) hay cần viết thêm bước export từ `storage/taman_local_dev.db` / PostgreSQL?
- [ ] **Cloudflare Access cho `admin.baobitaman.asia`:** Có bật thêm lớp OTP email Cloudflare Access (Free 50 user) ở Wave 3 không?
- [ ] **Secrets tích hợp (VietQR/PayOS/Nhanh.vn/Meta):** Để chế độ mặc định/sandbox lúc deploy đầu tiên hay nạp key production ngay ở Wave 3?
