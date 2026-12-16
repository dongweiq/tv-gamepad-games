# 电视手柄游戏 · TV Gamepad Games

在电视上用蓝牙手柄玩的网页游戏合集。电脑连电视（HDMI），手柄连电脑，浏览器全屏打开即可。
电视自带浏览器大多不支持 Gamepad API，所以游戏跑在电脑的 Chrome/Edge 里，电视只当显示器。

## 游戏

- **北京 CBD 双人赛车** `games/beijing-cbd-racing/` — 左右分屏双人，真实 OpenStreetMap 建筑/街道数据，
  赛道沿建国路 → 东四环辅路 → 朝阳路 → 东三环，中国尊、央视大楼、国贸三期等地标在路边，跑 3 圈。
- **吃星星（测试游戏）** `index.html` — 验证手柄链路的小游戏。

在线玩（GitHub Pages）：https://dongweiq.github.io/tv-gamepad-games/games/beijing-cbd-racing/

## 操作

| | 1P | 2P |
|---|---|---|
| 手柄 | 手柄1 左摇杆转向、RT 油门、LT 刹车、A 氮气、Y 复位 | 手柄2 同上 |
| 键盘 | WASD + 空格氮气 | 方向键 + 右 Shift 氮气 |

Start/P 暂停，长按 B/R 重开。只有一个手柄时 2P 自动用键盘。

## 本地运行

```bash
python3 -m http.server 8765
# 打开 http://localhost:8765/games/beijing-cbd-racing/
```

打开页面后先按一下手柄任意键，浏览器才会把手柄交给页面（Gamepad API 的隐私机制）。
页面需在 HTTPS 或 localhost 下打开。

## 开发

在服务器 phoenix-us 的 `~/games/tv-gamepad-game` 用 Codex 开发，规矩见 `AGENTS.md`
（手柄优先、保留键盘、16:9 电视友好、零构建、不依赖外网 CDN）。
`gamepad-input.js` 是双手柄输入模块，新游戏直接引用。

## 数据与许可

地图数据 © OpenStreetMap contributors，ODbL 许可。Three.js 为 MIT 许可（`games/beijing-cbd-racing/lib/`）。
