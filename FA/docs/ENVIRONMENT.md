# Environment and Secrets

## Configuration sources

ASP.NET Core reads, in order: `appsettings.json`, `appsettings.{Environment}.json`,
environment variables, then command-line arguments. Environment variables use `__` for
section separators (`Jwt__SigningKey`).

| Key | Default (`appsettings.json`) | Notes |
| --- | --- | --- |
| `ConnectionStrings:Default` | LocalDB `FFS`; Development targets the Docker SQL Server | Required; supply SQL credentials through `ConnectionStrings__Default` |
| `Jwt:Issuer` | `FFS.Api` | Must match between issue and validation |
| `Jwt:Audience` | `FFS.UI` | |
| `Jwt:SigningKey` | empty | Required, minimum 32 characters; supply as a secret |
| `Jwt:AccessTokenMinutes` | `15` | Clamped 1–240 |
| `Jwt:RefreshTokenDays` | `7` | |
| `Jwt:RememberRefreshTokenDays` | `30` | |
| `Jwt:ClockSkewSeconds` | `30` | |
| `Storage:RootPath` | empty → `<app>/App_Data/uploads` | Relative paths resolve under the app directory |
| `Storage:MaxFileBytes` | `10485760` (10 MB) | Oversize uploads return 413 |
| `Cors:AllowedOrigins` | `http://localhost:1644`, `http://localhost:4200` | Exact origins, no wildcards |
| `Logging:LogLevel:*` | Information / warnings | Serilog writes to console and `logs/` |

Serilog file sink: `logs/ffs-<date>.log`, 14 files retained.

## Environment variables for deployment

```bash
ASPNETCORE_ENVIRONMENT=Production
ASPNETCORE_URLS=http://0.0.0.0:8080

ConnectionStrings__Default="Server=…;Database=FFS;User Id=…;Password=…;Encrypt=True;TrustServerCertificate=False"
# Local development without Docker: keep credentials out of appsettings with user-secrets, e.g.
#   dotnet user-secrets set "ConnectionStrings:Default" "Server=…;User Id=…;Password=…" --project src/FFS.Api
Jwt__SigningKey="<random 48+ character secret>"
Jwt__Issuer="FFS.Api"
Jwt__Audience="FFS.UI"

Storage__RootPath="/var/lib/ffs/uploads"
Storage__MaxFileBytes="10485760"

Cors__AllowedOrigins__0="https://admin.example.com"
```

For multiple origins, use `Cors__AllowedOrigins__0`, `__1`, and so on.

## Secret rules

- Never commit production secrets. `appsettings.json` intentionally contains only placeholders.
- `appsettings.Development.json` holds a local-only development signing key so the API runs out
  of the box. Treat it as public and **never reuse it outside development**.
- Locally, prefer environment variables or .NET user-secrets:
  ```bash
  dotnet user-secrets init --project src/FFS.Api
  dotnet user-secrets set "ConnectionStrings:Default" "Server=196.190.251.194,1433;Database=FFS;User Id=…;Password=…;Encrypt=True;TrustServerCertificate=True;MultipleActiveResultSets=True" --project src/FFS.Api
  dotnet user-secrets set "Jwt:SigningKey" "<local random secret>" --project src/FFS.Api
  ```
  (Initializing user-secrets adds a `UserSecretsId` to the project file; do that only if your
  team wants the file-based local store.)
- In production, inject secrets from the platform's secret manager (Key Vault, container
  secrets, systemd environment). Do not bake them into images.
- Rotate the signing key deliberately: all active sessions become invalid, which is acceptable
  for a compromised key.
- Production database access is **read-only** for this project's tooling. Any write operation
  (migration, cleanup, smoke test) requires explicit per-session authorization and a backup.
- Local development defaults to `FFS` on SQL Server LocalDB. Set
  `ConnectionStrings__Default` when using a different local SQL Server instance.

## Reverse proxy and TLS

- The API calls `UseHttpsRedirection` when the environment is not Development. If TLS is
  terminated by a proxy, enable forwarded headers at the host level
  (`ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`) so scheme and client IP are correct; login events
  record the caller IP.
- Serve the Angular build and the API from the same origin so the client's `/api/v1` base URL
  works without CORS. If they are split across origins, add the UI origin to
  `Cors:AllowedOrigins`.

## Local development

| Process | URL | Notes |
| --- | --- | --- |
| API | `http://localhost:1645` | `dotnet run --project src/FFS.Api` |
| Angular dev server | `http://localhost:1644` | `npm start`; proxies `/api` to 1645 |
| Scalar | `http://localhost:1645/scalar/v1` | Requires Development environment |
| Health | `http://localhost:1645/health` | Anonymous |

The Angular proxy (`FU/proxy.conf.json`) forwards `/api`, `/openapi`, `/scalar` and
`/health`, so requests from the UI are same-origin during development.

## Logs and diagnostics

- Request logs include method, path, status and timing (Serilog request logging).
- Unhandled 5xx errors log the exception with the same trace id returned to the client.
- In Development, 5xx responses append the exception type and message to the user message.
  Production messages stay generic.
- Do not log request bodies or tokens. Login events store IP, user agent and outcome in the
  `audit.LoginEvents` table.

## Database lifecycle

See [MIGRATIONS.md](MIGRATIONS.md). Summary:

- Local: `dotnet ef database update` with the Infrastructure project as both project and
  startup project.
- Production: reviewed idempotent script, applied during a window, never automatic.
- No seed data. First-run initialization is `POST /api/v1/auth/bootstrap`, which disables
  itself once a user exists.

## Password recovery

Configure `PasswordReset__SmtpHost`, `PasswordReset__SmtpPort` (defaults to 587), `PasswordReset__FromAddress`, and `PasswordReset__PublicOrigin`. Use the HTTPS origin users open to access the UI. Set `PasswordReset__UserName` and `PasswordReset__Password` through the deployment secret store if the SMTP relay requires authentication. The SMTP connection uses STARTTLS.

Provision a persistent key ring through `DataProtection__KeyDirectory` when running in containers or across instances. Use a private directory readable only by the application identity and protect it with the deployment’s volume encryption. Reset links expire in 30 minutes and completion revokes existing refresh tokens. Access tokens retain their configured expiry window. Email requests are processed in memory, so a service restart can interrupt a pending delivery.

## Drug interaction data

Set `DrugInteractions__CatalogPath` to a pharmacy-approved JSON file mounted read-only for the API. The document must provide `source`, `version`, and a `pairs` array. Each entry has `firstSku`, `secondSku`, `severity` (`warning` or `danger`), and `detail`. Map the source’s drug identifiers to the local medicine SKUs before deployment. The API loads and validates the file at startup. This check covers pairs within the current prescription. The pharmacist still reviews the patient’s other medicines and the full interaction reference.
