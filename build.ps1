# Builds Quillion Browser into the "app" folder. Use -Test to run the logic tests as well.
param([switch]$Test)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dotnet = Join-Path $root 'tools\dotnet\dotnet.exe'
$csc = Get-ChildItem (Join-Path $root 'tools\dotnet\sdk\*\Roslyn\bincore\csc.dll') -ErrorAction SilentlyContinue | Select-Object -First 1
$wv = Join-Path $root 'tools\webview2'
if (-not $csc -or -not (Test-Path $wv)) { throw 'Build tools are missing. Run get-tools.ps1 first.' }
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$fw = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs = 'mscorlib','System','System.Core','System.Drawing','System.Windows.Forms','System.Web.Extensions' | ForEach-Object { "-r:$fw\$_.dll" }
$common = '-nologo','-noconfig','-nostdlib','-langversion:latest','-optimize','-platform:x64','-warn:4'

if ($Test) {
    $out = Join-Path $root 'tests\bin'
    New-Item -ItemType Directory -Force $out | Out-Null
    & $dotnet $csc.FullName @common @refs '-target:exe' "-out:$out\Tests.exe" "$root\src\Logic.cs" "$root\tests\Tests.cs"
    if ($LASTEXITCODE) { throw 'Building the tests failed.' }
    & "$out\Tests.exe"
    if ($LASTEXITCODE) { throw 'Tests failed.' }
}

$app = Join-Path $root 'app'
New-Item -ItemType Directory -Force $app | Out-Null
$wvRefs = 'Core','WinForms' | ForEach-Object { "-r:$wv\lib\net462\Microsoft.Web.WebView2.$_.dll" }
$icon = Join-Path $root 'src\icon.ico'
& $dotnet $csc.FullName @common @refs @wvRefs '-target:winexe' "-win32icon:$icon" "-win32manifest:$root\src\app.manifest" "-out:$app\Quillion Browser.exe" (Get-ChildItem "$root\src\*.cs").FullName
if ($LASTEXITCODE) { throw 'Building the browser failed.' }
Copy-Item "$root\src\app.config" "$app\Quillion Browser.exe.config" -Force
Copy-Item "$wv\lib\net462\Microsoft.Web.WebView2.Core.dll", "$wv\lib\net462\Microsoft.Web.WebView2.WinForms.dll", "$wv\runtimes\win-x64\native\WebView2Loader.dll" $app -Force
Copy-Item "$wv\LICENSE.txt" "$app\WebView2-LICENSE.txt" -Force
if (Test-Path "$app\ui") { Remove-Item "$app\ui" -Recurse -Force }
Copy-Item "$root\ui" "$app\ui" -Recurse
Copy-Item "$root\src\blocklist.txt" $app -Force
'Built: {0} ({1:N1} MB)' -f "$app\Quillion Browser.exe", ((Get-ChildItem $app -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)
