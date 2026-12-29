# Opens a notebook in Code::Blocks with the plugin, runs it with F9 and saves it.
#   tests/try.ps1 folder-of-Code::Blocks notebooks-….cbplugin picture.png
param([string]$Program, [string]$Package, [string]$Picture)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ActiveWindow {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
  // WM_CLOSE, as a click on the X
  public static void Close() { PostMessage(GetForegroundWindow(), 0x10, IntPtr.Zero, IntPtr.Zero); }
  public static string Title() {
    var text = new StringBuilder(300);
    GetWindowText(GetForegroundWindow(), text, 300);
    return text.ToString();
  }
}
"@

$work = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
$notebook = Join-Path $work "try.ccnb"
New-Item -ItemType Directory $work | Out-Null
Copy-Item (Join-Path $PSScriptRoot "try.ccnb") $notebook

Copy-Item $Package "$work\plugin.zip"
Expand-Archive "$work\plugin.zip" "$work\plugin"
Copy-Item "$work\plugin\notebooks.zip" "$Program\share\CodeBlocks\"
Copy-Item "$work\plugin\notebooks.dll" "$Program\share\CodeBlocks\plugins\"

$codeblocks = Start-Process "$Program\codeblocks.exe" -PassThru -ArgumentList `
  "--user-data-dir=`"$work\settings`"", "--no-splash-screen", "--multiple-instance", "`"$notebook`""
$ok = $false
try {
  $shell = New-Object -ComObject WScript.Shell
  # The first start asks about compilers and kinds of files. Enter doesn't answer
  # the first question, and keys with Alt would open a menu afterwards.
  foreach ($second in 1..90) {
    Start-Sleep 1
    $shell.AppActivate($codeblocks.Id) | Out-Null
    $title = [ActiveWindow]::Title()
    Write-Host "$second $title"
    if ($title -like "try.ccnb*") { break }
    if ($title -in "Compilers auto-detection", "File associations") { [ActiveWindow]::Close() }
  }
  Start-Sleep 3
  [System.Windows.Forms.SendKeys]::SendWait("{F9}")
  foreach ($second in 1..45) {
    Start-Sleep 1
    [System.Windows.Forms.SendKeys]::SendWait("^s")
    if ((Get-Content -Raw $notebook) -match '"text": *"42') { $ok = $true; break }
  }
  Write-Host "Active window: $([ActiveWindow]::Title())"
} finally {
  $size = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bitmap = New-Object System.Drawing.Bitmap $size.Width, $size.Height
  [System.Drawing.Graphics]::FromImage($bitmap).CopyFromScreen($size.Location, [System.Drawing.Point]::Empty, $size.Size)
  $bitmap.Save($Picture)
  Stop-Process -Id $codeblocks.Id -Force -ErrorAction SilentlyContinue
}
Get-Content $notebook
if (-not $ok) { throw "The notebook has no result." }
Write-Host "The notebook ran and was saved."
