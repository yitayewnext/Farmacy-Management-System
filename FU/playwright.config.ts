import { defineConfig, devices } from '@playwright/test';

const connectionString = process.env['FFS_E2E_SQL_SERVER'];
if (!connectionString || !/(?:^|;)\s*(?:Database|Initial Catalog)\s*=\s*FFS_E2E_[a-z0-9_]+\s*(?:;|$)/i.test(connectionString)) {
  throw new Error('Set FFS_E2E_SQL_SERVER to a connection string for a disposable FFS_E2E_ database.');
}

const browserPath = process.env['FFS_E2E_BROWSER'];
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:1644',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    launchOptions: browserPath ? { executablePath: browserPath } : {}
  },
  webServer: [
    {
      command: 'dotnet run --project ../FA/src/FFS.Api --no-launch-profile --urls http://localhost:1645',
      url: 'http://localhost:1645/health',
      timeout: 120_000,
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        ConnectionStrings__Default: connectionString,
        Database__ApplyMigrationsOnStartup: 'true'
      }
    },
    {
      command: 'npm run start -- --port 1644',
      url: 'http://localhost:1644',
      timeout: 120_000
    }
  ]
});
