param([string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path)
$ErrorActionPreference = 'Stop'
$tests = @('tests/beat-ripple-test.js','tests/flow-routing-test.js','tests/yoff-collision-test.js','tests/escape-engine-test.js')
foreach ($test in $tests) {
  $path = Join-Path $RepoRoot $test
  if (-not (Test-Path -LiteralPath $path)) { throw "Missing test: $test" }
  Write-Output "Running $test"
  & node $path
  if ($LASTEXITCODE -ne 0) { throw "Failed: $test" }
}
Write-Output 'Core Node checks passed.'
