param(
    [ValidateSet("auto", "cuda", "cpu")]
    [string]$Mode = "auto",
    [string]$ExtensionDir = (Join-Path $env:APPDATA "Adobe\CEP\extensions\com.aipointtracker.panel"),
    [string]$RootDir = (Join-Path $env:LOCALAPPDATA "AI_Point_Tracker"),
    [string]$LogPath = "",
    [string]$DonePath = ""
)

# Non-interactive engine installer used by OpenTrack-Setup.exe and by manual repair.
# Writes a UTF-8 log and a completion marker file (exit code) for the Inno Setup wizard.

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
try {
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {}

$ScriptDir = $PSScriptRoot
$Bootstrap = Join-Path $ScriptDir "bootstrap.py"
$InstallPythonScript = Join-Path $ScriptDir "install-python.ps1"
if ($LogPath -eq "") { $LogPath = Join-Path $RootDir "engine-setup.log" }
if ($DonePath -eq "") { $DonePath = Join-Path $RootDir "engine-setup.done" }
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

try { Remove-Item $DonePath -Force -ErrorAction SilentlyContinue } catch {}

function Write-LogBytes {
    param([byte[]]$Bytes, [switch]$Truncate)
    # Inno Setup reads the log via LoadStringFromFile every 200 ms, which briefly
    # denies concurrent writers. Retry on sharing violations, use ReadWrite/Delete
    # sharing, and never let a log-write failure abort the engine installation.
    $mode = [System.IO.FileMode]::OpenOrCreate
    if ($Truncate) { $mode = [System.IO.FileMode]::Create }
    $share = [System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $fs = $null
        try {
            $fs = New-Object System.IO.FileStream($LogPath, $mode, [System.IO.FileAccess]::Write, $share)
            if (-not $Truncate) { $fs.Seek(0, [System.IO.SeekOrigin]::End) | Out-Null }
            if ($Bytes.Length -gt 0) { $fs.Write($Bytes, 0, $Bytes.Length) }
            $fs.Close()
            $fs.Dispose()
            return
        } catch {
            if ($fs -ne $null) { try { $fs.Dispose() } catch {} }
            Start-Sleep -Milliseconds 30
        }
    }
}

function Write-Line {
    param([string]$Text)
    $clean = $Text -replace "`0", ""
    Write-LogBytes ($Utf8NoBom.GetBytes($clean + "`r`n"))
}

function Invoke-Logged {
    param(
        [string[]]$Prefix,
        [string[]]$Arguments
    )
    # Native tools like pip write progress to stderr; never turn stderr into a terminating error.
    $ErrorActionPreference = "Continue"
    $all = New-Object System.Collections.Generic.List[string]
    foreach ($item in $Prefix) { $all.Add($item) }
    foreach ($item in $Arguments) { $all.Add($item) }
    $exe = $all[0]
    $rest = @($all | Select-Object -Skip 1)
    Write-Line ("> " + $exe + " " + ($rest -join " "))
    & $exe @rest 2>&1 | ForEach-Object {
        if (($_ -is [System.Management.Automation.ErrorRecord]) -and $_.Exception -and $_.Exception.Message) {
            $msg = $_.Exception.Message
            if ($msg -ne "System.Management.Automation.RemoteException") { Write-Line $msg }
        } else {
            Write-Line ([string]$_)
        }
    }
    $code = $LASTEXITCODE
    Write-Line ("< exit code " + $code)
    return $code
}

function Test-SupportedPython {
    param([string[]]$Prefix)
    $ErrorActionPreference = "Continue"
    try {
        $all = New-Object System.Collections.Generic.List[string]
        foreach ($item in $Prefix) { $all.Add($item) }
        $all.Add("-c")
        $all.Add("import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)")
        $exe = $all[0]
        $rest = @($all | Select-Object -Skip 1)
        & $exe @rest *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

$ExitCode = 0
try {
    New-Item -ItemType Directory -Force -Path $RootDir | Out-Null
    $bomEncoding = New-Object System.Text.UTF8Encoding($true)
    Write-LogBytes ($bomEncoding.GetPreamble()) -Truncate
    Write-Line "OpenTrack engine setup started"
    Write-Line ("Mode: " + $Mode)
    Write-Line ("Runtime directory: " + $RootDir)
    Write-Line ("Extension directory: " + $ExtensionDir)

    Write-Line "[STAGE 1/5] Locating Python 3.10-3.12 x64"
    $PyPrefix = $null
    $managedPython = Join-Path $RootDir "python\python.exe"
    if (Test-Path $managedPython -PathType Leaf) {
        if (Test-SupportedPython @($managedPython)) {
            $PyPrefix = @($managedPython)
            Write-Line "Using managed private Python."
        }
    }

    if (-not $PyPrefix) {
        $pyLauncher = Get-Command "py.exe" -ErrorAction SilentlyContinue
        if ($pyLauncher) {
            foreach ($ver in @("-3.12", "-3.11", "-3.10")) {
                if (Test-SupportedPython @($pyLauncher.Source, $ver)) {
                    $PyPrefix = @($pyLauncher.Source, $ver)
                    Write-Line ("Using system Python launcher: " + $ver)
                    break
                }
            }
        }
    }

    if (-not $PyPrefix) {
        $pythonCmd = Get-Command "python.exe" -ErrorAction SilentlyContinue
        if ($pythonCmd -and $pythonCmd.Source -notlike "*\WindowsApps\*") {
            if (Test-SupportedPython @($pythonCmd.Source)) {
                $PyPrefix = @($pythonCmd.Source)
                Write-Line "Using system python.exe."
            }
        }
    }

    if (-not $PyPrefix) {
        Write-Line "No compatible system Python found. Downloading private CPython 3.12 (SHA-256 verified)..."
        $psArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $InstallPythonScript, "-RootDir", $RootDir)
        $code = Invoke-Logged @("powershell.exe") $psArgs
        if ($code -ne 0 -or -not (Test-Path $managedPython -PathType Leaf)) {
            throw "Private Python installation failed (exit code $code)."
        }
        if (-not (Test-SupportedPython @($managedPython))) {
            throw "Downloaded private Python failed version verification."
        }
        $PyPrefix = @($managedPython)
    }

    Write-Line "[STAGE 2/5] Preparing runtime and PyTorch (large download for CUDA may take 10-30 minutes)"
    $bootstrapArgs = @($Bootstrap, "--runtime-dir", $RootDir, "--extension-dir", $ExtensionDir)
    if ($Mode -eq "cuda") { $bootstrapArgs += "--cuda" }
    elseif ($Mode -eq "cpu") { $bootstrapArgs += "--cpu" }

    $bootCode = Invoke-Logged $PyPrefix $bootstrapArgs
    if ($bootCode -ne 0) {
        throw "Runtime bootstrap failed (exit code $bootCode)."
    }

    Write-Line "[STAGE 5/5] Engine and panel installation verified successfully"
} catch {
    $ExitCode = 1
    try { Write-Line ("[ERROR] " + $_.Exception.Message) } catch {}
} finally {
    try {
        $DoneParent = Split-Path $DonePath -Parent
        if ($DoneParent) { New-Item -ItemType Directory -Force -Path $DoneParent -ErrorAction SilentlyContinue | Out-Null }
        [System.IO.File]::WriteAllText($DonePath, [string]$ExitCode, $Utf8NoBom)
    } catch {}
}

exit $ExitCode
