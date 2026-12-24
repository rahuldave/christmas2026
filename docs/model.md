---
title: Store the card and move the camera
---

`model.blood` holds the card and scene state. The browser asks Blood to change that state through exported functions. JavaScript does not calculate the camera or decide which present a click hits.

## Keep the card separate from the moving scene

`Card` contains the names, greeting, three messages, colour theme, snow amount, lights, scene seed, and music choice. The seed is a number that makes the snow pattern repeat. A shared link saves the `Card` values.

`Scene` adds the camera angles, zoom, animation time, shake strength, pause flag, and opened presents. Those values change while the recipient explores the globe. They are not included in the shared link.

`Card.music` is 0 for no music, 1 for **Jingle Bells**, or 2 for **Silent Night**. Its default is 0. It stores the choice; the browser's [music player](music.md) holds the current playback state. Each recipient starts with playback stopped.

`@derive(std.Json)` asks Blood to make the JSON reader and writer for `Card`. JSON is the text format used to move the fields between Blood and JavaScript. For Rust users, a similar task often uses Serde's derive attributes. Blood's JSON support comes from its standard library.

## Check input before storing it

`text_fits` counts Unicode code points, the individual numbered values used to represent text. It does not count UTF-8 bytes or whole visible emoji sequences. A combined emoji can count as several code points. `valid_card` checks the text lengths, required names, and scene choices. It also rejects non-finite numbers, such as a snow amount that is not a number.

| Field | Accepted value |
|---|---|
| Recipient and sender | Nonblank text, up to 64 code points each |
| Greeting | Up to 280 code points |
| Each present message | Up to 240 code points |
| Palette | 0, 1, or 2 |
| Snow | A finite number from 0 to 1 |
| Seed | An integer from 0 to 65,535 |
| Music | 0, 1, or 2 |

The browser checks the form too. Blood repeats the checks because callers can invoke Wasm functions without using the form.

## Change state through small functions

`Scene.advance` updates the animation clock. It ignores invalid or backwards timestamps and limits one step to 0.1 seconds. The limit prevents a large jump when a hidden tab becomes visible again.

`Scene.drag` changes the camera angles. It wraps the horizontal angle around a full turn and limits the vertical angle. The limits keep the camera above the base and outside the globe.

`Scene.act` handles the buttons and keyboard actions:

| Action number | Result |
|---|---|
| 1 | Shake the snow and resume motion |
| 2 | Toggle pause |
| 3 | Reset the camera |
| 4 | Toggle the lights |
| 5, 6, 7 | Mark a present as opened |
| 8 | Change zoom within its limits |

The opened flags use one bit per present. Opening the first and third presents gives the value 5, because their bits have values 1 and 4. Opening a present twice leaves its bit set.

The `mut s` parameter gives the function exclusive access to change the scene, called a mutable borrow. For Rust users, it plays a role similar to `&mut Scene`. Blood does not use Rust's `let mut` syntax for local variables.

## Find the camera and the clicked present

`camera` uses Blood's first-party `math.Vec3` type for points and directions in three dimensions. It returns the camera position and three perpendicular directions. The shader uses the same camera formula.

`project` maps a present's centre to a point on the canvas. `pick` performs the reverse task for a click. It constructs a line, called a ray, from the camera through the clicked pixel. It then finds the nearest present box that the ray reaches.

`axis_interval` and `box_hit` calculate where that line enters and leaves a box. A ray parallel to one side needs a separate check to avoid division by zero. `cone_hit` checks the tree cones, so the tree and cabin block clicks on presents behind them. Present buttons remain available beside the greeting.

`snow_position` gives repeatable particle positions to the simpler Canvas scene. The 3D shader calculates its own snow positions in both WebGPU and WebGL 2. All drawing paths use Blood's scene clock and shake strength.

## Read the complete model

The listing below is copied from the file used by the build. [Download model.blood](source/model.blood.txt).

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
        music: 0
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
