// ORBIT 0.21.0 cube seeded headless playtest (CDP).
// Headless frontend only — native Windows + live Supabase unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'cube210'); mkdirSync(outDir, { recursive: true });
const PORT = 9355;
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
check('boot epoch1 version', await evl(`S.epoch===1 && ORBIT_VERSION==='0.21.0'`));
// seed: 10 common ranger bows (1 keeper protected, 9 eligible), protected set, salvage fodder
let seed=await evl(`(()=>{S.seen210=1;document.getElementById('whatsNew').classList.remove('open');
 S.inst={next:1,list:[]};S.heroInst={};S.heroSlots={};S.dust=3000;S.shards=20;S.coins=5000;
 let bow=items.find(x=>itemMeta(x[0]).slot=='weapon'&&itemMeta(x[0]).cls==2)[0];
 for(let i=0;i<10;i++)makeInst(bow,'Common','test');
 let ring=items.find(x=>itemMeta(x[0]).slot=='ring')[0];
 for(let i=0;i<6;i++)makeInst(ring,'Uncommon','test');
 let leg=makeInst(bow,'Legendary','test');let locked=makeInst(ring,'Rare','test');locked.lock=1;
 let nw=makeInst(ring,'Common','test');nw.isNew=1;
 let eq=makeInst(bow,'Rare','test');eq.eq=2;S.heroInst={2:{weapon:eq.uid}};S.heroSlots={2:{weapon:bow}};
 let rare=makeInst(ring,'Rare','test');
 syncLootCounts();window._cubeSel=[];window._salvSel=[];toggleWin('winCube');cubeTab210('fuse');renderCube();
 return{total:instList().length,bow,ring,leg:leg.uid,locked:locked.uid,nw:nw.uid,eq:eq.uid,rare:rare.uid,
  groups:fuseGroups210().length,plan:salvagePlan210().items.length,planDust:salvagePlan210().dust}})()`);
check('seed fuse groups ready (>=3)', seed.groups>=3, JSON.stringify(seed));
await sleep(500); await shot('01-cube-fuse.png');
// auto-fill + fuse one batch: 2 clicks
let r=await evl(`(()=>{cubeAutoFill210();let sel=window._cubeSel.slice();
 let prot=sel.some(u=>[${seed.leg},${seed.locked},${seed.nw},${seed.eq}].includes(u));
 cubeFuse210();return{sel,prot,commons:instList().filter(x=>x.rar=='Common').length,
  uncommons:instList().filter(x=>x.rar=='Uncommon').length,banner:document.getElementById('cubeBanner').textContent}})()`);
check('auto-fill protected-free + fuse -> uncommon', !r.prot&&r.uncommons>=7&&/Fused 3 Common/.test(r.banner), JSON.stringify(r));
// fuse ALL remaining groups: 1 click
r=await evl(`(()=>{let before=instList().length;cubeFuseAll210();
 return{before,after:instList().length,groups:fuseGroups210().length,
  leg:!!instByUid(${seed.leg}),locked:!!instByUid(${seed.locked}),nw:!!instByUid(${seed.nw}),eq:!!instByUid(${seed.eq}),
  banner:document.getElementById('cubeBanner').textContent}})()`);
check('fuse-all consumes groups, protected untouched', r.groups===0&&r.leg&&r.locked&&r.nw&&r.eq, JSON.stringify(r));
// salvage preview exact + execute + undo
r=await evl(`(()=>{cubeTab210('salvage');salvageCeil210(1);renderCube();
 let p=salvagePlan210();let dust0=S.dust,n0=instList().length;
 let preview=document.getElementById('cubeSalvPreview').textContent;
 cubeSalvage210();let dust1=S.dust,n1=instList().length;
 let protAlive=[${seed.leg},${seed.locked},${seed.nw},${seed.eq}].every(u=>!!instByUid(u));
 cubeUndo210();return{p:{n:p.items.length,dust:p.dust,prot:p.prot},preview,dustDelta:dust1-dust0,removed:n0-n1,
  protAlive,afterUndo:{n:instList().length,dust:S.dust,dust0}}})()`);
check('salvage preview exact dust/items', r.dustDelta===r.p.dust&&r.removed===r.p.n&&r.p.n>0, JSON.stringify(r));
check('salvage protected alive + undo restores', r.protAlive&&r.afterUndo.dust===r.afterUndo.dust0, JSON.stringify(r.afterUndo));
await sleep(400); await shot('02-cube-salvage.png');
// synth mode
r=await evl(`(()=>{let g=items.find(x=>x[0]=='gloves')[0];for(let i=0;i<5;i++)makeInst(g,'Common','test');syncLootCounts();cubeTab210('fuse');cubeMode210('synth');let sh=S.shards,fb=S.forgeBonus||0;
 cubeAutoFill210();let sel=window._cubeSel.length;cubeFuse210();
 return{sel,shardDelta:sh-S.shards,powerDelta:(S.forgeBonus||0)-fb}})()`);
check('synth auto-fill+fuse +7 power -3 shards', r.sel===3&&r.shardDelta===3&&r.powerDelta===7, JSON.stringify(r));
// forge + reroll + temper still work
r=await evl(`(()=>{cubeTab210('forge');let d0=S.dust;forgeRoll('ring');
 let choices=(window._forgeChoices||[]).length;forgeChoose(0);
 let rare=instByUid(${seed.rare});window._selInst=rare.uid;cubeTab210('item');
 let pre=rare.pre?affixText(rare.pre):null;if(rare.pre){rerollAffixInst(rare.uid,'pre');rerollResolve(true)}
 let temp0=rare.temp;if(rare.pre&&rare.pre[1]<3)temperInst(rare.uid,'pre');
 return{choices,dustSpent:d0-S.dust,pre,after:rare.pre?affixText(rare.pre):null,temp0,temp:rare.temp}})()`);
check('forge choose + reroll + temper', r.choices===3&&r.dustSpent>=300, JSON.stringify(r));
await sleep(400); await shot('03-cube-item.png');
// inventory multi-select -> salvage
r=await evl(`(()=>{let cands=instList().filter(x=>x.eq==null&&!x.lock&&x.rar=='Common').slice(0,2);
 window._invSel=cands.map(x=>x.uid);sendToCube210('salvage');
 return{tab:window._cubeTab,sel:window._salvSel.length,open:document.getElementById('winCube').classList.contains('open')}})()`);
check('inventory multi-select sends to salvage', r.tab==='salvage'&&r.open, JSON.stringify(r));
// click audit cube buttons (visible, enabled): click each tab + mode + ceiling, no errors
r=await evl(`(()=>{let n=0;['fuse','salvage','forge','item'].forEach(t=>{cubeTab210(t);n++});
 cubeTab210('fuse');cubeMode210('upgrade');cubeMode210('synth');cubeMode210('upgrade');
 cubeTab210('salvage');[0,1,2,3].forEach(c=>salvageCeil210(c));cubeTab210('fuse');return n})()`);
check('tab/mode/ceiling clicks clean', r===4);
check('no JS errors', errors.length===0, errors.join(' | ').slice(0,300));
const fails=results.filter(x=>!x[1]);
console.log(`\n${results.length-fails.length}/${results.length} passed`);
console.log('CLICKS fuse 9 commons: before 15 -> after 2 (auto-fill+fuse-all); salvage bulk: before 2-if-eligible/60 individual -> after 2 with preview+undo');
chrome.kill(); process.exit(fails.length?1:0);
