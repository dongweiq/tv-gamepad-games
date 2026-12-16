# 项目说明（给 Codex / AI 编程助手）

这是一个在电视上用手柄玩的网页游戏项目。运行环境：电脑 Chrome/Edge 全屏 + HDMI 接电视，
手柄用蓝牙连电脑（电视自带浏览器不支持 Gamepad API，不要为它做兼容）。

## 硬性要求

1. **手柄支持是一等公民**：所有新游戏/新功能必须能用手柄完整操作（菜单选择、开始、暂停、重开），
   不能出现"必须用鼠标点一下"的环节。统一用根目录的 `gamepad-input.js` 提供的 `Pad` 对象：
   - 主循环每帧先 `Pad.update()`
   - 移动用 `Pad.axis`（左摇杆模拟量，已带死区），十字键用 `Pad.dir`
   - `Pad.justPressed('a'|'b'|'x'|'y'|'start'|...)` 判断刚按下，`Pad.held(...)` 判断按住
   - 适当用 `Pad.rumble(强度, 毫秒)` 给反馈
2. **键盘操作保留**：WASD/方向键移动，空格 = A，P/Esc = 暂停，R = 重开。手柄和键盘输入合并处理。
3. **电视友好**：16:9 画布（基准 1280×720，等比缩放铺满），字号偏大（正文 ≥20px），
   重要 UI 离边缘留安全边距，画面角落常驻显示手柄连接状态。
4. **零构建**：原生 HTML/CSS/JS，不引入打包工具和框架；一个游戏一个目录，
   入口 `index.html`，双击或用任意静态服务器就能跑。不依赖外网 CDN（离线也能玩）。
5. 改完代码后用 `node --check` 检查 JS 语法，并说明如何在浏览器里验证。

## 目录

- `index.html` — 当前测试游戏《吃星星》，验证手柄链路用
- `gamepad-input.js` — 手柄输入模块（不要改它的对外 API：Pad.update/axis/dir/held/justPressed/rumble）
- 新游戏建子目录，如 `games/<名字>/index.html`，引用 `../../gamepad-input.js`

## 本地运行

```bash
python3 -m http.server 8765   # 然后浏览器打开 http://localhost:8765
```

注意：Gamepad API 需要 HTTPS 或 localhost；打开页面后先按一下手柄任意键，浏览器才会把手柄交给页面。
