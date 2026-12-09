'use strict';

const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const site = require('./site-adapter');
const streams = require('./stream-provider');

const manifest = {
  id: 'org.pinoymovieshub.catalog',
  version: '1.0.0',
  name: 'PinoyMoviesHub',
  description: 'Filipino movie catalog and metadata. Playback requires an authorized stream provider.',
  resources: ['catalog', 'meta', 'stream'],
  types: ['movie', 'series'],
  catalogs: [
    { type: 'movie', id: 'pmh-movies', name: 'PinoyMoviesHub Movies', extra: [{ name: 'search', isRequired: false }] },
    { type: 'series', id: 'pmh-series', name: 'PinoyMoviesHub Series', extra: [{ name: 'search', isRequired: false }] }
  ],
  idPrefixes: ['pmh:']
};

const builder = new addonBuilder(manifest);

builder.defineCatalogHandler(async ({ type, id, extra = {} }) => {
  try {
    const items = await site.catalog({ type, search: extra.search || '', page: Number(extra.skip || 0) });
    return { metas: items.map(site.toMetaPreview).filter(Boolean) };
  } catch (err) {
    console.error('Catalog error:', err.message);
    return { metas: [] };
  }
});

builder.defineMetaHandler(async ({ type, id }) => {
  try {
    const slug = id.startsWith('pmh:') ? id.slice(4) : id;
    const item = await site.metadata(slug, type);
    return { meta: item ? site.toMeta(item) : null };
  } catch (err) {
    console.error('Metadata error:', err.message);
    return { meta: null };
  }
});

builder.defineStreamHandler(async ({ type, id }) => {
  // Only URLs explicitly supplied by the operator in an authorized stream feed
  // are returned. This addon does not extract or bypass third-party video hosts.
  const entries = await streams.forContent(id);
  return { streams: entries.map((entry) => ({
    title: entry.title || 'Authorized source',
    url: entry.url,
    behaviorHints: { notWebReady: false }
  })) };
});

const addon = builder.getInterface();
const port = Number(process.env.PORT || 7000);
serveHTTP(addon, { port });
console.log(`PinoyMoviesHub addon listening on port ${port}`);
