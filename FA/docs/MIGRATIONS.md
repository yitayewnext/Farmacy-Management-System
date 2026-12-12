# Migrations and Database Lifecycle

## Prerequisites

```bash
dotnet tool install --global dotnet-ef --version 10.*
```

The infrastructure project contains `Microsoft.EntityFrameworkCore.Design` and
`DesignTimeDbContextFactory`, so **use it as both the project and the startup project**:

```bash
dotnet ef <command> \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure
```

The API startup project does not carry the design-time package; pointing EF at it fails.

The design-time factory reads `FFS_CONNECTION` (or the legacy `ADDISPHARMA_CONNECTION`) when set, otherwise it uses:

```
Server=(localdb)\MSSQLLocalDB;Database=FFS;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True
```

## Current migrations

| Migration | Contents |
| --- | --- |
| `20261127085917_InitialCreate` | Initial schema |
| `20261205124027_StockCounts` | Physical count sessions, quantities, and approvals |
| `20261205125606_DispenseInvoices` | Links dispensing records to invoices |
| `20261205130052_MedicinePackaging` | Base-unit pack and box conversion factors |
| `20261205131347_InvoiceDiscounts` | Invoice discount amounts and reasons |
| `20261211070312_PaymentRefunds` | Payment refunds |
| `20261211072308_InvoiceReturns` | Returned invoice lines |
| `20261211073334_BranchScopedOrdersAndDayCloses` | Branch ownership for purchase orders and day closes |
| `20261212031725_JobsAndNotifications` | Background job runs and alert history |

Snapshot: `src/FFS.Infrastructure/Migrations/FFSDbContextModelSnapshot.cs`.

## Local development

EF commands use the design-time factory, which does not read the API's appsettings files.
Set `FFS_CONNECTION` to the intended development database connection string before
running them. If unset, commands target LocalDB `FFS`.

Create or update the local database:

```bash
dotnet ef database update \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure
```

Reset to a clean, uninitialized database (development only — this deletes all data):

```bash
dotnet ef database drop --force \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure

dotnet ef database update \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure
```

After a reset, `GET /api/v1/auth/bootstrap/status` reports `isInitialized: false`. There is no
seed step; run the first-time bootstrap from the UI or the `.http` collection.

## Adding a migration

1. Change entity models/configurations.
2. Verify the application compiles.
3. Create the migration:

```bash
dotnet ef migrations add <DescriptiveName> \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure \
  --output-dir Migrations
```

4. Review the generated `Up`/`Down` carefully. EF can misread renames as drop+add; fix by hand
   before applying.
5. Apply locally and run the test suite and a manual smoke check.

Check that the model and snapshot agree:

```bash
dotnet ef migrations has-pending-model-changes \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure
```

Expected: `No changes have been made to the model since the last migration.`

## Production

- Never run `database update` against production as part of normal deployment without explicit
  authorization. This project treats the production database as **read-only** unless a session
  is authorized for a specific change.
- Generate an idempotent script and have it reviewed:

```bash
dotnet ef migrations script --idempotent \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure \
  --output artifacts/apply-migrations.sql
```

- Apply during a maintenance window with a verified backup, or let the DBA team apply it.
- Use a least-privilege SQL login in the application connection string; the app does not need
  `db_owner` at runtime.
- Rolling back a migration in production is a data operation, not just a schema operation.
  Prefer forward fixes.

## Test database

The integration tests run in two modes.

**SQLite (default).** No migrations and no SQL Server. `FFSApiFactory` opens one
in-memory SQLite connection and calls `EnsureCreated()`, then swaps the `DbContext` registration
to SQLite. Consequences:

- SQL Server-specific behavior (schemas, computed filters, `DateTimeOffset` ordering) and the
  migrations themselves are not covered in this mode.
- Avoid explicit SQL Server-only column types in configurations (for example
  `HasColumnType("nvarchar(max)")`), because SQLite DDL rejects them.
- The connection must stay open for the lifetime of the factory; closing it destroys the
  in-memory database.

**SQL Server.** Set `FFS_TEST_SQL_SERVER` to a connection string for a development instance, such as
LocalDB. The factory ignores the catalog in that string, creates a uniquely named `FFS_Test_` database,
applies every migration and drops the database when the fixture finishes. Run this mode before merging
a migration; CI runs both.

```bash
FFS_TEST_SQL_SERVER='Server=(localdb)\MSSQLLocalDB;Integrated Security=true;TrustServerCertificate=True' \
  dotnet test tests/FFS.Api.IntegrationTests
```

The Playwright tests also migrate a real SQL Server database, named in `FFS_E2E_SQL_SERVER`; its name
must start with `FFS_E2E_`. See `FU/README.md`.

## Conventions

- One migration per logical change, named for the domain change (`AddSupplierCatalog`,
  `PlatformSchemaAndControlledSchedule`).
- Never edit an applied migration; add a new one.
- Schema constants live in `FFS.Shared/Constants/DbSchemas.cs`.
- Decimal precision is set globally (`decimal(18,2)`) and overridden per property where needed.
- Concurrency tokens (`Version`) are configured in `OnModelCreating`, not per migration.

## Maintenance backups

Use [Backup-Workspace.ps1](../scripts/Backup-Workspace.ps1) with FFS_MAINTENANCE_CONNECTION set in the maintenance process environment. SQL Server interprets all file paths on its host. The backup command creates a unique backup file and verifies its checksum.

```powershell
./scripts/Backup-Workspace.ps1 -BackupDirectory 'D:\SqlBackups'
./scripts/Backup-Workspace.ps1 -BackupFile 'D:\SqlBackups\ffs-verified.bak' -RestoreTo FFS_Staging -DataFile 'D:\SqlData\FFS_Staging.mdf' -LogFile 'D:\SqlData\FFS_Staging.ldf'
```

Schedule the backup command with the maintenance host’s scheduler. Grant the job account only the database and filesystem access it needs. Restore into a fresh database and verify it before pointing an API instance at it. Coordinate backups of the upload directory with database backups to retain the corresponding files.
