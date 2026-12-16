import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');
let devices=[];
const elements=[];
const context=vm.createContext({console,Set,JSON,Math,Array,navigator:{getGamepads:()=>devices},
  document:{createElement:()=>{const el={hidden:true,addEventListener(){},setAttribute(){},innerHTML:''};elements.push(el);return el;}},
  localStorage:{data:new Map(),getItem(k){return this.data.get(k)||null;},setItem(k,v){this.data.set(k,v);}}
});
context.window=context;
vm.runInContext(read('../../../gamepad-input.js'),context);
vm.runInContext(read('../keybinds.js').replace('export class KeybindSettings','this.KeybindSettings = class KeybindSettings'),context);
const {Pad,Pads,PadPresets,KeybindSettings}=context;
const gp=(id='Xbox',mapping='standard',index=0)=>({id,mapping,index,connected:true,buttons:Array.from({length:18},()=>({value:0,pressed:false})),axes:Array(10).fill(0)});
const press=(g,index,v=1)=>g.buttons[index]={value:v,pressed:v>.5};
const tick=()=>Pad.update();
let g=gp();devices=[g];tick();
press(g,0);tick();assert.equal(Pad.held('a'),true);assert.equal(Pad.justPressed('a'),true);tick();assert.equal(Pad.justPressed('a'),false);
press(g,0,0);tick();const mapping=Pad.getMapping();mapping.actions.a={type:'button',index:5};mapping.actions.rt={type:'axis',index:6,dir:-1};mapping.axisX={type:'axis',index:4,dir:-1};Pad.setMapping(mapping);
press(g,5);g.axes[6]=-.8;g.axes[4]=-.9;tick();assert.equal(Pad.held('a'),true);assert.equal(Pad.justPressed('a'),true);assert.equal(Pad.value('a'),1);assert.equal(Pad.value('rt'),.8);assert.ok(Pad.axis.x>.8);
const serialized=JSON.stringify(Pad.getMapping());Pad.resetMapping();assert.equal(Pad.getMapping().actions.a.index,0);tick();assert.equal(Pad.held('a'),false);assert.equal(Pad.value('rt'),0);Pad.setMapping(JSON.parse(serialized));assert.equal(JSON.stringify(Pad.getMapping()),serialized);
console.log('PASS remapped held / justPressed / value / signed axes, reset, JSON round trip');
// Standard browser reports must win even if the controller name matches Xiaomi or GameSir.
for(const id of ['Xiaomi Mi Game Controller','GameSir G7 Pro']){devices=[gp(id)];tick();assert.equal(Pad.getMapping().actions.rt.type,'button');assert.equal(Pad.autoPreset,'');}
g=gp('XiaoMi Game Controller','');g.axes[6]=-1;g.axes[7]=-1;g.axes[9]=3.2857;devices=[g];tick();assert.equal(Pad.autoPreset,'小米蓝牙手柄');assert.equal(Pad.getMapping().actions.rt.index,6);assert.equal(Pad.value('rt'),0);g.axes[6]=1;tick();assert.equal(Pad.value('rt'),1);g.axes[9]=-1;tick();assert.equal(Pad.dir.up,true);g.axes[9]=3.2857;press(g,15);tick();assert.equal(Pad.dir.right,true);press(g,15,0);g.axes[6]=-1;
console.log('PASS standard priority, Xiaomi automatic recognition, bipolar triggers, axis-9 hat and button D-pad');
let settings=new KeybindSettings({append(){}});const keys=new Set(),pressed=new Set();settings.update(keys,pressed);
settings.player=0;settings.preset[0]=2;settings.applyPreset();assert.equal(Pad.getMapping().actions.rt.index,3);
// Put a manual exception on the Xiaomi profile and save by id, not physical port.
const manual=Pad.getMapping();manual.actions.a={type:'button',index:8};Pad.setMapping(manual);settings.keyboard[0].boost=['KeyN'];settings.save();
const saved=JSON.parse(context.localStorage.getItem('beijing-cbd-racing-keybinds-v3'));assert.equal(saved.players[0].devices['XiaoMi Game Controller|raw'].mapping.actions.a.index,8);
devices=[];tick();settings.update(keys,pressed);g.index=5;devices=[null,null,null,null,null,g];tick();settings.update(keys,pressed);assert.equal(Pad.getMapping().actions.a.index,8);assert.equal(Pad.manualMapping,true);
settings=new KeybindSettings({append(){}});settings.update(keys,pressed);assert.equal(settings.keyboard[0].boost[0],'KeyN');assert.equal(Pad.getMapping().actions.a.index,8);
console.log('PASS localStorage round trip, manual precedence, keyboard reload, same-id port changes');
// Capture must ignore the confirm button until released, and block after binding until release.
settings.show(keys);settings.update(keys,pressed);settings.row=3;press(g,8);tick();settings.activate(keys);settings.update(keys,pressed);assert.equal(settings.capture.armed,false);
press(g,8,0);tick();settings.update(keys,pressed);assert.equal(settings.capture.armed,true);press(g,4);tick();settings.update(keys,pressed);assert.equal(settings.capture,null);assert.equal(Pad.getMapping().actions.a.index,4);assert.ok(settings.gate);assert.equal(settings.update(keys,pressed),true);press(g,4,0);tick();settings.update(keys,pressed);assert.equal(settings.gate,null);
settings.row=1;settings.activate(keys);settings.update(keys,pressed);g.axes[5]=.9;tick();settings.update(keys,pressed);assert.equal(Pad.getMapping().actions.rt.index,5);assert.ok(settings.gate);settings.update(keys,pressed);assert.ok(settings.gate);g.axes[5]=0;tick();settings.update(keys,pressed);assert.equal(settings.gate,null);
console.log('PASS capture debounce, raw button / axis capture and release barriers');
settings.row=3;settings.activate(keys);settings.update(keys,pressed);const e={code:'KeyV',repeat:false,preventDefault(){}};keys.add('KeyV');settings.keydown(e,keys);assert.equal(settings.keyboard[0].boost[0],'KeyV');keys.clear();settings.update(keys,pressed);
settings.row=0;settings.activate(keys);settings.update(keys,pressed);for(const code of ['KeyL','KeyJ']){keys.add(code);settings.keydown({...e,code},keys);keys.delete(code);}assert.deepEqual([...settings.keyboard[0].steer],['KeyJ','KeyL']);settings.update(keys,pressed);
settings.row=2;settings.activate(keys);settings.update(keys,pressed);settings.keydown({...e,code:'Escape'},keys);assert.equal(settings.capture,null);settings.update(keys,pressed);
settings.row=8;settings.activate(keys);assert.equal(Pad.getMapping().actions.rt.index,7);assert.equal(settings.keyboard[0].boost[0],'Space');
const second=gp('GameSir G7 Pro','',7);devices=[g,second];tick();settings.update(keys,pressed);assert.equal(Pads[1].getMapping().actions.rt.index,3);assert.equal(Pads[0].getMapping().actions.rt.index,7);
console.log('PASS arbitrary keyboard capture, two-key steering, Esc cancellation, defaults, separate 2P GameSir preset');
for(const name of ['xbox','xiaomi','gamesir','playstation','switch','generic'])assert.ok(PadPresets[name]().actions.start);
assert.equal(PadPresets.switch().actions.a.index,1);assert.equal(PadPresets.switch().actions.x.index,3);
console.log('PASS all six presets including Switch A/B and X/Y swaps');
