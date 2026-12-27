// Shading for the 43 fleet hulls: painted plate, ceramic shell, engraved silver, chitin and light.
// Lit by the same sun, sky and gunfire as everything else.
const WGSL_FLEET = WGSL_COMMON + /*wgsl*/`
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var ambientTex: texture_2d<f32>;
@group(0) @binding(4) var grainTex: texture_3d<f32>;
@group(0) @binding(5) var grainSamp: sampler;
override WARP: bool = true;
override LITE: bool = false;      // weak devices: the same paints with less texture in them
struct Hull {
  scale: vec4f,                 // hull space to world units, number of stripes
  tone: vec4f,                  // darkening of the two base paints, colour of the light inside
  stripes: array<vec4f, 8>,     // x, inner z, outer z, slope
  widths: array<vec4f, 8>,
}
@group(1) @binding(0) var<uniform> H: Hull;

struct VIn {
  @location(0) pos: vec3f, @location(1) normal: vec4f, @location(2) part: vec4u,
  @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f, @location(6) m3: vec4f,
  @location(7) hull: vec4f,    // paint, damage
  @location(8) accent: vec4f,  // the owner's colour, engine power (or barrel heat)
}
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) local: vec3f, @location(3) localN: vec3f,
  @location(4) shade: vec2f,                      // openness, edge wear
  @location(5) @interpolate(flat) part: vec2f,    // material, part seed
  @location(6) @interpolate(flat) hull: vec4f, @location(7) @interpolate(flat) accent: vec4f,
  @location(8) @interpolate(flat) mark: vec2f,    // finish, jump
}
@vertex fn vs(v: VIn) -> VOut {
  let model = mat4x4f(vec4f(v.m0.xyz, 0.0), vec4f(v.m1.xyz, 0.0), vec4f(v.m2.xyz, 0.0), v.m3);
  var o: VOut;
  let w = model * vec4f(v.pos * H.scale.xyz, 1.0);
  o.clip = F.viewProj * w;
  o.world = w.xyz;
  o.normal = (model * vec4f(v.normal.xyz / H.scale.xyz, 0.0)).xyz;
  o.local = v.pos;
  o.localN = v.normal.xyz;
  o.shade = vec2f(v.normal.w, f32(v.part.z) / 255.0);
  o.part = vec2f(f32(v.part.x), f32(v.part.y) / 255.0);
  o.hull = v.hull;
  o.accent = v.accent;
  o.mark = vec2f(v.m1.w, v.m0.w);
  return o;
}

// the same noise read from a small ready-made block on weak devices, instead of worked out for every pixel
fn grain(p: vec3f) -> f32 {
  if (!LITE) { return noise3(p); }
  let f = fract(p);
  return textureSampleLevel(grainTex, grainSamp, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0, 0.0).r;
}
// layered noise; a weak device gets one layer or two, at the same average
fn layers(p: vec3f, n: i32) -> f32 {
  if (!LITE) { return fbm(p, n); }
  if (n < 4) { return grain(p) * (1.0 - exp2(-f32(n))); }
  return (grain(p) * 0.67 + grain(p * 2.03 + vec3f(17.1, 31.7, 5.3)) * 0.33) * 0.9375;
}
fn h2(p0: vec2f) -> f32 {
  var p = fract(p0 * vec2f(0.1031, 0.1030) + 0.07);
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.31 + p.y * 3.1);
}
// uneven plating by repeated splitting: distance to the seam, plate id, direction to the seam
fn plates(q: vec2f, S: f32, s: f32) -> vec4f {
  let c = floor(q / S);
  var lo = c * S;
  var hi = lo + S;
  var h = h2(c + s * 91.0);
  for (var i = 0; i < 5; i++) {
    let z = hi - lo;
    h = fract(h * 57.31 + 0.137);
    if (i > 1 && h < 0.27) { break; }
    let r = mix(0.3, 0.7, fract(h * 91.7));
    if (z.x > z.y) {
      let m = lo.x + z.x * r;
      if (q.x < m) { hi.x = m; h = fract(h * 3.71 + 0.11); } else { lo.x = m; h = fract(h * 5.3 + 0.47); }
    } else {
      let m = lo.y + z.y * r;
      if (q.y < m) { hi.y = m; h = fract(h * 4.13 + 0.19); } else { lo.y = m; h = fract(h * 6.7 + 0.31); }
    }
  }
  let a = q - lo;
  let b = hi - q;
  let d = min(min(a.x, b.x), min(a.y, b.y));
  var e = vec2f(0.0, 1.0);
  if (d == a.x) { e = vec2f(-1.0, 0.0); } else if (d == b.x) { e = vec2f(1.0, 0.0); } else if (d == a.y) { e = vec2f(0.0, -1.0); }
  return vec4f(d, h, e);
}
fn cells(q: vec2f) -> f32 {
  let i = floor(q);
  let f = fract(q);
  var a = 8.0;
  var b = 8.0;
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) {
    let g = vec2f(f32(x), f32(y));
    let d = length(g + vec2f(h2(i + g), h2(i + g + 41.7)) - f);
    if (d < a) { b = a; a = d; } else { b = min(b, d); }
  } }
  return b - a;
}
// a line of half-width w that thins out instead of shimmering once it is narrower than a pixel
fn line(d: f32, w: f32, px: f32) -> f32 { return (1.0 - smoothstep(w, w + px * 1.4, d)) * clamp(w * 3.0 / px, 0.0, 1.0); }

// second paint, stripe: line, black ops, militia, engineers; then second shell and metal: zealots, artisans, vassals, silent
const SECOND = array<vec3f, 10>(vec3f(0.054, 0.058, 0.05), vec3f(0.054, 0.058, 0.042), vec3f(0.012, 0.0125, 0.016), vec3f(0.112, 0.108, 0.048), vec3f(0.035, 0.062, 0.15),
  vec3f(0.34, 0.07, 0.03), vec3f(0.50, 0.40, 0.20), vec3f(0.153, 0.05, 0.296), vec3f(0.02, 0.21, 0.23), vec3f(0.02, 0.05, 0.07));
const THIRD = array<vec3f, 10>(vec3f(0.5), vec3f(0.51, 0.51, 0.46), vec3f(0.52, 0.16, 0.007), vec3f(0.69, 0.36, 0.012), vec3f(0.62, 0.17, 0.02),
  vec3f(0.27, 0.16, 0.12), vec3f(0.44, 0.38, 0.26), vec3f(0.20, 0.18, 0.16), vec3f(0.10, 0.21, 0.21), vec3f(0.02, 0.05, 0.07));

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  var n = normalize(i.normal);
  let view = normalize(F.eye.xyz - i.world);
  let m = i32(i.part.x + 0.5);
  if (dot(n, view) < 0.0 && m >= 11) { n = -n; }
  let P = i.local;
  let sd = i.part.y;
  let an = abs(i.localN);
  var q = P.zy;
  if (an.y > 0.6 * length(i.localN)) { q = P.xz; } else if (an.z > an.x) { q = P.xy; }
  // one pixel in hull space
  let px = max(length(fwidth(P)) * 0.7, 0.0001);
  let detail = select(0.0, clamp(1.35 - px * 1.1, 0.0, 1.0), !LITE && F.sunColor.w > 0.5);
  let open = clamp(i.shade.x, 0.0, 1.0);
  let wear = max(i.shade.y, 0.0);
  let finish = clamp(i32(i.mark.x + 0.5), 0, 9);
  let ghost = finish == 9;
  let base = i.hull.rgb;
  let ndv = max(dot(n, view), 0.001);
  var c = vec3f(0.1);
  var emit = vec3f(0.0);
  var rough = 0.6;
  var metal = 0.3;
  let grime = layers(P * 0.35 + sd * 3.0, 3);
  var fine = 0.5;
  // light burning inside an alien hull; ships without their own burn like embers
  let lit = dot(H.tone.yzw, vec3f(1.0)) > 0.0 && !ghost;
  let G = select(vec3f(1.0, 0.18, 0.015), H.tone.yzw, lit);
  let T = F.eye.w;
  if (detail > 0.0) { fine = mix(0.5, grain(P * 5.0), clamp(1.5 - px * 5.0, 0.0, 1.0)); }

  if (m <= 3 || (m >= 6 && m <= 9) || m == 19 || m == 24) {
    let fin0 = base * H.tone.x;
    let fin1 = SECOND[finish] * H.tone.x;
    if (m == 0) { c = fin0; } else if (m == 1) { c = fin1; } else if (m == 2) { c = vec3f(0.030, 0.032, 0.037); }
    else if (m == 3 || m == 24) { c = vec3f(0.17, 0.175, 0.185); } else if (m == 6) { c = vec3f(0.40, 0.115, 0.022); } else if (m == 7) { c = vec3f(0.62, 0.62, 0.58); }
    else if (m == 8) { c = vec3f(0.50, 0.19, 0.085); } else if (m == 9) { c = vec3f(0.055, 0.058, 0.066); } else { c = vec3f(0.5, 0.29, 0.03); }
    let bare = m == 3 || m == 8 || m == 24;
    metal = select(select(0.25, 0.55, m == 2), 0.85, bare);
    rough = select(0.58, 0.38, bare);
    c *= 0.72 + 0.56 * fract(sd * 7.7);
    if (detail > 0.0 && m != 2 && m != 8 && m != 24) {
      let a = plates(q, select(8.5, 12.0, m == 9), floor(sd * 40.0));
      let b = plates(q + 3.7, 2.2, floor(sd * 70.0) + 5.0);
      var d = c * (0.80 + 0.40 * a.y);
      if (a.y > 0.72 && m < 2) { d = mix(d, select(fin0, fin1 * 0.8, m == 0), 0.6); }
      let l = line(a.x, 0.04, px);
      let k = line(b.x, 0.02, px) * step(0.62, a.y);
      if (b.y > 0.86 && m < 2) { d *= mix(1.0, 0.45, step(0.5, fract(q.x * 3.2)) * clamp(0.25 / (px * 3.2) - 0.5, 0.0, 1.0)); }
      d *= 1.0 - 0.62 * l;
      d *= 1.0 - 0.38 * k;
      rough += 0.12 * (a.y - 0.5);
      let edge = smoothstep(0.22, 0.05, a.x) * (1.0 - l) * smoothstep(0.45, 0.7, fine * 0.6 + grime * 0.6);
      d = mix(d, vec3f(0.24, 0.24, 0.235), edge * 0.4);
      c = mix(c, d, detail);
    }
    if (m == 19) { c = mix(vec3f(0.03), c, step(0.5, fract((q.x + q.y) * 0.55))); }
    if (m <= 1 || m == 6) {
      // twin recognition stripes: the navy's own colour, then the commander's
      for (var s = 0; s < i32(H.scale.w); s++) {
        let st = H.stripes[s];
        let az = abs(P.z);
        if (az < st.y || az > st.z) { continue; }
        let u = P.x - st.x - st.w * (az - 0.5 * (st.y + st.z)) - 0.4 * st.w * P.y;
        let w = H.widths[s].x;
        let chip = smoothstep(0.30, 0.42, fine * 0.35 + grime * 0.75) * 0.93;
        let soft = max(0.08, px);
        c = mix(c, THIRD[finish], smoothstep(w, w - soft, abs(u)) * chip);
        c = mix(c, i.accent.rgb * 0.55 + 0.03, smoothstep(w, w - soft, abs(u - w * 3.1)) * chip);
      }
    }
    let run = grain(vec3f(P.x * 3.0, P.y * 0.5, P.z * 3.0));
    c *= mix(1.0, 0.55 + 0.5 * run, smoothstep(0.42, 0.75, grime) * 0.75);
    let bareEdge = wear * smoothstep(0.30, 0.62, fine * 0.55 + grain(P * 1.3) * 0.6);
    c = mix(c, vec3f(0.27, 0.27, 0.265), bareEdge * 0.55);
    metal = mix(metal, 0.8, bareEdge * 0.6);
    rough = mix(rough, 0.36, bareEdge * 0.6);
    // a barrel that has just fired glows from the muzzle back
    if (m == 24) { emit = mix(vec3f(1.0, 0.16, 0.02), vec3f(1.0, 0.62, 0.28), i.accent.a) * i.accent.a * i.accent.a * 3.2; }
  } else if (m == 11 || m == 21) {
    // ceramic shell, clouded and iridescent
    let f = pow(1.0 - ndv, 2.0);
    let z = layers(P * 0.16 + sd * 5.0, 4);
    let b = SECOND[finish];
    c = mix(base * 0.62, b * 0.72, smoothstep(0.25, 0.75, z));
    if (finish == 7) { c = mix(c, vec3f(0.06, 0.10, 0.24), smoothstep(0.35, 0.85, layers(P * 0.12 + 20.0, 3) + 0.35 * f) * 0.8); }
    c = mix(c, b * vec3f(1.4, 0.8, 1.25) + 0.03, f * 0.55);
    c *= 0.7 + 0.35 * fine + 0.2 * fract(sd * 9.0);
    c *= 1.0 - 0.75 * smoothstep(0.12, 0.0, wear) * step(0.003, wear);
    let rim = THIRD[finish] * vec3f(1.7, 1.4, 1.75);
    c = mix(c, rim, smoothstep(0.9, 1.0, wear) * 0.75);
    if (detail > 0.0) {
      let l = line(cells(q * 0.16 + layers(P * 0.22, 2) * 1.5), 0.022, px * 0.16);
      let k = line(cells(q * 0.6 + 9.0), 0.02, px * 0.6);
      c = mix(c, rim, l * 0.4 * detail);
      c *= 1.0 - 0.16 * k * detail;
    }
    c *= 0.72;
    metal = 0.6;
    rough = 0.30 + 0.18 * fine;
    if (m == 21) { c = vec3f(0.018, 0.013, 0.028) + b * 0.05 * z; rough = 0.42; }
  } else if (m == 12) { c = mix(vec3f(0.50, 0.36, 0.40), THIRD[finish] * 2.0, 0.45) * (0.7 + 0.5 * fine); metal = 0.85; rough = 0.30; }
  else if (m == 14) {
    // engraved silver
    let br = grain(vec3f(P.x * 0.9, P.y * 7.0, P.z * 7.0));
    c = THIRD[finish] * 1.6 * (0.55 + 0.35 * br + 0.35 * grime) * (0.8 + 0.35 * fract(sd * 5.0));
    if (detail > 0.0) { let w = plates(q * vec2f(1.0, 1.6) + layers(P * 0.3, 2) * 2.0, 7.0, 2.0); c *= 1.0 - 0.45 * line(w.x, 0.03, px) * detail; }
    c *= 1.0 - 0.8 * smoothstep(0.13, 0.0, wear) * step(0.003, wear);
    c = mix(c, vec3f(0.55, 0.50, 0.44), smoothstep(0.88, 1.0, wear) * 0.8);
    c = mix(c, c * vec3f(0.50, 0.40, 0.31), smoothstep(0.44, 0.68, grime) * 0.8);
    if (detail > 0.0) { n = normalize(n + (vec3f(grain(P * 3.0), grain(P * 3.0 + 9.0), grain(P * 3.0 + 19.0)) - 0.5) * 0.3 * detail); }
    metal = 0.85;
    rough = 0.40 + 0.22 * fine;
  } else if (m == 15) { c = vec3f(0.40, 0.27, 0.155) * (0.6 + 0.8 * grain(P * 2.0)); metal = 0.9; rough = 0.36; }
  else if (m == 13) {
    // cut crystal lit from within
    let w = plates(P.xz + P.y * 0.6, 3.2, 1.0);
    n = normalize(n + (vec3f(w.y, fract(w.y * 7.0), fract(w.y * 13.0)) - 0.5) * 0.35);
    let glow = mix(vec3f(0.46, 0.015, 0.36), i.accent.rgb * 0.45, 0.35);
    c = vec3f(0.022, 0.002, 0.024);
    emit = glow * (0.05 + 0.60 * pow(ndv, 3.0)) * (0.10 + 1.35 * w.y * w.y) * (1.0 - 0.75 * line(w.x, 0.05, px)) * 1.4;
    metal = 0.25;
    rough = 0.09;
  } else if (m == 22) {
    // rough chitin
    let r = grain(vec3f(P.x * 1.2, P.y * 4.0, P.z * 4.0));
    let z = layers(P * 0.4 + sd * 7.0, 3);
    if (detail > 0.0) { n = normalize(n + (vec3f(grain(P * 2.6), grain(P * 2.6 + 9.0), grain(P * 2.6 + 19.0)) - 0.5) * 0.75 * detail * clamp(1.6 - px * 2.6, 0.0, 1.0)); }
    c = mix(vec3f(0.022, 0.016, 0.026), base * 0.75, smoothstep(0.35, 0.8, z)) * (0.55 + 0.8 * r) * (0.7 + 0.6 * fract(sd * 9.0));
    c += SECOND[finish] * pow(1.0 - ndv, 3.0) * 0.35;
    c = mix(c, vec3f(0.36, 0.27, 0.27), smoothstep(0.35, 1.0, wear) * (0.25 + 0.5 * fine));
    c *= 1.0 - 0.7 * smoothstep(0.12, 0.0, wear) * step(0.003, wear);
    metal = 0.35;
    rough = 0.34 + 0.25 * fine;
  } else if (m == 23) {
    // molten core under a cooling crust
    let t = F.eye.w;
    let z = layers(P * 0.32 + vec3f(t * 0.05, 0.0, -t * 0.04), 4);
    let v = 1.0 - abs(2.0 * layers(P * 0.55 + vec3f(0.0, t * 0.06, 3.0), 4) - 1.0);
    let h = smoothstep(0.30, 0.72, z) * 0.55 + pow(v, 5.0) * 0.75;
    c = vec3f(0.03, 0.012, 0.008);
    emit = mix(G * G * 0.3, mix(G * 1.5, mix(G, vec3f(1.0, 0.95, 0.75), 0.30) * 2.0, smoothstep(0.6, 1.1, h)), smoothstep(0.12, 0.7, h)) * (0.9 + 0.16 * sin(t * 1.7));
    rough = 0.5;
  } else if (m == 25) {
    // living skin: thin, dark, and lit by the veins that feed it
    let z = layers(P * 0.3 + sd * 5.0, 3);
    let warp = q * 0.17 + layers(P * 0.2, 2) * 1.8;
    let far = clamp(px * 0.5, 0.0, 1.0);
    let v = mix(1.0 - smoothstep(0.0, 0.16, cells(warp)), 0.22, far);
    var w = 0.18;
    if (!LITE) { w = mix(1.0 - smoothstep(0.0, 0.13, cells(warp * 2.7 + 5.0)), 0.18, far); }
    let flow = 0.55 + 0.45 * sin(T * 1.6 - length(P.xz) * 0.16 + z * 5.0);
    let root = 0.22 + 0.95 * exp(-length(P.xz - vec2f(-4.0, 0.0)) * 0.052);
    c = mix(vec3f(0.030, 0.012, 0.040), min(base * 0.55, vec3f(0.09, 0.05, 0.10)), smoothstep(0.3, 0.75, z)) * (0.6 + 0.6 * fine);
    c = mix(c, c * 0.3, v);
    emit = G * (v * (0.35 + 0.65 * flow) * 1.25 + w * 0.22 + 0.05 + 0.10 * z) * root;
    metal = 0.1;
    rough = 0.55;
  } else if (m == 26) {
    // the light inside: slow currents running toward the bow
    let z = layers(vec3f(P.x * 0.22 - T * 0.7, P.y * 0.7, P.z * 0.7) + sd * 9.0, 3);
    c = G * 0.08;
    emit = mix(G * 0.55, mix(G, vec3f(1.0, 0.78, 0.42), 0.22) * 1.9, smoothstep(0.34, 0.72, z)) * (0.88 + 0.12 * sin(T * 1.3));
    rough = 0.3;
  } else if (m == 20) {
    let z = layers(P * 0.35 + vec3f(F.eye.w * 0.08, 0.0, 0.0), 4);
    c = vec3f(0.17, 0.14, 0.21);
    emit = mix(vec3f(0.20, 0.45, 1.0), vec3f(1.0, 0.35, 0.75), z) * (0.10 + 0.75 * pow(1.0 - ndv, 2.0) + 0.55 * smoothstep(0.48, 0.66, z)) * 0.7;
    rough = 0.12;
  } else {
    // lamps, engine throats and energy
    var g = vec3f(0.62, 0.22, 1.0);
    if (m == 4) { g = vec3f(1.0, 0.52, 0.13); } else if (m == 5) { g = vec3f(0.22, 0.60, 1.0); } else if (m == 10) { g = vec3f(0.10, 0.92, 0.95); } else if (m == 16) { g = vec3f(0.08, 0.85, 0.42); } else if (m == 17) { g = vec3f(1.0, 0.36, 0.08); }
    var s = 0.5 + 2.4 * i.accent.a;
    if (m == 4) { s = 1.5 * (0.45 + 0.85 * fract(sd * 13.0)); }
    if (m == 17) { s = select(0.6, 1.0, lit); g = select(g, mix(G, vec3f(1.0, 0.8, 0.6), 0.10), lit); }
    if (m == 16) { s = 1.5; }
    if (m == 10) { s = 1.7; }
    if (m == 5 || m == 10 || m == 16 || m == 18) { g = mix(g, i.accent.rgb, select(0.45, 0.75, m == 5)); }
    emit = g * s + s * select(0.0, 0.14, m == 5 || m == 10);
    c = g * 0.1;
  }
  if (lit && (m == 14 || m == 15 || m == 22 || m == 12)) {
    // it spills over whatever faces the spine
    let axis = vec3f(clamp(P.x, -34.0, 26.0), 0.4, 0.0) - P;
    let far = length(axis);
    let toward = dot(normalize(i.localN) * select(-1.0, 1.0, dot(i.normal, view) >= 0.0), axis / max(far, 0.01));
    let bone = m == 14 || m == 15;
    let face = select(max(toward, 0.0), clamp(0.14 + 0.86 * toward, 0.0, 1.0), bone);
    emit += G * face * exp(-far * select(0.10, 0.085, bone)) * select(0.55, 0.70, bone) * (0.35 + 0.65 * fine) * (0.85 + 0.15 * sin(T * 1.3 - P.x * 0.12));
  }
  if (ghost) { c = base; emit *= 0.05; metal = 0.6; rough = 0.3; }
  else if (i.hull.a > 0.05 && m != 23) {
    // battle damage: scorching, then glowing cracks
    let dmg = i.hull.a;
    let W = P * 0.45;
    let burn = grain(W * 0.55) * 0.65 + grain(W * 1.8) * 0.35;
    let scorch = smoothstep(1.0 - dmg * 0.85, 1.12 - dmg * 0.85, burn);
    c *= 1.0 - scorch * 0.85;
    emit *= 1.0 - scorch * 0.9;
    rough = mix(rough, 0.9, scorch);
    let crack = 1.0 - smoothstep(0.0, 0.07, abs(grain(W * 1.4) - 0.5));
    emit += vec3f(1.0, 0.32, 0.05) * crack * scorch * 2.4 * (0.7 + 0.3 * sin(F.eye.w * 9.0 + P.x * 0.6));
  }
  rough = clamp(rough, 0.07, 0.95);

  let sun = F.sun.xyz;
  let f0 = mix(vec3f(0.045), c, metal);
  let diff = c * (1.0 - metal);
  let ndl = max(dot(n, sun), 0.0);
  let hv = normalize(sun + view);
  let a = max(rough * rough, 0.02);
  let ndh = max(dot(n, hv), 0.0);
  let d = ndh * ndh * (a * a - 1.0) + 1.0;
  let fres = f0 + (1.0 - f0) * pow(1.0 - max(dot(hv, view), 0.0), 5.0);
  let spec = fres * min(a * a / (3.1416 * d * d) / (4.0 * mix(ndl * ndv, 1.0, 0.25) + 0.05), 7.0);
  // trenches and undersides see less of the sun and the sky
  let ao = mix(1.0, open * open, 0.85);
  let shadow = smoothstep(0.12, 0.62, open);
  var col = (diff + spec) * ndl * shadow * F.sunColor.rgb * 1.9;
  let refl = reflect(-view, n);
  let soft = textureSampleLevel(ambientTex, samp, skyUv(refl), 0.0).rgb;
  var env = soft;
  var around = soft;
  if (!LITE) {
    around = textureSampleLevel(ambientTex, samp, skyUv(n), 0.0).rgb;
    env = mix(textureSampleLevel(skyTex, samp, skyUv(refl), 0.0).rgb, soft, clamp(rough * 1.6, 0.0, 1.0));
  }
  let below = F.atmosphere.rgb * max(-n.y, 0.0) * 0.18;
  let fe = f0 + (max(vec3f(1.0 - rough), f0) - f0) * pow(1.0 - ndv, 5.0);
  col += (diff * (around * 1.5 + mix(vec3f(0.05, 0.065, 0.11), vec3f(0.17, 0.20, 0.27), n.y * 0.5 + 0.5) + below) + fe * (env * 1.5 + vec3f(0.07, 0.085, 0.12) + below)) * ao;
  // cool light from behind and the owner's colour along the edge keep dark hulls legible
  let back = normalize(vec3f(-sun.x, 0.35, -sun.z));
  col += (diff + f0 * 0.8) * max(dot(n, back), 0.0) * vec3f(0.30, 0.55, 1.0) * 0.55 * ao;
  col += (i.accent.rgb * 0.22 + vec3f(0.03, 0.05, 0.09)) * pow(1.0 - ndv, 3.5) * 0.5 * ao;

  // weapons fire and explosions light the hulls
  let lights = select(select(8, 16, F.sunColor.w > 0.5), 32, F.sunColor.w > 1.5);
  for (var l = 0; l < lights; l++) {
    let light = F.lights[l];
    if (light.pos.w <= 0.0) { break; }
    let to = light.pos.xyz - i.world;
    let dist = length(to);
    let fall = max(1.0 - dist / light.pos.w, 0.0);
    if (fall <= 0.0) { continue; }
    let dir = to / max(dist, 0.001);
    let sp = pow(max(dot(n, normalize(dir + view)), 0.0), 40.0) * 1.6;
    col += (diff * 1.2 + f0 * (sp + 0.1)) * light.color.rgb * max(dot(n, dir), 0.0) * fall * fall * mix(1.0, open, 0.5);
  }
  if (WARP && i.mark.y > 0.0) {
    let grain = fract(52.982 * fract(dot(floor(i.clip.xy), vec2f(0.06711, 0.00584))));
    if (grain < smoothstep(0.62, 1.0, i.mark.y)) { discard; }
    return vec4f(mix(col + emit, vec3f(0.008, 0.004, 0.023), smoothstep(0.0, 0.62, i.mark.y)), 1.0);
  }
  return vec4f(col + emit, 1.0);
}
`;
