# Wave 0 — Foundation, Monorepo Skeleton & Shared Contracts

- **Wave:** `Wave 0` (chạy **1 luồng đầu tiên** — nền móng bắt buộc trước khi mở 4 luồng Wave 1).
- **Mục tiêu:** Dựng cấu trúc monorepo TypeScript + cấu hình chuẩn cho 2 Cloudflare Workers (`taman-store`, `taman-admin`) + toàn bộ **Shared Contracts / Interfaces / Error Helper** trong `packages/core` để 4 luồng Wave 1 và 3 luồng Wave 2 có thể code song song **không bao giờ xung đột file**.
- **Lưu ý:** Luồng này **KHÔNG** viết SQL migration, **KHÔNG** viết business rules chi tiết, **KHÔNG** viết route handler thật, và **KHÔNG** sửa `frontend/`, `admin-frontend/`, `backend/`.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- Root workspace:
  - `package.json` (npm workspaces: `["packages/*", "workers/*"]` — giữ `frontend` và `admin-frontend` có thể build qua root scripts mà không phá lockfile riêng của từng FE)
  - `tsconfig.base.json`
  - `.gitignore` (bổ sung `.wrangler/`, `.dev.vars`, `worker-configuration.d.ts` nếu cần, giữ nguyên các dòng cũ)
- Core skeleton & contracts (`packages/core/`):
  - `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/vitest.config.ts`
  - `packages/core/src/contracts/enums.ts`
  - `packages/core/src/contracts/storefrontDtos.ts`
  - `packages/core/src/contracts/adminDtos.ts`
  - `packages/core/src/contracts/cmsAndWholesaleDtos.ts`
  - `packages/core/src/contracts/storage.ts` (interface `MediaStorage`, `MediaObject`, `MediaPutOptions`)
  - `packages/core/src/contracts/env.ts` (hằng số tên binding & kiểu cấu hình dùng chung `StoreRuntimeConfig`, `AdminRuntimeConfig`)
  - `packages/core/src/http/problemDetails.ts` (`DomainError`, `toProblemDetailsResponse`, Hono `onError` middleware chuẩn RFC 7807)
  - `packages/core/src/http/validation.ts` (Zod parse helper ném `DomainError` 400 có `errors` map)
  - `packages/core/src/index.ts` (barrel exports tới `./contracts`, `./http`, và stub exports cho `./db`, `./domain`, `./integrations`, `./security`, `./storage`)
- Worker skeletons:
  - `workers/store/package.json`, `workers/store/tsconfig.json`, `workers/store/wrangler.jsonc`, `workers/store/vitest.config.ts`, `workers/store/src/index.ts` (stub Hono app)
  - `workers/admin/package.json`, `workers/admin/tsconfig.json`, `workers/admin/wrangler.jsonc`, `workers/admin/vitest.config.ts`
  - `workers/admin/src/index.ts` (**chốt sẵn wiring** gọi `registerCoreOpsRoutes(app)` và `registerCatalogCmsRoutes(app)` để Track C2 & C3 chạy song song không sửa chung `index.ts`!)
  - `workers/admin/src/registerCoreOps.ts` (stub rỗng cho Track C2)
  - `workers/admin/src/registerCatalogCms.ts` (stub rỗng cho Track C3)
  - `workers/admin/src/middleware/auth.ts` (chữ ký stub `requireAdmin` + Hono Context variable `adminUser` để Track C3 dùng ngay khi chạy song song với Track C2!)

### Cấm sửa
- `backend/**`, `infra/**`, `frontend/**`, `admin-frontend/**`
- `packages/core/migrations/**`, `packages/core/seed/**` (thuộc B1)
- Nội dung nghiệp vụ trong `packages/core/src/domain/**` (thuộc B2) và `integrations/security/storage` (thuộc B3)

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

Để các TypeScript types/enums khớp 100% với Frontend hiện có và Backend C#:
- `backend/Store.Core/Domain/Enums/DomainEnums.cs`
- `backend/Store.Core/Domain/Exceptions/DomainException.cs`
- `backend/Store.Core/Web/GlobalExceptionHandler.cs`
- `backend/Store.Core/Domain/Models/CmsAndWholesaleModels.cs`
- `frontend/src/shared/types/api.ts`, `catalog.ts`, `checkout.ts`, `order.ts`
- `admin-frontend/src/shared/types/admin.ts`
- `backend/Store.Api/appsettings.json` và `backend/Store.Admin.Api/appsettings.json`

---

## 3. Công việc chi tiết

### 3.1 Monorepo & Dependencies
- Thiết lập `"type": "module"` cho `packages/core`, `workers/store`, `workers/admin`.
- Dependencies chuẩn cho Cloudflare Workers:
  - `hono`, `zod`, `drizzle-orm`
  - Dev dependencies: `wrangler`, `typescript`, `vitest`, `@cloudflare/vitest-pool-workers`, `@cloudflare/workers-types`, `drizzle-kit`.
- Script chuẩn ở root `package.json`:
  - `typecheck`, `test`, `test:core`, `test:store`, `test:admin`
  - `build:fe` (build `frontend/`), `build:admin-fe` (build `admin-frontend/`)
  - `cf:types` (chạy `wrangler types` cho cả `workers/store` và `workers/admin`).

### 3.2 Cấu hình `wrangler.jsonc` cho 2 Workers
Cả `workers/store/wrangler.jsonc` và `workers/admin/wrangler.jsonc` phải tuân thủ chuẩn Cloudflare mới nhất:
- `compatibility_date`: `"2026-12-17"` (hoặc ngày hiện tại khi thực thi)
- `compatibility_flags`: `["nodejs_compat"]`
- `observability`:
  ```jsonc
  "observability": {
    "enabled": true,
    "logs": { "enabled": true, "head_sampling_rate": 1 },
    "traces": { "enabled": true, "head_sampling_rate": 0.01 }
  }
  ```
- Bindings đặt tên **thống nhất giữa 2 Worker** (ID placeholder sẽ được Wave 3 điền sau khi tạo tài nguyên remote):
  - `d1_databases`: `[{ "binding": "DB", "database_name": "taman-db", "database_id": "REPLACE_IN_WAVE3", "migrations_dir": "../../packages/core/migrations" }]`
  - `kv_namespaces`: `[{ "binding": "MEDIA_KV", "id": "REPLACE_IN_WAVE3" }]`
- `assets`:
  - Store: `"directory": "../../frontend/dist"`, `"binding": "ASSETS"`, `"not_found_handling": "single-page-application"`, `"run_worker_first": ["/api/*", "/uploads/*"]`
  - Admin: `"directory": "../../admin-frontend/dist"`, `"binding": "ASSETS"`, `"not_found_handling": "single-page-application"`, `"run_worker_first": ["/api/*", "/uploads/*"]`
- Riêng `workers/store/wrangler.jsonc`: thêm `"triggers": { "crons": ["*/2 * * * *"] }` cho `PurchaseDispatcher`.
- Không đặt bất kỳ secret nào trong `vars` của `wrangler.jsonc` (chỉ đặt config không nhạy cảm như `STORE_SHIPPING_FLAT_FEE_VND`, `STORE_GIFT_THRESHOLD_SINGLE_BAGS`, `STORE_GIFT_PRODUCT_SKU`, `VIETQR_IMAGE_BASE_URL`, `VIETQR_TEMPLATE`, `NHANH_USE_SANDBOX_SIMULATION`, `ADMIN_COOKIE_NAME`, `ADMIN_SESSION_HOURS`). Tạo `.dev.vars.example` cho cả 2 Worker liệt kê đầy đủ secrets.

### 3.3 Shared Contracts (`packages/core/src/contracts/`)
- Khai báo toàn bộ string union enums khớp 100% `DomainEnums.cs`:
  - `ProductType`: `"Combo" | "SingleBag" | "Pump" | "Accessory"`
  - `ProductSaleStatus`: `"Available" | "OutOfStock" | "PendingPrice" | "Discontinued"`
  - `PaymentMethod`: `"Cod" | "VietQr"`
  - `PaymentStatus`: `"PendingCod" | "PendingTransferConfirmation" | "Paid" | "CodCollectedPendingReconciliation"`
  - `OrderOperationalStatus`: `"New" | "Confirmed" | "Packing" | "HandedToCarrier" | "Completed" | "Cancelled" | "Returned"`
  - `OrderItemLineType`: `"Purchase" | "Gift"`
  - `InventoryMovementType`: `"InitialSeed" | "Import" | "Export" | "Adjustment" | "OrderDeduction" | "OrderCancellationRestore"`
  - `ShipmentDeliveryStatus`: `"WaybillCreated" | "PickedUp" | "InTransit" | "OutForDelivery" | "Delivered" | "DeliveryFailed" | "Returning" | "Returned" | "Cancelled"`
  - `CodReconciliationStatus`: `"NotApplicable" | "PendingCollection" | "CollectedByCarrier" | "PendingReconciliation" | "Settled" | "ReturnIncurred"`
  - `ReconciliationSource`: `"None" | "NhanhVn" | "DirectCarrier"`
- Khai báo `MediaStorage` interface (tạm thời cài đặt bằng `MEDIA_KV` ở B3, tương lai cắm R2 không đổi chữ ký):
  ```ts
  export interface MediaObject {
    body: ArrayBuffer;
    contentType: string;
    size: number;
    uploadedAtUtc?: string;
  }

  export interface MediaStorage {
    put(key: string, data: ArrayBuffer, contentType: string): Promise<void>;
    get(key: string): Promise<MediaObject | null>;
    delete(key: string): Promise<void>;
  }
  ```
- Khai báo `AdminSessionPrincipal` (`{ id: string; username: string; displayName: string; role: string }`) và Hono `AdminAppEnv` (`Bindings` + `Variables: { adminUser: AdminSessionPrincipal }`) để cả Track C2 lẫn Track C3 dùng chung mà không cần sửa lại nhau.

### 3.4 Chuẩn lỗi RFC 7807 (`packages/core/src/http/problemDetails.ts`)
- Lớp `DomainError` nhận `{ status, errorCode, title, detail, type?, extensions? }` (mặc định `type = "https://taman.vn/errors/" + errorCode.toLowerCase().replaceAll("_", "-")`).
- Helper Hono `handleApiError(err, c)`:
  - Trả header `Content-Type: application/problem+json; charset=utf-8`.
  - Bổ sung `instance: c.req.path`, `traceId: c.req.header("cf-ray") ?? crypto.randomUUID()`.
  - Ghi structured JSON log bằng `console.error(JSON.stringify({ ... }))` cho lỗi 5xx.

---

## 4. Definition of Done (Tiêu chí nghiệm thu Wave 0)

- [ ] `npm install` thành công không lỗi.
- [ ] `npm run cf:types` sinh thành công `worker-configuration.d.ts` cho cả `workers/store` và `workers/admin`.
- [ ] `npm run typecheck` pass sạch trên `packages/core`, `workers/store`, `workers/admin`.
- [ ] Chạy thử 1 unit test cho `problemDetails.ts` pass với `vitest`.
- [ ] Tất cả file stub cho Wave 1 & Wave 2 đã sẵn sàng đúng đường dẫn trong Ma trận sở hữu file của `00-MASTER-PLAN.md`.
