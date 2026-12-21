// ORBIT 0.14.0 seeded headless playtest (CDP, same pattern as click-audit).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'balance140'); mkdirSync(outDir, { recursive: true });
const PORT = 9341;
function findChrome(){ if(process.env.CHROME) return process.env.CHROME;
  const base=join(homedir(),'.cache','ms-playwright');
  if(existsSync(base)) for(const d of readdirSync(base)) for(const rel of ['chrome-headless-shell-linux64/chrome-headless-shell','chrome-linux/chrome']){
    const p=join(base,d,rel); if(existsSync(p)) return p; } return 'chromium'; }
const chrome = spawn(findChrome(), ['--headless','--disable-gpu','--no-sandbox',`--remote-debugging-port=${PORT}`,'--window-size=1440,1000','about:blank'], {stdio:'ignore'});
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let ws, seq=0; const pending=new Map(), errors=[];
async function connect(){ for(let i=0;i<50;i++){ try{
  const r=await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'});
  const t=await r.json(); ws=new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej}); return;
 }catch{ await sleep(200);} } throw new Error('chrome no start'); }
await connect();
ws.onmessage=ev=>{ const m=JSON.parse(ev.data);
  if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}
  if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description||'exc');
  if(m.method==='Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog',{accept:true}); };
function send(method,params={}){ return new Promise(res=>{const id=++seq;pending.set(id,res);ws.send(JSON.stringify({id,method,params}));}); }
async function evl(expr){ const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
  if(r.result?.exceptionDetails) throw new Error('eval: '+(r.result.exceptionDetails.exception?.description||expr.slice(0,100)));
  return r.result?.result?.value; }
async function shot(name){ const r=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(outDir,name), Buffer.from(r.result.data,'base64')); console.log('shot',name); }
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};

async function loadFresh(){ await send('Page.navigate',{url}); await sleep(2500);
  await evl(`localStorage.clear()`); await send('Page.navigate',{url}); await sleep(3000); }

// 1 fresh inventory owned-only + starter bow equipped
await loadFresh();
let r=await evl(`(()=>{closeWhatsNew&&closeWhatsNew();toggleWin('winHero');return {inv:[...document.querySelectorAll('#inventory .item')].map(b=>b.dataset.item),
  inv2:[...document.querySelectorAll('#inventory2 .item')].map(b=>b.dataset.item),
  loot:S.loot, equipped:S.heroSlots, stage:S.stage, hp:S.partyHp}})()`);
console.log('fresh',JSON.stringify(r));
check('fresh inventory = starter bow only', JSON.stringify(r.inv)==='["nebula_bow"]', JSON.stringify(r.inv));
await shot('01-fresh-hero-inventory.png');

// 2 unowned equip blocked, wrong-class blocked, universal ok, loot drop NEW
r=await evl(`(()=>{let log0=document.getElementById('log').textContent;
  equipItem('starfall_bow'); let unownedBlocked=!Object.values(S.heroSlots[2]||{}).includes('starfall_bow');
  grantLoot('void_sword','test'); let newBadge=!!(S.newLoot||{}).void_sword;
  S.selHero=2; equipItem('void_sword'); let wrongClassBlocked=S.heroSlots[2].weapon=='nebula_bow';
  grantLoot('ring','test'); S.heroLv[2]=5; equipItem('ring'); let ringOk=S.heroSlots[2].ring=='ring';
  grantLoot('comet_bow','test'); equipItem('comet_bow'); let bowOk=S.heroSlots[2].weapon=='comet_bow';
  refreshInventory();
  return {unownedBlocked,newBadge,wrongClassBlocked,ringOk,bowOk,
    inv:[...document.querySelectorAll('#inventory .item')].map(b=>b.dataset.item),
    log:document.getElementById('log').textContent.slice(0,400)}})()`);
console.log('equip',JSON.stringify(r));
check('unowned equip blocked',r.unownedBlocked); check('loot NEW badge',r.newBadge);
check('wrong-class blocked (Knight sword on Ranger)',r.wrongClassBlocked);
check('universal ring equips',r.ringOk); check('owned class bow equips',r.bowOk);
await shot('02-loot-inventory.png');

// 3 wipe: solo fresh-ish on Map6 low HP -> retreat Map5, HP 50%, mapKills reset
r=await evl(`(()=>{S.runes.slot2=0;S.runes.slot3=0;S.formation=[0,1,2];S.maxStage=5;S.mapKills=17;setStage(5,true);
  S.partyHp=30;partyHit(9999);return {stage:S.stage,hp:S.partyHp,max:S.partyMax,mapKills:S.mapKills,wipes:S.wipes}})()`);
console.log('wipe',JSON.stringify(r));
check('wipe retreats a map + 50% HP + progress reset', r.stage==4&&r.mapKills==0&&Math.abs(r.hp-r.max*.5)<2, JSON.stringify(r));
await sleep(600); await shot('03-after-wipe.png');

// 4 slot prices
r=await evl(`(()=>{S.coins=11999;buySlot(2);let blocked=!S.runes.slot2;S.coins=12000;buySlot(2);
  return {blocked,slot2:!!S.runes.slot2,coins:S.coins,
   labels:document.body.textContent.includes('12,000'),old:document.body.textContent.includes('25,000')}})()`);
console.log('slots',JSON.stringify(r));
check('slot2 costs 12000',r.blocked&&r.slot2&&r.coins==0); check('slot labels updated, old gone',r.labels&&!r.old);

// 5 solo Lv60 vs Map15 boss should be losing (simulate hits vs TTK via formulas in-page)
r=await evl(`(()=>{S.formation=[0,1,2];S.runes.slot2=0;S.runes.slot3=0;S.heroLv[2]=60;S.selHero=2;
  grantLoot('starfall_bow','test');equipItem('starfall_bow');
  let dps=heroDps(2);let out={};
  for(const s of [9,14,19]){S.stage=s;out['map'+(s+1)]={dps,ttk:Math.round(stages[s][3]/(dps*1.35)*1.25),dmg:enemyDmg(),hp:stages[s][3]}}
  return out})()`);
console.log('solo60',JSON.stringify(r));
check('solo Lv60 boss TTK long (wipe per sim)', r.map15.ttk>40&&r.map20.ttk>120, JSON.stringify(r));

// 6 Map20 boss screenshot main + strip, Slayer galactic fielded
await evl(`(()=>{S.runes.slot2=1;S.runes.slot3=1;S.owned={3:1,4:1,5:1};S.formation=[5,1,2];
  S.skinOwned={5:{galactic:1}};S.skinChoice={5:'galactic'};S.skins={5:1};
  S.heroLv={0:48,1:48,2:48,3:48,4:48,5:48};S.maxStage=19;S.entropyDown=1;S.throneDown=1;
  S.partyHp=S.partyMax;setStage(19,true);sync();return S.stage})()`);
await sleep(2500); await shot('04-map20-first-drift-main.png');
r=await evl(`(()=>{let c=document.getElementById('game');return {stage:S.stage,enemyHp:S.enemyHp,enemyMax:S.enemyMax}})()`);
console.log('map20',JSON.stringify(r));
// strip page
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:240,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(3000);
await evl(`localStorage.removeItem('orbit-save')`);
await evl(`(()=>{try{applyMirror({t:Date.now()+1e9,S:{stage:19,formation:[5,1,2],kills:4000,coins:12345,chests:3,level:20,partyHp:2000,partyMax:2400,shield:0,ult:60,enemyHp:30000,enemyMax:42204,enemyX:880,combo:3,autoCombat:true,skinChoice:{5:'galactic'},skinOwned:{5:{galactic:1}},skins:{5:1},runes:{slot2:1,slot3:1},heroLv:{5:48,1:48,2:48},entropyDown:1,throneDown:1,maxStage:19},attackT:[0,0,0,0,0,0]})}catch(e){return 'err '+e.message}return 'ok'})()`);
await sleep(1800); await shot('05-map20-strip.png');
let stripWrites=await evl(`(()=>localStorage.getItem('orbit-save'))()`);
check('strip writes no orbit-save',!stripWrites);
await sleep(1200); await shot('05b-map20-strip-frame2.png');
await send('Emulation.clearDeviceMetricsOverride');

// 7 cube owned-only
await loadFresh();
r=await evl(`(()=>{toggleWin('winCube');renderCube();return {pool:window._cubePool,
  tray:document.getElementById('cubeGrid').textContent.slice(0,120)}})()`);
console.log('cube fresh',JSON.stringify(r));
check('cube pool owned-only (starter bow)', JSON.stringify(r.pool)==='["nebula_bow"]', JSON.stringify(r.pool));
await shot('06-cube-owned-only.png');

console.log('\nERRORS',errors.length,errors.slice(0,5));
const fails=results.filter(x=>!x[1]);
console.log(`\n${results.length-fails.length}/${results.length} checks passed`);
chrome.kill(); process.exit(fails.length||errors.length?1:0);
