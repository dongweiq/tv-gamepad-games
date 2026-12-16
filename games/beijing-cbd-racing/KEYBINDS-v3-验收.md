# v3 键位设置验收（2026-12-16）

实现基于现有 v2 视觉；没有编辑 visuals.js、cbd-data.js 或 lib/。加减速、氮气、碰撞、检查点、圈数和排名计算保留。未联网下载。

## 使用

开始页用 ↑↓ / 手柄十字键或左摇杆选择「键位设置」，A / Enter 确认；也可直接按手柄 Y / 键盘 K。设置页左右切换玩家，上下选择动作，A / Enter 捕获，Esc 取消捕获，B / Esc 返回。转向轴请向右推动；键盘转向先按向右键，再按向左键。预设行每次确认切换并应用下一项。恢复默认恢复当前玩家的 Xbox 映射及键盘。

提供 Xbox、小米、盖世小鸡 DInput、PlayStation、Switch Pro 和通用预设。浏览器 mapping=standard 时首次连接使用标准布局；仅 raw 小米 / GameSir 自动选预设。保存的用户选择优先。小米 LT 的 b8 固件、其他 GameSir 轴号变体，可用逐项捕获覆盖。原始十字键支持按钮 12–15 与常见 axis 9 hat 编码。设置按玩家位 + 完整手柄 id + mapping 保存，不使用 USB index。相同 id 的两只设备按 1P/2P 区分；浏览器不提供物理设备唯一序列号。

## 修改文件

- 根目录 gamepad-input.js：兼容原 API，增加 getMapping/setMapping/resetMapping、轴/按钮映射、预设、自动识别与 hat。
- game.js：设置入口、映射后键盘与手柄输入、菜单屏障；原赛车算法和 v2 绘制保留。
- index.html：设置页样式、开始页提示。
- 新增 keybinds.js：两栏 UI、捕获、防抖、设备识别与 localStorage。
- 新增 tests/keybinds.test.mjs：假手柄及存储验收。
- tests/visual-regression.mjs：接入设置模块、真实共享输入模块，并补改键后比赛动作回归。
- 本验收文档。

## 已执行

```bash
node --check gamepad-input.js
node --check games/beijing-cbd-racing/game.js
node --check games/beijing-cbd-racing/keybinds.js
node --check games/beijing-cbd-racing/visuals.js
node --check games/beijing-cbd-racing/tests/keybinds.test.mjs
node --check games/beijing-cbd-racing/tests/visual-regression.mjs
node games/beijing-cbd-racing/tests/keybinds.test.mjs
node games/beijing-cbd-racing/tests/visual-regression.mjs
```

以上通过。假手柄覆盖 held/justPressed/value、方向轴、恢复标准、JSON/localStorage 往返、同 id 换端口、手动优先、标准映射优先、小米/盖世小鸡自动识别、双玩家隔离、六种预设、按钮/轴捕获、进入捕获防抖、绑定后松开屏障、键盘双向转向和 Esc 取消。回归覆盖三圈顺序检查点/逆向不计、名次、碰撞、氮气、复位、开始/暂停/重开、改键后比赛输入，以及 v2 材质、几何、色调映射、FOV、固定日落。

**没有完成浏览器实测，没有实测小米/盖世小鸡真机。** 尝试启动本地 HTTP 服务被沙箱拒绝（socket PermissionError）；使用已有本地 Playwright/Chromium 启动也因 sandbox_host_linux.cc:41 Operation not permitted 退出。没有下载浏览器。Node DOM/renderer 替身无法验证真实页面排版、WebGL、电视可读性、帧率和震动。

## 本机浏览器补验

1. 根目录运行 `python3 -m http.server 8765`，Chrome/Edge 打开 `http://localhost:8765/games/beijing-cbd-racing/`，全屏，按一下手柄任意键。
2. 小米与盖世小鸡分别在蓝牙/DInput、标准映射模式连接：检查完整名称、连接状态及自动识别提示；标准映射必须显示标准布局。用两只手柄分别驾驶并改键。
3. 用纯手柄完成打开设置、选玩家、选预设、捕获、恢复默认、返回、开始、暂停、复位与长按重开；键盘重复相同步骤。轴转向向右捕获后测试左右，测试扳机静止不加油及全行程。
4. 捕获确认键先保持按住，确认没有误绑定；绑定后继续按住，确认不会跳菜单或喷氮气，松开后再开始比赛。Esc 取消不能落入比赛暂停。
5. 刷新、关闭重开、换端口，检查两位玩家设置仍各自保留；拔插手柄检查名称和存储切换。长 id 与全屏电视检查两栏、提示、安全边距和所有按钮可见/可滚动。
6. 确认 v2 日落、建筑、车辆、分屏与 HUD 表现，跑三圈确认玩法不变。
