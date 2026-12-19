# Takes a picture of one window of the browser, websites included. For the tests only.
param([int]$ProcessId, [string]$Out)
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Drawing; using System.Runtime.InteropServices;
public static class Shot {
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr w, IntPtr dc, uint flags);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  struct RECT { public int L, T, R, B; }
  public static void Take(IntPtr w, string file) {
    RECT r; GetWindowRect(w, out r);
    using (var b = new Bitmap(r.R - r.L, r.B - r.T)) { using (var g = Graphics.FromImage(b)) { IntPtr dc = g.GetHdc(); PrintWindow(w, dc, 2); g.ReleaseHdc(dc); } b.Save(file); }
  }
}
'@
[Shot]::SetProcessDPIAware() | Out-Null
[Shot]::Take((Get-Process -Id $ProcessId).MainWindowHandle, $Out)
