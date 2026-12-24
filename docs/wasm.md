---
title: Call Blood from the browser
---

The browser page is JavaScript, while the card model is Blood. `browser.blood` makes selected Blood functions callable from JavaScript. Compiling it produces `web/app.wasm`, the WebAssembly file used by the card and the guide's live example. WebAssembly, or Wasm, is compiled code that a browser can run.

Use `npm run build` from the [run chapter](run.md) to compile it. You can [download the compiled Wasm](https://rahuldave.com/christmas2026/app.wasm) and [read its build record](https://rahuldave.com/christmas2026/build.json).

## Open a scene with a handle

JavaScript first asks Blood to create a scene:

<!-- SNIPPET: browser.blood -->
```blood
@export("open_card")
pub fn open_card(reduced: bool) -> u64 {
    let s = Scene.new(reduced) catch { shader.Error { .. } => return 0 }
    std.hot.box_new<Scene>(move s)
}

@export("close_card")
pub fn close_card(handle: u64) -> bool { std.hot.try_box_drop<Scene>(handle) }
```
<!-- END SNIPPET: browser.blood -->

`@export("open_card")` gives the function its browser-facing name. A successful call stores the scene in Blood and returns a `u64` number. That number is a handle, a ticket the browser presents on later calls. Zero means the scene could not start.

`move s` gives the stored box ownership of `s`. Ownership means being responsible for keeping a value alive and eventually releasing it. Rust readers will recognise the same purpose in a move, though the syntax and library calls differ.

The handle is a 64-bit integer. JavaScript receives Wasm 64-bit integers as `BigInt` values, so the wrapper keeps the returned value as it is. It does not turn it into an ordinary JavaScript number.

`close_card` releases the stored scene. Later calls with an unavailable handle fail rather than returning a scene from an arbitrary memory address.


## Reset a card

`reset_card` starts a fresh scene in the same stored slot:

<!-- SNIPPET: browser.blood -->
```blood
@export("reset_card")
pub fn reset_card(handle: u64, reduced: bool) -> bool {
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return false }
    let fresh = Scene { card: default_card(), paused: reduced, shader: move s.shader }
    std.hot.box_put<Scene>(handle, move fresh)
    true
}
```
<!-- END SNIPPET: browser.blood -->

`default_card()` supplies the starting words and choices. The other scene fields return to their declared defaults, including camera angles, clock, shake, and opened presents. `paused` is set from the browser's reduced-motion preference.

`move s.shader` transfers the already prepared shader into the new scene. The reset keeps the same handle and avoids parsing the shader again.

The JavaScript wrapper gives the page a small call:

<!-- SNIPPET: web/blood.js -->
```javascript
    newCard() {
      live();
      if (!e.reset_card(handle, reduced ? 1 : 0)) throw Error('A new Blood scene could not start.');
      photos = undefined;
    },
```
<!-- END SNIPPET: web/blood.js -->

`newCard()` passes the same reduced-motion preference used when the page opened. This call resets Blood's values. The [page controller](page.md#start-your-own-card) stops music and clears the URL before showing the fresh editor.

## Find the exported function you need

The table lists the browser's callable functions. An export is a function the compiled module makes available to its caller.

| Export | What the caller asks |
|---|---|
| `open_card`, `close_card` | Create or release a scene |
| `reset_card` | Restore the default card and scene in the same handle |
| `set_card`, `read_card` | Write or read the card's words and choices |
| `scene_frame` | Advance time and prepare the next drawing settings |
| `scene_drag`, `scene_action` | Turn the camera or apply a numbered action |
| `scene_snapshot` | Read the moving scene values |
| `scene_pick` | Find the present at a canvas point |
| `project_gift` | Find the canvas point for a present |
| `snow_point` | Get one flake's position for the illustration |

For example, `set_card` reads JSON text and refuses invalid input before changing the scene:

<!-- SNIPPET: browser.blood -->
```blood
@export("set_card")
pub fn set_card(handle: u64, data: [u8]) -> u32 {
    if data.len() > 8192 { return 1 }
    let text = std.text.from_utf8_slice(data) catch { std.Malformed { .. } => return 1 }
    let card = std.json.decode<Card>(text) catch { std.json.Bad { .. } => return 1 }
    if !valid_card(card) { return 1 }
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return 2 }
    defer { std.hot.box_put<Scene>(handle, move s) }
    s.card = move card
    0
}
```
<!-- END SNIPPET: browser.blood -->

`[u8]` is a view of bytes supplied by the caller. UTF-8 turns those bytes into text, and `std.json.decode<Card>` turns the text into a card. `catch` handles failed conversions here by returning error code 1.

`try_box_take` retrieves the scene for this call. `defer` puts it back when the function leaves, including after an early return. Putting the scene back keeps it available for later calls.

These functions use small result codes. For `set_card`, zero means success, 1 means invalid input, and 2 means an unavailable handle. `scene_frame` also uses 3 for an invalid frame request or output area.

## Allocate memory once

Wasm has its own byte memory. JavaScript must copy text and drawing settings into or out of that memory. `web/blood.js` hides those details behind functions such as `setCard` and `frame`.

The wrapper loads and starts the module:

<!-- SNIPPET: web/blood.js -->
```javascript
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  if (WebAssembly.Module.imports(module).length) throw Error('Unexpected Wasm imports.');
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  const handle = e.open_card(reduced ? 1 : 0);
  if (!handle) throw Error('The Blood scene could not start.');
```
<!-- END SNIPPET: web/blood.js -->

The empty `{}` supplies no host functions, which are services from the page. This module needs none of those services, so its import list must be empty. The `__wasm_call_ctors` call performs any module startup work before the scene opens.

A buffer is an area reserved for bytes. The wrapper reserves its reusable buffers once:

<!-- SNIPPET: web/blood.js -->
```javascript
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
```
<!-- END SNIPPET: web/blood.js -->

`blood_alloc` returns a byte position. The code records each allocation so it can free it later. There is space for JSON text, two 32-byte drawing buffers, a ten-number scene snapshot, and a two-number point.

To update a card, the wrapper validates it and separates any photos. It converts the words and scene choices to UTF-8 JSON bytes and copies those into Wasm memory:

<!-- SNIPPET: web/blood.js -->
```javascript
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
```
<!-- END SNIPPET: web/blood.js -->

Blood's `data: [u8]` is one input, a view of bytes called a slice. The compiled Wasm export takes that slice as two inputs, its starting byte position and its number of bytes.

`Uint8Array` views the bytes at the chosen position. Passing both `textPtr` and `bytes.length` tells Wasm where the text starts and how much to read. An error from Blood becomes a readable JavaScript error.

The `words` object holds the values sent to Blood. `nextPhotos` stays in JavaScript after Blood accepts those values. The wrapper's `card` getter joins both parts for sharing or display. The wrapper keeps photo bytes outside Wasm and leaves the Blood model unchanged.

Each frame, or drawing of the scene, fills two small buffers:

<!-- SNIPPET: browser.blood -->
```blood
    s.advance(now)
    let fr = shader.pack_frame(shader.frame_values(width.to_u64(), height.to_u64(), s.time, dpr, 0.5, 0.5, s.card.seed.to_f32()))
    let pa = shader.pack_params(s.shader.schema, s.param_values())
    for i in 0u64..32u64 { frame[i] = fr[i]; params[i] = pa[i] }
    0
```
<!-- END SNIPPET: browser.blood -->

`fr` holds the size, clock, and other frame values. `pa` holds camera and card settings in the order the shader expects. `shader.pack_frame` and `shader.pack_params` put those values into the byte layout the shader needs.

The browser returns copies of those bytes to the drawing code:

<!-- SNIPPET: web/blood.js -->
```javascript
    frame(now, width, height, dpr = 1) {
      live();
      const status = e.scene_frame(handle, now, width, height, dpr, framePtr, 32, paramsPtr, 32);
      if (status !== 0) throw Error(`The scene refused a frame (${status}).`);
      return { frame: new Uint8Array(e.memory.buffer, framePtr, 32).slice(),
        params: new Uint8Array(e.memory.buffer, paramsPtr, 32).slice() };
    },
```
<!-- END SNIPPET: web/blood.js -->

`slice()` copies the bytes so the renderer can use them independently of the next Wasm call. Views are made from the current `memory.buffer` each time. Growing Wasm memory can replace the old JavaScript buffer, so the views must be refreshed.

## Read both sides of the connection

The renderer does not need to know the export names or memory addresses. It calls `core.frame(...)`. Likewise, the page turns the camera through the small wrapper:

<!-- SNIPPET: web/blood.js -->
```javascript
    drag(dx, dy) { live(); return !!e.scene_drag(handle, dx, dy); },
    action(kind, value = 0) { live(); return !!e.scene_action(handle, kind, value); },
    pick(x, y, width, height) { live(); return e.scene_pick(handle, x, y, width, height); },
    giftPoint(i, width, height) {
      live();
      if (!e.project_gift(handle, i, width, height, pointPtr, 2)) return null;
      return Array.from(floats(pointPtr, 2));
    },
```
<!-- END SNIPPET: web/blood.js -->

`core.pick(...)` returns the numbered present. `giftPoint` returns two coordinates, or `null` if Blood reports that the request failed.

Closing the wrapper releases both the scene and its temporary byte areas:

<!-- SNIPPET: web/blood.js -->
```javascript
    close() {
      if (closed) return;
      closed = true;
      e.close_card(handle);
      for (const [ptr, size] of allocations) e.blood_free(ptr, size);
    },
```
<!-- END SNIPPET: web/blood.js -->

`closed` makes a second close harmless. The page calls this cleanup when it leaves permanently. The [page chapter](page.md) shows where that happens.

Try changing the greeting in the editor. **Preview my card** writes it into Blood. If you upload a picture or change a stock picture's shape, the draft stays in the page until **Share this card** saves it. A card with no `photos` entries can use the older self-contained link at preview. The unchanged stock pictures come with the app. The [Wasm tests](tests.md#execute-the-wasm-exports-in-node.js) call the compiled module directly to check the text round trip.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### browser.blood

[Download browser.blood](source/browser.blood.txt).

<!-- SOURCE: browser.blood -->
```blood
namespace christmas

@export("open_card")
pub fn open_card(reduced: bool) -> u64 {
    let s = Scene.new(reduced) catch { shader.Error { .. } => return 0 }
    std.hot.box_new<Scene>(move s)
}

@export("close_card")
pub fn close_card(handle: u64) -> bool { std.hot.try_box_drop<Scene>(handle) }

@export("reset_card")
pub fn reset_card(handle: u64, reduced: bool) -> bool {
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return false }
    let fresh = Scene { card: default_card(), paused: reduced, shader: move s.shader }
    std.hot.box_put<Scene>(handle, move fresh)
    true
}

// Error codes: 0 success, 1 invalid card, 2 unavailable handle, 3 short output buffer.
@export("set_card")
pub fn set_card(handle: u64, data: [u8]) -> u32 {
    if data.len() > 8192 { return 1 }
    let text = std.text.from_utf8_slice(data) catch { std.Malformed { .. } => return 1 }
    let card = std.json.decode<Card>(text) catch { std.json.Bad { .. } => return 1 }
    if !valid_card(card) { return 1 }
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return 2 }
    defer { std.hot.box_put<Scene>(handle, move s) }
    s.card = move card
    0
}

@export("read_card")
pub fn read_card(handle: u64, mut out: [u8]) -> u32 {
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return 0 }
    defer { std.hot.box_put<Scene>(handle, move s) }
    let text = std.json.encode(s.card)
    if out.len() < text.len() { return 0 }
    for i in 0..text.len() { out[i] = text.byte(i) }
    text.len().to_u32()
}

@export("scene_frame")
pub fn scene_frame(handle: u64, now: f32, width: u32, height: u32, dpr: f32, mut frame: [u8], mut params: [u8]) -> u32 {
    if frame.len() < 32 || params.len() < 32 || width == 0 || height == 0
        || width > 4096 || height > 4096 || !dpr.is_finite() || dpr <= 0.0 { return 3 }
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return 2 }
    defer { std.hot.box_put<Scene>(handle, move s) }
    s.advance(now)
    let fr = shader.pack_frame(shader.frame_values(width.to_u64(), height.to_u64(), s.time, dpr, 0.5, 0.5, s.card.seed.to_f32()))
    let pa = shader.pack_params(s.shader.schema, s.param_values())
    for i in 0u64..32u64 { frame[i] = fr[i]; params[i] = pa[i] }
    0
}

@export("scene_drag")
pub fn scene_drag(handle: u64, dx: f32, dy: f32) -> bool {
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return false }
    defer { std.hot.box_put<Scene>(handle, move s) }
    s.drag(dx, dy)
    true
}

@export("scene_action")
pub fn scene_action(handle: u64, kind: u32, value: f32) -> bool {
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return false }
    defer { std.hot.box_put<Scene>(handle, move s) }
    s.act(kind, value)
}

@export("scene_snapshot")
pub fn scene_snapshot(handle: u64, mut out: [f32]) -> u32 {
    if out.len() < 10 { return 0 }
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return 0 }
    defer { std.hot.box_put<Scene>(handle, move s) }
    out[0u64] = s.yaw
    out[1u64] = s.pitch
    out[2u64] = s.zoom
    out[3u64] = s.time
    out[4u64] = s.shake
    out[5u64] = s.card.snow
    out[6u64] = if s.card.lights { 1.0 } else { 0.0 }
    out[7u64] = s.card.palette.to_f32()
    out[8u64] = s.opened.to_f32()
    out[9u64] = if s.paused { 1.0 } else { 0.0 }
    10
}

@export("scene_pick")
pub fn scene_pick(handle: u64, x: f32, y: f32, width: f32, height: f32) -> u32 {
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return 0 }
    defer { std.hot.box_put<Scene>(handle, move s) }
    pick(s, x, y, width, height)
}

@export("project_gift")
pub fn project_gift(handle: u64, i: u32, width: f32, height: f32, mut out: [f32]) -> bool {
    if i >= 3 || out.len() < 2 || !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 { return false }
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return false }
    defer { std.hot.box_put<Scene>(handle, move s) }
    let p = project(s, i, width, height)
    out[0u64] = p.x
    out[1u64] = p.y
    true
}

@export("snow_point")
pub fn snow_point(handle: u64, i: u32, mut out: [f32]) -> bool {
    if i >= 96 || out.len() < 2 { return false }
    let .Some(s) = std.hot.try_box_take<Scene>(handle) else { return false }
    defer { std.hot.box_put<Scene>(handle, move s) }
    let p = snow_position(i, s.time, s.shake, s.card.seed)
    out[0u64] = p.x
    out[1u64] = p.y
    true
}
```
<!-- END SOURCE: browser.blood -->

### web/blood.js

[Download web/blood.js](source/web/blood.js.txt).

<!-- SOURCE: web/blood.js -->
```javascript
import { validateCard, MAX_CARD_BYTES } from './card-codec.js?v=1.2.3';

export async function openBlood({ bytes, reduced = false } = {}) {
  if (!bytes) {
    const response = await fetch(new URL('app.wasm?v=1.2.3', import.meta.url));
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
```
<!-- END SOURCE: web/blood.js -->
