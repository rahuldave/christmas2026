import { validateCard, MAX_CARD_BYTES } from './card-codec.js?v=1.2.2';

export async function openBlood({ bytes, reduced = false } = {}) {
  if (!bytes) {
    const response = await fetch(new URL('app.wasm?v=1.2.2', import.meta.url));
    if (!response.ok) throw Error('The card could not load. Please try again.');
    bytes = await response.arrayBuffer();
  }
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  if (WebAssembly.Module.imports(module).length) throw Error('Unexpected Wasm imports.');
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  const handle = e.open_card(reduced ? 1 : 0);
  if (!handle) throw Error('The Blood scene could not start.');
  let closed = false;
  let photos;
  const allocations = [];
  function alloc(size) {
    const ptr = e.blood_alloc(size, 16) >>> 0;
    if (!ptr) throw Error('The card ran out of memory.');
    allocations.push([ptr, size]);
    return ptr;
  }
  const textPtr = alloc(MAX_CARD_BYTES);
  const framePtr = alloc(32);
  const paramsPtr = alloc(32);
  const snapshotPtr = alloc(40);
  const pointPtr = alloc(8);
  function live() { if (closed) throw Error('The Blood scene has closed.'); }
  function floats(ptr, count) { return new Float32Array(e.memory.buffer, ptr, count); }
  return {
    get memoryBytes() { return e.memory.buffer.byteLength; },
    get card() {
      live();
      const n = e.read_card(handle, textPtr, MAX_CARD_BYTES);
      if (!n || n > MAX_CARD_BYTES) throw Error('The card could not be read.');
      const card = JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, textPtr, n)));
      if (photos) card.photos = photos.map(photo => photo ? { ...photo } : null);
      return card;
    },
    setCard(value) {
      live();
      const card = validateCard(value);
      const { photos: nextPhotos, ...words } = card;
      const bytes = new TextEncoder().encode(JSON.stringify(words));
      if (bytes.length > MAX_CARD_BYTES) throw Error('The card is too large.');
      new Uint8Array(e.memory.buffer, textPtr, bytes.length).set(bytes);
      if (e.set_card(handle, textPtr, bytes.length) !== 0) throw Error('Blood refused the card settings.');
      photos = nextPhotos;
      return card;
    },
    newCard() {
      live();
      if (!e.reset_card(handle, reduced ? 1 : 0)) throw Error('A new Blood scene could not start.');
      photos = undefined;
    },
    frame(now, width, height, dpr = 1) {
      live();
      const status = e.scene_frame(handle, now, width, height, dpr, framePtr, 32, paramsPtr, 32);
      if (status !== 0) throw Error(`The scene refused a frame (${status}).`);
      return { frame: new Uint8Array(e.memory.buffer, framePtr, 32).slice(),
        params: new Uint8Array(e.memory.buffer, paramsPtr, 32).slice() };
    },
    snapshot() {
      live();
      if (e.scene_snapshot(handle, snapshotPtr, 10) !== 10) throw Error('The scene could not be read.');
      const [yaw, pitch, zoom, time, shake, snow, lights, palette, opened, paused] = floats(snapshotPtr, 10);
      return { yaw, pitch, zoom, time, shake, snow, lights: !!lights, palette, opened, paused: !!paused };
    },
    drag(dx, dy) { live(); return !!e.scene_drag(handle, dx, dy); },
    action(kind, value = 0) { live(); return !!e.scene_action(handle, kind, value); },
    pick(x, y, width, height) { live(); return e.scene_pick(handle, x, y, width, height); },
    giftPoint(i, width, height) {
      live();
      if (!e.project_gift(handle, i, width, height, pointPtr, 2)) return null;
      return Array.from(floats(pointPtr, 2));
    },
    snowPoint(i) {
      live();
      if (!e.snow_point(handle, i, pointPtr, 2)) return null;
      return Array.from(floats(pointPtr, 2));
    },
    close() {
      if (closed) return;
      closed = true;
      e.close_card(handle);
      for (const [ptr, size] of allocations) e.blood_free(ptr, size);
    },
  };
}
