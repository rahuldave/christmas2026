var<private> shaderIterationBudget: u32; // shader host block: the frame uniform every shader reads as `frame.`.
struct Frame {
  resolution: vec2f,
  time: f32,
  dpr: f32,
  pointer: vec2f,
  seed: f32,
  pad0: f32,
}
@group(0) @binding(0) var<uniform> frame: Frame;
// shader prelude: helpers every shader may call. Integer hashing only (pcg3d), so the GPU and
// the CPU reference agree bit for bit on the noise lattice.

const PI: f32 = 3.14159265;
const TAU: f32 = 6.28318531;

// Jarzynski & Olano, "Hash Functions for GPU Rendering" (2020).
fn pcg3d(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

fn u01(h: u32) -> f32 {
  return f32(h >> 8u) * (1.0 / 16777216.0);
}

fn cell_u(p: vec2f) -> vec2u {
  return vec2u(vec2i(floor(p)) + vec2i(32768));
}

fn hash12(p: vec2f) -> f32 {
  let h = pcg3d(vec3u(cell_u(p), 7919u));
  return u01(h.x);
}

fn hash22(p: vec2f) -> vec2f {
  let h = pcg3d(vec3u(cell_u(p), 104729u));
  return vec2f(u01(h.x), u01(h.y));
}

fn hash32(p: vec2f) -> vec3f {
  let h = pcg3d(vec3u(cell_u(p), 1299709u));
  return vec3f(u01(h.x), u01(h.y), u01(h.z));
}

fn hash11(x: f32) -> f32 {
  let h = pcg3d(vec3u(u32(i32(floor(x)) + 32768), 15485863u, 2u));
  return u01(h.x);
}

fn hash13(p: vec3f) -> f32 {
  let h = pcg3d(vec3u(vec3i(floor(p)) + vec3i(32768)));
  return u01(h.x);
}

fn hash33(p: vec3f) -> vec3f {
  let h = pcg3d(vec3u(vec3i(floor(p)) + vec3i(32768)) ^ vec3u(0x9e3779b9u));
  return vec3f(u01(h.x), u01(h.y), u01(h.z));
}

// Value noise, 0..1, quintic fade.
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let d = hash12(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn grad2(i: vec2f, f: vec2f) -> f32 {
  let a = hash12(i) * TAU;
  return dot(vec2f(cos(a), sin(a)), f);
}

// Gradient noise, about -0.7..0.7, quintic fade.
fn gnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = grad2(i, f);
  let b = grad2(i + vec2f(1.0, 0.0), f - vec2f(1.0, 0.0));
  let c = grad2(i + vec2f(0.0, 1.0), f - vec2f(0.0, 1.0));
  let d = grad2(i + vec2f(1.0, 1.0), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn grad3(i: vec3f, f: vec3f) -> f32 {
  let g = hash33(i) * 2.0 - 1.0;
  return dot(normalize(g + vec3f(0.0001, 0.0, 0.0)), f);
}

// 3D gradient noise (the third axis is usually time), about -0.8..0.8.
fn gnoise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let n000 = grad3(i, f);
  let n100 = grad3(i + vec3f(1.0, 0.0, 0.0), f - vec3f(1.0, 0.0, 0.0));
  let n010 = grad3(i + vec3f(0.0, 1.0, 0.0), f - vec3f(0.0, 1.0, 0.0));
  let n110 = grad3(i + vec3f(1.0, 1.0, 0.0), f - vec3f(1.0, 1.0, 0.0));
  let n001 = grad3(i + vec3f(0.0, 0.0, 1.0), f - vec3f(0.0, 0.0, 1.0));
  let n101 = grad3(i + vec3f(1.0, 0.0, 1.0), f - vec3f(1.0, 0.0, 1.0));
  let n011 = grad3(i + vec3f(0.0, 1.0, 1.0), f - vec3f(0.0, 1.0, 1.0));
  let n111 = grad3(i + vec3f(1.0, 1.0, 1.0), f - vec3f(1.0, 1.0, 1.0));
  let x00 = mix(n000, n100, u.x);
  let x10 = mix(n010, n110, u.x);
  let x01 = mix(n001, n101, u.x);
  let x11 = mix(n011, n111, u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}

// Fractal sum of gradient noise, about -1..1.
fn fbm(p0: vec2f, octaves: i32) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < octaves; i++) { if (shaderIterationBudget >= 256u) { break; } shaderIterationBudget++; 
    s += a * gnoise(p);
    p = vec2f(p.x * 1.6 + p.y * 1.2, p.y * 1.6 - p.x * 1.2) + vec2f(17.13, 9.71);
    a *= 0.5;
  }
  return s * 1.4;
}

fn rot2(p: vec2f, a: f32) -> vec2f {
  let c = cos(a);
  let s = sin(a);
  return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Centred, aspect-correct coordinates: y up, the short side spans -0.5..0.5.
fn aspect_uv(px: vec2f) -> vec2f {
  let r = frame.resolution;
  let m = min(r.x, r.y);
  return vec2f(px.x - 0.5 * r.x, 0.5 * r.y - px.y) / m;
}

fn srgb_to_linear(c: vec3f) -> vec3f {
  let lo = c / 12.92;
  let hi = pow((max(c, vec3f(0.0)) + 0.055) / 1.055, vec3f(2.4));
  return select(hi, lo, c <= vec3f(0.04045));
}

fn linear_to_srgb(c: vec3f) -> vec3f {
  let x = max(c, vec3f(0.0));
  let lo = x * 12.92;
  let hi = 1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, x <= vec3f(0.0031308));
}

fn linear_to_oklab(c: vec3f) -> vec3f {
  let l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  let m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  let s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  let l_ = pow(max(l, 0.0), 1.0 / 3.0);
  let m_ = pow(max(m, 0.0), 1.0 / 3.0);
  let s_ = pow(max(s, 0.0), 1.0 / 3.0);
  return vec3f(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_);
}

fn oklab_to_linear(c: vec3f) -> vec3f {
  let l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  let m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  let s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  let l = l_ * l_ * l_;
  let m = m_ * m_ * m_;
  let s = s_ * s_ * s_;
  return vec3f(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}

fn srgb_to_oklab(c: vec3f) -> vec3f {
  return linear_to_oklab(srgb_to_linear(c));
}

fn oklab_to_srgb(c: vec3f) -> vec3f {
  return linear_to_srgb(oklab_to_linear(c));
}

// Perceptual blend of two sRGB colours.
fn mix_oklab(a: vec3f, b: vec3f, t: f32) -> vec3f {
  return oklab_to_srgb(mix(srgb_to_oklab(a), srgb_to_oklab(b), t));
}

// Inigo Quilez's cosine palette.
fn palette(t: f32, a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec3f {
  return a + b * cos(TAU * (c * t + d));
}

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

// Jimenez's interleaved gradient noise, 0..1, per device pixel.
fn ign(px: vec2f) -> f32 {
  let p = floor(px);
  return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y));
}

fn bayer2(p: vec2u) -> u32 {
  let x = p.x & 1u;
  let y = p.y & 1u;
  return ((x ^ y) << 1u) | y;
}

// Ordered-dither thresholds in 0..1.
fn bayer4(px: vec2f) -> f32 {
  let p = vec2u(floor(px));
  let v = bayer2(p) * 4u + bayer2(p >> vec2u(1u));
  return (f32(v) + 0.5) / 16.0;
}

fn bayer8(px: vec2f) -> f32 {
  let p = vec2u(floor(px));
  let v = bayer2(p) * 16u + bayer2(p >> vec2u(1u)) * 4u + bayer2(p >> vec2u(2u));
  return (f32(v) + 0.5) / 64.0;
}

// Signed film grain from the pixel grid (does not swim when the box scales).
fn grain(px: vec2f, amount: f32) -> f32 {
  let h = pcg3d(vec3u(vec2u(floor(px)), u32(frame.seed) + 77u));
  return (u01(h.x) + u01(h.y) - 1.0) * amount;
}

fn sd_round_box(p: vec2f, b: vec2f, r: f32) -> f32 {
  let q = abs(p) - b + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}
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
  for (var i = 0u; i < 3u; i++) { if (shaderIterationBudget >= 256u) { break; } shaderIterationBudget++; 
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
  for (var i = 0u; i < 64u; i++) { if (shaderIterationBudget >= 256u) { break; } shaderIterationBudget++; 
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

// shader entry points: a fullscreen triangle, straight-alpha (shader_fs) and premultiplied
// (shader_fs_pm, for a browser canvas) outputs.
@group(0) @binding(1) var<uniform> params: Params;

@vertex
fn shader_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn shader_fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // Keep binding 1 in WebGPU's auto layout even for a parameter-free shade.
  _ = params;
  return clamp(shade(pos.xy / frame.resolution, pos.xy), vec4f(0.0), vec4f(1.0));
}

@fragment
fn shader_fs_pm(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // Keep binding 1 in WebGPU's auto layout even for a parameter-free shade.
  _ = params;
  let c = clamp(shade(pos.xy / frame.resolution, pos.xy), vec4f(0.0), vec4f(1.0));
  return vec4f(c.rgb * c.a, c.a);
}
