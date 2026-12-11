using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class BranchScopedOrdersAndDayCloses : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_DayCloses_BusinessDate",
                schema: "finance",
                table: "DayCloses");

            migrationBuilder.AddColumn<int>(
                name: "OnTimeDeliveries",
                schema: "procurement",
                table: "Suppliers",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "OrderDeliveries",
                schema: "procurement",
                table: "Suppliers",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<Guid>(
                name: "BranchId",
                schema: "procurement",
                table: "PurchaseOrders",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.AddColumn<Guid>(
                name: "BranchId",
                schema: "finance",
                table: "DayCloses",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            // Backfill before the foreign keys exist. Existing orders take the branch that received them,
            // otherwise the head-office warehouse; existing day closes (previously organisation-wide)
            // move to the warehouse. Supplier credit and on-time figures are rebuilt from the ledger.
            migrationBuilder.Sql(@"
DECLARE @default uniqueidentifier = (
    SELECT TOP 1 Id FROM core.Branches
    ORDER BY CASE WHEN Kind = 'warehouse' THEN 0 ELSE 1 END, CreatedAt);

UPDATE po SET BranchId = COALESCE(
    (SELECT TOP 1 gr.BranchId FROM procurement.GoodsReceipts gr
     WHERE gr.PurchaseOrderId = po.Id ORDER BY gr.ReceivedAt),
    @default)
FROM procurement.PurchaseOrders po;

UPDATE finance.DayCloses SET BranchId = @default;

UPDATE s SET CreditUsed = CASE WHEN x.Owed > 0 THEN x.Owed ELSE 0 END
FROM procurement.Suppliers s
CROSS APPLY (SELECT
      ISNULL((SELECT SUM(l.Quantity * l.UnitCost)
              FROM procurement.GoodsReceiptLines l
              JOIN procurement.GoodsReceipts r ON r.Id = l.GoodsReceiptId
              WHERE r.SupplierId = s.Id), 0)
    - ISNULL((SELECT SUM(p.Amount) FROM finance.SupplierPayments p WHERE p.SupplierId = s.Id), 0)
    - ISNULL((SELECT SUM(pr.Quantity * pr.UnitValue) FROM procurement.PurchaseReturns pr
              WHERE pr.SupplierId = s.Id AND pr.Status = 'credited'), 0) AS Owed) x;

UPDATE s SET
    OrderDeliveries = d.Total,
    OnTimeDeliveries = d.OnTime,
    OnTimeRate = CASE WHEN d.Total > 0 THEN ROUND(d.OnTime * 100.0 / d.Total, 2) ELSE s.OnTimeRate END
FROM procurement.Suppliers s
CROSS APPLY (SELECT
      COUNT(*) AS Total,
      ISNULL(SUM(CASE WHEN CAST(r.ReceivedAt AS date) <= po.ExpectedAt THEN 1 ELSE 0 END), 0) AS OnTime
    FROM procurement.GoodsReceipts r
    JOIN procurement.PurchaseOrders po ON po.Id = r.PurchaseOrderId
    WHERE r.SupplierId = s.Id) d;
");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseOrders_BranchId_Status",
                schema: "procurement",
                table: "PurchaseOrders",
                columns: new[] { "BranchId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_DayCloses_BranchId_BusinessDate",
                schema: "finance",
                table: "DayCloses",
                columns: new[] { "BranchId", "BusinessDate" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_DayCloses_Branches_BranchId",
                schema: "finance",
                table: "DayCloses",
                column: "BranchId",
                principalSchema: "core",
                principalTable: "Branches",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseOrders_Branches_BranchId",
                schema: "procurement",
                table: "PurchaseOrders",
                column: "BranchId",
                principalSchema: "core",
                principalTable: "Branches",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_DayCloses_Branches_BranchId",
                schema: "finance",
                table: "DayCloses");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseOrders_Branches_BranchId",
                schema: "procurement",
                table: "PurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseOrders_BranchId_Status",
                schema: "procurement",
                table: "PurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_DayCloses_BranchId_BusinessDate",
                schema: "finance",
                table: "DayCloses");

            migrationBuilder.DropColumn(
                name: "OnTimeDeliveries",
                schema: "procurement",
                table: "Suppliers");

            migrationBuilder.DropColumn(
                name: "OrderDeliveries",
                schema: "procurement",
                table: "Suppliers");

            migrationBuilder.DropColumn(
                name: "BranchId",
                schema: "procurement",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "BranchId",
                schema: "finance",
                table: "DayCloses");

            migrationBuilder.CreateIndex(
                name: "IX_DayCloses_BusinessDate",
                schema: "finance",
                table: "DayCloses",
                column: "BusinessDate",
                unique: true);
        }
    }
}
