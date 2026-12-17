# Wave 1 / Track B2 — Pure Domain Rules & Unit Tests

- **Wave:** `Wave 1` — chạy **SONG SONG** với Track B1, B3, B4.
- **Phụ thuộc:** Chỉ cần `Wave 0` hoàn tất.
- **Mục tiêu:** Port toàn bộ **luật nghiệp vụ lõi (Pure Domain Logic)** từ `backend/Store.Core/Domain/Rules/` sang TypeScript thuần (không phụ thuộc D1/HTTP/Cloudflare binding) và port toàn bộ bộ test domain từ `backend/Store.Api.Tests/Domain/` sang Vitest để đảm bảo **0 sai lệch tính toán tiền, quà tặng, tồn kho BOM, trạng thái đơn và đối soát COD**.

---

## 1. File Ownership (Phạm vi được tạo/sửa)

### Được tạo / sửa
- `packages/core/src/domain/inventoryStock.ts`
- `packages/core/src/domain/orderPricing.ts`
- `packages/core/src/domain/orderStatusTransitions.ts`
- `packages/core/src/domain/shippingAndPaymentFlow.ts`
- `packages/core/src/domain/codReconciliation.ts`
- `packages/core/src/domain/wholesalePricing.ts`
- `packages/core/src/domain/phoneAndCodes.ts` (chuẩn hóa SĐT VN, sinh mã `TA-YYYYMMDD-XXXX`, `PN-YYYYMMDD-XXXX`, `SI-MAU-...`, chuẩn hóa tìm kiếm tiếng Việt)
- `packages/core/src/domain/index.ts`
- `packages/core/tests/domain/inventoryStock.test.ts`
- `packages/core/tests/domain/orderPricing.test.ts`
- `packages/core/tests/domain/orderStatusTransitions.test.ts`
- `packages/core/tests/domain/vietQrCodNhanhFlow.test.ts`
- `packages/core/tests/domain/wholesalePricing.test.ts`

### Cấm sửa
- `packages/core/migrations/**`, `packages/core/src/db/**`, `packages/core/seed/**` (Track B1)
- `packages/core/src/integrations/**`, `src/security/**`, `src/storage/**` (Track B3)
- `frontend/**`, `admin-frontend/**` (Track B4)
- `workers/**`, `backend/**`

---

## 2. Tài liệu nguồn bắt buộc đọc đối chiếu

- `backend/Store.Core/Domain/Rules/InventoryStockCalculator.cs`
- `backend/Store.Core/Domain/Rules/OrderPricingRules.cs`
- `backend/Store.Core/Domain/Rules/OrderStatusTransitions.cs`
- `backend/Store.Core/Domain/Rules/ShippingAndPaymentFlowRules.cs`
- `backend/Store.Core/Domain/Rules/WholesalePricingRules.cs`
- `backend/Store.Core/Infrastructure/Services/DefaultShippingFeeCalculator.cs`
- `backend/Store.Core/Infrastructure/Shipping/CodReconciliationService.cs`
- `backend/Store.Api/Features/Checkout/DatabaseGiftPolicy.cs`
- Toàn bộ bộ test gốc:
  - `backend/Store.Api.Tests/Domain/OrderPricingServiceTests.cs`
  - `backend/Store.Api.Tests/Domain/OrderStatusTransitionsTests.cs`
  - `backend/Store.Api.Tests/Domain/VietQrCodNhanhFlowTests.cs`
  - `backend/Store.Api.Tests/Domain/WholesalePricingRulesTests.cs`

---

## 3. Công việc chi tiết (Từng module nghiệp vụ)

### 3.1 Tồn kho vật lý & BOM Combo (`inventoryStock.ts`)
- Chỉ SKU không phải `Combo` (`SingleBag`, `Pump`, `Accessory`) mới nắm giữ tồn kho vật lý `stockQuantity`.
- `computeEffectiveStock(product, componentsBySku)`:
  - Nếu không phải `Combo`: trả `Math.max(0, product.stockQuantity)`.
  - Nếu là `Combo`: trả `min(Math.floor(comp.stockQuantity / bom.quantity))` trên toàn bộ thành phần BOM; trả `0` nếu thiếu thành phần, thành phần rỗng, hoặc bất kỳ thành phần nào có `saleStatus === "Discontinued"`.
  - Trả thêm `bottleneckComponentSku` phục vụ màn hình `/api/admin/inventory`.
- `expandPhysicalDemand(lines, productsBySku)`:
  - Gom toàn bộ dòng mua (`Purchase`) + dòng quà (`Gift`), bung từng `Combo` thành danh sách SKU vật lý thành phần và cộng dồn tổng số lượng vật lý cần trừ cho từng SKU.
  - Phải phát hiện chính xác trường hợp **giỏ có cả túi lẻ + combo cùng rút chung 1 SKU túi vật lý** vượt quá `stockQuantity` → ném `DomainError` `409 INSUFFICIENT_STOCK`.

### 3.2 Tính giá, Phí ship & Quà tặng (`orderPricing.ts`)
- Gom các dòng trùng SKU (không phân biệt hoa/thường), từ chối số lượng `<= 0`.
- Kiểm tra trạng thái bán: từ chối `Discontinued`, `PendingPrice` / `priceVnd <= 0`, `OutOfStock`, hoặc vượt tồn kho hiệu dụng (đúng mã lỗi `errorCode` gốc).
- **Quy tắc quà tặng (`evaluateGiftPolicy`):**
  - Chỉ đếm tổng số lượng của các dòng **túi lẻ độc lập** (`type === "SingleBag"`). **Tuyệt đối không** đếm số túi nằm bên trong `Combo`.
  - Đọc `giftThresholdSingleBags` (mặc định `6`) và `giftProductSku` (mặc định `"PUMP-HAND"`), `allowMultipleGifts = false`.
  - Nếu đạt ngưỡng: kiểm tra tồn kho vật lý còn lại của SKU quà **sau khi đã trừ nhu cầu mua** (`remaining = giftStock - purchasedGiftDemand`); chỉ tặng `min(giftQty, remaining)` với đơn giá `0đ` (`lineType = "Gift"`). Nếu SKU quà hết hàng hoặc `Discontinued`, không lỗi đơn mà ghi nhận không còn quà khả dụng đúng hành vi C#.
- **Phí vận chuyển (`calculateShippingFee`):**
  - Trả `null` nếu địa chỉ chưa đủ `province` + `district` + `ward`; ngược lại trả phí cố định cấu hình (mặc định `30_000` VND, `isSampleFee = true`).
- Tính `subtotalVnd`, `shippingFeeVnd`, `totalVnd` hoàn toàn bằng số nguyên (`number` an toàn tới `Number.MAX_SAFE_INTEGER`, làm tròn/kiểm tra `Number.isSafeInteger`).

### 3.3 State Machine Đơn hàng (`orderStatusTransitions.ts`)
- Ma trận chuyển trạng thái hợp lệ:
  - `New` → `Confirmed`, `Cancelled`
  - `Confirmed` → `Packing`, `Cancelled`
  - `Packing` → `HandedToCarrier`, `Cancelled`
  - `HandedToCarrier` → `Completed`, `Returned`
  - `Completed`, `Cancelled`, `Returned` → **terminal** (không cho chuyển đi đâu nữa, ném `409`).
- Khởi tạo `PaymentStatus`: `Cod` → `PendingCod`; `VietQr` → `PendingTransferConfirmation`.
- Cờ `shouldRestoreInventory(prevStatus, nextStatus)`: chỉ hoàn kho khi chuyển từ trạng thái chưa hủy sang `Cancelled`.

### 3.4 Luồng Đóng gói, PayOS, Vận đơn Nhanh.vn & Đối soát COD (`shippingAndPaymentFlow.ts`, `codReconciliation.ts`)
- `validatePackageConfirmation(order, pkg)`:
  - Yêu cầu địa chỉ đủ, đơn không ở trạng thái terminal, `weightGrams` trong `10..100000`, `length/width/height` trong `1..200`.
  - Nếu `VietQr`: bắt buộc `paymentStatus === "Paid"` và `paidAmountVnd >= totalVnd`, tính `codAmountToSendVnd = 0`.
  - Nếu `Cod`: bắt buộc đơn đã xác nhận (`operationalStatus !== "New"`), tính `codAmountToSendVnd = Math.max(0, totalVnd - paidAmountVnd)`.
- `applyVerifiedPayOsPayment(order, receivedAmountVnd, transactionRef, utcNow)`:
  - Chống cộng trùng theo `transactionRef` (idempotent).
  - Cộng dồn `paidAmountVnd`; nếu chưa đủ `totalVnd` vẫn giữ `PendingTransferConfirmation`; nếu đủ `>= totalVnd` chuyển `paymentStatus = "Paid"` và tự chuyển `New → Confirmed`.
- `applyNhanhWebhook(order, shipment, webhookInput, utcNow)`:
  - Map chính xác mã trạng thái Nhanh.vn sang `ShipmentDeliveryStatus` & cập nhật `OrderOperationalStatus` (`Delivered → Completed`, `Returned → Returned`), cập nhật phí vận chuyển/COD/hoàn.
  - **Bất biến quan trọng:** Đơn COD khi hãng báo đã giao/đã thu hộ chỉ chuyển sang `CodCollectedPendingReconciliation` — **KHÔNG BAO GIỜ** tự nhảy sang `Paid` cho tới khi kế toán đối soát `Settled` kèm `bankStatementReference`!
- `applyCodReconciliation(order, shipment, request, utcNow)`:
  - Tính `netCodReceivableVnd = codCollectedAmountVnd - carrierShippingFeeVnd - carrierCodFeeVnd - returnFeeVnd`.
  - Khi `Settled`: bắt buộc có `bankStatementReference`, cập nhật `order.paymentStatus = "Paid"`.

### 3.5 Bảng giá Bán sỉ (`wholesalePricing.ts`)
- Sắp xếp các `active` tiers theo `(minQuantity ASC, sortOrder ASC)`.
- Chọn mốc cao nhất thỏa `totalQty >= tier.minQuantity`.
- Tra đơn giá mỗi SKU sỉ từ `tierPrices[activeTier.tierKey]`, fallback lùi về mốc thấp hơn → mốc đầu tiên → `defaultPriceVnd`.
- Xác thực tổng tiền & từng dòng đơn mẫu sỉ (phát hiện sai lệch giá → `409`).

### 3.6 Chuẩn hóa SĐT, Mã đơn & Tìm kiếm tiếng Việt (`phoneAndCodes.ts`)
- Chuẩn hóa SĐT VN 10 chữ số (`+84...` / `84...` → `0...`, bỏ khoảng trắng/dấu chấm/gạch ngang).
- Sinh mã ngẫu nhiên an toàn bằng **`crypto.getRandomValues`** (tuyệt đối không dùng `Math.random()`!):
  - `TA-YYYYMMDD-XXXX` (múi giờ VN UTC+7 hoặc UTC khớp C#)
  - `PN-YYYYMMDD-XXXX` (phiếu nhập kho)
  - `SI-MAU-{id}` (đơn mẫu sỉ)
- Helper chuẩn hóa chuỗi tiếng Việt không dấu/lowercase (`normalizeVietnameseSearch`) dùng cho lọc sản phẩm/kho trên SQLite/D1.

---

## 4. Definition of Done (Tiêu chí nghiệm thu Track B2)

- [ ] Toàn bộ 5 file test trong `packages/core/tests/domain/` pass 100% với `vitest`, phủ đủ toàn bộ test case từ 4 file test domain C# gốc.
- [ ] Không import bất kỳ module nào của `db/`, `integrations/`, `hono`, hay `cloudflare:workers` (100% pure TypeScript).
- [ ] Không sử dụng `Math.random()` ở bất kỳ chỗ sinh mã nào.
- [ ] `npm run typecheck` và `npm run test:core` pass sạch.
