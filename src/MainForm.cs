using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace QuillionBrowser
{
    using Map = Dictionary<string, object>;

    class MainForm : Form
    {
        const string ShellHost = "shell.quillion.example", MediaHost = "media.quillion.example";
        const string ShellUrl = "https://" + ShellHost + "/index.html";
        static readonly string[] MediaTypes = { ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".mp4", ".webm" };

        public CoreWebView2Environment Environment;
        public readonly Panel Pages = new Panel { Visible = false };
        public readonly HostList BlockList;
        readonly WebView2 shell = new WebView2 { Dock = DockStyle.Fill };
        readonly string data, media;
        readonly List<Tab> tabs = new List<Tab>();
        readonly Stack<string> closedTabs = new Stack<string>();
        readonly Downloads downloads;
        readonly History history;
        readonly Timer pushTimer = new Timer { Interval = 25 }, saveTimer = new Timer { Interval = 3000 }, sleepTimer = new Timer { Interval = 10000 };
        Map settings;
        ArrayList bookmarks;
        Map icons;
        Dictionary<string, string> keys = new Dictionary<string, string>();
        string[] openAtStart;
        bool shellReady, historyDirty, downloadsDirty, tabsDirty, fullScreen, pageFull, closing;
        FormWindowState beforeFull, lastState;
        Rectangle boundsBeforeFull;
        Size normalSize;
        bool switching;
        Rectangle pageBounds;

        public Tab Active { get; private set; }
        public bool Blocking { get { return Setting("adblock", true); } }

        public MainForm(string dataFolder, string[] open)
        {
            data = dataFolder; openAtStart = open;
            media = Path.Combine(data, "media");
            Directory.CreateDirectory(media);
            settings = SafeFile.ReadJson(File("settings.json"), () => new Map());
            bookmarks = SafeFile.ReadJson(File("bookmarks.json"), () => new ArrayList());
            icons = SafeFile.ReadJson(File("icons.json"), () => new Map());
            history = new History(SafeFile.ReadJson(File("history.json"), () => new List<Visit>()));
            downloads = new Downloads(data);
            downloads.Changed += () => { downloadsDirty = true; pushTimer.Start(); };
            string list = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "blocklist.txt");
            BlockList = new HostList(System.IO.File.Exists(list) ? System.IO.File.ReadAllLines(list) : new string[0]);

            Text = "Quillion Browser";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Color.FromArgb(16, 19, 23);
            MinimumSize = new Size(480, 360);
            StartPosition = FormStartPosition.Manual;
            RestoreWindow();
            shell.DefaultBackgroundColor = BackColor;
            Controls.Add(Pages);
            Controls.Add(shell);
            Pages.BringToFront();

            pushTimer.Tick += (s, e) => { pushTimer.Stop(); Push(); };
            saveTimer.Tick += (s, e) => { saveTimer.Stop(); SaveAll(); };
            sleepTimer.Tick += async (s, e) => await SleepOldTabs();
            Load += async (s, e) => await Begin();
            Resize += (s, e) => KeepNormalSize();
            Resize += (s, e) => { if (shell.CoreWebView2 != null) { SendWindow(); ShowActive(); } };
            Activated += (s, e) => Send(new { m = "front", on = true });
            Deactivate += (s, e) => Send(new { m = "front", on = false });
        }

        string File(string name) { return Path.Combine(data, name); }

        T Setting<T>(string name, T fallback)
        {
            try { return settings.TryGetValue(name, out object v) && v != null ? (T)Convert.ChangeType(v, typeof(T)) : fallback; }
            catch (Exception e) when (e is InvalidCastException || e is FormatException || e is OverflowException) { return fallback; }
        }

        // ------------------------------------------------------------------ start

        async Task Begin()
        {
            try
            {
                var options = new CoreWebView2EnvironmentOptions { Language = "en-US" };
                Environment = await CoreWebView2Environment.CreateAsync(null, File("profile"), options);
                await shell.EnsureCoreWebView2Async(Environment);
            }
            catch (Exception error)
            {
                MessageBox.Show(this, "The browser engine could not start.\n\n" + error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }
            CoreWebView2 core = shell.CoreWebView2;
            CoreWebView2Settings s = core.Settings;
            s.AreDefaultContextMenusEnabled = false;
            s.AreBrowserAcceleratorKeysEnabled = false;
            s.IsZoomControlEnabled = false;
            s.IsPinchZoomEnabled = false;
            s.IsStatusBarEnabled = false;
            s.AreHostObjectsAllowed = false;
            s.IsGeneralAutofillEnabled = false;
            s.IsPasswordAutosaveEnabled = false;
            s.IsSwipeNavigationEnabled = false;
            s.IsNonClientRegionSupportEnabled = true; // lets the HTML bars drag the window
            core.SetVirtualHostNameToFolderMapping(ShellHost, Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ui"), CoreWebView2HostResourceAccessKind.DenyCors);
            core.SetVirtualHostNameToFolderMapping(MediaHost, media, CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (o, e) => { if (!e.Uri.StartsWith("https://" + ShellHost + "/")) e.Cancel = true; };
            core.NewWindowRequested += (o, e) => e.Handled = true;
            core.PermissionRequested += (o, e) => e.State = CoreWebView2PermissionState.Deny;
            core.WebMessageReceived += async (o, e) =>
            {
                if (!e.Source.StartsWith("https://" + ShellHost + "/")) return;
                try { await OnMessage(Json.Read<Map>(e.WebMessageAsJson)); }
                catch (Exception error) { Debug.WriteLine(error); Send(new { m = "toast", text = "Something went wrong: " + error.Message }); }
            };
            core.ProcessFailed += (o, e) => BeginInvoke((Action)(() =>
            {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { SaveAll(); Application.Restart(); }
                else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload();
            }));
            shell.KeyDown += OnKey;
            ApplySettings();
            core.Navigate(ShellUrl);
            sleepTimer.Start();
        }

        void OpenFirstTabs()
        {
            if (tabs.Count > 0) { TabsChanged(); return; }
            var session = SafeFile.ReadJson(File("session.json"), () => new Map());
            if (Setting("restore", true) && session.TryGetValue("tabs", out object raw) && raw is ArrayList list)
            {
                int active = session.TryGetValue("active", out object a) && a is int n ? n : 0;
                foreach (object o in list)
                {
                    if (!(o is Map item)) continue;
                    string url = Str(item, "url");
                    if (url != "" && !Address.IsWeb(url)) continue;
                    // Old tabs come back unloaded: they only start when you click them.
                    tabs.Add(new Tab(this) { Url = url, Title = Str(item, "title"), Icon = IconFor(url), Pinned = item.TryGetValue("pinned", out object p) && p is true });
                }
                if (tabs.Count > 0) Activate(tabs[Math.Max(0, Math.Min(active, tabs.Count - 1))]);
            }
            foreach (string address in openAtStart) OpenAddress(address);
            openAtStart = new string[0];
            if (tabs.Count == 0) NewTab("", true, null);
        }

        void OpenAddress(string address)
        {
            string url = Address.Resolve(address, Setting("engine", ""));
            if (url != null) NewTab(url, true, null);
        }

        public void OpenFromOutside(string[] open)
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
            foreach (string address in open) OpenAddress(address);
        }

        // ------------------------------------------------------------------ tabs

        public Tab NewTab(string url, bool front, Tab opener, bool adopt = false)
        {
            var tab = new Tab(this) { Url = url ?? "", Icon = IconFor(url) };
            int at = opener == null ? tabs.Count : tabs.IndexOf(opener) + 1;
            tabs.Insert(Math.Max(at, tabs.Count(t => t.Pinned)), tab);
            if (front) Activate(tab, adopt);
            else if (tab.Url != "" && !adopt) Navigate(tab, tab.Url);
            TabsChanged();
            return tab;
        }

        void Activate(Tab tab, bool adopt = false)
        {
            if (Active != null) Active.LastUsed = DateTime.UtcNow;
            if (pageFull) PageFullScreen(false);
            Active = tab;
            tab.LastUsed = DateTime.UtcNow;
            if (tab.Url != "" && tab.View == null && !adopt) Navigate(tab, tab.Url);
            ShowActive();
            TabsChanged();
        }

        public void ShowActive()
        {
            bool page = Active != null && Active.Url != "";
            if (page && Active.Core != null)
            {
                Active.Wake();
                Active.View.Visible = true;
                Active.View.BringToFront();
            }
            foreach (Tab t in tabs)
                if (t != Active && t.View != null) t.View.Visible = false;
            Pages.Visible = page && Active.Core != null && (pageFull || pageBounds.Width > 0) && WindowState != FormWindowState.Minimized;
            if (Pages.Visible && !shellTyping) Active.View.Focus();
        }
        bool shellTyping;

        async void Navigate(Tab tab, string url)
        {
            tab.Url = url;
            tab.Loading = tab.Waiting = true;
            TabsChanged();
            try
            {
                if (!await tab.EnsureView()) return;
                tab.Wake();
                tab.Core.Navigate(url);
            }
            catch (ArgumentException)
            {
                tab.Loading = tab.Waiting = false;
                Send(new { m = "toast", text = "This address can't be opened." });
            }
            if (tab == Active) ShowActive();
        }

        public void CloseTab(Tab tab)
        {
            int at = tabs.IndexOf(tab);
            if (at < 0) return;
            if (Address.IsWeb(tab.Url)) closedTabs.Push(tab.Url);
            tabs.RemoveAt(at);
            tab.Closed = true;
            bool wasActive = tab == Active;
            if (wasActive) Active = null;
            if (tabs.Count == 0)
            {
                if (Setting("closeWithLast", false)) { tab.Unload(); Close(); return; }
                NewTab("", true, null);
            }
            else if (wasActive) Activate(tabs[Math.Min(at, tabs.Count - 1)]);
            tab.Unload();
            TabsChanged();
        }

        public void TabCrashed(Tab tab, CoreWebView2ProcessFailedKind kind)
        {
            if (tab.Closed || kind != CoreWebView2ProcessFailedKind.RenderProcessExited) return;
            tab.Unload();
            if (tab == Active) { Pages.Visible = false; }
            Send(new { m = "toast", text = "This page stopped working. Reload it to try again." });
            TabsChanged();
        }

        public void PopupBlocked(string url)
        {
            Send(new { m = "popup", url = Address.IsWeb(url) ? url : "" });
        }

        async Task SleepOldTabs()
        {
            double sleep = Setting("sleepAfter", 5.0), unload = Setting("unloadAfter", 30.0);
            foreach (Tab tab in tabs.ToList())
            {
                if (tab == Active || tab.Core == null || tab.Loading || tab.Playing) continue;
                double idle = (DateTime.UtcNow - tab.LastUsed).TotalMinutes;
                if (sleep > 0 && idle >= sleep && !tab.Asleep) await tab.Sleep();
                if (unload > 0 && idle >= unload && tab.Asleep && !tab.HasTypedText && !tab.Pinned && downloads.Running == 0)
                {
                    tab.Unload();
                    TabsChanged();
                }
            }
        }

        public bool AllowsAds(string host)
        {
            return settings.TryGetValue("adsAllowed", out object raw) && raw is ArrayList list && list.Contains(host);
        }

        public void StartDownload(Tab tab, CoreWebView2DownloadStartingEventArgs e)
        {
            downloads.Start(e, Setting("downloadFolder", ""));
            Send(new { m = "downloadStarted" });
            // A tab that only existed to start this download can go away again.
            if (tab.Core != null && tab.Core.Source == "about:blank" && !tab.Core.CanGoBack)
                BeginInvoke((Action)(() => CloseTab(tab)));
        }

        // ------------------------------------------------------------------ history and icons

        public void Visited(Tab tab)
        {
            if (!Setting("keepHistory", true)) return;
            history.Add(tab.Url, tab.Title, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            historyDirty = true;
            saveTimer.Start();
        }

        public void Retitled(Tab tab) { history.Retitle(tab.Url, tab.Title); historyDirty = true; }

        public void KeepIcon(string host, string icon)
        {
            if (host == "" || icon.Length > 30000) return;
            if (icons.TryGetValue(host, out object old) && (string)old == icon) return;
            if (icons.Count > 600) icons.Clear();
            icons[host] = icon;
            iconsDirty = true;
            Send(new { m = "icon", host, icon });
            saveTimer.Start();
        }
        bool iconsDirty;

        string IconFor(string url)
        {
            return icons.TryGetValue(Address.HostOf(url), out object icon) ? icon as string ?? "" : "";
        }

        // ------------------------------------------------------------------ messages to the shell

        void Send(object message)
        {
            if (shellReady && !closing && shell.CoreWebView2 != null) shell.CoreWebView2.PostWebMessageAsJson(Json.Write(message));
        }

        public void TabsChanged() { tabsDirty = true; pushTimer.Start(); }

        void Push()
        {
            if (closing || !shellReady) return;
            if (tabsDirty)
            {
                tabsDirty = false;
                Send(new { m = "tabs", active = Active?.Id ?? 0, tabs = tabs.Select(Describe).ToList() });
                Text = Active != null && Active.Url != "" && Active.Title != "" ? Active.Title + " - Quillion Browser" : "Quillion Browser";
                saveTimer.Start();
            }
            if (downloadsDirty)
            {
                downloadsDirty = false;
                Send(new { m = "downloads", items = downloads.List() });
            }
        }

        static object Describe(Tab t)
        {
            return new
            {
                id = t.Id, url = t.Url, title = t.Title, icon = t.Icon, loading = t.Loading, pinned = t.Pinned, blocked = t.Blocked,
                back = t.Core != null && t.Core.CanGoBack, forward = t.Core != null && t.Core.CanGoForward,
                sound = t.Playing, muted = t.Muted, asleep = t.Asleep || (t.View == null && t.Url != "")
            };
        }

        void SendWindow()
        {
            Send(new { m = "window", max = WindowState == FormWindowState.Maximized, full = fullScreen, min = WindowState == FormWindowState.Minimized });
        }

        // ------------------------------------------------------------------ messages from the shell

        static string Str(Map map, string name) { return map.TryGetValue(name, out object v) && v is string s ? s : ""; }
        static double Num(Map map, string name) { return map.TryGetValue(name, out object v) && v != null && !(v is string) ? Convert.ToDouble(v) : 0; }
        static bool Flag(Map map, string name) { return map.TryGetValue(name, out object v) && v is true; }
        Tab Find(Map map) { int id = (int)Num(map, "id"); return id == 0 ? Active : tabs.FirstOrDefault(t => t.Id == id); }

        async Task OnMessage(Map q)
        {
            if (q == null || closing) return;
            Tab tab = Find(q);
            switch (Str(q, "c"))
            {
                case "ready":
                    shellReady = true;
                    Send(new { m = "init", settings, bookmarks, icons, version = Application.ProductVersion, engine = Environment.BrowserVersionString, folder = Downloads.Folder() });
                    SendWindow();
                    downloadsDirty = true;
                    OpenFirstTabs();
                    ShowActive();
                    TabsChanged();
                    break;
                case "layout": SetPageArea(q); break;
                case "typing": shellTyping = Flag(q, "on"); break;
                case "focusShell": shell.Focus(); break;
                case "focusPage": shellTyping = false; if (Pages.Visible) Active.View.Focus(); break;

                case "new": NewTab(Str(q, "url"), !Flag(q, "behind"), null); break;
                case "open":
                    string url = Address.Resolve(Str(q, "text"), Setting("engine", ""));
                    if (url == null) break;
                    shellTyping = false;
                    if (Flag(q, "newTab") || Active == null) NewTab(url, !Flag(q, "behind"), Active);
                    else Navigate(Active, url);
                    break;
                case "activate": if (tab != null && tab != Active) { shellTyping = false; Activate(tab); } break;
                case "close": if (tab != null) CloseTab(tab); break;
                case "closeOthers": foreach (Tab t in tabs.Where(t => t != tab && !t.Pinned).ToList()) CloseTab(t); break;
                case "reopen": if (closedTabs.Count > 0) NewTab(closedTabs.Pop(), true, null); break;
                case "duplicate": if (tab != null) NewTab(tab.Url, true, tab); break;
                case "pin": if (tab != null) { tab.Pinned = !tab.Pinned; tabs.Remove(tab); tabs.Insert(tabs.Count(t => t.Pinned), tab); TabsChanged(); } break;
                case "mute": if (tab?.Core != null) tab.Core.IsMuted = !tab.Core.IsMuted; break;
                case "sleep": if (tab != null && tab != Active) { if (tab.Core != null) tab.Unload(); TabsChanged(); } break;
                case "move":
                    if (tab != null)
                    {
                        int pins = tabs.Count(t => t.Pinned), to = (int)Num(q, "to");
                        tabs.Remove(tab);
                        to = tab.Pinned ? Math.Min(to, pins - 1) : Math.Max(to, pins);
                        tabs.Insert(Math.Max(0, Math.Min(to, tabs.Count)), tab);
                        TabsChanged();
                    }
                    break;
                case "back": if (Active?.Core != null && Active.Core.CanGoBack) Active.Core.GoBack(); break;
                case "forward": if (Active?.Core != null && Active.Core.CanGoForward) Active.Core.GoForward(); break;
                case "reload":
                    if (Active == null || Active.Url == "") break;
                    if (Active.Core == null) Navigate(Active, Active.Url); else Active.Core.Reload();
                    break;
                case "stop": if (Active?.Core != null) { Active.Core.Stop(); Active.Loading = Active.Waiting = false; TabsChanged(); } break;
                case "home":
                    if (Active == null) break;
                    Active.Unload(); Active.Url = ""; Active.Title = ""; Active.Icon = "";
                    ShowActive(); TabsChanged();
                    break;
                case "print": if (Active?.Core != null) Active.Core.ShowPrintUI(CoreWebView2PrintDialogKind.Browser); break;
                case "zoom":
                    if (Active?.View == null || Active.Core == null) break;
                    double step = Num(q, "by");
                    Active.View.ZoomFactor = step == 0 ? 1 : Math.Max(0.25, Math.Min(5, Active.View.ZoomFactor + step));
                    Send(new { m = "toast", text = "Zoom " + Math.Round(Active.View.ZoomFactor * 100) + "%" });
                    break;

                case "window":
                    switch (Str(q, "do"))
                    {
                        case "min": WindowState = FormWindowState.Minimized; break;
                        case "max": WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break;
                        case "close": Close(); break;
                        case "full": SetFullScreen(!fullScreen); break;
                        case "resizeTop": ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)12, IntPtr.Zero); break;
                    }
                    break;

                case "settings":
                    if (q.TryGetValue("data", out object d) && d is Map fresh)
                    {
                        settings = fresh;
                        SafeFile.Write(File("settings.json"), Json.Write(settings));
                        ApplySettings();
                    }
                    break;
                case "keys":
                    if (q.TryGetValue("map", out object k) && k is Map map)
                        keys = map.Where(p => p.Value is string).ToDictionary(p => p.Key, p => (string)p.Value);
                    break;
                case "bookmarks":
                    if (q.TryGetValue("items", out object b) && b is ArrayList items) { bookmarks = items; SafeFile.Write(File("bookmarks.json"), Json.Write(items)); }
                    break;
                case "history": Send(new { m = "history", items = history.Find(Str(q, "find"), 300), find = Str(q, "find") }); break;
                case "suggest": Send(new { m = "suggest", items = history.Suggest(Str(q, "text"), 6), text = Str(q, "text") }); break;
                case "top": Send(new { m = "top", items = history.Top(12) }); break;
                case "forget": history.Remove(Str(q, "url")); historyDirty = true; saveTimer.Start(); break;
                case "clear": await ClearData(q); break;
                case "download": downloads.Do(Str(q, "id"), Str(q, "do")); break;
                case "memory": Send(new { m = "memory", mb = Memory() }); break;

                case "pickFolder":
                    using (var dialog = new FolderBrowserDialog { Description = "Where should downloads be saved?" })
                        if (dialog.ShowDialog(this) == DialogResult.OK) Send(new { m = "folder", path = dialog.SelectedPath });
                    break;
                case "pickMedia": PickMedia(Str(q, "use")); break;
                case "cleanMedia": CleanMedia(q); break;
                case "exportTheme": ExportTheme(q); break;
                case "importTheme": ImportTheme(); break;
            }
        }

        void ApplySettings()
        {
            foreach (Tab t in tabs) t.SetBlocking(Blocking);
            CoreWebView2 core = shell.CoreWebView2;
            if (core == null) return;
            string scheme = Setting("pageScheme", "auto");
            core.Profile.PreferredColorScheme = scheme == "dark" ? CoreWebView2PreferredColorScheme.Dark
                : scheme == "light" ? CoreWebView2PreferredColorScheme.Light : CoreWebView2PreferredColorScheme.Auto;
            core.Profile.PreferredTrackingPreventionLevel = Setting("strictTracking", false)
                ? CoreWebView2TrackingPreventionLevel.Strict : CoreWebView2TrackingPreventionLevel.Balanced;
        }

        double Memory()
        {
            long total = Process.GetCurrentProcess().PrivateMemorySize64;
            foreach (CoreWebView2ProcessInfo info in Environment.GetProcessInfos())
            {
                try { using (Process p = Process.GetProcessById(info.ProcessId)) total += p.PrivateMemorySize64; }
                catch (Exception e) when (e is ArgumentException || e is InvalidOperationException) { }
            }
            return Math.Round(total / 1048576.0);
        }

        async Task ClearData(Map q)
        {
            if (Flag(q, "history")) { history.Clear(); closedTabs.Clear(); historyDirty = true; SaveAll(); System.IO.File.Delete(File("history.json.bak")); }
            CoreWebView2BrowsingDataKinds kinds = 0;
            if (Flag(q, "history")) kinds |= CoreWebView2BrowsingDataKinds.BrowsingHistory | CoreWebView2BrowsingDataKinds.DownloadHistory;
            if (Flag(q, "cookies")) kinds |= CoreWebView2BrowsingDataKinds.AllSite;
            if (Flag(q, "cache")) kinds |= CoreWebView2BrowsingDataKinds.DiskCache;
            if (Flag(q, "forms")) kinds |= CoreWebView2BrowsingDataKinds.GeneralAutofill;
            if (kinds != 0) await shell.CoreWebView2.Profile.ClearBrowsingDataAsync(kinds);
            Send(new { m = "toast", text = "Cleared." });
            Send(new { m = "history", items = history.Find("", 300), find = "" });
        }

        // ------------------------------------------------------------------ files: backgrounds and themes

        void PickMedia(string use)
        {
            using (var dialog = new OpenFileDialog { Title = "Choose a background", Filter = "Pictures and videos|" + string.Join(";", MediaTypes.Select(t => "*" + t)) })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                string type = Path.GetExtension(dialog.FileName).ToLowerInvariant();
                if (!MediaTypes.Contains(type)) return;
                if (new FileInfo(dialog.FileName).Length > 500L * 1048576) { Send(new { m = "toast", text = "This file is larger than 500 MB." }); return; }
                string name = Guid.NewGuid().ToString("N") + type;
                System.IO.File.Copy(dialog.FileName, Path.Combine(media, name));
                Send(new { m = "media", use, file = name, name = Path.GetFileName(dialog.FileName) });
            }
        }

        // Removes copies of backgrounds that no look uses any more.
        void CleanMedia(Map q)
        {
            if (!(q.TryGetValue("keep", out object raw) && raw is ArrayList keep)) return;
            foreach (string path in Directory.GetFiles(media))
                if (!keep.Contains(Path.GetFileName(path)))
                    try { System.IO.File.Delete(path); } catch (IOException) { /* still on screen; next time */ }
        }

        void ExportTheme(Map q)
        {
            if (!(q.TryGetValue("theme", out object raw) && raw is Map theme)) return;
            string name = SafeFile.FreeName("", Str(theme, "name") + ".quilltheme", p => false);
            using (var dialog = new SaveFileDialog { Title = "Save theme", FileName = name, Filter = "Quillion theme|*.quilltheme", DefaultExt = "quilltheme" })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                string file = Path.GetFileName(Str(q, "file"));
                string path = Path.Combine(media, file);
                if (file != "" && System.IO.File.Exists(path))
                {
                    if (new FileInfo(path).Length > 40L * 1048576)
                        Send(new { m = "toast", text = "The background is larger than 40 MB, so it is not included." });
                    else
                    {
                        theme["mediaType"] = Path.GetExtension(path);
                        theme["media"] = Convert.ToBase64String(System.IO.File.ReadAllBytes(path));
                    }
                }
                System.IO.File.WriteAllText(dialog.FileName, Json.Write(theme));
                Send(new { m = "toast", text = "Theme saved." });
            }
        }

        void ImportTheme()
        {
            using (var dialog = new OpenFileDialog { Title = "Open theme", Filter = "Quillion theme|*.quilltheme" })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                try
                {
                    if (new FileInfo(dialog.FileName).Length > 60L * 1048576) throw new FormatException();
                    Map theme = Json.Read<Map>(System.IO.File.ReadAllText(dialog.FileName));
                    if (theme == null) throw new FormatException();
                    string type = Str(theme, "mediaType").ToLowerInvariant(), bytes = Str(theme, "media"), file = "";
                    if (bytes != "" && MediaTypes.Contains(type))
                    {
                        file = Guid.NewGuid().ToString("N") + type;
                        System.IO.File.WriteAllBytes(Path.Combine(media, file), Convert.FromBase64String(bytes));
                    }
                    theme.Remove("media");
                    theme.Remove("mediaType");
                    Send(new { m = "theme", theme, file });
                }
                catch (Exception e) when (e is FormatException || e is ArgumentException || e is InvalidOperationException)
                {
                    Send(new { m = "toast", text = "This is not a working Quillion theme." });
                }
            }
        }

        // ------------------------------------------------------------------ page area

        void SetPageArea(Map q)
        {
            double scale = Num(q, "scale");
            if (scale <= 0) scale = 1;
            pageBounds = Box(q, scale);
            var area = new Rectangle(Point.Empty, pageBounds.Size);
            int radius = (int)Math.Round(Num(q, "r") * scale);
            Region region = null;
            var holes = q.TryGetValue("holes", out object raw) && raw is ArrayList list ? list.OfType<Map>().ToList() : new List<Map>();
            if (radius > 0 || holes.Count > 0)
            {
                using (GraphicsPath shape = Rounded(area, radius)) region = new Region(shape);
                foreach (Map hole in holes)
                {
                    Rectangle box = Box(hole, scale);
                    box.Offset(-pageBounds.X, -pageBounds.Y);
                    using (GraphicsPath shape = Rounded(box, (int)Math.Round(Num(hole, "r") * scale))) region.Exclude(shape);
                }
            }
            if (!pageFull)
            {
                if (Pages.Bounds != pageBounds) Pages.Bounds = pageBounds;
                Region old = Pages.Region;
                Pages.Region = region;
                old?.Dispose();
            }
            BackColor = Parse(Str(q, "color"), BackColor);
            ShowActive();
        }

        static Color Parse(string hex, Color fallback)
        {
            return hex.Length == 7 && hex[0] == '#' && int.TryParse(hex.Substring(1), System.Globalization.NumberStyles.HexNumber, null, out int rgb)
                ? Color.FromArgb(255, Color.FromArgb(rgb)) : fallback;
        }

        static Rectangle Box(Map q, double scale)
        {
            int x = (int)Math.Round(Num(q, "x") * scale), y = (int)Math.Round(Num(q, "y") * scale);
            return new Rectangle(x, y, Math.Max(0, (int)Math.Round((Num(q, "x") + Num(q, "w")) * scale) - x), Math.Max(0, (int)Math.Round((Num(q, "y") + Num(q, "h")) * scale) - y));
        }

        static GraphicsPath Rounded(Rectangle box, int radius)
        {
            var path = new GraphicsPath();
            int d = Math.Min(radius * 2, Math.Min(box.Width, box.Height));
            if (d <= 0) { path.AddRectangle(box); return path; }
            path.AddArc(box.X, box.Y, d, d, 180, 90);
            path.AddArc(box.Right - d, box.Y, d, d, 270, 90);
            path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
            path.AddArc(box.X, box.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        // ------------------------------------------------------------------ keyboard

        public void OnKey(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F12 && e.Control && e.Shift) { e.Handled = true; Run("resetLook"); return; }
            if (e.KeyCode == Keys.Escape && fullScreen && !pageFull) { SetFullScreen(false); e.Handled = true; return; }
            if (keys.TryGetValue(KeyName(e), out string action)) { e.Handled = true; Run(action); }
        }

        void Run(string action) { Send(new { m = "action", name = action }); }

        static string KeyName(KeyEventArgs e)
        {
            string key = e.KeyCode.ToString();
            if (key.Length == 2 && key[0] == 'D' && char.IsDigit(key[1])) key = key.Substring(1);
            else if (e.KeyCode == Keys.Oemplus) key = "Plus";
            else if (e.KeyCode == Keys.OemMinus) key = "Minus";
            else if (e.KeyCode == Keys.Oemcomma) key = "Comma";
            return (e.Control ? "Ctrl+" : "") + (e.Alt ? "Alt+" : "") + (e.Shift ? "Shift+" : "") + key;
        }

        // ------------------------------------------------------------------ window

        public void PageFullScreen(bool on)
        {
            if (pageFull == on) return;
            pageFull = on;
            SetFullScreen(on);
            Pages.Dock = on ? DockStyle.Fill : DockStyle.None;
            if (on) { Pages.Region = null; Pages.BringToFront(); }
            else { Pages.Bounds = pageBounds; Send(new { m = "relayout" }); }
        }

        void SetFullScreen(bool on)
        {
            if (fullScreen == on) return;
            fullScreen = on;
            switching = true;
            SuspendLayout();
            if (on)
            {
                beforeFull = WindowState;
                boundsBeforeFull = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Maximized;
            }
            else
            {
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = boundsBeforeFull;
                WindowState = beforeFull;
            }
            ResumeLayout();
            switching = false;
            lastState = WindowState;
            SendWindow();
        }

        // Windows Forms thinks there is a title bar and adds its height after every restore; this takes it off again.
        void KeepNormalSize()
        {
            if (switching || fullScreen) return;
            FormWindowState before = lastState;
            lastState = WindowState;
            if (WindowState != FormWindowState.Normal) return;
            if (before == FormWindowState.Normal || normalSize.IsEmpty) { normalSize = Size; return; }
            Size wanted = normalSize;
            if (IsHandleCreated) BeginInvoke((Action)(() => { if (WindowState == FormWindowState.Normal && !fullScreen) Size = wanted; }));
        }

        void RestoreWindow()
        {
            Rectangle screen = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min(1280, screen.Width - 60), Math.Min(820, screen.Height - 60));
            Location = new Point(screen.X + (screen.Width - Width) / 2, screen.Y + (screen.Height - Height) / 2);
            var saved = SafeFile.ReadJson(File("window.json"), () => new Map());
            var box = new Rectangle((int)Num(saved, "x"), (int)Num(saved, "y"), (int)Num(saved, "w"), (int)Num(saved, "h"));
            if (box.Width >= 480 && box.Height >= 360 && Screen.AllScreens.Any(s => { var i = Rectangle.Intersect(s.WorkingArea, box); return i.Width > 200 && i.Height > 100; }))
                Bounds = box;
            if (Flag(saved, "max")) WindowState = FormWindowState.Maximized;
        }

        void SaveAll()
        {
            try
            {
                if (historyDirty) { historyDirty = false; SafeFile.Write(File("history.json"), Json.Write(history.All())); }
                if (iconsDirty) { iconsDirty = false; SafeFile.Write(File("icons.json"), Json.Write(icons)); }
                if (shellReady && tabs.Count > 0)
                    SafeFile.Write(File("session.json"), Json.Write(new
                    {
                        active = Math.Max(0, tabs.IndexOf(Active)),
                        tabs = tabs.Select(t => new { url = t.Url, title = t.Title, pinned = t.Pinned }).ToList()
                    }));
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                Send(new { m = "toast", text = "Could not save your data: " + e.Message });
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing && downloads.Running > 0 &&
                MessageBox.Show(this, "A download is still running. Close anyway? The download will stop.", "Quillion Browser",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            {
                e.Cancel = true;
                return;
            }
            SaveAll();
            closing = true;
            pushTimer.Stop(); saveTimer.Stop(); sleepTimer.Stop();
            bool max = fullScreen ? beforeFull == FormWindowState.Maximized : WindowState == FormWindowState.Maximized;
            Rectangle b = WindowState == FormWindowState.Normal && !fullScreen ? Bounds : RestoreBounds;
            try { SafeFile.Write(File("window.json"), Json.Write(new { x = b.X, y = b.Y, w = b.Width, h = b.Height, max })); }
            catch (IOException) { }
            base.OnFormClosing(e);
        }

        protected override void WndProc(ref Message m)
        {
            const int NcCalcSize = 0x83, SysCommand = 0x112, KeyMenu = 0xF100;
            if (m.Msg == SysCommand && ((int)m.WParam.ToInt64() & 0xFFF0) == KeyMenu && m.LParam == IntPtr.Zero) return; // a tap on Alt must not swallow the next key
            if (m.Msg == NcCalcSize && m.WParam != IntPtr.Zero && FormBorderStyle == FormBorderStyle.Sizable)
            {
                // Keep the normal invisible resize borders, but use the title bar space for our own bars.
                int top = Marshal.ReadInt32(m.LParam, 4);
                base.WndProc(ref m);
                if (IsZoomed(Handle)) top += GetSystemMetrics(33) + GetSystemMetrics(92);
                Marshal.WriteInt32(m.LParam, 4, top);
                return;
            }
            base.WndProc(ref m);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int dark = 1;
            DwmSetWindowAttribute(Handle, 20, ref dark, 4);
            SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x27); // apply the new frame size
        }

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, int message, IntPtr w, IntPtr l);
    }
}
