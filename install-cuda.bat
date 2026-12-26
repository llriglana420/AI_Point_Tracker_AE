@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo AI Point Tracker 1.0.10b - NVIDIA CUDA installation / repair
echo This installs PyTorch with CUDA 12.8 support. A separate CUDA Toolkit is not required.
echo An up-to-date NVIDIA driver and an internet connection are required.
echo The download is large; keep this window open until verification finishes.
echo.

call "%~dp0install.bat" --cuda %*
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo.
  echo [ERROR] CUDA installation or verification failed.
  echo Check the NVIDIA driver and the installation log shown above.
)
if "%~1"=="" pause
endlocal & exit /b %RESULT%
