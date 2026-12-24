---
title: Connect Blood to the browser
---

`browser.blood` exposes the Blood functions that JavaScript calls. The compiled file is `app.wasm`, a WebAssembly module. `web/blood.js` loads that module and presents a small JavaScript interface to the rest of the page.

## Open a scene with a handle

`open_card` creates a `Scene` and stores it with `std.hot.box_new`. It returns a handle, which is a number that identifies the stored scene. The handle is not a raw address that the browser should dereference.

Before reading or changing an existing scene, an exported function tries to take it for the handle. A `defer` block puts it back before the function returns. `close_card` drops the stored scene. A function called with a closed or unknown handle returns a failure value.

In JavaScript, the 64-bit handle is a `BigInt`. The ordinary numbers used for coordinates, sizes, and flags are JavaScript `Number` values.

## Find the exported function you need

| Export | Job |
|---|---|
| `open_card`, `close_card` | Create and release a scene |
| `set_card`, `read_card` | Validate, store, and return the card as JSON text |
| `scene_frame` | Advance time and write the frame and shader settings |
| `scene_drag`, `scene_action` | Change the camera or apply an action |
| `scene_snapshot` | Return the current scene values for controls and tests |
| `scene_pick` | Find the present at a canvas point |
| `project_gift` | Find a present's position on the canvas |
| `snow_point` | Return one particle position for the simpler scene |

`set_card` returns 0 for success, 1 for an invalid card, and 2 for an unavailable handle. `scene_frame` also returns 3 when an output buffer or frame size is invalid. A buffer is a block of memory used to pass bytes between programs.

The functions check buffer lengths before writing. The card reader refuses input larger than 8,192 bytes. The renderer refuses empty frames and dimensions larger than 4,096 pixels.

## Allocate memory once

`openBlood` in `web/blood.js` loads and instantiates the module with no imports, so the compiled Blood program needs no browser host functions. JavaScript calls into Blood and supplies events and time.

The wrapper allocates memory for card text, two graphics buffers, a scene snapshot, and a point. It reuses those allocations until the scene closes. Blood can grow its memory, so the wrapper creates a fresh view of `memory.buffer` whenever it reads or writes.

`frame` copies the two 32-byte graphics buffers before returning them. Those copies remain valid if another Blood call grows the Wasm memory. The wrapper releases the allocations and scene in `close`.

## Read both sides of the connection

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

The JavaScript wrapper below contains the matching calls. A Blood slice becomes a pointer and length at the boundary. For example, the frame call passes a pointer and the length 32 for each graphics buffer.

[Download blood.js](source/web/blood.js.txt).

<!-- SOURCE: web/blood.js -->
```javascript
import { validateCard, MAX_CARD_BYTES } from './card-codec.js?v=1.1.0';

export async function openBlood({ bytes, reduced = false } = {}) {
  if (!bytes) {
    const response = await fetch(new URL('app.wasm?v=1.1.0', import.meta.url));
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
      return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, textPtr, n)));
    },
    setCard(value) {
      live();
      const card = validateCard(value);
      const bytes = new TextEncoder().encode(JSON.stringify(card));
      if (bytes.length > MAX_CARD_BYTES) throw Error('The card is too large.');
      new Uint8Array(e.memory.buffer, textPtr, bytes.length).set(bytes);
      if (e.set_card(handle, textPtr, bytes.length) !== 0) throw Error('Blood refused the card settings.');
      return card;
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
