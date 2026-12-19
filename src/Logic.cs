using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

namespace QuillionBrowser
{
    /// <summary>Turns what someone typed in the address bar into an address to open.</summary>
    public static class Address
    {
        public const string DefaultSearch = "https://duckduckgo.com/?q=%s";

        static readonly string[] Allowed = { "http", "https", "file", "about", "view-source", "edge" };

        public static string Resolve(string input, string searchTemplate)
        {
            string text = (input ?? "").Trim();
            if (text.Length == 0) return null;
            if (string.IsNullOrEmpty(searchTemplate) || !searchTemplate.Contains("%s")
                || !searchTemplate.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                searchTemplate = DefaultSearch;

            if (text.Length > 2 && char.IsLetter(text[0]) && text[1] == ':' && (text[2] == '\\' || text[2] == '/'))
                return new Uri(text).AbsoluteUri;

            int colon = text.IndexOf(':');
            if (colon > 0 && !text.Contains(' '))
            {
                string scheme = text.Substring(0, colon).ToLowerInvariant();
                if (Allowed.Contains(scheme))
                {
                    if (scheme == "about" || scheme == "view-source") return text;
                    if (Uri.TryCreate(text, UriKind.Absolute, out Uri known)) return known.AbsoluteUri;
                    return Search(text, searchTemplate);
                }
            }
            if (!text.Any(char.IsWhiteSpace) && LooksLikeHost(text, out bool local))
            {
                string full = (local ? "http://" : "https://") + text;
                if (Uri.TryCreate(full, UriKind.Absolute, out Uri uri)) return uri.AbsoluteUri;
            }
            return Search(text, searchTemplate);
        }

        static string Search(string text, string template)
        {
            return template.Replace("%s", Uri.EscapeDataString(text.Length > 2000 ? text.Substring(0, 2000) : text));
        }

        static bool LooksLikeHost(string text, out bool local)
        {
            local = false;
            string host = text.Split('/', '?', '#')[0];
            if (host.Contains('@')) return false;
            string port = null;
            int colon = host.LastIndexOf(':');
            if (colon >= 0) { port = host.Substring(colon + 1); host = host.Substring(0, colon); }
            if (port != null && (port.Length == 0 || port.Length > 5 || !port.All(char.IsDigit))) return false;
            if (host.Equals("localhost", StringComparison.OrdinalIgnoreCase)) { local = true; return true; }
            string[] parts = host.Split('.');
            if (parts.Length == 4 && parts.All(p => byte.TryParse(p, out _))) { local = true; return true; }
            if (parts.Length < 2 || parts.Any(p => p.Length == 0)) return false;
            if (!parts.All(p => p.All(c => char.IsLetterOrDigit(c) || c == '-'))) return false;
            string last = parts[parts.Length - 1];
            return last.Length >= 2 && last.Any(char.IsLetter) && !KnownFileEndings.Contains(last.ToLowerInvariant());
        }

        // "notes.txt" is far more likely a search than a website.
        static readonly HashSet<string> KnownFileEndings = new HashSet<string>
        { "txt", "exe", "dll", "js", "json", "css", "html", "pdf", "docx", "png", "jpg", "cs", "cpp", "xml" };

        public static string HostOf(string url)
        {
            if (Uri.TryCreate(url ?? "", UriKind.Absolute, out Uri uri) && (uri.Scheme == "http" || uri.Scheme == "https"))
                return uri.IdnHost.ToLowerInvariant();
            return "";
        }

        public static bool IsWeb(string url)
        {
            return HostOf(url) != "";
        }
    }

    /// <summary>A set of domains; a domain also covers everything below it.</summary>
    public class HostList
    {
        readonly HashSet<string> hosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        public HostList(IEnumerable<string> lines)
        {
            foreach (string raw in lines)
            {
                string line = raw.Split('#')[0].Trim().ToLowerInvariant();
                if (line.Length > 0) hosts.Add(line);
            }
        }

        public IEnumerable<string> Hosts { get { return hosts; } }

        public bool Matches(string host)
        {
            while (!string.IsNullOrEmpty(host))
            {
                if (hosts.Contains(host)) return true;
                int dot = host.IndexOf('.');
                if (dot < 0) return false;
                host = host.Substring(dot + 1);
            }
            return false;
        }
    }

    public static class Json
    {
        static JavaScriptSerializer Make()
        {
            return new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 };
        }
        public static string Write(object value) { return Make().Serialize(value); }
        public static T Read<T>(string text) { return Make().Deserialize<T>(text); }
    }

    /// <summary>Writes a file so that a crash halfway never leaves a damaged file behind.</summary>
    public static class SafeFile
    {
        public static void Write(string path, string text)
        {
            string temp = path + ".new";
            using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write))
            {
                byte[] bytes = new UTF8Encoding(false).GetBytes(text);
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush(true);
            }
            if (File.Exists(path)) File.Replace(temp, path, path + ".bak", true);
            else File.Move(temp, path);
        }

        /// <summary>Reads the file, or its backup when the file is damaged.</summary>
        public static T ReadJson<T>(string path, Func<T> fallback) where T : class
        {
            foreach (string candidate in new[] { path, path + ".bak" })
            {
                try
                {
                    if (!File.Exists(candidate)) continue;
                    T value = Json.Read<T>(File.ReadAllText(candidate, Encoding.UTF8));
                    if (value != null) return value;
                }
                catch (Exception) { /* damaged: try the next one */ }
            }
            return fallback();
        }

        /// <summary>A file name that does not exist yet in the folder, with odd characters removed.</summary>
        public static string FreeName(string folder, string wanted, Func<string, bool> taken)
        {
            string name = (wanted ?? "").Split(new[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries).LastOrDefault() ?? "";
            foreach (char bad in Path.GetInvalidFileNameChars()) name = name.Replace(bad, '_');
            name = name.Trim().TrimEnd('.');
            if (name.Length == 0) name = "download";
            string ext = Path.GetExtension(name), stem = Path.GetFileNameWithoutExtension(name);
            if (stem.Length > 120) stem = stem.Substring(0, 120);
            string path = Path.Combine(folder, stem + ext);
            for (int n = 1; taken(path); n++) path = Path.Combine(folder, stem + " (" + n + ")" + ext);
            return path;
        }
    }

    public class Visit
    {
        public string url { get; set; }
        public string title { get; set; }
        public long time { get; set; }
        public int count { get; set; }
    }

    /// <summary>One entry per address, newest first.</summary>
    public class History
    {
        public const int Limit = 10000;
        readonly Dictionary<string, Visit> byUrl = new Dictionary<string, Visit>();

        public History(IEnumerable<Visit> visits)
        {
            foreach (Visit v in visits)
                if (v != null && Address.IsWeb(v.url)) byUrl[v.url] = v;
        }

        public void Add(string url, string title, long time)
        {
            if (!Address.IsWeb(url) || url.Length > 4000) return;
            if (!byUrl.TryGetValue(url, out Visit visit)) byUrl[url] = visit = new Visit { url = url };
            visit.count++;
            visit.time = time;
            if (!string.IsNullOrEmpty(title)) visit.title = Cut(title);
            if (byUrl.Count > Limit + 500)
                foreach (Visit old in All().Skip(Limit).ToList()) byUrl.Remove(old.url);
        }

        public void Retitle(string url, string title)
        {
            if (url != null && byUrl.TryGetValue(url, out Visit visit) && !string.IsNullOrEmpty(title)) visit.title = Cut(title);
        }

        static string Cut(string title) { return title.Length > 300 ? title.Substring(0, 300) : title; }

        public void Remove(string url) { byUrl.Remove(url ?? ""); }
        public void Clear() { byUrl.Clear(); }
        public List<Visit> All() { return byUrl.Values.OrderByDescending(v => v.time).ToList(); }

        public List<Visit> Find(string words, int max)
        {
            string[] parts = (words ?? "").ToLowerInvariant().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            return All().Where(v =>
            {
                string hay = (v.url + " " + v.title).ToLowerInvariant();
                return parts.All(hay.Contains);
            }).Take(max).ToList();
        }

        public List<Visit> Suggest(string words, int max)
        {
            string typed = (words ?? "").Trim().ToLowerInvariant();
            if (typed.Length == 0) return new List<Visit>();
            return Find(typed, int.MaxValue)
                .OrderByDescending(v => Bare(Address.HostOf(v.url)).StartsWith(typed))
                .ThenByDescending(v => v.count).ThenByDescending(v => v.time).Take(max).ToList();
        }

        static string Bare(string host) { return host.StartsWith("www.") ? host.Substring(4) : host; }

        /// <summary>Most visited websites, one per site.</summary>
        public List<Visit> Top(int max)
        {
            return byUrl.Values.GroupBy(v => Address.HostOf(v.url))
                .OrderByDescending(g => g.Sum(v => v.count))
                .Select(g => g.OrderByDescending(v => v.count).ThenBy(v => v.url.Length).First()).Take(max).ToList();
        }
    }
}
