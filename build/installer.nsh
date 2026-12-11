; Extra uninstaller choice: also delete the player's saves and settings.
; They live in %APPDATA%\megacity-tycoon (Electron's userData folder; see desktop/main.js), per
; Windows user, not in the install folder (C:\Program Files\Megacity Tycoon by default).
; Unchecked by default, and never touched when the uninstaller runs as part of an update/reinstall.
; The game installs for all users, so the uninstaller runs elevated (UAC). With a normal admin
; account that is still the same Windows user, so "current" below is the player's own %APPDATA%.
!macro customUnInstallSection
  Section /o "un.Delete my saved games and settings"
    ${ifNot} ${isUpdated}
      SetShellVarContext current
      RMDir /r "$APPDATA\megacity-tycoon"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    ${endif}
  SectionEnd
!macroend
