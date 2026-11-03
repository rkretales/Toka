using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class Delivery : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "latitude",
                table: "restaurant_settings",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<double>(
                name: "longitude",
                table: "restaurant_settings",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.CreateTable(
                name: "postcodes",
                columns: table => new
                {
                    code = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    latitude = table.Column<double>(type: "double precision", nullable: false),
                    longitude = table.Column<double>(type: "double precision", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_postcodes", x => x.code);
                });

            migrationBuilder.InsertData(
                table: "postcodes",
                columns: new[] { "code", "latitude", "longitude" },
                values: new object[,]
                {
                    { "1001", 52.004497000000001, 5.0 },
                    { "1002", 52.013489999999997, 5.0 },
                    { "1003", 52.022483000000001, 5.0 },
                    { "1004", 52.031475999999998, 5.0 },
                    { "1005", 52.040469000000002, 5.0 },
                    { "1006", 52.049463000000003, 5.0 },
                    { "1007", 52.058456, 5.0 },
                    { "1008", 52.067449000000003, 5.0 },
                    { "1009", 52.076442, 5.0 },
                    { "1010", 52.094428999999998, 5.0 }
                });

            migrationBuilder.UpdateData(
                table: "restaurant_settings",
                keyColumn: "id",
                keyValue: 1,
                columns: new[] { "latitude", "longitude" },
                values: new object[] { 52.0, 5.0 });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "postcodes");

            migrationBuilder.DropColumn(
                name: "latitude",
                table: "restaurant_settings");

            migrationBuilder.DropColumn(
                name: "longitude",
                table: "restaurant_settings");
        }
    }
}
