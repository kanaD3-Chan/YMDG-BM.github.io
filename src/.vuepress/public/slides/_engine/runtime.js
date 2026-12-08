/* ==========================================================================
   HTML PPT Studio · Static Deck Runtime
   Keys: ← → Space PgUp PgDn Home End | F Fullscreen | S Presenter | N Notes
         O Overview | T Theme Cycle | A Replay Anim | Esc Close | #/N Deep-link
   ========================================================================== */
(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const previewParam = params.get("preview");
  const isPreview = previewParam !== null;

  const deckId =
    document.body.dataset.deckId ||
    window.location.pathname.replace(/[^a-zA-Z0-9_-]/g, "_") ||
    "default_deck";

  const STORAGE_THEME = `html-ppt:theme:${deckId}`;
  const STORAGE_LAYOUT = `html-ppt:presenter-layout:${deckId}`;

  const slides = Array.from(document.querySelectorAll(".slide"));
  const total = slides.length;
  if (total === 0) return;

  const themes = (document.body.dataset.themes || "academic-paper,minimal-white,tokyo-night,blueprint")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  let currentIdx = 0;
  let currentTheme = themes[0] || "academic-paper";
  let presenterWin = null;
  let toastTimer = null;
  let bc = null;
  let overviewFocus = -1;
  let overviewQuery = "";

  try {
    if ("BroadcastChannel" in window) {
      bc = new BroadcastChannel(`html-ppt:${deckId}`);
    }
  } catch (_) {
    bc = null;
  }

  /* ------------------------------------------------------------------------
     Stage Scaling (1280x720 virtual coordinates)
     ------------------------------------------------------------------------ */
  function updateScale() {
    const pad = isPreview || document.fullscreenElement ? 1.0 : 0.96;
    const scale = Math.min(
      (window.innerWidth * pad) / 1280,
      (window.innerHeight * pad) / 720
    );
    document.documentElement.style.setProperty("--stage-scale", scale.toFixed(4));
  }

  /* ------------------------------------------------------------------------
     Theme Handling
     ------------------------------------------------------------------------ */
  function resolveThemeHref(themeName) {
    const link = document.getElementById("theme-link");
    if (!link) return "";
    const href = link.getAttribute("href") || "";
    const idx = href.lastIndexOf("/");
    const base = idx >= 0 ? href.slice(0, idx + 1) : "";
    return `${base}${themeName}.css`;
  }

  function applyTheme(themeName, persist = true, broadcast = true) {
    if (!themeName) return;
    currentTheme = themeName;
    const link = document.getElementById("theme-link");
    if (link) {
      const nextHref = resolveThemeHref(themeName);
      if (link.getAttribute("href") !== nextHref) {
        link.onload = () => {
          try {
            window.dispatchEvent(
              new CustomEvent("ppt:themechange", { detail: { theme: themeName } })
            );
          } catch (_) {}
        };
        link.setAttribute("href", nextHref);
      }
    }
    const pill = document.querySelector(".theme-pill");
    if (pill) pill.textContent = themeName;
    document.body.dataset.activeTheme = themeName;

    if (persist && !isPreview) {
      try {
        localStorage.setItem(STORAGE_THEME, themeName);
      } catch (_) {}
    }
    if (broadcast && !isPreview) {
      if (bc) bc.postMessage({ type: "theme-change", theme: themeName });
      syncPresenterFrames();
    }
    try {
      window.dispatchEvent(
        new CustomEvent("ppt:themechange", { detail: { theme: themeName } })
      );
    } catch (_) {}
  }

  function cycleTheme() {
    if (themes.length === 0) return;
    const idx = themes.indexOf(currentTheme);
    const next = themes[(idx + 1) % themes.length];
    applyTheme(next, true, true);
    showToast(`主题已切换：${next}`);
  }

  /* ------------------------------------------------------------------------
     Toast Helper
     ------------------------------------------------------------------------ */
  function showToast(msg) {
    const toast = document.getElementById("ppt-toast");
    if (!toast || isPreview) return;
    toast.textContent = msg;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 2200);
  }

  /* ------------------------------------------------------------------------
     Slide Navigation
     ------------------------------------------------------------------------ */
  function clampIdx(idx) {
    return Math.max(0, Math.min(total - 1, idx));
  }

  function getSlideTitle(slide, idx) {
    if (slide.dataset.title) return slide.dataset.title;
    const h = slide.querySelector("h1, h2, .slide-title");
    return h ? h.textContent.trim() : `Slide ${idx + 1}`;
  }

  function getNotesHtml(idx) {
    const slide = slides[idx];
    if (!slide) return "<p>（本页无备注）</p>";
    const notes = slide.querySelector("aside.notes, .notes");
    return notes ? notes.innerHTML.trim() : "<p>（本页无备注）</p>";
  }

  function gotoSlide(idx, options = {}) {
    const { updateHash = true, broadcast = true } = options;
    const next = clampIdx(idx);
    currentIdx = next;

    slides.forEach((s, i) => {
      s.classList.toggle("is-active", i === next);
    });

    if (!isPreview) {
      const fill = document.querySelector(".progress-fill");
      if (fill) {
        fill.style.width = `${((next + 1) / total) * 100}%`;
      }
      const num = document.querySelector(".slide-number");
      if (num) {
        const pad2 = (n) => String(n).padStart(2, "0");
        num.textContent = `${pad2(next + 1)} / ${pad2(total)}`;
      }
      const sectionPill = document.querySelector(".section-pill");
      if (sectionPill) {
        sectionPill.textContent = slides[next].dataset.section || "Slides";
      }

      if (updateHash) {
        const targetHash = `#/${next + 1}`;
        if (window.location.hash !== targetHash) {
          history.replaceState(null, "", targetHash);
        }
      }

      const drawer = document.getElementById("notes-drawer");
      if (drawer && drawer.classList.contains("is-open")) {
        renderNotesDrawer();
      }
      updateOverviewActive();
      updateNotesFooter();

      if (broadcast) {
        if (bc) bc.postMessage({ type: "goto", idx: next });
        syncPresenterFrames();
      }

      if (window.parent && window.parent !== window) {
        try {
          window.parent.postMessage(
            {
              type: "deck-slide-change",
              idx: next + 1,
              total,
              title: getSlideTitle(slides[next], next),
            },
            "*"
          );
        } catch (_) {}
      }
    }

    try {
      window.dispatchEvent(
        new CustomEvent("ppt:slidechange", {
          detail: { index: next, total, slide: slides[next] },
        })
      );
    } catch (_) {}
  }

  function parseHashIdx() {
    const m = window.location.hash.match(/^#\/(\d+)$/);
    if (!m) return 0;
    const n = parseInt(m[1], 10);
    return Number.isFinite(n) ? clampIdx(n - 1) : 0;
  }

  /* ------------------------------------------------------------------------
     Animation Replay (A)
     ------------------------------------------------------------------------ */
  function replayAnimations() {
    const active = slides[currentIdx];
    if (!active) return;
    active.classList.remove("is-active");
    void active.offsetWidth;
    active.classList.add("is-active");
    showToast("入场动画已重放");
  }

  /* ------------------------------------------------------------------------
     Overview Overlay (O)
     ------------------------------------------------------------------------ */
  const OVERVIEW_ACCENTS = [
    "#1d4ed8",
    "#0f766e",
    "#7c3aed",
    "#b45309",
    "#be123c",
    "#0369a1",
    "#047857",
  ];

  function overviewAccentFor(index) {
    return OVERVIEW_ACCENTS[index % OVERVIEW_ACCENTS.length];
  }

  function shortChapter(section) {
    if (!section) return "GENERAL";
    const parts = section
      .split(/[·•]/)
      .map((part) => part.trim())
      .filter(Boolean);
    const tail = parts[parts.length - 1] || section;
    return tail.length > 20 ? `${tail.slice(0, 19)}…` : tail;
  }

  function visibleOverviewCards() {
    return Array.from(document.querySelectorAll(".overview-card")).filter(
      (card) => !card.classList.contains("is-filtered")
    );
  }

  function updateOverviewCount(visible) {
    const count = document.querySelector("[data-overview-count]");
    if (!count) return;
    const shown =
      typeof visible === "number" ? visible : visibleOverviewCards().length;
    count.textContent = `${String(shown).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  }

  function ensureOverviewEmpty() {
    const grid = document.querySelector(".overview-grid");
    if (!grid) return null;
    let empty = grid.querySelector(".overview-empty");
    if (!empty) {
      empty = document.createElement("div");
      empty.className = "overview-empty";
      empty.textContent = "没有匹配的幻灯片 · 试试其它关键词";
      grid.appendChild(empty);
    }
    return empty;
  }

  function applyOverviewFilter(query) {
    overviewQuery = (query || "").trim().toLowerCase();
    const cards = Array.from(document.querySelectorAll(".overview-card"));
    let visible = 0;
    cards.forEach((card) => {
      const haystack = card.dataset.search || "";
      const hit = !overviewQuery || haystack.includes(overviewQuery);
      card.classList.toggle("is-filtered", !hit);
      if (hit) visible += 1;
    });
    const empty = ensureOverviewEmpty();
    if (empty) empty.style.display = visible === 0 ? "block" : "none";
    updateOverviewCount(visible);
    if (overviewFocus >= 0) {
      const current = cards[overviewFocus];
      if (!current || current.classList.contains("is-filtered")) {
        const first = visibleOverviewCards()[0];
        if (first) setOverviewFocus(Number(first.dataset.idx), false);
        else setOverviewFocus(-1, false);
      }
    }
  }

  function setOverviewFocus(index, scroll = true) {
    const cards = Array.from(document.querySelectorAll(".overview-card"));
    overviewFocus = index;
    cards.forEach((card, i) => {
      card.classList.toggle("is-focused", i === index);
    });
    if (scroll && index >= 0 && cards[index]) {
      cards[index].scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function moveOverviewFocus(key) {
    const cards = visibleOverviewCards();
    if (cards.length === 0) return;
    let pos = cards.findIndex(
      (card) => Number(card.dataset.idx) === overviewFocus
    );
    if (pos < 0) pos = 0;
    let columns = 1;
    const firstTop = cards[0].offsetTop;
    for (const card of cards) {
      if (card.offsetTop === firstTop) columns += 1;
      else break;
    }
    columns = Math.max(1, columns - 1);
    if (key === "Home") pos = 0;
    else if (key === "End") pos = cards.length - 1;
    else if (key === "ArrowRight") pos = Math.min(cards.length - 1, pos + 1);
    else if (key === "ArrowLeft") pos = Math.max(0, pos - 1);
    else if (key === "ArrowDown") pos = Math.min(cards.length - 1, pos + columns);
    else if (key === "ArrowUp") pos = Math.max(0, pos - columns);
    setOverviewFocus(Number(cards[pos].dataset.idx));
  }

  function buildOverview() {
    const overlay = document.getElementById("overview-overlay");
    if (!overlay) return;
    const grid = overlay.querySelector(".overview-grid");
    if (!grid) return;
    grid.innerHTML = "";
    slides.forEach((slide, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "overview-card";
      btn.dataset.idx = String(i);
      const num = String(i + 1).padStart(2, "0");
      const title = getSlideTitle(slide, i);
      const section = slide.dataset.section || "";
      const chapter = shortChapter(section);
      btn.dataset.search = `${title} ${section} ${chapter} 第${i + 1}页`.toLowerCase();
      btn.style.setProperty("--card-accent", overviewAccentFor(i));
      btn.innerHTML = `
        <div class="overview-card-top">
          <span class="overview-card-num">SLIDE ${num}</span>
          <span class="overview-card-chapter"></span>
        </div>
        <div class="overview-card-title"></div>
        <div class="overview-card-section"></div>
        <div class="overview-card-meta"><span>点击跳转</span><span class="arrow">→</span></div>
      `;
      btn.querySelector(".overview-card-chapter").textContent = chapter;
      btn.querySelector(".overview-card-title").textContent = title;
      btn.querySelector(".overview-card-section").textContent = section;
      btn.addEventListener("click", () => {
        gotoSlide(i);
        toggleOverview(false);
      });
      btn.addEventListener("focus", () => setOverviewFocus(i, false));
      btn.addEventListener("mouseenter", () => setOverviewFocus(i, false));
      grid.appendChild(btn);
    });
    const search = overlay.querySelector("[data-overview-search]");
    if (search) {
      search.value = "";
      search.addEventListener("input", () => applyOverviewFilter(search.value));
      search.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          toggleOverview(false);
        }
        if (event.key === "Enter") {
          const first = visibleOverviewCards()[0];
          if (first) {
            gotoSlide(Number(first.dataset.idx));
            toggleOverview(false);
          }
        }
      });
    }
    ensureOverviewEmpty();
    updateOverviewActive();
    updateOverviewCount();
  }

  function updateOverviewActive() {
    const overlay = document.getElementById("overview-overlay");
    if (!overlay) return;
    overlay.querySelectorAll(".overview-card").forEach((card, i) => {
      card.classList.toggle("is-current", i === currentIdx);
    });
  }

  function toggleOverview(force) {
    const overlay = document.getElementById("overview-overlay");
    if (!overlay) return;
    const open = typeof force === "boolean" ? force : !overlay.classList.contains("is-open");
    overlay.classList.toggle("is-open", open);
    if (open) {
      const search = overlay.querySelector("[data-overview-search]");
      if (search) search.value = "";
      applyOverviewFilter("");
      updateOverviewActive();
      setOverviewFocus(currentIdx, false);
    } else {
      const search = overlay.querySelector("[data-overview-search]");
      if (search && document.activeElement === search) search.blur();
      setOverviewFocus(-1, false);
    }
  }

  /* ------------------------------------------------------------------------
     Quick Notes Drawer (N)
     ------------------------------------------------------------------------ */
  function renderNotesDrawer() {
    const drawer = document.getElementById("notes-drawer");
    if (!drawer) return;
    const body = drawer.querySelector(".notes-drawer-body");
    const title = drawer.querySelector(".notes-slide-label");
    if (title) {
      title.textContent = `Slide ${currentIdx + 1}/${total} · 讲者逐字稿`;
    }
    if (body) {
      body.innerHTML = getNotesHtml(currentIdx);
    }
    updateNotesFooter();
  }

  function updateNotesFooter() {
    const progress = document.querySelector("[data-notes-progress]");
    if (!progress) return;
    const section = slides[currentIdx]?.dataset.section || "";
    progress.textContent = `${String(currentIdx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")} · ${section}`;
  }

  function toggleNotes(force) {
    const drawer = document.getElementById("notes-drawer");
    if (!drawer) return;
    const open = typeof force === "boolean" ? force : !drawer.classList.contains("is-open");
    drawer.classList.toggle("is-open", open);
    if (open) renderNotesDrawer();
  }

  /* ------------------------------------------------------------------------
     Fullscreen (F)
     ------------------------------------------------------------------------ */
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        showToast("当前嵌入模式无法全屏，请点击新窗口打开");
      });
    } else {
      document.exitFullscreen?.();
    }
  }

  /* ------------------------------------------------------------------------
     Presenter Mode Popup (S) — Magnetic Draggable & Resizable Cards
     ------------------------------------------------------------------------ */
  function syncPresenterFrames() {
    if (!presenterWin || presenterWin.closed) return;
    try {
      const doc = presenterWin.document;
      const curFrame = doc.getElementById("iframe-current");
      const nextFrame = doc.getElementById("iframe-next");
      const nextEnd = doc.getElementById("next-end-badge");
      const scriptBody = doc.getElementById("speaker-script-body");
      const counter = doc.getElementById("presenter-counter");

      if (curFrame && curFrame.contentWindow) {
        curFrame.contentWindow.postMessage(
          { type: "preview-goto", idx: currentIdx, theme: currentTheme },
          "*"
        );
      }
      const nextIdx = Math.min(currentIdx + 1, total - 1);
      if (nextFrame && nextFrame.contentWindow) {
        nextFrame.contentWindow.postMessage(
          { type: "preview-goto", idx: nextIdx, theme: currentTheme },
          "*"
        );
      }
      if (nextEnd) {
        nextEnd.style.display = currentIdx >= total - 1 ? "flex" : "none";
      }
      if (scriptBody) {
        scriptBody.innerHTML = getNotesHtml(currentIdx);
        scriptBody.scrollTop = 0;
      }
      if (counter) {
        counter.textContent = `${String(currentIdx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
      }
      const topCounter = doc.getElementById("presenter-top-counter");
      if (topCounter) {
        topCounter.textContent = `${String(currentIdx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
      }
      const progress = doc.getElementById("presenter-progress");
      if (progress) {
        progress.style.width = `${((currentIdx + 1) / total) * 100}%`;
      }
    } catch (_) {}
  }

  function openPresenter() {
    if (presenterWin && !presenterWin.closed) {
      presenterWin.focus();
      syncPresenterFrames();
      return;
    }

    const win = window.open(
      "",
      `html-ppt-presenter-${deckId}`,
      "width=1260,height=780,resizable=yes,scrollbars=no"
    );
    if (!win) {
      showToast("浏览器拦截了演讲者弹窗，请允许弹出窗口或按 N 看提词抽屉");
      return;
    }
    presenterWin = win;

    const baseUrl = window.location.href.split(/[?#]/)[0];
    const curPreviewUrl = `${baseUrl}?preview=${currentIdx + 1}&theme=${encodeURIComponent(currentTheme)}`;
    const nextPreviewUrl = `${baseUrl}?preview=${Math.min(currentIdx + 2, total)}&theme=${encodeURIComponent(currentTheme)}`;

    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>Presenter · ${document.title}</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
    background: #0f172a; color: #e2e8f0;
    font-family: "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    user-select: none;
  }
  .topbar {
    height: 48px; padding: 0 16px;
    background: #111827; border-bottom: 1px solid #334155;
    display: flex; align-items: center; justify-content: space-between;
    font-size: 13px;
    position: relative;
  }
  .topbar-left { display: flex; align-items: center; gap: 12px; font-weight: 600; min-width: 0; }
  .topbar-left .deck-name {
    font-size: 12px; color: #cbd5e1; font-weight: 600;
    max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .topbar-left .slide-now {
    font-family: ui-monospace, Consolas, monospace; font-size: 11px;
    color: #7dd3fc; border: 1px solid #334155; border-radius: 999px;
    padding: 2px 8px; white-space: nowrap;
  }
  .topbar-hints { color: #94a3b8; font-size: 11.5px; }
  .topbar-actions { display: flex; align-items: center; gap: 8px; }
  .top-progress {
    position: absolute; left: 0; bottom: -1px; height: 2px; width: 0;
    background: linear-gradient(90deg, #3b82f6, #a855f7, #22c55e);
    transition: width 0.3s ease;
  }
  .btn {
    border: 1px solid #475569; background: #1e293b; color: #e2e8f0;
    padding: 5px 11px; border-radius: 6px; font-size: 12px; cursor: pointer;
    white-space: nowrap;
  }
  .btn:hover { background: #334155; border-color: #60a5fa; }
  .btn-mini {
    padding: 2px 7px; font-size: 10px; font-weight: 700;
    border-radius: 5px; letter-spacing: 0.03em;
  }
  .btn-mini.is-on {
    background: #14532d; border-color: #22c55e; color: #bbf7d0;
  }
  .canvas {
    position: relative;
    width: 100%;
    height: calc(100vh - 48px);
    overflow: hidden;
  }
  .m-card {
    position: absolute;
    background: #1e293b;
    border: 1px solid #334155;
    border-radius: 10px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .m-card-head {
    height: 34px; padding: 0 12px;
    background: #0f172a;
    border-bottom: 1px solid #334155;
    display: flex; align-items: center; justify-content: space-between;
    gap: 8px;
    font-size: 12px; font-weight: 700; letter-spacing: 0.04em;
    cursor: move;
    flex-shrink: 0;
  }
  .m-card-head .head-right { display: flex; align-items: center; gap: 7px; }
  .m-card-head .sync-note { color: #64748b; font-size: 10px; font-weight: 600; }
  .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-right: 7px; }
  .dot-blue { background: #3b82f6; }
  .dot-purple { background: #a855f7; }
  .dot-orange { background: #f97316; }
  .dot-green { background: #22c55e; }
  .m-card-body {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  iframe {
    width: 100%;
    height: 100%;
    border: none;
    background: #ffffff;
    pointer-events: none;
  }
  .m-card.is-interactive {
    border-color: #22c55e;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(34, 197, 94, 0.4);
  }
  .m-card.is-interactive iframe { pointer-events: auto; }
  .m-card.is-interactive .m-card-head { border-bottom-color: #22c55e; }
  .end-badge {
    position: absolute; inset: 0;
    background: rgba(15, 23, 42, 0.86);
    color: #cbd5e1;
    display: none;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    letter-spacing: 0.08em;
    font-size: 15px;
  }
  .script-body {
    height: 100%;
    overflow-y: auto;
    padding: 16px 20px;
    font-size: 19px;
    line-height: 1.72;
    color: #f1f5f9;
    user-select: text;
  }
  .script-body p { margin: 0 0 14px 0; }
  .script-body strong { color: #fbbf24; }
  .timer-body {
    height: 100%;
    padding: 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 12px;
  }
  .timer-clock {
    font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
    font-size: 42px;
    font-weight: 800;
    color: #4ade80;
    letter-spacing: 0.04em;
    text-align: center;
  }
  .timer-meta {
    text-align: center;
    font-size: 15px;
    color: #cbd5e1;
    font-family: ui-monospace, Consolas, monospace;
  }
  .timer-controls {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .resize-handle {
    position: absolute;
    right: 0; bottom: 0;
    width: 16px; height: 16px;
    cursor: nwse-resize;
    background: linear-gradient(135deg, transparent 50%, #64748b 50%);
    opacity: 0.65;
  }
  .resize-handle:hover { opacity: 1; }
</style>
</head>
<body>
  <div class="topbar">
    <div class="topbar-left">
      <span>🎤 演讲者控制台</span>
      <span class="deck-name">${document.title}</span>
      <span class="slide-now" id="presenter-top-counter">01 / 01</span>
      <span class="topbar-hints">← → 翻页 · R 重置计时 · Esc 关闭 · 拖拽标题栏 · 右下角缩放</span>
    </div>
    <div class="topbar-actions">
      <button class="btn" id="btn-presenter-theme">切换主题 (T)</button>
      <button class="btn" id="btn-reset-layout">Reset layout</button>
    </div>
    <div class="top-progress" id="presenter-progress"></div>
  </div>
  <div class="canvas" id="canvas">
    <div class="m-card" data-card="current" id="card-current">
      <div class="m-card-head">
        <span><span class="dot dot-blue"></span>CURRENT</span>
        <span class="head-right">
          <span class="sync-note">实时同步</span>
          <button class="btn btn-mini" type="button" data-interact="current" title="允许在预览中直接操作互动演示">互动 OFF</button>
        </span>
      </div>
      <div class="m-card-body">
        <iframe id="iframe-current" src="${curPreviewUrl}"></iframe>
      </div>
      <div class="resize-handle"></div>
    </div>

    <div class="m-card" data-card="next" id="card-next">
      <div class="m-card-head">
        <span><span class="dot dot-purple"></span>NEXT</span>
        <span class="head-right">
          <span class="sync-note">下一页预览</span>
          <button class="btn btn-mini" type="button" data-interact="next" title="允许在预览中直接操作互动演示">互动 OFF</button>
        </span>
      </div>
      <div class="m-card-body">
        <iframe id="iframe-next" src="${nextPreviewUrl}"></iframe>
        <div class="end-badge" id="next-end-badge">END OF DECK</div>
      </div>
      <div class="resize-handle"></div>
    </div>

    <div class="m-card" data-card="script" id="card-script">
      <div class="m-card-head"><span><span class="dot dot-orange"></span>SPEAKER SCRIPT</span><span>逐字稿提示</span></div>
      <div class="m-card-body">
        <div class="script-body" id="speaker-script-body"></div>
      </div>
      <div class="resize-handle"></div>
    </div>

    <div class="m-card" data-card="timer" id="card-timer">
      <div class="m-card-head"><span><span class="dot dot-green"></span>TIMER</span><span>节奏控制</span></div>
      <div class="m-card-body">
        <div class="timer-body">
          <div>
            <div class="timer-clock" id="timer-clock">00:00</div>
            <div class="timer-meta" id="presenter-counter">01 / 01</div>
          </div>
          <div class="timer-controls">
            <button class="btn" id="btn-prev">← 上一页</button>
            <button class="btn" id="btn-next">下一页 →</button>
            <button class="btn" id="btn-toggle-timer">暂停计时</button>
            <button class="btn" id="btn-reset-timer">重置 (R)</button>
          </div>
        </div>
      </div>
      <div class="resize-handle"></div>
    </div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();

    const pDoc = win.document;
    const canvas = pDoc.getElementById("canvas");

    function defaultLayout() {
      const w = canvas.clientWidth || 1240;
      const h = canvas.clientHeight || 720;
      const gap = 12;
      const topH = Math.round(h * 0.50);
      const botH = h - topH - gap * 3;
      const halfW = Math.round((w - gap * 3) * 0.5);
      const scriptW = Math.round((w - gap * 3) * 0.68);
      const timerW = w - gap * 3 - scriptW;
      return {
        current: { left: gap, top: gap, width: halfW, height: topH },
        next: { left: gap * 2 + halfW, top: gap, width: w - gap * 3 - halfW, height: topH },
        script: { left: gap, top: topH + gap * 2, width: scriptW, height: botH },
        timer: { left: gap * 2 + scriptW, top: topH + gap * 2, width: timerW, height: botH },
      };
    }

    function applyLayout(layout) {
      Object.entries(layout).forEach(([key, rect]) => {
        const el = pDoc.getElementById(`card-${key}`);
        if (!el || !rect) return;
        el.style.left = `${rect.left}px`;
        el.style.top = `${rect.top}px`;
        el.style.width = `${rect.width}px`;
        el.style.height = `${rect.height}px`;
      });
    }

    function saveLayout() {
      const out = {};
      ["current", "next", "script", "timer"].forEach((key) => {
        const el = pDoc.getElementById(`card-${key}`);
        if (el) {
          out[key] = {
            left: parseInt(el.style.left, 10) || 0,
            top: parseInt(el.style.top, 10) || 0,
            width: parseInt(el.style.width, 10) || 300,
            height: parseInt(el.style.height, 10) || 220,
          };
        }
      });
      try {
        localStorage.setItem(STORAGE_LAYOUT, JSON.stringify(out));
      } catch (_) {}
    }

    let initialLayout = null;
    try {
      const saved = localStorage.getItem(STORAGE_LAYOUT);
      if (saved) initialLayout = JSON.parse(saved);
    } catch (_) {}
    applyLayout(initialLayout || defaultLayout());

    // Magnetic drag & resize
    const SNAP = 12;
    const snapVal = (v) => Math.round(v / SNAP) * SNAP;

    pDoc.querySelectorAll(".m-card").forEach((card) => {
      const head = card.querySelector(".m-card-head");
      const resizer = card.querySelector(".resize-handle");

      head.addEventListener("mousedown", (e) => {
        if (e.target.closest("button")) return;
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const origL = card.offsetLeft;
        const origT = card.offsetTop;
        const maxL = Math.max(0, canvas.clientWidth - card.offsetWidth);
        const maxT = Math.max(0, canvas.clientHeight - card.offsetHeight);

        const onMove = (ev) => {
          const nl = Math.max(0, Math.min(maxL, snapVal(origL + ev.clientX - startX)));
          const nt = Math.max(0, Math.min(maxT, snapVal(origT + ev.clientY - startY)));
          card.style.left = `${nl}px`;
          card.style.top = `${nt}px`;
        };
        const onUp = () => {
          pDoc.removeEventListener("mousemove", onMove);
          pDoc.removeEventListener("mouseup", onUp);
          saveLayout();
        };
        pDoc.addEventListener("mousemove", onMove);
        pDoc.addEventListener("mouseup", onUp);
      });

      resizer.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const origW = card.offsetWidth;
        const origH = card.offsetHeight;
        const maxW = canvas.clientWidth - card.offsetLeft;
        const maxH = canvas.clientHeight - card.offsetTop;

        const onMove = (ev) => {
          const nw = Math.max(220, Math.min(maxW, snapVal(origW + ev.clientX - startX)));
          const nh = Math.max(160, Math.min(maxH, snapVal(origH + ev.clientY - startY)));
          card.style.width = `${nw}px`;
          card.style.height = `${nh}px`;
        };
        const onUp = () => {
          pDoc.removeEventListener("mousemove", onMove);
          pDoc.removeEventListener("mouseup", onUp);
          saveLayout();
        };
        pDoc.addEventListener("mousemove", onMove);
        pDoc.addEventListener("mouseup", onUp);
      });
    });

    pDoc.getElementById("btn-reset-layout").addEventListener("click", () => {
      try {
        localStorage.removeItem(STORAGE_LAYOUT);
      } catch (_) {}
      applyLayout(defaultLayout());
    });

    pDoc.getElementById("btn-presenter-theme").addEventListener("click", () => {
      cycleTheme();
    });

    pDoc.querySelectorAll("[data-interact]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const key = btn.getAttribute("data-interact");
        const card = pDoc.getElementById(`card-${key}`);
        if (!card) return;
        const on = card.classList.toggle("is-interactive");
        btn.classList.toggle("is-on", on);
        btn.textContent = on ? "互动 ON" : "互动 OFF";
      });
    });

    // Timer
    let elapsed = 0;
    let running = true;
    const clockEl = pDoc.getElementById("timer-clock");
    const toggleBtn = pDoc.getElementById("btn-toggle-timer");

    function renderClock() {
      const m = String(Math.floor(elapsed / 60)).padStart(2, "0");
      const s = String(elapsed % 60).padStart(2, "0");
      clockEl.textContent = `${m}:${s}`;
    }

    const timerInterval = win.setInterval(() => {
      if (win.closed) {
        clearInterval(timerInterval);
        return;
      }
      if (running) {
        elapsed += 1;
        renderClock();
      }
    }, 1000);

    function resetTimer() {
      elapsed = 0;
      renderClock();
    }

    toggleBtn.addEventListener("click", () => {
      running = !running;
      toggleBtn.textContent = running ? "暂停计时" : "继续计时";
    });
    pDoc.getElementById("btn-reset-timer").addEventListener("click", resetTimer);
    pDoc.getElementById("btn-prev").addEventListener("click", () => gotoSlide(currentIdx - 1));
    pDoc.getElementById("btn-next").addEventListener("click", () => gotoSlide(currentIdx + 1));

    win.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        gotoSlide(currentIdx - 1);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        gotoSlide(currentIdx + 1);
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        resetTimer();
      } else if (e.key === "Escape") {
        win.close();
      }
    });

    win.addEventListener("beforeunload", () => {
      clearInterval(timerInterval);
      if (presenterWin === win) presenterWin = null;
    });

    const curFrame = pDoc.getElementById("iframe-current");
    const nextFrame = pDoc.getElementById("iframe-next");
    curFrame.addEventListener("load", syncPresenterFrames);
    nextFrame.addEventListener("load", syncPresenterFrames);
    syncPresenterFrames();
  }

  /* ------------------------------------------------------------------------
     Keyboard Shortcuts & HUD Bindings
     ------------------------------------------------------------------------ */
  function bindEvents() {
    window.addEventListener("resize", updateScale);
    document.addEventListener("fullscreenchange", updateScale);

    if (isPreview) {
      window.addEventListener("message", (e) => {
        const msg = e.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "preview-goto") {
          gotoSlide(msg.idx, { updateHash: false, broadcast: false });
          if (msg.theme) applyTheme(msg.theme, false, false);
        } else if (msg.type === "theme-change" && msg.theme) {
          applyTheme(msg.theme, false, false);
        }
      });
      return;
    }

    window.addEventListener("hashchange", () => {
      gotoSlide(parseHashIdx(), { updateHash: false });
    });

    if (bc) {
      bc.addEventListener("message", (e) => {
        const msg = e.data;
        if (!msg) return;
        if (msg.type === "goto" && typeof msg.idx === "number") {
          gotoSlide(msg.idx, { broadcast: false });
        } else if (msg.type === "theme-change" && msg.theme) {
          applyTheme(msg.theme, true, false);
        }
      });
    }

    document.addEventListener("keydown", (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return;
      if (tag === "INPUT") {
        const inputType = (e.target.type || "text").toLowerCase();
        if (inputType === "checkbox" || inputType === "radio") {
          if (e.key === " ") return;
        } else if (inputType !== "button" && inputType !== "submit" && inputType !== "reset") {
          if (e.key === "Escape" && e.target.matches("[data-overview-search]")) {
            toggleOverview(false);
          }
          return;
        }
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const overviewOpen = document.getElementById("overview-overlay")?.classList.contains("is-open");

      if (overviewOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          toggleOverview(false);
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (overviewFocus >= 0 && slides[overviewFocus]) {
            gotoSlide(overviewFocus);
            toggleOverview(false);
          }
          return;
        }
        if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(e.key)) {
          e.preventDefault();
          moveOverviewFocus(e.key);
          return;
        }
        if (/^[1-9]$/.test(e.key)) {
          const target = Number(e.key) - 1;
          if (target < total) {
            e.preventDefault();
            gotoSlide(target);
            toggleOverview(false);
          }
          return;
        }
      }

      switch (e.key) {
        case "ArrowRight":
        case "ArrowDown":
        case "PageDown":
        case " ":
          e.preventDefault();
          if (!overviewOpen) gotoSlide(currentIdx + 1);
          break;
        case "ArrowLeft":
        case "ArrowUp":
        case "PageUp":
          e.preventDefault();
          if (!overviewOpen) gotoSlide(currentIdx - 1);
          break;
        case "Home":
          e.preventDefault();
          gotoSlide(0);
          break;
        case "End":
          e.preventDefault();
          gotoSlide(total - 1);
          break;
        case "f":
        case "F":
          e.preventDefault();
          toggleFullscreen();
          break;
        case "o":
        case "O":
          e.preventDefault();
          toggleOverview();
          break;
        case "t":
        case "T":
          e.preventDefault();
          cycleTheme();
          break;
        case "a":
        case "A":
          e.preventDefault();
          replayAnimations();
          break;
        case "n":
        case "N":
          e.preventDefault();
          toggleNotes();
          break;
        case "s":
        case "S":
          e.preventDefault();
          openPresenter();
          break;
        case "Escape":
          toggleOverview(false);
          toggleNotes(false);
          break;
      }
    });

    // HUD buttons
    document.querySelectorAll("[data-ppt-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.getAttribute("data-ppt-action");
        if (act === "prev") gotoSlide(currentIdx - 1);
        else if (act === "next") gotoSlide(currentIdx + 1);
        else if (act === "overview") toggleOverview();
        else if (act === "notes") toggleNotes();
        else if (act === "presenter") openPresenter();
        else if (act === "theme") cycleTheme();
        else if (act === "fullscreen") toggleFullscreen();
        else if (act === "close-overview") toggleOverview(false);
        else if (act === "close-notes") toggleNotes(false);
      });
    });

    // Expose safe parent control bridge
    window.addEventListener("message", (e) => {
      const msg = e.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "deck-command") {
        if (msg.action === "prev") gotoSlide(currentIdx - 1);
        else if (msg.action === "next") gotoSlide(currentIdx + 1);
        else if (msg.action === "goto" && typeof msg.idx === "number") gotoSlide(msg.idx);
        else if (msg.action === "theme") cycleTheme();
        else if (msg.action === "overview") toggleOverview();
        else if (msg.action === "notes") toggleNotes();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Public API (used by deck-specific interactive demos)
     ------------------------------------------------------------------------ */
  window.PPTDeck = {
    goto(index) {
      gotoSlide(index);
    },
    next() {
      gotoSlide(currentIdx + 1);
    },
    prev() {
      gotoSlide(currentIdx - 1);
    },
    toast(message) {
      showToast(message);
    },
    setTheme(name) {
      if (themes.includes(name)) applyTheme(name, true, true);
    },
    cycleTheme,
    get state() {
      return {
        index: currentIdx,
        total,
        theme: currentTheme,
        preview: isPreview,
        themes: themes.slice(),
      };
    },
  };

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  function init() {
    if (isPreview) {
      document.documentElement.classList.add("is-preview");
      const previewTheme = params.get("theme");
      if (previewTheme) {
        applyTheme(previewTheme, false, false);
      } else {
        try {
          const saved = localStorage.getItem(STORAGE_THEME);
          if (saved && themes.includes(saved)) applyTheme(saved, false, false);
        } catch (_) {}
      }
      const n = parseInt(previewParam, 10);
      gotoSlide(Number.isFinite(n) ? clampIdx(n - 1) : 0, {
        updateHash: false,
        broadcast: false,
      });
    } else {
      const urlTheme = params.get("theme");
      try {
        const saved = localStorage.getItem(STORAGE_THEME);
        if (urlTheme && themes.includes(urlTheme)) {
          applyTheme(urlTheme, true, false);
        } else if (saved && themes.includes(saved)) {
          applyTheme(saved, false, false);
        } else {
          applyTheme(themes[0], false, false);
        }
      } catch (_) {
        applyTheme(themes[0], false, false);
      }
      buildOverview();
      gotoSlide(parseHashIdx(), { updateHash: true, broadcast: false });
    }

    updateScale();
    bindEvents();
  }

  init();
})();
