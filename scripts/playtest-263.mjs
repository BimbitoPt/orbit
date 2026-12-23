// ORBIT 0.26.3 art pass 2 headless playtest. Usage: node scripts/playtest-263.mjs before|after
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const mode = process.argv[2] || 'after';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(homedir(), 'workspace', 'orbit-native', 'art263'); mkdirSync(outDir, { recursive: true });
const profile = '/tmp/orbit263-profile'; rmSync(profile, { recursive: true, force: true });
const PORT = 9389;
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
  writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('shot', name); }
const results = []; const check = (n, ok, d = '') => { results.push([n, ok]); console.log(ok ? 'PASS' : 'FAIL', n, d); };
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};` });
const url = 'file://' + join(root, 'dist', 'index.html');
await send('Page.navigate', { url }); await sleep(2500);
// seed: all heroes, galactic skins on formation, entropy unlocked path
await evl(`(()=>{S.runes.slot2=1;S.runes.slot3=1;S.owned={0:1,1:1,3:1,4:1,5:1};S.formation=[0,1,2];
 S.heroLv={0:18,1:16,2:20,3:12,4:12,5:12};S.level=32;S.maxStage=14;S.stage=9;S.entropyDown=1;
 S.coins=50000;S.kills=9000;S.tutorial=99;S.seen261=1;S.seen262=1;if('seen263' in S)S.seen263=1;
 S.skinOwned={0:{galactic:1},1:{galactic:1},2:{galactic:1,dog:1},3:{galactic:1},4:{galactic:1,monkey:1},5:{galactic:1}};
 S.skinChoice={0:'galactic',1:'galactic',2:'galactic',3:'galactic',4:'galactic',5:'galactic'};
 S.skins={0:1,1:1,2:1,3:1,4:1,5:1};S.enemyX=880;setStage(9);S.enemyHp=S.enemyMax*.8;saveGame(true);return 1})()`);
await sleep(2500);
await shot(`${mode}-entropy-skins.png`);
const info = await evl(`JSON.stringify({ver:ORBIT_VERSION,title:document.title,stage:S.stage,art:window._art263||null,frame:Math.round(frame),kills:S.kills})`);
console.log('INFO', info);
if (mode === 'after') {
  const art = JSON.parse(info).art;
  check('art263 tables present', !!art && art.skin['nebula_ranger_skin_sheet.png'] >= 1.25, JSON.stringify(art && art.skin));
  check('entropy scale+ tint', !!art && art.enemy.entropy_boss >= 1.14 && /brightness/.test(art.tint.entropy_boss || ''));
  check('small enemies scaled', !!art && art.enemy.solar_serpent >= 1.24 && art.enemy.nebula_bat >= 1.19 && art.enemy.orbit_leech >= 1.2);
  check('version 0.26.3', JSON.parse(info).ver === '0.26.3' && JSON.parse(info).title.includes('0.26.3'));
}
// strip view
await send('Page.navigate', { url: url + '?strip=1' }); await sleep(3000);
await shot(`${mode}-strip.png`);
const stripInfo = await evl(`JSON.stringify({strip:!!window._s190,frames:window._s190?window._s190.frames:0,saveWrites:window._stripSaveWrites||0})`);
console.log('STRIP', stripInfo);
if (mode === 'after') check('strip frames advanced', JSON.parse(stripInfo).frames > 5, stripInfo);
check('zero JS errors', errors.length === 0, errors.join(' | ').slice(0, 300));
const fails = results.filter(r => !r[1]).length;
console.log(`RESULT ${results.length - fails}/${results.length} PASS (${mode})`);
chrome.kill(); process.exit(fails ? 1 : 0);
