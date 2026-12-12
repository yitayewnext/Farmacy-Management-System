# Architecture

## Goals

- One deployable API for the pharmacy admin domain, organised **by module first** and by
  clean layers inside each module.
- Module boundaries that are real — ports, schema ownership, no table sharing — so a module
  could be extracted into a service without a rewrite.
- Predictable request handling: validation, envelope, trace id, curated errors, audit.
- Safe multi-branch behavior for a single pharmacy organization.
- A four-project graph (`Api → Implementation → Infrastructure → Shared`) where services
  depend on port interfaces, entity models carry their invariants, and only EF adapters touch
  `FFSDbContext`.
- Zero hidden magic: no MediatR, AutoMapper or generic repositories.
- A database that starts empty and is initialized by an explicit bootstrap step, not seed data.

## Organisation: modules first

The primary unit is the **module**; the secondary unit is the **layer** inside a module. The
backend ships nine modules (Auth, Core, Inventory, Branches, Procurement, Dispensing, Billing,
Finance, Platform). Today the layers are physical projects and the modules are folders inside
them; the boundary between modules is enforced by the ports in
`FFS.Implementation/Interfaces/{Module}` and by database schemas.

```
FFS.slnx
src/
  FFS.Api            one host (:1645): controllers, middleware, filters, OpenAPI, auth wiring
  FFS.Implementation services, persistence ports, EF adapters, DTOs, validators
  FFS.Infrastructure EF Core context, configurations, entity models, migrations, storage
  FFS.Shared         API contracts, exceptions, security, constants, money math
tests/
  FFS.UnitTests
  FFS.Api.IntegrationTests
```

Every module occupies one slice in each layer:

| Layer | Per-module slice |
| --- | --- |
| Api | `Controllers/V1/<Module>/<Name>Controller.cs`, `Extensions/`, `Filters/`, `Middleware/`, `OpenApi/`, `Authorization/`, `Services/` |
| Implementation | `DTOs/<Module>/`, `Interfaces/<Module>/` (ports and read models), `Services/<Module>/` (application service and EF adapters), `Validators/<Module>/` |
| Infrastructure | `Models/<Module>/<Entity>.cs` (one class per file), `DataContexts/` (context, interceptors, `Configurations/`), `Enums/`, `Migrations/`, `Storage/` |

Controller and service folders use the module's domain name — the Auth module's controllers
live in `Controllers/V1/Identity/`, its ports in `Implementation/Interfaces/Auth/` and its
adapters in `Implementation/Services/Auth/`.

**Auth** and **Finance** are full modules, not slices of Core or Billing: Auth owns the
identity tables (`Users`, `RefreshTokens`, `TwoFactorRecoveryCodes`, `RegistrationRequests`,
`RolePermissionOverrides`) and the staff-account and role surfaces; Finance owns `Expense`,
`SupplierPayment` and `DayClose`. Both write their own schema (`identity`, `finance`).

The full module map — ownership, schemas, seams and the future-service mapping — is in
[MODULE-MAPPING.md](MODULE-MAPPING.md).

## Module map

| Module | Owns | Main service(s) | Schema |
| --- | --- | --- | --- |
| Auth | Identity and access: users/staff accounts, credentials, tokens, 2FA, roles/permissions | `AuthService`, `StaffService`, `RoleService`; password reset and activation in `FFS.Api/Services` | `identity` |
| Core | Branch master data, shifts, settings, preferences, sequences | `BranchService`, `ShiftService`, `SettingsService` | `core` |
| Inventory | Medicine catalog, batches, adjustments, stock counts, reorder, KPIs | `InventoryService`, `StockCountService` | `inventory` |
| Branches | Inter-branch transfers and requisitions | `BranchOperationsService` | `branch` |
| Procurement | Suppliers, catalog links, purchase orders, goods receipts, returns | `ProcurementService` | `procurement` |
| Dispensing | Doctors, patients, prescriptions, dispenses, returns, controlled register | `DispensingService` | `dispensing` |
| Billing | Payers, policies, claims, invoices, payments, refunds, walk-in returns, accounts, chronic refills | `BillingService` | `billing` |
| Finance | Expenses, supplier payments, payables, day close | `FinanceService` | `finance` |
| Platform | Audit trail, notifications, dashboard, reports, files, search, bulk import, backup/restore, background jobs | `AuditService`, `NotificationService`, `DashboardService`, `ReportService`, `FileService`, `SearchService`, `ImportService`, `BackupService`, `JobService` | `audit`, `storage`; alerts and job runs in `core` |

Controllers mirror these modules and are versioned by URL (`api/v1/...`), not by header.

## Inside a module

```
Controller → IService → port (I…Repository / I…Query / I…Lookup) in Implementation/Interfaces
                                  ↑
                   EF adapter in Implementation/Services
```

- Controllers do no business work. They call one service method and wrap the result in
  `ApiResponse<T>` through `ApiControllerBase`.
- Services orchestrate; they depend on the ports declared in `Implementation/Interfaces` and on
  `IUnitOfWork`, never on `FFSDbContext`.
- A service is the transaction boundary; it calls `IUnitOfWork.SaveChangesAsync` once at the
  end of a command.
- Business invariants and state transitions live on the aggregates themselves
  (`Invoice.Void`, `Claim.Approve`, `Prescription.ApplyDispense`, `StaffShift.Close`,
  `PurchaseOrder.RecordReceipt`, …). Services translate requests, authorize, and persist.
- Cross-module reads go through `IStaffLookup`, `ISupplierLookup` and `IBranchLookup` — a
  module never queries another module's tables for display data.
- EF adapters (in `Implementation/Services/{Module}`) own all EF details: filters, includes,
  ordering, tracking. They are the only code that constructs queries against `FFSDbContext`.

## Layers and dependency rules

```
FFS.Api ──► FFS.Implementation ──► FFS.Infrastructure ──► FFS.Shared
```

| Project | Contains | May depend on |
| --- | --- | --- |
| `FFS.Api` | Controllers, middleware, filters, auth/CORS/OpenAPI wiring, current-user adapter | Implementation, Infrastructure, Shared |
| `FFS.Implementation` | Application services, persistence ports, EF adapters, DTOs, FluentValidation validators, document numbering, audit writer | Infrastructure, Shared |
| `FFS.Infrastructure` | Entity models, `FFSDbContext`, EF configurations, interceptors, migrations, file storage | Shared |
| `FFS.Shared` | API contracts, exception hierarchy, security primitives, constants, money math, clock/file abstractions | — |

Rules:

- A module never reads another module's tables; it uses that module's port or a lookup.
- `FFSDbContext` is configured in Infrastructure and consumed only by the EF adapters in
  `Implementation/Services`; application services never reference it.
- Shared is a leaf: no EF, no ASP.NET, no project references.
- One migration history: schema changes for all modules ship together.

## Entity models

Modules have their own entity models under `Infrastructure/Models/{Module}/`, one class per
file (`Invoice.cs`, `PurchaseOrderLine.cs`, …):

| Module | Entities | Notable aggregates |
| --- | --- | --- |
| Auth | 5 | `AppUser`, `RefreshToken`, `TwoFactorRecoveryCode`, `RegistrationRequest`, `RolePermissionOverride` |
| Core | 6 | `Branch`, `StaffShift`, `OrganizationSettings`, `UserPreference`, `DocumentSequence` |
| Inventory | 5 | `Medicine`, `Batch`, `StockAdjustment`, `StockCount` (+ lines) |
| Branches | 5 | `StockTransfer` (+ lines/allocations), `Requisition` (+ lines) |
| Procurement | 7 | `Supplier`, `PurchaseOrder`, `GoodsReceipt`, `PurchaseReturn` |
| Dispensing | 10 | `Prescription`, `Dispense`, `DispenseReturn`, `ControlledEntry` |
| Billing | 11 | `Policy`, `Claim`, `Invoice`, `InvoiceReturn`, `Payment`, `CustomerAccount`, `ChronicMedication` |
| Finance | 3 | `Expense`, `SupplierPayment`, `DayClose` |
| Platform | 5 | `AuditEntry`, `LoginEvent`, `StoredFile`, `Notification`, `JobRun` |

- Aggregates own their invariants and throw `DomainRuleException`,
  `DomainValidationException` or `DomainConflictException`
  (`FFS.Shared/Exceptions/DomainExceptions.cs`). These derive from the Shared `AppException`
  types, so the middleware pipeline maps them to the same HTTP statuses and envelope without
  special cases.
- Ports are grouped per module in `Implementation/Interfaces/{Module}`. Each port exposes
  intent-specific methods rather than a generic CRUD surface.
- Read models used by KPI/report queries are plain records declared beside their ports
  (`BillingKpiInputs`, `ProcurementKpiInputs`, `DayCloseInputs`, `DispensingKpiInputs`,
  `MonthlyReceiptRow`, …).
- Cross-context lookups (`IStaffLookup`, `ISupplierLookup`, `IBranchLookup`) are declared in
  `Implementation/Interfaces/Common/ILookups.cs` and implemented in
  `Implementation/Services/Common/Lookups.cs`, so display names resolve without leaking
  another module's entity into a service.

## Data layer

- Single `FFSDbContext`; one schema per module: `identity`, `core`, `inventory`, `branch`,
  `procurement`, `dispensing`, `billing`, `finance`, `audit`, `storage`. Platform uses
  `audit` and `storage`, and keeps `Notifications` and `JobRuns` in `core`.
- Identity and finance own their tables: `Infrastructure/Models/Auth` +
  `Infrastructure/Models/Finance`, matching ports in `Implementation/Interfaces/Auth` and
  `Implementation/Interfaces/Finance`, configurations in
  `Infrastructure/DataContexts/Configurations/{Auth,Finance}Configurations.cs`, and adapters in
  `Implementation/Services/{Auth,Finance}`. The first migration, `InitialCreate`, creates their
  tables in the `identity` and `finance` schemas.
  See [MODULE-MAPPING.md](MODULE-MAPPING.md).
- Entity classes live one-per-file in `Infrastructure/Models/{Module}`; EF configuration lives
  in `Infrastructure/DataContexts/Configurations/*` and is applied by assembly scan.
- Persistence adapters (repositories and read-model queries) live in
  `Implementation/Services/{Module}` and are registered in `AddFFSApplication()`. They are the
  only code that touches `FFSDbContext`.
- Decimals default to `decimal(18,2)`; rates/copays use `decimal(5,2)`.
- `EntityBase` provides a client-generated `Guid Id`.
- `AuditableEntity` adds `CreatedAt`, `CreatedByUserId`, `UpdatedAt`, `UpdatedByUserId`
  and a `long Version`.
- `AuditFieldsInterceptor` stamps audit fields and increments `Version` on add/update.
- `Version` is configured as an EF concurrency token for every entity that implements
  `IVersioned`, so concurrent edits surface as `409 Conflict` instead of silent overwrites.
- Branch scoping is enforced in the services (`ServiceHelpers.BranchFilter`/`ResolveBranch`). There is
  no SQL Server row-level security, so anything that queries the database directly sees every branch.
- Archival is soft where supported (`IsArchived` on catalog/branch entities). Financial and
  clinical records are never deleted.
- One context means cross-module writes share a transaction (dispense → invoice → stock,
  receipt → batch, supplier payment → expense). Splitting modules into hosts would require
  an outbox for these; see [MODULE-MAPPING.md](MODULE-MAPPING.md).

### Known EF pitfall

When a parent is already tracked, adding a child with a client-generated `Guid` to its
collection can be discovered as `Modified` instead of `Added` (because the Guid is non-default).
This produces an `UPDATE` that affects zero rows and a false `DbUpdateConcurrencyException`.
Services therefore add new children explicitly through the ports (`Add` methods) and
synchronize collections by diff rather than clear-and-re-add. See the patient, supplier
catalog and transfer allocation code paths.

## Seams for extraction

These interfaces are what make a future module extraction a transport change rather than a
rewrite:

| Seam | Location | Would become |
| --- | --- | --- |
| Module ports | `Implementation/Interfaces/{Module}` | Service contract over HTTP |
| `IStaffLookup`, `ISupplierLookup`, `IBranchLookup` | `Implementation/Interfaces/Common/ILookups.cs` | Typed HTTP clients |
| Platform ports | `Implementation/Interfaces/Platform` | Calls to a platform service |
| `AuditWriter` | `Implementation/Services/Common` | Outbox/event consumer |
| `DocumentNumberGenerator` | `Implementation/Services/Common` | Core sequence service |
| `IUnitOfWork` | `Implementation/Interfaces/IUnitOfWork.cs` | Module transaction boundary |

Extraction order and the isolation rules are in [MODULE-MAPPING.md](MODULE-MAPPING.md).

## Composition

Each layer exposes one registration entry point:

| Method | Layer | Wires |
| --- | --- | --- |
| `AddFFSInfrastructure(configuration)` | Infrastructure | connection string guard, clock, file storage, DbContext + interceptors |
| `AddFFSApplication()` | Implementation | services, ports → EF adapters, unit of work, audit writer, document numbers, FluentValidation validators |
| `AddFFSSecurity(configuration)` | Api | JWT options/issuer/validation, 2FA + password services, 401/403 envelopes, permission/role policies |

`Program.cs` only composes these, configures CORS/controllers/OpenAPI and the middleware order.

## Request pipeline

```
Forwarded headers (when configured)
  → Serilog request logging
  → ExceptionHandlingMiddleware
  → HTTPS redirection (non-development)
  → CORS
  → Rate limiter
  → Authentication (JWT Bearer)
  → Authorization (permission / role policies)
  → ValidationFilter → controller → service → repository port → EF adapter
```

- Request logging wraps the exception handler, so it logs the status the client really received.
- `ExceptionHandlingMiddleware` converts every unhandled exception to `ApiResponse.Fail` with a
  status code, curated message, optional field errors and a trace id.
- `JwtBearerEvents.OnChallenge` and `OnForbidden` also return the same envelope for 401/403.
- `ValidationFilter` runs FluentValidation before the action; invalid models return 400 with
  camelCase field keys.
- MVC model-binding failures use `InvalidModelStateResponseFactory` with the same envelope.

## Authentication and authorization

- Passwords: PBKDF2 (`v1.<iterations>.<salt>.<key>`), constant-time comparison.
- Access token: JWT, 15 minutes, claims include `sub`, `name`, `email`, `role`,
  `branchId` and one `permission` claim per granted permission. `MapInboundClaims` is
  disabled on both issuance and validation.
- Refresh token: opaque, stored hashed, rotated on refresh; 7 days, or 30 days when
  "remember me" is selected.
- 2FA: TOTP (RFC 6238) with a short-lived challenge JWT between password and code steps;
  recovery codes are stored hashed and returned exactly once.
- Sign-in lockout: 5 failed attempts → 15-minute lockout (settings-driven constants).
- Policies:
  - `permission:{code}` requires the `permission` claim.
  - `role:super-admin` requires the `role` claim.
- Roles: `SuperAdmin`, `ChiefPharmacist`, `DispensingPharmacist`, `StoreManager`.
  Default permission sets live in `RolePermissionMatrix`; per-role overrides are stored in
  `RolePermissionOverrides` and embedded into new tokens.

## Branch scoping

All operational read/write operations are branch-scoped through `ServiceHelpers`:

- `ResolveBranch(user, requested)` for writes: defaults to the caller's branch; non-SuperAdmin
  callers cannot act on another branch.
- `BranchFilter(user, requested)` for reads: `null` means "all branches" and is only allowed
  for SuperAdmin; other roles are forced to their own branch.

## Money and totals

- Amounts are `decimal`; rounding is applied only at defined boundaries using `MoneyMath`
  (mode-driven rounding to 0.05/0.10/0.50/1).
- VAT defaults to 15% (`AppDefaults.VatRate`) and is stored per document, not recomputed later.
- Invoice totals, coverage and patient-due are persisted; payments allocate against invoices or
  customer accounts with explicit allocation rows.

## Errors

`AppException` hierarchy in `Shared/Exceptions`; entity models throw derived types from
`Shared/Exceptions/DomainExceptions.cs`:

| Exception | Status | Typical cause |
| --- | --- | --- |
| `AppNotFoundException` | 404 | missing entity |
| `ValidationAppException` | 400 | field-level business validation |
| `BusinessRuleAppException` | 400 | workflow rule violation |
| `UnauthorizedAppException` | 401 | invalid credentials/challenge |
| `ForbiddenAppException` | 403 | branch/permission restriction |
| `ConflictAppException` | 409 | duplicate/state conflict |

EF concurrency and update failures map to 409; unexpected failures map to 500 with a generic
message (exception type/details are appended only in Development).

## Testing strategy

- Unit tests cover pure logic, security and domain invariants: money math, PBKDF2, TOTP, JWT
  access/challenge tokens, validators, role matrix, branch scoping, and aggregate transitions
  (invoice coverage/payment/void/stock FIFO, claim workflow, prescription dispense,
  shift close, purchase-order receipts, policy renewal).
- Integration tests boot the real pipeline with `WebApplicationFactory<Program>` and call it over HTTP.
  They cover auth, bootstrap, envelopes, permissions and 2FA, and the business workflows of every module
  (`ModuleWorkflowTests`: transfers, claims, recall, receipts and supplier returns, day close, stock
  counts, search scope, roles, password reset). They run on in-memory SQLite by default and on a
  migrated SQL Server database when `FFS_TEST_SQL_SERVER` is set; CI runs both.
- Playwright tests in `FU/e2e` run the real UI, API and SQL Server together: the counter workflow, and
  purchase order → goods receipt → branch transfer.
- The Angular client layer has unit tests for envelope unwrapping, error copy, session storage
  and interceptors (refresh-and-retry, anonymous requests, error normalization).
- Unit tests are grouped by concern (access control, domain invariants, security, money,
  validators), not by project, so a future module split does not force a test re-organisation.

## Deliberate decisions

| Decision | Why |
| --- | --- |
| Module-first map over layer-first code | The module boundary is the one that survives extraction; folders are cheap to move later, interfaces are not. |
| Modular monolith, one host | One deployment, shared transaction, low ceremony for a single-organization product. |
| One `DbContext`, one migration history | Cross-module workflows (dispense → invoice → stock) stay atomic; XPay's per-module contexts trade that for independent deploys. |
| Schema per module inside the shared context | Ownership is explicit today, which is the precondition for a later split. |
| Auth and Finance own their data | Identity data and money-out data get their own schema and module, so neither is a slice of Core or Billing. |
| Entity models in Infrastructure, ports in Implementation | Matches the PME layout: entities and their invariants sit with the EF context, while services depend only on port interfaces, so adapters stay replaceable and the graph stays four projects. |
| Intent-specific repositories | Each port exposes the queries a module actually needs, not a generic CRUD surface. |
| Lookups instead of joins across modules | Cross-module reads already look like the HTTP calls they may become. |
| No MediatR/AutoMapper | Handlers and mapping are explicit; fewer layers and easier debugging. |
| Controllers + DTOs at the edge | Keeps the wire contract stable and validators close to it. |
| Bootstrap instead of seed | Production starts clean; the first admin is a real, audited action. |
| Envelope + trace id | One client parsing path and a support-friendly correlation id. |
