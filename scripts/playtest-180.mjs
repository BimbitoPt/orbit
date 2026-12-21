// ORBIT 0.18.0 seeded headless playtest: strip companion (CDP, same pattern as playtest-170).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'strip180'); mkdirSync(outDir, { recursive: true });
const PORT = 9346;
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


// 1 fresh: version, no whats-new wall, hint, ambient defaults
await loadFresh();
let r=await evl(`(()=>{sync();return{version:ORBIT_VERSION,
 whatsNew:document.getElementById('whatsNew').classList.contains('open'),
 preset:stripCfg180().preset,fps:stripFps180(),opacity:stripOpacity180(),
 hint:getComputedStyle(document.getElementById('stripHint180')).display,
 menuBtn:!!document.getElementById('stripEdge180'),
 settingsCard:!!document.getElementById('stripSettings180'),
 closeBehavior:stripCfg180().closeBehavior,autostart:stripCfg180().autostart}})()`);
console.log('fresh',JSON.stringify(r));
check('version 0.18.0, no whats-new wall fresh',r.version=='0.18.0'&&!r.whatsNew);
check('ambient default 100% + 30fps, hint + menu + settings present',
 r.preset=='ambient'&&r.fps==30&&r.opacity==100&&r.hint=='flex'&&r.menuBtn&&r.settingsCard);
check('close=ask, autostart OFF by default',r.closeBehavior=='ask'&&r.autostart==0);

// 2 presets: focus/ghost/hidden + persistence + ghost refusal
r=await evl(`(async()=>{let out={};
 await setStripPreset180('focus');
 out.focus={preset:stripCfg180().preset,opacity:stripOpacity180(),fps:stripFps180(),
  bg:document.getElementById('dockStrip').style.background,
  canvasOp:document.getElementById('dockCanvas').style.opacity};
 _chipCur180=null;_chipQ180.length=0;renderChip180();
 chip180('notable','loot:Rare','◆R Rare Test','winHero');
 out.focusNotableSuppressed=!_chipCur180;
 chip180('interrupt','wipe','💀 Wiped Map 9 → farming Map 8',null);
 out.focusWipeShown=!!_chipCur180&&/Wiped/.test(_chipCur180.text);
 _chipCur180=null;_chipQ180.length=0;renderChip180();
 await setStripPreset180('ghost');
 out.ghost={preset:stripCfg180().preset,opacity:stripOpacity180(),
  toast:document.getElementById('toast').textContent,
  chip:_chipCur180&&_chipCur180.text};
 _chipCur180=null;_chipQ180.length=0;renderChip180();
 await setStripPreset180('ambient');
 window._forceGhostRefuse180=1;
 out.refused=await setStripPreset180('ghost');
 out.afterRefuse=stripCfg180().preset;
 out.refuseToast=document.getElementById('toast').textContent;
 window._forceGhostRefuse180=0;_chipCur180=null;_chipQ180.length=0;renderChip180();
 await setStripPreset180('hidden');
 out.hiddenFps=stripFps180();
 await setStripPreset180('focus');
 let sv=JSON.parse(localStorage.getItem('orbit-save'));
 out.persisted=sv.S.settings.strip180.preset;
 out.persistedOpacity=sv.S.settings.opacity;
 return out})()`);
console.log('presets',JSON.stringify(r));
check('focus 55% + 15fps + heroes >=85%',r.focus.opacity==55&&r.focus.fps==15&&+r.focus.canvasOp>=.85);
check('focus suppresses notable, wipe chip still shows',r.focusNotableSuppressed&&r.focusWipeShown);
check('ghost 70% + click-through toast/chip text',r.ghost.opacity==70&&/Click-through ON — Ctrl\+Alt\+O/.test(r.ghost.toast));
check('ghost refused without hotkey exit, stays ambient',r.refused===false&&r.afterRefuse=='ambient'&&/refused/.test(r.refuseToast));
check('hidden fps 0; focus persisted in save',r.hiddenFps==0&&r.persisted=='focus'&&r.persistedOpacity==55);
await evl(`setStripPreset180('ambient')`);

// 3 chips coalesce + cap + click intent + rarity marks
r=await evl(`(()=>{_chipCur180=null;_chipQ180.length=0;
 chip180('notable','loot:Rare','◆R Rare A','winHero');
 chip180('notable','loot:Rare','◆R Rare B','winHero');
 chip180('notable','loot:Rare','◆R Rare C','winHero');
 let cur=_chipCur180&&_chipCur180.text;
 for(let i=0;i<10;i++)chip180('notable','k'+i,'event '+i,'winPortal');
 let q=_chipQ180.length;
 _chipCur180=null;_chipQ180.length=0;
 chip180('notable','loot:Epic','★E Epic Blade','winHero');
 document.getElementById('stripChip180').click();
 return{cur,q,heroOpen:document.getElementById('winHero').classList.contains('open'),
  marks:RAR_MARK180,feed:(S.feed180||[]).length,
  recent:document.getElementById('recentFeed180').textContent.slice(0,60)}})()`);
console.log('chips',JSON.stringify(r));
check('chips coalesce 3x rare, queue capped <=6',/^3×/.test(r.cur)&&r.q<=6);
check('chip click opens Hero panel; feed recorded',r.heroOpen&&r.feed>0);
check('rarity letter+shape marks',r.marks.Rare=='◆R'&&r.marks.Legendary=='✦L');

// 4 digest: no double grant
r=await evl(`(()=>{_chipCur180=null;_chipQ180.length=0;closeWelcome();
 let before=S.coins;let g=grantOffline(3600);
 return{delta:S.coins-before,granted:g.coins,
  chip:_chipCur180&&_chipCur180.text}})()`);
console.log('digest',JSON.stringify(r));
check('digest chip + coins granted exactly once',r.delta==r.granted&&/While away/.test(r.chip||''));
await evl(`closeWelcome();_chipCur180=null;_chipQ180.length=0;renderChip180()`);

// 5 pause combat freeze + resume (accelerated real time)
await evl(`(()=>{S.autoCombat=true;setStage(0);S.enemyHp=S.enemyMax=400;S.partyHp=S.partyMax;S.ult=40;sync()})()`);
await sleep(1500);
r=await evl(`(()=>{setPaused180(true);return{kills:S.kills,ult:S.ult,ehp:S.enemyHp,php:S.partyHp}})()`);
await sleep(2600);
let r2=await evl(`(()=>({kills:S.kills,ult:S.ult,ehp:S.enemyHp,php:S.partyHp,paused:S.paused}))()`);
console.log('pause',JSON.stringify(r),JSON.stringify(r2));
check('pause freezes kills/ult/enemyHp/partyHp',
 r.kills==r2.kills&&r.ult==r2.ult&&r.ehp==r2.ehp&&r.php==r2.php&&r2.paused);
await evl(`setPaused180(false);S.enemyHp=30`);
await sleep(2200);
r=await evl(`(()=>({kills:S.kills,ehp:S.enemyHp}))()`);
check('resume: combat progresses again',r.kills>r2.kills||r.ehp<30,JSON.stringify(r));

// 6 snap units + opacity slider range + size/aot cfg
r=await evl(`(()=>({left:snapX180('left',0,1920,1100),center:snapX180('center',0,1920,1100),
 right:snapX180('right',0,1920,1100),zone:snapZone180(800,0,1920,1100).zone,
 sliderMin:document.getElementById('setOpacity').min}))()`);
await evl(`setSetting('opacity',30)`);
let rOp=await evl(`(()=>({op:stripOpacity180(),
 canvasOp:document.getElementById('dockCanvas').style.opacity}))()`);
await evl(`setSetting('opacity',100);setStripCfg180('size','L');setStripCfg180('aot','off')`);
r2=await evl(`(()=>({h:document.getElementById('dockStrip').style.height,
 aot:stripCfg180().aot}))()`);
await evl(`setStripCfg180('size','M');setStripCfg180('aot','offFullscreen')`);
console.log('snap/opacity',JSON.stringify(r),JSON.stringify(rOp),JSON.stringify(r2));
check('snap math L/C/R + nearest zone',r.left==0&&r.center==410&&r.right==820&&r.zone=='right');
check('opacity 30% floor, heroes stay 85%',r.sliderMin=='30'&&rOp.op==30&&+rOp.canvasOp==.85);
check('size L height + aot cfg',r2.h=='240px'&&r2.aot=='off');

// 7 a11y + streamer
r=await evl(`(()=>{setStripCfg180('reduceMotion','on');S.shake=20;applyStripVisuals180();
 let out={rm:document.body.classList.contains('rm180'),shake:S.shake,
  noFlash:window._stripNoFlash180};
 setStripCfg180('textScale',150);
 out.font=document.querySelector('.dockBar').style.fontSize;
 setStripCfg180('textScale',100);setStripCfg180('reduceMotion','auto');
 AC.session={user:{email:'secret@example.com'}};renderAccount();
 out.before=document.getElementById('accountStatus').textContent;
 setStripCfg180('streamer',1);
 out.after=document.getElementById('accountStatus').textContent;
 out.px=document.getElementById('stripPx180').textContent;
 _chipCur180=null;_chipQ180.length=0;
 chip180('notable','loot:Epic','★E Epic Blade','winHero');
 out.chipClass=document.getElementById('stripChip180').className;
 setStripCfg180('streamer',0);AC.session=null;renderAccount();
 _chipCur180=null;_chipQ180.length=0;renderChip180();
 return out})()`);
console.log('a11y/streamer',JSON.stringify(r));
check('reduced motion class + shake killed + no-flash',r.rm&&r.shake==0&&r.noFlash);
check('text scale 150% dock bar',r.font=='18px');
check('streamer hides email, px readout, big chip',
 /secret@example/.test(r.before)&&!/secret@example/.test(r.after)&&/strip \d+×\d+px/.test(r.px)&&/big/.test(r.chipClass));

// 8 strip menu keyboard
await evl(`setTab('watch')`); await sleep(400);
r=await evl(`(()=>{openStripMenu180(600,400);
 let m=document.getElementById('stripMenu180');
 let open=m.style.display=='block',btns=m.querySelectorAll('button').length,
  focused=(document.activeElement&&document.activeElement.textContent||'').slice(0,40);
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
 let after=(document.activeElement&&document.activeElement.textContent||'').slice(0,40);
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 return{open,btns,focused,after,closed:m.style.display=='none'}})()`);
console.log('menu',JSON.stringify(r));
check('strip menu opens, focus + arrows + Esc',r.open&&r.btns>=14&&r.focused!=r.after&&r.closed);

// 9 rich save accelerated run + perf numbers (watch dock strip render)
await evl(`(()=>{let S0=S;
 S0.kills=9000;S0.maxStage=14;S0.stage=12;S0.coins=45000;S0.dust=3000;S0.shards=60;
 S0.entropyDown=1;S0.throneDown=1;S0.seen170=1;delete S0.seen180;
 S0.runes.slot2=1;S0.runes.slot3=1;S0.owned={3:1,4:1,5:1};S0.formation=[0,1,2];
 S0.heroLv={0:26,1:25,2:27,3:22,4:21,5:20};S0.skins={2:1};
 S0.settings=S0.settings||{};S0.settings.strip180={preset:'ambient',hintSeen:1};
 setStage(12,true);sync();saveGame(true)})()`);
await send('Page.navigate',{url}); await sleep(3000);
r=await evl(`(()=>({version:ORBIT_VERSION,stage:S.stage,maxStage:S.maxStage,kills:S.kills,coins:S.coins,
 whatsNew:document.getElementById('whatsNew').classList.contains('open'),
 wnTitle:document.querySelector('#whatsNew h1').textContent}))()`);
console.log('rich',JSON.stringify(r));
check('rich save preserved + whats-new 0.18 once',r.maxStage==14&&r.kills>=9000&&r.coins>=45000&&r.whatsNew&&/0.18.0/.test(r.wnTitle));
await shot('01-whatsnew-180.png');
await evl(`closeWhatsNew();setTab('watch')`);
await sleep(3500);
r=await evl(`(()=>{let p=window._perf180;
 let avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
 let sorted=[...p.syncFastMs].sort((a,b)=>a-b);
 return{stripFrames:p.stripFrames,stripAvgMs:+avg(p.stripMs).toFixed(3),
  stripMaxMs:+Math.max(...p.stripMs,0).toFixed(3),
  syncFastAvgMs:+avg(p.syncFastMs).toFixed(3),
  syncFastP95Ms:+(sorted[Math.floor(sorted.length*.95)]||0).toFixed(3),
  kills:S.kills}})()`);
console.log('perf',JSON.stringify(r));
check('strip renders in watch dock, frame budget sane',r.stripFrames>15&&r.stripAvgMs<16,JSON.stringify(r));
check('syncFast avg < 5ms',r.syncFastAvgMs<5,JSON.stringify(r));
await shot('02-strip-ambient.png');
await evl(`setStripPreset180('focus')`); await sleep(700);
await shot('03-strip-focus.png');
await evl(`setStripPreset180('ghost')`); await sleep(500);
await shot('04-strip-ghost-toast.png');
await evl(`setStripPreset180('ambient');setTab('game');toggleWin('winSettings');document.getElementById('stripSettings180').scrollIntoView()`);
await sleep(600);
await shot('05-settings-strip.png');
r=await evl(`(()=>{let el=document.getElementById('stripSettings180');
 return{text:el.textContent.slice(0,200),
  btns:el.querySelectorAll('button').length,
  native:document.getElementById('nativeStatus180').textContent.slice(0,80)}})()`);
console.log('settings',JSON.stringify(r));
check('settings strip section complete',r.btns>=30&&/Strip companion/.test(r.text));

// 10 strip window: mirror preset/chip, animates, zero save writes, intent
await send('Emulation.setDeviceMetricsOverride',{width:1100,height:190,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(2600);
r=await evl(`(()=>{window._saveBefore180=localStorage.getItem('orbit-save');
 applyMirror({t:Date.now()+100000,S:{formation:[0,1,2],stage:12,kills:9100,coins:46000,dust:3000,shards:60,chests:2,level:20,partyHp:900,partyMax:1000,shield:0,ult:55,ultCdUntil:0,enemyHp:500,enemyMax:1000,enemyX:880,combo:3,pet:0,petShown:null,pets:{},difficulty:0,autoCombat:true,skinChoice:{},skinOwned:{},skins:{2:1},runes:{slot2:1,slot3:1},owned:{3:1,4:1,5:1}},
  floaters:[],lootToast:null,pity:0,paused:false,
  stripCfg:Object.assign(stripCfg180(),{preset:'focus',hintSeen:1}),stripOpacity:55,
  chip:{seq:99,tier:'notable',text:'★E Epic Blade',panel:'winHero'}});
 return{preset:stripCfg180().preset,bodyFocus:document.body.classList.contains('preset-focus180'),
  chip:document.getElementById('stripChip180').textContent,
  chipVisible:document.getElementById('stripChip180').style.display,
  fps:stripFps180()}})()`);
console.log('strip mirror',JSON.stringify(r));
check('strip mirrors focus preset + chip',r.preset=='focus'&&r.bodyFocus&&r.fps==15&&/Epic Blade/.test(r.chip)&&r.chipVisible=='block');
await shot('06-strip-window-focus.png');
await sleep(900);
await shot('07-strip-window-focus-b.png');
r=await evl(`(()=>{document.getElementById('stripChip180').click();
 let act=JSON.parse(localStorage.getItem('orbit-strip-action')||'null');
 return{action:act,saveUnchanged:localStorage.getItem('orbit-save')===window._saveBefore180,
  frames:window._perf180.stripFrames}})()`);
console.log('strip intent',JSON.stringify(r));
check('strip chip click = openPanel intent, zero orbit-save writes',
 r.action&&r.action.a=='openPanel'&&r.action.arg=='winHero'&&r.saveUnchanged);
check('strip local clock rendering frames',r.frames>10,'frames='+r.frames);
// frame diff proof (animation) via canvas pixels
let px1=await evl(`(()=>{let c=document.getElementById('dockCanvas');
 return c.toDataURL().length+':'+c.toDataURL().slice(1000,1100)})()`);
await sleep(700);
let px2=await evl(`(()=>{let c=document.getElementById('dockCanvas');
 return c.toDataURL().length+':'+c.toDataURL().slice(1000,1100)})()`);
check('strip canvas animates (frame diff)',px1!=px2);
await send('Emulation.clearDeviceMetricsOverride',{});

const fails=results.filter(x=>!x[1]);
console.log('\n=== playtest-180: '+(results.length-fails.length)+'/'+results.length+' PASS, page errors: '+errors.length+' ===');
if(errors.length)console.log(errors.slice(0,5));
chrome.kill();
process.exit(fails.length?1:0);
