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
| `Jobs:Enabled` | `true`; `false` in Development | Runs the background schedule |
| `Jobs:RunAt` | `02:00` | Server-local time for the alert scan, backup and clean-up |
| `Jobs:SummaryAt` | `07:00` | Server-local time for summary emails |
| `Jobs:SummaryEmails` | `false` | Needs `Email` configured; see below |
| `Jobs:BackupDirectory` | empty (no scheduled backups) | Relative paths resolve under the app directory |
| `Jobs:BackupKeep` | `14` | Scheduled backup files kept; minimum 1 |
| `Jobs:AuditRetentionDays` | `0` (keep for ever) | Otherwise at least 365 |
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
- Behind a reverse proxy every request seems to come from the proxy. Set `ReverseProxy:Networks` (for
  example `ReverseProxy__Networks__0=172.18.0.0/16`) to the proxy's network so sign-in history, the
  audit trail and rate limits use the real client address. Do this only when clients cannot reach the
  API port directly, because they could then send a false address.

## Database lifecycle

See [MIGRATIONS.md](MIGRATIONS.md). Summary:

- Local: `dotnet ef database update` with the Infrastructure project as both project and
  startup project.
- Production: reviewed idempotent script, applied during a window, never automatic.
- No seed data. First-run initialization is `POST /api/v1/auth/bootstrap`, which disables
  itself once a user exists.

## Background jobs

The API checks every five minutes for jobs whose time has passed and runs each one once per
period. Runs are recorded in `core.JobRuns`, so a server that was down catches up, and several
instances can share a database without repeating work. A failed job is retried up to twice, at
least 15 minutes apart. The latest failure appears in every super admin's notifications.

| Job | Runs | What it does |
| --- | --- | --- |
| `alert-scan` | Daily | Records when low-stock, expiry (90 days) and licence (60 days) alerts start and end |
| `backup` | Daily, if `Jobs:BackupDirectory` is set | Saves the same JSON snapshot as Settings → Backup & export |
| `retention` | Daily | Deletes job and resolved-alert history after 180 days, and audit entries if `Jobs:AuditRetentionDays` is set |
| `daily-summary` | Daily, if `Jobs:SummaryEmails` is on | Emails yesterday's activity and new stock alerts |
| `weekly-report` | Weekly (Monday), if `Jobs:SummaryEmails` is on | Emails last week's units and gross margin |

- Super admins can see and start jobs in Settings → Scheduled jobs, even when the schedule is off.
- **Backup files contain patient and staff data and are not encrypted.** Use a private folder on
  an encrypted volume, outside the web root, and copy it off the server. Keep taking SQL Server
  backups as well: see [Restoring a backup file](#restoring-a-backup-file) for what this one leaves out.
- Audit retention never deletes controlled-drug entries. Check your legal retention period first:
  deleted entries cannot be recovered.
- Daily summary is on by default for staff, so turning on `Jobs:SummaryEmails` emails every active
  user who has not switched it off and has something to report. Each person only receives figures
  their role and branch allow.
- Set the `TZ` variable in containers; otherwise job times, and "today", are in UTC.

## Email

Email carries password recovery and summary emails. Configure `Email__SmtpHost`, `Email__SmtpPort` (defaults to 587), `Email__FromAddress`, and `Email__PublicOrigin`. Use the HTTPS origin users open to access the UI. Set `Email__UserName` and `Email__Password` through the deployment secret store if the SMTP relay requires authentication. The SMTP connection uses STARTTLS. The older `PasswordReset__*` names still work; an `Email__*` value replaces the matching one.

Text messages have an `ISmsSender` interface but no provider, so nothing sends SMS yet.

## Password recovery

Provision a persistent key ring through `DataProtection__KeyDirectory` when running in containers or across instances. Use a private directory readable only by the application identity and protect it with the deployment’s volume encryption. Reset links expire in 30 minutes and completion revokes existing refresh tokens. Access tokens retain their configured expiry window. Email requests are processed in memory, so a service restart can interrupt a pending delivery.

## Drug interaction data

The API ships with a starter list, `src/FFS.Api/Data/drug-interactions.json`, and uses it by default. The
list holds common, well-known interactions written from general knowledge. **A pharmacist must review it
before anyone relies on it.** Until then its `notice` appears on every prescription with two or more
medicines, so that no alert is not read as "safe".

To use another list, set `DrugInteractions__CatalogPath` to a JSON file. A relative path starts at the API's
folder. An empty value turns the check off, and staff then see that no list is available. The API reads the
file when it starts and does not start if the file is invalid.

```json
{
  "source": "Approved reference",
  "version": "2027-01",
  "notice": "Optional. Shown with every check; leave it out once the list is approved.",
  "groups": { "nitrates": ["glyceryl trinitrate", "isosorbide dinitrate"] },
  "pairs": [
    { "first": "sildenafil", "second": "@nitrates", "severity": "danger", "detail": "Do not use together." },
    { "firstSku": "ABC-1", "secondSku": "XYZ-9", "severity": "warning", "detail": "Separate the doses." }
  ]
}
```

- `first` and `second` are ingredient names, or `@group`. They match whole words in the medicine's
  **generic name**, so a medicine entered with only a brand name, or with a misspelled generic, is not checked.
- Use `firstSku` and `secondSku` instead to tie an entry to exact products.
- `severity` is `warning` or `danger`.

The check covers medicines on the same prescription. The pharmacist still reviews the patient's other
medicines.

## Staff invitations

New staff get an emailed link to choose their own password. It works once, for seven days, and only for
the newest invitation. It needs the same email settings as password recovery. Without email, the API
returns a temporary password for the administrator to pass on.

## Restoring a backup file

`POST /api/v1/backup/restore` (Settings → Backup & export) loads an exported file into an empty database.

1. Create the database, apply the migrations and run first-time setup. Use the email address of an active
   Super Admin who is in the backup.
2. Restore the file before entering anything else. A workspace that already has data refuses it, and a
   failed restore changes nothing.
3. Sign in again with the password from step 1. That account keeps it, along with its two-step setup.
4. Send invitations to the other staff from the Staff page.
5. Copy the old server's upload folder to this one (`Storage:RootPath`).

A file contains every table except sign-in sessions and history, recovery codes, registration requests and
job history. It never contains passwords or two-step secrets. Files exported before this version cannot be
restored. Export while the counters are closed: records saved during an export may be only partly included.
