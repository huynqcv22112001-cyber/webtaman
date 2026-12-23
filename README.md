# Tâm An — StoreWeb & Admin Console

Hệ thống bán lẻ túi hút chân không, combo và bơm của cửa hàng **Tâm An**, tách độc lập 2 cổng (**Cửa hàng** và **Quản trị viên**) trên **Cloudflare Workers + Workers Static Assets + D1 + KV**, dùng chung lõi TypeScript `@taman/core`.

- **Storefront Production:** `https://baobitaman.asia` → Worker `taman-store` (`workers/store/`, gắn tài nguyên tĩnh `frontend/dist`)
- **Admin Console Production:** `https://admin.baobitaman.asia` → Worker `taman-admin` (`workers/admin/`, gắn tài nguyên tĩnh `admin-frontend/dist`)
- **Database & Media:** Cloudflare D1 `taman-db` · Workers KV `taman-media-kv` (`MEDIA_KV`)

Tài liệu thiết kế: [THIET-KE-STOREWEB-TAM-AN.md](doc/THIET-KE-STOREWEB-TAM-AN.md) · Runbook vận hành Cloudflare: [RUNBOOK-OPERATIONS-AND-R2.md](docs/cloudflare-migration/RUNBOOK-OPERATIONS-AND-R2.md).

---

## Khởi chạy local (Cloudflare Workers + 2 Frontend)

### Bảng cổng local

| Ứng dụng | Thư mục | Cổng local | Vai trò | Lệnh chạy |
|---|---|---|---|---|
| **Storefront Worker** | `workers/store/` | `http://localhost:8787` | Catalog, Đánh giá sản phẩm, Cart Quote, Orders, Tracking, Webhooks, CMS, Sỉ, `/uploads/*` | `npm run dev:store` |
| **Admin Worker** | `workers/admin/` | `http://localhost:8788` | Cookie Auth, Dashboard, Orders/Vận đơn, Inventory, Products, Duyệt đánh giá, CMS, Sỉ, `/uploads/*` | `npm run dev:admin` |
| **Storefront FE** | `frontend/` | `http://localhost:5173` | Giao diện bán lẻ (mặc định proxy `/api` & `/uploads` → `:8787`) | `npm --prefix frontend run dev` hoặc `run-fe.bat` |
| **Admin Console FE** | `admin-frontend/` | `http://localhost:5174` | Giao diện quản trị (mặc định proxy `/api` & `/uploads` → `:8788`) | `npm --prefix admin-frontend run dev` hoặc `run-admin-fe.bat` |
| **Shared TypeScript Core** | `packages/core/` | — | Contracts (`@taman/core/contracts`), D1 Schema/Migrations, Domain Rules, Seeders, Integrations | `npm run test:core` |

### Các bước chạy nhanh (PowerShell)

1. **Cài đặt dependencies** (root monorepo + 2 frontend):
   ```powershell
   npm install
   npm --prefix frontend install
   npm --prefix admin-frontend install
   ```

2. **Tạo file biến môi trường local cho 2 Workers** (từ file mẫu):
   ```powershell
   Copy-Item workers/store/.dev.vars.example workers/store/.dev.vars
   Copy-Item workers/admin/.dev.vars.example workers/admin/.dev.vars
   ```

3. **Áp dụng D1 migrations cục bộ** (dùng chung `--persist-to` để cả 2 Workers đọc/ghi cùng một D1 & KV local):
   ```powershell
   npx wrangler d1 migrations apply taman-db --local --config workers/store/wrangler.jsonc --persist-to .wrangler/shared-state
   ```

4. **Chạy 2 Workers ở 2 terminal riêng**:
   ```powershell
   # Terminal 1 — Storefront Worker (:8787)
   npx wrangler dev --port 8787 --config workers/store/wrangler.jsonc --persist-to .wrangler/shared-state

   # Terminal 2 — Admin Worker (:8788)
   npx wrangler dev --port 8788 --config workers/admin/wrangler.jsonc --persist-to .wrangler/shared-state
   ```
   > Có thể dùng nhanh `npm run dev:store` và `npm run dev:admin` khi chỉ cần chạy độc lập từng Worker.

5. **Chạy 2 Frontend** (Vite đã mặc định proxy `/api` và `/uploads` sang `:8787` / `:8788`):
   ```powershell
   # Terminal 3 — Storefront FE (:5173)
   npm --prefix frontend run dev

   # Terminal 4 — Admin Console FE (:5174)
   npm --prefix admin-frontend run dev
   ```

---

## Kiểm tra build, typecheck, test & deploy

```powershell
# Typecheck core + 2 Workers
npm run typecheck

# Chạy toàn bộ test (core + store worker + admin worker)
npm run test

# Build 2 Frontend (production — xem thêm biến môi trường trong RUNBOOK-OPERATIONS-AND-R2.md)
npm run build:fe
npm run build:admin-fe

# Deploy 2 Workers lên Cloudflare
npm run deploy:store
npm run deploy:admin
```

---

## Cấu trúc thư mục

- `packages/core/` — Lõi TypeScript dùng chung cho Workers và kiểu dữ liệu hợp đồng API (`@taman/core/contracts`) cho cả 2 Frontend
  - `src/contracts/` — Enum & DTO dùng chung giữa Workers và Frontends
  - `src/db/` & `migrations/` — Schema Drizzle + D1 SQLite migrations
  - `src/domain/` — Quy tắc định giá, tồn kho BOM, vòng đời đơn hàng/vận đơn, đối soát COD, tổng hợp đánh giá
  - `src/integrations/` — VietQR, PayOS, Nhanh.vn, Meta CAPI
  - `src/security/` & `src/storage/` — Cookie auth, password hashing, KV media storage
- `workers/store/` — Cloudflare Worker cho Storefront (`:8787`, production `baobitaman.asia`)
- `workers/admin/` — Cloudflare Worker cho Admin Console (`:8788`, production `admin.baobitaman.asia`)
- `frontend/` — Ứng dụng cửa hàng React cho khách lẻ (`:5173`)
  - `src/app/` — Định tuyến, Header/Footer bán lẻ, trang 404
  - `src/features/{catalog,cart,checkout,tracking,content,wholesale}/` — Màn hình mua hàng, đánh giá sản phẩm, tra cứu đơn, sỉ và trang thông tin
  - `src/shared/` — Design tokens, UI kit, HTTP client, re-export hợp đồng kiểu từ `@taman/core/contracts`
- `admin-frontend/` — Ứng dụng quản trị React (`:5174`)
  - `src/app/` — Layout sidebar back-office (`ConsoleLayout`), định tuyến quản trị
  - `src/features/{auth,dashboard,orders,products,combos,inventory,reviews,cms,wholesale,reports}/` — Đăng nhập, Tổng quan, Đơn hàng & Vận đơn, Sản phẩm & QR, Combo, Kho hàng, Đánh giá, CMS, Sỉ, Báo cáo
  - `src/shared/` — Design tokens back-office, UI kit, HTTP client (cookie auth), re-export hợp đồng kiểu từ `@taman/core/contracts`
  - `tests/` — Kiểm thử Playwright E2E cho đăng nhập Admin và QR sản phẩm
- `docs/` — Runbook vận hành Cloudflare, tài liệu tính năng và ghi chú review
