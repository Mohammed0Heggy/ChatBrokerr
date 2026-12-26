# Remove only the stale, hash-verified assistant-engine artifacts.
# Extract this package at the ChatBrokerr project root, then run this script.

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot

if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.git'))) {
  throw 'This cleanup must be run from the ChatBrokerr repository root.'
}

$activeEngine = Join-Path $projectRoot 'src/utils/assistant-engine.js'
$expectedActiveHash = '500bd6bce890303ef881f0a9a055a8155fae28f2fe705160714c49bad6b02039'
if (-not (Test-Path -LiteralPath $activeEngine -PathType Leaf)) {
  throw 'The active assistant engine is missing. No files were removed.'
}
$actualActiveHash = (Get-FileHash -LiteralPath $activeEngine -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualActiveHash -ne $expectedActiveHash) {
  throw 'The active assistant engine has changed since this cleanup was prepared. No files were removed.'
}

$targets = @(
  [pscustomobject]@{
    Path = 'src/lib/assistant-engine.js'
    Sha256 = '094c2d6dc63eff856a627b1de438747e6d2ec560089d709ebbd217e6a86f6ff7'
  },
  [pscustomobject]@{
    Path = 'New folder/ChatBroker_engine_fix_v2/src/utils/assistant-engine.js'
    Sha256 = '9a30f921e770b4150b17d2418f080fa25e8f708dc2832b3d5021345ddccfe899'
  },
  [pscustomobject]@{
    Path = 'New folder/ChatBroker_engine_fix_v2/README.txt'
    Sha256 = 'ca86f81712f74614daa5d3bfcb1f2efef20615a4b2f1d5d16d0130d5ade9bffc'
  },
  [pscustomobject]@{
    Path = 'New folder/ChatBroker_engine_fix_v2.zip'
    Sha256 = '7559efd6335e76a581320c9c0f60abe50de91ea7b81af1f3144c8f2a6a84165a'
  }
)

$present = @()
foreach ($target in $targets) {
  $fullPath = Join-Path $projectRoot $target.Path
  if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
    Write-Host "Already absent: $($target.Path)"
    continue
  }
  $actualHash = (Get-FileHash -LiteralPath $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualHash -ne $target.Sha256) {
    throw "A target file differs from the reviewed copy: $($target.Path). No files were removed."
  }
  $present += [pscustomobject]@{ Path = $fullPath; RelativePath = $target.Path }
}

foreach ($target in $present) {
  Remove-Item -LiteralPath $target.Path -Force
  Write-Host "Deleted: $($target.RelativePath)"
}
Write-Host 'Cleanup complete. The active assistant engine was left unchanged.'
