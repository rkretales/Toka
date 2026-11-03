using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NpgsqlTypes;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class Bookings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterDatabase()
                .Annotation("Npgsql:PostgresExtension:btree_gist", ",,");

            migrationBuilder.CreateTable(
                name: "bookings",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    reference = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    area = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    party_size = table.Column<int>(type: "integer", nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    guest_name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    guest_email = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    guest_phone = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    occasion = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    allergies = table.Column<int>(type: "integer", nullable: false),
                    dietary_notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    seating_preference = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    notes = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    made_by_staff = table.Column<bool>(type: "boolean", nullable: false),
                    deposit_due = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    deposit_paid = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    deposit_lock_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    payment_due_by = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_bookings", x => x.id);
                    table.CheckConstraint("ck_bookings_party_size", "party_size BETWEEN 1 AND 12");
                });

            migrationBuilder.CreateTable(
                name: "closures",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    date = table.Column<DateOnly>(type: "date", nullable: false),
                    service = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    reason = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_closures", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "counter_seatings",
                columns: table => new
                {
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_counter_seatings", x => x.starts_at);
                });

            migrationBuilder.CreateTable(
                name: "resources",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    code = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    area = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    seats = table.Column<int>(type: "integer", nullable: false),
                    x = table.Column<int>(type: "integer", nullable: false),
                    y = table.Column<int>(type: "integer", nullable: false),
                    width = table.Column<int>(type: "integer", nullable: false),
                    height = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_resources", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "booking_assignments",
                columns: table => new
                {
                    booking_id = table.Column<Guid>(type: "uuid", nullable: false),
                    resource_id = table.Column<Guid>(type: "uuid", nullable: false),
                    occupied = table.Column<NpgsqlRange<DateTime>>(type: "tstzrange", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_booking_assignments", x => new { x.booking_id, x.resource_id });
                    table.ForeignKey(
                        name: "fk_booking_assignments_bookings_booking_id",
                        column: x => x.booking_id,
                        principalTable: "bookings",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_booking_assignments_resources_resource_id",
                        column: x => x.resource_id,
                        principalTable: "resources",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "resources",
                columns: new[] { "id", "area", "code", "height", "seats", "width", "x", "y" },
                values: new object[,]
                {
                    { new Guid("2e2e3154-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T1", 8, 2, 8, 6, 6 },
                    { new Guid("2e2e3254-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T2", 8, 2, 8, 6, 20 },
                    { new Guid("2e2e3354-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T3", 8, 2, 8, 6, 34 },
                    { new Guid("2e2e3454-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T4", 8, 2, 8, 6, 48 },
                    { new Guid("2e2e3554-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T5", 8, 4, 12, 24, 6 },
                    { new Guid("2e2e3654-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T6", 8, 4, 12, 24, 22 },
                    { new Guid("2e2e3754-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T7", 8, 4, 12, 40, 6 },
                    { new Guid("2e2e3854-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T8", 8, 4, 12, 40, 22 },
                    { new Guid("2e2e3954-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T9", 8, 6, 16, 24, 40 },
                    { new Guid("2e303154-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "DiningRoom", "T10", 8, 6, 16, 44, 40 },
                    { new Guid("2e656d55-2e2e-2e2e-2e2e-2e2e2e2e2e2e"), "TatamiRoom", "Ume", 24, 10, 32, 64, 4 },
                    { new Guid("7374614d-2e75-2e2e-2e2e-2e2e2e2e2e2e"), "TatamiRoom", "Matsu", 24, 10, 32, 64, 32 }
                });

            migrationBuilder.CreateIndex(
                name: "ix_booking_assignments_resource_id",
                table: "booking_assignments",
                column: "resource_id");

            migrationBuilder.CreateIndex(
                name: "ix_bookings_area_starts_at",
                table: "bookings",
                columns: new[] { "area", "starts_at" });

            migrationBuilder.CreateIndex(
                name: "ix_bookings_reference",
                table: "bookings",
                column: "reference",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_closures_date_service",
                table: "closures",
                columns: new[] { "date", "service" },
                unique: true)
                .Annotation("Npgsql:NullsDistinct", false);

            migrationBuilder.CreateIndex(
                name: "ix_resources_code",
                table: "resources",
                column: "code",
                unique: true);

            // ADR 0002: the database refuses two overlapping assignments of one Table or Tatami Room.
            migrationBuilder.Sql("""
                ALTER TABLE booking_assignments
                ADD CONSTRAINT ex_booking_assignments_no_overlap
                EXCLUDE USING gist (resource_id WITH =, occupied WITH &&);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("ALTER TABLE booking_assignments DROP CONSTRAINT IF EXISTS ex_booking_assignments_no_overlap;");

            migrationBuilder.DropTable(
                name: "booking_assignments");

            migrationBuilder.DropTable(
                name: "closures");

            migrationBuilder.DropTable(
                name: "counter_seatings");

            migrationBuilder.DropTable(
                name: "bookings");

            migrationBuilder.DropTable(
                name: "resources");

            migrationBuilder.AlterDatabase()
                .OldAnnotation("Npgsql:PostgresExtension:btree_gist", ",,");
        }
    }
}
