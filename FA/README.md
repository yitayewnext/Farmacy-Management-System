# FFS API

Backend for the FFS Admin UI: a modular monolith built with ASP.NET Core (.NET 10),
EF Core 10 and SQL Server. It exposes a versioned REST API under `/api/v1`, uses a single
response envelope, JWT authentication with refresh tokens and optional TOTP two-factor,
role/permission policies, and branch-scoped data access for pharmacy operations
(stock, procurement, dispensing, billing, finance, reporting and audit).

There is **no seed data**. The database starts empty; the first administrator, branch and
organization settings are created through the one-time bootstrap endpoint.

## Stack

| Concern | Choice |
| --- | --- |
| Runtime | ASP.NET Core, .NET 10 |
| Data | EF Core 10, SQL Server (LocalDB for development) |
| Validation | FluentValidation + `ValidationFilter` |
| Auth | JWT Bearer (access + refresh), PBKDF2 passwords, TOTP 2FA |
| Docs | OpenAPI + Scalar at `/scalar/v1` |
| Logging | Serilog (console + rolling file) |
| Tests | xUnit, FluentAssertions, SQLite-backed `WebApplicationFactory` |

## Solution layout

```
FFS.slnx
src/
  FFS.Api            presentation: controllers, middleware, auth wiring
  FFS.Implementation application services, DTOs, validators
  FFS.Domain         entities and aggregates, invariants, persistence ports, read models
  FFS.Infrastructure EF Core context, configurations, repository/query adapters, storage, migrations
  FFS.Shared         contracts, security primitives, constants, money math
tests/
  FFS.UnitTests
  FFS.Api.IntegrationTests
docs/
```

Dependencies point inward: `Api → Implementation → Domain → Shared`, with `Api → Infrastructure`
and `Infrastructure → Domain`. Application services depend on Domain ports and `IUnitOfWork`,
not on `FFSDbContext`; there is no MediatR, AutoMapper or generic repository.

## Prerequisites

- .NET SDK 10
- SQL Server LocalDB (`(localdb)\MSSQLLocalDB`) or another SQL Server instance
- Node.js 22+ for the Angular admin UI (optional, for the frontend)

## Quick start

```bash
# 1. Create or update the database
dotnet ef database update \
  --project src/FFS.Infrastructure \
  --startup-project src/FFS.Infrastructure

# 2. Run the API (http://localhost:1645)
dotnet run --project src/FFS.Api
```

The infrastructure project is used as the startup project for EF commands because it owns the
design-time factory; see [docs/MIGRATIONS.md](docs/MIGRATIONS.md).

Useful URLs:

- Health: `http://localhost:1645/health`
- Scalar API reference: `http://localhost:1645/scalar/v1`
- OpenAPI document: `http://localhost:1645/openapi/v1.json`
- Request examples: [docs/FFS.http](docs/FFS.http)

### First run

1. `GET /api/v1/auth/bootstrap/status` → `{ isInitialized: false, userCount: 0 }`
2. `POST /api/v1/auth/bootstrap` with pharmacy, branch and administrator details.
   The response is a full session (access + refresh tokens) for the new Super Admin.
3. Sign in with `POST /api/v1/auth/login` on subsequent starts.

The bootstrap endpoint is anonymous but self-disabling: once a user exists it returns `409`.

## Admin UI integration

The Angular app lives at `../FU` and runs on `http://localhost:1644`. It proxies
`/api`, `/openapi`, `/scalar` and `/health` to port 1645 (`proxy.conf.json`), so the browser
only talks to one origin.

The typed client layer is in `FU/src/app/core/api/`:

| File | Purpose |
| --- | --- |
| `api.models.ts` | `ApiResponse<T>`, `ApiError`, `PagedResult<T>`, page query types |
| `auth.models.ts` | Auth/session/bootstrap contracts |
| `api-client.ts` | `ApiClient` — unwraps envelopes, query params, upload/download |
| `auth-api.ts` | `AuthApi` — bootstrap, login, 2FA, refresh, profile |
| `api.interceptors.ts` | Bearer token attachment and one-shot refresh-and-retry |
| `api-session.ts` | Token persistence (local vs session storage) |
| `api-problem.ts` | Normalized `ApiProblem` error |
| `error-copy.ts` | English + Amharic user-facing error copy |

See [docs/API-INTEGRATION-CONTRACT.md](docs/API-INTEGRATION-CONTRACT.md) for the wire
contract and client usage.

## Tests

```bash
# all backend tests (78 unit + 11 integration)
dotnet test FFS.slnx

# Angular unit tests
cd ../FU && npm test -- --watch=false
```

Integration tests replace SQL Server with an in-memory SQLite database; they do not touch
LocalDB. Configure and migrate a development database separately.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Module map (microservices-ready)](docs/MODULE-MAPPING.md)
- [API integration contract](docs/API-INTEGRATION-CONTRACT.md)
- [Execution flows](docs/EXECUTION-FLOW.md)
- [Migrations and database lifecycle](docs/MIGRATIONS.md)
- [Environment and secrets](docs/ENVIRONMENT.md)
- [HTTP examples](docs/FFS.http)

## Operational notes

- The production database is **read-only** for this project's tooling unless a session is
  explicitly authorized; never point migrations or smoke scripts at production without it.
- Secrets (JWT signing key, production connection strings) are supplied through
  environment variables or a secret store, never committed. See `docs/ENVIRONMENT.md`.
- The API never shows raw transport errors to users; all failures use the shared envelope
  with a curated message and trace id.
