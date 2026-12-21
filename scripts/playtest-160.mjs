// ORBIT 0.16.0 seeded headless playtest: loot depth (CDP, same pattern as playtest-150).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'loot160'); mkdirSync(outDir, { recursive: true });
const PORT = 9344;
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
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window._confirmAnswer=true;window._lastConfirm='';window.confirm=m=>{window._lastConfirm=m;return window._confirmAnswer};window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};
async function loadFresh(){ await send('Page.navigate',{url}); await sleep(2000);
  await evl(`localStorage.clear()`); await send('Page.navigate',{url}); await sleep(2600); }
const freeze=`S.autoCombat=false;S.enemyHp=1e9;S.enemyMax=1e9;S.partyHp=S.partyMax;`;

// 1 fresh: starter unchanged, version, pity UI
await loadFresh();
let r=await evl(`(()=>{${freeze}sync();let st=instList()[0];
 return {version:ORBIT_VERSION,n:instList().length,starter:st&&[st.base,st.rar,st.pre,st.suf,st.eq],
 dps:heroDps(2),tiles:document.querySelectorAll('#inventory .item').length,
 whatsNew:document.getElementById('whatsNew').classList.contains('open')}})()`);
console.log('fresh',JSON.stringify(r));
check('version 0.16.0',r.version=='0.16.0');
check('fresh starter Common, no affixes, equipped',r.n==1&&r.starter[0]=='nebula_bow'&&r.starter[1]=='Common'&&!r.starter[2]&&!r.starter[3]&&r.starter[4]==2,JSON.stringify(r.starter));
check('fresh no whats-new wall',!r.whatsNew);
await shot('01-fresh-inventory.png');

// 2 migration from 0.15 save: gear preserved + affixes, deterministic
const oldSave=`(()=>{let sv=JSON.parse(localStorage.getItem('orbit-save')||'{"S":{}}');let S0=sv.S;
 S0.kills=500;S0.maxStage=6;S0.stage=4;S0.dust=900;S0.coins=5000;S0.seen150=1;delete S0.seen160;delete S0.inst;delete S0.heroInst;
 S0.runes.slot2=1;S0.runes.slot3=1;S0.owned={5:1};S0.formation=[0,1,2];S0.selHero=2;
 S0.heroLv={0:8,1:7,2:9,5:5};
 S0.loot={nebula_bow:2,comet_bow:1,nebula_cloak:1,ring:3,amulet:1,void_sword:1,orbit_shield:1,sun_staff:1,starfall_bow:1,boots:2};
 S0.heroSlots={2:{weapon:'comet_bow',armor:'nebula_cloak',ring:'ring',amulet:'amulet'},0:{weapon:'void_sword',armor:'orbit_shield'},1:{weapon:'sun_staff'}};
 S0.heroGear={2:'comet_bow',0:'void_sword',1:'sun_staff'};
 localStorage.setItem('orbit-save',JSON.stringify({S:S0,t:Date.now()}));return true})()`;
await evl(oldSave); await send('Page.navigate',{url}); await sleep(2600);
r=await evl(`(()=>{${freeze}sync();
 return {n:instList().length,loot:S.loot,eq:[0,1,2].map(i=>heroInsts(i).map(x=>x.base+':'+x.rar+':'+(x.pre?x.pre.join(''):'-')+'/'+(x.suf?x.suf.join(''):'-'))),
 tiersOk:instList().every(x=>[x.pre,x.suf].every(a=>!a||a[1]<=2)),
 affixed:instList().filter(x=>x.pre||x.suf).length,
 sig:instList().map(x=>x.base+x.rar+(x.pre?x.pre.join(''):'')+(x.suf?x.suf.join(''):'')).join('|'),
 whatsNew:document.getElementById('whatsNew').classList.contains('open')}})()`);
console.log('migration',JSON.stringify(r).slice(0,600));
check('migration instance count = copies (14)',r.n==14,'n='+r.n);
check('migration equipped preserved',JSON.stringify(r.eq).includes('comet_bow')&&JSON.stringify(r.eq).includes('void_sword')&&JSON.stringify(r.eq).includes('sun_staff'));
check('migration affixes tier<=II, all non-Common affixed',r.tiersOk&&r.affixed==8,'affixed='+r.affixed+' (6 Common bases have 0 by design)');
check('returning player sees whats-new',r.whatsNew);
await evl(`closeWhatsNew()`);
const sig1=r.sig;
await evl(oldSave); await send('Page.navigate',{url}); await sleep(2600);
r=await evl(`(()=>{${freeze}closeWhatsNew();return instList().map(x=>x.base+x.rar+(x.pre?x.pre.join(''):'')+(x.suf?x.suf.join(''):'')).join('|')})()`);
check('migration deterministic',r===sig1);

// 3 smart loot distribution + wishlist
r=await evl(`(()=>{${freeze}
 let seed=12345;Math.random=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 S.wishlist=null;let buckets={fielded:0,owned:0,unowned:0,universal:0};
 for(let i=0;i<4000;i++){let b=smartBase('Rare','kill');let c=itemClass(b);
   if(c==null)buckets.universal++;else if(S.formation.includes(c))buckets.fielded++;
   else if(heroUnlocked(c))buckets.owned++;else buckets.unowned++}
 S.wishlist=5;let wish=0,cls=0;
 for(let i=0;i<2000;i++){let b=smartBase('Rare','kill');let c=itemClass(b);if(c!=null){cls++;if(c==5)wish++}}
 S.wishlist=null;
 return {buckets,wishShare:+(wish/cls).toFixed(3)}})()`);
console.log('smart',JSON.stringify(r));
{const b=r.buckets,cls=b.fielded+b.owned+b.unowned;
 check('smart loot fielded ~85% of class drops (70/20/10 + 50% wishlist)',Math.abs(b.fielded/cls-.85)<.04,(b.fielded/cls).toFixed(3));
 check('smart loot other-owned ~10%, unowned ~5%',Math.abs(b.owned/cls-.10)<.03&&Math.abs(b.unowned/cls-.05)<.03,(b.owned/cls).toFixed(3)+'/'+(b.unowned/cls).toFixed(3));
 check('universal ~25% of drops',Math.abs(b.universal/4000-.25)<.04,(b.universal/4000).toFixed(3));
 check('wishlist class ~60% of class drops (50% wishlist + owned-bucket share)',r.wishShare>.54&&r.wishShare<.68,String(r.wishShare));}

// 4 pity: hard guarantee + soft ramp
r=await evl(`(()=>{${freeze}S.pity=24;let inst=rollLootDrop('elite');
 let hard={rar:inst.rar,pity:S.pity};
 S.pity=20;let leg=0;for(let i=0;i<2000;i++)if(rollRarity160('chest')=='Legendary')leg++;
 S.pity=0;let base=0;for(let i=0;i<2000;i++)if(rollRarity160('chest')=='Legendary')base++;
 return {hard,softRate:+(leg/2000).toFixed(3),baseRate:+(base/2000).toFixed(3)}})()`);
console.log('pity',JSON.stringify(r));
check('pity hard guarantee at 25',r.hard.rar=='Legendary'&&r.hard.pity==0,JSON.stringify(r.hard));
check('pity soft ramp >> base legendary rate',r.softRate>r.baseRate*3&&r.baseRate<.06,r.softRate+' vs '+r.baseRate);

// 5 reroll keep/new + temper charges
r=await evl(`(()=>{${freeze}S.dust=5000;
 let inst=makeInst('comet_bow','Rare','test',null,{affixes:{pre:['sharp',1],suf:['lucky',1]}});
 window._selInst=inst.uid;let before=affixText(inst.pre);
 rerollAffixInst(inst.uid,'pre');let pend=window._pendingReroll&&affixText(window._pendingReroll.affix);
 rerollResolve(false);let kept=affixText(inst.pre);
 rerollAffixInst(inst.uid,'pre');let pend2=affixText(window._pendingReroll.affix);
 rerollResolve(true);let took=affixText(inst.pre);
 let charges0=inst.temp;temperInst(inst.uid,'pre');let t1=inst.pre[1];
 temperInst(inst.uid,'pre');let t2=inst.pre[1],chargesLeft=inst.temp;
 let dustBefore=S.dust;temperInst(inst.uid,'suf');let blocked=(S.dust==dustBefore);
 return {before,pend,kept,pend2,took,charges0,t1,t2,chargesLeft,blocked,rr:inst.rr}})()`);
console.log('reroll/temper',JSON.stringify(r));
check('reroll keep-current works',r.kept==r.before&&!!r.pend);
check('reroll take-new works',r.took==r.pend2);
check('temper I->II->III, charges exhaust, then blocked',r.t1==2&&r.t2==3&&r.chargesLeft==0&&r.blocked,JSON.stringify(r));

// 6 salvage protections + bulk
r=await evl(`(()=>{${freeze}
 let spare=makeInst('ring','Common','test');let spare2=makeInst('ring','Uncommon','test');
 let locked=makeInst('earring','Rare','test');locked.lock=1;
 let leg=makeInst('quiver','Legendary','test');let setPiece=makeInst('boots','Rare','test');
 let plan=salvagePlan();let dust0=S.dust;salvageDuplicates();
 return {planCopies:plan.copies,planDust:plan.dust,gained:S.dust-dust0,
  spareGone:!instByUid(spare.uid)&&!instByUid(spare2.uid),
  kept:!!instByUid(locked.uid)&&!!instByUid(leg.uid)&&!!instByUid(setPiece.uid),
  equippedKept:heroInsts(2).length>=3}})()`);
console.log('salvage',JSON.stringify(r));
check('bulk salvage only unprotected spares',r.spareGone&&r.kept&&r.equippedKept&&r.gained==r.planDust&&r.planCopies>=2,JSON.stringify(r));

// 7 targeted forge choose 1 of 3 + cube upgrade + set swap
r=await evl(`(()=>{${freeze}S.dust=5000;window._forgeCls=2;let n0=instList().length,d0=S.dust;
 forgeRoll('weapon');let choices=window._forgeChoices.map(c=>c.rar+' '+c.base);
 forgeChoose(1);
 let up=[makeInst('quiver','Rare','test'),makeInst('nebula_bow','Rare','test'),makeInst('comet_bow','Uncommon','test')];
 window._cubeSel=up.map(x=>x.uid);let n1=instList().length;cubeUpgrade();
 let upgraded=instList()[instList().length-1];
 let dup=makeInst('boots','Rare','test');cubeSetSwap(dup.uid);
 let swapped=instList()[instList().length-1];
 return {choices,forgeNet:instList().length-n0-0,dustSpent:d0-S.dust,
  upgradeRar:upgraded.rar,upgradeBase:upgraded.base,upgradeSlot:itemMeta(upgraded.base).slot,
  swapBase:swapped.base,swapSet:itemMeta(swapped.base).set}})()`);
console.log('forge/cube',JSON.stringify(r));
check('forge roll 3 choose 1',r.choices.length==3&&r.dustSpent>=400,JSON.stringify(r.choices));
check('cube 3 same slot+class -> +1 rarity (min Uncommon -> Rare weapon)',r.upgradeRar=='Rare'&&r.upgradeSlot=='weapon',r.upgradeRar+' '+r.upgradeBase);
check('set swap duplicate -> other set piece',r.swapSet=='Comet Set'&&r.swapBase!='boots',r.swapBase);

// 8 compare deltas vs manual heroDps + filters/sort/lock + auto-equip
r=await evl(`(()=>{${freeze}S.selHero=2;
 let cand=makeInst('starfall_bow','Legendary','test',null,{affixes:{pre:['sharp',3],suf:['deadly',3]}});
 let c=compareInst(cand,2);
 let cur=equippedInst(2,'weapon');let dpsBefore=heroDps(2);
 let savedUid=cur.uid;equipInst(cand.uid,2);let dpsAfter=heroDps(2);
 equipInst(savedUid,2);
 window._invFilter='Legendary';window._invSort='Power';_invSig='';refreshInventory();
 let legTiles=document.querySelectorAll('#inventory .item').length;
 let legExpected=instList().filter(x=>x.rar=='Legendary').length;
 window._invFilter='All';_invSig='';refreshInventory();
 let powers=[...document.querySelectorAll('#inventory .item small')].map(e=>+e.textContent.split(' ').pop());
 let sorted=powers.every((v,i)=>i==0||powers[i-1]>=v);
 /* auto-equip: lock current weapon, preview must not change weapon */
 let w=equippedInst(2,'weapon');w.lock=1;
 let prev=autoEquipPreview('dps');let weaponInPreview=prev.changes.some(ch=>ch.slot=='weapon');
 w.lock=0;let prev2=autoEquipPreview('dps');
 let weaponChange=prev2.changes.find(ch=>ch.slot=='weapon');
 autoEquipApply();let equippedNow=equippedInst(2,'weapon').base;
 return {dDps:c.dDps,manual:dpsAfter-dpsBefore,dPow:c.dPow,legTiles,legExpected,sorted,
  weaponInPreview,weaponChange:weaponChange&&weaponChange.to.base,equippedNow}})()`);
console.log('compare',JSON.stringify(r));
check('compare DPS delta matches manual equip',r.dDps==r.manual,r.dDps+' vs '+r.manual);
check('filter Legendary tiles',r.legTiles==r.legExpected,r.legTiles+'/'+r.legExpected);
check('sort Power desc',r.sorted);
check('auto-equip respects locked slot',r.weaponInPreview==false);
check('auto-equip preview+apply equips best weapon',r.equippedNow=='starfall_bow',r.equippedNow);

// 9 sets 2+2 and 3pc
r=await evl(`(()=>{${freeze}
 /* ranger: nebula_bow+nebula_cloak (Nebula 2pc); knight: amulet is universal... use comet boots+bracelet on hunter? fielded 0,1,2.
    Comet pieces: comet_bow(ranger) conflicts; boots(hunter) not fielded. Use Void: void_sword+orbit_shield on knight (2pc) + Nebula 2pc on ranger = 2+2 */
 unequipSlot(2,'amulet');unequipSlot(2,'ring'); /* Void amulet -> Void 3pc; earring -> Nebula 3pc */
 let nb=instList().find(x=>x.base=='nebula_bow')||makeInst('nebula_bow','Rare','test');
 equipInst(nb.uid,2);
 let m22=setMult();let sets=activeSets().map(x=>x[0]+'x'+x[1]);
 let earring=makeInst('earring','Rare','test');equipInst(earring.uid,2); /* Nebula 3pc: bow+cloak+earring */
 let m3=setMult();let sets3=activeSets().map(x=>x[0]+'x'+x[1]);
 return {m22:+m22.toFixed(3),sets,m3:+m3.toFixed(3),sets3}})()`);
console.log('sets',JSON.stringify(r));
check('set 2+2 = +14%',Math.abs(r.m22-1.14)<.001,JSON.stringify(r));
check('set 3pc+2pc = +19% (12+7)',Math.abs(r.m3-1.19)<.001,JSON.stringify(r));

// 10 legendary powers unit checks
r=await evl(`(()=>{${freeze}let out={};
 const give=(base,hero)=>{let inst=makeInst(base,'Legendary','test');equipInst(inst.uid,hero);return inst};
 /* ring: boss vs trash */
 give('ring',2);S.stage=0;S.enemyHp=1e9;S.enemyMax=1e9;let hp0=S.enemyHp;damage(1000,940,300,false,2);out.ringTrash=Math.round(hp0-S.enemyHp);
 S.stage=9;S.enemyHp=1e9;hp0=S.enemyHp;damage(1000,940,300,false,2);out.ringBoss=Math.round(hp0-S.enemyHp);S.stage=0;
 /* starfall chain */
 give('starfall_bow',2);S.enemyHp=1e9;hp0=S.enemyHp;damage(1000,940,300,true,2);out.chain=Math.round(hp0-S.enemyHp);
 /* orbit shield negate */
 give('orbit_shield',0);window._knightGuard=1;S.partyHp=S.partyMax;let php=S.partyHp;
 out.negate1=partyHit(500);out.hpAfterNegate=php-S.partyHp;out.negate2=partyHit(500);
 /* eclipse + black hole kill refunds */
 give('eclipse_blade',5);S.owned[5]=1;if(!S.formation.includes(5))S.formation=[0,5,2];
 give('black_hole_core',2);S.ult=10;S.enemyHp=1;S.enemyMax=1000;kill();out.ultAfterKill=S.ult;
 S.formation=[0,1,2];S.enemyHp=1e9;S.enemyMax=1e9;
 /* sun staff: ult rate tradeoff via gainUltFromDamage cap window */
 give('sun_staff',1);out.sunLeg=legEquipped(1,'sun_staff');
 /* galaxy + comet equipped checks (proc paths exercised in click audit / frames) */
 S.owned[3]=1;S.owned[4]=1;S.heroLv[3]=9;S.heroLv[4]=9;give('galaxy_orb',3);give('comet_crossbow',4);
 out.galaxy=legEquipped(3,'galaxy_orb');out.comet=legEquipped(4,'comet_crossbow');
 out.partyMax=S.partyMax;recalcGear();out.partyMaxAfter=S.partyMax;
 return out})()`);
console.log('leg powers',JSON.stringify(r));
check('ring power trash -6% / boss +12%',r.ringTrash<1000&&r.ringBoss>1000,JSON.stringify(r));
check('starfall chain adds bonus on crit',r.chain>1500,'chain total='+r.chain);
check('orbit shield negates first hit only',r.negate1==0&&r.hpAfterNegate==0&&r.negate2>0,JSON.stringify(r));
check('eclipse+blackhole kill ult refund (+6+2, focus may scale)',r.ultAfterKill>=18,'ult='+r.ultAfterKill);
check('sun/galaxy/comet legendary equipped',r.sunLeg&&r.galaxy&&r.comet);

// 11 screenshots: inventory compare, cube forge/reroll, legendary detail
await evl(`(()=>{${freeze}S.selHero=2;S.dust=5000;
 let leg=instList().find(x=>x.base=='starfall_bow'&&x.rar=='Legendary');
 window._selInst=leg.uid;window._invFilter='All';_invSig='';refreshInventory();
 toggleWin('winHero');sync();let d=document.querySelector('#winHero .itemDetail');if(d)d.scrollIntoView({block:'center'});return true})()`);
await sleep(700); await shot('02-inventory-compare-legendary.png');
await evl(`(()=>{closeWin('winHero');toggleWin('winCube');window._forgeCls=2;forgeRoll('weapon');
 let inst=instList().find(x=>x.pre&&x.suf);window._selInst=inst.uid;rerollAffixInst(inst.uid,'pre');
 renderCube();let d=document.getElementById('reroll');if(d)d.scrollIntoView({block:'start'});document.getElementById('winCube').scrollTop+=420;return true})()`);
await sleep(700); await shot('03-cube-forge-reroll.png');
r=await evl(`(()=>({forgeChoices:(window._forgeChoices||[]).length,pending:!!window._pendingReroll,
 pityText:document.getElementById('reroll').textContent.includes('Legendary pity')}))()`);
check('cube forge choices + reroll pending + pity counter visible',r.forgeChoices==3&&r.pending&&r.pityText,JSON.stringify(r));

// 12 click audit Hero + Cube (changed UI)
r=await evl(`(async()=>{let clicked=0,errs=[];
 for(const win of ['winHero','winCube']){let w=document.getElementById(win);
   if(!w.classList.contains('open'))toggleWin(win);
   await new Promise(r=>setTimeout(r,300));
   let btns=[...w.querySelectorAll('button')].filter(b=>b.offsetParent!==null);
   for(const b of btns){try{b.click();clicked++}catch(e){errs.push(win+':'+e.message)}
     await new Promise(r=>setTimeout(r,30));}
   if(w.classList.contains('open'))closeWin(win);}
 return {clicked,errs:errs.slice(0,5)}})()`);
console.log('click audit',JSON.stringify(r));
check('click audit Hero/Cube no errors',r.errs.length==0&&r.clicked>20,JSON.stringify(r));

// 13 strip mirror: loot toast + floaters, no save write
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(2400);
r=await evl(`(()=>{let before=localStorage.getItem('orbit-save');
 applyMirror({t:Date.now()+100000,S:{formation:[0,1,2],stage:4,kills:99,coins:777,dust:10,shards:0,chests:1,level:5,partyHp:900,partyMax:1000,shield:0,ult:50,ultCdUntil:0,enemyHp:500,enemyMax:1000,enemyX:880,combo:3,pet:0,difficulty:0,autoCombat:true,skinChoice:{},skinOwned:{},skins:{},runes:{slot2:1,slot3:0},owned:{}},
  floaters:[{x:880,y:190,text:'🎁 Starfall',color:'#f59e0b',life:60}],
  lootToast:{seq:42,text:'🎁 Legendary Starfall',color:'#f59e0b'},pity:7});
 return {toast:document.getElementById('toast').textContent,
  toastVisible:document.getElementById('toast').style.display,
  floater:floaters.some(f=>f.text.includes('Starfall')),
  saveUnchanged:localStorage.getItem('orbit-save')===before}})()`);
console.log('strip',JSON.stringify(r));
check('strip loot toast + floater mirrored',r.toast.includes('Legendary Starfall')&&r.floater,JSON.stringify(r));
check('strip never writes save',r.saveUnchanged);
await shot('04-strip.png');

const fails=results.filter(x=>!x[1]);
console.log('\\n=== playtest-160: '+(results.length-fails.length)+'/'+results.length+' PASS, page errors: '+errors.length+' ===');
if(errors.length)console.log(errors.slice(0,5));
chrome.kill();
process.exit(fails.length?1:0);
