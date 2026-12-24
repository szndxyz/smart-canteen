# Builds the React customer app + staff portal and deploys the static bundle
# into backend/public next to the PHP API. Run from anywhere:
#   powershell -ExecutionPolicy Bypass -File scripts\build.ps1
param(
    [switch]$Clean
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$dist = Join-Path $frontend "dist"
$public = Join-Path $root "backend\public"

$bundledNode = Join-Path $root "tools\node-v22.24.0-win-x64"
if (Test-Path $bundledNode) {
    $env:Path = "$bundledNode;$env:Path"
}

$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) {
    throw "npm was not found. Install Node.js 22 LTS (or keep the bundled tools\node-v22.24.0-win-x64 folder) and try again."
}
$npm = $npmCmd.Source

Push-Location $frontend
try {
    if ($Clean -or -not (Test-Path (Join-Path $frontend "node_modules"))) {
        Write-Host "Installing frontend dependencies (npm ci)..."
        & $npm ci
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed with exit code $LASTEXITCODE" }
    }

    Write-Host "Building frontend (tsc -b && vite build)..."
    & $npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}

if (-not (Test-Path (Join-Path $dist "index.html"))) {
    throw "frontend\dist\index.html was not produced."
}

# Deploy over the existing public folder while keeping api/ and the PHP sources.
# Remove only the previous hashed bundle so stale assets do not pile up.
$assets = Join-Path $public "assets"
if (Test-Path $assets) { Remove-Item $assets -Recurse -Force }
Get-ChildItem $dist -Force | ForEach-Object {
    Copy-Item $_.FullName -Destination (Join-Path $public $_.Name) -Recurse -Force
}

Write-Host "Frontend built and copied to backend/public."
Write-Host "Serve it with:  powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -NoBuild"
