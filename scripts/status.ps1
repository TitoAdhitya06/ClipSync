$ProgressPreference = 'SilentlyContinue'
$rootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $rootDir 'apps\server\.clipsync.pid'
$startupDir = [Environment]::GetFolderPath('Startup')
$vbsPath = Join-Path $startupDir 'ClipSync.vbs'

$autoStart = Test-Path $vbsPath
$running = $false
$pidText = 'none'
$ramText = '0 MB'

if (Test-Path $pidFile) {
  $pidText = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
  if ($pidText -match '^\d+$') {
    $proc = Get-Process -Id ([int]$pidText) -ErrorAction SilentlyContinue
    if ($proc -and $proc.Name -eq 'bun') {
      $running = $true
      $ramText = "$([math]::Round($proc.WorkingSet64 / 1MB, 2)) MB"
    }
  }
}

$ipInfo = $null
try {
  $res = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/health' -UseBasicParsing -TimeoutSec 2
  if ($res.StatusCode -eq 200) {
    $running = $true
    $ipInfo = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/ip' -TimeoutSec 2
  }
} catch {
}

Write-Host "Running        : $running"
Write-Host "PID            : $pidText"
Write-Host "Working Set RAM: $ramText"
Write-Host "Auto-start     : $autoStart"
if ($running) {
  Write-Host 'Local URL      : http://localhost:3000'
  if ($ipInfo -and $ipInfo.ip) {
    Write-Host "LAN IP URL     : http://$($ipInfo.ip):3000"
  }
  if ($ipInfo -and $ipInfo.hostname) {
    Write-Host "mDNS URL       : http://$($ipInfo.hostname).local:3000"
  }
}
