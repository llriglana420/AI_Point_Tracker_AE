@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo AI Point Tracker 1.0.10b - automatic installation
echo.

set "APP_ROOT=%LOCALAPPDATA%\AI_Point_Tracker"
if not defined LOCALAPPDATA set "APP_ROOT=%USERPROFILE%\.local\share\AI_Point_Tracker"
set "MANAGED_PYTHON=%APP_ROOT%\python\python.exe"
set "PYTHON_CMD="

rem Prefer the private Python installed by this setup.
if exist "%MANAGED_PYTHON%" (
  "%MANAGED_PYTHON%" -c "import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)" >nul 2>&1
  if not errorlevel 1 set PYTHON_CMD="%MANAGED_PYTHON%"
)

rem Preserve the development workflow when running from a repository.
if not defined PYTHON_CMD (
  if exist "%~dp0venv\Scripts\python.exe" (
    "%~dp0venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)" >nul 2>&1
    if not errorlevel 1 set PYTHON_CMD="%~dp0venv\Scripts\python.exe"
  )
)

rem Reuse a supported system Python when one is already available.
if not defined PYTHON_CMD (
  where py >nul 2>&1
  if not errorlevel 1 (
    for %%V in (3.12 3.11 3.10) do (
      if not defined PYTHON_CMD (
        py -%%V -c "import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)" >nul 2>&1
        if not errorlevel 1 set "PYTHON_CMD=py -%%V"
      )
    )
  )
)

if not defined PYTHON_CMD (
  where python >nul 2>&1
  if not errorlevel 1 (
    python -c "import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)" >nul 2>&1
    if not errorlevel 1 set "PYTHON_CMD=python"
  )
)

rem No compatible Python: install a private copy without changing the system.
if not defined PYTHON_CMD (
  echo No supported system Python was found.
  echo AI Point Tracker will download and install private Python 3.12 x64.
  echo Existing Python installations and PATH will not be changed.
  echo.
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\install-python.ps1" -RootDir "%APP_ROOT%"
  if errorlevel 1 (
    echo.
    echo [ERROR] Private Python installation failed. See:
    echo %APP_ROOT%\install-python.log
    if "%~1"=="" pause
    exit /b 1
  )
  if exist "%MANAGED_PYTHON%" (
    "%MANAGED_PYTHON%" -c "import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)" >nul 2>&1
    if not errorlevel 1 set PYTHON_CMD="%MANAGED_PYTHON%"
  )
)

if not defined PYTHON_CMD (
  echo [ERROR] Python installation finished, but a supported interpreter was not found.
  echo See %APP_ROOT%\install-python.log
  if "%~1"=="" pause
  exit /b 1
)

%PYTHON_CMD% "%~dp0installer\bootstrap.py" %*
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo.
  echo [ERROR] Installation was not completed. Review the message above and run install.bat again.
  echo Existing panel files were preserved; an incompatible runtime may have been moved to backups.
  echo Log: %APP_ROOT%\install.log
  if "%~1"=="" pause
  exit /b %RESULT%
)

echo.
echo Installation completed. Start After Effects and open:
echo Window ^> Extensions ^> AI Point Tracker
echo Log: %APP_ROOT%\install.log
if "%~1"=="" pause
endlocal
