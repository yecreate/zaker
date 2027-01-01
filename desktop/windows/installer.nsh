; What the uninstaller also takes away: starting with the computer, and the name for messages.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Zaker"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Zaker"
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\io.github.yecreate.zaker"
  ${EndIf}
!macroend
