; Extra uninstaller choice: also delete the player's saves and settings.
; They live in %APPDATA%\megacity-tycoon (Electron's userData folder; see desktop/main.js).
; Unchecked by default, and never touched when the uninstaller runs as part of an update/reinstall.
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
