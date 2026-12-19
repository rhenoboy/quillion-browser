// Drives a running browser through its DevTools port, for the tests only.
// Start the browser with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333
import { writeFileSync } from 'node:fs';
const PORT = process.env.PORT || 9333;
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const targets = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter(t => t.type === 'page');

export async function attach(match) {
  let target;
  for (let i = 0; i < 60 && !target; i++) { target = (await targets().catch(() => [])).find(t => t.url.includes(match)); if (!target) await wait(250); }
  if (!target) throw new Error('No page with ' + match);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const open = new Map(), errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = open.get(m.id); open.delete(m.id); if (m.error) p.no(new Error(m.error.message)); else p.ok(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
  };
  const cmd = (method, params = {}) => new Promise((ok, no) => { open.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  await cmd('Runtime.enable'); await cmd('Log.enable');
  const js = async code => {
    const r = await cmd('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const mouse = (type, x, y, extra = {}) => cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const spot = async sel => {
    const p = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`);
    if (!p) throw new Error('Not found: ' + sel);
    return p;
  };
  return {
    js, cmd, errors, spot, close: () => ws.close(),
    async click(sel, extra) { const [x, y] = await spot(sel); await mouse('mousePressed', x, y, extra); await mouse('mouseReleased', x, y, extra); await wait(150); },
    async drag(from, to) {
      const a = Array.isArray(from) ? from : await spot(from), b = Array.isArray(to) ? to : await spot(to);
      await mouse('mousePressed', ...a);
      for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8); await wait(20); }
      await mouse('mouseReleased', ...b); await wait(250);
    },
    async type(text) { await cmd('Input.insertText', { text }); await wait(200); },
    async key(key, code, vk, modifiers = 0) { for (const type of ['rawKeyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers }); await wait(200); },
    async shot(file) { const r = await cmd('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async until(code, ms = 15000) { const end = Date.now() + ms; while (Date.now() < end) { if (await js(code).catch(() => false)) return true; await wait(200); } return false; },
  };
}
