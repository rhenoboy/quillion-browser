// Real clicks and typing in the real browser, on ordinary websites.
// Usage: node browse.mjs <process id> <folder for pictures>
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { attach, targets, wait } from './cdp.mjs';
const [pid, out] = process.argv.slice(2);
let bad = 0;
const ok = (good, what, extra = '') => { if (!good) bad++; console.log((good ? 'ok    ' : 'FAIL  ') + what + (extra !== '' ? '  [' + extra + ']' : '')); };
const shot = name => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('window-shot.ps1', import.meta.url)), '-ProcessId', pid, '-Out', `${out}/${name}.png`]);

const s = await attach('shell.quillion.example');
const tab = () => s.js(`(()=>{const t=document.querySelector('.tab.active');return t&&{name:t.querySelector('.name').textContent,loading:t.classList.contains('loading'),icon:!!t.querySelector('img'),n:document.querySelectorAll('.tab:not(.out)').length}})()`);
const ready = () => s.until(`(()=>{const t=document.querySelector('.tab.active');return t&&!t.classList.contains('loading')&&!document.querySelector('.b-reload button').disabled})()`, 30000);
const address = () => s.js(`document.querySelector('.address input').value`);
async function go(text) { await s.click('.address input'); await wait(100); await s.type(text); await s.key('Enter', 'Enter', 13); await wait(400); await ready(); await wait(700); }

ok(await s.until(`document.querySelectorAll('.widget').length===3`), 'start page shows its three parts');
await s.shot(`${out}/1-start.png`);

await go('example.com');
ok((await tab()).name === 'Example Domain', 'opens example.com from the address bar', (await tab()).name);
ok(await address() === 'example.com', 'address bar shows the address', await address());
shot('2-example');

await go('en.wikipedia.org/wiki/Web_browser');
ok((await tab()).name.startsWith('Web browser'), 'opens Wikipedia', (await tab()).name);
ok((await tab()).icon, 'shows the website icon');
await s.click('.b-back button'); await wait(1500); await ready();
ok(await address() === 'example.com', 'back works', await address());
await s.click('.b-forward button'); await wait(1500); await ready();
ok((await address()).includes('wikipedia'), 'forward works', await address());
const wiki = await attach('en.wikipedia.org');
await wiki.js('window.mark=1');
await s.click('.b-reload button'); await wait(2500); await ready();
ok(await wiki.js('window.mark===undefined').catch(() => true), 'reload works');


await go('weather in paris');
ok((await address()).includes('duckduckgo.com'), 'words become a search', await address());
shot('3-search');

await s.click('.b-newtab button'); await wait(600);
ok((await tab()).n === 2, 'new tab button');
ok(await s.js(`document.activeElement.tagName`) === 'INPUT', 'new tab puts the cursor in the address bar');
await go('github.com');
ok((await tab()).name.toLowerCase().includes('github'), 'opens GitHub in the second tab', (await tab()).name);

// suggestions float above a website
await s.click('.address input'); await s.type('wiki'); await wait(500);
ok(await s.js(`document.querySelectorAll('.suggest .choice').length`) >= 2, 'suggestions from history');
shot('4-suggest');
await s.key('Escape', 'Escape', 27); await s.key('Escape', 'Escape', 27);

await s.click('.b-star button'); await wait(300);
ok(await s.js(`!!document.querySelector('.b-star .on')`), 'star marks the page');
await s.click('.b-bookmarks button'); await wait(500);
ok(await s.js(`document.querySelector('#panel .row')?.textContent.toLowerCase().includes('github')`), 'bookmark is in the list');
shot('5-bookmarks');
await s.click('.b-history button'); await wait(600);
const past = await s.js(`document.querySelector('#panel .list').textContent`);
ok(/Example Domain/.test(past) && /Web browser/.test(past), 'history lists visited pages');
await s.click('#panel input'); await s.type('example'); await wait(500);
ok(await s.js(`document.querySelectorAll('#panel .row').length`) === 1, 'history search');
await s.click('#panel header button');

// download
const before = await s.js(`document.querySelectorAll('.tab:not(.out)').length`);
await go('https://www.iana.org/help/example-domains');
const raw = await attach('iana.org');
await raw.js(`(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['hello from quillion']));a.download='quillion-test.txt';document.body.append(a);a.click()})()`);
await wait(1500);
await s.click('.b-downloads button'); await wait(500);
rmSync(`${process.env.USERPROFILE}/Downloads/quillion-test.txt`, { force: true });
ok(await s.js(`/quillion-test/.test(document.querySelector('.download')?.textContent)&&document.querySelector('.download').classList.contains('done')`), 'download finishes', await s.js(`document.querySelector('.download')?.textContent`));
await s.click('#panel header button');

// target=_blank link and popup blocking
await raw.js(`(()=>{const a=document.createElement('a');a.href='https://example.org/';a.target='_blank';a.textContent='x';document.body.prepend(a);a.click()})()`);
await wait(2000); await ready();
ok((await address()) === 'example.org', 'link for a new tab opens in a new tab', await address());
ok(await s.js(`document.querySelectorAll('.tab:not(.out)').length`) === before + 1, 'exactly one tab was added');
await s.click('.tab.active .x'); await wait(600);
ok(await s.js(`document.querySelectorAll('.tab:not(.out)').length`) === before, 'close tab');
await s.click('.tab:first-child'); await wait(800);
ok((await address()).includes('duckduckgo'), 'switching tabs', await address());
await s.drag('.tab:first-child .name', '.tab:last-child .x'); await wait(500);
ok((await s.js(`document.querySelector('.tab:last-child .name').textContent`)).toLowerCase().includes('paris'), 'dragging a tab', await s.js(`[...document.querySelectorAll('.tab .name')].map(x=>x.textContent).join(' | ')`));

// security of the shell
ok(await s.js(`fetch('https://example.com').then(()=>'open',()=>'closed')`) === 'closed', 'interface cannot contact the internet');
for (const [url, want] of [['https://www.youtube.com/', 'YouTube'], ['https://www.bbc.com/', 'BBC'], ['http://neverssl.com/', 'NeverSSL'], ['https://www.theguardian.com/', 'Guardian']]) {
  await go(url); await wait(1500);
  const t = await tab();
  ok(t.name.toLowerCase().includes(want.toLowerCase()), 'opens ' + url, `${t.name}; blocked ${await s.js(`document.querySelector('.count').textContent`) || 0}`);
  shot('site-' + want);
  if (want === 'NeverSSL') ok(await s.js(`document.querySelector('.safe').textContent`) === 'Not secure', 'warns about http');
}
// ad blocking, on a page of our choice
await go('example.com');
const page = await attach('://example.com/');
const load = u => page.js(`new Promise(r=>{const x=document.createElement('script');x.onload=()=>r('loaded');x.onerror=()=>r('stopped');x.src='${u}';document.head.append(x)})`);
ok(await load('https://securepubads.g.doubleclick.net/tag/js/gpt.js') === 'stopped', 'ads are blocked');
ok(await load('https://code.jquery.com/jquery-3.7.1.slim.min.js') === 'loaded', 'other files still load');
ok(await s.js(`document.querySelector('.count').textContent`) === '1', 'the shield counts them');
await s.js(`document.querySelector('.b-shield button').click()`); await wait(200);
await s.js(`[...document.querySelectorAll('.pop .item')].find(b=>b.textContent.startsWith('Allow ads')).click()`); await wait(1500); await ready();
const again = await attach('://example.com/');
ok(await again.js(`new Promise(r=>{const x=document.createElement('script');x.onload=()=>r('loaded');x.onerror=()=>r('stopped');x.src='https://securepubads.g.doubleclick.net/tag/js/gpt.js';document.head.append(x)})`) === 'loaded', 'ads can be allowed on one website');
const errors = s.errors.filter(e => !/example\.com/.test(e));
ok(!errors.length, 'no errors in the interface', errors.join(' / '));
console.log(bad ? bad + ' FAILED' : 'ALL OK', (await targets()).length + ' pages open');
process.exit(bad ? 1 : 0);
