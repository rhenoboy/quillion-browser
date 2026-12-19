# Fills in the file name of an open Windows file dialog of the browser and confirms it. For the tests only.
param([int]$ProcessId, [string]$Path)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Dlg {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, string b);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr w, int m, IntPtr a, IntPtr b);
}
'@
$A = [Windows.Automation.AutomationElement]; $P = [Windows.Automation.PropertyCondition]
$end = (Get-Date).AddSeconds(8)
do {
  $own = New-Object $P $A::ProcessIdProperty, $ProcessId
  $kind = New-Object $P $A::ClassNameProperty, '#32770'
  $dialog = $A::RootElement.FindFirst('Descendants', (New-Object Windows.Automation.AndCondition $own, $kind))
  if (-not $dialog) { Start-Sleep -Milliseconds 200 }
} until ($dialog -or (Get-Date) -gt $end)
if (-not $dialog) { 'no dialog'; exit 1 }
$edit = $null
$box = $dialog.FindFirst('Descendants', (New-Object $P $A::AutomationIdProperty, 'FileNameControlHost'))
if ($box) { $edit = $box.FindFirst('Descendants', (New-Object $P $A::ClassNameProperty, 'Edit')) }
foreach ($id in '1148', '1001') {
  if ($edit) { break }
  $hit = $dialog.FindAll('Descendants', (New-Object $P $A::AutomationIdProperty, $id)) | ForEach-Object { if ($_.Current.ClassName -eq 'Edit') { $_ } else { $_.FindFirst('Descendants', (New-Object $P $A::ClassNameProperty, 'Edit')) } } | Where-Object { $_ } | Select-Object -First 1
  if ($hit) { $edit = $hit; break }
}
$w = [IntPtr]$edit.Current.NativeWindowHandle
[Dlg]::PostMessage($w, 0x00B1, [IntPtr]0, [IntPtr](-1)) | Out-Null
foreach ($c in $Path.ToCharArray()) { [Dlg]::PostMessage($w, 0x0102, [IntPtr][int]$c, [IntPtr]1) | Out-Null }
Start-Sleep -Milliseconds 500
[Dlg]::PostMessage([IntPtr]$dialog.Current.NativeWindowHandle, 0x0111, [IntPtr]1, [IntPtr]::Zero) | Out-Null
'confirmed ' + $dialog.Current.Name
