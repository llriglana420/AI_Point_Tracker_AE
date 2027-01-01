; OpenTrack — standalone Windows installer (Inno Setup 6)
; Optional command-line flags for silent/deploy installs:
;   /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
;   /ENGINE=yes|no   (default yes — install Python engine now)
;   /GPU=auto|cuda|cpu (default auto)
;   /RUNTIMEDIR=path (default %LOCALAPPDATA%\OpenTrack)
; Installs the CEP panel into the per-user Adobe CEP extensions folder (no admin
; rights required) and optionally downloads/installs the Python AI runtime.

#ifndef AppVersion
  #define AppVersion "1.0.19a"
#endif

#define AppName "OpenTrack"
#define AppPublisher "anikmua"
#define AppURL "https://github.com/llriglana420/Open_tracker_AE"
#define AppIdGuid "{{5A86C8ED-C87A-4904-8D33-C64451964521}"

[Setup]
AppId={#AppIdGuid}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}
AppUpdatesURL={#AppURL}/releases
DefaultDirName={userappdata}\Adobe\CEP\extensions\com.opentrack.panel
UsePreviousAppDir=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableWelcomePage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
MinVersion=10.0.17763
OutputDir=..\release
OutputBaseFilename=OpenTrack-Setup-v{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=assets\opentrack.ico
UninstallDisplayIcon={app}\opentrack.ico
UninstallDisplayName=OpenTrack {#AppVersion} (After Effects CEP)
CloseApplications=no
RestartApplications=no
ChangesAssociations=no
LicenseFile=..\LICENSE

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"

[Messages]
FinishedLabelNoIcons=Setup has finished installing [name] on your computer.%n%nRestart After Effects and open Window > Extensions > OpenTrack to start using OpenTrack.
russian.FinishedLabelNoIcons=Программа [name] установлена на ваш компьютер.%n%nПерезапустите After Effects и откройте «Окно > Расширения > OpenTrack», чтобы начать работу с OpenTrack.

[CustomMessages]
WelcomeSub=Point-tracking AI extension for Adobe After Effects
WelcomeInfo=OpenTrack installs the CEP panel into your per-user After Effects extensions folder and, optionally, prepares the Python AI engine (TAPNext++).%n%nNo administrator rights are required. You do not need a system Python installed.
GpuPageTitle=Choose AI engine device
GpuPageSub=Select how OpenTrack should run tracking on this computer
GpuPageDesc=NVIDIA GPUs with CUDA are strongly recommended for speed. If you are unsure, leave the automatic option selected.
GpuAuto=Auto (recommended): NVIDIA CUDA 12.8 if a GPU is available, otherwise CPU
GpuCuda=NVIDIA GPU (CUDA 12.8) — fastest tracking, downloads about 3 GB
GpuCpu=CPU only — no NVIDIA GPU needed, slower tracking, downloads about 300 MB
EngineNowCheck=Download and install the Python AI engine now (recommended)
CloseAEMsg=Adobe After Effects is currently running.%n%nClose After Effects so the panel files can be updated, then click "Retry". To cancel installation, click "Cancel".
CloseAECancel=Setup is paused. Close After Effects and click Install to try again.
EngineStage1=Checking Python 3.10–3.12...
EngineStage2=Preparing Python runtime (downloading PyTorch packages, please wait)...
EngineStage3=Installing PyTorch (CUDA 12.8 or CPU)...
EngineStage4=Installing TAPNet and remaining dependencies...
EngineStage5=Verifying AI runtime and finalizing installation...
EngineStarting=Starting AI engine installer...
EngineDone=AI engine installed successfully.
EngineFailMsg=The Python AI engine could not be installed automatically.%n%nThe CEP panel files are installed, and you can retry later.%n%nLog file:%n%1%n%nClick "Retry" to try the engine installation again, or "Cancel" to finish anyway (you can run setup\installer\install-engine.ps1 later).
EngineFailOpenLog=Open the installation log file? Yes — open log, No — finish setup without engine.
EngineFinishWarning=Note: the Python AI engine was not installed. Once connected to the internet, run setup\installer\install-engine.ps1 inside the OpenTrack extension folder and restart After Effects.
russian.WelcomeSub=Расширение AI-трекинга точек для Adobe After Effects
russian.WelcomeInfo=OpenTrack установит CEP-панель в пользовательскую папку расширений After Effects и, по вашему выбору, подготовит Python-движок (TAPNext++).%n%nПрава администратора не требуются. Устанавливать системный Python заранее не нужно.
russian.GpuPageTitle=Выбор устройства для AI-движка
russian.GpuPageSub=Укажите, на каком устройстве запускать отслеживание
russian.GpuPageDesc=Для быстрого трекинга рекомендуется видеокарта NVIDIA с CUDA. Если не уверены — оставьте автоматический режим.
russian.GpuAuto=Автоматически (рекомендуется): CUDA 12.8 при наличии NVIDIA, иначе CPU
russian.GpuCuda=NVIDIA GPU (CUDA 12.8) — максимальная скорость, скачивание ~3 ГБ
russian.GpuCpu=Только CPU — без видеокарты NVIDIA, медленнее, скачивание ~300 МБ
russian.EngineNowCheck=Скачать и установить Python-движок сейчас (рекомендуется)
russian.CloseAEMsg=Сейчас запущен Adobe After Effects.%n%nЗакройте After Effects, чтобы панель корректно обновилась, и нажмите «Повтор». Для отмены нажмите «Отмена».
russian.CloseAECancel=Установка приостановлена. Закройте After Effects и снова нажмите «Установить».
russian.EngineStage1=Проверка Python 3.10–3.12...
russian.EngineStage2=Подготовка Python-окружения (скачивание пакетов, подождите)...
russian.EngineStage3=Установка PyTorch (CUDA 12.8 или CPU)...
russian.EngineStage4=Установка TAPNet и остальных зависимостей...
russian.EngineStage5=Проверка AI-движка и завершение установки...
russian.EngineStarting=Запуск установщика AI-движка...
russian.EngineDone=AI-движок успешно установлен.
russian.EngineFailMsg=Не удалось автоматически установить Python AI-движок.%n%nФайлы CEP-панели установлены, движок можно доустановить позже.%n%nЛог установки:%n%1%n%nНажмите «Повтор», чтобы повторить установку движка, или «Отмена», чтобы завершить без движка.
russian.EngineFailOpenLog=Открыть файл лога установки? Да — открыть лог, Нет — завершить без движка.
russian.EngineFinishWarning=Внимание: Python AI-движок не был установлен. После подключения к интернету запустите файл setup\installer\install-engine.ps1 из папки расширения панели и перезапустите After Effects.

[Registry]
Root: HKCU; Subkey: "Software\Adobe\CSXS.9"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.10"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.11"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.12"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.13"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.14"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"

[Files]
; Panel payload straight into CEP extensions directory
Source: "..\cep\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "__pycache__\*,*.pyc,*.pyo,weights\*"
Source: "assets\opentrack.ico"; DestDir: "{app}"; Flags: ignoreversion
; Standalone engine setup kit for first-run setup and future repair
Source: "..\cep\*"; DestDir: "{app}\setup\cep"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "__pycache__\*,*.pyc,*.pyo,weights\*"
Source: "..\requirements.txt"; DestDir: "{app}\setup"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}\setup"; Flags: ignoreversion
Source: "..\THIRD_PARTY_NOTICES.md"; DestDir: "{app}\setup"; Flags: ignoreversion
Source: "bootstrap.py"; DestDir: "{app}\setup\installer"; Flags: ignoreversion
Source: "install-python.ps1"; DestDir: "{app}\setup\installer"; Flags: ignoreversion
Source: "install-engine.ps1"; DestDir: "{app}\setup\installer"; Flags: ignoreversion

[UninstallDelete]
Type: filesandordirs; Name: "{app}\setup"
Type: dirifempty; Name: "{app}"

[Code]
function GetTickCount32: Cardinal; external 'GetTickCount@kernel32.dll stdcall';
function UpdateWindow(Handle: Longint): Boolean; external 'UpdateWindow@user32.dll stdcall';

var
  GpuPage: TInputOptionWizardPage;
  EngineNowCheck: TNewCheckBox;
  EngineMemo: TMemo;
  EngineLogFile: String;
  EngineDoneFile: String;
  ShownLineCount: Integer;
  EngineFinished: Boolean;
  EngineExitCode: Integer;
  EngineProgressPos: Integer;
  EngineStartTick: Cardinal;

function IsAfterFXRunning: Boolean;
var
  CheckFile: String;
  Content: AnsiString;
  RC: Integer;
begin
  Result := False;
  CheckFile := ExpandConstant('{tmp}\opentrack-ae-proc.txt');
  if FileExists(CheckFile) then DeleteFile(CheckFile);
  if not Exec(ExpandConstant('{cmd}'), '/C tasklist /FI "IMAGENAME eq AfterFX.exe" /NH > "' + CheckFile + '" 2>&1', '', SW_HIDE, ewWaitUntilTerminated, RC) then
    Exit;
  if FileExists(CheckFile) and LoadStringFromFile(CheckFile, Content) then
    Result := Pos('AfterFX.exe', Content) > 0;
end;

function InitializeSetup: Boolean;
begin
  Result := True;
  if WizardSilent and IsAfterFXRunning then
  begin
    Log('After Effects is running. Silent installation aborted before file copy.');
    Result := False;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if WizardSilent then Exit;
  while IsAfterFXRunning do
  begin
    if MsgBox(CustomMessage('CloseAEMsg'), mbConfirmation, MB_RETRYCANCEL) <> IDRETRY then
    begin
      Result := CustomMessage('CloseAECancel');
      Exit;
    end;
  end;
end;

procedure MigrateLegacyPanel;
var
  OldDir, ManifestPath, DestDir, BackupRoot: String;
  Content: AnsiString;
begin
  OldDir := ExpandConstant('{userappdata}\Adobe\CEP\extensions\com.aipointtracker.panel');
  ManifestPath := OldDir + '\CSXS\manifest.xml';
  if not DirExists(OldDir) or not FileExists(ManifestPath) then Exit;
  if not LoadStringFromFile(ManifestPath, Content) then Exit;
  { Safety: move only our legacy bundle ID, never other extensions }
  if Pos('ExtensionBundleId="com.aipointtracker.panel"', Content) = 0 then
  begin
    Log('Legacy folder manifest has a different ExtensionBundleId; left untouched.');
    Exit;
  end;
  BackupRoot := ExpandConstant('{localappdata}\OpenTrack\legacy-panel-backup');
  ForceDirectories(BackupRoot);
  DestDir := BackupRoot + '\com.aipointtracker.panel';
  if DirExists(DestDir) or FileExists(DestDir) then
    DestDir := BackupRoot + '\com.aipointtracker.panel-' + IntToStr(GetTickCount32);
  if RenameFile(OldDir, DestDir) then
    Log('Legacy panel moved out of CEP extensions to backup: ' + DestDir)
  else
    Log('Warning: could not move legacy panel folder to backup: ' + OldDir);
end;

procedure InitializeWizard;
var
  ParentControl: TWinControl;
begin
  GpuPage := CreateInputOptionPage(wpWelcome,
    CustomMessage('GpuPageTitle'), CustomMessage('GpuPageSub'),
    CustomMessage('GpuPageDesc'), True, False);
  GpuPage.Add(CustomMessage('GpuAuto'));
  GpuPage.Add(CustomMessage('GpuCuda'));
  GpuPage.Add(CustomMessage('GpuCpu'));
  GpuPage.SelectedValueIndex := 0;
  if ExpandConstant('{param:GPU|auto}') = 'cuda' then GpuPage.SelectedValueIndex := 1;
  if ExpandConstant('{param:GPU|auto}') = 'cpu' then GpuPage.SelectedValueIndex := 2;

  EngineNowCheck := TNewCheckBox.Create(GpuPage);
  EngineNowCheck.Parent := GpuPage.Surface;
  EngineNowCheck.Caption := CustomMessage('EngineNowCheck');
  EngineNowCheck.Checked := True;
  if ExpandConstant('{param:ENGINE|yes}') = 'no' then EngineNowCheck.Checked := False;
  EngineNowCheck.Left := ScaleX(4);
  EngineNowCheck.Top := GpuPage.SurfaceHeight - ScaleY(42);
  EngineNowCheck.Width := GpuPage.SurfaceWidth - ScaleX(16);
  EngineNowCheck.Height := ScaleY(24);
  EngineNowCheck.Anchors := [akLeft, akBottom, akRight];

  ParentControl := WizardForm.InstallingPage;
  EngineMemo := TMemo.Create(ParentControl);
  EngineMemo.Parent := ParentControl;
  EngineMemo.Left := ScaleX(0);
  EngineMemo.Top := ScaleY(92);
  EngineMemo.Width := ParentControl.Width - ScaleX(16);
  EngineMemo.Height := ParentControl.Height - ScaleY(100);
  EngineMemo.ReadOnly := True;
  EngineMemo.ScrollBars := ssVertical;
  EngineMemo.WordWrap := False;
  EngineMemo.Anchors := [akLeft, akTop, akRight, akBottom];
  EngineMemo.Font.Name := 'Consolas';
  EngineMemo.Font.Size := 8;
end;

procedure UpdateEngineProgress(NewPos: Integer);
begin
  if NewPos > EngineProgressPos then
  begin
    EngineProgressPos := NewPos;
    WizardForm.ProgressGauge.Position := NewPos;
  end;
end;

procedure HandleLogLine(const RawLine: String);
var
  LineStr: String;
begin
  LineStr := TrimRight(RawLine);
  if LineStr = '' then Exit;
  EngineMemo.Lines.Add(LineStr);

  if Pos('[STAGE 1/5]', LineStr) = 1 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage1');
    UpdateEngineProgress(5);
  end
  else if Pos('[STAGE 2/5]', LineStr) = 1 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage2');
    UpdateEngineProgress(15);
  end
  else if Pos('Installing the pinned', LineStr) > 0 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage3');
    UpdateEngineProgress(25);
  end
  else if Pos('Collecting torch==', LineStr) > 0 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage3');
    UpdateEngineProgress(30);
  end
  else if Pos('Collecting torchvision', LineStr) > 0 then
  begin
    UpdateEngineProgress(45);
  end
  else if Pos('Collecting ', LineStr) = 1 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage4');
    UpdateEngineProgress(65);
  end
  else if Pos('Installing collected packages', LineStr) > 0 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage4');
    UpdateEngineProgress(78);
  end
  else if Pos('[STAGE 5/5]', LineStr) = 1 then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('EngineStage5');
    UpdateEngineProgress(96);
  end
  else if Pos('Runtime verified:', LineStr) > 0 then
  begin
    UpdateEngineProgress(99);
  end;
end;

procedure PumpEngineLog(FlushLast: Boolean);
var
  Raw: AnsiString;
  S, LineStr: String;
  I, LineStart, LineNo: Integer;
begin
  if not FileExists(EngineLogFile) then Exit;
  Raw := '';
  try
    if not LoadStringFromFile(EngineLogFile, Raw) then Exit;
  except
    Exit;
  end;
  S := String(Raw);
  LineStart := 1;
  LineNo := 0;
  for I := 1 to Length(S) do
  begin
    if S[I] = #10 then
    begin
      LineNo := LineNo + 1;
      if LineNo > ShownLineCount then
      begin
        LineStr := Copy(S, LineStart, I - LineStart);
        if (Length(LineStr) > 0) and (LineStr[Length(LineStr)] = #13) then
          LineStr := Copy(LineStr, 1, Length(LineStr) - 1);
        if (LineNo = 1) and (Pos('OpenTrack engine setup started', LineStr) > 0) then
          LineStr := 'OpenTrack engine setup started';
        HandleLogLine(LineStr);
        ShownLineCount := LineNo;
      end;
      LineStart := I + 1;
    end;
  end;
  if FlushLast and (LineStart <= Length(S)) then
    HandleLogLine(Copy(S, LineStart, Length(S) - LineStart + 1));
end;

procedure EnginePoll;
var
  StatusText: AnsiString;
begin
  PumpEngineLog(False);
  if FileExists(EngineDoneFile) then
  begin
    if LoadStringFromFile(EngineDoneFile, StatusText) then
    begin
      EngineExitCode := StrToIntDef(String(Trim(StatusText)), 1);
      EngineFinished := True;
    end;
  end;
  if (Cardinal(GetTickCount32 - EngineStartTick) > Cardinal(30000)) and not FileExists(EngineLogFile) and not FileExists(EngineDoneFile) then
  begin
    EngineExitCode := -1;
    EngineFinished := True;
  end;
  if Cardinal(GetTickCount32 - EngineStartTick) > Cardinal(2700000) then
  begin
    EngineExitCode := -1;
    EngineFinished := True;
  end;
end;

procedure RunEngineOnce(ModeParam: String; RootDir: String);
var
  ScriptPath, CmdLine: String;
  WshShell: Variant;
begin
  EngineLogFile := ExpandConstant('{tmp}\opentrack-engine-setup.log');
  EngineDoneFile := ExpandConstant('{tmp}\opentrack-engine-setup.done');
  if FileExists(EngineDoneFile) then DeleteFile(EngineDoneFile);
  if FileExists(EngineLogFile) then DeleteFile(EngineLogFile);
  ShownLineCount := 0;
  EngineFinished := False;
  EngineExitCode := 1;
  EngineProgressPos := 0;

  EngineMemo.Clear;
  WizardForm.ProgressGauge.Min := 0;
  WizardForm.ProgressGauge.Max := 100;
  WizardForm.ProgressGauge.Position := 0;
  WizardForm.StatusLabel.Caption := CustomMessage('EngineStarting');

  ScriptPath := ExpandConstant('{app}\setup\installer\install-engine.ps1');
  CmdLine := 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + ScriptPath + '"' +
             ' -Mode ' + ModeParam +
             ' -ExtensionDir "' + ExpandConstant('{app}') + '"' +
             ' -RootDir "' + RootDir + '"' +
             ' -LogPath "' + EngineLogFile + '" -DonePath "' + EngineDoneFile + '"';

  WshShell := CreateOleObject('WScript.Shell');
  WshShell.Run(CmdLine, 0, False);

  EngineStartTick := GetTickCount32;
  WizardForm.CancelButton.Enabled := False;
  try
    while not EngineFinished do
    begin
      EnginePoll;
      UpdateWindow(EngineMemo.Handle);
      UpdateWindow(WizardForm.StatusLabel.Handle);
      UpdateWindow(WizardForm.ProgressGauge.Handle);
      Sleep(200);
    end;
  finally
    WizardForm.CancelButton.Enabled := True;
  end;
  PumpEngineLog(True);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  RootDir, ModeParam, MsgText, PersistLog: String;
  LogOpenRc: Integer;
begin
  if CurStep = ssInstall then
  begin
    MigrateLegacyPanel;
    Exit;
  end;
  if CurStep <> ssPostInstall then Exit;
  if not EngineNowCheck.Checked then Exit;

  if GpuPage.SelectedValueIndex = 1 then ModeParam := 'cuda'
  else if GpuPage.SelectedValueIndex = 2 then ModeParam := 'cpu'
  else ModeParam := 'auto';

  RootDir := ExpandConstant('{param:RUNTIMEDIR|}');
  if RootDir = '' then RootDir := ExpandConstant('{localappdata}\OpenTrack');

  RunEngineOnce(ModeParam, RootDir);
  while EngineExitCode <> 0 do
  begin
    if WizardSilent then Exit;
    ForceDirectories(ExpandConstant('{localappdata}\OpenTrack'));
    PersistLog := ExpandConstant('{localappdata}\OpenTrack\engine-setup.log');
    if FileExists(EngineLogFile) then CopyFile(EngineLogFile, PersistLog, False);
    MsgText := CustomMessage('EngineFailMsg');
    StringChangeEx(MsgText, '%1', PersistLog, False);
    if MsgBox(MsgText, mbError, MB_RETRYCANCEL) = IDRETRY then
      RunEngineOnce(ModeParam, RootDir)
    else
    begin
      if MsgBox(CustomMessage('EngineFailOpenLog'), mbConfirmation, MB_YESNO) = IDYES then
        Exec(ExpandConstant('{cmd}'), '/c start "" "' + PersistLog + '"', '', SW_HIDE, ewNoWait, LogOpenRc);
      Exit;
    end;
  end;

  WizardForm.StatusLabel.Caption := CustomMessage('EngineDone');
  WizardForm.ProgressGauge.Position := 100;
  Sleep(900);
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpFinished) and EngineNowCheck.Checked and (EngineExitCode <> 0) and not WizardSilent then
  begin
    MsgBox(CustomMessage('EngineFinishWarning'), mbError, MB_OK);
  end;
end;
