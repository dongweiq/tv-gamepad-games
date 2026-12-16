import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'cbd-visual-check-'));
process.on('exit',()=>fs.rmSync(scratch,{recursive:true,force:true}));
fs.copyFileSync(new URL('../lib/three.module.min.js',import.meta.url),path.join(scratch,'three.mjs'));
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
import assert from 'node:assert/strict';
const canvasContext=new Proxy({createLinearGradient:()=>({addColorStop(){}}),fillRect(){},fillText(){},setTransform(){},clearRect(){},save(){},restore(){},translate(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},arc(){},strokeRect(){}},{get:(o,k)=>k in o?o[k]:()=>({addColorStop(){}})});
const canvas=()=>({width:1280,height:720,style:{},getContext:()=>canvasContext});
const elements={game:{append(){},insertBefore(){},getBoundingClientRect:()=>({width:1280,height:720})},hud:canvas(),padStatus:{},help:{style:{}}};
const events={};let frame;
globalThis.window=globalThis;
globalThis.devicePixelRatio=1;
globalThis.addEventListener=(name,fn)=>{events[name]=fn;};
globalThis.document={getElementById:name=>elements[name],createElement:()=>({...canvas(),addEventListener(){},setAttribute(){}})};
globalThis.requestAnimationFrame=fn=>{frame=fn;};
globalThis.localStorage={getItem:()=>null,setItem(){}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[]}});
eval(fs.readFileSync(new URL('../../../gamepad-input.js',import.meta.url),'utf8'));
eval(read('cbd-data.js'));
const renderer=`import * as Actual from './three.mjs';
const THREE={...Actual,WebGLRenderer:class {constructor(){this.domElement={};this.shadowMap={};} setPixelRatio(){} setSize(){} setScissorTest(){} setViewport(){} setScissor(){} render(){} }};`;
fs.writeFileSync(path.join(scratch,'visuals.mjs'),read('visuals.js').replace("'./lib/three.module.min.js'","'./three.mjs'"));
fs.writeFileSync(path.join(scratch,'keybinds.mjs'),read('keybinds.js'));
let source=read('game.js').replace("import * as THREE from './lib/three.module.min.js';",renderer);
source=source.replace("'./visuals.js'","'./visuals.mjs'").replace("'./keybinds.js'","'./keybinds.mjs'");
source+=`\nexport {settings,scene,players,checkpoints,samples,lengths,trackLength,controls,resetRace,resetPlayer,updatePlayer,buildingCollision,carCollision,addCollider,keys,pressed,loop,renderer,art,cameras,render};\nexport const getState=()=>({phase,paused,countdown,raceTime});`;
fs.writeFileSync(path.join(scratch,'game.mjs'),source);
const g=await import(pathToFileURL(path.join(scratch,'game.mjs')));
assert.ok(frame,'initialization scheduled a frame');
assert.equal(g.checkpoints.length,9);
assert.equal(CBD_DATA.buildings.length,1439);assert.equal(CBD_DATA.roads.length,521);
g.scene.traverse(obj=>{
 if(obj.geometry)for(const attr of Object.values(obj.geometry.attributes))assert.ok([...attr.array].every(Number.isFinite),'finite geometry / normals / UVs');
 if(obj.isInstancedMesh)assert.ok([...obj.instanceMatrix.array].every(Number.isFinite),'finite instance transforms');
});
assert.equal(g.renderer.toneMapping,4); // ACESFilmicToneMapping in the bundled Three.js.
assert.equal(g.renderer.toneMappingExposure,1.1);
assert.equal(g.renderer.outputColorSpace,'srgb');assert.equal(g.renderer.shadowMap.enabled,false);
assert.equal(g.art.facades.length,4);
for(const mat of g.art.facades){
 assert.ok(mat.map.isCanvasTexture&&mat.emissiveMap.isCanvasTexture);
 const batch=g.scene.children.filter(o=>o.isMesh&&o.material===mat);
 assert.equal(batch.length,1,'one merged ordinary-building mesh per facade');
 assert.equal(batch[0].geometry.attributes.uv.count,batch[0].geometry.attributes.position.count);
}
console.log('PASS ACES / sRGB / exposure / no shadow maps, four merged textured facade batches');
console.log('PASS initialization, 1439 buildings / 521 roads / 9 sequential gates, finite merged geometry');
assert.equal(g.getState().phase,'ready');
g.pressed.add('Space');g.loop(performance.now()+16);assert.equal(g.getState().phase,'countdown');
g.pressed.add('KeyP');g.loop(performance.now()+32);assert.equal(g.getState().paused,true);
g.pressed.add('KeyP');g.loop(performance.now()+48);assert.equal(g.getState().paused,false);
Pads[1].held=name=>name==='b';for(let i=0;i<16;i++)g.loop(performance.now()+1000+i*50);Pads[1].held=()=>false;
assert.equal(g.getState().phase,'countdown');
console.log('PASS keyboard start, pause/resume, second-pad held-B restart');
g.keys.add('ArrowUp');g.keys.add('ArrowRight');g.keys.add('ShiftRight');const input=g.controls(1);assert.equal(input.gas,1);assert.equal(input.steer,1);assert.equal(input.boost,true);g.keys.clear();
console.log('PASS keyboard 2P fallback and right-Shift boost');
const p=g.players[0], no={gas:0,brake:0,steer:0,boost:false,reset:false};
g.resetRace();
for(let lap=0;lap<3;lap++)for(let cp=1;cp<=9;cp++){
 const gate=g.checkpoints[cp%9];assert.equal(p.next,cp%9);
 p.pos.copy(gate.point).addScaledVector(gate.forward,-.3);p.yaw=Math.atan2(gate.forward.x,gate.forward.z);p.speed=50;
 g.updatePlayer(p,no,.02);
 assert.equal(p.next,(cp+1)%9,`gate ${cp} on lap ${lap}`);
}
assert.equal(p.finished,true);assert.equal(p.rank,1);assert.equal(p.lap,3);assert.equal(p.passed,27);
console.log('PASS ordered gates and exact three-lap finish');
g.resetRace();const gate=g.checkpoints[1];p.pos.copy(gate.point).addScaledVector(gate.forward,.2);p.yaw=Math.atan2(-gate.forward.x,-gate.forward.z);p.speed=30;g.updatePlayer(p,no,.02);assert.equal(p.next,1);
console.log('PASS reverse crossing does not count');
g.addCollider({minX:5000,maxX:5010,minZ:5000,maxZ:5010});p.pos.set(4999,0,5005);p.speed=40;g.buildingCollision(p);assert.ok(p.pos.x<4998);assert.ok(p.speed<0);
g.players[0].pos.set(5000,0,5000);g.players[1].pos.set(5001,0,5000);g.carCollision();assert.ok(g.players[0].pos.distanceTo(g.players[1].pos)>=4.4);
console.log('PASS building grid collision and mutual car separation');
g.resetRace();g.keys.add('KeyW');const initial=p.pos.clone();for(let i=0;i<120;i++)g.updatePlayer(p,g.controls(0),1/120);assert.ok(p.pos.distanceTo(initial)>5);assert.ok(p.speed>0);
console.log('PASS acceleration and forward movement');
let blocked=0;
for(const s of g.samples){const temp={pos:s.clone(),speed:40,hitCooldown:1,id:0};g.buildingCollision(temp);if(temp.pos.distanceTo(s)>.05)blocked++;}
console.log(`Diagnostic centreline collision samples: ${blocked}/${g.samples.length}`);
assert.equal(blocked,0,'visual upgrades must preserve the clear event corridor');
const totals={meshes:0,triangles:0};g.scene.traverse(o=>{if(o.isMesh){totals.meshes++;const geo=o.geometry;totals.triangles+=(geo.index?geo.index.count:geo.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);}});console.log(totals);
g.resetRace();const other=g.players[1];
for(const driver of [p,other])for(let lap=0;lap<3;lap++)for(let cp=1;cp<=9;cp++){
 const gate=g.checkpoints[cp%9];driver.pos.copy(gate.point).addScaledVector(gate.forward,-.3);driver.yaw=Math.atan2(gate.forward.x,gate.forward.z);driver.speed=50;g.updatePlayer(driver,no,.02);
}
assert.equal(other.rank,2);assert.equal(other.finished,true);
console.log('PASS second-player finish and ranks');
g.resetRace();p.speed=30;const energy=p.nitro;g.updatePlayer(p,{...no,gas:1,boost:true},.01);assert.ok(p.nitro<energy);const used=p.nitro;g.updatePlayer(p,no,.01);assert.ok(p.nitro>used);
p.pos.set(6000,0,6000);p.speed=60;g.updatePlayer(p,no,.02);assert.ok(p.speed<=24);
g.resetPlayer(p);assert.ok(g.samples.some(s=>p.pos.distanceTo(s)<10));
console.log('PASS nitro consumption/recharge, off-road cap and reset placement');
for(const ratio of [1,2]){elements.game.getBoundingClientRect=()=>({width:1280/ratio,height:720/ratio});g.loop(performance.now()+3000+ratio*16);}
console.log('PASS resize logic with renderer stub (no visual validation)');

g.resetRace();
p.speed=100;p.boosting=true;g.render(.05);assert.ok(g.cameras[0].fov>62&&g.cameras[0].fov<=72);
const sun=g.scene.children.find(o=>o.isDirectionalLight),sunState=[sun.intensity,sun.color.getHex(),...sun.position.toArray()];
for(const time of [0,20,40,120])g.art.update(time,g.cameras[0]);
assert.deepEqual([sun.intensity,sun.color.getHex(),...sun.position.toArray()],sunState);
console.log('PASS speed FOV and fixed sunset over 120 visual seconds');


// Clear driving keys left by the earlier acceleration scenario before opening a modal.
g.keys.clear();g.pressed.clear();g.resetRace(true);
g.pressed.add('KeyK');g.loop(performance.now()+5000);
assert.equal(g.settings.open,true);assert.equal(g.getState().phase,'ready');
g.settings.keyboard[0]={steer:['KeyJ','KeyL'],gas:['KeyI'],brake:['KeyO'],boost:['KeyN'],reset:['KeyU'],pause:['KeyT'],restart:['KeyV']};
g.settings.hide(g.keys);g.loop(performance.now()+5016);g.pressed.add('Enter');g.loop(performance.now()+5032);
assert.equal(g.getState().phase,'countdown');
g.pressed.add('KeyT');g.loop(performance.now()+5048);assert.equal(g.getState().paused,true);
g.pressed.add('KeyT');g.loop(performance.now()+5064);assert.equal(g.getState().paused,false);
g.keys.add('KeyI');g.keys.add('KeyL');g.keys.add('KeyN');g.pressed.add('KeyU');
assert.deepEqual(g.controls(0),{steer:1,gas:1,brake:0,boost:true,reset:true});g.keys.clear();g.pressed.clear();
g.keys.add('KeyV');for(let i=0;i<16;i++)g.loop(performance.now()+6000+i*50);g.keys.clear();assert.equal(g.getState().phase,'countdown');
console.log('PASS settings entry, menu isolation, Enter start, remapped keyboard driving / reset / pause / held restart');
