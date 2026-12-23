import type {
  InfoPageSectionData,
  ProductSuitableItemDto,
  StorefrontContentDocument,
} from '../src/contracts/cmsAndWholesaleDtos.ts';
import type { NewInfoPageRow } from '../src/db/schema.ts';

export const SEED_TIMESTAMP_UTC = '2026-01-01T00:00:00.000Z';

export const DEFAULT_SUITABLE_ITEMS_BY_SKU: Readonly<Record<string, readonly ProductSuitableItemDto[]>> =
  {
    'BAG-60X40': [
      { icon: 'face-towel', label: 'Khăn mặt' },
      { icon: 'tshirt', label: 'Áo thun' },
      { icon: 'shorts', label: 'Quần short' },
      { icon: 'kids-wear', label: 'Đồ trẻ em' },
    ],
    'BAG-70X50': [
      { icon: 'jeans', label: 'Quần jean' },
      { icon: 'dress-shirt', label: 'Áo sơ mi' },
      { icon: 'skirt', label: 'Váy' },
      { icon: 'bath-towels', label: 'Khăn tắm' },
    ],
    'BAG-80X60': [
      { icon: 'sweater', label: 'Áo len' },
      { icon: 'light-jacket', label: 'Áo khoác mỏng' },
      { icon: 'thin-pillow', label: 'Gối mỏng' },
      { icon: 'thick-clothes', label: 'Quần áo dày' },
    ],
    'BAG-100X80': [
      { icon: 'bedding-stack', label: 'Chăn ga' },
      { icon: 'winter-duvet', label: 'Chăn mùa đông' },
      { icon: 'puffer-jacket', label: 'Áo phao' },
      { icon: 'thick-clothes', label: 'Quần áo dày' },
    ],
    'BAG-100X120': [
      { icon: 'king-duvet', label: 'Chăn bông khổ lớn' },
      { icon: 'winter-duvet', label: 'Chăn phao dày' },
      { icon: 'bedding-set', label: 'Bộ ga gối' },
      { icon: 'thick-clothes', label: 'Quần áo dày' },
    ],
  };

export function getDefaultSuitableItemsForSku(sku: string): readonly ProductSuitableItemDto[] | undefined {
  return DEFAULT_SUITABLE_ITEMS_BY_SKU[sku.trim().toUpperCase()];
}

export function createDefaultStorefrontContent(): StorefrontContentDocument {
  return {
    siteMeta: {
      brandName: 'Tâm An',
      headerLogoUrl: '/images/logo-tam-an.png',
      footerDescription: 'Túi hút chân không và bơm cho gia đình.',
      footerCopyright: '© Tâm An · Túi hút chân không gia đình',
      zaloOaUrl: '',
      deliveryEstimate: '',
      headerNavLinks: [
        { label: 'Trang chủ', to: '/', isHome: true, isHashAnchor: false },
        { label: 'Hướng dẫn sử dụng', to: '/#huong-dan-su-dung', isHome: false, isHashAnchor: true },
        { label: 'Đánh giá', to: '/#danh-gia', isHome: false, isHashAnchor: true },
        { label: 'Mua sỉ', to: '/mua-si', isHome: false, isHashAnchor: false },
        { label: 'Tra cứu đơn hàng', to: '/tra-cuu-don', isHome: false, isHashAnchor: false },
      ],
      footerLinks: [
        { label: 'Sản phẩm', to: '/san-pham' },
        { label: 'Tra cứu đơn', to: '/tra-cuu-don' },
        { label: 'Mua sỉ', to: '/mua-si' },
        { label: 'Giao hàng', to: '/thong-tin/giao-hang' },
        { label: 'Đổi trả', to: '/thong-tin/doi-tra' },
        { label: 'Bảo mật', to: '/thong-tin/bao-mat' },
        { label: 'Liên hệ', to: '/thong-tin/lien-he' },
      ],
    },
    home: {
      hero: {
        eyebrow: 'Túi hút chân không Tâm An',
        titleLines: [
          'Túi hút chân không cho',
          'chăn ga, quần áo —',
          'xẹp gọn, tủ thoáng chỗ',
        ],
        leadLines: [
          '5 cỡ túi từ 40×60 đến 100×120 cm, dùng với bơm tay hoặc bơm điện.',
          'Chọn theo việc bạn cần làm, Tâm An gợi ý cỡ túi và combo phù hợp.',
        ],
        backgroundImageUrl: '/images/home/hero-banner.webp',
        primaryCtaLabel: 'Chọn theo nhu cầu',
        primaryCtaHref: '#tui-le',
        secondaryCtaLabel: 'Xem {count} combo',
        secondaryCtaHref: '#combo',
      },
      warranty: {
        title: 'Bảo hành 1 đổi 1 trong 30 ngày',
        description: 'Áp dụng cho túi bị lỗi van một chiều, hở mép hoặc hỏng khóa zip.',
      },
      comboSection: {
        titleTemplate: '{count} combo theo nhu cầu',
        subtitle: 'Mỗi combo đã phối sẵn cỡ túi cho một việc cụ thể, kèm bơm để dùng ngay.',
      },
      singleBagSection: {
        title: 'Túi lẻ',
        needFilterLabel: 'Chọn size theo nhu cầu',
        needChips: [
          { id: 'bedding', title: 'Cất chăn ga', sizeSummary: '60×80, 80×100, 100×120' },
          { id: 'wardrobe', title: 'Dọn tủ quần áo', sizeSummary: '40×60, 50×70, 60×80, 80×100' },
          { id: 'travel', title: 'Du lịch', sizeSummary: '40×60, 50×70' },
        ],
        giftThresholdSingleBags: 6,
        giftProductSku: 'PUMP-HAND',
        giftProgressPendingTemplate: 'Thêm {remaining} túi lẻ để được tặng 1 bơm tay.',
        giftProgressReachedText: 'Giỏ lẻ đã đủ điều kiện tặng 1 bơm tay.',
      },
      accessorySection: {
        title: 'Phụ kiện hút chân không',
      },
      usageGuideSection: {
        title: 'Hướng dẫn sử dụng',
        steps: [
          {
            stepNumber: 1,
            title: 'Xếp đồ và khóa zip',
            description: 'Gấp gọn đồ, xếp vào túi. Dùng miếng gài miết khóa zip từ đầu đến cuối.',
            imageUrl: '/images/home/guide-step-1.webp',
            imageAlt: 'Bước 1: Miết kín khóa kéo kép trên miệng túi hút chân không',
          },
          {
            stepNumber: 2,
            title: 'Mở nắp van',
            description: 'Vặn mở nắp van. Giữ nguyên miếng van một chiều bên trong.',
            imageUrl: '/images/home/guide-step-2.webp',
            imageAlt: 'Bước 2: Mở nắp van tròn trên mặt túi và giữ nguyên gioăng một chiều',
          },
          {
            stepNumber: 3,
            title: 'Hút khí',
            description: 'Đặt đầu bơm khít vào van. Hút đến khi túi xẹp và ôm sát đồ bên trong.',
            imageUrl: '/images/home/guide-step-3.webp',
            imageAlt: 'Bước 3: Áp đầu bơm tay hoặc bơm điện lên van để rút không khí',
          },
          {
            stepNumber: 4,
            title: 'Đóng nắp van',
            description: 'Rút đầu bơm, vặn nắp van kín lại rồi cất tủ.',
            imageUrl: '/images/home/guide-step-4.webp',
            imageAlt: 'Bước 4: Vặn chặt nắp van lại sau khi túi đã xẹp gọn',
          },
        ],
      },
      reviewsSection: {
        title: 'Đánh giá từ khách hàng',
        emptyText: 'Chưa có đánh giá được công bố.',
        reviews: [],
      },
    },
    productDetail: {
      suitableTabLabel: 'Phù hợp để đựng',
      usageTabLabel: 'Cách dùng',
      warrantyTabLabel: 'Bảo hành',
      singleBagPromoTemplate:
        'Mua từ {threshold} túi lẻ được tặng thêm 1 bơm tay 0đ trong giỏ hàng.',
      defaultUsageGuide:
        'Gấp gọn quần áo/chăn màn khô sạch, miết kín khóa kéo kép hai lượt và hút khí qua van một chiều.',
      defaultWarrantyInfo:
        'Bảo hành 1 đổi 1 trong 30 ngày với lỗi van một chiều, hở mép túi hoặc hỏng khóa zip.',
      warrantyPolicyLinkLabel: 'Xem chính sách đổi trả và hoàn tiền',
      warrantyPolicyLinkTo: '/thong-tin/doi-tra',
    },
    showcase: {
      heroTitle: 'TÚI HÚT CHÂN KHÔNG',
      heroSubtitle: 'gấp gọn từng mùa, giữ trọn không gian',
      heroImageUrl: '/images/showcase/tui-80x60.png',
      heroImageAlt: 'Túi hút chân không Tâm An cỡ 80×60 cm nén gọn áo khoác và chăn mỏng',
      heroCtaLabel: 'Khám phá bộ sưu tập',
      heroAnnotations: [
        { id: 'material', label: 'Màng PA+PE dày dẻo', position: 'leftTop', delayMs: 180 },
        { id: 'volume', label: 'Giảm tới 70% thể tích', position: 'leftBottom', delayMs: 320 },
        { id: 'zipper', label: 'Khóa kéo kép kín khí', position: 'rightTop', delayMs: 240 },
        { id: 'valve', label: 'Van một chiều chống hồi hơi', position: 'rightMid', delayMs: 380 },
        { id: 'protection', label: 'Chống ẩm mốc & bụi bẩn', position: 'rightBottom', delayMs: 480 },
      ],
      carouselEyebrow: 'CHUẨN TỪNG KÍCH CỠ',
      carouselSubheading: 'từ vali du lịch đến nóc tủ gia đình',
      featuredItems: [
        {
          sku: 'BAG-70X50',
          slug: 'tui-hut-chan-khong-70x50',
          displayTitle: 'Túi 70×50 cm',
          subtitle:
            'Cỡ phổ thông vừa khít vali xách tay và ngăn tủ, dành cho sơ mi, quần dài và áo len mỏng.',
          dimensionsLabel: '70×50 cm',
          imageUrl: '/images/showcase/tui-70x50.png',
          imageAlt: 'Túi hút chân không Tâm An cỡ 70×50 cm nén gọn áo sơ mi và quần dài',
          glowColor: 'rgba(116, 163, 200, 0.62)',
          titleColor: '#A8CDE9',
          scaleFactor: 0.96,
        },
        {
          sku: 'BAG-80X60',
          slug: 'tui-hut-chan-khong-80x60',
          displayTitle: 'Túi 80×60 cm',
          subtitle:
            'Cỡ trung rộng rãi để cất gọn áo phao mùa đông, ruột gối đơn và chăn thu đông mỏng.',
          dimensionsLabel: '80×60 cm',
          imageUrl: '/images/showcase/tui-80x60.png',
          imageAlt: 'Túi hút chân không Tâm An cỡ 80×60 cm nén gọn áo khoác phao và áo len',
          glowColor: 'rgba(116, 162, 122, 0.64)',
          titleColor: '#B5DBB9',
          scaleFactor: 1.0,
        },
        {
          sku: 'PUMP-ELECTRIC',
          slug: 'bom-dien-hut-chan-khong',
          displayTitle: 'Bơm điện 55W',
          subtitle:
            'Lực hút khỏe, rút sạch không khí chỉ trong vài chục giây — lý tưởng khi cất nhiều chăn ga.',
          dimensionsLabel: '55W · 220V',
          imageUrl: '/images/showcase/bom-dien.png',
          imageAlt: 'Bơm điện hút chân không Tâm An công suất 55W thiết kế trắng tối giản',
          glowColor: 'rgba(46, 152, 110, 0.66)',
          titleColor: '#8AE0BE',
          scaleFactor: 0.94,
        },
        {
          sku: 'COMBO-DU-LICH',
          slug: 'combo-du-lich-gon-nhe',
          displayTitle: 'Combo Du Lịch',
          subtitle: 'Gói chuẩn cho chuyến đi 3–7 ngày: 5 túi cỡ vừa vali kèm sẵn 1 bơm tay gọn nhẹ.',
          dimensionsLabel: '5 túi + 1 bơm tay',
          imageUrl: '/images/showcase/combo-du-lich.png',
          imageAlt: 'Combo Du Lịch Gọn Nhẹ gồm túi hút chân không và bơm tay Tâm An',
          glowColor: 'rgba(204, 156, 98, 0.62)',
          titleColor: '#ECC89A',
          scaleFactor: 1.04,
        },
        {
          sku: 'PUMP-HAND',
          slug: 'bom-tay-hut-chan-khong',
          displayTitle: 'Bơm tay du lịch',
          subtitle:
            'Thiết kế gọn nhẹ không cần ổ điện, vừa khít đầu van — tặng 0đ khi mua từ 6 túi lẻ.',
          dimensionsLabel: '24×5 cm',
          imageUrl: '/images/showcase/bom-tay.png',
          imageAlt: 'Bơm tay hút chân không Tâm An gọn nhẹ màu trắng xanh rêu',
          glowColor: 'rgba(66, 174, 134, 0.64)',
          titleColor: '#98E6C8',
          scaleFactor: 0.98,
        },
        {
          sku: 'COMBO-CHAN-GA',
          slug: 'combo-cat-chan-ga-chuyen-mua',
          displayTitle: 'Combo Chăn Ga',
          subtitle:
            'Giải phóng khoang tủ trên cho chăn bông và ga gối với 5 túi cỡ lớn kèm bơm điện 55W.',
          dimensionsLabel: '5 túi lớn + 1 bơm điện',
          imageUrl: '/images/showcase/combo-chan-ga.png',
          imageAlt: 'Combo Cất Chăn Ga Chuyển Mùa gồm túi cỡ lớn và bơm điện 55W Tâm An',
          glowColor: 'rgba(166, 184, 120, 0.60)',
          titleColor: '#DAE4B6',
          scaleFactor: 1.04,
        },
      ],
      editorial: {
        eyebrow: 'Trải nghiệm thực tế',
        heading: 'Chỉ 30 giây hút khí, trả lại sự thoáng đãng cho tủ đồ',
        body: 'Áp nhẹ đầu bơm điện 55W lên van một chiều của túi Tâm An, toàn bộ áo len, chăn bông và ga gối cồng kềnh tự động xẹp gọn êm ái — kín khí tuyệt đối, sạch ẩm mốc suốt nhiều tháng chuyển mùa.',
        backgroundImageUrl: '/images/showcase/lifestyle-editorial.jpg',
        metrics: [
          { value: '70%', label: 'Tiết kiệm diện tích' },
          { value: '2 lớp', label: 'Khóa kéo kín khí' },
          { value: '55W', label: 'Rút khí siêu nhanh' },
        ],
        primaryCtaLabel: 'Khám phá Combo tiết kiệm',
        primaryCtaTo: '/#combo',
        secondaryCtaLabel: 'Xem toàn bộ cửa hàng',
        secondaryCtaTo: '/',
      },
    },
  };
}

function makeInfoSection(
  id: string,
  heading: string,
  summary: string,
  outlinePoints: string[],
  pendingMerchantCopy: boolean,
  badgeLabel: string | null = null,
): InfoPageSectionData {
  return {
    id,
    heading,
    summary,
    outlinePoints,
    pendingMerchantCopy,
    badgeLabel,
  };
}

function makeInfoPage(
  id: string,
  slug: string,
  navLabel: string,
  title: string,
  eyebrow: string,
  lead: string,
  approvalNotice: string | null,
  sortOrder: number,
  sections: InfoPageSectionData[],
): NewInfoPageRow {
  return {
    id,
    slug,
    navLabel,
    title,
    eyebrow,
    lead,
    approvalNotice,
    sectionsJson: JSON.stringify(sections),
    sortOrder,
    isPublished: true,
    createdAtUtc: SEED_TIMESTAMP_UTC,
    updatedAtUtc: SEED_TIMESTAMP_UTC,
  };
}

export function createDefaultInfoPages(): NewInfoPageRow[] {
  return [
    makeInfoPage(
      '50000000-0000-0000-0000-000000000001',
      'danh-gia',
      'Đánh giá khách hàng',
      'Đánh giá từ gia đình sử dụng Tâm An',
      'Phản hồi thực tế',
      'Tổng hợp nhận xét của khách hàng sau khi dùng túi hút chân không Tâm An để cất chăn ga mùa đông, dọn tủ quần áo và xếp gọn vali du lịch.',
      'Hình ảnh thực tế và phản hồi đối soát từ đơn hàng đã giao sẽ tiếp tục được cập nhật thường xuyên bởi đội ngũ Tâm An.',
      2,
      [
        makeInfoSection(
          'phan-hoi-chan-ga',
          'Cất gọn chăn bông & đồ mùa đông',
          'Khách hàng gia đình đánh giá cao độ dày màng túi, khóa kéo kép dễ miết và khả năng giữ chân không lâu trên nóc tủ.',
          [
            '“Hai cái chăn bông mùa đông bỏ vào túi 80×100 cm hút xẹp còn khoảng một phần ba, xếp lên nóc tủ gọn hẳn.” — Chị Minh Hằng, Hà Nội.',
            '“Bơm điện hút nhanh, dọn cả tủ đồ đông cho gia đình 4 người chỉ mất khoảng 15 phút.” — Anh Quốc Bảo, TP.HCM.',
            '“Van một chiều giữ kín tốt, để qua hai mùa vẫn không bị phồng lại.” — Chị Lan Anh, Đà Nẵng.',
          ],
          false,
        ),
        makeInfoSection(
          'phan-hoi-du-lich',
          'Xếp gọn vali du lịch & công tác',
          'Combo cỡ 40×60 và 50×70 cm kèm bơm tay gọn nhẹ giúp tối ưu diện tích hành lý xách tay và phân tách đồ sạch — đồ đã mặc.',
          [
            '“Đi công tác 5 ngày dùng 3 túi 40×60 với 2 túi 50×70 vừa in vali cabin, còn dư chỗ mua quà.” — Chị Thảo Vy, Cần Thơ.',
            '“Bơm tay nhẹ, mang đi theo lúc về hút lại rất tiện mà không cần tìm ổ điện.” — Anh Hữu Phước, Hải Phòng.',
          ],
          false,
        ),
        makeInfoSection(
          'gui-danh-gia',
          'Gửi góp ý sau khi nhận hàng',
          'Mọi phản hồi về chất lượng túi, van hút hoặc trải nghiệm giao hàng đều giúp Tâm An hoàn thiện sản phẩm tốt hơn.',
          [
            'Nếu phát sinh lỗi van hoặc rách đường hàn khi nhận hàng, Tâm An hỗ trợ đổi mới theo chính sách đổi trả.',
            'Chuẩn bị mã đơn hàng để đội ngũ hỗ trợ kiểm tra nhanh chóng.',
          ],
          false,
        ),
      ],
    ),
    makeInfoPage(
      '50000000-0000-0000-0000-000000000002',
      'gioi-thieu',
      'Giới thiệu',
      'Giới thiệu Tâm An & Cách sử dụng',
      'Về thương hiệu',
      'Khung trang giới thiệu cửa hàng túi hút chân không Tâm An, giúp khách chọn đúng cỡ túi, hiểu quy cách sử dụng và bảo quản bền lâu.',
      'Nội dung chi tiết thương hiệu, hình ảnh thật và hướng dẫn từng cỡ túi đang chờ chủ cửa hàng duyệt trước khi công bố chính thức.',
      3,
      [
        makeInfoSection(
          'cau-chuyen-tam-an',
          'Về cửa hàng Tâm An',
          'Giới thiệu ngắn gọn về dòng túi hút chân không gia đình, tiêu chí chất liệu và cam kết minh bạch giá bán, quà tặng.',
          [
            'Danh mục tập trung vào 5 combo gợi ý, 5 cỡ túi lẻ, bơm tay và bơm điện.',
            'Hiển thị rõ thành phần từng combo và tổng chi phí trước khi xác nhận đặt hàng.',
            'Đang chờ bổ sung câu chuyện thương hiệu và ảnh thật từ chủ cửa hàng.',
          ],
          true,
        ),
        makeInfoSection(
          'huong-dan-chon-co',
          'Hướng dẫn chọn cỡ túi theo nhu cầu',
          'Gợi ý nhanh cho 3 nhu cầu phổ biến: cất chăn ga, dọn tủ quần áo và xếp gọn hành lý du lịch.',
          [
            'Cất chăn ga: ưu tiên cỡ lớn để đựng chăn bông, mền mùa đông, gối.',
            'Dọn tủ quần áo: kết hợp cỡ vừa và lớn cho áo khoác, đồ trái mùa.',
            'Du lịch: chọn cỡ nhỏ và vừa giúp xếp gọn vali và tách riêng đồ ẩm.',
          ],
          true,
        ),
        makeInfoSection(
          'cach-su-dung-va-bao-quan',
          'Cách dùng và bảo quản túi hút chân không',
          'Các bước cơ bản để đóng miệng túi kín khí, hút chân không bằng bơm tay hoặc bơm điện và giữ van bền lâu.',
          [
            'Bước 1: Xếp đồ khô, sạch, không để vật sắc nhọn tiếp xúc thành túi.',
            'Bước 2: Miết kín khóa kéo hai lớp trước khi mở nắp van hút.',
            'Bước 3: Hút khí bằng bơm tay hoặc bơm điện, sau đó đóng chặt nắp van.',
            'Đang chờ bổ sung minh họa ảnh và lưu ý bảo quản chính thức.',
          ],
          true,
        ),
      ],
    ),
    makeInfoPage(
      '50000000-0000-0000-0000-000000000003',
      'lien-he',
      'Liên hệ',
      'Liên hệ & Hỗ trợ khách hàng',
      'Hỗ trợ',
      'Kênh tiếp nhận hỗ trợ tư vấn chọn cỡ túi, theo dõi đơn hàng và xử lý yêu cầu sau bán hàng của Tâm An.',
      'Số điện thoại hỗ trợ, kênh nhắn tin chính thức, địa chỉ kho và giờ làm việc đang chờ chủ cửa hàng cung cấp trước ngày mở bán.',
      4,
      [
        makeInfoSection(
          'kenh-lien-he',
          'Thông tin liên hệ chính thức',
          'Đầu mối hỗ trợ trực tiếp cho đơn hàng bán lẻ và tư vấn sản phẩm.',
          [
            'Hotline / Zalo hỗ trợ: [Chờ chủ cửa hàng cung cấp].',
            'Email tiếp nhận yêu cầu: [Chờ chủ cửa hàng cung cấp].',
            'Địa chỉ kho / cửa hàng: [Chờ chủ cửa hàng cung cấp].',
          ],
          true,
        ),
        makeInfoSection(
          'gio-lam-viec',
          'Giờ làm việc và thời gian phản hồi',
          'Khung giờ tiếp nhận tư vấn, xác nhận đơn và đối soát chuyển khoản.',
          [
            'Khung giờ hỗ trợ trong tuần và cuối tuần: [Chờ xác nhận].',
            'Cam kết thời gian phản hồi tin nhắn và xử lý yêu cầu tra cứu đơn: [Chờ xác nhận].',
          ],
          true,
        ),
        makeInfoSection(
          'tra-cuu-nhanh',
          'Tự tra cứu tình trạng đơn hàng',
          'Khách hàng có thể chủ động kiểm tra trạng thái đơn và mã vận đơn bằng mã đơn cùng số điện thoại đặt hàng tại trang Tra cứu đơn.',
          [
            'Chuẩn bị sẵn mã đơn hàng và đúng số điện thoại đã dùng khi đặt.',
            'Trường hợp cần điều chỉnh thông tin nhận hàng trước khi đóng gói, liên hệ kênh hỗ trợ ngay khi được mở.',
          ],
          false,
        ),
      ],
    ),
    makeInfoPage(
      '50000000-0000-0000-0000-000000000004',
      'giao-hang',
      'Giao hàng',
      'Chính sách giao hàng',
      'Vận chuyển',
      'Thông tin về khu vực giao hàng, cách tính phí vận chuyển và thời gian dự kiến nhận hàng.',
      'Biểu phí giao hàng theo khu vực, phạm vi phục vụ và đơn vị vận chuyển chính thức đang chờ chủ cửa hàng duyệt.',
      5,
      [
        makeInfoSection(
          'pham-vi-giao-hang',
          'Phạm vi và đơn vị vận chuyển',
          'Phạm vi phục vụ giao hàng toàn quốc và quy trình bàn giao cho đơn vị vận chuyển.',
          [
            'Khu vực hỗ trợ giao hàng và các vùng ngoại lệ (nếu có): [Chờ chủ cửa hàng chốt].',
            'Mã vận đơn sẽ được hiển thị tại trang Tra cứu đơn sau khi bàn giao vận chuyển.',
          ],
          true,
        ),
        makeInfoSection(
          'phi-giao-hang',
          'Cách tính phí giao hàng',
          'Phí giao hàng được hệ thống tính dựa trên địa chỉ nhận hàng và hiển thị rõ trước khi đặt.',
          [
            'Ở trang giỏ hàng, phí giao hàng hiển thị là “Tính ở bước sau” cho tới khi khách nhập địa chỉ.',
            'Tại bước Xem lại và thanh toán, tổng tiền cuối cùng luôn gồm tạm tính và phí giao hàng đã xác định.',
            'Ngưỡng miễn phí vận chuyển (nếu áp dụng): [Chờ chủ cửa hàng duyệt].',
          ],
          true,
        ),
        makeInfoSection(
          'thoi-gian-giao-hang',
          'Thời gian xử lý và giao dự kiến',
          'Mốc thời gian đóng gói, bàn giao vận chuyển và lưu ý kiểm tra khi nhận hàng.',
          [
            'Thời gian giao dự kiến nội thành và liên tỉnh: [Chờ xác nhận].',
            'Quy định kiểm tra kiện hàng khi nhận (đồng kiểm / quay video mở gói): [Chờ chủ cửa hàng duyệt].',
          ],
          true,
        ),
      ],
    ),
    makeInfoPage(
      '50000000-0000-0000-0000-000000000005',
      'doi-tra',
      'Đổi trả và hoàn tiền',
      'Chính sách đổi trả và hoàn tiền',
      'Chính sách khách hàng',
      'Cấu trúc 4 mục bắt buộc về thời hạn, điều kiện, cách yêu cầu và hoàn tiền để khách dễ đọc trước khi xác nhận đặt hàng.',
      'Các mốc thời hạn, điều kiện chi tiết và quy trình hoàn tiền dưới đây là khung duyệt; cần chủ cửa hàng xác nhận nội dung chính thức trước khi công bố.',
      6,
      [
        makeInfoSection(
          'thoi-han',
          '1. Thời hạn đổi trả',
          'Mốc thời gian khách hàng có thể gửi yêu cầu đổi sản phẩm hoặc hoàn tiền sau khi nhận hàng.',
          [
            'Thời hạn tiếp nhận yêu cầu tính từ thời điểm giao hàng thành công: [Chờ chủ cửa hàng chốt, ví dụ 7 ngày].',
            'Thời hạn xử lý riêng đối với lỗi vận chuyển hoặc thiếu sản phẩm / quà tặng: [Chờ xác nhận].',
          ],
          true,
        ),
        makeInfoSection(
          'dieu-kien',
          '2. Điều kiện áp dụng',
          'Các trường hợp được hỗ trợ đổi trả và tình trạng sản phẩm yêu cầu khi gửi lại.',
          [
            'Sản phẩm bị lỗi sản xuất (hở mép, lỗi van hút, lỗi khóa kéo, bơm không hoạt động) hoặc giao sai cỡ / thiếu món.',
            'Trường hợp đổi theo nhu cầu cá nhân (nếu áp dụng): tình trạng bao bì, chưa qua sử dụng và chi phí vận chuyển hai chiều: [Chờ chủ cửa hàng chốt].',
            'Quy định xử lý quà tặng đi kèm (bơm tay 0 đồng) khi đổi trả một phần đơn hàng: [Chờ xác nhận].',
          ],
          true,
        ),
        makeInfoSection(
          'cach-yeu-cau',
          '3. Cách yêu cầu đổi trả',
          'Hướng dẫn ngắn gọn các thông tin cần cung cấp để Tâm An tiếp nhận và xử lý nhanh.',
          [
            'Cung cấp mã đơn hàng, số điện thoại đặt hàng và mô tả ngắn vấn đề gặp phải.',
            'Gửi ảnh hoặc video mở kiện / tình trạng lỗi qua kênh hỗ trợ chính thức tại trang Liên hệ.',
            'Địa chỉ gửi hàng hoàn và hướng dẫn đóng gói lại: [Chờ chủ cửa hàng bổ sung].',
          ],
          true,
        ),
        makeInfoSection(
          'hoan-tien',
          '4. Hoàn tiền',
          'Phương thức hoàn tiền, thời gian xử lý và thông báo xác nhận hoàn tất.',
          [
            'Hình thức hoàn tiền cho đơn thanh toán COD và đơn chuyển khoản VietQR: [Chờ chủ cửa hàng chốt].',
            'Thời gian hoàn tiền dự kiến sau khi Tâm An xác nhận nhận lại hàng / đối chiếu lỗi: [Chờ xác nhận].',
            'Phí giao hàng có được hoàn hay không trong từng trường hợp lỗi của cửa hàng / nhu cầu cá nhân: [Chờ duyệt].',
          ],
          true,
        ),
      ],
    ),
    makeInfoPage(
      '50000000-0000-0000-0000-000000000006',
      'bao-mat',
      'Bảo mật',
      'Chính sách bảo mật thông tin',
      'Quyền riêng tư',
      'Cách Tâm An thu thập, sử dụng và bảo vệ thông tin nhận hàng của khách vãng lai trong quá trình mua và tra cứu đơn.',
      'Nội dung pháp lý chính thức và thông tin đơn vị chịu trách nhiệm quản lý dữ liệu đang chờ chủ cửa hàng duyệt.',
      7,
      [
        makeInfoSection(
          'du-lieu-thu-thap',
          'Thông tin được thu thập khi đặt hàng',
          'Chỉ thu thập các thông tin tối thiểu cần thiết để xác nhận, giao hàng và tra cứu đơn.',
          [
            'Họ tên người nhận, số điện thoại, địa chỉ giao hàng và ghi chú đơn hàng (nếu có).',
            'Không yêu cầu tạo tài khoản hoặc lưu mật khẩu ở giai đoạn bán lẻ hiện tại.',
            'Trình duyệt chỉ lưu giỏ nháp cục bộ (mã hàng và số lượng) để khách không mất lựa chọn khi tải lại trang.',
          ],
          true,
        ),
        makeInfoSection(
          'muc-dich-su-dung',
          'Mục đích sử dụng và chia sẻ thông tin',
          'Phạm vi sử dụng dữ liệu phục vụ xử lý đơn hàng, giao nhận và hỗ trợ sau bán hàng.',
          [
            'Xác nhận đơn, đóng gói, bàn giao thông tin người nhận cho đơn vị vận chuyển và đối soát thanh toán.',
            'Chính sách không bán hoặc chia sẻ dữ liệu cho bên thứ ba ngoài mục đích hoàn tất đơn hàng: [Chờ duyệt câu chữ].',
          ],
          true,
        ),
        makeInfoSection(
          'bao-ve-tra-cuu',
          'Bảo vệ thông tin khi tra cứu đơn',
          'Cơ chế hạn chế lộ thông tin đơn hàng của khách hàng khác.',
          [
            'Trang tra cứu yêu cầu đồng thời mã đơn hàng và đúng số điện thoại đã đặt.',
            'Hệ thống trả thông báo không khớp chung và giới hạn tần suất tra cứu để tránh dò đơn.',
            'Thời gian lưu trữ dữ liệu đơn hàng và quyền yêu cầu hỗ trợ chỉnh sửa/xóa: [Chờ chủ cửa hàng duyệt].',
          ],
          true,
        ),
      ],
    ),
    makeInfoPage(
      '50000000-0000-0000-0000-000000000007',
      'dieu-khoan',
      'Điều khoản',
      'Điều khoản sử dụng và mua hàng',
      'Quy định chung',
      'Các nguyên tắc chung về hiển thị giá, quà tặng, xác nhận đơn hàng và thanh toán trên website Tâm An.',
      'Văn bản điều khoản đầy đủ đang chờ chủ cửa hàng rà soát và phê duyệt trước khi đưa vào vận hành bán thật.',
      8,
      [
        makeInfoSection(
          'gia-ban-va-qua-tang',
          'Giá bán, tình trạng hàng và điều kiện quà tặng',
          'Quy định minh bạch về đơn giá, sản phẩm chưa có giá và quà tặng tự động.',
          [
            'Mọi giá bán, điều kiện quà tặng (như bơm tay 0 đồng khi đủ ngưỡng túi lẻ) và phí giao được tính thống nhất từ máy chủ.',
            'Sản phẩm chưa có giá hoặc tạm hết hàng sẽ hiển thị rõ trạng thái và không thể đặt mua.',
            'Nếu giá hoặc phí giao thay đổi trước thời điểm gửi đơn, hệ thống sẽ hiển thị tổng mới để khách xác nhận lại.',
          ],
          true,
        ),
        makeInfoSection(
          'xac-nhan-don-va-thanh-toan',
          'Đặt hàng và thanh toán',
          'Quy định xác nhận đơn cho phương thức COD và chuyển khoản VietQR.',
          [
            'Đơn chuyển khoản VietQR khởi tạo ở trạng thái “Chờ xác nhận chuyển khoản” và chỉ chuyển “Đã thanh toán” sau khi đối soát.',
            'Khách ghi đúng mã đơn làm nội dung chuyển khoản để hỗ trợ đối soát chính xác.',
            'Thời hạn giữ đơn chờ chuyển khoản và quy định hủy đơn tự động (nếu có): [Chờ chủ cửa hàng chốt].',
          ],
          true,
        ),
        makeInfoSection(
          'quyen-va-trach-nhiem',
          'Quyền và trách nhiệm các bên',
          'Trách nhiệm cung cấp thông tin nhận hàng chính xác và nghĩa vụ hỗ trợ của cửa hàng.',
          [
            'Khách hàng chịu trách nhiệm nhập đúng số điện thoại và địa chỉ nhận hàng.',
            'Điều khoản sửa đổi chính sách và giải quyết khiếu nại: [Chờ chủ cửa hàng duyệt].',
          ],
          true,
        ),
      ],
    ),
  ];
}
