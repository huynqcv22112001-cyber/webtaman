# Runbook Vận hành & Lộ trình nâng cấp R2 — Tâm An trên Cloudflare Workers

## 1. Kiến trúc production

- **Storefront:** `https://baobitaman.asia` (`www.baobitaman.asia` 301 → apex) → Worker `taman-store` (`workers/store/`)
- **Admin Console:** `https://admin.baobitaman.asia` → Worker `taman-admin` (`workers/admin/`)
- **Database:** Cloudflare D1 `taman-db` (SQLite, Time Travel 7 ngày tự động trên gói Free)
- **Media upload tạm thời:** Workers KV `taman-media-kv` (`MEDIA_KV`, Free 1 GB + Edge Cache `caches.default`)

---

## 2. Lệnh thường dùng

### Build & kiểm tra toàn bộ
```powershell
npm run typecheck
npm run test
```

### Build lại 2 Frontend (production)
```powershell
$env:VITE_API_BASE_URL = ""
$env:VITE_PUBLIC_SITE_URL = "https://baobitaman.asia"
npm run build:fe

$env:VITE_API_BASE_URL = ""
$env:VITE_STOREFRONT_URL = "https://baobitaman.asia"
npm run build:admin-fe
```

### Áp dụng D1 migration mới
```powershell
Push-Location workers/store
npx wrangler d1 migrations apply taman-db --remote
Pop-Location
```

### Deploy 2 Workers
```powershell
npm run deploy:store
npm run deploy:admin
```

### Quản lý Secrets (không bao giờ ghi vào `wrangler.jsonc`)
```powershell
# Admin session secret (xoay vòng bằng chuỗi ngẫu nhiên >= 32 bytes)
npx wrangler secret put ADMIN_SESSION_SECRET --config workers/admin/wrangler.jsonc

# VietQR / PayOS / Nhanh.vn / Meta CAPI
npx wrangler secret put VIETQR_BANK_BIN --config workers/store/wrangler.jsonc
npx wrangler secret put VIETQR_BANK_NAME --config workers/store/wrangler.jsonc
npx wrangler secret put VIETQR_ACCOUNT_NUMBER --config workers/store/wrangler.jsonc
npx wrangler secret put VIETQR_ACCOUNT_NAME --config workers/store/wrangler.jsonc
npx wrangler secret put PAYOS_CLIENT_ID --config workers/store/wrangler.jsonc
npx wrangler secret put PAYOS_API_KEY --config workers/store/wrangler.jsonc
npx wrangler secret put PAYOS_CHECKSUM_KEY --config workers/store/wrangler.jsonc
npx wrangler secret put NHANH_ACCESS_TOKEN --config workers/store/wrangler.jsonc
npx wrangler secret put NHANH_SECRET_KEY --config workers/store/wrangler.jsonc
npx wrangler secret put NHANH_ACCESS_TOKEN --config workers/admin/wrangler.jsonc
npx wrangler secret put NHANH_SECRET_KEY --config workers/admin/wrangler.jsonc
npx wrangler secret put META_PIXEL_ID --config workers/store/wrangler.jsonc
npx wrangler secret put META_CAPI_ACCESS_TOKEN --config workers/store/wrangler.jsonc
```

### Sao lưu & Khôi phục D1 (Time Travel)
```powershell
# Export snapshot SQL về máy
npx wrangler d1 export taman-db --remote --output=taman-backup.sql --config workers/store/wrangler.jsonc

# Xem bookmark Time Travel & khôi phục về 1 thời điểm (Free giữ 7 ngày)
npx wrangler d1 time-travel info taman-db --config workers/store/wrangler.jsonc
```

---

## 3. Lộ trình nâng cấp sang Cloudflare R2 sau này (khi bạn bật R2 trên Dashboard)

Nhờ toàn bộ code upload/serve đã đi qua interface `MediaStorage` (`packages/core/src/contracts/storage.ts`):

1. Bật **R2** trên Cloudflare Dashboard và tạo bucket `taman-media`.
2. Thêm `packages/core/src/storage/r2MediaStorage.ts` cài đặt `MediaStorage` dùng `R2Bucket` (`put`, `get`, `delete`).
3. Thêm binding vào cả `workers/store/wrangler.jsonc` và `workers/admin/wrangler.jsonc`:
   ```jsonc
   "r2_buckets": [
     { "binding": "MEDIA_BUCKET", "bucket_name": "taman-media" }
   ]
   ```
4. Chạy `npm run cf:types`, đổi `new KvMediaStorage(c.env.MEDIA_KV)` thành helper ưu tiên `R2MediaStorage` (có thể fallback đọc `MEDIA_KV` trong giai đoạn chuyển tiếp hoặc copy toàn bộ key `uploads/*` sang R2).
5. Deploy lại 2 Workers — không cần sửa bất kỳ dòng code nào ở `frontend/` hay `admin-frontend/`.
