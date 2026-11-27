using System.Data;
using System.Data.Common;
using FFS.Shared.Authentication;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace FFS.Infrastructure.DataContexts.Interceptors;

public sealed class SessionContextInterceptor(ICurrentUserService currentUser) : DbConnectionInterceptor
{
    private const string Sql = """
        EXEC sp_set_session_context @key = N'UserId', @value = @userId;
        EXEC sp_set_session_context @key = N'BranchId', @value = @branchId;
        EXEC sp_set_session_context @key = N'Role', @value = @role;
        """;

    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData)
    {
        Apply(connection);
        base.ConnectionOpened(connection, eventData);
    }

    public override async Task ConnectionOpenedAsync(
        DbConnection connection,
        ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        await ApplyAsync(connection, cancellationToken);
        await base.ConnectionOpenedAsync(connection, eventData, cancellationToken);
    }

    private void Apply(DbConnection connection)
    {
        if (connection is not SqlConnection sql || sql.State != ConnectionState.Open)
        {
            return;
        }

        using var command = Build(sql);
        command.ExecuteNonQuery();
    }

    private async Task ApplyAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (connection is not SqlConnection sql || sql.State != ConnectionState.Open)
        {
            return;
        }

        await using var command = Build(sql);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private SqlCommand Build(SqlConnection connection)
    {
        var command = connection.CreateCommand();
        command.CommandText = Sql;
        command.Parameters.Add("@userId", SqlDbType.NVarChar, 128).Value =
            (object?)currentUser.UserId?.ToString("D") ?? DBNull.Value;
        command.Parameters.Add("@branchId", SqlDbType.NVarChar, 128).Value =
            (object?)currentUser.BranchId?.ToString("D") ?? DBNull.Value;
        command.Parameters.Add("@role", SqlDbType.NVarChar, 128).Value =
            (object?)currentUser.Role ?? DBNull.Value;
        return command;
    }
}
