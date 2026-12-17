[CmdletBinding()]
param(
    [ValidateSet("", "patch", "minor", "major")] [string]$Bump = "",
    [string]$SetVersion = "",
    [string]$Repo = "",
    [string]$RemoteUrl = "https://github.com/2087331977-code/2d_dice.git",
    [string]$Branch = "main",
    [string]$CommitMessage = "",
    [string]$LocalModulesDir = "",
    [switch]$LocalOnly,
    [switch]$SkipLocalInstall,
    [switch]$NoTag
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $Root

function Assert-ExitCode([string]$Step) {
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed with exit code $LASTEXITCODE"
    }
}

try {
    if ($Bump -and $SetVersion) { throw "Use either -Bump or -SetVersion." }
    if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw "Python 3.11+ was not found on PATH." }

    $pkgArgs = @("tools/package_release.py", "--verify")
    if ($Bump) { $pkgArgs += @("--bump", $Bump) }
    if ($SetVersion) { $pkgArgs += @("--set-version", $SetVersion) }
    if ($Repo) { $pkgArgs += @("--repo", $Repo) }
    if (-not $SkipLocalInstall) {
        $pkgArgs += "--install-local"
        if ($LocalModulesDir) { $pkgArgs += @("--local-modules-dir", $LocalModulesDir) }
    }
    & python @pkgArgs
    Assert-ExitCode "Package build"

    $module = Get-Content -LiteralPath (Join-Path $Root "module.json") -Raw -Encoding UTF8 | ConvertFrom-Json
    $version = $module.version
    $manifestUrl = $module.manifest
    $downloadUrl = $module.download
    $repoUrl = $module.url

    if (-not $LocalOnly) {
        if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw "Git was not found on PATH." }
        & git rev-parse --is-inside-work-tree | Out-Null
        Assert-ExitCode "Git work tree check"

        $remotes = @(& git remote)
        Assert-ExitCode "Git remote list"
        if ($remotes -notcontains "origin") {
            & git remote add origin $RemoteUrl
            Assert-ExitCode "Add origin"
        }
        elseif ($PSBoundParameters.ContainsKey("RemoteUrl")) {
            & git remote set-url origin $RemoteUrl
            Assert-ExitCode "Update origin"
        }

        & git add -A
        Assert-ExitCode "Stage changes"
        & git diff --cached --quiet
        if ($LASTEXITCODE -eq 1) {
            $msg = if ($CommitMessage) { $CommitMessage } else { "release: v$version" }
            & git commit -m $msg
            Assert-ExitCode "Commit changes"
        }
        elseif ($LASTEXITCODE -ne 0) { Assert-ExitCode "Inspect staged changes" }

        if (-not $NoTag) {
            & git tag -f "v$version"
            Assert-ExitCode "Create tag"
        }
        & git push -u origin "HEAD:$Branch"
        Assert-ExitCode "Push branch"
        if (-not $NoTag) {
            & git push origin "refs/tags/v$version" --force
            Assert-ExitCode "Push tag"
        }
    }

    Write-Host "Version: $version"
    Write-Host "Repository: $repoUrl"
    Write-Host "Release ZIP: $downloadUrl"
    Write-Host "Foundry Manifest URL: $manifestUrl"
    if ($LocalOnly) { Write-Host "Local package and installation step complete." }
    else { Write-Host "Pushed to GitHub; the release workflow will publish or update the Release." }
    exit 0
}
catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
