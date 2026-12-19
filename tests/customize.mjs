// Tests build mode, looks, backgrounds, themes and CSS with real mouse input.
// Usage: PORT=... node customize.mjs <process id> <folder for pictures> <data folder>
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { attach, wait } from './cdp.mjs';
const [pid, out, data] = process.argv.slice(2);
let bad = 0;
const ok = (good, what, extra = '') => { if (!good) bad++; console.log((good ? 'ok    ' : 'FAIL  ') + what + (extra !== '' ? '  [' + extra + ']' : '')); };
const ps = (file, ...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL(file, import.meta.url)), ...args]).toString().trim();
const s = await attach('shell.quillion.example');
await s.until(`document.body.classList.contains('ready')&&document.querySelectorAll('.widget').length===3`);
const zone = z => s.js(`[...document.querySelectorAll('[data-zone=${z}] > .block')].map(b=>b.className.match(/b-(\\w+)/)[1]).join(' ')`);
const section = async name => { await s.js(`[...document.querySelectorAll('.sections button')].find(b=>b.textContent==='${name}').click()`); await wait(350); };
const press = text => s.js(`[...document.querySelectorAll('#panel button')].find(b=>b.textContent.trim()==='${text}').click()`);
const slide = (title, value) => s.js(`(()=>{const l=[...document.querySelectorAll('#panel .range')].find(l=>l.textContent.startsWith('${title}'));const i=l.querySelector('input');i.value=${value};i.dispatchEvent(new Event('input'));i.dispatchEvent(new Event('change'))})()`);
const choose = (title, value) => s.js(`(()=>{const l=[...document.querySelectorAll('#panel label.line')].find(l=>l.firstChild.textContent==='${title}');const i=l.querySelector('select');i.value='${value}';i.dispatchEvent(new Event('change'))})()`);
const look = name => s.js(`getComputedStyle(document.documentElement).getPropertyValue('${name}').trim()`);

// --- blocks
await s.click('.b-customize button'); await wait(400);
ok(await s.js(`document.body.classList.contains('build')`), 'build mode opens');
await s.shot(`${out}/c1-build.png`);
await s.drag('.b-downloads', '[data-zone=left]');
ok(await zone('left') === 'downloads', 'drag a block to the left side', await zone('left'));
await s.drag('.b-tabs .tab', '[data-zone=left]');
ok((await zone('left')).includes('tabs'), 'drag the tabs to the left side', await zone('left'));
await s.drag('.b-shield', '#panel .note:last-child');
ok(!(await zone('top2')).includes('shield'), 'drop a block on the panel to take it away');
await s.drag('.trayitem[data-new=clock]', '[data-zone=bottom]');
ok(await zone('bottom') === 'clock', 'drag a new block to the bottom', await zone('bottom'));
await s.shot(`${out}/c2-moved.png`);
await s.drag('.b-window', '#panel .note:last-child');
ok((await zone('top')).includes('window'), 'window buttons cannot be taken away');
for (let i = 0; i < 4; i++) await press('Undo');
ok(await zone('left') === '' && (await zone('top2')).includes('shield'), 'undo brings everything back');
await s.click('.b-star');
ok(await s.js(`document.querySelector('.inspector h3')?.textContent`) === 'Bookmark this page', 'click a block to change it');
await s.js(`document.querySelector('.inspector input[type=color]').value='#ff8800';document.querySelector('.inspector input[type=color]').dispatchEvent(new Event('input'))`);
await s.js(`document.querySelector('.icongrid button[title=heart]').click()`); await wait(200);
ok(await s.js(`getComputedStyle(document.querySelector('.b-star')).color`) === 'rgb(255, 136, 0)', 'own color and icon for one block');

// --- look, background, motion
await section('Look');
await slide('Roundness', 20); await slide('Button size', 44);
ok(await look('--radius') === '20px' && await look('--size') === '44px', 'sliders change the shapes');
await s.shot(`${out}/c3-look.png`);
await section('Motion'); await choose('Style', 'soft');
await section('Background');
const front = on => s.js(`window.chrome.webview.dispatchEvent(new MessageEvent('message',{data:{m:'front',on:${on}}}))`);
const pixels = () => s.js(`(()=>{const c=document.querySelector('#bg canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=40)n=(n*31+d[i])>>>0;return n})()`);
for (const p of ['dots', 'waves', 'tiles', 'stars', 'rain', 'bubbles']) {
  await choose('Pattern', p); await wait(250);
  await front(true);
  const a = await pixels(); await wait(500); const b = await pixels();
  await front(false); const c = await pixels(); await wait(200);
  ok(a !== b, `pattern ${p} moves`);
  ok(c === await pixels(), `pattern ${p} stops when another app is in front`);
}
// A picture through the real Windows dialog.
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; };
const part = (t, d) => { const n = Buffer.alloc(4); n.writeUInt32BE(d.length); const body = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body)); return Buffer.concat([n, body, c]); };
const W = 320, H = 200, head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) raw.set([40 + x / 3, 60 + y / 2, 120], y * (W * 3 + 1) + 1 + x * 3);
writeFileSync(`${out}/my picture.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
await press('My picture or video');
console.log('      ' + ps('dialog.ps1', '-ProcessId', pid, '-Path', `${out}/my picture.png`.replaceAll('/', '\\')));
ok(await s.until(`document.querySelector('#bg .media img')?.naturalWidth===320`, 5000), 'own picture as background');
await s.shot(`${out}/c4-picture.png`);
await section('Motion');
await choose('Style', 'off');
ok(await look('--t') === '0ms', 'animations can be turned off');
await choose('Style', 'bouncy'); await press('Show me');

// --- start page
await section('Start page');
await s.drag('.w-clock', [300, 250]);
const left = await s.js(`document.querySelector('.w-clock').style.left`);
ok(parseFloat(left) < 40, 'drag the clock on the start page', left);
await press('Note'); await press('Shortcuts');
ok(await s.js(`document.querySelectorAll('.widget').length`) === 5, 'add a note and more shortcuts');
await s.js(`document.querySelector('.addlink [name=url]').value='wikipedia.org';document.querySelector('.addlink').requestSubmit()`); await wait(200);
ok(await s.js(`[...document.querySelectorAll('.w-links')].at(-1).textContent`) === 'WWikipedia.orgAdd', 'add a shortcut', await s.js(`[...document.querySelectorAll('.w-links')].at(-1).textContent`));
await s.shot(`${out}/c5-start.png`);

// --- themes
await section('Themes');
const names = await s.js(`[...document.querySelectorAll('.cards')][0].innerText.split('\\n').filter(x=>x&&x!=='Aa')`);
for (const name of names) {
  await s.js(`[...document.querySelectorAll('.cardmain')].find(b=>b.textContent.endsWith('${name}')).click()`); await wait(700);
  await s.shot(`${out}/theme-${name.replace(' ', '')}.png`);
}
ok(names.length === 7, 'built-in themes', names.join(', '));
await s.js(`[...document.querySelectorAll('.cardmain')].find(b=>b.textContent.endsWith('Ink')).click()`); await wait(400);
ok(await s.js(`document.querySelector('.w-links').textContent.includes('Wikipedia')`), 'shortcuts survive another theme');
await section('CSS');
await s.js(`(()=>{const a=document.querySelector('.code');a.focus();a.value='.btn{color:rgb(1,2,3)} body{background:url(https://example.com/leak.png)}';a.dispatchEvent(new Event('input'))})()`); await wait(700);
ok(await s.js(`getComputedStyle(document.querySelector('.b-history .btn')).color`) === 'rgb(1, 2, 3)', 'own CSS works');
ok(s.errors.some(e => /leak\.png/.test(e) && /Content Security Policy|violates/i.test(e)), 'CSS cannot load anything from the internet');

// --- share a theme through the real dialogs
await section('Themes');
const file = `${out}/shared.quilltheme`; rmSync(file, { force: true });
await press('Save as file');
console.log('      ' + ps('dialog.ps1', '-ProcessId', pid, '-Path', file.replaceAll('/', '\\')));
await wait(800);
ok(existsSync(file), 'save theme as a file');
const theme = JSON.parse(readFileSync(file, 'utf8'));
ok(!JSON.stringify(theme).includes('wikipedia'), 'the file holds no shortcuts');
theme.name = '<img src=x onerror=alert(1)>'; theme.look.accent = 'red;}</style><script>'; theme.look.font = 'x"; } body { display:none'; theme.look.radius = 1e9; theme.layout = { top: [{ type: '__proto__' }, { type: 'link', o: { url: 'javascript:alert(1)' } }], left: 'x' }; theme.start = [{ type: 'links', links: [{ url: 'javascript:1', title: 'x' }] }, null, { type: 'clock', x: 'a' }]; theme.background.file = '../../settings.json'; theme.css = '.btn{color:rgb(9,9,9)}';
writeFileSync(file, JSON.stringify(theme));
await press('Open a file');
console.log('      ' + ps('dialog.ps1', '-ProcessId', pid, '-Path', file.replaceAll('/', '\\')));
await wait(900);
ok(await s.js(`getComputedStyle(document.querySelector('.btn')).color`) === 'rgb(9, 9, 9)', 'open a theme file');
ok(await look('--accent') === '#6cb6ff' && await look('--radius') === '24px' && await s.js(`getComputedStyle(document.body).display!=='none'`), 'harmful values in a theme are cleaned');
ok(await zone('top') === 'link window', 'unknown blocks are skipped, window buttons come back', await zone('top'));
ok(await s.js(`!document.querySelector('#panel img[src=x]')`), 'names in a theme are only text');
await s.js(`window.chrome.webview.dispatchEvent(new MessageEvent('message',{data:{m:'action',name:'resetLook'}}))`); await wait(700);
ok((await zone('top2')).startsWith('back forward reload address') && await look('--radius') === '8px', 'standard look comes back');
await wait(500);
ok(JSON.parse(readFileSync(`${data}/settings.json`, 'utf8')).theme.name === 'Ink', 'settings are saved');
const errors = s.errors.filter(e => !/leak\.png/.test(e));
ok(!errors.length, 'no errors in the interface', errors.join(' / '));
console.log(bad ? bad + ' FAILED' : 'ALL OK');
process.exit(bad ? 1 : 0);
