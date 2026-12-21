import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const html = fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
const required = ['GROUND_Y','drawGround','openPanel','streamFrame','watchBalance','watchGrid','redeemWatch','assets/skills/','assets/items/','assets/backgrounds/'];
for (const needle of required) if (!html.includes(needle)) throw new Error('missing '+needle);
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
if (!scripts.length) throw new Error('no inline scripts');
for (const js of scripts) new Function(js.replace(/setStage\(0\);[\s\S]*$/,''));
if (/onclick="[^"]*\\'/.test(html.slice(0,html.indexOf('<script')))) throw new Error('escaped quote in onclick attribute (dead button)');
const assets = [];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);e.isDirectory()?walk(p):assets.push(p)}}
walk(path.join(root,'dist/assets'));
if (assets.length < 70) throw new Error('too few assets: '+assets.length);

const upd=[...html.matchAll(/id="updateText"/g)];
if (upd.length!==1) throw new Error('updateText must exist exactly once, found '+upd.length);
const updTag=html.slice(upd[0].index-40,upd[0].index+160);
if (/display\s*:\s*none/.test(updTag)) throw new Error('updateText is display:none (dead Check for updates)');
const setIdx=html.indexOf('id="winSettings"');
if (!(setIdx>-1 && upd[0].index>setIdx && upd[0].index<setIdx+6000)) throw new Error('updateText not inside Settings window');
// strip mirror guards: strip must never write orbit-save / cloud / combat
for (const needle of ['IS_STRIP','orbit-mirror','orbit-strip-action','if(!IS_STRIP)draw()','function emitMirror','function applyMirror'])
  if (!html.includes(needle)) throw new Error('strip mirror missing '+needle);
if (!/if\(!IS_STRIP\)\{try\{localStorage\.setItem\('orbit-save'/.test(html)) throw new Error('orbit-save write not strip-guarded');
if (!/function scheduleCloudPush\(\)\{if\(IS_STRIP/.test(html)) throw new Error('cloud push not strip-guarded');
for (const needle of ['_stripT','_lastMirrorT','_mirrorSeeded'])
  if (!html.includes(needle)) throw new Error('strip animation clock missing '+needle+' (strip will freeze)');
if (!html.includes('skinOwned:S.skinOwned')) throw new Error('mirror snapshot missing skinOwned (strip skins dead)');
// 0.14.0 guards: wipe, class gear, owned loot, distinct final boss
for (const needle of ['function partyWipe','function enemyDmg','ITEM_CLASS','function grantLoot','function migrateLoot','first_drift_boss','assets-data-18.js','0.14.0'])
  if (!html.includes(needle)) throw new Error('0.14.0 missing '+needle);
if (html.includes('Math.max(80,S.partyHp-d)')) throw new Error('party HP floor back (cannot die)');
if (/stage==19\?heroes\[S\.formation/.test(html)) throw new Error('final boss mirrors hero again');
// 0.14.1 guards: ult cooldown, no self-refund, emergency threshold, strip cd mirror
for (const needle of ['ULT_CD_MS=30000','function ultCdLeft','function gainUltFromDamage','_noUltGain','ultCdUntil:S.ultCdUntil','dockUltText','0.14.1'])
  if (!html.includes(needle)) throw new Error('0.14.1 ult cd missing '+needle);
if (html.includes('S.ult+amount/60')) throw new Error('ult self-refund charge back (amount/60)');
if (/S\.ult>=50&&\(phase==2/.test(html)) throw new Error('auto ult emergency threshold back to 50%');
console.log('frontend OK, assets:',assets.length);
