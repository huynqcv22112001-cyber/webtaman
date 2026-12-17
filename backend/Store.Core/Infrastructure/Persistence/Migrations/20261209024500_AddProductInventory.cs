using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Store.Core.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddProductInventory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "low_stock_threshold",
                table: "products",
                type: "integer",
                nullable: false,
                defaultValue: 10);

            migrationBuilder.AddColumn<int>(
                name: "stock_quantity",
                table: "products",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "inventory_movements",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    product_id = table.Column<Guid>(type: "uuid", nullable: false),
                    product_sku = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    movement_type = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    quantity_delta = table.Column<int>(type: "integer", nullable: false),
                    stock_before = table.Column<int>(type: "integer", nullable: false),
                    stock_after = table.Column<int>(type: "integer", nullable: false),
                    reference_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    created_by_source = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_inventory_movements", x => x.id);
                    table.CheckConstraint("ck_inventory_movements_stock_after_non_negative", "stock_after >= 0");
                    table.CheckConstraint("ck_inventory_movements_stock_before_non_negative", "stock_before >= 0");
                    table.ForeignKey(
                        name: "fk_inventory_movements_products_product_id",
                        column: x => x.product_id,
                        principalTable: "products",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "ck_products_low_stock_threshold_non_negative",
                table: "products",
                sql: "low_stock_threshold >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_products_stock_quantity_non_negative",
                table: "products",
                sql: "stock_quantity >= 0");

            migrationBuilder.CreateIndex(
                name: "ix_inventory_movements_created_at_utc",
                table: "inventory_movements",
                column: "created_at_utc");

            migrationBuilder.CreateIndex(
                name: "ix_inventory_movements_product_id_created_at_utc",
                table: "inventory_movements",
                columns: new[] { "product_id", "created_at_utc" });

            // Backfill initial stock quantities for existing catalogs upgrading to inventory tracking.
            migrationBuilder.Sql(
                """
                UPDATE products SET stock_quantity = 120, low_stock_threshold = 20 WHERE sku = 'BAG-60X40' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 150, low_stock_threshold = 20 WHERE sku = 'BAG-70X50' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 90, low_stock_threshold = 15 WHERE sku = 'BAG-80X60' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 60, low_stock_threshold = 15 WHERE sku = 'BAG-100X80' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 25, low_stock_threshold = 10 WHERE sku = 'BAG-100X120' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 80, low_stock_threshold = 15 WHERE sku = 'PUMP-HAND' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 35, low_stock_threshold = 10 WHERE sku = 'PUMP-ELECTRIC' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 24, low_stock_threshold = 5 WHERE sku = 'COMBO-DU-LICH' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 20, low_stock_threshold = 5 WHERE sku = 'COMBO-DON-TU' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 15, low_stock_threshold = 5 WHERE sku = 'COMBO-CHAN-GA' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 12, low_stock_threshold = 5 WHERE sku = 'COMBO-GIA-DINH' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 10, low_stock_threshold = 5 WHERE sku = 'COMBO-CHUYEN-NHA' AND stock_quantity = 0;
                UPDATE products SET stock_quantity = 20, low_stock_threshold = 5 WHERE sale_status = 'Available' AND stock_quantity = 0;

                INSERT INTO inventory_movements (
                    id, product_id, product_sku, movement_type, quantity_delta,
                    stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
                )
                SELECT
                    gen_random_uuid(),
                    p.id,
                    p.sku,
                    'InitialSeed',
                    p.stock_quantity,
                    0,
                    p.stock_quantity,
                    'MIGRATION-INIT',
                    'Khởi tạo tồn kho ban đầu khi kích hoạt phân hệ Kho hàng',
                    'system:migration',
                    NOW()
                FROM products p
                WHERE p.stock_quantity > 0
                  AND NOT EXISTS (SELECT 1 FROM inventory_movements m WHERE m.product_id = p.id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "inventory_movements");

            migrationBuilder.DropCheckConstraint(
                name: "ck_products_low_stock_threshold_non_negative",
                table: "products");

            migrationBuilder.DropCheckConstraint(
                name: "ck_products_stock_quantity_non_negative",
                table: "products");

            migrationBuilder.DropColumn(
                name: "low_stock_threshold",
                table: "products");

            migrationBuilder.DropColumn(
                name: "stock_quantity",
                table: "products");
        }
    }
}
