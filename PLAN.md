# FFS: project status and open decisions

_.NET 10 API (`FA`) + Angular 22 admin UI (`FU`). Last reviewed 2026-12-12._

The earlier version of this file was the plan for connecting the UI to the API and filling the functional gaps. That work is done. This file records where the project stands and what still needs a decision or a check before go-live.

## 1. Where the project stands

| Area | State |
| --- | --- |
| **Backend (FA)** | 9 modules, 23 controllers, about 200 endpoints, 57 tables, 9 migrations. JWT with refresh tokens and 2FA, 16 permissions over 4 roles, branch scoping, optimistic concurrency, audit trail, background jobs. |
| **Frontend (FU)** | Every page reads and writes through the API. No sample data. Reports and the dashboard are calculated on the server. |
| **Tests** | Backend unit and integration tests (SQLite and SQL Server), Angular tests, and two Playwright workflows. CI runs all of them. |

**What was added since the first review**

- **Accounts:** password reset, staff invitations, sign-in history.
- **Money:** refunds, walk-in returns, invoice discounts, insurance annual limits, supplier credit, day close per branch.
- **Stock:** stock counts, pack and unit conversion, batch editing, barcode scanning, purchase orders per branch.
- **Clinical:** drug-interaction list, prescription-only checks at the counter, controlled-drug oversight permission.
- **Platform:** server-side reports and dashboard, nightly alerts, summary emails, scheduled backups, restore into an empty workspace, bulk CSV import, files limited to the people who may see them.

How it works is described in [FA/docs](FA/docs/ARCHITECTURE.md).

## 2. Before go-live

1. **A pharmacist must review the drug-interaction list** (`FA/src/FFS.Api/Data/drug-interactions.json`). It is a starter list, not a vetted clinical source, and the app shows a notice until someone approves it.
2. **Set up email** and send a real password reset and a real invitation. Delivery has only been tested with a stand-in mail sender. See `FA/docs/ENVIRONMENT.md`.
3. **Back up the database, then apply the migrations.** They are tested on new databases, not on a copy of your data.
4. **Try the Docker setup** on the target server; it has not been tested.
5. **Try the barcode scanners you will buy.** Scanning is built for keyboard-style scanners and has only been tested with typed input.
6. **Practise a restore** from a real backup into an empty workspace.
7. **Load the real medicines, opening stock and patients** through Data import, then have a pharmacist and a cashier run a trial day.

## 3. Decisions still open

None of these is built. Each depends on your market or hardware.

| Topic | Today | Decide |
| --- | --- | --- |
| Fiscal receipts and e-invoicing | VAT (15%) and TIN fields only | Ask an accountant and the tax authority which rules apply, including withholding tax |
| Payment gateways | Card, mobile money and Telebirr are recorded as labels | Keep typing the reference, or integrate a provider |
| SMS | No provider; alerts are in-app and by email | Whether patients or staff need text messages, and which provider |
| Receipt printers | Browser printing | Whether you need thermal printers, and which models |
| Offline use | None | Only if power or internet is unreliable; this is a large effort |
| Amharic UI | English, with some Amharic error messages | Whether staff need it |
| Custom roles | 4 fixed roles with adjustable permissions | Whether these are enough |

## 4. Known technical debt

- The first page download is about 633 kB, above the 500 kB budget set in `FU/angular.json`. The build passes with a warning.
- Extracting modules into separate services is not planned. The options are in [MODULE-MAPPING.md](FA/docs/MODULE-MAPPING.md).

## 5. Rules for new work

- A medicine sale that needs a prescription goes through the dispensing endpoint, which handles stock, register and invoice in one transaction.
- The server owns totals, VAT, rounding and document numbers.
- A new permission goes into `SystemAccess.cs`, `FU/src/app/core/access.ts` and the roles page together.
- A new workflow needs an integration test. If it spans several pages, add it to a Playwright spec too.
- Run the integration tests on SQL Server before merging a migration.
