; The programs in `runtime` go on when the window is closed: terminals keep their sessions, others wait
; for work, and one shows the icon beside the clock. Windows does not let anybody overwrite a program that is running, but it can
; get another name. So the old one steps aside, like `scripts/place.mjs` does it for every build.
; Without this, a silent update says that all went well and leaves the old programs where they are.

Var AsideTick

; Removes what nobody uses any longer, and gives the rest another name. Expects the folder on the stack.
Function StepAside
  Exch $R0
  Push $R1
  Push $R2
  FindFirst $R1 $R2 "$R0\*.*"
  aside_next:
    StrCmp $R2 "" aside_done
    StrCmp $R2 "." aside_skip
    StrCmp $R2 ".." aside_skip
    IfFileExists "$R0\$R2\*.*" 0 aside_file
      Push "$R0\$R2"
      Call StepAside
      Goto aside_skip
    aside_file:
      ClearErrors
      Delete "$R0\$R2"
      IfErrors 0 aside_skip
      ; An earlier update has moved it already, and it still runs.
      StrCpy $AsideTick $R2 "" -4
      StrCmp $AsideTick ".old" aside_skip
      System::Call 'kernel32::GetTickCount()i.s'
      Pop $AsideTick
      ClearErrors
      Rename "$R0\$R2" "$R0\$R2.$AsideTick.old"
    aside_skip:
    ClearErrors
    FindNext $R1 $R2
    IfErrors aside_done aside_next
  aside_done:
  FindClose $R1
  ClearErrors
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  Push "$INSTDIR\runtime"
  Call StepAside
!macroend

; The uninstaller of Tauri knows the names of this version only, so what stepped aside would stay.
Function un.SweepOld
  Exch $R0
  Push $R1
  Push $R2
  Delete "$R0\*.old"
  FindFirst $R1 $R2 "$R0\*.*"
  sweep_next:
    StrCmp $R2 "" sweep_done
    StrCmp $R2 "." sweep_skip
    StrCmp $R2 ".." sweep_skip
    IfFileExists "$R0\$R2\*.*" 0 sweep_skip
      Push "$R0\$R2"
      Call un.SweepOld
    sweep_skip:
    ClearErrors
    FindNext $R1 $R2
    IfErrors sweep_done sweep_next
  sweep_done:
  FindClose $R1
  ClearErrors
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

!macro NSIS_HOOK_PREUNINSTALL
  ; The icon beside the clock is useless without the app, and a running program would stay.
  nsis_tauri_utils::KillProcessCurrentUser "fledgent-tray.exe"
  Pop $AsideTick
  Sleep 300
  Push "$INSTDIR\runtime"
  Call un.SweepOld
!macroend
