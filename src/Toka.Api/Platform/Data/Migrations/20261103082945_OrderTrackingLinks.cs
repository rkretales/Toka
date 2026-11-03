using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class OrderTrackingLinks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "protected_tracking_token",
                table: "orders",
                type: "character varying(512)",
                maxLength: 512,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "protected_tracking_token",
                table: "orders");
        }
    }
}
