# front.fun

The $FRONT site. The till rings up what a Solana wallet actually holds and prints it as a receipt.

- `docs/` is the static site, served by GitHub Pages at https://front.fun (custom domain in `docs/CNAME`).
- `api/` is the holdings proxy on Railway (project `front-fun-api`), live at https://front-fun-api-production.up.railway.app. It keeps the Helius key server-side.

## Launch day: set the CA and the X handle

Everything lives in one file, `docs/config.js`:

```js
window.FRONT_CONFIG = {
  FRONT_MINT: "",            // paste the $FRONT mint here
  X_HANDLE: "FRONT_HANDLE",  // the X handle, without the @
  API_URL: "https://front-fun-api-production.up.railway.app",
};
```

- **`FRONT_MINT`**: while it's empty the site shows `CA: soon` and the pump.fun button is greyed out. Once you paste the mint, the CA bar gets a working copy button, the pump.fun and DexScreener buttons turn on, and wallets holding $FRONT get a `$FRONT HOLDER` line on their receipt (and the happy till art).
- **`X_HANDLE`**: every X link and every `@handle` on the page comes from this value. While it is empty or still the placeholder `FRONT_HANDLE`, the X buttons read "x · soon" and link nowhere.

Edit the file on GitHub (pencil icon) or locally, then commit to `main`. Pages redeploys in about a minute.

## The receipt

1. The browser calls `GET {API_URL}/v1/holdings?owner=<wallet>` (plus `&pin=<FRONT_MINT>` once the mint is set).
2. The proxy calls Helius DAS `getAssetsByOwner` (fungible tokens + native SOL, up to 3,000 assets; wallets past that get a "PARTIAL" line on the receipt) and prices tokens with Jupiter price v3. If Jupiter has no price, it falls back to Helius `price_info`. Jupiter prices on pools with under $1k liquidity are ignored.
3. The site sorts the lines by USD and prints the top 12. Lines over $1 past that become `…and N more`. Anything under $1 is summed as `crumbs under $1`.
4. The art depends on the total: under $1 is the moth, then $1, $100, $1k, $10k, $100k, and $1m+ ("won't stop").
5. The PNG is drawn on a canvas (1200 px wide at 2x) from the same rows as the on-page receipt. You can download it, copy it, share it (on phones), or post it. Posting opens an X intent with the text `the till rang me up. $FRONT front.fun`. The image is put on the clipboard (or downloaded) so you can paste it into the post.

`?w=<wallet>` in the URL rings that wallet up when the page loads.

## Proxy (`api/`)

Plain Node 20, no dependencies. Railway env: `HELIUS_API_KEY`.

- CORS allows only `https://front.fun`, `https://www.front.fun` and `http://localhost:*` / `http://127.0.0.1:*`. Browser requests from any other origin get a 403.
- Limits: 10 requests per minute per IP and 240 per minute in total. Each wallet's result is cached for 30 s.
- Redeploy: `cd api && railway up --detach` (the folder is linked to `front-fun-api`).

## Local dev

```sh
cd docs && python -m http.server 5173
```

`localhost` is on the proxy's CORS list, so the local page uses the live proxy.

## Fonts and art

The art comes from the FRONT brand pack. The fonts are Bungee, Barlow and Azeret Mono, all under the SIL OFL (licences in `docs/assets/fonts/`). Azeret Mono is subset without contextual alternates so that `9x3` in an address doesn't render as `9×3`.
