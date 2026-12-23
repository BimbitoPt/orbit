// ORBIT golden parity traces (P0 0.26.4; hardened P1 batch 1, 0.26.5).
// Seeded deterministic runs in headless Chromium: virtual clock, fixed seed,
// synchronous tick loop (no rAF/interval interleaving). Fixtures in
// tests/parity-traces.json are what the Rust orbit-core (P1) must replay.
// Usage: node scripts/parity-trace.mjs [--write]   (default: verify vs fixtures, run twice)
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const write = process.argv.includes('--write');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixturePath = join(root, 'tests', 'parity-traces.json');
const outDir = join(homedir(), 'workspace', 'orbit-native', 'parity265'); mkdirSync(outDir, { recursive: true });
const profile = '/tmp/orbit265-profile'; rmSync(profile, { recursive: true, force: true });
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
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};` });
const url = 'file://' + join(root, 'dist', 'index.html');
await send('Page.navigate', { url }); await sleep(2500);

// In-page scenario runner: virtual clock + seed + synchronous ticks.
// Returns canonical state subset; hashing happens in node.
const RUNNER = `
window.__parityRun=function(name){
  let vt=1767225600000; const realNow=Date.now; Date.now=()=>vt;
  // 0.26.5 harness hardening: the page runs ~2s of real-time auto-combat
  // before the scenario, stamping skillCd/_ultGainWin/_lsWin/_autoNext/
  // _bossStart with real Date.now() >> virtual vt. That froze ult gain
  // (window never reset) and cooldown-blocked every cast(0) in 0.26.4
  // fixtures. Reset every sim global outside S before seeding.
  function resetGlobals(){
    skillCd={}; _ultGainWin=0; _ultGainAmt=0; _noUltGain=false;
    window._lsWin=0; window._lsAmt=0; _autoNext=0; _autoLastCast=0;
    window._bossStart=null; _bossPhaseSeen=0; window._knightGuard=0;
    window._autoCasts=0; window._autoBySkill={}; window._benchChain=0;
    window._cubeSel=[]; window._cubeMode='fuse'; window._forgeChoices=null;
    window._pendingReroll=null; window._shotN={};
    _coinEvents=[]; _coinSessionStart=vt;
    if(typeof floaters!=='undefined')floaters.length=0;
    if(typeof particles!=='undefined')particles.length=0;
  }
  let casts=0;
  try{
    resetGlobals();
    if(name=='fresh'){
      S=freshState(); S.tutorial=99; S.coachDone=1; seedRng264(12345);
      for(let i=0;i<300;i++){ vt+=100;
        damage(25,940,300,simRng()<.1,2);
        if(i%20==19)partyHit(6);
        if((i==60||i==160)&&S.chests>0)openChest();
      }
    }else if(name=='mid'){
      S=freshState(); S.tutorial=99; S.coachDone=1;
      S.runes.slot2=1; S.runes.slot3=1; S.owned={0:1,1:1,3:1,4:1,5:1};
      S.formation=[0,1,2]; S.heroLv={0:18,1:16,2:20,3:12,4:12,5:12};
      S.level=32; S.maxStage=12; S.entropyDown=1; S.coins=50000; S.chests=6; S.kills=9000;
      seedRng264(777); setStage(9);
      for(let i=0;i<300;i++){ vt+=100;
        damage(450,940,300,simRng()<.15,2);
        if(i%15==14)partyHit(40);
        if(i%50==25&&cast(0,true))casts++;
        if(i%75==74&&S.chests>0)openChest();
      }
    }else if(name=='torment'){
      S=freshState(); S.tutorial=99; S.coachDone=1;
      S.runes.slot2=1; S.runes.slot3=1; S.owned={0:1,1:1,3:1,4:1,5:1};
      S.formation=[0,1,2]; S.heroLv={0:42,1:40,2:44,3:30,4:30,5:30};
      S.level=60; S.maxStage=19; S.entropyDown=1; S.throneDown=1; S.driftDown=1;
      S.difficulty=3; S.prestige=2; S.coins=2000000; S.chests=8; S.kills=60000;
      seedRng264(424242); setStage(19);
      for(let i=0;i<300;i++){ vt+=100;
        damage(6000,940,300,simRng()<.2,2);
        if(i%10==9)partyHit(25);
        if(i%60==59&&S.chests>0)openChest();
        if(i==200)prestige();
      }
    }else if(name=='cube'){
      S=freshState(); S.tutorial=99; S.coachDone=1;
      S.runes.slot2=1; S.runes.slot3=1; S.owned={0:1,1:1};
      S.formation=[0,1,2]; S.heroLv={0:20,1:20,2:20};
      S.level=30; S.maxStage=9; S.coins=100000; S.shards=20; S.dust=5000; S.kills=5000;
      S.inst={list:[],next:1};
      seedRng264(31337); setStage(5);
      // fuse: 3 same slot+class+rarity -> +1 rarity (smartBase + affixes)
      let a=[0,1,2].map(()=>makeInst('nebula_bow','Rare','drop'));
      window._cubeMode='fuse'; window._cubeSel=a.map(x=>x.uid); cubeFuse210();
      // synth: 3 items + 3 shards + coins -> +7 forge, cubeLv+1
      let b=[0,1,2].map(()=>makeInst('ring','Common','drop'));
      window._cubeMode='synth'; window._cubeSel=b.map(x=>x.uid); cubeFuse210();
      // targeted forge: roll 3, keep choice 1
      window._forgeCls=2; forgeRoll('weapon'); forgeChoose(1);
      // temper + reroll the fused item if it has affixes
      let fused=instList().find(x=>x.rar=='Epic');
      if(fused&&fused.pre){ temperInst(fused.uid,'pre'); }
      salvageDuplicates();
      for(let i=0;i<60;i++){ vt+=100; damage(300,940,300,simRng()<.15,2); }
    }else if(name=='auto'){
      S=freshState(); S.tutorial=99; S.coachDone=1;
      S.runes.slot2=1; S.runes.slot3=1; S.owned={0:1,1:1,3:1,4:1,5:1};
      S.formation=[0,1,2]; S.heroLv={0:18,1:16,2:20,3:12,4:12,5:12};
      S.paths={crit:3,speed:3,pierce:3,heal:3,buff:3,tank:3,void:3};
      S.passives={lifesteal:1,critdmg:1,regen:1,thorns:1,greed:1,focus:1};
      S.level=32; S.maxStage=12; S.entropyDown=1; S.coins=50000; S.chests=4; S.kills=9000;
      S.autoCombat=true; S.ult=90;
      seedRng264(555); setStage(9);
      for(let i=0;i<300;i++){ vt+=100;
        damage(450,940,300,simRng()<.15,2);
        if(i%15==14)partyHit(40);
        autoTick(); // 250ms scheduler driven at 100ms virtual steps
        if(i%75==74&&S.chests>0)openChest();
      }
    }else if(name=='offline'){
      S=freshState(); S.tutorial=99; S.coachDone=1;
      S.runes.slot2=1; S.runes.slot3=1; S.runes.gold=10; S.owned={0:1,1:1};
      S.formation=[0,1,2]; S.heroLv={0:20,1:20,2:20};
      S.level=30; S.maxStage=12; S.entropyDown=1; S.prestige=1;
      S.coins=10000; S.kills=8000;
      seedRng264(999); setStage(9);
      grantOffline(3600);        // 1h
      grantOffline(8*3600);      // 8h
      grantOffline(100*3600);    // diminishing + coin cap
      grantOffline(60);          // below threshold: no-op
      for(let i=0;i<60;i++){ vt+=100; damage(300,940,300,simRng()<.15,2); }
    }else throw new Error('unknown scenario '+name);
    const r2=v=>Math.round(v*100)/100;
    return JSON.stringify({
      scenario:name, rngState:window.__orbitRngState(),
      kills:S.kills, coins:Math.round(S.coins), shards:Math.round(S.shards), dust:Math.round(S.dust),
      chests:S.chests, stage:S.stage, maxStage:S.maxStage, mapKills:S.mapKills||0,
      level:S.level, xp:Math.round(S.xp), partyHp:r2(S.partyHp), enemyHp:r2(S.enemyHp),
      combo:S.combo, ult:r2(S.ult||0), prestige:S.prestige||0, difficulty:S.difficulty||0,
      casts:casts, autoCasts:window._autoCasts||0,
      cubeLv:S.cubeLv||1, forgeBonus:S.forgeBonus||0,
      heroLv:S.heroLv, loot:S.loot||{},
      inst:(S.inst&&S.inst.list||[]).map(x=>[x.base,x.rar,x.pre,x.suf,x.eq==null?null:x.eq]),
    });
  }finally{ Date.now=realNow; }
};`;
// reload per scenario: clean globals, like a fresh Rust process in P1
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])]));
  return v;
}
async function runAll() {
  const out = {};
  for (const name of ['fresh', 'mid', 'torment', 'cube', 'auto', 'offline']) {
    await send('Page.navigate', { url }); await sleep(2200);
    await evl(RUNNER);
    const state = JSON.parse(await evl(`window.__parityRun('${name}')`));
    const hash = createHash('sha256').update(JSON.stringify(canon(state))).digest('hex');
    out[name] = { hash, state };
    console.log(name, hash.slice(0, 16), 'kills', state.kills, 'coins', state.coins, 'ult', state.ult, 'casts', state.casts, 'autoCasts', state.autoCasts, 'loot', Object.keys(state.loot).length, 'inst', state.inst.length, 'prestige', state.prestige);
  }
  return out;
}
const run1 = await runAll();
const run2 = await runAll();
let fails = 0;
for (const name of Object.keys(run1)) {
  const same = run1[name].hash === run2[name].hash;
  console.log(same ? 'PASS' : 'FAIL', name, 'reproducible twice');
  if (!same) { fails++;
    for (const k of Object.keys(run1[name].state))
      if (JSON.stringify(run1[name].state[k]) !== JSON.stringify(run2[name].state[k]))
        console.log('  diff', k, JSON.stringify(run1[name].state[k]).slice(0,200), 'vs', JSON.stringify(run2[name].state[k]).slice(0,200));
  }
}
if (write) {
  mkdirSync(join(root, 'tests'), { recursive: true });
  writeFileSync(fixturePath, JSON.stringify({ version: '0.26.5', rng: 'mulberry32 simRng/visRng', note: 'P1 batch1 harness hardening: sim globals reset (0.26.4 cast/ult contamination), cube/auto/offline scenarios added; see docs/parity-p1-batch1.md', traces: run1 }, null, 1) + '\n');
  console.log('fixtures written', fixturePath);
} else {
  const fx = JSON.parse(readFileSync(fixturePath, 'utf8'));
  for (const name of Object.keys(run1)) {
    const ok = fx.traces[name] && fx.traces[name].hash === run1[name].hash;
    console.log(ok ? 'PASS' : 'FAIL', name, 'matches fixture', fx.traces[name]?.hash?.slice(0, 16));
    if (!ok) fails++;
  }
}
// seeded screenshot for eyeball check
await send('Page.navigate', { url: url + '?seed=12345' }); await sleep(2500);
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(outDir, 'seeded-main.png'), Buffer.from(shot.result.data, 'base64'));
console.log('shot seeded-main.png');
console.log(errors.length ? 'FAIL' : 'PASS', 'zero JS errors', errors.join(' | ').slice(0, 300));
if (errors.length) fails++;
console.log(fails ? `RESULT FAIL (${fails})` : 'RESULT PASS');
chrome.kill(); process.exit(fails ? 1 : 0);
