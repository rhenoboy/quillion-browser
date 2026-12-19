using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

[assembly: AssemblyTitle("Quillion Browser")]
[assembly: AssemblyProduct("Quillion Browser")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace QuillionBrowser
{
    static class Program
    {
        /// <summary>Usage: "Quillion Browser.exe" [--data folder] [address ...]</summary>
        [STAThread]
        static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "QuillionBrowser");
            int at = Array.IndexOf(args, "--data");
            if (at >= 0 && at + 1 < args.Length)
            {
                data = Path.GetFullPath(args[at + 1]);
                args = args.Where((a, i) => i != at && i != at + 1).ToArray();
            }
            string[] open = args.Where(a => !a.StartsWith("-")).ToArray();
            string id = "QuillionBrowser-" + Hash(data.ToLowerInvariant());

            using (var mutex = new Mutex(true, "Local\\" + id, out bool first))
            {
                if (!first) { Hand(id, open); return; }
                try { CoreWebView2Environment.GetAvailableBrowserVersionString(); }
                catch (WebView2RuntimeNotFoundException)
                {
                    MessageBox.Show("Quillion Browser needs the Microsoft Edge WebView2 Runtime, which is missing on this PC.\n\n"
                        + "You can get it from Microsoft: developer.microsoft.com/microsoft-edge/webview2",
                        "Quillion Browser", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                var form = new MainForm(data, open);
                Listen(id, form);
                Application.Run(form);
                GC.KeepAlive(mutex);
            }
        }

        static string Hash(string text)
        {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(text)), 0, 8).Replace("-", "");
        }

        // A second start passes its addresses to the window that is already open.
        static void Hand(string id, string[] open)
        {
            try
            {
                using (var pipe = new NamedPipeClientStream(".", id, PipeDirection.Out))
                {
                    pipe.Connect(3000);
                    byte[] bytes = Encoding.UTF8.GetBytes(Json.Write(open));
                    pipe.Write(bytes, 0, bytes.Length);
                }
            }
            catch (Exception error) when (error is TimeoutException || error is IOException || error is UnauthorizedAccessException) { }
        }

        static void Listen(string id, MainForm form)
        {
            var thread = new Thread(() =>
            {
                while (true)
                {
                    try
                    {
                        var security = new PipeSecurity();
                        security.AddAccessRule(new PipeAccessRule(System.Security.Principal.WindowsIdentity.GetCurrent().User,
                            PipeAccessRights.FullControl, System.Security.AccessControl.AccessControlType.Allow));
                        using (var pipe = new NamedPipeServerStream(id, PipeDirection.In, 1, PipeTransmissionMode.Byte,
                            PipeOptions.None, 0, 0, security))
                        {
                            pipe.WaitForConnection();
                            using (var reader = new StreamReader(pipe, Encoding.UTF8))
                            {
                                string[] open = Json.Read<string[]>(reader.ReadToEnd()) ?? new string[0];
                                form.BeginInvoke((Action)(() => form.OpenFromOutside(open)));
                            }
                        }
                    }
                    catch (Exception error)
                    {
                        Debug.WriteLine(error);
                        Thread.Sleep(500);
                    }
                }
            })
            { IsBackground = true };
            thread.Start();
        }
    }
}
