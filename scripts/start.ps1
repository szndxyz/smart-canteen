# Starts Smart Canteen (MySQL if needed, builds the SPA, serves SPA + API with PHP).
#
#   powershell -ExecutionPolicy Bypass -File scripts\start.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -Port 8080 -ResetDb -NoOpen
#
# One PHP built-in server hosts both the built React app and /api on the same
# origin, so session cookies and CSRF headers work without any CORS setup.
param(
    [int]$Port = 8080,
    [switch]$ResetDb,       # re-import database\schema.sql (drops existing data!)
    [switch]$NoBuild,       # skip the frontend build and serve the current backend\public
    [switch]$NoOpen,        # do not open the browser
    [switch]$NoDbStart,     # never try to start MySQL automatically
    [string]$DbUser = "root",
    [string]$DbPass = "",
    # Override the student picture host (tests use a local mock). Empty keeps
    # the real mukschool.com/ckstudent/fileupload/ check.
    [string]$PictureBase = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$public = Join-Path $root "backend\public"
$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Force $logs | Out-Null

function Test-Port {
    param([int]$Port)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(250, $false) -and $client.Connected) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Start-BackgroundScript {
    # Writes a tiny launcher .cmd and starts it through WMI so the long-running
    # server is fully detached: it never inherits this console's stdout pipe, which
    # would otherwise keep callers like `scripts\start.cmd | Tee-Object` waiting.
    param([string]$Name, [string]$LauncherPath, [string[]]$CommandLines)
    $content = "@echo off`r`n" + ($CommandLines -join "`r`n") + "`r`n"
    [System.IO.File]::WriteAllText($LauncherPath, $content, [System.Text.Encoding]::Default)
    $cmdLine = 'cmd.exe /c ""' + $LauncherPath + '""'
    $result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine      = $cmdLine
        CurrentDirectory = (Split-Path -Parent $LauncherPath)
    }
    if ($result.ReturnValue -ne 0) {
        throw "$Name could not be started (Win32_Process.Create returned $($result.ReturnValue))."
    }
}

function Find-Tool {
    param([string]$EnvName, [string[]]$Candidates, [string]$CommandName)
    if ((Get-Item "env:$EnvName" -ErrorAction SilentlyContinue).Value) { return (Get-Item "env:$EnvName").Value }
    foreach ($candidate in $Candidates) {
        if (Test-Path $candidate) { return $candidate }
    }
    $cmd = Get-Command $CommandName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

$php = Find-Tool -EnvName "PHP_BIN" -Candidates @("C:\xampp\php\php.exe", "C:\php\php.exe") -CommandName "php.exe"
$mysql = Find-Tool -EnvName "MYSQL_BIN" -Candidates @("C:\xampp\mysql\bin\mysql.exe") -CommandName "mysql.exe"
$mysqld = Find-Tool -EnvName "MYSQLD_BIN" -Candidates @("C:\xampp\mysql\bin\mysqld.exe") -CommandName "mysqld.exe"
$mysqldIni = if ($env:MYSQLD_INI) { $env:MYSQLD_INI } elseif (Test-Path "C:\xampp\mysql\bin\my.ini") { "C:\xampp\mysql\bin\my.ini" } else { "" }

if (-not $php) {
    throw "PHP 8+ was not found. Install XAMPP/PHP or set the PHP_BIN environment variable (e.g. C:\xampp\php\php.exe)."
}

if (-not (Test-Path (Join-Path $public "index.html"))) {
    if ($NoBuild) { throw "backend\public\index.html is missing. Run scripts\build.ps1 first." }
}
if (-not $NoBuild) {
    & (Join-Path $PSScriptRoot "build.ps1")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# ---------------------------------------------------------------------------
# 1. MySQL
# ---------------------------------------------------------------------------
if (-not (Test-Port 3306)) {
    if ($NoDbStart -or -not $mysqld) {
        Write-Warning "MySQL is not listening on 127.0.0.1:3306. Start MySQL (for example in the XAMPP Control Panel) and run this script again."
    } else {
        Write-Host "Starting MySQL (stock XAMPP defaults)..."
        $mysqlArgs = "--console"
        if ($mysqldIni) { $mysqlArgs = "--defaults-file=`"$mysqldIni`" --console" }
        $mysqlLog = Join-Path $logs "mysql.log"
        Start-BackgroundScript -Name "MySQL" -LauncherPath (Join-Path $logs "run-mysql.cmd") -CommandLines @(
            "`"$mysqld`" $mysqlArgs >> `"$mysqlLog`" 2>&1"
        )

        $ready = $false
        for ($i = 0; $i -lt 60; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-Port 3306) { $ready = $true; break }
        }
        if ($ready) { Write-Host "MySQL is up on 127.0.0.1:3306." }
        else { Write-Warning "MySQL did not open port 3306 within 30 s. See logs\mysql.err.log, or start MySQL manually." }
    }
} else {
    Write-Host "MySQL is already running on 127.0.0.1:3306."
}

# ---------------------------------------------------------------------------
# 2. Database schema (import on first run, or when -ResetDb is passed)
# ---------------------------------------------------------------------------
if ($mysql -and (Test-Port 3306)) {
    $needImport = [bool]$ResetDb
    if (-not $needImport) {
        $mysqlArgs = @("-u", $DbUser, "--default-character-set=utf8mb4", "-N", "-B")
        if ($DbPass) { $mysqlArgs += "-p$DbPass" }
        $query = "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='canteen_db' AND table_name='customers' AND column_name='picture_ext';"
        $out = & $mysql @mysqlArgs -e $query 2>$null
        if ($LASTEXITCODE -ne 0 -or -not ($out -match "1")) { $needImport = $true }
    }

    if ($needImport) {
        Write-Host "Importing database\schema.sql into canteen_db (existing data is replaced)..."
        $schema = Join-Path $root "database\schema.sql"
        $mysqlArgs = @("-u", $DbUser, "--default-character-set=utf8mb4")
        if ($DbPass) { $mysqlArgs += "-p$DbPass" }
        $proc = Start-Process -FilePath $mysql -ArgumentList ($mysqlArgs -join ' ') -RedirectStandardInput $schema -NoNewWindow -PassThru -Wait
        if ($proc.ExitCode -ne 0) { throw "Database import failed (mysql exit code $($proc.ExitCode))." }
        Write-Host "Database ready."
    }
} elseif (-not $mysql) {
    Write-Warning "mysql.exe was not found; skipping the schema check. If the API reports a database error, import database\schema.sql manually."
}

# ---------------------------------------------------------------------------
# 3. PHP built-in server (SPA + API on one origin)
# ---------------------------------------------------------------------------
$url = "http://127.0.0.1:$Port/"
if (Test-Port $Port) {
    Write-Host "Port $Port is already in use - assuming the app is already running there."
} else {
    Write-Host "Starting PHP server on $url (docroot: backend\public)..."
    $phpLog = Join-Path $logs "php.log"
    # Quote the docroot because the workspace path can contain spaces.
    $phpCommand = "`"$php`" -S 127.0.0.1:$Port -t `"$public`" >> `"$phpLog`" 2>&1"
    if ($PictureBase) {
        $phpCommand = "set `"STUDENT_PICTURE_BASE=$PictureBase`" && $phpCommand"
        Write-Host "Student picture base override: $PictureBase"
    }
    Start-BackgroundScript -Name "PHP server" -LauncherPath (Join-Path $logs "run-php.cmd") -CommandLines @(
        $phpCommand
    )

    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 250
        if (Test-Port $Port) { $ready = $true; break }
    }
    if (-not $ready) { throw "PHP server did not start on port $Port. See logs\php.log." }
}

try {
    $api = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/menu.php" -UseBasicParsing -TimeoutSec 5
    if ($api.StatusCode -eq 200) { Write-Host "API check: GET /api/menu.php -> 200 OK." }
} catch {
    Write-Warning "The app is running but /api/menu.php did not answer 200 yet: $($_.Exception.Message)"
}

Write-Host ""
Write-Host "  Customer app : $url"
Write-Host "  Staff portal : ${url}#staff"
Write-Host "  Staff logins : ravi / employee123 (employee) - sumintra / sumintrakraisin (admin)"
Write-Host "  Customers    : register or sign in with a real school username that has a picture on mukschool.com"
Write-Host "  Server logs  : logs\php.log (and logs\mysql.log when started here)"
Write-Host ""

if (-not $NoOpen) { Start-Process $url }
