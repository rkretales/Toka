using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class Catering : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropPrimaryKey(
                name: "PK_bill_lines",
                table: "bill_lines");

            migrationBuilder.AddPrimaryKey(
                name: "pk_bill_lines",
                table: "bill_lines",
                columns: new[] { "bill_id", "position" });

            migrationBuilder.CreateTable(
                name: "catering_packages",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    price_per_guest = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    vat_category_code = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    min_guests = table.Column<int>(type: "integer", nullable: false),
                    dish_ids = table.Column<List<Guid>>(type: "uuid[]", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    is_archived = table.Column<bool>(type: "boolean", nullable: false),
                    description_en = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    description_ja = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    name_en = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    name_ja = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_catering_packages", x => x.id);
                    table.CheckConstraint("ck_catering_packages_price", "price_per_guest > 0");
                    table.ForeignKey(
                        name: "fk_catering_packages_vat_categories_vat_category_code",
                        column: x => x.vat_category_code,
                        principalTable: "vat_categories",
                        principalColumn: "code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "catering_events",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    reference = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    event_date = table.Column<DateOnly>(type: "date", nullable: false),
                    start_time = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    guests = table.Column<int>(type: "integer", nullable: false),
                    address = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    package_id = table.Column<Guid>(type: "uuid", nullable: true),
                    guest_name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    guest_email = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    guest_phone = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    message = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    guest_id = table.Column<Guid>(type: "uuid", nullable: true),
                    manage_token_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    protected_manage_token = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                    deposit_payment_id = table.Column<Guid>(type: "uuid", nullable: true),
                    balance_payment_id = table.Column<Guid>(type: "uuid", nullable: true),
                    deposit_paid = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    balance_paid = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    refunded = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    confirmed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    cancelled_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_catering_events", x => x.id);
                    table.CheckConstraint("ck_catering_events_guests", "guests > 0");
                    table.ForeignKey(
                        name: "fk_catering_events_catering_packages_package_id",
                        column: x => x.package_id,
                        principalTable: "catering_packages",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "quote_versions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    event_id = table.Column<Guid>(type: "uuid", nullable: false),
                    number = table.Column<int>(type: "integer", nullable: false),
                    guests = table.Column<int>(type: "integer", nullable: false),
                    note = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    gross = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    net = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    vat = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    sent_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_quote_versions", x => x.id);
                    table.ForeignKey(
                        name: "fk_quote_versions_catering_events_event_id",
                        column: x => x.event_id,
                        principalTable: "catering_events",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "quote_lines",
                columns: table => new
                {
                    position = table.Column<int>(type: "integer", nullable: false),
                    quote_version_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    item_id = table.Column<Guid>(type: "uuid", nullable: true),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    unit_gross = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    gross = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    net = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    vat = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    vat_rate_percent = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: false),
                    cost_snapshot = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_quote_lines", x => new { x.quote_version_id, x.position });
                    table.ForeignKey(
                        name: "fk_quote_lines_quote_versions_quote_version_id",
                        column: x => x.quote_version_id,
                        principalTable: "quote_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_catering_events_guest_id",
                table: "catering_events",
                column: "guest_id");

            migrationBuilder.CreateIndex(
                name: "ix_catering_events_manage_token_hash",
                table: "catering_events",
                column: "manage_token_hash");

            migrationBuilder.CreateIndex(
                name: "ix_catering_events_package_id",
                table: "catering_events",
                column: "package_id");

            migrationBuilder.CreateIndex(
                name: "ix_catering_events_reference",
                table: "catering_events",
                column: "reference",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_catering_events_status_event_date",
                table: "catering_events",
                columns: new[] { "status", "event_date" });

            migrationBuilder.CreateIndex(
                name: "ix_catering_packages_vat_category_code",
                table: "catering_packages",
                column: "vat_category_code");

            migrationBuilder.CreateIndex(
                name: "ix_quote_lines_item_id",
                table: "quote_lines",
                column: "item_id");

            migrationBuilder.CreateIndex(
                name: "ix_quote_versions_event_id_number",
                table: "quote_versions",
                columns: new[] { "event_id", "number" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "quote_lines");

            migrationBuilder.DropTable(
                name: "quote_versions");

            migrationBuilder.DropTable(
                name: "catering_events");

            migrationBuilder.DropTable(
                name: "catering_packages");

            migrationBuilder.DropPrimaryKey(
                name: "pk_bill_lines",
                table: "bill_lines");

            migrationBuilder.AddPrimaryKey(
                name: "PK_bill_lines",
                table: "bill_lines",
                columns: new[] { "bill_id", "position" });
        }
    }
}
