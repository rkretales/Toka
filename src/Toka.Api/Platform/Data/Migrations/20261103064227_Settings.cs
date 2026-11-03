using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class Settings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "restaurant_settings",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    currency = table.Column<string>(type: "character(3)", fixedLength: true, maxLength: 3, nullable: false),
                    time_zone = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_restaurant_settings", x => x.id);
                    table.CheckConstraint("ck_restaurant_settings_singleton", "id = 1");
                });

            migrationBuilder.CreateTable(
                name: "vat_categories",
                columns: table => new
                {
                    code = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    name = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    rate_percent = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_vat_categories", x => x.code);
                    table.CheckConstraint("ck_vat_categories_rate", "rate_percent >= 0 AND rate_percent <= 100");
                });

            migrationBuilder.InsertData(
                table: "restaurant_settings",
                columns: new[] { "id", "currency", "name", "time_zone" },
                values: new object[] { 1, "EUR", "Tōka", "Europe/Amsterdam" });

            migrationBuilder.InsertData(
                table: "vat_categories",
                columns: new[] { "code", "name", "rate_percent" },
                values: new object[,]
                {
                    { "alcohol", "Alcohol", 21m },
                    { "delivery-fee", "Delivery fee", 9m },
                    { "food", "Food", 9m },
                    { "soft-drink", "Non-alcoholic drink", 9m }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "restaurant_settings");

            migrationBuilder.DropTable(
                name: "vat_categories");
        }
    }
}
