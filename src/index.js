const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");
const cheerio = require("cheerio");

const BASE = (process.env.PINOYMOVIESHUB_URL || "").replace(/\/+$/, "");
const PORT = Number(process.env.PORT || 10000);
const TIMEOUT = Number(process.env.REQUEST_TIMEOUT_MS || 15000);
const WP_BASE = (process.env.WP_REST_BASE || "posts").replace(/^\/+|\/+$/g, "");
const PER_PAGE = Math.min(100, Math.max(1, Number(process.env.WP_PER_PAGE || 50)));
if (!BASE || BASE.includes("your-authorized-domain")) {
  console.error("Set PINOYMOVIESHUB_URL to a website you own or are authorized to index.");
  process.exit(1);
}

const cache = new Map();
const manifest = {
  id: process.env.ADDON_ID || "community.pinoymovieshub",
  version: "1.1.0",
  name: process.env.ADDON_NAME || "PinoyMoviesHub",
  description: "Catalog and metadata for an authorized website.",
  resources: ["catalog", "meta", "stream"],
  types: ["movie", "series"],
  catalogs: [
    { type: "movie", id: "pmh-movies", name: "PinoyMoviesHub Movies", extra: [{ name: "search", isRequired: false }] },
    { type: "series", id: "pmh-series", name: "PinoyMoviesHub Series", extra: [{ name: "search", isRequired: false }] }
  ],
  idPrefixes: ["pmh:"]
};
const builder = new addonBuilder(manifest);

const sel = {
  cards: process.env.CARD_SELECTOR || "article, .movie-item, .post-item",
  link: process.env.CARD_LINK_SELECTOR || "a[href]",
  title: process.env.CARD_TITLE_SELECTOR || ".title, .entry-title, h2, h3",
  poster: process.env.CARD_POSTER_SELECTOR || "img",
  desc: process.env.CARD_DESCRIPTION_SELECTOR || ".excerpt, .description, p"
};

function abs(value, base = BASE) {
  if (!value) return null;
  try { return new URL(value, base).href; } catch { return null; }
}
function sameSite(url) {
  try { return new URL(url).origin === new URL(BASE).origin; } catch { return false; }
}
function plain(html) {
  return cheerio.load(html || "").text().replace(/\s+/g, " ").trim();
}
function slug(value) {
  return String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "").slice(0, 90) || "item";
}
function makeId(url) { return "pmh:" + slug(new URL(url).pathname); }
function kind(title, url, categories = []) {
  return /\b(series|tv show|season|episode|drama series)\b/i.test(`${title} ${url} ${categories.join(" ")}`) ? "series" : "movie";
}
async function get(url, accept = "*/*") {
  const r = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; AuthorizedStremioIndexer/1.1)", accept },
    signal: AbortSignal.timeout(TIMEOUT),
    redirect: "follow"
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} at ${url}`);
  return r;
}
function fromWp(post) {
  const name = plain(post?.title?.rendered) || "Untitled";
  const url = abs(post?.link);
  if (!url || !sameSite(url)) return null;
  const terms = (post?._embedded?.["wp:term"] || []).flat().map(x => x?.name).filter(Boolean);
  const image = abs(post?._embedded?.["wp:featuredmedia"]?.[0]?.source_url || "");
  const description = plain(post?.excerpt?.rendered || post?.content?.rendered).slice(0, 1200);
  const year = String(post?.date || "").match(/^\d{4}/)?.[0];
  const meta = {
    id: makeId(url), type: kind(name, url, terms), name,
    ...(image ? { poster: image, posterShape: "poster" } : {}),
    ...(description ? { description } : {}),
    ...(year ? { releaseInfo: year } : {}),
    ...(terms.length ? { genres: [...new Set(terms)] } : {})
  };
  cache.set(meta.id, { type: meta.type, meta, url });
  return meta;
}
async function wpCatalog(search) {
  const items = [];
  for (let page = 1; page <= (search ? 2 : 3); page++) {
    const u = new URL(`/wp-json/wp/v2/${WP_BASE}`, BASE);
    u.searchParams.set("per_page", String(PER_PAGE));
    u.searchParams.set("page", String(page));
    u.searchParams.set("_embed", "1");
    u.searchParams.set("status", "publish");
    if (search) u.searchParams.set("search", search);
    const data = await (await get(u.href, "application/json")).json();
    if (!Array.isArray(data)) throw new Error("WordPress API response was not an array.");
    items.push(...data);
    if (data.length < PER_PAGE) break;
  }
  return items.map(fromWp).filter(Boolean);
}
async function htmlCatalog(search) {
  const pageUrl = search ? abs(`/?s=${encodeURIComponent(search)}`) : BASE + "/";
  const html = await (await get(pageUrl, "text/html")).text();
  const $ = cheerio.load(html);
  const items = [];
  $(sel.cards).each((_, node) => {
    const card = $(node), a = card.find(sel.link).first();
    const url = abs(a.attr("href"), pageUrl);
    const name = card.find(sel.title).first().text().trim() || a.attr("title") || a.text().trim();
    if (!url || !name || !sameSite(url)) return;
    const img = card.find(sel.poster).first();
    const poster = abs(img.attr("data-src") || img.attr("data-lazy-src") || img.attr("src"), pageUrl);
    const description = card.find(sel.desc).first().text().trim();
    const meta = { id: makeId(url), type: kind(name, url), name,
      ...(poster ? { poster, posterShape: "poster" } : {}),
      ...(description ? { description } : {}) };
    cache.set(meta.id, { type: meta.type, meta, url });
    items.push(meta);
  });
  return items;
}
async function catalog(search) {
  try {
    const list = await wpCatalog(search);
    console.log(`[catalog] WordPress API returned ${list.length} entries`);
    return list;
  } catch (e) {
    console.warn(`[catalog] WordPress API failed: ${e.message}; trying HTML selectors`);
    const list = await htmlCatalog(search);
    console.log(`[catalog] HTML fallback returned ${list.length} entries`);
    return list;
  }
}

builder.defineCatalogHandler(async ({ type, id, extra = {} }) => {
  const wanted = id === "pmh-series" ? "series" : "movie";
  if (!["pmh-movies", "pmh-series"].includes(id) || type !== wanted) return { metas: [] };
  try {
    const list = await catalog(extra.search || "");
    return { metas: list.filter(x => x.type === wanted).slice(0, 100) };
  } catch (e) {
    console.error("[catalog] fatal:", e.stack || e.message);
    return { metas: [] };
  }
});
builder.defineMetaHandler(async ({ type, id }) => {
  const item = cache.get(id);
  return item && item.type === type ? { meta: item.meta } : { meta: null };
});

// Catalog/metadata only. Add playback URLs only for media you own or may distribute.
builder.defineStreamHandler(async () => ({ streams: [] }));

serveHTTP(builder.getInterface(), { port: PORT });
console.log(`Addon listening on ${PORT}; source=${BASE}; WordPress REST base=${WP_BASE}`);
