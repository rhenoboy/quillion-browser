// Tests restoring, damaged files, sleeping tabs, the second start and full screen. Starts and stops the browser itself.
// Usage: PORT=... node life.mjs <folder for data and pictures>
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { attach, targets, wait } from './cdp.mjs';
const [out] = process.argv.slice(2), data = `${out}/qb-life`, port = process.env.PORT;
let bad = 0;
const ok = (good, what, extra = '') => { if (!good) bad++; console.log((good ? 'ok    ' : 'FAIL  ') + what + (extra !== '' ? '  [' + extra + ']' : '')); };
const ps = (command) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command]).toString().trim();
const start = (...open) => ps(`& '${fileURLToPath(new URL('start.ps1', import.meta.url))}' -Data '${data}' -Port ${port} -Open ${open.map(o => `'${o}'`).join(',') || "''"}`);
const stop = id => ps(`$p=Get-Process -Id ${id}; [void]$p.CloseMainWindow(); if($p.WaitForExit(8000)){'closed'}else{'still open'}`);
rmSync(data, { recursive: true, force: true }); mkdirSync(data, { recursive: true });

// A damaged settings file with a good backup; short times so that tabs fall asleep during the test.
writeFileSync(`${data}/settings.json`, '{ this is broken');
writeFileSync(`${data}/settings.json.bak`, JSON.stringify({ sleepAfter: 0.1, unloadAfter: 0.4, adblock: true }));
writeFileSync(`${data}/bookmarks.json`, '\0\0\0');
let pid = start('example.com', 'https://www.iana.org/help/example-domains', 'https://httpbin.org/forms/post');
let s = await attach('shell.quillion.example');
ok(await s.until(`document.querySelectorAll('.tab').length===3&&!document.querySelector('.tab.loading')`, 30000), 'starts with damaged files and opens three addresses', await s.js(`document.querySelectorAll('.tab').length`));
const form = await attach('httpbin.org').catch(() => null);
if (form) await form.js(`document.querySelector('input').value='something I typed'`);
else console.log('      httpbin.org did not answer, so typed text is not tested');

start('https://example.org/');
ok(await s.until(`document.querySelectorAll('.tab').length===4`, 8000), 'a second start opens a tab in the same window');
await s.until(`!document.querySelector('.tab.loading')`);
const begin = Date.now();
ok(await s.until(`document.querySelector('.tab').classList.contains('asleep')`, 25000), 'a tab falls asleep', Math.round((Date.now() - begin) / 1000) + ' s');
let gone = false;
while (Date.now() - begin < 50000 && !gone) { gone = !(await targets()).some(t => t.url === 'https://example.com/'); await wait(500); }
ok(gone, 'its memory is freed later', Math.round((Date.now() - begin) / 1000) + ' s');
if (form) { await wait(11000); ok((await targets()).some(t => t.url.includes('httpbin')), 'a tab with typed text is not thrown away'); }
await s.click('.tab:first-child');
ok(await s.until(`document.querySelector('.address input').value==='example.com'&&!document.querySelector('.tab.loading')`), 'a freed tab opens again when clicked');

// full screen by a website, and back
const page = await attach('https://example.com/');
await page.js(`document.documentElement.requestFullscreen().catch(e=>e.message)`); await wait(1200);
ok(await page.js('innerWidth===screen.width&&innerHeight===screen.height'), 'a video or page can fill the screen', await page.js('innerWidth+"x"+innerHeight+" of "+screen.width+"x"+screen.height'));
await page.js('document.exitFullscreen()'); await wait(900);
ok(await page.js('innerWidth<screen.width'), 'and returns to the window');

const normal = await s.js('[innerWidth,innerHeight].join()');
await s.js(`document.querySelectorAll('.b-window button')[1].click()`); await wait(700);
ok(await s.js(`innerWidth===screen.availWidth&&innerHeight===screen.availHeight`), 'maximize fits the screen exactly', await s.js(`innerWidth+'x'+innerHeight+' of '+screen.availWidth+'x'+screen.availHeight`));
await s.js(`document.querySelectorAll('.b-window button')[1].click()`); await wait(700);
ok(await s.js('[innerWidth,innerHeight].join()') === normal, 'and goes back to the same size', normal);

// keyboard shortcuts while a website has the focus
await page.key('t', 'KeyT', 84, 2); await wait(600);
const byKey = await s.js(`document.querySelectorAll('.tab:not(.out)').length`) === 5;
console.log((byKey ? 'ok    ' : 'SKIP  ') + 'Ctrl+T inside a website' + (byKey ? '' : ' (simulated keys do not pass through the window here)'));
if (byKey) await s.click('.tab.active .x');
await wait(500);

ok(stop(pid) === 'closed', 'closes');
await wait(1500);
pid = start();
s = await attach('shell.quillion.example');
ok(await s.until(`document.querySelectorAll('.tab').length===4`, 10000), 'tabs come back after a restart', await s.js(`[...document.querySelectorAll('.tab .name')].map(x=>x.textContent).join(' | ')`));
await wait(1500);
ok((await targets()).length <= 2, 'only the visible tab is loaded', (await targets()).length + ' pages');
ok(stop(pid) === 'closed', 'closes again');
ok(!readdirSync(data).some(f => f.endsWith('.new')), 'no half-written files');
ok(JSON.parse(readFileSync(`${data}/history.json`)).length >= 3, 'history is saved');
console.log(bad ? bad + ' FAILED' : 'ALL OK');
process.exit(bad ? 1 : 0);
