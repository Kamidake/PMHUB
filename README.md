# PinoyMoviesHub Stremio addon

This project provides a Stremio catalog/metadata adapter for the configured website and a separate stream provider for URLs you own or are licensed to distribute.

## Important

The target website could not be reliably inspected during project generation. The scraper uses broad WordPress-style selectors and is a starting point, not a verified site-specific parser. You may need to tune `site-adapter.js` after inspecting the site's public HTML.

This addon does **not** extract hidden embeds, defeat access controls, bypass DRM, or resolve third-party video hosts. Playback entries must be supplied by you in `authorized-streams.json` and must be HTTPS URLs you are authorized to distribute.

## Run locally

Requires Node.js 18+.

```bash
npm install
cp .env.example .env
cp authorized-streams.example.json authorized-streams.json
npm start
```

Open:

- `http://localhost:7000/manifest.json`

In Stremio, choose **Add addon** and paste:

- `http://YOUR-SERVER:7000/manifest.json`

For a public deployment, use your HTTPS deployment URL.

## Add authorized playback sources

Create `authorized-streams.json`:

```json
{
  "pmh:your-content-slug": [
    {
      "title": "Official licensed source",
      "url": "https://your-domain.example/video.m3u8"
    }
  ]
}
```

The key must match the Stremio content ID shown by the catalog (`pmh:<slug>`). Keep this file private and do not commit it.

## Deployment

Deploy this folder to a Node.js host such as Render or Railway. Set:

- `SITE_BASE_URL` to the exact website origin
- `PORT` if your host requires it
- `AUTHORIZED_STREAMS_FILE` if the feed is mounted elsewhere

Use the host's HTTPS URL in Stremio. Do not expose a private stream feed or credentials in source control.

## Site compatibility checklist

1. Confirm the exact domain and that you have permission to access/use its catalog data.
2. Inspect a movie listing page and a detail page.
3. Adjust `parseCards()` selectors and pagination/search URL patterns in `site-adapter.js`.
4. Verify that item URLs, poster URLs, title, and year are parsed correctly.
5. Add only authorized stream URLs to the separate feed.

The addon returns an empty stream list until authorized playback entries are configured.
