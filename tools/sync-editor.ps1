# Copies the map renderer from the editor checkout into js/editor/ (and the example map into maps/).
# By default looks for a sibling folder that contains js/render.js and js/library.js.
# Usage:  powershell -ExecutionPolicy Bypass -File tools/sync-editor.ps1 [-Editor <path to the editor folder>]
# After syncing: open the tracker in a browser, check the map, then bump ?v= in index.html.
param([string]$Editor = '')
$root = Split-Path -Parent $PSScriptRoot
if (-not $Editor) {
  $Editor = Get-ChildItem (Split-Path -Parent $root) -Directory |
    Where-Object { (Test-Path (Join-Path $_.FullName 'js\render.js')) -and (Test-Path (Join-Path $_.FullName 'js\library.js')) } |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Editor -or -not (Test-Path (Join-Path $Editor 'js\render.js'))) { throw 'Editor folder not found. Pass -Editor <path>.' }
$dst = Join-Path $root 'js\editor'
foreach ($f in 'core.js', 'render.js', 'nature.js', 'rifts.js', 'labels.js', 'layers.js', 'generators.js') { Copy-Item (Join-Path $Editor "js\$f") $dst -Force }
Copy-Item (Join-Path $Editor 'maps\kraitren-north-start.json') (Join-Path $root 'maps') -Force
$rev = git -C $Editor rev-parse --short HEAD
"editor $rev" | Out-File -Encoding ascii (Join-Path $dst 'VERSION.txt')
Write-Output "Copied from $Editor ($rev). Now bump ?v= in index.html."
