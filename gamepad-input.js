/*
 * Shared, zero-build Gamepad API input. Call Pad.update() once per frame.
 * Pad === Pads[0]; Pads[1] is the second connected controller.
 * Existing axis/axisR/dir/held/justPressed/value/rumble API is unchanged.
 * Optional mapping format (JSON serializable):
 * {actions:{rt:{type:'axis',index:6,dir:1},a:{type:'button',index:0}},
 *  axisX:{type:'axis',index:0,dir:1}}
 * Axis actions read 0..1; axisX/Y/RX/RY read signed -1..1 with a deadzone.
 * An axis action may specify rest:-1 for a trigger resting at -1.
 */
(function () {
  'use strict';
  var DEADZONE = .18;
  var BUTTONS = {a:0,b:1,x:2,y:3,lb:4,rb:5,lt:6,rt:7,select:8,start:9,l3:10,r3:11,up:12,down:13,left:14,right:15};
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function button(index) { return {type:'button',index:index}; }
  function axis(index, dir) { return {type:'axis',index:index,dir:dir || 1}; }
  function standardMap() {
    var actions = {};
    Object.keys(BUTTONS).forEach(function(k) { actions[k] = button(BUTTONS[k]); });
    return {actions:actions,axisX:axis(0),axisY:axis(1),axisRX:axis(2),axisRY:axis(3)};
  }
  function preset(name) {
    var m = standardMap();
    if (name === 'xiaomi' || name === 'gamesir') {
      Object.assign(m.actions, {a:button(0),b:button(1),x:button(3),y:button(4),lb:button(6),rb:button(7),select:button(10),start:button(11),l3:button(13),r3:button(14)});
      m.actions.lt = axis(name === 'xiaomi' ? 7 : 4);
      m.actions.rt = axis(name === 'xiaomi' ? 6 : 3);
      // Raw SDL hats may appear on axis 9, or as buttons 12–15.
      m.dpadHat = true;
      if (name === 'xiaomi') { m.axisRX=axis(2); m.axisRY=axis(5); }
    }
    if (name === 'switch') Object.assign(m.actions,{a:button(1),b:button(0),x:button(3),y:button(2)});
    // Raw PlayStation face buttons: square, cross, circle, triangle.
    if (name === 'playstation') Object.assign(m.actions,{a:button(1),b:button(2),x:button(0),y:button(3)});
    return m;
  }
  function deadzone(x,y) {
    var mag=Math.hypot(x,y);
    if(mag<DEADZONE)return {x:0,y:0};
    var scale=Math.min(1,(mag-DEADZONE)/(1-DEADZONE))/mag;
    return {x:x*scale,y:y*scale};
  }
  function readAxis(gp,spec) {
    if(spec.type==='button') {var b=gp.buttons[spec.index];return b&&(b.pressed||b.value>.5)?1:0;}
    return (gp.axes[spec.index]||0)*(spec.dir||1);
  }
  function makePad() {
    return {
      connected:false,id:'',mappingName:'standard',autoPreset:'',manualMapping:false,
      axis:{x:0,y:0},axisR:{x:0,y:0},dir:{left:false,right:false,up:false,down:false},
      _gp:null,_now:{},_prev:{},_map:standardMap(),_axisRest:{},_deviceKey:'',
      held:function(n) {return !!this._now[n];},
      justPressed:function(n) {return !!this._now[n]&&!this._prev[n];},
      justReleased:function(n) {return !this._now[n]&&!!this._prev[n];},
      getMapping:function() {return clone(this._map);},
      setMapping:function(m) {
        m=m||{};
        this._map=Object.assign(standardMap(),clone(m),{actions:Object.assign(standardMap().actions,clone(m.actions||{}))});
        this.manualMapping=true;
      },
      resetMapping:function() {
        this._map=standardMap();this.manualMapping=false;this.mappingName='standard';this.autoPreset='';
      },
      value:function(n) {
        var spec=this._map.actions[n];
        if(!this._gp||!spec)return 0;
        if(spec.type==='axis') {
          var dir=spec.dir||1, v=(this._gp.axes[spec.index]||0)*dir;
          var rest=spec.rest!==undefined?spec.rest*dir:Math.min(0,(this._axisRest[spec.index]||0)*dir);
          return Math.max(0,Math.min(1,(v-rest)/(1-rest)));
        }
        var b=this._gp.buttons[spec.index];return b?b.value||0:0;
      },
      rumble:function(strength,ms) {
        if(this._gp&&this._gp.vibrationActuator) {
          this._gp.vibrationActuator.playEffect('dual-rumble',{
            duration:ms||200,strongMagnitude:strength||.5,weakMagnitude:strength||.5
          }).catch(function(){});
        }
      },
      _update:function(gp) {
        this._gp=gp||null;this.connected=!!gp;this.id=gp?gp.id:'';
        this._prev=this._now;this._now={};
        if(!gp) {
          this.axis={x:0,y:0};this.axisR={x:0,y:0};
          this.dir={left:false,right:false,up:false,down:false};return;
        }
        var self=this;
        Object.keys(this._map.actions).forEach(function(n) {
          var spec=self._map.actions[n],b=gp.buttons[spec.index];
          self._now[n]=spec.type==='axis'?self.value(n)>.5:!!(b&&(b.pressed||b.value>.5));
        });
        if(this._map.dpadHat&&gp.axes.length>9) {
          var h=gp.axes[9],step=Math.round((h+1)*3.5);
          if(h>=-1&&h<=1&&Math.abs(h-(-1+step/3.5))<.08) {
            this._now.up=this._now.up||[0,1,7].includes(step);
            this._now.right=this._now.right||[1,2,3].includes(step);
            this._now.down=this._now.down||[3,4,5].includes(step);
            this._now.left=this._now.left||[5,6,7].includes(step);
          }
        }
        this.axis=deadzone(readAxis(gp,this._map.axisX),readAxis(gp,this._map.axisY));
        this.axisR=deadzone(readAxis(gp,this._map.axisRX),readAxis(gp,this._map.axisRY));
        this.dir={left:this._now.left||this.axis.x<-.5,right:this._now.right||this.axis.x>.5,up:this._now.up||this.axis.y<-.5,down:this._now.down||this.axis.y>.5};
      }
    };
  }
  var pads=[makePad(),makePad()];
  function updateAll() {
    var list=navigator.getGamepads?navigator.getGamepads():[],connected=[];
    for(var i=0;i<list.length;i++)if(list[i]&&list[i].connected)connected.push(list[i]);
    pads.forEach(function(p,i) {
      var gp=connected[i]||null,key=gp?gp.id+'|'+gp.mapping:'';
      if(key!==p._deviceKey) {
        p._deviceKey=key;p.resetMapping();p._axisRest={};
        if(gp)Array.from(gp.axes).forEach(function(v,j){p._axisRest[j]=v<-.6?-1:0;});
        if(gp&&gp.mapping==='') {
          var name=/xiaomi|\bmi\b/i.test(gp.id)?'xiaomi':/gamesir|盖世小鸡/i.test(gp.id)?'gamesir':null;
          if(name){p._map=preset(name);p.mappingName=name;p.autoPreset=name==='xiaomi'?'小米蓝牙手柄':'盖世小鸡（蓝牙/DInput）';}
        }
      }
      p._update(gp);
    });
  }
  window.Pads=pads;window.Pad=pads[0];window.Pad.update=updateAll;
  window.PadPresets={xbox:standardMap,standard:standardMap,generic:standardMap};
  ['xiaomi','gamesir','playstation','switch'].forEach(function(n){window.PadPresets[n]=function(){return preset(n);};});
})();
