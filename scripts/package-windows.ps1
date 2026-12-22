param([string]$TargetDir = 'target\package')

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$root = Split-Path -Parent $PSScriptRoot
$target = 'x86_64-pc-windows-msvc'

function Assert-Success([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed with exit code $LASTEXITCODE" }
}

function Add-Notice([System.Text.StringBuilder]$notices, [string]$name, [string]$license, [string]$folder) {
    $files = @(Get-ChildItem -LiteralPath $folder -File |
        Where-Object { $_.Name -match '^(LICEN[SC]E|COPYRIGHT|NOTICE)' } | Sort-Object Name)
    if ($files.Count -eq 0) { throw "no licence file found for $name" }
    [void]$notices.AppendLine(('=' * 72)).AppendLine("$name ($license)").AppendLine()
    foreach ($file in $files) {
        [void]$notices.AppendLine("--- $($file.Name)").AppendLine([IO.File]::ReadAllText($file.FullName).Trim()).AppendLine()
    }
}

foreach ($name in 'MODRANTH_TEST_RELEASES', 'MODRANTH_TEST_VERSION') {
    if (Test-Path "env:$name") { throw "$name is set. It builds a test version. Remove the variable and run this again." }
}

$oldFlags = $env:RUSTFLAGS
$oldProxy = $env:MODRANTH_PROXY
$oldParts = $env:MODRANTH_PARTS
Push-Location $root
try {
    $cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
    $env:RUSTFLAGS = "-C target-feature=+crt-static --remap-path-prefix=$cargoHome=cargo --remap-path-prefix=$root=modranth"
    $env:MODRANTH_PROXY = 'pdh'
    cargo build --release --locked --target $target --target-dir $TargetDir -p hook-windows
    Assert-Success 'hook build'

    if (-not (Test-Path -LiteralPath 'web\node_modules')) {
        npm ci --prefix web
        Assert-Success 'npm ci'
    }
    npm run build --prefix web
    Assert-Success 'web build'

    $metadata = cargo metadata --format-version 1 --locked --filter-platform $target | ConvertFrom-Json
    Assert-Success 'cargo metadata'
    $version = ($metadata.packages | Where-Object name -eq 'modranth-cli').version
    $tree = cargo tree --locked --target $target -e normal --prefix none --format '{p}' -p hook-windows -p modranth-cli
    Assert-Success 'cargo tree'

    $notices = [System.Text.StringBuilder]::new()
    [void]$notices.AppendLine('The Windows program contains code from the projects below.').AppendLine()
    $shipped = $tree | Where-Object { $_ } | ForEach-Object { ($_ -split ' ')[0..1] -join ' ' } | Sort-Object -Unique
    foreach ($package in $metadata.packages | Where-Object source | Sort-Object name) {
        if ($shipped -contains "$($package.name) v$($package.version)") {
            Add-Notice $notices "$($package.name) $($package.version)" $package.license (Split-Path -Parent $package.manifest_path)
        }
    }
    [void]$notices.AppendLine('The licences of the Rust standard library follow as HTML.')
    $rustNotices = Join-Path (rustc --print sysroot) 'share\doc\rust\COPYRIGHT-library.html'

    $built = Join-Path $TargetDir "$target\release"
    $parts = [IO.Path]::GetFullPath((Join-Path $TargetDir 'parts'), $root)
    [void](New-Item -ItemType Directory -Force -Path $parts)
    Copy-Item -LiteralPath (Join-Path $built 'hook_windows.dll') -Destination (Join-Path $parts 'hook')
    Copy-Item -LiteralPath 'web\dist\modranth.js' -Destination $parts
    $texts = @([IO.File]::ReadAllText("$root\LICENSE"), [IO.File]::ReadAllText("$root\NOTICE"), $notices.ToString(), [IO.File]::ReadAllText($rustNotices))
    [IO.File]::WriteAllText((Join-Path $parts 'LICENSES.txt'), ($texts -join "`n`n"))
    $env:MODRANTH_PARTS = $parts
    cargo build --release --locked --target $target --target-dir $TargetDir -p modranth-cli
    Assert-Success 'program build'

    $out = Join-Path $root "release\$version"
    [void](New-Item -ItemType Directory -Force -Path $out)
    Copy-Item -LiteralPath (Join-Path $built 'modranth.exe') -Destination (Join-Path $out 'modranth-windows-x64.exe')
    Copy-Item -LiteralPath (Join-Path $parts 'LICENSES.txt') -Destination (Join-Path $out 'LICENSES-windows.txt')
    foreach ($script in 'install.ps1', 'install.sh') {
        if (Test-Path -LiteralPath "scripts\$script") { Copy-Item -LiteralPath "scripts\$script" -Destination $out }
    }

    foreach ($file in Get-ChildItem -LiteralPath $out -File) {
        $text = [Text.Encoding]::Latin1.GetString([IO.File]::ReadAllBytes($file.FullName))
        foreach ($private in @($root, $env:USERPROFILE, $cargoHome)) {
            foreach ($form in @($private, $private.Replace('\', '/'))) {
                if ($text.IndexOf($form, [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw "$($file.Name) contains a local path" }
            }
        }
    }
    $sums = Get-ChildItem -LiteralPath $out -File | Where-Object Name -ne 'SHA256SUMS' | Sort-Object Name | ForEach-Object {
        "$((Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant())  $($_.Name)`n"
    }
    [IO.File]::WriteAllText((Join-Path $out 'SHA256SUMS'), -join $sums)
    Get-ChildItem -LiteralPath $out | Select-Object Name, Length
}
finally {
    $env:RUSTFLAGS = $oldFlags
    $env:MODRANTH_PROXY = $oldProxy
    $env:MODRANTH_PARTS = $oldParts
    Pop-Location
}
