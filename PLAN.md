# FFS – Plan to a Fully Functional Pharmacy Management System

_.NET 10 API (`FA`) + Angular 22 admin UI (`FU`). Reviewed 2026-12-05 from the uploaded source. I read code, docs and logs; I did not build or run tests._

**Goal:** a complete, production-ready pharmacy management system. That needs two kinds of work: (A) connect the finished UI to the finished API, and (B) add the functions a real pharmacy still needs that neither side has.

## 1. Where the project stands

| Area | State |
| --- | --- |
| **Backend (FA)** | Well built. 9 modules, 18 controllers, ~158 endpoints. JWT + refresh + TOTP 2FA, role permissions, branch scoping, optimistic concurrency, audit, atomic dispense → invoice → stock. No TODO/stub markers. |
| **Frontend (FU)** | ~30 pages built, but **only login, setup and staff registrations call the API.** Billing, inventory, dispensing, procurement, branches and staff/roles/shifts run on hard-coded sample data. Reports, home and analytics are computed from those fake stores. Audit, day-close, settings and notification-read state sit in `localStorage`. |
| **Tests** | Backend ~69 unit + 11 integration (SQLite only). Frontend 23 specs, 1 page-level, no E2E. |

## 2. Problems to fix first

1. **Sample data ships in the app** (fake patients, medicines, invoices).
2. **False `500` log errors.** Wrong-password logins return a correct 401 but log as `[ERR] responded 500` with a stack trace. `UseSerilogRequestLogging` sits inside `ExceptionHandlingMiddleware` in `Program.cs`.
3. **Docs drift.** README lists a non-existent `FFS.Domain` project; `MODULE-MAPPING.md` cites a migration that isn't there; three different DB names (`AddisPharma`, `DAFTechPME`, `FMS`); FU README is the default Angular template.
4. **SQL Server untested.** Integration tests use SQLite. A 27 Nov log shows `Invalid object name 'identity.Users'`, the kind of failure they can't catch.

## 3. Functional gaps for a complete system

**Verified missing in the code (build these):**

| Gap | What I saw | Why it matters |
| --- | --- | --- |
| Password reset | "Forgot password?" link is dead; no backend flow | Staff lock-outs need an admin each time |
| Outbound email / SMS | None in the backend; notifications are in-app only | Needed for reset, alerts, refill reminders |
| Physical stock count | Only a `stock.audit` permission and a "Count correction" adjustment | Core pharmacy control: count sessions, variance, approval |
| Pack / unit conversion | `Medicine` has one `UnitPrice`, no box/strip/tablet conversion | Selling and receiving in different units |
| Real drug–drug interactions | Server checks allergy, duplicate therapy and controlled medicines only; the drug-pair list is hard-coded in FU | Patient-safety feature; needs a vetted data source and pharmacist review |
| Discounts / price lists | None in backend or UI | Manual discounts with permission and audit at minimum |
| Restore and scheduled backup | Backup is preview/export JSON only; no restore; no background jobs at all | Also blocks automatic expiry and low-stock alerts |
| Bulk data import | No CSV import (only audit CSV export) | Needed to load a real catalog, opening stock and patients |

**Decide first (depends on your market and hardware; I have not verified local rules):**

- **Fiscal and regulatory:** the system has VAT (15%) and TIN fields only. Check with an accountant and the authorities whether fiscal receipts / e-invoicing, withholding tax, or controlled-drug and recall reporting apply to you.
- **Payments:** Card, Mobile money and Telebirr are recorded as labels only, with no gateway. Choose manual reference entry or a real integration.
- **Receipts and hardware:** printing is browser-print only. Decide on thermal printers and barcode scanners (keyboard-style scanners work with the existing inputs).
- **Offline mode:** none (no PWA). Needed only if power or internet is unreliable; it is a large effort.
- **UI localization:** no i18n framework in the UI. Confirm whether Amharic is required.

## 4. Approach

**Wire one module at a time, keeping each store's public API (signals, method names) unchanged** so pages change little. Per store:
1. `load()` via the existing `ApiClient`; mutations call the API, then update the signal from the response.
2. Mappers between DTOs and view models; generate TS types from `/openapi/v1.json` so they cannot drift.
3. Loading, error and empty states; move seed arrays into spec fixtures and delete them from the app.

**Rules:** the UI calls the dispensing endpoint (not billing + inventory separately) because that chain is one backend transaction; the server owns totals, VAT, rounding and document numbers; keep `access.ts` permissions in sync with `SystemAccess.cs` (15 each today, matching).

## 5. Phases

| # | Phase | Scope | Size |
| --- | --- | --- | --- |
| 0 | Baseline | Build/run both apps, fresh DB + migration + bootstrap, run tests, fix log order, unify DB name, fix docs | S |
| 1 | Reference data | Settings, branches, staff, roles, shifts | M |
| 2 | Inventory | Catalog, batches, adjustments, reorder, KPIs | M |
| 3 | Procurement | Suppliers → POs → receiving → returns | M |
| 4 | Branch operations | Transfers, requisitions | S–M |
| 5 | Dispensing + Billing | Patients, prescriptions, dispenses, returns, controlled register; invoices, payments, claims, accounts, chronic refills | L |
| 6 | Finance + Platform | Expenses, payables, day close; audit, notifications, search, reports, backup, files from the server instead of `localStorage` | M |
| 7 | Core gaps | Pack/unit conversion (do it **before** phases 2/3/5 if you can, since it changes stock and pricing), stock count, discounts, password reset + email/SMS, background jobs, restore, bulk import | L |
| 8 | Safety and compliance | Real interaction data source, fiscal/regulatory items you confirmed in section 3, payment and printer integrations you chose | M–L |
| 9 | Go-live | SQL Server integration tests in CI, Playwright E2E (bootstrap → login → receive stock → dispense → invoice → pay → day close), production config and secrets, load real data, pharmacist UAT and staff training | M |

**Recommended order:** 0 → pack/unit decision → 1 → 2 → 5 gives a usable sales core early; then 3, 4, 6, then 7–9.

## 6. Done means (per module)

- No seed data or `localStorage` business data left.
- Create/edit/void flows work end to end on SQL Server with a non-admin role; permission-denied and branch-scoped cases checked.
- One store spec with a mocked `ApiClient` and one E2E path.

## 7. Questions that would sharpen this plan

- Single pharmacy or multi-branch at launch, and the target go-live date?
- Which section 3 "decide" items apply to you (fiscal receipts, mobile payments, printers, offline, Amharic)?
- Do you already have real data to import (medicine list, stock, patients)?
