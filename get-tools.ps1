# Downloads the build tools from Microsoft into the "tools" folder. Nothing is installed in Windows.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$sdk = '10.0.405'
$webview = '1.0.4402.50'
$tools = Join-Path $PSScriptRoot 'tools'
New-Item -ItemType Directory -Force $tools | Out-Null

if (-not (Test-Path "$tools\dotnet\dotnet.exe")) {
    'Downloading the .NET SDK (about 300 MB)...'
    Invoke-WebRequest "https://builds.dotnet.microsoft.com/dotnet/Sdk/$sdk/dotnet-sdk-$sdk-win-x64.zip" -OutFile "$tools\sdk.zip" -UseBasicParsing
    $releases = (Invoke-RestMethod 'https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json').releases
    $file = ($releases.sdks | Where-Object { $_.version -eq $sdk } | Select-Object -First 1).files | Where-Object { $_.name -eq 'dotnet-sdk-win-x64.zip' }
    if (-not $file -or (Get-FileHash "$tools\sdk.zip" -Algorithm SHA512).Hash -ne $file.hash) { throw 'The downloaded SDK is damaged.' }
    Expand-Archive "$tools\sdk.zip" "$tools\dotnet"
    Remove-Item "$tools\sdk.zip"
}
if (-not (Test-Path "$tools\webview2\lib")) {
    'Downloading WebView2 (about 10 MB)...'
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$webview/microsoft.web.webview2.$webview.nupkg" -OutFile "$tools\wv2.zip" -UseBasicParsing
    Expand-Archive "$tools\wv2.zip" "$tools\webview2"
    Remove-Item "$tools\wv2.zip"
    if ((Get-AuthenticodeSignature "$tools\webview2\lib\net462\Microsoft.Web.WebView2.Core.dll").Status -ne 'Valid') { throw 'The WebView2 files are not signed by Microsoft.' }
}
'Ready. Now run build.ps1.'
