$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$rootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$serverEntry = Join-Path $rootDir 'apps\server\src\index.ts'
$publicDir = Join-Path $rootDir 'apps\web\.output\public'

function Resolve-BunExe {
  $candidates = @(
    (Join-Path $env:APPDATA 'npm\node_modules\bun\bin\bun.exe'),
    (Join-Path $env:USERPROFILE '.bun\bin\bun.exe')
  )
  foreach ($path in $candidates) {
    if (Test-Path $path) { return $path }
  }
  $whereBun = where.exe bun.exe 2>$null | Select-Object -First 1
  if ($whereBun -and (Test-Path $whereBun)) { return $whereBun }
  throw 'Could not locate bun.exe. Install Bun first.'
}

function Test-ClipSyncRunning {
  try {
    $res = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/health' -UseBasicParsing -TimeoutSec 1
    return ($res.StatusCode -eq 200)
  } catch {
    return $false
  }
}

if (Test-ClipSyncRunning) {
  Write-Host 'ClipSync is already running.'
  & (Join-Path $PSScriptRoot 'status.ps1')
  exit 0
}

if (-not ((Test-Path (Join-Path $publicDir '200.html')) -or (Test-Path (Join-Path $publicDir 'index.html')))) {
  Write-Host '[ClipSync] Building static frontend...'
  Push-Location $rootDir
  try {
    & pnpm --filter @clipboard-lokal/web generate
    if ($LASTEXITCODE -ne 0) { throw 'Static frontend build failed.' }
  } finally {
    Pop-Location
  }
}

$bunExe = Resolve-BunExe
$hiddenLauncher = Join-Path $PSScriptRoot 'start-hidden.vbs'
$vbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "$rootDir"
shell.Run """$bunExe"" --smol run ""$serverEntry""", 0, False
"@
Set-Content -Path $hiddenLauncher -Value $vbsContent -Encoding ASCII

Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$hiddenLauncher`""

$healthy = $false
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 250
  if (Test-ClipSyncRunning) {
    $healthy = $true
    break
  }
}

if (-not $healthy) {
  Write-Error 'ClipSync did not respond on http://127.0.0.1:3000/health.'
  exit 1
}

Write-Host 'ClipSync started in background.'
& (Join-Path $PSScriptRoot 'status.ps1')
