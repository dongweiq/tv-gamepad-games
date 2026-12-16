/*
 * gamepad-input.js — 给网页游戏原生加手柄支持 (Gamepad API)，支持双手柄
 *
 * 用法：把本文件内容粘贴到游戏 <script> 最前面，或 <script src="gamepad-input.js"></script>
 * 然后在游戏主循环里每帧调用一次 Pad.update()（会同时更新两个手柄）：
 *
 *   function loop() {
 *     requestAnimationFrame(loop);
 *     Pad.update();                        // 必须每帧调用，手柄没有按键事件，只能轮询
 *     player.x += Pad.axis.x * speed;      // 1P = Pad（= Pads[0]），左摇杆 -1..1，带死区
 *     if (Pad.justPressed('a')) jump();
 *     player2.x += Pads[1].axis.x * speed; // 2P = Pads[1]（第二个手柄）
 *     if (Pads[1].justPressed('a')) jump2();
 *   }
 *
 * 按钮名（标准布局，Xbox / PS / 主流国产手柄通用）：
 *   a b x y  lb rb lt rt  select start  l3 r3  up down left right
 * lt/rt 是模拟扳机，Pad.value('rt') 可读 0..1 的力度（赛车油门/刹车）。
 * Pad.connected / Pads[1].connected 判断连接；Pad.rumble(0.5, 200) 震动（强度, 毫秒）。
 * dir = {left,right,up,down}，十字键和左摇杆合并触发。
 *
 * 注意：
 *   - 页面要在 HTTPS 或 localhost 下打开（file:// 在 Chrome 里一般也可以）
 *   - 浏览器出于隐私，打开页面后要先按一下手柄任意键，页面才“看见”手柄
 *   - 电视自带浏览器大多不支持 Gamepad API，加了代码也没用，还是得电脑接电视玩
 */
(function () {
  'use strict';

  var DEADZONE = 0.18; // 摇杆死区，漂移就调大到 0.25

  var BUTTONS = {
    a: 0, b: 1, x: 2, y: 3,
    lb: 4, rb: 5, lt: 6, rt: 7,
    select: 8, start: 9, l3: 10, r3: 11,
    up: 12, down: 13, left: 14, right: 15
  };

  function applyDeadzone(x, y) {
    var mag = Math.hypot(x, y);
    if (mag < DEADZONE) return { x: 0, y: 0 };
    var scale = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE)) / mag;
    return { x: x * scale, y: y * scale };
  }

  function makePad() {
    return {
      connected: false,
      id: '',
      axis: { x: 0, y: 0 },
      axisR: { x: 0, y: 0 },
      dir: { left: false, right: false, up: false, down: false },
      _gp: null, _now: {}, _prev: {},
      held: function (name) { return !!this._now[name]; },
      justPressed: function (name) { return !!this._now[name] && !this._prev[name]; },
      justReleased: function (name) { return !this._now[name] && !!this._prev[name]; },
      value: function (name) {
        if (!this._gp || !(name in BUTTONS)) return 0;
        var btn = this._gp.buttons[BUTTONS[name]];
        return btn ? btn.value : 0;
      },
      rumble: function (strength, ms) {
        if (this._gp && this._gp.vibrationActuator) {
          this._gp.vibrationActuator.playEffect('dual-rumble', {
            duration: ms || 200,
            strongMagnitude: strength || 0.5,
            weakMagnitude: strength || 0.5
          }).catch(function () {});
        }
      },
      _update: function (gp) {
        this._gp = gp || null;
        this.connected = !!gp;
        this.id = gp ? gp.id : '';
        this._prev = this._now; this._now = {};
        if (!gp) {
          this.axis = { x: 0, y: 0 }; this.axisR = { x: 0, y: 0 };
          this.dir = { left: false, right: false, up: false, down: false };
          return;
        }
        for (var name in BUTTONS) {
          var btn = gp.buttons[BUTTONS[name]];
          this._now[name] = !!(btn && (btn.pressed || btn.value > 0.5));
        }
        this.axis = applyDeadzone(gp.axes[0] || 0, gp.axes[1] || 0);
        this.axisR = applyDeadzone(gp.axes[2] || 0, gp.axes[3] || 0);
        this.dir = {
          left: this._now.left || this.axis.x < -0.5,
          right: this._now.right || this.axis.x > 0.5,
          up: this._now.up || this.axis.y < -0.5,
          down: this._now.down || this.axis.y > 0.5
        };
      }
    };
  }

  var pads = [makePad(), makePad()];

  function updateAll() {
    var list = navigator.getGamepads ? navigator.getGamepads() : [];
    var connected = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].connected) connected.push(list[i]);
    }
    pads[0]._update(connected[0] || null);
    pads[1]._update(connected[1] || null);
  }

  window.addEventListener('gamepadconnected', function (e) {
    console.log('[Pad] 已连接:', e.gamepad.id, 'mapping =', e.gamepad.mapping || '(非标准，键位可能不同)');
  });

  window.Pads = pads;
  window.Pad = pads[0];
  window.Pad.update = updateAll; // 每帧调一次，两个手柄一起更新
})();
