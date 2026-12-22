// ORBIT 0.26.0 art consistency seeded headless playtest (CDP).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'art260'); mkdirSync(outDir, { recursive: true });
const PORT = 9386;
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
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok]);console.log((ok?'PASS':'FAIL'),name,detail);};
await send('Page.navigate',{url:'file://'+join(root,'dist','index.html')+'?throne=1'}); await sleep(4000);
check('version 0.26.0 epoch1', await evl(`ORBIT_VERSION==='0.26.0'&&S.epoch===1`), await evl(`ORBIT_VERSION`));
check('stage14 throne', await evl(`S.stage===14`));
check('throne sheet loaded 768', await evl(`(()=>{let i=img('assets/rigs/throne_boss_sheet.png');return i.complete&&i.naturalWidth===768})()`));
await evl(`S.pets={gremlin:1,wisp:1,golem:1};S.pet=1;S.petShown='gremlin';sync()`);
await sleep(1200); await shot('01-throne-main-pet.png');
check('pet img loaded', await evl(`(()=>{let i=img('assets/pets/pet-coin.png');return i.complete&&i.naturalWidth===256})()`));
check('square skill icon', await evl(`new Promise(r=>{let i=new Image();i.onload=()=>r(i.naturalWidth===i.naturalHeight);i.onerror=()=>r(false);i.src=assetSrc('assets/skills/arrow_rain.png')})`));
await evl(`setStage(0,true);sync()`); await sleep(1000); await shot('02-act1-bg-cover.png');
await send('Page.navigate',{url:'file://'+join(root,'dist','index.html')+'?strip=1'}); await sleep(3000);
await shot('03-strip.png');
check('no JS errors', errors.length===0, errors.join(';').slice(0,200));
console.log(results.filter(r=>r[1]).length+'/'+results.length);
chrome.kill(); process.exit(results.every(r=>r[1])?0:1);
