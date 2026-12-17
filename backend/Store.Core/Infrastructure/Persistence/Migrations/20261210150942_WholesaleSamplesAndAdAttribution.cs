using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Store.Core.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class WholesaleSamplesAndAdAttribution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ad_attribution_json",
                table: "orders",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "meta_next_attempt_utc",
                table: "orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "meta_purchase_payload",
                table: "orders",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "wholesale_sample_orders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Code = table.Column<string>(type: "text", nullable: false),
                    RequestHash = table.Column<string>(type: "text", nullable: false),
                    Snapshot = table.Column<string>(type: "text", nullable: false),
                    Method = table.Column<string>(type: "text", nullable: false),
                    Total = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_wholesale_sample_orders", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_orders_meta_next_attempt_utc",
                table: "orders",
                column: "meta_next_attempt_utc");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "wholesale_sample_orders");

            migrationBuilder.DropIndex(
                name: "IX_orders_meta_next_attempt_utc",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "ad_attribution_json",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "meta_next_attempt_utc",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "meta_purchase_payload",
                table: "orders");
        }
    }
}
