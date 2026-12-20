// ORBIT click audit: drives headless Chromium over CDP, clicks every visible
// clickable in every window/tab with a seeded rich save, records JS errors
// and no-op clicks. Usage: node scripts/click-audit.mjs [--json]
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ORBIT_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..');
const pageUrl = 'file://' + join(root, 'dist', 'index.html');
const PORT = 9333;

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(base)) for (const d of readdirSync(base)) {
    for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
      const p = join(base, d, rel); if (existsSync(p)) return p;
    }
  }
  return 'chromium';
}

const chrome = spawn(findChrome(), ['--headless', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
      const t = await r.json();
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      return ws;
    } catch { await sleep(200); }
  }
  throw new Error('chrome did not start');
}

const ws = await connect();
let seq = 0; const pending = new Map(); const pageErrors = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown')
    pageErrors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    pageErrors.push('console: ' + (m.params.args || []).map(a => a.value || a.description || '').join(' '));
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
};
function send(method, params = {}) {
  return new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
}
async function evl(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  const res = r.result?.result;
  if (r.result?.exceptionDetails) throw new Error('eval: ' + (r.result.exceptionDetails.exception?.description || expr.slice(0, 80)));
  return res?.value;
}

await send('Page.enable'); await send('Runtime.enable');
// Pre-load stubs: capture intervals, stub network/dialogs so audit is offline+safe.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__intervals=[]; const _si=window.setInterval;
  window.setInterval=(...a)=>{const id=_si(...a);window.__intervals.push(id);return id};
  window.__fetchCalls=[]; window.fetch=(...a)=>{window.__fetchCalls.push(String(a[0]));return Promise.reject(new Error('audit offline'))};
  window.__opens=[]; window.open=(...a)=>{window.__opens.push(String(a[0]));return null};
  window.confirm=()=>true; window.alert=()=>{};
`});

const results = []; // {phase,label,outcome,errors}
let currentLabel = 'load';
function drainErrors(label) {
  const errs = pageErrors.splice(0);
  // Offline fetch rejections are expected in audit; page should handle them.
  return errs;
}

async function loadAndSeed(rich = true) {
  await send('Page.navigate', { url: pageUrl });
  for (let i = 0; i < 60; i++) { // wait until all script blocks parsed
    try { if (await evl(`typeof S!=='undefined'&&typeof renderRunes==='function'&&typeof renderPortal==='function'`)) break; } catch {}
    await sleep(500);
  }
  if (rich) await evl(`(() => {
    Object.assign(S,{coins:999999,shards:9999,dust:999999,chests:20,level:30,xp:0,xpNext:99999,
      maxStage:19,stage:4,kills:500,ult:100,entropyDown:1,combo:5,partyHp:900,
      runes:{dmg:2,gold:1,xp:1,crit:1,haste:1,slot2:1,slot3:1},
      owned:{3:1,4:1,5:1},formation:[0,1,2],selHero:2,tutorial:99,seen070:1,seen080:1,seen100:1});
    heroes.forEach((h,i)=>{S.heroLv[i]=12;S.heroXp[i]=0});
    S.loot={}; items.forEach(it=>S.loot[it[0]]=3);
    S.watch={points:500,total:500,day:'',today:0,sec:0,code:'',codeBonus:0,channel:'beatriz · Kick'};
    S.quests={day:'',kills:30,chests:5,claimed:{}}; questDay(); S.skinOwned={2:{dog:1},4:{monkey:1}};
    setStage(4); sync(); renderRoster(); renderCube(); renderRunes(); renderPortal(); renderWatch(); renderFormation();
    document.querySelectorAll('.win.open').forEach(w=>w.classList.remove('open'));
    $('whatsNew').classList.remove('open');
    return 'seeded';
  })()`);
  // Freeze game loop so state diffs reflect clicks, not combat ticks.
  await evl(`window.__intervals.forEach(clearInterval); window.requestAnimationFrame=()=>0; 'frozen'`);
  await evl(HELPERS);
  await sleep(150);
  drainErrors();
}

// In-page helpers
const HELPERS = `
window.__snap=()=>{let s={};for(let k in S){if(['scroll','play','shake','ultFx','enemyX'].includes(k))continue;s[k]=S[k]}
  let log=document.getElementById('log');let lt=log?log.innerText.slice(0,300):'';
  let body=document.body.innerText; if(log&&log.innerText)body=body.replace(log.innerText,'');
  let h=0;for(let i=0;i<body.length;i++)h=(h*31+body.charCodeAt(i))|0;
  return {state:JSON.stringify(s),dom:h+'/'+body.length,log:lt,
    open:[...document.querySelectorAll('.win.open')].map(w=>w.id).join(',')+'|'+document.body.dataset.tab+'|'+(document.getElementById('dockStrip')||{}).className+'|'+(document.getElementById('dockStrip')||{}).style?.opacity+'|'+document.getElementById('whatsNew').className+'|'+document.getElementById('palette').className
      +'|'+[...document.querySelectorAll('.sel,.on,.active,.current')].map(e=>e.className+'~'+(e.textContent||'').trim().slice(0,16)).join(',')
      +'|'+(typeof _heroTab!=='undefined'?_heroTab:'')+'|'+JSON.stringify(typeof formSel!=='undefined'?formSel:null)
      +'|'+Math.round(scrollY)+'|'+[...document.querySelectorAll('.win')].map(w=>Math.round(w.scrollTop)).join(','),
    toast:(document.getElementById('toast')||{}).textContent||''}};
window.__vis=el=>{let r=el.getBoundingClientRect();if(r.width<2||r.height<2)return false;
  for(let n=el;n;n=n.parentElement){let c=getComputedStyle(n);if(c.display=='none'||c.visibility=='hidden')return false}return true};
window.__list=scope=>{let rootEl=scope?document.querySelector(scope):document;if(!rootEl)return[];
  let els=[...rootEl.querySelectorAll('button,[onclick],input[type=checkbox],input[type=range],select,a[href],.formSlot,.benchCard,.pnode')];
  return els.filter(el=>__vis(el)&&!el.disabled).map(el=>{
    let label=(el.innerText||el.value||el.title||el.id||'').trim().replace(/\\s+/g,' ').slice(0,48);
    let oc=el.getAttribute('onclick')||'';
    return {key:el.tagName+'|'+String(el.className||'').replace(/\b(on|sel|active|current)\b/g,'')+'|'+label.replace(/★+/g,'')+'|'+oc.slice(0,70),label:label||oc.slice(0,48),oc:oc.slice(0,70),id:el.id||''}})};
window.__clickNth=(scope,key,n)=>{let rootEl=scope?document.querySelector(scope):document;
  let els=[...rootEl.querySelectorAll('button,[onclick],input[type=checkbox],input[type=range],select,a[href],.formSlot,.benchCard,.pnode')]
    .filter(el=>__vis(el)&&!el.disabled)
    .filter(el=>{let label=(el.innerText||el.value||el.title||el.id||'').trim().replace(/\\s+/g,' ').slice(0,48);
      return el.tagName+'|'+String(el.className||'').replace(/\b(on|sel|active|current)\b/g,'')+'|'+label.replace(/★+/g,'')+'|'+(el.getAttribute('onclick')||'').slice(0,70)===key});
  let el=els[n];if(!el)return 'gone';
  el.scrollIntoView({block:'center'});
  if(el.type=='range'){el.value=(+el.value===+el.min)?el.max:el.min;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
  else el.click();
  return 'clicked'};
`;

async function auditScope(phase, scope, { max = 400, skip = /resetSave|prestige\(\)/, reopen = null } = {}) {
  await evl(HELPERS);
  const clicked = new Map(); // key -> count clicked
  for (let iter = 0; iter < max; iter++) {
    let list = await evl(`__list(${JSON.stringify(scope)})`);
    if (reopen && list.length <= 1) { await evl(reopen); await sleep(100); list = await evl(`__list(${JSON.stringify(scope)})`); }
    // pick first element whose occurrence hasn't been clicked
    const seen = new Map(); let target = null;
    for (const item of list) {
      const occ = seen.get(item.key) || 0; seen.set(item.key, occ + 1);
      if (skip.test(item.oc) || skip.test(item.label)) continue;
      if (scope !== 'body' && /closeWin|winClose/.test(item.oc + item.key)) continue;
      if ((clicked.get(item.key) || 0) <= occ) { target = { ...item, occ }; break; }
    }
    if (!target) break;
    clicked.set(target.key, (clicked.get(target.key) || 0) + 1);
    const before = await evl(`__snap()`);
    drainErrors();
    let clickRes;
    try { clickRes = await evl(`__clickNth(${JSON.stringify(scope)},${JSON.stringify(target.key)},${target.occ})`); }
    catch (e) { clickRes = 'eval-error: ' + e.message; }
    await sleep(60);
    const errs = drainErrors();
    let after;
    try { after = await evl(`__snap()`); } catch { after = null; }
    let outcome;
    if (clickRes !== 'clicked') outcome = clickRes;
    else if (!after) outcome = 'page-gone (reload?)';
    else if (after.state !== before.state || after.dom !== before.dom || after.open !== before.open) outcome = 'changed';
    else if (after.log !== before.log || after.toast !== before.toast) outcome = 'feedback-only (log/toast)';
    else outcome = 'NO-OP';
    results.push({ phase, label: target.label, oc: target.oc, outcome, errors: errs });
    if (process.env.DEBUG && /heroTab|secGo|runePick/.test(target.oc))
      console.log('DBG', phase, target.label, outcome, '\n before', JSON.stringify(before).slice(0,300), '\n after ', JSON.stringify(after).slice(0,300));
    if (outcome === 'page-gone (reload?)') break;
  }
}

async function phase(name, setupExpr, scope, opts) {
  currentLabel = name;
  if (setupExpr) { await evl(setupExpr); await sleep(120); drainErrors(); }
  await auditScope(name, scope, { ...opts, reopen: setupExpr });
}

// ---------- rich-save audit ----------
await loadAndSeed(true);
await phase('main', null, 'body', {}).catch(async e => { results.push({ phase: 'main', label: 'HARNESS', outcome: String(e), errors: [] }); });

// The main scope above includes windows if open; do explicit phases with reseeds
// so each window starts from known state.
const windows = [
  ['hero-gear', `toggleWin('winHero');heroTab('gear')`, '#winHero'],
  ['hero-skills', `if(!document.getElementById('winHero').classList.contains('open'))toggleWin('winHero');heroTab('skills')`, '#winHero'],
  ['hero-formation', `if(!document.getElementById('winHero').classList.contains('open'))toggleWin('winHero');heroTab('formation')`, '#winHero'],
  ['cube', `toggleWin('winCube')`, '#winCube'],
  ['runes', `toggleWin('winRunes')`, '#winRunes'],
  ['portal', `toggleWin('winPortal')`, '#winPortal'],
  ['settings', `toggleWin('winSettings');document.getElementById('accEmail').value='audit@example.com';document.getElementById('accPass').value='hunter22'`, '#winSettings'],
];
for (const [name, setup, scope] of windows) {
  await loadAndSeed(true);
  await phase(name, setup, scope);
}
// Watch tab
await loadAndSeed(true);
await evl(`document.getElementById('refCode').value='ORBITPARTNER'`).catch(() => {});
await phase('watch', `setTab('watch');let r=document.getElementById('refCode');if(r)r.value='ORBITPARTNER'`, '.browserGrid');
// What's New + palette + Esc/close behaviour
await loadAndSeed(true);
await phase('whatsnew', `showWhatsNew()`, '#whatsNew');
await evl(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
await sleep(100);
await auditScope('palette', '#palette');
await evl(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
// Close/Esc per window
for (const w of ['winHero', 'winCube', 'winRunes', 'winPortal', 'winSettings']) {
  await loadAndSeed(true);
  await evl(`toggleWin('${w}')`); await sleep(80);
  const opened = await evl(`document.getElementById('${w}').classList.contains('open')`);
  await evl(`document.querySelector('#${w} .winClose, #${w} [onclick*=closeWin]')?.click()`);
  await sleep(80);
  const closedByX = await evl(`!document.getElementById('${w}').classList.contains('open')`);
  await evl(`toggleWin('${w}')`); await sleep(80);
  await evl(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(80);
  const closedByEsc = await evl(`!document.getElementById('${w}').classList.contains('open')`);
  results.push({ phase: 'close-esc', label: w, oc: '', outcome: `open=${opened} x=${closedByX} esc=${closedByEsc}`, errors: drainErrors() });
}
// Easter egg codes via Watch referral field (fresh, not seeded-owned)
await evl(`localStorage.clear()`); await loadAndSeed(false);
await evl(`document.getElementById('whatsNew').classList.remove('open');setTab('watch')`);
for (const code of ['WOOF', 'BANANA', 'WOOF']) {
  await evl(`document.getElementById('refCode').value='${code}';applyRefCode()`);
  await sleep(80);
  const st = await evl(`JSON.stringify({owned:S.skinOwned,choice:S.skinChoice})`);
  results.push({ phase: 'easter-egg', label: 'code ' + code, oc: 'applyRefCode()', outcome: st, errors: drainErrors() });
}
// Explicit assertions for selection/scroll clicks the diff snapshot can't see
await loadAndSeed(true);
for (const t of ['skills', 'formation', 'gear']) {
  await evl(`toggleWin('winHero');if(!document.getElementById('winHero').classList.contains('open'))toggleWin('winHero');document.querySelector('#heroNav [data-tab="${t}"]').click()`);
  await sleep(80);
  const ok = await evl(`_heroTab==='${t}'`);
  results.push({ phase: 'explicit', label: 'heroTab ' + t, oc: 'heroTab()', outcome: ok ? 'changed' : 'NO-OP', errors: drainErrors() });
}
await evl(`toggleWin('winCube');if(!document.getElementById('winCube').classList.contains('open'))toggleWin('winCube')`);
for (const sec of ['cubeGrid', 'reroll', 'dropRates']) {
  await evl(`secGo('winCube','${sec}')`); await sleep(60);
  const ok = await evl(`document.getElementById('${sec}').style.outline.includes('solid')`);
  results.push({ phase: 'explicit', label: 'secGo ' + sec, oc: 'secGo()', outcome: ok ? 'changed' : 'NO-OP', errors: drainErrors() });
}
await evl(`toggleWin('winRunes');if(!document.getElementById('winRunes').classList.contains('open'))toggleWin('winRunes')`);
for (const k of ['dmg', 'crit', 'haste', 'gold', 'xp', 'slot2', 'slot3', 'autochest']) {
  const has = await evl(`!!document.querySelector('#winRunes [onclick*="runePick(\\'${k}\\')"]')`);
  if (!has) continue;
  await evl(`document.querySelector('#winRunes [onclick*="runePick(\\'${k}\\')"]').click()`); await sleep(60);
  const ok = await evl(`_runeSel==='${k}'`);
  results.push({ phase: 'explicit', label: 'runePick ' + k, oc: 'runePick()', outcome: ok ? 'changed' : 'NO-OP', errors: drainErrors() });
}
// Destructive last: prestige + reset (confirm stubbed true; reset reloads)
await loadAndSeed(true);
await evl(`toggleWin('winPortal')`); await sleep(80);
{
  const before = await evl(`__snap()`); drainErrors();
  await evl(`prestige()`); await sleep(100);
  const after = await evl(`__snap()`);
  results.push({ phase: 'destructive', label: 'Prestige', oc: 'prestige()', outcome: after.state !== before.state ? 'changed' : 'NO-OP', errors: drainErrors() });
}
// Fresh-save pass: locked/insufficient states should give feedback, not errors
await evl(`localStorage.clear()`); await loadAndSeed(false); await evl(`document.getElementById('whatsNew').classList.remove('open')`);
await evl(HELPERS);
await auditScope('fresh-main', 'body');
await evl(`toggleWin('winRunes')`); await sleep(80);
await auditScope('fresh-runes', '#winRunes');
await evl(`toggleWin('winPortal')`); await sleep(80);
await auditScope('fresh-portal', '#winPortal');

// ---------- report ----------
const byOutcome = {};
for (const r of results) byOutcome[r.outcome] = (byOutcome[r.outcome] || 0) + 1;
const problems = results.filter(r => r.outcome === 'NO-OP' || r.errors.length || /gone|error/.test(r.outcome));
console.log(`CLICK AUDIT: ${results.length} clicks`);
console.log('outcomes:', JSON.stringify(byOutcome));
if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 1));
else {
  for (const r of problems) console.log(`  [${r.phase}] ${r.label} (${r.oc}) -> ${r.outcome}${r.errors.length ? ' ERRORS: ' + r.errors.join(' | ') : ''}`);
  if (!problems.length) console.log('  no problems');
}
chrome.kill();
process.exit(problems.some(r => r.errors.length) ? 1 : 0);
