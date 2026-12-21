// ORBIT 0.20.0 reset epoch + Beatriz test partner seeded headless playtest (CDP).
// Headless frontend only — native Windows + live Supabase unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'reset200'); mkdirSync(outDir, { recursive: true });
const PORT = 9352;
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

// fresh boot, then seed a rich PRE-EPOCH (0.19-style) save, signed out
await nav(url,2000);
await evl(`localStorage.clear()`);
await nav(url,2200);
let r=await evl(`(()=>{let rich=JSON.parse(JSON.stringify(S));delete rich.epoch;
 rich.kills=5000;rich.level=30;rich.coins=99999;rich.maxStage=14;rich.stage=14;rich.prestige=2;
 rich.runes.slot2=1;rich.runes.slot3=1;rich.owned={3:1,4:1,5:1};rich.formation=[0,1,2];
 rich.skinOwned={2:{dog:1},4:{monkey:1}};rich.skinChoice={2:'dog',4:'monkey'};rich.skins={2:1};
 rich.watch={points:145,total:265,day:'2026-12-20',today:42,sec:37,code:'BEATRIZ',codeBonus:1,channel:'beatriz · Kick'};
 rich.settings={sound:1,dmgNums:0,opacity:77,strip180:{preset:'focus',streamer:0,hintSeen:1}};
 rich.autoCombat=false;rich.autoSkills={starfall:0};rich.lastPreset_stream='https://kick.com/beatriz';
 rich.tutorial=99;rich.seen190=0;rich.seen200=0;rich.loot={starfall_bow:1,nebula_bow:1};
 localStorage.removeItem('orbit-backup-epoch0');localStorage.removeItem('orbit-reset-notice');
 localStorage.setItem('orbit-save',JSON.stringify({S:rich,t:Date.now()-86400000}));
 return{version:ORBIT_VERSION,epoch:S.epoch}})()`);
check('version 0.20.0 fresh epoch 1',r.version=='0.20.0'&&r.epoch==1,JSON.stringify(r));

// epoch reset fires: modal + backup + fresh + settings kept + no offline/whatsnew
await nav(url,3000);
r=await evl(`(()=>{let arch=JSON.parse(localStorage.getItem('orbit-backup-epoch0')||'null');
 let code=document.getElementById('resetBackupCode').value;
 let decoded=null;try{decoded=JSON.parse(decodeURIComponent(escape(atob(code))))}catch(e){}
 return{modal:document.getElementById('resetModal').classList.contains('open'),
  whats:document.getElementById('whatsNew').classList.contains('open'),
  welcome:document.getElementById('welcomeBack').classList.contains('open'),
  summary:document.getElementById('resetOldSummary').textContent,
  btns:[...document.querySelectorAll('#resetModal button')].map(b=>({t:b.textContent.trim(),vis:b.getBoundingClientRect().width>0})),
  archKills:arch&&arch.S.kills,archAt:arch&&arch.archivedAt,codeKills:decoded&&decoded.S.kills,codeV:decoded&&decoded.v,
  epoch:S.epoch,kills:S.kills,level:S.level,coins:S.coins,prestige:S.prestige||0,
  opacity:S.settings.opacity,sound:S.settings.sound,preset:S.settings.strip180&&S.settings.strip180.preset,
  autoCombat:S.autoCombat,channel:S.watch.channel,wp:S.watch.points,codeBonus:S.watch.codeBonus,
  skins:Object.values(S.skinOwned||{}).filter(v=>v&&Object.keys(v).length).length,paused:!!S.paused,seen200:S.seen200,
  notice:!!localStorage.getItem('orbit-reset-notice')}})()`);
console.log('reset',JSON.stringify(r));
check('reset modal open, visible ✕/Copy/Start fresh',r.modal&&r.btns.some(b=>b.t=='✕'&&b.vis)&&r.btns.some(b=>/Copy backup/.test(b.t)&&b.vis)&&r.btns.some(b=>/Start fresh/.test(b.t)&&b.vis),JSON.stringify(r.btns));
check('old summary + backup archive + code (orbit-save-4)',/Lv 30/.test(r.summary)&&r.archKills==5000&&r.codeKills==5000&&r.codeV=='orbit-save-4',r.summary);
check('fresh state epoch1, wiped progress/skins/wp',r.epoch==1&&r.kills==0&&r.level==1&&r.coins==120&&r.prestige==0&&r.wp==0&&r.codeBonus==0&&r.skins==0,JSON.stringify(r));
check('settings/strip/auto/channel kept (id migrated)',r.opacity==77&&r.sound==1&&r.preset=='focus'&&r.autoCombat==false&&r.channel=='beatriz',JSON.stringify(r));
check('no offline welcome, no whats-new stack, combat paused, notice set',!r.welcome&&!r.whats&&r.paused&&r.notice&&r.seen200==1,JSON.stringify(r));
await shot('00-reset-modal.png');
const archAt=r.archAt;

// crash/close with modal open: re-shows, no re-wipe, archive untouched
await nav(url,3000);
r=await evl(`(()=>{let arch=JSON.parse(localStorage.getItem('orbit-backup-epoch0'));
 return{modal:document.getElementById('resetModal').classList.contains('open'),
  archAt:arch.archivedAt,archKills:arch.S.kills,epoch:S.epoch,coins:S.coins}})()`);
check('notice re-shows modal, archive never overwritten',r.modal&&r.archAt==archAt&&r.archKills==5000&&r.epoch==1,JSON.stringify(r));
// dismiss via Start fresh, progress, reload: exactly once
await evl(`document.querySelectorAll('#resetModal button').forEach(b=>{if(/Start fresh/.test(b.textContent))b.click()})`);
await sleep(400);
r=await evl(`(()=>{S.coins=555;saveGame(true);
 return{modal:document.getElementById('resetModal').classList.contains('open'),
  notice:!!localStorage.getItem('orbit-reset-notice'),paused:!!S.paused}})()`);
check('Start fresh dismisses, clears notice, unpauses',!r.modal&&!r.notice&&!r.paused,JSON.stringify(r));
await nav(url,2800);
r=await evl(`({modal:document.getElementById('resetModal').classList.contains('open'),
 whats:document.getElementById('whatsNew').classList.contains('open'),coins:S.coins,epoch:S.epoch})`);
check('exactly once: reload keeps progress, no modal',!r.modal&&r.coins>=555&&r.epoch==1,JSON.stringify(r));

// import pre-reset backup: restores, epoch stamped, device settings win
r=await evl(`(async()=>{let arch=JSON.parse(localStorage.getItem('orbit-backup-epoch0'));
 document.getElementById('saveBox').value=encodeSaveCode(arch.S);
 await importSave();
 let stamped=Object.keys(localStorage).filter(k=>k.startsWith('orbit-backup-')&&k!='orbit-backup-epoch0');
 return{kills:S.kills,level:S.level,epoch:S.epoch,opacity:S.settings.opacity,stamped:stamped.length}})()`);
check('import backup restores + epoch stamped + settings win',r.kills==5000&&r.level==30&&r.epoch==1&&r.opacity==77&&r.stamped>=1,JSON.stringify(r));
await nav(url,2800);
r=await evl(`({modal:document.getElementById('resetModal').classList.contains('open'),kills:S.kills,epoch:S.epoch})`);
check('imported save does not re-reset',!r.modal&&r.kills>=5000&&r.epoch==1,JSON.stringify(r));
await evl(`closeWhatsNew()`);

// manual type-RESET
await evl(`resetSave()`);
await sleep(300);
r=await evl(`(()=>{let inp=document.getElementById('manualResetInput');
 inp.value='reset';inp.dispatchEvent(new Event('input',{bubbles:true}));
 let btn=document.getElementById('manualResetBtn');
 return{open:document.getElementById('manualResetModal').classList.contains('open'),
  disabledLower:btn.disabled,
  cancel:[...document.querySelectorAll('#manualResetModal button')].some(b=>b.textContent.trim()=='Cancel'&&b.getBoundingClientRect().width>0)}})()`);
check('manual reset modal, Cancel visible, lowercase does not arm',r.open&&r.cancel&&r.disabledLower,JSON.stringify(r));
await shot('01-manual-reset-modal.png');
await evl(`(()=>{let inp=document.getElementById('manualResetInput');
 inp.value='RESET';inp.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
r=await evl(`(async()=>{await doManualReset();
 let arch=JSON.parse(localStorage.getItem('orbit-backup-epoch0'));
 return{open:document.getElementById('manualResetModal').classList.contains('open'),
  kills:S.kills,level:S.level,epoch:S.epoch,archKills:arch.S.kills,opacity:S.settings.opacity}})()`);
check('manual RESET wipes, epoch stays 1, epoch0 archive intact',!r.open&&r.kills==0&&r.level==1&&r.epoch==1&&r.archKills==5000&&r.opacity==77,JSON.stringify(r));
// settings restore button visible
await evl(`toggleWin('winSettings');refreshResetUI();document.getElementById('winSettings').scrollTop=9999`);
await sleep(500);
r=await evl(`(()=>{let b=document.getElementById('restoreBackupBtn');
 return{vis:b.style.display!='none'&&b.getBoundingClientRect().width>0,
  info:document.getElementById('backupInfo').textContent}})()`);
check('Settings restore pre-reset backup visible',r.vis&&/Lv 30/.test(r.info),JSON.stringify(r));
await shot('02-settings-reset.png');
await evl(`closeWin('winSettings')`);

// ---- Beatriz test partner (local test mode, signed out) ----
await evl(`setTab('watch');renderWatch()`);
await sleep(600);
r=await evl(`(()=>{let card=document.querySelector('#partnerRow .partnerBtn');
 return{card:card.textContent,badge:document.getElementById('watchModeBadge').textContent,
  header:document.querySelector('.browserHead b').textContent,
  how:document.getElementById('watchGrid').textContent.includes('No referral credit, deal or payout exists yet'),
  ledgerTitle:document.getElementById('watchLedgerTitle').textContent}})()`);
console.log('beatriz card',JSON.stringify(r));
check('Beatriz card TEST PARTNER + GTA/Valorant + code, LOCAL TEST badge',
 /Beatriz/.test(r.card)&&/TEST PARTNER/.test(r.card)&&/GTA/.test(r.card)&&/BEATRIZ/.test(r.card)&&r.badge=='LOCAL TEST'&&r.how,JSON.stringify(r));
r=await evl(`(async()=>{document.getElementById('refCode').value='BEATRIZ';await applyRefCode();
 let after1=S.watch.points;await applyRefCode();
 return{after1,after2:S.watch.points,codeBonus:S.watch.codeBonus,
  ledger:S.watch.ledger.map(e=>e.kind+':'+e.delta)}})()`);
check('code BEATRIZ +30 once, ledger entry',r.after1==30&&r.after2==30&&r.codeBonus==1&&r.ledger.includes('code:30'),JSON.stringify(r));
// URL detection: manual open selects, editing away clears, pop-out selects
r=await evl(`(async()=>{let u=document.getElementById('streamUrl');
 u.value='kick.com/beatriz/';await openPanel('stream');
 let sel={channel:S.watch.channel,watching:_watching,earning:watchEarning(),
  stopVis:document.getElementById('watchStopBtn').style.display!='none'};
 u.value='https://example.com/someone';u.dispatchEvent(new Event('input',{bubbles:true}));
 let cleared={channel:S.watch.channel,watching:_watching};
 u.value='https://www.kick.com/Beatriz?ref=x';popPanel('stream');
 return{sel,cleared,pop:{channel:S.watch.channel,watching:_watching,earning:watchEarning()},
  matchOther:!!matchPartnerUrl('https://kick.com/notbeatriz')}})()`);
check('URL detect open/pop selects+earns, edit away clears',
 r.sel.channel=='beatriz'&&r.sel.watching&&r.sel.earning&&r.sel.stopVis&&
 r.cleared.channel==''&&!r.cleared.watching&&r.pop.channel=='beatriz'&&r.pop.earning&&!r.matchOther,JSON.stringify(r));
// earn 1 WP (sec seeded 59), ledger aggregates; cap blocks
await evl(`(()=>{S.watch.sec=59;S.watch.today=0;_watching=true;renderWatch()})()`);
await sleep(1800);
r=await evl(`({points:S.watch.points,today:S.watch.today,
 earn:S.watch.ledger.filter(e=>e.kind=='earn').map(e=>e.delta+':'+e.channel)})`);
check('earn +1 WP local test, aggregated ledger',r.points==31&&r.today==1&&r.earn.includes('1:beatriz'),JSON.stringify(r));
await evl(`(()=>{S.watch.today=120;S.watch.sec=59;renderWatch()})()`);
await sleep(1500);
r=await evl(`({points:S.watch.points,today:S.watch.today})`);
check('daily cap 120 blocks earning',r.points==31&&r.today==120,JSON.stringify(r));
await evl(`(()=>{S.watch.today=1;stopWatching()})()`);
r=await evl(`({watching:_watching,stopVis:document.getElementById('watchStopBtn').style.display!='none'})`);
check('stop earning button works',!r.watching&&!r.stopVis,JSON.stringify(r));
// redeem with confirm + dim unaffordable
r=await evl(`(async()=>{let dustBefore=S.dust;await redeemWatch('dust');
 return{points:S.watch.points,dustGain:S.dust-dustBefore,redeemed:S.watch.redeemed,
  chestDim:document.querySelector('[data-redeem="chest"]').classList.contains('redeemDim'),
  ledger:S.watch.ledger.map(e=>e.kind+':'+e.delta)}})()`);
check('redeem dust 20 WP, redeemed total, chest dimmed unaffordable',
 r.points==11&&r.dustGain==500&&r.redeemed==20&&r.chestDim&&r.ledger.includes('redeem:-20'),JSON.stringify(r));
await evl(`closeWhatsNew();renderWatch()`); await sleep(400);
await shot('03-beatriz-watch.png');
// streamer mode hides channel/code in ledger
r=await evl(`(()=>{stripCfg180().streamer=1;renderWatch();
 let txt=document.getElementById('watchLedger').textContent;
 let stats=document.getElementById('watchStats').textContent;
 stripCfg180().streamer=0;renderWatch();
 return{ledger:txt,stats}})()`);
check('streamer mode hides channel/code in ledger+stats',
 !/beatriz/i.test(r.ledger)&&!/BEATRIZ/.test(r.stats),JSON.stringify(r));

// ---- strip: epoch-0 save does not reset in strip, chip shows, no writes ----
await send('Emulation.setDeviceMetricsOverride',{width:1100,height:190,deviceScaleFactor:1,mobile:false});
await nav(url+'?strip=1',2000);
// seed epoch-0 save from inside the strip (main not running = strip-only boot)
r=await evl(`(()=>{let rich=JSON.parse(JSON.stringify(S));delete rich.epoch;rich.kills=7777;rich.level=20;
 localStorage.setItem('orbit-save',JSON.stringify({S:rich,t:Date.now()}));
 localStorage.removeItem('orbit-mirror');localStorage.removeItem('orbit-reset-notice');
 return{save:localStorage.getItem('orbit-save')}})()`);
const stripSaveBefore=r.save;
await nav(url+'?strip=1',2800);
r=await evl(`({chip:document.getElementById('stripResetChip').style.display!='none',
 chipText:document.getElementById('stripResetChip').textContent,
 save:localStorage.getItem('orbit-save'),kills:S.kills,
 notice:!!localStorage.getItem('orbit-reset-notice')})`);
check('strip-only boot: chip, no reset, save untouched',
 r.chip&&/open ORBIT to finish reset/.test(r.chipText)&&r.save===stripSaveBefore&&r.kills==7777&&!r.notice,
 JSON.stringify({chip:r.chip,kills:r.kills,same:r.save===stripSaveBefore}));
await shot('04-strip-reset-chip.png');
// main boot resets that save; strip then mirrors fresh epoch
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
await nav(url,3000);
r=await evl(`({modal:document.getElementById('resetModal').classList.contains('open'),
 summary:document.getElementById('resetOldSummary').textContent,epoch:S.epoch,kills:S.kills})`);
check('main boot after strip resets (summary Lv 20)',r.modal&&/Lv 20/.test(r.summary)&&r.epoch==1&&r.kills==0,JSON.stringify(r));
await evl(`closeResetModal();forceMirror200()`);
await sleep(500);
await send('Emulation.setDeviceMetricsOverride',{width:1100,height:190,deviceScaleFactor:1,mobile:false});
await nav(url+'?strip=1',2800);
const stripSave1=await evl(`localStorage.getItem('orbit-save')`);
await sleep(2000);
r=await evl(`({epoch:S.epoch,kills:S.kills,chip:document.getElementById('stripResetChip').style.display!='none',
 save:localStorage.getItem('orbit-save')})`);
check('strip mirrors fresh epoch, chip hidden, no save writes',
 r.epoch==1&&r.kills<100&&!r.chip&&r.save===stripSave1,JSON.stringify({epoch:r.epoch,kills:r.kills,chip:r.chip,same:r.save===stripSave1}));
check('no JS errors',errors.length==0,errors.slice(0,3).join(' | '));
writeFileSync(join(outDir,'measurements.json'),JSON.stringify({results},null,1));
console.log(results.filter(x=>!x[1]).length?('FAILURES '+results.filter(x=>!x[1]).length):'ALL PASS '+results.length);
chrome.kill(); process.exit(results.some(x=>!x[1])?1:0);
