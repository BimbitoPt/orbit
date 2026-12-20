import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const html = fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
const required = ['GROUND_Y','drawGround','openPanel','streamFrame','watchBalance','watchGrid','redeemWatch','assets/skills/','assets/items/','assets/backgrounds/'];
for (const needle of required) if (!html.includes(needle)) throw new Error('missing '+needle);
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(js.replace(/setStage\(0\);[\s\S]*$/,''));
const assets = [];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);e.isDirectory()?walk(p):assets.push(p)}}
walk(path.join(root,'dist/assets'));
if (assets.length < 70) throw new Error('too few assets: '+assets.length);
console.log('frontend OK, assets:',assets.length);
