# Builds the browser and runs every test. The three browser tests run side by side, each with its own data.
param([string]$Out = (Join-Path $env:TEMP 'quillion-browser-tests'), [switch]$NoBuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
New-Item -ItemType Directory -Force $Out | Out-Null
$u = (Resolve-Path $Out).Path.Replace('\', '/')
Get-Process 'Quillion Browser' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root\app\*" } | ForEach-Object { [void]$_.CloseMainWindow(); [void]$_.WaitForExit(6000) }
Start-Sleep 1
if (-not $NoBuild) { & "$root\build.ps1" -Test }
$a = & "$PSScriptRoot\start.ps1" -Data "$Out\qb-a" -Fresh -Port 9333
$b = & "$PSScriptRoot\start.ps1" -Data "$Out\qb-b" -Fresh -Port 9334
$run = { param($dir, $port, $list) $env:PORT = $port; Set-Location $dir; cmd /c "node $list 2>&1" }
$jobs = @(
  Start-Job -Name browse -ScriptBlock $run -ArgumentList $PSScriptRoot, 9333, "browse.mjs $a $u"
  Start-Job -Name customize -ScriptBlock $run -ArgumentList $PSScriptRoot, 9334, "customize.mjs $b $u $u/qb-b"
  Start-Job -Name life -ScriptBlock $run -ArgumentList $PSScriptRoot, 9335, "life.mjs $u"
)
foreach ($j in $jobs) { "== $($j.Name)"; Receive-Job $j -Wait }
Get-Process -Id $a, $b -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }
