import { openBlood } from './blood.js?v=1.2.4';
import { createRenderer } from './renderer.js?v=1.2.4';
import { decodeCard, shareURL, TEXT_LIMITS, validateCard } from './card-codec.js?v=1.2.4';
import { makePicture } from './picture.js?v=1.2.4';
import { TUNES, createMusicPlayer } from './music.js?v=1.2.4';
import { readPhoto, paintPhoto, createPhotoView } from './photos.js?v=1.2.4';
import { saveCard, loadCard } from './card-service.js?v=1.2.4';
import { giftPhoto, STOCK_PHOTOS } from './stock-photos.js?v=1.2.4';

const $ = id => document.getElementById(id);
const form = $('editor-form');
const giftNames = ['A memory', 'A thank-you', 'A wish'];
const giftFields = ['memory', 'thanks', 'wish'];
const events = new AbortController();
const dialogOpeners = new Map();
let core, renderer, raf = 0, lastPaint = 0, stopped = false, switching = null;
let canvasEvents;
let currentShare = '';
let cardRequest = 0, editorRevision = 0;
let incomingRead, activeShare, appReady = false, freshRequested = false;
let draftPhotos = [null, null, null];
const photoRevisions = [0, 0, 0], pendingPhotos = new Set();
const photoView = createPhotoView($('gift-photo'));
const music = createMusicPlayer(updateMusic);

function listen(node, type, fn, options = {}) {
  node.addEventListener(type, fn, { ...options, signal: events.signal });
}
function report(message, error = false) {
  $('status').textContent = message;
  $('status').dataset.error = String(error);
}
function showDialog(id, opener = document.activeElement) {
  if (!$(id).open) { dialogOpeners.set(id, opener); $(id).showModal(); }
}
function cancelCardWork() {
  incomingRead?.abort(); incomingRead = null;
  activeShare?.abort(); activeShare = null;
  $('share-card').disabled = false;
}
function fillLetter(card) {
  $('recipient').textContent = card.recipient;
  $('sender').textContent = card.sender;
  $('greeting').textContent = card.greeting || 'Wishing you a peaceful Christmas.';
  document.title = `A little Christmas for ${card.recipient} · 2026`;
}
function updateCounts() {
  for (const [name, max] of Object.entries(TEXT_LIMITS)) {
    const input = form.elements[name];
    const count = Array.from(input.value.normalize('NFC')).length;
    input.setCustomValidity(count > max ? `Keep this to ${max} characters.` : '');
    const label = form.querySelector(`[data-count="${name}"]`);
    if (label) { label.textContent = `${count} / ${max}`; label.dataset.invalid = String(count > max); }
  }
}
function fillForm() {
  editorRevision++;
  const card = core.card;
  draftPhotos = card.photos?.map(photo => photo ? { ...photo } : null) || [null, null, null];
  pendingPhotos.clear();
  for (let i = 0; i < 3; i++) { photoRevisions[i]++; updatePhotoEditor(i); }
  for (const key of Object.keys(TEXT_LIMITS)) form.elements[key].value = card[key];
  form.elements.palette.value = String(card.palette);
  form.elements.snow.value = String(Math.round(card.snow * 100));
  form.elements.lights.checked = card.lights;
  form.elements.music.value = String(card.music);
  updateMusic();
  $('editor-error').textContent = '';
  updateCounts();
}
function formCard() {
  const card = core.card;
  for (const key of Object.keys(TEXT_LIMITS)) card[key] = form.elements[key].value.normalize('NFC');
  card.palette = Number(form.elements.palette.value);
  card.snow = Number(form.elements.snow.value) / 100;
  card.lights = form.elements.lights.checked;
  card.music = Number(form.elements.music.value);
  if (pendingPhotos.size) throw Error('Please wait for your photo preview to finish.');
  card.photos = draftPhotos;
  return validateCard(card);
}
function updatePhotoEditor(i) {
  const box = form.querySelector(`[data-photo-editor="${i}"]`), photo = draftPhotos[i];
  const shown = giftPhoto(draftPhotos, i);
  const canvas = box.querySelector('canvas'), select = box.querySelector('select');
  canvas.hidden = false; select.disabled = false;
  box.querySelector('button').disabled = !photo;
  box.querySelector('input').value = '';
  box.querySelector('[data-photo-status]').textContent = photo ? `${photo.width} × ${photo.height} pixels, 256 gray shades, ${(photo.data.length / 1024).toFixed(1)} KiB to save.` : 'Stock photo shown. Choose your own photo to replace it.';
  select.value = shown.shape;
  paintPhoto(canvas, shown);
}
function updateMusic() {
  if (!core || stopped) return;
  const tune = TUNES[core.card.music];
  const state = music.snapshot();
  $('music-controls').hidden = !tune.file;
  $('play-music').textContent = state.playing === tune.id && tune.file ? 'Ⅱ Stop music' : '♪ Play music';
  $('play-music').setAttribute('aria-label', (state.playing === tune.id && tune.file ? 'Stop ' : 'Play ') + tune.title);
  $('play-music').setAttribute('aria-pressed', String(state.playing === tune.id && !!tune.file));
  $('play-music').disabled = !appReady || state.loading;
  const preview = Number(form.elements.music.value), previewTune = TUNES[preview];
  $('midi-download').hidden = !previewTune.file;
  if (previewTune.file) $('midi-download').href = previewTune.file;
  $('preview-music').disabled = !preview || state.loading;
  $('preview-music').textContent = state.playing === preview && preview ? 'Stop music' : 'Preview music';
}
async function playMusic(choice) {
  try {
    if (music.snapshot().playing === choice) music.stop();
    else await music.play(choice);
  } catch (error) { report(error.message, true); }
}
function updateControls() {
  const state = core.snapshot();
  $('motion').setAttribute('aria-pressed', String(state.paused));
  document.querySelector('[data-motion-label]').textContent = state.paused ? 'Resume snow' : 'Pause snow';
  for (const button of document.querySelectorAll('[data-gift]')) {
    const i = Number(button.dataset.gift);
    const opened = !!(state.opened & (1 << i));
    button.dataset.opened = String(opened);
    button.querySelector('small').textContent = opened ? 'READ AGAIN' : 'OPEN ME';
  }
}
function requestPaint() {
  if (!raf && !stopped && !document.hidden) raf = requestAnimationFrame(paint);
}
function paint(now) {
  raf = 0;
  if (stopped || !renderer) return;
  if (now - lastPaint < 30 && !core.snapshot().paused) { requestPaint(); return; }
  try {
    renderer.draw(now / 1000);
    lastPaint = now;
    renderer.canvas.dataset.ready = 'true';
    renderer.canvas.dataset.renderer = renderer.kind;
    if (!core.snapshot().paused) requestPaint();
  } catch (error) {
    if (renderer.kind !== 'simple') switchRenderer(renderer.kind === 'webgl');
    else report('The scene stopped drawing. Reload the page to try again.', true);
  }
}
function action(kind, value = 0) {
  if (!core || stopped) return;
  core.action(kind, value);
  updateControls(); requestPaint();
}
function openGift(i, opener = renderer?.canvas) {
  if (!core) return;
  action(5 + i);
  $('gift-title').textContent = giftNames[i];
  $('gift-message').textContent = core.card[giftFields[i]] || 'A little love, just for you.';
  const photo = giftPhoto(core.card.photos, i);
  const credit = STOCK_PHOTOS.find(stock => stock.data === photo.data);
  photoView.setPhoto(photo);
  $('gift-photo-credit').hidden = !credit;
  if (credit) { $('gift-photo-source').textContent = credit.artist + ' on Unsplash'; $('gift-photo-source').href = credit.url; }
  $('gift-photo').querySelector('canvas').setAttribute('aria-label', credit ? credit.title + '. Drag sideways or use Turn to view it.' : 'Your gift photo. Drag sideways or use Turn to view it.');
  showDialog('gift-dialog', opener);
}
function bindCanvas() {
  canvasEvents?.abort();
  canvasEvents = new AbortController();
  const canvas = renderer.canvas;
  const on = (event, fn, options = {}) => canvas.addEventListener(event, fn, { ...options, signal: canvasEvents.signal });
  let pointer = null;
  canvasEvents.signal.addEventListener('abort', () => {
    const held = pointer;
    pointer = null;
    canvas.classList.remove('dragging');
    if (held && canvas.hasPointerCapture(held.id)) canvas.releasePointerCapture(held.id);
  }, { once: true });
  function local(event) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width, height: box.height };
  }
  on('pointerdown', event => {
    if (event.button !== 0 || pointer !== null) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  on('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const box = canvas.getBoundingClientRect();
    const distance = Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY);
    if (distance > 6) pointer.moved = true;
    if (pointer.moved) {
      core.drag((event.clientX - pointer.x) / box.width, (event.clientY - pointer.y) / box.height);
      requestPaint();
    }
    pointer.x = event.clientX; pointer.y = event.clientY;
  });
  function release(event, cancelled = false) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const wasClick = !pointer.moved && !cancelled;
    pointer = null; canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (wasClick) {
      const p = local(event);
      const i = core.pick(p.x, p.y, p.width, p.height);
      if (i) openGift(i - 1);
    }
  }
  on('pointerup', event => release(event));
  on('pointercancel', event => release(event, true));
  on('lostpointercapture', event => release(event, true));
  on('keydown', event => {
    const moves = { ArrowLeft: [-0.035, 0], ArrowRight: [0.035, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] };
    if (moves[event.key]) { event.preventDefault(); core.drag(...moves[event.key]); requestPaint(); }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); action(8, 0.05); }
    else if (event.key === '-') { event.preventDefault(); action(8, -0.05); }
    else if (event.key.toLowerCase() === 'r') { event.preventDefault(); action(3); }
  });
}
function switchRenderer(simple = false) {
  if (switching) return switching;
  if (!renderer || stopped || renderer?.kind === 'simple' || (!simple && renderer?.kind === 'webgl')) return Promise.resolve();
  switching = (async () => {
    const canvas = renderer.canvas;
    canvasEvents?.abort();
    renderer.destroy();
    renderer = await createRenderer(canvas, core, { simple, webgl: true, onLost: () => switchRenderer(true) });
    bindCanvas();
    if (renderer.kind === 'simple' && !simple) report('This browser is showing the illustrated scene. Your messages are unchanged.');
    if (renderer.kind === 'simple') { $('simple-view').textContent = 'Simpler scene on'; $('simple-view').disabled = true; }
    requestPaint();
  })().finally(() => { switching = null; });
  return switching;
}
async function prepareURL(card, hosted = false) {
  const request = ++cardRequest;
  cancelCardWork();
  const operation = hosted ? new AbortController() : null;
  if (operation) { activeShare = operation; $('share-card').disabled = true; }
  try {
    if (hosted) {
      try { return { request, url: await saveCard(card, { signal: operation.signal }), hosted: true }; }
      catch (error) { if (!currentRequest({ request })) return null; if (card.photos) throw error; }
    }
    if (card.photos) {
      const url = new URL(location.href); url.hash = ''; url.search = '';
      return { request, url: url.href };
    }
    return { request, url: await shareURL(card), hosted: false };
  }
  catch (error) {
    if (currentRequest({ request })) throw error;
    return null;
  }
  finally { if (operation && activeShare === operation) { activeShare = null; $('share-card').disabled = false; } }
}
function currentRequest(pending) { return pending?.request === cardRequest && !stopped; }
function displayCard(card) {
  music.stop();
  if (card) core.setCard(card); else core.newCard();
  currentShare = '';
  $('share-url').value = '';
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  fillLetter(core.card); updateControls(); updateMusic(); requestPaint();
}
async function readCardURL() {
  const request = ++cardRequest, hash = location.hash;
  cancelCardWork();
  const reading = incomingRead = new AbortController();
  try {
    const card = new URLSearchParams(hash.replace(/^#/, '')).has('c') ? await loadCard(hash, { signal: reading.signal }) : await decodeCard(hash);
    if (!currentRequest({ request }) || hash !== location.hash) return;
    displayCard(card);
    report(card ? 'Your Christmas card is open.' : 'A fresh Christmas card is open.');
  } catch (error) {
    if (!currentRequest({ request }) || hash !== location.hash) return;
    displayCard(null);
    report(`That card link could not be read. ${error.message} You can still make a new card.`, true);
  }
  finally { if (incomingRead === reading) incomingRead = null; }
}
function makeYourOwn() {
  try {
    cardRequest++;
    cancelCardWork();
    displayCard(null);
    const url = new URL(location.href);
    url.hash = ''; url.search = '';
    history.replaceState(null, '', url);
    fillForm(); showDialog('editor-dialog', $('new-card'));
    requestPaint();
    report('Start a fresh Christmas card. Add your names and messages.');
  } catch (error) { report(error.message, true); }
}
async function start() {
  core = await openBlood({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
  listen(window, 'hashchange', readCardURL);
  await readCardURL();
  renderer = await createRenderer($('globe'), core, {
    simple: new URLSearchParams(location.search).get('view') === 'simple',
    webgl: new URLSearchParams(location.search).get('view') === 'webgl',
    onLost: () => switchRenderer(renderer?.kind === 'webgl'),
  });
  if (renderer.kind === 'simple') { $('simple-view').textContent = 'Simpler scene on'; $('simple-view').disabled = true; }
  bindCanvas(); updateControls(); updateMusic();
  if (renderer.kind === 'simple' && new URLSearchParams(location.search).get('view') !== 'simple') report('This browser is showing the illustrated scene. Your messages are unchanged.');
  $('scene-loading').hidden = true;
  document.body.dataset.ready = 'true';
  requestPaint();

  listen($('edit-card'), 'click', () => { fillForm(); showDialog('editor-dialog', $('edit-card')); });
  listen(form, 'input', () => { editorRevision++; updateCounts(); });
  listen(form.elements.music, 'change', () => { music.stop(); updateMusic(); });
  for (const box of form.querySelectorAll('[data-photo-editor]')) {
    const i = Number(box.dataset.photoEditor);
    listen(box.querySelector('input'), 'change', async event => {
      const file = event.target.files?.[0]; if (!file) return;
      const revision = ++photoRevisions[i]; editorRevision++; pendingPhotos.add(i);
      box.querySelector('[data-photo-status]').textContent = 'Making the small photo...';
      try {
        const photo = await readPhoto(file);
        if (revision !== photoRevisions[i] || !$('editor-dialog').open) return;
        draftPhotos[i] = { ...photo, shape: box.querySelector('select').value };
        editorRevision++; updatePhotoEditor(i); $('editor-error').textContent = '';
      } catch (error) {
        if (revision === photoRevisions[i]) { $('editor-error').textContent = error.message; updatePhotoEditor(i); }
      } finally { if (revision === photoRevisions[i]) pendingPhotos.delete(i); }
    });
    listen(box.querySelector('select'), 'change', event => {
      const { data, width, height } = giftPhoto(draftPhotos, i);
      draftPhotos[i] = { data, width, height, shape: event.target.value };
      editorRevision++; updatePhotoEditor(i);
    });
    listen(box.querySelector('button'), 'click', () => { photoRevisions[i]++; pendingPhotos.delete(i); draftPhotos[i] = null; editorRevision++; updatePhotoEditor(i); });
  }
  listen($('preview-music'), 'click', () => playMusic(Number(form.elements.music.value)));
  listen($('play-music'), 'click', () => playMusic(core.card.music));
  listen(form, 'submit', async event => {
    event.preventDefault();
    try {
      const card = formCard();
      const editing = editorRevision;
      const pending = await prepareURL(card);
      if (!currentRequest(pending) || !$('editor-dialog').open) return;
      if (editing !== editorRevision) {
        $('editor-error').textContent = 'Your draft changed. Preview again to save your latest words.';
        return;
      }
      music.stop(); core.setCard(card); currentShare = ''; $('share-url').value = ''; fillLetter(card); updateMusic();
      history.replaceState(null, '', pending.url);
      $('editor-dialog').close(); requestPaint();
      report(card.photos ? 'Your photo card is ready to preview. Press Share this card to save it and get a short link.' : 'Your card is ready. Share it with someone lovely.');
    } catch (error) { $('editor-error').textContent = error.message; }
  });
  for (const button of document.querySelectorAll('[data-close]')) listen(button, 'click', () => $(button.dataset.close).close());
  for (const dialog of document.querySelectorAll('dialog')) listen(dialog, 'close', () => {
    if (dialog.id === 'editor-dialog') { music.stop(); updateMusic(); for (let i = 0; i < 3; i++) photoRevisions[i]++; pendingPhotos.clear(); }
    if (dialog.id === 'gift-dialog') photoView.setPhoto(null);
    const opener = dialogOpeners.get(dialog.id);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    dialogOpeners.delete(dialog.id);
  });
  for (const button of document.querySelectorAll('[data-gift]')) listen(button, 'click', () => openGift(Number(button.dataset.gift), button));
  listen($('shake'), 'click', () => { action(1); report('A little more snow, a little more wonder.'); });
  listen($('motion'), 'click', () => action(2));
  listen($('reset-view'), 'click', () => action(3));
  listen($('simple-view'), 'click', () => switchRenderer(true));
  listen($('share-card'), 'click', async () => {
    try {
      report('Saving your card...');
      const pending = await prepareURL(core.card, true);
      if (!currentRequest(pending)) return;
      history.replaceState(null, '', pending.url);
      currentShare = pending.url;
      $('share-url').value = currentShare;
      $('share-result').textContent = pending.hosted ? 'Saved. Your short link is ready.' : 'The card service is unavailable. This longer link contains your messages and still works.';
      $('copy-link').textContent = 'Copy the link ↗';
      $('send-card').hidden = typeof navigator.share !== 'function';
      showDialog('share-dialog', $('share-card'));
      report(pending.hosted ? 'Your card is saved. Send the short link.' : 'Your card link is ready.');
    } catch (error) { report(error.message, true); }
  });
  listen($('copy-link'), 'click', async () => {
    try {
      await navigator.clipboard.writeText(currentShare);
      $('copy-link').textContent = 'Link copied ✓';
      $('share-result').textContent = 'Paste it into a message to send your card.';
    } catch {
      $('share-url').focus(); $('share-url').select();
      $('share-result').textContent = 'Copy the selected link, then paste it into your message.';
    }
  });
  listen($('send-card'), 'click', async () => {
    try { await navigator.share({ title: `A little Christmas for ${core.card.recipient}`, url: currentShare }); }
    catch (error) { if (error.name !== 'AbortError') $('share-result').textContent = 'Copy the link above to send your card.'; }
  });
  listen($('save-picture'), 'click', async () => {
    const button = $('save-picture');
    button.disabled = true;
    try {
      let blob;
      for (let attempt = 0; attempt < 3; attempt++) {
        const drawing = renderer;
        try { blob = await makePicture(drawing, core.card); break; }
        catch (error) {
          if (drawing.kind === 'simple' || attempt === 2) throw error;
          await switchRenderer(drawing.kind === 'webgl');
        }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'christmas-2026.png'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      report('Your Christmas picture is ready.');
    } catch (error) { report(error.message, true); }
    finally { button.disabled = false; }
  });
  listen(window, 'resize', requestPaint);
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { music.stop(); cancelAnimationFrame(raf); raf = 0; }
    else requestPaint();
  });
  listen(window, 'pagehide', event => {
    music.stop(); cancelAnimationFrame(raf); raf = 0;
    if (!event.persisted) {
      cardRequest++;
      cancelCardWork();
      stopped = true; events.abort(); canvasEvents?.abort(); renderer.destroy(); core.close(); music.close(); photoView.destroy();
    }
  });
  listen(window, 'pageshow', event => { if (event.persisted) requestPaint(); });
  // A read-only inspection surface for the guide and browser regression tests.
  window.christmasApp = Object.freeze({
    snapshot: () => ({ ...core.snapshot(), card: core.card, renderer: renderer.kind, errors: [...renderer.validationErrors], diagnostics: [...renderer.diagnostics], music: music.snapshot(), memoryBytes: core.memoryBytes }),
    giftPoint: i => { const box = renderer.canvas.getBoundingClientRect(); return core.giftPoint(i, box.width, box.height); },
  });
  appReady = true; updateMusic();
  if (freshRequested) { freshRequested = false; makeYourOwn(); }
}

listen($('new-card'), 'click', () => {
  if (appReady) { makeYourOwn(); return; }
  freshRequested = true; cardRequest++; cancelCardWork();
  const url = new URL(location.href); url.hash = ''; url.search = '';
  history.replaceState(null, '', url);
  report('Starting a fresh Christmas card...');
});

listen($('skip-card'), 'click', event => {
  event.preventDefault();
  $('card-letter').scrollIntoView({ block: 'start' });
  $('card-letter').focus({ preventScroll: true });
});

start().catch(error => {
  $('scene-loading').hidden = true;
  report(`${error.message} Reload the page to try again.`, true);
  renderer?.destroy(); core?.close();
  document.body.dataset.ready = 'error';
});
