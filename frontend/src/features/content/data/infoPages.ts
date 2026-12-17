export type InfoPageSlug =
  | 'mua-si'
  | 'danh-gia'
  | 'gioi-thieu'
  | 'lien-he'
  | 'giao-hang'
  | 'doi-tra'
  | 'bao-mat'
  | 'dieu-khoan';

export interface InfoPageSection {
  id: string;
  heading: string;
  summary: string;
  outlinePoints: readonly string[];
  pendingMerchantCopy: boolean;
}

export interface InfoPageDefinition {
  slug: InfoPageSlug;
  navLabel: string;
  title: string;
  eyebrow: string;
  lead: string;
  approvalNotice: string;
  sections: readonly InfoPageSection[];
}

export const INFO_PAGES: Record<InfoPageSlug, InfoPageDefinition> = {
  'mua-si': {
    slug: 'mua-si',
    navLabel: 'Mua sỉ & Đại lý',
    title: 'Chính sách mua sỉ & Hợp tác đại lý Tâm An',
    eyebrow: 'Khách hàng sỉ',
    lead: 'Nguồn hàng túi hút chân không PA+PE dày dẻo, bơm tay, bơm điện và phụ kiện đóng gói đồng bộ từ Tâm An — giá chiết khấu rõ ràng theo số lượng.',
    approvalNotice:
      'Bảng giá chiết khấu chi tiết theo mốc số lượng và đầu mối phụ trách sỉ đang chờ chủ cửa hàng xác nhận công bố chính thức.',
    sections: [
      {
        id: 'doi-tuong-mua-si',
        heading: 'Đối tượng phù hợp nhập sỉ',
        summary:
          'Phục vụ cửa hàng gia dụng, shop mẹ & bé, tiệm giặt là, homestay/khách sạn và cộng tác viên bán hàng toàn quốc.',
        outlinePoints: [
          'Hỗ trợ trộn đủ 5 cỡ túi từ 40×60 đến 100×120 cm cùng bơm tay và bơm điện 55W.',
          'Có sẵn các combo đóng gói theo nhu cầu (chăn ga, tủ đồ, du lịch, chuyển nhà) dễ tư vấn cho khách cuối.',
          'Đóng thùng gọn nhẹ, kiểm đếm đủ số lượng trước khi xuất kho.',
        ],
        pendingMerchantCopy: false,
      },
      {
        id: 'chinh-sach-chiet-khau',
        heading: 'Mốc số lượng và báo giá sỉ',
        summary:
          'Chiết khấu linh hoạt theo đơn tối thiểu từ thùng hoặc từ combo số lượng lớn, minh bạch chi phí vận chuyển.',
        outlinePoints: [
          'Mốc khởi điểm đơn sỉ & bảng giá theo bậc số lượng: [Chờ chủ cửa hàng chốt bảng giá].',
          'Chính sách đổi mới sản phẩm lỗi van hoặc lỗi đường hàn theo lô nhập.',
          'Hỗ trợ hình ảnh sản phẩm và tư vấn phối cỡ bán chạy theo mùa.',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'cach-nhan-bao-gia',
        heading: 'Cách nhận báo giá nhanh',
        summary:
          'Liên hệ trực tiếp với đội ngũ Tâm An kèm danh sách cỡ túi và số lượng dự kiến để nhận báo giá trong ngày.',
        outlinePoints: [
          'Gửi nhu cầu dự kiến (số lượng túi từng cỡ, bơm tay / bơm điện, khu vực giao hàng).',
          'Trao đổi trực tiếp qua kênh liên hệ chính thức tại mục Liên hệ.',
        ],
        pendingMerchantCopy: false,
      },
    ],
  },
  'danh-gia': {
    slug: 'danh-gia',
    navLabel: 'Đánh giá khách hàng',
    title: 'Đánh giá từ gia đình sử dụng Tâm An',
    eyebrow: 'Phản hồi thực tế',
    lead: 'Tổng hợp nhận xét của khách hàng sau khi dùng túi hút chân không Tâm An để cất chăn ga mùa đông, dọn tủ quần áo và xếp gọn vali du lịch.',
    approvalNotice:
      'Hình ảnh thực tế và phản hồi đối soát từ đơn hàng đã giao sẽ tiếp tục được cập nhật thường xuyên bởi đội ngũ Tâm An.',
    sections: [
      {
        id: 'phan-hoi-chan-ga',
        heading: 'Cất gọn chăn bông & đồ mùa đông',
        summary:
          'Khách hàng gia đình đánh giá cao độ dày màng túi, khóa kéo kép dễ miết và khả năng giữ chân không lâu trên nóc tủ.',
        outlinePoints: [
          '“Hai cái chăn bông mùa đông bỏ vào túi 80×100 cm hút xẹp còn khoảng một phần ba, xếp lên nóc tủ gọn hẳn.” — Chị Minh Hằng, Hà Nội.',
          '“Bơm điện hút nhanh, dọn cả tủ đồ đông cho gia đình 4 người chỉ mất khoảng 15 phút.” — Anh Quốc Bảo, TP.HCM.',
          '“Van một chiều giữ kín tốt, để qua hai mùa vẫn không bị phồng lại.” — Chị Lan Anh, Đà Nẵng.',
        ],
        pendingMerchantCopy: false,
      },
      {
        id: 'phan-hoi-du-lich',
        heading: 'Xếp gọn vali du lịch & công tác',
        summary:
          'Combo cỡ 40×60 và 50×70 cm kèm bơm tay gọn nhẹ giúp tối ưu diện tích hành lý xách tay và phân tách đồ sạch — đồ đã mặc.',
        outlinePoints: [
          '“Đi công tác 5 ngày dùng 3 túi 40×60 với 2 túi 50×70 vừa in vali cabin, còn dư chỗ mua quà.” — Chị Thảo Vy, Cần Thơ.',
          '“Bơm tay nhẹ, mang đi theo lúc về hút lại rất tiện mà không cần tìm ổ điện.” — Anh Hữu Phước, Hải Phòng.',
        ],
        pendingMerchantCopy: false,
      },
      {
        id: 'gui-danh-gia',
        heading: 'Gửi góp ý sau khi nhận hàng',
        summary:
          'Mọi phản hồi về chất lượng túi, van hút hoặc trải nghiệm giao hàng đều giúp Tâm An hoàn thiện sản phẩm tốt hơn.',
        outlinePoints: [
          'Nếu phát sinh lỗi van hoặc rách đường hàn khi nhận hàng, Tâm An hỗ trợ đổi mới theo chính sách đổi trả.',
          'Chuẩn bị mã đơn hàng để đội ngũ hỗ trợ kiểm tra nhanh chóng.',
        ],
        pendingMerchantCopy: false,
      },
    ],
  },
  'gioi-thieu': {
    slug: 'gioi-thieu',
    navLabel: 'Giới thiệu',
    title: 'Giới thiệu Tâm An & Cách sử dụng',
    eyebrow: 'Về thương hiệu',
    lead: 'Khung trang giới thiệu cửa hàng túi hút chân không Tâm An, giúp khách chọn đúng cỡ túi, hiểu quy cách sử dụng và bảo quản bền lâu.',
    approvalNotice:
      'Nội dung chi tiết thương hiệu, hình ảnh thật và hướng dẫn từng cỡ túi đang chờ chủ cửa hàng duyệt trước khi công bố chính thức.',
    sections: [
      {
        id: 'cau-chuyen-tam-an',
        heading: 'Về cửa hàng Tâm An',
        summary:
          'Giới thiệu ngắn gọn về dòng túi hút chân không gia đình, tiêu chí chất liệu và cam kết minh bạch giá bán, quà tặng.',
        outlinePoints: [
          'Danh mục tập trung vào 5 combo gợi ý, 5 cỡ túi lẻ, bơm tay và bơm điện.',
          'Hiển thị rõ thành phần từng combo và tổng chi phí trước khi xác nhận đặt hàng.',
          'Đang chờ bổ sung câu chuyện thương hiệu và ảnh thật từ chủ cửa hàng.',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'huong-dan-chon-co',
        heading: 'Hướng dẫn chọn cỡ túi theo nhu cầu',
        summary:
          'Gợi ý nhanh cho 3 nhu cầu phổ biến: cất chăn ga, dọn tủ quần áo và xếp gọn hành lý du lịch.',
        outlinePoints: [
          'Cất chăn ga: ưu tiên cỡ lớn để đựng chăn bông, mền mùa đông, gối.',
          'Dọn tủ quần áo: kết hợp cỡ vừa và lớn cho áo khoác, đồ trái mùa.',
          'Du lịch: chọn cỡ nhỏ và vừa giúp xếp gọn vali và tách riêng đồ ẩm.',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'cach-su-dung-va-bao-quan',
        heading: 'Cách dùng và bảo quản túi hút chân không',
        summary:
          'Các bước cơ bản để đóng miệng túi kín khí, hút chân không bằng bơm tay hoặc bơm điện và giữ van bền lâu.',
        outlinePoints: [
          'Bước 1: Xếp đồ khô, sạch, không để vật sắc nhọn tiếp xúc thành túi.',
          'Bước 2: Miết kín khóa kéo hai lớp trước khi mở nắp van hút.',
          'Bước 3: Hút khí bằng bơm tay hoặc bơm điện, sau đó đóng chặt nắp van.',
          'Đang chờ bổ sung minh họa ảnh và lưu ý bảo quản chính thức.',
        ],
        pendingMerchantCopy: true,
      },
    ],
  },
  'lien-he': {
    slug: 'lien-he',
    navLabel: 'Liên hệ',
    title: 'Liên hệ & Hỗ trợ khách hàng',
    eyebrow: 'Hỗ trợ',
    lead: 'Kênh tiếp nhận hỗ trợ tư vấn chọn cỡ túi, theo dõi đơn hàng và xử lý yêu cầu sau bán hàng của Tâm An.',
    approvalNotice:
      'Số điện thoại hỗ trợ, kênh nhắn tin chính thức, địa chỉ kho và giờ làm việc đang chờ chủ cửa hàng cung cấp trước ngày mở bán.',
    sections: [
      {
        id: 'kenh-lien-he',
        heading: 'Thông tin liên hệ chính thức',
        summary: 'Đầu mối hỗ trợ trực tiếp cho đơn hàng bán lẻ và tư vấn sản phẩm.',
        outlinePoints: [
          'Hotline / Zalo hỗ trợ: [Chờ chủ cửa hàng cung cấp].',
          'Email tiếp nhận yêu cầu: [Chờ chủ cửa hàng cung cấp].',
          'Địa chỉ kho / cửa hàng: [Chờ chủ cửa hàng cung cấp].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'gio-lam-viec',
        heading: 'Giờ làm việc và thời gian phản hồi',
        summary: 'Khung giờ tiếp nhận tư vấn, xác nhận đơn và đối soát chuyển khoản.',
        outlinePoints: [
          'Khung giờ hỗ trợ trong tuần và cuối tuần: [Chờ xác nhận].',
          'Cam kết thời gian phản hồi tin nhắn và xử lý yêu cầu tra cứu đơn: [Chờ xác nhận].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'tra-cuu-nhanh',
        heading: 'Tự tra cứu tình trạng đơn hàng',
        summary:
          'Khách hàng có thể chủ động kiểm tra trạng thái đơn và mã vận đơn bằng mã đơn cùng số điện thoại đặt hàng tại trang Tra cứu đơn.',
        outlinePoints: [
          'Chuẩn bị sẵn mã đơn hàng và đúng số điện thoại đã dùng khi đặt.',
          'Trường hợp cần điều chỉnh thông tin nhận hàng trước khi đóng gói, liên hệ kênh hỗ trợ ngay khi được mở.',
        ],
        pendingMerchantCopy: false,
      },
    ],
  },
  'giao-hang': {
    slug: 'giao-hang',
    navLabel: 'Giao hàng',
    title: 'Chính sách giao hàng',
    eyebrow: 'Vận chuyển',
    lead: 'Thông tin về khu vực giao hàng, cách tính phí vận chuyển và thời gian dự kiến nhận hàng.',
    approvalNotice:
      'Biểu phí giao hàng theo khu vực, phạm vi phục vụ và đơn vị vận chuyển chính thức đang chờ chủ cửa hàng duyệt.',
    sections: [
      {
        id: 'pham-vi-giao-hang',
        heading: 'Phạm vi và đơn vị vận chuyển',
        summary: 'Phạm vi phục vụ giao hàng toàn quốc và quy trình bàn giao cho đơn vị vận chuyển.',
        outlinePoints: [
          'Khu vực hỗ trợ giao hàng và các vùng ngoại lệ (nếu có): [Chờ chủ cửa hàng chốt].',
          'Mã vận đơn sẽ được hiển thị tại trang Tra cứu đơn sau khi bàn giao vận chuyển.',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'phi-giao-hang',
        heading: 'Cách tính phí giao hàng',
        summary: 'Phí giao hàng được hệ thống tính dựa trên địa chỉ nhận hàng và hiển thị rõ trước khi đặt.',
        outlinePoints: [
          'Ở trang giỏ hàng, phí giao hàng hiển thị là “Tính ở bước sau” cho tới khi khách nhập địa chỉ.',
          'Tại bước Xem lại và thanh toán, tổng tiền cuối cùng luôn gồm tạm tính và phí giao hàng đã xác định.',
          'Ngưỡng miễn phí vận chuyển (nếu áp dụng): [Chờ chủ cửa hàng duyệt].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'thoi-gian-giao-hang',
        heading: 'Thời gian xử lý và giao dự kiến',
        summary: 'Mốc thời gian đóng gói, bàn giao vận chuyển và lưu ý kiểm tra khi nhận hàng.',
        outlinePoints: [
          'Thời gian giao dự kiến nội thành và liên tỉnh: [Chờ xác nhận].',
          'Quy định kiểm tra kiện hàng khi nhận (đồng kiểm / quay video mở gói): [Chờ chủ cửa hàng duyệt].',
        ],
        pendingMerchantCopy: true,
      },
    ],
  },
  'doi-tra': {
    slug: 'doi-tra',
    navLabel: 'Đổi trả và hoàn tiền',
    title: 'Chính sách đổi trả và hoàn tiền',
    eyebrow: 'Chính sách khách hàng',
    lead: 'Cấu trúc 4 mục bắt buộc về thời hạn, điều kiện, cách yêu cầu và hoàn tiền để khách dễ đọc trước khi xác nhận đặt hàng.',
    approvalNotice:
      'Các mốc thời hạn, điều kiện chi tiết và quy trình hoàn tiền dưới đây là khung duyệt; cần chủ cửa hàng xác nhận nội dung chính thức trước khi công bố.',
    sections: [
      {
        id: 'thoi-han',
        heading: '1. Thời hạn đổi trả',
        summary: 'Mốc thời gian khách hàng có thể gửi yêu cầu đổi sản phẩm hoặc hoàn tiền sau khi nhận hàng.',
        outlinePoints: [
          'Thời hạn tiếp nhận yêu cầu tính từ thời điểm giao hàng thành công: [Chờ chủ cửa hàng chốt, ví dụ 7 ngày].',
          'Thời hạn xử lý riêng đối với lỗi vận chuyển hoặc thiếu sản phẩm / quà tặng: [Chờ xác nhận].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'dieu-kien',
        heading: '2. Điều kiện áp dụng',
        summary: 'Các trường hợp được hỗ trợ đổi trả và tình trạng sản phẩm yêu cầu khi gửi lại.',
        outlinePoints: [
          'Sản phẩm bị lỗi sản xuất (hở mép, lỗi van hút, lỗi khóa kéo, bơm không hoạt động) hoặc giao sai cỡ / thiếu món.',
          'Trường hợp đổi theo nhu cầu cá nhân (nếu áp dụng): tình trạng bao bì, chưa qua sử dụng và chi phí vận chuyển hai chiều: [Chờ chủ cửa hàng chốt].',
          'Quy định xử lý quà tặng đi kèm (bơm tay 0 đồng) khi đổi trả một phần đơn hàng: [Chờ xác nhận].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'cach-yeu-cau',
        heading: '3. Cách yêu cầu đổi trả',
        summary: 'Hướng dẫn ngắn gọn các thông tin cần cung cấp để Tâm An tiếp nhận và xử lý nhanh.',
        outlinePoints: [
          'Cung cấp mã đơn hàng, số điện thoại đặt hàng và mô tả ngắn vấn đề gặp phải.',
          'Gửi ảnh hoặc video mở kiện / tình trạng lỗi qua kênh hỗ trợ chính thức tại trang Liên hệ.',
          'Địa chỉ gửi hàng hoàn và hướng dẫn đóng gói lại: [Chờ chủ cửa hàng bổ sung].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'hoan-tien',
        heading: '4. Hoàn tiền',
        summary: 'Phương thức hoàn tiền, thời gian xử lý và thông báo xác nhận hoàn tất.',
        outlinePoints: [
          'Hình thức hoàn tiền cho đơn thanh toán COD và đơn chuyển khoản VietQR: [Chờ chủ cửa hàng chốt].',
          'Thời gian hoàn tiền dự kiến sau khi Tâm An xác nhận nhận lại hàng / đối chiếu lỗi: [Chờ xác nhận].',
          'Phí giao hàng có được hoàn hay không trong từng trường hợp lỗi của cửa hàng / nhu cầu cá nhân: [Chờ duyệt].',
        ],
        pendingMerchantCopy: true,
      },
    ],
  },
  'bao-mat': {
    slug: 'bao-mat',
    navLabel: 'Bảo mật',
    title: 'Chính sách bảo mật thông tin',
    eyebrow: 'Quyền riêng tư',
    lead: 'Cách Tâm An thu thập, sử dụng và bảo vệ thông tin nhận hàng của khách vãng lai trong quá trình mua và tra cứu đơn.',
    approvalNotice:
      'Nội dung pháp lý chính thức và thông tin đơn vị chịu trách nhiệm quản lý dữ liệu đang chờ chủ cửa hàng duyệt.',
    sections: [
      {
        id: 'du-lieu-thu-thap',
        heading: 'Thông tin được thu thập khi đặt hàng',
        summary: 'Chỉ thu thập các thông tin tối thiểu cần thiết để xác nhận, giao hàng và tra cứu đơn.',
        outlinePoints: [
          'Họ tên người nhận, số điện thoại, địa chỉ giao hàng và ghi chú đơn hàng (nếu có).',
          'Không yêu cầu tạo tài khoản hoặc lưu mật khẩu ở giai đoạn bán lẻ hiện tại.',
          'Trình duyệt chỉ lưu giỏ nháp cục bộ (mã hàng và số lượng) để khách không mất lựa chọn khi tải lại trang.',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'muc-dich-su-dung',
        heading: 'Mục đích sử dụng và chia sẻ thông tin',
        summary: 'Phạm vi sử dụng dữ liệu phục vụ xử lý đơn hàng, giao nhận và hỗ trợ sau bán hàng.',
        outlinePoints: [
          'Xác nhận đơn, đóng gói, bàn giao thông tin người nhận cho đơn vị vận chuyển và đối soát thanh toán.',
          'Chính sách không bán hoặc chia sẻ dữ liệu cho bên thứ ba ngoài mục đích hoàn tất đơn hàng: [Chờ duyệt câu chữ].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'bao-ve-tra-cuu',
        heading: 'Bảo vệ thông tin khi tra cứu đơn',
        summary: 'Cơ chế hạn chế lộ thông tin đơn hàng của khách hàng khác.',
        outlinePoints: [
          'Trang tra cứu yêu cầu đồng thời mã đơn hàng và đúng số điện thoại đã đặt.',
          'Hệ thống trả thông báo không khớp chung và giới hạn tần suất tra cứu để tránh dò đơn.',
          'Thời gian lưu trữ dữ liệu đơn hàng và quyền yêu cầu hỗ trợ chỉnh sửa/xóa: [Chờ chủ cửa hàng duyệt].',
        ],
        pendingMerchantCopy: true,
      },
    ],
  },
  'dieu-khoan': {
    slug: 'dieu-khoan',
    navLabel: 'Điều khoản',
    title: 'Điều khoản sử dụng và mua hàng',
    eyebrow: 'Quy định chung',
    lead: 'Các nguyên tắc chung về hiển thị giá, quà tặng, xác nhận đơn hàng và thanh toán trên website Tâm An.',
    approvalNotice:
      'Văn bản điều khoản đầy đủ đang chờ chủ cửa hàng rà soát và phê duyệt trước khi đưa vào vận hành bán thật.',
    sections: [
      {
        id: 'gia-ban-va-qua-tang',
        heading: 'Giá bán, tình trạng hàng và điều kiện quà tặng',
        summary: 'Quy định minh bạch về đơn giá, sản phẩm chưa có giá và quà tặng tự động.',
        outlinePoints: [
          'Mọi giá bán, điều kiện quà tặng (như bơm tay 0 đồng khi đủ ngưỡng túi lẻ) và phí giao được tính thống nhất từ máy chủ.',
          'Sản phẩm chưa có giá hoặc tạm hết hàng sẽ hiển thị rõ trạng thái và không thể đặt mua.',
          'Nếu giá hoặc phí giao thay đổi trước thời điểm gửi đơn, hệ thống sẽ hiển thị tổng mới để khách xác nhận lại.',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'xac-nhan-don-va-thanh-toan',
        heading: 'Đặt hàng và thanh toán',
        summary: 'Quy định xác nhận đơn cho phương thức COD và chuyển khoản VietQR.',
        outlinePoints: [
          'Đơn chuyển khoản VietQR khởi tạo ở trạng thái “Chờ xác nhận chuyển khoản” và chỉ chuyển “Đã thanh toán” sau khi đối soát.',
          'Khách ghi đúng mã đơn làm nội dung chuyển khoản để hỗ trợ đối soát chính xác.',
          'Thời hạn giữ đơn chờ chuyển khoản và quy định hủy đơn tự động (nếu có): [Chờ chủ cửa hàng chốt].',
        ],
        pendingMerchantCopy: true,
      },
      {
        id: 'quyen-va-trach-nhiem',
        heading: 'Quyền và trách nhiệm các bên',
        summary: 'Trách nhiệm cung cấp thông tin nhận hàng chính xác và nghĩa vụ hỗ trợ của cửa hàng.',
        outlinePoints: [
          'Khách hàng chịu trách nhiệm nhập đúng số điện thoại và địa chỉ nhận hàng.',
          'Điều khoản sửa đổi chính sách và giải quyết khiếu nại: [Chờ chủ cửa hàng duyệt].',
        ],
        pendingMerchantCopy: true,
      },
    ],
  },
};

export const INFO_PAGE_ORDER: readonly InfoPageSlug[] = [
  'mua-si',
  'danh-gia',
  'gioi-thieu',
  'lien-he',
  'giao-hang',
  'doi-tra',
  'bao-mat',
  'dieu-khoan',
];

export const INFO_PAGE_LINKS: ReadonlyArray<{ slug: InfoPageSlug; label: string; to: string }> =
  INFO_PAGE_ORDER.map((slug) => ({
    slug,
    label: INFO_PAGES[slug].navLabel,
    to: slug === 'mua-si' ? '/mua-si' : `/thong-tin/${slug}`,
  }));

export function isInfoPageSlug(value: string | undefined): value is InfoPageSlug {
  if (!value) {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(INFO_PAGES, value);
}
