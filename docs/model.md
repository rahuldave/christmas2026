---
title: Store the card and move the camera
---

`model.blood` stores the words people send and the scene they explore. The browser asks Blood to change those values. Blood calculates the camera and decides which present a click reaches.

Build and run the app with the [setup commands](run.md). In this chapter, try **Make your own**, drag the globe, and open a present.

## Keep the card separate from the moving scene

A `struct` groups named values. Here, Blood's `Card` groups the words and scene choices saved with a card:

<!-- SNIPPET: model.blood -->
```blood
@derive(std.Json)
pub struct Card {
    pub recipient: str
    pub sender: str
    pub greeting: str
    pub memory: str
    pub thanks: str
    pub wish: str
    pub palette: u32
    pub snow: f32
    pub lights: bool
    pub seed: u32
    pub music: u32 = 0
}
```
<!-- END SNIPPET: model.blood -->

`str` means text. `u32` is a whole number from zero upwards. `f32` holds a number with a fractional part, and `bool` is `true` or `false`. `pub` makes a name available to the other code in the package.

The first six fields are the words on the card and inside its presents. `palette` chooses one of three colour themes. `snow` sets the amount, and `lights` switches the lights on or off. `seed` makes the snow pattern repeat for the same card.

Photo data stays beside this structure in the JavaScript wrapper. It does not enter the compiled Blood model or its shader buffers. The [photo chapter](photos.md#keep-photos-beside-the-blood-model) shows how the wrapper separates and rejoins those parts.

The `music` field defaults to zero, meaning **No music**, when a choice is missing. Values 1 and 2 select **Jingle Bells** and **Silent Night**. A saved card keeps that one choice, while the browser keeps track of whether it is playing.

`default_card` explicitly attaches Jingle Bells to a new card:

<!-- SNIPPET: model.blood -->
```blood
pub fn default_card() -> Card {
    Card {
        recipient: "You"
        sender: "A friend"
        greeting: "May your Christmas be full of small joys, warm company, and a little wonder."
        memory: "Here is to the little moments that made this year brighter."
        thanks: "Thank you for being part of my year. It would not have been the same without you."
        wish: "May the next year bring you peace, good company, and something wonderful to look forward to."
        palette: 0
        snow: 0.55
        lights: true
        seed: 26
        music: 1
    }
}
```
<!-- END SNIPPET: model.blood -->

The `music: 1` line chooses the song. It does not start playback. Both the first card and **Make your own** use this function, so each fresh card has Jingle Bells attached but silent. A missing choice and older ten-value links still mean no music.

`@derive(std.Json)` asks Blood to make a JSON reader and writer for this structure. JSON is a text format for named values. Rust readers may know a similar use of Serde's derive attributes. Here the support comes from Blood's standard library.

The moving values live in `Scene`:

<!-- SNIPPET: model.blood -->
```blood
pub struct Scene {
    pub card: Card
    pub yaw: f32 = -0.16
    pub pitch: f32 = 0.23
    pub zoom: f32 = 1.0
    pub time: f32 = 0.0
    pub last: f32 = -1.0
    pub shake: f32 = 0.0
    pub paused: bool = false
    pub opened: u32 = 0
    pub shader: shader.Shader
}
```
<!-- END SNIPPET: model.blood -->

`card` holds the saved values. `yaw` and `pitch` turn and tilt the camera. The `zoom` value moves it closer. `time` drives motion, `shake` makes the snow scatter, and `opened` remembers the presents already read. These moving values are local to the recipient and stay out of the share link.

`Scene.new` creates the starting card and loads the shader:

<!-- SNIPPET: model.blood -->
```blood
pub fn Scene.new(reduced: bool) -> Scene fails { shader.Error } {
    Scene { card: default_card(), paused: reduced, shader: shader.load_source("christmas", SCENE_SOURCE)? }
}
```
<!-- END SNIPPET: model.blood -->

`Scene.new` makes a scene. `reduced` comes from the browser's reduced-motion preference, so it starts that scene paused when requested. `fails { shader.Error }` says loading can fail. The `?` passes a failure to the caller.

## Check input before storing it

The model checks a card before accepting it:

<!-- SNIPPET: model.blood -->
```blood
pub fn valid_card(c: Card) -> bool {
    !c.recipient.trim().is_empty() && !c.sender.trim().is_empty()
        && text_fits(c.recipient, 64) && text_fits(c.sender, 64)
        && text_fits(c.greeting, 280)
        && text_fits(c.memory, 240) && text_fits(c.thanks, 240) && text_fits(c.wish, 240)
        && c.palette < 3 && c.snow.is_finite() && c.snow >= 0.0 && c.snow <= 1.0
        && c.seed <= 65535 && c.music <= 2
}
```
<!-- END SNIPPET: model.blood -->

`&&` requires every check to pass. The names must contain something other than spaces. Snow must be a real, finite number between 0 and 1. A caller cannot store a fourth theme or an unknown music choice.

| Field | Accepted value |
|---|---|
| Recipient and sender | Nonblank text, up to 64 code points each |
| Greeting | Up to 280 code points |
| Each present message | Up to 240 code points |
| Palette | 0, 1, or 2 |
| Snow | A finite number from 0 to 1 |
| Seed | A whole number from 0 to 65,535 |
| Music | 0, 1, or 2 |

`text_fits` counts code points, the numbered values used to represent Unicode text:

<!-- SNIPPET: model.blood -->
```blood
pub fn text_fits(text: str, limit: u64) -> bool {
    let count: u64 = 0
    for _ch in text.chars() {
        count += 1
        if count > limit { return false }
    }
    true
}
```
<!-- END SNIPPET: model.blood -->

A visible emoji can contain several code points. The code-point count can differ from both the byte count and the number of whole visible symbols. The browser checks the form too. Blood repeats its checks because code can call the compiled browser functions without submitting the form.

## Change state through small functions

`Scene.advance` moves the clock forward:

<!-- SNIPPET: model.blood -->
```blood
pub fn Scene.advance(mut s: Scene, now: f32) {
    if !now.is_finite() || now < 0.0 { return }
    if s.last < 0.0 { s.last = now }
    let dt = std.f32.clamp(now - s.last, 0.0, 0.1)
    s.last = std.f32.max(s.last, now)
    if !s.paused {
        s.time += dt
        s.shake = std.f32.max(0.0, s.shake - dt * 0.22)
    }
}
```
<!-- END SNIPPET: model.blood -->

`mut s` lets this call change the scene. Rust readers can compare it with `&mut Scene`, which also gives a function exclusive access to change a value. Blood does not use Rust's `let mut` spelling for local variables.

`dt` is the time since the last call, limited to 0.1 seconds. Invalid times do nothing, and a backwards time cannot run the animation backwards. The limit avoids a sudden leap after a hidden tab returns. Pausing leaves `time` and `shake` unchanged.

Dragging calls this function:

<!-- SNIPPET: model.blood -->
```blood
pub fn Scene.drag(mut s: Scene, dx: f32, dy: f32) {
    if !dx.is_finite() || !dy.is_finite() { return }
    s.yaw -= std.f32.clamp(dx, -1.0, 1.0) * 4.5
    s.yaw = std.f32.rem_euclid(s.yaw + std.f32.PI, std.f32.TAU) - std.f32.PI
    s.pitch = std.f32.clamp(s.pitch + std.f32.clamp(dy, -1.0, 1.0) * 2.0, 0.08, 0.75)
}
```
<!-- END SNIPPET: model.blood -->

`dx` and `dy` are movement as fractions of the canvas size. The horizontal angle wraps around a full turn. The vertical angle stays between 0.08 and 0.75 radians, keeping the camera above the base. A radian is an angle measure. A full turn is about 6.28 radians.

Buttons and keys use numbered actions:

<!-- SNIPPET: model.blood -->
```blood
pub fn Scene.act(mut s: Scene, kind: u32, value: f32) -> bool {
    match kind {
        1 => { s.shake = 1.0; s.paused = false }
        2 => s.paused = !s.paused
        3 => { s.yaw = -0.16; s.pitch = 0.23; s.zoom = 1.0 }
        4 => s.card.lights = !s.card.lights
        5 | 6 | 7 => s.opened = s.opened | (1u32 << (kind - 5))
        8 => {
            if !value.is_finite() { return false }
            s.zoom = std.f32.clamp(s.zoom + value, 0.8, 1.3)
        }
        _ => return false
    }
    true
}
```
<!-- END SNIPPET: model.blood -->

`match` chooses a branch from `kind`. Action 1 shakes and resumes the scene, 2 pauses or resumes it, 3 resets the camera, and 4 switches the lights. Actions 5, 6, and 7 mark the presents as opened. Action 8 changes zoom within 0.8 to 1.3.

`opened` uses three on-or-off bits with values 1, 2, and 4. The `|` operation turns a bit on without clearing the others. Opening the first and third presents gives 5. Opening either again leaves that value unchanged.

Try pausing and then shaking the globe. The snow resumes because action 1 explicitly sets `paused` to `false`.

## Find the camera and the clicked present

A 3D point has three coordinates. Blood's first-party `math.Vec3` holds those numbers. The camera starts at a distance from the point it looks towards:

<!-- SNIPPET: model.blood -->
```blood
pub fn camera(yaw: f32, pitch: f32, zoom: f32) -> Camera {
    let target = math.Vec3.new(0.0, 1.02, 0.0)
    let cp = std.f32.cos(pitch)
    let offset = math.Vec3.new(std.f32.sin(yaw) * cp, std.f32.sin(pitch), std.f32.cos(yaw) * cp)
    let origin = target.add(offset.scale(4.65 / zoom))
    let forward = target.sub(origin).normalize_or_zero()
    let right = forward.cross(math.Vec3.Y).normalize_or_zero()
    Camera { origin, forward, right, up: right.cross(forward) }
}
```
<!-- END SNIPPET: model.blood -->

`origin` is the camera's position. `forward`, `right`, and `up` are its viewing directions. `normalize_or_zero` makes a direction one unit long, or returns zero if it has no length. The shader repeats this camera formula so drawing and clicking agree.

A click sends a line from the camera through a pixel. Graphics code calls that line a ray. `pick` finds which present the ray reaches first:

<!-- SNIPPET: model.blood -->
```blood
    let cam = camera(s.yaw, s.pitch, s.zoom)
    let sx = (x / width * 2.0 - 1.0) * width / height
    let sy = 1.0 - y / height * 2.0
    let rd = cam.forward.scale(2.4).add(cam.right.scale(sx)).add(cam.up.scale(sy)).normalize_or_zero()
    let closest: f32 = 100.0
    let picked: u32 = 0
    for i in 0u32..3u32 {
        let t = box_hit(cam.origin, rd, gift_center(i), gift_size(i))
        if t < closest { closest = t; picked = i + 1 }
    }
```
<!-- END SNIPPET: model.blood -->

`rd` is the ray's direction. `closest` starts far away. Each nearer box replaces it. The result is 1, 2, or 3 for a present, or 0 for no hit.

The box calculation finds the entry and exit distances along each coordinate:

<!-- SNIPPET: model.blood -->
```blood
pub fn box_hit(ro: math.Vec3, rd: math.Vec3, center: math.Vec3, size: math.Vec3) -> f32 {
    let (ax, bx) = axis_interval(ro.x, rd.x, center.x - size.x, center.x + size.x)
    let (ay, by) = axis_interval(ro.y, rd.y, center.y - size.y, center.y + size.y)
    let (az, bz) = axis_interval(ro.z, rd.z, center.z - size.z, center.z + size.z)
    let enter = std.f32.max(ax, std.f32.max(ay, az))
    let leave = std.f32.min(bx, std.f32.min(by, bz))
    if enter > 0.001 && leave >= enter { enter } else { 100.0 }
}
```
<!-- END SNIPPET: model.blood -->

If the last entry is beyond the first exit, the line misses the box. `axis_interval` handles a ray parallel to a side before dividing by its direction:

<!-- SNIPPET: model.blood -->
```blood
pub fn axis_interval(origin: f32, direction: f32, lo: f32, hi: f32) -> (f32, f32) {
    if direction.abs() < 0.000001 {
        if origin < lo || origin > hi { return (100.0, -100.0) }
        return (-100.0, 100.0)
    }
    let a = (lo - origin) / direction
    let b = (hi - origin) / direction
    (std.f32.min(a, b), std.f32.max(a, b))
}
```
<!-- END SNIPPET: model.blood -->

The tree and cabin must also block clicks on presents behind them:

<!-- SNIPPET: model.blood -->
```blood
    // The cabin and tree block clicks on presents behind them.
    if box_hit(cam.origin, rd, math.Vec3.new(0.47, 0.34, -0.24), math.Vec3.new(0.27, 0.225, 0.25)) < closest {
        return 0
    }
    if cone_hit(cam.origin, rd, math.Vec3.new(-0.35, 0.19, -0.08), 0.57, 0.90) < closest
        || cone_hit(cam.origin, rd, math.Vec3.new(-0.35, 0.69, -0.08), 0.43, 0.77) < closest
        || cone_hit(cam.origin, rd, math.Vec3.new(-0.35, 1.15, -0.08), 0.30, 0.68) < closest {
        return 0
    }
    picked
```
<!-- END SNIPPET: model.blood -->

`cone_hit` measures the distance to each cone-shaped part of the tree. These checks return no present if the tree or cabin is closer. The separate HTML present buttons remain available when a present is hidden.

`project` does the opposite job. It finds the canvas point at a present's centre.

<!-- SNIPPET: model.blood -->
```blood
pub fn project(s: Scene, i: u32, width: f32, height: f32) -> math.Vec2 {
    let cam = camera(s.yaw, s.pitch, s.zoom)
    let p = gift_center(i).sub(cam.origin)
    let depth = p.dot(cam.forward)
    math.Vec2.new((p.dot(cam.right) * 2.4 / depth * height / width + 1.0) * width * 0.5,
        (1.0 - p.dot(cam.up) * 2.4 / depth) * height * 0.5)
}
```
<!-- END SNIPPET: model.blood -->

The simpler illustration and browser tests use this point. If you move a present, keep its positions in `model.blood` and `scene.wgsl` together so clicks still match the picture.

Finally, the illustration asks Blood for repeatable snow positions:

<!-- SNIPPET: model.blood -->
```blood
pub fn snow_position(i: u32, time: f32, shake: f32, seed: u32) -> math.Vec2 {
    let x = std.f32.rem_euclid(i.to_f32() * 0.6180339 + seed.to_f32() * 0.0137, 1.0)
    let speed = 0.035 + std.f32.rem_euclid(i.to_f32() * 0.4142135, 1.0) * 0.045
    let y = std.f32.rem_euclid(i.to_f32() * 0.7548777 + time * speed + shake * x, 1.0)
    math.Vec2.new(x + std.f32.sin(time * 0.3 + i.to_f32()) * 0.025 * (1.0 + shake * 3.0), y)
}
```
<!-- END SNIPPET: model.blood -->

The flake number `i` and card's `seed` choose a starting position and speed. `time` and `shake` move the flakes. The 3D shader calculates its own flakes but uses the same Blood clock and shake amount.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### model.blood

[Download model.blood](source/model.blood.txt).

<!-- SOURCE: model.blood -->
```blood
namespace christmas

@derive(std.Json)
pub struct Card {
    pub recipient: str
    pub sender: str
    pub greeting: str
    pub memory: str
    pub thanks: str
    pub wish: str
    pub palette: u32
    pub snow: f32
    pub lights: bool
    pub seed: u32
    pub music: u32 = 0
}

pub fn default_card() -> Card {
    Card {
        recipient: "You"
        sender: "A friend"
        greeting: "May your Christmas be full of small joys, warm company, and a little wonder."
        memory: "Here is to the little moments that made this year brighter."
        thanks: "Thank you for being part of my year. It would not have been the same without you."
        wish: "May the next year bring you peace, good company, and something wonderful to look forward to."
        palette: 0
        snow: 0.55
        lights: true
        seed: 26
        music: 1
    }
}

pub fn text_fits(text: str, limit: u64) -> bool {
    let count: u64 = 0
    for _ch in text.chars() {
        count += 1
        if count > limit { return false }
    }
    true
}

pub fn valid_card(c: Card) -> bool {
    !c.recipient.trim().is_empty() && !c.sender.trim().is_empty()
        && text_fits(c.recipient, 64) && text_fits(c.sender, 64)
        && text_fits(c.greeting, 280)
        && text_fits(c.memory, 240) && text_fits(c.thanks, 240) && text_fits(c.wish, 240)
        && c.palette < 3 && c.snow.is_finite() && c.snow >= 0.0 && c.snow <= 1.0
        && c.seed <= 65535 && c.music <= 2
}

pub struct Scene {
    pub card: Card
    pub yaw: f32 = -0.16
    pub pitch: f32 = 0.23
    pub zoom: f32 = 1.0
    pub time: f32 = 0.0
    pub last: f32 = -1.0
    pub shake: f32 = 0.0
    pub paused: bool = false
    pub opened: u32 = 0
    pub shader: shader.Shader
}

pub fn Scene.new(reduced: bool) -> Scene fails { shader.Error } {
    Scene { card: default_card(), paused: reduced, shader: shader.load_source("christmas", SCENE_SOURCE)? }
}

pub fn Scene.advance(mut s: Scene, now: f32) {
    if !now.is_finite() || now < 0.0 { return }
    if s.last < 0.0 { s.last = now }
    let dt = std.f32.clamp(now - s.last, 0.0, 0.1)
    s.last = std.f32.max(s.last, now)
    if !s.paused {
        s.time += dt
        s.shake = std.f32.max(0.0, s.shake - dt * 0.22)
    }
}

pub fn Scene.drag(mut s: Scene, dx: f32, dy: f32) {
    if !dx.is_finite() || !dy.is_finite() { return }
    s.yaw -= std.f32.clamp(dx, -1.0, 1.0) * 4.5
    s.yaw = std.f32.rem_euclid(s.yaw + std.f32.PI, std.f32.TAU) - std.f32.PI
    s.pitch = std.f32.clamp(s.pitch + std.f32.clamp(dy, -1.0, 1.0) * 2.0, 0.08, 0.75)
}

// Actions are shared by the browser buttons, keyboard controls and tests.
pub fn Scene.act(mut s: Scene, kind: u32, value: f32) -> bool {
    match kind {
        1 => { s.shake = 1.0; s.paused = false }
        2 => s.paused = !s.paused
        3 => { s.yaw = -0.16; s.pitch = 0.23; s.zoom = 1.0 }
        4 => s.card.lights = !s.card.lights
        5 | 6 | 7 => s.opened = s.opened | (1u32 << (kind - 5))
        8 => {
            if !value.is_finite() { return false }
            s.zoom = std.f32.clamp(s.zoom + value, 0.8, 1.3)
        }
        _ => return false
    }
    true
}

pub fn Scene.param_values(s: Scene) -> Vec<shader.V> {
    [shader.vf1(s.yaw), shader.vf1(s.pitch), shader.vf1(s.zoom), shader.vf1(s.card.snow),
        shader.vf1(s.shake), shader.vint(shader.K_U, 1, if s.card.lights { 1 } else { 0 }, 0, 0, 0),
        shader.vint(shader.K_U, 1, s.card.palette, 0, 0, 0),
        shader.vint(shader.K_U, 1, s.opened, 0, 0, 0)]
}

@derive(Copy)
pub struct Camera { pub origin: math.Vec3, pub forward: math.Vec3, pub right: math.Vec3, pub up: math.Vec3 }

pub fn camera(yaw: f32, pitch: f32, zoom: f32) -> Camera {
    let target = math.Vec3.new(0.0, 1.02, 0.0)
    let cp = std.f32.cos(pitch)
    let offset = math.Vec3.new(std.f32.sin(yaw) * cp, std.f32.sin(pitch), std.f32.cos(yaw) * cp)
    let origin = target.add(offset.scale(4.65 / zoom))
    let forward = target.sub(origin).normalize_or_zero()
    let right = forward.cross(math.Vec3.Y).normalize_or_zero()
    Camera { origin, forward, right, up: right.cross(forward) }
}

pub fn gift_center(i: u32) -> math.Vec3 {
    match i {
        0 => math.Vec3.new(-0.48, 0.28, 0.60)
        1 => math.Vec3.new(-0.04, 0.255, 0.74)
        _ => math.Vec3.new(0.40, 0.24, 0.61)
    }
}

pub fn gift_size(i: u32) -> math.Vec3 {
    match i {
        0 => math.Vec3.new(0.15, 0.16, 0.145)
        1 => math.Vec3.new(0.145, 0.13, 0.14)
        _ => math.Vec3.new(0.16, 0.115, 0.14)
    }
}

pub fn axis_interval(origin: f32, direction: f32, lo: f32, hi: f32) -> (f32, f32) {
    if direction.abs() < 0.000001 {
        if origin < lo || origin > hi { return (100.0, -100.0) }
        return (-100.0, 100.0)
    }
    let a = (lo - origin) / direction
    let b = (hi - origin) / direction
    (std.f32.min(a, b), std.f32.max(a, b))
}

pub fn box_hit(ro: math.Vec3, rd: math.Vec3, center: math.Vec3, size: math.Vec3) -> f32 {
    let (ax, bx) = axis_interval(ro.x, rd.x, center.x - size.x, center.x + size.x)
    let (ay, by) = axis_interval(ro.y, rd.y, center.y - size.y, center.y + size.y)
    let (az, bz) = axis_interval(ro.z, rd.z, center.z - size.z, center.z + size.z)
    let enter = std.f32.max(ax, std.f32.max(ay, az))
    let leave = std.f32.min(bx, std.f32.min(by, bz))
    if enter > 0.001 && leave >= enter { enter } else { 100.0 }
}

pub fn cone_hit(ro: math.Vec3, rd: math.Vec3, center: math.Vec3, radius: f32, height: f32) -> f32 {
    let p = ro.sub(center)
    let q = height - p.y
    let k = radius / height
    let a = rd.x * rd.x + rd.z * rd.z - k * k * rd.y * rd.y
    let b = p.x * rd.x + p.z * rd.z + k * k * q * rd.y
    let c = p.x * p.x + p.z * p.z - k * k * q * q
    let disc = b * b - a * c
    let hit: f32 = 100.0
    if disc >= 0.0 && a.abs() > 0.000001 {
        let root = std.f32.sqrt(disc)
        let t0 = (-b - root) / a
        let t1 = (-b + root) / a
        let y0 = p.y + t0 * rd.y
        let y1 = p.y + t1 * rd.y
        if t0 > 0.001 && y0 >= 0.0 && y0 <= height { hit = t0 }
        if t1 > 0.001 && y1 >= 0.0 && y1 <= height { hit = std.f32.min(hit, t1) }
    }
    if rd.y.abs() > 0.000001 {
        let cap = -p.y / rd.y
        let x = p.x + cap * rd.x
        let z = p.z + cap * rd.z
        if cap > 0.001 && x * x + z * z <= radius * radius { hit = std.f32.min(hit, cap) }
    }
    hit
}

pub fn pick(s: Scene, x: f32, y: f32, width: f32, height: f32) -> u32 {
    if !x.is_finite() || !y.is_finite() || !width.is_finite() || !height.is_finite()
        || width <= 0.0 || height <= 0.0 || x < 0.0 || x > width || y < 0.0 || y > height {
        return 0
    }
    let cam = camera(s.yaw, s.pitch, s.zoom)
    let sx = (x / width * 2.0 - 1.0) * width / height
    let sy = 1.0 - y / height * 2.0
    let rd = cam.forward.scale(2.4).add(cam.right.scale(sx)).add(cam.up.scale(sy)).normalize_or_zero()
    let closest: f32 = 100.0
    let picked: u32 = 0
    for i in 0u32..3u32 {
        let t = box_hit(cam.origin, rd, gift_center(i), gift_size(i))
        if t < closest { closest = t; picked = i + 1 }
    }
    // The cabin and tree block clicks on presents behind them.
    if box_hit(cam.origin, rd, math.Vec3.new(0.47, 0.34, -0.24), math.Vec3.new(0.27, 0.225, 0.25)) < closest {
        return 0
    }
    if cone_hit(cam.origin, rd, math.Vec3.new(-0.35, 0.19, -0.08), 0.57, 0.90) < closest
        || cone_hit(cam.origin, rd, math.Vec3.new(-0.35, 0.69, -0.08), 0.43, 0.77) < closest
        || cone_hit(cam.origin, rd, math.Vec3.new(-0.35, 1.15, -0.08), 0.30, 0.68) < closest {
        return 0
    }
    picked
}

pub fn project(s: Scene, i: u32, width: f32, height: f32) -> math.Vec2 {
    let cam = camera(s.yaw, s.pitch, s.zoom)
    let p = gift_center(i).sub(cam.origin)
    let depth = p.dot(cam.forward)
    math.Vec2.new((p.dot(cam.right) * 2.4 / depth * height / width + 1.0) * width * 0.5,
        (1.0 - p.dot(cam.up) * 2.4 / depth) * height * 0.5)
}

// The fallback uses deterministic particles, also calculated in compiled Blood.
pub fn snow_position(i: u32, time: f32, shake: f32, seed: u32) -> math.Vec2 {
    let x = std.f32.rem_euclid(i.to_f32() * 0.6180339 + seed.to_f32() * 0.0137, 1.0)
    let speed = 0.035 + std.f32.rem_euclid(i.to_f32() * 0.4142135, 1.0) * 0.045
    let y = std.f32.rem_euclid(i.to_f32() * 0.7548777 + time * speed + shake * x, 1.0)
    math.Vec2.new(x + std.f32.sin(time * 0.3 + i.to_f32()) * 0.025 * (1.0 + shake * 3.0), y)
}
```
<!-- END SOURCE: model.blood -->
