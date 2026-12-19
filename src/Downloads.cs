using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;

namespace QuillionBrowser
{
    public class Download
    {
        public string id { get; set; }
        public string path { get; set; }
        public string url { get; set; }
        public long received { get; set; }
        public long total { get; set; }
        public string state { get; set; } // running, paused, done, failed, canceled
        public string reason { get; set; }
        public long time { get; set; }
    }

    class Downloads
    {
        readonly string file;
        readonly List<Download> items;
        readonly Dictionary<string, CoreWebView2DownloadOperation> live = new Dictionary<string, CoreWebView2DownloadOperation>();
        public event Action Changed;

        public Downloads(string dataFolder)
        {
            file = Path.Combine(dataFolder, "downloads.json");
            items = SafeFile.ReadJson(file, () => new List<Download>()).Where(d => d != null && d.id != null && d.path != null).ToList();
            foreach (Download d in items)
                if (d.state == "running" || d.state == "paused") { d.state = "failed"; d.reason = "The browser was closed"; }
        }

        public int Running { get { return items.Count(d => d.state == "running"); } }

        public object List()
        {
            return items.Select(d => new
            {
                d.id, d.url, d.received, d.total, d.state, d.reason, d.time,
                name = Path.GetFileName(d.path),
                missing = d.state == "done" && !File.Exists(d.path)
            }).ToList();
        }

        public static string Folder()
        {
            var id = new Guid("374DE290-123F-4565-9164-39C4925E467B");
            if (SHGetKnownFolderPath(ref id, 0, IntPtr.Zero, out IntPtr raw) == 0)
            {
                string path = Marshal.PtrToStringUni(raw);
                Marshal.FreeCoTaskMem(raw);
                return path;
            }
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
        }

        [DllImport("shell32.dll")]
        static extern int SHGetKnownFolderPath(ref Guid id, uint flags, IntPtr token, out IntPtr path);

        public void Start(CoreWebView2DownloadStartingEventArgs e, string folder)
        {
            if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) folder = Folder();
            Directory.CreateDirectory(folder);
            string path = SafeFile.FreeName(folder, Path.GetFileName(e.ResultFilePath),
                p => File.Exists(p) || items.Any(d => d.path == p && d.state == "running"));
            e.ResultFilePath = path;
            e.Handled = true; // our own panel shows the progress

            CoreWebView2DownloadOperation op = e.DownloadOperation;
            var item = new Download
            {
                id = Guid.NewGuid().ToString("N"), path = path, url = op.Uri.Length > 2000 ? op.Uri.Substring(0, 2000) : op.Uri,
                total = (long)(op.TotalBytesToReceive ?? 0), state = "running", time = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            };
            items.Insert(0, item);
            if (items.Count > 200) items.RemoveRange(200, items.Count - 200);
            live[item.id] = op;
            op.BytesReceivedChanged += (s, a) => { item.received = op.BytesReceived; Raise(); };
            op.StateChanged += (s, a) => { Update(item, op); Save(); Raise(); };
            Update(item, op);
            Save();
            Raise();
        }

        void Update(Download item, CoreWebView2DownloadOperation op)
        {
            item.received = op.BytesReceived;
            if (op.State == CoreWebView2DownloadState.Completed) { item.state = "done"; item.reason = null; live.Remove(item.id); }
            else if (op.State == CoreWebView2DownloadState.InProgress) { item.state = "running"; item.reason = null; }
            else if (op.InterruptReason == CoreWebView2DownloadInterruptReason.UserPaused) item.state = "paused";
            else if (op.InterruptReason == CoreWebView2DownloadInterruptReason.UserCanceled) { item.state = "canceled"; live.Remove(item.id); }
            else { item.state = "failed"; item.reason = Explain(op.InterruptReason); }
        }

        static string Explain(CoreWebView2DownloadInterruptReason reason)
        {
            switch (reason)
            {
                case CoreWebView2DownloadInterruptReason.FileNoSpace: return "The disk is full";
                case CoreWebView2DownloadInterruptReason.FileAccessDenied: return "No permission to save in this folder";
                case CoreWebView2DownloadInterruptReason.FileMalicious:
                case CoreWebView2DownloadInterruptReason.FileBlockedByPolicy:
                case CoreWebView2DownloadInterruptReason.FileSecurityCheckFailed: return "Blocked because the file may be unsafe";
                case CoreWebView2DownloadInterruptReason.NetworkDisconnected:
                case CoreWebView2DownloadInterruptReason.NetworkFailed:
                case CoreWebView2DownloadInterruptReason.NetworkTimeout: return "The connection was lost";
                default: return "The download stopped (" + reason + ")";
            }
        }

        public void Do(string id, string what)
        {
            Download item = items.FirstOrDefault(d => d.id == id);
            if (what == "clear") { items.RemoveAll(d => d.state != "running" && d.state != "paused"); Save(); Raise(); return; }
            if (what == "folder" && item == null) { Process.Start("explorer.exe", "\"" + Folder() + "\""); return; }
            if (item == null) return;
            live.TryGetValue(item.id, out CoreWebView2DownloadOperation op);
            switch (what)
            {
                case "pause": op?.Pause(); break;
                case "resume": if (op != null && op.CanResume) op.Resume(); break;
                case "cancel": op?.Cancel(); if (op != null) { item.state = "canceled"; live.Remove(item.id); } break;
                case "remove": if (item.state != "running") { op?.Cancel(); live.Remove(item.id); items.Remove(item); } break;
                case "open":
                    if (item.state == "done" && File.Exists(item.path)) Process.Start(new ProcessStartInfo(item.path) { UseShellExecute = true });
                    break;
                case "folder":
                    if (File.Exists(item.path)) Process.Start("explorer.exe", "/select,\"" + item.path + "\"");
                    else Process.Start("explorer.exe", "\"" + Path.GetDirectoryName(item.path) + "\"");
                    break;
            }
            Save();
            Raise();
        }

        void Save() { SafeFile.Write(file, Json.Write(items)); }
        void Raise() { Changed?.Invoke(); }
    }
}
