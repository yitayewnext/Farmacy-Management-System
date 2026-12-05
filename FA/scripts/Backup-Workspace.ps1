[CmdletBinding(DefaultParameterSetName = 'Backup')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Backup')]
    [string]$BackupDirectory,

    [Parameter(Mandatory, ParameterSetName = 'Restore')]
    [string]$BackupFile,

    [Parameter(Mandatory, ParameterSetName = 'Restore')]
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,80}$')]
    [string]$RestoreTo,

    [Parameter(Mandatory, ParameterSetName = 'Restore')]
    [string]$DataFile,

    [Parameter(Mandatory, ParameterSetName = 'Restore')]
    [string]$LogFile
)

$ErrorActionPreference = 'Stop'
if (-not $env:FFS_MAINTENANCE_CONNECTION) {
    throw 'Set FFS_MAINTENANCE_CONNECTION in the maintenance process environment.'
}

$builder = [System.Data.SqlClient.SqlConnectionStringBuilder]::new($env:FFS_MAINTENANCE_CONNECTION)
$source = $builder.InitialCatalog
if (-not $source) { throw 'The maintenance connection must specify the source database.' }
$builder.InitialCatalog = 'master'
$connection = [System.Data.SqlClient.SqlConnection]::new($builder.ConnectionString)

function Invoke-Sql {
    param([string]$Statement, [hashtable]$Values, [switch]$Query)
    $command = $connection.CreateCommand()
    try {
        $command.CommandText = $Statement
        $command.CommandTimeout = 900
        foreach ($name in $Values.Keys) {
            $parameter = $command.Parameters.Add($name, [System.Data.SqlDbType]::NVarChar, 4000)
            $parameter.Value = $Values[$name]
        }
        if ($Query) {
            $data = [System.Data.DataTable]::new()
            $reader = $command.ExecuteReader()
            try { $data.Load($reader) } finally { $reader.Dispose() }
            return ,$data
        }
        [void]$command.ExecuteNonQuery()
    } finally {
        $command.Dispose()
    }
}

function ConvertTo-SqlString {
    param([string]$Value)
    "N'" + $Value.Replace("'", "''") + "'"
}

try {
    $connection.Open()
    if ($PSCmdlet.ParameterSetName -eq 'Backup') {
        $directory = $BackupDirectory.TrimEnd('/', [char]92)
        $separator = if ($directory.Contains('/')) { '/' } else { [string][char]92 }
        $name = 'ffs-{0:yyyyMMdd-HHmmss}-{1}.bak' -f [DateTime]::UtcNow, [Guid]::NewGuid().ToString('N')
        $BackupFile = $directory + $separator + $name
        Invoke-Sql 'BACKUP DATABASE @database TO DISK = @file WITH COPY_ONLY, CHECKSUM' @{
            '@database' = $source
            '@file' = $BackupFile
        }
        Invoke-Sql 'RESTORE VERIFYONLY FROM DISK = @file WITH CHECKSUM' @{ '@file' = $BackupFile }
        Write-Output "Verified backup $BackupFile"
        return
    }

    $existing = Invoke-Sql 'SELECT DB_ID(@database) AS DatabaseId' @{ '@database' = $RestoreTo } -Query
    if ($existing.Rows[0].DatabaseId -ne [DBNull]::Value) {
        throw 'The restore target already exists. Choose a new database name.'
    }
    if ($DataFile -eq $LogFile) { throw 'Use different data and log file paths.' }

    $manifest = Invoke-Sql 'RESTORE FILELISTONLY FROM DISK = @file' @{ '@file' = $BackupFile } -Query
    $data = @($manifest.Rows | Where-Object { $_.Type -eq 'D' })
    $log = @($manifest.Rows | Where-Object { $_.Type -eq 'L' })
    if ($manifest.Rows.Count -ne 2 -or $data.Count -ne 1 -or $log.Count -ne 1) {
        throw 'This command supports a backup with one data and one log file. Use the SQL Server restore tooling for other layouts.'
    }
    $dataMove = (ConvertTo-SqlString $data[0].LogicalName) + ' TO ' + (ConvertTo-SqlString $DataFile)
    $logMove = (ConvertTo-SqlString $log[0].LogicalName) + ' TO ' + (ConvertTo-SqlString $LogFile)
    $statement = 'RESTORE DATABASE @database FROM DISK = @file WITH CHECKSUM, RECOVERY, MOVE ' + $dataMove + ', MOVE ' + $logMove
    Invoke-Sql $statement @{ '@database' = $RestoreTo; '@file' = $BackupFile }
    Write-Output "Restored database $RestoreTo"
} finally {
    $connection.Dispose()
}
