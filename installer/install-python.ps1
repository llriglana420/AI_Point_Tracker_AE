param(
    [string]$RootDir = (Join-Path $env:LOCALAPPDATA "AI_Point_Tracker")
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$PythonVersion = "3.12.16"
$BuildRelease = "20261110"
$AssetName = "cpython-$PythonVersion+$BuildRelease-x86_64-pc-windows-msvc-install_only_stripped.tar.gz"
$PythonUrl = "https://github.com/astral-sh/python-build-standalone/releases/download/$BuildRelease/cpython-$PythonVersion%2B$BuildRelease-x86_64-pc-windows-msvc-install_only_stripped.tar.gz"
$ExpectedSha256 = "355EE61B8207B91574491B1C6DC9B0EBB4408FC56BFAFE498F3EF439314B52DC"
$InstallDir = Join-Path $RootDir "python"
$PythonExe = Join-Path $InstallDir "python.exe"
$DownloadDir = Join-Path $RootDir "downloads"
$ArchivePath = Join-Path $DownloadDir $AssetName
$DownloadPath = "$ArchivePath.download"
$TranscriptPath = Join-Path $RootDir "install-python.log"
$transcriptStarted = $false


function Test-PythonArchive {
    param([string]$Path)

    if (-not (Test-Path $Path -PathType Leaf)) {
        return $false
    }
    return (Get-FileHash -Algorithm SHA256 -Path $Path).Hash -eq $ExpectedSha256
}


New-Item -ItemType Directory -Force -Path $RootDir, $DownloadDir | Out-Null

try {
    Start-Transcript -Path $TranscriptPath -Append | Out-Null
    $transcriptStarted = $true
    Write-Host "AI Point Tracker: preparing private CPython $PythonVersion x64"
    Write-Host "Source: Astral python-build-standalone ($BuildRelease)"
    Write-Host "Destination: $InstallDir"
    Write-Host "The system Python, registry, and PATH will not be changed."

    if (Test-Path $PythonExe -PathType Leaf) {
        & $PythonExe -c "import sys; raise SystemExit(0 if (3, 12) <= sys.version_info < (3, 13) and sys.maxsize > 2**32 else 1)"
        if ($LASTEXITCODE -eq 0) {
            Write-Host "Private Python is already installed."
            exit 0
        }
    }

    if (Test-PythonArchive -Path $ArchivePath) {
        Write-Host "Using the previously downloaded and verified Python archive."
    } else {
        if (Test-Path $ArchivePath) {
            Write-Host "The cached archive failed SHA-256 verification; downloading a fresh copy."
        }
        Write-Host "Downloading private Python..."
        Invoke-WebRequest -Uri $PythonUrl -OutFile $DownloadPath -UseBasicParsing -TimeoutSec 300
        if (-not (Test-PythonArchive -Path $DownloadPath)) {
            throw "The downloaded Python archive failed SHA-256 verification. File preserved at $DownloadPath"
        }
        Move-Item -Force -Path $DownloadPath -Destination $ArchivePath
    }

    $TarExe = Join-Path $env:SystemRoot "System32\tar.exe"
    if (-not (Test-Path $TarExe -PathType Leaf)) {
        throw "Windows tar.exe was not found at $TarExe"
    }
    $ExtractDir = Join-Path $RootDir ("python-extract-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $ExtractDir | Out-Null
    Write-Host "Extracting private Python..."
    & $TarExe -xzf $ArchivePath -C $ExtractDir
    if ($LASTEXITCODE -ne 0) {
        throw "Python archive extraction failed with exit code $LASTEXITCODE. See $TranscriptPath"
    }

    $ExtractedPythonDir = Join-Path $ExtractDir "python"
    if (-not (Test-Path (Join-Path $ExtractedPythonDir "python.exe") -PathType Leaf)) {
        throw "The archive did not contain the expected python folder."
    }
    if (Test-Path $InstallDir) {
        $BackupDir = Join-Path $RootDir "backups"
        New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
        $BackupPath = Join-Path $BackupDir ("python-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
        Write-Host "Preserving the previous private Python as: $BackupPath"
        Move-Item -Path $InstallDir -Destination $BackupPath
    }
    Move-Item -Path $ExtractedPythonDir -Destination $InstallDir

    if (-not (Test-Path $PythonExe -PathType Leaf)) {
        throw "Python extraction finished but python.exe was not found at $PythonExe"
    }
    & $PythonExe -c "import ensurepip, sys, venv; raise SystemExit(0 if (3, 12) <= sys.version_info < (3, 13) and sys.maxsize > 2**32 else 1)"
    if ($LASTEXITCODE -ne 0) {
        throw "Private Python verification failed."
    }

    Write-Host "Private Python is ready: $PythonExe"
    & $PythonExe --version
} catch {
    Write-Host ""
    Write-Host "[ERROR] Could not install private Python 3.12."
    Write-Host $_.Exception.Message
    Write-Host "Log: $TranscriptPath"
    exit 1
} finally {
    if ($transcriptStarted) {
        Stop-Transcript | Out-Null
    }
}
