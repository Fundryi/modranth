param([string]$TargetDir = 'target\package')

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$root = Split-Path -Parent $PSScriptRoot
$TargetDir = [IO.Path]::GetFullPath($TargetDir, $root)
$target = 'x86_64-pc-windows-msvc'
$hooks = [ordered]@{ 'hook' = $target; 'hook-arm64' = 'aarch64-pc-windows-msvc' }

function Assert-Success([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed with exit code $LASTEXITCODE" }
}

function Get-LicenseFiles($package) {
    $folder = Split-Path -Parent $package.manifest_path
    $files = @(Get-ChildItem -LiteralPath $folder -File | Where-Object { $_.Name -match '^(LICEN[SC]E|COPYRIGHT|NOTICE)' })
    $collection = Join-Path $folder 'LICENSES'
    if (Test-Path -LiteralPath $collection) { $files += Get-ChildItem -LiteralPath $collection -File }
    $files | Sort-Object Name
}

foreach ($name in 'MODRANTH_TEST_RELEASES', 'MODRANTH_TEST_VERSION') {
    if (Test-Path "env:$name") { throw "$name is set. It builds a test version. Remove the variable and run this again." }
}

$oldFlags, $oldParts = $env:CARGO_ENCODED_RUSTFLAGS, $env:MODRANTH_PARTS
Push-Location $root
try {
    $cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
    $env:CARGO_ENCODED_RUSTFLAGS = '-C', 'target-feature=+crt-static', "--remap-path-prefix=$cargoHome=cargo", "--remap-path-prefix=$root=modranth", "--remap-path-prefix=$TargetDir=target", '-C', 'link-arg=/Brepro' -join [char]0x1f
    foreach ($system in $hooks.Values) {
        if (-not (Test-Path -LiteralPath (rustc --print target-libdir --target $system))) {
            rustup target add $system
            Assert-Success "rustup target add $system"
        }
        cargo build --release --locked --target $system --target-dir $TargetDir -p hook-windows
        Assert-Success "hook build for $system"
    }

    $bundle = $env:MODRANTH_BUNDLE
    if (-not $bundle) {
        if (-not (Test-Path -LiteralPath 'web\node_modules')) { npm ci --prefix web; Assert-Success 'npm ci' }
        npm run build --prefix web
        Assert-Success 'web build'
        $bundle = 'web\dist\modranth.js'
    }

    $metadata = cargo metadata --format-version 1 --locked --filter-platform $target | ConvertFrom-Json
    Assert-Success 'cargo metadata'
    $tree = cargo tree --locked --target $target -e normal --prefix none --format '{p}' -p hook-windows -p modranth-cli
    Assert-Success 'cargo tree'

    $notices = [System.Text.StringBuilder]::new()
    [void]$notices.AppendLine('The Windows program contains code from the projects below.').AppendLine()
    $shipped = $tree | Where-Object { $_ } | ForEach-Object { ($_ -split ' ')[0..1] -join ' ' } | Sort-Object -Unique
    $packages = @($metadata.packages | Where-Object { $_.source -and $shipped -contains "$($_.name) v$($_.version)" } | Sort-Object name)
    $rustTexts = Join-Path (rustc --print sysroot) 'share\doc\rust'
    $firstUse = @{}
    $standardTexts = [ordered]@{}
    foreach ($package in $packages) {
        $name = "$($package.name) $($package.version)"
        [void]$notices.AppendLine(('=' * 72)).AppendLine("$name ($($package.license))").AppendLine($package.repository).AppendLine()
        $files = @(Get-LicenseFiles $package)
        if ($files.Count -eq 0) {
            $found = @('Apache-2.0', 'MIT' | Where-Object { ($package.license -split '[ /]+') -contains $_ })
            foreach ($id in $found) { $standardTexts[$id] = Join-Path $rustTexts "licenses\$id.txt" }
            if ($found.Count -eq 0) {
                $file = $packages | Where-Object license -eq $package.license | ForEach-Object { Get-LicenseFiles $_ } | Select-Object -First 1
                if (-not $file) { throw "no licence text found for $name ($($package.license))" }
                $found = @($package.license)
                $standardTexts[$package.license] = $file.FullName
            }
            [void]$notices.AppendLine("The text of the licence is at the end: $($found -join ' ')").AppendLine()
        }
        foreach ($file in $files) {
            $text = [IO.File]::ReadAllText($file.FullName).Trim()
            [void]$notices.AppendLine("--- $($file.Name)")
            if ($firstUse.ContainsKey($text)) {
                [void]$notices.AppendLine("The same text as in $($firstUse[$text]) above.").AppendLine()
                continue
            }
            $firstUse[$text] = $name
            [void]$notices.AppendLine($text).AppendLine()
        }
    }
    [void]$notices.AppendLine(('=' * 72)).AppendLine('Schibsted Grotesk (OFL-1.1)').AppendLine('https://github.com/schibsted/schibsted-grotesk').AppendLine().AppendLine([IO.File]::ReadAllText("$root\crates\cli\src\window\ui\fonts\OFL.txt").Trim()).AppendLine()
    foreach ($id in $standardTexts.Keys) {
        [void]$notices.AppendLine(('=' * 72)).AppendLine($id).AppendLine().AppendLine([IO.File]::ReadAllText($standardTexts[$id]).Trim()).AppendLine()
    }
    [void]$notices.AppendLine('The licences of the Rust standard library follow as HTML.')

    $parts = Join-Path $TargetDir 'parts'
    [void](New-Item -ItemType Directory -Force -Path $parts)
    foreach ($name in $hooks.Keys) {
        Copy-Item -LiteralPath (Join-Path $TargetDir "$($hooks[$name])\release\hook_windows.dll") -Destination (Join-Path $parts $name)
    }
    Copy-Item -LiteralPath $bundle -Destination (Join-Path $parts 'modranth.js')
    Get-ChildItem -LiteralPath $parts | ForEach-Object { $_.LastWriteTime = Get-Date }
    $texts = @([IO.File]::ReadAllText("$root\LICENSE"), [IO.File]::ReadAllText("$root\NOTICE"), $notices.ToString(), [IO.File]::ReadAllText("$rustTexts\COPYRIGHT-library.html"))
    [IO.File]::WriteAllText((Join-Path $parts 'LICENSES.txt'), ($texts -join "`n`n"))
    $env:MODRANTH_PARTS = $parts
    cargo build --release --locked --target $target --target-dir $TargetDir -p modranth-cli
    Assert-Success 'program build'

    $file = Join-Path $root 'release\modranth-windows.exe'
    [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file))
    Copy-Item -LiteralPath (Join-Path $TargetDir "$target\release\modranth.exe") -Destination $file

    $text = [Text.Encoding]::Latin1.GetString([IO.File]::ReadAllBytes($file))
    foreach ($private in @($root, $env:USERPROFILE, $cargoHome, $TargetDir)) {
        foreach ($form in @($private, $private.Replace('\', '/'))) {
            if ($text.IndexOf($form, [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw "$file contains a local path" }
        }
    }
    Get-Item -LiteralPath $file | Select-Object Name, Length
}
finally {
    $env:CARGO_ENCODED_RUSTFLAGS, $env:MODRANTH_PARTS = $oldFlags, $oldParts
    Pop-Location
}
