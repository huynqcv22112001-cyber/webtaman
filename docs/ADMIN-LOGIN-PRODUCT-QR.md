# Kế hoạch triển khai đăng nhập Admin và QR sản phẩm

## 1. Chỉ mở Admin sau khi xác thực

- Dùng lại phiên cookie và ba API hiện có tại `/api/admin/auth` gồm `me`, `login` và `logout`.
- Kiểm tra phiên trước khi dựng giao diện quản trị. Trong lúc chờ chỉ hiển thị trạng thái kiểm tra. Khi chưa có phiên hoặc máy chủ không xác minh được, mở `/dang-nhap` và ẩn toàn bộ menu, số liệu và dữ liệu mẫu.
- Màn đăng nhập có logo Tâm An, tên đăng nhập, mật khẩu, tùy chọn hiện mật khẩu và thông báo lỗi bằng tiếng Việt. Bỏ lối vào chế độ xem thử.
- Khi đăng nhập thành công, trở về đường dẫn nội bộ đã yêu cầu hoặc trang tổng quan. Khi thoát hoặc API quản trị trả 401, xóa dữ liệu phiên trên trình duyệt và đưa người dùng về đăng nhập.

## 2. Một mã QR cho mỗi sản phẩm

- Vào **Sản phẩm lẻ & Giá** hoặc **Gói Combo**, chọn **Mã QR**. Hộp thoại hiển thị tên sản phẩm, SKU, một mã duy nhất, liên kết kiểm tra và nút tải PNG. Tạo ảnh ngay trong trình duyệt, chỉ từ dữ liệu sản phẩm đã lưu.
- Mã chứa đường dẫn **cửa hàng** dạng `https://baobitaman.asia/qr/<id>`. Dùng cùng ID ở mọi vị trí trong Admin. Đổi tên, giá, SKU hay đường dẫn chi tiết vẫn giữ nguyên mã khi ID và tên miền không đổi.
- Cửa hàng tra ID bằng danh mục công khai hiện có, chuyển đến `/san-pham/<slug-hien-tai>` và giữ quy tắc mua hàng của trang chi tiết. Khách không cần tài khoản Admin. Admin tắt nút tải mã với sản phẩm đang ẩn. Nếu khách quét tem cũ của sản phẩm đã ẩn hoặc đã xóa, cửa hàng sẽ hiện thông báo.
- Dùng `VITE_STOREFRONT_URL` của Admin cho tên miền đích. Mã không chứa thông tin đăng nhập hay dữ liệu thanh toán. Không cần thêm bảng dữ liệu.

## 3. Kiểm tra và phát hành

- Thử mở trực tiếp các trang quản trị khi chưa đăng nhập, khi kiểm tra phiên chậm và khi mất kết nối. Kiểm tra sai mật khẩu, đăng nhập đúng, tải lại, hết phiên, đăng xuất và nút Quay lại.
- Kiểm tra hai sản phẩm khác ID cho hai mã khác nhau. Giải mã ảnh tải về, kiểm tra đích đến, đổi đường dẫn chi tiết rồi thử lại với mã cũ. Thử sản phẩm hết hàng, bị ẩn và lỗi kết nối.
- Kiểm tra giao diện trên màn hình hẹp và rộng, chạy kiểm tra TypeScript và build. Khi phát hành, cập nhật cửa hàng trước Admin để đường dẫn QR sẵn sàng trước khi in tem.

### Chạy kiểm thử tại máy phát triển

Sau khi cài các gói npm trong cả `admin-frontend` và `frontend`, chạy các lệnh sau tại thư mục gốc.

```powershell
npm --prefix admin-frontend run build
npm --prefix frontend run build
npm --prefix admin-frontend run test:e2e
```

Bộ kiểm thử dùng Chrome và API mô phỏng trên hai cổng 14573 và 14574. Có thể đặt `PLAYWRIGHT_CHANNEL=msedge` để dùng Edge. Ảnh QR trong kiểm thử chỉ trỏ đến máy cục bộ. Trước khi in tem thật, kiểm tra tên miền của cửa hàng trong bản phát hành và quét thử một tem bằng điện thoại.
