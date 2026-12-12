# FFS Module Mapping (microservices-ready)

The FFS backend is a **one-host modular monolith**: one solution, one API host (`:1645`), one
database, one `FFSDbContext`. Its nine modules are separated by folders, ports and database
schemas — not by processes.

This document is the module map: what each module owns, which schema it writes, which seam
isolates it from the rest, and what it would become if the backend were extracted into
standalone services. Only the **module-monorepo pattern** is inherited from XPay; every
module, table and service below is FFS pharmacy functionality. XPay runs four module hosts
today, FFS runs one.

> **Status: module split applied down to the database.** Identity and finance own their
> entity files, ports, adapters, EF configurations and schemas. The projects stay layer-first;
> only a future service extraction would change that. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Current shape (layer-first)

```
FFS.slnx
src/
├── FFS.Api/             one host (:1645): controllers, middleware, filters, auth wiring
├── FFS.Implementation/  services, ports, EF adapters, DTOs, validators, audit writer, numbering
├── FFS.Infrastructure/  entity models, FFSDbContext, configurations, migrations, storage
└── FFS.Shared/          API contracts, exceptions, security primitives, constants, money math
tests/
├── FFS.UnitTests
└── FFS.Api.IntegrationTests
```

Dependencies: `Api → Implementation → Infrastructure → Shared` (Api also references
Infrastructure for host wiring).

Modules are **vertical slices inside these layers**: every module has its own service(s),
DTOs, validators, ports, EF adapters, entity files and EF schema, grouped in
`Auth/`, `Core/`, `Billing/`, `Finance/`, … folders — one entity class per file under
`Infrastructure/Models/{Module}`, ports under `Implementation/Interfaces/{Module}`, adapters
under `Implementation/Services/{Module}`. The module boundary is expressed as folders,
interfaces and schemas rather than as projects.

## Bounded contexts (nine modules)

| Module | Responsibility | API surface | Application code | Schema | Future service |
| --- | --- | --- | --- | --- | --- |
| Auth | Identity and access: users/staff accounts, credentials, refresh tokens, 2FA recovery, registration requests, roles/permissions | `AuthController`, `PasswordResetController`, `StaffController`, `RolesController` | `AuthService`, `StaffService`, `RoleService` | `identity` | `identity-service` |
| Core | Branch master data, shifts, organization settings, preferences, notification reads, document sequences | `BranchesController`, `ShiftsController`, `SettingsController` | `BranchService`, `ShiftService`, `SettingsService` | `core` | `core-service` |
| Inventory | Medicine catalog, batches, stock adjustments, stock counts, reorder, KPIs | `InventoryController`, `StockCountsController` | `InventoryService`, `StockCountService` | `inventory` | `inventory-service` |
| Branches | Inter-branch stock transfers and requisitions | `BranchOperationsController` | `BranchOperationsService` | `branch` | `branch-service` (or inside `inventory-service`) |
| Procurement | Suppliers, catalog links, purchase orders, goods receipts, purchase returns | `ProcurementController` | `ProcurementService` | `procurement` | `procurement-service` |
| Dispensing | Doctors, patients, prescriptions, dispenses, returns, controlled register | `DispensingController` | `DispensingService` | `dispensing` | `dispensing-service` |
| Billing | Payers, policies, claims, invoices, walk-in returns, payments and refunds, customer accounts, chronic refills | `BillingController` | `BillingService` | `billing` | `billing-service` |
| Finance | Expenses, supplier payments, payables, day close | `FinanceController` | `FinanceService` | `finance` | `finance-service` |
| Platform | Audit trail, notifications, dashboard, reports, files, search, bulk import, backup and restore, background jobs | `AuditController`, `NotificationsController`, `DashboardController`, `ReportsController`, `FilesController`, `SearchController`, `ImportController`, `BackupController`, `JobsController` | One service per controller, plus the jobs in `Services/Jobs` | `audit`, `storage`, two tables in `core` | `platform-service` / reporting BFF |

Notes that matter for extraction:

- **Auth owns identity.** `Users`, `RefreshTokens`, `TwoFactorRecoveryCodes`,
  `RegistrationRequests` and `RolePermissionOverrides` belong to `identity`, together with
  the staff-account and role surfaces. No other module reads those tables directly.
- **Finance owns money out.** `Expense`, `SupplierPayment` and `DayClose` belong to
  `finance`. `DayClose` reads billing, dispensing and inventory figures through read models;
  that read stays in-process today and becomes a report/BFF call after a split.
- **Core keeps organization data**: branches, shifts, settings, preferences, notification
  reads and document sequences.
- **Platform spans schemas** (`audit` for `AuditEntries`/`LoginEvents`, `storage` for
  `Files`, and `Notifications`/`JobRuns` in `core`) and also has in-process ports (`INotificationPorts`, `IReportPorts`,
  `ISearchPorts`, `IWorkspaceBackupPorts`).
- Consequence: nine modules map to **nine services**. Identity is called by every module, so
  it is extracted last, not first.

## Data ownership

| Schema | Tables | Entity count | Owning module(s) |
| --- | --- | --- | --- |
| `identity` | users, refresh tokens, 2FA recovery codes, registration requests, role permission overrides | 5 | Auth |
| `core` | branches, shifts, settings, user preferences, notification reads, document sequences; notifications, job runs | 6 + 2 | Core; Platform owns the last two |
| `inventory` | medicines, batches, stock adjustments, stock counts, stock count lines | 5 | Inventory |
| `branch` | stock transfers, transfer lines, transfer allocations, requisitions, requisition lines | 5 | Branches |
| `procurement` | suppliers, supplier catalog, purchase orders, PO lines, goods receipts, receipt lines, purchase returns | 7 | Procurement |
| `dispensing` | doctors, patients, allergies, conditions, prescriptions, prescription lines, dispenses, dispense lines, controlled register, dispense returns | 10 | Dispensing |
| `billing` | payers, policies, claims, invoices, invoice lines, invoice returns, stock allocations, payments, payment allocations, customer accounts, chronic medications | 11 | Billing |
| `finance` | expenses, supplier payments, day closes | 3 | Finance |
| `audit` | audit entries, login events | 2 | Platform |
| `storage` | files | 1 | Platform |

Schema names are constants in `FFS.Shared/Constants/DbSchemas.cs`.

The identity and finance split is in place: `Infrastructure/Models/Auth/` (one file per
entity, e.g. `AppUser.cs`) with `Implementation/Interfaces/Auth/IAuthRepositories.cs`, and
`Infrastructure/Models/Finance/` with
`Implementation/Interfaces/Finance/IFinanceRepositories.cs`, plus the matching EF
configurations in `Infrastructure/DataContexts/Configurations/` and the adapters in
`Implementation/Services/{Auth,Finance}/`.
Migration `20261127085917_InitialCreate` creates the identity and finance tables in their
respective schemas.

Staff and role services still live in `Implementation/Services/Core` and are registered
against the Auth ports; moving those files is a folder change with no schema impact.

## One context, one transaction — unlike XPay

XPay gives each module its own `DbContext`, schema and migration history, and modules talk
over typed HTTP clients. FFS deliberately does the opposite: **one `FFSDbContext`, one
migration history, one unit of work**. That is what keeps these cross-module workflows atomic
today:

1. **Dispense → invoice → stock movement** (Dispensing + Billing + Inventory)
2. **Purchase-order receipt → batch creation → stock** (Procurement + Inventory)
3. **Stock transfer dispatch → allocations → stock** (Branches + Inventory)
4. **Supplier payment → expense/payable** (Finance)
5. **Day close** (Billing/Finance reading Dispensing and Inventory figures)

Any extraction that breaks these apart needs an outbox/saga first. Extraction should start
at the edges that are read-mostly (Platform, reporting), not at the chains above.

## Module-first projects (future, only if a service split is approved)

```
src/
├── Shared/FFS.Shared/                  # shared kernel (referenced by every module)
└── Modules/
    ├── Auth/          Auth.Api  Auth.Implementation  Auth.Infrastructure
    ├── Core/          Core.Api  Core.Implementation  Core.Infrastructure
    ├── Inventory/     ...
    ├── Branches/      ...
    ├── Procurement/   ...
    ├── Dispensing/    ...
    ├── Billing/       ...
    ├── Finance/       ...
    └── Platform/      ...
```

Two conversion levels:

| Level | What changes | Transaction impact |
| --- | --- | --- |
| **Module projects, one host** | Move each module's slice into `<Module>.Api/.Implementation/.Infrastructure`; keep one `Program.cs`, one `DbContext` | None — same unit of work |
| **Module hosts** | Add a `DbContext`, schema boundary and `Program.cs` per module; FU proxy routes per module | Cross-module chains become HTTP/events; outbox required |

## Seams already in place

These interfaces are why extraction is not a rewrite:

| Seam | Location | Becomes |
| --- | --- | --- |
| Module ports | `FFS.Implementation/Interfaces/{Module}/*` | Per-module service interface over HTTP |
| `IStaffLookup`, `ISupplierLookup`, `IBranchLookup` | `FFS.Implementation/Interfaces/Common/ILookups.cs` | The only cross-module reads today → typed HTTP clients |
| Platform ports | `FFS.Implementation/Interfaces/Platform/*` | Calls to `platform-service` |
| `AuditWriter` | `FFS.Implementation/Services/Common/AuditWriter.cs` | Outbox/event consumer |
| `DocumentNumberGenerator` | `FFS.Implementation/Services/Common/DocumentNumberGenerator.cs` | Core sequence service call, or per-module sequences |
| `IUnitOfWork` | `FFS.Implementation/Interfaces/IUnitOfWork.cs` | Module transaction boundary |
| Envelope + trace id | `FFS.Shared/Api` | Uniform boundary for any future HTTP hop |

## FFS vs XPay today

| Concern | FFS | XPay |
| --- | --- | --- |
| Organising unit | Layer projects, modules as folders | Module projects, three per module |
| Hosts | 1 (`:1645`) | 4 (`:7091`–`:7094`) |
| DbContext | 1 shared | 1 per module |
| Migration history | 1 | 1 per module, in the module's schema |
| Database | SQL Server | PostgreSQL |
| Cross-module reads | `ILookups` in-process | Typed HTTP clients |
| Cross-module writes | One unit of work | Sagas/outbox (planned) |

## Rules of the road

- A module never reads another module's tables. It uses a port or lookup.
- Controllers stay thin: one service call, wrapped in the envelope.
- A service depends on ports in `Implementation/Interfaces` and `IUnitOfWork` — never on
  `FFSDbContext` or EF Core; only the adapters in `Implementation/Services` touch the context.
- `FFS.Shared` stays a leaf: no EF, no ASP.NET, no project references.
- Financial and clinical records are never deleted; archival is soft where supported.
- One migration history: schema changes ship together, even across modules.
- The client keeps a single `/api/v1` base; if hosts are split, routing moves into the FU
  proxy, not into the client code.

## Build order, if extraction is ever approved

1. **Module projects, one host** — structure only, no runtime change.
2. **Platform** — audit, notifications, files, search (read-mostly edges).
3. **Reporting BFF** — read models over all schemas.
4. **Inventory + Procurement together** — the receipt chain must stay atomic.
5. **Dispensing + Billing together** — the dispense → invoice → stock chain must stay atomic.
6. **Finance** — after Billing, because day close reads billing figures.
7. **Core** — branches, shifts, settings.
8. **Auth/Identity last** — every module calls it for users, roles and permissions.
