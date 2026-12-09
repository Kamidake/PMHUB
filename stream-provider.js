'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const FEED_PATH = process.env.AUTHORIZED_STREAMS_FILE
  || path.join(__dirname, 'authorized-streams.json');

async function forContent(id) {
  try {
    const raw = await fs.readFile(FEED_PATH, 'utf8');
    const feed = JSON.parse(raw);
    const entries = Array.isArray(feed[id]) ? feed[id] : [];
    return entries.filter(entry => {
      if (!entry || typeof entry.url !== 'string') return false;
      let url;
      try { url = new URL(entry.url); } catch { return false; }
      return url.protocol === 'https:';
    });
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Stream feed error:', err.message);
    return [];
  }
}

module.exports = { forContent };
