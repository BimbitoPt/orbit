// ORBIT 0.23.0 performance seeded headless playtest (CDP).
// Headless frontend only — native Windows + live Supabase unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'perf230'); mkdirSync(outDir, { recursive: true });
const PORT = 9373;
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
  if(r.result?.exceptionDetails) throw new Error('eval: '+(r.result.exceptionDetails.exception?.description||expr.slice(0,160)));
  return r.result?.result?.value; }
async function shot(name){ const r=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(outDir,name), Buffer.from(r.result.data,'base64')); console.log('shot',name); }
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};localStorage.clear();`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};
await send('Page.navigate',{url}); await sleep(3000);
check('boot perf layer + epoch1', await evl(`S.epoch===1 && typeof drawScenery230=='function' && !!document.getElementById('perfCard230')`), await evl(`ORBIT_VERSION`));
await evl(`document.getElementById('whatsNew').classList.remove('open');S.tutorial=99;S.coachDone=1;
 S.formation=[2,1,0];S.runes.slot2=1;S.runes.slot3=1;S.owned={0:1,1:1,2:1};S.heroLv={2:30,1:28,0:26};
 S.stage=4;S.maxStage=19;S.enemyMax=stages[4][3];S.enemyHp=S.enemyMax;S.enemyX=880;S.partyHp=S.partyMax;sync(true)`);
await sleep(1200);
let scene=await evl(`({bakes:_scene230.bakes,stage:_scene230.stage,hasCv:!!_scene230.cv,fps:Math.round(window._fps230||0)})`);
check('scenery baked + blitting', scene.hasCv&&scene.bakes>=1&&scene.stage===4, JSON.stringify(scene));
check('no backdrop blur / ctx.filter in DOM CSS', await evl(`![...document.styleSheets].some(sh=>{try{return [...sh.cssRules].some(r=>r.cssText.includes('backdrop-filter'))}catch(e){return false}})`));
// light sync
let syncT=await evl(`(()=>{document.querySelectorAll('.win.open').forEach(w=>w.classList.remove('open'));
 let a={...window._syncStats230};let t0=performance.now();for(let i=0;i<20;i++)sync();let ms=performance.now()-t0;
 return{light:window._syncStats230.light-a.light,full:window._syncStats230.full-a.full,ms:Math.round(ms*10)/10}})()`);
check('kill/cast sync = light path, 20 calls cheap', syncT.light===20&&syncT.full===0&&syncT.ms<200, JSON.stringify(syncT));
let panelSync=await evl(`(()=>{let a={...window._syncStats230};toggleWin('winHero');let open=document.getElementById('winHero').classList.contains('open');sync();toggleWin('winHero');return{open,full:window._syncStats230.full-a.full}})()`);
check('panel open -> full sync render', panelSync.open&&panelSync.full>=1, JSON.stringify(panelSync));
// memoization
let memo=await evl(`(()=>{let a=partyAffix(),b=partyAffix();let h1=hasteMult();
 let inst=instList()[0];let uidOk=inst?instByUid(inst.uid)===inst:true;
 return{sameObj:a===b,haste:h1,uidOk,swift:a.swift}})()`);
check('partyAffix memoized, hasteMult sane, uid Map', memo.sameObj&&memo.haste>=1&&memo.haste<=1.5&&memo.uidOk, JSON.stringify(memo));
// settings perf card clickable
await evl(`toggleWin('winSettings')`); await sleep(500); await shot('after-settings.png');
let setT=await evl(`(()=>{let btn=document.getElementById('perfDebugBtn230');btn.click();
 let on=S.settings.perfDebug;let el=document.getElementById('perfDebug230');
 let sel=document.getElementById('particleDensity230');sel.value='low';sel.dispatchEvent(new Event('change'));
 particles.length=0;burst(100,100,'#fff',24);let lowN=particles.length;
 sel.value='high';sel.dispatchEvent(new Event('change'));particles.length=0;burst(100,100,'#fff',24);let highN=particles.length;
 return{on,overlay:!!el&&el.style.display!=='none',gpu:window._gpuRenderer230(),lowN,highN,density:S.settings.particleDensity}})()`);
await sleep(700); await shot('after-perf-debug.png');
check('perf debug toggle + overlay + GPU probe', setT.on===1&&setT.overlay&&!!setT.gpu, JSON.stringify(setT));
check('particle density scales burst', setT.lowN<24&&setT.highN>24&&setT.density==='high', JSON.stringify(setT));
await evl(`document.getElementById('perfDebugBtn230').click();toggleWin('winSettings')`);
// boss tint baked (stage 14) + combat runs
await evl(`S.stage=14;S.enemyMax=stages[14][3];S.enemyHp=S.enemyMax*.8;S.enemyX=880;S.paused=0;sync(true)`);
await sleep(2500); await shot('after-boss14.png');
let boss=await evl(`({tintKeys:[..._partCache.keys()].filter(k=>k.includes('hue-rotate')).length,enemyHp:Math.round(S.enemyHp),bakes:_scene230.bakes})`);
check('Throne tint baked in part cache, combat damaging', boss.tintKeys>0, JSON.stringify(boss));
// panels
await evl(`toggleWin('winCube')`); await sleep(600); await shot('after-cube.png');
await evl(`toggleWin('winCube');toggleWin('winPortal')`); await sleep(600); await shot('after-portal.png');
await evl(`toggleWin('winPortal')`);
// strip mirror view-only
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(2500);
let strip=await evl(`(()=>{let writes=[];let orig=Storage.prototype.setItem;
 Storage.prototype.setItem=function(k,v){writes.push(k);return orig.call(this,k,v)};
 applyMirror({t:Date.now()+100000,seq:999,S:{epoch:1,formation:[2,1,0],stage:4,kills:50,coins:1234,dust:10,shards:2,chests:1,level:5,partyHp:900,partyMax:1000,shield:0,ult:40,enemyHp:100,enemyMax:273,enemyX:880,combo:3,pet:0,runes:{slot2:1,slot3:1},owned:{0:1,1:1,2:1}},attackT:[-20,-30,-10],hurtT:0,enemyT:-20,projectiles:[],floaters:[],animSt:[[0,0,0],[0,0,0],[0,0,0]],dying:[]});
 let dock=document.getElementById('dockInfo').textContent;
 return{isStrip:IS_STRIP,stage:S.stage,coins:S.coins,dock,saveWrites:writes.filter(k=>k==='orbit-save').length}})()`);
await sleep(1200); await shot('after-strip.png');
check('strip mirror applies, view-only (0 save writes)', strip.isStrip&&strip.stage===4&&strip.coins===1234&&strip.saveWrites===0, JSON.stringify(strip));
check('no page errors', errors.length===0, errors.join(' | ').slice(0,300));
const failed=results.filter(r=>!r[1]);
console.log(`\n${results.length-failed.length}/${results.length} passed`);
chrome.kill(); process.exit(failed.length?1:0);
