# Saltline 局域网 PvP 联机设计

- 日期：2026-12-11
- 状态：已确认，待实现
- 范围：在保留现有单机 PvE 任务的前提下，新增局域网自由混战（FFA）模式

## 1. 目标

让同一局域网内的 2-8 名玩家通过浏览器加入同一房间，在现有港口关卡中进行自由混战：

- 单机 PvE 任务保持原样，标题菜单新增 **MULTIPLAYER** 入口。
- 房主运行 `npm run lan`，终端打印局域网地址；其他玩家用浏览器打开该地址即可自动连接，无需手动填写服务器。
- 服务端权威管理生命、击杀、死亡、复活、比分和比赛计时。
- 客户端保留现有移动、碰撞、武器、镜头手感。
- 定时随机出现服务端权威的骚扰无人机：会攻击玩家、可被击落，但不参与计分。
- 不引入互联网联机、账号、房间列表或强反作弊。

## 2. 非目标（YAGNI）

- 互联网联机、NAT 穿透、多房间、房间列表、观战。
- 团队模式（TDM）、机器人补位、聊天、回放、持久战绩。
- 完整服务端物理模拟。
- 在 GitHub Pages 上运行联机（Pages 仍是纯单机静态站）。

## 3. 用户流程

1. 房主在项目目录执行 `npm run lan`。构建完成后服务端启动，终端打印类似：

   ```
   Saltline LAN server
   Local:   http://127.0.0.1:8787/
   Network: http://192.168.1.23:8787/
   ```

2. 其他玩家在同一 Wi-Fi 下用浏览器打开 Network 地址。
3. 点击标题页 **MULTIPLAYER**，输入昵称，点击 Join；自动连接同主机的 WebSocket。
4. 大厅显示所有玩家；第一个进入的玩家是房主，可点击 **Start match**（≥1 人即可开始，便于单人测试无人机）。
5. 对战中显示倒计时、个人分数、Ping、击杀流；按住 Tab 查看记分板；死亡后 3 秒复活。
6. 达到 10 分钟或有人先到 25 杀时比赛结束，显示结算表；房主可 Rematch 开始新一局。
7. 退出联机（Leave / 返回标题）执行整页重载，恢复单机模式。

## 4. 架构总览

```
浏览器（每个玩家）
┌──────────────────────────────────────────────────────┐
│ 现有系统：render / level / physics / input / audio    │
│           weapon / hud / fx                          │
│                                                      │
│ 联机层：                                              │
│  net/client.js        WebSocket、心跳、重连           │
│  multiplayer/mp-flow.js   联机状态机（接管 game）      │
│  multiplayer/remote-player.js  远程玩家外观与插值      │
│  multiplayer/drone-view.js     无人机渲染             │
│  multiplayer/mp-combat.js      开火适配（同接口）      │
│  multiplayer/mp-ui.js          大厅/记分板/结算        │
└──────────────────┬───────────────────────────────────┘
                   │ WebSocket JSON（同主机 :8787/ws）
┌──────────────────▼───────────────────────────────────┐
│ Node 服务端 server/lan-server.mjs                     │
│  HTTP 静态托管 dist/ + WebSocket /ws                  │
│  room.js    房间/比赛/比分/复活（纯逻辑）              │
│  hit.js     射线-胶囊、延迟补偿、射线-AABB 遮挡        │
│  drone.js   骚扰无人机 AI（纯逻辑，可注入时间/随机数）  │
│  src/shared/protocol.js  消息类型与校验（前后端共用）       │
└──────────────────────────────────────────────────────┘
```

### 4.1 权威边界

| 项目 | 权威方 | 说明 |
| --- | --- | --- |
| 本地移动、跳跃、碰撞、镜头 | 客户端 | 沿用现有 `player.update` 与 `physics`，20Hz 上报位置 |
| 位置合法性 | 服务端 | 宽松校验；异常时修正广播，不踢人 |
| 命中判定 | 服务端 | 射线 vs 玩家胶囊/无人机，带延迟补偿与世界遮挡 |
| 生命、死亡、复活 | 服务端 | 客户端只做表现 |
| 比分、计时、比赛状态 | 服务端 | 客户端只显示 |
| 无人机位置/AI/伤害 | 服务端 | 客户端只插值和渲染 |
| 弹药、换弹、后坐力、开火动画 | 客户端 | 信任局域网玩家；服务端只限制最小开火间隔 |

### 4.2 客户端模式接管

进入联机时一次性替换三个系统槽位，单机路径不受影响：

- `context.enemies = FALLBACKS.enemies()`：空实现，不跑 PvE AI。
- `context.combat = createMpCombat(context)`：保持 `playerShot(origin, dir, opts)` 接口。
- `context.game = createMpFlow(context)`：接管状态机和主循环门控。

退出联机直接 `location.reload()`，避免恢复两套运行状态。

## 5. 网络协议

传输：WebSocket + JSON，路径 `/ws`，同源自动推导 `ws://<页面主机>:8787/ws`（开发时 Vite 在 5173，则连接 8787）。

节拍：

- 客户端状态上报：20Hz。
- 服务端快照广播：20Hz（50ms）。
- 开火、命中、死亡、无人机事件：即时推送。
- 心跳：客户端每 2s 发 `ping`；服务端每 5s WebSocket ping，15s 无响应断开。

### 5.1 客户端 → 服务端

| 消息 | 字段 | 说明 |
| --- | --- | --- |
| `join` | `{name, protocol}` | 加入房间；协议版本必须匹配 |
| `start` | `{}` | 仅房主有效；仅大厅状态有效 |
| `leave` | `{}` | 主动离开 |
| `state` | `{seq, pos:[x,y,z], yaw, pitch, flags}` | 20Hz；`flags` 含 `crouch/sprint/ads` |
| `fire` | `{origin:[x,y,z], dir:[x,y,z], renderTime}` | `renderTime` 为客户端正在渲染的服务端时间 |
| `colliders` | `{boxes:[[minX,minY,minZ,maxX,maxY,maxZ], ...]}` | 仅房主；用于服务端墙体遮挡 |
| `ping` | `{t}` | 计算 RTT |

### 5.2 服务端 → 客户端

| 消息 | 字段 | 说明 |
| --- | --- | --- |
| `welcome` | `{protocol, id, hostId, name}` | 连接成功；包含最终昵称 |
| `lobby` | `{players:[{id,name}], hostId}` | 大厅/结算后玩家列表 |
| `matchStart` | `{t0, endsAt, scoreLimit, players, spawn:{pos,yaw}}` | 比赛开始；给每个人单独的出生点 |
| `matchInfo` | `{endsAt, scoreLimit, spawn:{pos,yaw}, players}` | 比赛进行中新加入者补发比赛信息与出生点 |
| `snapshot` | `{t, remaining, players:[...], drones:[...]}` | 20Hz 权威状态 |
| `shot` | `{fromId, origin, dir, muzzle, hitPoint?}` | 广播给除射击者外的玩家，用于曳光/枪声 |
| `hit` | `{targetId, part, damage, point, killed}` | 只发射击者，用于命中提示 |
| `damaged` | `{amount, hp, fromPos}` | 只发受害者，用于受击反馈 |
| `death` | `{victimId, killerId, weapon, respawnAt}` | 广播；`killerId` 可为 null（无人机/环境） |
| `respawn` | `{id, pos, yaw, hp, protectUntil}` | 广播某人复活 |
| `droneSpawn` | `{id, pos}` | 无人机出现，播放警告 |
| `droneShot` | `{id, origin, dir, telegraphMs}` | 无人机预警/开火表现 |
| `droneDeath` | `{id, byId}` | 无人机被击落 |
| `matchEnd` | `{players, reason}` | 时间到或达到击杀上限 |
| `pong` | `{t}` | 回显 RTT |
| `error` | `{code, message}` | 满员、协议不匹配、昵称非法等 |
| `left` | `{id}` | 有人离开 |
| `hostChanged` | `{hostId}` | 房主迁移 |

### 5.3 快照中的玩家与无人机

```js
player = {
  id, name, pos: [x, y, z], yaw, pitch,
  hp, alive, score, kills, deaths,
  protect: boolean,          // 出生保护
  flags: { crouch, sprint, ads }
}

drone = {
  id, pos: [x, y, z], yaw, hp, alive,
  mode: "approach" | "telegraph" | "fire" | "retreat",
  targetId
}
```

## 6. 服务端设计

### 6.1 连接与房间

- 单房间、最多 8 人。满员返回 `error {code:"full"}`。
- 超过 5 秒未 `join` 的连接关闭。
- WebSocket 单条消息上限 256KB（供房主上传碰撞盒），其余消息另有更严格的大小与频率限制。
- 昵称：1-16 字符，去除控制字符与 HTML，重名自动加 ` (2)`。
- 第一个加入者为房主；房主离开后由最早加入的剩余玩家接任，并广播 `hostChanged`。
- 最后一名玩家离开时重置房间：清除比赛、无人机、比分与碰撞盒。
- 比赛进行中允许新玩家加入，分数从 0 开始，正常出生，并收到针对个人的 `matchInfo`。
- 不设 ready 机制；房主随时可在 `lobby` 或 `ended` 状态开始比赛。

### 6.2 比赛状态机

`lobby → live → ended → live（Rematch）`

- `lobby`：玩家列表变化时广播 `lobby`。
- `live`：
  - 时长 600 秒，或任一玩家达到 25 杀时结束。
  - 死亡后 3 秒自动复活；复活后 2 秒出生保护。
  - 出生点从预定义列表中选择（由关卡 `enemySpawns` 的 ground 点、掩体点和后备列表构成），优先选择距离所有存活对手最远的点。
- `ended`：广播最终成绩；房主可 `start` 直接开启新一局（重置比分、生命、无人机并回到 `live`）。
- 最后一名玩家离开时重置为 `lobby` 并清理比赛状态。

### 6.3 位置校验

每收到 `state`：

- 拒绝非有限数与越界（`WORLD_BOUNDS` 外）坐标。
- 若 50ms 内水平位移超过 1.2 米或垂直位移超过 3 米，视为异常，按服务端上次位置修正后随快照广播。
- 校验失败不踢人，只修正。

### 6.4 命中判定

`fire` 到达后：

客户端通过快照中的服务端时间 `t` 估算时钟偏移，并按 100ms 插值缓冲计算当前正在渲染的 `renderTime`。

1. 校验方向向量有限且单位化，射程 ≤ 300，距上次开火 ≥ 80ms。
2. 用 `renderTime` 在玩家位置历史中采样（保留 600ms，回滚上限 250ms）；无历史则用当前位置。
3. 射线对最近的目标求交：
   - 玩家胶囊：半径 0.32 + 0.05 宽容，高 1.8；头部优先用中心在 `pos.y + 1.55`、半径 0.22 的球体判定，命中即为爆头。
   - 无人机：半径 0.8 的球形包围。
4. 对世界遮挡：对有碰撞盒的房间，先做射线 vs AABB；最近的墙体命中距离小于目标距离则判定为被墙挡住。
5. 伤害：身体 26、爆头 52；无人机 40 HP，每发按相同伤害结算。
6. 玩家死亡：`alive=false`、`deaths++`；若击杀者是玩家则 `kills++`、`score++`；无人机击杀不计分。
7. 广播 `shot`（除射击者）、`hit`（射击者）、`damaged`（受害者）、`death`（所有人）；无人机死亡另发 `droneDeath`。

### 6.5 世界碰撞盒

- 房主在进入房间后发送 `colliders`，内容为关卡静态物理盒的 AABB 列表。
- 服务端限制最多 2000 个盒、单条消息 ≤ 256KB；非房主发送会被忽略。
- 服务端只用这些盒做子弹遮挡，不做玩家移动模拟。
- 上传失败或缺失时记录日志并退化为无遮挡，不阻断对局。
- 房主迁移后保留已上传的碰撞盒（地图静态，不会改变）。

### 6.6 骚扰无人机

由 `server/drone.js` 运行，纯逻辑，可注入 `now` 与随机函数以便测试。

- 比赛开始 20 秒后才可能生成。
- 生成间隔随机 35-70 秒；场上最多 1 架；比赛进行 6 分钟后最多 2 架。
- 目标：最近的、未被出生保护的存活玩家；50% 概率改为当前第一名。
- 移动：在目标 8-14 米、高度 4-8 米范围内盘旋；无视线时绕行。
- 攻击：预警 0.7 秒（激光表现 + 音效），随后 3 连发，每发 5 伤害、间隔 0.12 秒、冷却 2.5-4 秒。
- 生命：40；所有玩家的子弹都可击落；击落只播放爆炸，不奖励分数。
- 存在 60 秒后自行撤离。
- 不攻击出生保护中的玩家；无人机击杀玩家计为一次死亡，无击杀者得分。

## 7. 客户端设计

### 7.1 入口与状态机

- `menus.js` 标题页新增 `data-act="multiplayer"` 按钮；点击时若 `context.multiplayer` 存在则进入联机。
- `mp-flow.js` 状态：`connect → lobby → live → menu → dead → ended`。
- 运行时门控：
  - `live`、`dead` 返回 `true`：允许 `player.update` 继续跑死亡镜头等表现。
  - `connect`、`lobby`、`menu`、`ended` 返回 `false`：玩家和武器冻结，只渲染与网络更新。
- `dead` 状态下 `input.setGameplay(false)`，避免死亡后继续开火；同时隐藏武器。

### 7.2 本地玩家改造

在 `src/player/player.js` 增加最小联机支持：

- `player.networkMode = true` 时：
  - 禁用生命回复；
  - 禁用摔落伤害；
  - 不触发本地 `player:dead` 结算。
- 新方法：
  - `setNetworkHealth(hp, {damage, fromPos})`：设置权威生命并播放受击反馈，不扣血、不发死亡事件。
  - `setNetworkAlive(alive)`：切换死亡镜头/恢复。
  - `applyRespawn({pos, yaw})`：调用现有 `reset`，并恢复控制。
- 弹药、换弹、后坐力、镜头、脚步、落水救援保持本地逻辑；落水改为不扣血。

### 7.3 联机战斗适配器

`mp-combat.js` 暴露与现有 `combat` 相同的 `playerShot`：

1. 本地用 `physics.raycast` 与远程玩家胶囊求交，得到**视觉**弹道终点；不直接扣远程玩家血。
2. 发送 `fire {origin, dir, renderTime}`。
3. 返回合成命中对象（`{point, normal, dist, surface, ...}`）或 `null`，供武器曳光/命中特效使用。
4. `enemyShot`、`explode` 在联机中为空实现。

服务端回包处理：

- `hit` → 命中标记与命中音效（仅射击者）。
- `damaged` → 受击屏震、红色脉冲、受击音效。
- `death` → 死亡镜头、击杀流。
- `shot` → 在远程玩家枪口播放火光、曳光与远处枪声。
- `drone*` → 交给无人机视图。

### 7.4 远程玩家

- 用基础几何体拼装约 1.8 米士兵：躯干、头、头盔、护甲、四肢、步枪；每个玩家一种识别色；头顶 CanvasTexture 昵称牌，距离淡出。
- 动画：按速度摆动腿部；蹲下降低视觉高度；死亡倒地并在复活后恢复；出生保护期间闪烁。
- 插值：渲染落后 100ms；两个快照之间线性插值；断流时最多外推 150ms；偏差超过 4 米直接吸附。
- 玩家之间不做碰撞，只与关卡碰撞。
- 远程玩家不参与本地命中，命中由服务端裁决。

### 7.5 无人机视图

- 复用 `models.js` 的 `createDroneModel()` + `pm()` 组装无人机模型，材质取 `context.mats` 的 shell/metal/glow/lens。
- 旋翼随速度旋转；预警时显示激光/光柱；开火时播放枪口火光和曳光；死亡播放爆炸并移除。
- 位置/朝向插值与远程玩家一致。

### 7.6 UI

`mp-ui.js` 自建覆盖层（独立于单机菜单 DOM），样式集中在 `src/multiplayer/mp.css`：

- **连接页**：昵称（localStorage 记忆）、服务器地址（默认当前主机）、Join、状态与错误。
- **大厅**：8 个槽位、房主标记、Start（房主）、Leave。
- **对战中**：
  - 顶部：倒计时、个人分数、Ping。
  - 右侧：击杀流，5 秒淡出。
  - 按住 Tab：记分板，列为昵称 / 击杀 / 死亡 / 得分 / 存活状态，按击杀排序，自己高亮；Ping 只在顶部显示自己的。
  - 死亡：击杀者昵称 + 复活倒计时。
  - 无人机警报：控制台风格提示 + 音效。
  - Esc：释放鼠标并显示场内菜单（Resume / Settings / Leave）；比赛不暂停，玩家冻结。
- **结算**：K/D/分数表；房主 Rematch；其他人等待。
- 进入联机时隐藏单机 HUD 的任务目标/中继面板；生命、弹药、准星、命中反馈继续使用现有 HUD。

### 7.7 输入

- 新增 `Tab` → `scoreboard`（阻止浏览器默认焦点切换）。
- Esc 逻辑与单机不同：联机中只打开场内菜单，不暂停比赛。
- 复活后尝试重新锁定鼠标；失败时显示"点击画面继续"提示。

### 7.8 音频

- 新增 `mp:shot` 事件：根据距离衰减播放现有 `rifle_shot` 音色，不复用本地开火的枪声尾音逻辑。
- 无人机使用现有 `gull_rotor`、`gull_fire`、`explosion`、无人机警报音色。
- 本地脚步、换弹、命中音效保持不变。

## 8. 规则与常量

| 项目 | 值 |
| --- | --- |
| 最大玩家数 | 8 |
| 比赛时长 | 600 秒 |
| 击杀上限 | 25 |
| 复活时间 | 3 秒 |
| 出生保护 | 2 秒 |
| 身体伤害 | 26 |
| 爆头伤害 | 52 |
| 射程 | 300 |
| 服务端最小开火间隔 | 80ms |
| 玩家胶囊 | 半径 0.32（+0.05 宽容），高 1.8 |
| 位置历史上限 | 600ms |
| 延迟补偿回滚上限 | 250ms |
| 快照频率 | 20Hz |
| 无人机生成 | 开局 20s 后，每 35-70s，最多 1 架（6 分钟后 2 架） |
| 无人机生命 | 40 |
| 无人机单发伤害 | 5（三连发） |
| 无人机存在时间 | 60 秒 |

## 9. 错误处理与容错

- 客户端断线：显示重连提示，按 1s/2s/4s 重试 3 次；失败回到标题页。
- 连接失败：提示检查服务端是否启动、是否同一 Wi-Fi、Windows 防火墙是否放行 8787。
- 协议版本不匹配、房间满员、昵称非法：返回 `error` 并在连接页显示。
- 服务端每条连接独立 `try/catch`；无效消息、超频消息直接忽略。
- 玩家异常位置：服务端修正广播，不踢人。
- 碰撞盒缺失：退化为无墙体遮挡，记录日志。
- 房主中途离开：自动迁移房主；比赛继续。
- 房间清空：重置比赛并回到大厅状态。
- 页面隐藏/失去指针锁：释放输入但不暂停比赛；玩家可能被击杀。

## 10. 测试策略

### 10.1 单元测试（`node --test`）

- `hit.js`：射线-胶囊身体/爆头、射线-AABB 遮挡、延迟补偿采样与回滚上限。
- `room.js`：比分、击杀/死亡、复活计时、出生保护、计分上限、房主迁移、最后一人的清理。
- `drone.js`：生成间隔、目标选择、预警/开火节奏、伤害、无得分、可被击落、超时撤离（注入随机数与时间）。
- `protocol.js`：昵称清洗、消息校验、非法输入拒绝。

### 10.2 集成测试

启动临时端口的真实服务端 + `ws` 客户端：

- join → lobby → start → state → fire → hit → death → respawn → score。
- 第 9 个连接被拒绝。
- 中途断线清理与房主迁移。
- 无人机出现、造成伤害、被击落、无得分。
- `npm run check` 与 `npm run build` 继续通过。

### 10.3 手工验收

- 同一台电脑两个浏览器窗口（或普通+隐身）对战。
- 两台局域网设备对战。
- 检查：移动流畅、命中反馈一致、隔墙不可射、无人机骚扰、记分板、复活、结算、房主迁移、断线重连。
- 8 人压力测试（可用多个标签页模拟）：快照稳定、无明显卡顿。

## 11. 运行与部署

- 新依赖：`ws`（运行时依赖）。
- 脚本：
  - `npm run lan`：`vite build && node server/lan-server.mjs`
  - `npm run server`：仅启动服务端（配合 `npm run dev -- --host` 开发）
  - `npm test`：运行单元与集成测试
- 服务端：
  - 默认 `0.0.0.0:8787`，可用 `PORT` 环境变量或 `--port` 覆盖。
  - 静态托管 `dist/`；`index.html` 不缓存，带 hash 的资源长缓存；未知路径回落 `index.html`。
  - 启动时打印 Local 与所有局域网 IPv4 地址。
- GitHub Pages 继续部署纯单机静态站；联机文档明确说明需本地 `npm run lan`。
- 文档更新：README 增加"局域网联机"章节与防火墙提示。

## 12. 文件清单

新增：

```
server/lan-server.mjs      HTTP 静态托管 + WebSocket 连接/节拍
server/room.js             房间与比赛状态（纯逻辑）
src/shared/ray.js              射线-胶囊、射线-AABB、延迟补偿
server/drone.js            骚扰无人机 AI（纯逻辑）
server/room.test.js        房间单元测试
server/hit.test.js         命中单元测试
server/drone.test.js       无人机单元测试
server/integration.test.js 双客户端集成测试
src/shared/protocol.js         消息类型、常量、校验（前后端共用）
src/net/client.js          WebSocket 客户端、心跳、重连
src/multiplayer/mp-flow.js          联机状态机
src/multiplayer/mp-combat.js        开火适配器
src/multiplayer/remote-player.js    远程玩家外观与插值
src/multiplayer/drone-view.js       无人机渲染
src/multiplayer/mp-ui.js            大厅/记分板/击杀流/结算
src/multiplayer/mp.css              联机界面样式
```

修改：

```
package.json              新增 ws 依赖与 lan/server/test 脚本
index.html                引入 mp.css
src/app/runtime.js        增加联机接管点
src/game/flow.js          标题页 multiplayer 回调
src/ui/menus.js           新增 MULTIPLAYER 按钮
src/player/player.js      联机生命/死亡/复活接口与关闭回复/摔伤
src/input/input.js        新增 Tab 记分板绑定
src/audio/audio.js        新增 mp:shot 远程枪声
README.md                 局域网联机运行说明（开发用 npm run dev -- --host）
```

## 13. 分阶段实施

1. **服务端骨架**：静态托管、协议、房间/大厅、连接页。
2. **移动同步**：位置上报、快照广播、远程玩家外观与插值。
3. **战斗权威**：命中、生命、死亡、复活、计分、记分板与击杀流。
4. **无人机**：服务端 AI、快照、客户端渲染与音效。
5. **收尾**：结算/再来一局、房主迁移、重连、测试、文档。

## 14. 风险与限制

- 移动是客户端权威，仅做宽松校验；修改客户端可以加速/瞬移。定位为局域网朋友局。
- 墙体遮挡依赖房主上传的碰撞盒；上传缺失时穿墙射击可能生效。
- 服务端不模拟地形，玩家之间不碰撞；远程玩家可能瞬间穿门，但由插值缓解。
- 浏览器在局域网 HTTP 下可正常使用 Pointer Lock 与 WebSocket；不涉及 HTTPS/wss。
- 8 人 20Hz JSON 快照约每客户端 12-20KB/s，局域网带宽无压力。
- 比赛中断线重连按新玩家处理，分数从 0 开始。

## 15. 验收标准

- `npm run check`、`npm run build`、`npm test` 全部通过。
- 房主执行 `npm run lan` 后，两台局域网设备可打开页面并加入同一房间。
- 8 人以内可开始比赛；第 9 人被明确拒绝。
- 玩家移动、射击、命中、死亡、复活、计分与记分板在所有客户端一致。
- 隔墙射击被服务端碰撞盒挡住。
- 无人机按随机间隔出现，可伤害玩家、可被击落且不计分。
- 比赛在 10 分钟或 25 杀时结束，结算表正确；房主可再来一局。
- 单机 PvE 入口与原有行为不受影响。
