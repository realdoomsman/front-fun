// front.fun holdings proxy.
// One read-only endpoint: GET /v1/holdings?owner=<solana address>
// Calls Helius DAS getAssetsByOwner server-side (key never reaches the browser),
// prices tokens with Jupiter price v3, returns a trimmed list.
import http from "node:http";

const PORT = Number(process.env.PORT || 8080);
const HELIUS_KEY = process.env.HELIUS_API_KEY;
if (!HELIUS_KEY) throw new Error("HELIUS_API_KEY is required");
const HELIUS_URL = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_KEY}`;
const JUP_URL = "https://lite-api.jup.ag/price/v3?ids=";

const ALLOWED_ORIGINS = new Set(["https://front.fun", "https://www.front.fun"]);
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const PER_IP_LIMIT = 10; // requests per window per IP
const GLOBAL_LIMIT = 240; // requests per window across everyone (protects the key)
const WINDOW_MS = 60_000;
const CACHE_MS = 30_000;
const MAX_PAGES = 3; // 3000 assets is plenty for a receipt
const MAX_PRICED = 300; // mints sent to Jupiter
const MIN_LIQUIDITY = 1_000; // ignore Jupiter prices on pools thinner than this
const MAX_LINES = 60; // priced lines >= $1 returned; anything past this counts as "more"

const hits = new Map(); // ip -> { n, reset }
let globalHits = { n: 0, reset: 0 };
const cache = new Map(); // owner -> { at, body }

function limited(ip, now) {
  if (now > globalHits.reset) globalHits = { n: 0, reset: now + WINDOW_MS };
  if (++globalHits.n > GLOBAL_LIMIT) return true;
  let h = hits.get(ip);
  if (!h || now > h.reset) {
    h = { n: 0, reset: now + WINDOW_MS };
    hits.set(ip, h);
  }
  return ++h.n > PER_IP_LIMIT;
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, h] of hits) if (now > h.reset) hits.delete(ip);
  for (const [k, c] of cache) if (now - c.at > CACHE_MS) cache.delete(k);
}, WINDOW_MS).unref();

async function heliusPage(owner, page) {
  const res = await fetch(HELIUS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "front",
      method: "getAssetsByOwner",
      params: {
        ownerAddress: owner,
        page,
        limit: 1000,
        displayOptions: { showFungible: true, showNativeBalance: true },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`helius ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`helius ${json.error.message || "error"}`);
  return json.result;
}

async function jupiterPrices(mints) {
  const out = new Map();
  const chunks = [];
  for (let i = 0; i < mints.length; i += 50) chunks.push(mints.slice(i, i + 50));
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const res = await fetch(JUP_URL + chunk.join(","), { signal: AbortSignal.timeout(6_000) });
        if (!res.ok) return;
        const json = await res.json();
        for (const [mint, p] of Object.entries(json || {})) {
          if (p && typeof p.usdPrice === "number") out.set(mint, p);
        }
      } catch {
        // Jupiter is best-effort; Helius prices still apply.
      }
    }),
  );
  return out;
}

async function holdings(owner, pin) {
  const first = await heliusPage(owner, 1);
  const items = [...first.items];
  let native = first.nativeBalance;
  for (let page = 2; page <= MAX_PAGES && items.length === (page - 1) * 1000; page++) {
    const next = await heliusPage(owner, page);
    items.push(...next.items);
    native ||= next.nativeBalance;
  }

  const tokens = [];
  for (const a of items) {
    const t = a.token_info;
    if (!t || !t.balance || (a.interface !== "FungibleToken" && a.interface !== "FungibleAsset")) continue;
    const decimals = t.decimals ?? 0;
    const amount = Number(t.balance) / 10 ** decimals;
    if (!(amount > 0)) continue;
    const md = a.content?.metadata || {};
    tokens.push({
      mint: a.id,
      symbol: (t.symbol || md.symbol || "").trim().slice(0, 16),
      name: (md.name || "").trim().slice(0, 40),
      amount,
      heliusPrice: t.price_info?.price_per_token ?? null,
    });
  }

  // Jupiter first (fresh + liquidity-aware); Helius price_info as fallback.
  tokens.sort((a, b) => (b.heliusPrice ?? 0) * b.amount - (a.heliusPrice ?? 0) * a.amount);
  const jup = await jupiterPrices(tokens.slice(0, MAX_PRICED).map((t) => t.mint));

  const solPrice =
    native?.price_per_sol ?? jup.get("So11111111111111111111111111111111111111112")?.usdPrice ?? null;
  const solAmount = (native?.lamports ?? 0) / 1e9;

  const priced = tokens.map((t) => {
    const j = jup.get(t.mint);
    let price = null;
    if (j) price = (j.liquidity ?? 0) >= MIN_LIQUIDITY ? j.usdPrice : null;
    else price = t.heliusPrice;
    return {
      mint: t.mint,
      symbol: t.symbol,
      name: t.name,
      amount: t.amount,
      price,
      usd: price == null ? null : price * t.amount,
    };
  });
  priced.sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  const pinned = pin ? (priced.find((t) => t.mint === pin) ?? null) : null;

  // Only lines worth printing go over the wire; the rest is summarised.
  const lines = [];
  const more = { count: 0, usd: 0 };
  const dust = { count: 0, usd: 0 };
  let unpricedCount = 0;
  for (const t of priced) {
    if (t.usd == null) unpricedCount++;
    else if (t.usd < 1) {
      dust.count++;
      dust.usd += t.usd;
    } else if (lines.length < MAX_LINES) lines.push(t);
    else {
      more.count++;
      more.usd += t.usd;
    }
  }

  return {
    owner,
    sol: { amount: solAmount, price: solPrice, usd: solPrice == null ? null : solAmount * solPrice },
    tokens: lines,
    pinned,
    more,
    dust,
    unpricedCount,
    assetCount: items.length,
    truncated: items.length >= MAX_PAGES * 1000,
    fetchedAt: new Date().toISOString(),
  };
}

function send(res, status, body, origin) {
  const headers = { "content-type": "application/json; charset=utf-8", vary: "Origin" };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, OPTIONS";
    headers["access-control-max-age"] = "86400";
  }
  if (status === 200) headers["cache-control"] = "public, max-age=30";
  res.writeHead(status, headers);
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    const reqOrigin = req.headers.origin;
    const origin =
      reqOrigin && (ALLOWED_ORIGINS.has(reqOrigin) || LOCAL_ORIGIN.test(reqOrigin)) ? reqOrigin : null;
    const url = new URL(req.url, "http://x");

    if (url.pathname === "/health") return send(res, 200, { ok: true }, origin);
    if (reqOrigin && !origin) return send(res, 403, { error: "origin not allowed" }, null);
    if (req.method === "OPTIONS") return send(res, 204, "", origin);
    if (req.method !== "GET" || url.pathname !== "/v1/holdings") return send(res, 404, { error: "not found" }, origin);

    const owner = (url.searchParams.get("owner") || "").trim();
    if (!ADDRESS.test(owner)) return send(res, 400, { error: "not a solana address" }, origin);

    const pin = url.searchParams.get("pin") || "";
    if (pin && !ADDRESS.test(pin)) return send(res, 400, { error: "bad pin" }, origin);

    const key = `${owner}:${pin}`;
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && now - hit.at < CACHE_MS) return send(res, 200, hit.body, origin);

    // Railway's edge sets X-Real-IP and appends the caller to X-Forwarded-For; client-sent values come first.
    const ip =
      req.headers["x-real-ip"] ||
      (req.headers["x-forwarded-for"] || "").split(",").pop().trim() ||
      req.socket.remoteAddress;
    if (limited(ip, now)) return send(res, 429, { error: "slow down. one at a time." }, origin);

    try {
      const body = JSON.stringify(await holdings(owner, pin));
      cache.set(key, { at: Date.now(), body });
      send(res, 200, body, origin);
    } catch (err) {
      console.error(owner, err.message);
      send(res, 502, { error: "register jammed. try again." }, origin);
    }
  })
  .listen(PORT, () => console.log(`front-fun-api on :${PORT}`));
