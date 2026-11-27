using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PlatformSchemaAndControlledSchedule : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ControlledSchedule",
                schema: "inventory",
                table: "Medicines",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ControlledSchedule",
                schema: "inventory",
                table: "Medicines");
        }
    }
}
