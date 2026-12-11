$ProgressPreference = 'SilentlyContinue'

$startupDir = [Environment]::GetFolderPath('Startup')
$startupVbsPath = Join-Path $startupDir 'ClipSync.vbs'
$startMenuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'ClipSync'

& (Join-Path $PSScriptRoot 'bg-stop.ps1')

if (Test-Path $startupVbsPath) {
  Remove-Item -Force $startupVbsPath -ErrorAction SilentlyContinue
  Write-Host "Removed Startup script: $startupVbsPath"
} else {
  Write-Host 'Startup script was not installed.'
}

if (Test-Path $startMenuDir) {
  Remove-Item -Recurse -Force $startMenuDir -ErrorAction SilentlyContinue
  Write-Host "Removed Start Menu shortcuts: $startMenuDir"
}
