# Presses real keys in the browser while a website has the focus. Waits until nobody is typing, because it
# needs the window in front for a moment. For the tests only.
param([int]$ProcessId, [string[]]$Keys)
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Press {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref INFO i);
  struct INFO { public uint Size; public uint Time; }
  public static double Idle() { var i = new INFO(); i.Size = 8; GetLastInputInfo(ref i); return (uint)(Environment.TickCount - (int)i.Time) / 1000.0; }
}
'@
$end = (Get-Date).AddSeconds(40)
while ([Press]::Idle() -lt 3) { if ((Get-Date) -gt $end) { 'busy'; exit 1 }; Start-Sleep -Milliseconds 300 }
$w = (Get-Process -Id $ProcessId).MainWindowHandle; $old = [Press]::GetForegroundWindow()
[Press]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [Press]::SetForegroundWindow($w) | Out-Null; [Press]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 400
foreach ($combo in $Keys) {
  if ([Press]::GetForegroundWindow() -ne $w) { 'window is not in front'; exit 1 }
  $codes = $combo.Split('+') | ForEach-Object { [byte]$_ }
  foreach ($c in $codes) { [Press]::keybd_event($c, 0, 0, [UIntPtr]::Zero) }
  [array]::Reverse($codes)
  foreach ($c in $codes) { [Press]::keybd_event($c, 0, 2, [UIntPtr]::Zero) }
  Start-Sleep -Milliseconds 900
}
[Press]::SetForegroundWindow($old) | Out-Null
'pressed'
