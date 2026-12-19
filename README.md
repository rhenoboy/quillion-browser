# Quillion Browser

A light browser for Windows that you can rebuild yourself. Drag every button to another place, choose your own
background, colors, shapes and animations, or write your own CSS.

![The standard look](docs/start.png)

| Build mode | Tower theme | Sherbet theme |
| --- | --- | --- |
| ![Build mode](docs/build.png) | ![Tower](docs/tower.png) | ![Sherbet](docs/sherbet.png) |

## What it does

- Tabs, address bar with search, bookmarks, history, downloads and a start page.
- **Blocks:** move, add or take away every button. Tabs can be on the top, bottom, left or right.
- **Background:** a color, a moving pattern, or your own picture, gif or video.
- **Motion:** choose how things move and how fast, or turn it off.
- **Start page:** place a clock, search box, shortcuts, notes and more anywhere you like.
- **Themes:** seven built in. Save yours as a file and share it. The file never holds your shortcuts, notes or history.
- **Light:** tabs you do not use fall asleep and later give their memory back. Animations stop when you switch to another app.
- **Ad blocking:** stops a list of known ad and tracking companies.

## Good to know

- Windows 11, or Windows 10 with the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2).
- The engine is Microsoft Edge WebView2 (Chromium). Windows keeps it up to date; this app does not update itself yet.
- With all tabs awake it uses about as much memory as Chrome. The difference comes from sleeping and freed tabs.
- Google may refuse to sign you in, because it blocks sign-in inside apps that use an embedded browser.
- Not there yet: extensions, sync, saved passwords, private windows, an installer. Ads inside YouTube videos are not blocked.
- Something broken by your own CSS? Press **Ctrl+Shift+F12** for the standard look.

## Build it

You need Windows and PowerShell. Nothing is installed; the tools go into the `tools` folder.

```powershell
powershell -ExecutionPolicy Bypass -File get-tools.ps1
powershell -ExecutionPolicy Bypass -File build.ps1 -Test
```

Then start `app\Quillion Browser.exe`. Your data is kept in `%LOCALAPPDATA%\QuillionBrowser`.

`tests\run.ps1` also tests the real browser on real websites. It needs [Node.js](https://nodejs.org) 22 or newer.

## How it is made

`src` holds the window, tabs and storage in C#. `ui` holds everything you see, in plain HTML, CSS and JavaScript without
packages. Every website runs in its own sandboxed view and cannot talk to the browser itself. See
[docs/design-and-plan.md](docs/design-and-plan.md).

## License

[MIT](LICENSE). WebView2 belongs to Microsoft and has its own license. Quillion Browser is not made by Microsoft or Google.
