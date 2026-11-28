Option Explicit
Dim fso, shell, scriptDir, projectRoot, electronExe, watcherJs, cmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectRoot = fso.GetParentFolderName(scriptDir)
electronExe = fso.BuildPath(projectRoot, "node_modules\electron\dist\electron.exe")
watcherJs = fso.BuildPath(scriptDir, "agy-pet-watcher.cjs")

shell.CurrentDirectory = projectRoot
shell.Environment("PROCESS")("ELECTRON_RUN_AS_NODE") = "1"

If fso.FileExists(electronExe) Then
  cmd = """" & electronExe & """ """ & watcherJs & """ --project-root """ & projectRoot & """"
Else
  cmd = "node """ & watcherJs & """ --project-root """ & projectRoot & """"
End If

shell.Run cmd, 0, False
