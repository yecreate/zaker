; Browsers keep zaker-browser.exe open, and then it can't be replaced or removed.
!macro NSIS_HOOK_PREINSTALL
  nsis_tauri_utils::KillProcessCurrentUser "zaker-browser.exe"
  Pop $R0
  Sleep 300
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsis_tauri_utils::KillProcessCurrentUser "zaker-browser.exe"
  Pop $R0
  Sleep 300
!macroend

; What the uninstaller also takes away: starting with the computer, the name for messages, and what browsers know.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Zaker"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Zaker"
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\io.github.yecreate.zaker"
    DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\io.github.yecreate.zaker"
    DeleteRegKey HKCU "Software\Mozilla\NativeMessagingHosts\io.github.yecreate.zaker"
  ${EndIf}
!macroend
