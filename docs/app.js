(() => {
  "use strict";

  const CFG = window.FRONT_CONFIG || {};
  const MINT = (CFG.FRONT_MINT || "").trim();
  const RAW_HANDLE = (CFG.X_HANDLE || "").replace(/^@/, "").trim();
  // The placeholder must never link to a real (stranger's) account.
  const HANDLE = RAW_HANDLE === "FRONT_HANDLE" ? "" : RAW_HANDLE;
  const API = (CFG.API_URL || "").replace(/\/+$/, "");
  const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const ADDRESS_IN_TEXT = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;
  const SAMPLE = "GJRs4FwHtemZ5ZE9x3FNvJ8TMwitKTh21yxdRPqn7npE";
  const POST_TEXT = "the till rang me up. $FRONT front.fun";
  const MAX_LINES = 12;
  const ART = (name) => `assets/char/${name}.png`;

  // Receipt length by bag. Picked by total USD on the receipt.
  const TIERS = [
    { min: 0, art: "moth", name: "empty drawer", range: "under $1", say: "drawer's empty. a moth flew out.", dark: false },
    { min: 1, art: "idle", name: "small order", range: "$1+", say: "small order. still gets a receipt." },
    { min: 100, art: "bag-1", name: "regular", range: "$100+", say: "for here or to go." },
    { min: 1e3, art: "bag-2", name: "real order", range: "$1k+", say: "ok. that's an order." },
    { min: 1e4, art: "bag-3", name: "long receipt", range: "$10k+", say: "long receipt. stand back." },
    { min: 1e5, art: "bag-4", name: "still printing", range: "$100k+", say: "still printing. go get a coffee." },
    { min: 1e6, art: "max", name: "won't stop", range: "$1m+", say: "the receipt won't stop printing.", dark: true },
  ];
  const HOLDER = { art: "win", say: "holds $FRONT. the till nodded. that's a lot for him." };

  const $ = (id) => document.getElementById(id);
  const form = $("ring-form");
  const input = $("addr");
  const ringBtn = $("ring-btn");
  const msg = $("form-msg");
  const tillArt = $("till-art");
  const tillSay = $("till-say");
  const feed = $("feed");
  const receiptEl = $("receipt");
  const rowsEl = $("receipt-rows");
  const actions = $("actions");
  const postBtn = $("post-btn");
  const dlBtn = $("dl-btn");
  const copyBtn = $("copy-btn");
  const shareBtn = $("share-btn");

  const canCopyImage = !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem);
  const canShareFiles = (() => {
    try {
      return !!navigator.canShare && navigator.canShare({ files: [new File([""], "r.png", { type: "image/png" })] });
    } catch {
      return false;
    }
  })();

  let current = null; // { model, blob: Promise<Blob> }
  let busy = false;

  /* ---------------- formatting ---------------- */

  const usdFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usd = (n) => usdFmt.format(n);

  function qty(n) {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
    if (n >= 1) return String(Number(n.toFixed(4)));
    return sig(n);
  }

  function sig(n) {
    if (!(n > 0)) return "0";
    if (n >= 1) return usd(n);
    const decimals = Math.min(12, Math.max(2, 2 - Math.floor(Math.log10(n))));
    return n.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "");
  }

  function short(addr) {
    return addr.slice(0, 4) + "…" + addr.slice(-4);
  }

  function cleanSym(symbol, mint) {
    const s = String(symbol || "")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/^\$+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
    const chars = Array.from(s);
    if (!chars.length) return short(mint);
    return chars.length > 11 ? chars.slice(0, 10).join("") + "…" : s;
  }

  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function stamp(iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getMonth() + 1)}/${p(d.getDate())}/${String(d.getFullYear()).slice(-2)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // Deterministic barcode: [x, width] pairs in 0..1 units.
  function barcode(seed) {
    let s = hash(seed) || 1;
    const rand = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
    const units = [1, 1, 1, 2, 2, 3];
    const bars = [];
    let x = 0;
    const push = (w, bar) => {
      if (bar) bars.push([x, w]);
      x += w;
    };
    push(1, true), push(1, false), push(1, true), push(1, false);
    while (x < 92) {
      push(units[Math.floor(rand() * units.length)], true);
      push(units[Math.floor(rand() * 4)], false);
    }
    push(1, true), push(1, false), push(1, true);
    return bars.map(([bx, w]) => [bx / x, w / x]);
  }

  /* ---------------- receipt model ---------------- */

  function tierFor(total) {
    let t = TIERS[0];
    for (const tier of TIERS) if (total >= tier.min) t = tier;
    return t;
  }

  function buildModel(data) {
    const lines = [];
    let dustUsd = data.dust?.usd || 0;
    let dustCount = data.dust?.count || 0;

    const solUsd = data.sol?.usd ?? 0;
    if (data.sol && data.sol.amount > 0) {
      if (solUsd >= 1) lines.push({ sym: "SOL", amount: data.sol.amount, price: data.sol.price, usd: solUsd });
      else {
        dustUsd += solUsd;
        dustCount++;
      }
    }
    for (const t of data.tokens || []) {
      lines.push({ sym: cleanSym(t.symbol, t.mint), amount: t.amount, price: t.price, usd: t.usd });
    }
    lines.sort((a, b) => b.usd - a.usd);

    const shown = lines.slice(0, MAX_LINES);
    const extra = lines.slice(MAX_LINES);
    const moreCount = extra.length + (data.more?.count || 0);
    const moreUsd = extra.reduce((s, l) => s + l.usd, 0) + (data.more?.usd || 0);
    const subtotal = shown.reduce((s, l) => s + l.usd, 0) + moreUsd;
    const total = subtotal + dustUsd;

    const pinned = MINT && data.pinned && data.pinned.amount > 0 ? data.pinned : null;
    const tier = tierFor(total);
    const face = pinned ? HOLDER : tier;
    const no = String(hash(data.owner + data.fetchedAt.slice(0, 16))).padStart(10, "0").slice(-8);

    const rows = [
      { t: "logo" },
      { t: "center", text: "front.fun · the till", cls: "r-s" },
      { t: "center", text: "open 24 hours. no refunds.", cls: "r-s r-muted" },
      { t: "rule" },
      { t: "kv", l: "RECEIPT", r: `No. ${no.slice(0, 4)}-${no.slice(4)}`, cls: "r-s" },
      { t: "kv", l: "DATE", r: stamp(data.fetchedAt), cls: "r-s" },
      { t: "kv", l: "CUSTOMER", r: short(data.owner), cls: "r-s" },
      { t: "rule" },
    ];

    if (!shown.length) {
      rows.push({ t: "stamp", text: "*** NO SALE ***" });
      rows.push({ t: "center", text: "nothing worth ringing up.", cls: "r-s r-muted" });
    } else {
      rows.push({ t: "kv", l: "ITEM", r: "USD", cls: "r-xs r-muted" });
      for (const l of shown) {
        rows.push({
          t: "item",
          l: l.sym,
          r: usd(l.usd),
          sub: l.price != null ? `${qty(l.amount)} @ ${sig(l.price)}` : qty(l.amount),
        });
      }
      if (moreCount > 0) {
        rows.push({ t: "gap" });
        rows.push({ t: "kv", l: `…AND ${moreCount.toLocaleString("en-US")} MORE`, r: usd(moreUsd), cls: "r-s r-muted" });
      }
    }

    if (pinned) {
      rows.push({ t: "rule" });
      rows.push({ t: "stamp", text: "$FRONT HOLDER", gold: true });
      rows.push({
        t: "item",
        l: "FRONT",
        r: pinned.usd != null ? usd(pinned.usd) : "--",
        sub: pinned.price != null ? `${qty(pinned.amount)} @ ${sig(pinned.price)}` : qty(pinned.amount),
      });
    }

    rows.push({ t: "rule" });
    rows.push({ t: "kv", l: "SUBTOTAL", r: usd(subtotal), cls: "r-bold" });
    if (dustCount > 0) rows.push({ t: "kv", l: `CRUMBS UNDER $1 (${dustCount.toLocaleString("en-US")})`, r: usd(dustUsd), cls: "r-s r-muted" });
    if (data.unpricedCount > 0) rows.push({ t: "kv", l: `NO PRICE (${data.unpricedCount.toLocaleString("en-US")})`, r: "--", cls: "r-s r-muted" });
    if (data.truncated) {
      rows.push({ t: "center", text: `PARTIAL: FIRST ${data.assetCount.toLocaleString("en-US")} ASSETS ONLY.`, cls: "r-s r-bold" });
      rows.push({ t: "center", text: "too many items for one receipt. real total is higher.", cls: "r-xs r-muted" });
    }
    rows.push({ t: "kv", l: "TAX", r: "0.00", cls: "r-s" });
    rows.push({ t: "total", l: "TOTAL", r: "$" + usd(total) });
    rows.push({ t: "rule", dbl: true });
    rows.push({ t: "center", text: face.say.toUpperCase(), cls: "r-s r-bold" });
    rows.push({ t: "barcode", seed: data.owner + no });
    rows.push({ t: "center", text: data.owner, cls: "r-xs r-muted r-wrap" });
    rows.push({ t: "gap" });
    rows.push({ t: "center", text: "THANK YOU. COME AGAIN.", cls: "r-m" });
    rows.push({ t: "center", text: "prices at time of print. not advice.", cls: "r-xs r-muted" });

    return { rows, total, tier, face, owner: data.owner };
  }

  const NO_SALE = [
    { t: "logo" },
    { t: "center", text: "front.fun · the till", cls: "r-s" },
    { t: "rule" },
    { t: "stamp", text: "NO SALE" },
    { t: "center", text: "paste a wallet above.", cls: "r-s r-muted" },
    { t: "center", text: "he'll ring it up.", cls: "r-s r-muted" },
    { t: "rule" },
    { t: "center", text: "THANK YOU. COME AGAIN.", cls: "r-m" },
  ];

  /* ---------------- DOM receipt ---------------- */

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderRows(rows) {
    const frag = document.createDocumentFragment();
    for (const row of rows) {
      switch (row.t) {
        case "logo": {
          const img = el("img", "r-logo");
          img.src = "assets/wordmark.svg";
          img.alt = "FRONT";
          img.width = 150;
          img.height = 50;
          frag.append(img);
          break;
        }
        case "center": {
          const p = el("p", "r-center " + (row.cls || ""), row.text);
          if ((row.cls || "").includes("r-wrap")) p.style.wordBreak = "break-all";
          frag.append(p);
          break;
        }
        case "rule":
          frag.append(el("div", row.dbl ? "r-rule dbl" : "r-rule"));
          break;
        case "gap":
          frag.append(el("div", "r-gap"));
          break;
        case "kv": {
          const d = el("div", "r-kv " + (row.cls || ""));
          d.append(el("span", "", row.l), el("span", "", row.r));
          frag.append(d);
          break;
        }
        case "item": {
          const d = el("div", "r-item");
          d.append(el("span", "", row.l), el("span", "", row.r));
          frag.append(d, el("div", "r-sub", row.sub));
          break;
        }
        case "total": {
          const d = el("div", "r-total");
          d.append(el("span", "", row.l), el("span", "", row.r));
          frag.append(d);
          break;
        }
        case "stamp":
          frag.append(el("p", "r-stamp" + (row.gold ? " gold" : ""), row.text));
          break;
        case "barcode": {
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("class", "r-barcode");
          svg.setAttribute("viewBox", "0 0 1000 100");
          svg.setAttribute("preserveAspectRatio", "none");
          svg.setAttribute("aria-hidden", "true");
          for (const [x, w] of barcode(row.seed)) {
            const r = document.createElementNS(ns, "rect");
            r.setAttribute("x", (x * 1000).toFixed(2));
            r.setAttribute("width", (w * 1000).toFixed(2));
            r.setAttribute("height", "100");
            r.setAttribute("fill", "#1A1714");
            svg.append(r);
          }
          frag.append(svg);
          break;
        }
      }
    }
    rowsEl.replaceChildren(frag);
  }

  async function printOut(rows) {
    renderRows(rows);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !feed.animate) return;
    feed.classList.add("printing");
    const h = receiptEl.offsetHeight + 12;
    const steps = Math.min(48, Math.max(10, rows.length + 6));
    const duration = Math.min(2800, 600 + rows.length * 70);
    const anim = feed.animate([{ height: "0px" }, { height: h + "px" }], {
      duration,
      easing: `steps(${steps}, end)`,
      fill: "forwards",
    });
    try {
      await anim.finished;
    } finally {
      anim.cancel();
      feed.classList.remove("printing");
    }
  }

  /* ---------------- canvas export ---------------- */

  const C = {
    W: 1200,
    RX: 70,
    RW: 560,
    PAD: 36,
    TOP: 132,
    ink: "#1A1714",
    faint: "#8B857A",
    thermal: "#FBF7EC",
    wall: "#0F5A3A",
    wallLine: "#0B4730",
    red: "#E8352B",
    paper: "#F3EAD3",
    paper2: "#E4D8BC",
    accent: "#F2B705",
    skin: "#8FC9B0",
  };
  const MONO = '"Azeret Mono", ui-monospace, monospace';
  const DISPLAY = 'Bungee, Impact, sans-serif';

  function rowStyle(row) {
    const cls = row.cls || "";
    const size = cls.includes("r-xs") ? 13 : cls.includes("r-s") ? 15 : cls.includes("r-m") ? 17 : 17;
    const weight = cls.includes("r-bold") || cls.includes("r-m") ? 700 : cls.includes("r-s") || cls.includes("r-xs") ? 500 : 600;
    return { font: `${weight} ${size}px ${MONO}`, lh: Math.round(size * 1.48), color: cls.includes("r-muted") ? C.faint : C.ink };
  }

  function rowHeight(ctx, row, iw) {
    switch (row.t) {
      case "logo":
        return 84;
      case "rule":
        return row.dbl ? 30 : 24;
      case "gap":
        return 10;
      case "item":
        return 54;
      case "total":
        return 50;
      case "stamp":
        return 58;
      case "barcode":
        return 92;
      case "center": {
        const st = rowStyle(row);
        ctx.font = st.font;
        return wrap(ctx, row.text, iw).length * st.lh;
      }
      default:
        return rowStyle(row).lh;
    }
  }

  function wrap(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return [text];
    const out = [];
    let line = "";
    for (const ch of Array.from(text)) {
      if (ctx.measureText(line + ch).width > width && line) {
        out.push(line);
        line = ch;
      } else line += ch;
    }
    if (line) out.push(line);
    return out;
  }

  function fit(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && ctx.measureText(chars.join("") + "…").width > width) chars.pop();
    return chars.join("") + "…";
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function drawAwning(ctx, W) {
    const sw = 75;
    for (let x = 0, i = 0; x < W; x += sw, i++) {
      ctx.fillStyle = i % 2 ? C.paper : C.red;
      ctx.fillRect(x, 0, sw, 62);
    }
    for (let x = 0, i = 0; x < W; x += sw, i++) {
      ctx.beginPath();
      ctx.arc(x + sw / 2, 64, sw / 2 - 1, 0, Math.PI);
      ctx.fillStyle = i % 2 ? C.paper : C.red;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = C.ink;
      ctx.stroke();
    }
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 60, W, 6);
  }

  async function renderPng(model) {
    await Promise.all([
      document.fonts.load(`600 17px ${MONO}`),
      document.fonts.load(`700 17px ${MONO}`),
      document.fonts.load(`500 15px ${MONO}`),
      document.fonts.load(`400 30px ${DISPLAY}`),
    ]);
    const [logo, art] = await Promise.all([loadImage("assets/wordmark.svg"), loadImage(ART(model.face.art))]);

    const { W, RX, RW, PAD, TOP } = C;
    const IW = RW - PAD * 2;
    const measure = document.createElement("canvas").getContext("2d");
    const RH = 44 + model.rows.reduce((s, r) => s + rowHeight(measure, r, IW), 0) + 30;
    const COUNTER = 64;
    const H = Math.max(830, TOP + RH + 14 + COUNTER + 40);
    const S = 2;

    const canvas = document.createElement("canvas");
    canvas.width = W * S;
    canvas.height = H * S;
    const ctx = canvas.getContext("2d");
    ctx.scale(S, S);
    ctx.textBaseline = "alphabetic";

    // wall
    ctx.fillStyle = C.wall;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = C.wallLine;
    for (let x = 0; x < W; x += 60) ctx.fillRect(x, 0, 2, H);
    for (let y = 0; y < H; y += 60) ctx.fillRect(0, y, W, 2);

    // counter
    ctx.fillStyle = C.paper2;
    ctx.fillRect(0, H - COUNTER, W, COUNTER);
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, H - COUNTER - 5, W, 5);

    drawAwning(ctx, W);

    // right side: sign + till. On tall receipts the sign sits midway down the wall.
    const artSize = 540;
    const artX = W - artSize - 24;
    const artY = Math.max(TOP + 150, H - COUNTER - artSize * 0.9 + 6);
    const signY = Math.max(TOP + 40, Math.min(artY - 150, TOP + (artY - TOP) / 2 - 60));
    const SX = W - 60;
    ctx.textAlign = "right";
    ctx.font = `400 40px ${DISPLAY}`;
    ctx.fillStyle = C.ink;
    ctx.fillText("RECEIPTS OR IT", SX + 4, signY + 4);
    ctx.fillText("DIDN'T HAPPEN.", SX + 4, signY + 50 + 4);
    ctx.fillStyle = C.paper;
    ctx.fillText("RECEIPTS OR IT", SX, signY);
    ctx.fillStyle = C.accent;
    ctx.fillText("DIDN'T HAPPEN.", SX, signY + 50);
    ctx.font = `600 22px ${MONO}`;
    ctx.fillStyle = C.paper;
    ctx.fillText("front.fun  ·  $FRONT", SX, signY + 94);
    ctx.drawImage(art, artX, artY, artSize, artSize);

    // receipt shadow + paper + torn edge
    const ry = TOP;
    const teeth = (x0, y0, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      for (let x = x0; x < x0 + RW; x += 16) {
        ctx.lineTo(Math.min(x + 8, x0 + RW), y0 + 10);
        ctx.lineTo(Math.min(x + 16, x0 + RW), y0);
      }
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = C.wallLine;
    ctx.fillRect(RX + 12, ry + 12, RW, RH);
    teeth(RX + 12, ry + 12 + RH, C.wallLine);
    ctx.fillStyle = C.thermal;
    ctx.fillRect(RX, ry, RW, RH);
    teeth(RX, ry + RH, C.thermal);

    // rows
    let y = ry + 44;
    const L = RX + PAD;
    const R = RX + RW - PAD;
    for (const row of model.rows) {
      const h = rowHeight(ctx, row, IW);
      const st = rowStyle(row);
      switch (row.t) {
        case "logo": {
          const lw = 190;
          ctx.drawImage(logo, RX + (RW - lw) / 2, y, lw, (lw * logo.height) / logo.width || 64);
          break;
        }
        case "center": {
          ctx.font = st.font;
          ctx.fillStyle = st.color;
          ctx.textAlign = "center";
          wrap(ctx, row.text, IW).forEach((line, i) => ctx.fillText(line, RX + RW / 2, y + st.lh * (i + 1) - st.lh * 0.3));
          break;
        }
        case "rule": {
          ctx.fillStyle = "rgba(26,23,20,0.5)";
          if (row.dbl) {
            ctx.fillRect(L, y + 11, IW, 2);
            ctx.fillRect(L, y + 17, IW, 2);
          } else for (let x = L; x < R; x += 10) ctx.fillRect(x, y + 11, 6, 2);
          break;
        }
        case "kv": {
          ctx.font = st.font;
          ctx.fillStyle = st.color;
          const by = y + st.lh * 0.72;
          ctx.textAlign = "right";
          ctx.fillText(row.r, R, by);
          ctx.textAlign = "left";
          ctx.fillText(fit(ctx, row.l, IW - ctx.measureText(row.r).width - 16), L, by);
          break;
        }
        case "item": {
          ctx.font = `600 19px ${MONO}`;
          ctx.fillStyle = C.ink;
          ctx.textAlign = "right";
          ctx.fillText(row.r, R, y + 26);
          ctx.textAlign = "left";
          ctx.fillText(fit(ctx, row.l, IW - ctx.measureText(row.r).width - 16), L, y + 26);
          ctx.font = `500 14px ${MONO}`;
          ctx.fillStyle = C.faint;
          ctx.fillText(fit(ctx, row.sub, IW), L, y + 46);
          break;
        }
        case "total": {
          ctx.font = `400 30px ${DISPLAY}`;
          ctx.fillStyle = C.ink;
          ctx.textAlign = "left";
          ctx.fillText(row.l, L, y + 40);
          ctx.textAlign = "right";
          let size = 30;
          while (size > 18 && ctx.measureText(row.r).width > IW - 140) ctx.font = `400 ${--size}px ${DISPLAY}`;
          ctx.fillText(row.r, R, y + 40);
          break;
        }
        case "stamp": {
          ctx.save();
          ctx.translate(RX + RW / 2, y + 29);
          ctx.rotate((-1.2 * Math.PI) / 180);
          const sw = IW - 20;
          if (row.gold) {
            ctx.fillStyle = C.accent;
            ctx.fillRect(-sw / 2, -18, sw, 36);
          }
          ctx.lineWidth = 3;
          ctx.strokeStyle = C.ink;
          ctx.strokeRect(-sw / 2, -18, sw, 36);
          ctx.font = `700 18px ${MONO}`;
          ctx.fillStyle = C.ink;
          ctx.textAlign = "center";
          ctx.fillText(row.text, 0, 6);
          ctx.restore();
          break;
        }
        case "barcode": {
          ctx.fillStyle = C.ink;
          for (const [bx, bw] of barcode(row.seed)) ctx.fillRect(L + bx * IW, y + 16, Math.max(1, bw * IW), 62);
          break;
        }
      }
      y += h;
    }

    // printer slot over the top of the receipt
    const sx = RX - 22;
    const sw = RW + 44;
    ctx.fillStyle = C.ink;
    roundRect(ctx, sx, ry - 26 + 5, sw, 36, 12);
    ctx.fill();
    ctx.fillStyle = C.skin;
    roundRect(ctx, sx, ry - 26, sw, 36, 12);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
    ctx.fillStyle = C.ink;
    roundRect(ctx, sx + 22, ry - 16, sw - 44, 10, 5);
    ctx.fill();

    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png failed"))), "image/png"),
    );
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------------- UI ---------------- */

  let toastTimer;
  function toast(text) {
    let t = document.querySelector(".toast");
    if (!t) {
      t = el("div", "toast");
      t.setAttribute("role", "status");
      document.body.append(t);
    }
    t.textContent = text;
    requestAnimationFrame(() => t.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function say(text) {
    tillSay.textContent = text;
    tillSay.classList.remove("pop");
    void tillSay.offsetWidth;
    tillSay.classList.add("pop");
  }

  function setArt(name, alt) {
    tillArt.src = ART(name);
    tillArt.alt = alt;
  }

  function setMsg(text, isError) {
    msg.textContent = text || "";
    msg.classList.toggle("is-error", !!isError);
    input.setAttribute("aria-invalid", isError ? "true" : "false");
  }

  function extractAddress(raw) {
    const found = String(raw || "").match(ADDRESS_IN_TEXT) || [];
    return found.find((a) => ADDRESS.test(a)) || null;
  }

  async function fetchHoldings(owner) {
    const u = new URL(API + "/v1/holdings");
    u.searchParams.set("owner", owner);
    if (MINT) u.searchParams.set("pin", MINT);
    let res;
    try {
      res = await fetch(u, { headers: { accept: "application/json" } });
    } catch {
      throw new Error("register jammed. check your connection and try again.");
    }
    if (res.status === 429) throw new Error("slow down. one at a time. try again in a minute.");
    if (res.status === 400) throw new Error("that's not a wallet.");
    if (!res.ok) throw new Error("register jammed. try again.");
    return res.json();
  }

  async function ring(addr) {
    if (busy) return;
    const owner = extractAddress(addr);
    if (!owner) {
      setMsg("that's not a solana wallet. 32 to 44 characters, no 0, O, I or l.", true);
      say("that's not a wallet.");
      return;
    }
    input.value = owner;
    busy = true;
    ringBtn.disabled = true;
    ringBtn.textContent = "ringing…";
    actions.hidden = true;
    setMsg("");
    say("ringing it up.");
    tillArt.classList.add("ringing");
    if (window.innerWidth < 900) $("register").scrollIntoView({ behavior: "smooth", block: "start" });

    try {
      const data = await fetchHoldings(owner);
      const model = buildModel(data);
      current = { model, blob: null };
      history.replaceState(null, "", `?w=${owner}`);
      await printOut(model.rows);
      setArt(model.face.art, `the till: ${model.face === HOLDER ? "$FRONT holder" : model.tier.name}.`);
      say(model.face.say);
      setMsg(`rung up ${short(owner)} at ${new Date(data.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`);
      actions.hidden = false;
      current.blob = renderPng(model);
      current.blob.catch(() => {});
    } catch (err) {
      setMsg(err.message, true);
      say(err.message);
      setArt("idle", "the till, waiting.");
    } finally {
      busy = false;
      ringBtn.disabled = false;
      ringBtn.textContent = "ring it up";
      tillArt.classList.remove("ringing");
    }
  }

  function filename() {
    return `front-receipt-${current.model.owner.slice(0, 6)}.png`;
  }

  async function download() {
    const blob = await current.blob;
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url;
    a.download = filename();
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function copyImage() {
    // ClipboardItem gets the promise directly so Safari keeps the user gesture.
    return navigator.clipboard.write([new ClipboardItem({ "image/png": current.blob })]);
  }

  /* ---------------- wire up ---------------- */

  function applyConfig() {
    document.querySelectorAll("[data-x-link]").forEach((a) => {
      if (!HANDLE) return; // stays as the disabled "x · soon" from the markup
      a.href = `https://x.com/${HANDLE}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.removeAttribute("aria-disabled");
      a.classList.remove("is-off");
    });
    if (HANDLE) document.querySelectorAll("[data-x-handle]").forEach((s) => (s.textContent = "@" + HANDLE));
    document.querySelectorAll("[data-ca-value]").forEach((c) => (c.textContent = MINT || "soon"));
    document.querySelectorAll("[data-ca-copy]").forEach((b) => {
      b.disabled = !MINT;
      b.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(MINT);
          toast("CA copied.");
        } catch {
          toast("couldn't copy. select it by hand.");
        }
      });
    });
    if (!MINT) return;
    document.querySelectorAll("[data-pump-link]").forEach((a) => {
      a.href = `https://pump.fun/coin/${MINT}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.removeAttribute("aria-disabled");
      a.classList.remove("is-off");
      if (a.classList.contains("btn")) a.textContent = "buy on pump.fun";
    });
    document.querySelectorAll("[data-dex-link]").forEach((a) => {
      a.href = `https://dexscreener.com/solana/${MINT}`;
      a.hidden = false;
    });
  }

  function renderSizeBoard() {
    const board = $("size-board");
    const frag = document.createDocumentFragment();
    for (const t of TIERS) {
      const li = el("li", t.dark ? "dark" : "");
      const img = el("img");
      img.src = ART(t.art);
      img.alt = `the till, ${t.name}`;
      img.decoding = "async";
      img.width = 720;
      img.height = 720;
      li.append(img, el("b", "", t.name), el("span", "", t.range));
      frag.append(li);
    }
    board.replaceChildren(frag);
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ring(input.value);
  });

  input.addEventListener("paste", () => setTimeout(() => extractAddress(input.value) && ring(input.value), 0));

  $("sample-btn").addEventListener("click", () => {
    input.value = SAMPLE;
    ring(SAMPLE);
  });

  $("phantom-btn").addEventListener("click", async () => {
    const provider = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
    if (!provider) {
      if (/android|iphone|ipad|ipod/i.test(navigator.userAgent)) {
        location.href = `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`;
      } else {
        setMsg("no phantom found. paste the address instead.", true);
      }
      return;
    }
    try {
      const res = await provider.connect();
      const addr = (res?.publicKey || provider.publicKey).toString();
      input.value = addr;
      ring(addr);
    } catch {
      setMsg("wallet said no. paste the address instead.", true);
    }
  });

  postBtn.addEventListener("click", async () => {
    const intent = `https://x.com/intent/post?text=${encodeURIComponent(POST_TEXT)}`;
    let note = "receipt saved. attach it to the post.";
    try {
      if (canCopyImage) {
        await copyImage();
        note = "receipt copied. paste it into the post.";
      } else await download();
    } catch {
      await download().catch(() => {});
    }
    const w = window.open(intent, "_blank");
    if (w) w.opener = null;
    else location.href = intent;
    toast(note);
  });

  dlBtn.addEventListener("click", () => download().then(() => toast("receipt saved.")).catch(() => toast("register jammed. try again.")));

  if (canCopyImage) {
    copyBtn.hidden = false;
    copyBtn.addEventListener("click", () =>
      copyImage()
        .then(() => toast("receipt copied."))
        .catch(() => toast("couldn't copy. download it instead.")),
    );
  }

  if (canShareFiles) {
    shareBtn.hidden = false;
    shareBtn.addEventListener("click", async () => {
      try {
        const file = new File([await current.blob], filename(), { type: "image/png" });
        await navigator.share({ files: [file], text: POST_TEXT });
      } catch {
        // dismissed
      }
    });
  }

  applyConfig();
  renderSizeBoard();
  renderRows(NO_SALE);

  const fromUrl = new URLSearchParams(location.search).get("w");
  if (fromUrl && ADDRESS.test(fromUrl)) {
    input.value = fromUrl;
    ring(fromUrl);
  }
})();
