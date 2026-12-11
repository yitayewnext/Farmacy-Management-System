using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PaymentRefunds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "RefundOfPaymentId",
                schema: "billing",
                table: "Payments",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RefundReason",
                schema: "billing",
                table: "Payments",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RefundedAt",
                schema: "billing",
                table: "Payments",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Payments_RefundOfPaymentId",
                schema: "billing",
                table: "Payments",
                column: "RefundOfPaymentId",
                unique: true,
                filter: "[RefundOfPaymentId] IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_Payments_RefundOfPaymentId",
                schema: "billing",
                table: "Payments",
                column: "RefundOfPaymentId",
                principalSchema: "billing",
                principalTable: "Payments",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Payments_Payments_RefundOfPaymentId",
                schema: "billing",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Payments_RefundOfPaymentId",
                schema: "billing",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "RefundOfPaymentId",
                schema: "billing",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "RefundReason",
                schema: "billing",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "RefundedAt",
                schema: "billing",
                table: "Payments");
        }
    }
}
