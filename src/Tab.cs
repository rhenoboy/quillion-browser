using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace QuillionBrowser
{
    /// <summary>One tab. A start page or an unloaded tab has no view and so costs no process.</summary>
    class Tab
    {
        static int next = 1;
        public readonly int Id = next++;
        public string Url = "";
        public string Title = "";
        public string Icon = "";
        public bool Loading, Waiting, Pinned, Asleep, HasTypedText, Closed;
        public int Blocked;
        public DateTime LastUsed = DateTime.UtcNow;
        public WebView2 View;
        public Task<bool> Creating;
        public string TopAddress = "";
        ulong navigation;

        readonly MainForm form;
        public Tab(MainForm form) { this.form = form; }

        public CoreWebView2 Core { get { return View?.CoreWebView2; } }
        public bool Playing { get { return Core != null && !Asleep && Core.IsDocumentPlayingAudio; } }
        public bool Muted { get { return Core != null && Core.IsMuted; } }

        public Task<bool> EnsureView()
        {
            if (Creating == null) Creating = Create();
            return Creating;
        }

        async Task<bool> Create()
        {
            var view = new WebView2 { Dock = DockStyle.Fill, Visible = false, DefaultBackgroundColor = Color.White, AllowExternalDrop = true };
            View = view;
            form.Pages.Controls.Add(view);
            try { await view.EnsureCoreWebView2Async(form.Environment); }
            catch (Exception) when (Closed) { return false; }
            if (Closed || View != view) return false;

            CoreWebView2 core = view.CoreWebView2;
            CoreWebView2Settings s = core.Settings;
            s.IsWebMessageEnabled = false;       // websites can never talk to the browser itself
            s.AreHostObjectsAllowed = false;
            s.IsPasswordAutosaveEnabled = false;
            s.IsStatusBarEnabled = true;
            view.KeyDown += form.OnKey;

            core.NavigationStarting += (o, e) =>
            {
                navigation = e.NavigationId; Waiting = false;
                TopAddress = e.Uri; Loading = true; Blocked = 0; HasTypedText = false;
                form.TabsChanged();
            };
            core.SourceChanged += (o, e) =>
            {
                if (Waiting || (core.Source == "about:blank" && Url != "" && Loading)) return;
                Url = core.Source;
                if (!e.IsNewDocument) form.Visited(this);
                form.TabsChanged();
            };
            core.HistoryChanged += (o, e) => form.TabsChanged();
            core.DocumentTitleChanged += (o, e) => { Title = Cut(core.DocumentTitle); form.Retitled(this); form.TabsChanged(); };
            core.NavigationCompleted += (o, e) =>
            {
                if (Waiting || e.NavigationId != navigation) return; // the end of an older page, after a new one was started
                Loading = false;
                if (e.IsSuccess) { Url = core.Source; form.Visited(this); }
                form.TabsChanged();
            };
            core.FaviconChanged += async (o, e) => await LoadIcon(core);
            core.IsDocumentPlayingAudioChanged += (o, e) => form.TabsChanged();
            core.IsMutedChanged += (o, e) => form.TabsChanged();
            core.ContainsFullScreenElementChanged += (o, e) => { if (form.Active == this) form.PageFullScreen(core.ContainsFullScreenElement); };
            core.WindowCloseRequested += (o, e) => form.BeginInvoke((Action)(() => form.CloseTab(this)));
            core.NewWindowRequested += OnNewWindow;
            core.DownloadStarting += (o, e) => form.StartDownload(this, e);
            core.ProcessFailed += (o, e) => form.BeginInvoke((Action)(() => form.TabCrashed(this, e.ProcessFailedKind)));
            core.WebResourceRequested += OnRequest;
            SetBlocking(form.Blocking);
            return true;
        }

        static string Cut(string text) { return text.Length > 300 ? text.Substring(0, 300) : text; }

        async Task LoadIcon(CoreWebView2 core)
        {
            try
            {
                string host = Address.HostOf(core.Source);
                if (string.IsNullOrEmpty(core.FaviconUri)) { Icon = ""; form.TabsChanged(); return; }
                using (Stream stream = await core.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png))
                using (var memory = new MemoryStream())
                {
                    if (stream == null) return;
                    await stream.CopyToAsync(memory);
                    if (memory.Length == 0 || memory.Length > 200000 || Closed) return;
                    Icon = "data:image/png;base64," + Convert.ToBase64String(memory.ToArray());
                    form.KeepIcon(host, Icon);
                    form.TabsChanged();
                }
            }
            catch (Exception error) when (error is InvalidOperationException || error is System.Runtime.InteropServices.COMException || error is ObjectDisposedException) { }
        }

        async void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            if (!e.IsUserInitiated) { form.PopupBlocked(e.Uri); return; }
            bool behind = (Control.ModifierKeys & Keys.Control) != 0 || (Control.MouseButtons & MouseButtons.Middle) != 0;
            CoreWebView2Deferral wait = e.GetDeferral();
            try
            {
                Tab tab = form.NewTab("", !behind, this, true);
                tab.Url = e.Uri;
                if (await tab.EnsureView()) e.NewWindow = tab.Core;
                if (!behind) form.ShowActive();
            }
            finally { wait.Complete(); }
        }

        // --- ad blocking: only requests to listed domains ever reach this code, so normal traffic stays fast ---
        bool filtersOn;
        public void SetBlocking(bool on)
        {
            if (Core == null || on == filtersOn) return;
            filtersOn = on;
            foreach (string host in form.BlockList.Hosts)
                foreach (string filter in new[] { "*://" + host + "/*", "*://*." + host + "/*" })
                {
                    if (on) Core.AddWebResourceRequestedFilter(filter, CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
                    else Core.RemoveWebResourceRequestedFilter(filter, CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
                }
        }

        void OnRequest(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            string uri = e.Request.Uri;
            if (!form.BlockList.Matches(Address.HostOf(uri))) return;  // the pattern also matches text inside an address
            if (uri == TopAddress) return;                              // opening such a site yourself is fine
            if (form.AllowsAds(Address.HostOf(TopAddress))) return;
            if (form.BlockList.Matches(Address.HostOf(TopAddress))) return;
            e.Response = form.Environment.CreateWebResourceResponse(null, 403, "Blocked", "");
            Blocked++;
            form.TabsChanged();
        }

        public async Task Sleep()
        {
            if (Core == null || Asleep || View.Visible) return;
            try
            {
                HasTypedText = await TypedText();
                if (Closed || Core == null || View.Visible) return;
                Core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
                Asleep = await Core.TrySuspendAsync();
                form.TabsChanged();
            }
            catch (Exception error) when (error is InvalidOperationException || error is System.Runtime.InteropServices.COMException || error is ObjectDisposedException) { }
        }

        async Task<bool> TypedText()
        {
            string result = await Core.ExecuteScriptAsync(
                "(()=>{for(const e of document.querySelectorAll('textarea,input')){if(['hidden','submit','button','checkbox','radio'].includes(e.type))continue;"
                + "if(e.value!==e.defaultValue)return true}return !!document.querySelector('[contenteditable=true],[contenteditable=\"\"]')})()");
            return result != "false";
        }

        public void Wake()
        {
            if (Core == null) return;
            if (Core.IsSuspended) Core.Resume();
            Core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal;
            Asleep = false;
        }

        /// <summary>Gives all memory back; the address is opened again when the tab is clicked.</summary>
        public void Unload()
        {
            WebView2 view = View;
            View = null; Creating = null; Asleep = false; Loading = false; filtersOn = false;
            if (view != null) { form.Pages.Controls.Remove(view); view.Dispose(); }
        }
    }
}
