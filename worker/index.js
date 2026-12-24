import { validateCard, MAX_SAVED_CARD_BYTES } from '../web/card-codec.js';
import { DurableObject } from 'cloudflare:workers';

const MAX_SAVED_BYTES = MAX_SAVED_CARD_BYTES;
const ID = /^[A-Za-z0-9_-]{22}$/;

async function readBody(request) {
  if (!request.body) throw Error('The card is empty.');
  const reader = request.body.getReader(), chunks = []; let count = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      count += value.byteLength;
      if (count > MAX_SAVED_BYTES) throw Error('The saved card must fit within 1152 KiB.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(count); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || 'https://rahuldave.com,https://rahuldave.github.io').split(',');
    const cors = origin && allowed.includes(origin) ? origin : null;
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', Vary: 'Origin' };
    if (cors) Object.assign(headers, { 'Access-Control-Allow-Origin': cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });
    if (origin && !cors) return json({ error: 'Open the Christmas card site to use this service.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, version: '1.2.2' });
    const match = /^\/cards\/([^/]+)$/.exec(url.pathname);
    if (request.method === 'GET' && match && ID.test(match[1])) {
      if (!(await env.READ_LIMIT.limit({ key: 'reads' })).success) return json({ error: 'Too many card requests. Please try again in a minute.' }, 429);
      const object = await env.CARDS.get('cards/' + match[1] + '.json');
      if (!object) return json({ error: 'That card could not be found. Check the complete link.' }, 404);
      return new Response(await object.text(), { headers });
    }
    if (url.pathname !== '/cards' || request.method !== 'POST') return json({ error: 'Not found.' }, 404);
    if (!cors) return json({ error: 'Save cards from the Christmas card site.' }, 403);
    if (!(await env.WRITE_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })).success) {
      return json({ error: 'Please wait a minute before saving another card.' }, 429);
    }
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return json({ error: 'Send a card as JSON.' }, 415);
    let card;
    try { card = validateCard(await readBody(request)); }
    catch (error) { return json({ error: error instanceof SyntaxError ? 'The card data is invalid.' : error.message }, 400); }
    const record = JSON.stringify({ version: 1, createdAt: new Date().toISOString(), card });
    if (new TextEncoder().encode(record).length > MAX_SAVED_BYTES) return json({ error: 'The saved card is too large.' }, 400);
    const quota = env.CARD_QUOTA.get(env.CARD_QUOTA.idFromName('christmas2026'));
    const reservation = await quota.fetch('https://quota/reserve', { method: 'POST' });
    if (!reservation.ok) return json(await reservation.json(), 429);
    const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    try { await env.CARDS.put('cards/' + id + '.json', record, { httpMetadata: { contentType: 'application/json' } }); }
    catch { return json({ error: 'The card could not be saved. Please try again later.' }, 503); }
    return json({ id }, 201);
  },
};

// One small counter serializes reservations across all Cloudflare locations.
// A failed R2 write still consumes a reservation, so a failure cannot loosen the cap.
export class CardQuota extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.storage = ctx.storage;
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS quota (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, today INTEGER NOT NULL, total INTEGER NOT NULL)');
  }
  async fetch() {
    const day = new Date().toISOString().slice(0, 10);
    const error = this.storage.transactionSync(() => {
      const row = this.storage.sql.exec('SELECT day, today, total FROM quota WHERE id = 1').toArray()[0];
      const today = row?.day === day ? row.today : 0, total = row?.total || 0;
      if (total >= 2500) return 'Card storage is full. Please contact the site owner.';
      if (today >= 100) return 'Today\'s saving limit has been reached. Please try again tomorrow.';
      this.storage.sql.exec('INSERT OR REPLACE INTO quota (id, day, today, total) VALUES (1, ?, ?, ?)', day, today + 1, total + 1);
      return null;
    });
    return error ? Response.json({ error }, { status: 429 }) : new Response(null, { status: 204 });
  }
}
