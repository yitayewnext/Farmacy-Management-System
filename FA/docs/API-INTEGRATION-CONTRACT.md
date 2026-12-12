# API Integration Contract

This document is the agreement between the ASP.NET Core API and the Angular admin UI.
Anything below is part of the wire contract; changing it requires updating both sides.

## Base URL and versioning

| Environment | API base URL |
| --- | --- |
| Local development (through Angular proxy) | `/api/v1` |
| Local API directly | `http://localhost:1645/api/v1` |
| Production | `/api/v1` on the same origin as the UI |

- Version is in the path (`/api/v1`). Breaking changes require a new path version.
- Route tokens are kebab-cased: `BranchOperationsController` → `/api/v1/branch-operations`,
  `TwoFactorSetup` action segments are explicit strings.
- JSON uses camelCase. Enums are strings. Timestamps are ISO 8601 with offset;
  calendar dates are `yyyy-MM-dd`.

## Response envelope

Every JSON endpoint (success or failure) returns:

```json
{
  "success": true,
  "data": { },
  "message": null,
  "errors": null,
  "traceId": "0HNQASCG5HLI2:00000001"
}
```

```json
{
  "success": false,
  "data": null,
  "message": "Please correct the highlighted fields.",
  "errors": [
    { "field": "email", "message": "Enter a valid email address.", "code": null }
  ],
  "traceId": "0HNQASCG5HLI2:00000002"
}
```

- `data` is `null` for failures and for acknowledgement endpoints (commands that return no body).
- `message` is a curated, user-safe English sentence. It never contains exception types,
  stack traces or transport wording (except 500s in Development, which append diagnostics).
- `errors[].field` matches the DTO property in camelCase (for example `adminEmail`,
  `lines[0].quantity`). Use it to highlight form controls.
- `traceId` is also present on 401/403 produced by the JWT handler. Log it with support
  reports; it appears in API logs.

### Paging

Paged endpoints return `PagedResult<T>`:

```json
{
  "items": [],
  "page": 1,
  "pageSize": 25,
  "totalCount": 0,
  "totalPages": 0,
  "hasPrevious": false,
  "hasNext": false
}
```

Query parameters: `page` (≥ 1, default 1) and `pageSize` (default 25, maximum 200).
Values outside the range fall back to defaults rather than failing.

## Status codes

| Status | Meaning | Client handling |
| --- | --- | --- |
| 200 | Success, inspect `success` | unwrap `data` |
| 400 | Validation or business rule | show `message`; highlight `errors[].field` |
| 401 | Missing/expired session or bad credentials | refresh once, then sign in again |
| 403 | Permission or branch restriction | show "no permission" copy |
| 404 | Resource not found | show not-found copy |
| 409 | Duplicate, state conflict, concurrency | reload/reconcile, then retry |
| 413 / 415 | Upload too large / unsupported type | show file copy |
| 429 | Too many attempts | ask the user to wait |
| 5xx | Unexpected failure | show generic server copy, keep `traceId` |

## Authentication

### First-run bootstrap (no seed data)

1. `GET /auth/bootstrap/status` → `{ isInitialized, userCount }`.
2. If `isInitialized` is false, `POST /auth/bootstrap` with:

```json
{
  "pharmacyLegalName": "…",
  "pharmacyTradingName": "…",
  "tin": "…",
  "licenseNumber": "…",
  "phone": "…",
  "email": "…",
  "address": "…",
  "branchName": "…",
  "branchCode": "…",
  "city": "…",
  "adminName": "…",
  "adminEmail": "…",
  "adminPassword": "…"
}
```

The response is an `AuthSession` for the new Super Admin. Bootstrap is anonymous but returns
`409` once any user exists. It is not a seeding mechanism and must not be called in production
after go-live.

### Login

`POST /auth/login`

```json
{ "email": "admin@example.com", "password": "…", "code": null, "rememberMe": true }
```

Result (`LoginResponse`):

```json
{
  "requiresTwoFactor": false,
  "challengeToken": null,
  "session": {
    "accessToken": "…",
    "refreshToken": "…",
    "accessTokenExpiresAt": "2026-11-25T11:30:00+00:00",
    "user": {
      "id": "…",
      "code": "STF-001",
      "name": "…",
      "email": "…",
      "phone": "…",
      "roleCode": "SuperAdmin",
      "roleName": "Super Admin",
      "branchId": null,
      "branchName": null,
      "status": "Active",
      "initials": "…",
      "twoFactorEnabled": false,
      "lastActiveAt": "…",
      "startedAt": "2026-01-01",
      "permissions": ["settings.manage", "staff.manage"]
    }
  }
}
```

If `requiresTwoFactor` is true, `session` is null and `challengeToken` is returned. Complete
the second step with `POST /auth/login/two-factor`:

```json
{ "challengeToken": "…", "code": "123456" }
```

The response is `AuthSession`. The optional `code` on login submits a TOTP code together with
the password for clients that collect both on one screen.

### Session rules

- Access token: 15 minutes. Send as `Authorization: Bearer <accessToken>`.
- Refresh token: 7 days, or 30 days with `rememberMe`; rotated on every refresh.
- `POST /auth/refresh` with `{ "refreshToken": "…" }` → `AuthSession`.
- `POST /auth/logout` with `{ "refreshToken": "…" }` revokes the token; call it even when the
  access token has expired.
- `GET /auth/me` returns the current profile; use it to verify a stored session.
- Store the session in `localStorage` when "remember me" is selected, otherwise
  `sessionStorage`. Clear both on sign-out or refresh failure.

### Two-factor management (authenticated)

| Endpoint | Body | Result |
| --- | --- | --- |
| `POST /auth/two-factor/setup` | — | `{ secret, otpAuthUri }` |
| `POST /auth/two-factor/enable` | `{ code }` | `{ recoveryCodes: string[] }` (returned once) |
| `POST /auth/two-factor/disable` | `{ password, code }` | acknowledgement |
| `GET /auth/me/login-events` | `?page=&pageSize=` | paged `{ occurredAt, succeeded, failureReason, ipAddress, userAgent }`, newest first |
| `POST /auth/activation` | `{ token, newPassword }` | acknowledgement; opens an invited account (no sign-in needed) |
| `POST /auth/change-password` | `{ currentPassword, newPassword }` | acknowledgement |

Password policy minimum is 8 characters (enforced by the API).

## Endpoint index

All paths below are relative to `/api/v1`. `{id}` is a GUID unless noted.

### Auth — `/auth`

| Method | Path |
| --- | --- |
| GET | `/bootstrap/status` |
| POST | `/bootstrap` |
| POST | `/login` |
| POST | `/login/two-factor` |
| POST | `/refresh` |
| POST | `/logout` |
| GET | `/me` |
| POST | `/change-password` |
| POST | `/two-factor/setup` |
| POST | `/two-factor/enable` |
| POST | `/two-factor/disable` |
| POST | `/registrations` (public sign-up request) |
| GET | `/registrations` (requires `staff.manage`) |
| POST | `/registrations/{id}/decision` (requires `staff.manage`) |

### Core

| Controller | Endpoints |
| --- | --- |
| `/staff` | GET list, GET `{id}`, POST create, PUT `{id}`, POST `{id}/status`, POST `{id}/renew-license`, POST `{id}/invitation`, GET `{id}/login-events` |
| `/roles` | GET list, GET `/permissions`, PUT `{roleCode}/permissions` |
| `/shifts` | GET list, POST open, POST `{id}/close` |
| | Creating staff without `temporaryPassword` emails an activation link and returns `invitationSent` (`false` when sending failed; use `{id}/invitation` to try again). Without email it returns a `temporaryPassword` instead |
| `/branches` | GET list, GET `{id}`, POST create, PUT `{id}`, POST `{id}/state`, POST `{id}/archive` (refused while the location holds stock, staff, open shifts, orders, transfers or requisitions) |
| `/settings` | GET, GET `/support`, PUT `/pharmacy`, PUT `/finance`, GET/PUT `/preferences`, PUT `/profile` |

### Inventory

| Method | Path |
| --- | --- |
| GET/POST | `/inventory/medicines` |
| GET/PUT/DELETE | `/inventory/medicines/{id}` (DELETE archives) |
| GET | `/inventory/medicines/by-barcode?code=&branchId=` (an active medicine by barcode, GS1 pack code or SKU; same body as `{id}`; 404 when nothing matches) |
| POST | `/inventory/medicines/{id}/restore` (un-archives; list archived with `?includeArchived=true`) |
| GET/POST | `/inventory/batches` |
| GET/PUT | `/inventory/batches/{id}` (PUT corrects expiry, unit cost and location with a required `reason`; needs `adjustments.approve`; a past expiry quarantines the batch) |
| GET/POST | `/inventory/adjustments` |
| GET | `/inventory/kpis?branchId=` |
| GET | `/inventory/reorder?branchId=` |
| GET/POST | `/inventory/stock-counts` |
| GET | `/inventory/stock-counts/{id}` |
| PUT | `/inventory/stock-counts/{id}/lines` (saves partial progress while Open; `counted` may be null) |
| POST | `/inventory/stock-counts/{id}/submit`, `/approve`, `/cancel` |

### Import

| Method | Path | Permission |
| --- | --- | --- |
| POST | `/import/medicines` | `drugs.add` |
| POST | `/import/batches` (rows name the medicine by `sku`; optional `branchId`) | `grn.receive` |
| POST | `/import/patients` | `prescriptions.verify` |

Send `{ "rows": [...] }` with 1 to 500 rows. Either every row is saved or none is. A refusal is a 400 whose
`errors` name each bad row, counting from zero: `rows[3].sku`, or `rows[3]` when no single field is at fault.
Sending a saved file again is safe: existing SKUs, batch numbers and patients (same name, phone and age) are
refused.

### Branch operations (transfers and requisitions)

| Method | Path |
| --- | --- |
| GET/POST | `/branch-operations/transfers` |
| GET | `/branch-operations/transfers/{id}` |
| POST | `/branch-operations/transfers/{id}/approve` |
| POST | `/branch-operations/transfers/{id}/dispatch` |
| POST | `/branch-operations/transfers/{id}/receive` |
| POST | `/branch-operations/transfers/{id}/decline` |
| GET/POST | `/branch-operations/requisitions` |
| POST | `/branch-operations/requisitions/{id}/approve` |
| POST | `/branch-operations/requisitions/{id}/reject` |

### Procurement

| Method | Path |
| --- | --- |
| GET/POST | `/procurement/suppliers?archived=` |
| GET/PUT | `/procurement/suppliers/{id}` (the request's `catalogMedicineIds` replaces the supplier catalog) |
| POST | `/procurement/suppliers/{id}/status` |
| POST | `/procurement/suppliers/{id}/archive` (refused while the supplier has open orders), `/restore` |
| GET/POST | `/procurement/orders?branchId=` (orders belong to a branch; DTO carries `creditWarning`) |
| GET/PUT | `/procurement/orders/{id}` (PUT edits draft orders only) |
| POST | `/procurement/orders/{id}/send` |
| POST | `/procurement/orders/{id}/cancel` |
| GET/POST | `/procurement/receipts` |
| GET | `/procurement/receipts/{id}` |
| GET/POST | `/procurement/returns` |
| POST | `/procurement/returns/{id}/credit` |
| POST | `/procurement/returns/{id}/cancel` (pending only; puts the stock back on the batch) |
| GET | `/procurement/kpis?branchId=` |

### Dispensing

| Method | Path |
| --- | --- |
| GET/POST | `/dispensing/doctors` |
| PUT | `/dispensing/doctors/{id}` |
| POST | `/dispensing/doctors/{id}/archive` |
| GET/POST | `/dispensing/patients` |
| GET/PUT | `/dispensing/patients/{id}` |
| POST | `/dispensing/patients/{id}/archive` |
| GET/POST | `/dispensing/prescriptions` |
| GET/PUT | `/dispensing/prescriptions/{id}` (PUT edits pending prescriptions; `attachmentId` must name an uploaded file) |
| POST | `/dispensing/prescriptions/{id}/verify` |
| POST | `/dispensing/prescriptions/{id}/cancel` |
| GET | `/dispensing/prescriptions/{id}/interactions` |
| GET/POST | `/dispensing/dispenses` |
| GET | `/dispensing/dispenses/{id}` |
| GET | `/dispensing/patients/{patientId}/returnables` |
| GET/POST | `/dispensing/returns` |
| GET | `/dispensing/controlled-entries?branchId=` |
| GET | `/dispensing/kpis?branchId=` (includes `partialPrescriptions`) |

### Billing

| Method | Path |
| --- | --- |
| GET/POST | `/billing/payers` |
| PUT | `/billing/payers/{id}` |
| POST | `/billing/payers/{id}/archive` |
| GET/POST | `/billing/policies` |
| POST | `/billing/policies/{id}/verify` |
| GET | `/billing/claims` |
| POST | `/billing/claims/{id}/submit` |
| POST | `/billing/claims/{id}/review` |
| POST | `/billing/claims/{id}/approve` |
| POST | `/billing/claims/{id}/reject` |
| POST | `/billing/claims/{id}/settle` |
| GET/POST | `/billing/invoices` |
| GET | `/billing/invoices/{id}` |
| POST | `/billing/invoices/{id}/void` |
| GET/POST | `/billing/invoices/{id}/returns` (walk-in sale returns; POST needs `refunds.record`) |
| POST | `/billing/payments/{id}/refund` (reverses a receipt; needs `refunds.record`) |
| GET | `/billing/payments` |
| POST | `/billing/invoices/{invoiceId}/payments` |
| POST | `/billing/accounts/{accountId}/payments` |
| GET/POST | `/billing/accounts` |
| GET/PUT | `/billing/accounts/{id}` |
| POST | `/billing/accounts/{id}/archive` (refused while the balance is not zero) |
| GET/POST | `/billing/accounts/{accountId}/chronic` |
| POST | `/billing/chronic/{id}/refill` |
| GET | `/billing/kpis?branchId=` |

### Finance

| Method | Path |
| --- | --- |
| GET/POST | `/finance/expenses` |
| GET | `/finance/supplier-payments` |
| POST | `/finance/suppliers/{supplierId}/payments` |
| GET | `/finance/payables?branchId=` |
| GET | `/finance/day-closes?branchId=` |
| GET | `/finance/day-closes/preview?branchId=` |
| POST | `/finance/day-closes` (one close per branch and date; body may carry `branchId`) |
| POST | `/finance/day-closes/{id}/reopen` |

### Platform

| Method | Path |
| --- | --- |
| GET | `/audit?…` and `/audit/export` (CSV) |
| GET | `/notifications`; POST `/notifications/read`, `/notifications/read-all`; DELETE `/notifications/read/{id}` marks one unread |
| GET | `/dashboard/summary?branchId=`: home-page figures in one call (any signed-in user) |
| GET | `/reports/sales`, `/margins`, `/margins/medicines?category=` (category optional: all medicines when omitted), `/medicines/{medicineId}/sales?take=` |
| GET | `/reports/movement`, `/expiry?atRiskDays=`, `/controlled` |
| GET | `/reports/export/{report}`: CSV of `sales`, `movement`, `margins`, `expiry` or `controlled` |
| GET | `/reports/recall/batches`, `/recall/sold-batches`, `/recall/{batchNo}` |
| POST | `/reports/recall/{batchNo}/quarantine` |
| POST | `/files` (multipart), `GET /files`, `GET /files/{id}/content`, `DELETE /files/{id}` |
| GET | `/search?term=` |
| GET | `/jobs`: background jobs and their last run; POST `/jobs/{name}/run` starts one and waits for it (super admin) |
| GET | `/backup/preview`, `GET /backup/export`; POST `/backup/restore` (multipart `file`, new workspaces only) (super admin) |

### Report windows and access

Every report except recall takes a window and an optional `branchId`:

- `?days=N`: the last N days up to today. The default is 30 days for sales and margins, and all
  time for expiry write-offs and the controlled register.
- `?from=YYYY-MM-DD&to=YYYY-MM-DD`: an inclusive date range, at most ten years long. Explicit
  dates take precedence over `days`. Sending only one of them, or an end before the start,
  returns 400.

`/reports/sales` returns one `daily` point for every day in the window (at most 366 points).

Access depends on the report:

| Reports | Permission |
| --- | --- |
| Sales, margins, medicine sales, and the sales and margins exports | `reports.financial` |
| Movement, expiry, recall, and their exports | Any of `reports.financial`, `stock.audit`, `controlled.oversee`, `audit.export` |
| The controlled register and its export | `controlled.oversee` |
| Recall quarantine | `adjustments.approve` |

`/dashboard/summary` returns `revenue` and `previousRevenue` (the 30 days before) only to
holders of `reports.financial`; for other users both are null. `recentInvoices` (the latest
five) is filled only for users with `reports.financial` or `pos.sales`.

Exact filter parameters are documented in the Scalar UI (`/scalar/v1`), which is generated
from the controllers.

## Files

### Upload

`POST /files` with `multipart/form-data` and one part named `file`:

```ts
api.upload<StoredFile>('files', file).subscribe(...);
```

Maximum size is `Storage:MaxFileBytes` (default 10 MB); oversize returns 413, unsupported
types return 415. Result: `StoredFileDto` including `id`, `fileName`, `contentType`, `size`.

### Download

`GET /files/{id}/content` returns the raw bytes with `Content-Disposition`.

People see the files they uploaded and the files attached to prescriptions at their own branch; a super
admin sees all of them. Any other file returns 404, and cannot be attached to a prescription either. A
file attached to a prescription cannot be deleted. `prescriptionNumbers` in the list shows where a file
is used.

```ts
api.download('files/' + id + '/content', file.fileName).subscribe();
```

The client reads the filename from `Content-Disposition` and falls back to the supplied name.
CSV exports (audit, backup) are downloads, not envelopes.

## Permissions

The 16 permission codes (claim `permission`):

```
settings.manage, staff.manage, branches.manage, reports.financial, audit.export,
prescriptions.verify, controlled.oversee, drugs.add, adjustments.approve,
grn.receive, orders.raise, stock.audit, pos.sales, billing.discount, drawer.manage,
refunds.record
```

Role defaults:

| Role | Default permissions |
| --- | --- |
| `SuperAdmin` | all |
| `ChiefPharmacist` | financial reports, audit export, verify prescriptions, controlled, add drugs, approve adjustments, GRN, orders, stock audit, refunds |
| `DispensingPharmacist` | verify prescriptions, POS sales, drawer, refunds |
| `StoreManager` | GRN, orders, stock audit |

Only `SuperAdmin` has `billing.discount` by default; grant it to other roles on the Roles page.

The UI should still handle `403` gracefully; permission overrides can change at any time and
are reflected in the next access token.

## Branch scoping in requests

- Writes accept an optional `branchId`. Non-SuperAdmin callers must omit it or send their own
  branch; anything else returns 403.
- Reads accept `?branchId=`. Omit it to read all branches (SuperAdmin only). Other roles are
  forced to their assigned branch.
- A SuperAdmin without a branch must select one before branch-specific writes.

## Angular client layer

Location: `FU/src/app/core/api/`.

### Configuration

`src/environments/environment.ts` and `environment.production.ts` both use
`apiBaseUrl: '/api/v1'`. `proxy.conf.json` forwards `/api`, `/openapi`, `/scalar` and `/health`
to `http://localhost:1645`. `angular.json` applies the proxy in `serve` and swaps the
production environment file in the production build.

`app.config.ts` registers:

```ts
provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor]))
```

### Usage

```ts
import { inject } from '@angular/core';
import { AuthApi } from './core/api/auth-api';
import { ApiSessionStore } from './core/api/api-session';
import { ApiClient } from './core/api/api-client';
import { ApiProblem } from './core/api/api-problem';

const auth = inject(AuthApi);
const sessions = inject(ApiSessionStore);
const api = inject(ApiClient);

auth.login({ email, password, rememberMe }).subscribe({
  next: (result) => {
    if (result.requiresTwoFactor) {
      // collect the code, then auth.verifyTwoFactor({ challengeToken, code })
      return;
    }
    sessions.save(result.session!, rememberMe);
  },
  error: (error: ApiProblem) => form.applyServerErrors(error) // see below
});

api.get<PagedResult<Medicine>>('inventory/medicines', {
  params: { page: 1, pageSize: 50, search: 'amox', branchId }
}).subscribe((page) => (this.rows.set(page.items)));
```

`ApiClient` methods: `get`, `post`, `put`, `patch`, `delete`, `execute` (acknowledgement),
`paged`, `upload`, `blob`, `download`. All JSON methods unwrap the envelope and throw
`ApiProblem` on failure, so successful callbacks receive `data` directly.

### Errors

`ApiProblem` exposes:

- `status` — HTTP status (or `null` for a transport failure)
- `errors` — field errors (`field`, `message`, `code`)
- `traceId` — support correlation id
- `copy` — `{ en, am }` user-facing copy
- `text(language)` — pick `'en'` or `'am'`
- `fieldMessage(field)` — the message for one form control
- `isUnauthorized`, `isForbidden`

Copy rules:

- Transport failures never surface browser text; they map to the network copy.
- English uses the server's curated `message` when present, otherwise the status copy.
- Amharic always uses the shared status copy from `error-copy.ts`.
- Login, toasts and shared error utilities must use the same `ApiProblem.copy`, so wording is
  identical everywhere.
- Do not display `error.message` directly; it is the English copy only.

### Interceptors

`authInterceptor` attaches `Authorization: Bearer …` to `/api/v1` requests unless the request
sets the `SKIP_AUTH` context (bootstrap, login, refresh, logout) or already has the header.

`apiErrorInterceptor`:

- Converts `HttpErrorResponse` (JSON or blob body) into `ApiProblem`.
- On `401`, when a refresh token exists and the request was not anonymous, performs a single
  shared refresh (`POST /auth/refresh` via `HttpBackend`, bypassing interceptors), stores the
  new session and retries the request once with the new access token.
- If refresh fails, clears the stored session and emits a 401 `ApiProblem`.
- Never retries a request twice or attaches a stale token.

### Session storage

`ApiSessionStore` keeps the session in memory (`signal`) and mirrors it to storage:

- `remember: true` → `localStorage`
- `remember: false` → `sessionStorage`
- Key: `ap-api-session` (the demo UI's `ap-admin-session` key is unrelated and untouched)
- Corrupt or incomplete entries are discarded on load.
- `isAuthenticated()` is false when the access token is expired.
