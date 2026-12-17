# Wave 1 / Track B4 — Frontend & Admin Frontend Cloud-Readiness

- **Wave:** `Wave 1` — chạy **SONG SONG** với Track B1, B2, B3 (thậm chí có thể chạy độc lập ngay vì chỉ đụng `frontend/` và `admin-frontend/`).
- **Phụ thuộc:** Không phụ thuộc code của B1/B2/B3; chỉ cần thống nhất quy ước biến môi trường & domain trong `00-MASTER-PLAN.md`.
- **Mục tiêu:** Chuẩn hóa 2 ứng dụng React 19 + Vite hiện có để build ra static assets gọn sạch cho Cloudflare Workers Static Assets (`baobitaman.asia` và `admin.baobitaman.asia`) mà **giữ nguyên 100% giao diện & luồng người dùng**, xử lý dứt điểm lỗi thiếu ảnh preview `/images/home/*` & `/images/showcase/*` trên Admin, và dọn thông báo lỗi hardcode cổng `:5001`.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `frontend/package.json` (bổ sung script build production nếu cần)
- `frontend/.env.production.example`
- `frontend/public/_headers` (cấu hình cache headers chuẩn cho Workers Static Assets thay `frontend/nginx.conf`)
- `admin-frontend/package.json` (script đồng bộ ảnh preview dùng chung trước khi build)
- `admin-frontend/.env.production.example`
- `admin-frontend/public/_headers` (thay `admin-frontend/nginx.conf`)
- `admin-frontend/src/shared/api/httpClient.ts` (sửa chuỗi thông báo lỗi hardcode `Store.Admin.Api (:5001)`)
- Các file cấu hình Vite nếu cần (`frontend/vite.config.ts`, `admin-frontend/vite.config.ts`) — giữ nguyên dev proxy `:5000` / `:5001` để dev local cũ không bị gãy!

### Cấm sửa
- `packages/**`, `workers/**`, `backend/**`, `infra/**`
- Không đổi cấu trúc route hay payload API (vì Backend Workers đang port 1-1 theo hợp đồng hiện tại).

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `frontend/vite.config.ts`, `frontend/index.html`, `frontend/nginx.conf`, `frontend/package.json`
- `frontend/src/shared/api/httpClient.ts`
- `admin-frontend/vite.config.ts`, `admin-frontend/index.html`, `admin-frontend/nginx.conf`, `admin-frontend/package.json`
- `admin-frontend/src/shared/api/httpClient.ts`
- `admin-frontend/src/features/auth/store/AdminAuthContext.tsx`
- Các file trong `admin-frontend/src/` tham chiếu `/images/home/` hoặc `/images/showcase/` (`ImageFieldWithUpload.tsx`, `StorefrontCmsPage.tsx`, `WholesaleAdminPage.tsx`, `defaultCmsData.ts`)

---

## 3. Công việc chi tiết

### 3.1 Cấu hình Cache & Security Headers (`_headers` cho Workers Static Assets)
Cloudflare Workers Static Assets hỗ trợ file `public/_headers` (sao chép tự động vào `dist/_headers`) để thay thế hoàn toàn các block `location /assets/` và `location = /index.html` trong `nginx.conf`:
- **`frontend/public/_headers`:**
  ```text
  /assets/*
    Cache-Control: public, max-age=31536000, immutable

  /images/*
    Cache-Control: public, max-age=604800

  /index.html
    Cache-Control: no-cache
  ```
- **`admin-frontend/public/_headers`:**
  - Giống trên + thêm `X-Robots-Tag: noindex, nofollow` và `X-Frame-Options: DENY` cho toàn bộ `/*` để trang quản trị không bị index hay nhúng iframe.

### 3.2 Biến môi trường Build Production (`VITE_*`)
- **`frontend/.env.production.example`:**
  - `VITE_API_BASE_URL=` *(để trống để chạy same-origin trên `https://baobitaman.asia`)*
  - `VITE_PUBLIC_SITE_URL=https://baobitaman.asia` *(plugin `storefront-share-url` trong `vite.config.ts` thay `__STORE_ORIGIN__` trong `frontend/index.html` thành `https://baobitaman.asia` cho thẻ `og:image`)*
  - `VITE_META_PIXEL_ID=` *(để trống nếu chưa bật)*
- **`admin-frontend/.env.production.example`:**
  - `VITE_API_BASE_URL=` *(để trống để chạy same-origin trên `https://admin.baobitaman.asia` — bắt buộc cho cookie `SameSite=Lax`)*
  - `VITE_STOREFRONT_URL=https://baobitaman.asia` *(dùng cho các nút "Xem ngoài cửa hàng" trên 8 trang Admin)*

### 3.3 Khắc phục ảnh tĩnh preview trên `admin-frontend`
- Hiện tại `admin-frontend/public/images/` chỉ có `logo-tam-an*.png` và `products/*.jpg`, **thiếu** `home/*` và `showcase/*` dù CMS Editor/Preview trong Admin render `<img src="/images/home/...">` và `<img src="/images/showcase/...">`.
- Kiểm tra dung lượng `frontend/public/images/` (~19 MB, 70 file — hoàn toàn nằm dưới giới hạn 20.000 file / 25 MB mỗi file của Workers Static Assets).
- Chọn 1 giải pháp sạch, không lặp file rác trong Git:
  - **Khuyến nghị:** Viết 1 script Node nhỏ (`admin-frontend/scripts/sync-shared-images.mjs`) chạy trong `postbuild` để copy các file còn thiếu từ `../frontend/public/images/` sang `admin-frontend/dist/images/` (không ghi vào `admin-frontend/public/` để tránh nhân đôi ảnh trong Git; Track C3 cũng sẽ có thêm fallback route nếu thiếu).

### 3.4 Dọn dẹp thông báo lỗi hardcode trong `admin-frontend`
- Trong `admin-frontend/src/shared/api/httpClient.ts`:
  - Đổi các chuỗi lỗi đang ghi cứng `Store.Admin.Api (:5001)` sang thông báo chung gọn gàng (ví dụ: `"Không thể kết nối tới máy chủ quản trị Tâm An. Vui lòng kiểm tra kết nối mạng và thử lại."`).
- Kiểm tra nhanh xem còn URL `localhost:5173` / `localhost:5000` / `localhost:5001` nào bị hardcode ngoài `vite.config.ts` và fallback mặc định của `VITE_STOREFRONT_URL` không.

### 3.5 Đảm bảo tương thích Local Dev (không làm hỏng `run-fe.bat` / `run-admin-fe.bat`)
- Giữ nguyên `server.proxy` và `preview.proxy` trỏ `VITE_API_PROXY_TARGET` / `VITE_ADMIN_API_PROXY_TARGET` (nhưng bây giờ có thể trỏ sang cổng Wrangler local của `workers/store` và `workers/admin` khi dev!).

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track B4)

- [ ] `cd frontend && npm run typecheck && VITE_PUBLIC_SITE_URL=https://baobitaman.asia npm run build` thành công.
- [ ] Kiểm tra `frontend/dist/index.html` có đúng `<meta property="og:image" content="https://baobitaman.asia/images/home/share-tam-an.jpg" />` (không còn `__STORE_ORIGIN__`).
- [ ] Kiểm tra `frontend/dist/_headers` tồn tại và đúng cú pháp.
- [ ] `cd admin-frontend && npm run typecheck && VITE_STOREFRONT_URL=https://baobitaman.asia npm run build` thành công.
- [ ] Kiểm tra `admin-frontend/dist/images/home/` và `admin-frontend/dist/images/showcase/` có đầy đủ ảnh sau build.
- [ ] Không còn chuỗi hardcode `:5001` trong thông báo lỗi người dùng của `admin-frontend`.
