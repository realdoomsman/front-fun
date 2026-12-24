# front.fun

The $SORAJIRO site: a little weather cloud who was asked what he put on his christmas tree, and became the tree.

`docs/` is the whole site (plain HTML, CSS and JS, no build step). GitHub Pages serves it at https://front.fun (custom domain in `docs/CNAME`). Pushing to `main` redeploys in about a minute.

## Launch day: set the CA and the X handle

Everything lives in one file, `docs/config.js`:

```js
window.SORAJIRO_CONFIG = {
  SORAJIRO_MINT: "", // paste the $SORAJIRO mint here
  X_HANDLE: "",      // the X handle, without the @
};
```

- **`SORAJIRO_MINT`**: while it's empty the CA bar reads `CA: soon`, the copy button is off, and the pump.fun and dexscreener buttons are greyed out and say "soon". Paste the mint and the CA bar shows it with a working copy button, "buy on pump.fun" links to `https://pump.fun/coin/<mint>` and "dexscreener" links to `https://dexscreener.com/solana/<mint>`.
- **`X_HANDLE`**: while it's empty every X button reads "x · soon" and links nowhere. Set it (for example `sorajirofun`) and they all read `@sorajirofun` and open `https://x.com/sorajirofun`.

Edit the file on GitHub (pencil icon) or locally, then commit to `main`.

## What's on the page

- **hero**: the headline, the CA bar and the three buttons.
- **the story**: the viewer question from Dec 18 (Japanese + English), the post's numbers, a link to the original post, and six Japanese replies with translations.
- **decorate sorajiro**: tap any bulb to flip it, pick a colour set, pick a mode (steady, twinkle, chase, party), unplug him, or save the result as a PNG.
- **lore**: a short FAQ.
- **footer**: the disclaimer.

The snow is a small canvas, and the light strings are SVG drawn by `app.js`. Both pause when the tab is hidden and calm down when the visitor has reduced motion turned on.

## Files

- `docs/index.html`, `docs/styles.css`, `docs/app.js`, `docs/config.js`
- `docs/assets/img/`: the character renders (webp, plus png fallback for the hero), `og.jpg` (the 1200x630 share card), and `bulbs.json` (where each bulb sits on the unlit render, for the toy)
- `docs/assets/icons/`: favicons and app icons, made from the pfp render
- `docs/assets/fonts/`: Zen Maru Gothic (subset to the characters on the page), Instrument Serif italic and Azeret Mono, all self-hosted, with their OFL licences. If you add new Japanese text, re-subset Zen Maru Gothic or the new characters will fall back to a system font.

The two helper scripts live outside the repo, in `C:\tech\sorajiro\_build\`: `fonts.py` re-subsets the fonts from the text in `index.html` and `app.js`, and `images.py` rebuilds every image in `docs/assets/img` and `docs/assets/icons` from the renders in `C:\tech\sorajiro\art\`.
