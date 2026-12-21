// ORBIT 0.14.1 seeded headless playtest: ultimate cooldown (CDP, same pattern as playtest-140).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'ult141'); mkdirSync(outDir, { recursive: true });
const PORT = 9342;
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

// 1 ult at 100% fires once, no self-refund, 30s cd, button shows CD
await loadFresh();
let r=await evl(`(()=>{closeWhatsNew&&closeWhatsNew();S.autoCombat=false;S.maxStage=19;S.entropyDown=1;S.throneDown=1;
  setStage(7,true);S.enemyHp=999999;S.enemyMax=1400;S.enemyX=880;S.ult=100;S.ultCdUntil=0;sync();
  let ready=document.getElementById('ultBtn').textContent;
  let fired=ultimate();let after=S.ult,cd=ultCdLeft(),btn=document.getElementById('ultBtn').textContent;
  return {ready,fired,after,cd,btn,version:ORBIT_VERSION}})()`);
console.log('fire',JSON.stringify(r));
check('version 0.14.1',r.version=='0.14.1');
check('ult fires at 100%, charge ~0 after (no self-refund)',r.fired&&r.after<1,JSON.stringify(r));
check('30s cooldown set + button countdown',r.cd>29000&&r.cd<=30000&&/Ultimate CD 30s/.test(r.btn),r.btn);
await shot('01-ult-cooldown.png');

// 2 manual blocked during cd even at 100%; ult skill slot also blocked, no skillCd eaten
r=await evl(`(()=>{S.paths.crit=3;S.ult=100;let before=S.enemyHp;let manual=ultimate();
  let viaSkill=cast(5);let skillCdSet=(skillCd[5]||0)>Date.now();
  return {manual,viaSkill,skillCdSet,ult:S.ult,enemyHpSame:S.enemyHp==before,
    log:document.getElementById('log').textContent.slice(0,200)}})()`);
console.log('blocked',JSON.stringify(r));
check('manual ult blocked during cd',!r.manual&&!r.viaSkill&&r.ult==100);
check('blocked ult does not eat skill cooldown',!r.skillCdSet);

// 3 auto does not refire during cd (boss phase2 + low HP + 100%)
r=await evl(`(()=>{S.autoCombat=true;setStage(9,true);S.enemyMax=3285;S.enemyHp=1600;S.enemyX=880;
  S.partyHp=S.partyMax*.2;S.ult=100;let cdUntil=S.ultCdUntil;_autoNext=0;autoTick();
  return {ult:S.ult,cdSame:S.ultCdUntil==cdUntil,phase:bossPhase()}})()`);
console.log('auto-cd',JSON.stringify(r));
check('auto ult does not refire during cd (phase2/low HP)',r.ult==100&&r.cdSame,JSON.stringify(r));

// 4 emergency threshold 75%: 60% no auto dump, 80% fires; then cd again
r=await evl(`(()=>{S.ultCdUntil=0;S.ult=60;_autoNext=0;autoTick();let at60=S.ult;
  S.enemyHp=1600;S.partyHp=S.partyMax*.2;S.ult=80;_autoNext=0;autoTick();return {at60,after80:S.ult,cd:ultCdLeft(),phase:bossPhase()}})()`);
console.log('emergency',JSON.stringify(r));
check('auto emergency: no dump at 60%, fires at 80%',r.at60>=60&&r.after80<1&&r.cd>29000,JSON.stringify(r));

// 5 fires again after cd expiry + charge
r=await evl(`(()=>{S.autoCombat=false;S.ultCdUntil=Date.now()-1;S.ult=100;S.enemyHp=999999;
  let fired=ultimate();return {fired,after:S.ult,cd:ultCdLeft()}})()`);
check('ult fires again after cd + charge',r.fired&&r.after<1&&r.cd>29000,JSON.stringify(r));

// 6 damage charge cap: huge hit on trash grants <=1% (+trickle)
r=await evl(`(()=>{S.autoCombat=false;setStage(4,true);S.enemyMax=273;S.enemyHp=999999;S.enemyX=880;S.ult=0;S.ultCdUntil=0;
  damage(100000);return {ult:S.ult}})()`);
console.log('cap',JSON.stringify(r));
check('damage charge capped ~1%/s on trash',r.ult<=1.01,JSON.stringify(r));

// 7 measured charge rate, Map5 solo combat 3s (expect ~2.3%/s => ~7%)
await evl(`(()=>{S.ult=0;S.ultCdUntil=0;S.enemyHp=999999;S.enemyMax=273;S.enemyX=880;return S.ult})()`);
await sleep(3000);
r=await evl(`(()=>({ult:S.ult,btn:document.getElementById('ultBtn').textContent}))()`);
console.log('charge3s',JSON.stringify(r));
check('Map5 charge rate ~1.5-3.5%/s (full ~30-65s)',r.ult>4.5&&r.ult<10.5,JSON.stringify(r));

// 8 regular skill cooldown enforced
r=await evl(`(()=>{S.formation=[0,1,2];let a=cast(0);let b=cast(0);
  return {a,b,cdLeft:(skillCd[0]||0)-Date.now()}})()`);
console.log('skillcd',JSON.stringify(r));
check('regular skill cd enforced (2.5s)',r.a&&!r.b&&r.cdLeft>1500&&r.cdLeft<=2500,JSON.stringify(r));

// 9 strip mirrors cd state, writes no save, still animates
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:240,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(3000);
await evl(`localStorage.removeItem('orbit-save')`);
r=await evl(`(()=>{applyMirror({t:Date.now()+1e9,S:{stage:7,formation:[2,1,0],kills:500,coins:9999,chests:2,level:12,partyHp:900,partyMax:1000,shield:0,ult:80,ultCdUntil:Date.now()+23000,enemyHp:900,enemyMax:1400,enemyX:880,combo:2,autoCombat:true,skinChoice:{2:'dog'},skinOwned:{2:{dog:1}},skins:{2:1},runes:{slot2:1,slot3:0},owned:{}},attackT:[0,0,0,0,0,0]});
  return {dock:document.getElementById('dockUltText').textContent,btn:document.getElementById('ultBtn').textContent}})()`);
console.log('strip',JSON.stringify(r));
check('strip shows ult CD countdown',/ULT 2[23]s/.test(r.dock)&&/Ultimate CD 2[23]s/.test(r.btn),JSON.stringify(r));
await sleep(1500); await shot('02-strip-ult-cd.png');
let stripSave=await evl(`(()=>localStorage.getItem('orbit-save'))()`);
check('strip writes no orbit-save',!stripSave);
await send('Emulation.clearDeviceMetricsOverride');

console.log('\nERRORS',errors.length,errors.slice(0,5));
const fails=results.filter(x=>!x[1]);
console.log(`\n${results.length-fails.length}/${results.length} checks passed`);
chrome.kill(); process.exit(fails.length||errors.length?1:0);
