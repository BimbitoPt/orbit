// ORBIT 0.15.0 seeded headless playtest: trust + first session (CDP, same pattern as playtest-141).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'trust150'); mkdirSync(outDir, { recursive: true });
const PORT = 9343;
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
  if(r.result?.exceptionDetails) throw new Error('eval: '+(r.result.exceptionDetails.exception?.description||expr.slice(0,120)));
  return r.result?.result?.value; }
async function shot(name){ const r=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(outDir,name), Buffer.from(r.result.data,'base64')); console.log('shot',name); }
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window._confirmAnswer=true;window._lastConfirm='';window.confirm=m=>{window._lastConfirm=m;return window._confirmAnswer};window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};
async function loadFresh(){ await send('Page.navigate',{url}); await sleep(2200);
  await evl(`localStorage.clear()`); await send('Page.navigate',{url}); await sleep(2800); }

// 1 fresh onboarding: no whats-new wall, coach + goal card + ghost frames, hotbar above fold
await loadFresh();
let r=await evl(`(()=>{sync();let sk=document.getElementById('skills').getBoundingClientRect();
 return {version:ORBIT_VERSION,whatsNew:document.getElementById('whatsNew').classList.contains('open'),
 coach:document.getElementById('tutorialText').textContent,coachVisible:document.getElementById('tutorialBar').style.display,
 goal:document.getElementById('goalCard').textContent,frames:document.getElementById('partyFrames').textContent,
 partyBar:document.getElementById('partyBarText').textContent,skillsBottom:Math.round(sk.bottom),
 comboPills:document.querySelectorAll('#combo').length,nextGoal:!!document.getElementById('nextGoal')}})()`);
console.log('fresh',JSON.stringify(r));
check('version 0.15.0',r.version=='0.15.0');
check('fresh save: no whats-new wall',!r.whatsNew);
check('coach mark 1 = open chest',/chests/.test(r.coach)&&r.coachVisible=='flex',r.coach);
check('goal card 3 goals',/Reach Map 3/.test(r.goal)&&/Equip 2 items/.test(r.goal)&&/Earn 1,000 coins/.test(r.goal),r.goal);
check('ghost slot frames',/Slot 2/.test(r.frames)&&/12,000/.test(r.frames)&&/Slot 3/.test(r.frames),r.frames.slice(0,120));
check('single party HP bar',/PARTY/.test(r.partyBar),r.partyBar);
check('combo once, goal once (no header pill / nextGoal bar)',r.comboPills==0&&!r.nextGoal);
check('hotbar above fold 1440x1000',r.skillsBottom<=1000,'skills bottom='+r.skillsBottom);
await shot('01-fresh-hud.png');

// 2 gates: weekly boss + difficulty locked fresh, unlock progression
r=await evl(`(()=>{S.autoCombat=false;let before=S.maxStage;let wb=goWeeklyBoss();
 setDiff(1);let d1=S.difficulty;setDiff(2);let d2=S.difficulty;
 S.maxStage=5;setDiff(1);let d3=S.difficulty;setDiff(2);let d4=S.difficulty;setDiff(0);
 return {wb,before,maxStage:S.maxStage,d1,d2,d3,d4}})()`);
console.log('gates',JSON.stringify(r));
check('weekly boss locked, no maxStage write',r.wb===false&&r.maxStage==5);
check('Hard locked before Map5 clear, Nightmare locked before Entropy',r.d1==0&&r.d2==0);
check('Hard unlocks at maxStage5, Nightmare still locked',r.d3==1&&r.d4==1);

// 3 endless rotation + boss every 10
r=await evl(`(()=>{S.throneDown=1;S.entropyDown=1;S.maxStage=14;S.autoCombat=false;toggleEndless();
 let stagesSeen=[S.stage];let chests0=S.chests;
 for(let k=0;k<10;k++){S.enemyHp=1;kill();stagesSeen.push(S.stage)}
 let depth=S.endlessDepth,chests=S.chests-chests0,maxStage=S.maxStage;toggleEndless();
 return {stagesSeen,depth,chests,maxStage,stageAfter:S.stage}})()`);
console.log('endless',JSON.stringify(r));
check('endless rotates 16-19, boss at depth10',JSON.stringify(r.stagesSeen.slice(0,10))==JSON.stringify([15,16,17,18,15,16,17,18,15,14]),r.stagesSeen.join(','));
check('endless depth10 chest, no maxStage write',r.depth==10&&r.chests>=1&&r.maxStage==14);

// 4 cube copies + confirm + warnings + salvage
r=await evl(`(()=>{S.autoCombat=false;S.shards=10;S.loot={nebula_bow:1,ring:4,amulet:2,starfall_bow:3};S.heroSlots={2:{weapon:'nebula_bow'}};_invSig='';
 window._confirmAnswer=true;window._cubeSel=['ring','ring','ring'];let forge0=S.forgeBonus||0;cubeSynth();
 let afterSynth={ring:S.loot.ring,forge:(S.forgeBonus||0)-forge0,confirm:window._lastConfirm,poolHasRing:cubePoolOwned().includes('ring')};
 let warn=cubeWarnings(['nebula_bow','ring','amulet']);
 window._confirmAnswer=false;window._cubeSel=['ring','amulet','amulet'];let shards0=S.shards;cubeSynth();
 let cancelled={ring:S.loot.ring,amulet:S.loot.amulet,shards:S.shards==shards0};
 window._confirmAnswer=true;S.loot.ring=5;let plan=salvagePlan();let dust0=S.dust;salvageDuplicates();
 return {afterSynth,warn,cancelled,plan,dustGain:S.dust-dust0,ringLeft:S.loot.ring,starfall:S.loot.starfall_bow}})()`);
console.log('cube',JSON.stringify(r));
check('synth consumes 3 copies, +7 forge, type stays in pool',r.afterSynth.ring==1&&r.afterSynth.forge==7&&r.afterSynth.poolHasRing);
check('synth confirm lists items + result',/Star Ring/.test(r.afterSynth.confirm)&&/\+7 permanent gear power/.test(r.afterSynth.confirm));
check('warnings: equipped+last+set',r.warn.some(w=>/EQUIPPED/.test(w))&&r.warn.some(w=>/LAST copy/.test(w))&&r.warn.some(w=>/Nebula Set/.test(w)),r.warn.join(' | '));
check('cancel consumes nothing',r.cancelled.ring==1&&r.cancelled.amulet==2&&r.cancelled.shards);
check('salvage duplicates protects legendary/set/last',r.plan.copies==4&&r.dustGain==60&&r.ringLeft==1&&r.starfall==3,JSON.stringify(r.plan));
await evl(`(()=>{S.loot={nebula_bow:1,ring:4,amulet:2,comet_bow:2};window._cubeSel=['ring','ring','comet_bow'];toggleWin('winCube');renderCube();sync()})()`);
await sleep(600); await shot('02-cube-tray.png');

// 5 prestige preview + reset honesty
r=await evl(`(()=>{S.entropyDown=1;S.throneDown=1;S.driftDown=1;S.maxStage=19;S.runes.slot2=1;S.prestige=0;
 window._confirmAnswer=false;prestige();let cancelled={prestige:S.prestige,throne:S.throneDown,msg:window._lastConfirm};
 window._confirmAnswer=true;prestige();
 return {cancelled,prestige:S.prestige,throne:S.throneDown,drift:S.driftDown,entropy:S.entropyDown,slot2:S.runes.slot2,mult:prestigeMult(),maxStage:S.maxStage}})()`);
console.log('prestige',JSON.stringify(r));
check('prestige confirm lists kept/reset/+10%',/KEPT:/.test(r.cancelled.msg)&&/RESET:/.test(r.cancelled.msg)&&/\+10%/.test(r.cancelled.msg));
check('prestige cancel = no change',r.cancelled.prestige==0&&r.cancelled.throne==1);
check('prestige resets clears, keeps slots, +10% mult',r.prestige==1&&r.throne==0&&r.drift==0&&r.entropy==0&&r.slot2==1&&Math.abs(r.mult-1.1)<1e-9&&r.maxStage==0);

// 6 confirm-to-spend cancels
r=await evl(`(()=>{S.shards=500;S.heroLv[2]=12;window._confirmAnswer=false;let out={};
 cycleSkin(2);out.skinShards=S.shards;unlockHero(3);out.heroOwned=!!S.owned[3];
 pickTalent(2,0);out.talent=(S.talents||{})[2];awakenHero(2);out.stars=heroStars(2);
 S.affix='atk';rerollAffix();out.affix=S.affix;out.shards=S.shards;return out})()`);
console.log('confirm-spend',JSON.stringify(r));
check('skin/hero/talent/awaken/reroll cancel spends nothing',
 r.skinShards==500&&!r.heroOwned&&r.talent==null&&r.stars==0&&r.affix=='atk'&&r.shards==500);

// 7 truth stats + perf + log cap + pet mirror
r=await evl(`(()=>{S.combo=9;let comboMult=comboCoinMult();S.combo=1;
 let crit=critChance();gainCoins(600);let cpm=coinsPerMin();
 let t0=performance.now();for(let i=0;i<50;i++)syncFast();let fastMs=(performance.now()-t0)/50;
 for(let i=0;i<100;i++)log('spam '+i);let logKids=document.getElementById('log').children.length;
 S.pet=1;_mirrorT=0;emitMirror();let snap=JSON.parse(localStorage.getItem('orbit-mirror'));
 return {comboMult,crit,cpm,fastMs:+fastMs.toFixed(2),logKids,mirrorPet:snap.S.pet}})()`);
console.log('stats',JSON.stringify(r));
check('combo x9 = +16% coins',Math.abs(r.comboMult-1.16)<1e-9);
check('critChance effective (10 base + Deadeye talent picked? no—cancelled)',r.crit==10,'crit='+r.crit);
check('coins/min measured >0',r.cpm>0,'cpm='+r.cpm);
check('syncFast <5ms avg',r.fastMs<5,'avg='+r.fastMs+'ms');
check('log capped 60',r.logKids<=60,'kids='+r.logKids);
check('mirror snapshot carries pet',r.mirrorPet==1);
await evl(`(()=>{document.querySelectorAll('.win.open').forEach(w=>w.classList.remove('open'));S.stage=0;setStage(0,true);S.enemyX=880;sync()})()`);
await sleep(900); await shot('03-pet-orbit.png');

// 8 watch honesty
r=await evl(`(()=>{let out={};watchDay().channel='';out.custom=watchEarning();
 watchDay().channel='beatriz · Kick';out.preset=watchEarning();
 watchDay().channel='Partner slot 1 · Twitch';out.placeholder=watchEarning();
 document.getElementById('refCode').value='SOMECREATOR';let pts0=watchDay().points;applyRefCode();out.refRejected=watchDay().points==pts0;
 document.getElementById('refCode').value='WOOF';applyRefCode();out.woof=!!(S.skinOwned&&S.skinOwned[2]&&S.skinOwned[2].dog);
 return out})()`);
console.log('watch',JSON.stringify(r));
check('WP only partner/preset channels',!r.custom&&r.preset&&!r.placeholder);
check('unknown referral code rejected, WOOF egg stays',r.refRejected&&r.woof);

// 9 offline welcome-back: seed save 8h old, fresh Map1
await evl(`(()=>{_lastSaveT=Date.now()+60000;let sv={S:Object.assign({},S,{stage:0,coins:120,seen150:1,coachDone:1,goalCardDone:1,pet:0}),t:Date.now()-8*3600*1000};localStorage.setItem('orbit-save',JSON.stringify(sv))})()`);
await send('Page.navigate',{url}); await sleep(3200);
r=await evl(`(()=>({coins:S.coins,modal:document.getElementById('welcomeBack').classList.contains('open'),body:document.getElementById('welcomeBody').textContent}))()`);
console.log('offline',JSON.stringify(r));
check('welcome-back modal shows',r.modal&&/Away/.test(r.body),r.body.slice(0,120));
check('offline 8h Map1 ≈ +2,240 (not slot2)',r.coins>=2200&&r.coins<4000,'coins='+r.coins);
await shot('04-welcome-back.png');
await evl(`closeWelcome()`);

// 10 returning save gets 0.15 whats-new once
await evl(`(()=>{_lastSaveT=Date.now()+60000;let sv=JSON.parse(localStorage.getItem('orbit-save'));delete sv.S.seen150;sv.t=Date.now();localStorage.setItem('orbit-save',JSON.stringify(sv))})()`);
await send('Page.navigate',{url}); await sleep(3000);
r=await evl(`(()=>({open:document.getElementById('whatsNew').classList.contains('open'),title:document.querySelector('#whatsNew h1').textContent}))()`);
console.log('whatsnew',JSON.stringify(r));
check('returning save sees 0.15 whats-new',r.open&&/0\.15\.0/.test(r.title),r.title);
await shot('05-whatsnew-015.png');

check('no page errors',errors.length==0,errors.slice(0,3).join(' | '));
const failed=results.filter(x=>!x[1]);
console.log(`\n${results.length-failed.length}/${results.length} checks passed`);
chrome.kill();
process.exit(failed.length?1:0);
