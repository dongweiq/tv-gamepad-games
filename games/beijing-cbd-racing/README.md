# 北京 CBD 双人赛车 · v2 日落大奖赛

本地、零构建的双人 3D 街机赛车。电脑 Chrome / Edge 全屏后通过 HDMI 接电视；所有纹理用 Canvas 程序生成，Three.js、地图数据与输入模块均来自本地，不访问 CDN，也没有下载素材。

## 启动

在项目根目录执行：

```bash
python3 -m http.server 8765
```

浏览器打开 `http://localhost:8765/games/beijing-cbd-racing/`。ES module 请通过静态服务器加载。按一下手柄任意按钮，让浏览器识别设备，再按 A / Start / 空格开始。

## 操作（保持 v1）

| 功能 | 手柄 1 / 手柄 2 | 1P 键盘 | 2P 键盘 |
| --- | --- | --- | --- |
| 转向 | 左摇杆 / 十字键 | A / D | ← / → |
| 油门 | RT | W | ↑ |
| 刹车 / 倒车 | LT | S | ↓ |
| 氮气（按住，自动回充） | A | 空格 | 右 Shift |
| 复位到上一检查点并摆正 | Y | Y | Enter |
| 开始 / 完赛后再赛 | A / Start | 空格 | 空格 |
| 暂停 / 继续 | Start | P / Esc | P / Esc |
| 整局重开 | 按住 B 0.7 秒 | 按住 R 0.7 秒 | 按住 R 0.7 秒 |

两个玩家都能同时使用手柄与键盘；没有第二手柄时 2P 使用方向键。切出窗口会自动暂停。主循环仍每帧先调用一次 `Pad.update()`，再读取双方输入。

## v2 改动与逐项自检（2026-12-16）

以下“实现”表示代码与替身检查结果，**不代表已经通过浏览器画面验收**。

| 规格项 | 实现 / 检查 |
| --- | --- |
| 1. 渲染管线 | ACES、曝光 1.1、sRGB 输出；暖灰蓝远雾；像素比上限仍为 1.5，显式关闭阴影贴图 |
| 2. 天空与光照 | Shader 天穹、蓝顶橙粉地平线、西侧太阳光晕、三层缓慢漂移的 Canvas 云带、远山轮廓；低角度暖橙主光与蓝紫半球光；程序反射环境供车漆和玻璃使用；120 秒视觉时间替身检查确认太阳颜色、位置、强度不变 |
| 3. 普通建筑 | 四类 Canvas 立面与对应的“只亮窗” emissiveMap；世界尺度 UV，每 48 米纹理包含 16 层，即约 3 米一层；按高度和坐标哈希分配材质及色调；按四类材质各合并一个 Mesh，楼顶另合批，增加女儿墙亮边和闪烁红色航空灯 |
| 4. 地面与道路 | 城市地表微噪点与街区纹理、沥青纹理、普通道路人行道浅边、主干道虚线；赛道白边、红白路缘、中央虚线、棋盘线及「北京 CBD 大奖赛」龙门架；双侧实例化灯杆配 sprite 光晕与假光斑；赛道及主干道实例化树干和三层树冠；弯道外侧四块中文发光广告牌，无真实品牌 logo |
| 5. 地标 | 中国尊收分塔身、竖肋立面与顶部光环；央视幕墙及斜撑网格；国贸尖顶与竖条；银泰石材窗格与玻璃；世贸天阶天幕下灯光串；圆角深色标签、白字及圆点，sprite 朝向各自相机，220–750 米淡出 |
| 6. 车辆 | 红/蓝多段收分金属车漆、黑色玻璃、尾翼与轮拱；圆柱轮胎、程序轮毂纹理、轮胎滚动及前轮偏转；前灯光晕与地面光锥、刹车尾灯增强、蓝色氮气火焰与尾迹、车底假阴影 |
| 7. 速度与镜头 | 62→72 平滑 FOV、氮气轻微震动与 Canvas 屏幕边缘速度线、延迟跟随与转向预判；只修改渲染表现 |
| 8. HUD | 四角半透明圆角小面板、速度大数字及弧表、实时 1/2 名次、圈数、渐变氮气条、蓝底白字街牌；操作说明只在开始前显示；中央底部地图缩小并半透明，带描边、地标点和双车方向；倒计时缩放动画、GO、个人完赛名次横幅 |
| 9. 声音（可选） | 本轮未实现；没有新增音频或 M 键静音功能 |
| 玩法与保护范围 | 输入、比赛主循环、加减速、碰撞、检查点、圈数、复位及重开函数与修改前逐一比对一致；未编辑 `cbd-data.js`、`lib/`、根目录 `gamepad-input.js` |

## 可重复的检查

在项目根目录执行：

```bash
cp games/beijing-cbd-racing/game.js /tmp/beijing-cbd-game-check.mjs
cp games/beijing-cbd-racing/visuals.js /tmp/beijing-cbd-visuals-check.mjs
node --check /tmp/beijing-cbd-game-check.mjs
node --check /tmp/beijing-cbd-visuals-check.mjs
node --check games/beijing-cbd-racing/tests/visual-regression.mjs
node games/beijing-cbd-racing/tests/visual-regression.mjs
```

回归脚本使用真实的本地 Three.js 几何运算，以 Canvas / DOM / renderer 替身运行，不需要额外依赖；临时 ES module 写入系统临时目录，退出自动清理。它检查：

- 初始化、全部几何位置/法线/UV 和实例矩阵为有限值；四类立面各只有一个普通楼体合批 Mesh，均带 Canvas 颜色和发光贴图。
- ACES / 曝光 / sRGB / 关闭阴影贴图、FOV 随速度增加、太阳参数不随视觉时间改变。
- 开始、暂停/恢复、第二手柄长按 B 重开、2P 键盘与右 Shift 氮气。
- 顺序正向通过 27 个门恰好完成三圈，逆向不计数，双人完赛名次为 1/2。
- 加速、氮气消耗/回充、离赛道限速、复位、建筑碰撞与双车分离；1601 个赛道中心线样本无建筑碰撞阻塞；窗口缩放流程。

上述检查本轮均通过。**替身不编译 WebGL shader，不验证 Canvas 真实绘制、画面遮挡、视觉质量或 GPU 性能。**

本轮尝试 `python3 -m http.server 8765 --bind 127.0.0.1`，沙箱在创建套接字时返回 `PermissionError: [Errno 1] Operation not permitted`。因此四文件 HTTP 200 验收未完成。本机启动服务器后可补跑：

```bash
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/index.html
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/game.js
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/cbd-data.js
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/lib/three.module.min.js
# v2 新模块也应返回 200：
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/visuals.js
```

## 浏览器验收与已知不足

**本轮没有在浏览器中看过画面，也没有实测真实手柄、震动和分屏 60fps。** 当前环境没有可用的 Chrome/Chromium 可执行文件；无法把 Node 替身结果当成实机验收。需在本机 Chrome / Edge 完成：

1. 全屏查看两个分屏、四角 HUD、缩小地图、蓝色街牌和中文招牌；观察太阳方向、云层、窗格层高、路缘、车漆、假阴影与标签淡出是否自然；持续运行两分钟确认没有昼夜明暗切换。
2. 同时用 WASD / 方向键驾驶；测试氮气 FOV、火焰和速度线、车轮转动及前轮偏转、刹车尾灯、两个追逐镜头。连接一只、两只手柄测试所有操作与连接状态。
3. Start/P/Esc 暂停恢复，长按 B/R 重开，Y/Enter 复位；按顺序跑满三圈，确认名次与完赛再赛。
4. 调整窗口和电视全屏检查安全边距、远距离可读性；在 DevTools 查看 shader/资源错误，并测分屏帧率和透明光晕的开销。

地标仍是低多边形轮廓示意；广告、路灯、树木、护栏只作视觉装饰，不新增碰撞。沿用 v1 的建筑走廊清空与 AABB 碰撞近似。没有真实光源投射、阴影贴图或后期 bloom；透明光晕和假光斑用于控制成本，但 60fps 仍需实机验证。声音加分项未做。

## 文件清单

- 修改 `game.js`：场景视觉装配、车辆、HUD、追逐镜头；比赛及输入逻辑保持原样。
- 新增 `visuals.js`：程序纹理、渲染管线、天空/云/山、材质、标签、光晕、树木与装饰辅助函数。
- 修改 `index.html`：开始前操作提示的排版与面板样式。
- 新增 `tests/visual-regression.mjs`：可重复的替身回归。
- 修改 `README.md`：逐项自检、复跑命令、浏览器步骤与限制。

地图数据署名：© OpenStreetMap contributors (ODbL)。
