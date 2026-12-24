# One-shot setup: imports the database schema and builds the frontend.
# MySQL must already be running (start XAMPP MySQL, or just use start.ps1 -ResetDb
# which starts MySQL too on a stock XAMPP install).
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#
# WARNING: importing database\schema.sql drops and recreates the canteen tables.
param(
    [string]$DbUser = "root",
    [string]$DbPass = "",
    [string]$MysqlBin = "",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if (-not $MysqlBin) {
    if ($env:MYSQL_BIN) { $MysqlBin = $env:MYSQL_BIN }
    elseif (Test-Path "C:\xampp\mysql\bin\mysql.exe") { $MysqlBin = "C:\xampp\mysql\bin\mysql.exe" }
    else {
        $cmd = Get-Command mysql.exe -ErrorAction SilentlyContinue
        if ($cmd) { $MysqlBin = $cmd.Source }
    }
}
if (-not $MysqlBin -or -not (Test-Path $MysqlBin)) {
    throw "mysql.exe was not found. Install MySQL/XAMPP or set the MYSQL_BIN environment variable."
}

$client = New-Object System.Net.Sockets.TcpClient
$mysqlUp = $false
try {
    $iar = $client.BeginConnect("127.0.0.1", 3306, $null, $null)
    $mysqlUp = $iar.AsyncWaitHandle.WaitOne(400, $false) -and $client.Connected
    if ($mysqlUp) { $client.EndConnect($iar) }
} catch { $mysqlUp = $false } finally { $client.Close() }

if (-not $mysqlUp) {
    throw "MySQL is not listening on 127.0.0.1:3306. Start MySQL first (XAMPP Control Panel), or run scripts\start.ps1 -ResetDb which also starts a stock XAMPP MySQL."
}

$schema = Join-Path $root "database\schema.sql"
$mysqlArgs = @("-u", $DbUser, "--default-character-set=utf8mb4")
if ($DbPass) { $mysqlArgs += "-p$DbPass" }

Write-Host "Importing database\schema.sql into canteen_db (existing data is replaced)..."
$mysqlArgLine = ($mysqlArgs -join ' ')
$proc = Start-Process -FilePath $MysqlBin -ArgumentList $mysqlArgLine -RedirectStandardInput $schema -NoNewWindow -PassThru -Wait
if ($proc.ExitCode -ne 0) {
    throw "Database import failed (mysql exit code $($proc.ExitCode))."
}
Write-Host "Database ready: canteen_db (admins, employees, customers, menu_items, addons, orders, order_items, bills)."

if (-not $SkipBuild) {
    & (Join-Path $PSScriptRoot "build.ps1")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host ""
Write-Host "Setup complete. Start the app with:"
Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -NoBuild"
