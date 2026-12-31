param(
    [switch]$SkipSprites,
    [switch]$SkipWeb
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$coreDir = Join-Path $root "core"
$webDir = Join-Path $root "web"
$wasmOut = Join-Path $webDir "wasm\liege_core.wasm"

$env:Path = "$env:LOCALAPPDATA\Programs\Blood\bin;C:\Program Files\LLVM\bin;$env:Path"

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $wasmOut) | Out-Null

if (-not $SkipSprites) {
    Write-Output "[1/5] Generating pixel-art sprites and asset manifest..."
    & py -3 (Join-Path $root "scripts\generate_sprites.py")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Push-Location $coreDir
try {
    Write-Output "[2/5] Running blood check & lint..."
    & blood check
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & blood lint
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Output "[3/5] Running blood test (unit + property tests)..."
    & blood test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Output "[4/5] Running blood verify (invariant & model-checking suite)..."
    & blood test --tag verify
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Output "[5/5] Building Blood WASM module -> $wasmOut"
    & blood build liege_core --emit cdylib --target wasm32-unknown-unknown -o $wasmOut
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}

if (-not $SkipWeb -and (Test-Path (Join-Path $webDir "package.json"))) {
    Push-Location $webDir
    try {
        if (Test-Path (Join-Path $webDir "node_modules")) {
            & npm run build
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } else {
            Write-Warning "Skipping web TypeScript build because web/node_modules is not installed. Run 'npm install' in web/."
        }
    } finally {
        Pop-Location
    }
}

$wasmInfo = Get-Item $wasmOut
Write-Output "Build succeeded: $($wasmInfo.FullName) ($($wasmInfo.Length) bytes)"
