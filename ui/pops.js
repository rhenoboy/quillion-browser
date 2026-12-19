// Menus, suggestions and short messages that float above a website.
import { h, icon, clamp } from './util.js';
const root = document.getElementById('pops');
let changed = () => {};
export const onPops = f => { changed = f; };

export function openPop(el, anchor, kind = 'menu') {
  closePops(kind);
  el.classList.add('pop');
  el.dataset.kind = kind;
  root.append(el);
  if (anchor.width) el.style.width = anchor.width + 'px';
  const w = el.offsetWidth, height = el.offsetHeight;
  let top = anchor.bottom + 4;
  if (top + height > innerHeight - 6) top = anchor.top - height - 4 > 6 ? anchor.top - height - 4 : innerHeight - height - 6;
  el.style.left = clamp(anchor.left, 6, Math.max(6, innerWidth - w - 6)) + 'px';
  el.style.top = Math.max(6, top) + 'px';
  changed();
  return el;
}

export function closePops(kind) {
  let any = false;
  for (const el of [...root.children])
    if (kind ? el.dataset.kind === kind : el.dataset.kind !== 'toast') { el.remove(); any = true; }
  if (any) changed();
  return any;
}

// Where the website must make room. Offsets ignore the opening animation.
export const holes = () => [...root.children].map(el => (
  { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 }));

export function menu(items, anchor) {
  const el = h('div', { role: 'menu' }, items.filter(Boolean).map(item => item === '-' ? h('hr') :
    h('button', { class: 'item', role: 'menuitem', onclick: () => { closePops(); item.do(); } },
      icon(item.icon || 'dot'), h('span', {}, item.text), item.key && h('kbd', {}, item.key))));
  openPop(el, anchor);
  el.querySelector('button')?.focus();
  el.addEventListener('keydown', e => {
    const all = [...el.querySelectorAll('button')], at = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus(); }
  });
}
export const at = e => ({ left: e.clientX, top: e.clientY, bottom: e.clientY });

let timer;
export function toast(text, action) {
  closePops('toast');
  const el = h('div', { class: 'toast pop', role: 'status', 'data-kind': 'toast' }, h('span', {}, text),
    action && h('button', { class: 'textbtn', onclick: () => { closePops('toast'); action.do(); } }, action.text));
  root.append(el);
  const page = document.getElementById('page').getBoundingClientRect();
  el.style.left = Math.max(6, page.left + (page.width - el.offsetWidth) / 2) + 'px';
  el.style.top = Math.max(6, page.bottom - el.offsetHeight - 18) + 'px';
  changed();
  clearTimeout(timer);
  timer = setTimeout(() => closePops('toast'), action ? 8000 : 3000);
}

addEventListener('pointerdown', e => { if (!e.target.closest?.('.pop')) closePops(); }, true);
addEventListener('blur', () => closePops());
addEventListener('keydown', e => { if (e.key === 'Escape') closePops(); });
