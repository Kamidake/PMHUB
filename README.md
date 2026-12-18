# Stremio catalog addon v1.1

For a website you own or are authorized to index.

1. Replace the old repository files with these files and commit.
2. In Render set PINOYMOVIESHUB_URL to the authorized source origin.
3. Set WP_REST_BASE=posts for the standard WordPress REST endpoint, or the public REST base of your site's custom post type.
4. Redeploy.

Test /manifest.json, /catalog/movie/pmh-movies.json, and /catalog/series/pmh-series.json.
Render logs show whether the WordPress API or HTML fallback returned entries.

The WordPress API must be publicly readable. If it is disabled or restricted, adjust the HTML selectors to match your own site's markup.
This starter intentionally returns no stream URLs. Add only direct playback sources you own or are authorized to distribute; it does not bypass DRM, login controls, paywalls, or anti-bot protections.
