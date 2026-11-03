using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Toka.Api.Platform.Data.Migrations
{
    /// <inheritdoc />
    public partial class Recipes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "drink_target_percent",
                table: "restaurant_settings",
                type: "numeric(5,2)",
                precision: 5,
                scale: 2,
                nullable: false,
                defaultValue: 25m);

            migrationBuilder.AddColumn<decimal>(
                name: "food_target_percent",
                table: "restaurant_settings",
                type: "numeric(5,2)",
                precision: 5,
                scale: 2,
                nullable: false,
                defaultValue: 30m);

            migrationBuilder.AddColumn<decimal>(
                name: "target_food_cost_percent",
                table: "dishes",
                type: "numeric(5,2)",
                precision: 5,
                scale: 2,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "dish_recipes",
                columns: table => new
                {
                    dish_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_dish_recipes", x => x.dish_id);
                    table.ForeignKey(
                        name: "fk_dish_recipes_dishes_dish_id",
                        column: x => x.dish_id,
                        principalTable: "dishes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "prep_recipes",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    output_quantity = table.Column<decimal>(type: "numeric(12,4)", precision: 12, scale: 4, nullable: false),
                    output_unit = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_prep_recipes", x => x.id);
                    table.CheckConstraint("ck_prep_recipes_output", "output_quantity > 0");
                });

            migrationBuilder.CreateTable(
                name: "dish_recipe_lines",
                columns: table => new
                {
                    position = table.Column<int>(type: "integer", nullable: false),
                    dish_id = table.Column<Guid>(type: "uuid", nullable: false),
                    ingredient_id = table.Column<Guid>(type: "uuid", nullable: true),
                    prep_recipe_id = table.Column<Guid>(type: "uuid", nullable: true),
                    quantity = table.Column<decimal>(type: "numeric(12,4)", precision: 12, scale: 4, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_dish_recipe_lines", x => new { x.dish_id, x.position });
                    table.CheckConstraint("ck_dish_recipe_lines_one_source", "(ingredient_id IS NULL) <> (prep_recipe_id IS NULL)");
                    table.ForeignKey(
                        name: "fk_dish_recipe_lines_dish_recipes_dish_id",
                        column: x => x.dish_id,
                        principalTable: "dish_recipes",
                        principalColumn: "dish_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_dish_recipe_lines_ingredients_ingredient_id",
                        column: x => x.ingredient_id,
                        principalTable: "ingredients",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_dish_recipe_lines_prep_recipes_prep_recipe_id",
                        column: x => x.prep_recipe_id,
                        principalTable: "prep_recipes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "prep_recipe_lines",
                columns: table => new
                {
                    position = table.Column<int>(type: "integer", nullable: false),
                    owner_prep_recipe_id = table.Column<Guid>(type: "uuid", nullable: false),
                    ingredient_id = table.Column<Guid>(type: "uuid", nullable: true),
                    prep_recipe_id = table.Column<Guid>(type: "uuid", nullable: true),
                    quantity = table.Column<decimal>(type: "numeric(12,4)", precision: 12, scale: 4, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_prep_recipe_lines", x => new { x.owner_prep_recipe_id, x.position });
                    table.CheckConstraint("ck_prep_recipe_lines_one_source", "ingredient_id IS NOT NULL AND prep_recipe_id IS NULL");
                    table.ForeignKey(
                        name: "fk_prep_recipe_lines_ingredients_ingredient_id",
                        column: x => x.ingredient_id,
                        principalTable: "ingredients",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_prep_recipe_lines_prep_recipes_owner_prep_recipe_id",
                        column: x => x.owner_prep_recipe_id,
                        principalTable: "prep_recipes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.UpdateData(
                table: "restaurant_settings",
                keyColumn: "id",
                keyValue: 1,
                columns: new[] { "drink_target_percent", "food_target_percent" },
                values: new object[] { 25m, 30m });

            migrationBuilder.CreateIndex(
                name: "ix_dish_recipe_lines_ingredient_id",
                table: "dish_recipe_lines",
                column: "ingredient_id");

            migrationBuilder.CreateIndex(
                name: "ix_dish_recipe_lines_prep_recipe_id",
                table: "dish_recipe_lines",
                column: "prep_recipe_id");

            migrationBuilder.CreateIndex(
                name: "ix_prep_recipe_lines_ingredient_id",
                table: "prep_recipe_lines",
                column: "ingredient_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "dish_recipe_lines");

            migrationBuilder.DropTable(
                name: "prep_recipe_lines");

            migrationBuilder.DropTable(
                name: "dish_recipes");

            migrationBuilder.DropTable(
                name: "prep_recipes");

            migrationBuilder.DropColumn(
                name: "drink_target_percent",
                table: "restaurant_settings");

            migrationBuilder.DropColumn(
                name: "food_target_percent",
                table: "restaurant_settings");

            migrationBuilder.DropColumn(
                name: "target_food_cost_percent",
                table: "dishes");
        }
    }
}
