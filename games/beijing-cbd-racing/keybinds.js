// Racing settings own persistence/UI; raw gamepad mapping remains in the shared input module.
const STORAGE = 'beijing-cbd-racing-keybinds-v3';
const ACTIONS = [
  ['steer', '转向', 'axisX'], ['gas', '油门', 'rt'], ['brake', '刹车 / 倒车', 'lt'],
  ['boost', '氮气', 'a'], ['reset', '复位', 'y'], ['pause', '暂停', 'start'], ['restart', '重开（长按）', 'b'],
];
const PRESETS = [['xbox','Xbox 标准'],['xiaomi','小米蓝牙手柄'],['gamesir','盖世小鸡（蓝牙/DInput）'],['playstation','PlayStation'],['switch','Switch Pro'],['generic','通用手柄']];
const defaults = i => ({steer:i?['ArrowLeft','ArrowRight']:['KeyA','KeyD'],gas:[i?'ArrowUp':'KeyW'],brake:[i?'ArrowDown':'KeyS'],boost:[i?'ShiftRight':'Space'],reset:[i?'Enter':'KeyY'],pause:['KeyP','Escape'],restart:['KeyR']});
const clone = v => JSON.parse(JSON.stringify(v));
const keyName = code => ({Space:'空格',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Escape:'Esc',ShiftRight:'右 Shift',Enter:'Enter'}[code] || code.replace(/^Key|^Digit/,''));
const bindingName = b => !b?'未绑定':b.type==='button'?`按钮 ${b.index}`:`轴 ${b.index}${b.dir<0?'−':'+'}`;
export class KeybindSettings {
  constructor(root) {
    this.open=false;this.player=0;this.row=0;this.preset=[0,0];this.capture=null;this.gate=null;this.identities=[null,null];this.message='';
    try {this.store=JSON.parse(localStorage.getItem(STORAGE))||{};} catch {this.store={};}
    if(!this.store||typeof this.store!=='object'||Array.isArray(this.store))this.store={};
    if(!Array.isArray(this.store.players))this.store.players=[{},{}];
    this.keyboard=[0,1].map(i=>({...defaults(i),...(this.store.players[i]?.keyboard||{})}));
    this.el=document.createElement('section');this.el.id='keybinds';this.el.hidden=true;this.el.setAttribute('aria-label','键位设置');root.append(this.el);
    this.el.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;this.player=Number(button.dataset.player??this.player);this.row=Number(button.dataset.row??this.row);this.activate();});
  }
  identity(pad){return pad.connected?`${pad.id}|${pad._gp.mapping||'raw'}`:'keyboard';}
  sync() {
    Pads.forEach((pad,i)=>{
      const id=this.identity(pad);if(this.identities[i]===id)return;
      this.identities[i]=id;this.preset[i]=0;pad.resetMapping();
      // Standard mapping wins on first detection; saved user choices always win afterwards.
      if(pad.connected&&pad._gp.mapping!=='standard'){
        const name=/xiaomi|\bmi\b/i.test(pad.id)?'xiaomi':/gamesir|盖世小鸡/i.test(pad.id)?'gamesir':null;
        if(name){pad.setMapping(PadPresets[name]());pad.manualMapping=false;pad.autoPreset=PRESETS.find(p=>p[0]===name)[1];this.preset[i]=PRESETS.findIndex(p=>p[0]===name);}
      }
      const saved=this.store.players[i]?.devices?.[id];
      if(saved){pad.setMapping(saved.mapping);this.preset[i]=Math.max(0,PRESETS.findIndex(p=>p[0]===saved.preset));}
      // Re-read this frame through the selected mapping, without generating new edges.
      pad._update(pad._gp);pad._prev={...pad._now};
    });
  }
  save() {
    Pads.forEach((pad,i)=>{
      const p=this.store.players[i] ||= {};p.keyboard=clone(this.keyboard[i]);p.devices ||= {};
      if(i===this.player&&pad.connected&&pad.manualMapping)p.devices[this.identity(pad)]={mapping:pad.getMapping(),preset:PRESETS[this.preset[i]][0]};
    });
    try {localStorage.setItem(STORAGE,JSON.stringify(this.store));this.message='已保存，刷新后自动加载';}
    catch {this.message='浏览器禁止保存；本次页面内仍然有效';}
  }
  rawSnapshot(){return Pads.map(p=>({id:p.id,buttons:p._gp?Array.from(p._gp.buttons,b=>b.pressed||b.value>.5):[],axes:p._gp?Array.from(p._gp.axes):[]}));}
  neutralSnapshot(){return this.rawSnapshot().map((s,i)=>({...s,axes:s.axes.map((v,j)=>j===9?v:(Pads[i]._axisRest[j]||0))}));}
  barrier(keys,neutral=null){this.gate={pads:neutral||this.neutralSnapshot(),keys:new Set(keys)};}
  released(snapshot,keys){
    return !keys.size && Pads.every((p,i)=>!p._gp || (Array.from(p._gp.buttons).every(b=>!b.pressed&&b.value<=.5)&&Array.from(p._gp.axes).every((v,j)=>{
      if(j===9&&p.getMapping().dpadHat)return v>1||Math.abs(v)<.08;
      const rest=snapshot[i]?.id===p.id?(snapshot[i].axes[j]||0):(p._axisRest[j]||0);
      return Math.abs(v-rest)<.25;
    })));
  }
  show(keys){this.open=true;this.row=0;this.capture=null;this.barrier(keys);this.render();}
  hide(keys){this.open=false;this.capture=null;this.el.hidden=true;this.barrier(keys);}
  keydown(e,keys){
    if(!this.open)return false;
    e.preventDefault();
    if(e.repeat)return true;
    if(this.capture){
      if(e.code==='Escape'){this.capture=null;this.barrier(keys);this.render();return true;}
      if(!this.capture.armed||this.gate)return true;
      const c=this.capture;
      if(c.action==='steer'){
        if(!c.right){c.right=e.code;this.message='再按向左转向键…';this.render();return true;}
        if(c.right===e.code)return true;
        this.keyboard[this.player].steer=[e.code,c.right];
      }else this.keyboard[this.player][c.action]=[e.code];
      this.capture=null;this.save();this.barrier(new Set([...keys,e.code]),c.initial);this.render();return true;
    }
    return false;
  }
  activate(keys=new Set()){
    if(this.row<7){const [action,,mapped]=ACTIONS[this.row];this.capture={action,mapped,armed:false,initial:this.neutralSnapshot(),device:this.identity(Pads[this.player])};this.message=action==='steer'?'向右推动转向轴，或先按键盘向右键、再按向左键':'请按下要绑定的键…';}
    else if(this.row===7){this.preset[this.player]=(this.preset[this.player]+1)%PRESETS.length;this.applyPreset();}
    else if(this.row===8){this.keyboard[this.player]=defaults(this.player);this.preset[this.player]=0;Pads[this.player].resetMapping();Pads[this.player].setMapping(PadPresets.xbox());this.save();}
    else this.hide(keys);
    this.barrier(keys);this.render();
  }
  applyPreset(){Pads[this.player].setMapping(PadPresets[PRESETS[this.preset[this.player]][0]]());this.save();}
  update(keys,pressed){
    this.sync();
    if(this.gate){if(this.released(this.gate.pads,keys)){this.gate=null;this.lastDir=null;pressed.clear();Pads.forEach(p=>p._prev={...p._now});}else {if(this.open)this.render();return true;}}
    if(!this.open)return false;
    if(this.capture){
      const c=this.capture,p=Pads[this.player],gp=p._gp;
      if(c.device!==this.identity(p)){this.capture=null;this.message='手柄连接已变化，已取消捕获';this.barrier(keys);this.render();return true;}
      if(!c.armed){c.armed=true;c.initial=this.neutralSnapshot();}
      if(gp){
        let binding=null;
        const button=Array.from(gp.buttons).findIndex(b=>b.pressed||b.value>.5);
        if(button>=0)binding={type:'button',index:button};
        if(!binding&&['steer','gas','brake'].includes(c.action)){
          const index=Array.from(gp.axes).findIndex((v,j)=>Math.abs(v)>.6&&Math.abs(v-(c.initial[this.player].axes[j]||0))>.6);
          if(index>=0){binding={type:'axis',index,dir:gp.axes[index]<0?-1:1};if(c.action!=='steer')binding.rest=c.initial[this.player].axes[index]||0;}
        }
        if(binding){const map=p.getMapping();if(c.mapped==='axisX')map.axisX=binding;else map.actions[c.mapped]=binding;p.setMapping(map);this.capture=null;this.save();this.barrier(keys,c.initial);}
      }
      this.render();return true;
    }
    const nav=direction=>Pads.some(p=>p.dir[direction]&&!this.lastDir?.[direction]);
    const dirs={up:Pads.some(p=>p.dir.up),down:Pads.some(p=>p.dir.down),left:Pads.some(p=>p.dir.left),right:Pads.some(p=>p.dir.right)};
    if(pressed.has('ArrowUp')||nav('up'))this.row=(this.row+9)%10;
    if(pressed.has('ArrowDown')||nav('down'))this.row=(this.row+1)%10;
    if(pressed.has('ArrowLeft')||nav('left'))this.player=0;
    if(pressed.has('ArrowRight')||nav('right'))this.player=1;
    this.lastDir=dirs;
    if(pressed.has('Escape')||Pads.some(p=>p.justPressed('b')))this.hide(keys);
    else if(pressed.has('Enter')||pressed.has('Space')||Pads.some(p=>p.justPressed('a')))this.activate(keys);
    this.render();return true;
  }
  action(i,name,keys){return this.keyboard[i][name].some(k=>keys.has(k));}
  steering(i,keys){const [left,right]=this.keyboard[i].steer;return Number(keys.has(right))-Number(keys.has(left));}
  render(){
    if(!this.open)return;this.el.hidden=false;
    const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const html=`<h1>键位设置</h1><p class="settings-help">← → 选择玩家 · ↑ ↓ 选择动作 · A / Enter 确认 · B / Esc 返回</p><div class="settings-columns">${Pads.map((p,i)=>{
      const map=p.getMapping();return `<div class="settings-player ${i===this.player?'active':''}"><h2>${i+1}P ${p.connected?'● 已连接':'○ 未连接，可先改键盘'}</h2><div class="device-name">${escape(p.id||'未检测到手柄，请按一下手柄键')}${p.autoPreset&&!p.manualMapping?`<br>已自动识别：${escape(p.autoPreset)}`:p.connected?`<br>${p._gp.mapping==='standard'?'浏览器标准映射':'原始映射'}${p.manualMapping?' · 用户设置优先':''}`:''}</div>${ACTIONS.map(([action,label,mapped],r)=>`<button data-player="${i}" data-row="${r}" class="${i===this.player&&r===this.row?'selected':''}"><b>${label}</b><span>${bindingName(mapped==='axisX'?map.axisX:map.actions[mapped])} / ${escape(this.keyboard[i][action].map(keyName).join(' / '))}</span></button>`).join('')}<button data-player="${i}" data-row="7" class="${i===this.player&&this.row===7?'selected':''}">预设：${PRESETS[this.preset[i]][1]}（确认切换）</button><button data-player="${i}" data-row="8" class="${i===this.player&&this.row===8?'selected':''}">恢复默认（Xbox + 键盘）</button><button data-player="${i}" data-row="9" class="${i===this.player&&this.row===9?'selected':''}">完成 / 返回</button></div>`;
    }).join('')}</div><p class="settings-message" role="status">${this.capture?`正在设置 ${this.player+1}P ${ACTIONS[this.row][1]}：${escape(this.message)} · Esc 取消`:escape(this.message||'选中动作后可按手柄按钮；转向、油门、刹车也可推动轴。设置自动保存。')}</p>`;
    if(this.el.innerHTML!==html)this.el.innerHTML=html;
    this.el.querySelector?.('button.selected')?.scrollIntoView?.({block:'nearest'});
  }
}
