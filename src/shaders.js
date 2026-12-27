// ============================================================================
// WGSL
// ============================================================================
const WGSL_COMMON = /*wgsl*/`
struct Light { pos: vec4f, color: vec4f }
struct Frame {
  viewProj: mat4x4f,
  eye: vec4f,        // xyz, time
  right: vec4f,      // xyz, tan(fov/2) * aspect
  up: vec4f,         // xyz, tan(fov/2)
  forward: vec4f,    // xyz, map half-size
  sun: vec4f,        // direction, theme
  sunColor: vec4f,   // rgb, quality (0 low .. 2 high)
  planet: vec4f,     // centre, radius
  atmosphere: vec4f, // rgb, thickness
  ring: vec4f,       // inner, outer (in planet radii), nebula brightness, terrain offset
  moon: vec4f,       // centre, radius
  lowTint: vec4f,    // rgb, procedural terrain scale (zero for presets)
  highTint: vec4f,   // rgb, ring tilt
  grid: vec4f,       // spacing of the tactical grid
  lights: array<Light, 32>,
}
@group(0) @binding(0) var<uniform> F: Frame;

fn hash3(p: vec3f) -> f32 {
  var q = fract(p * 0.3183099 + vec3f(0.1, 0.2, 0.3));
  q *= 17.0;
  return fract(q.x * q.y * q.z * (q.x + q.y + q.z));
}
fn noise3(p: vec3f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3f(1, 0, 0)), f.x), mix(hash3(i + vec3f(0, 1, 0)), hash3(i + vec3f(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3f(0, 0, 1)), hash3(i + vec3f(1, 0, 1)), f.x), mix(hash3(i + vec3f(0, 1, 1)), hash3(i + vec3f(1, 1, 1)), f.x), f.y), f.z);
}
fn fbm(p: vec3f, octaves: i32) -> f32 {
  var q = p;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < octaves; i++) {
    s += a * noise3(q);
    q = q * 2.03 + vec3f(17.1, 31.7, 5.3);
    a *= 0.5;
  }
  return s;
}
fn ridged(p: vec3f, octaves: i32) -> f32 {
  var q = p;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < octaves; i++) {
    let n = 1.0 - abs(noise3(q) * 2.0 - 1.0);
    s += a * n * n;
    q = q * 2.11 + vec3f(3.1, 7.7, 1.9);
    a *= 0.5;
  }
  return s;
}
fn skyUv(d: vec3f) -> vec2f { return vec2f(atan2(d.z, d.x) / 6.2831853 + 0.5, acos(clamp(d.y, -1.0, 1.0)) / 3.14159265); }
fn uvDir(uv: vec2f) -> vec3f {
  let phi = (uv.x - 0.5) * 6.2831853;
  let th = uv.y * 3.14159265;
  return vec3f(sin(th) * cos(phi), cos(th), sin(th) * sin(phi));
}

struct FullOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn fullscreen(@builtin(vertex_index) i: u32) -> FullOut {
  var o: FullOut;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}
`;

// ---------------------------------------------------------------- baked once per map
const WGSL_BAKE = WGSL_COMMON + /*wgsl*/`
// emission colours of the nebula: theme 0 azure, 1 ringed, 2 ember, 3 void
fn palette(theme: i32, k: i32) -> vec3f {
  if (theme == 1) { if (k == 0) { return vec3f(0.05, 0.07, 0.16); } if (k == 1) { return vec3f(0.16, 0.08, 0.22); } return vec3f(0.5, 0.33, 0.2); }
  if (theme == 2) { if (k == 0) { return vec3f(0.2, 0.035, 0.015); } if (k == 1) { return vec3f(0.45, 0.14, 0.02); } return vec3f(0.95, 0.55, 0.2); }
  if (theme == 3) { if (k == 0) { return vec3f(0.035, 0.045, 0.07); } if (k == 1) { return vec3f(0.11, 0.1, 0.13); } return vec3f(0.42, 0.34, 0.28); }
  if (k == 0) { return vec3f(0.015, 0.09, 0.19); } if (k == 1) { return vec3f(0.17, 0.035, 0.14); } return vec3f(0.3, 0.6, 0.62);
}

fn stars(d: vec3f, scale: f32, threshold: f32, size: f32) -> vec3f {
  let cell = floor(d * scale);
  let h = hash3(cell);
  if (h < threshold) { return vec3f(0.0); }
  let centre = normalize(cell + vec3f(0.3) + 0.4 * vec3f(hash3(cell + 1.0), hash3(cell + 2.0), hash3(cell + 3.0)));
  let dist = length(d - centre) * scale;
  let heat = hash3(cell + 4.0);
  var tint = mix(vec3f(0.62, 0.74, 1.0), vec3f(1.0, 0.95, 0.9), smoothstep(0.0, 0.55, heat));
  tint = mix(tint, vec3f(1.0, 0.68, 0.42), smoothstep(0.6, 1.0, heat));
  let power = pow(hash3(cell + 5.0), 6.0) * 5.0 + 0.25;
  return tint * exp(-dist * dist / (size * size)) * power;
}

@fragment fn sky(i: FullOut) -> @location(0) vec4f {
  let d = uvDir(i.uv);
  let theme = i32(F.sun.w);
  let seed = vec3f(F.sun.w * 11.3, F.sun.w * 5.7, F.sun.w * 2.9);
  let p = d + seed;
  let warp = vec3f(fbm(p * 2.0, 5), fbm(p * 2.0 + 7.0, 5), fbm(p * 2.0 + 13.0, 5));
  let n = fbm(p * 2.3 + warp * 2.4, 7);
  let m = fbm(p * 4.2 - warp * 1.8, 6);
  let filaments = ridged(p * 5.0 + warp * 3.0, 6);
  var c = vec3f(0.0025, 0.0035, 0.008);
  c += palette(theme, 0) * pow(smoothstep(0.36, 0.8, n), 1.5) * 1.7;
  c += palette(theme, 1) * pow(smoothstep(0.42, 0.84, m), 1.9) * 1.5;
  c += palette(theme, 2) * pow(smoothstep(0.52, 0.95, filaments), 3.0) * smoothstep(0.4, 0.75, n) * 0.55;

  // the galaxy's disc, with its dust lanes
  let axis = normalize(vec3f(0.35, 0.82, 0.45));
  let band = dot(d, axis);
  let disc = exp(-band * band * mix(22.0, 11.0, f32(theme == 3)));
  let grain = fbm(p * 9.0 + warp, 6);
  c += mix(vec3f(0.05, 0.055, 0.08), vec3f(0.13, 0.1, 0.08), grain) * disc * (0.4 + grain) * mix(0.35, 1.0, f32(theme == 3));
  let lane = smoothstep(0.44, 0.68, fbm(p * 6.5 + warp * 2.5, 7));
  c *= 1.0 - lane * (0.55 + 0.35 * disc);

  // stars in three layers, denser towards the disc
  var s = stars(d, 420.0, 0.993 - disc * 0.04, 0.3) * 0.3;
  s += stars(d, 190.0, 0.994 - disc * 0.014, 0.24) * 0.8;
  s += stars(d, 60.0, 0.997, 0.12) * 2.4;
  c += s * (1.0 - lane * 0.6);
  return vec4f(c * F.ring.z, 1.0);
}

// planet surface: rgb colour, a = how glossy (oceans)
fn terrain(i: FullOut) -> vec4f {
  let d = uvDir(i.uv);
  let theme = i32(F.sun.w);
  let scale = select(1.0,F.lowTint.w,F.lowTint.w > 0.0);
  let p = d * (2.2 * scale) + vec3f(F.sun.w * 3.1 + F.ring.w);
  if (theme == 1) {
    // gas giant: turbulent latitude bands and a few storms
    let swirl = vec3f(fbm(p * 2.0, 5), fbm(p * 2.0 + 5.0, 5), fbm(p * 2.0 + 9.0, 5)) - 0.47;
    let y = d.y + swirl.y * 0.16 + fbm(vec3f(d.x, d.y * 7.0, d.z) * 3.0 + swirl * 4.0, 6) * 0.09;
    let bands = fbm(vec3f(y * 13.0 * scale, 0.3, 0.7), 5);
    let fine = fbm(vec3f(d.x * 3.0, y * 46.0, d.z * 3.0) + swirl * 6.0, 4);
    var c = mix(vec3f(0.3, 0.17, 0.09), vec3f(0.72, 0.62, 0.45), smoothstep(0.34, 0.62, bands));
    c = mix(c, vec3f(0.86, 0.8, 0.68), smoothstep(0.55, 0.72, fine) * 0.65);
    c = mix(c, vec3f(0.45, 0.3, 0.2), smoothstep(0.62, 0.8, fbm(vec3f(y * 31.0, 2.0, 1.0), 4)) * 0.6);
    let storm = normalize(vec3f(0.6, -0.34, 0.72));
    let q = (d - storm) * vec3f(1.0, 2.1, 1.0);
    let spot = 1.0 - smoothstep(0.1, 0.2, length(q) + swirl.x * 0.07);
    c = mix(c, mix(vec3f(0.62, 0.22, 0.1), vec3f(0.85, 0.6, 0.45), fbm(q * 26.0 + swirl * 9.0, 4)), spot);
    c = mix(c, vec3f(0.3, 0.33, 0.4), smoothstep(0.72, 0.98, abs(d.y)));
    return vec4f(c, 0.05);
  }
  let warp = vec3f(fbm(p * 1.7, 5), fbm(p * 1.7 + 4.0, 5), fbm(p * 1.7 + 8.0, 5));
  let h = fbm(p * 1.3 + warp * 1.6, 8);
  let detail = fbm(p * 11.0, 6);
  if (theme == 2) {
    // cooling lava world
    let crust = mix(vec3f(0.035, 0.028, 0.026), vec3f(0.15, 0.08, 0.055), smoothstep(0.35, 0.65, h) * detail * 2.0);
    let crack = 1.0 - smoothstep(0.0, 0.035, abs(fbm(p * 3.4 + warp * 2.0, 6) - 0.5));
    let sea = smoothstep(0.43, 0.36, h);
    let glow = max(crack * smoothstep(0.62, 0.4, h), sea * (0.55 + 0.45 * detail));
    // alpha above 0.5 marks glowing rock
    return vec4f(mix(crust, vec3f(1.0, 0.32 + 0.3 * detail, 0.04), glow), 0.5 + glow * 0.5);
  }
  if (theme == 3) {
    // ice world with fractures
    var c = mix(vec3f(0.32, 0.42, 0.52), vec3f(0.82, 0.86, 0.9), smoothstep(0.36, 0.64, h + detail * 0.2 - 0.1));
    let crack = 1.0 - smoothstep(0.0, 0.02, abs(ridged(p * 2.6 + warp, 5) - 0.62));
    c = mix(c, vec3f(0.14, 0.27, 0.42), crack * 0.75);
    let crater = smoothstep(0.66, 0.78, fbm(p * 5.0, 4));
    c *= 1.0 - crater * 0.25;
    return vec4f(c, 0.25);
  }
  // living world: oceans, coasts, forests, desert, mountains, ice caps
  let land = h - 0.497;
  let lat = abs(d.y) + (detail - 0.5) * 0.16;
  if (land < 0.0) {
    var sea = mix(vec3f(0.004, 0.018, 0.055), vec3f(0.01, 0.085, 0.13), smoothstep(-0.05, 0.0, land));
    sea = mix(sea, vec3f(0.75, 0.8, 0.86), smoothstep(0.83, 0.9, lat));
    return vec4f(sea, mix(0.45, 0.08, smoothstep(0.83, 0.9, lat)));
  }
  let dry = fbm(p * 2.6 + 11.0, 5);
  var c = mix(vec3f(0.02, 0.065, 0.022), vec3f(0.09, 0.11, 0.035), smoothstep(0.38, 0.6, dry));
  c = mix(c, vec3f(0.33, 0.22, 0.11), smoothstep(0.47, 0.62, dry) * smoothstep(0.62, 0.2, lat));
  c = mix(c, vec3f(0.13, 0.105, 0.085), smoothstep(0.035, 0.1, land + (ridged(p * 6.0, 5) - 0.5) * 0.12));
  c = mix(c, vec3f(0.85, 0.87, 0.9), max(smoothstep(0.12, 0.16, land + (detail - 0.5) * 0.1), smoothstep(0.8, 0.88, lat)));
  c *= 0.7 + detail * 0.65;
  return vec4f(c, 0.03);
}

// Recolour once when baking the surface. Preserve gloss and emissive masks.
@fragment fn surface(i: FullOut) -> @location(0) vec4f {
  let s = terrain(i);
  if (F.lowTint.w == 0.0) { return s; }
  let value = max(s.r,max(s.g,s.b));
  let tint = mix(F.lowTint.rgb,F.highTint.rgb,smoothstep(0.05,0.65,value));
  return vec4f(mix(s.rgb,tint * value * 1.25,0.8),s.a);
}

// r = clouds, g = city lights, b = general noise for moons and rings
@fragment fn clouds(i: FullOut) -> @location(0) vec4f {
  let d = uvDir(i.uv);
  let p = d * 2.4 + vec3f(F.sun.w * 7.7 + select(0.0,F.ring.w,F.lowTint.w > 0.0));
  let warp = vec3f(fbm(p * 1.5, 5), fbm(p * 1.5 + 3.0, 5), fbm(p * 1.5 + 6.0, 5));
  var cover = smoothstep(0.47, 0.75, fbm(p * 2.0 + warp * 2.6, 7));
  cover *= 0.6 + 0.4 * smoothstep(0.35, 0.65, fbm(p * 7.0 + warp * 4.0, 5));
  var towns = smoothstep(0.55, 0.72, fbm(p * 4.0, 4)) * step(0.83, hash3(floor(d * 330.0))) + smoothstep(0.62, 0.75, fbm(p * 14.0, 3)) * 0.25 * smoothstep(0.55, 0.7, fbm(p * 4.0, 4));
  if (F.sun.w >= 4.0) {
    let metro = smoothstep(0.48,0.68,fbm(p*5.0,4));
    let lanes = abs(fract(i.uv * vec2f(260.0,130.0) + warp.xy * 4.0) - 0.5);
    towns += metro * (0.18 + 0.7 * step(min(lanes.x,lanes.y),0.08) + 0.55 * step(0.75,hash3(floor(d*450.0))));
  }
  let rough = fbm(d * 9.0, 7);
  return vec4f(cover, towns, rough, 1.0);
}
`;

// ---------------------------------------------------------------- backdrop
const WGSL_SKY = WGSL_COMMON + /*wgsl*/`
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var surfTex: texture_2d<f32>;
@group(0) @binding(4) var cloudTex: texture_2d<f32>;

// the full screen, at the far end of the depth range
@vertex fn backdrop(@builtin(vertex_index) i: u32) -> FullOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return FullOut(vec4f(p * 2.0 - 1.0, 1.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
// distance to a sphere along a ray, or -1
fn sphere(o: vec3f, d: vec3f, s: vec4f) -> f32 {
  let oc = o - s.xyz;
  let b = dot(oc, d);
  let disc = b * b - dot(oc, oc) + s.w * s.w;
  if (disc < 0.0) { return -1.0; }
  return -b - sqrt(disc);
}
fn spin(n: vec3f, a: f32) -> vec3f { return vec3f(n.x * cos(a) - n.z * sin(a), n.y, n.x * sin(a) + n.z * cos(a)); }


fn ringDensity(r: f32) -> f32 {
  let a = textureSampleLevel(cloudTex, samp, vec2f(fract(r * 1.9), 0.37), 0.0).b;
  let b = textureSampleLevel(cloudTex, samp, vec2f(fract(r * 7.3), 0.61), 0.0).b;
  let edge = smoothstep(F.ring.x, F.ring.x + 0.08, r) * smoothstep(F.ring.y, F.ring.y - 0.12, r);
  let gap = 1.0 - smoothstep(0.035, 0.0, abs(r - mix(F.ring.x, F.ring.y, 0.62))) * 0.92;
  return clamp((a * 1.7 - 0.45) * (0.45 + b), 0.0, 1.0) * edge * gap;
}

fn lookAlong(uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return normalize(F.forward.xyz + F.right.xyz * ndc.x * F.right.w + F.up.xyz * ndc.y * F.up.w);
}
// everything far away: stars, sun, planet, rings and moon
fn heavens(d: vec3f) -> vec3f {
  let eye = F.eye.xyz;
  let sun = F.sun.xyz;
  let theme = i32(F.sun.w);
  var c = textureSampleLevel(skyTex, samp, skyUv(d), 0.0).rgb;

  // sun: disc, corona and a lens streak
  let toSun = dot(d, sun);
  if (toSun > 0.0) {
    let a = max(1.0 - toSun, 0.0);
    c += F.sunColor.rgb * (smoothstep(0.00022, 0.00012, a) * 14.0 + exp(-a * 700.0) * 1.4 + exp(-a * 40.0) * 0.12);
  }

  let R = F.planet.w;
  let ringAxis = select(vec3f(0.2425,0.9701,0.0),normalize(vec3f(F.highTint.w,1.0,0.12)),F.lowTint.w > 0.0);
  let t = sphere(eye, d, F.planet);
  var hit = t > 0.0;
  if (hit) {
    let n = normalize(eye + d * t - F.planet.xyz);
    let uv = skyUv(spin(n, F.eye.w * 0.0016));
    let surf = textureSampleLevel(surfTex, samp, uv, 0.0);
    let ndl = dot(n, sun);
    let lit = smoothstep(-0.08, 0.35, ndl) * max(ndl, 0.05);
    var col = surf.rgb * F.sunColor.rgb * lit * 0.55;
    if (theme == 0 || theme >= 4) {
      let cl = textureSampleLevel(cloudTex, samp, skyUv(spin(n, F.eye.w * 0.003)), 0.0).r;
      let shade = textureSampleLevel(cloudTex, samp, skyUv(spin(normalize(n + sun * 0.012), F.eye.w * 0.003)), 0.0).r;
      col *= 1.0 - shade * 0.55;
      // sun glinting on water
      let h = normalize(sun - d);
      col += F.sunColor.rgb * pow(max(dot(n, h), 0.0), 90.0) * surf.a * (1.0 - cl) * step(0.0, ndl) * 0.9;
      col = mix(col, F.sunColor.rgb * lit * 0.62, cl);
      let lights = textureSampleLevel(cloudTex, samp, uv, 0.0).g;
      let landMask = 1.0 - smoothstep(0.035,0.08,surf.a);
      let visibility = select(0.7,landMask * 1.5,theme >= 4);
      col += vec3f(1.0,0.62,0.24) * lights * (1.0-smoothstep(-0.18,0.08,ndl)) * (1.0-cl) * visibility;
      if (theme >= 4) {
        col += vec3f(0.34,0.48,0.63)*lights*landMask*(1.0-cl)*0.48;
      }
      if (theme == 5) {
        let grid = uv * vec2f(104.0,52.0);
        let cell = floor(grid);
        let seed = hash3(vec3f(cell,F.ring.w));
        let phase = fract(F.eye.w * 0.48 + seed * 17.0);
        let delta = fract(grid)-vec2f(0.25+0.5*seed,0.25+0.5*fract(seed*71.0));
        let blast = exp(-dot(delta,delta)*180.0) * exp(-phase*12.0);
        let trail = delta + vec2f(0.21,-0.12)*(1.0-phase);
        let bolt = exp(-dot(trail,trail)*2600.0)*step(0.55,phase);
        col += step(0.64,seed)*landMask*(vec3f(4.0,0.96,0.13)*blast + vec3f(1.2,1.9,3.0)*bolt);
      }
    }
    if (theme == 2) { col = col * 0.3 + surf.rgb * max(surf.a - 0.5, 0.0) * 0.22; }
    if (F.ring.y > 0.0) {
      // the rings throw their shadow on the planet
      let denom = dot(sun, ringAxis);
      let k = -dot(n * R, ringAxis) / denom;
      if (k > 0.0) { col *= 1.0 - ringDensity(length(n * R + sun * k) / R) * 0.8; }
    }
    // air: brightens and tints towards the edge
    let rim = 1.0 - max(dot(n, -d), 0.0);
    col = mix(col, F.atmosphere.rgb * smoothstep(-0.25, 0.4, ndl) * 1.1, pow(rim, 2.6) * 0.85);
    col += F.atmosphere.rgb * vec3f(1.6, 0.7, 0.4) * pow(rim, 3.0) * exp(-ndl * ndl * 40.0) * 0.35;
    c = col;
  } else {
    let oc = F.planet.xyz - eye;
    let along = dot(oc, d);
    if (along > 0.0) {
      let closest = length(oc - d * along);
      let halo = (closest - R) / (R * F.atmosphere.w);
      if (halo < 1.0 && halo > 0.0) {
        let n = normalize(eye + d * along - F.planet.xyz);
        c += F.atmosphere.rgb * pow(1.0 - halo, 3.0) * smoothstep(-0.3, 0.45, dot(n, sun)) * 1.25;
      }
    }
  }

  if (F.ring.y > 0.0) {
    let denom = dot(d, ringAxis);
    let k = dot(F.planet.xyz - eye, ringAxis) / denom;
    if (k > 0.0 && (!hit || k < t)) {
      let pos = eye + d * k;
      let r = length(pos - F.planet.xyz) / R;
      if (r > F.ring.x && r < F.ring.y) {
        let density = ringDensity(r);
        var col = mix(vec3f(0.34, 0.26, 0.18), vec3f(0.74, 0.66, 0.54), textureSampleLevel(cloudTex, samp, vec2f(fract(r * 3.1), 0.8), 0.0).b);
        if (F.lowTint.w > 0.0) {
          col = mix(F.lowTint.rgb,F.highTint.rgb,col.r) * col.r;
        }
        col *= F.sunColor.rgb * 0.34;
        if (sphere(pos, sun, F.planet) > 0.0) { col *= 0.07; }
        c = mix(c, col, density * 0.92);
      }
    }
  }

  let tm = sphere(eye, d, F.moon);
  if (tm > 0.0 && (!hit || tm < t)) {
    let n = normalize(eye + d * tm - F.moon.xyz);
    let a = textureSampleLevel(cloudTex, samp, skyUv(n), 0.0).b;
    let b = textureSampleLevel(cloudTex, samp, skyUv(spin(n, 2.0)) * 3.0 % vec2f(1.0), 0.0).b;
    let crater = smoothstep(0.52, 0.62, b) - smoothstep(0.62, 0.7, b) * 1.6;
    c = vec3f(0.26, 0.25, 0.24) * (0.35 + a * 1.1 + crater * 0.25) * F.sunColor.rgb * max(dot(n, sun), 0.0) * 0.45 + vec3f(0.004, 0.006, 0.012);
  }

  return c;
}
// tactical grid on the battle plane
fn gridLight(d: vec3f) -> vec3f {
  if (d.y < -0.02) {
    let tg = -F.eye.y / d.y;
    let p = F.eye.xz + d.xz * tg;
    let half = F.forward.w;
    if (max(abs(p.x), abs(p.y)) < half + 2.0) {
      let fw = vec2f(tg * F.up.w * 0.0022 / max(-d.y, 0.2));
      let cell = max(F.grid.x, 1.0);
      let g = abs(fract(p / cell + 0.5) - 0.5) * cell;
      let line = max(1.0 - g.x / fw.x, 1.0 - g.y / fw.y);
      // the grid dies away before the edge of the map, which stays unseen until it matters
      // and where its lines would run together in the distance
      let fade = smoothstep(1.5, 5.0, cell / max(fw.x, 0.001)) * exp(-tg * 0.002) * smoothstep(0.0, 70.0, half - max(abs(p.x), abs(p.y)));
      return vec3f(0.05, 0.19, 0.28) * clamp(line, 0.0, 1.0) * 0.17 * fade;
    }
  }
  return vec3f(0.0);
}
@fragment fn sky(i: FullOut) -> @location(0) vec4f {
  let d = lookAlong(i.uv);
  let c = heavens(d);
  // Setup preview renders directly to the canvas without the battle post pass.
  if (F.forward.w < 0.0) {
    let exposed = max(c * 1.6, vec3f(0.0));
    return vec4f(pow(exposed / (1.0 + exposed),vec3f(0.4545)),1.0);
  }
  return vec4f(c + gridLight(d), 1.0);
}
// the same in two steps for weak devices: the far part at half size, then that picture under a sharp grid
@fragment fn skyFar(i: FullOut) -> @location(0) vec4f { return vec4f(heavens(lookAlong(i.uv)), 1.0); }
@fragment fn skyNear(i: FullOut) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(skyTex, samp, i.uv, 0.0).rgb + gridLight(lookAlong(i.uv)), 1.0);
}
`;

const WGSL_MESH = WGSL_COMMON + /*wgsl*/`
override WARP: bool = true;
override LITE: bool = false;
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var ambientTex: texture_2d<f32>;

struct VIn {
  @location(0) pos: vec3f, @location(1) normal: vec3f, @location(2) mat: f32,
  @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f, @location(6) m3: vec4f,
  @location(7) hull: vec4f,    // rgb, damage 0..1
  @location(8) accent: vec4f,  // rgb, engine power
}
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) local: vec3f,
  @location(3) @interpolate(flat) mat: f32, @location(4) @interpolate(flat) hull: vec4f,
  @location(5) @interpolate(flat) accent: vec4f, @location(6) localN: vec3f,
  @location(7) @interpolate(flat) jump: f32,
  @location(8) @interpolate(flat) markings: vec2f,
}
@vertex fn vs(v: VIn) -> VOut {
  let model = mat4x4f(vec4f(v.m0.xyz,0.0), vec4f(v.m1.xyz,0.0), vec4f(v.m2.xyz,0.0), v.m3);
  var o: VOut;
  let w = model * vec4f(v.pos, 1.0);
  o.clip = F.viewProj * w;
  o.world = w.xyz;
  o.normal = (model * vec4f(v.normal, 0.0)).xyz;
  o.local = v.pos;
  o.localN = v.normal;
  o.jump = v.m0.w;
  o.markings = vec2f(v.m1.w,v.m2.w);
  o.mat = v.mat;
  o.hull = v.hull;
  o.accent = v.accent;
  return o;
}

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  var n = i.normal / max(length(i.normal), 0.00001);
  let view = normalize(F.eye.xyz - i.world);
  let mat = i32(i.mat + 0.5);
  let fine = F.sunColor.w > 0.5;
  var albedo = i.hull.rgb;
  var metal = 0.72;
  var rough = 0.34;
  var emit = vec3f(0.0);
  var occlusion = 1.0;
  let p = i.local;
  let an = abs(i.localN);
  var uv = p.xz;
  if (an.x > an.y && an.x > an.z) { uv = p.zy; } else if (an.z > an.y) { uv = p.xy; }
  // derivatives must be taken outside any per-pixel branch
  let aa = fwidth(uv.x) + fwidth(uv.y);

  if (mat == 1) { albedo = i.accent.rgb * 0.5; rough = 0.26; metal = 0.6; }
  if (mat == 3) { albedo = vec3f(0.028, 0.03, 0.038); metal = 0.9; rough = 0.36; }
  // Fleet recognition bands, contrasting composite armor and recessed optics.
  if (mat == 7) { albedo = vec3f(.79,.76,.66); rough = .63; metal = .18; }
  if (mat == 8) { albedo = mix(i.hull.rgb,vec3f(.16,.145,.09),.42); rough = .47; }
  if (mat == 10) { albedo = vec3f(.38,.105,.032); rough = .38; metal = .61; }
  if (mat == 9) { albedo = vec3f(.024,.04,.064); emit = vec3f(.21,.55,1.)*1.8; }
  if (mat == 5) { albedo = vec3f(0.008, 0.018, 0.032); metal = 0.9; rough = 0.06; }
  if (mat == 2) {
    let flick = 0.85 + 0.15 * sin(F.eye.w * 37.0 + i.world.x * 3.0);
    emit = mix(i.accent.rgb, vec3f(1.0), 0.45) * (0.7 + 5.0 * i.accent.a) * flick;
    albedo = vec3f(0.0);
  }
  if (mat == 4) { emit = i.accent.rgb * (1.9 + 0.5 * sin(F.eye.w * 3.0 + p.x)) * min(i.accent.a + 0.3, 1.0); albedo = vec3f(0.02); }

  if ((mat <= 1 || mat == 8 || mat == 10) && fine) {
    // hull plating: seams with a bevel, per-panel tone, windows and grime
    let g = uv * vec2f(0.34, 1.6);
    let row = floor(g.y);
    let gx = g.x + hash3(vec3f(row, 1.0, 2.0)) * 3.0;
    let cell = vec3f(floor(gx), row, floor(p.y * 1.3));
    let tone = hash3(cell);
    let fade = clamp(1.4 - aa * 3.5, 0.0, 1.0);
    albedo *= 1.0 + (tone - 0.5) * 0.2 * fade;
    rough = clamp(rough + (hash3(cell + 7.0) - 0.5) * 0.3 * fade, 0.12, 0.9);
    let edge = min(min(fract(gx), 1.0 - fract(gx)) / 0.34, min(fract(g.y), 1.0 - fract(g.y)) / 1.6);
    let seam = 1.0 - smoothstep(0.0, 0.028 + aa, edge);
    albedo *= 1.0 - seam * 0.3 * fade;
    occlusion *= 1.0 - seam * 0.3 * fade;
    let grime = fbm(p * 0.9, 3);
    albedo *= 0.82 + 0.36 * grime;
    rough = clamp(rough + (grime - 0.45) * 0.3, 0.1, 0.92);
    let w = uv * vec2f(4.0, 5.5);
    if (an.y < 0.8 && tone > 0.86 && abs(fract(w.y) - 0.5) < 0.2 && abs(fract(w.x) - 0.5) < 0.28 && hash3(vec3f(floor(w), 3.0)) > 0.55) {
      emit += vec3f(1.0, 0.5, 0.2) * 1.3 * clamp(1.0 - aa * 2.5, 0.0, 1.0);
    }
  }
  let fleet = i.markings.x;
  if (fleet >= 3.0 && mat <= 1) {
    rough = 0.16;
    if (fleet == 4.0) {
      let shift = 1.0 - abs(dot(view,n));
      albedo = mix(albedo,vec3f(.28,.035,.45),shift);
    }
  }
  if (fleet > 0.0 && fleet < 3.0 && mat <= 1 && an.y > .65) {
    if (fleet == 2.0 && abs(p.x+2.0)<.5) {
      albedo = select(vec3f(.026),vec3f(.86,.42,.02),fract(p.z+p.x)>.5);
    }
    // Two-digit identification stencil, projected onto dorsal armour.
    let q = (p.xz + vec2f(1.4,1.0))*2.5;
    if (aa < .6 && all(q>=vec2f(0.0)) && q.x<7.0 && q.y<5.0) {
      let glyph = array<u32,10>(31599u,29850u,29671u,31207u,18925u,31183u,31695u,18727u,31727u,31215u);
      let col = u32(q.x)%4u;
      let digit = select(u32(i.markings.y)/10u,u32(i.markings.y),q.x>=4.0)%10u;
      if (col<3u && (glyph[digit] & (1u << (u32(q.y)*3u+col))) != 0u) {
        albedo = mix(albedo,vec3f(.86),.78);
      }
    }
  }
  if (mat == 6) {
    let a = noise3(p * 3.0 + i.hull.a * 40.0);
    var grain = 0.5;
    if (fine) {
      grain = fbm(p * 2.4, 5);
      let bump = vec3f(noise3(p * 7.0), noise3(p * 7.0 + 5.0), noise3(p * 7.0 + 11.0)) - 0.5;
      n = normalize(n + bump * 0.8 + (vec3f(noise3(p * 2.3), noise3(p * 2.3 + 3.0), noise3(p * 2.3 + 9.0)) - 0.5) * 0.9);
      let pit = smoothstep(0.55, 0.75, noise3(p * 4.0 + 2.0));
      occlusion = 1.0 - pit * 0.45;
    }
    albedo = i.hull.rgb * (0.35 + 1.25 * grain);
    metal = 0.08;
    rough = 0.82;
    emit = i.accent.rgb * smoothstep(0.8, 0.87, a) * i.accent.a;
  } else if (mat != 2) {
    // battle damage: scorching, then glowing cracks
    let dmg = i.hull.a;
    if (dmg > 0.05) {
      let burn = noise3(p * 1.1) * 0.65 + noise3(p * 3.6) * 0.35;
      let scorch = smoothstep(1.0 - dmg * 0.85, 1.12 - dmg * 0.85, burn);
      albedo *= 1.0 - scorch * 0.85;
      rough = mix(rough, 0.9, scorch);
      let crack = 1.0 - smoothstep(0.0, 0.07, abs(noise3(p * 2.2) - 0.5));
      emit += vec3f(1.0, 0.32, 0.05) * crack * scorch * 2.6 * (0.7 + 0.3 * sin(F.eye.w * 9.0 + p.x * 5.0));
    }
  }

  // physically based shading: GGX highlight, sky reflection, ambient from the sky
  let sun = F.sun.xyz;
  let f0 = mix(vec3f(0.04), albedo, metal);
  let diff = albedo * (1.0 - metal);
  let ndv = max(dot(n, view), 0.001);
  let ndl = max(dot(n, sun), 0.0);
  let h = normalize(sun + view);
  let ndh = max(dot(n, h), 0.0);
  let a2 = max(rough * rough * rough * rough, 0.0004);
  let denom = ndh * ndh * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159 * denom * denom);
  let k = (rough + 1.0) * (rough + 1.0) * 0.125;
  let G = 0.25 / ((ndv * (1.0 - k) + k) * (ndl * (1.0 - k) + k));
  let fres = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, view), 0.0), 5.0);
  var col = (diff + fres * min(D * G, 12.0)) * F.sunColor.rgb * ndl;

  let refl = reflect(-view, n);
  let soft = textureSampleLevel(ambientTex, samp, skyUv(refl), 0.0).rgb;
  var env = soft;
  var around = soft;
  if (!LITE) {
    env = mix(textureSampleLevel(skyTex, samp, skyUv(refl), 0.0).rgb, soft, clamp(rough * 1.6, 0.0, 1.0));
    around = textureSampleLevel(ambientTex, samp, skyUv(n), 0.0).rgb;
  }
  // bounce light from the planet below
  let below = F.atmosphere.rgb * max(-n.y, 0.0) * 0.16;
  col += (diff * (around * 0.95 + vec3f(0.018, 0.022, 0.034) + below) + env * (f0 + (max(vec3f(1.0 - rough), f0) - f0) * pow(1.0 - ndv, 5.0)) * 1.75
          + f0 * (vec3f(0.038, 0.048, 0.072) + below)) * occlusion;
  col += F.atmosphere.rgb * pow(1.0 - ndv, 4.0) * 0.2;
  // a hard rim in the owner's colour keeps dark silhouettes legible
  if (mat != 6) { col += (i.accent.rgb * 0.3 + vec3f(0.03, 0.055, 0.1)) * pow(1.0 - ndv, 3.0) * (0.45 + 0.55 * (1.0 - ndl)); }

  // Compress sun glints on naval plating before adding engine and gun light.
  if (fleet > 0.0 && fleet < 3.0) {
    let peak = max(col.x,max(col.y,col.z));
    col *= 1.0 / (1.0 + max(peak-.35,0.0)*.83);
  }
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
    let spec = pow(max(dot(n, normalize(dir + view)), 0.0), 40.0) * 1.6;
    col += (diff * 0.8 + f0 * spec) * light.color.rgb * max(dot(n, dir), 0.0) * fall * fall;
  }
  if (WARP && i.jump > 0.0) {
    let grain = fract(52.982 * fract(dot(floor(i.clip.xy),vec2f(0.06711,0.00584))));
    if (grain < smoothstep(0.62,1.0,i.jump)) { discard; }
    return vec4f(mix(col+emit,vec3f(0.008,0.004,0.023),smoothstep(0.0,0.62,i.jump)),1.0);
  }
  return vec4f(col + emit, 1.0);
}
`;

// additive glows, bolts, trails and ground markers
const WGSL_SPRITE = WGSL_COMMON + /*wgsl*/`
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) color: vec4f, @location(2) @interpolate(flat) shape: f32 }
@vertex fn vs(@builtin(vertex_index) vi: u32,
              @location(0) a: vec4f,      // xyz, width
              @location(1) b: vec4f,      // xyz, shape
              @location(2) color: vec4f) -> VOut {
  var corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let c = corners[vi];
  let shape = i32(b.w + 0.5);
  var world: vec3f;
  var o: VOut;
  o.uv = c;
  if (shape == 1) {          // line from a to b, turned towards the camera
    let axis = b.xyz - a.xyz;
    let mid = (a.xyz + b.xyz) * 0.5;
    var side = cross(axis, F.eye.xyz - mid);
    let l = length(side);
    if (l < 0.0001) { side = F.right.xyz; } else { side = side / l; }
    let dir = axis / max(length(axis), 0.0001);
    world = mix(a.xyz, b.xyz, c.x * 0.5 + 0.5) + side * c.y * a.w + dir * c.x * a.w * 0.6;
  } else if (shape == 2 || shape == 3) {   // flat on the battle plane
    world = a.xyz + vec3f(c.x, 0.0, c.y) * a.w;
  } else {                   // billboard
    world = a.xyz + (F.right.xyz * c.x + F.up.xyz * c.y) * a.w / length(F.up.xyz);
  }
  o.clip = F.viewProj * vec4f(world, 1.0);
  o.color = color;
  o.shape = b.w;
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let shape = i32(i.shape + 0.5);
  let r = length(i.uv);
  let w = fwidth(r) * 1.5;
  var k = 0.0;
  var white = 0.0;
  if (shape == 0) {            // soft glow with a hot core
    k = pow(max(1.0 - r, 0.0), 2.0);
    white = pow(max(1.0 - r * 2.2, 0.0), 2.0);
  } else if (shape == 1) {     // bolt / beam
    let across = max(1.0 - abs(i.uv.y), 0.0);
    let ends = smoothstep(1.0, 0.65, abs(i.uv.x));
    k = pow(across, 2.2) * ends;
    white = pow(across, 9.0) * ends;
  } else if (shape == 2) {     // ring, a few pixels thick at any size
    let t = clamp(w * 2.2, 0.008, 0.14);
    k = smoothstep(1.0 - t - w, 1.0 - t * 0.6, r) * smoothstep(1.0, 1.0 - t * 0.25, r);
  } else if (shape == 3) {     // shockwave
    k = pow(smoothstep(0.35, 0.95, r), 3.0) * smoothstep(1.0, 0.92, r);
  } else if (shape == 4) {     // ragged fireball
    let a = atan2(i.uv.y, i.uv.x);
    let edge = 0.8 + 0.12 * sin(a * 5.0 + i.color.a * 13.0) + 0.08 * sin(a * 11.0 - i.color.a * 7.0);
    let mottled = 0.45 + 0.75 * noise3(vec3f(i.uv * 3.5, i.color.a * 4.0)) * (0.6 + noise3(vec3f(i.uv * 9.0, i.color.a * 9.0)));
    k = pow(max(1.0 - r / edge, 0.0), 0.8) * mottled;
    white = pow(max(1.0 - r * 2.0, 0.0), 2.0) * i.color.a;
  } else {                     // plasma orb: bright shell around a dense centre
    let swirl = noise3(vec3f(i.uv * 4.0, F.eye.w * 5.0));
    k = pow(max(1.0 - r, 0.0), 1.2) * (0.7 + swirl * 0.7) + smoothstep(0.3, 0.55, r) * smoothstep(0.8, 0.55, r) * 0.7;
    white = pow(max(1.0 - r * 2.0, 0.0), 1.5);
  }
  let col = i.color.rgb * k + vec3f(white) * max(max(i.color.r, i.color.g), i.color.b) * 0.7;
  return vec4f(col * i.color.a, 0.0);
}
`;

const WGSL_SHIELD = WGSL_COMMON + /*wgsl*/`
struct VOut { @builtin(position) clip: vec4f, @location(0) n: vec3f, @location(1) world: vec3f,
  @location(2) @interpolate(flat) hit: vec4f, @location(3) @interpolate(flat) color: vec4f }
@vertex fn vs(@location(0) p: vec3f, @location(1) centre: vec4f, @location(2) hit: vec4f, @location(3) color: vec4f) -> VOut {
  var o: VOut;
  let w = centre.xyz + p * centre.w * vec3f(1.0, 0.7, 1.0);
  o.clip = F.viewProj * vec4f(w, 1.0);
  o.n = p;
  o.world = w;
  o.hit = hit;
  o.color = color;
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let view = normalize(F.eye.xyz - i.world);
  let n = normalize(i.n);
  let rim = pow(1.0 - abs(dot(n, view)), 2.0);
  let near = max(dot(n, i.hit.xyz), 0.0);
  let cells = abs(noise3(n * 7.0 + vec3f(0.0, F.eye.w * 2.0, 0.0)) - 0.5);
  let lines = 1.0 - smoothstep(0.0, 0.09, cells);
  let ripple = 0.5 + 0.5 * sin(acos(clamp(dot(n, i.hit.xyz), -1.0, 1.0)) * 16.0 - F.eye.w * 22.0);
  let k = (rim * 0.04 + pow(near, 7.0) * (0.45 + ripple * 0.4) + lines * pow(near, 4.0) * 0.5) * i.hit.w * i.hit.w;
  return vec4f(i.color.rgb * k, 0.0);
}
`;

const WGSL_POST = WGSL_COMMON + /*wgsl*/`
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var bloomTex: texture_2d<f32>;

override LITE: bool = false;
// one bad pixel (not-a-number or infinite) would smear into a black square through the blur, so none gets past here
fn tap(uv: vec2f) -> vec3f {
  let c = textureSampleLevel(srcTex, samp, uv, 0.0).rgb;
  if (any((bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u))) { return vec3f(0.0); }
  return clamp(c, vec3f(0.0), vec3f(48.0));
}

@fragment fn down(i: FullOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(srcTex));
  if (LITE) {
    return vec4f((tap(i.uv + t * vec2f(-1, -1)) + tap(i.uv + t * vec2f(1, -1)) + tap(i.uv + t * vec2f(-1, 1)) + tap(i.uv + t * vec2f(1, 1))) * 0.25, 1.0);
  }
  var c = tap(i.uv) * 0.5;
  c += (tap(i.uv + t * vec2f(-1, -1)) + tap(i.uv + t * vec2f(1, -1)) + tap(i.uv + t * vec2f(-1, 1)) + tap(i.uv + t * vec2f(1, 1))) * 0.125;
  return vec4f(c, 1.0);
}
@fragment fn up(i: FullOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(srcTex));
  if (LITE) {
    let s = t * 0.75;
    return vec4f((tap(i.uv - s) + tap(i.uv + s) + tap(i.uv + vec2f(s.x, -s.y)) + tap(i.uv + vec2f(-s.x, s.y))) * 0.25, 1.0);
  }
  var c = tap(i.uv) * 4.0;
  c += (tap(i.uv + t * vec2f(-1, 0)) + tap(i.uv + t * vec2f(1, 0)) + tap(i.uv + t * vec2f(0, -1)) + tap(i.uv + t * vec2f(0, 1))) * 2.0;
  c += tap(i.uv + t * vec2f(-1, -1)) + tap(i.uv + t * vec2f(1, -1)) + tap(i.uv + t * vec2f(-1, 1)) + tap(i.uv + t * vec2f(1, 1));
  return vec4f(c / 16.0, 1.0);
}
@fragment fn final_(i: FullOut) -> @location(0) vec4f {
  let off = (i.uv - 0.5) * dot(i.uv - 0.5, i.uv - 0.5) * 0.0035;
  var c = tap(i.uv);
  if (!LITE) { c = vec3f(tap(i.uv + off).r, c.g, tap(i.uv - off).b); }
  c += textureSampleLevel(bloomTex, samp, i.uv, 0.0).rgb * select(0.1, 0.133, LITE);   // three layers of glow there, not four
  c *= 0.93;
  // filmic curve, then a touch of contrast and saturation
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  let v = i.uv - 0.5;
  c *= 1.0 - dot(v, v) * 0.62;
  c = pow(c, vec3f(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  let grey = dot(c, vec3f(0.299, 0.587, 0.114));
  c = mix(vec3f(grey), c, 1.06);
  c += (hash3(vec3f(i.pos.xy, fract(F.eye.w) * 100.0)) - 0.5) / 180.0;
  return vec4f(c, 1.0);
}
`;
