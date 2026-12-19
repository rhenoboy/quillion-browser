// The bars around the page: every button, the tabs and the address bar.
import { h, icon, send, nice, hostOf, siteIcon } from './util.js';
import { BLOCKS } from './model.js';
import { menu, at, openPop, closePops } from './pops.js';

let app, live = {};
export function initBars(theApp) {
  app = theApp;
  setInterval(tickClocks, 1000);
  setInterval(() => { if (live.memory && app.front) send('memory'); }, 10000);
}

const BUTTONS = ['back', 'forward', 'reload', 'home', 'newtab', 'star', 'bookmarks', 'history', 'downloads', 'shield', 'customize', 'settings', 'mute', 'full', 'print'];
const ACTION = { newtab: 'newTab', star: 'bookmark' };

export function timeText(o, date = new Date()) {
  return date.toLocaleTimeString('en-GB', { hour: o.h12 ? 'numeric' : '2-digit', minute: '2-digit', second: o.seconds ? '2-digit' : undefined, hour12: !!o.h12 });
}

export function styleItem(el, o) {
  if (o.color) { el.style.setProperty('--text', o.color); el.style.setProperty('--own', o.color); }
  if (o.bg) { el.style.setProperty('--own-bg', o.bg); el.classList.add('hasbg'); }
  if (o.scale) el.style.setProperty('--k', o.scale);
  if (o.radius >= 0) el.style.setProperty('--r', o.radius + 'px');
  if (o.width) { el.style.setProperty('--w', o.width + 'px'); el.classList.add('fixed'); }
}

const opener = url => ({
  onclick: e => send('open', { text: url, newTab: e.ctrlKey, behind: e.ctrlKey }),
  onauxclick: e => { if (e.button === 1) send('open', { text: url, newTab: true, behind: true }); },
});

function buildInner(block) {
  const { type, o } = block, [name, pic] = BLOCKS[type];
  if (BUTTONS.includes(type)) {
    const label = o.label || name;
    return h('button', { class: 'btn', title: label, 'aria-label': label, onclick: () => app.act(ACTION[type] || type) },
      icon(o.icon || pic), (o.showLabel || o.label) && h('span', {}, label),
      type === 'downloads' && h('i', { class: 'progress' }), type === 'shield' && h('b', { class: 'count' }));
  }
  switch (type) {
    case 'link': return h('button', { class: 'btn', title: o.url || 'Choose an address under Customize', ...(o.url ? opener(o.url) : { onclick: () => app.customize('Blocks', block.id) }) },
      o.icon ? icon(o.icon) : o.url ? siteIcon(app, o.url) : icon('link'), o.label && h('span', {}, o.label));
    case 'tabs': return h('div', { class: 'tabs', role: 'tablist', onwheel: e => { if (!e.currentTarget.closest('.side')) e.currentTarget.scrollLeft += e.deltaY; } });
    case 'address': return buildAddress();
    case 'window': return h('div', { class: 'winbtns' },
      h('button', { class: 'btn', title: 'Minimize', 'aria-label': 'Minimize', onclick: () => send('window', { do: 'min' }) }, icon('min')),
      h('button', { class: 'btn', title: 'Maximize', 'aria-label': 'Maximize', onclick: () => send('window', { do: 'max' }) }, icon('win')),
      h('button', { class: 'btn closewin', title: 'Close', 'aria-label': 'Close', onclick: () => send('window', { do: 'close' }) }, icon('close')));
    case 'markbar': return h('div', { class: 'markbar' });
    case 'title': return h('div', { class: 'plain title' });
    case 'clock': return h('div', { class: 'plain clock' }, timeText(o));
    case 'memory': return h('button', { class: 'btn memory', title: 'Memory used by the browser and all open websites', onclick: () => send('memory') }, icon('chip'), h('span', {}, '…'));
    case 'text': return h('div', { class: 'plain' }, o.label || 'Text');
    default: return h('div', { class: type });
  }
}

function build(block) {
  const el = h('div', { class: 'block b-' + block.type, 'data-id': block.id, oncontextmenu: e => blockMenu(e, block) }, buildInner(block));
  styleItem(el, block.o);
  el.block = block;
  (live[block.type] ||= []).push(el);
  return el;
}

function blockMenu(e, block) {
  e.preventDefault();
  if (document.body.classList.contains('build')) return;
  menu([
    { icon: 'shape', text: 'Change this: ' + BLOCKS[block.type][0].toLowerCase(), do: () => app.customize('Blocks', block.id) },
    { icon: 'gear', text: 'Customize everything', do: () => app.customize('Look') }, '-',
    { icon: 'plus', text: 'New tab', do: () => app.act('newTab') },
  ], at(e));
}

export function renderBars() {
  live = {};
  tabEls.clear();
  for (const zone of document.querySelectorAll('.zone')) {
    zone.replaceChildren(...app.theme.layout[zone.dataset.zone].map(build));
    zone.classList.toggle('empty', !zone.children.length);
  }
  updateTabs(true);
  updateMarks();
  updateDownloads();
  updateWindow();
  if (live.memory) send('memory');
}
const each = (type, f) => live[type]?.forEach(el => f(el, el.block.o));

function tickClocks() {
  if (document.hidden) return;
  each('clock', (el, o) => { const t = timeText(o); if (el.firstChild.textContent !== t) el.firstChild.textContent = t; });
}
export const showMemory = mb => each('memory', el => { el.querySelector('span').textContent = mb + ' MB'; });
export function updateWindow() {
  each('window', el => {
    const b = el.querySelectorAll('button')[1];
    b.replaceChildren(icon(app.win.max ? 'restore' : 'win'));
    b.title = app.win.max ? 'Restore' : 'Maximize';
  });
}

// ---------------------------------------------------------------- tabs
const tabEls = new Map();

function buildTab(id) {
  const el = h('div', { class: 'tab', role: 'tab', tabIndex: 0, 'data-tab': id },
    h('span', { class: 'ticon' }), h('span', { class: 'name' }),
    h('button', { class: 'tsound', 'aria-label': 'Mute tab', onclick: e => { e.stopPropagation(); send('mute', { id }); } }),
    h('button', { class: 'x', 'aria-label': 'Close tab', title: 'Close tab', onclick: e => { e.stopPropagation(); send('close', { id }); } }, icon('close')));
  el.addEventListener('keydown', e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) send('activate', { id }); });
  el.addEventListener('auxclick', e => { if (e.button === 1) send('close', { id }); });
  el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); tabMenu(id, at(e)); });
  el.addEventListener('pointerdown', e => dragTab(e, el, id));
  el.addEventListener('animationend', e => { if (e.target === el) el.classList.remove('in'); });
  return el;
}

function tabMenu(id, where) {
  const tab = app.tabs.find(t => t.id === id);
  if (!tab) return;
  menu([
    { icon: 'plus', text: 'New tab', do: () => app.act('newTab') },
    { icon: 'reload', text: 'Reload', do: () => { send('activate', { id }); send('reload'); } },
    { icon: 'tabs', text: 'Duplicate', do: () => send('duplicate', { id }) },
    { icon: 'pin', text: tab.pinned ? 'Unpin' : 'Pin', do: () => send('pin', { id }) },
    { icon: tab.muted ? 'sound' : 'mute', text: tab.muted ? 'Unmute' : 'Mute', do: () => send('mute', { id }) },
    id !== app.active && tab.url && { icon: 'moon', text: 'Free its memory', do: () => send('sleep', { id }) }, '-',
    { icon: 'close', text: 'Close', do: () => send('close', { id }) },
    { icon: 'close', text: 'Close other tabs', do: () => send('closeOthers', { id }) },
    { icon: 'undo', text: 'Reopen closed tab', do: () => send('reopen') },
  ], where);
}

let dragging = false;
function dragTab(e, el, id) {
  if (e.button !== 0 || e.target.closest('button') || document.body.classList.contains('build')) return;
  send('activate', { id });
  const list = el.parentElement, side = !!el.closest('.side');
  const size = t => side ? t.offsetHeight : t.offsetWidth, place = t => side ? t.offsetTop : t.offsetLeft;
  const start = side ? e.clientY : e.clientX, from = place(el), pinned = el.classList.contains('pinned');
  let moved = false;
  el.setPointerCapture(e.pointerId);
  const move = ev => {
    const by = (side ? ev.clientY : ev.clientX) - start;
    if (!moved && Math.abs(by) < 6) return;
    moved = dragging = true;
    el.classList.add('dragging');
    const middle = from + by + size(el) / 2;
    const others = [...list.querySelectorAll('.tab:not(.out)')].filter(t => t !== el && t.classList.contains('pinned') === pinned);
    const mine = [...list.children].indexOf(el);
    const near = others.sort((a, b) => Math.abs([...list.children].indexOf(a) - mine) - Math.abs([...list.children].indexOf(b) - mine));
    for (const other of near) {
      const half = place(other) + size(other) / 2;
      const before = el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING;
      // Move the other tab, not this one: a moved element loses the mouse.
      if (before && middle < half) el.after(other);
      else if (!before && middle > half) el.before(other);
    }
    el.style.transform = `translate${side ? 'Y' : 'X'}(${from + by - place(el)}px)`;
  };
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    el.removeEventListener('lostpointercapture', up);
    el.classList.remove('dragging');
    el.style.transform = '';
    dragging = false;
    if (moved) send('move', { id, to: [...list.querySelectorAll('.tab:not(.out)')].indexOf(el) });
    else updateTabs();
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}

export const tabTitle = t => t.title || nice(t.url) || 'New tab';

function updateTabList(holder, fresh) {
  const ids = new Set(app.tabs.map(t => t.id));
  for (const [id, el] of tabEls) if (!ids.has(id)) {
    tabEls.delete(id);
    el.classList.add('out');
    if (app.motionMs) setTimeout(() => el.remove(), app.motionMs); else el.remove();
  }
  let previous = null;
  for (const tab of app.tabs) {
    let el = tabEls.get(tab.id);
    if (!el) { el = buildTab(tab.id); tabEls.set(tab.id, el); if (!fresh && app.motionMs) el.classList.add('in'); }
    const name = tabTitle(tab);
    for (const [c, on] of Object.entries({ active: tab.id === app.active, pinned: tab.pinned, loading: tab.loading, asleep: tab.asleep, sounding: tab.sound || tab.muted })) el.classList.toggle(c, !!on);
    el.setAttribute('aria-selected', tab.id === app.active);
    const text = el.querySelector('.name');
    if (text.textContent !== name) { text.textContent = name; el.title = name; }
    const look = tab.icon.length + '|' + tab.icon.slice(-40) + hostOf(tab.url);
    if (el.dataset.look !== look) { el.dataset.look = look; el.querySelector('.ticon').replaceChildren(tab.url ? siteIcon(app, tab.url, tab.icon) : icon('home')); }
    if (el.dataset.muted !== String(tab.muted)) { el.dataset.muted = tab.muted; el.querySelector('.tsound').replaceChildren(icon(tab.muted ? 'mute' : 'sound')); }
    let spot = previous ? previous.nextElementSibling : holder.firstElementChild;
    while (spot?.classList.contains('out')) spot = spot.nextElementSibling;
    if (spot !== el) holder.insertBefore(el, spot || null);
    previous = el;
  }
  if (holder.dataset.active !== String(app.active)) {
    holder.dataset.active = app.active;
    tabEls.get(app.active)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

export function updateTabs(fresh) {
  const holder = live.tabs?.[0]?.firstChild, tab = app.tab;
  if (holder && !dragging) updateTabList(holder, fresh);
  const enable = (type, on) => each(type, el => { el.firstChild.disabled = !on; });
  enable('back', tab?.back); enable('forward', tab?.forward); enable('reload', tab?.url); enable('print', tab?.url); enable('mute', tab?.url); enable('star', tab?.url);
  each('reload', (el, o) => {
    const b = el.firstChild, want = tab?.loading ? 'stop' : o.icon || 'reload';
    if (b.dataset.pic === want) return;
    b.dataset.pic = want;
    b.querySelector('svg').replaceWith(icon(want));
    b.title = tab?.loading ? 'Stop' : o.label || 'Reload';
  });
  each('title', el => { el.firstChild.textContent = tab ? tabTitle(tab) : ''; });
  each('mute', el => el.firstChild.classList.toggle('on', !!tab?.muted));
  each('star', el => {
    const on = !!tab?.url && app.marks.some(m => m.url === tab.url);
    el.firstChild.classList.toggle('on', on);
    el.querySelector('svg').classList.toggle('filled', on);
  });
  each('shield', el => {
    const off = !app.s.adblock || app.s.adsAllowed.includes(hostOf(tab?.url)), n = tab?.blocked || 0;
    el.firstChild.classList.toggle('dimmed', off);
    el.querySelector('.count').textContent = n && !off ? (n > 99 ? '99+' : n) : '';
    el.firstChild.title = off ? 'Ad blocking is off here' : `Ad blocking: ${n} blocked on this page`;
  });
  updateAddress();
}

export function shieldMenu() {
  const r = live.shield?.[0]?.getBoundingClientRect() || { left: innerWidth / 2 - 100, bottom: 60, top: 60 };
  const host = hostOf(app.tab?.url), allowed = app.s.adsAllowed.includes(host);
  const change = f => () => { f(); app.save(true); updateTabs(); send('reload'); };
  menu([
    { icon: 'shield', text: app.s.adblock ? 'Turn off everywhere' : 'Turn on everywhere', do: change(() => { app.s.adblock = !app.s.adblock; }) },
    host && app.s.adblock && { icon: allowed ? 'shield' : 'heart', text: allowed ? `Block ads on ${host}` : `Allow ads on ${host}`,
      do: change(() => { app.s.adsAllowed = allowed ? app.s.adsAllowed.filter(x => x !== host) : [...app.s.adsAllowed, host]; }) },
  ], { left: r.left, top: r.top, bottom: r.bottom });
}

// ---------------------------------------------------------------- address bar
let typing = false, picked = -1, choices = [];

function buildAddress() {
  const input = h('input', { type: 'text', spellcheck: false, 'aria-label': 'Address and search', placeholder: 'Search or type an address', autocomplete: 'off' });
  const el = h('div', { class: 'address' }, h('span', { class: 'safe' }), input);
  wireInput(input, el, () => input.blur());
  input.addEventListener('focus', () => { typing = true; send('typing', { on: true }); input.value = app.tab?.url || ''; setTimeout(() => input.select()); });
  input.addEventListener('blur', () => { typing = false; send('typing', { on: false }); updateAddress(); });
  return el;
}

// Shared by the address bar and the search box of the start page.
export function wireInput(input, box, done) {
  const go = (text, newTab) => { closePops('suggest'); done(); if (text.trim()) send('open', { text, newTab: !!newTab }); };
  input.addEventListener('input', () => {
    picked = -1;
    if (!input.value.trim()) { closePops('suggest'); return; }
    app.suggesting = { input, box, go };
    send('suggest', { text: input.value });
  });
  input.addEventListener('keydown', e => {
    const open = !!document.querySelector('.suggest');
    if (e.key === 'Enter') { e.preventDefault(); go(open && picked >= 0 ? choices[picked].url : input.value, e.altKey); }
    else if (e.key === 'Escape') { e.stopPropagation(); if (!closePops('suggest')) { done(); send('focusPage'); } }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open) {
      e.preventDefault();
      const all = choices.length + 1;
      picked = (picked + 1 + (e.key === 'ArrowDown' ? 1 : all - 1)) % all - 1;
      document.querySelectorAll('.suggest .choice').forEach((el, i) => el.classList.toggle('picked', i === picked + 1));
    }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) closePops('suggest'); }, 120));
}

export function showSuggestions(message) {
  const to = app.suggesting;
  if (!to || to.input.value !== message.text || document.activeElement !== to.input) return;
  const words = message.text.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = x => words.every(w => (x.title + ' ' + x.url).toLowerCase().includes(w));
  const marks = app.marks.filter(fits).slice(0, 3);
  const open = app.tabs.filter(t => t.id !== app.active && t.url && fits(t)).slice(0, 2);
  choices = [...marks, ...message.items.filter(v => !marks.some(m => m.url === v.url))].slice(0, 7);
  picked = -1;
  const press = f => ({ onpointerdown: e => { e.preventDefault(); f(e); } });
  const el = h('div', { class: 'suggest' },
    h('button', { class: 'item choice picked', ...press(() => to.go(message.text)) }, icon('search'), h('span', {}, message.text)),
    choices.map(c => h('button', { class: 'item choice', ...press(e => to.go(c.url, e.ctrlKey)) }, siteIcon(app, c.url), h('span', {}, c.title || nice(c.url)), h('small', {}, nice(c.url)))),
    open.map(t => h('button', { class: 'item', ...press(() => { closePops('suggest'); to.input.blur(); send('activate', { id: t.id }); }) }, icon('tabs'), h('span', {}, 'Go to open tab: ' + tabTitle(t)))));
  const r = to.box.getBoundingClientRect();
  openPop(el, { left: r.left, top: r.top, bottom: r.bottom, width: Math.max(r.width, Math.min(420, innerWidth - 20)) }, 'suggest');
}

export function updateAddress() {
  const url = app.tab?.url || '';
  each('address', el => {
    const input = el.querySelector('input'), safe = el.querySelector('.safe');
    if (!typing) { const v = /^https:/.test(url) ? nice(url) : url; if (input.value !== v) input.value = v; }
    const kind = !url ? 'search' : url.startsWith('https:') ? 'lock' : url.startsWith('http:') ? 'unsafe' : 'book';
    if (safe.dataset.kind !== kind) {
      safe.dataset.kind = kind;
      safe.replaceChildren(kind === 'unsafe' ? 'Not secure' : icon(kind));
      safe.title = { lock: 'The connection is encrypted', unsafe: 'Others on the network can read what you send here' }[kind] || '';
    }
    el.firstChild.classList.toggle('loading', !!app.tab?.loading);
  });
}

export function focusAddress() {
  const input = live.address?.[0]?.querySelector('input') || document.querySelector('#start:not([hidden]) input');
  if (!input) return;
  send('focusShell');
  input.focus();
  input.select();
}

// ---------------------------------------------------------------- bookmarks row, downloads
export function updateMarks() {
  each('markbar', el => el.firstChild.replaceChildren(
    ...app.marks.map(m => h('button', { class: 'btn', title: m.title + '\n' + m.url, ...opener(m.url) }, siteIcon(app, m.url), h('span', {}, m.title))),
    ...(app.marks.length ? [] : [h('span', { class: 'plain muted' }, 'Bookmarks appear here')])));
}

export function updateDownloads() {
  const busy = app.downloads.filter(d => d.state === 'running');
  const total = busy.reduce((n, d) => n + d.total, 0), got = busy.reduce((n, d) => n + d.received, 0);
  each('downloads', el => {
    el.firstChild.classList.toggle('busy', busy.length > 0);
    el.querySelector('.progress').style.width = busy.length ? (total ? Math.round(got / total * 100) : 100) + '%' : '0';
  });
}
