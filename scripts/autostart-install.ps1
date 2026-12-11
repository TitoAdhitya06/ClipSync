$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$rootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$serverEntry = Join-Path $rootDir 'apps\server\src\index.ts'
$startupDir = [Environment]::GetFolderPath('Startup')
$startupVbsPath = Join-Path $startupDir 'ClipSync.vbs'
$startMenuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'ClipSync'
$startHiddenVbs = Join-Path $PSScriptRoot 'start-hidden.vbs'
$stopHiddenVbs = Join-Path $PSScriptRoot 'stop-hidden.vbs'
$openHiddenVbs = Join-Path $PSScriptRoot 'open-hidden.vbs'
$bgStopScript = Join-Path $PSScriptRoot 'bg-stop.ps1'
$openScript = Join-Path $PSScriptRoot 'open-clipsync.ps1'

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

$bunExe = Resolve-BunExe

# Stop any running instance first so we launch a clean instance
& $bgStopScript | Out-Null

$startVbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "$rootDir"
shell.Run """$bunExe"" --smol run ""$serverEntry""", 0, False
"@
Set-Content -Path $startHiddenVbs -Value $startVbsContent -Encoding ASCII
Set-Content -Path $startupVbsPath -Value $startVbsContent -Encoding ASCII

$stopVbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""$bgStopScript""", 0, False
"@
Set-Content -Path $stopHiddenVbs -Value $stopVbsContent -Encoding ASCII

$openVbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""$openScript""", 0, False
"@
Set-Content -Path $openHiddenVbs -Value $openVbsContent -Encoding ASCII

if (-not (Test-Path $startMenuDir)) {
  New-Item -ItemType Directory -Path $startMenuDir -Force | Out-Null
}

$wsh = New-Object -ComObject WScript.Shell

$openShortcut = $wsh.CreateShortcut((Join-Path $startMenuDir 'Open ClipSync.lnk'))
$openShortcut.TargetPath = 'wscript.exe'
$openShortcut.Arguments = "`"$openHiddenVbs`""
$openShortcut.WorkingDirectory = $rootDir
$openShortcut.Description = 'Open ClipSync in browser (starts background server if stopped)'
$openShortcut.Save()

$startShortcut = $wsh.CreateShortcut((Join-Path $startMenuDir 'Start ClipSync.lnk'))
$startShortcut.TargetPath = 'wscript.exe'
$startShortcut.Arguments = "`"$startHiddenVbs`""
$startShortcut.WorkingDirectory = $rootDir
$startShortcut.Description = 'Start ClipSync silently in the background'
$startShortcut.Save()

$stopShortcut = $wsh.CreateShortcut((Join-Path $startMenuDir 'Stop ClipSync.lnk'))
$stopShortcut.TargetPath = 'wscript.exe'
$stopShortcut.Arguments = "`"$stopHiddenVbs`""
$stopShortcut.WorkingDirectory = $rootDir
$stopShortcut.Description = 'Stop ClipSync background server'
$stopShortcut.Save()

& (Join-Path $PSScriptRoot 'bg-start.ps1')

Write-Host ''
Write-Host "Startup script : $startupVbsPath"
Write-Host "Start Menu     : $startMenuDir"
