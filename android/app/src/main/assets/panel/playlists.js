/** Parent playlists: creation, "show now", drag-and-drop sorting. */

let playlists = [];
let currentPlId = null;

const plImports = new Map();

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

let savedFeedMode = "playlist";
function renderFeedMode(mode) {
  savedFeedMode = mode || "playlist";
  $("#feedMode").checked = savedFeedMode === "random";
  $("#feedModeHint").textContent =
    savedFeedMode === "random"
      ? "Random is on: the whole available catalog. Every time the child opens the left menu, a new random order. Uncheck to return to the selected playlists."
      : "The child sees the checked playlists. If nothing is checked, the regular catalog by category.";
}

$("#feedMode").addEventListener("change", async (event) => {
  const select = event.target;
  select.disabled = true;
  try {
    const settings = await api("/settings", {
      method: "PATCH",
      body: JSON.stringify({
        feedMode: select.checked ? "random" : "playlist",
      }),
    });
    renderFeedMode(settings.feedMode);
  } catch (error) {
    renderFeedMode(savedFeedMode);
    alert("Failed to change mode: " + error.message);
  } finally {
    select.disabled = false;
  }
});

window.loadPlaylists = async function () {
  const [loaded, state] = await Promise.all([api("/playlists"), api("/state")]);
  playlists = loaded;
  if (!$("#feedMode").disabled) renderFeedMode(state.settings.feedMode);
  if (!playlists.find((p) => p.id === currentPlId))
    currentPlId = playlists[0]?.id || null;
  renderPlList();
  renderPlMain();
};

function renderPlList() {
  const el = $("#plList");
  if (!playlists.length) {
    el.innerHTML = '<div class="empty">No playlists yet</div>';
    return;
  }
  el.innerHTML = playlists
    .map(
      (p) => `
      <div class="pl-item ${p.id === currentPlId ? "current" : ""}" draggable="true" data-id="${p.id}">
        <span class="drag-handle">⋮⋮</span>
        ${p.kind === "music" ? '<span title="Parent only, does not use time">♫</span>' : `<input type="checkbox" data-act="active" ${p.active ? "checked" : ""} title="Show to the child now" />`}
        <span class="pl-title">${esc(p.title)}</span>
        <span class="pl-count">${p.videos.length}</span>
      </div>`,
    )
    .join("");
}

function renderPlMain() {
  const el = $("#plMain");
  const p = playlists.find((x) => x.id === currentPlId);
  if (!p) {
    el.innerHTML = '<div class="empty">Select or create a playlist</div>';
    return;
  }
  el.innerHTML = `
    <div class="pl-head">
      <input type="text" id="plTitle" value="${esc(p.title)}" />
      <select id="plKind" aria-label="Playlist type">
        <option value="video" ${p.kind !== "music" ? "selected" : ""}>Video</option>
        <option value="music" ${p.kind === "music" ? "selected" : ""}>♫ Music</option>
      </select>
      ${p.kind === "music" ? '<span class="hint">Parent only · no timer</span>' : `<label class="pl-active"><input type="checkbox" id="plActive" ${p.active ? "checked" : ""}/> show now</label>`}
      <button class="small primary" id="plPlayFirst" ${p.videos.length ? "" : "disabled"}>${p.kind === "music" ? "▶ Play music" : "Play first"}</button>
      ${p.kind === "music" ? '<button class="small" id="plMusicStop">⏹ Stop music</button>' : ""}
      <button class="small danger" id="plDelete">Delete playlist</button>
    </div>
    <div class="add-row">
      <input type="text" id="plAddUrl" placeholder="YouTube video, channel or playlist link" ${plImports.get(p.id)?.busy ? "disabled" : ""} />
      <button class="primary" id="plAddBtn" ${plImports.get(p.id)?.busy ? "disabled" : ""}>${plImports.get(p.id)?.busy ? "Loading…" : "Add"}</button>
    </div>
    <div class="hint">A channel or YouTube playlist is added in full, without duplicates. A large list may take several minutes to load. Shorts are excluded.</div>
    <div class="message ${plImports.has(p.id) ? "show" : ""} ${plImports.get(p.id)?.error ? "err" : "ok"}" role="status">${esc(plImports.get(p.id)?.text || "")}</div>
    <div class="hint">${p.kind === "music" ? "Tracks are hidden from the child in the whole catalog. They play in order, cartoon minutes are kept. " : ""}You can also add from the "All videos" tab with "+ to playlist". Reorder by dragging.</div>
    <div class="pl-videos" id="plVideos">
      ${
        p.videos.length
          ? p.videos
              .map(
                (v, i) => `
        <div class="pl-video ${v.status}" draggable="true" data-id="${v.videoId}">
          <span class="drag-handle">⋮⋮</span>
          <span class="pl-num">${i + 1}</span>
          <a href="https://www.youtube.com/watch?v=${v.videoId}" target="_blank" rel="noopener" title="Open on YouTube">
            <img src="${v.thumbnail || ""}" alt="" loading="lazy" />
          </a>
          <div class="pl-vbody">
            <div class="video-title">${esc(v.title)}</div>
            <div class="video-source">${esc(v.channelTitle || "")} · ${formatDuration(v.duration)}
              ${v.status !== "approved" ? ` · <b>${STATUS_LABEL[v.status] || v.status}</b>` : ""}</div>
          </div>
          <a class="small-link" href="https://www.youtube.com/watch?v=${v.videoId}" target="_blank" rel="noopener">▶ YouTube</a>
          <button class="small" data-act="play">To tablet</button>
          <button class="small" data-act="offline" title="Download to the tablet to watch without internet">⬇ Download</button>
          <button class="small" data-act="copy" ${playlists.length < 2 ? "disabled" : ""} title="Add to another playlist, keeping it in this one">+ to playlist</button>
          <button class="small danger" data-act="remove" title="Remove from playlist">✕</button>
        </div>`,
              )
              .join("")
          : '<div class="empty">Empty. Add videos by link or from "All videos".</div>'
      }
    </div>`;
}

async function patchPlaylist(id, body) {
  const updated = await api(`/playlists/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  playlists = playlists.map((p) => (p.id === id ? updated : p));
  return updated;
}

// --- Playlist list ---

$("#plCreate").addEventListener("click", async () => {
  const title = $("#plNewTitle").value.trim();
  const p = await api("/playlists", {
    method: "POST",
    body: JSON.stringify({ title, kind: $("#plNewKind").value }),
  });
  $("#plNewTitle").value = "";
  currentPlId = p.id;
  await window.loadPlaylists();
});

$("#plList").addEventListener("click", async (e) => {
  const item = e.target.closest(".pl-item");
  if (!item) return;
  if (e.target.dataset.act === "active") {
    await patchPlaylist(item.dataset.id, { active: e.target.checked });
    renderPlList();
    renderPlMain();
    return;
  }
  currentPlId = item.dataset.id;
  renderPlList();
  renderPlMain();
});

// --- Right side ---

$("#plMain").addEventListener("change", async (e) => {
  if (e.target.id === "plKind") {
    e.target.disabled = true;
    try {
      await patchPlaylist(currentPlId, { kind: e.target.value });
    } catch (error) {
      alert("Failed to change type: " + error.message);
    }
    renderPlList();
    renderPlMain();
    return;
  }
  if (e.target.id === "plTitle") {
    await patchPlaylist(currentPlId, { title: e.target.value });
    renderPlList();
  }
  if (e.target.id === "plActive") {
    await patchPlaylist(currentPlId, { active: e.target.checked });
    renderPlList();
  }
});

$("#plMain").addEventListener("click", async (e) => {
  const t = e.target;
  try {
    if (t.id === "plDelete") {
      if (!confirm("Delete the playlist? Videos stay in the collection."))
        return;
      await api(`/playlists/${currentPlId}`, { method: "DELETE" });
      currentPlId = null;
      await window.loadPlaylists();
      return;
    }
    if (t.id === "plAddBtn") {
      const id = currentPlId;
      const url = $("#plAddUrl").value.trim();
      if (!url || plImports.get(id)?.busy) return;
      plImports.set(id, {
        busy: true,
        text: "Loading all videos. Please wait…",
      });
      renderPlMain();
      try {
        const updated = await api(
          `/playlists/${encodeURIComponent(id)}/videos`,
          {
            method: "POST",
            body: JSON.stringify({ url }),
          },
        );
        playlists = playlists.map((p) => (p.id === id ? updated : p));
        const r = updated.importResult;
        plImports.set(id, {
          text: r
            ? `Added: ${r.added}. Already in playlist: ${r.duplicates}. Shorts skipped: ${r.skippedShorts}.`
            : "Video added.",
        });
      } catch (error) {
        plImports.set(id, {
          error: true,
          text: `Failed to load: ${error.message}`,
        });
      }
      renderPlList();
      if (currentPlId === id) {
        renderPlMain();
        if (plImports.get(id)?.error) $("#plAddUrl").value = url;
      }
      return;
    }
    if (t.id === "plMusicStop") {
      sendCommand({ type: "music.stop" });
      return;
    }
    if (t.id === "plPlayFirst") {
      const p = playlists.find((x) => x.id === currentPlId);
      if (p?.kind === "music") {
        sendCommand({ type: "music.play", playlistId: p.id });
      } else if (p?.videos[0]) {
        sendCommand({
          type: "player.play",
          videoId: p.videos[0].videoId,
          title: p.videos[0].title,
        });
      }
      return;
    }
    const row = t.closest(".pl-video");
    if (!row) return;
    if (t.dataset.act === "copy") {
      const targets = playlists.filter((p) => p.id !== currentPlId);
      if (!targets.length) return;
      const choice = prompt(
        `Add "${row.querySelector(".video-title").textContent}" to playlist (it stays in the current one):\n${targets.map((p, i) => `${i + 1}. ${p.title}`).join("\n")}\n\nEnter number:`,
        "1",
      );
      if (choice === null) return;
      const n = Number(choice.trim());
      if (!Number.isInteger(n) || n < 1 || n > targets.length) {
        alert("Choose a playlist number from the list");
        return;
      }
      const target = targets[n - 1];
      if (target.videos.some((v) => v.videoId === row.dataset.id)) {
        alert(
          `The video is already in playlist "${target.title}". The source playlist is unchanged.`,
        );
        return;
      }
      t.disabled = true;
      const updated = await api(
        `/playlists/${encodeURIComponent(target.id)}/videos`,
        {
          method: "POST",
          body: JSON.stringify({ videoId: row.dataset.id }),
        },
      );
      playlists = playlists.map((p) => (p.id === target.id ? updated : p));
      renderPlList();
      t.textContent = `✓ ${target.title}`;
      setTimeout(() => {
        if (t.isConnected) t.textContent = "+ to playlist";
      }, 3000);
      t.disabled = false;
      return;
    }
    if (t.dataset.act === "remove") {
      const updated = await api(
        `/playlists/${currentPlId}/videos/${row.dataset.id}`,
        { method: "DELETE" },
      );
      playlists = playlists.map((p) => (p.id === currentPlId ? updated : p));
      renderPlList();
      renderPlMain();
    }
    if (t.dataset.act === "offline") {
      await window.queueOffline(
        row.dataset.id,
        row.querySelector(".video-title").textContent,
        t,
      );
      return;
    }
    if (t.dataset.act === "play") {
      const p = playlists.find((x) => x.id === currentPlId);
      sendCommand({
        type: p?.kind === "music" ? "music.play" : "player.play",
        playlistId: p?.id,
        videoId: row.dataset.id,
        title: row.querySelector(".video-title").textContent,
      });
      t.textContent = "Sent";
      setTimeout(() => (t.textContent = "To tablet"), 1500);
    }
  } catch (err) {
    alert(err.message);
    t.disabled = false;
  }
});

$("#plMain").addEventListener("keydown", (e) => {
  if (e.target.id === "plAddUrl" && e.key === "Enter") $("#plAddBtn").click();
});

// --- Dragging (HTML5 DnD) ---

function makeSortable(container, itemSelector, onDrop) {
  let dragged = null;
  container.addEventListener("dragstart", (e) => {
    dragged = e.target.closest(itemSelector);
    if (!dragged) return;
    dragged.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
  });
  container.addEventListener("dragover", (e) => {
    if (!dragged) return;
    e.preventDefault();
    const over = e.target.closest(itemSelector);
    if (!over || over === dragged) return;
    const r = over.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    over.parentNode.insertBefore(dragged, after ? over.nextSibling : over);
  });
  container.addEventListener("dragend", () => {
    if (!dragged) return;
    dragged.classList.remove("dragging");
    dragged = null;
    onDrop(
      Array.from(container.querySelectorAll(itemSelector)).map(
        (el) => el.dataset.id,
      ),
    );
  });
}

makeSortable($("#plList"), ".pl-item", async (ids) => {
  playlists = await api("/playlists/order", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
  renderPlList();
});

makeSortable($("#plMain"), ".pl-video", async (videoIds) => {
  await patchPlaylist(currentPlId, { videoIds });
  renderPlMain();
});

// --- "+ to playlist" from the "All videos" tab ---

window.addToPlaylist = async function (videoId, btn) {
  if (!playlists.length) playlists = await api("/playlists");
  let target;
  if (!playlists.length) {
    const title = prompt(
      "No playlists yet. Name of the new one:",
      "My playlist",
    );
    if (!title) return;
    target = await api("/playlists", {
      method: "POST",
      body: JSON.stringify({ title }),
    });
  } else {
    const list = playlists.map((p, i) => `${i + 1}. ${p.title}`).join("\n");
    const ans = prompt(`Which playlist? Number or new name:\n${list}`, "1");
    if (!ans) return;
    const n = Number(ans);
    target =
      n >= 1 && n <= playlists.length
        ? playlists[n - 1]
        : await api("/playlists", {
            method: "POST",
            body: JSON.stringify({ title: ans }),
          });
  }
  await api(`/playlists/${target.id}/videos`, {
    method: "POST",
    body: JSON.stringify({ videoId }),
  });
  playlists = await api("/playlists");
  btn.textContent = `✓ ${target.title}`;
};
