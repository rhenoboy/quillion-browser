// The side panel: bookmarks, history, downloads and settings. Customize has its own file.
import { h, icon, send, nice, siteIcon, size, uid, hostOf } from './util.js';
import { ENGINES, KEYS, ACTIONS } from './model.js';
import { updateMarks, updateTabs } from './bars.js';
import { renderStart } from './start.js';
import { renderCustomize } from './customize.js';

let app;
const panel = document.getElementById('panel');
export function initPanels(theApp) { app = theApp; }

const TITLES = { bookmarks: 'Bookmarks', history: 'History', downloads: 'Downloads', settings: 'Settings', customize: 'Customize' };
const RENDER = { bookmarks: renderBookmarks, history: renderHistory, downloads: renderDownloads, settings: renderSettings, customize: body => renderCustomize(body) };

export function openPanel(name) {
  app.panel = name;
  panel.hidden = !name;
  if (name) {
    const body = h('div', { class: 'pbody' });
    panel.replaceChildren(h('header', {}, h('h2', {}, TITLES[name]), h('button', { class: 'btn', title: 'Close panel', 'aria-label': 'Close panel', onclick: () => app.closePanel() }, icon('close'))), body);
    panel.classList.remove('enter'); void panel.offsetWidth; panel.classList.add('enter');
    RENDER[name](body);
  } else panel.replaceChildren();
}
export function refreshPanel(name) {
  if (app.panel !== name) return;
  const body = panel.querySelector('.pbody'), scroll = body.scrollTop;
  RENDER[name](body);
  body.scrollTop = scroll;
}

const small = (pic, title, f) => h('button', { class: 'btn small', title, 'aria-label': title, onclick: e => { e.stopPropagation(); f(e); } }, icon(pic));
const empty = text => h('p', { class: 'empty' }, text);
const row = (url, title, sub, ...actions) => h('div', { class: 'row' },
  h('button', { class: 'rowmain', title: url, onclick: e => send('open', { text: url, newTab: e.ctrlKey, behind: e.ctrlKey }),
    onauxclick: e => { if (e.button === 1) send('open', { text: url, newTab: true, behind: true }); } },
    siteIcon(app, url), h('span', { class: 'two' }, h('span', {}, title || nice(url)), h('small', {}, sub))), h('span', { class: 'rowacts' }, actions));

// ---------------------------------------------------------------- bookmarks
export function toggleBookmark() {
  const tab = app.tab;
  if (!tab?.url) return;
  const old = app.marks.find(m => m.url === tab.url);
  if (old) {
    app.marks = app.marks.filter(m => m !== old);
    app.toast('Bookmark removed', { text: 'Undo', do: () => { app.marks.push(old); marksChanged(); } });
  } else {
    app.marks.push({ id: uid(), title: tab.title || nice(tab.url), url: tab.url, folder: '' });
    app.toast('Bookmark added', { text: 'Show', do: () => app.openPanel('bookmarks') });
  }
  marksChanged();
}
export function marksChanged() {
  send('bookmarks', { items: app.marks });
  updateMarks();
  updateTabs();
  renderStart();
  refreshPanel('bookmarks');
}

let editing = '', markFind = '';
function renderBookmarks(body) {
  const find = h('input', { type: 'search', placeholder: 'Find a bookmark', value: markFind, 'aria-label': 'Find a bookmark', oninput: e => { markFind = e.target.value; fill(); } });
  const list = h('div', { class: 'list' });
  const fill = () => {
    const words = markFind.toLowerCase(), found = app.marks.filter(m => (m.title + m.url + m.folder).toLowerCase().includes(words));
    const folders = [...new Set(found.map(m => m.folder || ''))].sort();
    list.replaceChildren(...folders.flatMap(f => [f && h('h3', {}, icon('folder'), f), ...found.filter(m => (m.folder || '') === f).map(one)]).filter(Boolean));
    if (!found.length) list.append(empty(app.marks.length ? 'Nothing found.' : 'No bookmarks yet. Open a website and press the star, or Ctrl+D.'));
  };
  const one = m => editing !== m.id ? row(m.url, m.title, nice(m.url),
    small('edit', 'Edit', () => { editing = m.id; fill(); }),
    small('trash', 'Remove', () => { app.marks = app.marks.filter(x => x !== m); marksChanged(); app.toast('Bookmark removed', { text: 'Undo', do: () => { app.marks.push(m); marksChanged(); } }); }))
    : h('form', { class: 'edit', onsubmit: e => {
      e.preventDefault();
      const f = new FormData(e.target), url = String(f.get('url')).trim();
      if (!hostOf(url)) { e.target.querySelector('.wrong').textContent = 'Use a full address that starts with https://'; return; }
      Object.assign(m, { title: String(f.get('title')).trim() || nice(url), url, folder: String(f.get('folder')).trim() });
      editing = ''; marksChanged();
    } },
    h('label', {}, 'Name', h('input', { name: 'title', value: m.title })), h('label', {}, 'Address', h('input', { name: 'url', value: m.url })),
    h('label', {}, 'Folder (optional)', h('input', { name: 'folder', value: m.folder || '' })), h('p', { class: 'wrong', role: 'alert' }),
    h('div', { class: 'buttons' }, h('button', { class: 'primary' }, 'Save'), h('button', { type: 'button', class: 'plainbtn', onclick: () => { editing = ''; fill(); } }, 'Cancel')));
  body.replaceChildren(find, list);
  fill();
}

// ---------------------------------------------------------------- history
let past = [], pastFind = '';
export function setHistory(message) { if (message.find !== pastFind) return; past = message.items; fillHistory(); }
function renderHistory(body) {
  body.replaceChildren(h('input', { type: 'search', placeholder: 'Search your history', value: pastFind, 'aria-label': 'Search your history', oninput: e => { pastFind = e.target.value; send('history', { find: pastFind }); } }),
    h('div', { class: 'list' }));
  send('history', { find: pastFind });
}
function fillHistory() {
  const list = app.panel === 'history' && panel.querySelector('.list');
  if (!list) return;
  const day = t => new Date(t).toDateString(), today = day(Date.now()), yesterday = day(Date.now() - 864e5);
  const out = [];
  let now = '';
  for (const v of past) {
    const d = day(v.time);
    if (d !== now) { now = d; out.push(h('h3', {}, d === today ? 'Today' : d === yesterday ? 'Yesterday' : new Date(v.time).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))); }
    out.push(row(v.url, v.title, new Date(v.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '  ' + nice(v.url),
      small('close', 'Remove from history', () => { send('forget', { url: v.url }); past = past.filter(x => x !== v); fillHistory(); })));
  }
  list.replaceChildren(...(out.length ? out : [empty(pastFind ? 'Nothing found.' : app.s.keepHistory ? 'Websites you visit appear here.' : 'History is turned off in Settings.')]));
}

// ---------------------------------------------------------------- downloads
const STATES = { paused: 'Paused', done: 'Done', canceled: 'Canceled' };
function renderDownloads(body) {
  body.replaceChildren(h('div', { class: 'buttons' }, h('button', { class: 'plainbtn', onclick: () => send('download', { do: 'folder' }) }, 'Open folder'),
    app.downloads.some(d => d.state !== 'running' && d.state !== 'paused') && h('button', { class: 'plainbtn', onclick: () => send('download', { do: 'clear' }) }, 'Clear list')),
  h('div', { class: 'list' }, app.downloads.map(d => {
    const act = (pic, title, what) => small(pic, title, () => send('download', { id: d.id, do: what }));
    const sub = d.state === 'running' ? size(d.received) + (d.total ? ' of ' + size(d.total) : '') : d.missing ? 'Moved or deleted' : d.state === 'failed' ? d.reason || 'Failed' : `${STATES[d.state]}, ${size(d.received)}`;
    return h('div', { class: 'row download ' + d.state }, h('button', { class: 'rowmain', title: d.url, disabled: d.state !== 'done' || d.missing, onclick: () => send('download', { id: d.id, do: 'open' }) },
      icon('download'), h('span', { class: 'two' }, h('span', {}, d.name), h('small', {}, sub), d.state === 'running' && h('span', { class: 'meter' }, h('i', { style: { width: (d.total ? d.received / d.total * 100 : 100) + '%' } })))),
    h('span', { class: 'rowacts' }, d.state === 'running' && act('pause', 'Pause', 'pause'), d.state === 'paused' && act('play', 'Resume', 'resume'),
      d.state === 'running' || d.state === 'paused' ? act('close', 'Cancel', 'cancel') : [d.state === 'done' && !d.missing && act('folder', 'Show in folder', 'folder'), act('trash', 'Remove from list', 'remove')]));
  }), !app.downloads.length && empty('Files you download appear here.')));
}

// ---------------------------------------------------------------- settings
let recording = '';
function renderSettings(body) {
  const s = app.s, save = () => { app.save(); };
  const check = (key, title, note) => h('label', { class: 'check' }, h('input', { type: 'checkbox', class: 'switch', checked: s[key], onchange: e => { s[key] = e.target.checked; save(); updateTabs(); } }), h('span', {}, title, note && h('small', {}, note)));
  const minutes = (key, title, choices) => h('label', { class: 'line' }, title, h('select', { onchange: e => { s[key] = +e.target.value; save(); } },
    [...new Set([...choices, s[key]])].sort((a, b) => (a || 1e9) - (b || 1e9)).map(n => h('option', { value: n, selected: n === s[key] }, n ? n + (n === 1 ? ' minute' : ' minutes') : 'Never'))));
  const known = Object.values(ENGINES).includes(s.engine);
  const own = h('input', { type: 'text', value: s.engine, hidden: known, 'aria-label': 'Search address', placeholder: 'https://example.com/search?q=%s' });
  const wrong = h('p', { class: 'wrong', role: 'alert' });
  own.addEventListener('change', () => {
    const ok = /^https:\/\/.+%s/.test(own.value);
    wrong.textContent = ok ? '' : 'Use an address that starts with https:// and has %s where the words go.';
    if (ok) { s.engine = own.value; save(); }
  });
  const clear = { history: true, cookies: false, cache: true, forms: false };
  const clearRow = (key, title, note) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: clear[key], onchange: e => { clear[key] = e.target.checked; } }), h('span', {}, title, note && h('small', {}, note)));

  body.replaceChildren(
    h('h3', {}, 'Search'),
    h('label', { class: 'line' }, 'Search with', h('select', { onchange: e => { if (e.target.value) { s.engine = e.target.value; own.hidden = true; save(); } else { own.hidden = false; own.focus(); } } },
      Object.entries(ENGINES).map(([n, u]) => h('option', { value: u, selected: u === s.engine }, n)), h('option', { value: '', selected: !known }, 'My own'))), own, wrong,
    h('h3', {}, 'Keep it light'),
    minutes('sleepAfter', 'Tabs go to sleep after', [1, 5, 15, 30, 60, 0]),
    minutes('unloadAfter', 'Free their memory after', [5, 15, 30, 60, 240, 0]),
    h('p', { class: 'note' }, 'Tabs that play sound, are pinned or have text you typed keep their place. A freed tab opens again when you click it.'),
    h('h3', {}, 'Privacy'),
    check('adblock', 'Block ads and trackers', 'Uses a list of known ad companies. Some ads, such as those inside YouTube videos, stay.'),
    check('strictTracking', 'Strict tracking protection', 'Stops more, but a few websites may break.'),
    check('keepHistory', 'Remember my history'),
    s.adsAllowed.length > 0 && h('div', {}, h('p', { class: 'note' }, 'Ads allowed on:'), s.adsAllowed.map(x => h('div', { class: 'row' }, h('span', { class: 'rowmain' }, x),
      small('close', 'Block ads here again', () => { s.adsAllowed = s.adsAllowed.filter(y => y !== x); save(); refreshPanel('settings'); })))),
    h('details', {}, h('summary', {}, 'Clear browsing data'), clearRow('history', 'History'), clearRow('cookies', 'Cookies and website data', 'You will be signed out of websites.'), clearRow('cache', 'Saved pictures and files'), clearRow('forms', 'Saved form text'),
      h('button', { class: 'danger', onclick: () => { send('clear', clear); if (clear.history) { past = []; send('top'); } } }, 'Clear now')),
    h('h3', {}, 'Tabs and downloads'),
    check('restore', 'Open my tabs again next time'),
    check('closeWithLast', 'Close the browser with the last tab'),
    h('div', { class: 'line' }, h('span', { class: 'two' }, 'Save downloads in', h('small', {}, s.downloadFolder || app.info.folder)), h('button', { class: 'plainbtn', onclick: () => send('pickFolder') }, 'Change')),
    h('h3', {}, 'Websites'),
    h('label', { class: 'line' }, 'Website colors', h('select', { onchange: e => { s.pageScheme = e.target.value; save(); } }, [['auto', 'Same as Windows'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => h('option', { value: v, selected: v === s.pageScheme }, t)))),
    h('h3', {}, 'Keyboard shortcuts'),
    h('div', { class: 'keys' }, Object.entries(ACTIONS).map(([action, title]) => keyRow(action, title))),
    h('button', { class: 'plainbtn', onclick: () => { s.keys = { ...KEYS }; app.sendKeys(); save(); refreshPanel('settings'); } }, 'Use the normal shortcuts again'),
    h('p', { class: 'note' }, 'Ctrl+Shift+F12 always brings back the standard look, also when your own CSS breaks something.'),
    h('h3', {}, 'About'),
    h('p', { class: 'note' }, `Quillion Browser ${app.info.version}. Engine: Microsoft Edge WebView2 ${app.info.engine}, updated by Windows.`));
}

function keyRow(action, title) {
  const mine = Object.keys(app.s.keys).filter(k => app.s.keys[k] === action);
  const button = h('button', { class: 'keybtn' + (recording === action ? ' rec' : ''), title: 'Click, then press the new keys. Backspace removes the shortcut.', onclick: () => { recording = action; send('keys', { map: {} }); refreshPanel('settings'); panel.querySelector('.rec')?.focus(); } },
    recording === action ? 'Press keys…' : mine.join(' or ').replaceAll('Comma', ',').replaceAll('Plus', '+').replaceAll('Minus', '−') || 'None');
  const stop = () => { recording = ''; app.sendKeys(); refreshPanel('settings'); };
  if (recording === action) {
    button.addEventListener('keydown', e => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return stop();
      if (e.key === 'Backspace' || e.key === 'Delete') { for (const k of mine) delete app.s.keys[k]; app.save(); return stop(); }
      const name = keyName(e);
      if (!name) return;
      const problem = /^Ctrl\+[ACFVXYZ]$/.test(name) ? 'Websites need this one.' : e.ctrlKey && e.altKey ? 'Ctrl+Alt is used to type special signs.' : !e.ctrlKey && !e.altKey && !/F\d+$/.test(name) ? 'Use Ctrl, Alt or an F key.' : '';
      if (problem) { app.toast(problem); return; }
      for (const k of mine) delete app.s.keys[k];
      app.s.keys[name] = action;
      app.save(); stop();
    });
    button.addEventListener('blur', () => { if (recording === action) { recording = ''; app.sendKeys(); button.textContent = mine[0] || 'None'; button.classList.remove('rec'); } });
  }
  return h('div', { class: 'line' }, h('span', {}, title), button);
}

// Same names as the host gives to keys, so shortcuts work inside websites too.
function keyName(e) {
  const c = e.keyCode, special = { 9: 'Tab', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 36: 'Home', 35: 'End', 187: 'Plus', 189: 'Minus', 188: 'Comma', 32: 'Space', 45: 'Insert' };
  const key = c >= 65 && c <= 90 || c >= 48 && c <= 57 ? String.fromCharCode(c) : c >= 112 && c <= 123 ? 'F' + (c - 111) : special[c];
  return key ? (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + key : '';
}
