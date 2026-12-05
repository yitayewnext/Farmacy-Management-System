using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DispenseInvoices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "DispenseId",
                schema: "billing",
                table: "Invoices",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_DispenseId",
                schema: "billing",
                table: "Invoices",
                column: "DispenseId",
                unique: true,
                filter: "[DispenseId] IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_Invoices_Dispenses_DispenseId",
                schema: "billing",
                table: "Invoices",
                column: "DispenseId",
                principalSchema: "dispensing",
                principalTable: "Dispenses",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Invoices_Dispenses_DispenseId",
                schema: "billing",
                table: "Invoices");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_DispenseId",
                schema: "billing",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "DispenseId",
                schema: "billing",
                table: "Invoices");
        }
    }
}
