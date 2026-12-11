$ProgressPreference = 'SilentlyContinue'

$rootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $rootDir 'apps\server\.clipsync.pid'
$stopped = $false

if (Test-Path $pidFile) {
  $pidText = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
  if ($pidText -match '^\d+$') {
    $proc = Get-Process -Id ([int]$pidText) -ErrorAction SilentlyContinue
    if ($proc -and $proc.Name -eq 'bun') {
      Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
      Write-Host "Stopped ClipSync process (PID $pidText)."
      $stopped = $true
    }
  }
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
}

if (-not $stopped) {
  $candidates = Get-CimInstance Win32_Process -Filter "Name='bun.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*clipboard-lokal*apps*server*src*index.ts*' }
  foreach ($c in $candidates) {
    Stop-Process -Id $c.ProcessId -Force -ErrorAction SilentlyContinue
    Write-Host "Stopped ClipSync process (PID $($c.ProcessId))."
    $stopped = $true
  }
}

if (-not $stopped) {
  Write-Host 'ClipSync is not running.'
}
