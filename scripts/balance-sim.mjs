// ORBIT 0.14.0 balance sim — formula-exact vs dist/index.html combat basics.
// Assumptions (stated): effective party DPS = sum(heroDps) * skillFactor
// (auto skills/ult/crits/projectile period 55f). Enemy hits every 80f (1.333s).
// Regen tick 180f (3s): solo 25, Priest party 55+35 + shield 40 (+heal skills late).
// Boss phase2 crystal shield: non-crit dmg x0.35 while 40-70% HP (existing code)
// -> boss TTK multiplied by ~1.35 unless crit-built. Phase3 boss dmg x1.5 (new).
const HERO={knight:16,priest:12,ranger:24,sorcerer:30,hunter:27,slayer:34};

// ---- OLD (0.13.5) ----
const oldHP=s=>[90,150,230,340,500,720,1020,1400,1900,2600,3400,4400,5700,7400,9600,12400,16000,20700,26800,35000][s];
const oldDmg=s=>12+s*5;
const oldHeroDps=(base,lv,gearPow)=>base*(1+(lv-1)*.18)+gearPow*.35;

// ---- NEW (0.14.0) tuning ----
export const TUNE={
  heroDpsPerLv:.07, gearPowMult:.45, // was .18 / .35                 // was .18
  heroXpNeed:lv=>Math.round(40*Math.pow(lv,1.35)), // was 40*lv
  enemyHP:s=>Math.round(90*Math.pow(1.32,s)*(s==9?3:s==14?2.8:s==19?2.4:1)),
  enemyDmg:s=>Math.round(10*Math.pow(1.30,Math.min(s,9))*Math.pow(1.10,Math.max(0,s-9))*(s==9?2:s==14?1.8:s==19?1.5:1)),
  coinBase:10, coinGrowth:1.14,     // avg drop = coinBase*coinGrowth^stage (was 15*1.22^s)
  slot2:12000, slot3:120000,        // was 25000/150000 with much higher income
};
const newHeroDps=(base,lv,gearPow)=>base*(1+(lv-1)*TUNE.heroDpsPerLv)+gearPow*TUNE.gearPowMult;

function fight({dps,hp,mitig,regen,stage,bossPhase=true}){
  const ttk=TUNE.enemyHP(stage)/dps*(bossPhase&&(stage==9||stage==14||stage==19)?1.35:1);
  const taken=TUNE.enemyDmg(stage)/1.333*mitig;
  const net=taken-regen;
  const survive=net<=0?Infinity:hp/net;
  return {ttk:+ttk.toFixed(1),taken:+taken.toFixed(0),net:+net.toFixed(0),
    survive:survive==Infinity?'inf':+survive.toFixed(0),
    killsBeforeWipe:net<=0?'inf':Math.floor(hp/(net*ttk)),
    verdict:ttk<survive?'CLEAR':'WIPE'};
}
const solo=(lv,gearPow,gearHp,def,skillF=1.2)=>({
  dps:newHeroDps(HERO.ranger,lv,gearPow)*skillF,hp:1000+gearHp,
  mitig:1-Math.min(.5,def/(def+200)),regen:25/3});
const party=(lv,gearPowEach,gearHp,def,skillF=1.5)=>({
  dps:(newHeroDps(HERO.knight,lv,gearPowEach)+newHeroDps(HERO.priest,lv,gearPowEach)+newHeroDps(HERO.ranger,lv,gearPowEach))*skillF,
  hp:1000+gearHp,mitig:.75*.9*(1-Math.min(.5,def/(def+200))),regen:43+Math.max(0,lv-15)*1.2}); // priest heal/shield paths+skills scale

console.log('=== OLD: solo Ranger Lv60 good gear (pow180) vs bosses — party could not die (HP floor 80) ===');
for(const s of [9,14,19])console.log(`Map${s+1} HP${oldHP(s)} TTK${(oldHP(s)/(oldHeroDps(24,60,180)*1.35)).toFixed(1)}s dmg/hit${oldDmg(s)}`);
console.log('old hero XP to Lv60 total:',Array.from({length:59},(_,i)=>40*(i+1)).reduce((a,b)=>a+b,0),
  ' new:',Array.from({length:59},(_,i)=>TUNE.heroXpNeed(i+1)).reduce((a,b)=>a+b,0));

console.log('\n=== NEW: fresh solo Ranger (starter bow pow18, levels from ~25 kills/map XP) ===');
// cumulative hero XP: gain 10+3*stage per kill, 25 kills per map cleared
let xp=0,lv=1;
for(let s=0;s<8;s++){
  const f=fight({...solo(lv,18,0,8,1.15),stage:s});
  console.log(`Map${s+1} Lv${lv} HP${TUNE.enemyHP(s)} dmg${TUNE.enemyDmg(s)}`,f);
  xp+=25*(10+3*s); while(xp>=TUNE.heroXpNeed(lv)){xp-=TUNE.heroXpNeed(lv);lv++;}
}
console.log('\n=== NEW: solo Ranger Lv60 + good gear (pow180,hp+400,def40) vs bosses ===');
for(const s of [9,14,19])console.log(`Map${s+1}`,fight({...solo(60,180,400,40,1.35),stage:s}));
console.log('\n=== NEW: geared 3-hero party (Knight/Priest/Ranger) at intended levels vs bosses ===');
for(const [s,lv,gp,hp,def,sf] of [[9,20,90,600,60,1.45],[14,32,140,900,110,1.55],[19,48,220,1400,175,1.75]])
  console.log(`Map${s+1} Lv${lv}`,fight({...party(lv,gp,hp,def,sf),stage:s}));
console.log('\n=== NEW: same party undergeared/underlevelled (should wipe) ===');
for(const [s,lv,gp,hp,def,sf] of [[9,12,40,250,30,1.35],[14,20,70,450,55,1.45],[19,30,110,700,90,1.55]])
  console.log(`Map${s+1} Lv${lv}`,fight({...party(lv,gp,hp,def,sf),stage:s}));

console.log('\n=== Coins/min (avg drop / TTK) + slot saving time ===');
for(const [label,s,ttk] of [['Map1 fresh solo',0,2.6],['Map5 solo',4,7.6],['Map10 party trash~',8,4],['Map14 party',13,8.3],['Map18 party',17,10]]){
  const perMin=TUNE.coinBase*Math.pow(TUNE.coinGrowth,s)*60/ttk;
  console.log(label,Math.round(perMin),'coins/min');
}
console.log('slot2',TUNE.slot2,'~',Math.round(TUNE.slot2/175),'min at early avg 175/min');
console.log('slot3',TUNE.slot3,'~',(TUNE.slot3/400/60).toFixed(1),'h at midgame 400/min');
console.log('\nEnemy HP curve:',Array.from({length:20},(_,s)=>TUNE.enemyHP(s)).join(','));
console.log('Enemy dmg curve:',Array.from({length:20},(_,s)=>TUNE.enemyDmg(s)).join(','));

console.log('\n=== ULT CHARGE 0.14.1 (was: amount/60, ult refunded itself) ===');
// Before: charge rate = partyDPS/60 %/s; ult at 100% refunded (420+stage*90)*1.8*1.5/60 %
// After: passive 1.4%/s trash (2.6 boss) + damage/enemyMax*5% (20% boss) capped 1%/s (2 boss),
// ult damage grants nothing, hard 30s cooldown. Flat Gravity +4 / Comet Dash +3 excluded (comp-dependent).
const ultAfter=(ttk,boss)=>{const rate=(boss?2.6:1.4)+Math.min(boss?2:1,(boss?20:5)/ttk);return `${rate.toFixed(2)}%/s -> full in ${Math.round(100/rate)}s`};
for(const [label,stage,ttk,boss,dps] of [['Map5 solo trash',4,5.7,0,48],['Map10 party trash',8,2.36,0,351],
  ['Map10 boss',9,12.6,1,351],['Map20 party trash',18,14.7,0,910],['Map20 boss',19,63,1,910]])
  console.log(`${label}: before full ${Math.round(100/(dps/60))}s + ult refund ${Math.round((420+stage*90)*1.8*1.5/60)}% | after ${ultAfter(ttk,boss)}, refund 0%, cd 30s`);

console.log('\n=== 0.15.0 TRUST PASS ===');
// Offline: rate (280+stage*90)/h * goldMult * prestigeMult, effH diminishes >12h, stops 7d.
// Old: away*.5*(2+stage) capped 8h -> Map1 overnight 28,800 (bought slot2 free).
const offline=(hours,stage,gold=1,prestige=0)=>{
  const h=Math.min(hours,168);
  const effH=h<=12?h:12+(Math.min(h,48)-12)*.25+Math.max(0,h-48)*.05;
  const coins=Math.min(25000,Math.round((280+stage*90)*gold*(1+Math.min(.5,prestige*.1))*effH));
  return {coins,dust:Math.round(coins*.6),chests:Math.min(2,Math.floor(effH/4)),xp:Math.round(effH*(120+stage*40))};
};
for(const [label,h,st] of [['fresh Map1 8h',8,0],['fresh Map3 8h',8,2],['Map6 8h',8,5],['Map10 8h',8,9],['fresh Map1 24h',24,0],['fresh Map1 48h',48,0],['fresh Map1 7d',168,0],['fresh Map1 30d (capped)',720,0],['Map20 8h',8,19]])
  console.log(label,offline(h,st),'old:',Math.round(Math.min(h,8)*3600*.5*(2+st)));
console.log('anchor: fresh overnight 2,240-3,680 coins << slot2 12,000 OK; 7d fresh 7,560 still < slot2');
// Combo coins: +2%/step x1..x9. Combo rises +1 per 3 kills, -1 on 35% of enemy hits
// (taunt blocks decay) -> sustained solo ~x3-5, party with Knight ~x6-9.
for(const c of [1,3,5,7,9])console.log(`combo x${c}: +${(c-1)*2}% coins`);
// Formation: Back +3% crit (crit x1.5) = +1.5% expected DPS for back hero only (~+0.5% party).
// Front taunt: hurt-anim bias 60/25/15, Knight-front taunt dmg taken x0.45 vs x0.55 (was flat .55).
console.log('back crit +3% -> +1.5% back-hero DPS; front taunt taken x0.45 (Bulwark x0.40) vs x0.55');
// Prestige: +10% capped +50% (was +25% uncapped). Existing count grandfathered.
for(const p of [0,1,2,5,10])console.log(`prestige ${p}: +${Math.min(50,p*10)}% dmg/coins (old +${p*25}%)`);
// Crit: floor 25% on skills removed; displayed = effective (base10 + build*2 + temper/5 + Deadeye3).
console.log('crit fresh: displayed 10% = basic 10% = skill 10% (was displayed 10, basic 10, skill floored 25)');
// Slot pacing online unchanged: combo adds ~+4-10% coins sustained, inside noise of 175/min early avg.
console.log('slot2 online: ~69min at 175/min, ~63-66min with sustained combo x3-5 — pacing anchor kept');

console.log('\n=== 0.16.0 LOOT DEPTH (max-rolled gear anchors) ===');
// Affix budget: per item <= ~+25% Power (instPower frac cap .25, conditionals excluded).
// Per-hero totals capped: Sharp +16%, Deadly +8pp, Swift +14 (avg+diminishing in haste),
// Fierce +20, Bossbane +25, Executioner +20, Sturdy/Guarding +16, Mending 2, Warded 16,
// Lucky/Wise +20/+16. Party-shared affixes average across fielded heroes (no 3x stack).
// Max DPS affix mult per hero = 1.16 (Sharp cap) * 1.04 (Deadly 8pp x .005) = 1.206,
// + Swift haste ~+5% party-wide at cap. Sets NERFED into budget: 2pc +7% / 3pc +12%
// fielded-only (was up to +25% Entropy full, benched pieces counted, 2pc = half).
// Old realistic max setMult ~1.34 (Entropy 3pc .25 + Void 2pc .09); new max 1.19 (3pc+2pc).
// Net max-gear party DPS vs 0.15: 1.206 * 1.05 * (1.19/1.34) = x1.125. EHP: Sturdy cap
// +16% HP, Guarding +16% DEF (~+4% mitigation at def 175), Warded shield 16% at fight
// start, Mending 2%/kill. Legendary powers are sidegrades (tradeoffs), excluded here
// except Starfall -10% ATK / chain +40% on crits (~+4% at 25% crit, net ~-6% Ranger).
const affixMult=1.16*1.04, setOld=1.34, setNew=1.19, swiftMult=1.05;
console.log('affix DPS mult (capped) x'+affixMult.toFixed(3),'set mult',setOld,'->',setNew,
  'net max-gear party DPS x'+(affixMult*swiftMult*setNew/setOld).toFixed(3));
// Anchor 1: fresh solo starter unchanged (Common starter bow, no affixes) — Map5 stall as 0.14.
for(let s=3;s<6;s++)console.log('fresh Map'+(s+1),fight({...solo(1+s,18,0,8,1.15),stage:s}));
// Anchor 2: solo Ranger Lv60 MAX-rolled (base pow153 = Starfall55+Hood21+Bracelet17+Core60,
// Sharp/Deadly caps, Nebula 3pc +12% now wearable via earring, Sturdy +16% HP, Guarding +16% DEF)
const soloMax={dps:newHeroDps(HERO.ranger,60,153)*1.35*affixMult*1.12*.94, // .94 = Starfall net
  hp:(1000+168+300)*1.16,mitig:1-Math.min(.5,(8+13)*1.16/((8+13)*1.16+200)),regen:25/3}; // Mending does not proc during a boss fight
console.log('solo Lv60 max-rolled vs bosses (must WIPE / party needed):');
for(const s of [9,14,19])console.log(`Map${s+1}`,fight({...soloMax,stage:s}));
// Anchor 3: geared party max-rolled at intended levels (must CLEAR, not trivially)
console.log('geared party max-rolled vs bosses:');
for(const [s,lv,gp,hp,def,sf] of [[9,20,90,600,60,1.45],[14,32,140,900,110,1.55],[19,48,220,1400,175,1.75]]){
  const p=party(lv,gp,hp,def,sf);
  const after={dps:p.dps*affixMult*swiftMult*setNew/setOld,hp:p.hp*1.16,
    mitig:p.mitig*.96,regen:p.regen+8};
  console.log(`Map${s+1} Lv${lv} before`,fight({...p,stage:s}),' after max-rolled',fight({...after,stage:s}));}
// Anchor 4: slot pacing — Lucky cap +20% coins, realistic mid-build +8% avg.
console.log('slot2 12000: ~69min base, ~64min at +8% Lucky avg, ~58min at Lucky cap (endgame only) — pacing anchor kept');
console.log('slot3 120000: ~5.0h base, ~4.6h at +8% Lucky — kept');
// Pity/smart-loot numbers (verified in playtest-160 sampling):
console.log('rarity rates Normal C45/U27/R17/E8/L3; pity soft from 15 (+4%/drop), hard 25;');
console.log('smart loot class drops: 85% fielded / 9% other-owned / 5% unowned observed (70/20/10 + 50% wishlist), 25% universal');

console.log('\n=== 0.17.0 RETENTION + ENDGAME ===');
// Tiers: HP/dmg/coin/XP mults. Normal anchors unchanged (all x1).
const TIERS=[['Normal',1,1,1,1],['Hard',1.8,1.5,2,1.5],['Nightmare',3.2,2.2,4,2.2],['Torment',5.5,3.2,6,3]];
// Geared party (0.14 intended levels) vs act bosses per tier: TTK scales with HP mult,
// incoming DPS scales with dmg mult. Party regen from party() model.
console.log('geared party vs act bosses per tier (TTK s / verdict):');
for(const [s,lv,gp,hp,def,sf] of [[9,20,90,600,60,1.45],[14,32,140,900,110,1.55],[19,48,220,1400,175,1.75]]){
  const p=party(lv,gp,hp,def,sf);
  const row=TIERS.map(([n,hm,dm])=>{
    const ttk=TUNE.enemyHP(s)*hm/p.dps*1.35;
    const net=TUNE.enemyDmg(s)*dm/1.333*p.mitig-p.regen;
    const surv=net<=0?Infinity:p.hp/net;
    return `${n} ${ttk.toFixed(0)}s/${ttk<surv?'CLEAR':'WIPE'}`}).join(' · ');
  console.log(`Map${s+1} Lv${lv}:`,row);
}
console.log('read: Hard boss = stretch goal at intended level; Nightmare/Torment need overgear/prestige/bench — intended ladder, Normal unchanged.');
// Farm income/hour per tier at a fixed stage: coin mult vs TTK mult (HP mult).
// Base: Map14 party trash TTK 8.3s Normal (0.14 table), avg coin 10*1.14^13.
console.log('\nfarm income/hour by tier (same stage, TTK ∝ HP mult, coins ∝ coin mult):');
for(const [label,s,ttkN] of [['Map6 solo',5,7.6],['Map14 party',13,8.3],['Map18 party',17,10]]){
  const base=TUNE.coinBase*Math.pow(TUNE.coinGrowth,s);
  console.log(label,TIERS.map(([n,hm,dm,cm])=>`${n} ${Math.round(base*cm*3600/(ttkN*hm))}/h`).join(' · '));
}
console.log('slot3 120,000: Hard +11%/h, Nightmare +25%/h, Torment +9%/h vs Normal at same stage —');
console.log('but tiers unlock late (Hard Map5, Nightmare Entropy, Torment First Drift) and dmg mult');
console.log('forces lower farm maps / wipe downtime, so slot3 pacing (~5h) is not trivialized.');
// XP/hour similarly: xp mult / hp mult.
console.log('XP/hour vs Normal:',TIERS.map(([n,hm,dm,cm,xm])=>`${n} x${(xm/hm).toFixed(2)}`).join(' · '));
// Bench passives: max 3 bench heroes (6 unlocked, 3 fielded). Knight bench -2.5% taken,
// Priest +9/3s + shield trickle, Ranger +2pp crit (~+1% party DPS), Sorcerer +4% skill dmg
// (skills ~40% of output -> ~+1.6%), Hunter 6% chain +40% (~+2.4% basic), Slayer +7% low-HP.
// Combined best-case bench package ~ +4-5% DPS / -2.5% taken: meaningful, not a 4th hero.
console.log('\nbench package ceiling: ~+4-5% DPS + survivability trickle (25%); 35% with Bench Coach node.');
// Prestige: gain = 4 + 2/3/5 bosses + floor((maxStage+1)/5) + floor(tierClears/3).
const ppGain=(ent,thr,drift,maxStage,tierClears)=>4+(ent?2:0)+(thr?3:0)+(drift?5:0)+Math.floor((maxStage+1)/5)+Math.floor(tierClears/3);
console.log('\nprestige PP gain: first prestige (Entropy, Map11 unlocked):',ppGain(1,0,0,10,1),
  '· Act II clear:',ppGain(1,1,0,15,2),'· full clear + 6 tier clears:',ppGain(1,1,1,19,6),
  '· absolute max (12 tier clears):',ppGain(1,1,1,19,12));
console.log('tree costs 2-4 PP (total 23): first prestige 8 PP buys 2 nodes (e.g. Deep Rest 3 + Head Start 3, 2 left).');
console.log('return speed: start Map = highest-5 (+2 tree) — Act I prestige restarts Map 6, not Map 1.');
// Dailies/dungeon/pets pacing
console.log('\ndailies: 3 chosen x10pts; activity chests 10/20/30 partial-pays; missed -> Rested token 70% (700c+140d), cap 3.');
console.log('dungeon: 5 waves/48h, rewards scale +40%/wave, completion +800d/+15sh/+2chests — dust/shard source, not coin fountain.');
console.log('pets: gremlin/wisp 2,000 signature kills, golem 1,500; at ~400-700 kills/h focused farming ≈ 3-5h each; +10% coins/XP/chest always-on.');
console.log('boss pity: +2% dmg/wipe cap +20% — a wall boss falls within ~5-10 attempts of learning, then pity clears.');

// 0.18.0 strip companion: no economy/combat numbers changed. Perf budget
// anchors measured headless (playtest-180): strip frame avg ~2.2ms at
// 30fps Ambient, Focus capped 15fps, Hidden/document-hidden 0fps,
// syncFast avg ~1.1ms (target <5ms). Preset opacity Ambient 100 /
// Focus 55 / Ghost 70, heroes never below 85% opacity.
console.log('\n=== 0.18.0 STRIP COMPANION ===');
console.log('presets: Ambient 100%/30fps · Focus 55%/15fps quiet · Ghost 70% click-through · Hidden 0fps farming');
console.log('perf (headless): strip frame ~2.2ms avg, syncFast ~1.1ms avg; economy unchanged from 0.17.');

console.log('\n=== 0.22.0 BALANCE REBUILD (full stack; timeline in scripts/timeline-sim.mjs) ===');
// Old sim lied: 910 DPS Map20 party modeled, real uncapped stack 8k-35k.
// Capped rich stack (lv60, gear155, forge eff150, build8, stars5, talent,
// synergy-highest, set cap18, haste1.5, sharp12, crit45 x2.33, skills x1.22):
const richHero=(base)=>{const core=base*(1+39*.07+20*.02)+(155+150)*.45;
 return core*(1+8*.12)*(1+5*.08)*1.22*1.18*1.18*1.5*1.12*(1+.45*1.33)};
const richParty=(richHero(16)+richHero(12)+richHero(24))*1.22*1.5; // prestige cap x1.5 (0.22)
console.log('rich party DPS ~',Math.round(richParty),
 'Drift Normal TTK',Math.round(211020*1.22/richParty)+'s',
 'Torment TTK',Math.round(211020*4.5*1.22/richParty)+'s (enrage +3%/5s after 60s)');
console.log('tiers HP 1/1.5/2.5/4.5 dmg 1/1.25/1.55/1.75 coin 1/1.8/3/4 XP 1/1.4/2/2.6 (was HP5.5/dmg3.2/coin6 Torment on x1 bosses)');
console.log('gate kills 200/300/450 per map (was 25; 475 total to Drift -> 4800 gate kills)');
console.log('coin avg 4*1.16^stage + frontier falloff 0.85/map + tier-bonus decay (was 10*1.14^stage, back-farm 16-39x efficiency)');
