<#
.SYNOPSIS
  Builds KinGuard for Windows into installer\out\ (self-contained win-x64, no .NET install needed on the child PC).
.EXAMPLE
  .\build.ps1                      # Release build + Core tests
  .\build.ps1 -SkipTests
#>
[CmdletBinding()]
param(
  [string]$Configuration = 'Release',
  [switch]$SkipTests
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out  = Join-Path $PSScriptRoot 'out'

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw 'Install the .NET 8 SDK first: https://dotnet.microsoft.com/download/dotnet/8.0' }

if (-not $SkipTests) {
  dotnet test (Join-Path $root 'tests\KinGuard.Core.Tests') -c $Configuration
  if ($LASTEXITCODE -ne 0) { throw 'Core tests failed' }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
foreach ($proj in 'KinGuard.Service', 'KinGuard.Tray') {
  dotnet publish (Join-Path $root "src\$proj\$proj.csproj") -c $Configuration -r win-x64 --self-contained true `
    -p:PublishSingleFile=false -p:DebugType=none -o $out
  if ($LASTEXITCODE -ne 0) { throw "publish $proj failed" }
}
Copy-Item (Join-Path $PSScriptRoot 'install.ps1'), (Join-Path $PSScriptRoot 'uninstall.ps1'), (Join-Path $PSScriptRoot 'KinGuard.Common.ps1') $out
Write-Host "Built into $out. Next: run install.ps1 from that folder as Administrator." -ForegroundColor Green
