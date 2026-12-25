& {
  Set-StrictMode -Off
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $from = 'https://github.com/Fundryi/modranth/releases/latest/download'
  $name = 'modranth-windows.exe'
  $folder = "$env:LOCALAPPDATA\Temp"
  $program = "$folder\modranth-old-$([guid]::NewGuid()).exe"

  try {
    if ($env:OS -ne 'Windows_NT') {
      throw 'This is only for Windows. Other systems: https://modranth.fundryi.de'
    }
    if ("$($ExecutionContext.SessionState.LanguageMode)" -ne 'FullLanguage') {
      throw 'Windows allows only signed programs here, and Modranth is not signed. Nothing was installed.'
    }
    $user = [Security.Principal.WindowsIdentity]::GetCurrent()
    $isAdministrator = ([Security.Principal.WindowsPrincipal]$user).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $uac = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name EnableLUA -ErrorAction SilentlyContinue
    if ($isAdministrator -and $uac.EnableLUA -ne 0 -and $user.User.Value -notlike '*-500') {
      throw 'This window runs as administrator. Open PowerShell the normal way and paste the command again.'
    }

    Write-Host 'Downloading Modranth from GitHub.'
    try {
      $sums = Invoke-RestMethod "$from/SHA256SUMS" -UseBasicParsing
      $null = New-Item $folder -ItemType Directory -Force
      Invoke-WebRequest "$from/$name" -UseBasicParsing -OutFile $program
    } catch {
      throw "Could not download Modranth from GitHub. Nothing was installed. $($_.Exception.Message)"
    }

    try {
      $sum = (Get-FileHash -LiteralPath $program -Algorithm SHA256).Hash
    } catch {
      throw "Could not read the download. Nothing was installed. $($_.Exception.Message)"
    }
    if ($sums -split '\r?\n' -notcontains "$sum  $name") {
      throw 'The download does not match its checksum. Nothing was installed. Please try again.'
    }

    try {
      $window = Start-Process -FilePath $program -PassThru
    } catch {
      throw "Windows did not start Modranth. Nothing was installed. $($_.Exception.Message)"
    }
    Write-Host 'The Modranth window opens now. Close this one when you are done there.'
    $window | Wait-Process
  } catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
  } finally {
    Remove-Item -LiteralPath $program -Force -ErrorAction SilentlyContinue
  }
}
