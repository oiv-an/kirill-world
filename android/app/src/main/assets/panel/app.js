/** Parent panel: collection, moderation, tablet remote control. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let sources = [];
let ws;
let reconnectTimer;
let shutdownRequested = false;

// Battery of the server tablet, independent of whether the child player is open.
let batteryReceivedAt = 0;
function renderBattery(battery, unavailable = "Battery: data unavailable") {
  const status = $("#batteryStatus");
  const warning = $("#batteryWarning");
  const percent = battery?.percent;
  const known = Number.isInteger(percent) && percent >= 0 && percent <= 100;
  const charging = battery?.charging === true;
  const full = battery?.full === true;
  const plugged = battery?.plugged === true;
  const low = known && !charging && !full && percent <= 20;
  const critical = low && percent <= 10;
  status.className = `battery-status${charging || full ? " charging" : critical ? " critical" : low ? " low" : ""}`;
  status.textContent = !known
    ? `🔋 ${unavailable}`
    : `${charging || full ? "⚡" : "🔋"} Tablet battery: ${percent}% · ${charging ? "charging" : full ? "charged" : plugged ? "plugged in, not charging" : "not charging"}`;
  warning.hidden = !low;
  warning.className = `battery-warning${critical ? " critical" : ""}`;
  const text = low
    ? `${critical ? "Critically low battery" : "Low tablet battery"}: ${percent}%. ${plugged ? "Power is connected but not charging. Check the cable and adapter." : "Connect the charger."}`
    : "";
  // Do not make the screen reader repeat an unchanged warning on every heartbeat.
  if (warning.textContent !== text) warning.textContent = text;
  setBatteryAlert(low ? percent : null, charging || full);
}

// Battery favicon: at <=20% without charging it blinks red, and so does the tab title.
const BASE_TITLE = document.title;
let batteryAlertPercent = null;
let batteryCharging = false;
let batteryBlinkOn = false;
const faviconLink = (() => {
  const l = document.createElement("link");
  l.rel = "icon";
  document.head.appendChild(l);
  return l;
})();
function drawFavicon(percent, color, blank = false) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (!blank) {
    g.fillStyle = "#222";
    g.fillRect(22, 2, 20, 8);
    g.fillRect(8, 8, 48, 54);
    g.fillStyle = "#fff";
    g.fillRect(13, 13, 38, 44);
    const p = Number.isInteger(percent) ? Math.max(4, percent) : 100;
    const h = Math.round((44 * p) / 100);
    g.fillStyle = color;
    g.fillRect(13, 13 + 44 - h, 38, h);
    if (Number.isInteger(percent) && batteryAlertPercent !== null) {
      g.fillStyle = "#000";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(percent), 32, 38);
    }
  } else {
    g.fillStyle = "#d32f2f";
    g.beginPath();
    g.arc(32, 32, 28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.font = "bold 44px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("!", 32, 35);
  }
  faviconLink.href = c.toDataURL("image/png");
}
function setBatteryAlert(percent, charging) {
  batteryAlertPercent = percent;
  batteryCharging = charging;
  if (percent === null) {
    document.title = BASE_TITLE;
    drawFavicon(null, charging ? "#2e9d4f" : "#4caf50");
  }
}
setInterval(() => {
  if (batteryAlertPercent === null) return;
  batteryBlinkOn = !batteryBlinkOn;
  drawFavicon(batteryAlertPercent, "#d32f2f", batteryBlinkOn);
  document.title = batteryBlinkOn
    ? `🔴 Battery ${batteryAlertPercent}%, charge it!`
    : BASE_TITLE;
}, 800);
drawFavicon(null, "#4caf50");
function receiveBattery(battery) {
  batteryReceivedAt = Date.now();
  renderBattery(battery);
}
setInterval(() => {
  if (batteryReceivedAt && Date.now() - batteryReceivedAt > 45000) {
    batteryReceivedAt = 0;
    renderBattery(null, "Battery: no fresh data, check the connection");
  }
}, 5000);

// --- Helpers ---

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function showMessage(el, text, kind = "ok") {
  el.textContent = text;
  el.className = `message show ${kind}`;
  if (kind === "ok") {
    setTimeout(() => el.classList.remove("show"), 4000);
  }
}

const TYPE_LABEL = { channel: "channel", playlist: "playlist", video: "video" };
const STATUS_LABEL = {
  approved: "approved",
  pending: "pending approval",
  blocked: "hidden",
  unavailable: "unavailable",
};

// --- Tabs ---

$$("nav.tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$("nav.tabs button").forEach((b) => b.classList.remove("active"));
    $$(".view").forEach((v) => v.classList.remove("active"));
    btn.classList.add("active");
    $(`#view-${btn.dataset.view}`).classList.add("active");
    onViewOpened(btn.dataset.view);
  });
});

function openView(view) {
  $(`nav.tabs button[data-view="${view}"]`)?.click();
}

// Banner on the Sources tab when the tablet has no YouTube key at all
api("/state")
  .then((s) => {
    const b = $("#youtubeKeyBanner");
    if (b && s.youtubeKey) b.style.display = s.youtubeKey.set ? "none" : "";
  })
  .catch(() => {});
$("#youtubeKeyBannerBtn")?.addEventListener("click", () =>
  openView("settings"),
);

function onViewOpened(view) {
  if (view === "playlists") window.loadPlaylists();
  if (view === "pending") loadPending();
  if (view === "videos") loadVideos();
  if (view === "problems") loadProblems();
  if (view === "watched") loadWatched();
  if (view === "offline") window.loadOffline();
  if (view === "settings") loadSettings();
}

// --- Sources ---

const pendingSourceToggles = new Set();

function renderSourceAvailability(source) {
  const card = Array.from($("#sourceList").children).find(
    (el) => el.dataset.id === source.id,
  );
  if (!card) return;
  card.classList.toggle("is-blocked", !!source.blocked);
  card.querySelector(".source-status").textContent = source.blocked
    ? "Disabled"
    : "Enabled";
  const btn = card.querySelector('[data-act="toggle-source"]');
  const pending = pendingSourceToggles.has(source.id);
  btn.disabled = pending;
  btn.classList.toggle("primary", !!source.blocked);
  btn.classList.toggle("danger", !source.blocked);
  btn.textContent = pending ? "Saving…" : source.blocked ? "Enable" : "Disable";
  btn.setAttribute(
    "aria-label",
    `${source.blocked ? "Enable" : "Disable"} source "${source.title}"`,
  );
  btn.title = source.blocked
    ? "Restore the source without changing video moderation"
    : "Hide the source's videos from the feed, random mode and playlists without deleting them";
}

async function loadState() {
  const state = await api("/state");
  renderStats(state.stats);
  updateBadges(state.stats);
  return state;
}

function renderStats(stats) {
  $("#stats").innerHTML = [
    { label: "sources", value: stats.sources },
    { label: "available to child", value: stats.approved },
    { label: "pending approval", value: stats.pending },
    { label: "hidden", value: stats.blocked },
    { label: "unavailable", value: stats.unavailable },
  ]
    .map(
      (s) =>
        `<div class="stat"><div class="value">${s.value}</div><div class="label">${s.label}</div></div>`,
    )
    .join("");
}

function updateBadges(stats) {
  const pendingBadge = $("#pendingBadge");
  pendingBadge.textContent = stats.pending;
  pendingBadge.hidden = stats.pending === 0;

  const problems = stats.unavailable;
  const problemsBadge = $("#problemsBadge");
  problemsBadge.textContent = problems;
  problemsBadge.hidden = problems === 0;
}

async function loadSources() {
  sources = await api("/sources");
  const list = $("#sourceList");

  if (!sources.length) {
    list.innerHTML =
      '<div class="empty">Nothing added yet. Paste a channel, playlist or video link.</div>';
    return;
  }

  list.innerHTML = sources
    .map(
      (s) => `
    <div class="source${s.blocked ? " is-blocked" : ""}" data-id="${s.id}" title="Open source">
      <img src="${s.thumbnail || ""}" alt="" onerror="this.style.visibility='hidden'" />
      <div class="source-info">
        <div class="source-title">${escapeHtml(s.title)}</div>
        <div class="source-meta">
          <span class="source-status"></span>
          <span class="type-tag ${s.type}">${TYPE_LABEL[s.type] || s.type}</span>
          <span>${escapeHtml(s.category)}</span>
          <span>${s.counts.approved} approved</span>
          <span>${s.counts.showing ?? "—"} in feed · ${s.counts.watched ?? 0} watched</span>
          ${s.counts.pending ? `<span style="color:var(--warn)">${s.counts.pending} pending</span>` : ""}
          ${s.counts.unavailable ? `<span style="color:var(--muted)">${s.counts.unavailable} unavailable</span>` : ""}
          <span>${s.moderation === "review" ? "moderated" : "auto"}</span>
        </div>
        ${s.lastError ? `<div class="source-error">${escapeHtml(s.lastError)}</div>` : ""}
      </div>
      <div class="source-actions">
        <button class="small source-toggle" data-act="toggle-source"></button>
        <label class="source-batch">Batch:
          <input type="number" min="1" max="1000" step="1" value="${s.batchSize >= 1 ? s.batchSize : 10}" data-saved="${s.batchSize >= 1 ? s.batchSize : 10}" aria-label="Batch size" title="1 to 1000 videos at a time (0 not allowed). Saved automatically" />
          <span class="batch-status" aria-live="polite"></span>
        </label>
        <button class="small" data-act="open">Open videos →</button>
        <button class="small" data-act="toggle-mod">${s.moderation === "review" ? "Disable moderation" : "Enable moderation"}</button>
        <button class="small" data-act="refresh">Refresh</button>
        <button class="small danger" data-act="delete">Delete</button>
      </div>
    </div>`,
    )
    .join("");
  sources.forEach(renderSourceAvailability);

  // Fill the source filter on the "All videos" tab
  const filter = $("#videoSourceFilter");
  filter.innerHTML =
    '<option value="">All sources</option>' +
    sources
      .map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`)
      .join("");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

$("#sourceList").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) {
    if (e.target.closest("input, label")) return;
    // Click on the card itself: open the source
    const card = e.target.closest(".source");
    if (card) openSource(card.dataset.id);
    return;
  }
  const id = btn.closest(".source").dataset.id;
  const source = sources.find((s) => s.id === id);
  const act = btn.dataset.act;
  if (!source) return;
  if (act === "open") {
    openSource(id);
    return;
  }
  if (act === "toggle-source") {
    if (pendingSourceToggles.has(id)) return;
    pendingSourceToggles.add(id);
    renderSourceAvailability(source);
    try {
      const updated = await api(`/sources/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ blocked: !source.blocked }),
      });
      const current = sources.find((s) => s.id === id);
      if (current) Object.assign(current, updated);
    } catch (err) {
      showMessage(
        $("#sourcesMessage"),
        `«${source.title}»: ${err.message}`,
        "err",
      );
    } finally {
      pendingSourceToggles.delete(id);
      // Change only the status and the button: the list does not jump, neighbouring buttons stay usable.
      renderSourceAvailability(sources.find((s) => s.id === id) || source);
    }
    return;
  }

  btn.disabled = true;
  try {
    if (act === "delete") {
      if (!confirm(`Delete "${source.title}" with all its videos?`)) return;
      await api(`/sources/${id}`, { method: "DELETE" });
    } else if (act === "refresh") {
      btn.textContent = "Refreshing...";
      await api(`/sources/${id}/refresh`, { method: "POST" });
    } else if (act === "toggle-mod") {
      await api(`/sources/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          moderation: source.moderation === "review" ? "auto" : "review",
        }),
      });
    }
    await Promise.all([loadSources(), loadState()]);
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Batch saves by itself: on change (Enter/arrows/blur) and when the mouse leaves the field.
async function saveBatch(input) {
  const status = input.parentElement.querySelector(".batch-status");
  const value = input.value.trim();
  if (value === input.dataset.saved || input.dataset.saving === value) return;
  if (!value || !input.checkValidity()) {
    status.textContent = "✗ 1–1000";
    status.className = "batch-status err";
    return;
  }
  const id = input.closest(".source").dataset.id;
  input.dataset.saving = value;
  status.textContent = "…";
  status.className = "batch-status";
  try {
    const updated = await api(`/sources/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ batchSize: Number(value) }),
    });
    const current = sources.find((s) => s.id === id);
    if (current) Object.assign(current, updated);
    input.dataset.saved = value;
    status.textContent = "✓ saved";
    status.className = "batch-status ok";
    clearTimeout(input._statusTimer);
    input._statusTimer = setTimeout(() => {
      status.textContent = "✓";
    }, 2500);
    loadSources().catch(() => {});
  } catch (err) {
    status.textContent = "✗ " + err.message;
    status.className = "batch-status err";
  } finally {
    delete input.dataset.saving;
  }
}

$("#sourceList").addEventListener("change", (e) => {
  if (e.target.matches(".source-batch input")) saveBatch(e.target);
});
$("#sourceList").addEventListener("mouseout", (e) => {
  const input = e.target.closest?.(".source-batch input");
  if (input && !input.contains(e.relatedTarget)) saveBatch(input);
});
$("#sourceList").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches(".source-batch input"))
    saveBatch(e.target);
});

$("#addBtn").addEventListener("click", async () => {
  const url = $("#urlInput").value.trim();
  const msg = $("#addMessage");
  if (!url) return;

  const btn = $("#addBtn");
  btn.disabled = true;
  btn.textContent = "Loading...";

  try {
    const result = await api("/sources", {
      method: "POST",
      body: JSON.stringify({
        url,
        category: $("#categoryInput").value,
        moderation: $("#moderationInput").value,
        limit: $("#limitInput").value,
      }),
    });

    const parts = [
      `Added: ${result.source.title} — ${result.result.added} videos`,
    ];
    if (result.result.pending)
      parts.push(`${result.result.pending} pending approval`);
    const warnings = result.warnings || [];

    showMessage(
      msg,
      parts.join(", ") + (warnings.length ? `. ${warnings.join("; ")}` : ""),
      warnings.length ? "warn" : "ok",
    );

    $("#urlInput").value = "";
    await Promise.all([loadSources(), loadState()]);
  } catch (err) {
    showMessage(msg, err.message, "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "Add";
  }
});

$("#urlInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("#addBtn").click();
});

$("#refreshAllBtn").addEventListener("click", async () => {
  const btn = $("#refreshAllBtn");
  btn.disabled = true;
  btn.textContent = "Refreshing all sources...";
  try {
    await api("/refresh", { method: "POST" });
    await Promise.all([loadSources(), loadState()]);
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Refresh all sources";
  }
});

// --- Source page ---
let selectedSourceId = null;
let sourceVideos = [];
let sourceRequest = 0;

function sourceYoutubeUrl(s) {
  const id = encodeURIComponent(s.externalId);
  if (s.type === "channel") return `https://www.youtube.com/channel/${id}`;
  if (s.type === "playlist")
    return `https://www.youtube.com/playlist?list=${id}`;
  if (s.type === "video") return `https://www.youtube.com/watch?v=${id}`;
  return null;
}

async function openSource(id) {
  selectedSourceId = id;
  const request = ++sourceRequest;
  const s = sources.find((s) => s.id === id);
  if (!s) return;
  sourceVideos = [];
  $("#sourceList").hidden = true;
  $("#sourceDetail").hidden = false;
  $("#sdTitle").textContent = s.title;
  $("#sdThumb").src = s.thumbnail || "";
  $("#sdThumb").hidden = !s.thumbnail;
  $("#sdMeta").textContent =
    `${TYPE_LABEL[s.type] || s.type} · ${s.counts.total} videos${s.blocked ? " · source blocked" : ""}`;
  const url = sourceYoutubeUrl(s);
  $("#sdYoutube").hidden = !url;
  if (url) $("#sdYoutube").href = url;
  $("#sdBlock").textContent = s.blocked
    ? "↩ Unblock source"
    : "🚫 Block source";
  $("#sdPlay").disabled = true;
  $("#sdMessage").className = "message";
  $("#sdGrid").textContent = "Loading…";
  try {
    const videos = await api(`/videos?sourceId=${encodeURIComponent(id)}`);
    if (request !== sourceRequest) return;
    sourceVideos = videos;
    $("#sdPlay").disabled =
      s.blocked || !videos.some((v) => v.status === "approved");
    renderVideos($("#sdGrid"), videos, (v) => {
      const play =
        (!s.blocked && v.status === "approved"
          ? '<button class="small primary" data-act="play">▶ Play for child</button>'
          : "") + OFFLINE_BTN;
      const status =
        v.status === "unavailable"
          ? ""
          : v.status === "blocked"
            ? '<button class="small" data-act="approve">Restore</button>'
            : '<button class="small danger" data-act="block">Hide</button>';
      return play + status;
    });
    if (s.blocked)
      showMessage(
        $("#sdMessage"),
        "The source is hidden from the child's feed and playlists. The current video may be finished. Unblock the source to play it.",
        "warn",
      );
    else if (videos.length < s.counts.total)
      showMessage(
        $("#sdMessage"),
        `Showing ${videos.length} of ${s.counts.total} videos.`,
        "warn",
      );
  } catch (err) {
    if (request !== sourceRequest) return;
    $("#sdGrid").textContent = "Failed to load videos";
    showMessage($("#sdMessage"), err.message, "err");
  }
}

$("#sdBack").onclick = () => {
  selectedSourceId = null;
  sourceRequest++;
  $("#sourceDetail").hidden = true;
  $("#sourceList").hidden = false;
};

function playSourceVideo(v) {
  if (!v || !ws || ws.readyState !== WebSocket.OPEN) {
    showMessage($("#sdMessage"), "No connection to the tablet", "err");
    return;
  }
  sendCommand({ type: "player.play", videoId: v.videoId, title: v.title });
  showMessage(
    $("#sdMessage"),
    `Command to play "${v.title}" sent. Time limits unchanged.`,
  );
}

$("#sdPlay").onclick = () =>
  playSourceVideo(sourceVideos.find((v) => v.status === "approved"));
$("#sdGrid").onclick = async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const v = sourceVideos.find(
    (v) => v.videoId === btn.closest(".video-card").dataset.id,
  );
  if (!v) return;
  if (btn.dataset.act === "play") return playSourceVideo(v);
  if (btn.dataset.act === "offline")
    return window.queueOffline(v.videoId, v.title, btn);
  btn.disabled = true;
  const id = selectedSourceId;
  try {
    await setVideoStatus(
      v.videoId,
      btn.dataset.act === "approve" ? "approved" : "blocked",
    );
    await Promise.all([loadSources(), loadState()]);
    if (id === selectedSourceId) await openSource(id);
  } catch (err) {
    showMessage($("#sdMessage"), err.message, "err");
  } finally {
    btn.disabled = false;
  }
};
$("#sdBlock").onclick = async () => {
  const id = selectedSourceId;
  const s = sources.find((s) => s.id === id);
  if (!s) return;
  if (
    !s.blocked &&
    !confirm(
      `Block "${s.title}"? Videos of this source disappear from the feed and playlists, including copies in other sources. The child finishes the current video.`,
    )
  )
    return;
  const btn = $("#sdBlock");
  btn.disabled = true;
  try {
    await api(`/sources/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ blocked: !s.blocked }),
    });
    await Promise.all([loadSources(), loadState()]);
    if (id === selectedSourceId) await openSource(id);
  } catch (err) {
    showMessage($("#sdMessage"), err.message, "err");
  } finally {
    btn.disabled = false;
  }
};

// --- Video cards ---

const OFFLINE_BTN =
  '<button class="small" data-act="offline" title="Download to the tablet to watch without internet">⬇ Download</button>';

function videoCard(v, actions) {
  const source = sources.find((s) => s.id === v.sourceId);
  return `
    <div class="video-card" data-id="${v.videoId}">
      <div class="thumb-wrap">
        <a href="https://www.youtube.com/watch?v=${v.videoId}" target="_blank" rel="noopener" title="Open on YouTube">
          <img src="${v.thumbnail}" alt="" loading="lazy" />
          <span class="yt-open">▶ YouTube</span>
        </a>
        ${v.duration ? `<span class="duration">${formatDuration(v.duration)}</span>` : ""}
        ${v.watchedAt ? '<span class="watched-mark">watched</span>' : ""}
      </div>
      <div class="video-body">
        <div class="video-title">${escapeHtml(v.title)}</div>
        <div class="video-source">${escapeHtml(source?.title || "")}</div>
        <span class="status-line ${v.status}">${STATUS_LABEL[v.status]}</span>
        <div class="video-actions">${actions(v)}</div>
      </div>
    </div>`;
}

function renderVideos(container, videos, actions) {
  if (!videos.length) {
    container.innerHTML = '<div class="empty">Nothing here</div>';
    return;
  }
  container.innerHTML = videos.map((v) => videoCard(v, actions)).join("");
}

async function setVideoStatus(videoId, status) {
  await api(`/videos/${videoId}/status`, {
    method: "POST",
    body: JSON.stringify({ status }),
  });
}

// --- Pending approval ---

async function loadPending() {
  const videos = await api("/videos?status=pending");
  renderVideos(
    $("#pendingGrid"),
    videos,
    () => `
      <button class="small primary" data-act="approve">Allow</button>
      <button class="small danger" data-act="block">Hide</button>`,
  );
}

$("#pendingGrid").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const videoId = btn.closest(".video-card").dataset.id;
  btn.disabled = true;
  try {
    await setVideoStatus(
      videoId,
      btn.dataset.act === "approve" ? "approved" : "blocked",
    );
    await Promise.all([loadPending(), loadState()]);
  } catch (err) {
    alert(err.message);
    btn.disabled = false;
  }
});

$("#approveAllBtn").addEventListener("click", async () => {
  if (!confirm("Allow all videos in the list for the child?")) return;
  await api("/videos/approve-all", { method: "POST", body: "{}" });
  await Promise.all([loadPending(), loadState()]);
});

// --- Watched: only the parent can return a video to the child queue. ---
let watchedOffset = 0;
async function loadWatched(append = false) {
  if (!append) {
    watchedOffset = 0;
    $("#watchedGrid").innerHTML = "";
  }
  const videos = await api(`/videos?watched=true&offset=${watchedOffset}`);
  const html = videos
    .map((v) =>
      videoCard(
        v,
        () =>
          '<button class="small" data-act="reset-watched">Return to queue</button>',
      ),
    )
    .join("");
  if (!append && !videos.length)
    $("#watchedGrid").innerHTML =
      '<div class="empty">No watched videos yet.</div>';
  else $("#watchedGrid").insertAdjacentHTML("beforeend", html);
  watchedOffset += videos.length;
  $("#watchedMore").hidden = videos.length < 100;
}
$("#watchedMore").onclick = async () => {
  const btn = $("#watchedMore");
  btn.disabled = true;
  try {
    await loadWatched(true);
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
};
$("#watchedGrid").onclick = async (e) => {
  const btn = e.target.closest('[data-act="reset-watched"]');
  if (
    !btn ||
    !confirm(
      "Return the video to the queue? The child can watch it again when its batch comes up.",
    )
  )
    return;
  btn.disabled = true;
  try {
    await api(
      `/videos/${encodeURIComponent(btn.closest(".video-card").dataset.id)}/reset-watched`,
      { method: "POST", body: "{}" },
    );
    await Promise.all([loadWatched(), loadSources(), loadState()]);
  } catch (err) {
    alert(err.message);
    btn.disabled = false;
  }
};

// --- All videos ---

async function loadVideos() {
  const params = new URLSearchParams();
  const status = $("#videoStatusFilter").value;
  const sourceId = $("#videoSourceFilter").value;
  const q = $("#videoSearch").value.trim();
  if (status) params.set("status", status);
  if (sourceId) params.set("sourceId", sourceId);
  if (q) params.set("q", q);

  const videos = await api(`/videos?${params}`);
  renderVideos($("#videoGrid"), videos, (v) => {
    const buttons = [];
    if (v.status !== "approved" && v.status !== "unavailable") {
      buttons.push(
        '<button class="small primary" data-act="approve">Allow</button>',
      );
    }
    if (v.status !== "blocked") {
      buttons.push(
        '<button class="small danger" data-act="block">Hide</button>',
      );
    }
    if (v.status === "approved") {
      buttons.push('<button class="small" data-act="play">Play</button>');
    }
    if (v.status !== "unavailable") {
      buttons.push(
        '<button class="small" data-act="addpl">+ to playlist</button>',
      );
    }
    buttons.push(OFFLINE_BTN);
    return buttons.join("");
  });
}

$("#videoGrid").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const card = btn.closest(".video-card");
  const videoId = card.dataset.id;

  if (btn.dataset.act === "addpl") {
    window.addToPlaylist(videoId, btn);
    return;
  }
  if (btn.dataset.act === "offline") {
    window.queueOffline(
      videoId,
      card.querySelector(".video-title").textContent,
      btn,
    );
    return;
  }

  if (btn.dataset.act === "play") {
    const title = card.querySelector(".video-title").textContent;
    sendCommand({ type: "player.play", videoId, title });
    btn.textContent = "Sent";
    setTimeout(() => (btn.textContent = "Play"), 1500);
    return;
  }

  btn.disabled = true;
  try {
    await setVideoStatus(
      videoId,
      btn.dataset.act === "approve" ? "approved" : "blocked",
    );
    await Promise.all([loadVideos(), loadState()]);
  } catch (err) {
    alert(err.message);
    btn.disabled = false;
  }
});

let searchTimer;
$("#videoSearch").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadVideos, 300);
});
$("#videoStatusFilter").addEventListener("change", loadVideos);
$("#videoSourceFilter").addEventListener("change", loadVideos);

// --- Problems ---

async function loadProblems() {
  const videos = await api("/videos?status=unavailable");
  renderVideos(
    $("#problemsGrid"),
    videos,
    (v) =>
      `<a href="https://youtube.com/watch?v=${v.videoId}" target="_blank" style="flex:1">
         <button class="small" style="width:100%">Open on YouTube</button>
       </a>`,
  );
}

// --- Settings ---

async function loadSettings() {
  const state = await api("/state");
  $("#sortOrder").value = state.settings.feedSortOrder;
  $("#childLanguage").value = state.settings.childLanguage || "ru";
  $("#dailyLimit").value = state.settings.dailyLimitMinutes;
  $("#switchLock").value = state.settings.switchLockSeconds ?? 60;
  $("#settingsSessionMinutes").value = state.settings.sessionMinutes || 30;

  const d = state.session || {};
  const m = (sec) => Math.floor((sec || 0) / 60);
  $("#settingsDayInfo").textContent = d.dayLimit
    ? `Watched today ${m(d.dayWatched)} of ${m(d.dayLimit)} min` +
      (d.dayExtra ? ` (including ${m(d.dayExtra)} min added)` : "") +
      (d.dayExhausted ? " — done for today" : "")
    : `Watched today ${m(d.dayWatched)} min`;

  renderYoutubeKey(state.youtubeKey);

  $("#connectionInfo").innerHTML = `
    The panel runs on the tablet itself: <b>${location.hostname}:${location.port || 80}</b><br />
    YouTube API quota used: ${state.quotaUsed} of 10000 units.`;
}

$("#saveSettingsBtn").addEventListener("click", async () => {
  try {
    await api("/settings", {
      method: "PATCH",
      body: JSON.stringify({
        feedSortOrder: $("#sortOrder").value,
        childLanguage: $("#childLanguage").value,
        dailyLimitMinutes: $("#dailyLimit").value,
        switchLockSeconds: $("#switchLock").value,
        sessionMinutes: $("#settingsSessionMinutes").value,
      }),
    });
    // The same values are shown on the "Remote" tab
    if ($("#dayLimitInput")) $("#dayLimitInput").value = $("#dailyLimit").value;
    if ($("#sessionMinutes"))
      $("#sessionMinutes").value = $("#settingsSessionMinutes").value;
    await loadSettings();
    showMessage($("#settingsMessage"), "Saved", "ok");
  } catch (err) {
    showMessage($("#settingsMessage"), err.message, "err");
  }
});

// --- YouTube key ---

function renderYoutubeKey(k) {
  const el = $("#youtubeKeyStatus");
  if (!el || !k) return;
  if (k.own) {
    el.innerHTML = `✅ Your key is saved (<code>${k.masked}</code>). Channels and playlists update automatically.`;
  } else if (k.builtIn) {
    el.innerHTML =
      "✅ A built-in key is used. You can paste your own key to replace it.";
  } else {
    el.innerHTML =
      "⚠️ <b>No key yet.</b> Without it KidTube cannot add or refresh channels and playlists. " +
      "Follow the guide below — it takes about 5 minutes and is free.";
    $("#youtubeKeyGuide").open = true;
  }
  $("#youtubeKeyRemoveBtn").style.display = k.own ? "" : "none";
  const banner = $("#youtubeKeyBanner");
  if (banner) banner.style.display = k.set ? "none" : "";
}

async function saveYoutubeKey(key) {
  const msg = $("#youtubeKeyMessage");
  const btn = $("#youtubeKeySaveBtn");
  btn.disabled = true;
  showMessage(
    msg,
    key ? "Checking the key with Google..." : "Removing...",
    "warn",
  );
  try {
    const r = await api("/youtube/key", {
      method: "POST",
      body: JSON.stringify({ key }),
    });
    $("#youtubeKeyInput").value = "";
    renderYoutubeKey(r.youtubeKey);
    showMessage(msg, key ? "The key works and is saved" : "Key removed", "ok");
  } catch (err) {
    showMessage(msg, err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

$("#youtubeKeySaveBtn").addEventListener("click", () => {
  const key = $("#youtubeKeyInput").value.trim();
  if (!key)
    return showMessage($("#youtubeKeyMessage"), "Paste the key first", "err");
  saveYoutubeKey(key);
});
$("#youtubeKeyRemoveBtn").addEventListener("click", () => {
  if (confirm("Remove the YouTube key from this tablet?")) saveYoutubeKey("");
});

// --- Collection file ---

$("#collectionImportBtn").addEventListener("click", () =>
  $("#collectionImportFile").click(),
);
$("#collectionImportFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const msg = $("#collectionMessage");
  try {
    const text = await file.text();
    try {
      JSON.parse(text);
    } catch {
      throw new Error("This is not a KidTube collection file");
    }
    if (
      !confirm(
        `Replace the current collection with "${file.name}"? The current one stays in the backups.`,
      )
    )
      return;
    const r = await api("/backups/import", { method: "POST", body: text });
    showMessage(
      msg,
      `Loaded: ${r.sources} channels/sources, ${r.videos} videos, ${r.playlists} playlists`,
      "ok",
    );
    loadSettings();
  } catch (err) {
    showMessage(msg, err.message, "err");
  }
});

// --- Remote ---

// Quick "music <-> last video" switch with one header button.
function renderModeToggle() {
  const btn = $("#modeToggle");
  if (!btn) return;
  btn.textContent = sessionInfo?.musicActive
    ? "▶ Back to video"
    : "♫ Play music";
  btn.classList.toggle("on", !!sessionInfo?.musicActive);
}
$("#modeToggle")?.addEventListener("click", () =>
  sendCommand({ type: "mode.toggle" }),
);

function sendCommand(payload) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  } else {
    alert("No connection to the server");
  }
}

$("#ctlPause").onclick = () => sendCommand({ type: "player.pause" });
function resumeFromPanel() {
  if (!sessionInfo.active && !sessionInfo.musicActive) {
    alert(
      'Time is up. Enter extra minutes and press "Add and continue" in the top panel.',
    );
    return;
  }
  sendCommand({ type: "player.resume" });
}
$("#ctlResume").onclick = resumeFromPanel;
$("#nowAddTime").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("#nowAddMinutes");
  const minutes = Number(input.value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
    alert("Enter a whole number of minutes from 1 to 600.");
    input.focus();
    return;
  }
  if ($("#nowAdd15").disabled) return;
  sendCommand({ type: "session.grant", minutes });
});
$("#ctlNext").onclick = () => sendCommand({ type: "player.next" });
$("#ctlPrev").onclick = () => sendCommand({ type: "player.prev" });
$("#ctlStop").onclick = () => sendCommand({ type: "player.stop" });
$("#ctlFeed").onclick = () => sendCommand({ type: "ui.showFeed" });
$("#ctlGames").onclick = () => sendCommand({ type: "app.games" });
$("#ctlLock").onclick = () => sendCommand({ type: "screen.lock" });
$("#ctlUnlock").onclick = () => sendCommand({ type: "screen.unlock" });

function setVolumeControls(value, editing = null) {
  const volume = Math.max(0, Math.min(100, Number(value) || 0));
  if (editing !== $("#ctlVolume")) $("#ctlVolume").value = volume;
  if (editing !== $("#nowVolume")) $("#nowVolume").value = volume;
  $("#volumeValue").textContent = volume;
  $("#nowVolumeValue").textContent = `${volume}%`;
}

["#ctlVolume", "#nowVolume"].forEach((selector) => {
  const input = $(selector);
  input.addEventListener("input", () => setVolumeControls(input.value, input));
  input.addEventListener("change", () => {
    if (input.disabled) return;
    const volume = Number(input.value);
    setVolumeControls(volume);
    sendCommand({ type: "player.volume", volume });
  });
});

// Track position is separate from the allowed watch timer.
let nowSeekState = { videoId: "", online: false, position: 0, duration: 0 };
let nowSeekEditingId = null;
let nowSeekPending = null;

function showSeekPosition(position, duration) {
  $("#nowSeekTime").textContent =
    `${formatDuration(position)} / ${formatDuration(duration)}`;
  $("#nowSeek").setAttribute(
    "aria-valuetext",
    `${formatDuration(position)} of ${formatDuration(duration)}`,
  );
}

function renderNowSeek(state) {
  const previousId = nowSeekState.videoId;
  const duration = Math.max(0, Math.floor(Number(state.duration) || 0));
  const position = Math.max(
    0,
    Math.min(duration, Math.floor(Number(state.position) || 0)),
  );
  nowSeekState = {
    videoId: state.videoId || "",
    online: !!state.online,
    position,
    duration,
  };
  const input = $("#nowSeek");
  const enabled = nowSeekState.online && !!nowSeekState.videoId && duration > 0;
  input.disabled = !enabled;
  $("#nowRestart").disabled = !enabled;
  if (previousId !== nowSeekState.videoId || !enabled) nowSeekPending = null;
  if (nowSeekEditingId === nowSeekState.videoId && enabled) return;
  input.max = duration;
  if (
    nowSeekPending &&
    (Date.now() > nowSeekPending.until ||
      Math.abs(position - nowSeekPending.position) <= 3)
  ) {
    nowSeekPending = null;
  }
  const shown = nowSeekPending ? nowSeekPending.position : position;
  input.value = shown;
  showSeekPosition(shown, duration);
}

function seekFromPanel(position, videoId = nowSeekState.videoId) {
  if ($("#nowSeek").disabled || !videoId || videoId !== nowSeekState.videoId)
    return;
  if (ws?.readyState !== WebSocket.OPEN) {
    alert("No connection to the server");
    return;
  }
  const target = Math.max(
    0,
    Math.min(nowSeekState.duration, Math.floor(Number(position) || 0)),
  );
  sendCommand({ type: "player.seek", videoId, position: target });
  nowSeekPending = { position: target, until: Date.now() + 4000 };
  $("#nowSeek").value = target;
  showSeekPosition(target, nowSeekState.duration);
}

$("#nowSeek").addEventListener("pointerdown", () => {
  nowSeekEditingId = nowSeekState.videoId;
});
$("#nowSeek").addEventListener("input", (event) => {
  if (nowSeekEditingId === null) nowSeekEditingId = nowSeekState.videoId;
  if (nowSeekEditingId === nowSeekState.videoId)
    showSeekPosition(Number(event.target.value), nowSeekState.duration);
});
$("#nowSeek").addEventListener("change", (event) => {
  const videoId = nowSeekEditingId;
  nowSeekEditingId = null;
  seekFromPanel(event.target.value, videoId);
  renderNowSeek(nowSeekState);
});
["pointercancel", "blur"].forEach((type) =>
  $("#nowSeek").addEventListener(type, () => {
    nowSeekEditingId = null;
    renderNowSeek(nowSeekState);
  }),
);
$("#nowRestart").addEventListener("click", () => seekFromPanel(0));

function renderNowBar(state) {
  renderNowSeek(state);
  const bar = $("#nowBar");
  bar.hidden = false;
  bar.dataset.online = String(!!state.online);
  bar.dataset.status = state.status || "offline";
  bar.dataset.videoId = state.videoId || "";
  $("#nowThumbLink").hidden = !state.videoId;
  $("#nowAdd15").disabled = !state.online;
  $("#nowVolume").disabled = !state.online;
  $("#nowStop").disabled = !state.online;
  $("#nowBlock").disabled = !state.videoId;
  $("#nowHide").disabled = !state.videoId;
  if (!state.videoId) {
    $("#nowTitle").textContent = state.online
      ? "No video selected"
      : "Tablet offline";
    $("#nowTitle").removeAttribute("href");
    $("#nowMeta").textContent = "";
    renderNowTime();
    return;
  }
  const url = `https://www.youtube.com/watch?v=${state.videoId}&t=${Math.floor(state.position || 0)}s`;
  bar.dataset.videoId = state.videoId;
  $("#nowThumbLink").href = url;
  $("#nowThumb").src = `https://i.ytimg.com/vi/${state.videoId}/mqdefault.jpg`;
  $("#nowTitle").href = url;
  $("#nowTitle").textContent = state.title || state.videoId;
  const st =
    {
      playing: "▶ playing",
      paused: "⏸ video paused",
      buffering: "loading…",
    }[state.status] || state.status;
  $("#nowMeta").textContent = state.duration
    ? `${st} · ${formatDuration(state.position)} of ${formatDuration(state.duration)}`
    : st;
  const paused = state.status === "paused";
  bar.classList.toggle("paused", paused);
  bar.dataset.status = state.status;
  const btn = $("#nowToggle");
  btn.textContent = paused ? "▶ Resume" : "⏸ Pause";
  btn.disabled = false;
  renderNowTime();
}

function renderNowTime() {
  const info = typeof sessionInfo === "undefined" ? null : sessionInfo;
  if (!info) return;
  const bar = $("#nowBar");
  const online = bar.dataset.online === "true";
  if (typeof renderDay === "function") renderDay();
  $("#nowTime").textContent = !online
    ? "Offline: remaining time not updating"
    : info.globalTimer
      ? !info.active
        ? "Tablet: time is up"
        : info.unlimited
          ? "Tablet: no timer"
          : `Session remaining: ${formatDuration(Math.max(0, sessionRemaining))}${info.paused ? " · time not running" : " · time running"}`
      : info.musicActive
        ? `♫ Music · time not running · video reserve ${info.unlimited ? "no limit" : formatDuration(Math.max(0, sessionRemaining))}`
        : !info.active
          ? "Time is up · add minutes to continue"
          : info.unlimited
            ? "Time: unlimited"
            : `${formatDuration(Math.max(0, sessionRemaining))} left${info.paused ? " · paused" : ""}`;
  $("#nowLabel").textContent = !online
    ? "Tablet offline"
    : info.musicActive
      ? "Music · parent controlled"
      : !info.active
        ? "Time is up"
        : info.paused
          ? "Paused now"
          : "Tablet in use";
  const btn = $("#nowToggle");
  btn.disabled =
    !online || (!info.active && !info.musicActive) || !bar.dataset.videoId;
  btn.textContent =
    bar.dataset.status === "playing" || bar.dataset.status === "buffering"
      ? "⏸ Pause"
      : "▶ Resume";
}

$("#nowToggle").addEventListener("click", (e) => {
  const playing = ["playing", "buffering"].includes(
    $("#nowBar").dataset.status,
  );
  if (playing) sendCommand({ type: "player.pause" });
  else if (sessionInfo.musicActive) sendCommand({ type: "player.resume" });
  else resumeFromPanel();
  // Unlocks when the tablet sends a new status
  e.target.disabled = true;
  setTimeout(() => (e.target.disabled = false), 3000);
});
$("#nowStop").addEventListener("click", () =>
  sendCommand({ type: "player.stop" }),
);
$("#nowHide").addEventListener("click", async () => {
  const videoId = $("#nowBar").dataset.videoId;
  if (!videoId) return;
  const title = $("#nowTitle").textContent;
  if (
    !confirm(
      `"${title}": the child finishes it now but cannot pick it again. Remove from the feed?`,
    )
  )
    return;
  const btn = $("#nowHide");
  btn.disabled = true;
  try {
    // No player.stop: the current view continues, only the feed card disappears
    await setVideoStatus(videoId, "blocked");
    addLogEntry(`Hidden from feed (finishing): ${title}`);
    btn.textContent = "✓ Hidden from feed";
    setTimeout(() => (btn.textContent = "🙈 Don't show again"), 4000);
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
});
$("#nowBlock").addEventListener("click", async () => {
  const videoId = $("#nowBar").dataset.videoId;
  if (!videoId) return;
  await removeVideoCompletely(videoId, $("#nowTitle").textContent);
});

/**
 * "Remove completely": shows which sources and playlists contain the video
 * and lets you remove just the video or the whole source/playlist.
 * Returns true if something changed.
 */
async function removeVideoCompletely(videoId, title) {
  let origin = { sources: [], playlists: [] };
  try {
    origin = await api(`/videos/${encodeURIComponent(videoId)}/origin`);
  } catch {}
  const playingNow = $("#nowBar").dataset.videoId === videoId;
  const TYPE = {
    channel: "channel",
    playlist: "YouTube playlist",
    video: "video",
  };
  const rows = [
    ...origin.sources.map(
      (s) => `<div class="origin-row">
        <span class="origin-name">📺 Source: <b>${escapeHtml(s.title)}</b>
          <span class="muted">· ${TYPE[s.type] || s.type} · ${s.videos} videos${s.blocked ? " · blocked" : ""}</span></span>
        <button class="danger small" data-origin="source" data-id="${escapeHtml(s.id)}" data-name="${escapeHtml(s.title)}" data-count="${s.videos}">🗑 Delete whole source</button>
      </div>`,
    ),
    ...origin.playlists.map(
      (p) => `<div class="origin-row">
        <span class="origin-name">${p.kind === "music" ? "♫" : "📋"} Playlist: <b>${escapeHtml(p.title)}</b>
          <span class="muted">· ${p.videos} videos</span></span>
        <button class="danger small" data-origin="playlist" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.title)}" data-count="${p.videos}">🗑 Delete whole playlist</button>
      </div>`,
    ),
  ];
  const modal = document.createElement("div");
  modal.className = "origin-modal";
  modal.innerHTML = `<div class="origin-box" role="dialog" aria-modal="true">
    <h3>🚫 Remove completely</h3>
    <div class="origin-title">«${escapeHtml(title || videoId)}»${playingNow ? " — playing now, will be stopped" : ""}</div>
    <div class="muted" style="margin-bottom:6px">Where this video comes from:</div>
    ${rows.join("") || '<div class="origin-row muted">Source not found (video not in collection)</div>'}
    <div class="origin-actions">
      <button data-origin="cancel">Cancel</button>
      <button class="danger" data-origin="video">🚫 Remove only this video</button>
    </div>
  </div>`;
  document.body.appendChild(modal);

  return new Promise((resolve) => {
    const close = (changed) => {
      modal.remove();
      document.removeEventListener("keydown", onKey);
      resolve(changed);
    };
    const onKey = (e) => e.key === "Escape" && close(false);
    document.addEventListener("keydown", onKey);
    modal.addEventListener("click", async (e) => {
      if (e.target === modal) return close(false);
      const btn = e.target.closest("[data-origin]");
      if (!btn) return;
      const kind = btn.dataset.origin;
      if (kind === "cancel") return close(false);
      const { id, name, count } = btn.dataset;
      if (
        kind !== "video" &&
        !confirm(
          kind === "source"
            ? `Delete source "${name}" and all its ${count} videos from the collection?`
            : `Delete playlist "${name}" (${count} videos)?\nThe video itself will also be hidden.`,
        )
      )
        return;
      modal.querySelectorAll("button").forEach((b) => (b.disabled = true));
      try {
        if (playingNow) sendCommand({ type: "player.stop" });
        if (kind !== "source")
          await setVideoStatus(videoId, "blocked").catch((err) => {
            if (kind === "video") throw err;
          });
        if (kind === "source") {
          await api(`/sources/${encodeURIComponent(id)}`, { method: "DELETE" });
          addLogEntry(`Deleted whole source: ${name} (${count} videos)`);
        } else if (kind === "playlist") {
          await api(`/playlists/${encodeURIComponent(id)}`, {
            method: "DELETE",
          });
          addLogEntry(`Deleted whole playlist: ${name}`);
        } else {
          addLogEntry(`Removed completely: ${title}`);
        }
        loadSources().catch(() => {});
        loadState().catch(() => {});
        close(true);
      } catch (err) {
        alert(err.message);
        modal.querySelectorAll("button").forEach((b) => (b.disabled = false));
      }
    });
  });
}

// Kiosk on screen? If the tablet is offline, the kiosk is closed and can only be opened
let appVisible = false;
function renderAppToggle(state) {
  appVisible = !!(state.online && state.visible !== false);
  const btn = $("#appToggle");
  btn.textContent = appVisible ? "⬇ Minimize KidTube" : "📱 Open on tablet";
  btn.classList.toggle("on", appVisible);
  btn.disabled = shutdownRequested;
}

$("#appToggle").addEventListener("click", (e) => {
  sendCommand({ type: appVisible ? "app.minimize" : "app.open" });
  e.target.disabled = true;
  setTimeout(() => (e.target.disabled = false), 3000);
});

$("#appShutdown").addEventListener("click", async () => {
  if (
    shutdownRequested ||
    !confirm(
      "Completely close KidTube?\n\nThe player, floating controls, timer monitoring and background server will stop. " +
        "The admin panel will disconnect. Your collection and remaining time will be saved.\n\n" +
        "To start again, tap the KidTube icon on the tablet.",
    )
  )
    return;
  const button = $("#appShutdown");
  const status = $("#shutdownStatus");
  button.disabled = true;
  status.hidden = false;
  status.textContent = "Requesting full shutdown…";
  try {
    await api("/app/shutdown", {
      method: "POST",
      headers: { "X-KidTube-Admin": "shutdown" },
      signal: AbortSignal.timeout(10000),
    });
    shutdownRequested = true;
    button.textContent = "⏻ Shutdown requested";
    $("#appToggle").disabled = true;
    status.textContent =
      "Closing KidTube. To restart, tap its icon on the tablet.";
  } catch (err) {
    button.disabled = false;
    status.textContent = `Shutdown not confirmed: ${err.message}. Check the tablet before retrying.`;
  }
});

let touchLocked = false;
$("#touchToggle").onclick = () => {
  sendCommand({ type: touchLocked ? "touch.unlock" : "touch.lock" });
};

let globalTouchLocked = false;
$("#globalTouchToggle").onclick = () => {
  sendCommand({ type: globalTouchLocked ? "global.unlock" : "global.lock" });
};
setInterval(() => {
  if (globalTouchLocked && ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "global.keepalive" }));
  }
}, 10000);

function renderTabletState(state) {
  const globalBtn = $("#globalTouchToggle");
  const globalSupported = typeof state.globalTouchLocked === "boolean";
  if (globalSupported) globalTouchLocked = state.globalTouchLocked;
  globalBtn.disabled =
    !globalSupported || (!state.overlayPermitted && !globalTouchLocked);
  globalBtn.textContent = globalTouchLocked
    ? "Restore touches in all apps"
    : "Disable touches in all apps";
  globalBtn.classList.toggle("on", globalTouchLocked);
  $("#globalTouchHint").textContent = !globalSupported
    ? "No connection to the touch interceptor"
    : state.overlayError ||
      (!state.overlayPermitted
        ? "On the tablet: Settings → Apps → Special access → Display over other apps → KidTube → Allow"
        : globalTouchLocked
          ? "Touches are intercepted. Keep the panel open: after 60 s without connection it releases automatically."
          : "Interceptor ready · system gestures available");
  if (typeof state.touchLocked === "boolean") {
    touchLocked = state.touchLocked;
    const btn = $("#touchToggle");
    btn.textContent = touchLocked ? "🔓 Unlock touches" : "🔒 Lock touches";
    btn.classList.toggle("on", touchLocked);
    btn.setAttribute("aria-pressed", String(touchLocked));
    btn.disabled = false;
  } else if (!state.online) {
    $("#touchToggle").disabled = true;
  }
  renderNowBar(state);
  renderAppToggle(state);
  const online = state.online;
  $("#tabletDot").className = `dot ${online ? "online" : ""}`;
  $("#tabletText").textContent = online
    ? "tablet online"
    : "tablet not connected";

  $("#npTitle").textContent = state.title || (online ? "nothing playing" : "—");

  const meta = [];
  if (state.status && state.status !== "idle") meta.push(state.status);
  if (state.duration) {
    meta.push(
      `${formatDuration(state.position)} of ${formatDuration(state.duration)}`,
    );
  }
  if (state.screenLocked) meta.push("screen blanked");
  $("#npMeta").textContent = online
    ? meta.join(" · ") || "idle"
    : "tablet not connected";

  const pct = state.duration ? (state.position / state.duration) * 100 : 0;
  $("#npProgress").style.width = `${pct}%`;

  if (
    document.activeElement !== $("#ctlVolume") &&
    document.activeElement !== $("#nowVolume")
  ) {
    setVolumeControls(state.volume ?? 100);
  }
}

function addLogEntry(text) {
  const log = $("#activityLog");
  if (
    log.firstElementChild &&
    !log.firstElementChild.classList.contains("log-item")
  ) {
    log.innerHTML = "";
  }
  const time = new Date().toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const item = document.createElement("div");
  item.className = "log-item";
  item.innerHTML = `<div class="log-time">${time}</div><div>${escapeHtml(text)}</div>`;
  log.prepend(item);
  while (log.children.length > 50) log.lastElementChild.remove();
}

// --- WebSocket ---

function connect() {
  clearTimeout(reconnectTimer);
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);

  ws.onopen = () => {
    shutdownRequested = false;
    $("#appShutdown").disabled = false;
    $("#appShutdown").textContent = "⏻ Full shutdown";
    $("#shutdownStatus").hidden = true;
    batteryReceivedAt = Date.now();
    renderBattery(null, "Battery: loading…");
    ws.send(JSON.stringify({ type: "hello", role: "parent" }));
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === "tablet.status") {
      renderTabletState(msg.state);
    } else if (msg.type === "battery.state") {
      receiveBattery(msg.battery);
    } else if (msg.type === "session.state") {
      sessionInfo = {
        globalTimer: !!msg.globalTimer,
        active: msg.active,
        unlimited: msg.unlimited,
        paused: msg.paused,
        musicActive: msg.musicActive,
      };
      if (typeof applyDayInfo === "function") applyDayInfo(msg);
      sessionRemaining = msg.remaining || 0;
      renderSession();
      renderModeToggle();
    } else if (msg.type === "feed.selected") {
      addLogEntry(`Child started: ${msg.title}`);
    } else if (msg.type === "collection.changed") {
      renderStats(msg.stats);
      updateBadges(msg.stats);
    } else if (msg.type === "tablet.error") {
      addLogEntry(`Tablet error: ${msg.message}`);
    } else if (msg.type === "error") {
      alert(msg.message);
    }
  };

  // The server may have restarted: reconnect without requiring F5
  ws.onclose = () => {
    renderTabletState({ online: false });
    batteryReceivedAt = 0;
    renderBattery(null, "Battery: no connection to the tablet");
    reconnectTimer = setTimeout(connect, 3000);
  };
}

// --- Start ---

(async function init() {
  try {
    await loadSources();
    await loadState();
  } catch (err) {
    console.error(err);
  }
  connect();
})();
