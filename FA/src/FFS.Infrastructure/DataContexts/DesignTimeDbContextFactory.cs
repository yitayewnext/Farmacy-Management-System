using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace FFS.Infrastructure.DataContexts;

public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<FFSDbContext>
{
    public FFSDbContext CreateDbContext(string[] args)
    {
        var connectionString =
            Environment.GetEnvironmentVariable("ADDISPHARMA_CONNECTION")
            ?? "Server=(localdb)\\MSSQLLocalDB;Database=AddisPharma;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True";

        var options = new DbContextOptionsBuilder<FFSDbContext>()
            .UseSqlServer(connectionString, sql =>
                sql.MigrationsAssembly(typeof(FFSDbContext).Assembly.FullName))
            .Options;

        return new FFSDbContext(options);
    }
}
