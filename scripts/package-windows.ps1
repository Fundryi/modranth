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

if ($env:MODRANTH_TEST_UNINSTALL_KEY) {
    throw 'MODRANTH_TEST_UNINSTALL_KEY is set. It builds a test version that looks for the app in another registry key. Remove the variable and run this again.'
}

$oldFlags = $env:RUSTFLAGS
$oldProxy = $env:MODRANTH_PROXY
Push-Location $root
try {
    $cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
    $env:RUSTFLAGS = "-C target-feature=+crt-static --remap-path-prefix=$cargoHome=cargo --remap-path-prefix=$root=modranth"
    $env:MODRANTH_PROXY = 'pdh'
    cargo build --release --locked --target $target --target-dir $TargetDir -p hook-windows -p modranth-cli
    Assert-Success 'cargo build'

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
    [void]$notices.AppendLine('modranth.exe and pdh.dll contain code from the projects below.').AppendLine()
    $shipped = $tree | Where-Object { $_ } | ForEach-Object { ($_ -split ' ')[0..1] -join ' ' } | Sort-Object -Unique
    foreach ($package in $metadata.packages | Where-Object source | Sort-Object name) {
        if ($shipped -contains "$($package.name) v$($package.version)") {
            Add-Notice $notices "$($package.name) $($package.version)" $package.license (Split-Path -Parent $package.manifest_path)
        }
    }
    [void]$notices.AppendLine('Rust standard library: see RUST-LIBRARY-NOTICES.html')
    $rustNotices = Join-Path (rustc --print sysroot) 'share\doc\rust\COPYRIGHT-library.html'

    $out = Join-Path $root "release\modranth-$version-windows-x64"
    [void](New-Item -ItemType Directory -Force -Path $out)
    $built = Join-Path $TargetDir "$target\release"
    Copy-Item -LiteralPath (Join-Path $built 'modranth.exe') -Destination $out
    Copy-Item -LiteralPath (Join-Path $built 'hook_windows.dll') -Destination (Join-Path $out 'pdh.dll')
    Copy-Item -LiteralPath 'web\dist\modranth.js' -Destination $out
    Copy-Item -LiteralPath 'LICENSE' -Destination (Join-Path $out 'LICENSE.txt')
    if (Test-Path -LiteralPath 'NOTICE') { Copy-Item -LiteralPath 'NOTICE' -Destination (Join-Path $out 'NOTICE.txt') }
    [IO.File]::WriteAllText((Join-Path $out 'THIRD-PARTY-NOTICES.txt'), $notices.ToString())
    Copy-Item -LiteralPath $rustNotices -Destination (Join-Path $out 'RUST-LIBRARY-NOTICES.html')
    $readme = [IO.File]::ReadAllText((Join-Path $root 'crates\cli\release-readme-windows.txt')).Replace('{version}', $version)
    [IO.File]::WriteAllText((Join-Path $out 'README.txt'), $readme)

    foreach ($file in Get-ChildItem -LiteralPath $out -File) {
        $text = [Text.Encoding]::Latin1.GetString([IO.File]::ReadAllBytes($file.FullName))
        foreach ($private in @($root, $env:USERPROFILE, $cargoHome)) {
            foreach ($form in @($private, $private.Replace('\', '/'))) {
                if ($text.IndexOf($form, [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw "$($file.Name) contains a local path" }
            }
        }
    }
    Get-ChildItem -LiteralPath $out | Select-Object Name, Length
}
finally {
    $env:RUSTFLAGS = $oldFlags
    $env:MODRANTH_PROXY = $oldProxy
    Pop-Location
}
