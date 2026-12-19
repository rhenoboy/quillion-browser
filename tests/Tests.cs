using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using QuillionBrowser;

static class Tests
{
    static int failed, passed;

    static void Is(object got, object want, string what)
    {
        if (Equals(got, want)) { passed++; return; }
        failed++;
        Console.WriteLine("FAIL " + what + "\n     got:  " + got + "\n     want: " + want);
    }

    static string Go(string text) { return Address.Resolve(text, null); }

    static int Main()
    {
        Is(Go("example.com"), "https://example.com/", "bare domain");
        Is(Go("  www.bbc.co.uk/news?a=1 "), "https://www.bbc.co.uk/news?a=1", "domain with path and spaces around it");
        Is(Go("http://example.com"), "http://example.com/", "explicit http is kept");
        Is(Go("localhost:3000/x"), "http://localhost:3000/x", "localhost uses http");
        Is(Go("192.168.1.1"), "http://192.168.1.1/", "ip address uses http");
        Is(Go("cats and dogs"), "https://duckduckgo.com/?q=cats%20and%20dogs", "words are a search");
        Is(Go("c# & c++"), "https://duckduckgo.com/?q=c%23%20%26%20c%2B%2B", "special signs are escaped");
        Is(Go("notes.txt"), "https://duckduckgo.com/?q=notes.txt", "file name is a search");
        Is(Go("3.14"), "https://duckduckgo.com/?q=3.14", "number is a search");
        Is(Go("javascript:alert(1)"), "https://duckduckgo.com/?q=javascript%3Aalert(1)", "javascript is never run");
        Is(Go("data:text/html,x").StartsWith("https://duckduckgo.com/"), true, "data address is never opened");
        Is(Go("https://"), "https://duckduckgo.com/?q=https%3A%2F%2F", "broken address is a search");
        Is(Go("user@example.com"), "https://duckduckgo.com/?q=user%40example.com", "email is a search");
        Is(Go("define: word"), "https://duckduckgo.com/?q=define%3A%20word", "colon with a space is a search");
        Is(Go(@"C:\temp\a b.html"), "file:///C:/temp/a%20b.html", "windows path");
        Is(Go("   "), null, "nothing typed");
        Is(Go("münchen.de").StartsWith("https://"), true, "international domain");
        Is(Address.Resolve("a", "https://s.example/?x=%s"), "https://s.example/?x=a", "own search engine");
        Is(Address.Resolve("a", "javascript:%s"), "https://duckduckgo.com/?q=a", "unsafe search engine is ignored");

        var list = new HostList(new[] { "ads.example # note", "", "# only a note", "Tracker.net" });
        Is(list.Matches("ads.example"), true, "exact host");
        Is(list.Matches("x.y.ads.example"), true, "below a listed host");
        Is(list.Matches("badads.example"), false, "similar name is not a match");
        Is(list.Matches("tracker.net"), true, "capital letters do not matter");
        Is(list.Matches(""), false, "empty host");

        var history = new History(new Visit[] { null, new Visit { url = "javascript:x" } });
        history.Add("https://a.com/one", "One", 1);
        history.Add("https://b.com/", "Two things", 2);
        history.Add("https://a.com/one", "", 3);
        history.Add("about:blank", "x", 4);
        Is(history.All().Count, 2, "only websites, one entry per address");
        Is(history.All()[0].url, "https://a.com/one", "newest first");
        Is(history.All()[0].title, "One", "empty title keeps the old one");
        Is(history.Find("things TWO", 10).Count, 1, "search on several words");
        Is(history.Suggest("b", 5)[0].url, "https://b.com/", "site that starts with the typed text goes first");
        Is(history.Top(1)[0].url, "https://a.com/one", "most visited");
        history.Retitle("https://b.com/", new string('x', 5000));
        Is(history.Find("xxx", 1)[0].title.Length, 300, "endless title is cut");
        for (int i = 0; i < History.Limit + 600; i++) history.Add("https://c.com/" + i, "c", 10 + i);
        Is(history.All().Count <= History.Limit + 500, true, "history stays limited");

        string dir = Path.Combine(Path.GetTempPath(), "qb-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            string file = Path.Combine(dir, "a.json");
            SafeFile.Write(file, "[1]");
            SafeFile.Write(file, "[1,2]");
            Is(SafeFile.ReadJson(file, () => new List<int>()).Count, 2, "read back");
            File.WriteAllText(file, "{{{ broken");
            Is(SafeFile.ReadJson(file, () => new List<int>()).Count, 1, "damaged file falls back to the backup");
            File.WriteAllText(file + ".bak", "nope");
            Is(SafeFile.ReadJson(file, () => new List<int>()).Count, 0, "both damaged gives the default");
        }
        finally { Directory.Delete(dir, true); }

        Func<string, bool> none = p => false;
        Is(SafeFile.FreeName(@"C:\d", @"..\..\evil.exe", none), @"C:\d\evil.exe", "download cannot escape the folder");
        Is(SafeFile.FreeName(@"C:\d", "a:b?.txt", none), @"C:\d\a_b_.txt", "odd characters");
        Is(SafeFile.FreeName(@"C:\d", "", none), @"C:\d\download", "no name");
        Is(SafeFile.FreeName(@"C:\d", "a.zip", p => p == @"C:\d\a.zip"), @"C:\d\a (1).zip", "name already taken");

        Console.WriteLine(passed + " passed, " + failed + " failed");
        return failed == 0 ? 0 : 1;
    }
}
