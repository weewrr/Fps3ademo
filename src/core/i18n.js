// Lightweight English / Simplified Chinese localization with live switching.

var STORAGE_KEY = "saltline.lang.v1";

var SUPPORTED = ["en", "zh"];

var KEYBOARD_HTML_EN = `
  <dl class="keys">
    <div><dt>Move</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dd></div>
    <div><dt>Look</dt><dd>Mouse</dd></div>
    <div><dt>Fire</dt><dd>Left button</dd></div>
    <div><dt>Aim</dt><dd>Right button</dd></div>
    <div><dt>Reload</dt><dd><kbd>R</kbd></dd></div>
    <div><dt>Cut relay</dt><dd>Hold <kbd>E</kbd></dd></div>
    <div><dt>Jump</dt><dd><kbd>Space</kbd></dd></div>
    <div><dt>Sprint</dt><dd><kbd>Shift</kbd></dd></div>
    <div><dt>Crouch</dt><dd><kbd>C</kbd></dd></div>
    <div><dt>Melee</dt><dd><kbd>F</kbd></dd></div>
    <div><dt>Pause</dt><dd><kbd>Esc</kbd> or <kbd>P</kbd></dd></div>
  </dl>`;

var KEYBOARD_HTML_ZH = `
  <dl class="keys">
    <div><dt>移动</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dd></div>
    <div><dt>视角</dt><dd>鼠标</dd></div>
    <div><dt>开火</dt><dd>鼠标左键</dd></div>
    <div><dt>瞄准</dt><dd>鼠标右键</dd></div>
    <div><dt>换弹</dt><dd><kbd>R</kbd></dd></div>
    <div><dt>切断中继</dt><dd>按住 <kbd>E</kbd></dd></div>
    <div><dt>跳跃</dt><dd><kbd>Space</kbd></dd></div>
    <div><dt>冲刺</dt><dd><kbd>Shift</kbd></dd></div>
    <div><dt>蹲伏</dt><dd><kbd>C</kbd></dd></div>
    <div><dt>近战</dt><dd><kbd>F</kbd></dd></div>
    <div><dt>暂停</dt><dd><kbd>Esc</kbd> 或 <kbd>P</kbd></dd></div>
  </dl>`;

var TOUCH_HTML_EN = `
  <dl class="keys">
    <div><dt>Move</dt><dd>Left thumb, anywhere</dd></div>
    <div><dt>Look</dt><dd>Drag the right side</dd></div>
    <div><dt>Fire</dt><dd>Hold FIRE, drag to track</dd></div>
    <div><dt>Aim</dt><dd>AIM toggles</dd></div>
    <div><dt>Reload</dt><dd>RLD</dd></div>
    <div><dt>Jump</dt><dd>JUMP</dd></div>
    <div><dt>Cut relay</dt><dd>Hold USE at a relay</dd></div>
    <div><dt>Sprint</dt><dd>Push the stick fully forward</dd></div>
  </dl>`;

var TOUCH_HTML_ZH = `
  <dl class="keys">
    <div><dt>移动</dt><dd>左拇指任意位置</dd></div>
    <div><dt>视角</dt><dd>拖动右侧区域</dd></div>
    <div><dt>开火</dt><dd>按住 FIRE 并拖动瞄准</dd></div>
    <div><dt>瞄准</dt><dd>AIM 切换</dd></div>
    <div><dt>换弹</dt><dd>RLD</dd></div>
    <div><dt>跳跃</dt><dd>JUMP</dd></div>
    <div><dt>切断中继</dt><dd>在中继旁按住 USE</dd></div>
    <div><dt>冲刺</dt><dd>将摇杆推到底</dd></div>
  </dl>`;

var MESSAGES = {
  en: {
    "common.on": "On",
    "common.off": "Off",
    "common.close": "Close",
    "common.back": "Back",
    "common.join": "Join",

    "quality.default": "default",
    "quality.low": "low",
    "quality.medium": "medium",
    "quality.high": "high",
    "quality.ultra": "ultra",

    "title.unit": "Port Authority Breach Unit",
    "title.location": "Saltline Terminal \xB7 05:42",
    "title.premise":
      "The port’s security net has gone feral. Cut its three uplinks. Reach the boat.",
    "title.note":
      "Every surface, machine and sound is generated in your browser. Nothing is downloaded.",
    "menu.deploy": "Deploy",
    "menu.multiplayer": "Multiplayer",
    "menu.settings": "Settings",
    "menu.controls": "Controls",
    "menu.langSwitch": "中文",
    "legend.aria": "Controls at a glance",
    "legend.move": "Move",
    "legend.look": "Look",
    "legend.mouse": "Mouse",
    "legend.lmb": "LMB",
    "legend.rmb": "RMB",
    "legend.fire": "Fire",
    "legend.aim": "Aim",
    "legend.reload": "Reload",
    "legend.cut": "Cut relay",
    "legend.jump": "Jump",
    "legend.sprint": "Sprint",
    "legend.crouch": "Crouch",
    "legend.pause": "Pause",
    "legend.touch": "Touch",
    "legend.touchMove": "Left thumb moves",
    "legend.touchLook": "Right thumb looks",
    "legend.touchButtons": "Fire \xB7 Aim \xB7 Reload \xB7 Jump on screen",

    "paused.kicker": "Operation on hold",
    "paused.title": "Paused",
    "paused.lookResume": "Resume recaptures the mouse.",
    "menu.resume": "Resume",
    "menu.restart": "Restart mission",
    "menu.quit": "Quit to title",

    "dead.kicker": "Breacher down",
    "dead.title": "Signal lost",
    "dead.timeLabel": "Time survived",
    "dead.relaysLabel": "Relays cut",
    "menu.retry": "Retry",

    "complete.kicker": "Berth 4 \xB7 Debrief",
    "complete.title": "Saltline is dark",
    "complete.rating": "Rating",
    "complete.time": "Time",
    "complete.acc": "Accuracy",
    "complete.kills": "Machines destroyed",
    "complete.retries": "Retries",
    "menu.redeploy": "Redeploy",
    "rating.messy": "Messy",
    "rating.loud": "Loud",
    "rating.steady": "Steady",
    "rating.clean": "Clean",
    "rating.sharp": "Sharp",
    "rating.surgical": "Surgical",

    "panel.aria": "Settings and controls",
    "panel.tabSettings": "Settings",
    "panel.tabControls": "Controls",
    "panel.quality": "Graphics quality",
    "panel.sens": "Mouse sensitivity",
    "panel.invert": "Invert Y",
    "panel.volume": "Master volume",
    "panel.fov": "Field of view",
    "panel.display": "Display",
    "panel.language": "Language",
    "panel.fullscreenOn": "Exit fullscreen",
    "panel.fullscreenOff": "Enter fullscreen",
    "panel.fullscreenUnavailable": "Fullscreen is not available here",
    "panel.qnoteAuto":
      "Quality was picked for this device ({q}). Lower it if the frame rate struggles.",
    "panel.qnoteManual":
      "Quality changes apply at once; shadows and reflections may take a moment to rebuild.",
    "panel.kbHeading": "Keyboard \xB7 Mouse",
    "panel.controlsNote":
      "If the browser will not capture the mouse, hold a mouse button and drag to look (left also fires, right also aims). Arrow keys or I J K L turn, Enter fires.",
    "panel.touchHeading": "Touch",
    "panel.gamepadHeading": "Gamepad",
    "panel.gamepadNote":
      "Sticks move and look \xB7 RT fire \xB7 LT aim \xB7 A jump \xB7 B crouch \xB7 X reload \xB7 Y cut relay \xB7 L3 sprint \xB7 Start pause.",
    "controls.kb": KEYBOARD_HTML_EN,
    "controls.touch": TOUCH_HTML_EN,

    "loc.title": "Saltline Terminal \xB7 Berth 4 \xB7 05:42",
    "loc.sub": "Port Authority Breach Unit — one breacher, no backup",

    "input.touch": "Touch controls active",
    "input.drag":
      "Mouse capture unavailable — move the mouse to look, rest it at a screen edge to keep turning \xB7 click fires \xB7 arrows or IJKL also turn",
    "input.locked": "Mouse captured — Esc releases it",
    "input.unlocked": "Click the view to capture the mouse",

    "touch.fire": "FIRE",
    "touch.aim": "AIM",
    "touch.reload": "RLD",
    "touch.jump": "JUMP",
    "touch.interact": "USE",
    "touch.pause": "Pause",
    "touch.fireLabel": "Fire",
    "touch.aimLabel": "Aim",
    "touch.reloadLabel": "Reload",
    "touch.jumpLabel": "Jump",
    "touch.interactLabel": "Interact",

    "hud.objective": "Objective",
    "hud.relays": "Relays",
    "hud.vitals": "Vitals",
    "hud.weakPoint": "Weak point",
    "hud.destroyed": "destroyed",
    "hud.hold": "Hold {key} — {label}",
    "hud.cutRelay": "Cut relay {id}",
    "hud.cue.reloading": "Reloading",
    "hud.cue.reload": "Reload",
    "hud.cue.reloadKey": "R — Reload",
    "hud.cue.empty": "Empty",
    "hud.cue.low": "Low ammo",
    "enemy.gull": "GULL",
    "enemy.hound": "HOUND",
    "enemy.machine": "MACHINE",
    "comms.who": "Control",

    "objective.boat": "Get to the boat",
    "objective.cut3": "Cut the three uplink relays",
    "objective.cutLast": "Cut the last relay",
    "objective.remaining": "Cut the remaining {n} relays",
    "marker.relay": "Relay {id}",
    "marker.boat": "Boat",
    "flow.contactWarn": "Contact — {dir}",
    "flow.rescued": "Hauled out of the water",
    "flow.relaysLive":
      "Relays still live — the boat will not wait under fire",
    "dir.n": "NORTH",
    "dir.ne": "NORTH-EAST",
    "dir.e": "EAST",
    "dir.se": "SOUTH-EAST",
    "dir.s": "SOUTH",
    "dir.sw": "SOUTH-WEST",
    "dir.w": "WEST",
    "dir.nw": "NORTH-WEST",

    "radio.intro":
      "Breacher, this is Control. The Harbormaster holds the berth. Cut its three uplinks — yard, shed, quay.",
    "radio.contact":
      "It has seen you. Gulls fly, Hounds walk. Put them down.",
    "radio.cut1": "One relay dark. It felt that — machines inbound.",
    "radio.cut2":
      "Two dark. It is throwing everything it has left at you.",
    "radio.all":
      "All three dark. The boat is holding at the quay ladder, south end. Run.",
    "radio.low": "You are hit hard. Get behind steel and breathe.",
    "radio.done": "Breacher is aboard. Saltline is dark. Good work.",

    "mp.kicker": "Local area network \xB7 Free-for-all",
    "mp.title": "MULTIPLAYER",
    "mp.sub":
      "Same Wi-Fi. Up to 8 players. First to 25 kills or 10 minutes.",
    "mp.callsign": "Callsign",
    "mp.server": "Server",
    "mp.join": "Join",
    "mp.back": "Back",
    "mp.namePlaceholder": "Breacher",
    "mp.nameDefault": "Breacher",
    "mp.connecting": "Connecting…",
    "mp.connectedWaiting": "Connected. Waiting for lobby…",
    "mp.connectionLost": "Connection lost. Reconnecting…",
    "mp.connectionClosed": "Connection closed.",
    "mp.couldNotConnect": "Could not connect to the LAN server.",
    "mp.connectionError": "Connection error.",
    "mp.joinHint": "Join the host's room. Default server: {host}",
    "mp.lobby": "Lobby",
    "mp.lobbyTitle": "WAITING FOR DEPLOYMENT",
    "mp.startMatch": "Start match",
    "mp.leave": "Leave",
    "mp.hostBadge": "HOST",
    "mp.startWaiting": "Waiting for host",
    "mp.lobbyStatusSolo":
      "Start alone to test the drones, or wait for more players.",
    "mp.lobbyStatusAll": "All set. Start when everyone is in.",
    "mp.lobbyStatusGuest": "The host starts the match.",
    "mp.lobbyStatusHostStart": "Start a new match when ready.",
    "mp.lobbyStatusGuestRematch": "The host can start a rematch.",
    "mp.resultsKicker": "Debrief",
    "mp.resultsTitle": "MATCH COMPLETE",
    "mp.resultTime": "Time expired. Final standings:",
    "mp.resultScore": "Score limit reached. Final standings:",
    "mp.rematch": "Rematch",
    "mp.tablePlayer": "Player",
    "mp.tableKills": "K",
    "mp.tableDeaths": "D",
    "mp.tableScore": "Score",
    "mp.tableStatus": "Status",
    "mp.statusUp": "UP",
    "mp.statusDown": "DOWN",
    "mp.scoreLine": "0 kills \xB7 limit {n}",
    "mp.kills": "{n} kills",
    "mp.droneAlert": "HOSTILE DRONE INBOUND",
    "mp.capture": "Click to capture the mouse",
    "mp.respawnKicker": "Signal lost",
    "mp.down": "DOWN",
    "mp.killerDrone": "DRONE",
    "mp.playerFallback": "PLAYER",
    "mp.downedBy": "Downed by {name}",
    "mp.downedByDrone": "Downed by a drone",
    "mp.respawning": "Respawning…",
    "mp.respawnIn": "Respawning in {s}s",
    "mp.leaveMatch": "Leave match",
    "mp.escKicker": "Match in progress",
    "mp.escTitle": "MOUSE RELEASED",
    "mp.escNote":
      "The match keeps running. Settings are available from the title screen.",
    "mp.resume": "Resume",
    "mp.scoreboard": "SCOREBOARD",

    "net.closed": "Connection closed.",
    "net.unreachable":
      "Could not reach the LAN server. Check the address, Wi-Fi and firewall.",
    "net.reconnecting": "Reconnecting ({n}/3)…",
    "net.error": "Connection error.",

    "boot.raising": "Raising the terminal",
    "boot.renderer": "Waking the renderer",
    "boot.materials": "Mixing paint, rust and rain",
    "boot.level": "Stacking containers",
    "boot.cranes": "Raising the cranes",
    "boot.ground": "Flooding the apron",
    "boot.fx": "Loading tracers and smoke",
    "boot.audio": "Checking the rifle",
    "boot.enemies": "Waking the Harbormaster",
    "boot.light": "Waiting for first light",
    "boot.ready": "Ready",
  },

  zh: {
    "common.on": "开",
    "common.off": "关",
    "common.close": "关闭",
    "common.back": "返回",
    "common.join": "加入",

    "quality.default": "默认",
    "quality.low": "低",
    "quality.medium": "中",
    "quality.high": "高",
    "quality.ultra": "极致",

    "title.unit": "港务局突击小队",
    "title.location": "盐线码头 \xB7 05:42",
    "title.premise":
      "港口安防网络已经失控。切断它的三条上行链路，然后抵达撤离船。",
    "title.note":
      "所有场景、机械与音效均在浏览器内实时生成，无需下载任何资源。",
    "menu.deploy": "开始任务",
    "menu.multiplayer": "联机对战",
    "menu.settings": "设置",
    "menu.controls": "操作说明",
    "menu.langSwitch": "English",
    "legend.aria": "操作一览",
    "legend.move": "移动",
    "legend.look": "视角",
    "legend.mouse": "鼠标",
    "legend.lmb": "左键",
    "legend.rmb": "右键",
    "legend.fire": "开火",
    "legend.aim": "瞄准",
    "legend.reload": "换弹",
    "legend.cut": "切断中继",
    "legend.jump": "跳跃",
    "legend.sprint": "冲刺",
    "legend.crouch": "蹲伏",
    "legend.pause": "暂停",
    "legend.touch": "触屏",
    "legend.touchMove": "左拇指移动",
    "legend.touchLook": "右拇指转动视角",
    "legend.touchButtons":
      "屏幕点按开火 \xB7 瞄准 \xB7 换弹 \xB7 跳跃",

    "paused.kicker": "行动暂停",
    "paused.title": "已暂停",
    "paused.lookResume":
      "点击继续后会重新捕获鼠标。",
    "menu.resume": "继续",
    "menu.restart": "重新开始任务",
    "menu.quit": "退出到标题",

    "dead.kicker": "突击队员倒下",
    "dead.title": "信号中断",
    "dead.timeLabel": "存活时间",
    "dead.relaysLabel": "已切断中继",
    "menu.retry": "重试",

    "complete.kicker": "4 号泊位 \xB7 任务简报",
    "complete.title": "盐线已沉寂",
    "complete.rating": "评价",
    "complete.time": "用时",
    "complete.acc": "命中率",
    "complete.kills": "击毁机械",
    "complete.retries": "重试次数",
    "menu.redeploy": "再次部署",
    "rating.messy": "狼狈",
    "rating.loud": "吵闹",
    "rating.steady": "稳健",
    "rating.clean": "利落",
    "rating.sharp": "凌厉",
    "rating.surgical": "手术刀",

    "panel.aria": "设置与操作说明",
    "panel.tabSettings": "设置",
    "panel.tabControls": "操作说明",
    "panel.quality": "画质",
    "panel.sens": "鼠标灵敏度",
    "panel.invert": "反转 Y 轴",
    "panel.volume": "主音量",
    "panel.fov": "视野范围 (FOV)",
    "panel.display": "显示",
    "panel.language": "语言",
    "panel.fullscreenOn": "退出全屏",
    "panel.fullscreenOff": "进入全屏",
    "panel.fullscreenUnavailable":
      "当前环境不支持全屏",
    "panel.qnoteAuto":
      "已根据当前设备自动选择画质（{q}）。如果帧率不足可手动调低。",
    "panel.qnoteManual":
      "画质更改会立即生效，阴影和反射可能需要稍等片刻重建。",
    "panel.kbHeading": "键盘 \xB7 鼠标",
    "panel.controlsNote":
      "如果浏览器无法捕获鼠标，可按住鼠标键拖动视角（左键同时开火，右键同时瞄准）。方向键或 I J K L 转向，Enter 开火。",
    "panel.touchHeading": "触屏",
    "panel.gamepadHeading": "手柄",
    "panel.gamepadNote":
      "摇杆移动与视角 \xB7 RT 开火 \xB7 LT 瞄准 \xB7 A 跳跃 \xB7 B 蹲伏 \xB7 X 换弹 \xB7 Y 切断中继 \xB7 L3 冲刺 \xB7 Start 暂停。",
    "controls.kb": KEYBOARD_HTML_ZH,
    "controls.touch": TOUCH_HTML_ZH,

    "loc.title": "盐线码头 \xB7 4 号泊位 \xB7 05:42",
    "loc.sub":
      "港务局突击小队 — 单兵深入，无后援",

    "input.touch": "触屏操作已启用",
    "input.drag":
      "无法捕获鼠标 — 移动鼠标转动视角，将鼠标停在屏幕边缘可持续转向 \xB7 点击开火 \xB7 方向键或 IJKL 也可转向",
    "input.locked": "鼠标已捕获 — 按 Esc 释放",
    "input.unlocked": "点击画面以捕获鼠标",

    "touch.fire": "FIRE",
    "touch.aim": "AIM",
    "touch.reload": "RLD",
    "touch.jump": "JUMP",
    "touch.interact": "USE",
    "touch.pause": "暂停",
    "touch.fireLabel": "开火",
    "touch.aimLabel": "瞄准",
    "touch.reloadLabel": "换弹",
    "touch.jumpLabel": "跳跃",
    "touch.interactLabel": "交互",

    "hud.objective": "任务目标",
    "hud.relays": "中继",
    "hud.vitals": "生命值",
    "hud.weakPoint": "弱点",
    "hud.destroyed": "已击毁",
    "hud.hold": "按住 {key} — {label}",
    "hud.cutRelay": "切断中继 {id}",
    "hud.cue.reloading": "换弹中",
    "hud.cue.reload": "换弹",
    "hud.cue.reloadKey": "R — 换弹",
    "hud.cue.empty": "弹药耗尽",
    "hud.cue.low": "弹药不足",
    "enemy.gull": "无人机",
    "enemy.hound": "机械猎犬",
    "enemy.machine": "机械单位",
    "comms.who": "指挥部",

    "objective.boat": "前往撤离船",
    "objective.cut3": "切断三处上行中继",
    "objective.cutLast": "切断最后一处中继",
    "objective.remaining":
      "切断剩余的 {n} 处中继",
    "marker.relay": "中继 {id}",
    "marker.boat": "撤离船",
    "flow.contactWarn": "发现敌情 — {dir}",
    "flow.rescued": "已被拉出水面",
    "flow.relaysLive":
      "中继仍在运行 — 撤离船不会在火力下等待",
    "dir.n": "北",
    "dir.ne": "东北",
    "dir.e": "东",
    "dir.se": "东南",
    "dir.s": "南",
    "dir.sw": "西南",
    "dir.w": "西",
    "dir.nw": "西北",

    "radio.intro":
      "突击手，这里是指挥部。港务主机控制着泊位。切断它的三条上行链路——堆场、仓库、码头。",
    "radio.contact":
      "它发现你了。无人机在空中，机械猎犬在地面。全部击毁。",
    "radio.cut1":
      "一处中继已熄灭。它察觉到了——机械单位正在逼近。",
    "radio.cut2":
      "两处已熄灭。它正把剩下的全部力量都派向你。",
    "radio.all":
      "三处全部熄灭。撤离船停在南端码头梯边。快跑。",
    "radio.low":
      "你受了重伤。躲到钢铁掩体后喘口气。",
    "radio.done":
      "突击手已登船。盐线已沉寂。干得漂亮。",

    "mp.kicker": "局域网 \xB7 自由混战",
    "mp.title": "联机对战",
    "mp.sub":
      "同一 Wi-Fi 下最多 8 名玩家。率先击杀 25 人或 10 分钟内领先者获胜。",
    "mp.callsign": "呼号",
    "mp.server": "服务器",
    "mp.join": "加入",
    "mp.back": "返回",
    "mp.namePlaceholder": "突击手",
    "mp.nameDefault": "突击手",
    "mp.connecting": "连接中…",
    "mp.connectedWaiting": "已连接，正在等待大厅…",
    "mp.connectionLost": "连接中断，正在重连…",
    "mp.connectionClosed": "连接已关闭。",
    "mp.couldNotConnect": "无法连接到局域网服务器。",
    "mp.connectionError": "连接出错。",
    "mp.joinHint": "加入房主的房间。默认服务器：{host}",
    "mp.lobby": "大厅",
    "mp.lobbyTitle": "等待部署",
    "mp.startMatch": "开始对局",
    "mp.leave": "离开",
    "mp.hostBadge": "房主",
    "mp.startWaiting": "等待房主",
    "mp.lobbyStatusSolo":
      "可以单人开始测试无人机，或等待更多玩家。",
    "mp.lobbyStatusAll": "准备就绪，所有玩家到齐后即可开始。",
    "mp.lobbyStatusGuest": "由房主开始对局。",
    "mp.lobbyStatusHostStart": "准备好后即可开始新对局。",
    "mp.lobbyStatusGuestRematch": "房主可以发起再来一局。",
    "mp.resultsKicker": "对局结算",
    "mp.resultsTitle": "对局结束",
    "mp.resultTime": "时间到。最终排名：",
    "mp.resultScore": "达到击杀上限。最终排名：",
    "mp.rematch": "再来一局",
    "mp.tablePlayer": "玩家",
    "mp.tableKills": "击杀",
    "mp.tableDeaths": "死亡",
    "mp.tableScore": "得分",
    "mp.tableStatus": "状态",
    "mp.statusUp": "存活",
    "mp.statusDown": "倒地",
    "mp.scoreLine": "0 击杀 \xB7 上限 {n}",
    "mp.kills": "{n} 击杀",
    "mp.droneAlert": "敌方无人机接近",
    "mp.capture": "点击以捕获鼠标",
    "mp.respawnKicker": "信号中断",
    "mp.down": "倒地",
    "mp.killerDrone": "无人机",
    "mp.playerFallback": "玩家",
    "mp.downedBy": "被 {name} 击倒",
    "mp.downedByDrone": "被无人机击倒",
    "mp.respawning": "正在复活…",
    "mp.respawnIn": "{s} 秒后复活",
    "mp.leaveMatch": "离开对局",
    "mp.escKicker": "对局进行中",
    "mp.escTitle": "鼠标已释放",
    "mp.escNote":
      "对局仍在继续。设置可在标题界面调整。",
    "mp.resume": "继续",
    "mp.scoreboard": "计分板",

    "net.closed": "连接已关闭。",
    "net.unreachable":
      "无法连接局域网服务器，请检查地址、Wi-Fi 和防火墙。",
    "net.reconnecting": "正在重连（{n}/3）…",
    "net.error": "连接出错。",

    "boot.raising": "启动终端",
    "boot.renderer": "唤醒渲染器",
    "boot.materials": "调配油漆、铁锈与雨水",
    "boot.level": "堆放集装箱",
    "boot.cranes": "架起起重机",
    "boot.ground": "漫灌码头前沿",
    "boot.fx": "加载曳光与烟雾",
    "boot.audio": "检查步枪",
    "boot.enemies": "唤醒港务主机",
    "boot.light": "等待第一缕晨光",
    "boot.ready": "准备就绪",
  },
};

function detectLanguage() {
  try {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED.includes(saved)) return saved;
  } catch {}
  try {
    var list =
      (typeof navigator !== "undefined" &&
        (navigator.languages || [navigator.language])) ||
      [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i] || "").toLowerCase().indexOf("zh") === 0) return "zh";
    }
  } catch {}
  return "en";
}

var current = detectLanguage();

var listeners = new Set();

function interpolate(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, function (match, key) {
    return vars[key] != null ? String(vars[key]) : match;
  });
}

function t(key, vars) {
  var table = MESSAGES[current] || MESSAGES.en;
  var value = table[key];
  if (value == null) value = MESSAGES.en[key];
  if (value == null) value = key;
  return interpolate(value, vars);
}

function applyI18n(root) {
  if (!root || !root.querySelectorAll) return;
  for (var el of root.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.getAttribute("data-i18n"));
  }
  for (var htmlEl of root.querySelectorAll("[data-i18n-html]")) {
    htmlEl.innerHTML = t(htmlEl.getAttribute("data-i18n-html"));
  }
  for (var aria of root.querySelectorAll("[data-i18n-aria-label]")) {
    aria.setAttribute(
      "aria-label",
      t(aria.getAttribute("data-i18n-aria-label")),
    );
  }
  for (var ph of root.querySelectorAll("[data-i18n-placeholder]")) {
    ph.setAttribute(
      "placeholder",
      t(ph.getAttribute("data-i18n-placeholder")),
    );
  }
}

function syncDocumentLanguage() {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = current === "zh" ? "zh-CN" : "en";
  }
}

function getLang() {
  return current;
}

function setLang(next) {
  if (!SUPPORTED.includes(next) || next === current) return current;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, current);
  } catch {}
  syncDocumentLanguage();
  if (typeof document !== "undefined") applyI18n(document);
  for (var fn of listeners) {
    try {
      fn(current);
    } catch (error) {
      console.error("[i18n] listener threw", error);
    }
  }
  return current;
}

function onLangChange(fn) {
  listeners.add(fn);
  return function () {
    listeners.delete(fn);
  };
}

syncDocumentLanguage();

export {
  STORAGE_KEY,
  SUPPORTED,
  MESSAGES,
  t,
  getLang,
  setLang,
  onLangChange,
  applyI18n,
  KEYBOARD_HTML_EN,
  TOUCH_HTML_EN,
};
