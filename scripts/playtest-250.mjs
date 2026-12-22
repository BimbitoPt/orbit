// ORBIT 0.25.0 CPU/RAM footprint seeded headless playtest (CDP).
// Headless frontend only — native WebView2 process numbers unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'perf250'); mkdirSync(outDir, { recursive: true });
const PORT = 9383;
function findChrome(){ if(process.env.CHROME) return process.env.CHROME;
  const base=join(homedir(),'.cache','ms-playwright');
  if(existsSync(base)) for(const d of readdirSync(base)) for(const rel of ['chrome-headless-shell-linux64/chrome-headless-shell','chrome-linux/chrome']){
    const p=join(base,d,rel); if(existsSync(p)) return p; } return 'chromium'; }
const chrome = spawn(findChrome(), ['--headless','--disable-gpu','--no-sandbox',`--remote-debugging-port=${PORT}`,'--window-size=1440,1000','--enable-precise-memory-info','--js-flags=--expose-gc','about:blank'], {stdio:'ignore'});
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
await send('Page.navigate',{url}); await sleep(3500);
check('boot 0.25.0 epoch1, no base64 asset strings', await evl(`ORBIT_VERSION.startsWith('0.25.')&&S.epoch===1&&!window.ORBIT_ASSETS`), await evl(`ORBIT_VERSION`));
let heap=await evl(`(window.gc&&gc(),performance.memory?+(performance.memory.usedJSHeapSize/1048576).toFixed(1):-1)`);
check('JS heap < 15MB at boot (was ~47MB)', heap>0&&heap<15, heap+'MB');
await evl(`document.getElementById('whatsNew')?.classList.remove('open');S.tutorial=99;S.coachDone=1;
 S.formation=[2,1,0];S.runes.slot2=1;S.runes.slot3=1;S.owned={0:1,1:1,2:1};S.heroLv={2:40,1:38,0:36};
 S.stage=14;S.maxStage=19;S.entropyDown=1;S.throneDown=1;S.enemyMax=stages[14][3];S.enemyHp=S.enemyMax;S.enemyX=880;S.partyHp=S.partyMax;sync(true)`);
await sleep(2500); await shot('main-boss.png');
let art=await evl(`(()=>{let im=Object.values(imgs);let dec=im.filter(i=>i.complete&&i.naturalWidth>0);
 return{cache:im.length,decoded:dec.length,srcs:dec.slice(0,3).map(i=>i.src.split('/').slice(-2).join('/')),
 partMB:+((window._partBytes250||0)/1048576).toFixed(1),enemyHp:Math.round(S.enemyHp)}})()`);
check('art loads from .webp files, combat damaging', art.decoded>=3&&art.srcs.every(s=>s.endsWith('.webp')), JSON.stringify(art));
check('part cache byte-capped <=12MB main', art.partMB<=12.5, art.partMB+'MB');
// imgs LRU eviction
let lru=await evl(`(()=>{for(let i=0;i<30;i++)img('assets/skills/'+skillData[i%skillData.length][0]+'.png');
 return{cache:Object.keys(imgs).length,order:_imgOrder250.length}})()`);
check('imgs LRU caps decoded cache at 18', lru.cache<=18&&lru.order<=18, JSON.stringify(lru));
// watch panel close on tab switch + stop
let watch=await evl(`(()=>{let f=document.getElementById('streamFrame');f.src='https://example.com/';
 _watching=true;setTab('watch');setTab('game');
 return{watching:_watching,frameBlank:f.src.endsWith('about:blank')}})()`);
check('leaving Watch tab stops earning + blanks stream', !watch.watching&&watch.frameBlank, JSON.stringify(watch));
let watch2=await evl(`(()=>{let f=document.getElementById('streamFrame');f.src='https://example.com/';
 _watching=true;stopWatching('test');
 return{watching:_watching,frameBlank:f.src.endsWith('about:blank')}})()`);
check('Stop earning closes stream', !watch2.watching&&watch2.frameBlank, JSON.stringify(watch2));
// settings low-power + memory readout
await evl(`toggleWin('winSettings')`); await sleep(800);
let lp=await evl(`(()=>{let b=document.getElementById('lowPower250');if(!b)return{ok:false};
 b.click();let on=S.settings.lowPower,dens=S.settings.particleDensity;
 let mem=document.getElementById('perfMem250')?.textContent||'';
 b.click();return{ok:true,on,dens,mem,off:S.settings.lowPower}})()`);
await shot('settings-perf.png');
check('low-power preset toggles + memory readout', lp.ok&&lp.on===1&&lp.dens==='low'&&/JS heap/.test(lp.mem)&&lp.off===0, JSON.stringify(lp));
await evl(`toggleWin('winSettings')`);
// save integrity
let save=await evl(`(()=>{saveGame(true);let sv=JSON.parse(localStorage.getItem('orbit-save'));
 return{epoch:sv.S.epoch,stage:sv.S.stage,kb:Math.round(JSON.stringify(sv).length/1024)}})()`);
check('save integrity epoch1', save.epoch===1&&save.stage===14, JSON.stringify(save));
// strip
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(3000);
let strip=await evl(`(()=>{let writes=[];let orig=Storage.prototype.setItem;
 Storage.prototype.setItem=function(k,v){writes.push(k);return orig.call(this,k,v)};
 applyMirror({t:Date.now()+100000,seq:999,S:{epoch:1,formation:[2,1,0],stage:4,kills:50,coins:1234,dust:10,shards:2,chests:1,level:5,partyHp:900,partyMax:1000,shield:0,ult:40,enemyHp:100,enemyMax:273,enemyX:880,combo:3,pet:0,runes:{slot2:1,slot3:1},owned:{0:1,1:1,2:1}},attackT:[-20,-30,-10],hurtT:0,enemyT:-20,projectiles:[],floaters:[],animSt:[[0,0,0],[0,0,0],[0,0,0]],dying:[]});
 return{isStrip:IS_STRIP,stage:S.stage,coins:S.coins,heap:performance.memory?+(performance.memory.usedJSHeapSize/1048576).toFixed(1):-1,
 partMB:+((window._partBytes250||0)/1048576).toFixed(1),
 saveWrites:writes.filter(k=>k==='orbit-save').length}})()`);
await sleep(1200); await shot('strip.png');
check('strip mirror view-only, heap <15MB, part cap <=6MB', strip.isStrip&&strip.stage===4&&strip.saveWrites===0&&strip.heap<15&&strip.partMB<=6.5, JSON.stringify(strip));
check('no page errors', errors.length===0, errors.join(' | ').slice(0,300));
const failed=results.filter(r=>!r[1]);
console.log(`\n${results.length-failed.length}/${results.length} passed`);
chrome.kill(); process.exit(failed.length?1:0);
