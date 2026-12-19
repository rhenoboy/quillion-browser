// The Customize panel: moving blocks, looks, background, motion, start page, themes and your own CSS.
import { h, icon, send, uid, copy, ICONS, hostOf, clamp } from './util.js';
import { LOOK, BACKGROUND, MOTION, BLOCK, WIDGET, BLOCKS, WIDGETS, ZONES, THEMES, cleanTheme, shareable } from './model.js';
import { addWidget } from './start.js';

let app, body, section = 'Blocks';
export function initCustomize(theApp) { app = theApp; addEventListener('pointerdown', startBlockDrag, true); }
const SECTIONS = ['Blocks', 'Look', 'Background', 'Motion', 'Start page', 'Themes', 'CSS'];
export const currentSection = () => section;

export function setSection(name) { section = name; }

export function renderCustomize(into) {
  body = into;
  const draw = { Blocks: blocks, Look: look, Background: background, Motion: motion, 'Start page': startPage, Themes: themes, CSS: css }[section];
  body.replaceChildren(
    h('nav', { class: 'sections' }, SECTIONS.map(s => h('button', { class: s === section ? 'on' : '', 'aria-current': s === section, onclick: () => app.customize(s) }, s))),
    h('div', { class: 'sectionbody' }, draw()),
    h('footer', {}, h('button', { class: 'plainbtn', disabled: !app.canUndo(), onclick: () => app.undo() }, icon('undo'), 'Undo'), h('button', { class: 'primary', onclick: () => app.closePanel() }, 'Done')));
}

// ---------------------------------------------------------------- controls
const words = key => key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()).replace(/ ([A-Z])/g, (m, c) => ' ' + c.toLowerCase());

function control(rule, title, value, change, extra = {}) {
  let remembered = false;
  const first = () => { if (!remembered) { remembered = true; app.remember(); } };
  const done = () => { remembered = false; refreshUndo(); };
  if (rule.kind === 'num') {
    const auto = extra.auto !== undefined && value === extra.auto;
    const shown = h('output', {}, auto ? 'Auto' : +value.toFixed(2) + (extra.unit || ''));
    return h('label', { class: 'range' }, h('span', {}, title, shown), h('input', { type: 'range', min: rule.min, max: rule.max, step: rule.step, value,
      oninput: e => { first(); const v = +e.target.value; shown.textContent = extra.auto === v ? 'Auto' : +v.toFixed(2) + (extra.unit || ''); change(v); }, onchange: done }));
  }
  if (rule.kind === 'color') return h('div', { class: 'line' }, h('label', { class: 'colorpick' }, h('input', { type: 'color', value: value || extra.inherit || '#888888', oninput: e => { first(); change(e.target.value); }, onchange: done }), title),
    rule.d === '' && value && h('button', { class: 'textbtn', onclick: () => { app.remember(); change(''); app.refresh(); } }, 'Reset'));
  if (rule.kind === 'bool') return h('label', { class: 'check' }, h('input', { type: 'checkbox', class: 'switch', checked: value, onchange: e => { app.remember(); change(e.target.checked); refreshUndo(); } }), h('span', {}, title, extra.note && h('small', {}, extra.note)));
  if (rule.kind === 'pick') return h('label', { class: 'line' }, title, h('select', { onchange: e => { app.remember(); change(e.target.value); app.refresh(); } }, rule.options.map(o => h('option', { value: o, selected: o === value }, extra.names?.[o] || words(o)))));
  return h('label', { class: 'field' }, title, h('input', { type: 'text', value, maxLength: rule.max, placeholder: extra.hint || '', list: extra.list, spellcheck: false, onfocus: () => { remembered = false; }, oninput: e => { first(); change(e.target.value); }, onchange: done }));
}
const refreshUndo = () => { const b = body?.querySelector('footer button'); if (b) b.disabled = !app.canUndo(); };

const FONTS = ['Segoe UI Variable Text', 'Segoe UI', 'Bahnschrift', 'Candara', 'Calibri', 'Trebuchet MS', 'Verdana', 'Georgia', 'Cambria', 'Constantia', 'Cascadia Mono', 'Consolas', 'Ink Free', 'Comic Sans MS'];
function fontControl(title, value, change) {
  const set = v => { app.remember(); change(v); app.refresh(); };
  return [h('label', { class: 'line' }, title, h('select', { onchange: e => set(e.target.value) }, [...new Set([...(title === 'Font' ? [] : ['']), value, ...FONTS])].map(f => h('option', { value: f, selected: f === value, style: { 'font-family': f } }, f || 'Same as the rest')))),
    h('label', { class: 'field' }, 'Or type the name of any font on this PC', h('input', { type: 'text', value, spellcheck: false, maxLength: 60, onchange: e => set(e.target.value.replace(/[;{}"'\\<>()]/g, '').trim() || value) }))];
}

// ---------------------------------------------------------------- blocks
const findBlock = id => { for (const zone in ZONES) { const at = app.theme.layout[zone].findIndex(b => b.id === id); if (at >= 0) return { zone, at, block: app.theme.layout[zone][at] }; } };

function blocks() {
  const found = findBlock(app.selected);
  const used = new Set(Object.values(app.theme.layout).flat().map(b => b.type));
  const spare = Object.entries(BLOCKS).filter(([type, [, , many]]) => many || !used.has(type));
  return [
    h('p', { class: 'note' }, 'Drag any block to another place, also to the sides or the bottom. Click one to change it.'),
    found && inspector(found),
    h('h3', {}, 'Add a block'),
    h('div', { class: 'tray' }, spare.map(([type, [name, pic]]) => h('button', { class: 'trayitem', 'data-new': type, title: 'Drag it to a bar, or click to add it', onclick: () => addBlock(type) }, icon(pic), name))),
    h('p', { class: 'note' }, 'Drop a block here to take it away.'),
  ];
}

function addBlock(type) {
  app.remember();
  const l = app.theme.layout, zone = l.top2.length ? 'top2' : ['top', 'bottom', 'left', 'right'].find(z => l[z].length) || 'top';
  const block = { id: uid(), type, o: {} }, win = l[zone].findIndex(b => b.type === 'window');
  l[zone].splice(win >= 0 ? win : l[zone].length, 0, block);
  app.selected = block.id;
  app.changed('layout');
}
function moveBlock(id, zone, at) {
  const from = findBlock(id);
  if (!from) return;
  app.remember();
  app.theme.layout[from.zone].splice(from.at, 1);
  const list = app.theme.layout[zone];
  list.splice(clamp(at, 0, list.length), 0, from.block);
  app.changed('layout');
}
function removeBlock(id) {
  const from = findBlock(id);
  if (!from) return;
  if (from.block.type === 'window') { app.toast('The window buttons can move, but have to stay.'); return; }
  app.remember();
  app.theme.layout[from.zone].splice(from.at, 1);
  app.selected = '';
  app.changed('layout');
}

const isButton = type => !['tabs', 'address', 'window', 'markbar', 'title', 'clock', 'memory', 'spacer', 'divider', 'text'].includes(type);

function inspector({ zone, at, block }) {
  const { type, o } = block;
  const set = key => value => { if (value === BLOCK[key].d) delete o[key]; else o[key] = value; app.changed('blocks'); };
  const c = (key, title, extra) => control(BLOCK[key], title, o[key] ?? BLOCK[key].d, set(key), extra);
  return h('section', { class: 'inspector' },
    h('h3', {}, icon(BLOCKS[type][1]), BLOCKS[type][0]),
    h('div', { class: 'line' }, h('label', { class: 'line grow' }, 'Place', h('select', { onchange: e => moveBlock(block.id, e.target.value, 999) }, Object.entries(ZONES).map(([z, n]) => h('option', { value: z, selected: z === zone }, n)))),
      h('button', { class: 'btn small', title: 'Earlier', 'aria-label': 'Earlier', disabled: at === 0, onclick: () => moveBlock(block.id, zone, at - 1) }, icon('back')),
      h('button', { class: 'btn small', title: 'Later', 'aria-label': 'Later', disabled: at === app.theme.layout[zone].length - 1, onclick: () => moveBlock(block.id, zone, at + 1) }, icon('forward')),
      type !== 'window' && h('button', { class: 'btn small', title: 'Take away', 'aria-label': 'Take away', onclick: () => removeBlock(block.id) }, icon('trash'))),
    type === 'link' && urlField(o, set('url')),
    (isButton(type) || type === 'text') && c('label', type === 'text' ? 'Text' : 'Your own text', { hint: BLOCKS[type][0] }),
    isButton(type) && type !== 'link' && c('showLabel', 'Show the text'),
    isButton(type) && iconPicker(o.icon || '', v => { app.remember(); set('icon')(v); app.refresh(); }),
    type === 'clock' && [c('seconds', 'Show seconds'), c('h12', '12-hour clock')],
    !['spacer', 'divider'].includes(type) && [c('color', 'Color', { inherit: app.theme.look.text }), c('bg', 'Background', { inherit: app.theme.look.surface })],
    ['tabs', 'address', 'markbar', 'title', 'spacer', 'text'].includes(type) && c('width', 'Width', { auto: 0, unit: ' px' }),
    type !== 'spacer' && c('scale', 'Size', { unit: '×' }), type !== 'spacer' && type !== 'divider' && c('radius', 'Roundness', { auto: -1, unit: ' px' }));
}

function urlField(o, change) {
  const wrong = h('p', { class: 'wrong', role: 'alert' });
  return [h('label', { class: 'field' }, 'Opens', h('input', { type: 'text', value: o.url || '', placeholder: 'https://', spellcheck: false, onchange: e => {
    const url = fullUrl(e.target.value);
    wrong.textContent = url ? '' : 'This is not a website address.';
    if (url) { app.remember(); e.target.value = url; change(url); }
  } })), wrong];
}
const fullUrl = text => { text = text.trim(); const url = /^https?:\/\//i.test(text) ? text : 'https://' + text; return hostOf(url).includes('.') || /^https?:\/\/localhost/.test(url) ? new URL(url).href : ''; };

const iconPicker = (value, change) => h('details', { class: 'icons' }, h('summary', {}, 'Choose another icon'), h('div', { class: 'icongrid' },
  value && h('button', { class: 'textbtn', onclick: () => change('') }, 'Reset'), ICONS.map(n => h('button', { class: 'btn' + (n === value ? ' on' : ''), title: n, 'aria-label': n, onclick: () => change(n) }, icon(n)))));

// Dragging blocks between the bars.
function startBlockDrag(e) {
  if (!document.body.classList.contains('build') || e.button !== 0) return;
  const source = e.target.closest('.block, .trayitem');
  if (!source) return;
  const fresh = source.dataset.new, id = source.dataset.id;
  if (!fresh) { e.preventDefault(); e.stopPropagation(); }
  const x0 = e.clientX, y0 = e.clientY;
  let ghost = null, mark = null, target = null;
  const move = ev => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      const r = source.getBoundingClientRect();
      ghost = source.cloneNode(true);
      ghost.classList.add('ghost');
      ghost.style.width = Math.min(r.width, 260) + 'px';
      mark = h('div', { class: 'mark' });
      document.body.append(ghost);
      document.body.classList.add('moving');
      source.classList.add('lifted');
    }
    ghost.style.left = ev.clientX + 8 + 'px';
    ghost.style.top = ev.clientY + 8 + 'px';
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const zone = under?.closest('.zone');
    target = zone ? { zone: zone.dataset.zone } : under?.closest('#panel') ? { remove: true } : null;
    document.querySelectorAll('.zone').forEach(z => z.classList.toggle('over', z === zone));
    document.getElementById('panel').classList.toggle('removing', !!target?.remove && !fresh);
    if (!zone) { mark.remove(); return; }
    const side = zone.classList.contains('side');
    const items = [...zone.children].filter(c => c !== mark && c !== source);
    const before = items.find(c => {
      const r = c.getBoundingClientRect();
      if (!side) return ev.clientX < r.left + r.width / 2;
      return ev.clientY < r.top || (ev.clientY < r.bottom && ev.clientX < r.left + r.width / 2);
    });
    target.at = before ? items.indexOf(before) : items.length;
    if (before) { if (mark.nextSibling !== before) before.before(mark); } else if (zone.lastChild !== mark) zone.append(mark);
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    if (!ghost) { if (!fresh) app.select(id); return; }
    ghost.remove(); mark.remove();
    source.classList.remove('lifted');
    document.body.classList.remove('moving');
    document.querySelectorAll('.over').forEach(z => z.classList.remove('over'));
    document.getElementById('panel').classList.remove('removing');
    if (fresh) addEventListener('click', c => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(50) });
    if (!target) return;
    if (target.remove) { if (!fresh) removeBlock(id); return; }
    if (fresh) {
      app.remember();
      const block = { id: uid(), type: fresh, o: {} };
      app.theme.layout[target.zone].splice(target.at, 0, block);
      app.selected = block.id;
      app.changed('layout');
    } else { app.selected = id; moveBlock(id, target.zone, target.at); }
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}

// ---------------------------------------------------------------- look, background, motion
function look() {
  const l = app.theme.look, c = (key, title, extra) => control(LOOK[key], title, l[key], v => { l[key] = v; app.changed('look'); }, extra);
  return [
    h('h3', {}, 'Colors'), c('ink', 'Background'), c('surface', 'Bars and panels'), c('text', 'Text and icons'), c('accent', 'Accent'),
    h('h3', {}, 'Letters and icons'), fontControl('Font', l.font, v => { l.font = v; app.changed('look'); }), c('fontSize', 'Text size', { unit: ' px' }), c('iconWeight', 'Icon thickness'),
    h('h3', {}, 'Shapes'), c('size', 'Button size', { unit: ' px' }), c('radius', 'Roundness', { unit: ' px' }), c('space', 'Space between blocks', { unit: ' px' }), c('lines', 'Thin lines between parts'),
    h('h3', {}, 'Bars'), c('barOpacity', 'Solid or see-through', { unit: '%' }), c('blur', 'Blur behind the bars', { unit: ' px' }), c('sideWidth', 'Width of side bars', { unit: ' px' }), c('panelSide', 'Panels open on the'),
    h('h3', {}, 'Tabs'), c('tabStyle', 'Active tab'), c('tabWidth', 'Tab width', { unit: ' px' }),
    h('h3', {}, 'Website area'), c('gap', 'Space around it', { unit: ' px' }), c('pageRadius', 'Rounded corners', { unit: ' px' }),
  ];
}

function background() {
  const b = app.theme.background, c = (key, title, extra) => control(BACKGROUND[key], title, b[key], v => { b[key] = v; app.changed('background'); }, extra);
  return [
    h('div', { class: 'choices' }, [['color', 'Plain color'], ['pattern', 'Moving pattern'], ['media', 'My picture or video']].map(([v, t]) => h('button', { class: b.type === v ? 'on' : '', 'aria-pressed': b.type === v, onclick: () => {
      if (v === 'media' && !b.file) { send('pickMedia', { use: 'background' }); return; }
      app.remember(); b.type = v; app.changed('background'); app.refresh();
    } }, t))),
    b.type === 'color' && h('p', { class: 'note' }, 'The color comes from Background under Look.'),
    b.type === 'pattern' && [c('pattern', 'Pattern'), c('speed', 'Speed', { unit: '×' }), c('strength', 'How clear', { unit: '%' }), c('density', 'How full', { unit: '%' }), h('p', { class: 'note' }, 'The color of the pattern is the accent color.')],
    b.type === 'media' && [h('div', { class: 'line' }, h('span', { class: 'two' }, b.fileName || 'Your file', h('small', {}, 'Picture, gif or video')), h('button', { class: 'plainbtn', onclick: () => send('pickMedia', { use: 'background' }) }, 'Choose another')),
      c('fit', 'Fit', { names: { cover: 'Fill the window', contain: 'Show everything', fill: 'Stretch' } }), c('dim', 'Darker', { unit: '%' }), c('blur', 'Blur', { unit: ' px' }), /\.(mp4|webm)$/.test(b.file) && c('speed', 'Speed', { unit: '×' })],
    b.type !== 'color' && c('behind', 'Keep moving while a website is open', { note: 'Looks nice around the website, but uses more power. It always stops when you switch to another app.' }),
  ];
}

function motion() {
  const m = app.theme.motion, c = (key, title, extra) => control(MOTION[key], title, m[key], v => { m[key] = v; app.changed('motion'); }, extra);
  return [
    c('style', 'Style', { names: { auto: 'Same as Windows', off: 'No animation' } }),
    m.style === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches && h('p', { class: 'note' }, 'Animations are off in Windows, so they are off here too. Choose a style to see them anyway.'),
    m.style !== 'off' && [c('speed', 'Speed', { unit: '×' }), c('enter', 'Things appear with a'), c('hover', 'Buttons under the mouse', { names: { none: 'Only change color' } }),
      h('button', { class: 'plainbtn', onclick: () => app.demo() }, icon('play'), 'Show me')],
  ];
}

// ---------------------------------------------------------------- start page
function startPage() {
  const w = app.theme.start.find(x => x.id === app.selected);
  return [
    h('p', { class: 'note' }, 'Drag the parts anywhere on the page. Click one to change it. Hold Alt to place it without snapping.'),
    w && widgetInspector(w),
    h('h3', {}, 'Add a part'),
    h('div', { class: 'tray' }, Object.entries(WIDGETS).filter(([type, [, , many]]) => many || !app.theme.start.some(x => x.type === type)).map(([type, [name, pic]]) => h('button', { class: 'add', onclick: () => addWidget(type) }, icon(pic), name))),
  ];
}

function widgetInspector(w) {
  const { type, o } = w;
  const set = key => value => { if (value === WIDGET[key].d) delete o[key]; else o[key] = value; app.changed('start'); };
  const c = (key, title, extra) => control(WIDGET[key], title, o[key] ?? WIDGET[key].d, set(key), extra);
  const tiles = ['links', 'top', 'marks'].includes(type);
  return h('section', { class: 'inspector' },
    h('div', { class: 'line' }, h('h3', {}, icon(WIDGETS[type][1]), WIDGETS[type][0]), h('button', { class: 'btn small', title: 'Take away', 'aria-label': 'Take away', onclick: () => { app.remember(); app.theme.start = app.theme.start.filter(x => x !== w); app.selected = ''; app.changed('start'); app.refresh(); } }, icon('trash'))),
    type === 'links' && linksEditor(w),
    ['text', 'search', 'note'].includes(type) && c('label', type === 'text' ? 'Text' : 'Hint text', { hint: type === 'text' ? 'Your text' : '' }),
    type === 'clock' && [c('seconds', 'Show seconds'), c('h12', '12-hour clock')],
    tiles && c('names', 'Show names'), ['top', 'marks'].includes(type) && c('count', 'How many'),
    c('scale', 'Size', { unit: '×' }), ['clock', 'date', 'text'].includes(type) && c('weight', 'Thickness'), c('width', 'Width', { auto: 0, unit: ' px' }),
    c('color', 'Color', { inherit: app.theme.look.text }), c('bg', 'Background', { inherit: app.theme.look.surface }), c('bgOpacity', 'Background strength', { unit: '%' }), c('radius', 'Roundness', { auto: -1, unit: ' px' }),
    fontControl('Its font', o.font || '', set('font')));
}

function linksEditor(w) {
  const url = h('input', { type: 'text', name: 'url', placeholder: 'youtube.com', 'aria-label': 'Address', spellcheck: false }), title = h('input', { type: 'text', name: 'title', placeholder: 'Name', 'aria-label': 'Name' });
  const wrong = h('p', { class: 'wrong', role: 'alert' });
  const redo = () => { app.changed('start'); app.refresh(); };
  return [w.links.map((l, i) => h('div', { class: 'row' }, h('span', { class: 'rowmain' }, h('span', { class: 'two' }, h('span', {}, l.title || hostOf(l.url)), h('small', {}, hostOf(l.url)))),
    h('span', { class: 'rowacts' }, i > 0 && h('button', { class: 'btn small', title: 'Earlier', 'aria-label': 'Earlier', onclick: () => { app.remember(); w.links.splice(i - 1, 0, w.links.splice(i, 1)[0]); redo(); } }, icon('back')),
      h('button', { class: 'btn small', title: 'Remove', 'aria-label': 'Remove', onclick: () => { app.remember(); w.links.splice(i, 1); redo(); } }, icon('close'))))),
  h('form', { class: 'addlink', onsubmit: e => {
    e.preventDefault();
    const full = fullUrl(url.value);
    if (!full) { wrong.textContent = 'This is not a website address.'; return; }
    app.remember();
    const name = hostOf(full).replace(/^www\./, '');
    w.links.push({ url: full, title: title.value.trim() || name[0].toUpperCase() + name.slice(1) });
    redo();
  } }, url, title, h('button', { class: 'plainbtn' }, 'Add')), wrong];
}

// ---------------------------------------------------------------- themes
function preview(t) {
  const l = t.look, has = z => t.layout[z].length;
  const bar = (z, side) => has(z) ? h('i', { class: side ? 'pside' : 'pbar', style: { background: l.surface } }, h('b', { style: { background: l.accent, 'border-radius': l.radius / 4 + 'px' } })) : null;
  return h('span', { class: 'preview', style: { background: l.ink } }, bar('top'), bar('top2'), h('i', { class: 'pmid' }, bar('left', 1), h('em', { style: { color: l.text, 'font-family': `"${l.font}"` } }, 'Aa'), bar('right', 1)), bar('bottom'));
}

function themes() {
  const card = (t, remove) => h('div', { class: 'card' }, h('button', { class: 'cardmain', onclick: () => app.useTheme(t) }, preview(t), h('span', {}, t.name)), remove && h('button', { class: 'btn small', title: 'Delete', 'aria-label': `Delete ${t.name}`, onclick: remove }, icon('trash')));
  const name = h('input', { type: 'text', placeholder: 'Name of your theme', 'aria-label': 'Name of your theme', maxLength: 60, value: app.theme.name === 'Ink' ? '' : app.theme.name });
  return [
    h('p', { class: 'note' }, 'A theme changes everything: colors, blocks, background, motion and start page. Your shortcuts and notes stay. You can always undo.'),
    h('div', { class: 'cards' }, THEMES.map(t => card(cleanTheme(t)))),
    h('h3', {}, 'My themes'),
    h('form', { class: 'addlink', onsubmit: e => {
      e.preventDefault();
      const t = copy(app.theme);
      t.name = name.value.trim() || 'My theme';
      t.start.forEach(w => { delete w.links; delete w.note; });
      app.s.mine = [...app.s.mine.filter(x => x.name !== t.name), t];
      app.theme.name = t.name;
      app.save(); app.refresh(); app.toast('Theme kept.');
    } }, name, h('button', { class: 'plainbtn' }, 'Keep')),
    h('div', { class: 'cards' }, app.s.mine.map(t => card(t, () => { const old = app.s.mine; app.s.mine = old.filter(x => x !== t); app.save(); app.refresh(); app.toast('Theme deleted', { text: 'Undo', do: () => { app.s.mine = old; app.save(); app.refresh(); } }); }))),
    h('h3', {}, 'Share'),
    h('div', { class: 'buttons' }, h('button', { class: 'plainbtn', onclick: () => send('exportTheme', { theme: { ...shareable(app.theme), name: name.value.trim() || app.theme.name }, file: app.theme.background.type === 'media' ? app.theme.background.file : '' }) }, 'Save as file'),
      h('button', { class: 'plainbtn', onclick: () => send('importTheme') }, 'Open a file')),
    h('p', { class: 'note' }, 'The file holds the look and your background, never your shortcuts, notes or history.'),
  ];
}

// ---------------------------------------------------------------- css
function css() {
  let wait;
  const area = h('textarea', { class: 'code', value: app.theme.css, spellcheck: false, 'aria-label': 'Your own CSS', placeholder: '.tab.active {\n  box-shadow: inset 0 -3px var(--accent);\n}',
    onfocus: () => app.remember(), oninput: e => { clearTimeout(wait); wait = setTimeout(() => { app.theme.css = e.target.value; app.changed('css'); refreshUndo(); }, 250); },
    onkeydown: e => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); e.target.setRangeText('  ', e.target.selectionStart, e.target.selectionEnd, 'end'); } } });
  return [
    h('p', { class: 'note' }, 'Change anything with your own CSS. It works on the browser itself, not on websites, and cannot contact the internet.'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', class: 'switch', checked: app.s.cssOn, onchange: e => { app.s.cssOn = e.target.checked; app.changed('css'); } }), h('span', {}, 'Use my CSS')),
    area,
    h('details', {}, h('summary', {}, 'Names you can use'), h('pre', {}, 'Colors:  --ink --surface --text --accent\nShapes:  --radius --size --space --gap\nMotion:  --t --ease\n\n.zone[data-zone="top"]   a bar\n.block  .btn             blocks, buttons\n.tab  .tab.active        tabs\n.address                 address bar\n#panel                   side panel\n#page                    website area\n#start .widget           start page\n.w-clock .w-search       one kind of part\n.pop                     menus')),
    h('p', { class: 'note' }, 'Something broken? Ctrl+Shift+F12 brings back the standard look.'),
  ];
}
