using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class InvoiceDiscounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "Discount",
                schema: "billing",
                table: "Invoices",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "DiscountReason",
                schema: "billing",
                table: "Invoices",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Discount",
                schema: "billing",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "DiscountReason",
                schema: "billing",
                table: "Invoices");
        }
    }
}
