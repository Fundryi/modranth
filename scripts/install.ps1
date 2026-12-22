& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $releases = 'https://github.com/Fundryi/modranth/releases/latest/download'
    $name = 'modranth-windows-x64.exe'
    if ($env:OS -ne 'Windows_NT') { throw 'This script is for Windows. On Linux, use install.sh.' }
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'modranth needs 64-bit Windows.' }

    $folder = Join-Path ([IO.Path]::GetTempPath()) "modranth-$([Guid]::NewGuid())"
    [void](New-Item -ItemType Directory -Path $folder)
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        Write-Host 'Downloading modranth ...'
        $program = Join-Path $folder $name
        $sums = Join-Path $folder 'SHA256SUMS'
        try {
            Invoke-WebRequest "$releases/$name" -OutFile $program -UseBasicParsing
            Invoke-WebRequest "$releases/SHA256SUMS" -OutFile $sums -UseBasicParsing
        } catch {
            throw "modranth could not be downloaded. Nothing was changed. $($_.Exception.Message)"
        }
        $sum = (Get-FileHash $program -Algorithm SHA256).Hash
        if ((Get-Content $sums) -notcontains "$sum  $name") { throw 'The download is damaged. Nothing was changed. Try again later.' }
        & $program install
    } finally {
        Remove-Item -LiteralPath $folder -Recurse -Force
    }
}
