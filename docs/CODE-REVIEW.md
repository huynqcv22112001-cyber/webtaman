# Review code và cấu trúc dự án Tâm An

Phạm vi review gồm hai frontend React, hai Cloudflare Workers, lõi TypeScript trong `packages/core` và backend .NET. Kết quả dựa trên bản mã nguồn đang làm việc tại thời điểm review.

Ưu tiên xử lý xung đột giữa hủy đơn và tạo vận đơn, sau đó sửa cách ghi lịch sử tồn kho khi có nhiều thao tác đồng thời.

## Phát hiện theo mức ưu tiên

### P1 — Tạo vận đơn có thể ghi đè trạng thái đơn đã hủy

Admin Worker đọc trạng thái đơn rồi gọi Nhanh.vn. Khi nhận kết quả, Worker cập nhật đơn theo `id` mà không kiểm tra trạng thái hiện tại. Nếu đơn đã bị hủy và hoàn kho trong lúc chờ, lần cập nhật sau vẫn có thể chuyển đơn sang `HandedToCarrier`. Khi đó đơn đã có vận đơn trong khi hàng đã được hoàn vào kho.

**Đề xuất.** Dùng trạng thái trung gian cho thao tác tạo vận đơn và kiểm tra trạng thái đơn trong cùng giao dịch ghi vận đơn. Bổ sung kiểm thử cho trường hợp thao tác hủy đơn diễn ra trong lúc chờ Nhanh.vn. [Gọi Nhanh.vn](../workers/admin/src/routes/orders.ts#L1293) · [Ghi trạng thái đơn](../workers/admin/src/routes/orders.ts#L1419)

### P2 — Lịch sử tồn kho có thể lệch với tồn thực tế

Luồng đặt hàng và điều chỉnh kho tính `stockBefore` và `stockAfter` từ số tồn đọc trước giao dịch. Ví dụ, hai lượt xuất cùng đọc tồn là 10 và mỗi lượt xuất 2. Tồn thực tế về 6, nhưng cả hai dòng nhật ký có thể ghi `10 → 8`.

**Đề xuất.** Tính số tồn trước và sau từ dữ liệu thực tế trong cùng giao dịch cập nhật kho và ghi nhật ký. [Trừ kho khi đặt hàng](../workers/store/src/routes/orders.ts#L645) · [Điều chỉnh kho](../workers/admin/src/routes/inventory.ts#L950)

### P2 — Cách chạy trong README thiếu API đánh giá sản phẩm

README và cấu hình Vite mặc định sử dụng backend .NET ở cổng `5000/5001`. API gửi và duyệt đánh giá sản phẩm được triển khai trên Workers, nên các màn hình dùng API này sẽ gặp `404` khi chạy theo cấu hình mặc định.

**Đề xuất.** Đưa hướng dẫn chạy Workers lên đầu README, gồm cách trỏ hai frontend tới Worker tương ứng. Ghi rõ phạm vi tính năng của backend .NET trong giai đoạn chuyển đổi. [README](../README.md#L7) · [API đánh giá cửa hàng](../workers/store/src/routes/reviews.ts#L219) · [API duyệt đánh giá](../workers/admin/src/routes/reviews.ts#L126)

### P2 — Gửi trùng đánh giá đồng thời có thể trả `500`

Hai yêu cầu đánh giá cùng một sản phẩm trong cùng một đơn có thể cùng vượt qua bước kiểm tra trùng trước khi ghi. Ràng buộc cơ sở dữ liệu chỉ cho lưu một đánh giá. Yêu cầu còn lại gặp lỗi khi ghi, chưa được chuyển thành `409 REVIEW_ALREADY_SUBMITTED` như khi phát hiện trùng ở bước kiểm tra.

**Đề xuất.** Ánh xạ lỗi vi phạm ràng buộc của cặp đơn hàng và sản phẩm sang `409 REVIEW_ALREADY_SUBMITTED`. [Ghi đánh giá](../workers/store/src/routes/reviews.ts#L427) · [Ràng buộc cơ sở dữ liệu](../packages/core/migrations/0002_product_reviews_and_sold.sql#L44)

## Cấu trúc code

Storefront và admin được tách thành ứng dụng riêng. Cách tổ chức React theo `features` và đặt quy tắc nghiệp vụ trong `packages/core` giúp xác định nơi cần sửa khi tính năng thay đổi.

- **Dùng chung kiểu dữ liệu API.** `ProductReviewDto` và các kiểu liên quan đang được khai báo ở cả frontend và core. Cho hai frontend import các kiểu phù hợp từ `@taman/core/contracts` để thay đổi hợp đồng API được kiểm tra khi build. [Kiểu trong core](../packages/core/src/contracts/storefrontDtos.ts#L340) · [Kiểu trong frontend](../frontend/src/shared/types/catalog.ts#L74)
- **Tách các luồng lớn theo nghiệp vụ.** Route đơn hàng admin đang xử lý tra cứu, đổi trạng thái, thanh toán và vận đơn. Trang combo gom chỉnh cấu hình, quản lý ảnh và xem trước vào cùng component. Nên bắt đầu tách luồng vận đơn và trình chỉnh sửa combo để dễ kiểm thử riêng. [Route đơn hàng admin](../workers/admin/src/routes/orders.ts#L552) · [Trang quản trị combo](../admin-frontend/src/features/combos/pages/CombosAdminPage.tsx#L290)

## Kết quả kiểm tra

| Kiểm tra | Kết quả |
| --- | --- |
| Build storefront và admin frontend | Cả hai thành công |
| Typecheck core và Workers | Đạt |
| Core TypeScript | 123/123 |
| Store Worker | 32/32 |
| Admin Worker | 32/32 |
| Backend .NET | 81/81 |
| Playwright đăng nhập admin và QR | 6/6 |

Hai bộ test Workers đạt khi chạy tuần tự với timeout tăng. Runtime test cục bộ dùng compatibility date `2025-09-06`, còn cấu hình deploy dùng `2026-12-07`. Các tình huống đồng thời nêu trên được xác định qua đọc code. [Cấu hình Store Worker](../workers/store/wrangler.jsonc#L5) · [Cấu hình Admin Worker](../workers/admin/wrangler.jsonc#L5)
