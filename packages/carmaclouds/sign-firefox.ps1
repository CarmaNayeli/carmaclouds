<#
.SYNOPSIS
    Builds and signs the CarmaClouds Firefox extension via Mozilla (web-ext sign).

.DESCRIPTION
    Loads AMO API credentials from a .env file (or -ApiKey/-ApiSecret params),
    bumps the version (Mozilla rejects re-signing the same version), rebuilds the
    extension, and submits it to addons.mozilla.org on the listed channel, with the
    source code (git archive of HEAD, so commit first) and amo-metadata.json. When
    Mozilla approves it, the signed .xpi goes to ..\..\releases\ and to
    website/public/carmaclouds-firefox.xpi, and firefox-updates.json offers it.
    If the review takes longer than -ApprovalMinutes, run
    node ..\..\scripts\firefox-fetch-signed.mjs later. -Channel unlisted signs
    for self-hosting only, as versions up to 2.8.48 were.

.EXAMPLE
    .\sign-firefox.ps1
    # Reads creds from .env, bumps the patch version, builds, signs

.EXAMPLE
    .\sign-firefox.ps1 -Bump minor
    # Bump the minor version instead of patch (also: major, none)

.EXAMPLE
    .\sign-firefox.ps1 -ApiKey "user:12345:67" -ApiSecret "abc123..."
    # Pass credentials directly instead of using .env

.EXAMPLE
    .\sign-firefox.ps1 -SkipBuild
    # Sign the existing dist/ without rebuilding first
#>
param(
    [string]$ApiKey,
    [string]$ApiSecret,
    [string]$EnvFile = ".env",
    [ValidateSet("patch", "minor", "major", "none")]
    [string]$Bump = "patch",
    [switch]$SkipBuild,
    [ValidateSet("listed", "unlisted")]
    [string]$Channel = "listed",
    [int]$ApprovalMinutes = 20
)

$ErrorActionPreference = "Stop"

# Run from this script's own directory so relative paths resolve correctly.
Set-Location -Path $PSScriptRoot

# 1. Load credentials from .env unless passed explicitly.
if ((-not $ApiKey -or -not $ApiSecret) -and (Test-Path $EnvFile)) {
    Write-Host "Loading credentials from $EnvFile" -ForegroundColor Cyan
    foreach ($line in Get-Content $EnvFile) {
        $trimmed = $line.Trim()
        if ($trimmed -eq "" -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -lt 1) { continue }
        $name = $trimmed.Substring(0, $idx).Trim()
        $value = $trimmed.Substring($idx + 1).Trim().Trim('"')
        if ($name -eq "WEB_EXT_API_KEY" -and -not $ApiKey) { $ApiKey = $value }
        if ($name -eq "WEB_EXT_API_SECRET" -and -not $ApiSecret) { $ApiSecret = $value }
    }
}

# 2. Validate.
if (-not $ApiKey -or -not $ApiSecret -or
    $ApiKey -like "user:XXXXX*" -or $ApiSecret -eq "your-secret-here") {
    Write-Error "Missing AMO credentials. Fill in WEB_EXT_API_KEY and WEB_EXT_API_SECRET in '$EnvFile' (copy from .env.example) or pass -ApiKey / -ApiSecret. Get keys at https://addons.mozilla.org/developers/addon/api/key/"
    exit 1
}

# 3. Bump the version in every file that carries it (scripts/sync-versions.js has
#    the list). Mozilla rejects re-signing an already-signed version, so each
#    signed build needs a fresh number.
if ($Bump -ne "none") {
    node ..\..\scripts\sync-versions.js $Bump
    if ($LASTEXITCODE -ne 0) { Write-Error "Version bump failed."; exit 1 }
}

# 4. Build (unless skipped).
if (-not $SkipBuild) {
    Write-Host "Building extension..." -ForegroundColor Cyan
    node build.js
    if ($LASTEXITCODE -ne 0) { Write-Error "Build failed."; exit 1 }
}

# 5. Sign. web-ext reads these env vars automatically.
$env:WEB_EXT_API_KEY = $ApiKey
$env:WEB_EXT_API_SECRET = $ApiSecret

$version = (Get-Content ..\..\package.json -Raw | ConvertFrom-Json).version
$releasesDir = Join-Path $PSScriptRoot "..\..\releases"
New-Item -ItemType Directory -Force $releasesDir | Out-Null
$signArgs = @("web-ext", "sign", "--source-dir=dist", "--artifacts-dir=$releasesDir", "--channel=$Channel")
if ($Channel -eq "listed") {
    # The source must match dist/, so it is the committed tree the build came from.
    $paths = @("..\..\packages", "..\..\build-tools", "..\..\scripts", "..\..\package.json", "..\..\package-lock.json")
    $dirty = @(git diff --name-only HEAD -- @paths) + @(git ls-files --others --exclude-standard -- @paths) | Where-Object { $_ }
    if ($dirty) { Write-Error "Commit the release first: the source sent to Mozilla is git archive HEAD.`n$dirty"; exit 1 }
    $source = Join-Path $releasesDir "carmaclouds-$version-source.zip"
    git -C ..\.. archive --format=zip -o $source HEAD
    if ($LASTEXITCODE -ne 0) { Write-Error "Could not make the source archive."; exit 1 }
    $signArgs += @("--amo-metadata=amo-metadata.json", "--upload-source-code=$source", "--approval-timeout=$($ApprovalMinutes * 60000)")
}

Write-Host "Submitting $version to Mozilla ($Channel channel)..." -ForegroundColor Cyan
npx @signArgs
$signExit = $LASTEXITCODE

# 6. Clean up secrets from the session.
Remove-Item Env:WEB_EXT_API_KEY, Env:WEB_EXT_API_SECRET -ErrorAction SilentlyContinue

# 7. Publish this version's signed .xpi on the website. A listed version waits for Mozilla's
#    review; if that outlasts -ApprovalMinutes, web-ext stops waiting but the submission stands.
$signed = Get-ChildItem -Path $releasesDir -Filter "*-$version.xpi" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $signed) {
    if ($Channel -eq "listed") {
        Write-Host "Submitted $version; Mozilla hasn't approved it yet. Once it has, run: node ..\..\scripts\firefox-fetch-signed.mjs" -ForegroundColor Yellow
        exit 2
    }
    Write-Error "Signing failed (exit $signExit). See output above."
    exit 1
}
$newest = $signed
if ($newest) {
    $dest = Join-Path $PSScriptRoot "website\public\carmaclouds-firefox.xpi"
    # build.js syncs to the repo-root website/, so resolve that path too.
    $repoWebsite = Join-Path $PSScriptRoot "..\..\website\public\carmaclouds-firefox.xpi"
    $target = if (Test-Path (Split-Path $repoWebsite)) { $repoWebsite } else { $dest }
    Copy-Item $newest.FullName $target -Force
    Write-Host "Published signed xpi to $target" -ForegroundColor Green
    # Tell installed copies about the new version.
    node ..\..\scripts\firefox-updates.js
    if ($LASTEXITCODE -ne 0) { Write-Error "Could not write firefox-updates.json."; exit 1 }
}

Write-Host "Done. Signed .xpi is in the releases/ folder." -ForegroundColor Green
