// ORBIT 0.26.1 fresh-player onboarding headless playtest (CDP, persistent profile).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(homedir(),'workspace','orbit-native','onboarding261'); mkdirSync(outDir,{recursive:true});
const profile='/tmp/orbit261-profile'; rmSync(profile,{recursive:true,force:true});
const PORT=9387;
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
await send('Page.enable');await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
// fresh launch
await send('Page.navigate',{url});await sleep(3000);
check('version 0.26.1 epoch1',await evl(`ORBIT_VERSION==='0.26.1'&&S.epoch===1`),await evl(`ORBIT_VERSION`));
check('fresh: no whats-new modal',await evl(`!document.getElementById('whatsNew').classList.contains('open')`));
const goal3=await evl(`document.getElementById('hudGoal').textContent`);
check('fresh 3s NEXT GOAL near, no slot ETA',!/Hero slot|16\.5|coins\/min/.test(goal3),goal3);
await shot('01-fresh-3s.png');
// open both starter chests via real button
await evl(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Open chest').click()`);
await sleep(600);
await evl(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Open chest').click()`);
await sleep(800);
const loot=await evl(`instList().map(x=>x.base+':'+itemMeta(x.base).slot+':cls'+itemMeta(x.base).cls+':lv'+itemMeta(x.base).level+(x.eq!=null?':eq'+x.eq:'')).join(' | ')`);
console.log('loot:',loot);
check('starter loot: Ranger-usable distinct slot exists',await evl(`instList().some(x=>x.eq==null&&(itemMeta(x.base).cls==null||itemMeta(x.base).cls==2)&&itemMeta(x.base).slot!=='weapon')`),loot);
const coach=await evl(`document.getElementById('tutorialText').textContent`);
check('coach teaches equip',/equip/i.test(coach),coach);
await shot('02-starter-loot-coach.png');
// play real-time ~55s, equip when level allows
for(let i=0;i<11;i++){await sleep(5000);
  await evl(`(()=>{let c=instList().find(x=>x.eq==null&&(itemMeta(x.base).cls==null||itemMeta(x.base).cls==2)&&itemMeta(x.base).slot!=='weapon'&&heroLv(2)>=itemMeta(x.base).level);if(c)equipInst(c.uid,2);return equippedTotal()})()`);}
const state=await evl(`JSON.stringify({kills:S.kills,coins:S.coins,rangerLv:heroLv(2),equipped:equippedTotal(),goal:document.getElementById('hudGoal').textContent,coach:document.getElementById('tutorialText').textContent})`);
console.log('after ~60s:',state);
const st=JSON.parse(state);
check('combat ran kills>0',st.kills>0,'kills='+st.kills);
check('Equip-2 completable/done',st.equipped>=2,'equipped='+st.equipped);
check('NEXT GOAL still near (no slot ETA)',!/Hero slot.*coins\/min/.test(st.goal),st.goal);
await evl(`toggleWin('winHero');sync()`);await sleep(700);
await shot('03-equip-nextgoal.png');
await evl(`closeWin('winHero');saveGame(true)`);await sleep(400);
// relaunch same profile
await send('Page.navigate',{url});await sleep(3000);
check('second launch: no stale modal',await evl(`!document.getElementById('whatsNew').classList.contains('open')`));
check('second launch: progress kept',await evl(`S.kills>0`),await evl(`'kills='+S.kills`));
await shot('04-second-launch.png');
// seeded existing save: returning player, seen261 unset -> current modal once, progress preserved
await evl(`(()=>{S.kills=5432;S.coins=9876;S.maxStage=5;S.stage=5;delete S.seen261;saveGame(true);return 1})()`);
await send('Page.navigate',{url});await sleep(3000);
check('existing save: modal opens',await evl(`document.getElementById('whatsNew').classList.contains('open')`));
const modalTxt=await evl(`document.querySelector('#whatsNew h1').textContent+' || '+document.getElementById('whatsNew').textContent.slice(0,200)`);
check('existing save: modal is 0.26.1, no wipe text',/0\.26\.1/.test(modalTxt)&&!/wiped|Prestige is a ladder/.test(await evl(`document.getElementById('whatsNew').textContent`)),modalTxt);
await shot('05-existing-modal.png');
await evl(`[...document.querySelectorAll('#whatsNew button')].find(b=>/Play/.test(b.textContent)).click()`);
await sleep(500);
check('modal Play closes + progress preserved',await evl(`!document.getElementById('whatsNew').classList.contains('open')&&S.kills>=5432&&S.coins>=9876&&S.maxStage===5`),await evl(`S.kills+'/'+S.coins+'/'+S.maxStage`));
await send('Page.navigate',{url});await sleep(2500);
check('existing save relaunch: modal stays closed',await evl(`!document.getElementById('whatsNew').classList.contains('open')`));
check('no JS errors',errors.length===0,errors.join(';').slice(0,300));
console.log(results.filter(r=>r[1]).length+'/'+results.length);
chrome.kill();process.exit(results.every(r=>r[1])?0:1);
