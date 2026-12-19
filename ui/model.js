// What can be customized, the limits of every value, and the built-in themes.
import { copy, uid, clamp } from './util.js';

const color = d => ({ kind: 'color', d }), num = (d, min, max, step = 1) => ({ kind: 'num', d, min, max, step });
const pick = (d, ...options) => ({ kind: 'pick', d, options }), bool = d => ({ kind: 'bool', d }), text = (d, max) => ({ kind: 'text', d, max });

export const LOOK = {
  ink: color('#101317'), surface: color('#171b21'), text: color('#e8ecf1'), accent: color('#6cb6ff'),
  font: text('Segoe UI Variable Text', 60), fontSize: num(13, 10, 20), radius: num(8, 0, 24), size: num(32, 22, 52),
  space: num(4, 0, 16), barOpacity: num(88, 0, 100), blur: num(0, 0, 30), gap: num(6, 0, 40), pageRadius: num(8, 0, 32),
  sideWidth: num(210, 44, 420), panelSide: pick('right', 'left', 'right'), tabStyle: pick('filled', 'filled', 'line', 'outline', 'plain'),
  tabWidth: num(190, 40, 360), lines: bool(false), iconWeight: num(1.700, 1, 3, 0.100),
};
export const BACKGROUND = {
  type: pick('pattern', 'color', 'pattern', 'media'), pattern: pick('dots', 'dots', 'waves', 'tiles', 'stars', 'rain', 'bubbles'),
  file: text('', 60), fileName: text('', 120), fit: pick('cover', 'cover', 'contain', 'fill'), dim: num(0, 0, 90), blur: num(0, 0, 40),
  speed: num(1, 0.200, 3, 0.100), strength: num(50, 5, 100), density: num(50, 10, 100), behind: bool(false),
};
export const MOTION = {
  style: pick('auto', 'auto', 'off', 'soft', 'snappy', 'bouncy', 'glide'), speed: num(1, 0.400, 2.500, 0.100),
  enter: pick('slide', 'fade', 'slide', 'pop', 'flip'), hover: pick('none', 'none', 'lift', 'grow', 'tilt', 'press'),
};
const ITEM = { color: color(''), bg: color(''), scale: num(1, 0.500, 3, 0.050), radius: num(-1, -1, 40) };
export const BLOCK = {
  ...ITEM, label: text('', 40), icon: text('', 12), url: text('', 2000), width: num(0, 0, 900), showLabel: bool(false), seconds: bool(false), h12: bool(false),
};
export const WIDGET = {
  ...ITEM, scale: num(1, 0.400, 4, 0.050), bgOpacity: num(0, 0, 100), font: text('', 60), weight: num(500, 100, 900, 100),
  seconds: bool(false), h12: bool(false), label: text('', 200), count: num(6, 1, 12), names: bool(true), width: num(0, 0, 1200),
};

// type: [name, icon, can exist more than once]
export const BLOCKS = {
  back: ['Back', 'back'], forward: ['Forward', 'forward'], reload: ['Reload', 'reload'], home: ['Start page', 'home'],
  tabs: ['Tabs', 'tabs'], newtab: ['New tab', 'plus'], address: ['Address bar', 'search'], star: ['Bookmark this page', 'star'],
  bookmarks: ['Bookmarks', 'book'], history: ['History', 'clock'], downloads: ['Downloads', 'download'], shield: ['Ad blocking', 'shield'],
  customize: ['Customize', 'shape'], settings: ['Settings', 'gear'], window: ['Window buttons', 'win'], markbar: ['Bookmarks row', 'book'],
  mute: ['Mute tab', 'sound'], full: ['Full screen', 'full'], print: ['Print', 'print'], title: ['Page title', 'text'],
  clock: ['Clock', 'clock'], memory: ['Memory use', 'chip'], spacer: ['Flexible space', 'grow', true], divider: ['Divider', 'divider', true],
  link: ['Link button', 'link', true], text: ['Text', 'text', true],
};
export const WIDGETS = {
  clock: ['Clock', 'clock', true], date: ['Date', 'sun', true], search: ['Search box', 'search'], links: ['Shortcuts', 'link', true],
  top: ['Most visited', 'star'], marks: ['Bookmarks', 'book'], note: ['Note', 'edit', true], text: ['Text', 'text', true],
};
export const ZONES = { top: 'Top', top2: 'Second row', left: 'Left side', right: 'Right side', bottom: 'Bottom' };

function cleanValue(rule, value) {
  switch (rule.kind) {
    case 'color': return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : rule.d;
    case 'num': return typeof value === 'number' && isFinite(value) ? clamp(value, rule.min, rule.max) : rule.d;
    case 'pick': return rule.options.includes(value) ? value : rule.d;
    case 'bool': return typeof value === 'boolean' ? value : rule.d;
    case 'text': return typeof value === 'string' ? value.slice(0, rule.max) : rule.d;
  }
}
export function cleanGroup(rules, values) {
  const out = {};
  for (const key in rules) out[key] = cleanValue(rules[key], values?.[key]);
  return out;
}
// Options of blocks and widgets only keep what differs from the default.
function cleanOptions(rules, values) {
  const out = {};
  for (const key in rules) {
    if (values?.[key] === undefined) continue;
    const value = cleanValue(rules[key], values[key]);
    if (value !== rules[key].d) out[key] = value;
  }
  return out;
}
const safeUrl = url => typeof url === 'string' && /^https?:\/\//i.test(url) ? url.slice(0, 2000) : '';

export function cleanLayout(layout) {
  const out = {}, seen = new Set();
  for (const zone in ZONES) {
    out[zone] = (Array.isArray(layout?.[zone]) ? layout[zone] : []).slice(0, 60).filter(b => {
      if (!b || !Object.hasOwn(BLOCKS, b.type) || (seen.has(b.type) && !BLOCKS[b.type][2])) return false;
      return seen.add(b.type);
    }).map(b => {
      const o = cleanOptions(BLOCK, b.o);
      if (o.url) o.url = safeUrl(o.url);
      return { id: uid(), type: b.type, o };
    });
  }
  // Without these two the browser would be very hard to use or to repair.
  if (!seen.has('window')) (out.top.length ? out.top : out.bottom).push({ id: uid(), type: 'window', o: {} });
  return out;
}

export function cleanStart(list, mine = []) {
  const kept = {};
  for (const w of mine) (kept[w.type] ||= []).push(w);
  const wanted = (Array.isArray(list) ? list : []).slice(0, 40).filter(w => w && Object.hasOwn(WIDGETS, w.type));
  const out = wanted.map(w => {
    const out = { id: uid(), type: w.type, x: cleanValue(num(50, 0, 100), w.x), y: cleanValue(num(50, 0, 100), w.y), o: cleanOptions(WIDGET, w.o) };
    if (w.type === 'links') {
      const links = Array.isArray(w.links) ? w.links : kept.links?.shift()?.links || [];
      out.links = links.slice(0, 40).map(l => ({ title: String(l?.title ?? '').slice(0, 80), url: safeUrl(l?.url) })).filter(l => l.url);
    }
    if (w.type === 'note') out.note = String(w.note ?? kept.note?.shift()?.note ?? '').slice(0, 20000);
    return out;
  });
  // A second list of shortcuts or a second note has no place in the theme, but is never thrown away.
  for (const type of ['links', 'note']) if (wanted.some(w => w.type === type)) out.push(...(kept[type] || []).map(w => ({ ...w, id: uid() })));
  return out;
}

export function cleanTheme(t, mine) {
  const background = cleanGroup(BACKGROUND, t?.background);
  if (!/^[0-9a-f]{32}\.[a-z0-9]{3,4}$/.test(background.file)) background.file = '';
  if (background.type === 'media' && !background.file) background.type = 'color';
  const look = cleanGroup(LOOK, t?.look);
  look.font = look.font.replace(/[;{}"'\\<>()]/g, '') || LOOK.font.d;
  return {
    name: String(t?.name ?? 'Theme').slice(0, 60), look, background, motion: cleanGroup(MOTION, t?.motion),
    layout: cleanLayout(t?.layout || INK.layout), start: cleanStart(t?.start || INK.start, mine), css: String(t?.css ?? '').slice(0, 100000),
  };
}

const row = (...types) => types.map(t => typeof t === 'string' ? { type: t, o: {} } : { type: t[0], o: t[1] });
const LINKS = [
  { title: 'YouTube', url: 'https://www.youtube.com/' }, { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Wikipedia', url: 'https://www.wikipedia.org/' }, { title: 'Discord', url: 'https://discord.com/app' },
];
const START = [
  { type: 'clock', x: 50, y: 30, o: { scale: 1.500, weight: 300 } }, { type: 'search', x: 50, y: 48, o: {} }, { type: 'links', x: 50, y: 64, o: {} },
];

const INK = {
  name: 'Ink', look: {}, background: {}, motion: {}, start: START,
  layout: {
    top: row('tabs', 'newtab', 'spacer', 'window'),
    top2: row('back', 'forward', 'reload', 'address', 'star', 'shield', 'downloads', 'bookmarks', 'history', 'customize', 'settings'),
  },
};
export const THEMES = [INK, {
  name: 'Paper', look: { ink: '#e9e6df', surface: '#f7f5f0', text: '#26241f', accent: '#b4432f', font: 'Georgia', fontSize: 14, radius: 3, tabStyle: 'line', gap: 0, pageRadius: 0, barOpacity: 100, lines: true },
  background: { type: 'color' }, motion: { enter: 'fade' }, layout: INK.layout,
  start: [{ type: 'date', x: 50, y: 27, o: { scale: 1.300 } }, { type: 'clock', x: 50, y: 38, o: { scale: 1.200, weight: 400 } }, { type: 'search', x: 50, y: 53, o: {} }, { type: 'links', x: 50, y: 69, o: {} }],
}, {
  name: 'Tower', look: { ink: '#12181a', surface: '#1a2325', text: '#e3ebe8', accent: '#7fd1ae', sideWidth: 230, radius: 10, gap: 8, pageRadius: 12 },
  background: { pattern: 'waves' }, motion: { style: 'glide' },
  layout: { left: row('back', 'forward', 'reload', 'star', 'shield', 'address', 'divider', 'tabs', 'newtab', 'spacer', 'bookmarks', 'history', 'downloads', 'customize', 'settings'), top: row('title', 'spacer', 'window') }, start: START,
}, {
  name: 'Dock', look: { ink: '#17131c', surface: '#231d2b', text: '#efe9f4', accent: '#f0a868', size: 38, radius: 19, barOpacity: 55, gap: 10, pageRadius: 18, space: 6 },
  background: { pattern: 'bubbles', strength: 40 }, motion: { style: 'bouncy', enter: 'pop', hover: 'lift' },
  layout: { top: row('clock', 'spacer', 'title', 'spacer', 'window'), bottom: row('home', 'back', 'reload', 'tabs', 'newtab', 'address', 'star', 'downloads', 'bookmarks', 'customize') }, start: START,
}, {
  name: 'Terminal', look: { ink: '#060a07', surface: '#0a110c', text: '#b6e3bf', accent: '#4ee27a', font: 'Cascadia Mono', fontSize: 12, radius: 0, size: 28, gap: 0, pageRadius: 0, space: 2, tabStyle: 'outline', lines: true },
  background: { pattern: 'rain', strength: 45 }, motion: { style: 'snappy', enter: 'fade' },
  layout: { top: row('tabs', 'newtab', 'spacer', 'memory', 'window'), bottom: row('back', 'forward', 'reload', 'address', 'star', 'shield', 'downloads', 'history', 'customize', 'settings') },
  start: [{ type: 'clock', x: 50, y: 34, o: { seconds: true, scale: 1.200 } }, { type: 'search', x: 50, y: 50, o: {} }, { type: 'top', x: 50, y: 68, o: {} }],
}, {
  name: 'Sherbet', look: { ink: '#ffe3d3', surface: '#fff5ee', text: '#4a2437', accent: '#d6336c', radius: 16, size: 34, gap: 8, pageRadius: 16, barOpacity: 70, tabStyle: 'filled', font: 'Candara', fontSize: 14 },
  background: { pattern: 'tiles', strength: 55 }, motion: { style: 'bouncy', enter: 'pop', hover: 'tilt' }, layout: INK.layout, start: START,
}, {
  name: 'One line', look: { ink: '#1c1c1e', surface: '#1c1c1e', text: '#f2f2f2', accent: '#f2f2f2', size: 28, gap: 0, pageRadius: 0, tabWidth: 120, tabStyle: 'plain', barOpacity: 100 },
  background: { type: 'color' }, motion: { style: 'snappy', enter: 'fade' },
  layout: { top: row('back', 'reload', ['address', { width: 260 }], 'tabs', 'newtab', 'spacer', 'customize', 'window') },
  start: [{ type: 'search', x: 50, y: 45, o: {} }],
}].map(t => ({ ...t, start: t.start.map(w => w.type === 'links' ? { ...w, links: undefined } : w) }));

export const KEYS = {
  'Ctrl+T': 'newTab', 'Ctrl+W': 'closeTab', 'Ctrl+F4': 'closeTab', 'Ctrl+Shift+T': 'reopen', 'Ctrl+Tab': 'nextTab', 'Ctrl+Shift+Tab': 'prevTab',
  'Ctrl+L': 'address', 'F6': 'address', 'F5': 'reload', 'Ctrl+R': 'reload', 'Alt+Left': 'back', 'Alt+Right': 'forward', 'Alt+Home': 'home',
  'Ctrl+D': 'bookmark', 'Ctrl+B': 'bookmarks', 'Ctrl+H': 'history', 'Ctrl+J': 'downloads', 'Ctrl+E': 'customize', 'Ctrl+Comma': 'settings',
  'F11': 'full', 'Ctrl+M': 'mute', 'Ctrl+P': 'print', 'Ctrl+Plus': 'zoomIn', 'Ctrl+Minus': 'zoomOut', 'Ctrl+0': 'zoomReset',
  'Ctrl+1': 'tab1', 'Ctrl+2': 'tab2', 'Ctrl+3': 'tab3', 'Ctrl+4': 'tab4', 'Ctrl+5': 'tab5', 'Ctrl+6': 'tab6', 'Ctrl+7': 'tab7', 'Ctrl+8': 'tab8', 'Ctrl+9': 'lastTab',
};
export const ACTIONS = {
  newTab: 'New tab', closeTab: 'Close tab', reopen: 'Reopen closed tab', nextTab: 'Next tab', prevTab: 'Previous tab', address: 'Go to the address bar',
  reload: 'Reload', back: 'Back', forward: 'Forward', home: 'Start page', bookmark: 'Bookmark this page', bookmarks: 'Bookmarks', history: 'History',
  downloads: 'Downloads', customize: 'Customize', settings: 'Settings', full: 'Full screen', mute: 'Mute tab', print: 'Print', zoomIn: 'Zoom in', zoomOut: 'Zoom out', zoomReset: 'Normal zoom',
  duplicate: 'Duplicate tab', pin: 'Pin tab', tab1: 'Tab 1', tab2: 'Tab 2', tab3: 'Tab 3', tab4: 'Tab 4', tab5: 'Tab 5', tab6: 'Tab 6', tab7: 'Tab 7', tab8: 'Tab 8', lastTab: 'Last tab',
};

export const ENGINES = {
  DuckDuckGo: 'https://duckduckgo.com/?q=%s', Google: 'https://www.google.com/search?q=%s', Bing: 'https://www.bing.com/search?q=%s',
  Startpage: 'https://www.startpage.com/sp/search?query=%s', Ecosia: 'https://www.ecosia.org/search?q=%s',
};
const SETTINGS = {
  engine: text(ENGINES.DuckDuckGo, 500), adblock: bool(true), strictTracking: bool(false), sleepAfter: num(5, 0, 600), unloadAfter: num(30, 0, 1440),
  restore: bool(true), keepHistory: bool(true), closeWithLast: bool(false), downloadFolder: text('', 400), pageScheme: pick('auto', 'auto', 'light', 'dark'),
};

export function cleanSettings(s) {
  const links = { type: 'links', links: LINKS };
  const first = !s?.theme;
  const keys = {};
  for (const [k, a] of Object.entries(s?.keys && typeof s.keys === 'object' ? s.keys : KEYS)) if (Object.hasOwn(ACTIONS, a)) keys[k] = a;
  return {
    ...cleanGroup(SETTINGS, s), theme: cleanTheme(s?.theme || INK, first ? [links] : []), keys,
    cssOn: s?.cssOn !== false, adsAllowed: (Array.isArray(s?.adsAllowed) ? s.adsAllowed : []).filter(x => typeof x === 'string'),
    keep: cleanStart(s?.keep),
    mine: (Array.isArray(s?.mine) ? s.mine : []).slice(0, 40).map(t => cleanTheme(t)),
  };
}

// What goes into a shared file: never your notes, shortcuts or other personal text.
export function shareable(theme) {
  const t = copy(theme);
  t.start.forEach(w => { delete w.links; delete w.note; delete w.id; });
  for (const zone in t.layout) t.layout[zone].forEach(b => delete b.id);
  delete t.background.file; delete t.background.fileName;
  return { quillionTheme: 1, ...t };
}
