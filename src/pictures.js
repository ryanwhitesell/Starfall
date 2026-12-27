// ============================================================================
// Ship pictures (a trial for weak devices): each hull is drawn once, in detail, from a ring of
// directions. The battle then lays the nearest picture along the ship's deck, two triangles a ship.
// Paint, light and surface direction are kept apart, so the sun and gunfire still light it.
// ============================================================================
const PICTURE = { turns: 16, tilts: [0.4, 0.8, 1.25], levels: 4, perFrame: 3 };

// the hull shader up to the point where light falls on it
const WGSL_PICTURE_PAINT = WGSL_FLEET.slice(0, WGSL_FLEET.indexOf('  rough = clamp(rough, 0.07, 0.95);')).replace('@fragment fn fs(i: VOut) -> @location(0) vec4f {', `
struct Paint { @location(0) paint: vec4f, @location(1) form: vec4f }
@fragment fn fs(i: VOut) -> Paint {`) + /*wgsl*/`
  let both = c + emit;
  let shine = dot(emit, vec3f(0.33)) / max(dot(both, vec3f(0.33)), 0.0001);
  var o: Paint;
  o.paint = vec4f(sqrt(clamp(both * 0.25, vec3f(0.0), vec3f(1.0))), 1.0);
  o.form = vec4f(dot(n, F.right.xyz) * 0.5 + 0.5, dot(n, F.up.xyz) * 0.5 + 0.5, clamp(shine, 0.0, 1.0), clamp(open, 0.0, 1.0));
  return o;
}`;

// each smaller copy is the plain average of the large picture
const WGSL_PICTURE_SHRINK = /*wgsl*/`
@group(0) @binding(0) var paintTex: texture_2d<f32>;
@group(0) @binding(1) var formTex: texture_2d<f32>;
override N: i32 = 2;
struct Paint { @location(0) paint: vec4f, @location(1) form: vec4f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }
@fragment fn fs(@builtin(position) at: vec4f) -> Paint {
  let start = vec2i(at.xy) * N;
  var o: Paint;
  var facing = vec3f(0.0);
  for (var y = 0; y < N; y++) { for (var x = 0; x < N; x++) {
    // brightness adds up as light, not as the stored square roots
    let p = textureLoad(paintTex, start + vec2i(x, y), 0);
    let f = textureLoad(formTex, start + vec2i(x, y), 0);
    let light = p.rgb * p.rgb;
    o.paint += vec4f(light, p.a);
    o.form += vec4f(0.0, 0.0, f.z * dot(light, vec3f(1.0)), f.w);
    let flat_ = f.xy * 2.0 - 1.0;
    facing += vec3f(flat_, sqrt(max(1.0 - dot(flat_, flat_), 0.0))) * p.a;
  } }
  let k = 1.0 / f32(N * N);
  let cover = max(o.paint.a, 1.0);
  let shine = o.form.z / max(dot(o.paint.rgb, vec3f(1.0)), 0.0001);
  // both pictures are stored times how much of the pixel the ship covers
  o.paint = vec4f(sqrt(o.paint.rgb / cover), 1.0) * o.paint.a * k;
  let way = facing / max(length(facing), 0.0001);
  o.form = vec4f((way.xy * 0.5 + 0.5) * o.paint.a, shine * o.paint.a, o.form.w * k);
  return o;
}`;

const WGSL_PICTURE = WGSL_COMMON + /*wgsl*/`
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var ambientTex: texture_2d<f32>;
struct Info { reach: vec4f }
@group(1) @binding(0) var<uniform> I: Info;
@group(1) @binding(1) var paintTex: texture_2d_array<f32>;
@group(1) @binding(2) var formTex: texture_2d_array<f32>;
@group(1) @binding(3) var smooth_: sampler;
const TURN = 6.2831853 / ${PICTURE.turns}.0;
const TILTS = array<f32, ${PICTURE.tilts.length}>(${PICTURE.tilts.map((t) => t.toFixed(3)).join(', ')});
struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f, @location(1) uv: vec4f,          // in the nearest picture, and in the next one round
  @location(2) @interpolate(flat) pick: vec3f,                  // their layers, and how far to fade to the second
  // the pictures' own right, up and outward directions, turned with the ship
  @location(3) @interpolate(flat) r: vec3f, @location(4) @interpolate(flat) u: vec3f, @location(5) @interpolate(flat) d: vec3f,
  @location(6) @interpolate(flat) r2: vec3f, @location(7) @interpolate(flat) u2: vec3f, @location(8) @interpolate(flat) d2: vec3f,
  @location(9) @interpolate(flat) accent: vec4f, @location(10) @interpolate(flat) damage: vec2f,
}
fn rightOf(a: f32) -> vec3f { return vec3f(sin(a), 0.0, -cos(a)); }
fn upOf(a: f32, el: f32) -> vec3f { return vec3f(-cos(a) * sin(el), cos(el), -sin(a) * sin(el)); }
fn outOf(a: f32, el: f32) -> vec3f { return vec3f(cos(a) * cos(el), sin(el), sin(a) * cos(el)); }
@vertex fn vs(@builtin(vertex_index) k: u32,
  @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f, @location(6) m3: vec4f, @location(7) hull: vec4f, @location(8) accent: vec4f) -> VOut {
  let corner = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[k];
  let M = mat3x3f(m0.xyz, m1.xyz, m2.xyz);
  // where the camera is, seen from the ship
  let e = normalize((F.eye.xyz - m3.xyz) * M);
  let around = atan2(e.z, e.x) / TURN;
  let turn = round(around);
  let off = around - turn;
  let turn2 = turn + select(-1.0, 1.0, off >= 0.0);
  let tilt = asin(clamp(e.y, -1.0, 1.0));
  var best = 0;
  for (var t = 1; t < ${PICTURE.tilts.length}; t++) { if (abs(TILTS[t] - tilt) < abs(TILTS[best] - tilt)) { best = t; } }
  let a = turn * TURN;
  let a2 = turn2 * TURN;
  let el = TILTS[best];
  let ahead = vec3f(cos(around * TURN), 0.0, sin(around * TURN));
  let r = rightOf(around * TURN);
  // the picture lies along the deck, so it keeps turning smoothly between two directions, and leans up a
  // little for the height of the ship, which is what shows when the camera is low
  let p = (r * corner.x + (vec3f(0.0, 0.35, 0.0) - ahead) * corner.y / (sin(el) + 0.35 * cos(el))) * 1.04;
  let w = M * p * I.reach.x + m3.xyz;
  let S = 1.0 / length(m0.xyz);
  var o: VOut;
  o.clip = F.viewProj * vec4f(w, 1.0);
  o.world = w;
  o.uv = vec4f(dot(p, rightOf(a)), -dot(p, upOf(a, el)), dot(p, rightOf(a2)), -dot(p, upOf(a2, el))) * 0.5 + 0.5;
  let base = best * ${PICTURE.turns};
  o.pick = vec3f(f32(base + (i32(turn) + ${PICTURE.turns * 2}) % ${PICTURE.turns}), f32(base + (i32(turn2) + ${PICTURE.turns * 2}) % ${PICTURE.turns}), 0.5 * smoothstep(0.3, 0.5, abs(off)));
  o.r = M * rightOf(a) * S;
  o.u = M * upOf(a, el) * S;
  o.d = M * outOf(a, el) * S;
  o.r2 = M * rightOf(a2) * S;
  o.u2 = M * upOf(a2, el) * S;
  o.d2 = M * outOf(a2, el) * S;
  o.accent = accent;
  o.damage = vec2f(hull.a, m2.w);
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let paint1 = textureSampleBias(paintTex, smooth_, i.uv.xy, i32(i.pick.x + 0.5), -0.5);
  let form1 = textureSampleBias(formTex, smooth_, i.uv.xy, i32(i.pick.x + 0.5), -0.5);
  let paint2 = textureSampleBias(paintTex, smooth_, i.uv.zw, i32(i.pick.y + 0.5), -0.5);
  let form2 = textureSampleBias(formTex, smooth_, i.uv.zw, i32(i.pick.y + 0.5), -0.5);
  let fade = i.pick.z;
  let paint = mix(paint1, paint2, fade);
  if (paint.a < 0.08) { discard; }
  let q = mix(form1, form2, fade) / paint.a;
  let root = paint.rgb / paint.a;
  let both = root * root * 4.0;
  // each picture holds directions as seen from its own side
  let flat1 = form1.xy / max(paint1.a, 0.01) * 2.0 - 1.0;
  let flat2 = form2.xy / max(paint2.a, 0.01) * 2.0 - 1.0;
  let n = normalize((i.r * flat1.x + i.u * flat1.y + i.d * sqrt(max(1.0 - dot(flat1, flat1), 0.02))) * paint1.a * (1.0 - fade)
    + (i.r2 * flat2.x + i.u2 * flat2.y + i.d2 * sqrt(max(1.0 - dot(flat2, flat2), 0.02))) * paint2.a * fade);
  let view = normalize(F.eye.xyz - i.world);
  var c = both * (1.0 - q.z);
  var emit = both * q.z;
  // hurt ships char in patches and their light goes out
  if (i.damage.x > 0.05) {
    let burn = noise3(vec3f(i.uv.xy * 14.0, i.damage.y));
    let scorch = smoothstep(1.0 - i.damage.x * 0.85, 1.12 - i.damage.x * 0.85, burn);
    c *= 1.0 - scorch * 0.85;
    emit = emit * (1.0 - scorch * 0.9) + vec3f(1.0, 0.32, 0.05) * scorch * smoothstep(0.75, 0.95, burn) * 0.8;
  }
  let sun = F.sun.xyz;
  let ndv = max(dot(n, view), 0.0);
  let ndl = max(dot(n, sun), 0.0);
  let f0 = mix(vec3f(0.045), c, 0.45);
  let diff = c * 0.5;
  // the solid hulls' own glint, for a middling polish
  let hv = normalize(sun + view);
  let ndh = max(dot(n, hv), 0.0);
  let d = ndh * ndh * (0.0625 - 1.0) + 1.0;
  let glint = (f0 + (1.0 - f0) * pow(1.0 - max(dot(hv, view), 0.0), 5.0)) * min(0.0199 / (d * d) / (4.0 * mix(ndl * ndv, 1.0, 0.25) + 0.05), 7.0);
  let ao = mix(1.0, q.w * q.w, 0.85);
  var col = (diff + glint) * ndl * smoothstep(0.12, 0.62, q.w) * F.sunColor.rgb * 1.9;
  let soft = textureSampleLevel(ambientTex, samp, skyUv(reflect(-view, n)), 0.0).rgb;
  let fe = f0 + (max(vec3f(0.5), f0) - f0) * pow(1.0 - ndv, 5.0);
  col += (diff * (soft * 1.5 + mix(vec3f(0.05, 0.065, 0.11), vec3f(0.17, 0.20, 0.27), n.y * 0.5 + 0.5)) + fe * (soft * 1.5 + vec3f(0.07, 0.085, 0.12))) * ao;
  let back = normalize(vec3f(-sun.x, 0.35, -sun.z));
  col += (diff + f0 * 0.8) * max(dot(n, back), 0.0) * vec3f(0.30, 0.55, 1.0) * 0.55 * ao;
  col += (i.accent.rgb * 0.22 + vec3f(0.03, 0.05, 0.09)) * pow(1.0 - ndv, 3.5) * 0.5 * ao;
  for (var l = 0; l < 8; l++) {
    let light = F.lights[l];
    if (light.pos.w <= 0.0) { break; }
    let to = light.pos.xyz - i.world;
    let dist = length(to);
    let fall = max(1.0 - dist / light.pos.w, 0.0);
    col += (diff * 1.2 + f0 * 0.1) * light.color.rgb * max(dot(n, to / max(dist, 0.001)), 0.0) * fall * fall * mix(1.0, q.w, 0.5);
  }
  return vec4f((col + emit) * paint.a, paint.a);
}`;

// gpu: the parts of the renderer this needs
function createPictures(gpu) {
  const { Q, device, module, buffer, meshes, meshLayout, hullLayout, meshEntries, instanceLayout, hullVertex, drawPart, SCENE, SAMPLES } = gpu;
  const RT = GPUTextureUsage.RENDER_ATTACHMENT, TB = GPUTextureUsage.TEXTURE_BINDING, FMT = 'rgba8unorm';
  const pictures = { on: false, made: 0, bytes: 0, waiting: () => queue.length };
  let queue = [], all = [], tools = null, serial = 0;

  function prepare() {
    const uniform = buffer(FRAME_FLOATS * 4, GPUBufferUsage.UNIFORM), instances = buffer(64 * INST_FLOATS * 4, GPUBufferUsage.VERTEX), paint = module(WGSL_PICTURE_PAINT), shrink = module(WGSL_PICTURE_SHRINK), code = module(WGSL_PICTURE);
    const paintPipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [meshLayout, hullLayout] }),
      vertex: { module: paint, entryPoint: 'vs', buffers: [hullVertex, instanceLayout] },
      fragment: { module: paint, entryPoint: 'fs', targets: [{ format: FMT }, { format: FMT }] },
      primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });
    const kind = (binding, k) => ({ binding, visibility: GPUShaderStage.FRAGMENT, ...k });
    const shrinkLayout = device.createBindGroupLayout({ entries: [kind(0, { texture: {} }), kind(1, { texture: {} })] });
    const shrinkPipes = Array.from({ length: PICTURE.levels }, (_, l) => device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [shrinkLayout] }),
      vertex: { module: shrink, entryPoint: 'vs' }, fragment: { module: shrink, entryPoint: 'fs', constants: { N: 2 << l }, targets: [{ format: FMT }, { format: FMT }] },
    }));
    const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }, kind(1, { texture: { viewDimension: '2d-array' } }), kind(2, { texture: { viewDimension: '2d-array' } }), kind(3, { sampler: {} })] });
    const pipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [meshLayout, layout] }),
      vertex: { module: code, entryPoint: 'vs', buffers: [instanceLayout] },
      fragment: { module: code, entryPoint: 'fs', targets: [{ format: SCENE, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
      primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }, multisample: { count: SAMPLES },
    });
    const smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 });
    return { uniform, instances, paintPipe, shrinkLayout, shrinkPipes, layout, pipe, smooth, big: new Map(), frame: device.createBindGroup({ layout: meshLayout, entries: [{ binding: 0, resource: { buffer: uniform } }, ...meshEntries] }) };
  }
  // the large picture everything is drawn on first, one for each size
  function canvasFor(size) {
    let b = tools.big.get(size);
    if (!b) {
      const make = (format, usage) => device.createTexture({ size: [size, size], format, usage }).createView();
      const paint = make(FMT, RT | TB), form = make(FMT, RT | TB);
      tools.big.set(size, (b = { paint, form, depth: make('depth24plus', RT), group: device.createBindGroup({ layout: tools.shrinkLayout, entries: [{ binding: 0, resource: paint }, { binding: 1, resource: form }] }) }));
    }
    return b;
  }

  // the hull with its turrets at rest: what to draw, and where
  function subject(base, skin) {
    const hull = [hullStore.get(base.unit, 1), ...base.medium.parts().slice(1)], list = [], at = { data: new Float32Array(16 * INST_FLOATS), count: 0 };
    const put = (group, parts, x, y, z, yaw, turn, k, power) => { list.push({ group, parts }); writeInstance(at, x, y, z, yaw, 0, turn, k, skin.paint, 0, skin.accent, power, 0, skin.mark, 0); };
    put(base.group, hull, 0, 0, 0, 0, 0, 1, 0.7);
    for (const m of base.mounts) {
      const ca = Math.cos(m.yaw), sa = Math.sin(m.yaw), turn = m.down ? Math.PI : 0, house = meshes.get(`gun:house${m.guns}`), barrel = meshes.get(`gun:gun${m.len}`);
      if (at.count > 58) break;
      for (let b = 0; b < m.guns && barrel; b++) {
        const q = (b - (m.guns - 1) / 2) * (m.guns > 2 ? 0.95 : 1.25) * m.k * (m.down ? -1 : 1);
        put(barrel.group, barrel.parts(), m.p[0] - sa * q, m.p[1], m.p[2] + ca * q, m.yaw, turn, m.k, 0);
      }
      if (house) put(house.group, house.parts(), m.p[0], m.p[1], m.p[2], m.yaw, turn, m.k, 0);
    }
    const [sx, sy, sz] = base.scale;
    for (const name of MOVING[base.unit] || []) {
      const p = hull[0].pieces[name], piece = meshes.get(`${base.medium.name}:${name}`);
      if (p && piece && at.count < 63) put(piece.group, [p], p.pivot[0] * sx, p.pivot[1] * sy, p.pivot[2] * sz, 0, 0, 1, 0);
    }
    return { list, data: at.data, count: at.count };
  }

  // the picture of a ship in one side's colours, or nothing until it is drawn
  pictures.get = (base, who, paint, mark, accent, radius) => {
    let skin = (base.skins ||= [])[who];
    if (skin && skin.paint === paint && skin.mark === mark && skin.accent === accent) return skin.ready ? skin : null;
    if (!hullStore.ready.has(base.unit + '/1')) { hullStore.want(base.unit, 1); return null; }
    tools ||= prepare();
    const p = FLEET_HULLS.extent(base.unit), [sx, sy, sz] = base.scale;
    let reach = 0;
    for (let i = 0; i < p.length; i += 3) reach = Math.max(reach, Math.hypot(p[i] * sx, p[i + 1] * sy, p[i + 2] * sz));
    reach *= 1.06;
    // as sharp as the ship can get on the screen before the solid model takes over
    const cell = clamp(Math.round(Math.min(Q.picturePx, radius * 12) * Q.pictureScale * (reach / radius) / 16) * 16, 48, 176), layers = PICTURE.turns * PICTURE.tilts.length;
    const make = () => device.createTexture({ size: [cell, cell, layers], format: FMT, mipLevelCount: PICTURE.levels, usage: RT | TB });
    const textures = [make(), make()], info = buffer(16, GPUBufferUsage.UNIFORM), bytes = cell * cell * layers * 8 * 1.33;
    device.queue.writeBuffer(info, 0, new Float32Array([reach, 0, 0, 0]));
    skin = base.skins[who] = { name: `picture:${++serial}`, picture: true, paint, mark, accent, base, cell, reach, textures, info, bytes, layer: 0, layers, ready: false, verts: 6, count: 0, data: new Float32Array(16 * INST_FLOATS), buffer: { destroy() {} },
      group: device.createBindGroup({ layout: tools.layout, entries: [{ binding: 0, resource: { buffer: info } }, ...textures.map((t, i) => ({ binding: i + 1, resource: t.createView({ dimension: '2d-array' }) })), { binding: 3, resource: tools.smooth }] }) };
    all.push(skin);
    queue.push(skin);
    pictures.bytes += bytes;
    return null;
  };

  // a few directions each frame, so that the battle does not stop for it
  pictures.work = () => {
    const skin = queue[0];
    if (!skin) return;
    skin.subject ||= subject(skin.base, skin);
    const { list, data, count } = skin.subject, size = skin.cell * 2, big = canvasFor(size), E = skin.reach, f = new Float32Array(FRAME_FLOATS);
    device.queue.writeBuffer(tools.instances, 0, data, 0, count * INST_FLOATS);
    for (let n = 0; n < PICTURE.perFrame && skin.layer < skin.layers; n++, skin.layer++) {
      const a = (skin.layer % PICTURE.turns) * 2 * Math.PI / PICTURE.turns, el = PICTURE.tilts[Math.floor(skin.layer / PICTURE.turns)], c = Math.cos(a), s = Math.sin(a), ce = Math.cos(el), se = Math.sin(el);
      const r = [s, 0, -c], u = [-c * se, ce, -s * se], d = [c * ce, se, s * ce], z = -0.45 / E;
      f.set([r[0] / E, u[0] / E, d[0] * z, 0, r[1] / E, u[1] / E, d[1] * z, 0, r[2] / E, u[2] / E, d[2] * z, 0, 0, 0, 0.5, 1]);
      f.set([d[0] * 1e5, d[1] * 1e5, d[2] * 1e5, 3, ...r, 1, ...u, 1, -d[0], -d[1], -d[2], 1], 16);
      device.queue.writeBuffer(tools.uniform, 0, f);
      const enc = device.createCommandEncoder(), target = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
      const pass = enc.beginRenderPass({ colorAttachments: [target(big.paint), target(big.form)], depthStencilAttachment: { view: big.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
      pass.setPipeline(tools.paintPipe);
      pass.setBindGroup(0, tools.frame);
      list.forEach(({ group, parts }, i) => {
        pass.setBindGroup(1, group);
        pass.setVertexBuffer(1, tools.instances, i * INST_FLOATS * 4);
        for (const p of parts) drawPart(pass, p, 1);
      });
      pass.end();
      for (let l = 0; l < PICTURE.levels; l++) {
        const small = enc.beginRenderPass({ colorAttachments: skin.textures.map((t) => target(t.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: skin.layer, arrayLayerCount: 1 }))) });
        small.setPipeline(tools.shrinkPipes[l]);
        small.setBindGroup(0, big.group);
        small.draw(3);
        small.end();
      }
      device.queue.submit([enc.finish()]);
    }
    if (skin.layer < skin.layers) return;
    queue.shift();
    skin.subject = null;
    skin.ready = true;
    pictures.made++;
    meshes.set(skin.name, skin);
  };

  pictures.draw = (pass, instanceBuffer) => {
    if (!tools) return;
    pass.setPipeline(tools.pipe);
    for (const m of all) {
      if (!m.ready || !m.draw) continue;
      pass.setBindGroup(1, m.group);
      pass.setVertexBuffer(0, instanceBuffer, m.offset * INST_FLOATS * 4);
      pass.draw(6, m.draw);
    }
  };

  // each match has its own ships and colours
  pictures.clear = () => {
    for (const m of all) { m.textures.forEach((t) => t.destroy()); m.info.destroy(); meshes.delete(m.name); m.base.skins = undefined; }
    all = []; queue = [];
    pictures.made = pictures.bytes = 0;
  };
  return pictures;
}
