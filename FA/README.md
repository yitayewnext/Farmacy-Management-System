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
| Tests | xUnit, FluentAssertions, `WebApplicationFactory` on SQLite or SQL Server; Playwright in `../FU` |

## Solution layout

```
FFS.slnx
src/
  FFS.Api            presentation: controllers, middleware, auth wiring
  FFS.Implementation application services, DTOs, validators, persistence ports and adapters
  FFS.Infrastructure entities, EF Core context, configurations, storage, migrations
  FFS.Shared         contracts, security primitives, constants, money math
tests/
  FFS.UnitTests
  FFS.Api.IntegrationTests
docs/
```

The API references Implementation, Infrastructure and Shared. Implementation references
Infrastructure and Shared. Application services use the interfaces in Implementation for
persistence and transaction boundaries.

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

### Run the full stack with Docker

From the repository root, create `.env` from the template if it does not already exist:

```bash
cp .env.example .env
```

In PowerShell, the equivalent is:

```powershell
Copy-Item .env.example .env
```

Set `JWT_SIGNING_KEY`, `HOST_SQL_USER`, and `HOST_SQL_PASSWORD` in `.env`, then run:

```bash
docker compose up --build
```

Make sure Docker Desktop is running before starting the stack. The API connects to the SQL
Server at `196.190.251.194:1433`, database `FFS`; Docker does not download or run a SQL Server
container. Create the empty `FFS` database in SSMS first and ensure this SQL login can access it.
The API applies the project's migrations to that database at startup.

For short Windows commands, from the repository root use:

```powershell
dock start
dock stop
```

`dock start` starts Docker Desktop if needed, validates the Compose configuration,
builds the containers, and starts the stack in the background. `dock stop` removes the
running Compose containers while preserving the uploaded-files Docker volume.

Open the UI at `http://localhost:1644`. The API is also available at
`http://localhost:1645` (Scalar: `/scalar/v1`).

The SQL Server must allow TCP connections on port `1433` from your Docker host. For a remote
server, restrict its firewall to trusted source IPs or VPN access; do not expose SQL Server
to the entire internet. Automatic migrations are configured for the new, empty `FFS` database
only. Do not change the connection to a database with data without backing it up and reviewing
the migrations first. Keep SQL credentials only in the ignored `.env` file.

Stop the containers with `docker compose down`. Uploaded files are kept in a Docker volume;
the database remains on your SQL Server.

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
# all backend tests (unit and integration)
dotnet test FFS.slnx

# Angular unit tests
cd ../FU && npm test -- --watch=false
```

Integration tests use in-memory SQLite by default and do not touch
LocalDB. Configure and migrate a development database separately.

Set `FFS_TEST_SQL_SERVER` to a SQL Server connection string to run the integration suite against SQL Server instead. The test factory replaces the catalog with a unique `FFS_Test_` database, applies the EF migrations, and removes that test database when the fixture finishes. Use an isolated development SQL Server instance with permission to create test databases.

Browser tests are described in [FU/README.md](../FU/README.md).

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
