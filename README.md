# PinoyMoviesHub Stremio Addon

A configurable Stremio addon starter for a website you own or are authorized to index.

## Requirements
- Node.js 18+
- Permission to access and index the target site and its media
- The site's actual HTML selectors

## Run locally
1. Copy `.env.example` to `.env`.
2. Set `PINOYMOVIESHUB_URL` to your authorized site URL.
3. Adjust the CSS selectors in `.env` to match the site's HTML.
4. Install and start:

```bash
npm install
npm start
```

Open `http://localhost:7000/manifest.json` (or your configured port). In Stremio, use **Addons → Community Addons** and install the manifest URL. For a remote deployment, use the public HTTPS URL ending in `/manifest.json`.

## Important configuration notes
- The starter assumes the homepage lists content and WordPress-style search works with `/?s=term`. Change `scrapeListing()` if your site uses another route or pagination scheme.
- The default selectors are guesses only. Inspect your site's HTML and set the matching selectors in the environment.
- The addon keeps discovered item URLs in memory. Restarting the service clears the cache; a persistent database or deterministic URL lookup is recommended for a production deployment.
- The default stream handler only returns direct `.m3u8` and `.mp4` URLs found in HTML. It deliberately does not treat iframe/player pages as playable media or bypass DRM, access controls, subscriptions, or anti-bot protections.
- If the site uses JavaScript-rendered pages, an API, or a different episode structure, the scraper will need to be adapted to that authorized interface.

## Deploy on Render
1. Push this folder to a Git repository.
2. Create a new Render Web Service from the repository.
3. Render detects `render.yaml`.
4. Add `PINOYMOVIESHUB_URL` in the service environment settings.
5. Deploy, then install `https://YOUR-SERVICE.onrender.com/manifest.json` in Stremio.

## Troubleshooting
- Empty catalogue: correct `CARD_SELECTOR`, `CARD_LINK_SELECTOR`, and `CARD_TITLE_SELECTOR`.
- Missing posters: inspect image attributes and adjust `CARD_POSTER_SELECTOR`.
- Missing metadata: adjust the `DETAIL_*` selectors.
- No streams: verify the page contains authorized direct MP4/HLS URLs. Embedded players will need a permitted, documented provider integration; do not extract protected streams.
