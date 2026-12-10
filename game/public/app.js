// Настоящие задачи генерации через локальный сервер. Демонстрационных задержек нет.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const home = $("home-screen"),
    screen = $("machine-screen"),
    detail = $("part-screen");
  const img = $("machine-img"),
    frame = $("frame"),
    markers = $("markers");
  const themes = window.CATALOG || [];
  let theme = themes.length ? themes[0].id : "",
    index = 0,
    jobs = [],
    available = false,
    submitting = false;
  const positions = {};
  for (const t of themes) positions[t.id] = 0;
  try {
    const saved = JSON.parse(localStorage.getItem("kirill-positions") || "{}");
    for (const t of themes)
      if (
        Number.isInteger(saved[t.id]) &&
        saved[t.id] >= 0 &&
        saved[t.id] < t.items.length
      )
        positions[t.id] = saved[t.id];
  } catch {}
  index = positions[theme] || 0;
  function savePosition() {
    positions[theme] = index;
    try {
      localStorage.setItem("kirill-positions", JSON.stringify(positions));
    } catch {}
  }
  const connection = document.createElement("div");
  connection.className = "connection-status";
  connection.setAttribute("role", "status");
  connection.textContent = "Соединение с сервером…";
  home.appendChild(connection);
  const currentTheme = () => themes.find((t) => t.id === theme) || themes[0];
  const list = () => currentTheme().items;
  const current = () => list()[index];
  // Карточки тем строятся по каталогу: новые категории появляются сами.
  // Подпись с фонетикой: как прочитать слово вслух.
  function setTitle(node, title, say) {
    node.replaceChildren();
    const main = document.createElement("span");
    main.className = "say-word";
    main.textContent = title;
    node.appendChild(main);
    if (say) {
      const hint = document.createElement("span");
      hint.className = "say-hint";
      hint.textContent = say;
      node.appendChild(hint);
    }
  }
  const cards = document.querySelector(".collections");
  cards.replaceChildren();
  for (const t of themes) {
    const card = document.createElement("button");
    card.className = "collection-card";
    card.onclick = () => choose(t.id);
    const preview = document.createElement("img");
    preview.src = t.items[0].image;
    preview.alt = "";
    preview.loading = "lazy";
    const label = document.createElement("span");
    setTitle(label, t.title, t.say);
    card.append(preview, label);
    cards.appendChild(card);
  }
  const notice = document.createElement("div");
  notice.className = "notice";
  notice.setAttribute("role", "status");
  document.getElementById("app").appendChild(notice);
  let noticeTimer;
  function message(text) {
    notice.textContent = text;
    notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice.hidden = true), 6000);
  }
  notice.hidden = true;
  function renderMarkers() {
    markers.replaceChildren();
    for (const job of jobs.filter((j) => j.parent === current().id)) {
      const button = document.createElement("button");
      button.className =
        "marker " +
        (job.status === "ready"
          ? "ready"
          : job.status === "error"
            ? "failed"
            : "loading");
      button.style.left = job.x * 100 + "%";
      button.style.top = job.y * 100 + "%";
      button.dataset.job = job.id;
      button.setAttribute(
        "aria-label",
        job.status === "ready"
          ? "Открыть картинку"
          : job.status === "error"
            ? "Ошибка генерации"
            : "Картинка готовится",
      );
      if (job.status === "error") button.textContent = "!";
      markers.appendChild(button);
    }
  }
  function render() {
    savePosition();
    const item = current();
    img.src = item.image;
    img.alt = item.title;
    setTitle($("title-bar"), item.title, item.say);
    $("dots").className = "dots page-count";
    $("dots").textContent = `${index + 1} / ${list().length}`;
    renderMarkers();
    for (const d of [-1, 1]) {
      const next = new Image();
      next.src = list()[(index + d + list().length) % list().length].image;
    }
  }
  function choose(name) {
    positions[theme] = index;
    theme = name;
    index = positions[name] || 0;
    home.classList.remove("active");
    detail.classList.remove("active");
    screen.classList.add("active");
    render();
  }
  $("btn-home").onclick = () => {
    screen.classList.remove("active");
    home.classList.add("active");
  };
  function go(delta) {
    if (!screen.classList.contains("active")) return;
    index = (index + delta + list().length) % list().length;
    render();
  }
  $("btn-next").onclick = () => go(1);
  $("btn-prev").onclick = () => go(-1);
  // Возврат на один шаг вверх по цепочке погружения.
  $("btn-back").onclick = () => {
    trail.pop();
    const previous = trail.pop();
    if (previous) {
      showDetail(previous);
      return;
    }
    detail.classList.remove("active");
    screen.classList.add("active");
    renderMarkers();
  };
  async function retry(job) {
    if (submitting) return;
    if (
      !confirm(
        (job.error || "Ошибка генерации.") +
          "\nДля взрослого: повтор может повторно списать деньги. Продолжить?",
      )
    )
      return;
    submitting = true;
    try {
      const r = await fetch("/api/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: job.id, confirm: true }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      message("Повтор поставлен в очередь.");
    } catch (e) {
      message(e.message);
    } finally {
      submitting = false;
      await sync();
    }
  }
  // Цепочка погружения: от какой картинки пришли и куда возвращаться.
  let trail = [];
  function showDetail(job) {
    trail = trail.filter((j) => j.id !== job.id);
    trail.push(job);
    $("part-img").src = job.image;
    $("part-img").alt = job.title || "Что внутри";
    setTitle($("part-title"), job.title || "Что внутри", job.say);
    screen.classList.remove("active");
    detail.classList.add("active");
    renderDeeper(job);
  }
  function open(job) {
    if (job.status === "error") {
      void retry(job);
      return;
    }
    if (job.status !== "ready")
      return message("Картинка готовится. Можно листать дальше.");
    showDetail(job);
  }
  // Точка следующего шага на дочерней картинке: погружение продолжается.
  function renderDeeper(job) {
    const holder = $("part-markers");
    holder.replaceChildren();
    if (job.last) return;
    const next = jobs.find((j) => j.parent === job.id);
    const button = document.createElement("button");
    button.className =
      "marker " +
      (!next
        ? "idle deeper"
        : next.status === "ready"
          ? "ready"
          : next.status === "error"
            ? "failed"
            : "loading");
    button.style.left = "50%";
    button.style.top = "50%";
    button.setAttribute("aria-label", "Заглянуть ещё глубже");
    if (next && next.status === "error") button.textContent = "!";
    button.onclick = () => (next ? open(next) : void dive(job));
    holder.appendChild(button);
  }
  // Запрос следующего уровня от уже созданной картинки.
  async function dive(job) {
    if (submitting) return;
    if (!available)
      return message("Генерация пока недоступна: проверьте сервер и его ключ.");
    submitting = true;
    try {
      message("Смотрим, что внутри. Можно подождать или вернуться.");
      const r = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parent: job.id,
          x: 0.5,
          y: 0.5,
          image: compress($("part-img")),
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Не удалось отправить запрос");
      jobs = jobs.filter((j) => j.id !== data.id);
      jobs.push(data);
      renderDeeper(job);
    } catch (e) {
      message(
        e.name === "TimeoutError"
          ? "Нет подтверждения сервера. Повтор автоматически не отправляется."
          : e.message,
      );
    } finally {
      submitting = false;
      await sync();
    }
  }
  let syncing = false;
  async function sync() {
    if (syncing) return;
    syncing = true;
    try {
      const r = await fetch("/api/jobs", {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      const changed = JSON.stringify(jobs) !== JSON.stringify(data.jobs);
      jobs = data.jobs;
      available = data.enabled;
      connection.textContent = data.offline
        ? "Картинки на планшете · работают без интернета"
        : available
        ? `Сервер подключён · в очереди: ${data.pending ?? 0} · осталось попыток: ${data.remaining}`
        : "Просмотр работает · ключ генерации не настроен";
      if (changed) {
        renderMarkers();
        // На открытой картинке обновляем точку следующего шага.
        const shown = trail[trail.length - 1];
        if (shown && detail.classList.contains("active")) {
          const fresh = jobs.find((j) => j.id === shown.id);
          if (fresh) {
            trail[trail.length - 1] = fresh;
            renderDeeper(fresh);
          }
        }
      }
    } catch {
      available = false;
      connection.textContent = "Нет соединения с локальным сервером";
    } finally {
      syncing = false;
    }
  }
  // Снимок строго из текущего изображения: не скриншот интерфейса.
  function compress(source) {
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      1,
      1024 / source.naturalWidth,
      1024 / source.naturalHeight,
    );
    canvas.width = Math.round(source.naturalWidth * scale);
    canvas.height = Math.round(source.naturalHeight * scale);
    canvas
      .getContext("2d")
      .drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  }
  async function tap(event) {
    const target = event.target.closest("[data-job]");
    if (target) {
      const j = jobs.find((x) => x.id === target.dataset.job);
      if (j) open(j);
      return;
    }
    if (submitting) return;
    // Живое внутрь не разбираем: там смотрим только картинки.
    if (currentTheme().living) return;
    if (!available)
      return message("Генерация пока недоступна: проверьте сервер и его ключ.");
    if (!img.complete || !img.naturalWidth) return;
    const rect = img.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width,
      y = (event.clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const item = current();
    const near = jobs.find(
      (j) => j.parent === item.id && Math.hypot(j.x - x, j.y - y) < 0.045,
    );
    if (near) return open(near);
    submitting = true;
    try {
      const image = compress(img);
      message("Создаём картинку. Можно листать дальше.");
      const r = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent: item.id, x, y, image }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Не удалось отправить запрос");
      jobs = jobs.filter((j) => j.id !== data.id);
      jobs.push(data);
      renderMarkers();
    } catch (e) {
      message(
        e.name === "TimeoutError"
          ? "Нет подтверждения сервера. Проверяем состояние; повтор автоматически не отправляется."
          : e.message,
      );
    } finally {
      submitting = false;
      await sync();
    }
  }
  // Один указатель: свайп не превращается в платное нажатие.
  let gesture = null;
  frame.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) {
      gesture = null;
      return;
    }
    gesture = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      item: current().id,
      moved: 0,
    };
  });
  frame.addEventListener("pointermove", (e) => {
    if (gesture && gesture.id === e.pointerId)
      gesture.moved = Math.max(
        gesture.moved,
        Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y),
      );
  });
  frame.addEventListener("pointercancel", () => (gesture = null));
  frame.addEventListener("pointerleave", () => (gesture = null));
  frame.addEventListener("pointerup", (e) => {
    const g = gesture;
    gesture = null;
    if (!g || g.id !== e.pointerId || g.item !== current().id) return;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      go(dx < 0 ? 1 : -1);
      return;
    }
    if (g.moved < 15 && Math.hypot(dx, dy) < 15) void tap(e);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
    if (e.key === "Escape" && detail.classList.contains("active"))
      $("btn-back").click();
  });
  document.addEventListener(
    "click",
    () => {
      if (!document.fullscreenElement)
        document.documentElement.requestFullscreen?.().catch(() => {});
    },
    { once: true },
  );
  img.onerror = () =>
    message("Картинка не загрузилась. Проверьте соединение с сервером.");
  $("part-img").onerror = () => message("Не удалось загрузить результат.");
  render();
  void sync();
  setInterval(sync, 2500);
})();
