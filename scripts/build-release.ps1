[CmdletBinding()]
param(
    [string]$Version = "",
    [string]$NodePath = "",
    [switch]$SkipZip
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $scriptDir
Set-Location $root

function Write-Utf8NoBom {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Content
    )
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Write-Utf8Bom {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Content
    )
    $utf8 = New-Object System.Text.UTF8Encoding($true)
    [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Copy-Required {
    param(
        [Parameter(Mandatory = $true)][string]$Source,
        [Parameter(Mandatory = $true)][string]$Destination
    )
    if (-not (Test-Path -LiteralPath $Source)) {
        throw "Required file not found: $Source"
    }
    Copy-Item -LiteralPath $Source -Destination $Destination -Force
}

if ([string]::IsNullOrWhiteSpace($Version)) {
    $packageJson = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $Version = [string]$packageJson.version
}
$Version = $Version.Trim().TrimStart('v')
if ($Version -notmatch '^\d+\.\d+\.\d+([\-+][0-9A-Za-z\.\-]+)?$') {
    throw "Invalid version '$Version'. Expected something like 1.0.0."
}

if ([string]::IsNullOrWhiteSpace($NodePath)) {
    $nodeCommand = Get-Command node -ErrorAction Stop
    $NodePath = $nodeCommand.Source
}
$NodePath = (Resolve-Path -LiteralPath $NodePath).Path
if (-not (Test-Path -LiteralPath $NodePath)) {
    throw "Node executable not found: $NodePath"
}

$nodeVersion = (& $NodePath --version).Trim()
$nodeVersionNumber = $nodeVersion.TrimStart('v')
$nodeArch = (& $NodePath -p "process.arch").Trim()
if ($nodeArch -notin @('x64', 'arm64')) {
    throw "Unsupported Node architecture: $nodeArch"
}

$numericVersion = $nodeVersionNumber -replace '[^0-9\.].*$', ''
if ([version]$numericVersion -lt [version]'18.0.0') {
    throw "Node.js 18+ is required, found $nodeVersion."
}

$now = Get-Date
$buildDate = $now.ToString('yyyy-MM-dd HH:mm:ss')
$builtAtUtc = $now.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')

$commit = 'unknown'
$dirty = $false
$sourceUrl = 'https://github.com/lizhiyan2006/MuralWall'
try {
    $commit = (git -C $root rev-parse --short HEAD 2>$null).Trim()
    if ([string]::IsNullOrWhiteSpace($commit)) { $commit = 'unknown' }
    $status = git -C $root status --porcelain 2>$null
    $dirty = [bool]$status
    $remoteUrl = (git -C $root config --get remote.origin.url 2>$null).Trim()
    if ($remoteUrl -match 'github\.com[:/](?<slug>[^/]+/[^/]+?)(?:\.git)?$') {
        $sourceUrl = "https://github.com/$($Matches['slug'])"
    }
} catch {
    $commit = 'unknown'
    $dirty = $false
}
if ($dirty) {
    Write-Warning 'The working tree has uncommitted changes. The package contains the current working tree.'
}

$distDir = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $distDir | Out-Null

$stageName = "MuralWall-v$Version-win-$nodeArch"
$stageDir = Join-Path $distDir $stageName
$resolvedDist = [System.IO.Path]::GetFullPath($distDir).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
$resolvedStage = [System.IO.Path]::GetFullPath($stageDir)
if (-not $resolvedStage.StartsWith($resolvedDist + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'Refusing to clean a staging directory outside dist.'
}
if (Test-Path -LiteralPath $stageDir) {
    Remove-Item -LiteralPath $stageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $stageDir | Out-Null

$appDir = Join-Path $stageDir 'app'
$runtimeDir = Join-Path $stageDir 'runtime'
$appPublicDir = Join-Path $appDir 'public'
$appScriptsDir = Join-Path $appDir 'scripts'
New-Item -ItemType Directory -Path $appDir, $runtimeDir, $appScriptsDir | Out-Null

Copy-Required -Source (Join-Path $root 'server.js') -Destination $appDir
Copy-Required -Source (Join-Path $root 'package.json') -Destination $appDir
Copy-Required -Source (Join-Path $root 'README.md') -Destination $appDir
Copy-Required -Source (Join-Path $root 'GITHUB-PAGES.md') -Destination $appDir
Copy-Required -Source (Join-Path $root 'screenshot-final.png') -Destination $appDir
Copy-Required -Source (Join-Path $root 'LICENSE') -Destination $stageDir
Copy-Required -Source (Join-Path $root 'scripts\get-displays.ps1') -Destination $appScriptsDir

$publicSource = Join-Path $root 'public'
if (-not (Test-Path -LiteralPath $publicSource)) {
    throw 'public directory is missing.'
}
Copy-Item -LiteralPath $publicSource -Destination $appPublicDir -Recurse -Force

Copy-Required -Source $NodePath -Destination (Join-Path $runtimeDir 'node.exe')

$nodeDir = Split-Path -Parent $NodePath
$nodeLicenseSource = $null
foreach ($candidate in @(
    (Join-Path $nodeDir 'LICENSE'),
    (Join-Path $nodeDir 'LICENSE.md'),
    (Join-Path (Split-Path -Parent $nodeDir) 'LICENSE')
)) {
    if (Test-Path -LiteralPath $candidate) {
        $nodeLicenseSource = $candidate
        break
    }
}
$nodeLicenseTarget = Join-Path $runtimeDir 'LICENSE-node.txt'
if ($nodeLicenseSource) {
    Copy-Item -LiteralPath $nodeLicenseSource -Destination $nodeLicenseTarget -Force
} else {
    Write-Host 'Node LICENSE not found locally; downloading from nodejs.org...'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $licenseUrl = "https://raw.githubusercontent.com/nodejs/node/v$nodeVersionNumber/LICENSE"
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $licenseUrl -OutFile $nodeLicenseTarget -TimeoutSec 45
    } catch {
        throw "Could not obtain the Node.js license. Add a LICENSE file next to node.exe or check the network. $($_.Exception.Message)"
    }
}

$runtimeReadme = @"
MURAL bundled Node.js runtime
=============================

Node.js: $nodeVersion
Architecture: $nodeArch
Source: https://nodejs.org/
License: see LICENSE-node.txt

This runtime is bundled so the portable release runs without a system-wide
Node.js installation. You do not need to run node.exe directly.
"@
Write-Utf8NoBom -Path (Join-Path $runtimeDir 'README.txt') -Content (($runtimeReadme -replace "`r?`n", "`r`n") + "`r`n")

$launcher = @'
@echo off
setlocal
title MURAL - Multi-display wallpaper studio
cd /d "%~dp0"
set "NODE_OPTIONS="

if not exist "runtime\node.exe" (
  echo.
  echo  [ERROR] runtime\node.exe is missing.
  echo  Please extract the complete ZIP, not only this launcher.
  echo.
  pause
  exit /b 1
)

if not exist "app\server.js" (
  echo.
  echo  [ERROR] app\server.js is missing.
  echo  Please extract the complete ZIP and keep the app folder.
  echo.
  pause
  exit /b 1
)

echo.
echo  MURAL - portable edition
echo  Browser: http://127.0.0.1:4173
echo  Close this window to stop the local server.
echo.
"runtime\node.exe" "app\server.js" --open

if errorlevel 1 (
  echo.
  echo  MURAL stopped with an error.
  pause
)
'@
Write-Utf8NoBom -Path (Join-Path $stageDir 'MuralWall.cmd') -Content (($launcher -replace "`r?`n", "`r`n") + "`r`n")

$readmeTemplate = Join-Path $root 'scripts\release\README-zh.txt'
if (-not (Test-Path -LiteralPath $readmeTemplate)) {
    throw 'Release README template is missing.'
}
$readme = [System.IO.File]::ReadAllText($readmeTemplate, [System.Text.Encoding]::UTF8)
$readme = $readme.Replace('{{VERSION}}', $Version).
    Replace('{{ARCH}}', $nodeArch).
    Replace('{{NODE_VERSION}}', $nodeVersionNumber).
    Replace('{{BUILD_DATE}}', $buildDate).
    Replace('{{COMMIT}}', $commit)
Write-Utf8Bom -Path (Join-Path $stageDir 'README.txt') -Content $readme

$notesTemplate = Join-Path $root 'RELEASE_NOTES.md'
if (-not (Test-Path -LiteralPath $notesTemplate)) {
    throw 'RELEASE_NOTES.md is missing.'
}
$releaseNotes = [System.IO.File]::ReadAllText($notesTemplate, [System.Text.Encoding]::UTF8)
$releaseNotes = $releaseNotes.Replace('{{VERSION}}', $Version).
    Replace('{{ARCH}}', $nodeArch).
    Replace('{{NODE_VERSION}}', $nodeVersionNumber).
    Replace('{{BUILD_DATE}}', $buildDate).
    Replace('{{COMMIT}}', $commit)
Write-Utf8NoBom -Path (Join-Path $stageDir 'RELEASE_NOTES.md') -Content $releaseNotes
Write-Utf8NoBom -Path (Join-Path $distDir 'RELEASE_NOTES.md') -Content $releaseNotes

$metadata = [ordered]@{
    name = 'MURAL'
    displayName = 'MURAL'
    version = $Version
    platform = "windows-$nodeArch"
    nodeVersion = $nodeVersionNumber
    commit = $commit
    dirty = $dirty
    builtAt = $builtAtUtc
    source = $sourceUrl
    entrypoint = 'MuralWall.cmd'
}
$metadataJson = ($metadata | ConvertTo-Json -Depth 4) + "`r`n"
Write-Utf8NoBom -Path (Join-Path $stageDir 'version.json') -Content $metadataJson

if (-not $SkipZip) {
    $zipName = "$stageName.zip"
    $zipPath = Join-Path $distDir $zipName
    if (Test-Path -LiteralPath $zipPath) {
        Remove-Item -LiteralPath $zipPath -Force
    }
    Write-Host "Compressing $zipName ..."
    Compress-Archive -Path $stageDir -DestinationPath $zipPath -CompressionLevel Optimal
    $hash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $shaPath = "$zipPath.sha256"
    Write-Utf8NoBom -Path $shaPath -Content ("$hash  $zipName`r`n")
    $sizeMb = [Math]::Round((Get-Item -LiteralPath $zipPath).Length / 1MB, 2)
    Write-Host ''
    Write-Host 'Release package created.'
    Write-Host "  Stage: $stageDir"
    Write-Host "  ZIP:   $zipPath"
    Write-Host "  Size:  $sizeMb MB"
    Write-Host "  SHA256: $hash"
    Write-Host "  Notes:  $(Join-Path $distDir 'RELEASE_NOTES.md')"
} else {
    Write-Host "Release staging directory created: $stageDir"
}
