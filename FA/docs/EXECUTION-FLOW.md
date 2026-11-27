# Execution Flows

How a request travels through the service and how the main workflows change state.
All flows assume a clean database that was initialized once through bootstrap.

## 1. Request lifecycle

```
HTTP request
  → ExceptionHandlingMiddleware (catch-all)
  → Serilog request logging
  → CORS
  → JWT authentication (validate token, map claims)
  → Authorization policy (role or permission)
  → ValidationFilter (FluentValidation on the action's DTO)
  → Controller action
      → Service method (branch scope, aggregate invariants, repository ports)
      → IUnitOfWork.SaveChangesAsync
          → AuditFieldsInterceptor (stamp audit, increment Version)
          → SessionContextInterceptor (SQL session context on connect)
  → Envelope(ApiResponse<T>.Ok(data, …, traceId))
```

Failure paths:

- Validation → `ValidationFilter` returns 400 with `errors[]`.
- Business rule / not found / forbidden → `AppException` → middleware maps to 400/404/403.
- Concurrency (`Version` mismatch) → 409, message tells the user to reload.
- Unauthenticated → JWT challenge → 401 envelope.
- Missing permission or wrong branch → 403 envelope.
- Unexpected → 500 with generic message and `traceId`.

## 2. First run (bootstrap, no seed)

```mermaid
sequenceDiagram
    participant UI
    participant API
    participant DB
    UI->>API: GET /auth/bootstrap/status
    API->>DB: count users + settings
    API-->>UI: { isInitialized: false, userCount: 0 }
    UI->>API: POST /auth/bootstrap { pharmacy, branch, admin }
    API->>API: validate TIN/licence/email/password policy
    API->>DB: insert branch (warehouse), settings, SuperAdmin, preferences, sequences, audit entry
    API->>API: issue access + refresh tokens
    API-->>UI: AuthSession
```

Rules:

- Bootstrap is anonymous and disabled as soon as any user exists (`409`).
- It creates exactly one branch (the organization's first warehouse), one settings row,
  document sequences, and the first Super Admin.
- There is no other seeding. Catalog, staff, patients and stock start empty.

## 3. Sign-in, 2FA, refresh, sign-out

```mermaid
sequenceDiagram
    participant UI
    participant API
    UI->>API: POST /auth/login { email, password, rememberMe }
    alt 2FA enabled
        API-->>UI: { requiresTwoFactor: true, challengeToken }
        UI->>API: POST /auth/login/two-factor { challengeToken, code }
        API-->>UI: AuthSession
    else no 2FA
        API-->>UI: AuthSession
    end
    UI->>UI: store session (local or session storage)
    UI->>API: GET /inventory/kpis (Authorization: Bearer)
    API-->>UI: 401 (token expired)
    UI->>API: POST /auth/refresh { refreshToken }
    API-->>UI: AuthSession (rotated refresh token)
    UI->>API: retry original request
    UI->>API: POST /auth/logout { refreshToken }
```

- Failed passwords increment a counter; 5 failures lock the account for 15 minutes.
- Access tokens last 15 minutes. The client refreshes once on 401 and retries.
- Refresh tokens rotate: the previous token is revoked when a new one is issued.
- Logout revokes the refresh token even if the access token is already expired.

## 4. Inter-branch transfer

```mermaid
stateDiagram-v2
    [*] --> Requested: POST /transfers
    Requested --> Approved: approve
    Requested --> Declined: decline
    Approved --> InTransit: dispatch
    InTransit --> Received: receive
    Received --> [*]
    Declined --> [*]
```

- **Requested** — lines and quantities validated against the source branch; optional link to an
  approved requisition.
- **Approved** — a pharmacist with purchasing/approval rights authorizes the move.
- **Dispatch** — source stock is allocated FEFO (earliest expiry first) from non-quarantined
  batches with `QuantityOnHand > 0` and a future expiry. Allocations are stored per line
  (`BatchId`, `BatchNo`, `Expiry`, `Quantity`). Insufficient stock fails the whole operation
  with a message stating available vs required units.
- **Receive** — destination batches are created or merged by medicine/batch number/expiry;
  linked requisitions become `Fulfilled`.
- **Decline** — ends the request without stock movement.

Stock never goes negative: the service checks the running total per line and throws before
`SaveChanges` if the allocation cannot be satisfied.

## 5. Requisition

```
Pending → Approved → Fulfilled   (fulfilled when the linked transfer is received)
Pending → Rejected
```

Requisitions carry urgency (`Routine`/`Urgent`), requesting branch and line quantities.
Approval does not move stock; it authorizes the source branch to create/dispatch a transfer.

## 6. Procurement

```
Supplier: active ↔ on-hold
Purchase order: draft → sent → partial → received
                          └────→ cancelled
Purchase return: pending → credited
```

- A purchase order is created as `draft`, then `sent` to the supplier.
- A goods receipt (`GRN`) records received quantities per line and creates or merges batches.
  The order becomes `received` when every line is fully received, otherwise `partial`.
- A receipt can link to an existing order; quantities cannot exceed the outstanding amount.
- Purchase returns reference a received supplier/batch and create a `pending` return; the stock
  and supplier-credit effect is bookkeeping on the return, and crediting it records the supplier
  credit-note number (`pending → credited`). A return cannot be credited twice.
- Supplier payments (Finance) reduce payables but are independent of receipt posting.

## 7. Dispensing to cash

```mermaid
sequenceDiagram
    participant Desk
    participant API
    participant DB
    Desk->>API: POST /dispensing/prescriptions
    API->>DB: prescription (pending)
    Desk->>API: POST /prescriptions/{id}/verify
    API->>DB: verify interaction/allergy warnings
    Desk->>API: POST /dispensing/dispenses
    API->>DB: allocate batches FEFO, decrement QuantityOnHand
    API->>DB: dispense + controlled register entries
    API-->>Desk: dispense (dispensed / partial)
    Desk->>API: POST /billing/invoices (or POS flow)
    API->>DB: invoice, stock allocations, optional claim
    Desk->>API: POST /billing/invoices/{id}/payments
    API->>DB: payment + allocation, shift totals
```

- Prescription verification checks stock availability and surfaces interaction/allergy warnings;
  warnings do not block, but the response carries them.
- A dispense can be partial; the prescription becomes `dispensed` only when every line is fully
  dispensed, otherwise `partial`.
- Dispensing deducts stock from real batches and writes controlled-register rows for scheduled
  medicines (quantity, balance after, patient/doctor, witness where applicable).
- Returns (`/dispensing/returns`) are disposition-aware: `Restock` adds the quantity back to the
  original batch (rejected if the batch is already expired), `Quarantine` flags that batch as
  quarantined so it cannot be dispensed, and `Destroy` records the loss without returning stock.
- Invoices cannot be voided once a payment has been recorded; create a return or a credit
  instead.
- Payments allocate to invoices or customer accounts; account balances rise only for
  on-account invoices.

## 8. Insurance claim

```
Draft → Submitted → In review → Approved / Partially approved / Rejected → Paid
```

- Submission requires a verified policy.
- Review and decision require `Submitted` or `In review`.
- Settlement is allowed only for `Approved` or `Partially approved` and records a payment with
  method `Insurance settlement`.

## 9. Day close

1. `GET /finance/day-closes/preview?branchId=` computes sales, payments, expenses, drawer
   variance and open claims for the business day.
2. `POST /finance/day-closes` freezes the figures into a snapshot (JSON), assigns a `Z-…`
   number and records the closing user.
3. `POST /finance/day-closes/{id}/reopen` reopens the day for corrections; the reopen is
   audited.

A day cannot be closed twice for the same branch/date; the API returns `409`.

## 10. Audit and concurrency

- Every write through a service adds an audit entry (category, severity, actor, entity,
  summary) with a trace id.
- `AuditFieldsInterceptor` stamps `CreatedAt/By` and `UpdatedAt/By` and increments `Version`.
- `Version` is a concurrency token. Two users editing the same row: the second `SaveChanges`
  throws `DbUpdateConcurrencyException` → 409 with "reload and try again".
- Audit entries are append-only; exports are CSV downloads.

## 11. Search and reports

- `GET /search?term=` returns deep-link targets (patients, medicines, invoices, staff) scoped to
  the caller's branch, with the route and identifier needed by the UI.
- Reports (`sales`, `movement`, `margins`, `expiry`, `controlled`, recall) are read-only and
  branch-filtered. Financial reports require `reports.financial`.
- Backup preview scans table counts and storage references; export returns a JSON download and
  requires the Super Admin role.

## 12. Test execution

- `dotnet test FFS.slnx` runs unit and integration tests.
- Integration tests boot `Program` with a single in-memory SQLite connection, run
  `EnsureCreated`, bootstrap an admin, create a branch-scoped staff user, and exercise real
  HTTP calls. They never touch LocalDB.
- The Angular suite (`npm test -- --watch=false`) covers the client contract layer plus the
  existing demo UI logic.
- Manual end-to-end verification uses the `.http` collection or the Scalar UI.
