// Extract named anatomical parts from a 4x4 sheet (idle cell) for inspection
// or artist replacement. Usage: node scripts/build-part-rigs.mjs <sheet.png> <hero|beast|flyer|blob|boss> <outdir>
// Uses Python PIL if available via child_process; parts are overlapping regions.
import {execFileSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
const [sheet,type='hero',out='parts-out']=process.argv.slice(2);
if(!sheet){console.error('usage: build-part-rigs.mjs <sheet.png> [type] [outdir]');process.exit(1)}
const PARTS={hero:[['accessory',0,0,.52,.78,.30,.18],['backArm',.02,.30,.46,.76,.30,.36],['legBack',.14,.60,.54,1,.36,.64],['legFront',.40,.60,.82,1,.58,.64],['torso',.20,.28,.82,.74,.50,.66],['head',.14,0,.86,.44,.50,.40],['frontArm',.50,.26,1,.82,.60,.36]],
beast:[['accessory',0,.18,.34,.72,.24,.40],['legBack',.08,.55,.42,1,.26,.60],['torso',.16,.26,.84,.78,.50,.62],['head',.52,.08,1,.62,.66,.42],['legFront',.52,.55,.92,1,.70,.60],['frontArm',.58,.42,1,.86,.72,.50]],
flyer:[['accessory',0,0,.55,.62,.34,.34],['legBack',.30,.58,.58,1,.44,.62],['torso',.24,.26,.80,.78,.52,.64],['head',.30,0,.86,.46,.56,.40],['legFront',.46,.58,.76,1,.60,.62],['frontArm',.48,0,1,.66,.62,.32]],
blob:[['accessory',.18,0,.82,.40,.50,.34],['legBack',.14,.66,.52,1,.34,.70],['torso',.08,.22,.92,.86,.50,.78],['head',.20,.08,.80,.52,.50,.46],['legFront',.46,.66,.88,1,.64,.70]],
boss:[['accessory',0,0,.50,.84,.28,.20],['backArm',0,.28,.44,.80,.28,.36],['legBack',.16,.62,.54,1,.36,.66],['legFront',.42,.62,.84,1,.60,.66],['torso',.18,.26,.84,.76,.50,.68],['head',.16,0,.88,.46,.52,.42],['frontArm',.52,.24,1,.86,.62,.34]]};
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'rig.json'),JSON.stringify({sheet:path.basename(sheet),type,parts:PARTS[type].map(p=>({name:p[0],box:p.slice(1,5),pivot:p.slice(5)}))},null,2));
const py=`from PIL import Image,ImageDraw\nimport json,sys\nim=Image.open(sys.argv[1]).convert('RGBA');fw,fh=im.width//4,im.height//4;cell=im.crop((0,0,fw,fh))\nparts=json.loads(sys.argv[3])\nfor name,x0,y0,x1,y1,px,py in parts:\n m=Image.new('L',(fw,fh),0);d=ImageDraw.Draw(m);d.rounded_rectangle([x0*fw,y0*fh,x1*fw,y1*fh],radius=min((x1-x0)*fw,(y1-y0)*fh)*.3,fill=255)\n o=Image.new('RGBA',(fw,fh),(0,0,0,0));o.paste(cell,(0,0),m);o.save(sys.argv[2]+'/'+name+'.png')\nprint('parts:',len(parts))`;
execFileSync('python3',['-c',py,sheet,out,JSON.stringify(PARTS[type])],{stdio:'inherit'});
