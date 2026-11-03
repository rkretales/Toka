using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class SetMenus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "set_menus",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    gross_price_per_guest = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    vat_category_code = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    is_archived = table.Column<bool>(type: "boolean", nullable: false),
                    description_en = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    description_ja = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    name_en = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    name_ja = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_set_menus", x => x.id);
                    table.CheckConstraint("ck_set_menus_gross_price", "gross_price_per_guest > 0");
                    table.ForeignKey(
                        name: "fk_set_menus_vat_categories_vat_category_code",
                        column: x => x.vat_category_code,
                        principalTable: "vat_categories",
                        principalColumn: "code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "set_menu_courses",
                columns: table => new
                {
                    position = table.Column<int>(type: "integer", nullable: false),
                    set_menu_id = table.Column<Guid>(type: "uuid", nullable: false),
                    dish_id = table.Column<Guid>(type: "uuid", nullable: false),
                    course_name_en = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    course_name_ja = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_set_menu_courses", x => new { x.set_menu_id, x.position });
                    table.ForeignKey(
                        name: "fk_set_menu_courses_dishes_dish_id",
                        column: x => x.dish_id,
                        principalTable: "dishes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_set_menu_courses_set_menus_set_menu_id",
                        column: x => x.set_menu_id,
                        principalTable: "set_menus",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_set_menu_courses_dish_id",
                table: "set_menu_courses",
                column: "dish_id");

            migrationBuilder.CreateIndex(
                name: "ix_set_menus_vat_category_code",
                table: "set_menus",
                column: "vat_category_code");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "set_menu_courses");

            migrationBuilder.DropTable(
                name: "set_menus");
        }
    }
}
