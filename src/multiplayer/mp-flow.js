// Multiplayer mode: system takeover, lobby, match state and message routing.
import { Vector3 } from "../vendor/three-r180.js";
import { FALLBACKS } from "../core/fallbacks.js";
import { t } from "../core/i18n.js";
import {
  buildSocketUrl,
  createNetClient,
  defaultServerHost,
} from "../net/client.js";
import { MAX_COLLIDERS, MSG } from "../shared/protocol.js";
import { createDroneViews } from "./drone-view.js";
import { createMpCombat } from "./mp-combat.js";
import { createMpUi } from "./mp-ui.js";
import { createRemotePlayers } from "./remote-player.js";

function namesFrom(players) {
  const map = new Map();
  for (const player of players || []) map.set(player.id, player.name);
  return map;
}

export function createMpFlow(context) {
  let opened = false;
  let singleGame = null;
  let singleCombat = null;
  let singleEnemies = null;
  let unsubLock = null;
  let unloadHandler = null;
  let hadLock = false;
  let menuGuardUntil = 0;
  let ui = null;
  let net = null;
  let selfId = 0;
  let selfName = "Breacher";
  let hostId = 0;
  let names = new Map();
  let latestSnapshot = null;
  let endsAt = 0;
  let serverOffset = 0;
  let respawnAt = 0;
  let selfKills = 0;
  let lobbyPlayers = [];
  let lastStateSent = 0;
  let stateSeq = 0;

  const flow = {
    state: "idle",
    remote: null,
    drones: null,
    combat: null,
    get selfId() {
      return selfId;
    },
    open,
    update,
    sendFire,
    serverNow,
    exit,
  };

  function serverNow() {
    return Date.now() + serverOffset;
  }

  function requestLock() {
    if (context.input && context.input.requestLock) context.input.requestLock();
  }

  function serializeColliders() {
    const boxes = (context.physics && context.physics.boxes) || [];
    const out = [];
    for (const box of boxes) {
      if (!box || !box.min || !box.max) continue;
      const values = [
        box.min.x,
        box.min.y,
        box.min.z,
        box.max.x,
        box.max.y,
        box.max.z,
      ].map((value) => +Number(value).toFixed(3));
      if (values.every(Number.isFinite)) out.push(values);
      if (out.length >= MAX_COLLIDERS) break;
    }
    return out;
  }

  function sendColliders() {
    if (!net || selfId <= 0 || hostId !== selfId) return;
    const boxes = serializeColliders();
    if (boxes.length) net.send(MSG.COLLIDERS, { boxes });
  }

  function hideSinglePlayer() {
    if (singleGame && singleGame.menus) singleGame.menus.show("none");
    const objective = document.querySelector(".h-obj");
    if (objective) objective.style.display = "none";
    if (context.hud && context.hud.show) context.hud.show(false);
    if (context.weapon && context.weapon.setVisible) {
      context.weapon.setVisible(false);
    }
  }

  function beginMatch(spawn, scoreLimit, isLateJoin) {
    if (!spawn || !Array.isArray(spawn.pos)) return;
    context.player.applyRespawn({
      pos: new Vector3(spawn.pos[0], spawn.pos[1], spawn.pos[2]),
      yaw: Number(spawn.yaw) || 0,
    });
    context.player.setNetworkAlive(true);
    context.player.setNetworkHealth(100);
    context.player.enabled = true;
    context.input.setGameplay(true);
    if (context.hud && context.hud.show) context.hud.show(true);
    if (context.weapon && context.weapon.setVisible) {
      context.weapon.setVisible(true);
    }
    if (context.audio && context.audio.resume) context.audio.resume();
    if (!isLateJoin) {
      selfKills = 0;
      latestSnapshot = null;
      if (flow.remote) flow.remote.clear();
      if (flow.drones) flow.drones.clear();
    }
    flow.state = "live";
    ui.showMatch({ scoreLimit });
    ui.setScreen("live");
    requestLock();
  }

  function open() {
    if (opened) return;
    opened = true;
    singleGame = context.game;
    singleCombat = context.combat;
    singleEnemies = context.enemies;
    flow.remote = createRemotePlayers(context);
    flow.drones = createDroneViews(context, {
      getPlayerPos: (id) => flow.remote.playerPos(id),
    });
    flow.combat = createMpCombat(context);
    context.combat = flow.combat;
    context.enemies = FALLBACKS.enemies();
    context.game = flow;
    context.multiplayer = flow;
    context.player.networkMode = true;
    context.player.enabled = false;
    context.input.setGameplay(false);
    context.input.exitLock();
    hideSinglePlayer();
    hadLock = false;
    unsubLock = context.events.on("input:lock", onLock);
    unloadHandler = () => {
      if (net) net.close();
    };
    window.addEventListener("beforeunload", unloadHandler);

    ui = createMpUi({
      join(name, host) {
        startConnection(name, host);
      },
      start() {
        if (net) net.send(MSG.START);
      },
      rematch() {
        if (net) net.send(MSG.START);
      },
      leave() {
        leaveMatch();
      },
      resume() {
        resumeFromMenu();
      },
      back() {
        exit();
      },
      capture() {
        requestLock();
      },
    });

    flow.state = "connect";
    ui.showConnect(
      t("mp.joinHint", { host: defaultServerHost() }),
    );
  }

  function startConnection(name, host) {
    selfName = (name || t("mp.nameDefault")).slice(0, 16);
    if (net) net.close();
    flow.state = "connecting";
    ui.showConnect(t("mp.connecting"));
    net = createNetClient({
      onMessage: handleMessage,
      onStatus: handleStatus,
    });
    net.connect(buildSocketUrl(host));
  }

  function handleStatus(status) {
    if (!ui) return;
    if (status.status === "open") {
      if (net) net.join(selfName);
      ui.showConnect(t("mp.connectedWaiting"));
    } else if (status.status === "connecting") {
      if (flow.state === "connect" || flow.state === "connecting") {
        ui.showConnect(t("mp.connecting"));
      }
    } else if (status.status === "reconnecting") {
      flow.state = "connecting";
      ui.showConnect(status.message || t("mp.connectionLost"), true);
    } else if (status.status === "error") {
      flow.state = "connect";
      ui.showConnect(status.message || t("mp.couldNotConnect"), true);
    } else if (status.status === "closed" && flow.state !== "connect") {
      flow.state = "connect";
      ui.showConnect(t("mp.connectionClosed"), true);
    }
  }

  function handleMessage(msg) {
    if (!ui) return;
    switch (msg.type) {
      case MSG.WELCOME: {
        const previous = selfId;
        selfId = msg.id;
        hostId = msg.hostId;
        selfName = msg.name;
        names.set(selfId, msg.name);
        if (previous !== selfId && flow.remote) flow.remote.clear();
        flow.state = "lobby";
        if (hostId === selfId) sendColliders();
        break;
      }
      case MSG.LOBBY: {
        lobbyPlayers = msg.players || [];
        names = namesFrom(lobbyPlayers);
        hostId = msg.hostId;
        if (hostId === selfId) sendColliders();
        if (
          flow.state === "connect" ||
          flow.state === "connecting" ||
          flow.state === "lobby"
        ) {
          flow.state = "lobby";
          ui.showLobby(lobbyPlayers, hostId, selfId);
        }
        break;
      }
      case MSG.MATCH_START: {
        lobbyPlayers = msg.players || [];
        names = namesFrom(lobbyPlayers);
        endsAt = msg.endsAt;
        beginMatch(msg.spawn, msg.scoreLimit, false);
        break;
      }
      case MSG.MATCH_INFO: {
        lobbyPlayers = msg.players || [];
        names = namesFrom(lobbyPlayers);
        endsAt = msg.endsAt;
        beginMatch(msg.spawn, msg.scoreLimit, true);
        break;
      }
      case MSG.SNAPSHOT: {
        latestSnapshot = msg;
        serverOffset = msg.t - Date.now();
        endsAt = serverNow() + msg.remaining;
        if (flow.remote) flow.remote.apply(msg, selfId);
        if (flow.drones) flow.drones.apply(msg.drones || []);
        const self = (msg.players || []).find((p) => p.id === selfId);
        if (self) {
          selfKills = self.kills;
          if (flow.state === "live" && self.alive) {
            const dx = self.pos[0] - context.player.pos.x;
            const dz = self.pos[2] - context.player.pos.z;
            if (Math.hypot(dx, dz) > 2.5) {
              context.player.pos.set(self.pos[0], self.pos[1], self.pos[2]);
              context.player.vel.set(0, 0, 0);
            }
          }
        }
        if (context.input.down("scoreboard")) {
          ui.showScoreboard(msg.players || [], selfId);
        } else if (flow.state === "live") {
          ui.hideScoreboard();
        }
        break;
      }
      case MSG.SHOT: {
        if (flow.remote) flow.remote.onShot(msg);
        break;
      }
      case MSG.HIT: {
        context.events.emit("player:hitEnemy", {
          part: msg.part === "head" ? "weak" : "body",
          weak: msg.part === "head",
          killed: !!msg.killed,
        });
        if (msg.killed && flow.combat) flow.combat.stats.kills++;
        break;
      }
      case MSG.DAMAGED: {
        const fromPos = Array.isArray(msg.fromPos)
          ? new Vector3(msg.fromPos[0], msg.fromPos[1], msg.fromPos[2])
          : null;
        context.player.setNetworkHealth(msg.hp, { fromPos });
        break;
      }
      case MSG.DEATH: {
        const killer = msg.killerId
          ? names.get(msg.killerId) || t("mp.playerFallback")
          : t("mp.killerDrone");
        const victim = names.get(msg.victimId) || t("mp.playerFallback");
        ui.addKill(killer, victim, msg.killerId ? "rifle" : "drone");
        if (flow.remote) flow.remote.onDeath(msg);
        if (msg.victimId === selfId) {
          flow.state = "dead";
          respawnAt = msg.respawnAt;
          context.player.setNetworkAlive(false);
          context.input.setGameplay(false);
          context.input.exitLock();
          if (context.weapon && context.weapon.setVisible) {
            context.weapon.setVisible(false);
          }
          ui.showRespawn(msg.killerId ? killer : null);
        }
        break;
      }
      case MSG.RESPAWN: {
        if (flow.remote) flow.remote.setAlive(msg.id, true);
        if (msg.id === selfId) {
          flow.state = "live";
          context.player.applyRespawn({
            pos: new Vector3(msg.pos[0], msg.pos[1], msg.pos[2]),
            yaw: Number(msg.yaw) || 0,
          });
          context.player.setNetworkAlive(true);
          context.player.setNetworkHealth(msg.hp);
          context.player.enabled = true;
          context.input.setGameplay(true);
          if (context.hud && context.hud.show) context.hud.show(true);
          if (context.weapon && context.weapon.setVisible) {
            context.weapon.setVisible(true);
          }
          ui.setScreen("live");
          ui.setCapture(false);
          requestLock();
        }
        break;
      }
      case MSG.DRONE_SPAWN: {
        ui.alert(t("mp.droneAlert"), 3);
        context.events.emit("mp:drone_alert");
        if (flow.drones) flow.drones.onSpawn(msg);
        break;
      }
      case MSG.DRONE_SHOT: {
        if (flow.drones) flow.drones.onShot(msg);
        break;
      }
      case MSG.DRONE_DEATH: {
        if (flow.drones) flow.drones.onDeath(msg);
        if (msg.byId === selfId) {
          context.events.emit("player:hitEnemy", {
            part: "body",
            killed: true,
          });
        }
        break;
      }
      case MSG.MATCH_END: {
        names = namesFrom(msg.players);
        lobbyPlayers = msg.players || [];
        flow.state = "ended";
        context.input.setGameplay(false);
        context.input.exitLock();
        context.player.enabled = false;
        if (context.weapon && context.weapon.setVisible) {
          context.weapon.setVisible(false);
        }
        if (context.hud && context.hud.show) context.hud.show(false);
        if (flow.remote) flow.remote.clear();
        if (flow.drones) flow.drones.clear();
        ui.showResults(msg.players || [], selfId, hostId === selfId, msg.reason);
        break;
      }
      case MSG.LEFT: {
        names.delete(msg.id);
        if (flow.remote) flow.remote.remove(msg.id);
        lobbyPlayers = lobbyPlayers.filter((p) => p.id !== msg.id);
        break;
      }
      case MSG.HOST_CHANGED: {
        hostId = msg.hostId;
        if (hostId === selfId) sendColliders();
        if (flow.state === "lobby") {
          ui.showLobby(lobbyPlayers, hostId, selfId);
        } else if (flow.state === "ended") {
          ui.showResults(lobbyPlayers, selfId, hostId === selfId, "time");
        }
        break;
      }
      case MSG.ERROR: {
        const message =
          msg.message || msg.code || t("mp.connectionError");
        if (flow.state === "connect" || flow.state === "connecting" || flow.state === "lobby") {
          flow.state = "connect";
          ui.showConnect(message, true);
          if (net) net.close();
        } else {
          ui.alert(message, 4);
        }
        break;
      }
      default:
        break;
    }
  }

  function sendFire(origin, dir) {
    if (!net || flow.state !== "live") return;
    const renderTime =
      flow.remote && flow.remote.renderTime > 0
        ? flow.remote.renderTime
        : serverNow();
    net.send(MSG.FIRE, { origin, dir, renderTime });
  }

  function onLock(info) {
    if (!info) return;
    if (info.locked) {
      hadLock = true;
      return;
    }
    if (flow.state === "live" && hadLock) {
      hadLock = false;
      menuGuardUntil = performance.now() + 250;
      openMenu();
    } else {
      hadLock = false;
    }
  }

  function openMenu() {
    if (flow.state !== "live") return;
    flow.state = "menu";
    context.input.setGameplay(false);
    context.player.enabled = false;
    context.input.exitLock();
    ui.showEsc(true);
    ui.setCapture(false);
  }

  function resumeFromMenu() {
    if (flow.state !== "menu") return;
    flow.state = "live";
    context.input.setGameplay(true);
    context.player.enabled = true;
    ui.showEsc(false);
    requestLock();
  }

  function leaveMatch() {
    if (net) {
      try {
        net.send(MSG.LEAVE);
      } catch {}
      net.close();
      net = null;
    }
    exit();
  }

  function exit() {
    if (net) {
      net.close();
      net = null;
    }
    if (ui) {
      ui.destroy();
      ui = null;
    }
    if (flow.remote) {
      flow.remote.clear();
      flow.remote = null;
    }
    if (flow.drones) {
      flow.drones.clear();
      flow.drones = null;
    }
    if (unsubLock) {
      unsubLock();
      unsubLock = null;
    }
    if (unloadHandler) {
      window.removeEventListener("beforeunload", unloadHandler);
      unloadHandler = null;
    }
    opened = false;
    flow.state = "idle";
    hadLock = false;
    latestSnapshot = null;
    lobbyPlayers = [];
    selfKills = 0;
    selfId = 0;
    hostId = 0;
    names = new Map();
    context.game = singleGame || context.game;
    context.combat = singleCombat || context.combat;
    context.enemies = singleEnemies || context.enemies;
    context.multiplayer = flow;
    context.player.networkMode = false;
    context.player.enabled = false;
    context.input.setGameplay(false);
    context.input.exitLock();
    context.player.reset(context.level && context.level.playerStart);
    if (context.hud && context.hud.show) context.hud.show(false);
    if (context.weapon && context.weapon.setVisible) {
      context.weapon.setVisible(false);
    }
    if (context.audio && context.audio.setPaused) {
      context.audio.setPaused(false);
    }
    const objective = document.querySelector(".h-obj");
    if (objective) objective.style.display = "";
    if (singleGame && singleGame.menus) singleGame.menus.show("title");
  }

  function update(dt) {
    if (!opened) return false;
    const inMatch =
      flow.state === "live" ||
      flow.state === "dead" ||
      flow.state === "menu";
    if (!inMatch) return false;

    if (flow.remote) flow.remote.update(dt);
    if (flow.drones) flow.drones.update(dt);

    if (flow.state === "live" && net && net.connected) {
      const now = performance.now();
      if (now - lastStateSent >= 50) {
        lastStateSent = now;
        const player = context.player;
        net.send(MSG.STATE, {
          seq: ++stateSeq,
          pos: [player.pos.x, player.pos.y, player.pos.z],
          yaw: player.yaw,
          pitch: player.pitch,
          flags: {
            crouch: !!player.crouching,
            sprint: !!player.sprinting,
            ads: (player.ads || 0) > 0.5,
          },
        });
      }
    }

    if (flow.state === "live" || flow.state === "dead") {
      const remaining = Math.max(0, endsAt - serverNow());
      ui.setTop({
        remaining,
        kills: selfKills,
        pingMs: net ? net.latency : null,
      });
      const wantsScoreboard = context.input.down("scoreboard");
      if (!wantsScoreboard && flow.state === "live") ui.hideScoreboard();
      if (flow.state === "dead") {
        ui.setRespawnCountdown(Math.max(0, (respawnAt - serverNow()) / 1000));
      }
      if (flow.state === "live" && !context.input.locked) {
        ui.setCapture(true);
      } else {
        ui.setCapture(false);
      }
      if (context.input.pressed("pause")) {
        if (flow.state === "live") openMenu();
        else if (flow.state === "dead") {
          // Dead players can release the mouse but cannot pause the match.
          context.input.exitLock();
        }
      }
    } else if (flow.state === "menu") {
      ui.setCapture(false);
      if (
        context.input.pressed("pause") &&
        performance.now() >= menuGuardUntil
      ) {
        resumeFromMenu();
      }
    }

    return flow.state === "live" || flow.state === "dead";
  }

  return flow;
}
