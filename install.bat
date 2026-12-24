@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo AI Point Tracker 1.0.6 - automatic installation
echo.

set "PYTHON_CMD="
if exist "%~dp0venv\Scripts\python.exe" (
  "%~dp0venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if (3,10) <= sys.version_info < (3,13) and sys.maxsize > 2**32 else 1)" >nul 2>&1
  if not errorlevel 1 set PYTHON_CMD="%~dp0venv\Scripts\python.exe"
)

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

if not defined PYTHON_CMD (
  echo [ERROR] Supported Python 3.10-3.12 ^(64-bit^) was not found.
  echo Python 3.12 is recommended: https://www.python.org/downloads/windows/
  echo Install it with the Python launcher or "Add Python to PATH", then run this file again.
  echo This installer currently supports Python 3.10-3.12 only.
  echo The Microsoft Store Python alias is not a complete Python installation.
  exit /b 1
)

%PYTHON_CMD% "%~dp0installer\bootstrap.py" %*
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo.
  echo [ERROR] Installation was not completed. Review the message above and run install.bat again.
  echo Existing panel files were preserved; an incompatible runtime may have been moved to backups.
  exit /b %RESULT%
)

echo.
echo Installation completed. Start After Effects and open:
echo Window ^> Extensions ^> AI Point Tracker
endlocal
