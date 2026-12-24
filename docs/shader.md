---
title: Draw the winter scene
---

A shader calculates pixel colours. The authored shader is `scene.wgsl`. WGSL is the shader language WebGPU accepts. WebGPU is a browser interface for graphics. Blood's shader package reads WGSL and adds the code needed to call it.

This globe uses simple mathematical shapes. For each pixel, the shader follows a line from the camera into the scene and finds the nearest shape. It does not load a model made from thousands of triangles.

Build it with `npm run build` and try it in the [live scene controls](renderer.md#try-the-scene-controls). The [run page](run.md) explains how to open your local build.

## Send settings to the shader

The `Params` structure declares the values the scene can change:

<!-- SNIPPET: scene.wgsl -->
```wgsl
struct Params {
  // @angle default(-0.16)
  yaw: f32,
  // @range(0.08, 0.75) default(0.23)
  pitch: f32,
  // @range(0.8, 1.3) default(1.0)
  zoom: f32,
  // @range(0, 1) default(0.55)
  snow: f32,
  // @range(0, 1) default(0)
  shake: f32,
  // @bool default(true)
  lights: u32,
  // @enum(evergreen, cranberry, blue) default(evergreen)
  palette: u32,
  // @hidden default(0)
  opened: u32,
```
<!-- END SNIPPET: scene.wgsl -->

`yaw`, `pitch`, and `zoom` control the camera. `snow` and `shake` affect the flakes. The remaining fields choose the lights, colour theme, and opened presents.

The `// @...` comments describe controls and defaults to Blood's shader reader. For example, `@range(0, 1)` gives the allowed snow range. `@hidden` keeps `opened` out of the generated controls.

Blood supplies matching values in the same order:

<!-- SNIPPET: model.blood -->
```blood
pub fn Scene.param_values(s: Scene) -> Vec<shader.V> {
    [shader.vf1(s.yaw), shader.vf1(s.pitch), shader.vf1(s.zoom), shader.vf1(s.card.snow),
        shader.vf1(s.shake), shader.vint(shader.K_U, 1, if s.card.lights { 1 } else { 0 }, 0, 0, 0),
        shader.vint(shader.K_U, 1, s.card.palette, 0, 0, 0),
        shader.vint(shader.K_U, 1, s.opened, 0, 0, 0)]
}
```
<!-- END SNIPPET: model.blood -->

`shader.vf1` describes one fractional number. `shader.vint` describes an integer value. The layout specifies where each value belongs in a block of bytes. These helpers place the values there without JavaScript calculating the positions.

`shade` is called for a pixel. It builds the same camera as the [Blood model](model.md#find-the-camera-and-the-clicked-present):

<!-- SNIPPET: scene.wgsl -->
```wgsl
fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let ratio = frame.resolution.x / frame.resolution.y;
  let screen = (uv * 2.0 - 1.0) * vec2f(ratio, -1.0);
  let look_at = vec3f(0.0, 1.02, 0.0);
  let cp = cos(params.pitch);
  let ro = look_at + vec3f(sin(params.yaw) * cp, sin(params.pitch), cos(params.yaw) * cp) * (4.65 / params.zoom);
  let forward = normalize(look_at - ro);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);
  let rd = normalize(forward * 2.4 + screen.x * right + screen.y * up);
```
<!-- END SNIPPET: scene.wgsl -->

`uv` gives a position across the image from 0 to 1. `ratio` keeps the globe's shape correct in a wide or tall canvas. `ro` is the camera position and `rd` is the direction through this pixel. Those short names are used throughout the shape calculations.

## Build the scene from shapes

Each hit function returns a distance along that line. A value of 100 means a miss, far beyond this small scene. `trace` keeps the nearest distance and an object number:

<!-- SNIPPET: scene.wgsl -->
```wgsl
fn trace(ro: vec3f, rd: vec3f) -> vec2f {
  var hit = vec2f(100.0, 0.0);
  hit = nearest(hit, cylinder_hit(ro, rd, 1.10, -0.20, 0.015), 1.0);
  hit = nearest(hit, cylinder_hit(ro, rd, 1.125, -0.045, 0.015), 2.0);
  hit = nearest(hit, cylinder_hit(ro, rd, 1.06, 0.015, 0.115), 3.0);
  hit = nearest(hit, cone_hit(ro, rd, vec3f(-0.35, 0.19, -0.08), 0.57, 0.90), 4.0);
  hit = nearest(hit, cone_hit(ro, rd, vec3f(-0.35, 0.69, -0.08), 0.43, 0.77), 5.0);
  hit = nearest(hit, cone_hit(ro, rd, vec3f(-0.35, 1.15, -0.08), 0.30, 0.68), 6.0);
  hit = nearest(hit, box_hit(ro, rd, vec3f(0.47, 0.34, -0.24), vec3f(0.27, 0.225, 0.25)), 7.0);
  hit = nearest(hit, roof_hit(ro, rd, -1.0), 8.0);
  hit = nearest(hit, roof_hit(ro, rd, 1.0), 9.0);
  hit = nearest(hit, box_hit(ro, rd, vec3f(0.65, 0.76, -0.35), vec3f(0.048, 0.16, 0.055)), 10.0);
```
<!-- END SNIPPET: scene.wgsl -->

The first cylinders make the base and ground. Three cones make the tree. A box makes the cabin, and two tilted boxes make its roof. The last box here is its chimney.

The `nearest` helper keeps the closer of two candidates:

<!-- SNIPPET: scene.wgsl -->
```wgsl
fn nearest(a: vec2f, distance: f32, id: f32) -> vec2f {
  return select(a, vec2f(distance, id), distance < a.x);
}
```
<!-- END SNIPPET: scene.wgsl -->

`a.x` holds the current distance. The returned pair contains the new distance and object number only when the candidate is closer. That number later selects the object's colour.

The presents use the same loop and positions as the picking model:

<!-- SNIPPET: scene.wgsl -->
```wgsl
  for (var i = 0u; i < 3u; i++) {
    hit = nearest(hit, box_hit(ro, rd, gift_center(i), gift_size(i)), 20.0 + f32(i));
  }
  return hit;
}
```
<!-- END SNIPPET: scene.wgsl -->

Numbers 20, 21, and 22 identify the presents. Moving one requires changing both the shader and the corresponding Blood position so the visible box and its click area still agree.

`shade` then colours the nearest surface:

<!-- SNIPPET: scene.wgsl -->
```wgsl
  let hit = trace(ro, rd);
  var color = background;
  if (hit.x < 99.0) {
    let p = ro + rd * hit.x;
    color = surface_color(p, normal_at(p, hit.y), hit.y, rd);
  }
```
<!-- END SNIPPET: scene.wgsl -->

`p` is the hit point. `normal_at` gives the direction facing out of the surface, which `surface_color` uses to calculate light and shade.

The lighting calculation combines the surface colour with sky light, shine, and light from bulbs or windows:

<!-- SNIPPET: scene.wgsl -->
```wgsl
  let sun = normalize(vec3f(-0.6, 1.0, 1.4));
  let diffuse = max(0.0, dot(n, sun));
  let sky = 0.40 + 0.12 * n.y;
  var color = base * (sky + diffuse * 0.62);
  let shine = pow(max(0.0, dot(reflect(-sun, n), -rd)), 40.0);
  color += vec3f(0.14, 0.12, 0.09) * shine;
  color += emission;
```
<!-- END SNIPPET: scene.wgsl -->

The dot product measures how much the surface faces the light. `sky` adds gentle light even on the shaded side. `shine` adds a bright reflection, and `emission` adds light from bulbs or windows.

The tree's bulbs only add light when the card asks for it:

<!-- SNIPPET: scene.wgsl -->
```wgsl
    if (params.lights != 0u) {
      let twinkle = 0.8 + 0.2 * sin(frame.time * 1.7 + p.y * 21.0);
      emission = vec3f(1.0, 0.58, 0.19) * bulbs * twinkle * 1.9;
    }
```
<!-- END SNIPPET: scene.wgsl -->

`frame.time` makes them twinkle. Pause the globe and the twinkle stops because Blood stops advancing that time.

## Add snow and glass

The shader considers at most 64 small spheres for snow:

<!-- SNIPPET: scene.wgsl -->
```wgsl
  // Snow is a small set of spheres. It shares the camera and depth of the solid scene.
  for (var i = 0u; i < 64u; i++) {
    let index = f32(i);
    let random = hash33(vec3f(index + frame.seed, index * 1.7, 12.0));
    let count = 12.0 + params.snow * 52.0;
    if (index < count && params.snow > 0.001) {
      let speed = 0.12 + random.z * 0.13;
      let y = fract(random.y - frame.time * speed * 0.18 + params.shake * random.x) * 2.2 + 0.15;
      let a = random.x * TAU + frame.time * 0.08 + params.shake * sin(index) * 2.0;
      let radius = sqrt(random.z) * 0.91;
      let center = vec3f(cos(a) * radius, y, sin(a) * radius);
```
<!-- END SNIPPET: scene.wgsl -->

The seed and flake number choose repeatable starting values. `count` ranges from 12 to 64, but a snow setting near zero skips them all. Time moves the flakes. Shake changes their height and angle.

Each visible flake must sit inside the globe and in front of the solid object behind it:

<!-- SNIPPET: scene.wgsl -->
```wgsl
      if (length(center - vec3f(0.0, 1.18, 0.0)) < 1.23) {
        let t = sphere_hit(ro, rd, center, 0.009 + random.z * 0.009);
        if (t < hit.x) { color = mix(color, vec3f(0.85, 0.91, 0.95), 0.90); }
      }
    }
  }
```
<!-- END SNIPPET: scene.wgsl -->

`t < hit.x` is that depth check. It stops a flake behind the cabin from being painted over the cabin.

The glass begins with another sphere hit:

<!-- SNIPPET: scene.wgsl -->
```wgsl
  // The glass is a clear shell with edge light and two broad studio reflections.
  let glass_t = sphere_hit(ro, rd, vec3f(0.0, 1.18, 0.0), 1.30);
  if (glass_t < 99.0 && (hit.x > glass_t || hit.y > 2.5)) {
    let p = ro + rd * glass_t;
    let n = normalize(p - vec3f(0.0, 1.18, 0.0));
    let rim = pow(1.0 - max(0.0, dot(n, -rd)), 3.0);
    let reflected = reflect(rd, n);
```
<!-- END SNIPPET: scene.wgsl -->

The surface direction `n` and viewing direction `rd` give `rim`, which brightens the edge. The remaining glass code adds two broad reflections. The effect gives the glass a clear shell without bending the view through its volume.

The final colour is converted for display:

<!-- SNIPPET: scene.wgsl -->
```wgsl
  // Keep the scene in the same display colour space as the surrounding page.
  color = linear_to_srgb(color);
  color += vec3f(grain(px, 0.004));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
```
<!-- END SNIPPET: scene.wgsl -->

The result contains red, green, blue, and opacity. Opacity 1 makes the pixel fully opaque, and a little grain softens the perfectly smooth image.

Blood can also calculate shader pixels on the CPU, the computer's main processor. That renderer permits at most 256 loop steps per pixel. Calculating shape hits directly and limiting the snow loop keep this scene within that limit.

The project uses a small scene renderer. It has no general loader for 3D models made from triangles and no full simulation of materials' physical properties.

## Prepare the browser and Metal versions

`main.blood` runs on the build machine. It loads the same shader source used by the Wasm program:

<!-- SNIPPET: main.blood -->
```blood
pub fn main() needs { std.sys.Fs, std.sys.Stdio } fails { std.sys.IoError, shader.Error } {
    let sh = shader.load_source("christmas", SCENE_SOURCE)?
    let values = shader.default_values(sh.schema)
    let texts: Vec<str> = [p.default.clone() for p in sh.schema.params]
    std.sys.write_text("web/scene.wgsl", sh.wgsl)?
    std.sys.write_text("web/scene.metal", sh.msl()?)?
    std.sys.write_text("web/shader.json", shader.controls_json(sh, values, texts))?
```
<!-- END SNIPPET: main.blood -->

`needs` lists the host services this program may use. Here, those services are files and terminal output. `fails` lists the failures it can pass back. Each `?` stops the program if that operation fails.

`sh.wgsl` is the assembled browser shader. `sh.msl()` produces Metal source for Apple's graphics system. `controls_json` writes the control descriptions used to inspect the shader. Producing Metal source does not mean this project runs a native Metal window.

The program also makes a tiny reference picture on the CPU:

<!-- SNIPPET: main.blood -->
```blood
    let rgba: Vec<u8> = []
    sh.render_frame(values, shader.frame_values(8, 8, 0.0, 1.0, 0.5, 0.5, 26.0), mut rgba)?
    std.sys.Fs.write("build/reference.rgba", rgba)?
    std.sys.Stdio.write_out("Prepared WGSL, Metal, controls, and an 8 by 8 CPU reference.\n")?
```
<!-- END SNIPPET: main.blood -->

That file has 8 by 8 pixels, with four bytes per pixel. The browser tests draw the same settings on the graphics hardware and compare the results.

The build translates the assembled WGSL for WebGL 2, another browser graphics interface. The [translation chapter](build.md#translate-the-shader-for-webgl-2) explains the coordinate adjustment that keeps both 3D pictures aligned.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### main.blood

[Download main.blood](source/main.blood.txt).

<!-- SOURCE: main.blood -->
```blood
namespace christmas

pub fn main() needs { std.sys.Fs, std.sys.Stdio } fails { std.sys.IoError, shader.Error } {
    let sh = shader.load_source("christmas", SCENE_SOURCE)?
    let values = shader.default_values(sh.schema)
    let texts: Vec<str> = [p.default.clone() for p in sh.schema.params]
    std.sys.write_text("web/scene.wgsl", sh.wgsl)?
    std.sys.write_text("web/scene.metal", sh.msl()?)?
    std.sys.write_text("web/shader.json", shader.controls_json(sh, values, texts))?
    let rgba: Vec<u8> = []
    sh.render_frame(values, shader.frame_values(8, 8, 0.0, 1.0, 0.5, 0.5, 26.0), mut rgba)?
    std.sys.Fs.write("build/reference.rgba", rgba)?
    std.sys.Stdio.write_out("Prepared WGSL, Metal, controls, and an 8 by 8 CPU reference.\n")?
}
```
<!-- END SOURCE: main.blood -->

### scene.wgsl

[Download scene.wgsl](source/scene.wgsl.txt).

<!-- SOURCE: scene.wgsl -->
```wgsl
// @shader name("A little Christmas") tags(animated, christmas)
// @about("A small winter world in a glass snow globe.")
struct Params {
  // @angle default(-0.16)
  yaw: f32,
  // @range(0.08, 0.75) default(0.23)
  pitch: f32,
  // @range(0.8, 1.3) default(1.0)
  zoom: f32,
  // @range(0, 1) default(0.55)
  snow: f32,
  // @range(0, 1) default(0)
  shake: f32,
  // @bool default(true)
  lights: u32,
  // @enum(evergreen, cranberry, blue) default(evergreen)
  palette: u32,
  // @hidden default(0)
  opened: u32,
}

// Each intersection returns a distance along a camera ray. A miss is far away.
fn sphere_hit(ro: vec3f, rd: vec3f, center: vec3f, radius: f32) -> f32 {
  let p = ro - center;
  let b = dot(p, rd);
  let d = b * b - dot(p, p) + radius * radius;
  if (d < 0.0) { return 100.0; }
  let t = -b - sqrt(d);
  if (t > 0.001) { return t; }
  let back = -b + sqrt(d);
  return select(100.0, back, back > 0.001);
}

fn box_hit(ro: vec3f, rd: vec3f, center: vec3f, size: vec3f) -> f32 {
  // The camera never looks exactly along an axis after this small, signed guard.
  let safe = select(vec3f(-0.000001), vec3f(0.000001), rd >= vec3f(0.0));
  let dir = select(rd, safe, abs(rd) < vec3f(0.000001));
  let lo = (center - size - ro) / dir;
  let hi = (center + size - ro) / dir;
  let a = min(lo, hi);
  let b = max(lo, hi);
  let enter = max(a.x, max(a.y, a.z));
  let leave = min(b.x, min(b.y, b.z));
  return select(100.0, enter, enter > 0.001 && leave >= enter);
}

fn cone_hit(ro: vec3f, rd: vec3f, center: vec3f, radius: f32, height: f32) -> f32 {
  let p = ro - center;
  let q = height - p.y;
  let k = radius / height;
  let a = dot(rd.xz, rd.xz) - k * k * rd.y * rd.y;
  let b = dot(p.xz, rd.xz) + k * k * q * rd.y;
  let c = dot(p.xz, p.xz) - k * k * q * q;
  let disc = b * b - a * c;
  var hit = 100.0;
  if (disc >= 0.0 && abs(a) > 0.000001) {
    let root = sqrt(disc);
    let t0 = (-b - root) / a;
    let t1 = (-b + root) / a;
    let y0 = p.y + t0 * rd.y;
    let y1 = p.y + t1 * rd.y;
    if (t0 > 0.001 && y0 >= 0.0 && y0 <= height) { hit = t0; }
    if (t1 > 0.001 && y1 >= 0.0 && y1 <= height) { hit = min(hit, t1); }
  }
  if (abs(rd.y) > 0.000001) {
    let cap = -p.y / rd.y;
    if (cap > 0.001 && length(p.xz + cap * rd.xz) <= radius) { hit = min(hit, cap); }
  }
  return hit;
}

fn cylinder_hit(ro: vec3f, rd: vec3f, radius: f32, bottom: f32, top: f32) -> f32 {
  let a = dot(rd.xz, rd.xz);
  let b = dot(ro.xz, rd.xz);
  let c = dot(ro.xz, ro.xz) - radius * radius;
  let disc = b * b - a * c;
  var hit = 100.0;
  if (disc >= 0.0 && a > 0.000001) {
    let t = (-b - sqrt(disc)) / a;
    let y = ro.y + rd.y * t;
    if (t > 0.001 && y >= bottom && y <= top) { hit = t; }
  }
  if (abs(rd.y) > 0.000001) {
    let t = (top - ro.y) / rd.y;
    if (t > 0.001 && length(ro.xz + rd.xz * t) <= radius) { hit = min(hit, t); }
  }
  return hit;
}

fn nearest(a: vec2f, distance: f32, id: f32) -> vec2f {
  return select(a, vec2f(distance, id), distance < a.x);
}

fn rotate_z(p: vec3f, angle: f32) -> vec3f {
  return vec3f(rot2(p.xy, angle), p.z);
}

fn roof_hit(ro: vec3f, rd: vec3f, side: f32) -> f32 {
  let center = vec3f(0.47 + side * 0.145, 0.64, -0.24);
  let angle = side * 0.64;
  return box_hit(rotate_z(ro - center, angle), rotate_z(rd, angle), vec3f(0.0), vec3f(0.20, 0.032, 0.30));
}

fn gift_center(i: u32) -> vec3f {
  if (i == 0u) { return vec3f(-0.48, 0.28, 0.60); }
  if (i == 1u) { return vec3f(-0.04, 0.255, 0.74); }
  return vec3f(0.40, 0.24, 0.61);
}

fn gift_size(i: u32) -> vec3f {
  if (i == 0u) { return vec3f(0.15, 0.16, 0.145); }
  if (i == 1u) { return vec3f(0.145, 0.13, 0.14); }
  return vec3f(0.16, 0.115, 0.14);
}

fn trace(ro: vec3f, rd: vec3f) -> vec2f {
  var hit = vec2f(100.0, 0.0);
  hit = nearest(hit, cylinder_hit(ro, rd, 1.10, -0.20, 0.015), 1.0);
  hit = nearest(hit, cylinder_hit(ro, rd, 1.125, -0.045, 0.015), 2.0);
  hit = nearest(hit, cylinder_hit(ro, rd, 1.06, 0.015, 0.115), 3.0);
  hit = nearest(hit, cone_hit(ro, rd, vec3f(-0.35, 0.19, -0.08), 0.57, 0.90), 4.0);
  hit = nearest(hit, cone_hit(ro, rd, vec3f(-0.35, 0.69, -0.08), 0.43, 0.77), 5.0);
  hit = nearest(hit, cone_hit(ro, rd, vec3f(-0.35, 1.15, -0.08), 0.30, 0.68), 6.0);
  hit = nearest(hit, box_hit(ro, rd, vec3f(0.47, 0.34, -0.24), vec3f(0.27, 0.225, 0.25)), 7.0);
  hit = nearest(hit, roof_hit(ro, rd, -1.0), 8.0);
  hit = nearest(hit, roof_hit(ro, rd, 1.0), 9.0);
  hit = nearest(hit, box_hit(ro, rd, vec3f(0.65, 0.76, -0.35), vec3f(0.048, 0.16, 0.055)), 10.0);
  let star = vec3f(-0.35, 1.89, -0.08);
  hit = nearest(hit, box_hit(ro, rd, star, vec3f(0.032, 0.145, 0.032)), 11.0);
  hit = nearest(hit, box_hit(ro, rd, star, vec3f(0.11, 0.032, 0.032)), 11.0);
  hit = nearest(hit, box_hit(rotate_z(ro - star, 0.78), rotate_z(rd, 0.78), vec3f(0.0), vec3f(0.025, 0.10, 0.025)), 11.0);
  hit = nearest(hit, box_hit(rotate_z(ro - star, -0.78), rotate_z(rd, -0.78), vec3f(0.0), vec3f(0.025, 0.10, 0.025)), 11.0);
  for (var i = 0u; i < 3u; i++) {
    hit = nearest(hit, box_hit(ro, rd, gift_center(i), gift_size(i)), 20.0 + f32(i));
  }
  return hit;
}

fn box_normal(p: vec3f, size: vec3f) -> vec3f {
  let q = abs(p / size);
  if (q.x > q.y && q.x > q.z) { return vec3f(sign(p.x), 0.0, 0.0); }
  if (q.y > q.z) { return vec3f(0.0, sign(p.y), 0.0); }
  return vec3f(0.0, 0.0, sign(p.z));
}

fn normal_at(p: vec3f, id: f32) -> vec3f {
  if (id < 4.0) {
    let top = select(0.015, 0.115, id > 2.5);
    if (abs(p.y - top) < 0.002) { return vec3f(0.0, 1.0, 0.0); }
    return normalize(vec3f(p.x, 0.0, p.z));
  }
  if (id < 7.0) {
    var base = 0.19;
    var height = 0.90;
    var radius = 0.57;
    if (id > 4.5) { base = 0.69; height = 0.77; radius = 0.43; }
    if (id > 5.5) { base = 1.15; height = 0.68; radius = 0.30; }
    let q = base + height - p.y;
    let k = radius / height;
    return normalize(vec3f(p.x + 0.35, k * k * q, p.z + 0.08));
  }
  if (id < 7.5) { return box_normal(p - vec3f(0.47, 0.34, -0.24), vec3f(0.27, 0.225, 0.25)); }
  if (id < 9.5) {
    let side = select(-1.0, 1.0, id > 8.5);
    return vec3f(side * sin(0.64), cos(0.64), 0.0);
  }
  if (id < 10.5) { return box_normal(p - vec3f(0.65, 0.76, -0.35), vec3f(0.048, 0.16, 0.055)); }
  if (id < 11.5) { return normalize(p - vec3f(-0.35, 1.89, -0.08) + vec3f(0.0, 0.01, 0.05)); }
  let i = u32(id - 20.0);
  return box_normal(p - gift_center(i), gift_size(i));
}

fn pine_color() -> vec3f {
  if (params.palette == 1u) { return vec3f(0.075, 0.19, 0.145); }
  if (params.palette == 2u) { return vec3f(0.08, 0.24, 0.27); }
  return vec3f(0.045, 0.24, 0.17);
}

fn gift_color(i: u32) -> vec3f {
  if (i == 0u) {
    if (params.palette == 2u) { return vec3f(0.24, 0.40, 0.56); }
    return vec3f(0.57, 0.11, 0.15);
  }
  if (i == 1u) { return vec3f(0.83, 0.66, 0.35); }
  return pine_color() * 1.4;
}

fn surface_color(p: vec3f, n: vec3f, id: f32, rd: vec3f) -> vec3f {
  var base = vec3f(0.82, 0.90, 0.94);
  var emission = vec3f(0.0);
  if (id < 1.5) {
    let grain = sin(p.y * 200.0 + 1.6 * sin(atan2(p.z, p.x) * 9.0));
    base = mix(vec3f(0.17, 0.075, 0.045), vec3f(0.34, 0.18, 0.095), 0.5 + 0.5 * grain);
  } else if (id < 2.5) {
    base = vec3f(0.64, 0.44, 0.20);
  } else if (id > 3.5 && id < 6.5) {
    let angle = atan2(p.z + 0.08, p.x + 0.35);
    let needles = 0.9 + 0.1 * sin(angle * 65.0 + p.y * 45.0);
    base = pine_color() * needles;
    let snow_line = smoothstep(0.72, 0.92, sin(angle * 7.0 + p.y * 19.0));
    base = mix(base, vec3f(0.79, 0.88, 0.90), snow_line * 0.65);
    let spiral = abs(sin(angle * 2.0 + p.y * 18.0));
    let beads = pow(max(0.0, cos(angle * 12.0 - p.y * 8.0)), 12.0);
    let bulbs = (1.0 - smoothstep(0.04, 0.14, spiral)) * beads;
    if (params.lights != 0u) {
      let twinkle = 0.8 + 0.2 * sin(frame.time * 1.7 + p.y * 21.0);
      emission = vec3f(1.0, 0.58, 0.19) * bulbs * twinkle * 1.9;
    }
  } else if (id > 6.5 && id < 7.5) {
    base = vec3f(0.26, 0.115, 0.09) * (0.85 + 0.15 * sin(p.y * 95.0));
    if (n.z > 0.5 && abs(p.x - 0.47) < 0.18 && p.y > 0.28 && p.y < 0.49) {
      base = vec3f(0.34, 0.20, 0.11);
      let pane = abs(p.x - 0.47) > 0.013 && abs(p.y - 0.385) > 0.012;
      if (pane && params.lights != 0u) { emission = vec3f(1.0, 0.54, 0.16) * 1.4; }
    }
    if (n.x > 0.5 && abs(p.z + 0.24) < 0.12 && p.y > 0.27 && p.y < 0.48 && params.lights != 0u) {
      emission = vec3f(1.0, 0.52, 0.16) * 1.1;
    }
  } else if (id > 9.5 && id < 10.5) {
    base = vec3f(0.31, 0.16, 0.13);
  } else if (id > 10.5 && id < 11.5) {
    base = vec3f(0.95, 0.64, 0.20);
    if (params.lights != 0u) { emission = base * 0.8; }
  } else if (id > 19.5) {
    let i = u32(id - 20.0);
    let q = p - gift_center(i);
    base = gift_color(i);
    let ribbon = (abs(q.x) < 0.023 || abs(q.z) < 0.023) && n.y > 0.5;
    let side_ribbon = (abs(q.x) < 0.023 && abs(n.z) > 0.5) || (abs(q.z) < 0.023 && abs(n.x) > 0.5);
    if (ribbon || side_ribbon) { base = vec3f(0.95, 0.83, 0.58); }
    if ((params.opened & (1u << i)) != 0u) { emission = vec3f(0.16, 0.095, 0.025); }
  }
  let sun = normalize(vec3f(-0.6, 1.0, 1.4));
  let diffuse = max(0.0, dot(n, sun));
  let sky = 0.40 + 0.12 * n.y;
  var color = base * (sky + diffuse * 0.62);
  let shine = pow(max(0.0, dot(reflect(-sun, n), -rd)), 40.0);
  color += vec3f(0.14, 0.12, 0.09) * shine;
  color += emission;
  // A soft pool of cabin light warms the snow in front of its windows.
  if (params.lights != 0u && id > 2.5 && id < 3.5) {
    color += vec3f(0.26, 0.105, 0.025) * exp(-length(p.xz - vec2f(0.47, 0.03)) * 4.0);
  }
  return color;
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let ratio = frame.resolution.x / frame.resolution.y;
  let screen = (uv * 2.0 - 1.0) * vec2f(ratio, -1.0);
  let look_at = vec3f(0.0, 1.02, 0.0);
  let cp = cos(params.pitch);
  let ro = look_at + vec3f(sin(params.yaw) * cp, sin(params.pitch), cos(params.yaw) * cp) * (4.65 / params.zoom);
  let forward = normalize(look_at - ro);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);
  let rd = normalize(forward * 2.4 + screen.x * right + screen.y * up);

  var background = mix(vec3f(0.006, 0.0168, 0.0284), vec3f(0.012, 0.029, 0.039), exp(-dot(screen, screen) * 1.1));
  let floor_t = (-0.23 - ro.y) / rd.y;
  if (floor_t > 0.0) {
    let floor_p = ro + rd * floor_t;
    let shadow = exp(-dot(floor_p.xz, floor_p.xz) * 0.85);
    background *= 1.0 - shadow * 0.65;
    background += vec3f(0.10, 0.065, 0.030) * exp(-dot(floor_p.xz, floor_p.xz) * 2.5) * 0.2;
  }
  let grid = floor(px / (40.0 * frame.dpr));
  let spark = hash22(grid + vec2f(frame.seed, 0.0));
  let local = fract(px / (40.0 * frame.dpr));
  let point = exp(-length((local - spark) * 40.0) * 3.0) * step(0.91, hash12(grid));
  background += vec3f(0.34, 0.36, 0.31) * point;

  let hit = trace(ro, rd);
  var color = background;
  if (hit.x < 99.0) {
    let p = ro + rd * hit.x;
    color = surface_color(p, normal_at(p, hit.y), hit.y, rd);
  }

  // Snow is a small set of spheres. It shares the camera and depth of the solid scene.
  for (var i = 0u; i < 64u; i++) {
    let index = f32(i);
    let random = hash33(vec3f(index + frame.seed, index * 1.7, 12.0));
    let count = 12.0 + params.snow * 52.0;
    if (index < count && params.snow > 0.001) {
      let speed = 0.12 + random.z * 0.13;
      let y = fract(random.y - frame.time * speed * 0.18 + params.shake * random.x) * 2.2 + 0.15;
      let a = random.x * TAU + frame.time * 0.08 + params.shake * sin(index) * 2.0;
      let radius = sqrt(random.z) * 0.91;
      let center = vec3f(cos(a) * radius, y, sin(a) * radius);
      if (length(center - vec3f(0.0, 1.18, 0.0)) < 1.23) {
        let t = sphere_hit(ro, rd, center, 0.009 + random.z * 0.009);
        if (t < hit.x) { color = mix(color, vec3f(0.85, 0.91, 0.95), 0.90); }
      }
    }
  }

  // The glass is a clear shell with edge light and two broad studio reflections.
  let glass_t = sphere_hit(ro, rd, vec3f(0.0, 1.18, 0.0), 1.30);
  if (glass_t < 99.0 && (hit.x > glass_t || hit.y > 2.5)) {
    let p = ro + rd * glass_t;
    let n = normalize(p - vec3f(0.0, 1.18, 0.0));
    let rim = pow(1.0 - max(0.0, dot(n, -rd)), 3.0);
    let reflected = reflect(rd, n);
    let stripe = pow(max(0.0, dot(reflected, normalize(vec3f(-1.0, 0.45, 1.1)))), 90.0);
    let soft = pow(max(0.0, dot(reflected, normalize(vec3f(0.8, 0.55, 0.6)))), 35.0);
    color = mix(color, vec3f(0.41, 0.61, 0.67), rim * 0.34);
    color += vec3f(0.47, 0.66, 0.74) * rim * 0.30;
    color += vec3f(0.82, 0.91, 0.94) * stripe * 0.23;
    color += vec3f(0.54, 0.71, 0.76) * soft * 0.075;
  }
  // Keep the scene in the same display colour space as the surrounding page.
  color = linear_to_srgb(color);
  color += vec3f(grain(px, 0.004));
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
```
<!-- END SOURCE: scene.wgsl -->
