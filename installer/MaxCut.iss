#ifndef AppVersion
  #error AppVersion must be provided by build-installer.ps1
#endif

[Setup]
AppId={{C2D93D42-D355-4444-B836-E9529A3B7AC4}
AppName=MaxCut Business Edition
AppVersion={#AppVersion}
AppPublisher=MaxCut Studio
VersionInfoVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\MaxCut Studio
DisableDirPage=auto
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
AppMutex=Local\MaxCutStudio.InstalledDesktop
SetupMutex=Local\MaxCutStudio.Setup
CloseApplications=no
RestartApplications=no
ChangesAssociations=yes
UninstallDisplayIcon={app}\MaxCutLauncher.exe
SetupIconFile=..\desktop-bin\maxcut.ico
OutputBaseFilename=MaxCut-Setup-{#AppVersion}
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Tasks]
Name: desktopicon; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#Staging}\MaxCutLauncher.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Staging}\app\*"; DestDir: "{app}\versions\{#AppVersion}"; Flags: ignoreversion recursesubdirs createallsubdirs
#ifdef WebViewInstaller
Source: "{#WebViewInstaller}"; DestName: "WebView2Setup.exe"; Flags: dontcopy
#endif

[Icons]
Name: "{userprograms}\MaxCut Business Edition"; Filename: "{app}\MaxCutLauncher.exe"; WorkingDir: "{app}"
Name: "{userprograms}\MaxCut Launcher (Updates)"; Filename: "{app}\MaxCutLauncher.exe"; Parameters: "--launcher"; WorkingDir: "{app}"
Name: "{userdesktop}\MaxCut Business Edition"; Filename: "{app}\MaxCutLauncher.exe"; WorkingDir: "{app}"; Tasks: desktopicon
Name: "{userdesktop}\MaxCut Launcher"; Filename: "{app}\MaxCutLauncher.exe"; Parameters: "--launcher"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "{#InstallKey}"; ValueType: string; ValueName: "InstallDir"; ValueData: "{app}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "{#InstallKey}"; ValueType: string; ValueName: "PreviousVersion"; ValueData: "{code:PreviousVersion}"
Root: HKCU; Subkey: "Software\Classes\MaxCutStudio.Business.MC3"; ValueType: string; ValueData: "MaxCut Business Edition Project"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\MaxCutStudio.Business.MC3\DefaultIcon"; ValueType: string; ValueData: "{app}\MaxCutLauncher.exe,0"
Root: HKCU; Subkey: "Software\Classes\MaxCutStudio.Business.MC3\shell\open\command"; ValueType: string; ValueData: """{app}\MaxCutLauncher.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\.mc3\OpenWithProgids"; ValueType: string; ValueName: "MaxCutStudio.Business.MC3"; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mcx\OpenWithProgids"; ValueType: string; ValueName: "MaxCutStudio.Business.MC3"; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mcpack\OpenWithProgids"; ValueType: string; ValueName: "MaxCutStudio.Business.MC3"; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\Applications\MaxCutLauncher.exe"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "MaxCut Business Edition"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Applications\MaxCutLauncher.exe\DefaultIcon"; ValueType: string; ValueData: "{app}\MaxCutLauncher.exe,0"
Root: HKCU; Subkey: "Software\Classes\Applications\MaxCutLauncher.exe\shell\open\command"; ValueType: string; ValueData: """{app}\MaxCutLauncher.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\MaxCutLauncher.exe\SupportedTypes"; ValueType: string; ValueName: ".mc3"
Root: HKCU; Subkey: "Software\Classes\Applications\MaxCutLauncher.exe\SupportedTypes"; ValueType: string; ValueName: ".mcx"
Root: HKCU; Subkey: "Software\Classes\Applications\MaxCutLauncher.exe\SupportedTypes"; ValueType: string; ValueName: ".mcpack"

[Run]
Filename: "{app}\MaxCutLauncher.exe"; Description: "Open MaxCut Business Edition"; Flags: nowait postinstall skipifsilent

[Code]
const
  InstallKey = '{#InstallKey}';
  WebViewKey = 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
var
  OldVersion: String;
  OldInstallDir: String;

function PreviousVersion(Param: String): String;
begin
  if CompareText(OldInstallDir, ExpandConstant('{app}')) = 0 then
    Result := OldVersion
  else
    Result := '';
end;

function RestartAfterUpdate: Boolean;
var
  Index: Integer;
begin
  Result := False;
  if not WizardSilent then Exit;
  for Index := 1 to ParamCount do
    if CompareText(ParamStr(Index), '/MAXCUTRESTART') = 0 then
    begin
      Result := True;
      Exit;
    end;
end;

function InitializeSetup: Boolean;
var
  Current, Candidate: Int64;
begin
  Result := True;
  RegQueryStringValue(HKCU, InstallKey, 'InstallDir', OldInstallDir);
  if RegQueryStringValue(HKCU, InstallKey, 'CurrentVersion', OldVersion) and
    StrToVersion(OldVersion, Current) and StrToVersion('{#AppVersion}', Candidate) and
    (ComparePackedVersion(Current, Candidate) >= 0) and
    FileExists(OldInstallDir + '\versions\' + OldVersion + '\MaxCut.exe') and
    FileExists(OldInstallDir + '\versions\' + OldVersion + '\dist\index.html') then
  begin
    SuppressibleMsgBox('MaxCut ' + OldVersion + ' is already installed. Open it from the Start menu.', mbInformation, MB_OK, IDOK);
    Result := False;
  end;
end;

function HasWebView2In(RootKey: Integer): Boolean;
var
  Pv: String;
  Ver, Zero: Int64;
begin
  StrToVersion('0.0.0.0', Zero);
  Result := RegQueryStringValue(RootKey, WebViewKey, 'pv', Pv) and StrToVersion(Pv, Ver) and
             (ComparePackedVersion(Ver, Zero) > 0);
end;

function HasWebView2: Boolean;
begin
  Result := HasWebView2In(HKLM32) or HasWebView2In(HKCU);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Runtime: String;
  ExitCode: Integer;
begin
  Result := '';
  if (OldVersion <> '') and (OldInstallDir <> '') and (CompareText(OldInstallDir, ExpandConstant('{app}')) <> 0) then
  begin
    Result := 'Use the existing MaxCut installation folder when updating: ' + OldInstallDir;
    Exit;
  end;
  if HasWebView2 then Exit;
  Runtime := ExpandConstant('{tmp}\WebView2Setup.exe');
  try
#ifdef WebViewInstaller
    ExtractTemporaryFile('WebView2Setup.exe');
#else
    DownloadTemporaryFile('https://go.microsoft.com/fwlink/p/?LinkId=2124703', 'WebView2Setup.exe', '', nil);
#endif
    if not Exec(Runtime, '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) or not HasWebView2 then
      Result := 'The Microsoft Edge WebView2 Runtime is required. Install it and run MaxCut Setup again.';
  except
    Result := 'Setup could not obtain the Microsoft Edge WebView2 Runtime. Connect to the internet or use an installer that includes the runtime.';
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  LaunchCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    if not FileExists(ExpandConstant('{app}\versions\{#AppVersion}\MaxCut.exe')) or
       not FileExists(ExpandConstant('{app}\versions\{#AppVersion}\dist\index.html')) then
      RaiseException('The new MaxCut version is incomplete.');
    if not RegWriteStringValue(HKCU, InstallKey, 'CurrentVersion', '{#AppVersion}') then
      RaiseException('Setup could not activate the installed MaxCut version.');
    if RestartAfterUpdate and not Exec(ExpandConstant('{app}\MaxCutLauncher.exe'), '', ExpandConstant('{app}'),
        SW_SHOWNORMAL, ewNoWait, LaunchCode) then
      SuppressibleMsgBox('The update is installed. Open MaxCut from the Start menu.', mbInformation, MB_OK, IDOK);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ProfilePath: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    RegDeleteKeyIncludingSubkeys(HKCU, InstallKey);
    ProfilePath := ExpandConstant('{localappdata}\MaxCutStudio\WebView2Data');
    if not UninstallSilent and (DirExists(ProfilePath) or FileExists(ExpandConstant('{localappdata}\MaxCutStudio\Addons\odoo.dat'))) and
       (MsgBox('Also remove MaxCut settings, local libraries, the Odoo connection, and unsaved recovery drafts? Saved jobs outside this profile are kept.',
          mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES) then
    begin
      if FileExists(ExpandConstant('{localappdata}\MaxCutStudio\Addons\odoo.dat')) and
         not DeleteFile(ExpandConstant('{localappdata}\MaxCutStudio\Addons\odoo.dat')) then
        MsgBox('The saved Odoo connection could not be removed.', mbInformation, MB_OK);
      if DirExists(ProfilePath) and not DelTree(ProfilePath, True, True, True) then
        MsgBox('Some MaxCut profile files could not be removed. Close any other running copy of MaxCut and try again.', mbInformation, MB_OK);
    end;
  end;
end;
