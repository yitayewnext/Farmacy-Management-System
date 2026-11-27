# DataSeeding

FFS has no static seed data. First-run provisioning (organization, first branch, settings and
the super-admin account) is user-driven through `POST /api/v1/auth/bootstrap`, handled by
`AuthService` in `FFS.Implementation/Services/Auth`.

If reference/lookup seed data is required later, add an `IFfsDataSeeder` interface and an
implementation here and call it from startup after `Database.MigrateAsync()`.
