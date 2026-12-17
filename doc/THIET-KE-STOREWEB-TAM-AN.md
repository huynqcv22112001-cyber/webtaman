# Tâm An — Thiết kế website bán lẻ và kế hoạch triển khai

Tài liệu dành cho chủ cửa hàng, người thiết kế UI/UX và đội phát triển. Mục tiêu của phiên bản đầu là để khách chọn đúng túi hút chân không, hiểu mình được tặng gì, biết tổng tiền trước khi đặt và tự tra cứu được đơn trên điện thoại hoặc máy tính. [Mockup luồng mua Tâm An](https://claude.ai/artifact/4mRKg2KwtSyepHTo9sFti8)

## 1. Phạm vi và các quyết định cần chốt

Mockup có **7 màn hình của luồng mua**, một mẫu trang thông tin dùng chung và danh sách 26 đầu việc thiết kế. Giai đoạn 1 tập trung vào cửa hàng bán lẻ cho khách vãng lai. Các nút chuyển bước, chấm đỏ và bảng ghi chú của mockup phục vụ việc duyệt thiết kế. Khi bàn giao giao diện cho khách, thay chúng bằng điều hướng mua hàng thật. Quản trị đơn, tồn kho và báo cáo thuộc giai đoạn 2. Kênh đặt sỉ qua QR thuộc giai đoạn 4 theo cách chia của bản mẫu.

| Hạng mục | Điều thấy trong mockup | Quyết định cần có trước khi bán thật |
|---|---|---|
| Danh mục | 5 combo, 5 cỡ túi lẻ, bơm tay và bơm điện | Duyệt mã hàng, giá bán, thành phần từng combo và tình trạng còn hàng. Túi 100×120 cm đang thiếu giá |
| Quà tặng | Khi số túi **mua lẻ** tăng từ 5 lên 6, giỏ có thêm một bơm tay giá 0 đồng. Túi trong combo không cộng vào ngưỡng này | Xác nhận 12 túi được một hay hai bơm, và cách xử lý khi hết bơm quà |
| Giao hàng | Phí mẫu 30.000 đồng ở bước xem lại | Duyệt cách tính phí theo địa chỉ, vùng phục vụ và dữ liệu địa danh để khách chọn |
| Thanh toán | Có hai lựa chọn COD và chuyển khoản VietQR. Đơn chuyển khoản ban đầu chờ xác nhận | Chọn phương thức mở khi ra mắt, tài khoản nhận tiền và người đối soát |
| Thương hiệu và hỗ trợ | Đã có ảnh chính cho 5 combo. Banner, ảnh túi lẻ và thông tin liên hệ còn chờ bổ sung | Bàn giao file gốc, số hỗ trợ, giờ làm việc và nội dung 6 trang thông tin |

## 2. Luồng mua và thiết kế từng màn hình

**Trang chủ → Chi tiết sản phẩm → Giỏ hàng → Nhận hàng → Xem lại và thanh toán → Đặt thành công → Tra cứu đơn.** Khách cũng vào thẳng trang tra cứu từ đầu trang hoặc chân trang. Sau khi quay lại sửa địa chỉ hay số lượng, khách phải thấy số tiền đã cập nhật trước khi xác nhận đặt.

| Màn hình | Nội dung và hành động chính | Trạng thái cần thiết kế |
|---|---|---|
| **1. Trang chủ** | Logo Tâm An, menu theo nhu cầu, combo, túi lẻ, bơm, cách dùng và giỏ. Banner có hai lối vào “Xem 5 combo” và “Chọn theo nhu cầu”. Phía dưới là ba nhu cầu **cất chăn ga**, **dọn tủ quần áo**, **du lịch**, tiếp đến các thẻ combo và 5 cỡ túi. | Màn hình hẹp, tên combo dài, ảnh chưa có, sản phẩm chưa có giá. Hiển thị “Chưa có giá” và khóa hành động mua của sản phẩm đó. |
| **2. Chi tiết sản phẩm** | Dùng một bố cục cho combo, túi lẻ và bơm. Với combo, đặt ảnh, giá, thành phần, chọn số lượng và “Thêm vào giỏ” trong cùng vùng quyết định mua. Bên dưới có các mục gập mở về công dụng, cách dùng, bảo hành và sản phẩm liên quan. | Còn hàng, tạm hết hàng, thiếu giá, thêm thành công. Với combo Du Lịch Gọn Nhẹ, phải thấy 3 túi 60×40 cm, 2 túi 70×50 cm và 1 bơm tay. |
| **3. Giỏ hàng** | Trang riêng có tên hàng, đơn giá, số lượng, thành tiền, tạm tính và nút sang bước nhận hàng. Cho phép sửa hoặc xóa dòng mua. Dòng bơm quà ghi “Quà tặng · 0 đồng” và do hệ thống quản lý số lượng. | Giỏ trống có lối quay lại mua. Thử cả hai chiều 5 ↔ 6 túi lẻ. Phí giao chưa xác định được hiển thị là “Tính ở bước sau”. |
| **4. Thông tin nhận hàng** | Họ tên, điện thoại, địa chỉ và ghi chú tùy chọn. Mockup dùng ba ô tỉnh/thành, quận/huyện, phường/xã chọn nối tiếp và một ô số nhà, đường. Hiển thị tóm tắt hàng bên cạnh trên máy tính. | Kiểm tra điện thoại 10 chữ số và các trường bắt buộc. Báo lỗi sát ô nhập, giữ dữ liệu khi quay lại. Khi đổi địa danh cấp trên, yêu cầu chọn lại cấp dưới. |
| **5. Xem lại và thanh toán** | Cho khách kiểm tra người nhận, hàng, quà, phí giao và tổng tiền. Mỗi phương thức có một câu giải thích. Nút đặt hàng ghi tổng phải trả. Đặt liên kết đổi trả và bảo mật ngay dưới nút. | COD, VietQR, đang gửi, giá hoặc phí vừa đổi, lỗi kết nối. Khi tổng thay đổi, hiển thị tổng mới và để khách xác nhận lại. |
| **6. Đặt thành công** | Mã đơn nổi bật, nút sao chép, “Tra cứu đơn hàng” và “Tiếp tục mua”. COD hiển thị số tiền trả khi nhận. VietQR hiển thị QR, số tiền, mã đơn làm nội dung chuyển khoản và trạng thái “Chờ xác nhận chuyển khoản”. | Tải lại vẫn xem được mã đơn. Khi ảnh QR lỗi, hiện thông tin chuyển khoản đã cấu hình. Chỉ cập nhật “Đã thanh toán” sau khi đối soát. |
| **7. Tra cứu đơn** | Yêu cầu cả mã đơn và số điện thoại đặt hàng. Kết quả gồm các món, tổng tiền, trạng thái đơn và mã vận đơn khi có. | Chưa tra, đang tra, tìm thấy, thông tin không khớp. Khi sai một trong hai trường, dùng cùng một thông báo để tránh tiết lộ đơn của người khác. |
| **Trang thông tin** | Một bố cục cho Giới thiệu, Liên hệ, Giao hàng, Đổi trả và hoàn tiền, Bảo mật, Điều khoản. Trang đổi trả có các mục thời hạn, điều kiện, cách yêu cầu và hoàn tiền. | Nội dung dài, đọc trên điện thoại, quay lại thanh toán từ trang chính sách. Chủ cửa hàng duyệt nội dung trước khi công bố. |

### Quy chuẩn giao diện đề xuất

- **Màu và chữ.** Giữ đặc trưng nền sáng, xanh lá đậm và khoảng trống rộng của giao diện cửa hàng trong mockup. Đề xuất xanh chính `#184C3B`, nền ngà `#F7F8F3`, chữ `#172C23`. Dùng một font hỗ trợ đủ dấu tiếng Việt, như Be Vietnam Pro, với cỡ thân bài 16 px. Kiểm tra tương phản trên nút, giá và thông báo lỗi.
- **Điện thoại.** Banner xếp dọc, nút mua đặt ngay sau giá và số lượng. Giỏ chuyển từ bảng thành từng khối sản phẩm. Biểu mẫu một cột, ô điện thoại gọi bàn phím số. Nút chính rộng, vùng chạm đề xuất tối thiểu 44 × 44 px.
- **Máy tính.** Banner và chi tiết sản phẩm chia hai cột. Giỏ, địa chỉ và thanh toán đặt phần tóm tắt cạnh phần nhập. Giữ cùng trật tự nội dung giữa hai kích thước để khách dễ tìm lại thông tin.
- **Thành phần dùng chung.** Thanh đầu và chân trang, thẻ sản phẩm, bộ chọn số lượng, nhãn quà, tóm tắt giá, trường nhập có lỗi, thẻ phương thức thanh toán và dòng thời gian đơn. Giá căn cùng mép, dùng định dạng tiền Việt nhất quán. Trạng thái có nhãn chữ để vẫn hiểu khi người dùng khó phân biệt màu.
- **Bộ khung cần bàn giao.** Vẽ đủ 8 loại màn hình ở chiều rộng 390 px và các trang chính ở 1440 px. Kiểm tra thêm 360 px, 768 px, điều hướng bàn phím, focus và khả năng đọc các tên sản phẩm dài.

## 3. Kiến trúc và cấu trúc dự án đề xuất

**React + TypeScript → ASP.NET Core Web API (C#) → PostgreSQL.** Trình duyệt giữ giỏ nháp và gửi mã hàng, số lượng, thông tin nhận hàng. API đọc giá hiện hành, xét quà, tính phí giao, tạo mã đơn và lưu giao dịch. Phần giao diện dùng kết quả API cho bước xem lại và xác nhận. Phương án đề xuất là một ứng dụng backend chia theo chức năng, dùng EF Core và Npgsql để truy cập PostgreSQL.

| Vị trí dự kiến | Trách nhiệm |
|---|---|
| `frontend/src/app/` | Khởi tạo ứng dụng, định tuyến, khung trang và xử lý trang 404 |
| `frontend/src/features/catalog/` | Trang chủ, danh mục theo nhu cầu, chi tiết combo, túi, bơm |
| `frontend/src/features/cart/` | Giỏ nháp, bộ chọn số lượng, dòng quà và hiển thị kết quả tính giá |
| `frontend/src/features/checkout/` | Nhận hàng, xem lại, gửi đơn, xác nhận COD hoặc VietQR |
| `frontend/src/features/tracking/` và `content/` | Tra cứu đơn, dòng thời gian, chính sách và liên hệ |
| `frontend/src/shared/` | Thành phần giao diện, định dạng tiền, HTTP client, kiểu dữ liệu API |
| `backend/Store.Api/Features/` | Các nhóm Catalog, Checkout, Orders, Tracking. Mỗi nhóm chứa endpoint, dữ liệu vào/ra và kiểm tra hợp lệ |
| `backend/Store.Api/Domain/` | Quy tắc giá, quà, phí giao và chuyển trạng thái. Dùng chung cho báo giá và tạo đơn |
| `backend/Store.Api/Infrastructure/` | Kết nối PostgreSQL, ánh xạ EF Core, migrations và cấu hình VietQR |
| `infra/` và `docs/` | Cấu hình Docker Compose cho môi trường phát triển, hướng dẫn khởi động và phục hồi dữ liệu |

### Hợp đồng API tối thiểu

| Endpoint đề xuất | Đầu vào và kết quả |
|---|---|
| `GET /api/products` | Danh sách theo nhóm hoặc nhu cầu, ảnh chính, giá có thể để trống và trạng thái bán |
| `GET /api/products/{slug}` | Thông tin chi tiết, bộ ảnh và thành phần thực tế của combo |
| `POST /api/checkout/quote` | Nhận mã hàng, số lượng và địa chỉ nếu có. Trả từng dòng hàng, dòng quà, tạm tính, phí giao nếu đã xác định, tổng và phương thức đang mở |
| `POST /api/orders` | Nhận giỏ, người nhận, phương thức, tổng khách đã xác nhận và khóa chống gửi trùng. Máy chủ tính lại. Thành công trả mã đơn, tổng, trạng thái và hướng dẫn thanh toán phù hợp |
| `POST /api/orders/lookup` | Nhận mã đơn và điện thoại trong thân yêu cầu. Trả lịch sử trạng thái và mã vận đơn khi khớp. Giới hạn tần suất tra cứu |
| `GET /api/health/ready` | Kiểm tra API truy vấn được PostgreSQL để xác định ứng dụng đã sẵn sàng |

## 4. Mô hình dữ liệu PostgreSQL

| Bảng | Dữ liệu chính | Ràng buộc quan trọng |
|---|---|---|
| `products` | SKU, slug, tên, loại, mô tả, giá VND, trạng thái bán | SKU và slug duy nhất. Giá là số nguyên đồng, cho phép rỗng khi chờ duyệt |
| `product_images` | Sản phẩm, đường dẫn ảnh, mô tả thay thế, thứ tự | Ảnh gắn với sản phẩm; thứ tự dùng để dựng thư viện ảnh |
| `combo_items` | SKU combo, SKU thành phần, số lượng | Khóa ghép trên cặp SKU, số lượng dương. Dùng dữ liệu này để dựng mục “Bên trong combo” |
| `orders` | Mã đơn công khai, khóa chống gửi trùng, người nhận, điện thoại, địa chỉ tại lúc đặt, phương thức, tạm tính, phí giao, trạng thái đơn và thanh toán | Mã đơn và khóa chống gửi trùng duy nhất. Điện thoại dùng kiểu chuỗi để giữ số 0 đầu |
| `order_items` | Đơn, SKU, tên tại lúc đặt, đơn giá, số lượng, loại dòng mua/quà | Giá và tên được chụp lại khi đặt để giữ đúng lịch sử. Dòng quà có đơn giá bằng 0 |
| `order_status_history` | Đơn, trạng thái, thời điểm, nguồn cập nhật | Một đơn có nhiều mốc. Chỉ hiển thị thời điểm đã ghi nhận |
| `shipments` | Đơn, đơn vị vận chuyển, mã vận đơn | Có thể bổ sung sau khi bàn giao vận chuyển |

Tạo đơn, ghi dòng hàng, dòng quà và trạng thái đầu tiên trong cùng một giao dịch. Nếu khách bấm hai lần hoặc mạng ngắt sau khi máy chủ đã ghi đơn, gửi lại cùng khóa và cùng nội dung phải nhận lại đơn cũ. Với cùng khóa nhưng nội dung khác, trả lỗi xung đột để khách xem lại.

Tách trạng thái vận hành **Mới → Đã xác nhận → Đang đóng gói → Đã giao cho vận chuyển → Hoàn tất** khỏi trạng thái tiền **Chờ thu COD / Chờ xác nhận chuyển khoản / Đã thanh toán**. Trước khi có trang quản trị giai đoạn 2, cần chốt ai cập nhật trạng thái, nhập mã vận đơn và xác nhận tiền ở hệ thống vận hành để trang tra cứu có dữ liệu thật.

## 5. Phương án chạy PostgreSQL bằng Docker Compose

Theo lựa chọn triển khai, chủ dự án tự cài Docker. Khi bắt đầu lập trình, có thể chạy riêng dịch vụ cơ sở dữ liệu và chạy React, API trực tiếp trên máy để thuận tiện gỡ lỗi.

| Thành phần | Đề xuất cấu hình cho máy phát triển |
|---|---|
| Dịch vụ | Tên `db`, image `postgres:17-alpine`. Khi đóng gói bàn giao, ghi nhận phiên bản image đã kiểm thử |
| Kết nối | Database `taman`, tài khoản riêng cho ứng dụng. API chạy trên máy dùng `127.0.0.1:5432`; API chạy trong cùng mạng Compose dùng `db:5432` |
| Cổng | Chỉ mở cổng PostgreSQL trên loopback của máy phát triển. Cho phép đổi cổng phía máy nếu 5432 đã được sử dụng |
| Lưu trữ | Named volume `pgdata` gắn vào `/var/lib/postgresql/data`. Tách vòng đời dữ liệu khỏi vòng đời container |
| Mật khẩu | Đặt trong `.env` cục bộ. File mẫu chỉ ghi tên biến; bỏ `.env` khỏi Git. Thông tin kết nối chỉ cấp cho backend |
| Sẵn sàng | Dùng `pg_isready` cho healthcheck. Sau khi DB sẵn sàng, áp dụng migration và kiểm tra endpoint readiness bằng truy vấn thật |
| Dữ liệu ban đầu | Seed danh mục 12 SKU cho môi trường phát triển. Đánh dấu giá mẫu, giữ trống giá chưa duyệt và kiểm tra chạy lại không nhân đôi dữ liệu |
| Nghiệm thu | Tạo một đơn thử, khởi động lại container với cùng volume, tra cứu được đơn cũ. Sao lưu bằng `pg_dump`, phục hồi sang database thử và so khớp mã đơn, dòng hàng, tổng tiền |

## 6. Kế hoạch bàn giao và nghiệm thu

| Mốc | Đầu ra | Tiêu chí hoàn thành |
|---|---|---|
| 1 · Chốt dữ liệu | Bảng 12 SKU, thành phần combo, giá, điều kiện quà, phí giao, phương thức thanh toán và người duyệt | Phân biệt rõ giá mẫu với giá đã duyệt; mỗi mục còn thiếu có người phụ trách |
| 2 · Duyệt UI/UX | Bộ thành phần, thiết kế điện thoại và máy tính, prototype đi hết luồng | Thử được cả giỏ trống, hết hàng, lỗi nhập, COD, VietQR và tra cứu sai thông tin |
| 3 · Dựng nền kỹ thuật | Hợp đồng API, migration, PostgreSQL bằng Compose, dữ liệu mẫu | API đọc đủ danh mục; khởi động lại vẫn giữ dữ liệu; cùng quy tắc tính giá cho giỏ và đặt hàng |
| 4 · Hoàn thiện luồng mua | Nối các màn hình với API, lưu đơn và tra cứu | Chạy đạt các tình huống bên dưới trên điện thoại và máy tính |
| 5 · Chuẩn bị mở bán | Ảnh thật, nội dung đã duyệt, cấu hình nhận tiền và quy trình xử lý đơn | Chủ cửa hàng đối chiếu một đơn COD và một đơn chuyển khoản từ lúc đặt đến lúc ghi nhận trạng thái |

### Bộ tình huống kiểm tra bằng số liệu của mockup

| Tình huống | Kết quả mong đợi |
|---|---|
| 1 combo Du Lịch Gọn Nhẹ 119.000 đồng + 6 túi 70×50 giá 24.400 đồng/túi | Một bơm quà giá 0 đồng. Tạm tính **265.400 đồng**. Với phí giao mẫu 30.000 đồng, tổng là **295.400 đồng** |
| Giảm 6 túi lẻ xuống 5, giữ nguyên combo | Dòng quà biến mất. Tạm tính **241.000 đồng**, tổng có phí giao mẫu **271.000 đồng**. Bơm vốn nằm trong combo vẫn thuộc thành phần combo |
| Chọn túi 100×120 khi chưa có giá, hoặc mở sản phẩm đã hết hàng | Giao diện nêu rõ lý do. API từ chối nếu có yêu cầu đặt trực tiếp |
| Đổi địa chỉ làm thay đổi phí, hoặc giá đổi sau khi mở giỏ | Hiện lại tổng mới và chờ khách xác nhận trước khi ghi đơn |
| Nhấn đặt hai lần; tải lại sau khi đặt thành công | Có một đơn và một mã tra cứu; tổng tiền, quà và lịch sử giữ nguyên |
| Đặt qua VietQR | QR mang đúng số tiền và nội dung là mã đơn. Trạng thái ban đầu chờ xác nhận. Đối soát thành công mới ghi nhận đã thanh toán |
| Tra đúng mã nhưng sai số điện thoại | Không trả thông tin đơn. Khi cả hai giá trị đúng, hiển thị đúng trạng thái thực tế và mã vận đơn nếu có |

**Bộ nội dung cần bàn giao cho thiết kế.** File logo vector và favicon; banner ngang/dọc; 5 ảnh chính combo và ảnh bổ sung về thành phần, sử dụng thực tế; 10 ảnh cho 5 cỡ túi ở trạng thái trống và đã hút; ảnh hai loại bơm, ảnh so sánh cỡ; mô tả 12 sản phẩm, hướng dẫn, FAQ, thông tin liên hệ và nội dung 6 trang thông tin. Có thể dùng ngay combo Du Lịch Gọn Nhẹ làm mẫu duyệt đầu tiên vì bản tham chiếu đã có đủ tên, giá mẫu và định lượng từng thành phần.
