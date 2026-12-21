// ORBIT 0.22/0.23 timeline sim — full DPS stack model (audit fix: old sim
// modeled 910 DPS Map20 party; real uncapped stack was 8k-35k).
// Models: hero level curve (softcap Lv40), gear pow growth, forge eff cap 150,
// build.atk eff cap 8, stars +8%, talent, synergy highest-only, set cap +18%,
// haste cap 1.5, sharp cap 12, crit cap 45% x2.33 expected, flat skills
// (equipPower coeff 0.5) + ult as skillFactor, prestige x1.15^P (0.23),
// boss phase-2 crystal shield (crit pierces -> eff HP x~1.22), lifesteal
// 1.5% cap 60HP/s, Priest HoT+shield tick, Knight taunt mitigation.
// Economy: coin avg 4.0*1.16^stage, slot3 repriced 150k, chest 6% stage-scaled, frontier falloff,
// greed +25%, gold rune +5%/lv cap20, combo/pet/lucky/rested averaged.
// Kill gates per map by act: 200/300/450 (was 25 everywhere = 475 to Drift).
// Casual = 0.45 efficiency (strip running, suboptimal farm, idle gaps).
const STAGE_HP=[90,119,157,207,273,361,476,628,830,3285,1445,1908,2518,3324,12287,5792,7646,10093,13322,42204];
const hpMult=s=>s==9||s==14||s==19?5:s>=15?2.5:s>=10?1.8:1; // boss x5 not x8: rich Torment TTK 60-100s under caps
const enemyHP=s=>STAGE_HP[s]*hpMult(s);
const enemyDmg=s=>10*Math.pow(1.30,Math.min(s,9))*Math.pow(1.10,Math.max(0,s-9))*(s==9?2:s==14?1.8:s==19?1.5:1);
const GATE=s=>s<10?200:s<15?300:450;
const HERO_BASE=[16,12,24,30,27,34];
const xpNeed=lv=>Math.round(70*Math.pow(lv,1.45)); // steepened: gate kills x8 would overlevel
const lvlMult=lv=>1+Math.min(39,lv-1)*.07+Math.max(0,lv-40)*.02;

function heroDps(base,lv,gear,forge,build,stars,mults){
  const core=base*lvlMult(lv)+(gear+Math.min(150,forge))*.45;
  return core*(1+Math.min(8,build)*.12)*(1+stars*.08)*mults;
}
// mults: talent*synergy*set*haste*sharp*critExpected (progression-scaled)
function stackMult(stage,party){
  const t=Math.min(1,stage/16);
  const talent=1+.20*t, synergy=party>=2?1+.12*Math.min(1,stage/8):1,
    set=1+.14*t, haste=Math.min(1.5,1.08+.38*t), sharp=1+.10*t,
    crit=1+Math.min(.45,.12+.30*t)*1.33;
  return talent*synergy*set*haste*sharp*crit;
}
function partyDps(st){
  const heroes=st.party==1?[2]:st.party==2?[2,1]:[0,1,2];
  const m=stackMult(st.maxStage,st.party);
  let sum=heroes.reduce((a,i)=>a+heroDps(HERO_BASE[i],st.lv,st.gear,st.forge,st.build,st.stars,m),0);
  sum*=1.22; // flat skills (equipPower*.5) + ult, auto-cast
  sum*=Math.pow(1.15,st.prestige); // 0.23 ascension bonus (pass1: 1+.1P cap1.5, similar)
  return sum;
}
function survival(st,stage){
  const raw=enemyDmg(stage)/1.333;
  const def=8+st.maxStage*7;
  let mitig=1-Math.min(.5,def/(def+200));
  if(st.party>=3)mitig*=.52; // Knight taunt front .45-.55 + passive .9
  const incoming=raw*mitig*(stage==9||stage==14||stage==19?1.18:1); // phase3 avg
  const heal=(st.party>=2?87*Math.pow(1.10,st.prestige):8) // Priest HoT 47 + shield tick eff 40, ascension-scaled
    +Math.min(60,partyDps(st)*.015); // lifesteal cap
  const hp=1000+st.gear*10.6; // partyItemStats hp sums fielded heroes
  const net=incoming-heal;
  return {incoming:Math.round(incoming),heal:Math.round(heal),hp:Math.round(hp),
    survive:net<=0?Infinity:hp/net};
}
function bossCheck(st,stage){
  const dps=partyDps(st), ttk=enemyHP(stage)*1.22/dps, sv=survival(st,stage);
  return {dps:Math.round(dps),ttk:Math.round(ttk),...sv,clear:ttk<sv.survive&&ttk<240};
}
function simulate(eff,label){
  const st={party:1,lv:1,xp:0,gear:18,forge:0,build:0,stars:0,coins:120,prestige:0,
    maxStage:0,kills:0,time:0,dust:240,shards:0,slot2At:null,slot3At:null,marks:{}};
  const walk=1.1/eff;
  function killTime(stage){
    const ttk=enemyHP(stage)/partyDps(st);
    // trash survival: wipe downtime if incoming >> heal
    const sv=survival(st,stage);
    let t=ttk+walk;
    if(sv.survive<ttk*3)t*=1.6; // retreats / HP-low farming
    return t/eff;
  }
  function farm(stage,n){
    for(let k=0;k<n;k++){
      st.time+=killTime(stage); st.kills++;
      st.xp+=(10+stage*3);
      while(st.xp>=xpNeed(st.lv)){st.xp-=xpNeed(st.lv);st.lv++}
      const mult=(1+.25*Math.min(1,st.kills/2500))*(1+.05*Math.min(20,st.kills/400))
        *1.08*1.05*Math.pow(1.15,st.prestige); // greed/gold/combo/pet+lucky/prestige
      st.coins+=4.0*Math.pow(1.16,stage)*mult + .06*14*Math.pow(1.16,stage)*mult;
      st.dust+=4+stage; st.shards+=.04+.06*.5;
      // gear/forge/build/stars growth from drops+spending (optimal-ish)
      st.gear=Math.min(155,18+st.maxStage*6.5+st.kills*.006);
      st.forge=Math.min(150,st.kills*.012); // synth 800*1.28^cubeLv coin cost throttled
      st.build=Math.min(10,2+st.kills/350);
      st.stars=Math.min(5,Math.floor(st.shards/55));
      if(st.party==1&&st.coins>=12000){st.coins-=12000;st.party=2;st.slot2At=st.time/3600}
      if(st.party==2&&st.coins>=150000){st.coins-=150000;st.party=3;st.slot3At=st.time/3600}
    }
  }
  for(let stage=0;stage<20;stage++){
    st.maxStage=Math.max(st.maxStage,stage);
    if(stage==9||stage==14||stage==19){
      let tries=0;
      while(!bossCheck(st,stage).clear&&tries<40){farm(stage-1,60);tries++}
      const bc=bossCheck(st,stage);
      st.time+=bc.ttk/eff; st.kills++;
      st.marks[stage]={h:+(st.time/3600).toFixed(1),lv:st.lv,party:st.party,
        dps:bc.dps,ttk:bc.ttk,incoming:bc.incoming,heal:bc.heal,coins:Math.round(st.coins)};
      if(stage<19)st.prestige++; // prestige after Entropy/Throne (ladder P1/P2)
      st.coins=120; // prestige coin reset (kept gear/levels)
    }else{
      farm(stage,GATE(stage));
    }
  }
  console.log(`\n=== ${label} (eff ${eff}) ===`);
  console.log('slot2',st.slot2At?.toFixed(1)+'h','slot3',st.slot3At?.toFixed(1)+'h',
    'total kills',st.kills,'final lv',st.lv,'gear',Math.round(st.gear),'forge',Math.round(st.forge));
  for(const s of [9,14,19])console.log(` Map${s+1} boss:`,st.marks[s]);
  return st;
}
// Rich save: P5, lv60, gear155, forge eff150 (raw 2481 dormant), build8+, stars5
function rich(){
  const st={party:3,lv:60,gear:155,forge:2481,build:14,stars:5,maxStage:19,prestige:5,coins:2e6};
  const dps=partyDps(st);
  console.log('\n=== RICH SAVE (2M coins, P5, capped stack) ===');
  console.log('party DPS',Math.round(dps));
  for(const [name,tierHp,tierDmg] of [['Normal',1,1],['Hard',1.5,1.25],['Nightmare',2.5,1.55],['Torment',4.5,1.75]]){
    const ttk=enemyHP(19)*1.22*tierHp/dps;
    const sv=survival(st,19); const inc=sv.incoming*tierDmg;
    const net=inc-sv.heal, surv=net<=0?Infinity:sv.hp/net;
    console.log(` Drift ${name}: HP ${Math.round(enemyHP(19)*tierHp)} TTK ${Math.round(ttk)}s incoming ${Math.round(inc)}/s heal+shield+ls ${sv.heal}/s survive ${surv==Infinity?'inf':Math.round(surv)+'s'} ${ttk<surv?'CLEAR':'WIPE'}`);
  }
  // glass/no-priest torment
  const glass={...st,party:2}; // ranger+priest-> use party2 model but no knight; approx glass below
  const gDps=dps*1.15, gHeal=Math.min(60,gDps*.015)+8, gInc=enemyDmg(19)/1.333*.55*1.75*1.18;
  const gTtk=enemyHP(19)*1.22*4.5/gDps, gSurv=(1000+155*4.2)/(gInc-gHeal);
  console.log(` Drift Torment glass/no-Priest: TTK ${Math.round(gTtk)}s incoming ${Math.round(gInc)}/s heal ${Math.round(gHeal)}/s survive ${Math.round(gSurv)}s ${gTtk<gSurv?'CLEAR':'WIPE'}`);
  // back-farm income: Torment Map10 vs frontier Torment Map19 (falloff)
  const coin=(stage,tierCoin,fall)=>4.0*Math.pow(1.16,stage)*tierCoin*fall*2.01*1.25*1.5*1.16*1.1*1.15;
  const ttk19=enemyHP(18)*2.5*4.5/dps, ttk9=enemyHP(9)*8*4.5/dps;
  console.log(' Torment frontier Map19 trash coins/h',Math.round(coin(18,4,1)*3600/(ttk19+1)),
    'vs back-farm Map10 boss coins/h',Math.round(coin(9,1,Math.pow(.85,10))*3600/(ttk9+1)),
    '(tier bonus decayed to x1, falloff .85^10)');
}
simulate(1,'OPTIMAL active');
simulate(.45,'CASUAL strip-running');
rich();
console.log('\nOLD (0.21 audit): optimal Drift 9m, slot3 14m, prestige cap 15m, 2M 59m; casual Drift 37m, 2M 7.4h');
