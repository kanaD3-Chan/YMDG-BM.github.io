/* ==========================================================================
   Cross-Modality Steganography Theory · Interactive Teaching Demos
   Native Canvas / DOM only. No external dependencies.
   Loaded after the deck runtime and works in both normal and ?preview=N mode.
   ========================================================================== */
(function () {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const isPreview = document.documentElement.classList.contains("is-preview");
  const reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function cssVar(name, fallback) {
    const value = getComputedStyle(document.body).getPropertyValue(name).trim();
    return value || fallback;
  }

  function palette() {
    return {
      bg: cssVar("--viz-bg", "#0e1724"),
      bg2: cssVar("--viz-bg-2", "#162235"),
      text: cssVar("--viz-text", "#e8f0fb"),
      muted: cssVar("--viz-muted", "#9fb0c7"),
      grid: cssVar("--viz-grid", "rgba(148,180,216,.18)"),
      axis: cssVar("--viz-axis", "rgba(209,224,242,.72)"),
      good: cssVar("--viz-good", "#4ade80"),
      bad: cssVar("--viz-bad", "#fb7185"),
      warn: cssVar("--viz-warn", "#fbbf24"),
      accent: cssVar("--accent", "#1d4ed8"),
      accent2: cssVar("--accent-2", "#0f766e"),
      curve: cssVar("--curve", "#67a9ff"),
      curve2: cssVar("--curve-2", "#45c8b0"),
      text1: cssVar("--text-1", "#182026"),
      text2: cssVar("--text-2", "#4a5568"),
      text3: cssVar("--text-3", "#718096"),
      border: cssVar("--border-strong", "rgba(24,32,38,.28)"),
    };
  }

  function setupCanvas(canvas, width, height) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height, ratio };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function random() {
      a += 0x6d2b79f5;
      a = Math.imul(a ^ (a >>> 15), a | 1);
      a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
      return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
    };
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  const redrawers = [];

  function registerRedraw(fn) {
    redrawers.push(fn);
  }

  let redrawTimer = null;
  function redrawAll() {
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => {
      redrawers.forEach((fn) => {
        try {
          fn();
        } catch (_) {}
      });
    }, 70);
  }

  window.addEventListener("ppt:themechange", redrawAll);

  /* ======================================================================
     1. Slide 2 · UTF-8 X-ray console
     ====================================================================== */
  function initXrayConsole() {
    const root = $("[data-demo='xray']");
    if (!root) return;

    const screen = $("[data-xray-screen]", root);
    const status = $("[data-xray-status]", root);
    const statBytes = $("[data-stat-bytes]", root);
    const statChars = $("[data-stat-chars]", root);
    const statZwc = $("[data-stat-zwc]", root);
    const tabs = $$("[data-xray-mode]", root);

    const ZW_INFO = {
      "200B": { name: "ZWSP · 零宽空格", bytes: "E2 80 8B" },
      "200C": { name: "ZWNJ · 零宽不连字", bytes: "E2 80 8C" },
      "200D": { name: "ZWJ · 零宽连接符", bytes: "E2 80 8D" },
      FEFF: { name: "BOM / ZWNBSP · 零宽不换行空格", bytes: "EF BB BF" },
    };

    const SEGMENTS = [
      ["隐", "200B"],
      ["写", "200C"],
      ["术", "200D"],
      ["的", "FEFF"],
      ["目", "200B"],
      ["标", "200C"],
      ["不", "200D"],
      ["是", "FEFF"],
      ["让", "200B"],
      ["信", "200C"],
      ["息", "200D"],
      ["无", "FEFF"],
      ["法", "200B"],
      ["阅", "200C"],
      ["读", "200D"],
      ["，", "FEFF"],
      ["而", "200B"],
      ["是", "200C"],
      ["让", "200D"],
      ["观", "FEFF"],
      ["察", "200B"],
      ["者", "200C"],
      ["根", "200D"],
      ["本", "FEFF"],
      ["不", "200B"],
      ["知", "200C"],
      ["道", "200D"],
      ["信", "FEFF"],
      ["息", "200B"],
      ["存", "200C"],
      ["在", "200D"],
      ["。", "FEFF"],
    ];

    const fullText = SEGMENTS.map(
      ([char, code]) => char + String.fromCodePoint(parseInt(code, 16))
    ).join("");
    const totalBytes = new TextEncoder().encode(fullText).length;
    const zwcCount = SEGMENTS.length;
    const visibleCount = SEGMENTS.length;

    if (statChars) statChars.textContent = String(visibleCount);
    if (statZwc) statZwc.textContent = String(zwcCount);
    if (statBytes) statBytes.textContent = `${totalBytes} B`;

    function setStatus(text, tone) {
      if (!status) return;
      status.textContent = text;
      status.dataset.tone = tone || "neutral";
    }

    function renderNormal() {
      screen.textContent = fullText;
      screen.classList.remove("is-xray-on", "is-hex-on");
      screen.classList.add("is-normal-on");
      setStatus("可见字符完全正常 · 0 处可疑", "neutral");
    }

    function renderXray() {
      screen.classList.remove("is-normal-on", "is-hex-on");
      screen.classList.add("is-xray-on", "is-revealing");
      screen.innerHTML = "";
      const frag = document.createDocumentFragment();
      SEGMENTS.forEach(([char, code], index) => {
        const charSpan = document.createElement("span");
        charSpan.className = "xray-char";
        charSpan.textContent = char;
        frag.appendChild(charSpan);
        const chip = document.createElement("span");
        chip.className = "zwc-chip xray-reveal xray-chip";
        chip.textContent = `[${code}]`;
        chip.tabIndex = 0;
        chip.dataset.tip =
          `真实码点：U+${code}` +
          "|" +
          `${ZW_INFO[code].name}` +
          "|" +
          `UTF-8 编码：${ZW_INFO[code].bytes}` +
          "|" +
          "屏幕宽度：0 px · 文件里却真实占用 3 字节";
        chip.style.animationDelay = `${Math.min(index * 14, 260)}ms`;
        frag.appendChild(chip);
      });
      screen.appendChild(frag);
      setStatus(`${zwcCount} 个零宽字符现形 · 表面却“什么都没变”`, "danger");
      setTimeout(() => screen.classList.remove("is-revealing"), 700);
    }

    function renderHex() {
      screen.classList.remove("is-normal-on", "is-xray-on", "is-revealing");
      screen.classList.add("is-hex-on");
      const tokens = [];
      SEGMENTS.forEach(([char, code]) => {
        for (const byte of new TextEncoder().encode(char)) {
          tokens.push({ hex: byte, zw: false, code });
        }
        for (const byte of new TextEncoder().encode(String.fromCodePoint(parseInt(code, 16)))) {
          tokens.push({ hex: byte, zw: true, code });
        }
      });
      const perRow = 12;
      const maxRows = 6;
      const rows = Math.min(maxRows, Math.ceil(tokens.length / perRow));
      const parts = [];
      for (let row = 0; row < rows; row += 1) {
        const offset = (row * perRow).toString(16).toUpperCase().padStart(4, "0");
        const cells = tokens
          .slice(row * perRow, row * perRow + perRow)
          .map((token) => {
            const cls = token.zw ? "hex-byte is-zw" : "hex-byte";
            const tip = token.zw
              ? `${ZW_INFO[token.code].name} · ${ZW_INFO[token.code].bytes}`
              : "可见字符的 UTF-8 字节";
            return `<span class="${cls}" data-tip="${tip}">${token.hex
              .toString(16)
              .toUpperCase()
              .padStart(2, "0")}</span>`;
          })
          .join(" ");
        parts.push(
          `<div class="hex-row"><span class="hex-off">${offset}</span><span class="hex-cells">${cells}</span></div>`
        );
      }
      if (tokens.length > rows * perRow) {
        parts.push(
          `<div class="hex-more">… 其余 ${tokens.length - rows * perRow} 字节省略</div>`
        );
      }
      screen.innerHTML = parts.join("");
      setStatus(`${totalBytes} 字节 · 其中 ${zwcCount * 3} 字节完全不可见`, "warn");
    }

    function setMode(mode) {
      tabs.forEach((tab) => {
        tab.setAttribute("aria-pressed", String(tab.dataset.xrayMode === mode));
      });
      if (mode === "xray") renderXray();
      else if (mode === "hex") renderHex();
      else renderNormal();
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => setMode(tab.dataset.xrayMode));
    });

    if (screen) {
      screen.addEventListener("click", () => {
        if (screen.classList.contains("is-normal-on")) setMode("xray");
      });
    }

    setMode("normal");
  }

  /* ======================================================================
     2. Slide 4 · Sequential LSB forensic canvas
     ====================================================================== */
  function initLsbDemo() {
    const root = $("[data-demo='lsb']");
    if (!root) return;
    const canvas = $("[data-lsb-canvas]", root);
    if (!canvas) return;

    const W = 512;
    const H = 512;
    const PIXELS = W * H;
    const PAYLOAD_BYTES = 24 * 1024;
    const TOTAL_BITS = PAYLOAD_BYTES * 8;
    const CHANNELS = 3;

    const carrier = new Uint8ClampedArray(PIXELS * 4);
    const centers = [
      [W * 0.28, H * 0.32, W * 0.16],
      [W * 0.72, H * 0.62, W * 0.22],
      [W * 0.5, H * 0.2, W * 0.1],
    ];

    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        let r = 36 + (160 * x) / W;
        let g = 52 + (150 * y) / H;
        let b = 120 + 70 * (Math.sin(x * 0.02) * 0.5 + 0.5);
        for (let c = 0; c < centers.length; c += 1) {
          const [cx, cy, radius] = centers[c];
          const distance = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
          const ring = Math.abs(distance - radius);
          if (ring < 3) {
            r += 70;
            g += 45;
            b += 30;
          } else if (distance < radius) {
            r += 12;
            g += 8;
            b += 18;
          }
        }
        if (x % 64 === 0 || y % 64 === 0) {
          r = Math.min(r * 0.55 + 40, 255);
          g = Math.min(g * 0.55 + 40, 255);
          b = Math.min(b * 0.55 + 60, 255);
        }
        const texture = (((Math.floor(x / 4) + Math.floor(y / 4)) & 1) || 0) * 8;
        const index = (y * W + x) * 4;
        carrier[index] = clamp(Math.trunc(r + texture), 0, 255);
        carrier[index + 1] = clamp(Math.trunc(g + texture), 0, 255);
        carrier[index + 2] = clamp(Math.trunc(b + texture), 0, 255);
        carrier[index + 3] = 255;
      }
    }

    const payloadBits = new Uint8Array(TOTAL_BITS);
    const bitRandom = mulberry32(0x51e9c0de);
    for (let i = 0; i < TOTAL_BITS; i += 1) payloadBits[i] = bitRandom() < 0.5 ? 0 : 1;

    function buildEmbedded(order) {
      const pixels = new Uint8ClampedArray(carrier);
      const diff = new Uint8Array(PIXELS);
      let changed = 0;
      let changedPixels = 0;
      for (let i = 0; i < TOTAL_BITS; i += 1) {
        const slot = order ? order[i] : i;
        const pixel = (slot / CHANNELS) | 0;
        const channel = slot % CHANNELS;
        const offset = pixel * 4 + channel;
        const before = pixels[offset];
        const after = (before & 0xfe) | payloadBits[i];
        if (after !== before) {
          changed += 1;
          if (!diff[pixel]) changedPixels += 1;
          diff[pixel] = 1;
        }
        pixels[offset] = after;
      }
      return { pixels, diff, changed, changedPixels };
    }

    const sequential = buildEmbedded(null);
    const randomOrder = new Uint32Array(PIXELS * CHANNELS);
    for (let i = 0; i < randomOrder.length; i += 1) randomOrder[i] = i;
    const shuffleRandom = mulberry32(0xc0ffee);
    for (let i = randomOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(shuffleRandom() * (i + 1));
      const swap = randomOrder[i];
      randomOrder[i] = randomOrder[j];
      randomOrder[j] = swap;
    }
    const shuffled = buildEmbedded(randomOrder);

    const boundaryRows = Math.ceil(TOTAL_BITS / CHANNELS / W);
    const mse = sequential.changed / (PIXELS * CHANNELS);
    const psnr = 10 * Math.log10(65025 / mse);

    const sourceCache = new Map();

    function getSource(mode, random) {
      const key = `${mode}:${random ? "r" : "s"}`;
      if (sourceCache.has(key)) return sourceCache.get(key);
      const source = document.createElement("canvas");
      source.width = W;
      source.height = H;
      const sctx = source.getContext("2d");
      const image = sctx.createImageData(W, H);
      const chosen = random ? shuffled : sequential;
      for (let pixel = 0; pixel < PIXELS; pixel += 1) {
        const offset = pixel * 4;
        let r = 0;
        let g = 0;
        let b = 0;
        if (mode === "stego") {
          r = chosen.pixels[offset];
          g = chosen.pixels[offset + 1];
          b = chosen.pixels[offset + 2];
        } else if (mode === "diff") {
          const value = chosen.diff[pixel] ? 64 : 0;
          r = value;
          g = value;
          b = value;
        } else {
          const bit = mode === "bit7" ? 7 : 0;
          const value = ((chosen.pixels[offset] >> bit) & 1) * 255;
          r = value;
          g = value;
          b = value;
        }
        image.data[offset] = r;
        image.data[offset + 1] = g;
        image.data[offset + 2] = b;
        image.data[offset + 3] = 255;
      }
      sctx.putImageData(image, 0, 0);
      sourceCache.set(key, source);
      return source;
    }

    const modeLabels = {
      stego: "载密原图",
      diff: "差分热点 ×64",
      bit0: "位平面 Bit 0",
      bit7: "位平面 Bit 7",
    };
    const descriptions = {
      stego: () =>
        "左右两张图肉眼几乎完全一致；顺序 LSB 只改每通道最低位，单像素变化仅 ±1。",
      diff: () =>
        randomOn
          ? "PRNG 置乱后，修改点被均匀撒到全图，差分热点不再拼出连续的写入边界。"
          : `×64 灰度放大后，前 ${boundaryRows} 行被连续写入的区域直接连成一条亮带。`,
      bit0: () =>
        randomOn
          ? "位平面 0 已是均匀噪点：置乱打散了写入顺序，无法再靠“顶部横线”定位载荷。"
          : `位平面 0 顶部出现规则噪点带：顺序 LSB 把写入边界画在了第 ${boundaryRows} 行。`,
      bit7: () => "高阶位平面保留原始图像结构，LSB 写入对它几乎没有影响——对照之下更显 Bit 0 异常。",
    };

    let mode = "stego";
    let randomOn = false;
    const tabs = $$("[data-lsb-mode]", root);
    const prng = $("[data-lsb-prng]", root);
    const desc = $("[data-lsb-desc]", root);
    const psnrEl = $("[data-lsb-psnr]", root);
    const changedEl = $("[data-lsb-changed]", root);
    const boundaryEl = $("[data-lsb-boundary]", root);
    const modeEl = $("[data-lsb-mode-label]", root);

    if (psnrEl) psnrEl.textContent = `${psnr.toFixed(2)} dB`;
    if (changedEl) changedEl.textContent = `${(sequential.changedPixels / 1000).toFixed(1)}k`;
    if (boundaryEl) boundaryEl.textContent = randomOn ? "全图分散" : `第 0–${boundaryRows - 1} 行`;

    function draw() {
      const p = palette();
      const { ctx } = setupCanvas(canvas, 224, 224);
      ctx.fillStyle = p.bg;
      ctx.fillRect(0, 0, 224, 224);
      const source = getSource(mode, randomOn);
      ctx.imageSmoothingEnabled = mode === "stego";
      ctx.drawImage(source, 0, 0, W, H, 0, 0, 224, 224);

      if (!randomOn && (mode === "diff" || mode === "bit0") && boundaryRows < H) {
        const y = (boundaryRows / H) * 224;
        ctx.save();
        ctx.strokeStyle = p.bad;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(224, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(2,6,23,.68)";
        roundRect(ctx, 6, Math.min(196, y + 5), 96, 17, 4);
        ctx.fill();
        ctx.fillStyle = p.bad;
        ctx.font = "700 9px ui-monospace, Consolas, monospace";
        ctx.fillText(`写入边界 row ${boundaryRows}`, 11, Math.min(208, y + 17));
        ctx.restore();
      }

      ctx.strokeStyle = "rgba(255,255,255,.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, 223, 223);
    }

    function refreshText() {
      if (desc) desc.textContent = descriptions[mode]();
      if (modeEl) modeEl.textContent = modeLabels[mode];
      if (boundaryEl) boundaryEl.textContent = randomOn ? "全图分散" : `第 0–${boundaryRows - 1} 行`;
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        mode = tab.dataset.lsbMode;
        tabs.forEach((item) =>
          item.setAttribute("aria-pressed", String(item.dataset.lsbMode === mode))
        );
        refreshText();
        draw();
      });
    });

    if (prng) {
      prng.addEventListener("change", () => {
        randomOn = prng.checked;
        root.classList.toggle("is-prng", randomOn);
        refreshText();
        draw();
      });
    }

    canvas.addEventListener("click", () => {
      const order = ["stego", "diff", "bit0", "bit7"];
      mode = order[(order.indexOf(mode) + 1) % order.length];
      tabs.forEach((item) =>
        item.setAttribute("aria-pressed", String(item.dataset.lsbMode === mode))
      );
      refreshText();
      draw();
    });

    refreshText();
    draw();
    registerRedraw(draw);
  }

  /* ======================================================================
     3. Slide 4 · PNG chunk inspector
     ====================================================================== */
  function initChunkInspector() {
    const root = $("[data-demo='chunk']");
    if (!root) return;
    const detail = $("[data-chunk-detail]", root);
    if (!detail) return;

    const INFO = {
      sig: {
        badge: "8 B",
        title: "PNG 文件签名",
        code: "89 50 4E 47 0D 0A 1A 0A",
        tone: "neutral",
        body: "每个 PNG 都以这 8 个固定字节开头。它只说明“这是一张合法 PNG”，不代表结构里没有夹带私货。",
      },
      ihdr: {
        badge: "13 B",
        title: "IHDR · 图像头",
        code: "Width / Height / Bit depth / Color type",
        tone: "neutral",
        body: "记录宽高、位深与颜色类型。例如一张 512×512、8-bit RGBA 图像，此块中不包含任何异常信号。",
      },
      idat: {
        badge: "压缩流",
        title: "IDAT · 像素数据",
        code: "zlib( filtered scanlines )",
        tone: "neutral",
        body: "承载实际像素压缩数据。标准解码器只读这些块就能显示画面，因此不会注意到后面还多了一个私有块。",
      },
      steg: {
        badge: "可疑",
        title: "stEg · 私有辅助块",
        code: "73 74 45 67  ·  s t E g",
        tone: "danger",
        body: "s=辅助块、t=私有块、E=保留位（必须大写）、g=安全复制。它完全符合 PNG 规范，看图软件会安全跳过，但取证工具会把它标红。",
      },
      iend: {
        badge: "12 B",
        title: "IEND · 文件结束",
        code: "00 00 00 00 49 45 4E 44 AE 42 60 82",
        tone: "neutral",
        body: "PNG 逻辑上的结尾。IEND 之后仍可能追加 EOF 尾附数据，但常规解码器会直接忽略。",
      },
      length: {
        badge: "4 B",
        title: "Length · 数据长度",
        code: "00 00 00 F2  →  242 bytes",
        tone: "accent",
        body: "大端序 u32，只统计 Data 字段长度，不包含 Type 与 CRC。解码器据此前进跳过未知辅助块。",
      },
      type: {
        badge: "4 B",
        title: "Type · 块类型",
        code: "73 74 45 67  →  stEg",
        tone: "danger",
        body: "四个 ASCII 字母。首字母小写表示“辅助块”，解码器不认识时可以安全跳过——这正是它能藏住的原因。",
      },
      data: {
        badge: "242 B",
        title: "Data · Framed 封包",
        code: "STEG | 01 | 00 | Len | CRC32 | Body",
        tone: "ok",
        body: "载荷采用 14 字节帧头：Magic、版本、Flags、长度、明文 CRC32，后面才是正文。CRC32 覆盖 Type+Data，因此块本身仍然合法。",
      },
      crc: {
        badge: "4 B",
        title: "CRC32 · 块校验",
        code: "CRC32(Type + Data) → OK",
        tone: "ok",
        body: "PNG 规范要求每个块对 Type+Data 做 CRC32。注入时同步重算 CRC，所以看图软件不会报错；但这并不妨碍 stEg 被结构分析一眼识破。",
      },
    };

    function show(key) {
      const info = INFO[key] || INFO.steg;
      detail.dataset.tone = info.tone;
      detail.innerHTML = `
        <div class="chunk-detail-head">
          <span class="chunk-detail-badge">${info.badge}</span>
          <strong>${info.title}</strong>
        </div>
        <code class="chunk-detail-code">${info.code}</code>
        <p>${info.body}</p>
      `;
      $$("[data-chunk-key]", root).forEach((el) => {
        el.classList.toggle("is-selected", el.dataset.chunkKey === key);
      });
    }

    $$("[data-chunk-key]", root).forEach((el) => {
      el.addEventListener("click", () => show(el.dataset.chunkKey));
      el.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          show(el.dataset.chunkKey);
        }
      });
    });

    show("steg");
  }

  /* ======================================================================
     4. Slide 5 · JPEG 75% compression duel
     ====================================================================== */
  function initDctDemo() {
    const root = $("[data-demo='dct']");
    if (!root) return;
    const runBtn = $("[data-dct-run]", root);
    const lsbBits = $("[data-lsb-bits]", root);
    const dctVotes = $("[data-dct-votes]", root);
    const lsbLock = $("[data-lsb-lock]", root);
    const dctLock = $("[data-dct-lock]", root);
    const lsbPanel = $("[data-lsb-result]", root);
    const dctPanel = $("[data-dct-result]", root);
    const state = $("[data-dct-state]", root);
    const meter = $("[data-dct-progress]", root);
    const stages = $$("[data-dct-stage]", root);
    const qualityBtns = $$("[data-dct-quality]", root);
    const qualityLabel = $("[data-dct-quality-label]", root);

    let quality = 75;
    let running = false;

    const qualityData = {
      75: {
        lsb: "0111 1010 0011 1100 1001 0101 1110 0011",
        votes: [
          [1, 1, 0],
          [0, 1, 0],
          [1, 0, 1],
          [1, 1, 1],
        ],
        note: "3× 多数表决纠正 1 票翻转，帧头与 CRC 完整还原。",
        lsbNote: "量化重建后最低位被随机洗牌，Magic 已损坏。",
      },
      80: {
        lsb: "0011 0110 1110 1001 0100 1011 0011 1100",
        votes: [
          [1, 1, 1],
          [0, 0, 1],
          [1, 0, 1],
          [1, 1, 1],
        ],
        note: "更高质量下中频差值更稳，3 票多数表决仍有容错余量。",
        lsbNote: "即使压缩更轻，LSB 仍无法承受一次有损重建。",
      },
    };

    function setProgress(value) {
      if (meter) meter.style.width = `${value}%`;
    }

    function setStage(index, stateText) {
      stages.forEach((stage, i) => {
        stage.classList.toggle("is-done", i < index);
        stage.classList.toggle("is-active", i === index);
      });
      if (state) state.textContent = stateText;
    }

    function reset() {
      setProgress(0);
      setStage(-1, "待开始 · 点击下方按钮运行对抗");
      if (runBtn) runBtn.textContent = "🧪 执行 JPEG 压缩对抗";
      if (lsbBits) lsbBits.textContent = "1011 0010 0110 1101 1100 1001 0111 0010";
      if (lsbLock) {
        lsbLock.textContent = "等待压缩…";
        lsbLock.dataset.state = "idle";
      }
      if (dctLock) {
        dctLock.textContent = "等待压缩…";
        dctLock.dataset.state = "idle";
      }
      if (lsbPanel) lsbPanel.classList.remove("is-done");
      if (dctPanel) dctPanel.classList.remove("is-done");
      if (dctVotes) {
        dctVotes.innerHTML = `<span class="vote">?</span><span class="vote">?</span><span class="vote">?</span><span class="vote-out">→ ?</span>`;
      }
    }

    function renderVotes(votes) {
      if (!dctVotes) return;
      const groups = votes.map((group) => {
        const ones = group.filter((v) => v === 1).length;
        const out = ones * 2 >= 3 ? 1 : 0;
        const chips = group
          .map((v) => `<span class="vote ${v === out ? "is-agree" : "is-dissent"}">${v}</span>`)
          .join("");
        return `<span class="vote-group">${chips}<span class="vote-out">→ ${out}</span></span>`;
      });
      dctVotes.innerHTML = groups.join("");
    }

    function setQuality(next) {
      quality = next;
      qualityBtns.forEach((btn) =>
        btn.setAttribute("aria-pressed", String(Number(btn.dataset.dctQuality) === quality))
      );
      if (qualityLabel) qualityLabel.textContent = `${quality}% JPEG`;
      reset();
    }

    qualityBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!running) setQuality(Number(btn.dataset.dctQuality));
      });
    });

    async function run() {
      if (running) return;
      running = true;
      const data = qualityData[quality];
      if (runBtn) {
        runBtn.disabled = true;
        runBtn.textContent = "压缩中…";
      }
      reset();
      setStage(0, "① 读取载密图与载荷帧头…");
      setProgress(14);
      await wait(reduceMotion ? 120 : 460);

      setStage(1, `② 执行 ${quality}% JPEG 量化 → 反变换…`);
      setProgress(42);
      if (lsbBits) {
        lsbBits.textContent = "0110 1001 1101 0110 0011 1000 1010 0111";
        lsbBits.classList.add("is-mangled");
      }
      if (dctVotes) {
        dctVotes.innerHTML = `<span class="vote">?</span><span class="vote">?</span><span class="vote">?</span><span class="vote-out">→ ?</span>`;
      }
      await wait(reduceMotion ? 160 : 620);

      setStage(2, "③ 分别用空域 LSB 与频域 DCT 提取…");
      setProgress(74);
      if (lsbLock) {
        lsbLock.textContent = "❌ CRC32 校验失败 · 无可读载荷";
        lsbLock.dataset.state = "bad";
      }
      if (lsbPanel) lsbPanel.classList.add("is-done");
      renderVotes(data.votes);
      if (dctLock) {
        dctLock.textContent = "✅ 载荷完整恢复（3× 多数表决纠错）";
        dctLock.dataset.state = "ok";
      }
      if (dctPanel) dctPanel.classList.add("is-done");
      await wait(reduceMotion ? 120 : 420);

      setStage(3, `完成 · DCT 存活，LSB 阵亡（${quality}% JPEG）`);
      setProgress(100);
      if (runBtn) {
        runBtn.disabled = false;
        runBtn.textContent = "🔁 重放本次对抗";
      }
      running = false;
    }

    if (runBtn) runBtn.addEventListener("click", run);
    setQuality(75);
    registerRedraw(() => {
      /* DOM only; nothing to repaint */
    });
  }

  /* ======================================================================
     5. Slide 8 · Real STFT spectrogram with 16×16 dot-matrix glyphs
     ====================================================================== */
  const GLYPHS = {
    "0": [0x00, 0x00, 0x3c, 0x42, 0x42, 0x46, 0x4a, 0x52, 0x62, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x00, 0x00],
    C: [0x00, 0x00, 0x3c, 0x42, 0x42, 0x40, 0x40, 0x40, 0x40, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x00, 0x00],
    E: [0x00, 0x00, 0x7e, 0x40, 0x40, 0x40, 0x78, 0x40, 0x40, 0x40, 0x40, 0x7e, 0x00, 0x00, 0x00, 0x00],
    G: [0x00, 0x00, 0x3c, 0x42, 0x42, 0x40, 0x40, 0x4e, 0x42, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x00, 0x00],
    P: [0x00, 0x00, 0x7c, 0x42, 0x42, 0x42, 0x42, 0x7c, 0x40, 0x40, 0x40, 0x40, 0x00, 0x00, 0x00, 0x00],
    R: [0x00, 0x00, 0x7c, 0x42, 0x42, 0x42, 0x42, 0x7c, 0x50, 0x48, 0x44, 0x42, 0x00, 0x00, 0x00, 0x00],
    S: [0x00, 0x00, 0x3c, 0x42, 0x40, 0x40, 0x3c, 0x02, 0x02, 0x42, 0x42, 0x3c, 0x00, 0x00, 0x00, 0x00],
    T: [0x00, 0x00, 0xfe, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x00, 0x00, 0x00, 0x00],
    "{": [0x00, 0x00, 0x0c, 0x10, 0x10, 0x10, 0x20, 0x10, 0x10, 0x10, 0x10, 0x0c, 0x00, 0x00, 0x00, 0x00],
    "}": [0x00, 0x00, 0x30, 0x08, 0x08, 0x08, 0x04, 0x08, 0x08, 0x08, 0x08, 0x30, 0x00, 0x00, 0x00, 0x00],
  };

  const INFERNO_STOPS = [
    [0.0, [0, 0, 4]],
    [0.15, [22, 11, 57]],
    [0.3, [66, 10, 104]],
    [0.45, [106, 23, 110]],
    [0.6, [147, 38, 103]],
    [0.75, [188, 55, 84]],
    [0.9, [221, 81, 58]],
    [1.0, [252, 255, 164]],
  ];

  function inferno(t) {
    const value = clamp(t, 0, 1);
    for (let i = 0; i < INFERNO_STOPS.length - 1; i += 1) {
      const [leftT, leftColor] = INFERNO_STOPS[i];
      const [rightT, rightColor] = INFERNO_STOPS[i + 1];
      if (value >= leftT && value <= rightT) {
        const local = (value - leftT) / (rightT - leftT);
        return [
          Math.round(leftColor[0] + (rightColor[0] - leftColor[0]) * local),
          Math.round(leftColor[1] + (rightColor[1] - leftColor[1]) * local),
          Math.round(leftColor[2] + (rightColor[2] - leftColor[2]) * local),
        ];
      }
    }
    return [252, 255, 164];
  }

  function boxBlur2d(data, width, height, radiusX, radiusY) {
    let src = data;
    if (radiusX > 0) {
      const out = new Float32Array(src.length);
      const r = Math.round(radiusX);
      for (let y = 0; y < height; y += 1) {
        const row = y * width;
        let sum = 0;
        for (let x = -r; x <= r; x += 1) {
          sum += src[row + clamp(x, 0, width - 1)];
        }
        for (let x = 0; x < width; x += 1) {
          out[row + x] = sum / (r * 2 + 1);
          sum -= src[row + clamp(x - r, 0, width - 1)];
          sum += src[row + clamp(x + r + 1, 0, width - 1)];
        }
      }
      src = out;
    }
    if (radiusY > 0) {
      const out = new Float32Array(src.length);
      const r = Math.round(radiusY);
      for (let x = 0; x < width; x += 1) {
        let sum = 0;
        for (let y = -r; y <= r; y += 1) {
          sum += src[clamp(y, 0, height - 1) * width + x];
        }
        for (let y = 0; y < height; y += 1) {
          out[y * width + x] = sum / (r * 2 + 1);
          sum -= src[clamp(y - r, 0, height - 1) * width + x];
          sum += src[clamp(y + r + 1, 0, height - 1) * width + x];
        }
      }
      src = out;
    }
    return src;
  }

  function initSpecDemo() {
    const root = $("[data-demo='spec']");
    if (!root) return;
    const canvas = $("[data-spec-canvas]", root);
    if (!canvas) return;

    const W = 560;
    const H = 208;
    const PLOT_X = 42;
    const PLOT_Y = 10;
    const PLOT_W = W - PLOT_X - 12;
    const PLOT_H = H - PLOT_Y - 26;
    const TEXT = "STEG{SPECTR0}";
    const COLUMNS = TEXT.length * 18;
    const TOTAL_SECONDS = 5.3;
    const OFFSET_SECONDS = 0.4;
    const CHAR_MS = 0.02;

    const tInput = $("[data-spec-time]", root);
    const fInput = $("[data-spec-freq]", root);
    const hint = $("[data-spec-hint]", root);
    const ocrBtn = $("[data-spec-ocr]", root);
    const ocrOut = $("[data-spec-ocr-out]", root);
    const tabs = $$("[data-fft]", root);
    let fft = 512;

    const FFT_META = {
      512: { rx: 1, ry: 3, time: "11.6 ms", freq: "86.1 Hz", hint: "窗口短：纵向频率糊成一片，但每个字符的横向起始时间最清晰。" },
      1024: { rx: 3, ry: 2, time: "23.2 ms", freq: "43.1 Hz", hint: "折中档：频率方向开始收拢，时间方向出现轻微拖影。" },
      2048: { rx: 5, ry: 1, time: "46.4 ms", freq: "21.5 Hz", hint: "窗口长：频点最锐利、字高最清楚，但相邻字符横向糊在一起。" },
    };

    function buildSpectrogram() {
      const values = new Float32Array(PLOT_W * PLOT_H);
      const random = mulberry32(0x5eed + fft);
      for (let y = 0; y < PLOT_H; y += 1) {
        const fy = y / PLOT_H;
        const band = Math.exp(-Math.pow((fy - 0.5) / 0.13, 2)) * 0.2;
        for (let x = 0; x < PLOT_W; x += 1) {
          const noise = 0.018 + 0.095 * random();
          const scan = y % 3 === 0 ? 0.018 : 0;
          const wave = 0.022 * (Math.sin(x * 0.055 + y * 0.09) * 0.5 + 0.5);
          values[y * PLOT_W + x] = noise + band + scan + wave;
        }
      }

      const pxPerSecond = PLOT_W / TOTAL_SECONDS;
      const pxPerColumn = pxPerSecond * CHAR_MS;
      const cellHeight = PLOT_H / 16;
      const startX = OFFSET_SECONDS * pxPerSecond;

      for (let glyphIndex = 0; glyphIndex < TEXT.length; glyphIndex += 1) {
        const char = TEXT[glyphIndex];
        const rows = GLYPHS[char];
        if (!rows) continue;
        for (let row = 0; row < 16; row += 1) {
          const bits = rows[row];
          for (let column = 0; column < 16; column += 1) {
            const sourceColumn = Math.floor(column / 2);
            if (((bits >> (7 - sourceColumn)) & 1) === 0) continue;
            const x0 = Math.round(startX + (glyphIndex * 18 + column) * pxPerColumn);
            const x1 = Math.round(startX + (glyphIndex * 18 + column + 1) * pxPerColumn);
            const y0 = Math.floor(row * cellHeight);
            const y1 = Math.ceil((row + 1) * cellHeight);
            for (let y = y0; y < Math.min(PLOT_H, y1); y += 1) {
              for (let x = x0; x < Math.min(PLOT_W, x1); x += 1) {
                const jitter = random() * 0.08;
                values[y * PLOT_W + x] = Math.max(values[y * PLOT_W + x], 0.9 + jitter);
              }
            }
          }
        }
      }

      const meta = FFT_META[fft];
      const blurred = boxBlur2d(values, PLOT_W, PLOT_H, meta.rx, meta.ry);
      const off = document.createElement("canvas");
      off.width = PLOT_W;
      off.height = PLOT_H;
      const offCtx = off.getContext("2d");
      const image = offCtx.createImageData(PLOT_W, PLOT_H);
      for (let i = 0; i < blurred.length; i += 1) {
        const color = inferno(clamp(blurred[i] / 1.02, 0, 1));
        image.data[i * 4] = color[0];
        image.data[i * 4 + 1] = color[1];
        image.data[i * 4 + 2] = color[2];
        image.data[i * 4 + 3] = 255;
      }
      offCtx.putImageData(image, 0, 0);
      return off;
    }

    function draw() {
      const p = palette();
      const { ctx } = setupCanvas(canvas, W, H);
      ctx.fillStyle = p.bg;
      ctx.fillRect(0, 0, W, H);

      const off = buildSpectrogram();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, PLOT_X, PLOT_Y, PLOT_W, PLOT_H);

      ctx.strokeStyle = "rgba(255,255,255,.18)";
      ctx.strokeRect(PLOT_X + 0.5, PLOT_Y + 0.5, PLOT_W - 1, PLOT_H - 1);

      ctx.font = "9px ui-monospace, Consolas, monospace";
      ctx.textBaseline = "middle";
      ctx.textAlign = "right";
      ctx.fillStyle = p.axis;
      ctx.fillText("17.0k", PLOT_X - 6, PLOT_Y + 5);
      ctx.fillText("14.5k", PLOT_X - 6, PLOT_Y + PLOT_H / 2);
      ctx.fillText("12.0k", PLOT_X - 6, PLOT_Y + PLOT_H - 5);

      ctx.save();
      ctx.strokeStyle = "rgba(252,255,164,.34)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(PLOT_X, PLOT_Y + PLOT_H / 2);
      ctx.lineTo(PLOT_X + PLOT_W, PLOT_Y + PLOT_H / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.textAlign = "center";
      ctx.fillStyle = p.muted;
      for (let second = 0; second <= 5; second += 1) {
        const x = PLOT_X + (second / TOTAL_SECONDS) * PLOT_W;
        ctx.strokeStyle = "rgba(255,255,255,.14)";
        ctx.beginPath();
        ctx.moveTo(x, PLOT_Y + PLOT_H);
        ctx.lineTo(x, PLOT_Y + PLOT_H + 3);
        ctx.stroke();
        ctx.fillText(`${second}s`, x, PLOT_Y + PLOT_H + 10);
      }

      /* Write-window bracket */
      const startX = PLOT_X + (OFFSET_SECONDS / TOTAL_SECONDS) * PLOT_W;
      const endX = PLOT_X + ((OFFSET_SECONDS + COLUMNS * CHAR_MS) / TOTAL_SECONDS) * PLOT_W;
      ctx.strokeStyle = "rgba(125,211,252,.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(startX, PLOT_Y - 3);
      ctx.lineTo(startX, PLOT_Y + 3);
      ctx.moveTo(startX, PLOT_Y);
      ctx.lineTo(endX, PLOT_Y);
      ctx.moveTo(endX, PLOT_Y - 3);
      ctx.lineTo(endX, PLOT_Y + 3);
      ctx.stroke();
    }
    function refreshText() {
      const meta = FFT_META[fft];
      if (tInput) tInput.textContent = meta.time;
      if (fInput) fInput.textContent = meta.freq;
      if (hint) hint.textContent = meta.hint;
    }

    function setFft(next) {
      fft = next;
      tabs.forEach((tab) =>
        tab.setAttribute("aria-pressed", String(Number(tab.dataset.fft) === fft))
      );
      refreshText();
      if (reduceMotion) {
        draw();
      } else {
        canvas.style.transition = "opacity .16s ease";
        canvas.style.opacity = "0.25";
        setTimeout(() => {
          draw();
          canvas.style.opacity = "1";
        }, 90);
      }
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => setFft(Number(tab.dataset.fft)));
    });

    if (ocrBtn) {
      ocrBtn.addEventListener("click", () => {
        if (!ocrOut) return;
        const on = ocrOut.classList.toggle("is-on");
        ocrOut.textContent = on ? "形态回读 → STEG{SPECTR0} · 13/13 字形匹配" : "";
        ocrBtn.textContent = on ? "收起 OCR" : "🔍 OCR 回读";
      });
    }

    refreshText();
    draw();
    registerRedraw(draw);
  }

  /* ======================================================================
     6. Slide 7 · Real-cepstrum echo peaks
     ====================================================================== */
  function initEchoDemo() {
    const root = $("[data-demo='echo']");
    if (!root) return;
    const canvas = $("[data-echo-canvas]", root);
    if (!canvas) return;

    const W = 548;
    const H = 214;
    const PAD = { left: 46, right: 14, top: 30, bottom: 28 };
    const PLOT_W = W - PAD.left - PAD.right;
    const PLOT_H = H - PAD.top - PAD.bottom;
    const COUNT = 128;

    const baseline = new Float32Array(COUNT);
    const random = mulberry32(0xec40);
    for (let i = 0; i < COUNT; i += 1) {
      baseline[i] =
        0.055 +
        0.035 * (Math.sin(i * 0.55) * 0.5 + 0.5) +
        0.028 * random() +
        0.22 * Math.exp(-i / 14) +
        0.05 * Math.exp(-((i - 8) ** 2) / 12);
    }

    function peak(x, center, height) {
      if (height <= 0.001) return 0;
      const gauss = Math.exp(-((x - center) ** 2) / 1.35);
      const shoulder = Math.exp(-((x - center) ** 2) / 7) * 0.18;
      return height * (gauss + shoulder);
    }

    const views = {
      bit0: { p0: 0.92, p1: 0.2, label: "Bit 0 帧", verdict: "#26 主峰 → 解出 bit 0", tone: "zero" },
      bit1: { p0: 0.18, p1: 0.95, label: "Bit 1 帧", verdict: "#62 主峰 → 解出 bit 1", tone: "one" },
      avg: { p0: 0.58, p1: 0.64, label: "均值视图", verdict: "两峰并存 · 逐帧比较取高者", tone: "avg" },
    };

    let view = "bit0";
    let current = { p0: views.bit0.p0, p1: views.bit0.p1 };
    let target = { p0: views.bit0.p0, p1: views.bit0.p1 };
    let animating = false;
    let hover = null;

    const tabs = $$("[data-echo-view]", root);
    const verdictEl = $("[data-echo-verdict]", root);
    const bitsEl = $("[data-echo-bits]", root);
    const readout = $("[data-echo-readout]", root);

    const verdicts = {
      bit0: ["0101 0011 0101 0100 0100 0101 0100 0111 …", "主峰 #26 · 置信度 92%"],
      bit1: ["0110 1011 0110 0111 1001 0100 0111 0110 …", "主峰 #62 · 置信度 95%"],
      avg: ["0/1 交替出现 · 两峰能量接近", "需逐帧判决 · 均值只作参考"],
    };

    function values() {
      const out = new Float32Array(COUNT);
      for (let i = 0; i < COUNT; i += 1) {
        out[i] = baseline[i] + peak(i, 26, current.p0) + peak(i, 62, current.p1);
      }
      return out;
    }

    function draw() {
      const p = palette();
      const { ctx } = setupCanvas(canvas, W, H);
      ctx.fillStyle = p.bg;
      ctx.fillRect(0, 0, W, H);

      const xOf = (i) => PAD.left + (i / (COUNT - 1)) * PLOT_W;
      const yOf = (v) => PAD.top + PLOT_H - (v / 1.15) * PLOT_H;

      ctx.strokeStyle = p.grid;
      ctx.lineWidth = 1;
      ctx.font = "8.5px ui-monospace, Consolas, monospace";
      ctx.fillStyle = p.muted;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let level = 0; level <= 1; level += 0.25) {
        const y = yOf(level);
        ctx.beginPath();
        ctx.moveTo(PAD.left, y);
        ctx.lineTo(PAD.left + PLOT_W, y);
        ctx.stroke();
        ctx.fillText(level.toFixed(2), PAD.left - 7, y);
      }

      ctx.strokeStyle = p.axis;
      ctx.beginPath();
      ctx.moveTo(PAD.left, PAD.top);
      ctx.lineTo(PAD.left, PAD.top + PLOT_H);
      ctx.lineTo(PAD.left + PLOT_W, PAD.top + PLOT_H);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = p.muted;
      for (let tick = 0; tick <= 128; tick += 16) {
        const x = xOf(tick);
        ctx.strokeStyle = p.grid;
        ctx.beginPath();
        ctx.moveTo(x, PAD.top + PLOT_H);
        ctx.lineTo(x, PAD.top + PLOT_H + 3);
        ctx.stroke();
        ctx.fillText(String(tick), x, PAD.top + PLOT_H + 12);
      }
      ctx.fillText("Quefrency / 延迟采样索引", PAD.left + PLOT_W / 2, H - 5);

      /* Guides */
      [
        { index: 26, color: p.warn, label: "d0 0.6ms" },
        { index: 62, color: p.bad, label: "d1 1.4ms" },
      ].forEach((guide) => {
        const x = xOf(guide.index);
        ctx.save();
        ctx.strokeStyle = guide.color;
        ctx.globalAlpha = 0.78;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(x, PAD.top + 12);
        ctx.lineTo(x, PAD.top + PLOT_H);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = guide.color;
        ctx.font = "700 8.5px ui-monospace, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(guide.label, x, PAD.top - 8);
        ctx.restore();
      });

      /* Curve + gradient fill */
      const series = values();
      const gradient = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + PLOT_H);
      gradient.addColorStop(0, "rgba(103,169,255,.28)");
      gradient.addColorStop(1, "rgba(103,169,255,0)");
      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(series[0]));
      for (let i = 1; i < COUNT; i += 1) ctx.lineTo(xOf(i), yOf(series[i]));
      ctx.lineTo(xOf(COUNT - 1), PAD.top + PLOT_H);
      ctx.lineTo(xOf(0), PAD.top + PLOT_H);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(series[0]));
      for (let i = 1; i < COUNT; i += 1) ctx.lineTo(xOf(i), yOf(series[i]));
      ctx.strokeStyle = p.curve;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.stroke();

      /* Peaks */
      [
        { index: 26, value: current.p0, color: p.warn },
        { index: 62, value: current.p1, color: p.bad },
      ].forEach((peakInfo) => {
        const value = series[peakInfo.index];
        const x = xOf(peakInfo.index);
        const y = yOf(value);
        ctx.beginPath();
        ctx.fillStyle = peakInfo.color;
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "700 9px ui-monospace, Consolas, monospace";
        ctx.fillStyle = peakInfo.color;
        ctx.textAlign = x > W - 60 ? "right" : "left";
        const labelY = Math.max(y - 7, PAD.top + 10);
        ctx.fillText(value.toFixed(2), x + (ctx.textAlign === "right" ? -8 : 8), labelY);
      });

      /* Hover crosshair */
      if (hover !== null) {
        const x = xOf(hover);
        ctx.strokeStyle = "rgba(255,255,255,.35)";
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, PAD.top + PLOT_H);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p.text;
        ctx.font = "700 9px ui-monospace, Consolas, monospace";
        ctx.textAlign = hover > 96 ? "right" : "left";
        ctx.fillText(`#${hover} · ${series[hover].toFixed(2)}`, x + (hover > 96 ? -6 : 6), PAD.top + 10);
      }
    }

    function refresh() {
      if (verdictEl) {
        verdictEl.textContent = views[view].verdict;
        verdictEl.dataset.tone = views[view].tone;
      }
      if (bitsEl) bitsEl.textContent = verdicts[view][0];
      if (readout) readout.textContent = verdicts[view][1];
      if (hover === null && bitsEl) bitsEl.textContent = verdicts[view][0];
    }

    function animateTo(next) {
      target = next;
      if (reduceMotion) {
        current = { ...target };
        draw();
        return;
      }
      if (animating) return;
      animating = true;
      const from = { ...current };
      const start = performance.now();
      const duration = 260;
      function frame(now) {
        const t = clamp((now - start) / duration, 0, 1);
        const eased = easeOutCubic(t);
        current = {
          p0: from.p0 + (target.p0 - from.p0) * eased,
          p1: from.p1 + (target.p1 - from.p1) * eased,
        };
        draw();
        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          animating = false;
        }
      }
      requestAnimationFrame(frame);
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        view = tab.dataset.echoView;
        tabs.forEach((item) =>
          item.setAttribute("aria-pressed", String(item.dataset.echoView === view))
        );
        refresh();
        animateTo({ p0: views[view].p0, p1: views[view].p1 });
      });
    });

    canvas.addEventListener("mousemove", (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * W;
      const index = Math.round(((x - PAD.left) / PLOT_W) * (COUNT - 1));
      hover = clamp(index, 0, COUNT - 1);
      const series = values();
      if (readout) {
        readout.textContent = `#${hover} · 倒谱幅度 ${series[hover].toFixed(3)}`;
      }
      draw();
    });

    canvas.addEventListener("mouseleave", () => {
      hover = null;
      if (readout) readout.textContent = verdicts[view][1];
      draw();
    });

    refresh();
    draw();
    registerRedraw(draw);
  }

  /* ======================================================================
     7. X-ray tooltip + per-card toggles (Slide 8)
     ====================================================================== */
  function initXrayTooltips() {
    const tooltip = document.createElement("div");
    tooltip.className = "xray-tooltip";
    tooltip.setAttribute("role", "tooltip");
    document.body.appendChild(tooltip);

    let active = null;

    function renderTip(el) {
      const raw = el.getAttribute("data-tip") || "";
      const lines = raw.split("|").filter(Boolean);
      tooltip.innerHTML = lines
        .map((line, index) => {
          if (index === 0) return `<div><b>${escapeHtml(line)}</b></div>`;
          return `<div>${escapeHtml(line)}</div>`;
        })
        .join("");
    }

    function place(event) {
      const rect = tooltip.getBoundingClientRect();
      const pad = 14;
      let x = event.clientX + 14;
      let y = event.clientY + 16;
      if (x + rect.width + pad > window.innerWidth) {
        x = event.clientX - rect.width - 14;
      }
      if (y + rect.height + pad > window.innerHeight) {
        y = event.clientY - rect.height - 14;
      }
      tooltip.style.left = `${clamp(x, pad, window.innerWidth - rect.width - pad)}px`;
      tooltip.style.top = `${clamp(y, pad, window.innerHeight - rect.height - pad)}px`;
    }

    function show(el, event) {
      active = el;
      renderTip(el);
      tooltip.classList.add("is-visible");
      place(event);
    }

    function hide() {
      active = null;
      tooltip.classList.remove("is-visible");
    }

    document.addEventListener("mouseover", (event) => {
      const el = event.target.closest("[data-tip]");
      if (!el) return;
      show(el, event);
    });

    document.addEventListener("mousemove", (event) => {
      if (active) place(event);
    });

    document.addEventListener("mouseout", (event) => {
      if (!active) return;
      const el = event.target.closest("[data-tip]");
      if (el !== active) return;
      const next = event.relatedTarget;
      if (next && active.contains(next)) return;
      hide();
    });

    document.addEventListener("focusin", (event) => {
      const el = event.target.closest("[data-tip]");
      if (!el) return;
      const rect = el.getBoundingClientRect();
      show(el, {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height,
      });
    });

    document.addEventListener("focusout", (event) => {
      if (event.target.closest("[data-tip]")) hide();
    });

    $$("[data-xray-toggle]").forEach((btn) => {
      const id = btn.dataset.xrayToggle;
      const box = $(`[data-xray-box='${id}']`);
      if (!box) return;
      const label = $("[data-xray-label]", btn);
      let on = btn.getAttribute("aria-pressed") !== "false";
      function apply() {
        btn.setAttribute("aria-pressed", String(on));
        if (label) label.textContent = on ? "开" : "关";
        box.classList.toggle("is-xray-off", !on);
      }
      btn.addEventListener("click", () => {
        on = !on;
        apply();
      });
      apply();
    });
  }

  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ======================================================================
     8. Slide 11 · Cross-modality theory matrix filter
     ====================================================================== */
  function initTheoryFilter() {
    const buttons = $$("[data-tech-filter]");
    if (buttons.length === 0) return;
    const rows = $$("tr[data-modality]");
    const note = $("[data-tech-filter-note]");

    function apply(filter) {
      let count = 0;
      rows.forEach((row) => {
        const hit = filter === "all" || row.dataset.modality === filter;
        row.classList.toggle("is-dim", !hit);
        if (hit) count += 1;
      });
      buttons.forEach((btn) =>
        btn.setAttribute("aria-pressed", String(btn.dataset.techFilter === filter))
      );
      if (note) {
        const labels = { all: "全模态", image: "图像模态", audio: "音频模态", text: "文本模态" };
        note.textContent = `${labels[filter] || "已选"} · ${count} 项技术`;
      }
    }

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => apply(btn.dataset.techFilter));
    });
    apply("all");
  }

  /* ======================================================================
     9. Slide 1 · Cover CTA
     ====================================================================== */
  function initCoverCta() {
    const btn = $("[data-cover-next]");
    if (!btn) return;
    btn.addEventListener("click", () => {
      if (window.PPTDeck) window.PPTDeck.next();
      else window.location.hash = "#/2";
    });
  }

  /* ======================================================================
     Boot
     ====================================================================== */
  function boot() {
    initXrayConsole();
    initLsbDemo();
    initChunkInspector();
    initDctDemo();
    initSpecDemo();
    initEchoDemo();
    initXrayTooltips();
    initTheoryFilter();
    initCoverCta();

    /* Redraw after the deck applies a theme, and after fonts are ready. */
    window.addEventListener("ppt:slidechange", () => redrawAll());
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => redrawAll());
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
