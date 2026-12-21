// ORBIT 0.24.0 ascension seeded headless playtest (CDP).
// Headless frontend only — native Windows + live Supabase unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'balance240'); mkdirSync(outDir, { recursive: true });
const PORT = 9357;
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
await send('Page.navigate',{url}); await sleep(2800);
await evl(`S.paused=1`);
check('boot 0.24 epoch1', await evl(`S.epoch===1 && ORBIT_VERSION==='0.24.0'`));
let ladder=await evl(`(()=>{let out=[];for(let p=0;p<=7;p++){S.prestige=p;let g=prestigeGate();
 out.push([g.target,g.stage,g.tier,g.pp,g.depth,prestigeStartStage()])}
 S.prestige=5;let mult5=+prestigeMult().toFixed(2);S.prestige=10;let mult10=prestigeMult();
 S.prestige=0;return{out,mult5,mult10,ascHp5:+Math.pow(1.12,5).toFixed(2)}})()`);
check('ladder P1-P8 gates/PP/depth, return below gate',
 JSON.stringify(ladder.out)===JSON.stringify([[1,9,0,6,0,4],[2,14,0,9,0,9],[3,19,0,14,0,14],[4,14,2,16,0,9],[5,19,2,24,0,14],[6,19,3,36,0,14],[7,19,3,42,10,14],[8,19,3,48,20,14]]),
 JSON.stringify(ladder));
check('prestige bonus x1.15^P softcap x4 (P5 2.01)', ladder.mult5===2.01&&ladder.mult10===4, JSON.stringify(ladder));
check('PP tree total 84', await evl(`PTREE.reduce((a,n)=>a+n[2],0)===84&&PTREE.length===13`));

// fresh-kill gate: challenge kill does not count, campaign kill does
let fresh=await evl(`(()=>{S.prestige=0;S.prestigeFresh=0;S.entropyDown=1;S.maxStage=10;S.difficulty=0;
 S.dungeon={active:0};S.chal={active:{id:'solo',targetStage:9,targetTier:0},clears:{}};
 S.stage=9;S.enemyMax=1000;S.enemyHp=10;damage(99999);
 let afterChal=S.prestigeFresh||0;
 S.chal.active=null;S.stage=9;S.enemyMax=1000;S.enemyHp=10;damage(99999);
 return{afterChal,afterCampaign:S.prestigeFresh||0,met:prestigeGateMet()}})()`);
check('fresh gate: challenge kill excluded, campaign counts', fresh.afterChal===0&&fresh.afterCampaign===1&&fresh.met, JSON.stringify(fresh));

// prestige execute + zero-kill second prestige impossible
let pres=await evl(`(()=>{S.coins=5000;S.pp=0;prestige();
 let after={p:S.prestige,pp:S.pp,stage:S.stage,maxStage:S.maxStage,fresh:S.prestigeFresh,coins:S.coins};
 prestige(); // no fresh kill -> locked
 return{after,p2:S.prestige,gate:prestigeGate()}})()`);
check('prestige P1: +6PP return Map5, repeat locked', pres.after.p===1&&pres.after.pp===6&&pres.after.stage===4&&pres.p2===1, JSON.stringify(pres));

// sinks: attunement, stars 6, loadout slot, deepforge
let sinks=await evl(`(()=>{S.coins=3000000;S.shards=1000;S.attune=0;buyAttune();
 let att={lv:S.attune,coins:S.coins};
 S.heroStars={2:5};S.owned={2:1};let c6=awakenCoinCost(2),s6=awakenCost(2);
 awakenHero(2);let stars=S.heroStars[2];
 S.loadoutSlots=0;buyLoadoutSlot();let slots=loadoutSlots();
 S.pp=100;S.ptree={};buyPTree('deepforge');let cap=forgeCap();
 return{att,c6,s6,stars,slots,cap,coins:S.coins}})()`);
check('sinks attunement/stars6/loadout/deepforge', sinks.att.lv===1&&sinks.c6===100000&&sinks.stars===6&&sinks.slots===4&&sinks.cap===165, JSON.stringify(sinks));

// endless: rewards from killed stage, dmg scales depth
let endless=await evl(`(()=>{S.endless=1;S.endlessDepth=20;S.stage=15;S.maxStage=19;S.difficulty=0;
 S.enemyMax=1000;S.enemyHp=10;S.coins=0;let dmg20=enemyDmg();
 S.endlessDepth=0;let dmg0=enemyDmg();S.endlessDepth=20;
 kill();return{dmg20,dmg0,ratio:+(dmg20/dmg0).toFixed(2),stageAfter:S.stage,depth:S.endlessDepth,coins:Math.round(S.coins)}})()`);
check('endless dmg x1.03^depth, advance after rewards', endless.ratio>1.7&&endless.depth===21, JSON.stringify(endless));

// weekly Hard+ required, Torment double
let weekly=await evl(`(()=>{ensure170();S.weeklyClaimed='';S.weeklyKillWeek=weekKey();
 S.weeklyAttemptWeek=weekKey();S.weeklyKillTier=0;S.chests=0;S.shards=0;
 claimWeekly();let blocked=S.weeklyClaimed!==weekKey();
 S.weeklyKillTier=3;claimWeekly();
 return{blocked,claimed:S.weeklyClaimed===weekKey(),chests:S.chests,shards:S.shards}})()`);
check('weekly Hard+ required, Torment doubles', weekly.blocked&&weekly.claimed&&weekly.chests>=6, JSON.stringify(weekly));

// rich P5 torment drift with ascension (attunement+stars10 path to P6 gate)
let rich=await evl(`(()=>{S.prestige=5;S.attune=5;S.difficulty=3;S.maxStage=19;S.stage=19;
 let hp=stages[19][3]*tierHp(3)*ascHp();
 return{hp:Math.round(hp),ascHp:+ascHp().toFixed(2),ascReward:+ascReward().toFixed(2),
  healScale:+healScale().toFixed(2),mult:+prestigeMult().toFixed(2)}})()`);
check('rich P5 ascension world scaling', rich.ascHp===1.76&&rich.mult===2.01&&rich.hp>1600000, JSON.stringify(rich));

// portal preview + click audit
await evl(`S.prestige=5;S.prestigeFresh=0;toggleWin('winPortal');render170()`);
await sleep(600); await shot('01-portal-ascension.png');
let ui=await evl(`(()=>{let t=document.getElementById('prestigePanel').textContent;
 let a=document.getElementById('attunePanel').textContent;
 return{gate:/P6: THE FIRST DRIFT/.test(t),fresh:/fresh campaign kill needed/.test(t),
  ladder:/Ladder:/.test(t),attune:/Attunement/.test(a),preview:t.slice(0,200)}})()`);
check('portal preview gate/fresh/return/PP/ascension', ui.gate&&ui.fresh&&ui.ladder&&ui.attune, JSON.stringify(ui));
check('no page errors', errors.length===0, errors.join(' | ').slice(0,300));
const failed=results.filter(r=>!r[1]);
console.log(`\n${results.length-failed.length}/${results.length} passed`);
chrome.kill(); process.exit(failed.length?1:0);
