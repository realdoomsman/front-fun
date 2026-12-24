(() => {
  "use strict";

  const cfg = window.SORAJIRO_CONFIG || {};
  const MINT = String(cfg.SORAJIRO_MINT || "").trim();
  const HANDLE = String(cfg.X_HANDLE || "").trim().replace(/^@/, "");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const SVGNS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  };
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ---------- toast ---------- */
  const toastEl = $("[data-toast]");
  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 1800);
  }

  /* ---------- config: CA + links ---------- */
  const links = {
    pump: MINT && { href: `https://pump.fun/coin/${MINT}`, label: "buy on pump.fun" },
    dex: MINT && { href: `https://dexscreener.com/solana/${MINT}`, label: "dexscreener" },
    x: HANDLE && { href: `https://x.com/${HANDLE}`, label: `@${HANDLE}` },
  };
  for (const a of $$("[data-link]")) {
    const l = links[a.dataset.link];
    if (!l) continue;
    a.href = l.href;
    a.target = "_blank";
    a.rel = "noopener";
    a.removeAttribute("aria-disabled");
    $("[data-label]", a).textContent = l.label;
  }
  if (MINT) {
    $("[data-ca-value]").textContent = MINT;
    const btn = $("[data-copy]");
    btn.disabled = false;
    btn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(MINT); }
      catch {
        const t = document.createElement("textarea");
        t.value = MINT; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
      }
      $("[data-copy-label]").textContent = "copied";
      toast("contract address copied");
      setTimeout(() => ($("[data-copy-label]").textContent = "copy"), 1600);
    });
  }

  /* ---------- header ---------- */
  const top = $(".top");
  const onScroll = () => top.classList.toggle("is-scrolled", scrollY > 24);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- bokeh ---------- */
  const bokeh = $(".sky__bokeh");
  const bokehColors = ["rgba(255,184,90,1)", "rgba(255,120,90,1)", "rgba(255,214,140,1)", "rgba(110,150,255,1)", "rgba(255,130,180,1)", "rgba(120,220,170,1)"];
  const nB = innerWidth < 700 ? 7 : 12;
  for (let i = 0; i < nB; i++) {
    const s = rand(90, 340);
    const i_ = document.createElement("i");
    i_.style.cssText = `left:${rand(0, 100)}%;top:${rand(0, 100)}%;width:${s}px;height:${s}px;` +
      `--b:${bokehColors[i % bokehColors.length]};--o:${rand(.07, .2).toFixed(2)};--t:${rand(18, 34).toFixed(1)}s;` +
      `--dx:${rand(-60, 60).toFixed(0)}px;--dy:${rand(-60, 60).toFixed(0)}px;animation-delay:-${rand(0, 20).toFixed(1)}s`;
    bokeh.appendChild(i_);
  }

  /* ---------- snow ---------- */
  (function snow() {
    const c = $("#snow");
    const ctx = c.getContext("2d");
    let W = 0, H = 0, dpr = 1, flakes = [];
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 32;
    const sg = sprite.getContext("2d");
    const g = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(.45, "rgba(255,255,255,.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    sg.fillStyle = g; sg.fillRect(0, 0, 32, 32);

    function make(y) {
      const z = Math.random();
      return { x: Math.random() * W, y: y ?? Math.random() * H, r: 1 + z * z * 4.2, v: 18 + z * 46, a: .25 + z * .6, s: rand(0, Math.PI * 2), w: rand(.4, 1.3) };
    }
    function size() {
      dpr = Math.min(devicePixelRatio || 1, 1.5);
      W = innerWidth; H = innerHeight;
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(reduced ? 40 : 170, Math.round((W * H) / (W < 700 ? 9000 : 7000)));
      flakes = Array.from({ length: n }, () => make());
    }
    let last = performance.now(), raf = 0, t = 0;
    function frame(now) {
      const dt = Math.min(.05, (now - last) / 1000);
      last = now; t += dt;
      ctx.clearRect(0, 0, W, H);
      const wind = Math.sin(t * .15) * 10;
      for (const f of flakes) {
        f.y += f.v * dt;
        f.x += (Math.sin(t * f.w + f.s) * 12 + wind) * dt * (f.r / 3);
        if (f.y > H + 8) Object.assign(f, make(-8));
        if (f.x > W + 8) f.x = -8; else if (f.x < -8) f.x = W + 8;
        const d = f.r * 2.4;
        ctx.globalAlpha = f.a;
        ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }
    size();
    let rw = innerWidth;
    addEventListener("resize", () => { if (Math.abs(innerWidth - rw) > 40 || Math.abs(innerHeight - H) > 160) { rw = innerWidth; size(); } });
    if (reduced) { frame(performance.now()); cancelAnimationFrame(raf); return; }
    raf = requestAnimationFrame(frame);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
  })();

  /* ---------- garlands ---------- */
  const STRING_COLORS = ["#ff4b4b", "#ffbf3c", "#3ddc84", "#4fa3ff", "#ff7ab3", "#ffe0a8"];
  function haloDefs(svg, prefix, colors) {
    const defs = svgEl("defs", {});
    colors.forEach((col, i) => {
      const rg = svgEl("radialGradient", { id: `${prefix}${i}` });
      rg.append(
        svgEl("stop", { offset: "0", "stop-color": col, "stop-opacity": ".85" }),
        svgEl("stop", { offset: ".3", "stop-color": col, "stop-opacity": ".32" }),
        svgEl("stop", { offset: "1", "stop-color": col, "stop-opacity": "0" }),
      );
      defs.appendChild(rg);
    });
    const gl = svgEl("linearGradient", { id: `${prefix}gl`, x1: "0", y1: "0", x2: "1", y2: "0" });
    gl.append(svgEl("stop", { offset: "0", "stop-color": "#fff", "stop-opacity": ".75" }), svgEl("stop", { offset: ".5", "stop-color": "#fff", "stop-opacity": "0" }));
    defs.appendChild(gl);
    svg.appendChild(defs);
  }

  function buildGarland(el) {
    const kind = el.dataset.garland;
    const W = el.clientWidth, H = el.clientHeight;
    if (!W) return;
    el.textContent = "";
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" });
    const id = `g${kind}`;
    haloDefs(svg, id, STRING_COLORS);
    const narrow = W < 700;
    const swags = kind === "hero" ? (narrow ? 2 : 3) : kind === "foot" ? (narrow ? 2 : 4) : (narrow ? 2 : 3);
    const y0 = kind === "hero" ? 4 : 10;
    const sag = kind === "hero" ? (narrow ? 30 : 44) : (narrow ? 28 : 40);
    const pad = kind === "hero" ? -20 : 0;
    const span = (W - pad * 2) / swags;
    const spacing = narrow ? 38 : 48;
    const wires = svgEl("g", {}), bulbs = svgEl("g", {});
    let n = 0;
    for (let s = 0; s < swags; s++) {
      const x0 = pad + s * span, x1 = x0 + span, cx = (x0 + x1) / 2, cy = y0 + sag * 2;
      const d = `M${x0},${y0} Q${cx},${cy} ${x1},${y0}`;
      wires.append(svgEl("path", { d, class: "g-wire" }), svgEl("path", { d, class: "g-wire g-wire--hi", transform: "translate(0,-1)" }));
      const count = Math.max(3, Math.round(span / spacing));
      for (let k = 1; k < count; k++) {
        const t = k / count;
        const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y0;
        const ci = n % STRING_COLORS.length;
        const col = STRING_COLORS[ci];
        const rot = rand(-14, 14);
        const g = svgEl("g", { class: "g-bulb", transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot.toFixed(1)})` });
        g.style.setProperty("--t", `${rand(2.2, 5.5).toFixed(2)}s`);
        g.style.setProperty("--d", `-${rand(0, 5).toFixed(2)}s`);
        const sc = narrow ? .82 : 1;
        g.append(
          svgEl("circle", { class: "g-halo", cx: 0, cy: 16 * sc, r: 26 * sc, fill: `url(#${id}${ci})` }),
          svgEl("rect", { class: "g-cap", x: -3.6 * sc, y: -1, width: 7.2 * sc, height: 7.5 * sc, rx: 1.5 }),
          svgEl("path", { class: "g-glass", fill: col, d: bulbPath(sc) }),
          svgEl("path", { fill: `url(#${id}gl)`, d: bulbPath(sc * .62, 1.4 * sc), opacity: ".8" }),
        );
        bulbs.appendChild(g);
        n++;
      }
    }
    svg.append(wires, bulbs);
    el.appendChild(svg);
  }
  // C9-ish teardrop hanging below the socket, tip pointing down
  function bulbPath(s, dx = 0) {
    const w = 6.6 * s, top = 6 * s, h = 22 * s;
    return `M${-w * .62 + dx},${top} C${-w * 1.15 + dx},${top + h * .42} ${-w * .5 + dx},${top + h} ${dx},${top + h} ` +
      `C${w * .5 + dx},${top + h} ${w * 1.15 + dx},${top + h * .42} ${w * .62 + dx},${top} Z`;
  }
  const garlands = $$("[data-garland]");
  garlands.forEach(buildGarland);
  let gw = innerWidth, gTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(gTimer);
    gTimer = setTimeout(() => { if (innerWidth !== gw) { gw = innerWidth; garlands.forEach(buildGarland); } }, 150);
  });

  /* ---------- reveal + counters ---------- */
  const revealTargets = $$(".section__head, .letter, .story__text, .scene, .replies__title, .reply, .toy__stage, .toy__panel, .faq details, .foot__inner");
  revealTargets.forEach((el) => el.classList.add("reveal"));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("is-in");
      io.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -8% 0px" });
  revealTargets.forEach((el) => io.observe(el));
  $$(".replies .reply").forEach((el, i) => (el.style.transitionDelay = `${(i % 4) * 70}ms`));

  const counters = $$("[data-count]");
  const cio = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      cio.unobserve(e.target);
      const el = e.target, end = parseFloat(el.dataset.count), suf = el.dataset.suffix, dec = el.dataset.count.includes(".") ? 1 : 0;
      if (reduced) continue;
      const t0 = performance.now(), dur = 1600;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur), v = end * (1 - (1 - p) ** 3);
        el.textContent = v.toFixed(dec) + suf;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, { threshold: .6 });
  counters.forEach((el) => cio.observe(el));

  /* ---------- toy ---------- */
  // classic = each bulb's own glass colour from the render; the rest repaint the string.
  const PALETTES = {
    warm: ["#ffd9a0", "#ffc77a", "#ffe6bf", "#ffb85c"],
    candy: ["#ff3d5a", "#fff1ea"],
    ice: ["#8fd8ff", "#e8f6ff", "#5aa9ff", "#b9e6ff"],
    sakura: ["#ff9ec7", "#ffd1e4", "#ff7ab3", "#fff0f6"],
  };
  const PARTY = ["#ff4b4b", "#3ddc84", "#4fa3ff", "#ffbf3c", "#ff7ab3", "#b98cff"];
  const stage = $("[data-toy-stage]");
  const toyImg = $("[data-toy-img]");
  const toySvg = $("[data-toy-svg]");
  const countEl = $("[data-toy-count]");
  const litImg = new Image();
  litImg.decoding = "async";
  litImg.src = stage.dataset.lit;
  const state = { power: true, palette: "classic", mode: "twinkle", bulbs: [], W: 1100, H: 1070, visible: false, lit: null, litOn: 1 };

  async function loadToy() {
    const data = await (await fetch(stage.dataset.bulbs)).json();
    state.W = data.width; state.H = data.height;
    state.bulbs = data.bulbs.map((b, i) => ({ x: b.x, y: b.y, r: b.r, own: b.color, i, on: true, k: 1, seed: Math.random() * 10 }));
    renderToy();
  }

  function colorOf(b, beat = 0) {
    if (state.mode === "party") return PARTY[(b.i + beat) % PARTY.length];
    if (state.palette === "classic") return b.own;
    const pal = PALETTES[state.palette];
    return pal[b.i % pal.length];
  }

  // A lit render sits over the unlit one. Each bulb punches a soft hole in the lit layer as it dims,
  // so the real unlit bulb shows through; on top, an additive glow in the bulb's colour.
  function renderToy(beat = 0) {
    const { W, H } = state;
    toySvg.textContent = "";
    toySvg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    toySvg.setAttribute("preserveAspectRatio", "xMidYMax meet");
    const colors = [...new Set(state.bulbs.map((b) => colorOf(b, beat)))];
    haloDefs(toySvg, "t", colors);
    const defs = toySvg.querySelector("defs");
    const mg = svgEl("radialGradient", { id: "tmg" });
    mg.append(svgEl("stop", { offset: ".45", "stop-color": "#000" }), svgEl("stop", { offset: "1", "stop-color": "#000", "stop-opacity": "0" }));
    defs.appendChild(mg);
    colors.forEach((col, ci) => {
      const cg = svgEl("radialGradient", { id: `tc${ci}` });
      cg.append(
        svgEl("stop", { offset: "0", "stop-color": "#fff", "stop-opacity": ".95" }),
        svgEl("stop", { offset: ".35", "stop-color": col, "stop-opacity": ".95" }),
        svgEl("stop", { offset: "1", "stop-color": col, "stop-opacity": "0" }),
      );
      defs.appendChild(cg);
    });
    const mask = svgEl("mask", { id: "tlm", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: W, height: H });
    mask.appendChild(svgEl("rect", { width: W, height: H, fill: "#fff" }));
    defs.appendChild(mask);
    state.lit = svgEl("image", { href: stage.dataset.lit, width: W, height: H, mask: "url(#tlm)", class: "t-lit" });
    toySvg.appendChild(state.lit);
    const glow = svgEl("g", { class: "t-glow" });
    const hits = svgEl("g", {});
    const hitR = W * .026;
    for (const b of state.bulbs) {
      const ci = colors.indexOf(colorOf(b, beat));
      b.color = colors[ci];
      b.hole = svgEl("circle", { cx: b.x, cy: b.y, r: b.r * 1.9, fill: "url(#tmg)" });
      mask.appendChild(b.hole);
      b.halo = svgEl("circle", { cx: b.x, cy: b.y, r: b.r * 4.2, fill: `url(#t${ci})` });
      b.core = svgEl("circle", { cx: b.x, cy: b.y, r: b.r * 1.35, fill: `url(#tc${ci})` });
      glow.append(b.halo, b.core);
      b.el = svgEl("circle", { class: "t-bulb", cx: b.x, cy: b.y, r: Math.max(hitR, b.r * 1.6), tabindex: "0", role: "button", "aria-pressed": String(b.on), "aria-label": `light ${b.i + 1}` });
      hits.appendChild(b.el);
    }
    toySvg.append(glow, hits);
    applyFrame(performance.now());
  }

  function bulbFor(el) { return state.bulbs.find((x) => x.el === el); }
  function toggleBulb(b) {
    b.on = !b.on;
    b.el.setAttribute("aria-pressed", String(b.on));
    if (!state.power) setPower(true);
    applyFrame(performance.now());
  }
  toySvg.addEventListener("click", (e) => {
    const b = e.target.classList.contains("t-bulb") && bulbFor(e.target);
    if (b) toggleBulb(b);
  });
  toySvg.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const b = e.target.classList.contains("t-bulb") && bulbFor(e.target);
    if (!b) return;
    e.preventDefault();
    toggleBulb(b);
  });

  function intensity(b, t) {
    if (!state.power || !b.on) return 0;
    const n = state.bulbs.length;
    switch (state.mode) {
      case "twinkle": {
        const v = Math.sin(t * (1.1 + (b.seed % 1.3)) + b.seed * 7);
        return v > .86 ? .2 : .85 + .15 * Math.sin(t * 2.3 + b.seed);
      }
      case "chase": {
        const pos = (t * 14) % n;
        let d = Math.abs(b.i - pos); d = Math.min(d, n - d);
        return .4 + .6 * Math.max(0, 1 - d / 8);
      }
      case "party":
        return (Math.floor(t * 4 + b.seed) + b.i) % 3 === 0 ? .1 : 1;
      default:
        return 1;
    }
  }

  let lastBeat = -1;
  function applyFrame(now) {
    const t = now / 1000;
    if (state.mode === "party" && state.power) {
      const beat = Math.floor(t * 2);
      if (beat !== lastBeat) { lastBeat = beat; renderToy(beat); return; }
    }
    const classic = state.palette === "classic" && state.mode !== "party";
    let on = 0, sum = 0;
    for (const b of state.bulbs) {
      const k = intensity(b, t);
      b.k = k; sum += k;
      if (b.on) on++;
      // classic: the render's own lit bulb shows; other colours: hide it and paint ours
      b.hole.setAttribute("opacity", classic ? (1 - k).toFixed(3) : "1");
      b.core.setAttribute("opacity", classic ? (k * .35).toFixed(3) : k.toFixed(3));
      b.halo.setAttribute("opacity", (k * .75).toFixed(3));
    }
    const n = state.bulbs.length || 1;
    state.litOn = state.power ? .2 + .8 * (sum / n) : 0;
    state.lit.setAttribute("opacity", state.litOn.toFixed(3));
    countEl.textContent = state.power ? `${on} of ${state.bulbs.length} lights on` : "unplugged";
  }

  let toyRaf = 0, lastTick = 0;
  function loop(now) {
    toyRaf = requestAnimationFrame(loop);
    if (now - lastTick < 33) return;
    lastTick = now;
    applyFrame(now);
  }
  function syncLoop() {
    const run = state.visible && state.power && state.mode !== "steady" && !document.hidden && !reduced;
    if (run && !toyRaf) toyRaf = requestAnimationFrame(loop);
    if (!run && toyRaf) { cancelAnimationFrame(toyRaf); toyRaf = 0; applyFrame(performance.now()); }
  }
  new IntersectionObserver(([e]) => { state.visible = e.isIntersecting; syncLoop(); }).observe(stage);
  document.addEventListener("visibilitychange", syncLoop);

  const powerBtn = $("[data-toy-power]");
  function setPower(v) {
    state.power = v;
    powerBtn.setAttribute("aria-checked", String(v));
    $("[data-toy-power-label]").textContent = v ? "plugged in" : "unplugged";
    stage.classList.toggle("is-off", !v);
    applyFrame(performance.now());
    syncLoop();
  }
  powerBtn.addEventListener("click", () => setPower(!state.power));

  function radio(group, attr, key) {
    group.addEventListener("click", (e) => {
      const btn = e.target.closest(`[${attr}]`);
      if (!btn) return;
      $$(`[${attr}]`, group).forEach((b) => b.setAttribute("aria-checked", String(b === btn)));
      state[key] = btn.getAttribute(attr);
      lastBeat = -1;
      renderToy();
      if (!state.power) setPower(true);
      syncLoop();
    });
  }
  radio($("[data-toy-palettes]"), "data-palette", "palette");
  radio($("[data-toy-modes]"), "data-mode", "mode");

  const allBtn = $("[data-toy-all]");
  allBtn.addEventListener("click", () => {
    const anyOff = state.bulbs.some((b) => !b.on);
    state.bulbs.forEach((b) => { b.on = anyOff; b.el.setAttribute("aria-pressed", String(anyOff)); });
    allBtn.textContent = anyOff ? "all off" : "all on";
    if (!state.power) setPower(true);
    applyFrame(performance.now());
  });

  $("[data-toy-download]").addEventListener("click", async () => {
    if (!litImg.complete) await litImg.decode().catch(() => {});
    const { W, H } = state;
    const pad = Math.round(W * .08);
    const cw = W + pad * 2, ch = H + pad * 2;
    const c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    const x = c.getContext("2d");
    const bg = x.createRadialGradient(cw * .5, ch * .4, 0, cw * .5, ch * .4, cw * .8);
    bg.addColorStop(0, "#1a2556"); bg.addColorStop(.6, "#0b1131"); bg.addColorStop(1, "#060a1e");
    x.fillStyle = bg; x.fillRect(0, 0, cw, ch);
    const fl = x.createRadialGradient(cw * .5, ch, 0, cw * .5, ch, cw * .6);
    fl.addColorStop(0, "rgba(200,215,255,.18)"); fl.addColorStop(1, "rgba(200,215,255,0)");
    x.fillStyle = fl; x.fillRect(0, 0, cw, ch);
    if (state.power) {
      const hg = x.createRadialGradient(cw * .5, ch * .52, 0, cw * .5, ch * .52, cw * .55);
      hg.addColorStop(0, `rgba(255,196,90,${(.28 * state.litOn).toFixed(3)})`); hg.addColorStop(1, "rgba(255,196,90,0)");
      x.fillStyle = hg; x.fillRect(0, 0, cw, ch);
    }
    for (let i = 0; i < 140; i++) {
      x.globalAlpha = .15 + Math.random() * .55; x.fillStyle = "#fff";
      x.beginPath(); x.arc(Math.random() * cw, Math.random() * ch, 1 + Math.random() * 3.2, 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    if (!state.power) x.filter = "brightness(.55) saturate(.8)";
    x.drawImage(toyImg, pad, pad, W, H);
    x.filter = "none";
    const classic = state.palette === "classic" && state.mode !== "party";
    if (state.litOn > 0) {
      const l = document.createElement("canvas");
      l.width = W; l.height = H;
      const lx = l.getContext("2d");
      lx.drawImage(litImg, 0, 0, W, H);
      lx.globalCompositeOperation = "destination-out";
      for (const b of state.bulbs) {
        const a = classic ? 1 - b.k : 1;
        if (a <= 0) continue;
        const g = lx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 1.9);
        g.addColorStop(.45, `rgba(0,0,0,${a})`); g.addColorStop(1, "rgba(0,0,0,0)");
        lx.fillStyle = g; lx.beginPath(); lx.arc(b.x, b.y, b.r * 1.9, 0, 7); lx.fill();
      }
      x.globalAlpha = state.litOn;
      x.drawImage(l, pad, pad);
      x.globalAlpha = 1;
    }
    x.save();
    x.translate(pad, pad);
    x.globalCompositeOperation = "screen";
    for (const b of state.bulbs) {
      if (!b.k) continue;
      const h = x.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 4.2);
      const ha = b.k * .75;
      h.addColorStop(0, hexA(b.color, .85 * ha)); h.addColorStop(.3, hexA(b.color, .32 * ha)); h.addColorStop(1, hexA(b.color, 0));
      x.fillStyle = h; x.beginPath(); x.arc(b.x, b.y, b.r * 4.2, 0, 7); x.fill();
      const ca = classic ? b.k * .35 : b.k;
      const cg = x.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 1.35);
      cg.addColorStop(0, `rgba(255,255,255,${(.95 * ca).toFixed(3)})`); cg.addColorStop(.35, hexA(b.color, .95 * ca)); cg.addColorStop(1, hexA(b.color, 0));
      x.fillStyle = cg; x.beginPath(); x.arc(b.x, b.y, b.r * 1.35, 0, 7); x.fill();
    }
    x.restore();
    const fs = Math.round(cw * .032);
    x.textBaseline = "alphabetic";
    x.font = `900 ${fs}px "Zen Maru", sans-serif`;
    x.fillStyle = "rgba(247,238,220,.92)";
    x.fillText("そらジロー", pad * .6, pad * .6 + fs);
    x.font = `500 ${Math.round(fs * .6)}px "Azeret Mono", monospace`;
    x.fillStyle = "rgba(247,238,220,.55)";
    x.textAlign = "right";
    x.fillText("$SORAJIRO · front.fun", cw - pad * .6, ch - pad * .5);
    c.toBlob((blob) => {
      if (!blob) return toast("couldn't save, try again");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "sorajiro-lights.png";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("saved sorajiro-lights.png");
    }, "image/png");
  });
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, a).toFixed(3)})`;
  }

  loadToy();
})();
