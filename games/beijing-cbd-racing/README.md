# 北京 CBD 双人赛车

本地、零构建的双人 3D 街机赛车。电脑 Chrome / Edge 全屏后通过 HDMI 接电视；素材、Three.js 和手柄模块均来自项目内，不访问 CDN。

## 启动

在项目根目录执行：

```bash
python3 -m http.server 8765
```

浏览器打开 `http://localhost:8765/games/beijing-cbd-racing/`。ES module 请通过静态服务器加载；不要直接使用 `file://`。按一下手柄任意按钮，让浏览器识别设备，再按 A / Start / 空格开始。

## 操作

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

两个玩家都能同时使用手柄与键盘；没有第二手柄时 2P 直接使用方向键。切出窗口会自动暂停，返回后按 Start / P / Esc 继续。

## 实现

- 1280×720 的电视布局，等比缩放和左右独立 viewport / 追尾相机；常驻显示两套输入的连接状态。
- 黄昏渐变天空、雾、深色地面；521 条道路合并成一个对称宽度 ribbon 几何体。
- 按真实轮廓与高度三角化楼体，全部普通楼体合并为一个 Mesh，按高度使用顶点颜色；窗灯为一个 Points 对象。
- 五个指定位置的简化地标及 Canvas 精灵标签：中国尊的收分塔身、央视双斜塔与顶部连接、国贸三期尖顶、银泰三塔、世贸天阶长天幕。
- Catmull-Rom 闭环赛道宽 22 米，含双侧边线、护栏、实例化路灯和国贸桥棋盘起跑线。9 个检查点对应原始控制点，按每个分屏玩家独立高亮目标门，HUD 有方向箭头、当前真实街名、速度、圈数、检查点进度和氮气条。
- 中央 2D 小地图显示赛道、两辆车的实际位置、目标门与地标点。
- 3-2-1 倒计时、3 圈、按完成先后分配名次、个人完赛横幅与整局结束界面。只接受顺序、正向且经过门宽内的过门，倒车与跳过检查点不能计圈。
- 街机纵向加减速、速度相关转向、倒车、氮气消耗与回充、离赛道明显降速；建筑 AABB 空间网格碰撞、弹开、减速、震动；两车碰撞互相推开。物理使用至多 1/120 秒子步长以减少高速穿透。
- pixelRatio 上限 1.5，关闭默认阴影，普通楼体、道路、赛道路面与护栏各自合批；路灯使用 InstancedMesh。

## 验收记录（2026-12-16）

| 检查项 | 结果 |
| --- | --- |
| `game.js` 复制为 `.mjs` 后 `node --check` | 通过 |
| HTML 脚本与 Three.js import 路径 | 通过：所有引用均指向存在的本地文件 |
| 数据字段 | 通过：使用原始 `buildings[].p/h`、`roads[].p/w`、`track`、`trackNames`、`landmarks[].n/p/h` 和 `attribution`；共 1439 栋建筑数据、521 条道路数据、9 个控制点、5 个地标 |
| 几何生成 | Node 加载本地 Three.js，通过 DOM / renderer 替身执行初始化；所有几何位置、颜色、法线均为有限值 |
| 比赛逻辑 | Node 逻辑检查通过：开始、暂停恢复、手柄 2 长按 B 重开、2P 键盘输入、27 次有序过门完成 3 圈、逆向不计数、两人完赛名次 |
| 物理逻辑 | Node 逻辑检查通过：加速、氮气消耗与回充、偏离赛道限速、复位、建筑碰撞、双车分离；1601 个中心线采样点均无建筑碰撞阻塞 |
| 窗口缩放 | renderer 替身下缩放逻辑执行通过；实际 viewport 画面未验证 |
| Python 服务与 4 项 HTTP 200 | **未完成**：已尝试默认绑定及 `127.0.0.1`，当前沙箱禁止绑定监听端口，均返回 `PermissionError: [Errno 1] Operation not permitted`，不能取得 HTTP 状态码 |
| 浏览器画面、真实手柄、震动、60fps | **未实测**；Node 替身检查不构成 WebGL 渲染验证 |

语法检查与 HTTP 检查可在本机重跑：

```bash
cp games/beijing-cbd-racing/game.js /tmp/beijing-cbd-racing-check.mjs
node --check /tmp/beijing-cbd-racing-check.mjs
# 另一个终端启动上述 python 服务后：
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/index.html
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/game.js
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/cbd-data.js
curl -o /dev/null -s -w '%{http_code}\n' http://localhost:8765/games/beijing-cbd-racing/lib/three.module.min.js
```

浏览器验证步骤：确认两侧 HUD、地标标签与署名正常；分别用 WASD / 方向键起步并观察独立相机；连接一个、两个手柄查看状态和输入；测试 Start/P/Esc 暂停恢复、长按 B/R 重开、氮气与 Y/Enter 复位；撞离赛道楼体、撞另一辆车并检查减速与震动；按顺序经过 9 个门跑满 3 圈，确认各自名次与最终重开；调整窗口大小并在电视全屏下检查可读性和帧率。

## 已知限制

- 给定平滑赛道会穿过部分真实 OSM 建筑轮廓。为保证 22 米赛道可通行，渲染时省略与赛道走廊 AABB 相交的普通楼体，并替换地标附近的普通楼体；因此画面并非全部 1439 栋楼的完整重现。原始 `cbd-data.js` 与 `lib/` 均未修改。
- 地标是轮廓示意，比例有所调整；楼体碰撞是 AABB 近似，凹形轮廓附近可能提前碰撞。护栏仅作视觉边界，驶出道路时按中心线距离减速。
- 车灯使用透明光束造型，不使用昂贵的实时聚光灯或阴影。没有进行浏览器 WebGL 画面、真实手柄震动和目标 60fps 的实测。
- HTTP 验收受沙箱限制，需在本机补跑上述四项检查。三份新增文件为 `index.html`、`game.js`、`README.md`，没有下载素材。

地图数据署名：© OpenStreetMap contributors (ODbL)。
