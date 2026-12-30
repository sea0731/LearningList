; Installer hooks (bundle.windows.nsis.installerHooks in tauri.conf.json).
;
; An AI client may be running the MCP server (learninglist-mcp.exe) while the app is updated.
; Windows can't overwrite a running .exe, but it can rename it: the old one is moved aside, keeps
; running until the client restarts it, and is deleted later.

!macro NSIS_HOOK_PREINSTALL
  Delete "$INSTDIR\learninglist-mcp.old.exe"
  Delete "$INSTDIR\learninglist-mcp.old2.exe"
  ; An old one still running from an earlier update: use the second name
  IfFileExists "$INSTDIR\learninglist-mcp.old.exe" 0 +3
    Rename "$INSTDIR\learninglist-mcp.exe" "$INSTDIR\learninglist-mcp.old2.exe"
    Goto +2
  Rename "$INSTDIR\learninglist-mcp.exe" "$INSTDIR\learninglist-mcp.old.exe"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Gone now if no client was running it, else at the next restart of Windows
  Delete /REBOOTOK "$INSTDIR\learninglist-mcp.old.exe"
  Delete /REBOOTOK "$INSTDIR\learninglist-mcp.old2.exe"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete /REBOOTOK "$INSTDIR\learninglist-mcp.exe"
  Delete /REBOOTOK "$INSTDIR\learninglist-mcp.old.exe"
  Delete /REBOOTOK "$INSTDIR\learninglist-mcp.old2.exe"
!macroend
