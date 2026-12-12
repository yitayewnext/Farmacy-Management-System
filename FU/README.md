# FFS Angular workspace

The Angular administration app runs on port 1644. Its development proxy forwards API calls to the .NET backend on port 1645.

Set `Support__Email`, `Support__Phone`, and `Support__Hours` on the API to publish operations desk contact details in Settings. With Docker Compose, use `SUPPORT_EMAIL`, `SUPPORT_PHONE`, and `SUPPORT_HOURS` in `.env`. When no contact details are configured, Settings directs users to their workspace administrator.

## Start locally

1. Start SQL Server and configure the API connection. See [the environment guide](../FA/docs/ENVIRONMENT.md).
2. From `FA`, run `dotnet run --project src/FFS.Api`. Apply the migrations first or set `Database__ApplyMigrationsOnStartup=true` for a local development database.
3. From `FU`, run `npm ci` and `npm start`. Open `http://localhost:1644`. A fresh database opens workspace setup from the login page.

## Verification

```sh
npm test -- --watch=false
npm run build
npm run generate:api
```

For browser tests, install Chromium with `npx playwright install chromium`, configure `FFS_E2E_SQL_SERVER` for a fresh disposable SQL Server database whose name begins with `FFS_E2E_`, and run `npm run test:e2e`. Use a new database name for each run. There are two specs: `counter` (setup → receive → dispense → payment → day close) and `supply` (purchase order → goods receipt → branch transfer). They share the database and run in that order. Playwright starts the UI and API and runs EF migrations. Keep ports 1644 and 1645 free. Set `FFS_E2E_BROWSER` to a Chromium executable path when using an installed browser.

## Import data

Use **Import CSV** from inventory or dispensing. Download the template for each data type. Import the medicine catalog before opening stock and identify medicines in the stock file by SKU. For patients, separate allergies and conditions with a vertical bar. Write dates like `2027-01-31`. The ready rows are saved together: if the server refuses any of them, nothing is imported and the screen shows why for each rejected row. If the connection is lost, import again; rows that were already saved are reported as duplicates.

## Barcode scanners

Use a scanner that types the code and then presses Enter. Click **Scan barcode** in a new invoice, a new prescription or the dispensing check, then scan. In an invoice, one scan adds one base unit; change the packaging on the line to sell a whole pack or box.
