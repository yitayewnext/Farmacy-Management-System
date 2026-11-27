using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FFS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SplitIdentityAndFinanceSchemas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "finance");

            migrationBuilder.EnsureSchema(
                name: "identity");

            migrationBuilder.RenameTable(
                name: "Users",
                schema: "core",
                newName: "Users",
                newSchema: "identity");

            migrationBuilder.RenameTable(
                name: "TwoFactorRecoveryCodes",
                schema: "core",
                newName: "TwoFactorRecoveryCodes",
                newSchema: "identity");

            migrationBuilder.RenameTable(
                name: "SupplierPayments",
                schema: "billing",
                newName: "SupplierPayments",
                newSchema: "finance");

            migrationBuilder.RenameTable(
                name: "RolePermissionOverrides",
                schema: "core",
                newName: "RolePermissionOverrides",
                newSchema: "identity");

            migrationBuilder.RenameTable(
                name: "RegistrationRequests",
                schema: "core",
                newName: "RegistrationRequests",
                newSchema: "identity");

            migrationBuilder.RenameTable(
                name: "RefreshTokens",
                schema: "core",
                newName: "RefreshTokens",
                newSchema: "identity");

            migrationBuilder.RenameTable(
                name: "Expenses",
                schema: "billing",
                newName: "Expenses",
                newSchema: "finance");

            migrationBuilder.RenameTable(
                name: "DayCloses",
                schema: "billing",
                newName: "DayCloses",
                newSchema: "finance");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameTable(
                name: "Users",
                schema: "identity",
                newName: "Users",
                newSchema: "core");

            migrationBuilder.RenameTable(
                name: "TwoFactorRecoveryCodes",
                schema: "identity",
                newName: "TwoFactorRecoveryCodes",
                newSchema: "core");

            migrationBuilder.RenameTable(
                name: "SupplierPayments",
                schema: "finance",
                newName: "SupplierPayments",
                newSchema: "billing");

            migrationBuilder.RenameTable(
                name: "RolePermissionOverrides",
                schema: "identity",
                newName: "RolePermissionOverrides",
                newSchema: "core");

            migrationBuilder.RenameTable(
                name: "RegistrationRequests",
                schema: "identity",
                newName: "RegistrationRequests",
                newSchema: "core");

            migrationBuilder.RenameTable(
                name: "RefreshTokens",
                schema: "identity",
                newName: "RefreshTokens",
                newSchema: "core");

            migrationBuilder.RenameTable(
                name: "Expenses",
                schema: "finance",
                newName: "Expenses",
                newSchema: "billing");

            migrationBuilder.RenameTable(
                name: "DayCloses",
                schema: "finance",
                newName: "DayCloses",
                newSchema: "billing");
        }
    }
}
