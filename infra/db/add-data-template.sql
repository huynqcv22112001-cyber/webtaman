-- =============================================================================
-- Tâm An StoreWeb — Mẫu SQL thêm / cập nhật dữ liệu danh mục sản phẩm
-- =============================================================================
-- Bạn có thể chạy các câu lệnh bên dưới qua:
--   1. Adminer Web UI: http://localhost:8080 (chọn PostgreSQL, Server: db)
--   2. Hoặc lệnh psql:
--      docker exec -i taman-postgres psql -U taman_app -d taman < infra/db/add-data-template.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. XEM DANH SÁCH SẢN PHẨM HIỆN CÓ
-- -----------------------------------------------------------------------------
SELECT sku, slug, name, type, price_vnd, is_sample_price, sale_status, display_order
FROM products
ORDER BY display_order, name;


-- -----------------------------------------------------------------------------
-- 2. MẪU THÊM SẢN PHẨM MỚI (Túi lẻ / Bơm / Combo)
--    Các giá trị hợp lệ:
--      type:        'Combo' | 'SingleBag' | 'Pump'
--      usage_needs: ARRAY['bedding', 'wardrobe', 'travel']
--      sale_status: 'Available' | 'OutOfStock' | 'PendingPrice' | 'Discontinued'
-- -----------------------------------------------------------------------------
/*
INSERT INTO products (
    id, sku, slug, name, type, usage_needs, dimensions_label,
    short_description, description, usage_guide, warranty_info,
    price_vnd, is_sample_price, sale_status, display_order,
    created_at_utc, updated_at_utc
)
VALUES (
    gen_random_uuid(),
    'BAG-50X35',
    'tui-hut-chan-khong-50x35',
    'Túi hút chân không 50×35 cm',
    'SingleBag',
    ARRAY['travel', 'wardrobe'],
    '50×35 cm',
    'Cỡ mini cho phụ kiện, đồ lót và quần áo trẻ em khi đi du lịch.',
    'Mô tả chi tiết sản phẩm túi hút chân không 50×35 cm...',
    'Gấp gọn quần áo khô sạch, miết khóa kéo kép 2 lượt rồi hút khí.',
    'Đổi mới trong 7 ngày nếu lỗi van hoặc đường hàn.',
    15000,
    false,         -- false = giá bán chính thức đã duyệt
    'Available',
    100,
    NOW(),
    NOW()
)
ON CONFLICT (sku) DO NOTHING;
*/


-- -----------------------------------------------------------------------------
-- 3. MẪU GẮN ẢNH CHO SẢN PHẨM
--    Lưu file ảnh vào thư mục storage/uploads/products/<ten-file>.jpg
--    rồi dùng image_url = '/uploads/products/<ten-file>.jpg'
-- -----------------------------------------------------------------------------
/*
INSERT INTO product_images (id, product_id, image_url, alt_text, sort_order, is_primary)
SELECT
    gen_random_uuid(),
    p.id,
    '/uploads/products/tui-50x35.jpg',
    'Túi hút chân không Tâm An 50×35 cm',
    1,
    true
FROM products p
WHERE p.sku = 'BAG-50X35';
*/


-- -----------------------------------------------------------------------------
-- 4. MẪU THÊM THÀNH PHẦN CHO COMBO (combo_items)
--    Cả combo_sku và component_sku phải đã tồn tại trong bảng products
-- -----------------------------------------------------------------------------
/*
INSERT INTO combo_items (combo_sku, component_sku, quantity, sort_order)
VALUES
    ('COMBO-DU-LICH', 'BAG-60X40', 3, 1),
    ('COMBO-DU-LICH', 'BAG-70X50', 2, 2),
    ('COMBO-DU-LICH', 'PUMP-HAND', 1, 3)
ON CONFLICT (combo_sku, component_sku)
DO UPDATE SET
    quantity = EXCLUDED.quantity,
    sort_order = EXCLUDED.sort_order;
*/


-- -----------------------------------------------------------------------------
-- 5. MẪU DUYỆT GIÁ CHÍNH THỨC CHO SẢN PHẨM ĐANG CHỜ GIÁ (VD: BAG-100X120)
-- -----------------------------------------------------------------------------
/*
UPDATE products
SET
    price_vnd = 55000,
    is_sample_price = false,
    sale_status = 'Available',
    updated_at_utc = NOW()
WHERE sku = 'BAG-100X120';
*/
