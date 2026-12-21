// ORBIT 0.18.1 hotfix seeded headless playtest (CDP, same pattern as playtest-180).
// Bug: whatsNew auto-opened for returning saves but its only close control
// (Play) sat inside the display:none/aria-hidden changelog row — unclosable,
// re-trapping every launch. Verifies: auto-open, visible ✕ + Play, Esc,
// backdrop click, seen180 persistence, no auto-reopen after reload, plus
// welcome-back / victory / close-main / palette exits.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'hotfix181'); mkdirSync(outDir, { recursive: true });
const PORT = 9347;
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
async function clickAt(x,y){ for(const type of ['mousePressed','mouseReleased'])
  await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1}); await sleep(350); }
async function clickEl(sel){ const c=await evl(`(()=>{let e=document.querySelector(${JSON.stringify(sel)});
  if(!e)return null;let r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,
  vis:getComputedStyle(e).display!='none'&&r.width>0}})()`);
  if(!c||!c.vis) throw new Error('not clickable/visible: '+sel+' '+JSON.stringify(c));
  await clickAt(c.x,c.y); return c; }
async function pressEsc(){ for(const type of ['keyDown','keyUp'])
  await send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await sleep(350); }
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fetch=()=>Promise.reject(new Error('offline'));window.open=()=>null;window.confirm=()=>true;window.alert=()=>{};`});
const url='file://'+join(root,'dist','index.html');
const results=[]; const check=(name,ok,detail='')=>{results.push([name,ok,detail]);console.log((ok?'PASS':'FAIL'),name,detail);};
const wnOpen=()=>evl(`document.getElementById('whatsNew').classList.contains('open')`);

// 1 seed a returning save that has NOT seen 0.18 (Guilherme's stuck state)
await send('Page.navigate',{url}); await sleep(1800);
await evl(`localStorage.clear()`); await send('Page.navigate',{url}); await sleep(2600);
let r=await evl(`(()=>{S.kills=50;delete S.seen180;saveGame(true);
  return{version:ORBIT_VERSION,seen180:JSON.parse(localStorage.getItem('orbit-save')).S.seen180}})()`);
check('seeded returning save, seen180 unset, version 0.18.1',r.version=='0.18.1'&&!r.seen180,JSON.stringify(r));

// 2 reload: modal auto-opens, with VISIBLE ✕ and Play (the trap)
await send('Page.navigate',{url}); await sleep(2800);
r=await evl(`(()=>{let card=document.querySelector('#whatsNew .wnCard');
  let btns=[...card.querySelectorAll('button')].map(b=>({t:b.textContent.trim(),
    vis:b.getBoundingClientRect().width>0&&getComputedStyle(b).display!='none'}));
  let hidden=document.querySelector('#whatsNew [aria-hidden="true"]');
  return{open:document.getElementById('whatsNew').classList.contains('open'),btns,
    hiddenInteractive:hidden?hidden.querySelectorAll('button,[onclick],[role="button"]').length:-1,
    note:/0\\.18\\.1 hotfix/.test(card.textContent)}})()`);
console.log('auto-open',JSON.stringify(r));
check('whatsNew auto-opens for returning save',r.open);
check('visible ✕ and Play buttons inside card',r.btns.some(b=>b.t=='✕'&&b.vis)&&r.btns.some(b=>/Play/.test(b.t)&&b.vis));
check('no interactive elements in hidden changelog',r.hiddenInteractive==0);
check('visible 0.18.1 hotfix note',r.note);
await shot('01-whatsnew-visible-controls.png');

// 3 real mouse click on ✕ closes + seen180 persists to save
await clickEl('#whatsNew .wnX');
r=await evl(`({open:document.getElementById('whatsNew').classList.contains('open'),
  seen180:S.seen180,saved:JSON.parse(localStorage.getItem('orbit-save')).S.seen180})`);
check('✕ click closes, seen180 set + persisted',!r.open&&r.seen180==1&&r.saved==1,JSON.stringify(r));

// 4 reopen -> Esc closes
await evl(`showWhatsNew()`); await sleep(300);
check('reopen works',await wnOpen());
await pressEsc();
check('Esc closes whatsNew',!(await wnOpen()));

// 5 reopen -> backdrop click (outside card) closes; card click does NOT
await evl(`showWhatsNew()`); await sleep(300);
await clickEl('#whatsNew h1');
check('click on card does not close',await wnOpen());
await clickAt(60,60);
check('backdrop click closes whatsNew',!(await wnOpen()));

// 6 reopen -> Play button closes
await evl(`showWhatsNew()`); await sleep(300);
await clickEl('#whatsNew .row button');
check('Play button closes whatsNew',!(await wnOpen()));

// 7 reload: no auto-reopen (the every-launch trap is gone)
await send('Page.navigate',{url}); await sleep(2800);
check('reload does not auto-reopen whatsNew',!(await wnOpen()));

// 8 other modals: welcome-back Esc, victory backdrop, close-main Cancel/Esc, palette click-outside
await evl(`document.getElementById('welcomeBack').classList.add('open')`); await sleep(250);
await shot('02-welcome-back.png');
await pressEsc();
check('welcome-back Esc closes',!(await evl(`document.getElementById('welcomeBack').classList.contains('open')`)));
await evl(`document.getElementById('victory').classList.add('open')`); await sleep(250);
await clickAt(60,60);
check('victory backdrop click closes',!(await evl(`document.getElementById('victory').classList.contains('open')`)));
r=await evl(`(()=>{onCloseRequested180();let m=document.getElementById('closeChoice180');
  return{display:m.style.display,btns:[...m.querySelectorAll('button')].map(b=>b.textContent.trim())}})()`);
check('close-main shows Cancel + tray + quit',r.display=='grid'&&r.btns.includes('Cancel'),JSON.stringify(r.btns));
await shot('03-close-main-cancel.png');
await pressEsc();
check('close-main Esc = cancel (dialog hidden, no quit)',
  (await evl(`document.getElementById('closeChoice180').style.display`))=='none');
await evl(`onCloseRequested180()`); await sleep(250);
await clickAt(60,60);
check('close-main backdrop = cancel',
  (await evl(`document.getElementById('closeChoice180').style.display`))=='none');
await evl(`document.getElementById('palette').classList.add('open');renderPal('')`); await sleep(250);
await clickAt(60,900);
check('palette click-outside closes',!(await evl(`document.getElementById('palette').classList.contains('open')`)));

const fails=results.filter(x=>!x[1]);
console.log('\n=== playtest-181: '+(results.length-fails.length)+'/'+results.length+' PASS, page errors: '+errors.length+' ===');
if(errors.length)console.log(errors.slice(0,5));
chrome.kill();
process.exit(fails.length||errors.length?1:0);
