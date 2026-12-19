// Small helpers that every other file uses.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style') for (const [k, v] of Object.entries(value)) { if (v != null && v !== '') el.style.setProperty(k, v); }
    else if (key in el && !['list', 'form'].includes(key) && !key.includes('-')) el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false));
  return el;
}

const PATHS = {
  back: 'M19 12H5M11 6l-6 6 6 6', forward: 'M5 12h14M13 6l6 6-6 6',
  reload: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6', stop: 'M6 6l12 12M18 6L6 18', close: 'M7 7l10 10M17 7L7 17',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  star: 'M12 4l2.5 5.1 5.5.8-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.5-.8z', book: 'M6 4h12v16l-6-4-6 4z',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2', download: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  shield: 'M12 3.5l7 2.5v5.5c0 4.5-3 7.3-7 9-4-1.7-7-4.5-7-9V6z', shape: 'M4 4h7v7H4zM13 13h7v7h-7zM16.5 4v7M13 7.5h7M4 16.5h7',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0zM6 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0z',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13z', open: 'M14 5h5v5M19 5l-8 8M11 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-5',
  sound: 'M5 10v4h3l4 4V6l-4 4zM16 9a4 4 0 0 1 0 6', mute: 'M5 10v4h3l4 4V6l-4 4zM16 10l4 4M20 10l-4 4',
  moon: 'M19 14.5A8 8 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z', search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5L20 20',
  grow: 'M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3', divider: 'M12 5v14', text: 'M5 6h14M12 6v13', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
  chip: 'M7 7h10v10H7zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3', tabs: 'M4 8h16v11H4zM4 8V5h7v3',
  win: 'M5 5h14v14H5z', min: 'M6 12h12', restore: 'M5 9h10v10H5zM9 9V5h10v10h-4', folder: 'M4 6h6l2 2h8v11H4z',
  pause: 'M9 6v12M15 6v12', play: 'M8 5.5v13l10-6.5z', trash: 'M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13', edit: 'M5 19l1-4L16.5 4.5l3 3L9 18z',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', undo: 'M9 6L4.5 10.5 9 15M5 10.5h9a5 5 0 0 1 0 10h-3', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', heart: 'M12 20s-7.5-4.6-7.5-10A4 4 0 0 1 12 7.5 4 4 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', game: 'M8 8h8a5 5 0 0 1 5 5c0 5-3.5 5-5 2H8c-1.5 3-5 3-5-2a5 5 0 0 1 5-5zM8 11v3M6.5 12.5h3M16 12.5h.01', music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4', dot: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
};
export const ICONS = Object.keys(PATHS);

export function icon(name, filled) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon' + (filled ? ' filled' : ''));
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name] || PATHS.dot);
  svg.append(path);
  return svg;
}

export const send = (c, args) => window.chrome?.webview?.postMessage({ c, ...args });
export const uid = () => Math.random().toString(36).slice(2, 10);
export const copy = value => JSON.parse(JSON.stringify(value));
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export function hostOf(url) {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { return ''; }
}
export const nice = url => (url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export function size(bytes) {
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let n = bytes, i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < 3);
  return n.toFixed(n < 10 ? 1 : 0) + ' ' + units[i];
}

// A website's own icon, or its first letter.
export function siteIcon(app, url, own) {
  const src = own || app.icons[hostOf(url)];
  if (src) return h('img', { class: 'site', src, alt: '' });
  const letter = nice(url)[0];
  return letter ? h('span', { class: 'site letter' }, letter.toUpperCase()) : icon('tabs');
}
