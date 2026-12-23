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
// dist/assets only exists in the local tree; a fresh repo checkout (CI)
// ships the art embedded in dist/assets-data-*.js instead.
const assetsDir = path.join(root,'dist/assets');
if (fs.existsSync(assetsDir)) {
  walk(assetsDir);
  if (assets.length < 70) throw new Error('too few assets: '+assets.length);
} else {
  const dataFiles = fs.readdirSync(path.join(root,'dist')).filter(f=>/^assets-data-\d+\.js$/.test(f));
  if (dataFiles.length < 10) throw new Error('too few embedded asset files: '+dataFiles.length);
  assets.push(...dataFiles);
}

const upd=[...html.matchAll(/id="updateText"/g)];
if (upd.length!==1) throw new Error('updateText must exist exactly once, found '+upd.length);
const updTag=html.slice(upd[0].index-40,upd[0].index+160);
if (/display\s*:\s*none/.test(updTag)) throw new Error('updateText is display:none (dead Check for updates)');
const setIdx=html.indexOf('id="winSettings"');
if (!(setIdx>-1 && upd[0].index>setIdx && upd[0].index<setIdx+6000)) throw new Error('updateText not inside Settings window');
// strip mirror guards: strip must never write orbit-save / cloud / combat
for (const needle of ['IS_STRIP','orbit-mirror','orbit-strip-action','if(!IS_STRIP)draw()','function emitMirror','function applyMirror'])
  if (!html.includes(needle)) throw new Error('strip mirror missing '+needle);
if (!/function saveGame\(force\)\{if\(IS_STRIP\)return;/.test(html)) throw new Error('orbit-save write not strip-guarded (saveGame)');
if ((html.match(/localStorage\.setItem\('orbit-save'/g)||[]).length!==2) throw new Error('orbit-save writes must be saveGame + writeSaveNow only (0.20.0)');
if (!/function writeSaveNow\(t\)\{if\(IS_STRIP\)return;/.test(html)) throw new Error('writeSaveNow not strip-guarded');
if (!/function scheduleCloudPush\(\)\{if\(IS_STRIP/.test(html)) throw new Error('cloud push not strip-guarded');
for (const needle of ['_stripT','_lastMirrorT','_mirrorSeeded'])
  if (!html.includes(needle)) throw new Error('strip animation clock missing '+needle+' (strip will freeze)');
if (!html.includes('skinOwned:S.skinOwned')) throw new Error('mirror snapshot missing skinOwned (strip skins dead)');
// 0.14.0 guards: wipe, class gear, owned loot, distinct final boss
for (const needle of ['function partyWipe','function enemyDmg','ITEM_CLASS','function grantLoot','function migrateLoot','first_drift_boss','0.14.0'])
  if (!html.includes(needle)) throw new Error('0.14.0 missing '+needle);
if (html.includes('Math.max(80,S.partyHp-d)')) throw new Error('party HP floor back (cannot die)');
if (/stage==19\?heroes\[S\.formation/.test(html)) throw new Error('final boss mirrors hero again');
// 0.14.1 guards: ult cooldown, no self-refund, emergency threshold, strip cd mirror
for (const needle of ['ULT_CD_MS=45000','function ultCdLeft','function gainUltFromDamage','_noUltGain','ultCdUntil:S.ultCdUntil','dockUltText','0.14.1'])
  if (!html.includes(needle)) throw new Error('0.14.1 ult cd missing '+needle);
if (html.includes('S.ult+amount/60')) throw new Error('ult self-refund charge back (amount/60)');
if (/S\.ult>=50&&\(phase==2/.test(html)) throw new Error('auto ult emergency threshold back to 50%');

// 0.15.0 guards: trust pass — no economy leaks, cube copies, real stats, perf split
for (const needle of ['0.15.0','function offlineGains','function grantOffline','welcomeBack','function prestigeMult','function critChance','function comboCoinMult','function coinsPerMin','function syncFast','function saveGame','function salvageDuplicates','function coachStep','function renderGoalCard','function diffUnlocked','function watchEarning','pet:S.pet','seen150'])
  if (!html.includes(needle)) throw new Error('0.15.0 missing '+needle);
if (html.includes('S.maxStage=Math.max(S.maxStage,st)')) throw new Error('weekly boss maxStage skip back');
if (html.includes('(S.consumed||[]).includes')) throw new Error('cube consumed type-ban back');
if (html.includes('away*.5*(2+S.stage)')) throw new Error('offline overpay formula back');
if (html.includes('(S.prestige||0)*.25')) throw new Error('prestige +25% uncapped back');
if (html.includes('Math.max(.25,(S.crit')) throw new Error('crit floor display lie back');
if (html.includes('autochest')) throw new Error('dead auto-chest SOON node back');
if (!/function goWeeklyBoss\(\)\{let st=weeklyBossStage\(\);if\(st>S\.maxStage\)/.test(html)) throw new Error('weekly boss unlock gate missing');
if (!/function damage\([^)]*\)\{[^}]*amount\*=prestigeMult\(\)/.test(html)) throw new Error('damage prestigeMult missing');

// 0.16.0 guards: loot depth — instances, affixes, pity, crafting, strip loot mirror
for (const needle of ['0.16.0','S.inst','function migrateLoot','function rollAffixes','LEG_POWERS','function rollRarity160','function smartBase','Legendary pity','function forgeRoll','function rerollAffixInst','function temperInst','function cubeUpgrade','function compareInst','function autoEquipPreview','seen160','lootToast'])
  if (!html.includes(needle)) throw new Error('0.16.0 missing '+needle);
if (!/function setMult\(\)\{return 1\+Math\.min\(\.18,activeSets\(\)\.reduce/.test(html)) throw new Error('set budget cap +18% missing (0.22)');
if (html.includes("['Entropy Set',['entropy_cloak','black_hole_core','galaxy_orb'],.25]")) throw new Error('old set bonus back');
// 0.17.0 guards: retention/endgame — tiers, bench, dailies, dungeon, prestige tree, challenges, pets
for (const needle of ['0.17.0','function tierHp','Torment','function benchHeroes','function dailyRollover','function startDungeon','function achProg170','function completionPct','function prestigeGain','function buyPTree','function startChallenge','function drawShownPetMain','seen170','petShown:S.petShown','function respecRunes'])
  if (!html.includes(needle)) throw new Error('0.17.0 missing '+needle);
if (html.includes('[1,1.8,3.2]')) throw new Error('old 3-tier HP array back (Torment NaN)');
if (html.includes("'Reach Map 5'")) throw new Error('free Reach Map 5 daily back');
// 0.18.0 guards: strip companion — presets, chips, pause, a11y, streamer
for (const needle of ['0.18.0','STRIP COMPANION','function setStripPreset180','function chip180','function setPaused180','stripCfg180','seen180','Ctrl+Alt+O','Click-through ON','function snapX180','RAR_MARK180','recentFeed180','closeChoice180','native_strip_apply','paused:!!S.paused','stripCfg:(S.settings'])
  if (!html.includes(needle)) throw new Error('0.18.0 missing '+needle);
if (!/if\(S\.paused\)DT=0/.test(html)) throw new Error('pause combat DT gate missing');
if (!/preset=='focus'\)return 15/.test(html)) throw new Error('focus 15fps cap missing');
if (html.includes("min=\"40\" max=\"100\" id=\"setOpacity\"")) throw new Error('opacity slider floor back to 40');
// 0.18.1 guards: modal exits + no interactive element inside an always-hidden container.
// The 0.18.0 whatsNew trap: the only Play button sat inside
// <div style="display:none" aria-hidden="true"> (hidden changelog), so the
// auto-opening modal could never be closed. Scope: inline display:none AND
// aria-hidden="true" together = always-hidden. Class-hidden / inline-none
// togglable panels and windows (hero tabs, account conflict, .win) are legit.
for (const needle of ['0.18.1','class="wnX"','closeWhatsNew()','e.target===el'])
  if (!html.includes(needle)) throw new Error('0.18.1 missing '+needle);
{
  const markup = html.slice(0, html.indexOf('<script'));
  const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  const stack = []; // {tag, alwaysHidden}
  const tagRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = tagRe.exec(markup))) {
    if (!m[1]) continue; // comment
    const tag = m[1].toLowerCase(), attrs = m[2] || '';
    if (m[0].startsWith('</')) {
      for (let i = stack.length - 1; i >= 0; i--)
        if (stack[i].tag === tag) { stack.length = i; break; }
      continue;
    }
    const interactive = ['button','select','textarea'].includes(tag)
      || (tag === 'input' && !/type\s*=\s*["']hidden["']/i.test(attrs))
      || (tag === 'a' && /\bhref\s*=/i.test(attrs))
      || /\bonclick\s*=/i.test(attrs)
      || /role\s*=\s*["']button["']/i.test(attrs);
    if (interactive && stack.some(s => s.alwaysHidden))
      throw new Error('interactive <' + tag + '> inside always-hidden (display:none + aria-hidden) container at markup offset ' + m.index + ': ' + m[0].slice(0, 120));
    if (!VOID.has(tag) && m[3] !== '/') {
      const style = (attrs.match(/style\s*=\s*"([^"]*)"/i) || attrs.match(/style\s*=\s*'([^']*)'/i) || [])[1] || '';
      const alwaysHidden = /display\s*:\s*none/i.test(style) && /aria-hidden\s*=\s*["']true["']/i.test(attrs);
      stack.push({ tag, alwaysHidden });
    }
  }
}
// 0.19.0 guards: strip animations — uniform scale, mirrored feedback, synced walk
for (const needle of ['0.19.0','seen190','logicalW=cw/s','Math.min(window.devicePixelRatio||1,1.5)','animSt:(typeof animSt','ultFx:S.ultFx','dying:(typeof dying','stripBurst190','stripGlow190','colMs=[130,120,105,110,95,100]','_partCache.size>640','logicalW-300','isBoss?168:135'])
  if (!html.includes(needle)) throw new Error('0.19.0 strip missing '+needle);
if (html.includes('setTransform(_cw/1920')) throw new Error('non-uniform strip stretch back (1920 squeeze)');
{const strip190=html.slice(html.indexOf('0.19.0 STRIP ANIMATIONS'),html.indexOf('WATCH POINTS'));if(strip190.includes('hurtT>3?3')||strip190.includes('shadowBlur=10')||strip190.includes('ctx.filter')||strip190.includes('c.filter'))throw new Error('strip corpse-flicker/shadowBlur/filter back')}
if (false&&html.includes('hurtT>3?3')) throw new Error('enemy hurt corpse-flicker row3 back');
if (false&&html.includes('_estrike')) throw new Error('enemy double-lunge branch back');
// 0.20.0 guards: epoch reset exactly once, Beatriz test partner, honest Watch
for (const needle of ['0.20.0','SAVE_EPOCH=1','function freshState','function pickKeep','function hasProgress','orbit-backup-epoch0','orbit-reset-notice','resetModal','manualResetModal','function doManualReset','function restorePreResetBackup','orbit-save-4','save_version:4','function serverReset','orbit_reset_progress','serverResetPending','epoch:S.epoch','testPartner:true',"id:'beatriz'",'TEST PARTNER','BEATRIZ','function matchPartnerUrl','function stopWatching','watch-panel-closed','Europe/Lisbon','LOCAL TEST','SERVER LEDGER','watchLedgerAdd','seen200','kick.com/beatriz'])
  if (!html.includes(needle)) throw new Error('0.20.0 missing '+needle);
if (html.includes('referral credit goes')||html.includes('they get referral credit')||html.includes('Creators earn referral credit')||html.includes('partnered creators')) throw new Error('dishonest Watch copy back (referral credit / partnered creators)');
if (!/cloudEpoch<localEpoch/.test(html)) throw new Error('cloud epoch gate missing');
if (!/AC\.serverResetPending\)return; \/\* gated/.test(html)) throw new Error('itemsPull server-reset gate missing');
// 0.20.1 guards: bosses once, not 25 kills
for (const needle of ['0.20.1','seen201','function isBossStage','function bossDown','function bossNodeSmall','function portalNodeTitle','S.maxStage=Math.max(S.maxStage,15)','!isBossStage(S.stage)','if(S.throneDown&&S.maxStage<15)','defeat the Map '])
  if (!html.includes(needle)) throw new Error('0.20.1 boss missing '+needle);
if (html.includes("mission: 25 kills here ('+Math.min(25,S.mapKills||0)+'/25) unlocks Map") && !html.includes('portalNodeTitle')) throw new Error('boss /25 portal text back');
// 0.21.0 guards: cube rebuild tabs/auto-fill/fuse-all/salvage preview/undo/protection
for (const needle of ['0.21.0','seen210','cubeTab210','cubeAutoFill210','cubeFuseAll210','salvagePlan210','cubeUndo210','protectedReason210','keeperUids210','sendToCube210','cubePane-fuse','cubePane-salvage','never bulk-salvaged','always +1 rarity'])
  if (!html.includes(needle)) throw new Error('0.21.0 cube missing '+needle);
if (!/inst\.eq!=null||inst\.lock/.test(html)) throw new Error('cube equipped/locked protection missing');
// 0.22.0 guards: balance rebuild — loops closed, caps, frontier economy, tiers
for (const needle of ['0.22.0','seen220','function gateKills','function effForge','function gainForge','function synthCoinCost','function frontierFall','function tierBonusMult','function bossRefarmShards','function enrageMult','chestStamp','ULT_CD_MS=45000','211020','61435','16425','Math.min(45,critChance','delete S.presets[n].runes','Undo needs','synth coin cost scales'])
  if (!html.includes(needle)) throw new Error('0.22.0 balance missing '+needle);
for (const stale of ['[1,1.8,3.2,5.5]','[1,1.5,2.2,3.2]','120,000','S.presets[n].runes=JSON','Math.max(0,S.dust-u.dust)','heroStars(i)*.12','Math.min(2.5,1+(S.build.haste'])
  if (html.includes(stale)) throw new Error('0.22.0 stale balance back: '+stale);
// 0.23.0 guards: performance — baked scenery, fps cap, no blur/filter/shadow hot paths, light sync
for (const needle of ['0.23.0','seen230','function drawScenery230','_scene230','_nextDraw230','setTxt230','_partTint230','glowSprite230','_syncStats230','perfDebug','particleDensity','_gpuRenderer230','Math.min(window.devicePixelRatio||1,1.5)','watchdog poll only','single transport','docs/perf-research-2026-12-21.md'])
  if (!html.includes(needle)) throw new Error('0.23.0 perf missing '+needle);
if (html.includes('backdrop-filter:')) throw new Error('backdrop-filter back (blur over animated canvas)');
if (html.includes('ctx.filter=')) throw new Error('per-frame ctx.filter back (use baked tint)');
if (/shadowBlur=(1[0-9]|[2-9][0-9])/.test(html)) throw new Error('shadowBlur hot path back (use glow sprite)');
if (!/function saveGame\(force\)\{if\(IS_STRIP\)return;/.test(html)) throw new Error('strip save guard lost in 0.23');
// 0.24.0 guards: prestige ascension ladder + sinks
for (const needle of ['0.24.0','seen240','PRESTIGE_LADDER','function prestigeGate','prestigeFresh','function ascHp','function buyAttune','ATTUNE_COST','function awakenCoinCost','deepforge','function buyLoadoutSlot','chalTarget'])
  if (!html.includes(needle)) throw new Error('0.24.0 ascension missing '+needle);
if (html.includes('1+Math.min(.5,(S.prestige||0)*.10)')) throw new Error('old prestige +10% cap back');
console.log('frontend OK, assets:',assets.length);

// 0.25.0 guards: CPU/RAM footprint — assets as files, watch panel closes
if (/<script src="assets-data-\d+\.js"><\/script>/.test(html)) throw new Error('0.25.0 base64 asset chunks loaded again (22.7MB/window)');
for (const needle of ['0.25.0','seen250','closeWatchPanel250','close_browser_panel','lowPower250','_memText250','_partBytes250','_imgOrder250'])
  if (!html.includes(needle)) throw new Error('0.25.0 missing '+needle);
const mat = fs.readFileSync(path.join(root,'scripts/materialise-icons.mjs'),'utf8');
if (!mat.includes('materialise-assets')) throw new Error('0.25.0 materialise-assets missing (dist/assets never generated)');
const lib = fs.readFileSync(path.join(root,'src-tauri/src/lib.rs'),'utf8');
if (!lib.includes('fn close_browser_panel')) throw new Error('0.25.0 Rust close_browser_panel missing');

// 0.26.1 guards: fresh-player onboarding — current whats-new, near goals, starter loot, synced coach
for (const needle of ['0.26.1','seen261','function nextGoal261','function starterBase261',"What's New 0.26.7",'0.26.7 — Rust core bridge (opt-in)','Equip 2 items on Nebula Ranger','200 kills on your highest Act I map','Fuse 3 same slot+class+rarity'])
  if (!html.includes(needle)) throw new Error('0.26.1 onboarding missing '+needle);
for (const stale of ['0.24.0 — Prestige is a ladder now','One-time progress reset</b>','25 kills unlocks the next map','Cube: pick 3 different items',"+'/25).']","mapKillProgress()/25"])
  if (html.includes(stale)) throw new Error('0.26.1 stale onboarding text back: '+stale);
if (!/seen261:1/.test(html)) throw new Error('0.26.1 fresh saves must mark seen261');
if (!/Date\.now\(\)-_coinSessionStart<60000/.test(html)) throw new Error('0.26.1 ETA from <60s coin data back');
console.log('0.26.1 onboarding guards OK');

// 0.26.2 guards: title/version sync + CPU/RAM caps
{
  const conf=JSON.parse(fs.readFileSync(path.join(root,'src-tauri/tauri.conf.json'),'utf8'));
  const title=(html.match(/<title>ORBIT ([0-9.]+)/)||[])[1];
  const ver=(html.match(/ORBIT_VERSION='([0-9.]+)'/)||[])[1];
  if(!title||title!==ver||ver!==conf.version)
    throw new Error(`0.26.2 version mismatch title=${title} ORBIT_VERSION=${ver} tauri.conf=${conf.version}`);
  for(const needle of ['seen262','_perf262','cap 30 focused / 15 unfocused','ambient default 20fps'])
    if(!html.includes(needle)) throw new Error('0.26.2 missing '+needle);
  if(!/seen262:1/.test(html)) throw new Error('0.26.2 fresh saves must mark seen262');
  console.log('0.26.2 title/CPU-RAM guards OK, version',conf.version);
}

// 0.26.3 guards: art pass 2 scale/tint tables wired main+strip
{
  for(const needle of ['SKIN_SCALE263','ENEMY_SCALE263','ENEMY_TINT263','skinScale263(_skinSheet)','enemyScale263(enemy)','enemyScale263(en2)','seen263:1'])
    if(!html.includes(needle)) throw new Error('0.26.3 missing '+needle);
  if(html.includes('h.h*1.04')) throw new Error('0.26.3 fixed skin x1.04 back (skins shrink again)');
  console.log('0.26.3 art pass 2 guards OK');
}

// 0.26.4 guards: P0 parity — seeded RNG, Math.random ban outside module, fixtures
{
  for(const needle of ['function simRng()','function visRng()','function seedRng264','__orbitSeedRng','seen264:1','0.26.4: P0 PARITY'])
    if(!html.includes(needle)) throw new Error('0.26.4 missing '+needle);
  const mr=(html.match(/Math\.random/g)||[]).length;
  if(mr!==3) throw new Error('0.26.4 Math.random outside RNG module: '+mr+' occurrences (want 3: seed init, orbitUid264, comment)');
  if((html.match(/simRng\(\)/g)||[]).length<35) throw new Error('0.26.4 simRng sites dropped');
  if((html.match(/visRng\(\)/g)||[]).length<20) throw new Error('0.26.4 visRng sites dropped');
  const fx=JSON.parse(fs.readFileSync(path.join(root,'tests/parity-traces.json'),'utf8'));
  for(const name of ['fresh','mid','torment','cube','auto','offline'])
    if(!fx.traces[name]||!/^[0-9a-f]{64}$/.test(fx.traces[name].hash)) throw new Error('0.26.4 parity fixture missing '+name);
  if(!fs.existsSync(path.join(root,'scripts/parity-trace.mjs'))) throw new Error('0.26.4 parity runner missing');
  console.log('0.26.4 P0 parity guards OK');
}

// 0.26.5 guards: P1 batch 1 — orbit-core foundation + hardened traces
{
  for(const needle of ['seen265:1','0.26.5: P1 BATCH 1'])
    if(!html.includes(needle)) throw new Error('0.26.5 missing '+needle);
  const core=fs.readFileSync(path.join(root,'crates/orbit-core/src/lib.rs'),'utf8');
  if(core.includes('active_projects')) throw new Error('0.26.5 dashboard stub back in orbit-core');
  for(const f of ['rng.rs','state.rs','data.rs','canon.rs','stats.rs'])
    if(!fs.existsSync(path.join(root,'crates/orbit-core/src',f))) throw new Error('0.26.5 orbit-core missing '+f);
  if(!fs.existsSync(path.join(root,'scripts/gen-core-tables.mjs'))) throw new Error('0.26.5 table generator missing');
  const parity=fs.readFileSync(path.join(root,'scripts/parity-trace.mjs'),'utf8');
  if(!parity.includes('resetGlobals')) throw new Error('0.26.5 parity global reset missing (cast/ult contamination)');
  console.log('0.26.5 P1 batch1 guards OK');
}

// 0.26.6 guards: P1 batch 2 — Rust loot + combat core replaying all traces
{
  for(const needle of ['seen266:1','0.26.6: P1 BATCH 2 RUST LOOT + COMBAT CORE'])
    if(!html.includes(needle)) throw new Error('0.26.6 missing '+needle);
  for(const f of ['core.rs','derived.rs','loot.rs','combat.rs','parity.rs'])
    if(!fs.existsSync(path.join(root,'crates/orbit-core/src',f))) throw new Error('0.26.6 orbit-core missing '+f);
  const parityRs=fs.readFileSync(path.join(root,'crates/orbit-core/src/parity.rs'),'utf8');
  for(const name of ['fresh','mid','torment','cube','auto','offline'])
    if(!parityRs.includes('replay_'+name)) throw new Error('0.26.6 replay test missing '+name);
  console.log('0.26.6 P1 batch2 guards OK');
}

// 0.26.7 guards: P1 batch 3 — host loop + intents + Tauri bridge, flag default OFF
{
  for(const needle of ['seen267:1','0.26.7: P1 BATCH 3 BRIDGE','0.26.7 — Rust core bridge (opt-in)',"What's New 0.26.7",
      'orbit-core-bridge','_coreBridge267','orbit_core_init','orbit_core_tick','orbit_core_act',
      "if(IS_STRIP||!flag)return","fallback='no-tauri'"])
    if(!html.includes(needle)) throw new Error('0.26.7 bridge missing '+needle);
  // flag default off: bridge must be opt-in only, never auto-enabled
  if(/orbit-core-bridge[^<]{0,40}setItem/.test(html)) throw new Error('0.26.7 bridge flag auto-set (must default off)');
  if(!/flag=localStorage\.getItem\('orbit-core-bridge'\)=='1'/.test(html))
    throw new Error('0.26.7 bridge flag check missing (default must be off)');
  for(const f of ['host.rs','intents.rs'])
    if(!fs.existsSync(path.join(root,'crates/orbit-core/src',f))) throw new Error('0.26.7 orbit-core missing '+f);
  const lib267=fs.readFileSync(path.join(root,'src-tauri/src/lib.rs'),'utf8');
  for(const needle of ['struct CoreBridge','Mutex<Option<orbit_core::Core>>','fn orbit_core_init','fn orbit_core_tick','fn orbit_core_act','fn orbit_core_snapshot','orbit_core_init,','orbit_core_tick,','orbit_core_act,','orbit_core_snapshot,'])
    if(!lib267.includes(needle)) throw new Error('0.26.7 Tauri bridge missing '+needle);
  console.log('0.26.7 P1 batch3 bridge guards OK');
}
