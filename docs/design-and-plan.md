# Quillion Browser: design and build plan (2026-12-19)

## Why
A browser for people who find Chrome dull or busy: very light, and customizable down to every
button. The interface is in English. First user: the maker.

## Approaches considered
- **WebView2 (chosen):** the engine is already part of Windows 11, updates itself, smallest app.
  Cost: Google may refuse account sign-in, no Chrome store extensions, depends on Microsoft.
- **Electron / CEF:** bundle their own engine (about 140-160 MB); we would have to ship every security update.
- **Chromium fork:** needs at least 100 GB free and hours of building. Not realistic for one person.

## Design
- One window. The interface ("shell") is one WebView2 showing local HTML. It draws the bars, panels,
  background and start page. A start page therefore needs no process of its own.
- Every website gets its own WebView2, placed in the rectangle that the shell reports.
- Popups of the shell appear over a website by cutting a hole in the website's window region.
- The host (C#, .NET Framework 4.8, built into Windows) owns tabs, history, bookmarks, downloads and files.
  Websites cannot talk to the host; only the shell can.
- The shell has a strict Content-Security-Policy: custom CSS or a shared theme cannot contact the internet.
- Own data folder `QuillionBrowser`, separate from the Quillion optimizer.

## In version 1
Tabs, address bar with search, back/forward/reload, bookmarks, history, downloads, start page, build mode,
looks, custom CSS, backgrounds (color, moving pattern, photo, gif, video), motion styles, shortcuts,
themes as files, sleeping tabs, ad blocking by domain list, session restore.

## Not in version 1
Extensions, sync, password storage, custom scripts, installer, updates of the app itself, private windows.

## Build order
1. Tools and build script. Check: an empty window with the shell opens.
2. Pure logic with tests: address parsing, host matching, history, safe file storage, file names.
3. Tabs and navigation, popups, shortcuts, fullscreen, session restore.
4. Bookmarks, history, downloads panels.
5. Build mode, looks, backgrounds, motion, start page, themes, CSS.
6. Sleeping tabs, ad blocking.
7. Real-site tests through the DevTools protocol, plus memory compared with Edge.

## Things that must not go wrong
- A broken custom CSS must never lock the user out: Ctrl+Shift+F12 resets the look.
- A damaged settings file must not stop the browser from starting (backup copy).
- A shared theme is treated as untrusted: only known keys, clamped values, no scripts.
- A tab that plays sound, downloads or has typed text must not be unloaded.
- A page with an endless title or a `javascript:` address must not harm the interface.
