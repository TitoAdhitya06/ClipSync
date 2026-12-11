$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Test-ClipSyncRunning {
  try {
    $res = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/health' -UseBasicParsing -TimeoutSec 1
    return ($res.StatusCode -eq 200)
  } catch {
    return $false
  }
}

if (-not (Test-ClipSyncRunning)) {
  & (Join-Path $PSScriptRoot 'bg-start.ps1') | Out-Null
}

Start-Process 'http://localhost:3000'
