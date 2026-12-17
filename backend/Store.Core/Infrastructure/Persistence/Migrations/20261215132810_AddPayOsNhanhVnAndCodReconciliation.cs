using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Store.Core.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPayOsNhanhVnAndCodReconciliation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_shipments_order_id",
                table: "shipments");

            migrationBuilder.AddColumn<string>(
                name: "bank_statement_reference",
                table: "shipments",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "carrier_cod_fee_vnd",
                table: "shipments",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<int>(
                name: "carrier_id",
                table: "shipments",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "carrier_service_id",
                table: "shipments",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "carrier_service_name",
                table: "shipments",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "carrier_shipping_fee_vnd",
                table: "shipments",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<string>(
                name: "carrier_status_code",
                table: "shipments",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "carrier_status_label",
                table: "shipments",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "carrier_updated_at_utc",
                table: "shipments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "cod_amount_vnd",
                table: "shipments",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<long>(
                name: "cod_collected_amount_vnd",
                table: "shipments",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "cod_collected_at_utc",
                table: "shipments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "cod_reconciliation_status",
                table: "shipments",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "NotApplicable");

            migrationBuilder.AddColumn<string>(
                name: "delivery_status",
                table: "shipments",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "WaybillCreated");

            migrationBuilder.AddColumn<string>(
                name: "external_order_id",
                table: "shipments",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "height_cm",
                table: "shipments",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "idempotency_key",
                table: "shipments",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "is_active",
                table: "shipments",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "label_print_url",
                table: "shipments",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "length_cm",
                table: "shipments",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "nhanh_order_id",
                table: "shipments",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "reconciled_at_utc",
                table: "shipments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "reconciliation_note",
                table: "shipments",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "reconciliation_source",
                table: "shipments",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "None");

            migrationBuilder.AddColumn<long>(
                name: "return_fee_vnd",
                table: "shipments",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "settled_at_utc",
                table: "shipments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "weight_grams",
                table: "shipments",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "width_cm",
                table: "shipments",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AlterColumn<string>(
                name: "payment_status",
                table: "orders",
                type: "character varying(48)",
                maxLength: 48,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "package_confirmed_at_utc",
                table: "orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "package_height_cm",
                table: "orders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "package_length_cm",
                table: "orders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "package_weight_grams",
                table: "orders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "package_width_cm",
                table: "orders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "paid_amount_vnd",
                table: "orders",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "payment_confirmed_at_utc",
                table: "orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "payment_transaction_reference",
                table: "orders",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "payos_checkout_url",
                table: "orders",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "payos_order_code",
                table: "orders",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "payos_payment_link_id",
                table: "orders",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "payos_qr_code",
                table: "orders",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_shipments_external_order_id",
                table: "shipments",
                column: "external_order_id",
                filter: "external_order_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_shipments_nhanh_order_id",
                table: "shipments",
                column: "nhanh_order_id",
                filter: "nhanh_order_id IS NOT NULL");

            migrationBuilder.Sql(@"
                UPDATE orders
                SET paid_amount_vnd = total_vnd
                WHERE payment_status = 'Paid' AND paid_amount_vnd = 0;

                WITH ranked AS (
                    SELECT id, ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY created_at_utc DESC, id DESC) AS rn
                    FROM shipments
                )
                UPDATE shipments s
                SET is_active = false
                FROM ranked r
                WHERE s.id = r.id AND r.rn > 1;
            ");

            migrationBuilder.CreateIndex(
                name: "ux_shipments_order_id_active",
                table: "shipments",
                column: "order_id",
                unique: true,
                filter: "is_active = true");

            migrationBuilder.AddCheckConstraint(
                name: "ck_shipments_carrier_cod_fee_non_negative",
                table: "shipments",
                sql: "carrier_cod_fee_vnd >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_shipments_carrier_shipping_fee_non_negative",
                table: "shipments",
                sql: "carrier_shipping_fee_vnd >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_shipments_cod_amount_non_negative",
                table: "shipments",
                sql: "cod_amount_vnd >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_shipments_cod_collected_non_negative",
                table: "shipments",
                sql: "cod_collected_amount_vnd >= 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_shipments_return_fee_non_negative",
                table: "shipments",
                sql: "return_fee_vnd >= 0");

            migrationBuilder.CreateIndex(
                name: "ux_orders_payos_order_code",
                table: "orders",
                column: "payos_order_code",
                unique: true,
                filter: "payos_order_code IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_orders_paid_amount_vnd_non_negative",
                table: "orders",
                sql: "paid_amount_vnd >= 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_shipments_external_order_id",
                table: "shipments");

            migrationBuilder.DropIndex(
                name: "ix_shipments_nhanh_order_id",
                table: "shipments");

            migrationBuilder.DropIndex(
                name: "ux_shipments_order_id_active",
                table: "shipments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_shipments_carrier_cod_fee_non_negative",
                table: "shipments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_shipments_carrier_shipping_fee_non_negative",
                table: "shipments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_shipments_cod_amount_non_negative",
                table: "shipments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_shipments_cod_collected_non_negative",
                table: "shipments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_shipments_return_fee_non_negative",
                table: "shipments");

            migrationBuilder.DropIndex(
                name: "ux_orders_payos_order_code",
                table: "orders");

            migrationBuilder.DropCheckConstraint(
                name: "ck_orders_paid_amount_vnd_non_negative",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "bank_statement_reference",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_cod_fee_vnd",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_id",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_service_id",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_service_name",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_shipping_fee_vnd",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_status_code",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_status_label",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "carrier_updated_at_utc",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "cod_amount_vnd",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "cod_collected_amount_vnd",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "cod_collected_at_utc",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "cod_reconciliation_status",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "delivery_status",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "external_order_id",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "height_cm",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "idempotency_key",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "is_active",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "label_print_url",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "length_cm",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "nhanh_order_id",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "reconciled_at_utc",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "reconciliation_note",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "reconciliation_source",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "return_fee_vnd",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "settled_at_utc",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "weight_grams",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "width_cm",
                table: "shipments");

            migrationBuilder.DropColumn(
                name: "package_confirmed_at_utc",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "package_height_cm",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "package_length_cm",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "package_weight_grams",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "package_width_cm",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "paid_amount_vnd",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "payment_confirmed_at_utc",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "payment_transaction_reference",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "payos_checkout_url",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "payos_order_code",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "payos_payment_link_id",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "payos_qr_code",
                table: "orders");

            migrationBuilder.AlterColumn<string>(
                name: "payment_status",
                table: "orders",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(48)",
                oldMaxLength: 48);

            migrationBuilder.CreateIndex(
                name: "ix_shipments_order_id",
                table: "shipments",
                column: "order_id");
        }
    }
}
