<#
.SYNOPSIS
  Read-only harness audit for the script-timeline repository.

.DESCRIPTION
  Collects every check before reporting, so one broken file cannot hide the rest.

  The script body is ASCII-only on purpose: Windows PowerShell 5.1 decodes
  BOM-less script files as ANSI, so literal Chinese would be corrupted on some
  machines. Chinese anchors inside project files are matched with code points
  (\uXXXX regex escapes and [char] code points). Every project file is read with
  -Encoding UTF8 explicitly, because package.json and the docs are UTF-8 without
  BOM.

  Levels:
    PASS - the invariant holds.
    WARN - fact drift a human must decide (ledger drift, quality gaps, orphans).
    FAIL - the audit itself cannot trust its inputs (missing document, unparsable
           JSON, broken index link, legacy harness path).

  Acknowledged deviations:
    A decision in docs/DECISIONS.md may carry a line "audit-ack: <id>". The audit
    then turns the matching check from WARN into PASS and names the ack. This is
    how a deliberate, user-decided state stops being reported as drift.

  Categories: baseline, authority, ledger, documents, tests.

  Exit code: 0 by default; 1 when any FAIL exists; with -Strict, 1 when any WARN
  exists as well.

.PARAMETER RepoRoot
  Repository root. Defaults to the repository this skill lives in.

.PARAMETER Strict
  Treat WARN as failure.
#>
param(
  [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path,
  [switch]$Strict
)

$ErrorActionPreference = 'Stop'

# ------------------------------------------------------------------ result model
$results = New-Object System.Collections.ArrayList
$categoryOrder = @('baseline', 'authority', 'ledger', 'documents', 'tests')

function Add-Result([string]$Category, [string]$Level, [string]$Message) {
  [void]$results.Add([pscustomobject]@{ Category = $Category; Level = $Level; Message = $Message })
}
function Add-Pass([string]$Category, [string]$Message) { Add-Result $Category 'PASS' $Message }
function Add-Warn([string]$Category, [string]$Message) { Add-Result $Category 'WARN' $Message }
function Add-Fail([string]$Category, [string]$Message) { Add-Result $Category 'FAIL' $Message }

function Read-Text([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
  return [string](Get-Content -LiteralPath $Path -Raw -Encoding UTF8)
}

# Builds a Chinese anchor from code points so this file stays pure ASCII.
function Get-Anchor([int[]]$Codes) {
  return (-join ($Codes | ForEach-Object { [char]$_ }))
}

$reStatus = '(?m)^' + (Get-Anchor 0x72B6, 0x6001, 0xFF1A) + '\s*([A-Za-z]+)'          # status line
$reCurrentPlan = (Get-Anchor 0x5F53, 0x524D, 0x89C4, 0x5212, 0xFF1A) + '\s*([A-Za-z0-9]+)'      # current plan
$fullColon = [char]0xFF1A
$fieldType = Get-Anchor 0x7C7B, 0x578B                                                     # type
$fieldRecordPhase = Get-Anchor 0x6240, 0x5C5E, 0x9636, 0x6BB5                              # owning phase
$fieldCorePrinciple = Get-Anchor 0x670D, 0x52A1, 0x7684, 0x6838, 0x5FC3, 0x7406, 0x5FF5   # served core principle
$fieldTaskSchedule = Get-Anchor 0x4EFB, 0x52A1, 0x8C03, 0x5EA6                             # task schedule
$fieldCurrentPhase = Get-Anchor 0x5F53, 0x524D, 0x9636, 0x6BB5                             # current phase
$fieldCurrentTask = Get-Anchor 0x5F53, 0x524D, 0x6D3B, 0x52A8, 0x4EFB, 0x52A1             # current active task
$fieldPhaseName = Get-Anchor 0x9636, 0x6BB5, 0x540D, 0x79F0                                # phase name
$fieldDynamicAuthority = Get-Anchor 0x52A8, 0x6001, 0x72B6, 0x6001, 0x6743, 0x5A01       # dynamic-state authority
$valueThisFile = Get-Anchor 0x672C, 0x6587, 0x4EF6                                          # this file
$valueNone = Get-Anchor 0x65E0                                                               # none

$secUserTask = Get-Anchor 0x7528, 0x6237, 0x4EFB, 0x52A1                                    # user task
$secScope = Get-Anchor 0x4FEE, 0x6539, 0x8303, 0x56F4                                        # scope
$secNonGoal = Get-Anchor 0x975E, 0x76EE, 0x6807                                              # non-goals
$secAcceptance = Get-Anchor 0x9A8C, 0x6536, 0x6B65, 0x9AA4                                  # acceptance steps
$secRollback = Get-Anchor 0x5931, 0x8D25, 0x4E0E, 0x56DE, 0x6EDA, 0x65B9, 0x5F0F            # failure and rollback
$secRollbackAlt = Get-Anchor 0x56DE, 0x6EDA, 0x65B9, 0x5F0F                                  # rollback (legacy heading)
$secResult = Get-Anchor 0x5B9E, 0x9645, 0x7ED3, 0x679C                                      # actual result
$secChangeList = Get-Anchor 0x5177, 0x4F53, 0x6539, 0x52A8, 0x6E05, 0x5355                  # change list
$secGitAuth = Get-Anchor 0x6388, 0x6743                                                      # git authorization

function Test-Section([string]$Text, [string]$Name) {
  if ([string]::IsNullOrEmpty($Text)) { return $false }
  # Heading must contain the anchor; "## Git <auth anchor>" satisfies the auth anchor.
  return [bool]([regex]::IsMatch($Text, '(?m)^##[^\r\n]*' + [regex]::Escape($Name)))
}

function Get-Field([string]$Text, [string]$Name) {
  if ([string]::IsNullOrEmpty($Text)) { return $null }
  $pattern = '(?m)^' + [regex]::Escape($Name + $fullColon) + '\s*([^\r\n]+?)\s*$'
  $match = [regex]::Match($Text, $pattern)
  if (-not $match.Success) { return $null }
  return $match.Groups[1].Value.Trim()
}

$repo = [System.IO.Path]::GetFullPath($RepoRoot)
Write-Output "Repository: $repo"
if (-not (Test-Path -LiteralPath $repo -PathType Container)) {
  Write-Output "[FAIL] repository root does not exist: $repo"
  exit 1
}

# ------------------------------------------------------------------ acknowledged deviations
$decisionsText = Read-Text (Join-Path $repo 'docs/DECISIONS.md')
$ackIds = @()
if ($decisionsText) {
  $ackIds = @([regex]::Matches($decisionsText, 'audit-ack:\s*([a-z0-9-]+)') |
    ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)
}
function Test-Ack([string]$Id) { return ($ackIds -contains $Id) }

# ------------------------------------------------------------------ baseline
if (Get-Command git -ErrorAction SilentlyContinue) {
  # Windows PowerShell 5.1 turns redirected native stderr into ErrorRecords,
  # which $ErrorActionPreference='Stop' would surface as a terminating error.
  # A non-git directory (or a fixture repo) must not break the whole audit.
  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $head = (& git -C $repo rev-parse --short HEAD 2>$null)
    $gitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }
  if ($gitCode -ne 0 -or -not $head) {
    Add-Warn 'baseline' 'git baseline unavailable: not a git work tree, or no commits yet'
  }
  else {
    Write-Output "Git HEAD: $head"
    Write-Output 'Git status:'
    & git -C $repo status --short
    Add-Pass 'baseline' 'git baseline read (read-only)'
  }
}
else {
  Add-Warn 'baseline' 'git baseline unavailable: git not found on PATH'
}

$packageVersion = $null
$packageText = Read-Text (Join-Path $repo 'package.json')
if ($null -eq $packageText) {
  Add-Fail 'baseline' 'package.json missing'
}
else {
  try {
    $package = $packageText | ConvertFrom-Json
    $packageVersion = [string]$package.version
    Add-Pass 'baseline' "package.json parsed (version $packageVersion)"
  }
  catch {
    Add-Fail 'baseline' "package.json is not valid JSON: $($_.Exception.Message)"
  }
}

$changelogText = Read-Text (Join-Path $repo 'docs/CHANGELOG.md')
if ($null -eq $changelogText) {
  Add-Warn 'baseline' 'docs/CHANGELOG.md missing; version sources cannot be compared'
}
elseif ($null -ne $packageVersion) {
  $changelogVersion = [regex]::Match($changelogText, '(?m)^##\s*v?(\d+\.\d+\.\d+)')
  if (-not $changelogVersion.Success) {
    Add-Warn 'baseline' 'docs/CHANGELOG.md has no version heading to compare'
  }
  elseif ($changelogVersion.Groups[1].Value -ne $packageVersion) {
    if (Test-Ack 'version-source') {
      Add-Pass 'baseline' ("version sources intentionally differ until 1.0.0 (audit-ack: version-source; package.json=$packageVersion, CHANGELOG=v$($changelogVersion.Groups[1].Value))")
    }
    else {
      Add-Warn 'baseline' "version source mismatch: package.json=$packageVersion CHANGELOG=v$($changelogVersion.Groups[1].Value)"
    }
  }
  else {
    Add-Pass 'baseline' "version sources agree (v$packageVersion)"
  }
}

$jsDir = Join-Path $repo 'js'
if (Test-Path -LiteralPath $jsDir -PathType Container) {
  Write-Output 'Core file sizes:'
  Get-ChildItem -LiteralPath $jsDir -File | Sort-Object Length -Descending |
    ForEach-Object { Write-Output ("{0,10}  {1}" -f $_.Length, $_.Name) }
}

# ------------------------------------------------------------------ documents
$required = @(
  'AGENTS.md',
  'docs/PROJECT.md',
  'docs/CURRENT_STATE.md',
  'docs/ARCHITECTURE.md',
  'docs/DATA_CONTRACT.md',
  'docs/INTERACTION_CONTRACTS.md',
  'docs/TESTING.md',
  'docs/DECISIONS.md',
  'docs/HARNESS_USAGE.md',
  'docs/changes/INDEX.md'
)
$missing = @($required | Where-Object { -not (Test-Path -LiteralPath (Join-Path $repo $_)) })
if ($missing.Count -gt 0) {
  Add-Fail 'documents' ("missing engineering documents: " + ($missing -join ', '))
}
else {
  Add-Pass 'documents' ("all {0} required engineering documents present" -f $required.Count)
}

# The AGENTS.md document map must cover every docs/*.md and must not point anywhere dead.
$agentsText = Read-Text (Join-Path $repo 'AGENTS.md')
$docsDir = Join-Path $repo 'docs'
$mapPaths = @()
if ($null -eq $agentsText) {
  Add-Fail 'documents' 'AGENTS.md missing; document map cannot be checked'
}
elseif (Test-Path -LiteralPath $docsDir -PathType Container) {
  $mapPaths = @([regex]::Matches($agentsText, '`docs/[^`\s]+\.md`') |
    ForEach-Object { $_.Value.Trim('`') } |
    Where-Object { $_ -notmatch '\*' } |
    Select-Object -Unique)
  $rootDocs = @(Get-ChildItem -LiteralPath $docsDir -Filter '*.md' -File)
  $orphans = @($rootDocs | ForEach-Object { 'docs/' + $_.Name } | Where-Object { $mapPaths -notcontains $_ })
  if ($orphans.Count -gt 0) {
    Add-Warn 'documents' ("documents missing from the AGENTS.md map: " + ($orphans -join ', '))
  }
  else {
    Add-Pass 'documents' ("all {0} docs/*.md are covered by the AGENTS.md map" -f $rootDocs.Count)
  }
  $brokenMap = @($mapPaths | Where-Object { -not (Test-Path -LiteralPath (Join-Path $repo $_)) })
  if ($brokenMap.Count -gt 0) {
    Add-Fail 'documents' ("AGENTS.md map points to missing files: " + ($brokenMap -join ', '))
  }
  else {
    Add-Pass 'documents' ("all {0} mapped documents exist" -f $mapPaths.Count)
  }
}

# Every nested documentation directory must have a local README or INDEX that
# names each Markdown file directly contained in that directory. This makes the
# map recursive without forcing AGENTS.md to list every historical record.
if (Test-Path -LiteralPath $docsDir -PathType Container) {
  $recursiveIssues = 0
  foreach ($dir in @(Get-ChildItem -LiteralPath $docsDir -Directory -Recurse)) {
    $localDocs = @(Get-ChildItem -LiteralPath $dir.FullName -Filter '*.md' -File)
    if ($localDocs.Count -eq 0) { continue }
    $guides = @($localDocs | Where-Object { $_.Name -eq 'README.md' -or $_.Name -eq 'INDEX.md' })
    if ($guides.Count -eq 0) {
      Add-Warn 'documents' ("nested docs directory has no README.md or INDEX.md: " + $dir.FullName.Substring($repo.Length + 1))
      $recursiveIssues++
      continue
    }
    if ($dir.Parent.FullName -eq $docsDir) {
      $guidePaths = @($guides | ForEach-Object { $_.FullName.Substring($repo.Length + 1).Replace('\', '/') })
      $rootReachable = @($guidePaths | Where-Object { $mapPaths -contains $_ }).Count -gt 0
      if (-not $rootReachable) {
        Add-Warn 'documents' ("top-level nested docs directory is not reachable from the AGENTS.md map: " + $dir.FullName.Substring($repo.Length + 1).Replace('\', '/'))
        $recursiveIssues++
      }
    }
    $guideText = (($guides | ForEach-Object { Read-Text $_.FullName }) -join "`n")
    $unmappedLocal = @($localDocs |
      Where-Object { $_.Name -ne 'README.md' -and $_.Name -ne 'INDEX.md' } |
      Where-Object { $guideText -notmatch [regex]::Escape($_.Name) } |
      ForEach-Object { $_.FullName.Substring($repo.Length + 1).Replace('\', '/') })
    if ($unmappedLocal.Count -gt 0) {
      Add-Warn 'documents' ("nested documents missing from their local map: " + ($unmappedLocal -join ', '))
      $recursiveIssues++
    }
  }
  if ($recursiveIssues -eq 0) {
    Add-Pass 'documents' 'recursive documentation maps cover all nested Markdown files and top-level subtrees are reachable'
  }
}

# Exactly one document may claim current dynamic-state authority, and it must be
# docs/CURRENT_STATE.md. Other documents may describe their own static scope.
if (Test-Path -LiteralPath $docsDir -PathType Container) {
  $claimPattern = '(?m)^' + [regex]::Escape($fieldDynamicAuthority + $fullColon) + '\s*' + [regex]::Escape($valueThisFile) + '\s*$'
  $authorityClaims = @()
  foreach ($doc in @(Get-ChildItem -LiteralPath $docsDir -Filter '*.md' -File -Recurse)) {
    $docText = Read-Text $doc.FullName
    if ($docText -and [regex]::IsMatch($docText, $claimPattern)) {
      $authorityClaims += $doc.FullName.Substring($repo.Length + 1).Replace('\', '/')
    }
  }
  if ($authorityClaims.Count -ne 1) {
    Add-Fail 'authority' ("expected exactly one dynamic-state authority claim, found {0}: {1}" -f $authorityClaims.Count, ($authorityClaims -join ', '))
  }
  elseif ($authorityClaims[0] -ne 'docs/CURRENT_STATE.md') {
    Add-Fail 'authority' ("dynamic-state authority must be docs/CURRENT_STATE.md, found " + $authorityClaims[0])
  }
  else {
    Add-Pass 'authority' 'docs/CURRENT_STATE.md is the only dynamic-state authority'
  }
}

$legacyPattern = 'docs/implementation|implementation-card-template'
$scanTargets = @((Join-Path $repo 'AGENTS.md'), (Join-Path $repo '.agents'), (Join-Path $repo 'docs'))
$scanFiles = @()
foreach ($target in $scanTargets) {
  if (Test-Path -LiteralPath $target -PathType Container) {
    $scanFiles += @(Get-ChildItem -LiteralPath $target -Recurse -File |
      Where-Object { $_.Extension -eq '.md' -or $_.Extension -eq '.yaml' -or $_.Extension -eq '.yml' })
  }
  elseif (Test-Path -LiteralPath $target -PathType Leaf) {
    $scanFiles += @(Get-Item -LiteralPath $target)
  }
}
if ($scanFiles.Count -eq 0) {
  Add-Warn 'documents' 'no harness documents found to scan for legacy paths'
}
else {
  $legacyHits = @($scanFiles | Select-String -Pattern $legacyPattern -List)
  if ($legacyHits.Count -gt 0) {
    Add-Fail 'documents' ("legacy harness paths remain: " + (($legacyHits | ForEach-Object { $_.Path }) -join ', '))
  }
  else {
    Add-Pass 'documents' ("no legacy harness paths in {0} scanned documents" -f $scanFiles.Count)
  }
}

# Every test path named by TESTING.md must still exist.
$testingText = Read-Text (Join-Path $repo 'docs/TESTING.md')
if ($null -ne $testingText) {
  $testingRefs = @([regex]::Matches($testingText, 'tests/[A-Za-z0-9._-]+\.(?:js|ps1)') |
    ForEach-Object { $_.Value } | Select-Object -Unique)
  $missingRefs = @($testingRefs | Where-Object { -not (Test-Path -LiteralPath (Join-Path $repo $_)) })
  if ($missingRefs.Count -gt 0) {
    Add-Warn 'documents' ("docs/TESTING.md references missing files: " + ($missingRefs -join ', '))
  }
  else {
    Add-Pass 'documents' ("all {0} test paths referenced by TESTING.md exist" -f $testingRefs.Count)
  }
}

# ------------------------------------------------------------------ ledger
$changesDir = Join-Path $repo 'docs/changes'
$indexText = Read-Text (Join-Path $changesDir 'INDEX.md')
if ($null -eq $indexText) {
  Add-Fail 'ledger' 'docs/changes/INDEX.md missing; ledger cannot be checked'
}
else {
  $rootRecords = @()
  if (Test-Path -LiteralPath $changesDir -PathType Container) {
    $rootRecords = @(Get-ChildItem -LiteralPath $changesDir -Filter '*.md' -File |
      Where-Object { $_.Name -match '^(R\d{3})-' })
  }

  $rootRows = @{}
  $reRow = '^\|\s*\[([A-Za-z0-9]+)\]\(([^)]+)\)\s*\|\s*([A-Za-z]+)\s*\|'
  foreach ($line in ($indexText -split "`r?`n")) {
    $row = [regex]::Match($line, $reRow)
    if ($row.Success) {
      $id = $row.Groups[1].Value
      $rootRows[$id] = [pscustomobject]@{
        Id     = $id
        File   = $row.Groups[2].Value
        Status = $row.Groups[3].Value.ToUpper()
        Dir    = $changesDir
      }
    }
  }

  $archiveDir = Join-Path $changesDir 'archive'
  $archiveRecords = @()
  $archiveRows = @{}
  if (Test-Path -LiteralPath $archiveDir -PathType Container) {
    $eraDirs = @(Get-ChildItem -LiteralPath $archiveDir -Directory)
    foreach ($era in $eraDirs) {
      $eraIndexPath = Join-Path $era.FullName 'INDEX.md'
      $eraIndexText = Read-Text $eraIndexPath
      if ($null -eq $eraIndexText) {
        Add-Fail 'ledger' ("archive era " + $era.Name + " is missing INDEX.md")
        continue
      }
      $eraRelPath = 'archive/' + $era.Name + '/INDEX.md'
      if ($indexText -notmatch [regex]::Escape($eraRelPath)) {
        Add-Fail 'ledger' ("root INDEX.md does not navigate to archive era: " + $eraRelPath)
      }

      $eraRecords = @(Get-ChildItem -LiteralPath $era.FullName -Filter '*.md' -File |
        Where-Object { $_.Name -match '^(\d{3}|R\d{3})-' })
      $archiveRecords += $eraRecords

      $thisEraRows = @{}
      foreach ($line in ($eraIndexText -split "`r?`n")) {
        $row = [regex]::Match($line, $reRow)
        if ($row.Success) {
          $id = $row.Groups[1].Value
          $thisEraRows[$id] = [pscustomobject]@{
            Id     = $id
            File   = $row.Groups[2].Value
            Status = $row.Groups[3].Value.ToUpper()
            Dir    = $era.FullName
            Era    = $era.Name
          }
        }
      }

      $unregisteredEra = @()
      foreach ($record in $eraRecords) {
        $idMatch = [regex]::Match($record.Name, '^(\d{3}|R\d{3})-')
        if ($idMatch.Success) {
          $id = $idMatch.Groups[1].Value
          if (-not $thisEraRows.ContainsKey($id)) { $unregisteredEra += $record.Name }
        }
      }
      if ($unregisteredEra.Count -gt 0) {
        Add-Warn 'ledger' ("archive era " + $era.Name + " records not registered in its INDEX.md: " + ($unregisteredEra -join ', '))
      }

      foreach ($id in $thisEraRows.Keys) {
        $row = $thisEraRows[$id]
        $target = Join-Path $era.FullName $row.File
        if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
          Add-Fail 'ledger' ("archive era " + $era.Name + " INDEX.md row $id points to missing file: " + $row.File)
        }
        $archiveRows[$id] = $row
      }
    }
  }

  $wronglyRegistered = @()
  foreach ($id in $rootRows.Keys) {
    if ($archiveRows.ContainsKey($id)) {
      $wronglyRegistered += $id
    }
    elseif ($id -match '^\d{3}$') {
      $wronglyRegistered += $id
    }
  }
  if ($wronglyRegistered.Count -gt 0) {
    Add-Fail 'ledger' ("archived record(s) registered in root INDEX.md: " + ($wronglyRegistered -join ', '))
  }

  $allIds = @{}
  $duplicateIds = @()
  foreach ($id in $rootRows.Keys) {
    if ($allIds.ContainsKey($id)) { $duplicateIds += $id }
    else { $allIds[$id] = 'root' }
  }
  foreach ($id in $archiveRows.Keys) {
    if ($allIds.ContainsKey($id)) { $duplicateIds += $id }
    else { $allIds[$id] = 'archive' }
  }
  if ($duplicateIds.Count -gt 0) {
    Add-Fail 'ledger' ("duplicate record ID detected: " + ($duplicateIds -join ', '))
  }

  $unregisteredRoot = @()
  foreach ($record in $rootRecords) {
    $idMatch = [regex]::Match($record.Name, '^(R\d{3})-')
    if ($idMatch.Success) {
      $id = $idMatch.Groups[1].Value
      if (-not $rootRows.ContainsKey($id)) { $unregisteredRoot += $record.Name }
    }
  }
  if ($unregisteredRoot.Count -gt 0) {
    Add-Warn 'ledger' ("change records not registered in INDEX.md: " + ($unregisteredRoot -join ', '))
  }

  $allRecords = @($rootRecords) + @($archiveRecords)
  $allRows = @{}
  foreach ($k in $rootRows.Keys) { $allRows[$k] = $rootRows[$k] }
  foreach ($k in $archiveRows.Keys) { $allRows[$k] = $archiveRows[$k] }

  if ($unregisteredRoot.Count -eq 0 -and ($archiveRecords.Count -eq 0 -or $unregisteredEra.Count -eq 0)) {
    Add-Pass 'ledger' ("all {0} change records registered in their owning index ({1} active, {2} archived)" -f $allRecords.Count, $rootRecords.Count, $archiveRecords.Count)
  }

  $statusMismatch = 0
  foreach ($id in ($allRows.Keys | Sort-Object)) {
    $row = $allRows[$id]
    $target = Join-Path $row.Dir $row.File
    if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
      if ($rootRows.ContainsKey($id)) {
        Add-Fail 'ledger' "INDEX.md row $id points to a missing file: $($row.File)"
      }
      continue
    }
    $recordText = Read-Text $target
    if ([string]::IsNullOrEmpty($recordText)) {
      Add-Warn 'ledger' "change record $id is empty or unreadable"
      continue
    }
    $statusMatch = [regex]::Match($recordText, $reStatus)
    if (-not $statusMatch.Success) {
      Add-Warn 'ledger' "change record $id has no parseable status line"
      continue
    }
    $recordStatus = $statusMatch.Groups[1].Value.ToUpper()
    if ($recordStatus -ne $row.Status) {
      $statusMismatch++
      Add-Warn 'ledger' "status mismatch for $id : INDEX.md=$($row.Status) record=$recordStatus"
    }
  }
  if ($statusMismatch -eq 0) { Add-Pass 'ledger' 'index statuses match their record files' }

  $qualityIssues = 0
  foreach ($record in $allRecords) {
    $idMatch = [regex]::Match($record.Name, '^(\d{3}|R\d{3})-')
    $id = if ($idMatch.Success) { $idMatch.Groups[1].Value } else { $record.Name }
    $recordText = Read-Text $record.FullName
    if ([string]::IsNullOrEmpty($recordText)) {
      Add-Warn 'ledger' "change record $id is empty or unreadable"
      $qualityIssues++
      continue
    }
    $statusMatch = [regex]::Match($recordText, $reStatus)
    if (-not $statusMatch.Success) {
      Add-Warn 'ledger' "change record $id has no parseable status line"
      $qualityIssues++
      continue
    }
    $status = $statusMatch.Groups[1].Value.ToUpper()
    if (@('OPEN', 'IMPLEMENTABLE', 'DONE') -notcontains $status) {
      Add-Warn 'ledger' "change record $id has an unknown status: $status"
      $qualityIssues++
      continue
    }
    $missingFields = @()
    foreach ($field in @($fieldType, $fieldRecordPhase, $fieldCorePrinciple)) {
      $value = Get-Field $recordText $field
      if ([string]::IsNullOrWhiteSpace($value)) { $missingFields += $field }
    }
    if ($missingFields.Count -gt 0) {
      Add-Warn 'ledger' ("change record $id is missing required fields: " + ($missingFields -join ', '))
      $qualityIssues++
    }
    $missingSections = @()
    foreach ($section in @($secUserTask, $secScope, $secGitAuth)) {
      if (-not (Test-Section $recordText $section)) { $missingSections += $section }
    }
    if (-not ((Test-Section $recordText $secRollback) -or (Test-Section $recordText $secRollbackAlt))) {
      $missingSections += $secRollback
    }
    if ($status -eq 'OPEN' -or $status -eq 'IMPLEMENTABLE') {
      foreach ($section in @($secNonGoal, $secAcceptance)) {
        if (-not (Test-Section $recordText $section)) { $missingSections += $section }
      }
    }
    if ($status -eq 'DONE') {
      foreach ($section in @($secResult, $secChangeList)) {
        if (-not (Test-Section $recordText $section)) { $missingSections += $section }
      }
    }
    if ($missingSections.Count -gt 0) {
      Add-Warn 'ledger' ("change record $id is missing required sections: " + ($missingSections -join ', '))
      $qualityIssues++
    }
  }
  if ($qualityIssues -eq 0) {
    Add-Pass 'ledger' ("all {0} change records pass the quality check" -f $allRecords.Count)
  }

  if ([regex]::IsMatch($indexText, $reCurrentPlan)) {
    Add-Fail 'authority' 'INDEX.md still declares a current plan; dynamic scheduling belongs only in CURRENT_STATE.md'
  }
  else {
    Add-Pass 'authority' 'INDEX.md contains navigation only and does not declare a current plan'
  }

  $currentStateText = Read-Text (Join-Path $repo 'docs/CURRENT_STATE.md')
  $architectureText = Read-Text (Join-Path $repo 'docs/ARCHITECTURE.md')
  $currentPhase = Get-Field $currentStateText $fieldCurrentPhase
  $currentTask = Get-Field $currentStateText $fieldCurrentTask

  if ([string]::IsNullOrWhiteSpace($currentPhase)) {
    Add-Fail 'authority' 'CURRENT_STATE.md has no parseable current phase'
  }
  elseif ([string]::IsNullOrWhiteSpace($architectureText)) {
    Add-Fail 'authority' 'ARCHITECTURE.md cannot be read to validate the current phase'
  }
  else {
    $phasePattern = '(?m)^' + [regex]::Escape($fieldPhaseName + $fullColon) + '\s*([^\r\n]+?)\s*$'
    $phaseNames = @([regex]::Matches($architectureText, $phasePattern) | ForEach-Object { $_.Groups[1].Value.Trim() })
    if ($phaseNames -notcontains $currentPhase) {
      Add-Fail 'authority' ("current phase is not defined by ARCHITECTURE.md: " + $currentPhase)
    }
    else {
      Add-Pass 'authority' ("current phase is defined by ARCHITECTURE.md: " + $currentPhase)
    }
  }

  if ([string]::IsNullOrWhiteSpace($currentTask)) {
    Add-Fail 'authority' 'CURRENT_STATE.md has no parseable current active task'
  }
  elseif ($currentTask -eq $valueNone) {
    Add-Pass 'authority' 'CURRENT_STATE.md explicitly declares no active task'
  }
  elseif ($currentTask -match '^\d{3}$') {
    Add-Fail 'authority' ("archived record $currentTask cannot be the active task")
  }
  elseif ($currentTask -notmatch '^R\d{3}$') {
    Add-Fail 'authority' ("CURRENT_STATE.md has an invalid active task value: " + $currentTask)
  }
  else {
    $activeRecords = @($rootRecords | Where-Object { $_.Name -match "^$currentTask-" })
    if ($activeRecords.Count -ne 1) {
      Add-Fail 'authority' "active task $currentTask does not map to exactly one change record"
    }
    else {
      $activeText = Read-Text $activeRecords[0].FullName
      $activePhase = Get-Field $activeText $fieldRecordPhase
      $activePrinciple = Get-Field $activeText $fieldCorePrinciple
      $activeSchedule = Get-Field $activeText $fieldTaskSchedule
      if ($activePhase -ne $currentPhase) {
        Add-Fail 'authority' "active task $currentTask belongs to '$activePhase', not current phase '$currentPhase'"
      }
      else {
        Add-Pass 'authority' "active task $currentTask belongs to the current phase"
      }
      if ([string]::IsNullOrWhiteSpace($activePrinciple)) {
        Add-Fail 'authority' "active task $currentTask does not declare the core principle it serves"
      }
      else {
        Add-Pass 'authority' "active task $currentTask declares the core principle it serves"
      }
      if ($activeSchedule -eq 'DEFERRED') {
        Add-Fail 'authority' "deferred task $currentTask cannot be the active task"
      }
      else {
        Add-Pass 'authority' "active task $currentTask is not deferred"
      }
    }
  }

  $ledgerReadme = Join-Path $changesDir 'README.md'
  if (Test-Path -LiteralPath $ledgerReadme -PathType Leaf) {
    Add-Pass 'ledger' 'change ledger README present'
  }
  else {
    Add-Warn 'ledger' 'docs/changes/README.md missing; ledger rules are undocumented'
  }
}

$template = Join-Path $repo '.agents/skills/script-timeline-maintainer/assets/change-record-template.md'
if (Test-Path -LiteralPath $template -PathType Leaf) {
  Add-Pass 'ledger' 'change record template present'
}
else {
  Add-Fail 'ledger' 'change record template missing'
}

# ------------------------------------------------------------------ tests
# Markdown guidance may use UTF-8, but C0 controls other than line endings make
# paths and identifiers silently unreadable (for example, "\\b" becoming BS).
$markdownFiles = @()
$agentsPath = Join-Path $repo 'AGENTS.md'
if (Test-Path -LiteralPath $agentsPath -PathType Leaf) { $markdownFiles += Get-Item -LiteralPath $agentsPath }
if (Test-Path -LiteralPath $docsDir -PathType Container) {
  $markdownFiles += @(Get-ChildItem -LiteralPath $docsDir -Filter '*.md' -File -Recurse)
}
$skillRoot = Join-Path $repo '.agents/skills/script-timeline-maintainer'
if (Test-Path -LiteralPath $skillRoot -PathType Container) {
  $markdownFiles += @(Get-ChildItem -LiteralPath $skillRoot -Filter '*.md' -File -Recurse)
}
$controlIssues = @()
foreach ($file in @($markdownFiles | Sort-Object FullName -Unique)) {
  $bytes = [System.IO.File]::ReadAllBytes($file.FullName)
  $badCount = 0
  for ($i = 0; $i -lt $bytes.Length; $i++) {
    $value = $bytes[$i]
    if ($value -ge 32 -or $value -eq 10) { continue }
    if ($value -eq 13 -and $i + 1 -lt $bytes.Length -and $bytes[$i + 1] -eq 10) { continue }
    $badCount++
  }
  if ($badCount -gt 0) {
    $relative = $file.FullName.Substring($repo.Length + 1).Replace('\', '/')
    $controlIssues += ("{0} ({1} illegal control byte(s))" -f $relative, $badCount)
  }
}
if ($controlIssues.Count -gt 0) {
  Add-Fail 'documents' ("Markdown files contain illegal control bytes: " + ($controlIssues -join ', '))
}
else {
  Add-Pass 'documents' 'Markdown guidance contains no illegal control bytes'
}

# Harness scripts must stay ASCII-only. Windows PowerShell 5.1 decodes BOM-less
# scripts as ANSI, and a trailing multi-byte character can swallow the line
# break, silently merging the next line into a comment.
$scriptDir = Join-Path $repo '.agents/skills/script-timeline-maintainer/scripts'
if (Test-Path -LiteralPath $scriptDir -PathType Container) {
  $nonAsciiScripts = @()
  foreach ($file in @(Get-ChildItem -LiteralPath $scriptDir -Filter '*.ps1' -File)) {
    $bytes = [System.IO.File]::ReadAllBytes($file.FullName)
    $start = 0
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { $start = 3 }
    $badBytes = 0
    for ($i = $start; $i -lt $bytes.Length; $i++) { if ($bytes[$i] -gt 127) { $badBytes++ } }
    if ($badBytes -gt 0) { $nonAsciiScripts += ("{0} ({1} non-ASCII bytes)" -f $file.Name, $badBytes) }
  }
  if ($nonAsciiScripts.Count -gt 0) {
    Add-Warn 'tests' ("harness scripts are not ASCII-only: " + ($nonAsciiScripts -join ', '))
  }
  else {
    Add-Pass 'tests' 'all harness scripts are ASCII-only'
  }
}

$runChecksPath = Join-Path $repo '.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1'
$runChecksText = Read-Text $runChecksPath
$testsDir = Join-Path $repo 'tests'
if ($null -eq $runChecksText) {
  Add-Fail 'tests' 'run-checks.ps1 missing'
}
elseif (-not (Test-Path -LiteralPath $testsDir -PathType Container)) {
  Add-Warn 'tests' 'tests directory missing; test registration cannot be checked'
}
else {
  # Commented-out registrations must not count as registered.
  $runChecksEffective = (($runChecksText -split "`r?`n") | Where-Object { $_ -notmatch '^\s*#' }) -join "`n"
  $testFiles = @(Get-ChildItem -LiteralPath $testsDir -Filter '*-test.js' -File)
  $unregisteredTests = @($testFiles |
    Where-Object { $runChecksEffective -notmatch [regex]::Escape($_.Name) } |
    ForEach-Object { $_.Name })
  if ($unregisteredTests.Count -gt 0) {
    Add-Warn 'tests' ("tests not registered in run-checks.ps1: " + ($unregisteredTests -join ', '))
  }
  else {
    Add-Pass 'tests' ("all {0} *-test.js files registered in run-checks.ps1" -f $testFiles.Count)
  }
}

# ------------------------------------------------------------------ summary
$passCount = @($results | Where-Object { $_.Level -eq 'PASS' }).Count
$warnCount = @($results | Where-Object { $_.Level -eq 'WARN' }).Count
$failCount = @($results | Where-Object { $_.Level -eq 'FAIL' }).Count

Write-Output ''
Write-Output '==== Harness audit ===='
foreach ($category in $categoryOrder) {
  $items = @($results | Where-Object { $_.Category -eq $category })
  if ($items.Count -eq 0) { continue }
  Write-Output ("--- {0} ---" -f $category)
  foreach ($item in $items) {
    Write-Output ("[{0}] {1}" -f $item.Level, $item.Message)
  }
}
Write-Output ''
if ($ackIds.Count -gt 0) {
  Write-Output ("Acknowledged deviations: " + ($ackIds -join ', '))
}
Write-Output ("Summary: PASS={0} WARN={1} FAIL={2}" -f $passCount, $warnCount, $failCount)

if ($failCount -gt 0) {
  Write-Output 'Audit failed: resolve every FAIL item before continuing.'
  exit 1
}
if ($Strict -and $warnCount -gt 0) {
  Write-Output 'Strict audit failed: every WARN item must be resolved or acknowledged.'
  exit 1
}
Write-Output 'Audit passed.'
exit 0
