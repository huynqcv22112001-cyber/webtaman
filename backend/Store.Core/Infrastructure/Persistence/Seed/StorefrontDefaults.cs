using Store.Core.Domain.Entities;
using Store.Core.Domain.Models;

namespace Store.Core.Infrastructure.Persistence.Seed;

public static class StorefrontDefaults
{
    public static readonly DateTimeOffset SeedTimestampUtc = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    public static StorefrontContentDocument CreateDefaultStorefrontContent() =>
        new(
            SiteMeta: new SiteMetaContent(
                BrandName: "Tâm An",
                HeaderLogoUrl: "/images/logo-tam-an.png",
                FooterDescription: "Túi hút chân không và bơm cho gia đình.",
                FooterCopyright: "© Tâm An · Túi hút chân không gia đình",
                ZaloOaUrl: "",
                DeliveryEstimate: "",
                HeaderNavLinks:
                [
                    new NavLinkContent("Trang chủ", "/", IsHome: true, IsHashAnchor: false),
                    new NavLinkContent("Hướng dẫn sử dụng", "/#huong-dan-su-dung", IsHome: false, IsHashAnchor: true),
                    new NavLinkContent("Đánh giá", "/#danh-gia", IsHome: false, IsHashAnchor: true),
                    new NavLinkContent("Mua sỉ", "/mua-si", IsHome: false, IsHashAnchor: false),
                    new NavLinkContent("Tra cứu đơn hàng", "/tra-cuu-don", IsHome: false, IsHashAnchor: false)
                ],
                FooterLinks:
                [
                    new FooterLinkContent("Sản phẩm", "/san-pham"),
                    new FooterLinkContent("Tra cứu đơn", "/tra-cuu-don"),
                    new FooterLinkContent("Mua sỉ", "/mua-si"),
                    new FooterLinkContent("Giao hàng", "/thong-tin/giao-hang"),
                    new FooterLinkContent("Đổi trả", "/thong-tin/doi-tra"),
                    new FooterLinkContent("Bảo mật", "/thong-tin/bao-mat"),
                    new FooterLinkContent("Liên hệ", "/thong-tin/lien-he")
                ]),
            Home: new HomePageContent(
                Hero: new HomeHeroContent(
                    Eyebrow: "Túi hút chân không Tâm An",
                    TitleLines:
                    [
                        "Túi hút chân không cho",
                        "chăn ga, quần áo —",
                        "xẹp gọn, tủ thoáng chỗ"
                    ],
                    LeadLines:
                    [
                        "5 cỡ túi từ 40×60 đến 100×120 cm, dùng với bơm tay hoặc bơm điện.",
                        "Chọn theo việc bạn cần làm, Tâm An gợi ý cỡ túi và combo phù hợp."
                    ],
                    BackgroundImageUrl: "/images/home/hero-banner.webp",
                    PrimaryCtaLabel: "Chọn theo nhu cầu",
                    PrimaryCtaHref: "#tui-le",
                    SecondaryCtaLabel: "Xem {count} combo",
                    SecondaryCtaHref: "#combo"),
                Warranty: new HomeWarrantyContent(
                    Title: "Bảo hành 1 đổi 1 trong 30 ngày",
                    Description: "Áp dụng cho túi bị lỗi van một chiều, hở mép hoặc hỏng khóa zip."),
                ComboSection: new HomeComboSectionContent(
                    TitleTemplate: "{count} combo theo nhu cầu",
                    Subtitle: "Mỗi combo đã phối sẵn cỡ túi cho một việc cụ thể, kèm bơm để dùng ngay."),
                SingleBagSection: new HomeSingleBagSectionContent(
                    Title: "Túi lẻ",
                    NeedFilterLabel: "Chọn size theo nhu cầu",
                    NeedChips:
                    [
                        new HomeNeedChipContent("bedding", "Cất chăn ga", "60×80, 80×100, 100×120"),
                        new HomeNeedChipContent("wardrobe", "Dọn tủ quần áo", "40×60, 50×70, 60×80, 80×100"),
                        new HomeNeedChipContent("travel", "Du lịch", "40×60, 50×70")
                    ],
                    GiftThresholdSingleBags: 6,
                    GiftProductSku: "PUMP-HAND",
                    GiftProgressPendingTemplate: "Thêm {remaining} túi lẻ để được tặng 1 bơm tay.",
                    GiftProgressReachedText: "Giỏ lẻ đã đủ điều kiện tặng 1 bơm tay."),
                AccessorySection: new HomeAccessorySectionContent(
                    Title: "Phụ kiện hút chân không"),
                UsageGuideSection: new HomeUsageGuideSectionContent(
                    Title: "Hướng dẫn sử dụng",
                    Steps:
                    [
                        new HomeUsageGuideStepContent(
                            1,
                            "Xếp đồ và khóa zip",
                            "Gấp gọn đồ, xếp vào túi. Dùng miếng gài miết khóa zip từ đầu đến cuối.",
                            "/images/home/guide-step-1.webp",
                            "Bước 1: Miết kín khóa kéo kép trên miệng túi hút chân không"),
                        new HomeUsageGuideStepContent(
                            2,
                            "Mở nắp van",
                            "Vặn mở nắp van. Giữ nguyên miếng van một chiều bên trong.",
                            "/images/home/guide-step-2.webp",
                            "Bước 2: Mở nắp van tròn trên mặt túi và giữ nguyên gioăng một chiều"),
                        new HomeUsageGuideStepContent(
                            3,
                            "Hút khí",
                            "Đặt đầu bơm khít vào van. Hút đến khi túi xẹp và ôm sát đồ bên trong.",
                            "/images/home/guide-step-3.webp",
                            "Bước 3: Áp đầu bơm tay hoặc bơm điện lên van để rút không khí"),
                        new HomeUsageGuideStepContent(
                            4,
                            "Đóng nắp van",
                            "Rút đầu bơm, vặn nắp van kín lại rồi cất tủ.",
                            "/images/home/guide-step-4.webp",
                            "Bước 4: Vặn chặt nắp van lại sau khi túi đã xẹp gọn")
                    ]),
                ReviewsSection: new HomeReviewsSectionContent(
                    Title: "Đánh giá từ khách hàng",
                    EmptyText: "Chưa có đánh giá được công bố.",
                    Reviews: [])),
            ProductDetail: new ProductDetailConfigContent(
                SuitableTabLabel: "Phù hợp để đựng",
                UsageTabLabel: "Cách dùng",
                WarrantyTabLabel: "Bảo hành",
                SingleBagPromoTemplate: "Mua từ {threshold} túi lẻ được tặng thêm 1 bơm tay 0đ trong giỏ hàng.",
                DefaultUsageGuide: "Gấp gọn quần áo/chăn màn khô sạch, miết kín khóa kéo kép hai lượt và hút khí qua van một chiều.",
                DefaultWarrantyInfo: "Bảo hành 1 đổi 1 trong 30 ngày với lỗi van một chiều, hở mép túi hoặc hỏng khóa zip.",
                WarrantyPolicyLinkLabel: "Xem chính sách đổi trả và hoàn tiền",
                WarrantyPolicyLinkTo: "/thong-tin/doi-tra"),
            Showcase: new ShowcasePageContent(
                HeroTitle: "TÚI HÚT CHÂN KHÔNG",
                HeroSubtitle: "gấp gọn từng mùa, giữ trọn không gian",
                HeroImageUrl: "/images/showcase/tui-80x60.png",
                HeroImageAlt: "Túi hút chân không Tâm An cỡ 80×60 cm nén gọn áo khoác và chăn mỏng",
                HeroCtaLabel: "Khám phá bộ sưu tập",
                HeroAnnotations:
                [
                    new ShowcaseAnnotationContent("material", "Màng PA+PE dày dẻo", "leftTop", 180),
                    new ShowcaseAnnotationContent("volume", "Giảm tới 70% thể tích", "leftBottom", 320),
                    new ShowcaseAnnotationContent("zipper", "Khóa kéo kép kín khí", "rightTop", 240),
                    new ShowcaseAnnotationContent("valve", "Van một chiều chống hồi hơi", "rightMid", 380),
                    new ShowcaseAnnotationContent("protection", "Chống ẩm mốc & bụi bẩn", "rightBottom", 480)
                ],
                CarouselEyebrow: "CHUẨN TỪNG KÍCH CỠ",
                CarouselSubheading: "từ vali du lịch đến nóc tủ gia đình",
                FeaturedItems:
                [
                    new ShowcaseFeaturedItemContent(
                        "BAG-70X50", "tui-hut-chan-khong-70x50", "Túi 70×50 cm",
                        "Cỡ phổ thông vừa khít vali xách tay và ngăn tủ, dành cho sơ mi, quần dài và áo len mỏng.",
                        "70×50 cm", "/images/showcase/tui-70x50.png",
                        "Túi hút chân không Tâm An cỡ 70×50 cm nén gọn áo sơ mi và quần dài",
                        "rgba(116, 163, 200, 0.62)", "#A8CDE9", 0.96),
                    new ShowcaseFeaturedItemContent(
                        "BAG-80X60", "tui-hut-chan-khong-80x60", "Túi 80×60 cm",
                        "Cỡ trung rộng rãi để cất gọn áo phao mùa đông, ruột gối đơn và chăn thu đông mỏng.",
                        "80×60 cm", "/images/showcase/tui-80x60.png",
                        "Túi hút chân không Tâm An cỡ 80×60 cm nén gọn áo khoác phao và áo len",
                        "rgba(116, 162, 122, 0.64)", "#B5DBB9", 1.0),
                    new ShowcaseFeaturedItemContent(
                        "PUMP-ELECTRIC", "bom-dien-hut-chan-khong", "Bơm điện 55W",
                        "Lực hút khỏe, rút sạch không khí chỉ trong vài chục giây — lý tưởng khi cất nhiều chăn ga.",
                        "55W · 220V", "/images/showcase/bom-dien.png",
                        "Bơm điện hút chân không Tâm An công suất 55W thiết kế trắng tối giản",
                        "rgba(46, 152, 110, 0.66)", "#8AE0BE", 0.94),
                    new ShowcaseFeaturedItemContent(
                        "COMBO-DU-LICH", "combo-du-lich-gon-nhe", "Combo Du Lịch",
                        "Gói chuẩn cho chuyến đi 3–7 ngày: 5 túi cỡ vừa vali kèm sẵn 1 bơm tay gọn nhẹ.",
                        "5 túi + 1 bơm tay", "/images/showcase/combo-du-lich.png",
                        "Combo Du Lịch Gọn Nhẹ gồm túi hút chân không và bơm tay Tâm An",
                        "rgba(204, 156, 98, 0.62)", "#ECC89A", 1.04),
                    new ShowcaseFeaturedItemContent(
                        "PUMP-HAND", "bom-tay-hut-chan-khong", "Bơm tay du lịch",
                        "Thiết kế gọn nhẹ không cần ổ điện, vừa khít đầu van — tặng 0đ khi mua từ 6 túi lẻ.",
                        "24×5 cm", "/images/showcase/bom-tay.png",
                        "Bơm tay hút chân không Tâm An gọn nhẹ màu trắng xanh rêu",
                        "rgba(66, 174, 134, 0.64)", "#98E6C8", 0.98),
                    new ShowcaseFeaturedItemContent(
                        "COMBO-CHAN-GA", "combo-cat-chan-ga-chuyen-mua", "Combo Chăn Ga",
                        "Giải phóng khoang tủ trên cho chăn bông và ga gối với 5 túi cỡ lớn kèm bơm điện 55W.",
                        "5 túi lớn + 1 bơm điện", "/images/showcase/combo-chan-ga.png",
                        "Combo Cất Chăn Ga Chuyển Mùa gồm túi cỡ lớn và bơm điện 55W Tâm An",
                        "rgba(166, 184, 120, 0.60)", "#DAE4B6", 1.04)
                ],
                Editorial: new ShowcaseEditorialContent(
                    Eyebrow: "Trải nghiệm thực tế",
                    Heading: "Chỉ 30 giây hút khí, trả lại sự thoáng đãng cho tủ đồ",
                    Body: "Áp nhẹ đầu bơm điện 55W lên van một chiều của túi Tâm An, toàn bộ áo len, chăn bông và ga gối cồng kềnh tự động xẹp gọn êm ái — kín khí tuyệt đối, sạch ẩm mốc suốt nhiều tháng chuyển mùa.",
                    BackgroundImageUrl: "/images/showcase/lifestyle-editorial.jpg",
                    Metrics:
                    [
                        new ShowcaseMetricContent("70%", "Tiết kiệm diện tích"),
                        new ShowcaseMetricContent("2 lớp", "Khóa kéo kín khí"),
                        new ShowcaseMetricContent("55W", "Rút khí siêu nhanh")
                    ],
                    PrimaryCtaLabel: "Khám phá Combo tiết kiệm",
                    PrimaryCtaTo: "/#combo",
                    SecondaryCtaLabel: "Xem toàn bộ cửa hàng",
                    SecondaryCtaTo: "/")));

    public static IReadOnlyList<InfoPageEntry> CreateDefaultInfoPages() =>
    [
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000001"),
            "danh-gia", "Đánh giá khách hàng", "Đánh giá từ gia đình sử dụng Tâm An",
            "Phản hồi thực tế",
            "Tổng hợp nhận xét của khách hàng sau khi dùng túi hút chân không Tâm An để cất chăn ga mùa đông, dọn tủ quần áo và xếp gọn vali du lịch.",
            "Hình ảnh thực tế và phản hồi đối soát từ đơn hàng đã giao sẽ tiếp tục được cập nhật thường xuyên bởi đội ngũ Tâm An.",
            2,
            [
                new InfoPageSectionData(
                    "phan-hoi-chan-ga",
                    "Cất gọn chăn bông & đồ mùa đông",
                    "Khách hàng gia đình đánh giá cao độ dày màng túi, khóa kéo kép dễ miết và khả năng giữ chân không lâu trên nóc tủ.",
                    [
                        "“Hai cái chăn bông mùa đông bỏ vào túi 80×100 cm hút xẹp còn khoảng một phần ba, xếp lên nóc tủ gọn hẳn.” — Chị Minh Hằng, Hà Nội.",
                        "“Bơm điện hút nhanh, dọn cả tủ đồ đông cho gia đình 4 người chỉ mất khoảng 15 phút.” — Anh Quốc Bảo, TP.HCM.",
                        "“Van một chiều giữ kín tốt, để qua hai mùa vẫn không bị phồng lại.” — Chị Lan Anh, Đà Nẵng."
                    ],
                    false),
                new InfoPageSectionData(
                    "phan-hoi-du-lich",
                    "Xếp gọn vali du lịch & công tác",
                    "Combo cỡ 40×60 và 50×70 cm kèm bơm tay gọn nhẹ giúp tối ưu diện tích hành lý xách tay và phân tách đồ sạch — đồ đã mặc.",
                    [
                        "“Đi công tác 5 ngày dùng 3 túi 40×60 với 2 túi 50×70 vừa in vali cabin, còn dư chỗ mua quà.” — Chị Thảo Vy, Cần Thơ.",
                        "“Bơm tay nhẹ, mang đi theo lúc về hút lại rất tiện mà không cần tìm ổ điện.” — Anh Hữu Phước, Hải Phòng."
                    ],
                    false),
                new InfoPageSectionData(
                    "gui-danh-gia",
                    "Gửi góp ý sau khi nhận hàng",
                    "Mọi phản hồi về chất lượng túi, van hút hoặc trải nghiệm giao hàng đều giúp Tâm An hoàn thiện sản phẩm tốt hơn.",
                    [
                        "Nếu phát sinh lỗi van hoặc rách đường hàn khi nhận hàng, Tâm An hỗ trợ đổi mới theo chính sách đổi trả.",
                        "Chuẩn bị mã đơn hàng để đội ngũ hỗ trợ kiểm tra nhanh chóng."
                    ],
                    false)
            ]),
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000002"),
            "gioi-thieu", "Giới thiệu", "Giới thiệu Tâm An & Cách sử dụng",
            "Về thương hiệu",
            "Khung trang giới thiệu cửa hàng túi hút chân không Tâm An, giúp khách chọn đúng cỡ túi, hiểu quy cách sử dụng và bảo quản bền lâu.",
            "Nội dung chi tiết thương hiệu, hình ảnh thật và hướng dẫn từng cỡ túi đang chờ chủ cửa hàng duyệt trước khi công bố chính thức.",
            3,
            [
                new InfoPageSectionData(
                    "cau-chuyen-tam-an",
                    "Về cửa hàng Tâm An",
                    "Giới thiệu ngắn gọn về dòng túi hút chân không gia đình, tiêu chí chất liệu và cam kết minh bạch giá bán, quà tặng.",
                    [
                        "Danh mục tập trung vào 5 combo gợi ý, 5 cỡ túi lẻ, bơm tay và bơm điện.",
                        "Hiển thị rõ thành phần từng combo và tổng chi phí trước khi xác nhận đặt hàng.",
                        "Đang chờ bổ sung câu chuyện thương hiệu và ảnh thật từ chủ cửa hàng."
                    ],
                    true),
                new InfoPageSectionData(
                    "huong-dan-chon-co",
                    "Hướng dẫn chọn cỡ túi theo nhu cầu",
                    "Gợi ý nhanh cho 3 nhu cầu phổ biến: cất chăn ga, dọn tủ quần áo và xếp gọn hành lý du lịch.",
                    [
                        "Cất chăn ga: ưu tiên cỡ lớn để đựng chăn bông, mền mùa đông, gối.",
                        "Dọn tủ quần áo: kết hợp cỡ vừa và lớn cho áo khoác, đồ trái mùa.",
                        "Du lịch: chọn cỡ nhỏ và vừa giúp xếp gọn vali và tách riêng đồ ẩm."
                    ],
                    true),
                new InfoPageSectionData(
                    "cach-su-dung-va-bao-quan",
                    "Cách dùng và bảo quản túi hút chân không",
                    "Các bước cơ bản để đóng miệng túi kín khí, hút chân không bằng bơm tay hoặc bơm điện và giữ van bền lâu.",
                    [
                        "Bước 1: Xếp đồ khô, sạch, không để vật sắc nhọn tiếp xúc thành túi.",
                        "Bước 2: Miết kín khóa kéo hai lớp trước khi mở nắp van hút.",
                        "Bước 3: Hút khí bằng bơm tay hoặc bơm điện, sau đó đóng chặt nắp van.",
                        "Đang chờ bổ sung minh họa ảnh và lưu ý bảo quản chính thức."
                    ],
                    true)
            ]),
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000003"),
            "lien-he", "Liên hệ", "Liên hệ & Hỗ trợ khách hàng",
            "Hỗ trợ",
            "Kênh tiếp nhận hỗ trợ tư vấn chọn cỡ túi, theo dõi đơn hàng và xử lý yêu cầu sau bán hàng của Tâm An.",
            "Số điện thoại hỗ trợ, kênh nhắn tin chính thức, địa chỉ kho và giờ làm việc đang chờ chủ cửa hàng cung cấp trước ngày mở bán.",
            4,
            [
                new InfoPageSectionData(
                    "kenh-lien-he",
                    "Thông tin liên hệ chính thức",
                    "Đầu mối hỗ trợ trực tiếp cho đơn hàng bán lẻ và tư vấn sản phẩm.",
                    [
                        "Hotline / Zalo hỗ trợ: [Chờ chủ cửa hàng cung cấp].",
                        "Email tiếp nhận yêu cầu: [Chờ chủ cửa hàng cung cấp].",
                        "Địa chỉ kho / cửa hàng: [Chờ chủ cửa hàng cung cấp]."
                    ],
                    true),
                new InfoPageSectionData(
                    "gio-lam-viec",
                    "Giờ làm việc và thời gian phản hồi",
                    "Khung giờ tiếp nhận tư vấn, xác nhận đơn và đối soát chuyển khoản.",
                    [
                        "Khung giờ hỗ trợ trong tuần và cuối tuần: [Chờ xác nhận].",
                        "Cam kết thời gian phản hồi tin nhắn và xử lý yêu cầu tra cứu đơn: [Chờ xác nhận]."
                    ],
                    true),
                new InfoPageSectionData(
                    "tra-cuu-nhanh",
                    "Tự tra cứu tình trạng đơn hàng",
                    "Khách hàng có thể chủ động kiểm tra trạng thái đơn và mã vận đơn bằng mã đơn cùng số điện thoại đặt hàng tại trang Tra cứu đơn.",
                    [
                        "Chuẩn bị sẵn mã đơn hàng và đúng số điện thoại đã dùng khi đặt.",
                        "Trường hợp cần điều chỉnh thông tin nhận hàng trước khi đóng gói, liên hệ kênh hỗ trợ ngay khi được mở."
                    ],
                    false)
            ]),
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000004"),
            "giao-hang", "Giao hàng", "Chính sách giao hàng",
            "Vận chuyển",
            "Thông tin về khu vực giao hàng, cách tính phí vận chuyển và thời gian dự kiến nhận hàng.",
            "Biểu phí giao hàng theo khu vực, phạm vi phục vụ và đơn vị vận chuyển chính thức đang chờ chủ cửa hàng duyệt.",
            5,
            [
                new InfoPageSectionData(
                    "pham-vi-giao-hang",
                    "Phạm vi và đơn vị vận chuyển",
                    "Phạm vi phục vụ giao hàng toàn quốc và quy trình bàn giao cho đơn vị vận chuyển.",
                    [
                        "Khu vực hỗ trợ giao hàng và các vùng ngoại lệ (nếu có): [Chờ chủ cửa hàng chốt].",
                        "Mã vận đơn sẽ được hiển thị tại trang Tra cứu đơn sau khi bàn giao vận chuyển."
                    ],
                    true),
                new InfoPageSectionData(
                    "phi-giao-hang",
                    "Cách tính phí giao hàng",
                    "Phí giao hàng được hệ thống tính dựa trên địa chỉ nhận hàng và hiển thị rõ trước khi đặt.",
                    [
                        "Ở trang giỏ hàng, phí giao hàng hiển thị là “Tính ở bước sau” cho tới khi khách nhập địa chỉ.",
                        "Tại bước Xem lại và thanh toán, tổng tiền cuối cùng luôn gồm tạm tính và phí giao hàng đã xác định.",
                        "Ngưỡng miễn phí vận chuyển (nếu áp dụng): [Chờ chủ cửa hàng duyệt]."
                    ],
                    true),
                new InfoPageSectionData(
                    "thoi-gian-giao-hang",
                    "Thời gian xử lý và giao dự kiến",
                    "Mốc thời gian đóng gói, bàn giao vận chuyển và lưu ý kiểm tra khi nhận hàng.",
                    [
                        "Thời gian giao dự kiến nội thành và liên tỉnh: [Chờ xác nhận].",
                        "Quy định kiểm tra kiện hàng khi nhận (đồng kiểm / quay video mở gói): [Chờ chủ cửa hàng duyệt]."
                    ],
                    true)
            ]),
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000005"),
            "doi-tra", "Đổi trả và hoàn tiền", "Chính sách đổi trả và hoàn tiền",
            "Chính sách khách hàng",
            "Cấu trúc 4 mục bắt buộc về thời hạn, điều kiện, cách yêu cầu và hoàn tiền để khách dễ đọc trước khi xác nhận đặt hàng.",
            "Các mốc thời hạn, điều kiện chi tiết và quy trình hoàn tiền dưới đây là khung duyệt; cần chủ cửa hàng xác nhận nội dung chính thức trước khi công bố.",
            6,
            [
                new InfoPageSectionData(
                    "thoi-han",
                    "1. Thời hạn đổi trả",
                    "Mốc thời gian khách hàng có thể gửi yêu cầu đổi sản phẩm hoặc hoàn tiền sau khi nhận hàng.",
                    [
                        "Thời hạn tiếp nhận yêu cầu tính từ thời điểm giao hàng thành công: [Chờ chủ cửa hàng chốt, ví dụ 7 ngày].",
                        "Thời hạn xử lý riêng đối với lỗi vận chuyển hoặc thiếu sản phẩm / quà tặng: [Chờ xác nhận]."
                    ],
                    true),
                new InfoPageSectionData(
                    "dieu-kien",
                    "2. Điều kiện áp dụng",
                    "Các trường hợp được hỗ trợ đổi trả và tình trạng sản phẩm yêu cầu khi gửi lại.",
                    [
                        "Sản phẩm bị lỗi sản xuất (hở mép, lỗi van hút, lỗi khóa kéo, bơm không hoạt động) hoặc giao sai cỡ / thiếu món.",
                        "Trường hợp đổi theo nhu cầu cá nhân (nếu áp dụng): tình trạng bao bì, chưa qua sử dụng và chi phí vận chuyển hai chiều: [Chờ chủ cửa hàng chốt].",
                        "Quy định xử lý quà tặng đi kèm (bơm tay 0 đồng) khi đổi trả một phần đơn hàng: [Chờ xác nhận]."
                    ],
                    true),
                new InfoPageSectionData(
                    "cach-yeu-cau",
                    "3. Cách yêu cầu đổi trả",
                    "Hướng dẫn ngắn gọn các thông tin cần cung cấp để Tâm An tiếp nhận và xử lý nhanh.",
                    [
                        "Cung cấp mã đơn hàng, số điện thoại đặt hàng và mô tả ngắn vấn đề gặp phải.",
                        "Gửi ảnh hoặc video mở kiện / tình trạng lỗi qua kênh hỗ trợ chính thức tại trang Liên hệ.",
                        "Địa chỉ gửi hàng hoàn và hướng dẫn đóng gói lại: [Chờ chủ cửa hàng bổ sung]."
                    ],
                    true),
                new InfoPageSectionData(
                    "hoan-tien",
                    "4. Hoàn tiền",
                    "Phương thức hoàn tiền, thời gian xử lý và thông báo xác nhận hoàn tất.",
                    [
                        "Hình thức hoàn tiền cho đơn thanh toán COD và đơn chuyển khoản VietQR: [Chờ chủ cửa hàng chốt].",
                        "Thời gian hoàn tiền dự kiến sau khi Tâm An xác nhận nhận lại hàng / đối chiếu lỗi: [Chờ xác nhận].",
                        "Phí giao hàng có được hoàn hay không trong từng trường hợp lỗi của cửa hàng / nhu cầu cá nhân: [Chờ duyệt]."
                    ],
                    true)
            ]),
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000006"),
            "bao-mat", "Bảo mật", "Chính sách bảo mật thông tin",
            "Quyền riêng tư",
            "Cách Tâm An thu thập, sử dụng và bảo vệ thông tin nhận hàng của khách vãng lai trong quá trình mua và tra cứu đơn.",
            "Nội dung pháp lý chính thức và thông tin đơn vị chịu trách nhiệm quản lý dữ liệu đang chờ chủ cửa hàng duyệt.",
            7,
            [
                new InfoPageSectionData(
                    "du-lieu-thu-thap",
                    "Thông tin được thu thập khi đặt hàng",
                    "Chỉ thu thập các thông tin tối thiểu cần thiết để xác nhận, giao hàng và tra cứu đơn.",
                    [
                        "Họ tên người nhận, số điện thoại, địa chỉ giao hàng và ghi chú đơn hàng (nếu có).",
                        "Không yêu cầu tạo tài khoản hoặc lưu mật khẩu ở giai đoạn bán lẻ hiện tại.",
                        "Trình duyệt chỉ lưu giỏ nháp cục bộ (mã hàng và số lượng) để khách không mất lựa chọn khi tải lại trang."
                    ],
                    true),
                new InfoPageSectionData(
                    "muc-dich-su-dung",
                    "Mục đích sử dụng và chia sẻ thông tin",
                    "Phạm vi sử dụng dữ liệu phục vụ xử lý đơn hàng, giao nhận và hỗ trợ sau bán hàng.",
                    [
                        "Xác nhận đơn, đóng gói, bàn giao thông tin người nhận cho đơn vị vận chuyển và đối soát thanh toán.",
                        "Chính sách không bán hoặc chia sẻ dữ liệu cho bên thứ ba ngoài mục đích hoàn tất đơn hàng: [Chờ duyệt câu chữ]."
                    ],
                    true),
                new InfoPageSectionData(
                    "bao-ve-tra-cuu",
                    "Bảo vệ thông tin khi tra cứu đơn",
                    "Cơ chế hạn chế lộ thông tin đơn hàng của khách hàng khác.",
                    [
                        "Trang tra cứu yêu cầu đồng thời mã đơn hàng và đúng số điện thoại đã đặt.",
                        "Hệ thống trả thông báo không khớp chung và giới hạn tần suất tra cứu để tránh dò đơn.",
                        "Thời gian lưu trữ dữ liệu đơn hàng và quyền yêu cầu hỗ trợ chỉnh sửa/xóa: [Chờ chủ cửa hàng duyệt]."
                    ],
                    true)
            ]),
        CreateInfoPage(
            new Guid("50000000-0000-0000-0000-000000000007"),
            "dieu-khoan", "Điều khoản", "Điều khoản sử dụng và mua hàng",
            "Quy định chung",
            "Các nguyên tắc chung về hiển thị giá, quà tặng, xác nhận đơn hàng và thanh toán trên website Tâm An.",
            "Văn bản điều khoản đầy đủ đang chờ chủ cửa hàng rà soát và phê duyệt trước khi đưa vào vận hành bán thật.",
            8,
            [
                new InfoPageSectionData(
                    "gia-ban-va-qua-tang",
                    "Giá bán, tình trạng hàng và điều kiện quà tặng",
                    "Quy định minh bạch về đơn giá, sản phẩm chưa có giá và quà tặng tự động.",
                    [
                        "Mọi giá bán, điều kiện quà tặng (như bơm tay 0 đồng khi đủ ngưỡng túi lẻ) và phí giao được tính thống nhất từ máy chủ.",
                        "Sản phẩm chưa có giá hoặc tạm hết hàng sẽ hiển thị rõ trạng thái và không thể đặt mua.",
                        "Nếu giá hoặc phí giao thay đổi trước thời điểm gửi đơn, hệ thống sẽ hiển thị tổng mới để khách xác nhận lại."
                    ],
                    true),
                new InfoPageSectionData(
                    "xac-nhan-don-va-thanh-toan",
                    "Đặt hàng và thanh toán",
                    "Quy định xác nhận đơn cho phương thức COD và chuyển khoản VietQR.",
                    [
                        "Đơn chuyển khoản VietQR khởi tạo ở trạng thái “Chờ xác nhận chuyển khoản” và chỉ chuyển “Đã thanh toán” sau khi đối soát.",
                        "Khách ghi đúng mã đơn làm nội dung chuyển khoản để hỗ trợ đối soát chính xác.",
                        "Thời hạn giữ đơn chờ chuyển khoản và quy định hủy đơn tự động (nếu có): [Chờ chủ cửa hàng chốt]."
                    ],
                    true),
                new InfoPageSectionData(
                    "quyen-va-trach-nhiem",
                    "Quyền và trách nhiệm các bên",
                    "Trách nhiệm cung cấp thông tin nhận hàng chính xác và nghĩa vụ hỗ trợ của cửa hàng.",
                    [
                        "Khách hàng chịu trách nhiệm nhập đúng số điện thoại và địa chỉ nhận hàng.",
                        "Điều khoản sửa đổi chính sách và giải quyết khiếu nại: [Chờ chủ cửa hàng duyệt]."
                    ],
                    true)
            ])
    ];

    public static WholesaleSetting CreateDefaultWholesaleSetting() => new()
    {
        Id = WholesaleSetting.DefaultId,
        HeroEyebrow = "TÂM AN · KÊNH TIỆM GIẶT LÀ",
        HeroTitle = "Đặt sỉ cho tiệm giặt là",
        HeroSubtitle = "Chọn nhiều cỡ túi và phụ kiện trong cùng một đơn.",
        CatalogHeading = "Chọn sản phẩm",
        CatalogSubtitle = "Số lượng của các cỡ túi và phụ kiện được cộng chung để xét mốc.",
        PriceColumnLabel = "Đơn giá mẫu",
        CartEyebrow = "ĐƠN HÀNG",
        CartTitle = "Giỏ sỉ",
        ShippingFeeLabel = "Phí giao mẫu",
        TotalSubLabel = "Giá mô phỏng",
        Footnote = "Đơn giá và phí giao dùng để minh họa. Bảng giá thực tế chờ duyệt.",
        CheckoutEyebrow = "ĐẶT SỈ · BẢN THỬ",
        CheckoutNotice = "Vui lòng dùng thông tin tiệm mẫu để thử luồng đặt sỉ.",
        PaymentBadgesJson = CmsJson.Serialize(new[] { "VietQR", "COD" }),
        GroupsJson = CmsJson.Serialize(new[]
        {
            new WholesaleGroupData("zip", "Túi khóa zip", "Túi hút chân không khóa zip", 1),
            new WholesaleGroupData("hanging", "Túi dạng treo", "Túi hút chân không dạng treo", 2),
            new WholesaleGroupData("accessory", "Phụ kiện", "Phụ kiện dùng tại tiệm", 3)
        }),
        UpdatedAtUtc = SeedTimestampUtc
    };

    public static IReadOnlyList<WholesaleTier> CreateDefaultWholesaleTiers() =>
    [
        new WholesaleTier
        {
            Id = new Guid("60000000-0000-0000-0000-000000000001"),
            TierKey = "tier-1",
            Label = "Mốc 1",
            RangeLabel = "10–29 sản phẩm",
            Description = "Mốc 1 · Phí giao cố định dự kiến",
            MinQuantity = 10,
            ShippingFeeVnd = 25_000,
            IsFreeShipping = false,
            NoticeReached = "Đã đạt Mốc 1.",
            SortOrder = 1,
            IsActive = true,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new WholesaleTier
        {
            Id = new Guid("60000000-0000-0000-0000-000000000002"),
            TierKey = "tier-2",
            Label = "Mốc 2",
            RangeLabel = "Từ 30 sản phẩm",
            Description = "Mốc 2 · Dự kiến miễn phí giao",
            MinQuantity = 30,
            ShippingFeeVnd = 0,
            IsFreeShipping = true,
            NoticeReached = "Đã đạt Mốc 2 · Miễn phí giao mẫu.",
            SortOrder = 2,
            IsActive = true,
            UpdatedAtUtc = SeedTimestampUtc
        }
    ];

    public static IReadOnlyList<WholesaleProduct> CreateDefaultWholesaleProducts() =>
    [
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000001", "BAG-60X40", "zip", "Túi 40×60 cm", "Tính theo túi", "/images/home/bag-model-40x60.webp", 15_000, 13_000, 1),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000002", "BAG-70X50", "zip", "Túi 50×70 cm", "Tính theo túi", "/images/home/bag-model-50x70.webp", 18_000, 16_000, 2),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000003", "BAG-80X60", "zip", "Túi 60×80 cm", "Tính theo túi", "/images/home/bag-model-60x80.webp", 22_000, 19_500, 3),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000004", "BAG-100X80", "zip", "Túi 80×100 cm", "Tính theo túi", "/images/home/bag-model-80x100.webp", 29_000, 26_000, 4),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000005", "HANG-70X90", "hanging", "Túi treo 70×90 cm", "Tính theo túi", "/images/home/bag-hanging.webp", 40_000, 36_000, 5),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000006", "HANG-70X110", "hanging", "Túi treo 70×110 cm", "Tính theo túi", "/images/home/bag-hanging.webp", 46_000, 42_000, 6),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000007", "PUMP-HAND", "accessory", "Bơm tay", "Tính theo cái", "/images/home/acc-hand-pump.webp", 15_000, 13_000, 7),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000008", "PUMP-ELECTRIC", "accessory", "Bơm điện", "Tính theo cái", "/images/home/acc-electric-pump.webp", 52_000, 47_000, 8),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000009", "SCENT-10", "accessory", "Túi thơm", "Gói 10 túi", "/images/home/acc-scent-sachet.webp", 12_000, 10_000, 9),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000010", "DRY-10", "accessory", "Túi hút ẩm", "Gói 10 túi", "/images/home/acc-desiccant.webp", 12_000, 10_000, 10),
        CreateWholesaleProduct("70000000-0000-0000-0000-000000000011", "PATCH-10", "accessory", "Miếng vá túi", "Gói 10 miếng", "/images/home/acc-sticker.svg", 25_000, 22_000, 11)
    ];

    public static IReadOnlyDictionary<string, IReadOnlyList<ProductSuitableItemDto>> DefaultSuitableItemsBySku { get; } =
        new Dictionary<string, IReadOnlyList<ProductSuitableItemDto>>(StringComparer.OrdinalIgnoreCase)
        {
            ["BAG-60X40"] =
            [
                new("face-towel", "Khăn mặt"),
                new("tshirt", "Áo thun"),
                new("shorts", "Quần short"),
                new("kids-wear", "Đồ trẻ em")
            ],
            ["BAG-70X50"] =
            [
                new("jeans", "Quần jean"),
                new("dress-shirt", "Áo sơ mi"),
                new("skirt", "Váy"),
                new("bath-towels", "Khăn tắm")
            ],
            ["BAG-80X60"] =
            [
                new("sweater", "Áo len"),
                new("light-jacket", "Áo khoác mỏng"),
                new("thin-pillow", "Gối mỏng"),
                new("thick-clothes", "Quần áo dày")
            ],
            ["BAG-100X80"] =
            [
                new("bedding-stack", "Chăn ga"),
                new("winter-duvet", "Chăn mùa đông"),
                new("puffer-jacket", "Áo phao"),
                new("thick-clothes", "Quần áo dày")
            ],
            ["BAG-100X120"] =
            [
                new("king-duvet", "Chăn bông khổ lớn"),
                new("winter-duvet", "Chăn phao dày"),
                new("bedding-set", "Bộ ga gối"),
                new("thick-clothes", "Quần áo dày")
            ]
        };

    private static InfoPageEntry CreateInfoPage(
        Guid id,
        string slug,
        string navLabel,
        string title,
        string eyebrow,
        string lead,
        string? approvalNotice,
        int sortOrder,
        IReadOnlyList<InfoPageSectionData> sections) => new()
        {
            Id = id,
            Slug = slug,
            NavLabel = navLabel,
            Title = title,
            Eyebrow = eyebrow,
            Lead = lead,
            ApprovalNotice = approvalNotice,
            SectionsJson = CmsJson.Serialize(sections),
            SortOrder = sortOrder,
            IsPublished = true,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        };

    private static WholesaleProduct CreateWholesaleProduct(
        string id,
        string sku,
        string groupId,
        string name,
        string unit,
        string imageUrl,
        long tier1Price,
        long tier2Price,
        int sortOrder) => new()
        {
            Id = new Guid(id),
            Sku = sku,
            GroupId = groupId,
            Name = name,
            Unit = unit,
            ImageUrl = imageUrl,
            DefaultPriceVnd = tier1Price,
            TierPricesJson = CmsJson.Serialize(new Dictionary<string, long>
            {
                ["tier-1"] = tier1Price,
                ["tier-2"] = tier2Price
            }),
            SortOrder = sortOrder,
            IsActive = true,
            UpdatedAtUtc = SeedTimestampUtc
        };
}
