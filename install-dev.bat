@echo off
setlocal
set "DEST=%APPDATA%\Adobe\CEP\extensions\com.aipointtracker.panel"

echo Installing AI Point Tracker to:
echo %DEST%
if not exist "%DEST%" mkdir "%DEST%"
xcopy "%~dp0cep\*" "%DEST%\" /E /I /Y /R >nul
if errorlevel 1 (
  echo Copy failed.
  exit /b 1
)

rem Verify and explicitly refresh the backend; older installs may lack this folder.
if not exist "%DEST%\backend" mkdir "%DEST%\backend"
copy /Y "%~dp0cep\backend\tracker.py" "%DEST%\backend\tracker.py" >nul
if not exist "%DEST%\backend\tracker.py" (
  echo Backend copy failed: %DEST%\backend\tracker.py
  exit /b 1
)

if exist "%~dp0venv\Scripts\python.exe" (
  if not exist "%DEST%\venv" mklink /J "%DEST%\venv" "%~dp0venv" >nul
)

for %%V in (9 10 11 12 13 14) do (
  reg add "HKCU\Software\Adobe\CSXS.%%V" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
)

echo.
echo Installed. Restart After Effects, then open:
echo Window ^> Extensions ^> AI Point Tracker
echo.
echo Python and the checkpoint are detected automatically in this development setup.
endlocal
