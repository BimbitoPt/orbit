// ORBIT 0.26.7 P1 batch 3 bridge headless playtest.
// Flag OFF default (JS sim authoritative), flag ON without Tauri (clean
// fallback, zero JS errors), strip+core (never inits). Screenshots in
// bridge267/. Usage: node scripts/playtest-267.mjs
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'bridge267'); mkdirSync(outDir, { recursive: true });
const profile = '/tmp/orbit267-profile'; rmSync(profile, { recursive: true, force: true });
const PORT = 9391;
function findChrome() { if (process.env.CHROME) return process.env.CHROME;
  const base = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(base)) for (const d of readdirSync(base)) for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
    const p = join(base, d, rel); if (existsSync(p)) return p; } return 'chromium'; }
const chrome = spawn(findChrome(), ['--headless', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${PORT}`, '--window-size=1440,1000', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, seq = 0; const pending = new Map(), errors = [];
async function connect() { for (let i = 0; i < 50; i++) { try {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  const t = await r.json(); ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej }); return;
} catch { await sleep(200); } } throw new Error('chrome no start'); }
await connect();
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || 'exc');
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); };
function send(method, params = {}) { return new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); }); }
async function evl(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('eval: ' + (r.result.exceptionDetails.exception?.description || expr.slice(0, 160)));
  return r.result?.result?.value; }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('shot', join(outDir, name)); }
const results = []; const check = (n, ok, d = '') => { results.push([n, ok]); console.log(ok ? 'PASS' : 'FAIL', n, d); };
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};` });
const url = 'file://' + join(root, 'dist', 'index.html');

// 1. flag OFF default: seeded main, JS sim runs, bridge inactive
await send('Page.navigate', { url: url + '?seed=12345' }); await sleep(2500);
await evl(`(()=>{S.runes.slot2=1;S.runes.slot3=1;S.owned={0:1,1:1,3:1,4:1,5:1};S.formation=[0,1,2];
 S.heroLv={0:18,1:16,2:20,3:12,4:12,5:12};S.level=32;S.maxStage=14;S.stage=9;S.entropyDown=1;
 S.coins=50000;S.kills=9000;S.tutorial=99;S.seen267=1;S.enemyX=880;setStage(9);S.enemyHp=S.enemyMax*.8;saveGame(true);return 1})()`);
await sleep(3000);
await shot('01-main-flag-off.png');
const off = JSON.parse(await evl(`JSON.stringify({ver:ORBIT_VERSION,title:document.title,bridge:window._coreBridge267,frame:Math.round(frame),kills:S.kills})`));
console.log('FLAG-OFF', JSON.stringify(off));
check('version 0.26.7', off.ver === '0.26.7' && off.title.includes('0.26.7'));
check('bridge flag default off + inactive', off.bridge && off.bridge.flag === false && off.bridge.active === false && off.bridge.fallback === 'off', JSON.stringify(off.bridge));
check('JS sim advancing (frame>0)', off.frame > 0, 'frame=' + off.frame);

// 2. flag ON (?core=1) without Tauri: clean fallback, game still runs
await send('Page.navigate', { url: url + '?seed=12345&core=1' }); await sleep(3000);
await shot('02-main-flag-on-no-tauri.png');
const on = JSON.parse(await evl(`JSON.stringify({bridge:window._coreBridge267,frame:Math.round(frame),kills:S.kills,coins:Math.round(S.coins)})`));
console.log('FLAG-ON', JSON.stringify(on));
check('flag on, no-Tauri fallback', on.bridge && on.bridge.flag === true && on.bridge.active === false && on.bridge.fallback === 'no-tauri', JSON.stringify(on.bridge));
check('JS sim still advancing after fallback', on.frame > 0, 'frame=' + on.frame);
// routed intents must fall back to JS (openChest works, no throw)
const chest = await evl(`(()=>{let b=S.chests;S.chests=Math.max(S.chests,1);openChest();return S.chests})()`);
check('openChest JS fallback works', typeof chest === 'number', 'chests=' + chest);

// 3. strip + core flag: never inits
await send('Page.navigate', { url: url + '?strip=1&core=1' }); await sleep(3000);
await shot('03-strip-core-flag.png');
const strip = JSON.parse(await evl(`JSON.stringify({bridge:window._coreBridge267,stripFrames:window._s190?window._s190.frames:0})`));
console.log('STRIP', JSON.stringify(strip));
check('strip never inits core', strip.bridge && strip.bridge.active === false, JSON.stringify(strip.bridge));

check('zero JS errors', errors.length === 0, errors.join(' | ').slice(0, 300));
const fails = results.filter(r => !r[1]).length;
console.log(`RESULT ${results.length - fails}/${results.length} PASS`);
chrome.kill(); process.exit(fails ? 1 : 0);
