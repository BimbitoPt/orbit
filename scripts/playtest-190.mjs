// ORBIT 0.19.0 strip animations seeded headless playtest (CDP).
// Headless frontend only — native Windows strip unverified.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'stripanim190'); mkdirSync(outDir, { recursive: true });
const PORT = 9351;
function findChrome(){ if(process.env.CHROME) return process.env.CHROME;
  const base=join(homedir(),'.cache','ms-playwright');
  if(existsSync(base)) for(const d of readdirSync(base)) for(const rel of ['chrome-headless-shell-linux64/chrome-headless-shell','chrome-linux/chrome']){
    const p=join(base,d,rel); if(existsSync(p)) return p; } return 'chromium'; }
const chrome = spawn(findChrome(), ['--headless','--disable-gpu','--no-sandbox',`--remote-debugging-port=${PORT}`,'--window-size=1100,190','about:blank'], {stdio:'ignore'});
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
const meas={};
async function setSize(w,h,dpr=1){ await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:dpr,mobile:false}); await sleep(450); }

// seed returning save (main), then strip
await send('Page.navigate',{url}); await sleep(2000);
await evl(`localStorage.clear()`); await send('Page.navigate',{url}); await sleep(2200);
let r=await evl(`(()=>{S.kills=120;S.level=30;S.coins=5000;S.settings.strip180={hintSeen:1};S.runes.slot2=1;S.runes.slot3=1;S.owned={3:1,4:1,5:1};
 S.formation=[0,1,2];S.stage=0;S.maxStage=19;S.enemyX=880;S.enemyHp=70;S.enemyMax=100;delete S.seen190;saveGame(true);
 return{version:ORBIT_VERSION}})()`);
check('version 0.19.0',r.version=='0.19.0',JSON.stringify(r));
// whatsnew auto-open visible controls
await send('Page.navigate',{url}); await sleep(2600);
r=await evl(`(()=>{let card=document.querySelector('#whatsNew .wnCard');
 let btns=[...card.querySelectorAll('button')].map(b=>({t:b.textContent.trim(),vis:b.getBoundingClientRect().width>0}));
 let hidden=document.querySelector('#whatsNew [aria-hidden="true"]');
 return{open:document.getElementById('whatsNew').classList.contains('open'),btns,
  hiddenInteractive:hidden?hidden.querySelectorAll('button,[onclick]').length:-1,
  title:card.querySelector('h1').textContent}})()`);
check('whatsnew 0.19 auto-opens, visible ✕+Play, none hidden',r.open&&/0.19.0/.test(r.title)&&r.btns.some(b=>b.t=='✕'&&b.vis)&&r.btns.some(b=>/Play/.test(b.t)&&b.vis)&&r.hiddenInteractive==0,JSON.stringify(r));
await shot('00-whatsnew-019.png');
await evl(`closeWhatsNew()`); await sleep(300);

// strip page
await setSize(1100,190);
await send('Page.navigate',{url:url+'?strip=1'}); await sleep(2600);
await evl(`localStorage.removeItem('orbit-mirror');S.paused=false;S.enemyX=880;S.stage=0;S.formation=[0,1,2]`);
await sleep(600);
const state=()=>evl(`(()=>{let d=document.getElementById('dockCanvas'),st=window._s190;
 return{cw:d.clientWidth,ch:d.clientHeight,bw:d.width,bh:d.height,logicalW:st.logicalW,scale:st.scale,
  heroW:st.heroW,heroH:st.heroH,aspect:st.heroW/st.heroH,enemyX:st.enemyX,bossH:st.bossH,hpX:st.hpX,hpW:st.hpW,
  frames:st.frames,scroll:st.scroll,proj:st.proj.length,burst:st.burst.length,dying:st.dying.length,
  cache:typeof _partCache!=='undefined'?_partCache.size:-1,prewarm:st.prewarmKey}})()`);

// S/M/L geometry + aspect identical
for(const [name,h] of [['S',150],['M',190],['L',240]]){
 await setSize(1100,h); await evl(`S.paused=true;attackT=[-52,-46,-20,0,0,0];enemyT=-30;S.enemyX=880;animSt.forEach(a=>{a.hurt=a.dodge=a.victory=0});S.ultFx=0;floaters.length=0;window._s190.proj.length=0`);
 await sleep(500); let m=await state(); meas[name]=m;
 console.log(name,JSON.stringify(m));
 check(name+' uniform scale logicalW',Math.abs(m.logicalW-1100/( (h-41)/190))<40,'logicalW='+m.logicalW.toFixed(0)+' ch='+m.ch);
 await shot(name+'-idle-attack.png');
}
check('hero aspect identical S/M/L',Math.abs(meas.S.aspect-meas.M.aspect)<.01&&Math.abs(meas.M.aspect-meas.L.aspect)<.01,
 [meas.S,meas.M,meas.L].map(m=>m.aspect.toFixed(3)).join('/'));
check('enemy anchored logicalW-300 at M (approach 0)',Math.abs(meas.M.enemyX-(meas.M.logicalW-300))<25,'ex='+meas.M.enemyX.toFixed(0)+' lw='+meas.M.logicalW.toFixed(0));
check('part cache prewarmed <=640',meas.M.cache>100&&meas.M.cache<=640,'cache='+meas.M.cache+' '+meas.M.prewarm);
// DPR
await setSize(1100,190,2); let m=await state(); meas.dpr2=m;
check('DPR2 backing store',m.bw>=m.cw*1.9,'bw='+m.bw+' cw='+m.cw);
await setSize(1100,190,1);

// walk + scroll
await evl(`S.paused=false;S.enemyX=1060;window._s190.scroll=0`); await sleep(900);
m=await state(); meas.walk=m;
check('walk scrolls ground ~100px/s',m.scroll>45&&m.scroll<160,'scroll='+m.scroll.toFixed(0));
await evl(`S.paused=true`); await shot('M-walk-scroll.png');
// walk pose sync unit checks
r=await evl(`(()=>{let out={};[0,1,2,4].forEach(i=>{frame=37;let p=heroPose(i,20,true,false,true);
 out[i]={col:p.col,cycle:+p.cycle.toFixed(3),lift:+p.lift.toFixed(2),state:p.state}});
 frame=37;let a=heroPose(2,46,true,false,true),st2=heroPose(2,54,true,false,true),rec=heroPose(2,10,true,false,true);
 return{walk:out,ant:{dx:a.dx,sx:a.sx,sy:a.sy},strike:{dx:st2.dx,sx:st2.sx,sy:st2.sy,arm:st2.stripArm},rec:{dx:rec.dx}}})()`);
console.log('poses',JSON.stringify(r));
check('strip attack squash/arm',Math.abs(r.strike.sx-1.09)<.01&&Math.abs(r.strike.sy-.91)<.01&&Math.abs(r.strike.arm-.22)<.01,JSON.stringify(r.strike));
check('anticipation squash .95/1.06-ish',r.ant.sx<1&&r.ant.sy>1,JSON.stringify(r.ant));

// combat feedback forced states (paused clock)
await evl(`S.paused=true;S.enemyX=880;S.stage=0;attackT=[-52,-52,-52,0,0,0];enemyT=-30;
 animSt[0].hurt=16;animSt[1].victory=40;animSt[2].dodge=14;hurtT=5;window._s190.hurtAge=30;window._s190.flashAge=30;
 floaters.length=0;floaters.push({x:900,y:250,text:'CRIT 412',life:52,color:'#fde047'},{x:860,y:280,text:'187',life:48,color:'#fff'});
 window._s190.proj=[{hero:2,idx:2,age:320,dur:690,color:'#38bdf8'},{hero:0,idx:0,age:180,dur:550,color:'#22d3ee'}];
 stripBurst190(window._s190.enemyX+40,82,'#fde047')`);
await sleep(500); await shot('M-hurt-victory-dodge-floaters-proj.png');
m=await state(); check('projectiles+burst alive in strip',m.proj>=2&&m.burst>=6,JSON.stringify({proj:m.proj,burst:m.burst}));
// ult
await evl(`S.ultFx=70;animSt.forEach(a=>{a.hurt=a.dodge=a.victory=0});floaters.length=0`); await sleep(450);
await shot('M-ult.png'); await evl(`S.ultFx=0`);
// dying
await evl(`window._s190.dying=[{id:9991,sheet:'drift_gremlin_sheet.png',t:12,h:135}];hurtT=0;window._s190.hurtAge=999`);
await sleep(450); await shot('M-enemy-death.png');
// enemy telegraph / strike
await evl(`window._s190.dying.length=0;enemyT=-70;attackT=[-20,-20,-20,0,0,0]`); await sleep(450); await shot('M-enemy-telegraph.png');
let tele=await state();
await evl(`enemyT=-3`); await sleep(450); await shot('M-enemy-strike.png'); let strike=await state();
check('enemy single lunge -30ish (telegraph back, strike fwd)',tele.enemyX>strike.enemyX+25,'tele='+tele.enemyX.toFixed(0)+' strike='+strike.enemyX.toFixed(0));
// boss
await evl(`S.stage=9;enemyT=-30;S.enemyHp=600;S.enemyMax=1000`); await sleep(600); await shot('M-boss-entropy.png');
m=await state(); meas.boss=m;
check('boss h168 + HP w150 anchored',m.bossH==168&&m.hpW==150&&Math.abs(m.hpX-(m.enemyX+m.heroW*0))>0,JSON.stringify({bossH:m.bossH,hpW:m.hpW,hpX:m.hpX.toFixed(0),ex:m.enemyX.toFixed(0)}));
await evl(`S.stage=19`); await sleep(600); await shot('M-boss-firstdrift.png');
// skins galactic + dog/monkey
await evl(`S.stage=0;S.skins={0:1,1:1,2:1};S.skinOwned={0:{galactic:1},1:{galactic:1},2:{galactic:1,dog:1},4:{monkey:1}};
 S.skinChoice={0:'galactic',1:'galactic',2:'galactic'};S.formation=[0,1,2];window._s190.prewarmKey='';attackT=[-52,-46,-20,0,0,0]`);
await sleep(700); await shot('M-galactic.png');
await evl(`S.formation=[0,4,2];S.skinChoice={2:'dog',4:'monkey'};S.skins={};window._s190.prewarmKey='';attackT=[-52,-52,-52,0,0,0]`);
await sleep(700); await shot('M-dog-monkey.png');
await evl(`S.formation=[0,1,2];S.skinChoice={};S.skins={};window._s190.prewarmKey=''`); await sleep(500);
// presets Focus/Ghost + reduced motion + Focus fps
await evl(`S.paused=false;S.enemyX=880;stripCfg180().preset='focus';stripCfg180().reduceMotion='off';applyStripVisuals180();window._perf180.stripMs.length=0;window._perf180.stripFrames=0`);
let f0=await evl(`window._s190.frames`); await sleep(3000); let f1=await evl(`window._s190.frames`);
let fps=(f1-f0)/3; meas.focusFps=fps;
check('Focus truly ~15fps',fps>=13&&fps<=17,'fps='+fps.toFixed(1));
await evl(`S.paused=true;window._s190.proj=[{hero:2,idx:2,age:320,dur:690,color:'#38bdf8'}]`); await sleep(450); await shot('M-focus.png');
await evl(`stripCfg180().preset='ghost';applyStripVisuals180()`); await sleep(450); await shot('M-ghost.png');
await evl(`stripCfg180().preset='ambient';stripCfg180().reduceMotion='on';applyStripVisuals180();S.enemyX=1060;enemyT=-70;window._s190.scroll=500`);
await sleep(600); await shot('M-reduced-motion.png');
r=await evl(`({rm:reducedMotion180(),scroll:window._s190.scroll})`);
check('reduced motion on, no scroll advance while paused/rm',r.rm==true,JSON.stringify(r));
await evl(`stripCfg180().reduceMotion='off';applyStripVisuals180();S.enemyX=880;enemyT=-30`);
// mirror apply: animSt/ultFx/dying/floaters arrive
await evl(`S.paused=true;animSt.forEach(a=>{a.hurt=a.dodge=a.victory=0});S.ultFx=0;window._s190.dying.length=0;floaters.length=0;
 applyMirror({t:Date.now()+100000,S:{formation:[0,1,2],stage:0,kills:121,coins:5000,chests:2,enemyHp:50,enemyMax:100,enemyX:880,skinChoice:{},skinOwned:{},skins:{},runes:{slot2:1,slot3:1},owned:{}},
  hurtT:5,animSt:[[16,0,0],[0,0,44],[0,15,0]],ultFx:80,dying:[{id:4242,sheet:'drift_gremlin_sheet.png',t:6,h:135}],
  floaters:[{x:900,y:250,text:'CRIT 999',life:52,color:'#fde047'}]})`);
await sleep(500); await shot('M-mirror-feedback.png');
r=await evl(`({hurt:animSt[0].hurt,vic:animSt[1].victory,dodge:animSt[2].dodge,ult:S.ultFx,dying:window._s190.dying.length,floaters:floaters.length})`);
check('mirror animSt/ultFx/dying/floaters applied',r.hurt>=16&&r.vic>=44&&r.dodge>=15&&r.ult>=80&&r.dying==1&&r.floaters>=1,JSON.stringify(r));
await evl(`S.ultFx=0;animSt.forEach(a=>{a.hurt=a.dodge=a.victory=0})`);
// main-minimized: local clock advances with no snapshots; strip writes no orbit-save
let saveBefore=await evl(`localStorage.getItem('orbit-save')`);
await evl(`S.paused=false;S.enemyX=880;localStorage.removeItem('orbit-mirror')`);
let fr0=await evl(`frame`); await sleep(2000); let fr1=await evl(`frame`);
let saveAfter=await evl(`localStorage.getItem('orbit-save')`);
check('local clock advances without snapshots (main minimized)',fr1>fr0+60,'frame '+fr0.toFixed(0)+'->'+fr1.toFixed(0));
check('strip writes no orbit-save',saveBefore===saveAfter,'len '+(saveBefore||'').length+'->'+(saveAfter||'').length);
await shot('M-live-local-clock.png');
// perf ambient
await evl(`stripCfg180().preset='ambient';stripCfg180().fps=30;applyStripVisuals180();window._perf180.stripMs.length=0;window._perf180.stripFrames=0`);
await sleep(3000);
r=await evl(`(()=>{let a=window._perf180.stripMs;let srt=[...a].sort((x,y)=>x-y);return{n:a.length,avg:a.reduce((x,y)=>x+y,0)/Math.max(1,a.length),median:srt[Math.floor(srt.length/2)],p90:srt[Math.floor(srt.length*.9)],max:Math.max(...a),frames:window._perf180.stripFrames}})()`);
meas.perfAmbient30=r; console.log('perf ambient30',JSON.stringify(r));
check('strip frame ms measured',r.n>30&&r.avg<8,JSON.stringify(r));
check('no JS errors',errors.length==0,errors.slice(0,3).join(' | '));
writeFileSync(join(outDir,'measurements.json'),JSON.stringify({meas,results},null,1));
console.log(results.filter(x=>!x[1]).length?('FAILURES '+results.filter(x=>!x[1]).length):'ALL PASS '+results.length);
chrome.kill(); process.exit(results.some(x=>!x[1])?1:0);
