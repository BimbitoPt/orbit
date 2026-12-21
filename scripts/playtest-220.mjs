// ORBIT 0.22.0 balance seeded headless playtest (CDP).
// Headless frontend only — native Windows + live Supabase unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'balance220'); mkdirSync(outDir, { recursive: true });
const PORT = 9356;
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
check('boot 0.22 epoch1', await evl(`S.epoch===1 && ORBIT_VERSION==='0.22.0'`));
check('gate kills 200/300/450', await evl(`gateKills(0)===200&&gateKills(10)===300&&gateKills(15)===450`));
check('tier table', await evl(`tierHp(3)===4.5&&tierDmg(3)===1.75&&tierCoin(3)===4&&tierXp(3)===2.6&&tierDustShard(3)===2.2`));
check('boss HP x5', await evl(`stages[9][3]===16425&&stages[14][3]===61435&&stages[19][3]===211020`));

// fresh stall Map5-6 (solo starter pushed to frontier)
let fresh=await evl(`(()=>{S.seen220=1;document.getElementById('whatsNew').classList.remove('open');
 S.formation=[2,1,0];S.runes.slot2=0;S.runes.slot3=0;S.heroLv={2:3};S.maxStage=5;S.stage=5;S.difficulty=0;
 recalcGear();let dps=heroDps(2)*1.15,ttk=stages[5][3]/dps;
 let inc=enemyDmg()/1.333*.96,net=inc-25/3,surv=1000/net;
 return{dps:Math.round(dps),ttk:+ttk.toFixed(1),inc:Math.round(inc),killsBeforeWipe:Math.floor(surv/ttk)}})()`);
check('fresh solo stalls Map6 (few kills/wipe)', fresh.killsBeforeWipe<=12, JSON.stringify(fresh));

// loadout/respec printer closed: net <= 0
let loop1=await evl(`(()=>{S.coins=100000;S.runes={slot2:1,slot3:0,dmg:0,gold:0,xp:0,crit:0,haste:0};
 S.build={atk:0,crit:0,haste:0,armor:0};let start=S.coins;
 buyRune('dmg');buyRune('gold');buyRune('dmg');savePreset(1);
 let storedRunes=!!(S.presets[1]&&S.presets[1].runes);
 respecRunes();let afterRespec=S.coins;
 loadPreset(1);let runesAfterLoad=S.runes.dmg+S.runes.gold;
 respecRunes();let net=S.coins-start;
 // legacy preset with runes must be stripped, not restored
 S.presets[2]={formation:[2,1,0],paths:S.paths,heroGear:{},runes:{dmg:9,gold:9,xp:9,crit:9,haste:9}};
 loadPreset(2);let legacyRunes=S.runes.dmg+S.runes.gold;
 return{storedRunes,afterRespec,runesAfterLoad,net,legacyRunes}})()`);
check('loadout loop net<=0, runes never restored', !loop1.storedRunes&&loop1.runesAfterLoad===0&&loop1.net<=0&&loop1.legacyRunes===0, JSON.stringify(loop1));

// salvage undo printer closed
let loop2=await evl(`(()=>{S.inst={next:1,list:[]};S.heroInst={};S.heroSlots={};S.dust=0;
 let ring=items.find(x=>itemMeta(x[0]).slot=='ring')[0];
 for(let i=0;i<4;i++)makeInst(ring,'Rare','test');
 syncLootCounts();let before=instList().length;
 doSalvage210(instList().slice(),'test');let dustAfter=S.dust,itemsAfter=instList().length;
 S.dust=10;cubeUndo210();let blockedItems=instList().length,blockedDust=S.dust;
 S.dust=dustAfter;cubeUndo210();
 return{before,dustAfter,itemsAfter,blockedItems,blockedDust,restored:instList().length,dustFinal:S.dust,bases:instList().map(x=>x.base+':'+x.rar)}})()`);
check('salvage undo requires balance (no printer)', loop2.blockedItems===1&&loop2.restored===loop2.before+1 /* +1 starter bow recreated by migrateLoot */&&loop2.dustFinal===0, JSON.stringify(loop2));

// caps
let caps=await evl(`(()=>{S.forgeBonus=2481;S.build.atk=20;S.build.crit=30;S.build.haste=30;S.crit=40;
 S.formation=[0,1,2];S.runes.slot2=1;S.runes.slot3=1;S.owned={0:1,1:1,2:1,3:1,4:1,5:1};
 let dps20=heroDps(2);S.build.atk=8;let dps8=heroDps(2);
 return{eff:effForge(),dps20,dps8,crit:critChance(),heroCrit:heroCrit(2),haste:+hasteMult().toFixed(2),
  synergy:synergyMult(),set:setMult(),synCount:activeSynergies().length}})()`);
check('caps forge150/build8/crit45/haste1.5/synergy-highest/set18',
 caps.eff===150&&caps.dps20===caps.dps8&&caps.crit<=45&&caps.heroCrit<=45&&caps.haste<=1.5&&caps.synergy<=1.19&&caps.set<=1.18,
 JSON.stringify(caps));

// synth cost scaling + excess conversion
let synth=await evl(`(()=>{let c1=synthCoinCost(1),c10=synthCoinCost(10),c20=synthCoinCost(20);
 S.forgeBonus=149;S.dust=0;gainForge(7);
 return{c1,c10,c20,eff:effForge(),raw:S.forgeBonus,dust:S.dust}})()`);
check('synth cost scales, excess forge converts', synth.c1===800&&synth.c20>80000&&synth.eff===150&&synth.dust===240, JSON.stringify(synth));

// rich save: P5 (0.22 prestige cap x1.5), lv60, geared, torment drift
let rich=await evl(`(()=>{S.prestige=5;S.coins=2000000;S.difficulty=3;S.maxStage=19;S.stage=19;
 S.entropyDown=1;S.throneDown=1;S.driftDown=1;S.driftEver=1;
 S.heroLv={0:60,1:60,2:60,3:60,4:60,5:60};S.heroStars={0:5,1:5,2:5};
 S.talents={0:1,1:0,2:0};S.heroPass={0:1,1:1,2:1};S.paths={crit:3,speed:3,pierce:3,heal:3,buff:3,tank:3,void:3};
 S.passives={lifesteal:1,critdmg:1,greed:1,regen:1};S.build={atk:14,crit:10,haste:10,armor:10};
 S.runes={slot2:1,slot3:1,dmg:6,gold:20,xp:5,crit:5,haste:5};S.forgeBonus=2481;S.temper=20;
 S.inst={next:1,list:[]};S.heroInst={};S.heroSlots={};
 const gear={0:['void_sword','orbit_shield','bracelet','amulet'],1:['sun_staff','solar_robe','earring','crystal_gem'],2:['starfall_bow','ranger_hood','earring','black_hole_core']};
 const slots=['weapon','armor','ring','amulet'];
 [0,1,2].forEach(h=>{S.heroInst[h]={};S.heroSlots[h]={};
  gear[h].forEach((b,i)=>{let inst=makeInst(b,i==0?'Legendary':'Epic','test');
   inst.eq=h;S.heroInst[h][slots[i]]=inst.uid;S.heroSlots[h][slots[i]]=b})});
 S.formation=[0,1,2];recalcGear();S.partyHp=S.partyMax;
 let dps=compDps()*(1+Math.min(45,heroCrit(2))/100*1.33)*prestigeMult()*1.22;
 let ttkN=stages[19][3]*1.22/dps,ttkT=stages[19][3]*tierHp(3)*1.22/dps;
 window._bossStart=Date.now()-70000;let enr=enrageMult();window._bossStart=null;
 let incT=enemyDmg()/1.333*.52*.59; // knight taunt + def mitig approx
 return{comp:compDps(),dps:Math.round(dps),ttkN:Math.round(ttkN),ttkT:Math.round(ttkT),
  partyMax:S.partyMax,enemyDmg:enemyDmg(),incApprox:Math.round(incT),enrage70s:enr,
  diffFrontier:diffMult(),fallFrontier:frontierFall(19)}})()`);
check('rich Normal Drift TTK ~15-35s', rich.ttkN>=12&&rich.ttkN<=40, JSON.stringify(rich));
check('rich Torment Drift TTK 60-120s + enrage', rich.ttkT>=55&&rich.ttkT<=130&&rich.enrage70s>1, JSON.stringify(rich));

// back-farm << frontier
let back=await evl(`(()=>{S.maxStage=19;S.difficulty=3;S.stage=9;
 let backTier=diffMult(),backFall=frontierFall(9);
 S.stage=18;let frontTier=diffMult(),frontFall=frontierFall(18);
 let coinBack=4*Math.pow(1.16,9)*backTier*backFall,coinFront=4*Math.pow(1.16,18)*frontTier*frontFall;
 return{backTier,backFall:+backFall.toFixed(3),frontTier,coinBack:+coinBack.toFixed(1),coinFront:Math.round(coinFront),
  ratio:+(coinFront/coinBack).toFixed(1)}})()`);
check('back-farm tier bonus decayed, coin/kill << frontier', back.backTier===1&&back.ratio>20, JSON.stringify(back));

// stamped chest stage-scaled
let chest=await evl(`(()=>{S.chests=1;S.chestStamp=[[18,3]];S.dust=0;S.coins=0;S.stage=0;S.difficulty=0;
 openChest();return{dust:S.dust,coins:Math.round(S.coins),chests:S.chests}})()`);
check('stamped chest pays drop-stage contents', chest.dust>=80&&chest.coins>=80&&chest.chests===0, JSON.stringify(chest));

// click audit changed UI: cube synth preview, loadout buttons, whatsnew
await evl(`toggleWin('winCube');cubeTab210('fuse');cubeMode210('synth');renderCube()`);
await sleep(600); await shot('01-cube-synth.png');
let ui=await evl(`(()=>{let prev=document.getElementById('cubePreview').textContent;
 let btn=document.getElementById('cubeFuseBtn').textContent;
 toggleWin('winPortal');renderPortal();
 return{prev:prev.slice(0,160),btn,portal:!!document.getElementById('prestigePanel')}})()`);
check('cube synth preview shows coin cost + forge cap', /800|🪙/.test(ui.prev+ui.btn)&&/150/.test(ui.prev), JSON.stringify(ui));
await sleep(500); await shot('02-portal.png');
check('no page errors', errors.length===0, errors.join(' | ').slice(0,300));
const failed=results.filter(r=>!r[1]);
console.log(`\n${results.length-failed.length}/${results.length} passed`);
chrome.kill(); process.exit(failed.length?1:0);
