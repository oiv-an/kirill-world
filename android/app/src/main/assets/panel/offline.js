/** Offline cartoons: download queue (handled by the Mac worker) and files stored on the tablet. */

(() => {
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const gb = (n) =>
    n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
  const STATUS = {
    queued: "⏳ waiting for the Mac",
    downloading: "⬇ downloading on the Mac",
    uploading: "📤 uploading to the tablet",
    done: "✅ on the tablet",
    error: "❌ error",
  };
  let timer = null;

  async function queue(url, title) {
    return api("/offline/queue", {
      method: "POST",
      body: JSON.stringify({ url, title }),
    });
  }

  /** "⬇ Offline" button on video cards in other tabs. */
  window.queueOffline = async (videoId, title, btn) => {
    if (btn) btn.disabled = true;
    try {
      await queue(`https://www.youtube.com/watch?v=${videoId}`, title);
      if (btn) btn.textContent = "⏳ Queued";
    } catch (err) {
      alert(err.message);
      if (btn) btn.disabled = false;
    }
  };

  async function load() {
    let data;
    try {
      data = await api("/offline");
    } catch (err) {
      $("#offWorker").textContent = `Error: ${err.message}`;
      return;
    }
    const ago = data.workerSeenAgoSec;
    const workerOk = ago !== null && ago < 30;
    $("#offWorker").className = `off-worker ${workerOk ? "ok" : "bad"}`;
    $("#offWorker").textContent = workerOk
      ? "🟢 Mac downloader is running"
      : "🔴 Mac downloader is not running. On the Mac run: node scripts/offline-worker.mjs";
    $("#offFree").textContent =
      `Free space on the tablet: ${gb(data.freeBytes)}`;

    const q = data.queue;
    $("#offQueue").innerHTML = q.length
      ? q
          .map(
            (i) => `
        <div class="off-row" data-id="${esc(i.id)}">
          <div class="off-main">
            <div class="video-title">${esc(i.title || i.url)}</div>
            <div class="video-source">${STATUS[i.status] || esc(i.status)}${
              i.status === "downloading" || i.status === "uploading"
                ? ` · ${i.progress}%`
                : ""
            }${i.error ? ` · ${esc(i.error)}` : ""}</div>
            ${
              i.status === "downloading" || i.status === "uploading"
                ? `<div class="progress"><div class="progress-bar" style="width:${i.progress}%"></div></div>`
                : ""
            }
          </div>
          ${i.status === "error" ? '<button class="small" data-act="retry">Retry</button>' : ""}
          <button class="small danger" data-act="unqueue" title="Remove from queue">✕</button>
        </div>`,
          )
          .join("")
      : '<div class="empty">Queue is empty</div>';

    const v = data.videos;
    const total = v.reduce((s, x) => s + x.size, 0);
    $("#offCount").textContent = v.length
      ? `${v.length} videos · ${gb(total)}`
      : "";
    $("#offVideos").innerHTML = v.length
      ? v
          .map(
            (x) => `
        <div class="off-row" data-key="${esc(x.key)}">
          ${x.hasThumb ? `<img src="/api/offline/${encodeURIComponent(x.key)}/thumb" alt="" loading="lazy" />` : ""}
          <div class="off-main">
            <div class="video-title">${esc(x.title)}</div>
            <div class="video-source">${formatDuration(x.duration)} · ${gb(x.size)}</div>
          </div>
          <button class="small danger" data-act="delete">Delete</button>
        </div>`,
          )
          .join("")
      : '<div class="empty">Nothing downloaded yet</div>';
  }

  $("#offAddBtn").onclick = async () => {
    const url = $("#offUrl").value.trim();
    if (!url) return;
    const btn = $("#offAddBtn");
    btn.disabled = true;
    try {
      await queue(url, "");
      $("#offUrl").value = "";
      showMessage($("#offMessage"), "Added to the queue");
      await load();
    } catch (err) {
      showMessage($("#offMessage"), err.message, "err");
    } finally {
      btn.disabled = false;
    }
  };
  $("#offUrl").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#offAddBtn").click();
  });
  $("#offClearDone").onclick = async () => {
    await api("/offline/queue-clear", { method: "POST", body: "{}" });
    await load();
  };

  $("#offQueue").onclick = async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const id = btn.closest(".off-row").dataset.id;
    btn.disabled = true;
    try {
      if (btn.dataset.act === "unqueue")
        await api(`/offline/queue/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
      if (btn.dataset.act === "retry")
        await api(`/offline/queue/${encodeURIComponent(id)}`, {
          method: "POST",
          body: JSON.stringify({ status: "queued", progress: "0" }),
        });
      await load();
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  };

  $("#offVideos").onclick = async (e) => {
    const btn = e.target.closest('button[data-act="delete"]');
    if (!btn) return;
    const row = btn.closest(".off-row");
    if (
      !confirm(
        `Delete "${row.querySelector(".video-title").textContent}" from the tablet?`,
      )
    )
      return;
    btn.disabled = true;
    try {
      await api(`/offline/${encodeURIComponent(row.dataset.key)}`, {
        method: "DELETE",
      });
      await load();
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  };

  // Refresh while the tab is open
  window.loadOffline = () => {
    load();
    clearInterval(timer);
    timer = setInterval(() => {
      if ($("#view-offline").classList.contains("active")) load();
      else clearInterval(timer);
    }, 3000);
  };
})();
