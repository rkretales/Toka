using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class PerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_orders_payment_due_by",
                table: "orders",
                column: "payment_due_by",
                filter: "status = 'PendingPayment'");

            migrationBuilder.CreateIndex(
                name: "ix_bookings_payment_due_by",
                table: "bookings",
                column: "payment_due_by",
                filter: "status = 'PendingPayment'");

            migrationBuilder.CreateIndex(
                name: "ix_bookings_starts_at",
                table: "bookings",
                column: "starts_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_orders_payment_due_by",
                table: "orders");

            migrationBuilder.DropIndex(
                name: "ix_bookings_payment_due_by",
                table: "bookings");

            migrationBuilder.DropIndex(
                name: "ix_bookings_starts_at",
                table: "bookings");
        }
    }
}
