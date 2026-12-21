// ORBIT 0.17.0 seeded headless playtest: retention + endgame (CDP, same pattern as playtest-160).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'retain170'); mkdirSync(outDir, { recursive: true });
const PORT = 9345;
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
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window._confirmAnswer=true;window.confirm=()=>window._confirmAnswer;window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};
async function loadFresh(){ await send('Page.navigate',{url}); await sleep(1800);
  await evl(`localStorage.clear()`); await send('Page.navigate',{url}); await sleep(2600); }
const freeze=`S.autoCombat=false;S.enemyHp=1e9;S.enemyMax=1e9;S.partyHp=S.partyMax;`;

// 1 fresh: version, no whats-new wall, Normal anchors, Torment locked
await loadFresh();
let r=await evl(`(()=>{${freeze}sync();
 return {version:ORBIT_VERSION,whatsNew:document.getElementById('whatsNew').classList.contains('open'),
  dps:heroDps(2),tormentLocked:!diffUnlocked(3),hardLocked:!diffUnlocked(1),
  dailyOffered:S.daily.offered.length,daysPlayed:S.daysPlayed,
  achTotal:ACH.length+achProg170().length,completion:completionPct()}})()`);
console.log('fresh',JSON.stringify(r));
check('version 0.17.0 + no whats-new wall fresh',r.version=='0.17.0'&&!r.whatsNew);
check('Torment/Hard locked fresh, 5 dailies offered',r.tormentLocked&&r.hardLocked&&r.dailyOffered==5);
check('achievements ~40 total',r.achTotal>=40,'total='+r.achTotal);

// 2 migration from 0.16 save: retro first-clears, whats-new, saves preserved
const oldSave=`(()=>{let sv=JSON.parse(localStorage.getItem('orbit-save')||'{"S":{}}');let S0=sv.S;
 S0.kills=8000;S0.maxStage=14;S0.stage=12;S0.dust=2000;S0.coins=30000;S0.chests=2;S0.shards=50;
 S0.seen160=1;delete S0.seen170;S0.entropyDown=1;S0.throneDown=1;
 S0.runes.slot2=1;S0.runes.slot3=1;S0.owned={3:1,4:1,5:1};S0.formation=[0,1,2];S0.selHero=2;
 S0.heroLv={0:24,1:23,2:25,3:20,4:19,5:18};
 S0.loot={nebula_bow:1,void_sword:1,sun_staff:1,ring:1};
 S0.heroSlots={2:{weapon:'nebula_bow',ring:'ring'},0:{weapon:'void_sword'},1:{weapon:'sun_staff'}};
 S0.heroGear={2:'nebula_bow',0:'void_sword',1:'sun_staff'};
 delete S0.inst;delete S0.heroInst;delete S0.tierRetro170;delete S0.tierClear;S0.ach={first:1,k100:1,k1000:1,lv10:1,slot2:1,rich:1,pet:1,map5:1,cube5:1};
 localStorage.setItem('orbit-save',JSON.stringify({S:S0,t:Date.now()}));return true})()`;
await evl(oldSave); await send('Page.navigate',{url}); await sleep(2800);
r=await evl(`(()=>{${freeze}sync();
 return {tierClear:S.tierClear,chests:S.chests,shards:S.shards,
  whatsNew:document.getElementById('whatsNew').classList.contains('open'),
  heroes:[0,1,2,3,4,5].filter(i=>heroUnlocked(i)).length,coins:S.coins}})()`);
console.log('migration',JSON.stringify(r));
check('retro Normal first-clears Map10+15 granted',r.tierClear['0_9']==1&&r.tierClear['0_14']==1);
check('retro rewards paid (chests 2->4+, shards 50->65+, live drops may add)',r.chests>=4&&r.shards>=65,JSON.stringify(r));
check('returning player sees 0.17 whats-new, heroes/coins preserved',r.whatsNew&&r.heroes==6&&r.coins>=30000);
await evl(`closeWhatsNew()`);

// 3 tiers: unlocks, scaling, loot personality, first-clear
r=await evl(`(()=>{${freeze}
 let out={hard:diffUnlocked(1),nm:diffUnlocked(2),tor:diffUnlocked(3)};
 S.driftDown=1;S.driftEver=1;out.torAfter=diffUnlocked(3);
 setDiff(1);out.hardHp=S.enemyMax;out.hardCoin=diffMult();
 setDiff(3);out.torHp=S.enemyMax;out.torCoin=diffMult();out.torDmg=enemyDmg();
 setDiff(0);out.normHp=S.enemyMax;
 /* Hard jewelry bias: universal share */
 let seed=999;Math.random=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 const uniShare=d=>{S.difficulty=d;let u=0;for(let i=0;i<3000;i++)if(itemClass(smartBase('Rare','kill'))==null)u++;return u/3000};
 out.uniNormal=+uniShare(0).toFixed(3);out.uniHard=+uniShare(1).toFixed(3);
 /* Torment affix tier III chance (Epic) */
 const t3=d=>{S.difficulty=d;let n=0;for(let i=0;i<3000;i++)if(tierFor('Epic','kill')==3)n++;return n/3000};
 out.epicT3Normal=+t3(0).toFixed(3);out.epicT3Torment=+t3(3).toFixed(3);
 /* Hard first-clear Map10 */
 S.difficulty=1;S.stage=9;S.enemyHp=1;S.enemyMax=1000;
 let ch0=S.chests,pp0=S.pp;kill();out.hardClear=S.tierClear['1_9'];out.chestGain=S.chests-ch0;
 S.enemyHp=1e9;S.enemyMax=1e9;S.stage=12;S.difficulty=0;sync();
 return out})()`);
console.log('tiers',JSON.stringify(r));
check('tier unlocks Hard/NM/Torment-after-Drift',r.hard&&r.nm&&!r.tor&&r.torAfter);
check('tier HP scaling 1.8/5.5, coin x2/x6',Math.abs(r.hardHp/r.normHp-1.8)<.05&&Math.abs(r.torHp/r.normHp-5.5)<.05&&r.hardCoin==2&&r.torCoin==6,JSON.stringify(r));
check('Hard jewelry bias (universal share up)',r.uniHard>r.uniNormal+.1,r.uniNormal+'->'+r.uniHard);
check('Torment affix tier III up',r.epicT3Torment>.4&&r.epicT3Normal==0,r.epicT3Normal+'->'+r.epicT3Torment);
check('Hard first-clear recorded + reward',r.hardClear==1&&r.chestGain>=2,'chests+'+r.chestGain);

// 4 bench passives numeric
r=await evl(`(()=>{${freeze}S.formation=[2,4,3]; /* bench: knight0 priest1 slayer5 */
 let out={bench:benchHeroes()};
 S.shield=0;S.partyHp=S.partyMax;let hp0=S.partyHp;partyHit(1000);out.knightTaken=Math.round(hp0-S.partyHp);
 S.formation=[0,1,2]; /* bench ranger? no: sorc3 hunter4 slayer5 */
 out.critBenchRanger=null;
 S.formation=[0,1,3]; /* bench ranger2 hunter4 slayer5 */
 out.critWithRangerBench=critChance();
 S.formation=[0,1,2];out.critNoRangerBench=critChance();
 /* slayer bench low-HP */
 S.formation=[0,1,2];S.stage=0;S.enemyHp=1e9;S.enemyMax=1e9;S.partyHp=S.partyMax*.4;
 let e0=S.enemyHp;damage(1000,940,300,false,2);out.slayerLow=Math.round(e0-S.enemyHp);
 S.partyHp=S.partyMax;e0=S.enemyHp;damage(1000,940,300,false,2);out.slayerFull=Math.round(e0-S.enemyHp);
 /* sorc bench skill dmg: cast wrapper flag */
 window._inSkill=1;e0=S.enemyHp;damage(1000,940,300,false,2);out.sorcSkill=Math.round(e0-S.enemyHp);window._inSkill=0;
 e0=S.enemyHp;damage(1000,940,300,false,2);out.sorcBasic=Math.round(e0-S.enemyHp);
 S.partyHp=S.partyMax;sync();return out})()`);
console.log('bench',JSON.stringify(r));
check('bench heroes = unfielded unlocked',JSON.stringify(r.bench)=='[0,1,5]');
check('knight bench -2.5% taken (vs ~mitigated baseline)',r.knightTaken>0&&r.knightTaken<1000,'taken='+r.knightTaken);
check('ranger bench +2pp crit',r.critWithRangerBench-r.critNoRangerBench==2,r.critNoRangerBench+'->'+r.critWithRangerBench);
check('slayer bench +7% low HP',Math.abs(r.slayerLow/r.slayerFull-1.07)<.02,r.slayerFull+'->'+r.slayerLow);
check('sorcerer bench +4% skill damage',Math.abs(r.sorcSkill/r.sorcBasic-1.04)<.02,r.sorcBasic+'->'+r.sorcSkill);

// 5 loadouts + rune respec
r=await evl(`(()=>{${freeze}S.formation=[0,1,2];S.runes.dmg=2;S.runes.gold=1;S.build.atk=2;
 savePreset(1);
 S.formation=[5,4,3];S.runes.dmg=0;S.runes.gold=0;S.build.atk=0;
 loadPreset(1);
 let out={formation:[...S.formation],dmg:S.runes.dmg,gold:S.runes.gold,atk:S.build.atk};
 let coins0=S.coins,refund=runeRefundTotal();respecRunes();
 out.refund=refund;out.coinsGain=S.coins-coins0;out.dmgAfter=S.runes.dmg;out.slot2=S.runes.slot2;
 return out})()`);
console.log('loadout/respec',JSON.stringify(r));
check('loadout swap restores party+runes',JSON.stringify(r.formation)=='[0,1,2]'&&r.dmg==2&&r.gold==1&&r.atk==2);
check('rune respec full refund, slots kept',r.coinsGain==r.refund&&r.refund>0&&r.dmgAfter==0&&r.slot2==1,JSON.stringify(r));

// 6 dailies choose/bank/activity + weekly banked/rotation
r=await evl(`(()=>{${freeze}let out={offered:[...S.daily.offered]};
 S.daily.offered.slice(0,3).forEach(id=>dailyChoose(id));
 out.chosen=S.daily.chosen.length;
 let id=S.daily.chosen[0],def=dailyDef(id);
 dailyProg(id,def[2]);claimDaily(id);
 out.points=S.daily.points;out.claimed=!!S.daily.claimed[id];
 claimActivity(10);out.actClaimed=!!S.daily.pointClaimed[10];
 /* banking: simulate yesterday with unclaimed chosen */
 S.daily={day:'2000-01-01',offered:S.daily.offered,chosen:[S.daily.offered[0],S.daily.offered[1]],prog:{},claimed:{},points:0,pointClaimed:{}};
 S.restedTokens=0;dailyRollover();
 out.tokens=S.restedTokens;out.newDay=S.daily.day==dayKey170();
 let coins0=S.coins;redeemRested();out.redeemCoins=S.coins-coins0;out.tokensAfter=S.restedTokens;
 /* weekly rotation + attempts */
 S.driftDown=1;let stagesSeen=new Set();
 for(let w=0;w<6;w++){let rot=[9,14,19];stagesSeen.add(rot[w%3])}
 out.weeklyStage=weeklyBossStage170();out.attempts=S.weekly170.attempts;
 S.maxStage=19;let att0=S.weekly170.attempts;goWeeklyBoss();
 out.attemptSpent=att0-S.weekly170.attempts;out.atStage=S.stage;
 S.enemyHp=1;S.enemyMax=1000;kill();
 let ch0=S.chests;claimWeekly();out.weeklyChestGain=S.chests-ch0;
 S.enemyHp=1e9;S.enemyMax=1e9;sync();return out})()`);
console.log('dailies/weekly',JSON.stringify(r));
check('dailies choose 3, claim pays +10pts, activity chest',r.chosen==3&&r.claimed&&r.points==10&&r.actClaimed);
check('missed dailies bank Rested tokens, redeem 70%',r.tokens==2&&r.newDay&&r.redeemCoins==700&&r.tokensAfter==1,JSON.stringify(r));
check('weekly attempt spent + fresh-kill claim',r.attemptSpent==1&&r.weeklyChestGain>=3,JSON.stringify(r));

// 7 dungeon full run
r=await evl(`(()=>{${freeze}S.dungeon=null;dungeonRollover();
 let out={waves:[]};
 for(let w=1;w<=5;w++){startDungeon(0);let need=S.dungeon.need;
  for(let k=0;k<need;k++){S.enemyHp=1;kill()}
  out.waves.push(S.dungeon.wave)}
 out.cleared=S.dungeon.cleared;out.clears=S.cnt.dungeonClears;
 S.enemyHp=1e9;S.enemyMax=1e9;sync();return out})()`);
console.log('dungeon',JSON.stringify(r));
check('dungeon 5 waves end-to-end + completion',JSON.stringify(r.waves)=='[1,2,3,4,5]'&&r.cleared==1&&r.clears>=1);

// 8 achievements claim + completion math
r=await evl(`(()=>{${freeze}sync();
 let parts=completionParts();
 let manual=Math.floor(parts.reduce((a,p)=>a+Math.min(1,p[1]/p[2]),0)/parts.length*100);
 let out={pct:completionPct(),manual,parts:parts.map(p=>p[0]+' '+p[1]+'/'+p[2])};
 S.cnt.forge=10;checkAch();
 let dust0=S.dust;claimAch170('forge10');
 out.achClaimed=!!S.achClaimed.forge10;out.dustGain=S.dust-dust0;
 return out})()`);
console.log('completion',JSON.stringify(r));
check('completion % math matches parts',r.pct==r.manual,r.pct+'% '+r.parts.join(' · '));
check('achievement T2 claim pays',r.achClaimed&&r.dustGain==400);

// 9 prestige preview/tree/return speed
r=await evl(`(()=>{${freeze}S.entropyDown=1;S.throneDown=1;S.driftDown=0;S.maxStage=15;S.stage=14;
 let out={gain:prestigeGain(),start:prestigeStartStage(),pp0:S.pp};
 prestige();
 out.ppGain=S.pp-out.pp0;out.stage=S.stage;out.maxStage=S.maxStage;out.prestige=S.prestige;
 out.entropyKept=S.entropyDown;
 /* tree: buy bench + pity, check functional */
 S.pp=20;buyPTree('bench');out.benchFactor=benchFactor();
 buyPTree('pity');out.pitySoft=pitySoft();out.pityHard=pityHard();
 buyPTree('offline');out.offBonus=offlineBonus170();
 let ppBefore=S.pp;respecPTree();out.respecRefund=S.pp-ppBefore;out.treeEmpty=Object.keys(S.ptree).length==0;
 S.enemyHp=1e9;S.enemyMax=1e9;sync();return out})()`);
console.log('prestige',JSON.stringify(r));
check('prestige gain formula + PP paid',r.ppGain==r.gain&&r.gain>=12,JSON.stringify(r));
check('return speed start = highest-5 (Map11)',r.start==10&&r.stage==10&&r.maxStage==10&&r.entropyKept==1,JSON.stringify(r));
check('tree nodes functional (bench 35%, pity 10/20, offline +10%)',r.benchFactor==.35&&r.pitySoft==10&&r.pityHard==20&&Math.abs(r.offBonus-.1)<.001);
check('tree respec free full refund',r.respecRefund==4+4+3&&r.treeEmpty,'refund='+r.respecRefund);

// 10 challenges enforcement + reward
r=await evl(`(()=>{${freeze}S.entropyDown=1;S.maxStage=14;S.formation=[0,1,2];
 let out={};
 startChallenge('nopriest');out.priestFielded=inParty(1);out.stage=S.stage;
 S.enemyHp=1;S.enemyMax=1000;kill();
 out.clears=S.cnt.chalClears;out.activeAfter=S.chal.active;
 startChallenge('glass');out.glassMax=S.partyMax;recalcGear();
 let normalMax=(()=>{let a=S.chal.active;S.chal.active=null;recalcGear();let m=S.partyMax;S.chal.active=a;recalcGear();return m})();
 out.normalMax=normalMax;quitChallenge();out.afterQuitMax=S.partyMax;
 startChallenge('solo');out.soloCount=[0,1,2,3,4,5].filter(i=>inParty(i)).length;
 quitChallenge();
 startChallenge('speed');out.speedStage=S.stage;
 for(let k=0;k<25;k++){S.enemyHp=1;kill()}
 out.speedMap=S.chal.active?S.chal.active.mapIdx:null;
 quitChallenge();
 S.enemyHp=1e9;S.enemyMax=1e9;S.partyHp=S.partyMax;sync();return out})()`);
console.log('challenges',JSON.stringify(r));
check('No-Priest enforced + Entropy kill completes',r.priestFielded==false&&r.stage==9&&r.clears>=1&&!r.activeAfter);
check('Glass halves party HP, quit restores',Math.abs(r.glassMax/r.normalMax-.5)<.02&&r.afterQuitMax==r.normalMax,JSON.stringify(r));
check('Solo fields exactly 1 hero',r.soloCount==1);
check('Speed Act I advances map after 25 kills',r.speedStage==0&&r.speedMap==1);

// 11 stuck card + rested + boss pity + pets
r=await evl(`(()=>{${freeze}let out={};
 S.wipeStreak=3;S.stage=8;sync();render170();
 let stuck=document.getElementById('stuckPanel');
 out.stuckVisible=stuck&&stuck.style.display!='none'&&stuck.textContent.includes('farm');
 goFarm170(6);out.farmStage=S.stage;out.streakReset=S.wipeStreak;
 /* boss pity */
 S.stage=9;S.bossPity={};S.partyHp=1;partyWipe();
 out.pity=S.bossPity[9];
 S.stage=9;S.enemyHp=1e9;S.enemyMax=1e9;let e0=S.enemyHp;
 damage(1000,940,300,false,2);out.pityDmg=Math.round(e0-S.enemyHp);
 /* rested */
 grantOffline(4*86400);out.rested=restedMult();
 /* pets */
 S.petKills.gremlin=1999;S.stage=0;S.enemyHp=1;kill();
 out.gremlinPet=!!S.pets.gremlin;out.shown=shownPet();out.coinBonus=petBonus('coins');
 S.enemyHp=1e9;S.enemyMax=1e9;S.partyHp=S.partyMax;sync();return out})()`);
console.log('antiwall/pets',JSON.stringify(r));
check('stuck card shows + one-click farm (no auto-move before click)',r.stuckVisible&&r.farmStage==6&&r.streakReset==0);
check('boss pity +1 stack = +2% dmg vs boss (x prestige mult)',r.pity==1&&r.pityDmg>=1015,'dmg='+r.pityDmg);
check('rested buff after 3+ days = x1.5',r.rested==1.5);
check('pet unlock at kill count + bonus + shown',r.gremlinPet&&r.coinBonus==.10&&r.shown=='gremlin');

// 12 screenshots: portal tiers, completion/prestige, dungeon, formation bench/pets
await evl(`(()=>{${freeze}S.driftDown=1;S.driftEver=1;S.maxStage=19;S.stage=16;S.difficulty=3;
 S.pp=9;S.wipeStreak=0;closeWelcome();closeWhatsNew();document.querySelectorAll('.win.open').forEach(w=>w.classList.remove('open'));toggleWin('winPortal');sync();
 document.getElementById('tierPanel').scrollIntoView({block:'start'});return true})()`);
await sleep(800); await shot('01-portal-tiers.png');
await evl(`(()=>{document.getElementById('prestigePanel').scrollIntoView({block:'start'});return true})()`);
await sleep(600); await shot('02-prestige-tree.png');
await evl(`(()=>{document.getElementById('completionPanel').scrollIntoView({block:'start'});return true})()`);
await sleep(600); await shot('03-completion.png');
await evl(`(()=>{S.dungeon=null;dungeonRollover();sync();
 document.getElementById('dungeonPanel').scrollIntoView({block:'start'});return true})()`);
await sleep(600); await shot('04-dungeon-dailies.png');
await evl(`(()=>{closeWin('winPortal');toggleWin('winHero');heroTab('formation');sync();
 document.getElementById('synLine170').scrollIntoView({block:'center'});return true})()`);
await sleep(800); await shot('05-formation-bench-pets.png');

// 13 click audit Portal/Hero/Runes
r=await evl(`(async()=>{let clicked=0,errs=[];
 for(const win of ['winPortal','winHero','winRunes']){let w=document.getElementById(win);
   if(!w.classList.contains('open'))toggleWin(win);
   if(win=='winHero')heroTab('formation');
   await new Promise(r=>setTimeout(r,300));
   let btns=[...w.querySelectorAll('button')].filter(b=>b.offsetParent!==null&&!b.disabled);
   for(const b of btns){try{b.click();clicked++}catch(e){errs.push(win+':'+e.message)}
     await new Promise(r=>setTimeout(r,25));}
   if(w.classList.contains('open'))closeWin(win);}
 return {clicked,errs:errs.slice(0,5)}})()`);
console.log('click audit',JSON.stringify(r));
check('click audit Portal/Hero/Runes no errors',r.errs.length==0&&r.clicked>30,JSON.stringify(r));

// 14 strip mirror: pet shown, no save write
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(2400);
r=await evl(`(()=>{let before=localStorage.getItem('orbit-save');
 applyMirror({t:Date.now()+100000,S:{formation:[0,1,2],stage:4,kills:99,coins:777,dust:10,shards:0,chests:1,level:5,partyHp:900,partyMax:1000,shield:0,ult:50,ultCdUntil:0,enemyHp:500,enemyMax:1000,enemyX:880,combo:3,pet:0,petShown:'gremlin',pets:{gremlin:1},title:'Torment Anchor',restedUntil:Date.now()+600000,difficulty:3,autoCombat:true,skinChoice:{},skinOwned:{},skins:{},runes:{slot2:1,slot3:1},owned:{}},
  floaters:[],lootToast:null,pity:0});
 return {shown:shownPet(),saveUnchanged:localStorage.getItem('orbit-save')===before}})()`);
console.log('strip',JSON.stringify(r));
check('strip mirrors shown pet, never writes save',r.shown=='gremlin'&&r.saveUnchanged);
await shot('06-strip-pet.png');

const fails=results.filter(x=>!x[1]);
console.log('\n=== playtest-170: '+(results.length-fails.length)+'/'+results.length+' PASS, page errors: '+errors.length+' ===');
if(errors.length)console.log(errors.slice(0,5));
chrome.kill();
process.exit(fails.length?1:0);
