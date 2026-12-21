// ORBIT 0.20.1 boss-once seeded headless playtest (CDP).
// Headless frontend only — native Windows + live Supabase unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'boss201'); mkdirSync(outDir, { recursive: true });
const PORT = 9353;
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
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};
async function nav(u,wait=2600){ await send('Page.navigate',{url:u}); await sleep(wait); }


await nav(url);
check('boot epoch 1 no reset', await evl(`S.epoch===1 && !document.getElementById('resetModal').classList.contains('open')`));
// Throne: maxStage14, portal 0/1, one kill unlocks 15
let r=await evl(`(()=>{S.entropyDown=1;S.throneDown=0;S.maxStage=14;S.stage=14;S.mapKills=7;S.kills=500;S.partyHp=S.partyMax;renderPortal();let nodes=[...document.querySelectorAll('#portalMap .pnode')];let before={small:nodes[14].querySelector('small').textContent,title:nodes[14].title,locked16:nodes[15].title};kill();renderPortal();nodes=[...document.querySelectorAll('#portalMap .pnode')];let after={maxStage:S.maxStage,throneDown:S.throneDown,small:nodes[14].querySelector('small').textContent};setStage(15);return{before,after,stage:S.stage}})()`);
check('throne node 0/1 + boss tooltip', r.before.small==='0/1'&&/defeat the boss once/.test(r.before.title), JSON.stringify(r.before));
check('locked Map16 tooltip boss once', /defeat the Map 15 boss once/.test(r.before.locked16), r.before.locked16);
check('throne 1 kill unlocks Map16', r.after.maxStage===15&&r.after.throneDown===1&&r.stage===15, JSON.stringify(r.after));
check('throne node ✓ after', r.after.small==='✓');
// Entropy same
r=await evl(`(()=>{S.entropyDown=0;S.maxStage=9;S.stage=9;S.mapKills=3;renderPortal();let n=[...document.querySelectorAll('#portalMap .pnode')];let b={small:n[9].querySelector('small').textContent,title:n[9].title};kill();renderPortal();n=[...document.querySelectorAll('#portalMap .pnode')];return{b,maxStage:S.maxStage,small:n[9].querySelector('small').textContent}})()`);
check('entropy 0/1 -> 1 kill unlocks Map11, ✓', r.b.small==='0/1'&&r.maxStage===10&&r.small==='✓', JSON.stringify(r));
// trash map still 25
r=await evl(`(()=>{S.maxStage=4;S.stage=4;S.mapKills=24;kill();let a=S.maxStage;S.stage=5;S.mapKills=0;for(let i=0;i<24;i++)kill();let b=S.maxStage;kill();return{a,b,c:S.maxStage}})()`);
check('trash map 25th kill unlocks, 24 does not', r.a===5&&r.b===5&&r.c===6, JSON.stringify(r));
// boss farm repeat does not advance/require
r=await evl(`(()=>{S.entropyDown=1;S.maxStage=10;S.stage=9;S.mapKills=0;kill();kill();return{maxStage:S.maxStage,mapKills:S.mapKills}})()`);
check('boss refarm no mapKills advance', r.maxStage===10&&r.mapKills===0, JSON.stringify(r));
// screenshot portal at throne frontier
await evl(`S.throneDown=0;S.entropyDown=1;S.maxStage=14;S.stage=14;S.seen201=1;document.getElementById('whatsNew').classList.remove('open');document.getElementById('victory').classList.remove('open');document.getElementById('bossBanner').classList.remove('open');S.enemyHp=S.enemyMax;toggleWin('winPortal');renderPortal();sync()`);
await sleep(600); await shot('01-portal-boss-0of1.png');
// stuck save unstick on load: seed epoch1 throneDown maxStage14
await evl(`(()=>{let sv=JSON.parse(localStorage.getItem('orbit-save'));sv.S.throneDown=1;sv.S.entropyDown=1;sv.S.maxStage=14;sv.S.stage=14;sv.S.epoch=1;sv.S.seen201=1;sv.t=Date.now();localStorage.setItem('orbit-save',JSON.stringify(sv));return 1})()`);
await nav(url);
r=await evl(`({maxStage:S.maxStage,epoch:S.epoch})`);
check('stuck throneDown save unsticks to 15 on load, epoch stays 1', r.maxStage===15&&r.epoch===1, JSON.stringify(r));
check('no JS errors', errors.length===0, errors.join(' | ').slice(0,300));
const fails=results.filter(x=>!x[1]);
console.log(`\n${results.length-fails.length}/${results.length} passed`);
chrome.kill(); process.exit(fails.length?1:0);
