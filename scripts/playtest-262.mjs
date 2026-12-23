// ORBIT 0.26.2 CPU/RAM + title headless playtest (CDP, persistent profile).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(homedir(),'workspace','orbit-native','perf262'); mkdirSync(outDir,{recursive:true});
const profile='/tmp/orbit262-profile'; rmSync(profile,{recursive:true,force:true});
const PORT=9388;
function findChrome(){ if(process.env.CHROME) return process.env.CHROME;
  const base=join(homedir(),'.cache','ms-playwright');
  if(existsSync(base)) for(const d of readdirSync(base)) for(const rel of ['chrome-headless-shell-linux64/chrome-headless-shell','chrome-linux/chrome']){
    const p=join(base,d,rel); if(existsSync(p)) return p; } return 'chromium'; }
const chrome=spawn(findChrome(),['--headless','--disable-gpu','--no-sandbox',`--remote-debugging-port=${PORT}`,'--window-size=1440,1000',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws,seq=0;const pending=new Map(),errors=[];
async function connect(){for(let i=0;i<50;i++){try{
  const r=await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'});
  const t=await r.json();ws=new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej});return;
 }catch{await sleep(200);}}throw new Error('chrome no start');}
await connect();
ws.onmessage=ev=>{const m=JSON.parse(ev.data);
  if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}
  if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails?.exception?.description||'exc');
  if(m.method==='Page.javascriptDialogOpening')send('Page.handleJavaScriptDialog',{accept:true});};
function send(method,params={}){return new Promise(res=>{const id=++seq;pending.set(id,res);ws.send(JSON.stringify({id,method,params}));});}
async function evl(expr){const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
  if(r.result?.exceptionDetails)throw new Error('eval: '+(r.result.exceptionDetails.exception?.description||expr.slice(0,160)));
  return r.result?.result?.value;}
async function shot(name){const r=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(outDir,name),Buffer.from(r.result.data,'base64'));console.log('shot',name);}
const results=[];const check=(n,ok,d='')=>{results.push([n,ok]);console.log(ok?'PASS':'FAIL',n,d);};
await send('Page.enable');await send('Runtime.enable');await send('Performance.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const measure=`(()=>{let dec=0,n=0;for(let k in imgs){let im=imgs[k];if(im.naturalWidth){dec+=im.naturalWidth*im.naturalHeight*4;n++}}
 let dom=[...document.images].filter(i=>i.naturalWidth);let domMB=dom.reduce((a,i)=>a+i.naturalWidth*i.naturalHeight*4,0)/1048576;
 return JSON.stringify({title:document.title,ver:ORBIT_VERSION,fps:Math.round(window._fps230||0),
  heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/104857.6)/10:null,
  imgs:n,decodedMB:Math.round(dec/104857.6)/10,domImgs:dom.length,domDecodedMB:Math.round(domMB*10)/10,
  partMB:Math.round((window._partBytes250||0)/104857.6)/10,partN:(typeof _partCache!=='undefined'?_partCache.size:0),
  kills:S.kills,stage:S.stage,frame:Math.round(frame),
  gameCanvas:[document.getElementById('game').width,document.getElementById('game').height],
  dockCanvas:[document.getElementById('dockCanvas').width,document.getElementById('dockCanvas').height],
  stripFrames:window._s190?window._s190.frames:0})})()`;
async function perfMetrics(){const r=await send('Performance.getMetrics');const o={};
  for(const m of r.result.metrics)o[m.name]=m.value;return o;}
// fresh launch + seed mid-game
await send('Page.navigate',{url});await sleep(2500);
check('title version matches ORBIT_VERSION',await evl(`document.title.includes(ORBIT_VERSION)`),await evl(`document.title+' vs '+ORBIT_VERSION`));
await evl(`(()=>{S.runes.slot2=1;S.runes.slot3=1;S.owned={0:1,1:1,3:1,4:1,5:1};S.formation=[0,1,2];
 S.heroLv={0:18,1:16,2:20,3:12,4:12,5:12};S.level=32;S.maxStage=14;S.stage=12;S.entropyDown=1;
 S.coins=50000;S.kills=9000;S.tutorial=99;S.seen261=1;if(S.seen262!==undefined)S.seen262=1;
 setStage(12);saveGame(true);return 1})()`);
await send('Page.navigate',{url});await sleep(3000);
let m0=await perfMetrics();let s0=JSON.parse(await evl(measure));
await sleep(10000);
let m1=await perfMetrics();let s1=JSON.parse(await evl(measure));
console.log('MAIN before',JSON.stringify(s0));console.log('MAIN after10s',JSON.stringify(s1));
console.log('MAIN cpu10s script+task s',((m1.ScriptDuration-m0.ScriptDuration)).toFixed(2),((m1.TaskDuration-m0.TaskDuration)).toFixed(2),
 'layout',m1.LayoutCount-m0.LayoutCount,'recalcStyle',m1.RecalcStyleCount-m0.RecalcStyleCount);
check('main combat ran',s1.kills>s0.kills,`kills ${s0.kills}->${s1.kills}`);
await shot('01-main.png');
// strip window (same profile, mirror via localStorage fallback)
await send('Page.navigate',{url:url+'?strip=1'});await sleep(3000);
m0=await perfMetrics();s0=JSON.parse(await evl(measure));
await sleep(10000);
m1=await perfMetrics();s1=JSON.parse(await evl(measure));
console.log('STRIP before',JSON.stringify(s0));console.log('STRIP after10s',JSON.stringify(s1));
console.log('STRIP cpu10s script+task s',((m1.ScriptDuration-m0.ScriptDuration)).toFixed(2),((m1.TaskDuration-m0.TaskDuration)).toFixed(2),
 'layout',m1.LayoutCount-m0.LayoutCount,'recalcStyle',m1.RecalcStyleCount-m0.RecalcStyleCount);
check('strip frames advanced',s1.stripFrames>s0.stripFrames,`frames ${s0.stripFrames}->${s1.stripFrames}`);
check('strip did not write save kills',await evl(`(()=>{let sv=JSON.parse(localStorage.getItem('orbit-save'));return sv&&sv.S&&sv.S.kills>=9000})()`));
await shot('02-strip.png');
check('zero JS errors',errors.length===0,errors.join(' | ').slice(0,300));
const pass=results.filter(r=>r[1]).length;
console.log(`\n${pass}/${results.length} PASS`);
chrome.kill();process.exit(pass===results.length?0:1);
