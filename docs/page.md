---
title: Connect the page, editor, and presents
---

`web/index.html` gives the card its fields, buttons, and dialogs. `web/app.js` connects them to the compiled Blood program. The page also calls the drawing, sharing, picture, and music helpers.

Use the [run commands](run.md), then open **Make your own**. The examples below follow a change from the editor to the card and its share link.

## Start the card

The page gives the scene a canvas, which is an HTML drawing area:

<!-- SNIPPET: web/index.html -->
```html
          <canvas id="globe" width="1050" height="850" tabindex="0" role="img"
            aria-label="A Christmas snow globe with a tree, a cabin, and three presents. Drag to turn it. Use arrow keys to turn and plus or minus to zoom."
            aria-describedby="scene-help"></canvas>
```
<!-- END SNIPPET: web/index.html -->

`tabindex="0"` lets a keyboard user focus it. The description explains the arrow and zoom keys. The three ordinary present buttons give another way to open messages without aiming at a box.

The startup function in `web/app.js` opens Blood and reads any incoming card:

<!-- SNIPPET: web/app.js -->
```javascript
async function start() {
  core = await openBlood({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
  listen(window, 'hashchange', readCardURL);
  await readCardURL();
```
<!-- END SNIPPET: web/app.js -->


The reduced-motion preference tells Blood whether to start paused. The page registers `readCardURL` for address changes before waiting for the first card to load.

The reader checks that a result still belongs to the current address:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

The fragment is the part of the address after `#`. `loadCard` fetches a saved card when it contains `c`; `decodeCard` reads the older `card` format from the address itself. Here, a request means an attempt to read, save, or share a card. Either kind of reading can take time, so `cardRequest` gives each operation a new number. `currentRequest` accepts only the latest number while the page is active:

<!-- SNIPPET: web/app.js -->
```javascript
function currentRequest(pending) { return pending?.request === cardRequest && !stopped; }
```
<!-- END SNIPPET: web/app.js -->

`cancelCardWork` cancels the browser requests for obsolete reads and saves. Cancelling a request stops the browser waiting; it cannot delete a card the server has already saved. An `AbortController` is the browser object used to cancel a request:

<!-- SNIPPET: web/app.js -->
```javascript
function cancelCardWork() {
  incomingRead?.abort(); incomingRead = null;
  activeShare?.abort(); activeShare = null;
  $('share-card').disabled = false;
}
```
<!-- END SNIPPET: web/app.js -->

The request number still prevents an old result from changing the page after cancellation.

After waiting, `readCardURL` checks both the number and the fragment. An older result is ignored if another card has started. An empty fragment displays the defaults. A damaged fragment also displays the defaults, with an error message.


It then chooses the renderer and connects the controls:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

The `view` option is for local testing or an explicit simpler view. When drawing is ready, the code hides the loading message and asks for a frame.

The letter is filled with text:

<!-- SNIPPET: web/app.js -->
```javascript
function fillLetter(card) {
  $('recipient').textContent = card.recipient;
  $('sender').textContent = card.sender;
  $('greeting').textContent = card.greeting || 'Wishing you a peaceful Christmas.';
  document.title = `A little Christmas for ${card.recipient} · 2026`;
}
```
<!-- END SNIPPET: web/app.js -->

`textContent` treats the greeting as words, even if it contains something that looks like HTML. A recipient's message cannot become a new HTML element through this assignment.


## Start your own card

**Make your own** starts from the defaults, rather than the card received in a link. The header button is identified as `new-card` in HTML:

<!-- SNIPPET: web/index.html -->
```html
      <button type="button" class="button button-quiet" id="new-card">Make your own <span aria-hidden="true">✎</span></button>
```
<!-- END SNIPPET: web/index.html -->

After startup, the click calls `makeYourOwn` in `web/app.js`:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->


`cardRequest++` makes results from earlier work out of date. `displayCard(null)` then starts a fresh card and updates the page:

<!-- SNIPPET: web/app.js -->
```javascript
function displayCard(card) {
  music.stop();
  if (card) core.setCard(card); else core.newCard();
  currentShare = '';
  $('share-url').value = '';
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  fillLetter(core.card); updateControls(); updateMusic(); requestPaint();
}
```
<!-- END SNIPPET: web/app.js -->

`music.stop()` stops any preview or tune. `core.newCard()` restores the default names, messages, scene choices, camera, clock, and unopened presents. The [Wasm reset function](wasm.md#reset-a-card) does that work in Blood.

An incoming card takes the other branch through `core.setCard(card)`. Both branches clear cached sharing text, close old dialogs, and fill the letter and controls from Blood.


The URL keeps the website address and project path. Clearing `hash` removes the shared card, and clearing `search` removes local view options. `replaceState` changes the address without leaving the page. The cached share field was cleared by `displayCard`, so it cannot offer the previous link by mistake.

The letter, controls, and editor are filled from the fresh card. Cancelling the editor leaves that default card and base URL in place. Reloading therefore opens a new card instead of restoring the received messages.

**Make your own** is connected before startup finishes. If the app is still loading, the listener clears the received address and remembers the request:

<!-- SNIPPET: web/app.js -->
```javascript
listen($('new-card'), 'click', () => {
  if (appReady) { makeYourOwn(); return; }
  freshRequested = true; cardRequest++; cancelCardWork();
  const url = new URL(location.href); url.hash = ''; url.search = '';
  history.replaceState(null, '', url);
  report('Starting a fresh Christmas card...');
});
```
<!-- END SNIPPET: web/app.js -->

Once startup finishes, it opens the queued fresh-card editor:

<!-- SNIPPET: web/app.js -->
```javascript
  appReady = true; updateMusic();
  if (freshRequested) { freshRequested = false; makeYourOwn(); }
```
<!-- END SNIPPET: web/app.js -->

**Edit this card** in the footer keeps the current values and URL while opening the editor:

<!-- SNIPPET: web/app.js -->
```javascript
listen($('edit-card'), 'click', () => { fillForm(); showDialog('editor-dialog', $('edit-card')); });
```
<!-- END SNIPPET: web/app.js -->

Try opening a received card, then choose **Make your own**. Its names and messages should return to the defaults, and the address should lose its card fragment (`#c=...` or `#card=...`). The original link in your message still opens the original card.

## Read and save the editor

The editor's fields have names matching the Blood card fields. `fillForm` copies the current values into them. After **Make your own**, those are defaults. After **Edit this card**, they are the open card's values.

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

Each call also advances `editorRevision`. That number changes whenever the form is filled or the visitor types:

<!-- SNIPPET: web/app.js -->
```javascript
  listen(form, 'input', () => { editorRevision++; updateCounts(); });
```
<!-- END SNIPPET: web/app.js -->

Saving checks the number so an older result cannot replace a newer draft.

The snow slider uses 0 to 100, so multiplying by 100 makes its value easier to read. Theme and music choices are stored as numbers but shown as field values, which are strings.

Saving takes the reverse path:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`normalize('NFC')` puts equivalent Unicode spellings into a common form. For example, an accented letter may have more than one valid underlying spelling. The form checks code-point counts through `updateCounts`. A code point is one numbered value used to represent Unicode text. The [URL checks](sharing.md#validate-the-card) repeat those limits before Blood accepts the card.

A listener is a function that responds to an event, such as a click or form submission. The submit listener prepares a link before writing the checked values to Blood:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`preventDefault` stops a normal HTML form submission from leaving the page. `prepareURL` builds a candidate link. The checks require the same current request, the same open editor, and unchanged form input.

Only then do Blood, the letter, music controls, and address change. Closing or reopening the editor before the result arrives prevents that old save.

Typing while the link is being prepared keeps the latest words in the editor and asks for another preview. The previous card and address stay unchanged. An invalid entry also leaves the editor open with an error.

Try changing the greeting and snow amount, then choose **Preview my card**. Read the new greeting and look for the changed snowfall.

## Schedule frames when needed

The page asks the browser to draw at its next suitable moment:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`requestAnimationFrame` runs `paint` before a browser repaint. `raf` holds the pending request so repeated events do not queue duplicate drawings. The 30-millisecond check limits the drawing rate.

When the scene is paused, it draws once after an input instead of continuing to request frames. A hidden page stops requesting them. Blood still controls the scene clock. The page supplies the current time in seconds.

If drawing fails, the page requests the next drawing method:

<!-- SNIPPET: web/app.js -->
```javascript
  } catch (error) {
    if (renderer.kind !== 'simple') switchRenderer(renderer.kind === 'webgl');
    else report('The scene stopped drawing. Reload the page to try again.', true);
  }
```
<!-- END SNIPPET: web/app.js -->

The switch keeps the same Blood scene while changing how pixels are drawn. The [renderer chapter](renderer.md) explains that sequence.

## Route input and open the presents

Dragging is measured against the canvas width and height:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

Moving more than six pixels counts as a drag. The call to `core.drag` reaches the Blood camera function. Dividing by the canvas size makes the movement similar on a large screen and a small phone.

Releasing a pointer without dragging asks Blood which present was clicked:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`core.pick` returns 1, 2, or 3 for a present, or zero for a miss. Subtracting one gives the array positions used by the page.

The same message function serves both the canvas and HTML buttons:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`action(5 + i)` turns on the present's opened flag in Blood. `giftFields` maps the present number to `memory`, `thanks`, or `wish`. The message is written as text, then the dialog opens.

The dialog already exists in the HTML:

<!-- SNIPPET: web/index.html -->
```html
  <dialog id="gift-dialog" class="gift-dialog" aria-labelledby="gift-title">
    <button type="button" class="close-button" data-close="gift-dialog" aria-label="Close the present">×</button>
    <div class="gift-decoration" aria-hidden="true">✧</div><p class="eyebrow">A LITTLE SOMETHING, JUST FOR YOU</p>
    <h2 id="gift-title">A memory</h2><p id="gift-message"></p>
    <section id="gift-photo" class="gift-photo" hidden aria-label="Photo inside this present">
      <canvas width="384" height="320" role="img" aria-label="The gift photo in a shape you can turn. Drag sideways, or use the Turn slider."></canvas>
      <p id="gift-photo-credit" class="photo-credit" hidden>Stock photo by <a id="gift-photo-source" target="_blank" rel="noopener noreferrer"></a></p>
      <div class="photo-view-controls"><label>Shape<select aria-label="View photo shape"><option value="relief">Raised postcard</option><option value="bubble">Photo bubble</option><option value="swirl">Pixel swirl</option></select></label><label>Turn<input type="range" min="-180" max="180" value="-14" aria-label="Turn the gift photo"></label></div>
    </section>
    <button type="button" class="button button-paper" data-close="gift-dialog">Back to the globe</button>
  </dialog>
```
<!-- END SNIPPET: web/index.html -->

`aria-labelledby` connects the dialog to its heading for assistive software. `showModal` opens the native browser dialog. When it closes, this listener restores keyboard focus to the control that opened it:

<!-- SNIPPET: web/app.js -->
```javascript
  for (const dialog of document.querySelectorAll('dialog')) listen(dialog, 'close', () => {
    if (dialog.id === 'editor-dialog') { music.stop(); updateMusic(); for (let i = 0; i < 3; i++) photoRevisions[i]++; pendingPhotos.clear(); }
    if (dialog.id === 'gift-dialog') photoView.setPhoto(null);
    const opener = dialogOpeners.get(dialog.id);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    dialogOpeners.delete(dialog.id);
  });
```
<!-- END SNIPPET: web/app.js -->

Arrow keys turn the globe, plus and minus change zoom, and R resets the view:

<!-- SNIPPET: web/app.js -->
```javascript
  on('keydown', event => {
    const moves = { ArrowLeft: [-0.035, 0], ArrowRight: [0.035, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] };
    if (moves[event.key]) { event.preventDefault(); core.drag(...moves[event.key]); requestPaint(); }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); action(8, 0.05); }
    else if (event.key === '-') { event.preventDefault(); action(8, -0.05); }
    else if (event.key.toLowerCase() === 'r') { event.preventDefault(); action(3); }
  });
```
<!-- END SNIPPET: web/app.js -->

Before replacing a canvas, the page removes its old listeners and releases any held pointer:

<!-- SNIPPET: web/app.js -->
```javascript
  canvasEvents.signal.addEventListener('abort', () => {
    const held = pointer;
    pointer = null;
    canvas.classList.remove('dragging');
    if (held && canvas.hasPointerCapture(held.id)) canvas.releasePointerCapture(held.id);
  }, { once: true });
```
<!-- END SNIPPET: web/app.js -->

Pointer capture keeps a drag attached to the canvas even when the finger or mouse moves beyond its edge. Releasing it before a graphics switch keeps the replacement canvas from retaining a stuck drag.

These style rules normally let the page scroll vertically and temporarily hold a drag:

<!-- SNIPPET: web/style.css -->
```css
#globe { display: block; width: 100%; height: 100%; touch-action: pan-y; cursor: grab; mix-blend-mode: lighten; }
#globe.dragging { cursor: grabbing; touch-action: none; }
#globe:focus-visible { outline-offset: -9px; border-radius: 40%; }
```
<!-- END SNIPPET: web/style.css -->

`pan-y` permits vertical touch scrolling. When dragging finishes or is cancelled, the `dragging` class is removed.

## Share and save

Preparing a share link can take time. `prepareURL` returns the link with its request number, and the caller checks whether it is still current:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`currentRequest` compares the number with `cardRequest` and checks that the page is still active. An outdated error returns `null` instead of showing feedback for an old card. `prepareURL` disables Share during the active save. Its `finally` block enables the button only if `activeShare === operation`. An older request cannot unlock a newer save.

**Share this card** calls `prepareURL` with its `hosted` option. It sends the complete card to the saving service and gets a short link. If saving fails, a card with no entries in its `photos` list can use the older URL format. Otherwise, the app keeps the draft and shows the service error.

Preview does not use `hosted`. A card with `photos` entries stays in the page, and its address has no saved-card fragment. Reloading before sharing loses that draft. If the card has no `photos` entries, preview can write the older link directly. The stock pictures still appear because they come with the app.

The share listener checks the result before changing the address or opening its dialog:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

`history.replaceState` changes only the address shown in the browser. Saving makes a server request. Replacing the address makes no extra request and does not change an earlier saved card. The [sharing chapter](sharing.md) explains both formats and their privacy limits.

**Share this card** opens a dialog only for the current card. Copy uses the browser clipboard:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

If clipboard access fails, the field is selected so the visitor can copy it manually. **Send card** uses the browser's share sheet when available.

**Save a picture** can retry through the drawing methods:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

There are at most three attempts, using WebGPU, WebGL 2, and the illustration in that order. A failed WebGPU capture tries to keep the 3D scene through WebGL 2. The same `core.card` supplies every attempt.

The rest of the listener downloads the blob, releases its temporary URL, and makes the button usable again. A blob is a browser object holding file bytes. The [picture chapter](pictures.md) explains how those bytes become a PNG.


## Choose and play music

Each card carries at most one tune. A new card attaches Jingle Bells, but the player waits for the visitor to press **Play music**. Opening a link does not copy the sender's playing state.

### Keep one playback button on the card

The small control sits inside the paper letter, immediately after the greeting:

<!-- SNIPPET: web/index.html -->
```html
          <p class="greeting" id="greeting">May your Christmas be full of small joys, warm company, and a little wonder.</p>
          <div class="music-controls" id="music-controls" hidden>
            <button type="button" class="tool-button" id="play-music" aria-pressed="false" disabled>Play music</button>
          </div>
```
<!-- END SNIPPET: web/index.html -->

The music selector and download link belong to the editor:

<!-- SNIPPET: web/index.html -->
```html
          <label>Christmas music<select name="music" id="music-choice">
            <option value="0">No music</option>
            <option value="1">Jingle Bells · short music box</option>
            <option value="2">Silent Night · short music box</option>
          </select></label>
          <button type="button" class="button button-paper" id="preview-music" disabled>Preview music</button>
          <a id="midi-download" class="midi-download" download hidden>Download MIDI</a>
          <p class="music-hint">The recipient taps Play to hear your tune. Music never starts by itself.</p>
```
<!-- END SNIPPET: web/index.html -->

The sender can keep Jingle Bells, choose Silent Night, or choose **No music**. The editor's preview plays the draft choice. **Preview my card** applies it to the card; sharing keeps that choice in the new link.

### `updateMusic` separates the attached song from the draft

`core.card.music` identifies the attached song. The music player's snapshot reports what is actually playing:

<!-- SNIPPET: web/app.js -->
```javascript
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
```
<!-- END SNIPPET: web/app.js -->

The card's playback button shows **Play music** or **Stop music**. Its `aria-label` includes the tune's title for assistive software. `aria-pressed` reports whether that attached song is playing. With no attached tune, the small playback control is hidden.

The editor reads `form.elements.music.value` instead. Its preview button and MIDI download follow the draft selection. Choosing **No music** disables Preview and hides the download. The card's playback button stays disabled until startup is ready. Loading a tune also disables playback buttons while the player waits for the file.

### Start playback only after a click

The selector only stops the previous preview and updates the controls:

<!-- SNIPPET: web/app.js -->
```javascript
  listen(form.elements.music, 'change', () => { music.stop(); updateMusic(); });
```
<!-- END SNIPPET: web/app.js -->

The two playback buttons pass their own choices to the same helper:

<!-- SNIPPET: web/app.js -->
```javascript
  listen($('preview-music'), 'click', () => playMusic(Number(form.elements.music.value)));
  listen($('play-music'), 'click', () => playMusic(core.card.music));
```
<!-- END SNIPPET: web/app.js -->

If the requested tune is already playing, `playMusic` stops it. Otherwise it asks the player to start that tune:

<!-- SNIPPET: web/app.js -->
```javascript
async function playMusic(choice) {
  try {
    if (music.snapshot().playing === choice) music.stop();
    else await music.play(choice);
  } catch (error) { report(error.message, true); }
}
```
<!-- END SNIPPET: web/app.js -->

Starting a fresh card, saving, changing a tune, or closing the editor stops playback. None of those actions starts the newly selected song. The [music chapter](music.md#start-only-after-a-request) shows how the player also ignores errors from cancelled older requests.

The [music chapter](music.md) identifies the old printed scores and explains the unchanged MIDI files and browser sound.

## Keep the layout readable

`web/style.css` places the globe and letter beside one another on a wide screen:

<!-- SNIPPET: web/style.css -->
```css
.card-layout { max-width: 1280px; margin: 28px auto 0; padding: 0 44px; display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(320px, .9fr); align-items: center; gap: 25px; }
.world { align-self: start; min-width: 0; }
.scene-wrap { position: relative; overflow: hidden; height: clamp(420px, 44vw, 610px); border-radius: 45%; isolation: isolate; }
```
<!-- END SNIPPET: web/style.css -->

`grid-template-columns` gives the scene more room than the letter. `minmax(0, ...)` lets the scene column shrink rather than force the whole page wider.

A smaller screen stacks those parts. This rule is inside the stylesheet's `max-width: 740px` section:

<!-- SNIPPET: web/style.css -->
```css
  .card-layout { display: flex; flex-direction: column; padding: 0 24px; margin-top: 10px; gap: 0; }.world { width: 100%; }.scene-wrap { height: min(112vw, 540px); margin: 0 -12px; }.scene-caption { bottom: 4px; font-size: 9px; }.scene-toolbar { margin-top: 4px; gap: 8px; }.tool-button { font-size: 10px; }
```
<!-- END SNIPPET: web/style.css -->

The letter preserves deliberate line breaks and wraps a long word when necessary:

<!-- SNIPPET: web/style.css -->
```css
.letter-for { font: italic 22px var(--serif); margin: 0 0 17px; overflow-wrap: anywhere; }
.greeting { font: 25px/1.42 var(--serif); margin: 0 0 27px; letter-spacing: -.25px; white-space: pre-wrap; overflow-wrap: anywhere; }
```
<!-- END SNIPPET: web/style.css -->

The gift icons are small CSS drawings. Their lid and ribbon come from extra shapes called pseudo-elements:

<!-- SNIPPET: web/icons.css -->
```css
.parcel { display: block; position: relative; width: 33px; height: 28px; margin-top: 5px; border-radius: 1px; box-shadow: inset -7px 0 #0002, 2px 4px 8px #0002; }
.parcel::before { content: ''; position: absolute; width: 37px; height: 7px; top: -3px; left: -2px; background: inherit; box-shadow: inset -7px 0 #0002; border-radius: 1px; }
.parcel::after { content: ''; position: absolute; left: 14px; top: -3px; height: 31px; width: 5px; background: #ddc184; }
```
<!-- END SNIPPET: web/icons.css -->

Those shapes are decorative. The HTML button still gives the name and action.

`web/favicon.svg` supplies the small snow globe icon shown in the browser tab:

<!-- SNIPPET: web/favicon.svg -->
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#12232f"/><circle cx="32" cy="27" r="20" fill="none" stroke="#ddc18b" stroke-width="2"/><path d="m32 12 3 8 9 1-7 5 2 9-7-5-7 5 2-9-7-5 9-1z" fill="#ddc18b"/><path d="M17 49h30v7H17z" fill="#ddc18b"/></svg>
```
<!-- END SNIPPET: web/favicon.svg -->

The SVG draws a dark rounded square, the globe's circular outline, its star, and its base. The complete icon and CSS files are below.

The stylesheet removes its decorative animation for reduced-motion users:

<!-- SNIPPET: web/style.css -->
```css
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
```
<!-- END SNIPPET: web/style.css -->

Blood separately starts the scene paused for that preference. **Shake the snow** remains an explicit request to resume it.


## Skip to the greeting without changing the card

The **Skip to the Christmas card** control lets keyboard users move past the scene to the letter. Its HTML is a native button with no URL target:

<!-- SNIPPET: web/index.html -->
```html
  <button type="button" class="skip-link" id="skip-card">Skip to the Christmas card</button>
```
<!-- END SNIPPET: web/index.html -->

Activating it before JavaScript loads leaves the card address untouched. Once `app.js` is ready, the handler scrolls and focuses the letter. It is registered before Wasm starts loading:

<!-- SNIPPET: web/app.js -->
```javascript
  listen($('skip-card'), 'click', event => {
    event.preventDefault();
    $('card-letter').scrollIntoView({ block: 'start' });
    $('card-letter').focus({ preventScroll: true });
  });
```
<!-- END SNIPPET: web/app.js -->

The button has no fragment target to replace the card link. `scrollIntoView` moves the letter into view, and `focus` moves keyboard focus without scrolling a second time. The card stays in the address for a reload or share.

The letter can receive focus from code because its HTML has `tabindex="-1"`:

<!-- SNIPPET: web/index.html -->
```html
        <article class="letter" id="card-letter" tabindex="-1" aria-label="Your Christmas greeting">
```
<!-- END SNIPPET: web/index.html -->

That value keeps the article out of the normal Tab sequence. Try using the skip button on a received card, then reload. The same card should remain open.

## Inspect the running scene

Open the browser's developer console on the card page and run:

```javascript
christmasApp.snapshot()
```

The result includes the card, camera, clock, current renderer, graphics errors, startup diagnostics, and music state. The inspection functions are defined here:

<!-- SNIPPET: web/app.js -->
```javascript
  // A read-only inspection surface for the guide and browser regression tests.
  window.christmasApp = Object.freeze({
    snapshot: () => ({ ...core.snapshot(), card: core.card, renderer: renderer.kind, errors: [...renderer.validationErrors], diagnostics: [...renderer.diagnostics], music: music.snapshot(), memoryBytes: core.memoryBytes }),
    giftPoint: i => { const box = renderer.canvas.getBoundingClientRect(); return core.giftPoint(i, box.width, box.height); },
  });
```
<!-- END SNIPPET: web/app.js -->

`Object.freeze` prevents replacing the inspection functions. They return copies for reading. They do not expose an editor for the live model.

When the page is hidden, playback and animation requests stop:

<!-- SNIPPET: web/app.js -->
```javascript
  listen(window, 'resize', requestPaint);
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { music.stop(); cancelAnimationFrame(raf); raf = 0; }
    else requestPaint();
  });
```
<!-- END SNIPPET: web/app.js -->

When it leaves permanently, it makes pending request numbers out of date and releases listeners, drawing resources, Blood memory, and audio:

<!-- SNIPPET: web/app.js -->
```javascript
listen(window, 'pagehide', event => {
  music.stop(); cancelAnimationFrame(raf); raf = 0;
  if (!event.persisted) {
    cardRequest++;
    cancelCardWork();
    stopped = true; events.abort(); canvasEvents?.abort(); renderer.destroy(); core.close(); music.close(); photoView.destroy();
  }
});
listen(window, 'pageshow', event => { if (event.persisted) requestPaint(); });
```
<!-- END SNIPPET: web/app.js -->

A page saved for the Back button keeps its scene. Returning to it requests a fresh drawing. Try leaving while music plays. Returning does not restart the tune by itself.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### web/app.js

[Download web/app.js](source/web/app.js.txt).

<!-- SOURCE: web/app.js -->
```javascript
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
```
<!-- END SOURCE: web/app.js -->

### web/index.html

[Download web/index.html](source/web/index.html.txt).

<!-- SOURCE: web/index.html -->
```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#12232f">
  <meta name="referrer" content="no-referrer">
  <meta name="description" content="A tiny winter world, a few words from the heart, and three little gifts. Make a Christmas snow globe card and send it with a link.">
  <meta property="og:title" content="A little Christmas, just for you">
  <meta property="og:description" content="Turn the globe. Shake the snow. Open a little gift.">
  <meta property="og:image" content="https://rahuldave.com/christmas2026/preview.png">
  <title>A little Christmas · 2026</title>
  <link rel="icon" type="image/svg+xml" href="favicon.svg">
  <link rel="stylesheet" href="style.css?v=1.2.4">
  <script type="module" src="app.js?v=1.2.4"></script>
</head>
<body>
  <button type="button" class="skip-link" id="skip-card">Skip to the Christmas card</button>
  <header class="site-header">
    <a class="brand" href="./" aria-label="A little Christmas home">
      <svg viewBox="0 0 32 36" aria-hidden="true"><circle cx="16" cy="14" r="12"/><path d="m16 5 2 5 5 .5-4 3 1 5-4-2.7-4 2.7 1-5-4-3 5-.5zM7 28h18v4H7z"/></svg>
      <span>a little christmas<span class="brand-year">A CARD FOR 2026</span></span>
    </a>
    <nav aria-label="Main navigation">
      <a class="code-link" href="learn/">How it is made <span aria-hidden="true">↗</span></a>
      <button type="button" class="button button-quiet" id="new-card">Make your own <span aria-hidden="true">✎</span></button>
      <button type="button" class="button button-gold" id="share-card">Share this card <span aria-hidden="true">↗</span></button>
    </nav>
  </header>

  <main>
    <div class="intro"><span class="tiny-star" aria-hidden="true">✧</span><p>A SMALL WORLD. A WARM WISH.</p><span class="tiny-star" aria-hidden="true">✧</span></div>
    <h1>A little Christmas,<br><em>just for you.</em></h1>
    <p class="intro-copy">Some things are better when we share them.</p>

    <section class="card-layout" aria-label="Your Christmas snow globe and greeting">
      <div class="world">
        <div class="scene-wrap">
          <canvas id="globe" width="1050" height="850" tabindex="0" role="img"
            aria-label="A Christmas snow globe with a tree, a cabin, and three presents. Drag to turn it. Use arrow keys to turn and plus or minus to zoom."
            aria-describedby="scene-help"></canvas>
          <div class="scene-loading" id="scene-loading"><span aria-hidden="true">✧</span><p>Making a little magic...</p></div>
          <p class="scene-caption" id="scene-help"><span aria-hidden="true">↔</span> Drag to turn. Take a look around.</p>
        </div>
        <div class="scene-toolbar" role="group" aria-label="Snow globe controls">
          <button type="button" id="shake" class="tool-button"><span aria-hidden="true">✧</span> Shake the snow</button>
          <span class="tool-divider" aria-hidden="true"></span>
          <button type="button" id="motion" class="tool-button" aria-pressed="false"><span aria-hidden="true">Ⅱ</span><span data-motion-label>Pause snow</span></button>
          <button type="button" id="reset-view" class="tool-button tool-icon" aria-label="Reset the view" title="Reset the view">↺</button>
        </div>
      </div>

      <div class="letter-column">
        <article class="letter" id="card-letter" tabindex="-1" aria-label="Your Christmas greeting">
          <div class="letter-top"><span>DELIVERED WITH LOVE</span><span aria-hidden="true">✦</span></div>
          <p class="letter-for">For <span id="recipient">you</span>,</p>
          <p class="greeting" id="greeting">May your Christmas be full of small joys, warm company, and a little wonder.</p>
          <div class="music-controls" id="music-controls" hidden>
            <button type="button" class="tool-button" id="play-music" aria-pressed="false" disabled>Play music</button>
          </div>
          <div class="letter-signature"><span class="signature-rule" aria-hidden="true"></span><p>With love,<br><span id="sender">A friend</span></p></div>
          <div class="letter-bottom"><span>DECEMBER 2026</span><svg viewBox="0 0 48 38" aria-hidden="true"><path d="M24 30C17 25 7 19 7 12a8 8 0 0 1 17-1 8 8 0 0 1 17 1c0 7-10 13-17 18Z"/><path d="m4 31 40-24m-5-2 5 2-2 5"/></svg></div>
        </article>
        <div class="little-gifts">
          <p class="gifts-heading">A FEW LITTLE THINGS FOR YOU</p>
          <div class="gift-buttons" role="group" aria-label="Three personal gifts">
            <button type="button" class="gift-button" data-gift="0" aria-label="Open a memory"><span class="parcel parcel-red" aria-hidden="true"><i></i></span><span>A memory</span><small>OPEN ME</small></button>
            <button type="button" class="gift-button" data-gift="1" aria-label="Open a thank-you"><span class="parcel parcel-gold" aria-hidden="true"><i></i></span><span>A thank-you</span><small>OPEN ME</small></button>
            <button type="button" class="gift-button" data-gift="2" aria-label="Open a wish"><span class="parcel parcel-green" aria-hidden="true"><i></i></span><span>A wish</span><small>OPEN ME</small></button>
          </div>
        </div>
      </div>
    </section>

    <div class="below-card"><span class="fine-line" aria-hidden="true"></span><p>A little light. A little snow. A little reminder that you are loved.</p><span class="fine-line" aria-hidden="true"></span></div>
    <p class="status" id="status" role="status" aria-live="polite"></p>
    <noscript><p class="notice">Turn on JavaScript to open the presents and make a card.</p></noscript>
  </main>

  <footer class="site-footer">
    <span>MADE TO BE SHARED, CHRISTMAS 2026</span>
    <div><button type="button" id="edit-card">Edit this card <span aria-hidden="true">✎</span></button><button type="button" id="save-picture">Save a picture <span aria-hidden="true">↓</span></button><button type="button" id="simple-view">Simpler scene</button><a href="https://github.com/rahuldave/christmas2026">Source code <span aria-hidden="true">↗</span></a></div>
  </footer>

  <dialog id="editor-dialog" aria-labelledby="editor-title" class="editor-dialog">
    <form id="editor-form">
      <div class="dialog-heading"><div><p class="eyebrow">A FEW WORDS GO A LONG WAY</p><h2 id="editor-title">Make someone's Christmas.</h2></div><button type="button" class="close-button" data-close="editor-dialog" aria-label="Close the card editor">×</button></div>
      <p class="dialog-intro">Write a greeting, tuck a few words into the presents, and send your little world.</p>
      <div class="editor-grid">
        <div class="editor-words">
          <div class="name-fields"><label>To<input name="recipient" autocomplete="off" maxlength="128" required placeholder="Their name"></label><label>From<input name="sender" autocomplete="name" maxlength="128" required placeholder="Your name"></label></div>
          <label>Your Christmas greeting<textarea name="greeting" rows="3" maxlength="560" aria-describedby="greeting-count"></textarea><small id="greeting-count" class="count" data-count="greeting">0 / 280</small></label>
          <fieldset class="message-fields"><legend>Inside the presents</legend>
            <label><span class="field-title"><span class="field-dot red-dot"></span>A memory</span><textarea name="memory" rows="2" maxlength="480" placeholder="A moment from this year..." aria-label="A memory" aria-describedby="memory-count"></textarea><small id="memory-count" class="count" data-count="memory">0 / 240</small></label>
            <div class="photo-editor" data-photo-editor="0">
              <label>Photo for the memory<input type="file" accept="image/*" aria-label="Photo for the memory"></label>
              <canvas width="128" height="128" hidden role="img" aria-label="The resized memory photo"></canvas>
              <div class="photo-editor-actions"><label>Photo shape<select disabled aria-label="Memory photo shape"><option value="relief">Raised postcard</option><option value="bubble">Photo bubble</option><option value="swirl">Pixel swirl</option></select></label><button type="button" class="button button-paper" disabled>Use stock photo</button></div>
              <small data-photo-status aria-live="polite">Optional. Your original stays on your device.</small>
            </div>
            <label><span class="field-title"><span class="field-dot gold-dot"></span>A thank-you</span><textarea name="thanks" rows="2" maxlength="480" placeholder="Something you are grateful for..." aria-label="A thank-you" aria-describedby="thanks-count"></textarea><small id="thanks-count" class="count" data-count="thanks">0 / 240</small></label>
            <div class="photo-editor" data-photo-editor="1">
              <label>Photo for the thank-you<input type="file" accept="image/*" aria-label="Photo for the thank-you"></label>
              <canvas width="128" height="128" hidden role="img" aria-label="The resized thank-you photo"></canvas>
              <div class="photo-editor-actions"><label>Photo shape<select disabled aria-label="Thank-you photo shape"><option value="relief">Raised postcard</option><option value="bubble">Photo bubble</option><option value="swirl">Pixel swirl</option></select></label><button type="button" class="button button-paper" disabled>Use stock photo</button></div>
              <small data-photo-status aria-live="polite">Optional. Your original stays on your device.</small>
            </div>
            <label><span class="field-title"><span class="field-dot green-dot"></span>A wish</span><textarea name="wish" rows="2" maxlength="480" placeholder="A hope for their next year..." aria-label="A wish" aria-describedby="wish-count"></textarea><small id="wish-count" class="count" data-count="wish">0 / 240</small></label>
            <div class="photo-editor" data-photo-editor="2">
              <label>Photo for the wish<input type="file" accept="image/*" aria-label="Photo for the wish"></label>
              <canvas width="128" height="128" hidden role="img" aria-label="The resized wish photo"></canvas>
              <div class="photo-editor-actions"><label>Photo shape<select disabled aria-label="Wish photo shape"><option value="relief">Raised postcard</option><option value="bubble">Photo bubble</option><option value="swirl">Pixel swirl</option></select></label><button type="button" class="button button-paper" disabled>Use stock photo</button></div>
              <small data-photo-status aria-live="polite">Optional. Your original stays on your device.</small>
            </div>
            <p class="photo-note">Photos keep their proportions, with up to 512 pixels on the long edge and 256 gray shades. Check the preview above. They upload only when you press Share this card. Share before closing the page to keep them.</p>
          </fieldset>
        </div>
        <aside class="editor-settings">
          <label>Christmas music<select name="music" id="music-choice">
            <option value="0">No music</option>
            <option value="1">Jingle Bells · short music box</option>
            <option value="2">Silent Night · short music box</option>
          </select></label>
          <button type="button" class="button button-paper" id="preview-music" disabled>Preview music</button>
          <a id="midi-download" class="midi-download" download hidden>Download MIDI</a>
          <p class="music-hint">The recipient taps Play to hear your tune. Music never starts by itself.</p>

          <fieldset class="theme-fields"><legend>Set the mood</legend>
            <label class="theme-option"><input type="radio" name="palette" value="0"><span class="theme-swatch evergreen-swatch"></span><span>Evergreen<small>Green, gold, and candlelight</small></span></label>
            <label class="theme-option"><input type="radio" name="palette" value="1"><span class="theme-swatch cranberry-swatch"></span><span>Cranberry<small>Red ribbons and warm wishes</small></span></label>
            <label class="theme-option"><input type="radio" name="palette" value="2"><span class="theme-swatch blue-swatch"></span><span>Winter blue<small>A quiet, frosty evening</small></span></label>
          </fieldset>
          <label class="snow-setting">A little snow, or a lot?<input type="range" name="snow" min="0" max="100" step="1"><span class="range-labels"><small>A LITTLE</small><small>A FLURRY</small></span></label>
          <label class="check-label"><input name="lights" type="checkbox"><span>Keep the lights on</span></label>
          <p class="sharing-note">Share saves a copy of your card and small photos, then gives you a short link. Anyone with the link can open it. No account is needed.</p>
        </aside>
      </div>
      <p id="editor-error" class="form-error" role="alert"></p>
      <div class="dialog-actions"><button type="button" class="button button-paper" data-close="editor-dialog">Cancel</button><button type="submit" class="button button-dark">Preview my card <span aria-hidden="true">↗</span></button></div>
    </form>
  </dialog>

  <dialog id="gift-dialog" class="gift-dialog" aria-labelledby="gift-title">
    <button type="button" class="close-button" data-close="gift-dialog" aria-label="Close the present">×</button>
    <div class="gift-decoration" aria-hidden="true">✧</div><p class="eyebrow">A LITTLE SOMETHING, JUST FOR YOU</p>
    <h2 id="gift-title">A memory</h2><p id="gift-message"></p>
    <section id="gift-photo" class="gift-photo" hidden aria-label="Photo inside this present">
      <canvas width="384" height="320" role="img" aria-label="The gift photo in a shape you can turn. Drag sideways, or use the Turn slider."></canvas>
      <p id="gift-photo-credit" class="photo-credit" hidden>Stock photo by <a id="gift-photo-source" target="_blank" rel="noopener noreferrer"></a></p>
      <div class="photo-view-controls"><label>Shape<select aria-label="View photo shape"><option value="relief">Raised postcard</option><option value="bubble">Photo bubble</option><option value="swirl">Pixel swirl</option></select></label><label>Turn<input type="range" min="-180" max="180" value="-14" aria-label="Turn the gift photo"></label></div>
    </section>
    <button type="button" class="button button-paper" data-close="gift-dialog">Back to the globe</button>
  </dialog>

  <dialog id="share-dialog" class="share-dialog" aria-labelledby="share-title">
    <button type="button" class="close-button" data-close="share-dialog" aria-label="Close sharing">×</button>
    <p class="eyebrow">GOOD THINGS ARE MEANT TO TRAVEL</p><h2 id="share-title">Send a little Christmas.</h2>
    <p>This link opens their greeting, presents, photos, and winter scene.</p>
    <label class="share-label" for="share-url">Your card link</label><input id="share-url" readonly spellcheck="false">
    <div class="share-actions"><button type="button" class="button button-dark" id="copy-link">Copy the link <span aria-hidden="true">↗</span></button><button type="button" class="button button-paper" id="send-card" hidden>Send card</button></div>
    <p class="share-result" id="share-result" role="status" aria-live="polite"></p>
    <p class="share-footnote">Anyone with this link can read your messages. Changes you make later do not change a link you have already sent.</p>
  </dialog>
</body>
</html>
```
<!-- END SOURCE: web/index.html -->

### web/style.css

[Download web/style.css](source/web/style.css.txt).

<!-- SOURCE: web/style.css -->
```css
@import url('./icons.css');

:root { color-scheme: dark; --night: #12232f; --ink: #e7e4db; --muted: #9caeb7; --gold: #d6b879; --paper: #f1ebdc; --paper-ink: #384139; --serif: 'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', Georgia, serif; --sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
* { box-sizing: border-box; }
html { background: var(--night); }
body { margin: 0; background: radial-gradient(ellipse at 28% 42%, #23354166, transparent 48%), var(--night); color: var(--ink); font-family: var(--sans); -webkit-font-smoothing: antialiased; }
button, input, textarea { font: inherit; }
button, a, input, textarea { -webkit-tap-highlight-color: transparent; }
button, a { touch-action: manipulation; }
button { cursor: pointer; }
button:disabled { cursor: default; opacity: .55; }
a { color: inherit; }
button { color: inherit; }
button, input, textarea { border-radius: 0; }
button:focus-visible, a:focus-visible, canvas:focus-visible { outline: 2px solid var(--gold); outline-offset: 5px; }
input:focus-visible, textarea:focus-visible { outline: 2px solid #8c6a37; outline-offset: 2px; }
[hidden] { display: none !important; }
.skip-link { position: fixed; top: -80px; left: 20px; z-index: 50; background: var(--paper); color: #172c36; padding: 14px 20px; }
.skip-link:focus-visible { top: 15px; }
.site-header { max-width: 1432px; margin: auto; min-height: 108px; padding: 24px 46px; display: flex; align-items: center; justify-content: space-between; gap: 25px; }
.brand { display: flex; align-items: center; gap: 13px; text-decoration: none; font: 24px var(--serif); white-space: nowrap; }
.brand svg { width: 31px; height: 37px; fill: none; stroke: var(--gold); stroke-width: 1.2; }
.brand-year { display: block; font: 8px var(--sans); letter-spacing: 2.4px; margin-top: 5px; color: var(--muted); }
nav { display: flex; align-items: center; gap: 23px; }
.code-link { font-size: 11px; color: #b6c1c6; text-decoration: none; }
.code-link span { margin-left: 6px; color: var(--gold); }
.button { min-height: 43px; padding: 11px 18px; border: 1px solid transparent; font-size: 11px; font-weight: 550; letter-spacing: .15px; display: inline-flex; align-items: center; justify-content: center; gap: 17px; transition: background .18s, transform .18s; text-decoration: none; }
.button:hover { transform: translateY(-1px); }
.button-gold { background: #ddc18b; color: #28342f; border-color: #ddc18b; }
.button-gold:hover { background: #f0d5a2; }
.button-quiet { background: transparent; border-color: #52616b; color: #e2e4df; }
.button-quiet:hover { background: #ffffff08; }
.button-paper { color: #445044; background: transparent; border-color: #c2b9a5; }
.button-paper:hover { background: #e3dbc9; }
.button-dark { background: #243c38; color: #fcf7e9; border-color: #243c38; }
.button-dark:hover { background: #35544c; }
.intro { display: flex; justify-content: center; align-items: center; gap: 19px; padding-top: 36px; }
.intro p { margin: 0; font-size: 9px; letter-spacing: 2.6px; color: #b8c2c2; }
.tiny-star { color: var(--gold); font-size: 18px; }
h1 { text-align: center; font: normal clamp(46px, 5.1vw, 73px)/1.07 var(--serif); letter-spacing: -2px; margin: 22px 20px 16px; }
h1 em { font-weight: 400; color: #d9be88; }
.intro-copy { text-align: center; font: 13px var(--sans); color: #a7b6be; margin: 0; }
.card-layout { max-width: 1280px; margin: 28px auto 0; padding: 0 44px; display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(320px, .9fr); align-items: center; gap: 25px; }
.world { align-self: start; min-width: 0; }
.scene-wrap { position: relative; overflow: hidden; height: clamp(420px, 44vw, 610px); border-radius: 45%; isolation: isolate; }
#globe { display: block; width: 100%; height: 100%; touch-action: pan-y; cursor: grab; mix-blend-mode: lighten; }
#globe.dragging { cursor: grabbing; touch-action: none; }
#globe:focus-visible { outline-offset: -9px; border-radius: 40%; }
.scene-caption { position: absolute; bottom: 7px; left: 0; width: 100%; text-align: center; pointer-events: none; color: #b2c0c5; font-size: 10px; letter-spacing: .1px; }
.scene-caption span { margin-right: 5px; color: #9caeb8; }
.scene-loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #12232f; z-index: 2; color: #d8c296; }
.scene-loading span { font: 65px var(--serif); animation: breathe 2s ease-in-out infinite; }
.scene-loading p { font: 14px var(--serif); letter-spacing: .5px; }
@keyframes breathe { 50% { opacity: .4; transform: scale(.85) rotate(30deg); } }
.scene-toolbar { margin: 14px auto 0; display: flex; align-items: center; justify-content: center; gap: 13px; }
.tool-button { border: 0; background: transparent; padding: 10px 9px; font-size: 11px; color: #b9c8cc; min-height: 42px; }
.tool-button:hover { color: #f2e1bb; }
.tool-button span[aria-hidden] { margin-right: 8px; color: #d4b77e; font-size: 17px; vertical-align: -1px; }
.tool-icon { font-size: 20px; padding: 7px 10px; color: #a9bdc4; }
.tool-divider { height: 16px; width: 1px; background: #51636d; }
.letter-column { padding: 28px 0 0 5px; }
.letter { position: relative; background: var(--paper); color: var(--paper-ink); padding: 31px 34px 22px; transform: rotate(1.2deg); box-shadow: 0 14px 35px #030e1633, inset 0 0 60px #c6b89414; min-height: 340px; }
.letter::before { content: ''; position: absolute; inset: 8px; border: 1px solid #bdb19866; pointer-events: none; }
.letter::after { content: ''; position: absolute; width: 73px; height: 17px; top: -9px; left: 39%; transform: rotate(-5deg); background: #bebda971; }
.letter-top { display: flex; justify-content: space-between; align-items: center; padding-bottom: 23px; }
.letter-top span:first-child { font-size: 8px; letter-spacing: 2.05px; color: #776e5b; }
.letter-top span:last-child { color: #9a7c43; font-size: 23px; }
.letter-for { font: italic 22px var(--serif); margin: 0 0 17px; overflow-wrap: anywhere; }
.greeting { font: 25px/1.42 var(--serif); margin: 0 0 27px; letter-spacing: -.25px; white-space: pre-wrap; overflow-wrap: anywhere; }
.letter-signature { display: flex; align-items: start; gap: 14px; margin-bottom: 28px; }
.signature-rule { height: 1px; width: 25px; margin-top: 9px; background: #ad9d79; flex-shrink: 0; }
.letter-signature p { font: italic 15px/1.6 var(--serif); margin: 0; overflow-wrap: anywhere; }
.letter-signature p span { color: #586c59; font-size: 19px; }
.letter-bottom { display: flex; align-items: center; justify-content: space-between; }
.letter-bottom span { font-size: 7px; letter-spacing: 1.8px; color: #877a60; }
.letter-bottom svg { width: 39px; height: 33px; stroke: #9b5049; fill: none; stroke-width: 1; }
.little-gifts { padding: 28px 10px 0; }
.gifts-heading { text-align: center; color: #a5b4bb; font-size: 8px; letter-spacing: 1.7px; margin: 0 0 18px; }
.gift-buttons { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.gift-button { display: flex; flex-direction: column; align-items: center; padding: 10px 4px; background: transparent; border: 1px solid transparent; min-height: 100px; border-radius: 3px; }
.gift-button:hover { border-color: #8a794a60; background: #ffffff03; }
.gift-button > span:not(.parcel) { font: 13px var(--serif); margin-top: 14px; color: #e1e1d7; }
.gift-button small { font-size: 6.5px; color: #b5a483; letter-spacing: 1.5px; margin-top: 7px; }
.gift-button[data-opened='true'] small { color: #9fb7a5; }
.below-card { display: flex; align-items: center; justify-content: center; gap: 20px; margin: 48px 30px 0; }
.below-card p { font: italic 14px/1.7 var(--serif); color: #9dafb7; text-align: center; margin: 0; }
.fine-line { width: 40px; height: 1px; background: #556168; flex-shrink: 0; }
.status { min-height: 18px; margin: 13px auto 15px; max-width: 700px; padding: 0 20px; color: #d9c18e; text-align: center; font-size: 12px; line-height: 1.5; }
.status[data-error='true'], .notice { color: #f0bbb0; }
.site-footer { max-width: 1340px; margin: 0 auto; border-top: 1px solid #40525c; padding: 24px 35px 28px; display: flex; justify-content: space-between; gap: 20px; color: #9bafb8; }
.site-footer > span { font-size: 7px; letter-spacing: 1.6px; align-self: center; }
.site-footer div { display: flex; gap: 24px; align-items: center; }
.site-footer button, .site-footer a { padding: 7px 0; font: 10px var(--sans); color: #b8c5c9; text-decoration: none; border: 0; background: transparent; }
.site-footer button:hover, .site-footer a:hover { color: #ead8ac; }
.site-footer span[aria-hidden] { margin-left: 5px; color: var(--gold); }

dialog { color-scheme: light; color: #34463d; background: #f4efdf; padding: 36px; border: 1px solid #b0a58a; box-shadow: 0 30px 100px #0007; max-height: calc(100dvh - 42px); max-width: calc(100vw - 30px); }
dialog::backdrop { background: #08151fbb; backdrop-filter: blur(6px); }
dialog h2 { font: 36px/1.12 var(--serif); letter-spacing: -.7px; font-weight: 400; margin: 10px 0 16px; }
.dialog-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 25px; }
.eyebrow { margin: 0; color: #7c704e; font-size: 8px; letter-spacing: 1.7px; }
.close-button { border: 0; background: transparent; color: #6e776b; font-size: 29px; line-height: 1; width: 36px; height: 36px; flex-shrink: 0; }
.close-button:hover { background: #b5a88820; }
.dialog-intro { font: 13px/1.7 var(--sans); color: #6d786d; max-width: 570px; margin: 0 0 26px; }
.editor-dialog { width: 850px; }
.editor-grid { display: grid; grid-template-columns: 1.65fr 1fr; gap: 35px; }
.editor-dialog label { display: block; font-size: 11px; font-weight: 550; color: #435447; }
.editor-dialog input:not([type='radio']):not([type='checkbox']):not([type='range']), .editor-dialog textarea { display: block; width: 100%; color: #354c3f; padding: 11px 12px; background: #fffcf366; border: 1px solid #bdbaa8; font-size: 13px; line-height: 1.6; margin-top: 7px; }
.editor-dialog textarea { resize: vertical; }
.name-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px; }
.count { display: block; text-align: right; font-size: 9px; margin: 5px 0 17px; color: #807d6a; font-weight: 400; }
.count[data-invalid='true'] { color: #a53c3c; }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
legend { font: 17px var(--serif); color: #59684e; margin-bottom: 16px; padding: 0; }
.message-fields legend { padding-top: 5px; }
.field-title { display: flex; align-items: center; gap: 7px; }
.field-dot { width: 7px; height: 7px; border-radius: 50%; }
.red-dot { background: #ae5759; }.gold-dot { background: #b79850; }.green-dot { background: #597e6d; }
.editor-settings { background: #dedacb66; padding: 20px 18px; align-self: start; }
.editor-settings .theme-option { display: flex; align-items: center; gap: 10px; margin: 0 0 18px; cursor: pointer; }
.theme-option input { width: 13px; height: 13px; margin: 0; accent-color: #47654e; }
.theme-option small { display: block; color: #7f8071; margin-top: 5px; font-size: 9px; font-weight: 400; line-height: 1.3; }
.theme-swatch { width: 26px; height: 29px; border-radius: 1px; flex-shrink: 0; box-shadow: inset -5px 0 #0002; }
.evergreen-swatch { background: linear-gradient(135deg, #35634f 58%, #c5aa6b 59%); }.cranberry-swatch { background: linear-gradient(135deg, #8d4046 58%, #be9c60 59%); }.blue-swatch { background: linear-gradient(135deg, #456779 58%, #d0d8d1 59%); }
.snow-setting { margin: 25px 0; padding-top: 23px; border-top: 1px solid #bebbaa; }
input[type='range'] { width: 100%; margin: 18px 0 8px; accent-color: #58705b; cursor: pointer; }
.range-labels { display: flex; justify-content: space-between; font-size: 8px; font-weight: 400; color: #7c806f; letter-spacing: .7px; }
.editor-settings .check-label { display: flex; align-items: center; gap: 9px; }
.check-label input { width: 15px; height: 15px; margin: 0; accent-color: #48644e; }
.sharing-note { font-size: 10px; line-height: 1.8; color: #7a7c6a; padding-top: 19px; margin: 25px 0 0; border-top: 1px solid #bebbaa; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 12px; border-top: 1px solid #c5c0ac; padding-top: 20px; margin-top: 10px; }
.form-error { font-size: 12px; color: #a53c3c; line-height: 1.6; }
.gift-dialog { width: 490px; text-align: center; padding: 42px 45px; }
.gift-dialog > .close-button, .share-dialog > .close-button { position: absolute; top: 13px; right: 13px; }
.gift-decoration { font: 48px var(--serif); color: #a2884d; margin-bottom: 21px; }
.gift-dialog h2 { font-style: italic; margin-top: 18px; }
#gift-message { font: 21px/1.6 var(--serif); white-space: pre-wrap; overflow-wrap: anywhere; margin: 27px 0 34px; }
.share-dialog { width: 520px; padding: 40px 35px 24px; }
.share-dialog h2 { max-width: 350px; }
.share-dialog > p:not(.eyebrow) { font-size: 12px; color: #6a796d; line-height: 1.8; }
.share-label { font-size: 11px; display: block; margin-top: 25px; }
#share-url { width: 100%; background: #fff9ec; border: 1px solid #bab7a1; padding: 12px; margin-top: 7px; color: #4e5d4a; font-size: 12px; }
.share-actions { display: flex; gap: 12px; margin-top: 16px; }
.share-dialog > .share-result { color: #3d644c; min-height: 22px; }
.share-dialog > .share-footnote { font-size: 10px !important; margin-top: 20px; border-top: 1px solid #c3bfa9; padding-top: 15px; }
@media (min-width: 1500px) { .intro { padding-top: 55px; } .card-layout { margin-top: 35px; } }
@media (max-width: 1000px) { .site-header { padding: 24px 28px; }.code-link { display: none; }.card-layout { padding: 0 25px; gap: 10px; grid-template-columns: minmax(0, 1.2fr) minmax(300px, .9fr); }.letter { padding: 28px 27px 22px; }.greeting { font-size: 23px; }.scene-wrap { height: 500px; }.site-footer { margin: 0 25px; padding-left: 0; padding-right: 0; } }
@media (max-width: 740px) {
  .site-header { padding: 20px 20px 10px; min-height: 87px; gap: 20px; flex-wrap: wrap; justify-content: center; }.brand { font-size: 20px; gap: 9px; }.brand svg { width: 25px; }.brand-year { font-size: 6px; letter-spacing: 1.8px; }nav { gap: 12px; width: 100%; justify-content: center; }.button { padding: 11px 16px; font-size: 10px; gap: 8px; }
  .intro { padding-top: 24px; gap: 12px; }.intro p { font-size: 7px; letter-spacing: 2px; }h1 { font-size: 52px; letter-spacing: -1.6px; margin-top: 18px; }.intro-copy { font-size: 11px; }
  .card-layout { display: flex; flex-direction: column; padding: 0 24px; margin-top: 10px; gap: 0; }.world { width: 100%; }.scene-wrap { height: min(112vw, 540px); margin: 0 -12px; }.scene-caption { bottom: 4px; font-size: 9px; }.scene-toolbar { margin-top: 4px; gap: 8px; }.tool-button { font-size: 10px; }
  .letter-column { padding: 38px 10px 0; max-width: 480px; width: 100%; }.letter { padding: 28px 31px 22px; min-height: 320px; }.greeting { font-size: 25px; }.letter-for { font-size: 22px; }.little-gifts { padding-top: 30px; }.gift-button { min-height: 105px; }
  .below-card { margin-top: 33px; gap: 12px; }.below-card p { max-width: 230px; font-size: 13px; }.fine-line { width: 22px; }.status { margin-bottom: 12px; }
  .site-footer { flex-direction: column-reverse; align-items: center; padding-top: 17px; padding-bottom: 22px; gap: 17px; }.site-footer div { gap: 22px; }.site-footer > span { font-size: 6.5px; }
  dialog { padding: 27px 22px; max-height: calc(100dvh - 26px); max-width: calc(100vw - 20px); }dialog h2 { font-size: 31px; }.editor-grid { display: block; }.editor-settings { margin-top: 20px; padding: 20px; }.theme-option small { font-size: 10px; }.sharing-note { font-size: 11px; }.dialog-heading { gap: 8px; }.dialog-actions { position: sticky; bottom: -28px; background: #f4efdf; padding-bottom: 5px; }.gift-dialog { padding: 39px 30px; }.share-dialog { padding-top: 37px; }.share-dialog h2 { max-width: 300px; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }

.music-controls { display:flex; align-items:center; margin:14px 0 6px; color:#53694c; }
.music-controls .tool-button { color:inherit; padding:6px 0; font-size:12px; border-bottom:1px solid #b9ac87; }
.music-controls[hidden] { display: none; }
.midi-download { display:inline-block; margin-left:12px; color:#43594c; font-size:12px; text-underline-offset:4px; }
.editor-settings select { width: 100%; margin: 10px 0 14px; padding: 10px; background: #faf7ee; border: 1px solid #b9b3a3; color: #273b36; font: inherit; }
.music-hint { font-size: 12px; line-height: 1.5; color: #5a675e; }
/* The original photo is resized locally. Only the tiny copy travels with a card. */
.photo-editor { display:grid; gap:.65rem; padding:1rem; background:#ece5d6; border-radius:.55rem; min-width:0; }
.photo-editor canvas { max-width:144px; max-height:144px; width:auto; height:auto; border-radius:.25rem; }
.photo-editor input[type=file] { max-width:100%; font-size:14px; padding:.5rem; }
.photo-editor-actions { display:flex; flex-wrap:wrap; align-items:end; gap:.7rem; }
.photo-editor-actions label { flex:1 1 160px; min-width:0; }
.photo-editor-actions button { padding:.65rem .8rem; }
.photo-editor small, .photo-note { color:#50584c; font-size:.8rem; line-height:1.55; }
.photo-note { margin:.4rem 0; }
.gift-photo { margin:1.2rem 0; width:100%; }
.gift-photo canvas { display:block; width:100%; height:300px; border-radius:.6rem; touch-action:pan-y; cursor:grab; }
.photo-view-controls { display:flex; flex-wrap:wrap; gap:1rem; text-align:left; margin-top:.8rem; }
.photo-view-controls label { display:grid; gap:.4rem; flex:1 1 140px; min-width:0; font-size:.8rem; }
.photo-view-controls select { width:100%; padding:.6rem; border:1px solid #bdb198; border-radius:.3rem; background:#f8f3e8; color:#243b2d; font:inherit; }
.photo-view-controls input { width:100%; accent-color:#326446; min-height:32px; }
[hidden] { display:none !important; }
@media (max-width:440px) { .gift-photo canvas { height:clamp(220px, 33dvh, 280px); } .photo-editor-actions button { width:100%; } }
.photo-credit { font-size:.75rem; line-height:1.5; margin:.7rem 0; color:#53624e; }
.photo-credit a { color:inherit; text-decoration:underline; text-underline-offset:.15em; }
```
<!-- END SOURCE: web/style.css -->

### web/icons.css

[Download web/icons.css](source/web/icons.css.txt).

<!-- SOURCE: web/icons.css -->
```css
.parcel { display: block; position: relative; width: 33px; height: 28px; margin-top: 5px; border-radius: 1px; box-shadow: inset -7px 0 #0002, 2px 4px 8px #0002; }
.parcel::before { content: ''; position: absolute; width: 37px; height: 7px; top: -3px; left: -2px; background: inherit; box-shadow: inset -7px 0 #0002; border-radius: 1px; }
.parcel::after { content: ''; position: absolute; left: 14px; top: -3px; height: 31px; width: 5px; background: #ddc184; }
.parcel i::before, .parcel i::after { content: ''; position: absolute; height: 8px; width: 12px; border: 2px solid #ddc184; border-radius: 65% 65% 20% 20%; top: -10px; z-index: 1; }
.parcel i::before { left: 5px; transform: rotate(20deg); }.parcel i::after { right: 5px; transform: rotate(-20deg); }
.parcel-red { background: #aa5659; }.parcel-gold { background: #c4a666; }.parcel-green { background: #4a7768; }
```
<!-- END SOURCE: web/icons.css -->

### web/favicon.svg

[Download web/favicon.svg](source/web/favicon.svg.txt).

<!-- SOURCE: web/favicon.svg -->
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#12232f"/><circle cx="32" cy="27" r="20" fill="none" stroke="#ddc18b" stroke-width="2"/><path d="m32 12 3 8 9 1-7 5 2 9-7-5-7 5 2-9-7-5 9-1z" fill="#ddc18b"/><path d="M17 49h30v7H17z" fill="#ddc18b"/></svg>
```
<!-- END SOURCE: web/favicon.svg -->
