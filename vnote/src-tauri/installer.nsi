Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
Name "VNote 微记"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\VNote"
; 旧版只登记了 DisplayIcon，NSIS 会自动去掉末尾的 vnote.exe。
!define VNOTE_UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\VNote"
InstallDirRegKey HKCU "${VNOTE_UNINSTALL}" "DisplayIcon"
SetCompressor /SOLID lzma
!define MUI_ICON "icons\icon.ico"
!define MUI_UNICON "icons\icon.ico"
!insertmacro MUI_PAGE_WELCOME
!define MUI_DIRECTORYPAGE_TEXT_TOP "选择 VNote 程序的安装位置，例如 D:\Apps\VNote。请选择当前用户可写的独立文件夹。笔记数据库和缓存仍保留在当前用户的 AppData 目录。"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
; 完成页默认勾选，用户点击完成后才启动。静默安装跳过此页。
!define MUI_FINISHPAGE_RUN "$INSTDIR\vnote.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动 VNote 微记"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
VIProductVersion "1.2.2.0"
VIAddVersionKey "ProductName" "VNote 微记"
VIAddVersionKey "FileDescription" "VNote 安装程序"
VIAddVersionKey "FileVersion" "1.2.2"
VIAddVersionKey "LegalCopyright" "VNote"

Section "VNote"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "${BIN}\vnote.exe"
  File "${BIN}\WebView2Loader.dll"
  CreateShortcut "$DESKTOP\VNote 微记.lnk" "$INSTDIR\vnote.exe"
  CreateShortcut "$SMPROGRAMS\VNote 微记.lnk" "$INSTDIR\vnote.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; 仅更新已启用且指向上次安装位置的启动项。
  ReadRegStr $0 HKCU "${VNOTE_UNINSTALL}" "DisplayIcon"
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "VNote"
  StrCmp $0 "" skipStartup
  StrCmp $1 '"$0"' 0 skipStartup
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "VNote" '"$INSTDIR\vnote.exe"'
  skipStartup:
  WriteRegStr HKCU "${VNOTE_UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\VNote" "DisplayName" "VNote 微记"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\VNote" "DisplayVersion" "1.2.2"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\VNote" "DisplayIcon" "$INSTDIR\vnote.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\VNote" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ; 换目录后旧卸载程序不能移除新位置的快捷方式和登记信息。
  ReadRegStr $0 HKCU "${VNOTE_UNINSTALL}" "DisplayIcon"
  StrCmp $0 "$INSTDIR\vnote.exe" 0 filesOnly
  Delete "$DESKTOP\VNote 微记.lnk"
  Delete "$SMPROGRAMS\VNote 微记.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "VNote"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\VNote"
  filesOnly:
  ; 仅删除已知程序文件，保留用户数据库和导出资料。
  Delete "$INSTDIR\vnote.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
