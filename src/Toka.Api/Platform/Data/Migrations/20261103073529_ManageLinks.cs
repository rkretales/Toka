using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class ManageLinks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "protected_manage_token",
                table: "bookings",
                type: "text",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "protected_manage_token",
                table: "bookings");
        }
    }
}
