<#
.SYNOPSIS
  Self-test for audit-project.ps1 using throwaway fixture repositories.

.DESCRIPTION
  The audit script is the harness guard, so it needs its own regression check.
  This script builds minimal fixture repositories in the system temp directory,
  runs the real audit script against them, and asserts what it must detect:

    clean                -> exit 0, no FAIL, no drift
    drift                -> unregistered record, status mismatch, version mismatch,
                            unregistered test
    quality              -> record missing required sections, unknown status value
    orphan               -> docs/*.md missing from the AGENTS.md map
    broken link          -> index row pointing at a missing file (FAIL)
    commented test       -> a commented-out registration does not count
    missing test ref     -> TESTING.md referencing a nonexistent file
    ack                  -> audit-ack turns the version WARN into PASS
    authority            -> phase/task/core/deferred/unique-authority invariants
    no active task       -> an explicit empty activity is valid
    recursive map        -> nested orphan documents are detected
    current plan         -> INDEX may not own dynamic scheduling
    strict               -> -Strict exits 1 when WARN exists
    archived active      -> archived numeric record cannot be active task
    disconnected archive -> archive era not reachable from root INDEX
    duplicate ID         -> duplicate record ID across eras fails
    wrong tier index     -> archived record in root index fails
    unregistered R       -> unregistered R record fails

  ASCII-only on purpose: Windows PowerShell 5.1 decodes BOM-less scripts as ANSI,
  so Chinese anchors are built from code points at runtime.

.PARAMETER AuditScript
  Path to audit-project.ps1. Defaults to the sibling script.
#>
param(
  [string]$AuditScript = (Join-Path $PSScriptRoot 'audit-project.ps1')
)

$ErrorActionPreference = 'Stop'
$script:failures = 0

function Anchor([int[]]$Codes) { return (-join ($Codes | ForEach-Object { [char]$_ })) }

$planAnchor = Anchor 0x5F53, 0x524D, 0x89C4, 0x5212, 0xFF1A              # current plan anchor
$statusAnchor = Anchor 0x72B6, 0x6001, 0xFF1A                            # status line
$fullColon = [char]0xFF1A
$fieldType = Anchor 0x7C7B, 0x578B
$fieldRecordPhase = Anchor 0x6240, 0x5C5E, 0x9636, 0x6BB5
$fieldCorePrinciple = Anchor 0x670D, 0x52A1, 0x7684, 0x6838, 0x5FC3, 0x7406, 0x5FF5
$fieldTaskSchedule = Anchor 0x4EFB, 0x52A1, 0x8C03, 0x5EA6
$fieldCurrentPhase = Anchor 0x5F53, 0x524D, 0x9636, 0x6BB5
$fieldCurrentTask = Anchor 0x5F53, 0x524D, 0x6D3B, 0x52A8, 0x4EFB, 0x52A1
$fieldPhaseName = Anchor 0x9636, 0x6BB5, 0x540D, 0x79F0
$fieldDynamicAuthority = Anchor 0x52A8, 0x6001, 0x72B6, 0x6001, 0x6743, 0x5A01
$valueThisFile = Anchor 0x672C, 0x6587, 0x4EF6
$valueNone = Anchor 0x65E0
$secUserTask = Anchor 0x7528, 0x6237, 0x4EFB, 0x52A1                     # user task
$secScope = Anchor 0x4FEE, 0x6539, 0x8303, 0x56F4                        # scope
$secResult = Anchor 0x5B9E, 0x9645, 0x7ED3, 0x679C                       # actual result
$secChangeList = Anchor 0x5177, 0x4F53, 0x6539, 0x52A8, 0x6E05, 0x5355   # change list
$secRollback = Anchor 0x5931, 0x8D25, 0x4E0E, 0x56DE, 0x6EDA, 0x65B9, 0x5F0F  # rollback
$secGitAuth = Anchor 0x6388, 0x6743                                      # git authorization

function Assert-True {
  param([bool]$Condition, [string]$Message)
  if ($Condition) { Write-Output "[PASS] $Message" }
  else { Write-Output "[FAIL] $Message"; $script:failures++ }
}

function New-FixtureRepo {
  param(
    [string]$Root,
    [switch]$Drift,
    [switch]$Quality,
    [switch]$Orphan,
    [switch]$BrokenLink,
    [switch]$CommentedTest,
    [switch]$MissingTestRef,
    [switch]$Ack,
    [switch]$NonAsciiScript,
    [switch]$MissingStage,
    [switch]$MissingTask,
    [switch]$StageMismatch,
    [switch]$MissingCore,
    [switch]$DeferredActive,
    [switch]$DuplicateAuthority,
    [switch]$NoActiveTask,
    [switch]$NestedOrphan,
    [switch]$UnreachableTree,
    [switch]$CurrentPlan,
    [switch]$ArchivedActive,
    [switch]$DisconnectedArchive,
    [switch]$DuplicateId,
    [switch]$WrongTierIndex,
    [switch]$UnregisteredR,
    [switch]$ControlCharDoc
  )

  $dirs = @(
    'js',
    'docs/changes',
    'docs/changes/archive/foundation-000-016',
    '.agents/skills/script-timeline-maintainer/assets',
    '.agents/skills/script-timeline-maintainer/scripts',
    'tests'
  )
  foreach ($dir in $dirs) { New-Item -ItemType Directory -Path (Join-Path $Root $dir) -Force | Out-Null }

  $map = @(
    '`docs/PROJECT.md`', '`docs/CURRENT_STATE.md`', '`docs/ARCHITECTURE.md`',
    '`docs/DATA_CONTRACT.md`', '`docs/INTERACTION_CONTRACTS.md`', '`docs/TESTING.md`',
    '`docs/DECISIONS.md`', '`docs/CHANGELOG.md`', '`docs/HARNESS_USAGE.md`',
    '`docs/changes/README.md`', '`docs/changes/INDEX.md`'
  ) -join ' '
  Set-Content -LiteralPath (Join-Path $Root 'AGENTS.md') -Value "# fixture`n$map" -Encoding UTF8

  $requiredDocs = @(
    'docs/PROJECT.md', 'docs/CURRENT_STATE.md', 'docs/ARCHITECTURE.md',
    'docs/DATA_CONTRACT.md', 'docs/INTERACTION_CONTRACTS.md', 'docs/TESTING.md',
    'docs/DECISIONS.md', 'docs/HARNESS_USAGE.md'
  )
  foreach ($doc in $requiredDocs) {
    Set-Content -LiteralPath (Join-Path $Root $doc) -Value '# fixture' -Encoding UTF8
  }
  Set-Content -LiteralPath (Join-Path $Root 'js/a.js') -Value '// fixture' -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $Root 'package.json') -Value '{"name":"fixture","version":"1.0.0"}' -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $Root 'docs/CHANGELOG.md') -Value "## v1.0.0`nfixture" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $Root 'docs/changes/README.md') -Value '# ledger rules' -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $Root 'docs/changes/archive/README.md') -Value "# archive`n`n[era](foundation-000-016/INDEX.md)" -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $Root '.agents/skills/script-timeline-maintainer/assets/change-record-template.md') -Value '# template' -Encoding UTF8
  Set-Content -LiteralPath (Join-Path $Root 'tests/foo-test.js') -Value '// fixture' -Encoding ASCII

  $testing = "Tests: tests/foo-test.js`n"
  if ($MissingTestRef) { $testing += "tests/ghost-test.js`n" }
  Set-Content -LiteralPath (Join-Path $Root 'docs/TESTING.md') -Value $testing -Encoding UTF8

  $decisions = "# Decisions`n"
  if ($Ack) { $decisions += "## D-001`n- audit-ack: version-source`n" }
  Set-Content -LiteralPath (Join-Path $Root 'docs/DECISIONS.md') -Value $decisions -Encoding UTF8

  $phase = 'phase-a'
  $architecturePhase = if ($MissingStage) { 'phase-other' } else { $phase }
  Set-Content -LiteralPath (Join-Path $Root 'docs/ARCHITECTURE.md') -Value ("# architecture`n`n$fieldPhaseName$fullColon $architecturePhase") -Encoding UTF8
  $taskValue = 'R001'
  if ($MissingTask) { $taskValue = 'R999' }
  if ($NoActiveTask) { $taskValue = $valueNone }
  if ($ArchivedActive) { $taskValue = '000' }
  $currentState = "# current state`n`n$fieldDynamicAuthority$fullColon$valueThisFile`n$fieldCurrentPhase$fullColon$phase`n$fieldCurrentTask$fullColon$taskValue"
  Set-Content -LiteralPath (Join-Path $Root 'docs/CURRENT_STATE.md') -Value $currentState -Encoding UTF8

  $runChecks = "node tests/foo-test.js`n"
  if ($CommentedTest) {
    Set-Content -LiteralPath (Join-Path $Root 'tests/bar-test.js') -Value '// fixture' -Encoding ASCII
    $runChecks += "# node tests/bar-test.js`n"
  }
  Set-Content -LiteralPath (Join-Path $Root '.agents/skills/script-timeline-maintainer/scripts/run-checks.ps1') -Value $runChecks -Encoding UTF8
  if ($NonAsciiScript) {
    $badScript = '# ' + (Anchor 0x72B6, 0x6001) + "`nWrite-Output 'x'`n"
    Set-Content -LiteralPath (Join-Path $Root '.agents/skills/script-timeline-maintainer/scripts/bad.ps1') -Value $badScript -Encoding UTF8
  }

  $recordPhase = if ($StageMismatch) { 'phase-b' } else { $phase }
  $coreLine = if ($MissingCore) { '' } else { "$fieldCorePrinciple$fullColon fixture principle" }
  $scheduleLine = if ($DeferredActive) { "$fieldTaskSchedule${fullColon}DEFERRED" } else { '' }
  $record = @"
# R001

$statusAnchor DONE
$fieldType$fullColon FIXTURE
$fieldRecordPhase$fullColon $recordPhase
$coreLine
$scheduleLine

## $secUserTask
fixture

## $secScope
fixture

## $secResult
fixture

## $secChangeList
fixture

## $secRollback
fixture

## Git $secGitAuth
none
"@
  Set-Content -LiteralPath (Join-Path $Root 'docs/changes/R001-x.md') -Value $record -Encoding UTF8

  $archiveDir = Join-Path $Root 'docs/changes/archive/foundation-000-016'
  $archivedRecord = @"
# 000

$statusAnchor DONE
$fieldType$fullColon FIXTURE
$fieldRecordPhase$fullColon $recordPhase
$coreLine

## $secUserTask
fixture

## $secScope
fixture

## $secResult
fixture

## $secChangeList
fixture

## $secRollback
fixture

## Git $secGitAuth
none
"@
  Set-Content -LiteralPath (Join-Path $archiveDir '000-a.md') -Value $archivedRecord -Encoding UTF8

  $archiveIndexLines = @(
    '# Archive Index',
    '',
    '| ID | Status | Title |',
    '|---|---|---|',
    '| [000](000-a.md) | DONE | a |'
  )
  if ($DuplicateId) {
    $archiveIndexLines += '| [R001](000-a.md) | DONE | a |'
  }
  Set-Content -LiteralPath (Join-Path $archiveDir 'INDEX.md') -Value ($archiveIndexLines -join "`n") -Encoding UTF8

  $indexLines = @(
    '# Index',
    '',
    '| ID | Status | Title |',
    '|---|---|---|',
    '| [R001](R001-x.md) | DONE | x |'
  )
  if ($WrongTierIndex) {
    $indexLines += '| [000](archive/foundation-000-016/000-a.md) | DONE | a |'
  }
  if (-not $DisconnectedArchive) {
    $indexLines += ''
    $indexLines += '[archive](archive/foundation-000-016/INDEX.md)'
  }

  if ($Drift -or $UnregisteredR) {
    Set-Content -LiteralPath (Join-Path $Root 'docs/changes/R002-y.md') -Value "# R002`n`n$statusAnchor IMPLEMENTABLE" -Encoding UTF8
  }
  if ($Drift) {
    Set-Content -LiteralPath (Join-Path $Root 'docs/CHANGELOG.md') -Value "## v9.9.9`nfixture" -Encoding UTF8
    Set-Content -LiteralPath (Join-Path $Root 'tests/extra-test.js') -Value '// fixture' -Encoding ASCII
  }
  if ($Quality) {
    $broken = @"
# R002

$statusAnchor DONE

## $secUserTask
fixture

## $secScope
fixture

## $secRollback
fixture

## Git $secGitAuth
none
"@
    Set-Content -LiteralPath (Join-Path $Root 'docs/changes/R002-y.md') -Value $broken -Encoding UTF8
    Set-Content -LiteralPath (Join-Path $Root 'docs/changes/R003-z.md') -Value "# R003`n`n$statusAnchor WIP" -Encoding UTF8
    $indexLines += '| [R002](R002-y.md) | DONE | y |'
    $indexLines += '| [R003](R003-z.md) | WIP | z |'
  }
  if ($Orphan) {
    Set-Content -LiteralPath (Join-Path $Root 'docs/ORPHAN.md') -Value '# orphan' -Encoding UTF8
  }
  if ($BrokenLink) {
    $indexLines += '| [R004](R004-missing.md) | DONE | missing |'
  }
  if ($CurrentPlan) {
    $indexLines += "$planAnchor R001"
  }

  if ($DuplicateAuthority -or $NestedOrphan) {
    $refactorDir = Join-Path $Root 'docs/refactor'
    New-Item -ItemType Directory -Path $refactorDir -Force | Out-Null
    $readme = "# archive`n`n[other](other.md)"
    Set-Content -LiteralPath (Join-Path $refactorDir 'README.md') -Value $readme -Encoding UTF8
    $other = '# evidence'
    if ($DuplicateAuthority) { $other += "`n$fieldDynamicAuthority$fullColon$valueThisFile" }
    Set-Content -LiteralPath (Join-Path $refactorDir 'other.md') -Value $other -Encoding UTF8
    if ($NestedOrphan) {
      Set-Content -LiteralPath (Join-Path $refactorDir 'orphan.md') -Value '# orphan nested evidence' -Encoding UTF8
    }
  }
  if ($UnreachableTree) {
    $orphanTree = Join-Path $Root 'docs/orphan-tree'
    New-Item -ItemType Directory -Path $orphanTree -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $orphanTree 'README.md') -Value "# internally mapped`n`n[note](note.md)" -Encoding UTF8
    Set-Content -LiteralPath (Join-Path $orphanTree 'note.md') -Value '# note' -Encoding UTF8
  }
  if ($ControlCharDoc) {
    $badDoc = '# control' + [string][char]7
    Set-Content -LiteralPath (Join-Path $Root 'docs/PROJECT.md') -Value $badDoc -Encoding UTF8
  }

  Set-Content -LiteralPath (Join-Path $Root 'docs/changes/INDEX.md') -Value ($indexLines -join "`n") -Encoding UTF8
}

function Invoke-Audit {
  param([string]$RepoRoot, [switch]$Strict)
  $auditArgs = @{ RepoRoot = $RepoRoot }
  if ($Strict) { $auditArgs['Strict'] = $true }
  $output = (& $AuditScript @auditArgs 2>&1 | Out-String)
  return [pscustomobject]@{ Output = $output; Code = $LASTEXITCODE }
}

function New-Case {
  param([string]$Root, [string]$Name, [hashtable]$Options)
  $dir = Join-Path $Root $Name
  New-FixtureRepo -Root $dir @Options
  return $dir
}

$auditPath = (Resolve-Path -LiteralPath $AuditScript).Path
Write-Output "Audit script under test: $auditPath"

$root = Join-Path ([System.IO.Path]::GetTempPath()) ("script-timeline-audit-selftest-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root -Force | Out-Null

try {
  # case: clean
  $clean = New-Case -Root $root -Name 'clean' -Options @{}
  $cleanResult = Invoke-Audit -RepoRoot $clean
  Assert-True ($cleanResult.Code -eq 0) 'clean fixture exits 0'
  Assert-True ($cleanResult.Output -notmatch '\[FAIL\]') 'clean fixture reports no FAIL'
  Assert-True ($cleanResult.Output -notmatch 'not registered in INDEX') 'clean fixture reports no unregistered record'
  Assert-True ($cleanResult.Output -notmatch 'missing required sections') 'clean fixture reports no missing sections'
  Assert-True ($cleanResult.Output -notmatch 'missing required fields') 'clean fixture reports no missing record fields'
  Assert-True ($cleanResult.Output -notmatch 'missing from the AGENTS\.md map') 'clean fixture reports no orphan document'
  Assert-True ($cleanResult.Output -notmatch 'tests not registered') 'clean fixture reports no unregistered test'
  Assert-True ($cleanResult.Output -match 'active task R001 belongs to the current phase') 'clean fixture links active task to current phase'
  Assert-True ($cleanResult.Output -match 'all 2 change records registered in their owning index \(1 active, 1 archived\)') 'clean fixture registers records in owning index'

  # case: drift
  $drift = New-Case -Root $root -Name 'drift' -Options @{ Drift = $true }
  $driftResult = Invoke-Audit -RepoRoot $drift
  Assert-True ($driftResult.Code -eq 0) 'drift fixture exits 0 without -Strict'
  Assert-True ($driftResult.Output -match 'change records not registered in INDEX\.md') 'detects unregistered record'
  Assert-True ($driftResult.Output -match 'version source mismatch') 'detects version source mismatch'
  Assert-True ($driftResult.Output -match 'tests not registered in run-checks\.ps1') 'detects unregistered test'

  # case: record quality
  $quality = New-Case -Root $root -Name 'quality' -Options @{ Quality = $true }
  $qualityResult = Invoke-Audit -RepoRoot $quality
  Assert-True ($qualityResult.Output -match 'change record R002 is missing required sections') 'detects record missing required sections'
  Assert-True ($qualityResult.Output -match 'change record R003 has an unknown status: WIP') 'detects unknown status value'

  # case: orphan document
  $orphan = New-Case -Root $root -Name 'orphan' -Options @{ Orphan = $true }
  $orphanResult = Invoke-Audit -RepoRoot $orphan
  Assert-True ($orphanResult.Output -match 'docs/ORPHAN\.md') 'detects document missing from the AGENTS.md map'

  # case: broken index link
  $broken = New-Case -Root $root -Name 'broken' -Options @{ BrokenLink = $true }
  $brokenResult = Invoke-Audit -RepoRoot $broken
  Assert-True ($brokenResult.Output -match '\[FAIL\] INDEX\.md row R004 points to a missing file') 'detects broken index link as FAIL'
  Assert-True ($brokenResult.Code -eq 1) 'broken index link exits 1'

  # case: commented-out registration must not count
  $commented = New-Case -Root $root -Name 'commented' -Options @{ CommentedTest = $true }
  $commentedResult = Invoke-Audit -RepoRoot $commented
  Assert-True ($commentedResult.Output -match 'tests not registered in run-checks\.ps1: bar-test\.js') 'commented registration does not count'

  # case: TESTING.md references a missing file
  $missingRef = New-Case -Root $root -Name 'missing-ref' -Options @{ MissingTestRef = $true }
  $missingRefResult = Invoke-Audit -RepoRoot $missingRef
  Assert-True ($missingRefResult.Output -match 'TESTING\.md references missing files: tests/ghost-test\.js') 'detects TESTING.md referencing a missing file'

  # case: a harness script with non-ASCII bytes
  $nonAscii = New-Case -Root $root -Name 'non-ascii' -Options @{ NonAsciiScript = $true }
  $nonAsciiResult = Invoke-Audit -RepoRoot $nonAscii
  Assert-True ($nonAsciiResult.Output -match 'harness scripts are not ASCII-only: bad\.ps1') 'detects a non-ASCII harness script'

  # case: audit-ack turns the version WARN into PASS
  $ack = New-Case -Root $root -Name 'ack' -Options @{ Drift = $true; Ack = $true }
  $ackResult = Invoke-Audit -RepoRoot $ack
  Assert-True ($ackResult.Output -match 'version sources intentionally differ until 1\.0\.0 \(audit-ack: version-source') 'audit-ack turns version mismatch into PASS'
  Assert-True ($ackResult.Output -notmatch 'version source mismatch') 'acknowledged version mismatch is no longer reported as drift'

  # case: current phase must exist in architecture
  $missingStage = New-Case -Root $root -Name 'missing-stage' -Options @{ MissingStage = $true }
  $missingStageResult = Invoke-Audit -RepoRoot $missingStage
  Assert-True ($missingStageResult.Output -match 'current phase is not defined by ARCHITECTURE\.md') 'detects current phase missing from architecture'
  Assert-True ($missingStageResult.Code -eq 1) 'missing architecture phase exits 1'

  # case: active task must resolve to a record
  $missingTask = New-Case -Root $root -Name 'missing-task' -Options @{ MissingTask = $true }
  $missingTaskResult = Invoke-Audit -RepoRoot $missingTask
  Assert-True ($missingTaskResult.Output -match 'active task R999 does not map to exactly one change record') 'detects missing active task record'

  # case: active task must belong to the current phase
  $stageMismatch = New-Case -Root $root -Name 'stage-mismatch' -Options @{ StageMismatch = $true }
  $stageMismatchResult = Invoke-Audit -RepoRoot $stageMismatch
  Assert-True ($stageMismatchResult.Output -match "active task R001 belongs to 'phase-b', not current phase 'phase-a'") 'detects active task phase mismatch'

  # case: active task must declare the core principle it serves
  $missingCore = New-Case -Root $root -Name 'missing-core' -Options @{ MissingCore = $true }
  $missingCoreResult = Invoke-Audit -RepoRoot $missingCore
  Assert-True ($missingCoreResult.Output -match 'active task R001 does not declare the core principle it serves') 'detects active task missing core principle'

  # case: deferred task cannot be active
  $deferred = New-Case -Root $root -Name 'deferred' -Options @{ DeferredActive = $true }
  $deferredResult = Invoke-Audit -RepoRoot $deferred
  Assert-True ($deferredResult.Output -match 'deferred task R001 cannot be the active task') 'detects deferred active task'

  # case: no active task is a valid idle state
  $noActive = New-Case -Root $root -Name 'no-active' -Options @{ NoActiveTask = $true }
  $noActiveResult = Invoke-Audit -RepoRoot $noActive
  Assert-True ($noActiveResult.Code -eq 0) 'explicit no-active-task fixture exits 0'
  Assert-True ($noActiveResult.Output -match 'explicitly declares no active task') 'accepts explicit no-active-task state'

  # case: only CURRENT_STATE may claim dynamic authority
  $duplicateAuthority = New-Case -Root $root -Name 'duplicate-authority' -Options @{ DuplicateAuthority = $true }
  $duplicateAuthorityResult = Invoke-Audit -RepoRoot $duplicateAuthority
  Assert-True ($duplicateAuthorityResult.Output -match 'expected exactly one dynamic-state authority claim, found 2') 'detects duplicate dynamic-state authority'

  # case: nested documentation must be present in its local map
  $nestedOrphan = New-Case -Root $root -Name 'nested-orphan' -Options @{ NestedOrphan = $true }
  $nestedOrphanResult = Invoke-Audit -RepoRoot $nestedOrphan
  Assert-True ($nestedOrphanResult.Output -match 'nested documents missing from their local map: docs/refactor/orphan\.md') 'detects nested orphan document'

  # case: a self-contained nested map must still be reachable from AGENTS.md
  $unreachableTree = New-Case -Root $root -Name 'unreachable-tree' -Options @{ UnreachableTree = $true }
  $unreachableTreeResult = Invoke-Audit -RepoRoot $unreachableTree
  Assert-True ($unreachableTreeResult.Output -match 'top-level nested docs directory is not reachable from the AGENTS\.md map: docs/orphan-tree') 'detects unreachable nested documentation subtree'

  # case: INDEX must not declare the current plan
  $currentPlan = New-Case -Root $root -Name 'current-plan' -Options @{ CurrentPlan = $true }
  $currentPlanResult = Invoke-Audit -RepoRoot $currentPlan
  Assert-True ($currentPlanResult.Output -match 'INDEX\.md still declares a current plan') 'detects dynamic current plan in INDEX'
  Assert-True ($currentPlanResult.Code -eq 1) 'INDEX current plan exits 1'

  # case: archived record cannot be active task
  $archivedActive = New-Case -Root $root -Name 'archived-active' -Options @{ ArchivedActive = $true }
  $archivedActiveResult = Invoke-Audit -RepoRoot $archivedActive
  Assert-True ($archivedActiveResult.Output -match 'archived record 000 cannot be the active task') 'detects archived record cannot be active task'
  Assert-True ($archivedActiveResult.Code -eq 1) 'archived active task exits 1'

  # case: root INDEX must navigate to archive era
  $disconnected = New-Case -Root $root -Name 'disconnected-archive' -Options @{ DisconnectedArchive = $true }
  $disconnectedResult = Invoke-Audit -RepoRoot $disconnected
  Assert-True ($disconnectedResult.Output -match 'root INDEX\.md does not navigate to archive era') 'detects disconnected archive era'
  Assert-True ($disconnectedResult.Code -eq 1) 'disconnected archive era exits 1'

  # case: duplicate record ID across eras fails
  $duplicateIdCase = New-Case -Root $root -Name 'duplicate-id' -Options @{ DuplicateId = $true }
  $duplicateIdResult = Invoke-Audit -RepoRoot $duplicateIdCase
  Assert-True ($duplicateIdResult.Output -match 'duplicate record ID detected') 'detects duplicate record ID'
  Assert-True ($duplicateIdResult.Code -eq 1) 'duplicate record ID exits 1'

  # case: archived record registered in root INDEX fails
  $wrongTier = New-Case -Root $root -Name 'wrong-tier-index' -Options @{ WrongTierIndex = $true }
  $wrongTierResult = Invoke-Audit -RepoRoot $wrongTier
  Assert-True ($wrongTierResult.Output -match 'archived record\(s\) registered in root INDEX\.md') 'detects archived record registered in root index'
  Assert-True ($wrongTierResult.Code -eq 1) 'archived record in root index exits 1'

  # case: unregistered R record fails
  $unregisteredRCase = New-Case -Root $root -Name 'unregistered-r' -Options @{ UnregisteredR = $true }
  $unregisteredRResult = Invoke-Audit -RepoRoot $unregisteredRCase
  Assert-True ($unregisteredRResult.Output -match 'change records not registered in INDEX\.md: R002-y\.md') 'detects unregistered R-series record'

  # case: Markdown may be UTF-8 but must not contain invisible C0 controls
  $controlCharCase = New-Case -Root $root -Name 'control-char-doc' -Options @{ ControlCharDoc = $true }
  $controlCharResult = Invoke-Audit -RepoRoot $controlCharCase
  Assert-True ($controlCharResult.Output -match 'Markdown files contain illegal control bytes: docs/PROJECT\.md') 'detects illegal control byte in Markdown guidance'

  # case: strict mode must fail on WARN
  $strictResult = Invoke-Audit -RepoRoot $drift -Strict
  Assert-True ($strictResult.Code -eq 1) 'strict mode exits 1 on WARN'
}
finally {
  if (Test-Path -LiteralPath $root) {
    try { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue } catch { }
  }
}

Write-Output ''
if ($script:failures -gt 0) {
  Write-Output ("AUDIT SELFTEST FAILED ({0} assertion(s))" -f $script:failures)
  exit 1
}
Write-Output 'AUDIT SELFTEST PASSED'
exit 0
