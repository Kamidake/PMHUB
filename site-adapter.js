'use strict';

const cheerio = require('cheerio');

const BASE = (process.env.SITE_BASE_URL || 'https://pinoymovieshub.org').replace(/\/$/, '');
const USER_AGENT = 'Mozilla/5.0 (compatible; PMH-Stremio-Addon/1.0)';

async function getHtml(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT, 'accept': 'text/html' },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Site returned HTTP ${response.status}`);
  return response.text();
}

function absolute(url) {
  try { return new URL(url, BASE).href; } catch { return ''; }
}

function parseCards(html) {
  const $ = cheerio.load(html);
  const found = new Map();

  // Broad WordPress/theme-compatible selectors. Tune these after inspecting
  // the site's actual HTML; no video/embed URLs are extracted here.
  const selectors = [
    'article', '.item', '.result-item', '.movie-item', '.post', '.movies article',
    '.items .item', '.owl-item'
  ].join(',');

  $(selectors).each((_, node) => {
    const el = $(node);
    const link = el.find('a[href]').first();
    const href = absolute(link.attr('href') || el.find('a[href]').attr('href'));
    const title = (el.find('.title, .data h3, h3, h2, img').first().attr('alt')
      || el.find('.title, .data h3, h3, h2').first().text()
      || link.attr('title') || '').trim();
    const image = absolute(el.find('img').first().attr('data-src')
      || el.find('img').first().attr('data-lazy-src')
      || el.find('img').first().attr('src') || '');
    const yearText = el.find('.year, .meta, .data span').text();
    const year = (yearText.match(/\b(19|20)\d{2}\b/) || [])[0];
    if (!href || !title || !href.startsWith(BASE)) return;
    const slug = new URL(href).pathname.replace(/\/+$/, '').split('/').pop();
    if (!slug) return;
    found.set(slug, { id: `pmh:${slug}`, type: 'movie', name: title, poster: image || undefined,
      year: year ? Number(year) : undefined, url: href });
  });

  return [...found.values()];
}

async function catalog({ type, search, page }) {
  const query = search
    ? `${BASE}/?s=${encodeURIComponent(search)}`
    : `${BASE}/page/${Math.max(1, Math.floor(page / 20) + 1)}/`;
  const html = await getHtml(query);
  const items = parseCards(html);
  return items.filter(item => type === 'movie' || item.type === 'series');
}

async function metadata(slug) {
  const url = `${BASE}/${encodeURIComponent(slug)}/`;
  const html = await getHtml(url);
  const $ = cheerio.load(html);
  const title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content') || '';
  if (!title) return null;
  const poster = absolute($('meta[property="og:image"]').attr('content')
    || $('.poster img, .images img, article img').first().attr('src') || '');
  const description = $('meta[name="description"]').attr('content')
    || $('.wp-content, .description, .entry-content').first().text().trim();
  const yearMatch = $('body').text().match(/\b(19|20)\d{2}\b/);
  return {
    id: `pmh:${slug}`, type: 'movie', name: title, poster: poster || undefined,
    description: (description || '').slice(0, 1500),
    year: yearMatch ? Number(yearMatch[0]) : undefined,
    links: [{ name: 'Open source page', category: 'ホームページ', url }]
  };
}

function toMetaPreview(item) {
  return { id: item.id, type: item.type, name: item.name, poster: item.poster, year: item.year };
}
function toMeta(item) { return item; }

module.exports = { catalog, metadata, toMetaPreview, toMeta };
