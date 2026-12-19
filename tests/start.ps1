# Starts the built browser with its own test data and a DevTools port, then prints its process id.
param([string]$Data, [switch]$Fresh, [int]$Port = 9333, [string[]]$Open)
$ErrorActionPreference = 'Stop'
if ($Fresh -and (Test-Path $Data)) { Remove-Item $Data -Recurse -Force }
# Use the second screen when there is one, so the tests do not cover what you are doing.
Add-Type -AssemblyName System.Windows.Forms
$other = [Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary } | Select-Object -First 1
if ($other -and -not (Test-Path "$Data\window.json")) {
  New-Item -ItemType Directory -Force $Data | Out-Null
  $w = $other.WorkingArea
  "{`"x`":$($w.X + 10),`"y`":$($w.Y + 10),`"w`":$([Math]::Min(1270, $w.Width - 20)),`"h`":$([Math]::Min(820, $w.Height - 20))}" | Set-Content "$Data\window.json" -Encoding ASCII
}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows"
$p = Start-Process "$PSScriptRoot\..\app\Quillion Browser.exe" -ArgumentList (@('--data', "`"$Data`"") + @($Open | Where-Object { $_ })) -PassThru
$p.Id
