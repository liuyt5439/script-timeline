<#
.SYNOPSIS
  Deterministic check runner for the script-timeline harness.

.DESCRIPTION
  Collects every result before reporting; a failing check never hides the rest.

  Node logic tests always run. The Electron "real entry" tests need a usable UI
  process, which a restricted sandbox can forbid (Chromium fails on named pipes).
  A probe decides whether they can run at all, so an environment limitation is
  reported as SKIP instead of being confused with a real regression.

  The probe must really open a window: "electron --version" exits 0 even in
  sandboxes where the UI process cannot start, so it is not a valid signal.

  ASCII-only on purpose: Windows PowerShell 5.1 decodes BOM-less scripts as ANSI.

.PARAMETER RepoRoot
  Repository root. Defaults to the repository this skill lives in.

.PARAMETER SkipUi
  Do not run the Electron tests; report them as SKIP.

.PARAMETER RequireUi
  Treat SKIP as failure, for environments where the UI must really run.
#>
param(
  [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path,
  [switch]$SkipUi,
  [switch]$RequireUi
)

$ErrorActionPreference = 'Stop'
$repo = [System.IO.Path]::GetFullPath($RepoRoot)

$nodeTests = @(
  'tests/timeline-render-coordinator-test.js',
  'tests/outline-edits-test.js',
  'tests/block-edits-test.js',
  'tests/workspace-persistence-test.js',
  'tests/workspace-repository-test.js',
  'tests/edit-history-test.js',
  'tests/edit-snapshots-test.js',
  'tests/edit-transactions-test.js',
  'tests/event-bus-test.js',
  'tests/editor-session-test.js',
  'tests/timeline-queries-test.js',
  'tests/timeline-geometry-test.js',
  'tests/workspace-navigation-test.js',
  'tests/outline-queries-test.js',
  'tests/outline-drop-session-test.js',
  'tests/workspace-save-coordinator-test.js',
  'tests/project-content-queries-test.js',
  'tests/library-entry-edits-test.js',
  'tests/beat-ripple-test.js',
  'tests/timeline-edit-model-test.js',
  'tests/timeline-edit-commands-test.js',
  'tests/flow-routing-test.js',
  'tests/track-resize-session-test.js',
  'tests/track-edits-test.js',
  'tests/yoff-collision-test.js',
  'tests/escape-engine-test.js'
)
$harnessTests = @(
  '.agents/skills/script-timeline-maintainer/scripts/test-audit-project.ps1'
)
$uiTests = @(
  'tests/timeline-render-entry-test.js',
  'tests/outline-edit-entry-test.js',
  'tests/block-edit-entry-test.js',
  'tests/workspace-load-safety-test.js',
  'tests/index-entry-import-test.js',
  'tests/data-roundtrip-matrix-test.js',
  'tests/save-feedback-test.js',
  'tests/edit-failure-entry-test.js',
  'tests/persistence-history-test.js',
  'tests/beat-drag-transaction-test.js',
  'tests/beat-group-drag-transaction-test.js',
  'tests/timeline-edit-entry-test.js',
  'tests/timeline-geometry-entry-test.js',
  'tests/library-edit-entry-test.js',
  'tests/block-drag-transaction-test.js',
  'tests/track-resize-transaction-test.js',
  'tests/track-edit-entry-test.js',
  'tests/block-resize-transaction-test.js'
)

$results = New-Object System.Collections.ArrayList
function Add-CheckResult([string]$Name, [string]$Status, [string]$Detail) {
  [void]$results.Add([pscustomobject]@{ Name = $Name; Status = $Status; Detail = $Detail })
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Output '[FAIL] node not found on PATH'
  exit 1
}
if (-not (Test-Path -LiteralPath $repo -PathType Container)) {
  Write-Output "[FAIL] repository root does not exist: $repo"
  exit 1
}

# ---------------------------------------------------------------- Node logic tests
foreach ($test in $nodeTests) {
  $path = Join-Path $repo $test
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    Add-CheckResult $test 'FAIL' 'missing file'
    continue
  }
  Write-Output "Running $test"
  & node $path
  $code = $LASTEXITCODE
  if ($code -eq 0) { Add-CheckResult $test 'PASS' '' }
  else { Add-CheckResult $test 'FAIL' "exit code $code" }
}

# ---------------------------------------------------------------- harness self-test
foreach ($test in $harnessTests) {
  $path = Join-Path $repo $test
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    Add-CheckResult $test 'FAIL' 'missing file'
    continue
  }
  Write-Output "Running $test"
  & $path
  $code = $LASTEXITCODE
  if ($code -eq 0) { Add-CheckResult $test 'PASS' '' }
  else { Add-CheckResult $test 'FAIL' "exit code $code" }
}

# ---------------------------------------------------------------- UI availability
$electronCmd = Join-Path $repo 'node_modules\.bin\electron.cmd'
$uiAvailable = $false
$uiDetail = ''

if ($SkipUi) {
  $uiDetail = 'skipped by -SkipUi'
}
elseif (-not (Test-Path -LiteralPath $electronCmd -PathType Leaf)) {
  $uiDetail = 'electron.cmd not found (run npm install)'
}
else {
  $probeDir = Join-Path ([System.IO.Path]::GetTempPath()) ("script-timeline-ui-probe-" + [guid]::NewGuid().ToString('N'))
  $probeScript = Join-Path $probeDir 'probe.js'
  $probeBody = @'
const { app, BrowserWindow } = require('electron');
app.on('window-all-closed', () => app.exit(0));
app.whenReady().then(() => {
  const win = new BrowserWindow({ show: false });
  win.loadURL('about:blank')
    .then(() => { console.log('UI_PROBE_OK'); app.exit(0); })
    .catch(() => { console.log('UI_PROBE_LOAD_FAILED'); app.exit(3); });
});
setTimeout(() => { console.log('UI_PROBE_TIMEOUT'); app.exit(4); }, 20000);
'@
  try {
    New-Item -ItemType Directory -Path $probeDir -Force | Out-Null
    Set-Content -LiteralPath $probeScript -Value $probeBody -Encoding ASCII
    # Windows PowerShell 5.1 turns redirected native stderr into ErrorRecords,
    # which $ErrorActionPreference='Stop' would surface as a terminating error.
    # Chromium writes harmless warnings (libpng) to stderr, so relax it here.
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      $probeOutput = (& $electronCmd --headless --no-sandbox $probeScript 2>&1 | Out-String)
      $probeCode = $LASTEXITCODE
    }
    finally {
      $ErrorActionPreference = $previousErrorActionPreference
    }
    if ($probeCode -eq 0 -and $probeOutput -match 'UI_PROBE_OK') {
      $uiAvailable = $true
      $uiDetail = 'probe ok'
    }
    else {
      $reason = 'unknown'
      # access-denied message (U+62D2 U+7EDD U+8BBF U+95EE), kept as escapes so this file stays ASCII
      if ($probeOutput -match 'platform_channel|sandbox|Access is denied|\u62D2\u7EDD\u8BBF\u95EE') { $reason = 'restricted sandbox blocks the UI process' }
      elseif ($probeOutput -match 'UI_PROBE_TIMEOUT') { $reason = 'probe timed out' }
      elseif ($probeOutput -match 'UI_PROBE_LOAD_FAILED') { $reason = 'probe could not load a page' }
      $uiDetail = "probe failed (exit $probeCode): $reason"
    }
  }
  catch {
    $uiDetail = "probe could not run: $($_.Exception.Message)"
  }
  finally {
    if (Test-Path -LiteralPath $probeDir) {
      try { Remove-Item -LiteralPath $probeDir -Recurse -Force -ErrorAction SilentlyContinue } catch { }
    }
  }
}

# ---------------------------------------------------------------- Electron UI tests
foreach ($test in $uiTests) {
  if (-not $uiAvailable) {
    Add-CheckResult $test 'SKIP' $uiDetail
    continue
  }
  $path = Join-Path $repo $test
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    Add-CheckResult $test 'FAIL' 'missing file'
    continue
  }
  Write-Output "Running $test"
  & $electronCmd --headless --no-sandbox $path
  $code = $LASTEXITCODE
  if ($code -eq 0) { Add-CheckResult $test 'PASS' '' }
  else { Add-CheckResult $test 'FAIL' "exit code $code" }
}

# ---------------------------------------------------------------- summary
$passCount = @($results | Where-Object { $_.Status -eq 'PASS' }).Count
$failCount = @($results | Where-Object { $_.Status -eq 'FAIL' }).Count
$skipCount = @($results | Where-Object { $_.Status -eq 'SKIP' }).Count

Write-Output ''
Write-Output '==== Check summary ===='
foreach ($result in $results) {
  if ($result.Detail) {
    Write-Output ("[{0}] {1} - {2}" -f $result.Status, $result.Name, $result.Detail)
  }
  else {
    Write-Output ("[{0}] {1}" -f $result.Status, $result.Name)
  }
}
Write-Output ''
Write-Output ("Summary: PASS={0} FAIL={1} SKIP={2}" -f $passCount, $failCount, $skipCount)

if ($failCount -gt 0) {
  Write-Output 'Checks failed.'
  exit 1
}
if ($RequireUi -and $skipCount -gt 0) {
  Write-Output 'Checks failed: -RequireUi was requested but UI tests were skipped.'
  exit 1
}
if ($skipCount -gt 0) {
  Write-Output 'Checks passed for the runnable set; UI tests were skipped by the environment.'
}
else {
  Write-Output 'All checks passed.'
}
exit 0
