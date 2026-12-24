@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo AI Point Tracker 1.0.5 - automatic installation
echo.

set "PYTHON_CMD="
if exist "%~dp0venv\Scripts\python.exe" set PYTHON_CMD="%~dp0venv\Scripts\python.exe"

if not defined PYTHON_CMD (
  where py >nul 2>&1
  if not errorlevel 1 (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) and sys.maxsize > 2**32 else 1)" >nul 2>&1
    if not errorlevel 1 set "PYTHON_CMD=py -3"
  )
)

if not defined PYTHON_CMD (
  where python >nul 2>&1
  if not errorlevel 1 (
    python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) and sys.maxsize > 2**32 else 1)" >nul 2>&1
    if not errorlevel 1 set "PYTHON_CMD=python"
  )
)

if not defined PYTHON_CMD (
  echo [ERROR] Python 3.10 or newer ^(64-bit^) was not found.
  echo Install Python from https://www.python.org/downloads/windows/
  echo Enable "Add Python to PATH" or install the Python launcher, then run this file again.
  echo The Microsoft Store Python alias is not a complete Python installation.
  exit /b 1
)

%PYTHON_CMD% "%~dp0installer\bootstrap.py" %*
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo.
  echo [ERROR] Installation was not completed. Review the message above and run install.bat again.
  echo Existing panel files and the previous runtime were not intentionally removed.
  exit /b %RESULT%
)

echo.
echo Installation completed. Start After Effects and open:
echo Window ^> Extensions ^> AI Point Tracker
endlocal
