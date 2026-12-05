using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class MedicinePackaging : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PacksPerBox",
                schema: "inventory",
                table: "Medicines",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "UnitsPerPack",
                schema: "inventory",
                table: "Medicines",
                type: "int",
                nullable: false,
                defaultValue: 1);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PacksPerBox",
                schema: "inventory",
                table: "Medicines");

            migrationBuilder.DropColumn(
                name: "UnitsPerPack",
                schema: "inventory",
                table: "Medicines");
        }
    }
}
