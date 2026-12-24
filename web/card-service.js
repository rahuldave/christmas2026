import { validateCard, MAX_SAVED_CARD_BYTES } from './card-codec.js?v=1.2.2';

export const SERVICE_URL = 'https://christmas2026.before-the-war-worker.workers.dev/';
export const CARD_ID = /^[A-Za-z0-9_-]{22}$/;
const local = typeof location !== 'undefined' && ['127.0.0.1', 'localhost'].includes(location.hostname);
const endpoint = local ? 'http://127.0.0.1:8787/' : SERVICE_URL;

async function responseJSON(response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('The card service returned an empty response.');
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_SAVED_CARD_BYTES) throw Error('The saved card is too large.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let result;
  try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw Error('The card service returned an unreadable response.'); }
  if (!response.ok) throw Error(result.error || 'The card could not be saved. Try again later.');
  return result;
}

async function requestJSON(path, options, signal) {
  const controller = new AbortController(); let timedOut = false;
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
  try {
    const response = await fetch(new URL(path, endpoint), { ...options, credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal });
    return await responseJSON(response);
  } catch (error) {
    if (timedOut) throw Error('The card service took too long. Please try again.');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

export async function saveCard(value, { signal } = {}) {
  const card = validateCard(value);
  const result = await requestJSON('cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(card) }, signal);
  if (!CARD_ID.test(result.id)) throw Error('The card service returned an invalid link.');
  const url = new URL(location.href); url.search = '?v=2'; url.hash = 'c=' + result.id;
  return url.href;
}

export async function loadCard(hash, { signal } = {}) {
  const params = new URLSearchParams(hash.replace(/^#/, '')), id = params.get('c');
  if (!id || !CARD_ID.test(id) || Array.from(params).length !== 1) throw Error('The short card link is incomplete.');
  const result = await requestJSON('cards/' + id, {}, signal);
  if (result.version !== 1) throw Error('This saved card version is not supported.');
  return validateCard(result.card);
}
