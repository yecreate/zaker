# Opens the Store package the way the Store would leave it, and sees whether Zaker's window comes.
# It isn't signed yet, so it is unpacked and registered from its folder, as Windows allows developers to.
#
#     try-store.ps1 Zaker-store.msix
param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = 'Stop'

$folder = Join-Path $env:TEMP 'zaker-store'
if (Test-Path $folder) { Remove-Item $folder -Recurse -Force }
$tool = Get-Item 'C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\makeappx.exe' | Select-Object -Last 1
& $tool.FullName unpack /p $Package /d $folder /o | Out-Null
if ($LASTEXITCODE) { throw 'The package could not be unpacked.' }

$unlock = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
if (-not (Test-Path $unlock)) { New-Item $unlock | Out-Null }
Set-ItemProperty $unlock AllowDevelopmentWithoutDevLicense 1 -Type DWord
Add-AppxPackage -Register (Join-Path $folder 'AppxManifest.xml')
$app = Get-AppxPackage JoeLabs.ZakerFocus
Write-Output "$($app.PackageFamilyName) $($app.Version)"
try {
    if ($app.PackageFamilyName -ne 'JoeLabs.ZakerFocus_4dv2epya2j8x2') { throw 'This is not the name in Partner Center.' }
    Start-Process explorer.exe "shell:AppsFolder\$($app.PackageFamilyName)!Zaker"
    $title = ''
    foreach ($try in 1..60) {
        Start-Sleep 1
        $title = (Get-Process zaker -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Select-Object -First 1).MainWindowTitle
        if ($title) { break }
    }
    if (-not $title) { throw 'No window came.' }
    Write-Output "ok    its window opens: $title"
    Start-Sleep 5
    if (-not (Get-Process zaker -ErrorAction SilentlyContinue)) { throw 'It closed again.' }
    Write-Output 'ok    it stays open'
} finally {
    Get-Process zaker -ErrorAction SilentlyContinue | Stop-Process -Force
    Remove-AppxPackage $app.PackageFullName
}
