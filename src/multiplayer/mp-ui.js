// Multiplayer DOM: connect, lobby, in-match HUD, scoreboard and results.
import { defaultServerHost } from "../net/client.js";
import { t } from "../core/i18n.js";

function template() {
  return `
  <div class="mp-dim"></div>

  <section class="mp-screen mp-connect">
    <div class="mp-kicker">${t("mp.kicker")}</div>
    <h2>${t("mp.title")}</h2>
    <p class="mp-sub">${t("mp.sub")}</p>
    <form class="mp-form">
      <label>${t("mp.callsign")}<input class="mp-name" maxlength="16" autocomplete="nickname" spellcheck="false" /></label>
      <label>${t("mp.server")}<input class="mp-host" spellcheck="false" /></label>
      <div class="mp-actions">
        <button class="btn primary" type="submit">${t("mp.join")}</button>
        <button class="btn" type="button" data-act="back">${t("mp.back")}</button>
      </div>
      <p class="mp-status mp-connect-status"></p>
    </form>
  </section>

  <section class="mp-screen mp-lobby">
    <div class="mp-kicker">${t("mp.lobby")} · <span class="mp-lobby-count">0/8</span></div>
    <h2>${t("mp.lobbyTitle")}</h2>
    <ul class="mp-slots"></ul>
    <div class="mp-actions">
      <button class="btn primary" data-act="start">${t("mp.startMatch")}</button>
      <button class="btn" data-act="leave">${t("mp.leave")}</button>
    </div>
    <p class="mp-status mp-lobby-status"></p>
  </section>

  <section class="mp-screen mp-results">
    <div class="mp-kicker">${t("mp.resultsKicker")}</div>
    <h2>${t("mp.resultsTitle")}</h2>
    <p class="mp-result-reason"></p>
    <table class="mp-table mp-result-table">
      <thead><tr><th>${t("mp.tablePlayer")}</th><th>${t("mp.tableKills")}</th><th>${t("mp.tableDeaths")}</th><th>${t("mp.tableScore")}</th></tr></thead>
      <tbody></tbody>
    </table>
    <div class="mp-actions">
      <button class="btn primary" data-act="rematch">${t("mp.rematch")}</button>
      <button class="btn" data-act="leave">${t("mp.leave")}</button>
    </div>
    <p class="mp-status mp-result-status"></p>
  </section>

  <div class="mp-hud">
    <div class="mp-top">
      <span class="mp-timer">10:00</span>
      <span class="mp-score">${t("mp.scoreLine", { n: 25 })}</span>
      <span class="mp-ping">-- ms</span>
    </div>
    <div class="mp-killfeed"></div>
    <div class="mp-alert"></div>
    <div class="mp-capture">${t("mp.capture")}</div>

    <div class="mp-respawn">
      <div class="mp-kicker">${t("mp.respawnKicker")}</div>
      <h3>${t("mp.down")}</h3>
      <p class="mp-killer"></p>
      <p class="mp-countdown"></p>
      <div class="mp-actions">
        <button class="btn" data-act="leave">${t("mp.leaveMatch")}</button>
      </div>
    </div>

    <div class="mp-esc">
      <div class="mp-kicker">${t("mp.escKicker")}</div>
      <h3>${t("mp.escTitle")}</h3>
      <p>${t("mp.escNote")}</p>
      <div class="mp-actions">
        <button class="btn primary" data-act="resume">${t("mp.resume")}</button>
        <button class="btn" data-act="leave">${t("mp.leave")}</button>
      </div>
    </div>

    <div class="mp-scoreboard">
      <h3>${t("mp.scoreboard")}</h3>
      <table class="mp-table mp-score-table">
        <thead><tr><th>${t("mp.tablePlayer")}</th><th>${t("mp.tableKills")}</th><th>${t("mp.tableDeaths")}</th><th>${t("mp.tableScore")}</th><th>${t("mp.tableStatus")}</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </div>
`;
}

function fmtTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function createMpUi(callbacks = {}) {
  const host = document.getElementById("ui") || document.body;
  const root = document.createElement("div");
  root.className = "mp-root";
  root.dataset.screen = "none";
  root.innerHTML = template();
  host.appendChild(root);

  const $ = (selector) => root.querySelector(selector);
  const nameInput = $(".mp-name");
  const hostInput = $(".mp-host");
  const connectStatus = $(".mp-connect-status");
  const lobbyStatus = $(".mp-lobby-status");
  const resultStatus = $(".mp-result-status");
  const lobbyCount = $(".mp-lobby-count");
  const slots = $(".mp-slots");
  const timer = $(".mp-timer");
  const score = $(".mp-score");
  const ping = $(".mp-ping");
  const killfeed = $(".mp-killfeed");
  const alert = $(".mp-alert");
  const killerLine = $(".mp-killer");
  const countdown = $(".mp-countdown");
  const scoreBody = $(".mp-score-table tbody");
  const resultBody = $(".mp-result-table tbody");
  const resultReason = $(".mp-result-reason");
  const startButton = $('[data-act="start"]');
  const rematchButton = $('[data-act="rematch"]');
  const capture = $(".mp-capture");
  let killTimer = null;
  let alertTimer = null;
  let lastTop = "";

  try {
    nameInput.value = localStorage.getItem("saltline.mp.name") || "";
    hostInput.value = localStorage.getItem("saltline.mp.host") || defaultServerHost();
  } catch {
    hostInput.value = defaultServerHost();
  }
  if (!nameInput.value) nameInput.placeholder = t("mp.namePlaceholder");

  function savePrefs() {
    try {
      localStorage.setItem("saltline.mp.name", nameInput.value.slice(0, 16));
      localStorage.setItem("saltline.mp.host", hostInput.value.trim());
    } catch {}
  }

  root.addEventListener("submit", (event) => {
    event.preventDefault();
    savePrefs();
    callbacks.join && callbacks.join(nameInput.value.trim(), hostInput.value.trim());
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button && root.contains(button)) {
      const action = button.dataset.act;
      if (action === "leave" && root.dataset.screen === "live") return;
      if (action && callbacks[action]) callbacks[action]();
      return;
    }
    if (event.target === capture || capture.contains(event.target)) {
      callbacks.capture && callbacks.capture();
    }
  });

  root.addEventListener("keydown", (event) => {
    if (event.code === "Escape" && root.dataset.screen === "connect") {
      callbacks.back && callbacks.back();
    }
  });

  function setScreen(name) {
    root.dataset.screen = name;
    if (name === "live" || name === "dead" || name === "menu") {
      root.classList.add("in-match");
    } else {
      root.classList.remove("in-match");
      root.classList.remove("sb-on");
    }
  }

  function fillTable(body, players, selfId, withStatus) {
    body.textContent = "";
    const sorted = [...players].sort(
      (a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths,
    );
    for (const player of sorted) {
      const row = document.createElement("tr");
      if (player.id === selfId) row.className = "self";
      const values = [player.name, player.kills, player.deaths, player.score];
      if (withStatus) {
        values.push(player.alive ? t("mp.statusUp") : t("mp.statusDown"));
      }
      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.appendChild(cell);
      }
      body.appendChild(row);
    }
  }

  return {
    root,
    setScreen,
    showConnect(message = "", isError = false) {
      setScreen("connect");
      connectStatus.textContent = message;
      connectStatus.classList.toggle("err", !!isError);
    },
    showLobby(players, hostId, selfId) {
      setScreen("lobby");
      lobbyCount.textContent = `${players.length}/8`;
      slots.textContent = "";
      for (let i = 0; i < 8; i++) {
        const li = document.createElement("li");
        const player = players[i];
        if (player) {
          li.textContent = player.name;
          if (player.id === hostId) {
            const badge = document.createElement("b");
            badge.textContent = t("mp.hostBadge");
            li.appendChild(badge);
          }
          if (player.id === selfId) li.classList.add("self");
        } else {
          li.textContent = "—";
          li.classList.add("empty");
        }
        slots.appendChild(li);
      }
      const isHost = hostId === selfId;
      startButton.disabled = !isHost;
      startButton.textContent = isHost
        ? t("mp.startMatch")
        : t("mp.startWaiting");
      lobbyStatus.textContent = isHost
        ? players.length < 2
          ? t("mp.lobbyStatusSolo")
          : t("mp.lobbyStatusAll")
        : t("mp.lobbyStatusGuest");
    },
    showMatch({ scoreLimit } = {}) {
      setScreen("live");
      root.classList.remove("sb-on");
      capture.classList.remove("on");
      score.textContent = t("mp.scoreLine", { n: scoreLimit || 25 });
    },
    showResults(players, selfId, isHost, reason) {
      setScreen("ended");
      fillTable(resultBody, players, selfId, false);
      resultReason.textContent =
        reason === "time" ? t("mp.resultTime") : t("mp.resultScore");
      rematchButton.disabled = !isHost;
      rematchButton.textContent = isHost
        ? t("mp.rematch")
        : t("mp.startWaiting");
      resultStatus.textContent = isHost
        ? t("mp.lobbyStatusHostStart")
        : t("mp.lobbyStatusGuestRematch");
    },
    setTop({ remaining, kills, pingMs }) {
      const text = `${fmtTime(remaining)}|${kills}|${pingMs == null ? "--" : Math.round(pingMs)}`;
      if (text === lastTop) return;
      lastTop = text;
      timer.textContent = fmtTime(remaining);
      score.textContent = t("mp.kills", { n: kills });
      ping.textContent = pingMs == null ? "-- ms" : `${Math.round(pingMs)} ms`;
    },
    addKill(killer, victim, weapon) {
      const row = document.createElement("div");
      const a = document.createElement("b");
      a.textContent = killer || t("mp.killerDrone");
      const arrow = document.createElement("i");
      arrow.textContent = weapon === "drone" ? " ⟶ " : " ⚔ ";
      const b = document.createElement("span");
      b.textContent = victim;
      row.append(a, arrow, b);
      killfeed.appendChild(row);
      while (killfeed.children.length > 5) killfeed.firstChild.remove();
      setTimeout(() => row.remove(), 5000);
    },
    showScoreboard(players, selfId) {
      fillTable(scoreBody, players, selfId, true);
      root.classList.add("sb-on");
    },
    hideScoreboard() {
      root.classList.remove("sb-on");
    },
    showRespawn(killerName) {
      setScreen("dead");
      killerLine.textContent = killerName
        ? t("mp.downedBy", { name: killerName })
        : t("mp.downedByDrone");
      countdown.textContent = t("mp.respawning");
    },
    setRespawnCountdown(seconds) {
      countdown.textContent = t("mp.respawnIn", {
        s: Math.max(0, seconds).toFixed(1),
      });
    },
    showEsc(open) {
      setScreen(open ? "menu" : "live");
    },
    setCapture(show) {
      capture.classList.toggle("on", !!show);
    },
    alert(text, seconds = 3) {
      alert.textContent = text;
      alert.classList.add("on");
      if (alertTimer) clearTimeout(alertTimer);
      alertTimer = setTimeout(() => alert.classList.remove("on"), seconds * 1000);
    },
    setStatus(message, isError) {
      const active =
        root.dataset.screen === "lobby" ? lobbyStatus : connectStatus;
      active.textContent = message || "";
      active.classList.toggle("err", !!isError);
    },
    destroy() {
      if (killTimer) clearTimeout(killTimer);
      if (alertTimer) clearTimeout(alertTimer);
      root.remove();
    },
  };
}
