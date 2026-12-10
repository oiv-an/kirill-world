/* Watch history. Does not control playback or limits. */
(() => {
  const el = (id) => document.getElementById(id);
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) => String.fromCharCode(38) + "#" + c.charCodeAt(0) + ";",
    );
  let today,
    timezone,
    request = 0,
    statuses = {};
  const actions = (id) =>
    statuses[id] === "blocked"
      ? `<td class="act"><span class="tag-hidden">hidden</span><button data-hist-act="restore" data-id="${escape(id)}" title="Show to the child again">↩ Restore</button></td>`
      : `<td class="act"><button data-hist-act="hide" data-id="${escape(id)}" title="Remove from feed. If playing now, the child finishes it">🙈 Hide</button><button class="danger" data-hist-act="remove" data-id="${escape(id)}" title="Remove from feed and stop immediately if playing">🚫 Remove completely</button></td>`;

  /** 1 h 05 min / 12 min / 40 s */
  const human = (sec) => {
    const s = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h) return `${h} h ${String(m).padStart(2, "0")} min`;
    if (m) return `${m} min`;
    return `${s} s`;
  };
  const thumb = (id) =>
    `https://i.ytimg.com/vi/${encodeURIComponent(id)}/default.jpg`;
  const video = (row) =>
    `<a class="hist-video" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${encodeURIComponent(row.videoId)}">` +
    `<img src="${thumb(row.videoId)}" alt="" loading="lazy" /><span>${escape(row.title || row.videoId)}</span></a>`;
  const fmtDay = (iso) => {
    const d = new Date(iso + "T12:00:00Z");
    return d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  };
  const fmtTime = (ms) =>
    new Date(ms).toLocaleString("en-GB", {
      timeZone: timezone,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  function period(days) {
    const end = today || new Date().toLocaleDateString("sv-SE");
    const start = new Date(end + "T12:00:00Z");
    start.setUTCDate(start.getUTCDate() - days + 1);
    el("historyFrom").value = start.toISOString().slice(0, 10);
    el("historyTo").value = end;
    document
      .querySelectorAll("[data-history-days]")
      .forEach((b) =>
        b.classList.toggle("active", Number(b.dataset.historyDays) === days),
      );
  }

  async function load() {
    const seq = ++request;
    try {
      const query =
        el("historyFrom").value && el("historyTo").value
          ? `?from=${el("historyFrom").value}&to=${el("historyTo").value}`
          : "";
      const data = await api("/watch-stats" + query);
      if (seq !== request) return;
      today = data.today;
      timezone = data.timezone;
      statuses = data.statuses || {};
      if (!query) period(30);

      const total = data.days.reduce((sum, d) => sum + d.seconds, 0);
      const active = data.days.filter((d) => d.seconds > 0).length;
      const cards = [
        ["Today", human(data.summary.today), ""],
        [
          "7 days",
          human(data.summary.week),
          `≈ ${human(data.summary.week / 7)} per day`,
        ],
        [
          "30 days",
          human(data.summary.month),
          `≈ ${human(data.summary.month / 30)} per day`,
        ],
        [
          "Period",
          human(total),
          active
            ? `${active} days with watching · ≈ ${human(total / active)}`
            : "no views",
        ],
      ];
      el("historySummary").innerHTML = cards
        .map(
          ([label, value, sub]) =>
            `<div class="hist-stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`,
        )
        .join("");

      el("historyTotal").textContent = `By day · ${human(total)}`;
      const max = Math.max(
        1,
        ...data.days.map((d) => Math.max(d.seconds, d.limit || 0)),
      );
      el("historyDays").innerHTML = data.days
        .slice()
        .reverse()
        .map((d) => {
          const over = d.limit && d.seconds > d.limit;
          const limit = d.limit
            ? `<i class="limit" style="left:${Math.min(100, (100 * d.limit) / max)}%"></i>`
            : "";
          const right = d.limit
            ? `${human(d.seconds)} <span class="muted">/ ${human(d.limit)}</span>`
            : human(d.seconds);
          return `<div class="hist-day${d.date === today ? " today" : ""}${d.seconds ? "" : " empty"}">
            <span class="date">${d.date === today ? "Today" : fmtDay(d.date)}</span>
            <div class="track"><div class="fill${over ? " over" : ""}" style="width:${(100 * d.seconds) / max}%"></div>${limit}</div>
            <span class="amount">${d.seconds ? right : "—"}</span></div>`;
        })
        .join("");

      const topMax = Math.max(1, ...data.videos.map((v) => v.seconds));
      el("historyVideos").innerHTML =
        data.videos
          .map(
            (v) =>
              `<tr><td>${video(v)}<div class="mini"><div style="width:${(100 * v.seconds) / topMax}%"></div></div></td><td class="num">${v.visits}</td><td class="num">${human(v.seconds)}</td>${actions(v.videoId)}</tr>`,
          )
          .join("") ||
        '<tr><td colspan="4" class="empty-row">No views in the selected period</td></tr>';

      el("historyJournal").innerHTML =
        data.journal
          .map(
            (v) =>
              `<tr><td class="when">${escape(fmtTime(v.start))}</td><td>${video(v)}</td><td class="num">${human(v.seconds)}</td>${actions(v.videoId)}</tr>`,
          )
          .join("") ||
        '<tr><td colspan="4" class="empty-row">History will appear after the first view</td></tr>';

      el("historyError").textContent =
        `Updated at ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
      el("historyNote").textContent =
        `Tracking since ${fmtTime(data.started)}. Only actual playback is counted: pauses, loading and seeking add no time.`;
    } catch (e) {
      if (seq === request)
        el("historyError").textContent =
          `Failed to load statistics: ${e.message}`;
    }
  }

  // Hide / remove completely / restore right from the statistics
  el("view-history").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-hist-act]");
    if (!btn) return;
    const id = btn.dataset.id;
    const act = btn.dataset.histAct;
    const title =
      btn.closest("tr")?.querySelector(".hist-video span")?.textContent || id;
    const playingNow =
      document.getElementById("nowBar")?.dataset.videoId === id;
    if (act === "remove" && typeof removeVideoCompletely === "function") {
      if (await removeVideoCompletely(id, title)) await load();
      return;
    }
    const ask = {
      hide: `Hide "${title}" from the feed?${playingNow ? "\nIt is playing now: the child finishes it but cannot pick it again." : ""}`,
      remove: `Remove "${title}" completely?${playingNow ? "\nIt is playing now: the video stops immediately." : ""}`,
      restore: `Show "${title}" to the child again?`,
    }[act];
    if (!confirm(ask)) return;
    btn.disabled = true;
    try {
      if (act === "remove" && playingNow) sendCommand({ type: "player.stop" });
      await api(`/videos/${encodeURIComponent(id)}/status`, {
        method: "POST",
        body: JSON.stringify({
          status: act === "restore" ? "approved" : "blocked",
        }),
      });
      if (typeof addLogEntry === "function")
        addLogEntry(
          `${act === "restore" ? "Restored" : act === "hide" ? "Hidden" : "Removed completely"}: ${title}`,
        );
      await load();
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  });

  el("historyFilter").addEventListener("submit", (e) => {
    e.preventDefault();
    document
      .querySelectorAll("[data-history-days]")
      .forEach((b) => b.classList.remove("active"));
    load();
  });
  document.querySelectorAll("[data-history-days]").forEach((btn) =>
    btn.addEventListener("click", () => {
      period(Number(btn.dataset.historyDays));
      load();
    }),
  );
  document
    .querySelector('[data-view="history"]')
    .addEventListener("click", load);
  setInterval(() => {
    if (el("view-history").classList.contains("active") && !document.hidden)
      load();
  }, 15000);
})();
