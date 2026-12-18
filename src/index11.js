const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");
const cheerio = require("cheerio");

const BASE_URL = (process.env.PINOYMOVIESHUB_URL || "").replace(/\/+$/, "");
const PORT = Number(process.env.PORT || 7000);
const TIMEOUT = Number(process.env.REQUEST_TIMEOUT_MS || 15000);
const UA = process.env.USER_AGENT || "Mozilla/5.0 (compatible; AuthorizedStremioIndexer/1.0)";

if (!BASE_URL || BASE_URL.includes("YOUR-AUTHORIZED-DOMAIN")) {
  console.error("Set PINOYMOVIESHUB_URL to the site you own or are authorized to index.");
  process.exit(1);
}

const S = {
  cards: process.env.CARD_SELECTOR || "article, .movie-item, .post-item",
  cardLink: process.env.CARD_LINK_SELECTOR || "a[href]",
  cardTitle: process.env.CARD_TITLE_SELECTOR || ".title, .entry-title, h2, h3",
  cardPoster: process.env.CARD_POSTER_SELECTOR || "img",
  cardDesc: process.env.CARD_DESCRIPTION_SELECTOR || ".excerpt, .description, p",
  detailTitle: process.env.DETAIL_TITLE_SELECTOR || "h1, .entry-title",
  detailPoster: process.env.DETAIL_POSTER_SELECTOR || ".poster img, .thumbnail img, img",
  detailDesc: process.env.DETAIL_DESCRIPTION_SELECTOR || ".description, .entry-content, .summary",
  detailYear: process.env.DETAIL_YEAR_SELECTOR || ".year, .release-year",
  detailGenre: process.env.DETAIL_GENRE_SELECTOR || ".genre, .genres",
  episodes: process.env.DETAIL_EPISODE_SELECTOR || ".episode-list a, .episodes a, a.episode",
  streams: process.env.DETAIL_STREAM_SELECTOR || 'video source[src], video[src], a[href$=".m3u8"], a[href$=".mp4"]'
};

const manifest = {
  id: process.env.ADDON_ID || "community.pinoymovieshub",
  version: "1.0.0",
  name: process.env.ADDON_NAME || "PinoyMoviesHub",
  description: "Catalog and metadata addon for an authorized PinoyMoviesHub website.",
  resources: ["catalog", "meta", "stream"],
  types: ["movie", "series"],
  catalogs: [
    { type: "movie", id: "pmh-movies", name: "PinoyMoviesHub Movies", extra: [{ name: "search", isRequired: false }] },
    { type: "series", id: "pmh-series", name: "PinoyMoviesHub Series", extra: [{ name: "search", isRequired: false }] }
  ],
  idPrefixes: ["pmh:"]
};

const builder = new addonBuilder(manifest);
const cache = new Map();

function absolute(url, from = BASE_URL) {
  try { return new URL(url, from).href; } catch { return null; }
}
function text($el) { return ($el.text() || "").replace(/\s+/g, " ").trim(); }
function attr($el, name) { return $el.attr(name) || ""; }
function slugify(value) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "untitled";
}
function idFor(url, title) {
  const key = slugify(new URL(url).pathname) || slugify(title);
  return `pmh:${key}`;
}
function cleanImage($, selector, pageUrl) {
  const el = $(selector).first();
  const raw = attr(el, "data-src") || attr(el, "data-lazy-src") || attr(el, "src") || attr(el, "content");
  return raw ? absolute(raw, pageUrl) : null;
}
async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: { "user-agent": UA, "accept": "text/html,application/xhtml+xml" },
    signal: AbortSignal.timeout(TIMEOUT)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) throw new Error(`Expected HTML at ${url}`);
  return await response.text();
}
function inferType(title, url) {
  return /series|tv|episode|season/i.test(`${title} ${url}`) ? "series" : "movie";
}

async function scrapeListing(searchTerm, wantedType) {
  // Replace this path rule if your site's search URL differs.
  const url = searchTerm
    ? absolute(`/?s=${encodeURIComponent(searchTerm)}`)
    : BASE_URL;
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const items = [];

  $(S.cards).each((_, node) => {
    const card = $(node);
    const linkEl = card.find(S.cardLink).first();
    const href = absolute(attr(linkEl, "href"), url);
    const title = text(card.find(S.cardTitle).first()) || attr(linkEl, "title") || text(linkEl);
    if (!href || !title || !href.startsWith(BASE_URL)) return;

    const type = inferType(title, href);
    if (type !== wantedType) return;

    const poster = cleanImage(card, S.cardPoster, url);
    const description = text(card.find(S.cardDesc).first());
    const id = idFor(href, title);
    const meta = {
      id, type, name: title,
      ...(poster ? { poster, posterShape: "poster" } : {}),
      ...(description ? { description } : {}),
      releaseInfo: ""
    };
    cache.set(id, { url: href, type, meta });
    items.push(meta);
  });
  return items;
}

async function scrapeDetail(entry) {
  const html = await fetchHtml(entry.url);
  const $ = cheerio.load(html);
  const title = text($(S.detailTitle).first()) || entry.meta.name;
  const poster = cleanImage($, S.detailPoster, entry.url) || entry.meta.poster;
  const description = text($(S.detailDesc).first()) || entry.meta.description || "";
  const yearText = text($(S.detailYear).first());
  const yearMatch = yearText.match(/\b(19|20)\d{2}\b/);
  const genres = [];
  $(S.detailGenre).each((_, el) => {
    const value = text($(el));
    if (value) genres.push(...value.split(/[,|]/).map(x => x.trim()).filter(Boolean));
  });

  const meta = {
    ...entry.meta, name: title,
    ...(poster ? { poster } : {}),
    ...(description ? { description } : {}),
    ...(yearMatch ? { releaseInfo: yearMatch[0] } : {}),
    ...(genres.length ? { genres: [...new Set(genres)] } : {})
  };

  if (entry.type === "series") {
    const videos = {};
    $(S.episodes).each((index, el) => {
      const a = $(el);
      const href = absolute(attr(a, "href"), entry.url);
      const name = text(a) || `Episode ${index + 1}`;
      if (!href || !href.startsWith(BASE_URL)) return;
      const episodeId = idFor(href, name);
      videos[episodeId] = {
        id: episodeId,
        title: name,
        season: 1,
        episode: index + 1,
        ...(yearMatch ? { released: `${yearMatch[0]}-01-01T00:00:00.000Z` } : {})
      };
      cache.set(episodeId, {
        url: href, type: "series",
        meta: { id: episodeId, type: "series", name, ...(poster ? { poster } : {}) }
      });
    });
    meta.videos = Object.values(videos);
  }
  return meta;
}

builder.defineCatalogHandler(async ({ type, id, extra = {} }) => {
  if (!["pmh-movies", "pmh-series"].includes(id)) return { metas: [] };
  const wantedType = id === "pmh-series" ? "series" : "movie";
  if (type !== wantedType) return { metas: [] };
  try {
    const metas = await scrapeListing(extra.search || "", wantedType);
    return { metas: metas.slice(0, 100) };
  } catch (err) {
    console.error("Catalog error:", err.message);
    return { metas: [] };
  }
});

builder.defineMetaHandler(async ({ type, id }) => {
  if (!id.startsWith("pmh:")) return { meta: null };
  const entry = cache.get(id);
  if (!entry || entry.type !== type) return { meta: null };
  try { return { meta: await scrapeDetail(entry) }; }
  catch (err) {
    console.error("Metadata error:", err.message);
    return { meta: entry.meta };
  }
});

builder.defineStreamHandler(async ({ type, id }) => {
  if (!id.startsWith("pmh:")) return { streams: [] };
  const entry = cache.get(id);
  if (!entry || entry.type !== type) return { streams: [] };
  try {
    const html = await fetchHtml(entry.url);
    const $ = cheerio.load(html);
    const streams = [];
    $(S.streams).each((_, el) => {
      const node = $(el);
      const raw = attr(node, "src") || attr(node, "href");
      const url = absolute(raw, entry.url);
      if (!url || !/^https?:/i.test(url)) return;
      // Only return direct media URLs; embedded player pages are not playable streams.
      if (!/\.(m3u8|mp4)(?:$|[?#])/i.test(url)) return;
      if (!streams.some(s => s.url === url)) streams.push({ url, title: "PinoyMoviesHub", behaviorHints: { notWebReady: false } });
    });
    return { streams };
  } catch (err) {
    console.error("Stream error:", err.message);
    return { streams: [] };
  }
});

const addonInterface = builder.getInterface();
serveHTTP(addonInterface, { port: PORT });
console.log(`PinoyMoviesHub addon running at http://localhost:${PORT}/manifest.json`);
