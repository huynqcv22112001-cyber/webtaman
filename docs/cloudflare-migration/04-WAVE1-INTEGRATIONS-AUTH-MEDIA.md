# Wave 1 / Track B3 — External Integrations, Admin Auth & KV Media Storage

- **Wave:** `Wave 1` — chạy **SONG SONG** với Track B1, B2, B4.
- **Phụ thuộc:** Chỉ cần `Wave 0` hoàn tất.
- **Mục tiêu:** Cài đặt toàn bộ lớp tích hợp bên thứ 3 (**VietQR, PayOS, Nhanh.vn, Meta CAPI**), hệ thống **Admin Auth (PBKDF2 + Signed Cookie)** tương thích Workers Free (<10ms CPU), và adapter **`KvMediaStorage`** tạm thay R2 (cài đặt đúng `MediaStorage` interface của Wave 0 để về sau đổi sang R2 trong 1 file).

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `packages/core/src/integrations/vietQr.ts`
- `packages/core/src/integrations/payOs.ts`
- `packages/core/src/integrations/nhanhVn.ts`
- `packages/core/src/integrations/metaEvents.ts`
- `packages/core/src/integrations/index.ts`
- `packages/core/src/security/cryptoUtils.ts` (constant-time compare, HMAC-SHA256, SHA-256 hex)
- `packages/core/src/security/password.ts` (PBKDF2-HMAC-SHA512 tương thích ASP.NET Core Identity v3 + verify/hash mới)
- `packages/core/src/security/sessionCookie.ts` (ký/xác thực cookie `taman_admin_session`, sliding expiration)
- `packages/core/src/security/index.ts`
- `packages/core/src/storage/kvMediaStorage.ts` (cài đặt `MediaStorage` trên `KVNamespace` + validate file ảnh + Edge Cache helper)
- `packages/core/src/storage/index.ts`
- `packages/core/tests/integrations/payOsAndVietQr.test.ts`
- `packages/core/tests/integrations/nhanhVnAndMeta.test.ts`
- `packages/core/tests/integrations/authAndMedia.test.ts`

### Cấm sửa
- `packages/core/migrations/**`, `packages/core/src/db/**`, `packages/core/seed/**` (Track B1)
- `packages/core/src/domain/**` (Track B2)
- `frontend/**`, `admin-frontend/**` (Track B4)
- `workers/**`, `backend/**`

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `backend/Store.Core/Infrastructure/Payments/VietQrService.cs`
- `backend/Store.Core/Infrastructure/Payments/PayOsService.cs`
- `backend/Store.Core/Infrastructure/Shipping/NhanhVnClient.cs`
- `backend/Store.Core/Infrastructure/Shipping/NhanhWaybillOrchestrator.cs`
- `backend/Store.Api/Features/Marketing/MetaEvents.cs`
- `backend/Store.Admin.Api/Program.cs` (cấu hình cookie `taman_admin_session`)
- `backend/Store.Admin.Api/Features/Admin/AdminEndpoints.cs` (luồng upload product image & delete)
- `backend/Store.Admin.Api/Features/Admin/AdminCmsAndWholesaleEndpoints.cs` (luồng `/media/upload` & `AllowedUploadFolders`)
- `backend/Store.Core/Web/LocalStorageExtensions.cs`

---

## 3. Công việc chi tiết

### 3.1 Bảo mật & Crypto chuẩn Cloudflare Workers (`packages/core/src/security/`)
- **Bắt buộc dùng Web Crypto API (`crypto.subtle`, `crypto.getRandomValues`)** — chạy native C++ trên V8, giữ thời gian CPU cực thấp cho Workers Free (10ms limit).
- **`cryptoUtils.ts`**:
  - `timingSafeEqual(a, b)`: so sánh constant-time trên `Uint8Array` (không so sánh `===` trực tiếp trên chuỗi secret/chữ ký!).
  - `hmacSha256Hex(secret, message)` và `sha256Hex(message)`.
- **`password.ts`**:
  - Hỗ trợ **định dạng ASP.NET Core Identity v3** (`0x01` + PRF `HMACSHA512` + 100,000 iterations + 16-byte salt + 32-byte subkey, Base64) để nếu sau này import `admin_users` từ DB cũ vẫn đăng nhập bình thường, đồng thời hỗ trợ hash mật khẩu mới bằng PBKDF2-HMAC-SHA512 (kiểm chứng thời gian chạy trên Workers runtime; nếu vượt ngưỡng CPU Free trên Miniflare thì cho phép cấu hình iterations hoặc dùng định dạng prefix `v1:pbkdf2:...` an toàn).
- **`sessionCookie.ts`**:
  - Tạo token dạng `base64url(payloadJson).base64url(hmacSha256(secret, payload))` chứa `{ sub, username, displayName, role, iat, exp }`.
  - Hỗ trợ `parseSessionCookie(cookieHeader, cookieName)`, `verifySessionToken(token, secret, nowMs)`, `shouldRenewSliding(payload, sessionHours, nowMs)` (renew khi đã qua 50% thời hạn 12 giờ), `buildSetSessionCookieHeader(...)` (`HttpOnly; Path=/; SameSite=Lax; Max-Age=...` + `Secure` khi HTTPS), và `buildClearSessionCookieHeader(...)`.

### 3.2 Tích hợp Thanh toán, Vận chuyển & Marketing (`packages/core/src/integrations/`)
- **`vietQr.ts`**:
  - Sinh URL `{imageBaseUrl}/{bankBin}-{accountNumber}-{template}.png?amount={amountVnd}&addInfo={publicOrderCode}&accountName={accountName}` khi đã cấu hình đủ `bankBin` + `accountNumber`.
- **`payOs.ts`**:
  - Sinh `payOsOrderCode = epochSeconds * 100_000 + (uint32(SHA256(publicOrderCode)) % 100_000)` (an toàn trong giới hạn integer JS).
  - `createPaymentLink(input)`: ký `amount=...&cancelUrl=...&description=...&orderCode=...&returnUrl=...` bằng HMAC-SHA256 (`checksumKey`), gọi `POST {baseUrl}/v2/payment-requests` với `x-client-id`, `x-api-key`, timeout 8s; fallback êm về VietQR tĩnh nếu PayOS tắt hoặc lỗi mạng.
  - `verifyWebhookSignature(payload, checksumKey)`: sắp xếp đúng **16 trường** của `data` theo thứ tự chữ cái (khớp chính xác `PayOsService.cs`), ký HMAC-SHA256 và so sánh bằng `timingSafeEqual`.
- **`nhanhVn.ts`**:
  - `verifyWebhookToken(provided, secretKey)`: constant-time compare (cho phép secret rỗng ở chế độ local sandbox giống C#).
  - `lookupOrderByExternalId(externalOrderId)` và `createWaybill(request)`:
    - Khi `useSandboxSimulation = true` hoặc chưa cấu hình credentials: mô phỏng deterministic bằng SHA-256 ra mã vận đơn kiểu `GHN12345678VN` / `GHTK...` / `JT...` / `VTP...`, phí 30,000đ giống hệt `NhanhVnClient.cs`.
    - Khi Live: gửi `application/x-www-form-urlencoded` (`version`, `appId`, `businessId`, `accessToken`, `data`) tới `{baseUrl}/api/order/index` và `/api/order/add` (timeout 10s).
- **`metaEvents.ts`**:
  - Whitelist attribution keys: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid`.
  - Hash user data SHA-256 lowercase (`ph` = `84` + phone bỏ `0` đầu, `fn`, `ln`, `st`, `country = "vn"`).
  - `buildPurchasePayload(...)` (dùng `event_id = order.id` để dedup với Pixel trình duyệt) & `sendMetaEvent(payload, config)` gọi Graph API `v25.0` (timeout 8s, hỗ trợ `META_TEST_EVENT_CODE`).

### 3.3 Lưu trữ Media tạm bằng Workers KV (`packages/core/src/storage/kvMediaStorage.ts`)
- Cài đặt `KvMediaStorage implements MediaStorage` (không đụng R2 ở giai đoạn này):
  - Key format chuẩn: `uploads/{folder}/{fileName}` (giống đường dẫn URL `/uploads/{folder}/{fileName}`).
  - Lưu value là `ArrayBuffer` với KV `metadata: { contentType, size, uploadedAtUtc }`.
  - Validate upload khớp 100% C#:
    - Dung lượng tối đa: **10 MB** (`10 * 1024 * 1024`, nhỏ hơn giới hạn 25 MiB của KV).
    - Đuôi cho phép: `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`, `.avif`.
    - MIME cho phép: `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif`.
    - Thư mục hợp lệ cho `/media/upload`: `cms`, `guides`, `reviews`, `wholesale`, `showcase`, `products` (khác/rỗng → mặc định `cms`).
    - Chuẩn hóa tên file an toàn (`safeSku` / `safeBase <= 40` + `-{uuid32}{ext}` — chặn path traversal `..`).
  - Helper `serveUploadFromStorage(request, storage, ctx)` tích hợp **Cloudflare Cache API (`caches.default`)** + `Cache-Control: public, max-age=604800` + `ETag` để tiết kiệm tối đa lượt đọc KV trên gói Free!
  - Ghi chú rõ trong comment vị trí sẽ cắm `R2MediaStorage` sau này.

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track B3)

- [ ] Tất cả unit tests trong `packages/core/tests/integrations/` pass 100%:
  - Verify chữ ký PayOS webhook với vector dữ liệu chuẩn (đúng chữ ký → `true`, sai 1 byte → `false`).
  - Verify VietQR URL sinh ra đúng query params & encoding.
  - Verify Nhanh.vn sandbox deterministic + verify webhook token.
  - Verify Meta CAPI hashing (SĐT VN → `84...`, tên tách `fn`/`ln`).
  - Verify PBKDF2 hash/verify (bao gồm 1 hash mẫu sinh từ ASP.NET Identity v3) + verify signed cookie & sliding expiry.
  - Verify `KvMediaStorage` validate MIME/size/path traversal & put/get/delete với mock `KVNamespace`.
- [ ] Không có secret nào bị hardcode trong source code.
- [ ] `npm run typecheck` và `npm run test:core` pass sạch.
