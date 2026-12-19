// The start page: free-floating widgets.
import { h, icon, send, siteIcon, nice, clamp, uid } from './util.js';
import { styleItem, timeText, wireInput } from './bars.js';

let app, top = [];
const root = document.getElementById('start');
export function initStart(theApp) { app = theApp; setInterval(tick, 1000); }
export function setTop(items) { top = items; if (app.theme.start.some(w => w.type === 'top')) renderStart(); }

const tile = (url, title, names) => h('button', { class: 'tile', title: url,
  onclick: e => send('open', { text: url, newTab: e.ctrlKey, behind: e.ctrlKey }),
  onauxclick: e => { if (e.button === 1) send('open', { text: url, newTab: true, behind: true }); } },
  h('span', { class: 'tileicon' }, siteIcon(app, url)), names && h('span', { class: 'tilename' }, title || nice(url)));

const dateText = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

function build(w) {
  const o = w.o, names = o.names !== false, count = o.count || 6;
  const hint = text => h('span', { class: 'muted' }, text);
  switch (w.type) {
    case 'clock': return h('div', { class: 'wclock' }, timeText(o));
    case 'date': return h('div', { class: 'wdate' }, dateText());
    case 'text': return h('div', { class: 'wtext' }, o.label || 'Your text');
    case 'search': {
      const input = h('input', { type: 'text', placeholder: o.label || 'Search or type an address', spellcheck: false, 'aria-label': 'Search', autocomplete: 'off' });
      const el = h('div', { class: 'wsearch' }, icon('search'), input);
      wireInput(input, el, () => { input.value = ''; });
      return el;
    }
    case 'links': return h('div', { class: 'tiles' }, (w.links || []).map(l => tile(l.url, l.title, names)),
      h('button', { class: 'tile add', title: 'Add a shortcut', onclick: () => app.customize('Start page', w.id) },
        h('span', { class: 'tileicon' }, icon('plus')), names && h('span', { class: 'tilename' }, 'Add')));
    case 'top': return h('div', { class: 'tiles' }, top.slice(0, count).map(v => tile(v.url, v.title, names)), !top.length && hint('Websites you visit often appear here'));
    case 'marks': return h('div', { class: 'tiles' }, app.marks.slice(0, count).map(m => tile(m.url, m.title, names)), !app.marks.length && hint('Your bookmarks appear here'));
    case 'note': return h('textarea', { class: 'wnote', value: w.note || '', placeholder: o.label || 'Write something down', spellcheck: false, oninput: e => { w.note = e.target.value; app.save(); } });
  }
}

export function renderStart(enter) {
  const typing = document.activeElement?.closest?.('#start input, #start textarea');
  if (typing && !enter && !document.body.classList.contains('build-start')) return; // never redraw under someone's typing
  root.replaceChildren(...app.theme.start.map((w, i) => {
    const el = h('div', { class: 'widget w-' + w.type + (enter ? ' enter' : ''), 'data-id': w.id, style: { left: w.x + '%', top: w.y + '%', '--i': i } }, build(w));
    styleItem(el, w.o);
    if (w.o.font) el.style.fontFamily = `"${w.o.font.replace(/[;{}"'\\<>()]/g, '')}", sans-serif`;
    if (w.o.weight) el.style.setProperty('--weight', w.o.weight);
    if (w.o.bg || w.o.bgOpacity) { el.classList.add('boxed'); el.style.setProperty('--bgo', (w.o.bgOpacity ?? 100) + '%'); }
    el.classList.toggle('selected', app.selected === w.id);
    el.addEventListener('pointerdown', e => dragWidget(e, w), true);
    el.addEventListener('contextmenu', e => { if (e.target.closest('input,textarea')) return; e.preventDefault(); app.customize('Start page', w.id); });
    return el;
  }));
}

function tick() {
  if (document.hidden || root.hidden) return;
  for (const w of app.theme.start) {
    if (w.type !== 'clock' && w.type !== 'date') continue;
    const el = root.querySelector(`[data-id="${w.id}"]`)?.firstChild, text = w.type === 'clock' ? timeText(w.o) : dateText();
    if (el && el.textContent !== text) el.textContent = text;
  }
}

function dragWidget(e, w) {
  if (!document.body.classList.contains('build-start') || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  app.select(w.id);
  const el = root.querySelector(`[data-id="${w.id}"]`);
  const box = root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
  let moved = false;
  const move = ev => {
    if (!moved) { moved = true; app.remember(); }
    const snap = n => ev.altKey ? n : Math.abs(n - 50) < 1.5 ? 50 : Math.round(n);
    w.x = clamp(snap(ox + (ev.clientX - sx) / box.width * 100), 0, 100);
    w.y = clamp(snap(oy + (ev.clientY - sy) / box.height * 100), 0, 100);
    el.style.left = w.x + '%';
    el.style.top = w.y + '%';
    root.classList.toggle('mid', w.x === 50);
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    root.classList.remove('mid');
    if (moved) app.save();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
}

export function addWidget(type) {
  app.remember();
  // Put it where the most room is.
  const room = y => Math.min(100, ...app.theme.start.map(w => Math.abs(w.y - y)));
  const y = Array.from({ length: 20 }, (_, i) => 10 + i * 4).reduce((best, at) => room(at) > room(best) ? at : best);
  const w = { id: uid(), type, x: 50, y, o: {} };
  if (type === 'links') w.links = [];
  if (type === 'note') w.note = '';
  app.theme.start.push(w);
  app.changed('start');
  app.select(w.id);
}
