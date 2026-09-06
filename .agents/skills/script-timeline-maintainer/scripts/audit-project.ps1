param([string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path)
$ErrorActionPreference = 'Stop'
$repo = [System.IO.Path]::GetFullPath($RepoRoot)
Write-Output "Repository: $repo"
Write-Output "Git HEAD: $(git -C $repo rev-parse --short HEAD)"
Write-Output 'Git status:'
git -C $repo status --short
$package = Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json
Write-Output "package.json version: $($package.version)"
Write-Output 'Core file sizes:'
Get-ChildItem -LiteralPath (Join-Path $repo 'js') -File | Sort-Object Length -Descending | Select-Object Name, Length
$required = @('AGENTS.md','docs/PROJECT.md','docs/CURRENT_STATE.md','docs/ARCHITECTURE.md','docs/DATA_CONTRACT.md','docs/INTERACTION_CONTRACTS.md','docs/TESTING.md','docs/DECISIONS.md','docs/HARNESS_USAGE.md','docs/changes/INDEX.md')
Write-Output 'Required engineering documents:'
foreach ($relative in $required) {
  $exists = Test-Path -LiteralPath (Join-Path $repo $relative)
  Write-Output ("{0}: {1}" -f $relative, $(if ($exists) { 'OK' } else { 'MISSING' }))
}

$indexPath = Join-Path $repo 'docs/changes/INDEX.md'
$indexText = Get-Content -LiteralPath $indexPath -Raw
$currentMatch = [regex]::Match($indexText, '当前规划：\s*(\d+)')
if (-not $currentMatch.Success) { throw 'docs/changes/INDEX.md does not declare 当前规划' }
$currentId = $currentMatch.Groups[1].Value
$currentRecord = Get-ChildItem -LiteralPath (Join-Path $repo 'docs/changes') -Filter "$currentId-*.md" -File
if ($currentRecord.Count -ne 1) { throw "Expected exactly one current change record for $currentId" }
Write-Output "Current change record: $($currentRecord.Name)"

$template = Join-Path $repo '.agents/skills/script-timeline-maintainer/assets/change-record-template.md'
if (-not (Test-Path -LiteralPath $template)) { throw 'Missing change record template' }

$legacyRefs = rg -l --glob '*.md' --glob '*.yaml' 'docs/implementation|implementation-card-template' (Join-Path $repo 'AGENTS.md') (Join-Path $repo '.agents') (Join-Path $repo 'docs') 2>$null
if ($legacyRefs) { throw "Legacy harness paths remain: $($legacyRefs -join ', ')" }
Write-Output 'Harness routes: OK'
