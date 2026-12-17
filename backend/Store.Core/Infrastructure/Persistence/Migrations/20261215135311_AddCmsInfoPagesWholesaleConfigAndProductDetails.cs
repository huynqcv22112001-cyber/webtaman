using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Store.Core.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCmsInfoPagesWholesaleConfigAndProductDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "detail_tabs_json",
                table: "products",
                type: "jsonb",
                nullable: false,
                defaultValue: "[]");

            migrationBuilder.AddColumn<string>(
                name: "suitable_items_json",
                table: "products",
                type: "jsonb",
                nullable: false,
                defaultValue: "[]");

            migrationBuilder.CreateTable(
                name: "info_pages",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    slug = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    nav_label = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    eyebrow = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    lead = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    approval_notice = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    sections_json = table.Column<string>(type: "jsonb", nullable: false, defaultValue: "[]"),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    is_published = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_info_pages", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "storefront_settings",
                columns: table => new
                {
                    id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    content_json = table.Column<string>(type: "jsonb", nullable: false),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_storefront_settings", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "wholesale_products",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    sku = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    group_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    unit = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    image_url = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                    default_price_vnd = table.Column<long>(type: "bigint", nullable: false),
                    tier_prices_json = table.Column<string>(type: "jsonb", nullable: false, defaultValue: "{}"),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_wholesale_products", x => x.id);
                    table.CheckConstraint("ck_wholesale_products_default_price_non_negative", "default_price_vnd >= 0");
                });

            migrationBuilder.CreateTable(
                name: "wholesale_settings",
                columns: table => new
                {
                    id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    hero_eyebrow = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    hero_title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    hero_subtitle = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    catalog_heading = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    catalog_subtitle = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    price_column_label = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    cart_eyebrow = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    cart_title = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    shipping_fee_label = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    total_sub_label = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    footnote = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    checkout_eyebrow = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    checkout_notice = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    payment_badges_json = table.Column<string>(type: "jsonb", nullable: false, defaultValue: "[\"VietQR\",\"COD\"]"),
                    groups_json = table.Column<string>(type: "jsonb", nullable: false, defaultValue: "[]"),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_wholesale_settings", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "wholesale_tiers",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    tier_key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    label = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    range_label = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    description = table.Column<string>(type: "character varying(240)", maxLength: 240, nullable: false),
                    min_quantity = table.Column<int>(type: "integer", nullable: false),
                    shipping_fee_vnd = table.Column<long>(type: "bigint", nullable: false),
                    is_free_shipping = table.Column<bool>(type: "boolean", nullable: false),
                    notice_reached = table.Column<string>(type: "character varying(240)", maxLength: 240, nullable: true),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_wholesale_tiers", x => x.id);
                    table.CheckConstraint("ck_wholesale_tiers_min_quantity_positive", "min_quantity >= 1");
                    table.CheckConstraint("ck_wholesale_tiers_shipping_fee_non_negative", "shipping_fee_vnd >= 0");
                });

            migrationBuilder.CreateIndex(
                name: "ix_info_pages_sort_order",
                table: "info_pages",
                column: "sort_order");

            migrationBuilder.CreateIndex(
                name: "ux_info_pages_slug",
                table: "info_pages",
                column: "slug",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_wholesale_products_group_sort_order",
                table: "wholesale_products",
                columns: new[] { "group_id", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "ux_wholesale_products_sku",
                table: "wholesale_products",
                column: "sku",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_wholesale_tiers_active_min_quantity",
                table: "wholesale_tiers",
                columns: new[] { "is_active", "min_quantity" });

            migrationBuilder.CreateIndex(
                name: "ux_wholesale_tiers_tier_key",
                table: "wholesale_tiers",
                column: "tier_key",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "info_pages");

            migrationBuilder.DropTable(
                name: "storefront_settings");

            migrationBuilder.DropTable(
                name: "wholesale_products");

            migrationBuilder.DropTable(
                name: "wholesale_settings");

            migrationBuilder.DropTable(
                name: "wholesale_tiers");

            migrationBuilder.DropColumn(
                name: "detail_tabs_json",
                table: "products");

            migrationBuilder.DropColumn(
                name: "suitable_items_json",
                table: "products");
        }
    }
}
