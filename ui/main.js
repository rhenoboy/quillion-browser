// Keeps the state, talks to the host and connects all other parts.
import { send, copy } from './util.js';
import { cleanSettings, cleanTheme, THEMES, KEYS } from './model.js';
import { setBackground, setMoving } from './background.js';
import { initBars, renderBars, updateTabs, updateDownloads, updateWindow, updateMarks, showSuggestions, showMemory, shieldMenu, focusAddress } from './bars.js';
import { initStart, renderStart, setTop } from './start.js';
import { initPanels, openPanel, refreshPanel, toggleBookmark, setHistory } from './panels.js';
import { initCustomize, setSection, currentSection } from './customize.js';
import { holes, onPops, toast } from './pops.js';

const page = document.getElementById('page'), start = document.getElementById('start'), root = document.documentElement, cssBox = document.getElementById('custom');
const undo = [];

const app = {
  s: cleanSettings(null), tabs: [], active: 0, marks: [], downloads: [], icons: {}, win: {}, info: {}, front: true, panel: '', selected: '', motionMs: 0, toast,
  get theme() { return this.s.theme; },
  get tab() { return this.tabs.find(t => t.id === this.active); },

  save(now) {
    clearTimeout(this.saving);
    const go = () => send('settings', { data: this.s });
    if (now) go(); else this.saving = setTimeout(go, 400);
  },
  sendKeys() { send('keys', { map: this.s.keys }); },

  // --- changing the theme ---
  remember() {
    const now = JSON.stringify(this.theme);
    if (undo.at(-1) === now) return;
    undo.push(now);
    if (undo.length > 60) undo.shift();
  },
  canUndo() { return undo.length > 0; },
  undo() {
    let old;
    do old = undo.pop(); while (old && old === JSON.stringify(this.theme));
    if (!old) return this.refresh();
    this.s.theme = JSON.parse(old);
    this.changed('all');
  },
  keepPersonal() {
    const own = this.theme.start.filter(w => (w.type === 'links' && w.links.length) || (w.type === 'note' && w.note));
    if (own.length) this.s.keep = [...own, ...this.s.keep.filter(k => !this.theme.start.some(w => w.type === k.type))];
  },
  useTheme(t) {
    this.remember();
    this.keepPersonal();
    t = copy(t);
    if (Array.isArray(t.start)) t.start.forEach(w => { if (w) { delete w.links; delete w.note; } }); // your own texts come from you, never from a theme
    this.s.theme = cleanTheme(t, copy(this.s.keep));
    this.selected = '';
    this.changed('all');
  },
  changed(what) {
    applyLook();
    if (['look', 'background', 'all'].includes(what)) setBackground(this.theme.background, this.theme.look);
    if (['layout', 'blocks', 'all'].includes(what)) { renderBars(); markSelected(); }
    if (['start', 'all'].includes(what)) renderStart(what === 'all');
    if (['layout', 'all'].includes(what)) this.refresh();
    this.save();
    moving();
    layoutSoon();
  },
  select(id) { this.selected = id; markSelected(); this.refresh(); },
  refresh() { refreshPanel('customize'); },
  demo() { renderStart(true); openPanel('customize'); renderBars(); document.body.classList.remove('demo'); void page.offsetWidth; document.body.classList.add('demo'); setTimeout(() => document.body.classList.remove('demo'), 1500); },

  // --- panels ---
  openPanel(name) { openPanel(this.panel === name ? '' : name); modes(); },
  closePanel() { openPanel(''); this.selected = ''; modes(); markSelected(); },
  customize(section, id) {
    if (section) setSection(section);
    this.selected = id || '';
    if (this.panel === 'customize') this.refresh(); else openPanel('customize');
    modes();
    markSelected();
  },

  act(name) {
    const at = this.tabs.findIndex(t => t.id === this.active), n = this.tabs.length;
    const go = i => n && send('activate', { id: this.tabs[(i + n) % n].id });
    if (/^tab\d$/.test(name)) { const i = +name[3] - 1; if (i < n) go(i); return; }
    switch (name) {
      case 'newTab': send('new'); focusSoon(); break;
      case 'closeTab': send('close'); break;
      case 'nextTab': go(at + 1); break;
      case 'prevTab': go(at - 1); break;
      case 'lastTab': go(n - 1); break;
      case 'address': focusAddress(); break;
      case 'reload': send(this.tab?.loading ? 'stop' : 'reload'); break;
      case 'bookmark': toggleBookmark(); break;
      case 'bookmarks': case 'history': case 'downloads': case 'settings': this.openPanel(name); break;
      case 'customize': if (this.panel === 'customize') this.closePanel(); else this.customize(currentSection()); break;
      case 'shield': shieldMenu(); break;
      case 'full': send('window', { do: 'full' }); break;
      case 'zoomIn': send('zoom', { by: 0.1 }); break;
      case 'zoomOut': send('zoom', { by: -0.1 }); break;
      case 'zoomReset': send('zoom', { by: 0 }); break;
      case 'resetLook':
        this.remember(); this.keepPersonal();
        this.s.theme = cleanTheme(THEMES[0], copy(this.s.keep));
        this.s.cssOn = true;
        this.changed('all');
        toast('The standard look is back.', { text: 'Undo', do: () => this.undo() });
        break;
      default: send(name); // back, forward, home, reopen, duplicate, pin, mute, print
    }
  },
};

let wantFocus = false;
function focusSoon() { wantFocus = true; }

// ---------------------------------------------------------------- look
const TIMES = { auto: 200, off: 0, soft: 200, snappy: 90, bouncy: 380, glide: 480 };
const EASES = { auto: 'cubic-bezier(.2,.7,.3,1)', off: 'linear', soft: 'cubic-bezier(.2,.7,.3,1)', snappy: 'ease-out', bouncy: 'cubic-bezier(.34,1.56,.64,1)', glide: 'cubic-bezier(.16,1,.3,1)' };

const calmWindows = matchMedia('(prefers-reduced-motion: reduce)');

function light(hex) {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function applyLook() {
  const { look: l, motion: m, css } = app.theme, set = (k, v) => root.style.setProperty(k, v);
  for (const k of ['ink', 'surface', 'text', 'accent']) set('--' + k, l[k]);
  set('--on-accent', light(l.accent) > 0.35 ? '#0b0d10' : '#ffffff');
  set('--font', `"${l.font}", "Segoe UI", sans-serif`);
  set('--bar-opacity', l.barOpacity + '%');
  set('--stroke', l.iconWeight);
  for (const [k, v] of Object.entries({ 'font-size': l.fontSize, radius: l.radius, size: l.size, space: l.space, blur: l.blur, gap: l.gap, 'page-radius': l.pageRadius, 'side-width': l.sideWidth, 'tab-width': l.tabWidth })) set('--' + k, v + 'px');
  const calm = m.style === 'auto' && calmWindows.matches;
  app.motionMs = calm ? 0 : Math.round(TIMES[m.style] / m.speed);
  set('--t', app.motionMs + 'ms');
  set('--ease', EASES[m.style]);
  Object.assign(root.dataset, { tabs: l.tabStyle, lines: l.lines, enter: m.enter, hover: app.motionMs ? m.hover : 'none', panel: l.panelSide, motion: app.motionMs ? 'on' : 'off', scheme: light(l.surface) > 0.35 ? 'light' : 'dark', blur: l.blur > 0 });
  const wanted = app.s.cssOn ? css : '';
  if (cssBox.textContent !== wanted) cssBox.textContent = wanted;
}

function markSelected() {
  document.querySelectorAll('.zone .block, .widget').forEach(el => el.classList.toggle('selected', !!app.selected && el.dataset.id === app.selected));
}

// Building needs to see the start page, also when a website is open.
const showStart = () => !app.tab?.url || (app.panel === 'customize' && ['Start page', 'Background', 'Motion', 'Themes'].includes(currentSection()));
function modes() {
  const custom = app.panel === 'customize';
  document.body.classList.toggle('build', custom && currentSection() === 'Blocks');
  document.body.classList.toggle('build-start', custom && currentSection() === 'Start page');
  const shown = showStart();
  if (start.hidden === shown) { start.hidden = !shown; if (shown) { renderStart(true); send('top'); } }
  moving();
  layoutSoon();
}
function moving() {
  const b = app.theme.background;
  setMoving(app.motionMs > 0 && app.front && !app.win.min && !document.hidden && b.type !== 'color' && (showStart() || b.behind));
}
document.addEventListener('visibilitychange', moving);

// ---------------------------------------------------------------- where the website goes
let planned = false;
function layoutSoon() {
  if (planned) return;
  planned = true;
  const run = () => { if (planned) { planned = false; sendLayout(); } };
  requestAnimationFrame(run);
  setTimeout(run, 60); // animation frames stop while the window is hidden
}
function sendLayout() {
  if (app.win.full) { send('layout', { x: 0, y: 0, w: innerWidth, h: innerHeight, r: 0, holes: holes(), color: app.theme.look.ink, scale: devicePixelRatio }); return; }
  const r = page.getBoundingClientRect(), hide = showStart();
  send('layout', { x: r.x, y: r.y, w: hide ? 0 : r.width, h: hide ? 0 : r.height, r: app.theme.look.pageRadius, holes: holes(), color: app.theme.look.ink, scale: devicePixelRatio });
}
new ResizeObserver(layoutSoon).observe(page);
addEventListener('resize', layoutSoon);
onPops(sendLayout);

// ---------------------------------------------------------------- host
const on = {
  init(m) {
    app.s = cleanSettings(m.settings);
    app.marks = (m.bookmarks || []).filter(b => b && typeof b.url === 'string' && typeof b.title === 'string');
    app.icons = m.icons || {};
    app.info = { version: m.version, engine: m.engine, folder: m.folder };
    app.sendKeys();
    applyLook();
    setBackground(app.theme.background, app.theme.look);
    renderBars();
    renderStart(true);
    const used = [app.theme, ...app.s.mine].map(t => t.background.file).filter(Boolean);
    send('cleanMedia', { keep: used });
    send('top');
    layoutSoon();
    document.body.classList.add('ready');
    if (!m.settings?.theme) {
      app.save();
      if (calmWindows.matches) toast('Animations are off, just like in Windows.', { text: 'Turn on', do: () => { app.theme.motion.style = 'soft'; app.changed('all'); } });
    }
  },
  tabs(m) {
    const before = app.active, url = app.tab?.url;
    app.tabs = m.tabs; app.active = m.active;
    updateTabs();
    if (before !== app.active || url !== app.tab?.url) {
      modes();
      if (wantFocus && !app.tab?.url) { wantFocus = false; setTimeout(focusAddress, 30); }
    }
  },
  downloads(m) { app.downloads = m.items; updateDownloads(); refreshPanel('downloads'); },
  downloadStarted() { toast('Download started', { text: 'Show', do: () => { if (app.panel !== 'downloads') app.openPanel('downloads'); } }); },
  window(m) { app.win = m; document.body.classList.toggle('full', m.full); updateWindow(); moving(); layoutSoon(); },
  front(m) { app.front = m.on; moving(); },
  icon(m) { app.icons[m.host] = m.icon; updateMarks(); if (!start.hidden) renderStart(); },
  history: setHistory,
  suggest: showSuggestions,
  top(m) { setTop(m.items); },
  memory(m) { showMemory(m.mb); },
  action(m) { app.act(m.name); },
  toast(m) { toast(m.text); },
  popup(m) { toast('A pop-up window was blocked.', m.url ? { text: 'Open it', do: () => send('new', { url: m.url }) } : undefined); },
  relayout() { layoutSoon(); },
  folder(m) { app.s.downloadFolder = m.path; app.save(); refreshPanel('settings'); },
  media(m) { app.remember(); Object.assign(app.theme.background, { type: 'media', file: m.file, fileName: m.name }); app.changed('background'); app.refresh(); },
  theme(m) {
    const t = m.theme;
    if (!t || t.quillionTheme !== 1) { toast('This is not a working Quillion theme.'); return; }
    t.background = { ...t.background, file: m.file };
    app.useTheme(t);
    app.s.mine = [...app.s.mine.filter(x => x.name !== app.theme.name), cleanTheme(copy(app.theme))];
    app.s.mine.at(-1).start.forEach(w => { delete w.links; delete w.note; });
    app.save();
    app.refresh();
    toast('Theme opened.', { text: 'Undo', do: () => app.undo() });
  },
};

// A drop of a file on our own window must not open it here.
for (const type of ['dragover', 'drop']) addEventListener(type, e => e.preventDefault());
document.getElementById('grip').addEventListener('pointerdown', () => send('window', { do: 'resizeTop' }));
addEventListener('keydown', e => {
  if (e.ctrlKey && !e.shiftKey && e.key === 'z' && app.panel === 'customize' && !e.target.closest('input[type=text],textarea')) { e.preventDefault(); app.undo(); }
});

initBars(app); initStart(app); initPanels(app); initCustomize(app);
window.chrome?.webview?.addEventListener('message', e => on[e.data.m]?.(e.data));
send('ready');
