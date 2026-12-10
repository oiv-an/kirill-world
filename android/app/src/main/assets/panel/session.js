/**
 * Watch session: "Start / +15 / Unlimited / End" buttons
 * and the countdown. Loaded after app.js (uses $, api, sendCommand).
 * On a session.state message app.js writes sessionInfo/sessionRemaining and calls renderSession().
 */

var sessionRemaining = 0;
var sessionInfo = { active: false, unlimited: false };

$("#nowSetTime").addEventListener("submit", async (event) => {
  event.preventDefault();
  const minutes = Number($("#nowMinutes").value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
    alert("Enter a whole number of minutes from 1 to 600");
    return;
  }
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    sendCommand({ type: "session.set-remaining", minutes });
  } catch (error) {
    alert(`Failed to set time: ${error.message}`);
  } finally {
    button.disabled = false;
  }
});

function renderSession() {
  renderNowTime();
  const el = $("#sessionState");
  if (!el) return;
  if (sessionInfo.globalTimer) {
    el.textContent = !sessionInfo.active
      ? "Tablet: time is up"
      : sessionInfo.unlimited
        ? "Tablet: no timer"
        : `Tablet: ${fmtMin(sessionRemaining)} left${sessionInfo.paused ? " · time not running" : " · time running"}`;
    el.className = "session-state on";
  } else if (sessionInfo.musicActive) {
    el.textContent = `♫ Music · timer stopped · video reserve ${sessionInfo.unlimited ? "unlimited" : fmtMin(sessionRemaining)}`;
    el.className = "session-state on";
  } else if (!sessionInfo.active) {
    el.textContent = "session not started";
    el.className = "session-state";
  } else if (sessionInfo.unlimited) {
    el.textContent = "running without limit";
    el.className = "session-state on";
  } else {
    const m = Math.floor(sessionRemaining / 60);
    const s = String(sessionRemaining % 60).padStart(2, "0");
    el.textContent = `${m}:${s} left${sessionInfo.paused ? " · ⏸ paused, time stopped" : ""}`;
    el.className = `session-state on${sessionRemaining <= 300 ? " low" : ""}`;
  }
}

// TabletSession publishes authoritative balances every second.
// Never advance a second clock in the browser, especially after disconnect.

function sessionMinutesValue() {
  return Math.max(1, Number($("#sessionMinutes").value) || 30);
}

$("#sessionStart").onclick = () =>
  sendCommand({ type: "session.start", minutes: sessionMinutesValue() });
$("#sessionExtend").onclick = () =>
  sendCommand({ type: "session.extend", minutes: 15 });
$("#sessionStop").onclick = () => sendCommand({ type: "session.stop" });

// Duration is stored on the tablet: set it once, then just "Start"
$("#sessionMinutes").addEventListener("change", () => {
  api("/settings", {
    method: "PATCH",
    body: JSON.stringify({ sessionMinutes: sessionMinutesValue() }),
  }).catch((err) => console.error(err));
});

api("/state")
  .then((s) => {
    if (s.session) applyDayInfo(s.session);
    if (s.settings && s.settings.sessionMinutes) {
      $("#sessionMinutes").value = s.settings.sessionMinutes;
    }
    if (s.session) {
      sessionInfo = {
        globalTimer: !!s.session.globalTimer,
        active: s.session.active,
        unlimited: s.session.unlimited,
        paused: s.session.paused,
        musicActive: s.session.musicActive,
      };
      sessionRemaining = s.session.remaining || 0;
      renderSession();
    }
  })
  .catch(() => {});

// --- Daily limit ---

var dayInfo = { dayLimit: 0, dayWatched: 0, dayExhausted: false };
var dayInfoReceived = false;

function applyDayInfo(s) {
  dayInfoReceived = true;
  dayInfo = {
    dayLimit: s.dayLimit || 0,
    dayWatched: s.dayWatched || 0,
    dayExhausted: !!s.dayExhausted,
  };
  renderDay();
}

function fmtMin(sec) {
  const m = Math.floor(sec / 60);
  const s = String(Math.floor(sec % 60)).padStart(2, "0");
  return `${m}:${s}`;
}

function renderDay() {
  const el = $("#dayState");
  const top = $("#nowDayTime");
  if (!el) return;
  if (!dayInfoReceived) {
    top.textContent = "Today: loading remaining time…";
    return;
  }
  const { dayLimit, dayWatched, dayExhausted } = dayInfo;
  const online = $("#nowBar").dataset.online === "true";
  top.textContent =
    `Total used today: ${fmtMin(dayWatched)} (min:sec)` +
    (dayLimit > 0
      ? ` · budget ${fmtMin(dayLimit)} · left ${fmtMin(Math.max(0, dayLimit - dayWatched))}${dayExhausted ? " · limit reached" : ""}`
      : "") +
    (!online ? " · offline: last received data" : "");
  top.classList.toggle(
    "low",
    dayLimit > 0 && (dayExhausted || dayLimit - dayWatched <= 300),
  );
  if (!dayLimit) {
    el.textContent = `no limit · watched today ${fmtMin(dayWatched)}`;
    el.className = "session-state";
    $("#dayBarFill").style.width = "0%";
    return;
  }
  const left = Math.max(0, dayLimit - dayWatched);
  el.textContent = dayExhausted
    ? `done for today: ${fmtMin(dayWatched)} of ${fmtMin(dayLimit)}`
    : `today ${fmtMin(dayWatched)} of ${fmtMin(dayLimit)} · left ${fmtMin(left)}`;
  el.className = `session-state on${left <= 300 ? " low" : ""}`;
  $("#dayBarFill").style.width =
    `${Math.min(100, (dayWatched / dayLimit) * 100)}%`;
}

// Daily usage and remaining time always come from the same server snapshot.

$("#dayPlus15").onclick = () =>
  sendCommand({ type: "day.extend", minutes: 15 });
$("#dayPlus30").onclick = () =>
  sendCommand({ type: "day.extend", minutes: 30 });
$("#dayMinus15").onclick = () =>
  sendCommand({ type: "day.extend", minutes: -15 });
$("#dayReset").onclick = () => {
  if (confirm("Reset today's watched time?"))
    sendCommand({ type: "day.reset" });
};

$("#dayLimitInput").addEventListener("change", () => {
  const v = Math.min(
    1440,
    Math.max(1, Number($("#dayLimitInput").value) || 180),
  );
  api("/settings", {
    method: "PATCH",
    body: JSON.stringify({ dailyLimitMinutes: v }),
  }).catch((err) => alert(err.message));
});

api("/state")
  .then((s) => {
    if (s.settings)
      $("#dayLimitInput").value = s.settings.dailyLimitMinutes || 0;
    if (s.session) applyDayInfo(s.session);
  })
  .catch(() => {});
