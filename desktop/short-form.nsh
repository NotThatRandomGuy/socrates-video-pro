!ifndef BUILD_UNINSTALLER
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
Var ShortFormCheckbox
Var ShortFormSelected
Var ImageStudioCheckbox
Var ImageStudioSelected
Var ComponentPageAnswered

!macro customPageAfterChangeDir
  Page custom ShortFormPage ShortFormLeave
!macroend

Function ShortFormPage
  !insertmacro MUI_HEADER_TEXT "Optional editing studios" "Choose the tools you would like to install."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 45u "Choose either studio, both, or neither. Short Form Studio adds tools for reels, beat sync, and motion effects. Image Studio adds layered photo editing and works with timeline images."
  Pop $0
  ${NSD_CreateCheckbox} 0 55u 100% 20u "Install optional Short Form Studio"
  Pop $ShortFormCheckbox
  ReadRegDWORD $ShortFormSelected HKCU "Software\SocratesVideoPro" "ShortFormStudio"
  ${If} $ShortFormSelected == 1
    ${NSD_Check} $ShortFormCheckbox
  ${EndIf}
  ${NSD_CreateCheckbox} 0 82u 100% 20u "Install optional Image Studio for layered photo editing"
  Pop $ImageStudioCheckbox
  ReadRegDWORD $ImageStudioSelected HKCU "Software\SocratesVideoPro" "ImageStudio"
  ${If} $ImageStudioSelected == 1
    ${NSD_Check} $ImageStudioCheckbox
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function ShortFormLeave
  StrCpy $ComponentPageAnswered 1
  ${NSD_GetState} $ImageStudioCheckbox $ImageStudioSelected
  ${NSD_GetState} $ShortFormCheckbox $ShortFormSelected
FunctionEnd

!macro customInstall
  ${If} $ComponentPageAnswered == 1
  CreateDirectory "$INSTDIR\resources"
  FileOpen $0 "$INSTDIR\resources\short-form-choice.json" w
  ${If} $ShortFormSelected == 1
    FileWrite $0 '{$\"enabled$\":true}'
    WriteRegDWORD HKCU "Software\SocratesVideoPro" "ShortFormStudio" 1
  ${Else}
    FileWrite $0 '{$\"enabled$\":false}'
    WriteRegDWORD HKCU "Software\SocratesVideoPro" "ShortFormStudio" 0
  ${EndIf}
  FileClose $0
  FileOpen $0 "$INSTDIR\resources\image-studio-choice.json" w
  ${If} $ImageStudioSelected == 1
    FileWrite $0 '{$\"enabled$\":true}'
    WriteRegDWORD HKCU "Software\SocratesVideoPro" "ImageStudio" 1
  ${Else}
    FileWrite $0 '{$\"enabled$\":false}'
    WriteRegDWORD HKCU "Software\SocratesVideoPro" "ImageStudio" 0
  ${EndIf}
  FileClose $0
  ${EndIf}
!macroend

!endif
