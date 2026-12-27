// ============================================================================
// WebGPU renderer. Reads scene buffers filled by the game; knows no game rules.
// ============================================================================
const MAX_INSTANCES = 16000, MAX_SPRITES = 70000, MAX_SHIELDS = 500, MAX_LIGHTS = 32;
const INST_FLOATS = 24, SPRITE_FLOATS = 12, SHIELD_FLOATS = 12;
const LIGHT_BASE = 68, FRAME_FLOATS = LIGHT_BASE + MAX_LIGHTS * 8;
const HDR = 'rgba16float';

// what each quality level costs
const QUALITY = {
  low: { level: 0, scale: 0.75, maxWidth: 1280, samples: 1, bloom: 3, sky: 1024, planet: 1024, sprites: 16000, particles: 0.35, shields: 80, lodPx: 60, picturePx: 60, pictureScale: 1.7, tinyPx: 22, midPx: 130, hullPx: 1e9, rocks: 0.35, lite: true },
  medium: { level: 1, scale: 0.9, maxWidth: 1920, samples: 1, bloom: 5, sky: 2048, planet: 1536, sprites: 36000, particles: 0.65, shields: 200, lodPx: 18, picturePx: 60, pictureScale: 2.2, midPx: 44, hullPx: 150, rocks: 0.65 },
  high: { level: 2, scale: 1.0, maxWidth: 2560, samples: 4, bloom: 6, sky: 4096, planet: 2048, sprites: MAX_SPRITES, particles: 1.0, shields: MAX_SHIELDS, lodPx: 13, midPx: 44, hullPx: 120, rocks: 1.0 },
};

// backdrop of each environment
const ENVIRONMENTS = {
  azure: { theme: 0, sun: [0.55, 0.62, -0.56], sunColor: [2.15, 1.9, 1.7], planet: [-560, -1150, -760, 450], atmosphere: [0.16, 0.42, 1.0, 0.1], ring: [0, 0], moon: [700, -900, -1400, 90], sky: 0.23 },
  ringed: { theme: 1, sun: [-0.62, 0.55, -0.56], sunColor: [2.1, 1.9, 1.7], planet: [650, -1500, -1000, 520], atmosphere: [0.75, 0.55, 0.32, 0.06], ring: [1.28, 2.25], moon: [-600, -800, -900, 70], sky: 0.24 },
  ember: { theme: 2, sun: [0.3, 0.45, -0.84], sunColor: [2.5, 1.45, 0.85], planet: [-700, -1200, 500, 500], atmosphere: [0.55, 0.17, 0.05, 0.07], ring: [0, 0], moon: [500, -700, -1200, 110], sky: 0.25 },
  void: { theme: 3, sun: [-0.4, 0.68, 0.62], sunColor: [1.5, 1.75, 2.3], planet: [500, -1300, 650, 470], atmosphere: [0.45, 0.72, 1.0, 0.07], ring: [0, 0], moon: [-800, -1000, -600, 130], sky: 0.4 },
};

// Independent from simulation RNG. The match seed is shared by all clients.
function randomPlanet(seed) {
  const rnd = makeRng(seed ^ 0x5a42bd19);
  const theme = Math.floor(rnd()*6);
  const base = [ENVIRONMENTS.azure,ENVIRONMENTS.ringed,ENVIRONMENTS.ember,ENVIRONMENTS.void][theme] || ENVIRONMENTS.azure;
  const hue = rnd();
  const tint = h => [0,1,2].map(i=>0.62 + 0.38*Math.cos(2*Math.PI*(h-i/3)));
  const dark = tint(hue), light = tint(hue + 0.12 + rnd()*0.36);
  const inner = 1.12 + rnd()*0.32;
  const ring = rnd()<0.55 ? [inner,inner+0.42+rnd()*0.76] : [0,0];
  return {...base, theme, ring, offset:1+rnd()*50,
    atmosphere:[...dark,0.045+rnd()*0.06],
    palette:[...dark,0.72+rnd()*0.9,...light,rnd()*0.94-0.47]};
}

async function createRenderer(canvas, qualityName) {
  // browsers hide WebGPU from pages that are not secure, whatever the device can do
  if (!navigator.gpu && !window.isSecureContext) throw new Error('This address is not secure, so the browser has turned WebGPU off. Open the game at its https:// address instead.');
  if (!navigator.gpu) throw new Error('This game needs WebGPU. Open it in a current Chrome, Edge or Safari.');
  // Older phones and tablets have no driver for full WebGPU. Chrome can still run its compatibility mode there, on OpenGL ES.
  const core = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), compat = !core;
  const adapter = core || await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  if (!adapter) {
    // name the graphics chip, on screen and in the server's log
    const gl = document.createElement('canvas').getContext('webgl2'), named = gl?.getExtension('WEBGL_debug_renderer_info');
    const chip = gl ? `${gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}, ${gl.getParameter(gl.VERSION)}` : 'no WebGL 2 either';
    throw new Error(`This browser has WebGPU, but cannot use it with this device's graphics (${chip}). Update the browser and the device, or try another device.`);
  }
  // half the memory traffic of a 16-bit picture, where the device can draw to it
  const packed = 'rg11b10ufloat-renderable', slight = adapter.features.has(packed);
  const device = await adapter.requestDevice({ requiredFeatures: slight ? [packed] : [] });
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  // what that mode cannot do: smooth the edges of an HDR picture, or choose which corner a flat value comes from
  const Q = compat ? { ...QUALITY[qualitySetting() === 'auto' ? 'low' : qualityName] || QUALITY.low, samples: 1 } : QUALITY[qualityName] || QUALITY.high;
  const SAMPLES = Q.samples, SCENE = Q.lite && slight ? 'rg11b10ufloat' : HDR, LITE = +!!Q.lite;

  const errors = [];
  device.addEventListener('uncapturederror', (e) => { crashlog.report('graphics error', e.error); if (errors.length < 20) errors.push(e.error.message); console.error(e.error.message); });
  device.pushErrorScope('validation');
  device.lost.then((info) => {
    if (info.reason === 'destroyed') return;
    crashlog.report('graphics device lost', info.message || info.reason);
    document.getElementById('error').textContent = 'The graphics device was reset. Reload the page to carry on.';
  });

  const buffer = (size, usage) => device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
  const vertexBuffer = (data) => { const b = buffer(data.byteLength, GPUBufferUsage.VERTEX); device.queue.writeBuffer(b, 0, data); return b; };
  const module = (code) => device.createShaderModule({ code: compat ? code.replaceAll('@interpolate(flat)', '@interpolate(flat, either)') : code });
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat' });
  const clampSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

  const frameData = new Float32Array(FRAME_FLOATS);
  const frameBuffer = buffer(frameData.byteLength, GPUBufferUsage.UNIFORM);

  // ---------------- textures baked per environment
  const texture = (w, h, fmt) => device.createTexture({ size: [w, h], format: fmt, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
  const textures = {
    sky: texture(Q.sky, Q.sky / 2, HDR), ambient: texture(64, 32, HDR),
    surface: texture(Q.planet, Q.planet / 2, 'rgba8unorm'), clouds: texture(Q.planet, Q.planet / 2, 'rgba8unorm'),
  };
  const bakeModule = module(WGSL_BAKE);
  const bakeLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {} }] });
  const bakePipe = (entry, fmt) => device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [bakeLayout] }),
    vertex: { module: bakeModule, entryPoint: 'fullscreen' }, fragment: { module: bakeModule, entryPoint: entry, targets: [{ format: fmt }] },
  });
  const bakes = [['sky', bakePipe('sky', HDR)], ['ambient', bakePipe('sky', HDR)], ['surface', bakePipe('surface', 'rgba8unorm')], ['clouds', bakePipe('clouds', 'rgba8unorm')]];
  const bakeBind = device.createBindGroup({ layout: bakeLayout, entries: [{ binding: 0, resource: { buffer: frameBuffer } }] });

  let env = ENVIRONMENTS.azure;
  function writeEnvironment(target = frameData, world = env) {
    const s = world.sun, l = Math.hypot(...s);
    target.set([s[0] / l, s[1] / l, s[2] / l, world.theme, ...world.sunColor, Q.level, ...world.planet, ...world.atmosphere, ...world.ring, world.sky, world.offset || 0, ...world.moon], 32);
    target.set(world.palette || [0,0,0,0,0,0,0,0],56);
  }
  let baked;
  function environment(name, orbit, seed) {
    const inhabited = name === 'city' || name === 'siege';
    const base = name === 'random' ? randomPlanet(seed) : ENVIRONMENTS[name] || ENVIRONMENTS.azure;
    const k = orbit === 'near' ? 0.57 : orbit === 'far' ? 1.85 : 1;
    const [x,y,z,r] = base.planet;
    // At the closest orbits move the horizon toward the map center while
    // keeping the entire surface below the combat plane, even on large maps.
    const planet = orbit === 'surface' ? [x*0.08,-r-38,z*0.08,r]
      : orbit === 'veryLow' ? [x*0.3,-r-115,z*0.3,r]
      : [x*k,y*k,z*k,r];
    const env = {...base, planet};
    if (inhabited) {
      env.theme = name === 'city' ? 4 : 5;
      env.offset = (seed % 997) / 97;
    }
    return env;
  }
  async function setEnvironment(name, orbit, seed = 0) {
    env = environment(name,orbit,seed);
    const key = name === 'random' ? 'random/' + seed : env.theme + '/' + env.offset;
    writeEnvironment();
    device.queue.writeBuffer(frameBuffer, 0, frameData);
    if (baked === key) return;
    baked = undefined;
    for (const [key, pipe] of bakes) {
      // one texture per submit keeps weak graphics chips responsive
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: textures[key].createView(), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bakeBind);
      pass.draw(3);
      pass.end();
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
    }
    baked = key;
  }

  // ---------------- pipelines
  const stages = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const layoutFor = (extra) => device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: stages, buffer: {} }, ...extra.map(([binding, kind]) => ({ binding, visibility: GPUShaderStage.FRAGMENT, [kind]: {} }))],
  });
  const skyLayout = layoutFor([[1, 'texture'], [2, 'sampler'], [3, 'texture'], [4, 'texture']]);
  const meshLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: stages, buffer: {} },
    ...[{ texture: {} }, { sampler: {} }, { texture: {} }, { texture: { viewDimension: '3d' } }, { sampler: {} }].map((kind, i) => ({ binding: i + 1, visibility: GPUShaderStage.FRAGMENT, ...kind }))] });
  const plainLayout = layoutFor([]);
  const bind = (layout, list) => device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: frameBuffer } }, ...list] });
  const view = (t) => t.createView();
  // Low reads the hulls' weathering from this block; the numbers are those hash3 gives in the shader.
  const GRAIN = Q.lite ? 64 : 1, grain = device.createTexture({ size: [GRAIN, GRAIN, GRAIN], dimension: '3d', format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  {
    const data = new Uint8Array(GRAIN ** 3), fract = (v) => v - Math.floor(v), axis = [0.1, 0.2, 0.3].map((add) => Array.from({ length: GRAIN }, (_, i) => fract(i * 0.3183099 + add) * 17));
    let o = 0;
    for (const z of axis[2]) for (const y of axis[1]) for (const x of axis[0]) data[o++] = fract(x * y * z * (x + y + z)) * 255;
    device.queue.writeTexture({ texture: grain }, data, { bytesPerRow: GRAIN, rowsPerImage: GRAIN }, [GRAIN, GRAIN, GRAIN]);
  }
  const grainEntries = [{ binding: 4, resource: grain.createView({ dimension: '3d' }) },
    { binding: 5, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' }) }];
  const skyBind = bind(skyLayout, [{ binding: 1, resource: view(textures.sky) }, { binding: 2, resource: sampler }, { binding: 3, resource: view(textures.surface) }, { binding: 4, resource: view(textures.clouds) }]);
  // A separate, reusable low-resolution bake keeps the menu battle untouched.
  function createPlanetPreview() {
    const globe = document.createElement('canvas');
    globe.width = 528;
    globe.height = 288;
    const context = globe.getContext('webgpu');
    context.configure({device,format,alphaMode:'opaque'});
    const data = new Float32Array(FRAME_FLOATS);
    const uniform = buffer(data.byteLength,GPUBufferUsage.UNIFORM);
    const inputs = [{binding:0,resource:{buffer:uniform}}];
    const bake = device.createBindGroup({layout:bakeLayout,entries:inputs});
    const maps = {sky:texture(512,256,HDR),surface:texture(512,256,'rgba8unorm'),clouds:texture(512,256,'rgba8unorm')};
    const sky = device.createBindGroup({layout:skyLayout,entries:[...inputs,
      {binding:1,resource:view(maps.sky)}, {binding:2,resource:sampler},
      {binding:3,resource:view(maps.surface)}, {binding:4,resource:view(maps.clouds)}]});
    const shader = module(WGSL_SKY);
    const pipe = device.createRenderPipeline({
      layout:device.createPipelineLayout({bindGroupLayouts:[skyLayout]}),
      vertex:{module:shader,entryPoint:'fullscreen'},fragment:{module:shader,entryPoint:'sky',targets:[{format}]}
    });
    return world => {
      // Aim slightly down at the lit hemisphere and leave room for the outer ring.
      const sign = Math.sign(world.sun[2]), tilt = 0.38, flat = Math.sqrt(1-tilt*tilt);
      const fov = Math.max(1.22,world.ring[1]*0.64)/8;
      data.set([0,8*tilt,8*flat*sign,0, sign,0,0,fov*globe.width/globe.height,
        0,flat,-tilt*sign,fov, 0,-tilt,-flat*sign,-1],16);
      writeEnvironment(data,{...world,planet:[0,0,0,1],moon:[0,0,100,0]});
      device.queue.writeBuffer(uniform,0,data);
      const encoder = device.createCommandEncoder();
      function render(target,pipeline,group) {
        const pass = encoder.beginRenderPass({colorAttachments:[{view:view(target),loadOp:'clear',storeOp:'store'}]});
        pass.setPipeline(pipeline);
        pass.setBindGroup(0,group);
        pass.draw(3);
        pass.end();
      }
      for (const [key,pipeline] of bakes) if (maps[key]) render(maps[key],pipeline,bake);
      render(context.getCurrentTexture(),pipe,sky);
      device.queue.submit([encoder.finish()]);
      return globe;
    };
  }
  let renderPreview, lastGlobe;
  function previewPlanet(name,seed) {
    const key = name + '/' + seed;
    if (lastGlobe?.dataset.world === key) return lastGlobe;
    renderPreview ??= createPlanetPreview();
    lastGlobe = renderPreview(environment(name,'standard',seed));
    lastGlobe.dataset.world = key;
    return lastGlobe;
  }
  const meshBind = bind(meshLayout, [{ binding: 1, resource: view(textures.sky) }, { binding: 2, resource: sampler }, { binding: 3, resource: view(textures.ambient) }, ...grainEntries]);
  const plainBind = bind(plainLayout, []);

  const additive = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const pipeline = (code, group, { buffers = [], vs = 'vs', fs = 'fs', depthWrite = true, depthCompare = 'less', blend, cull = 'none', constants } = {}) => {
    const m = module(code);
    return device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [group] }),
      vertex: { module: m, entryPoint: vs, buffers },
      fragment: { module: m, entryPoint: fs, constants, targets: [{ format: SCENE, blend }] },
      primitive: { topology: 'triangle-list', cullMode: cull },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: depthWrite, depthCompare },
      multisample: { count: SAMPLES },
    });
  };
  const attrs = (stride, stepMode, list) => ({ arrayStride: stride * 4, stepMode, attributes: list.map(([loc, off, n]) => ({ shaderLocation: loc, offset: off * 4, format: n === 1 ? 'float32' : `float32x${n}` })) });

  // Weak devices paint the planet and the stars at half size, then lay the sharp grid over them.
  const skyPipe = Q.lite
    ? pipeline(WGSL_SKY, layoutFor([[1, 'texture'], [2, 'sampler']]), { vs: 'backdrop', fs: 'skyNear', depthWrite: false, depthCompare: 'less-equal' })
    : pipeline(WGSL_SKY, skyLayout, { vs: 'backdrop', fs: 'sky', depthWrite: false, depthCompare: 'less-equal' });
  const skyModule = Q.lite && module(WGSL_SKY);
  const skyFarPipe = Q.lite && device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [skyLayout] }),
    vertex: { module: skyModule, entryPoint: 'fullscreen' }, fragment: { module: skyModule, entryPoint: 'skyFar', targets: [{ format: SCENE }] },
  });
  // ships warping in dissolve pixel by pixel, which costs every hull drawn that way its early depth test
  const [meshPipe, meshJumpPipe] = [0, 1].map((WARP) => pipeline(WGSL_MESH, meshLayout, {
    constants: { WARP, LITE },
    buffers: [
      attrs(7, 'vertex', [[0, 0, 3], [1, 3, 3], [2, 6, 1]]),
      attrs(INST_FLOATS, 'instance', [[3, 0, 4], [4, 4, 4], [5, 8, 4], [6, 12, 4], [7, 16, 4], [8, 20, 4]]),
    ],
  }));
  // the fleet hulls: smaller vertices, their own shading, and a scale and stripes for each mesh
  const hullLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: stages, buffer: {} }] });
  const fleetModule = module(WGSL_FLEET);
  const [fleetPipe, fleetJumpPipe] = [0, 1].map((WARP) => device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [meshLayout, hullLayout] }),
    vertex: { module: fleetModule, entryPoint: 'vs', buffers: [
      { arrayStride: HULL_VERTEX, stepMode: 'vertex', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'uint8x4' }] },
      attrs(INST_FLOATS, 'instance', [[3, 0, 4], [4, 4, 4], [5, 8, 4], [6, 12, 4], [7, 16, 4], [8, 20, 4]]),
    ] },
    fragment: { module: fleetModule, entryPoint: 'fs', constants: { WARP, LITE }, targets: [{ format: SCENE }] },
    primitive: { topology: 'triangle-list' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    multisample: { count: SAMPLES },
  }));
  const spritePipe = pipeline(WGSL_SPRITE, plainLayout, { buffers: [attrs(SPRITE_FLOATS, 'instance', [[0, 0, 4], [1, 4, 4], [2, 8, 4]])], depthWrite: false, blend: additive });
  const shieldPipe = pipeline(WGSL_SHIELD, plainLayout, {
    buffers: [attrs(3, 'vertex', [[0, 0, 3]]), attrs(SHIELD_FLOATS, 'instance', [[1, 0, 4], [2, 4, 4], [3, 8, 4]])],
    depthWrite: false, blend: additive,
  });

  // ---------------- post chain
  const post = module(WGSL_POST);
  const postPipe = (entry, target, blend) => device.createRenderPipeline({
    layout: 'auto', vertex: { module: post, entryPoint: 'fullscreen' }, fragment: { module: post, entryPoint: entry, constants: { LITE }, targets: [{ format: target, blend }] },
  });
  const downPipe = postPipe('down', SCENE), upPipe = postPipe('up', SCENE, additive), finalPipe = postPipe('final_', format);

  let targets = null;
  function resize(w, h) {
    if (targets && targets.w === w && targets.h === h) return;
    if (targets) targets.textures.forEach((t) => t.destroy());
    canvas.width = w; canvas.height = h;
    const made = [];
    const tex = (tw, th, fmt, usage, count = 1) => { const t = device.createTexture({ size: [tw, th], format: fmt, usage, sampleCount: count }); made.push(t); return t; };
    const RT = GPUTextureUsage.RENDER_ATTACHMENT, TB = GPUTextureUsage.TEXTURE_BINDING;
    const msaa = SAMPLES > 1 ? tex(w, h, SCENE, RT, SAMPLES).createView() : null;
    const depth = tex(w, h, 'depth24plus', RT, SAMPLES).createView();
    const scene = tex(w, h, SCENE, RT | TB).createView();
    const far = Q.lite && tex(Math.ceil(w / 2), Math.ceil(h / 2), SCENE, RT | TB).createView();
    const mips = [];
    // Low starts the glow at a quarter of the size: every step is a whole pass, which tablets pay dearly for
    const from = Q.lite ? 2 : 1;
    for (let i = from; i < from + Q.bloom; i++) mips.push(tex(Math.max(1, w >> i), Math.max(1, h >> i), SCENE, RT | TB).createView());
    const group = (pipe, src, extra) => device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 1, resource: src }, { binding: 2, resource: clampSampler }, ...(extra || [])],
    });
    targets = {
      w, h, textures: made, msaa, depth, scene, mips, far,
      sky: far ? bind(skyPipe.getBindGroupLayout(0), [{ binding: 1, resource: far }, { binding: 2, resource: clampSampler }]) : skyBind,
      down: mips.map((_, i) => group(downPipe, i ? mips[i - 1] : scene)),
      up: mips.slice(1).map((m) => group(upPipe, m)),
      final: group(finalPipe, scene, [{ binding: 0, resource: { buffer: frameBuffer } }, { binding: 3, resource: mips[0] }]),
    };
  }

  // ---------------- scene data
  const meshes = new Map();
  const instanceBuffer = buffer(MAX_INSTANCES * INST_FLOATS * 4, GPUBufferUsage.VERTEX);
  const spriteData = new Float32Array(MAX_SPRITES * SPRITE_FLOATS);
  const spriteBuffer = buffer(spriteData.byteLength, GPUBufferUsage.VERTEX);
  const shieldData = new Float32Array(MAX_SHIELDS * SHIELD_FLOATS);
  const shieldBuffer = buffer(shieldData.byteLength, GPUBufferUsage.VERTEX);
  const sphere = sphereMesh();
  const sphereBuffer = vertexBuffer(sphere);

  // the outermost points of a hull: both wingtips and the top of the mast
  function tipsOf(data) {
    let left = 0, right = 0, top = 0;
    for (let i = 7; i < data.length; i += 7) {
      if (data[i + 2] < data[left + 2]) left = i;
      if (data[i + 2] > data[right + 2]) right = i;
      if (data[i + 1] > data[top + 1]) top = i;
    }
    return [left, right, top].map((i) => [data[i], data[i + 1], data[i + 2]]);
  }

  function addMesh(name, data, extra) {
    const old = meshes.get(name);
    if (old) old.buffer.destroy();
    // instance storage grows as needed
    meshes.set(name, { name, buffer: vertexBuffer(data), verts: data.length / 7, data: new Float32Array(16 * INST_FLOATS), count: 0, tips: tipsOf(data), ...extra });
  }

  // a welded piece of hull on the graphics card; verts counts the corners drawn
  // a second list of triangles can share the corners of an earlier piece
  function hullPart({ verts, index }, corners) {
    const small = verts.byteLength / HULL_VERTEX < 65536, list = small ? new Uint16Array(index.length + (index.length & 1)) : index;
    if (small) list.set(index);
    const gpu = corners ? corners.buffer.gpu : vertexBuffer(verts), lines = buffer(list.byteLength, GPUBufferUsage.INDEX);
    device.queue.writeBuffer(lines, 0, list);
    return { buffer: { gpu, destroy: () => { gpu.destroy(); lines.destroy(); } }, index: lines, format: small ? 'uint16' : 'uint32', verts: index.length };
  }
  const drawPart = (pass, p, count) => { pass.setVertexBuffer(0, p.buffer.gpu); pass.setIndexBuffer(p.index, p.format); pass.drawIndexed(p.verts, count); };
  function hullBind({ scale, tone, stripes, glow }) {
    const data = new Float32Array(72);
    data.set([...scale, Math.min(8, stripes.length), tone, ...(glow || [0, 0, 0])]);
    stripes.slice(0, 8).forEach(([x, z0, z1, slope, w], i) => { data.set([x, z0, z1, slope], 8 + i * 4); data[40 + i * 4] = w; });
    const uniform = buffer(data.byteLength, GPUBufferUsage.UNIFORM);
    device.queue.writeBuffer(uniform, 0, data);
    return { uniform, group: device.createBindGroup({ layout: hullLayout, entries: [{ binding: 0, resource: { buffer: uniform } }] }) };
  }
  // the triangles belong to the hull store; only the uniform and any refitted engines are this mesh's own
  function addHull(name, info) {
    meshes.get(name)?.buffer.destroy();
    const { uniform, group } = hullBind(info);
    const destroy = () => { uniform.destroy(); if (info.lod === 0) for (const e of info.extra) e.buffer.destroy(); };
    meshes.set(name, { ...info, name, hull: true, group, buffer: { destroy }, data: new Float32Array(16 * INST_FLOATS), count: 0 });
  }

  const pictures = Q.picturePx && createPictures({ Q, device, module, buffer, meshes, meshLayout, hullLayout, drawPart, SCENE, SAMPLES,
    meshEntries: [{ binding: 1, resource: view(textures.sky) }, { binding: 2, resource: sampler }, { binding: 3, resource: view(textures.ambient) }, ...grainEntries],
    instanceLayout: attrs(INST_FLOATS, 'instance', [[3, 0, 4], [4, 4, 4], [5, 8, 4], [6, 12, 4], [7, 16, 4], [8, 20, 4]]),
    hullVertex: { arrayStride: HULL_VERTEX, stepMode: 'vertex', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'uint8x4' }] } });

  const scope = await device.popErrorScope();
  if (scope) throw new Error(scope.message);

  const full = (enc, view, pipe, group, loadOp = 'clear') => {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp, storeOp: 'store' }] });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
  };

  // A still picture of one hull for the menus, seen along a fixed slanting view with no perspective.
  let studio;
  function portrait(info, look, extent, w, h) {
    if (!studio) {
      const picture = document.createElement('canvas'), context = picture.getContext('webgpu');
      context.configure({ device, format, alphaMode: 'opaque' });
      const uniform = buffer(FRAME_FLOATS * 4, GPUBufferUsage.UNIFORM), instance = buffer(INST_FLOATS * 4, GPUBufferUsage.VERTEX);
      studio = { picture, context, uniform, instance, w: 0, h: 0,
        mesh: device.createBindGroup({ layout: meshLayout, entries: [{ binding: 0, resource: { buffer: uniform } }, { binding: 1, resource: view(textures.sky) }, { binding: 2, resource: sampler }, { binding: 3, resource: view(textures.ambient) }, ...grainEntries] }) };
    }
    const S = studio;
    if (S.w !== w || S.h !== h) {
      for (const t of S.made || []) t.destroy();
      S.w = S.picture.width = w; S.h = S.picture.height = h;
      const RT = GPUTextureUsage.RENDER_ATTACHMENT, make = (fmt, usage, sampleCount) => device.createTexture({ size: [w, h], format: fmt, usage, sampleCount });
      S.made = [make(SCENE, RT | GPUTextureUsage.TEXTURE_BINDING, 1), make('depth24plus', RT, SAMPLES)];
      if (SAMPLES > 1) S.made.push(make(SCENE, RT, SAMPLES));
      S.final = device.createBindGroup({ layout: finalPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: S.uniform } }, { binding: 1, resource: view(S.made[0]) }, { binding: 2, resource: clampSampler }, { binding: 3, resource: view(S.made[0]) }] });
    }
    // the same projection the socket labels use: u = .94x + .34z, v = -.22x - .76y + .61z
    const X = extent * 260, Y = extent * 140, R = 1 / (extent * 1200), f = new Float32Array(FRAME_FLOATS);
    f.set([0.94 / X, 0.22 / Y, 0.26 * R, 0, 0, 0.76 / Y, -0.65 * R, 0, 0.34 / X, -0.61 / Y, -0.71 * R, 0, 0, 0, 0.5, 1]);
    f.set([-0.26e5, 0.65e5, 0.71e5, 3], 16);
    writeEnvironment(f, { ...env, sun: [0.42, 0.72, 0.5], sunColor: [2.1, 1.95, 1.8] });
    device.queue.writeBuffer(S.uniform, 0, f);
    device.queue.writeBuffer(S.instance, 0, new Float32Array([1, 0, 0, 0, 0, 1, 0, look.finish, 0, 0, 1, 0, 0, 0, 0, 1, ...look.hull, 0, ...look.accent, 0.7]));
    const { uniform, group } = hullBind(info), enc = device.createCommandEncoder(), scene = view(S.made[0]), clearValue = { r: 0.006, g: 0.011, b: 0.022, a: 1 };
    const pass = enc.beginRenderPass({
      colorAttachments: [SAMPLES > 1 ? { view: view(S.made[2]), resolveTarget: scene, loadOp: 'clear', storeOp: 'discard', clearValue } : { view: scene, loadOp: 'clear', storeOp: 'store', clearValue }],
      depthStencilAttachment: { view: view(S.made[1]), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    pass.setPipeline(fleetPipe);
    pass.setBindGroup(0, S.mesh);
    pass.setBindGroup(1, group);
    for (const p of info.parts()) {
      pass.setVertexBuffer(1, S.instance);
      drawPart(pass, p, 1);
    }
    pass.end();
    full(enc, S.context.getCurrentTexture().createView(), finalPipe, S.final);
    device.queue.submit([enc.finish()]);
    uniform.destroy();
    return S.picture;
  }

  const stats = { triangles: 0, instances: 0 };
  const renderer = { skip: '' };   // the speed test leaves parts of the picture out
  const staged = new Float32Array(MAX_INSTANCES * INST_FLOATS);
  function draw(counts) {
    if (pictures?.on) pictures.work();
    writeEnvironment();
    device.queue.writeBuffer(frameBuffer, 0, frameData);
    let offset = 0;
    stats.triangles = 0;
    for (const m of meshes.values()) {
      m.offset = offset;
      m.draw = Math.min(m.count, MAX_INSTANCES - offset);
      if (m.draw) staged.set(m.draw * INST_FLOATS === m.data.length ? m.data : m.data.subarray(0, m.draw * INST_FLOATS), offset * INST_FLOATS);
      offset += m.draw;
      if (m.hull) m.now = m.draw ? m.parts() : [];
      stats.triangles += (m.draw * (m.hull ? m.now.reduce((a, p) => a + p.verts, 0) : m.verts)) / 3;
    }
    // hundreds of small uploads cost far more than one large one
    if (offset) device.queue.writeBuffer(instanceBuffer, 0, staged, 0, offset * INST_FLOATS);
    stats.instances = offset;
    const sprites = Math.min(counts.sprites, Q.sprites), shields = Math.min(counts.shields, Q.shields);
    if (sprites) device.queue.writeBuffer(spriteBuffer, 0, spriteData, 0, sprites * SPRITE_FLOATS);
    if (shields) device.queue.writeBuffer(shieldBuffer, 0, shieldData, 0, shields * SHIELD_FLOATS);

    const enc = device.createCommandEncoder();
    if (targets.far && renderer.skip !== 'sky') full(enc, targets.far, skyFarPipe, skyBind);
    const pass = enc.beginRenderPass({
      colorAttachments: [SAMPLES > 1
        ? { view: targets.msaa, resolveTarget: targets.scene, loadOp: 'clear', storeOp: 'discard' }
        : { view: targets.scene, loadOp: 'clear', storeOp: 'store' }],
      depthStencilAttachment: { view: targets.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    // solid things first, so that the sky is only painted where it shows
    let set = null;
    const use = (pipe) => { if (pipe !== set) pass.setPipeline(set = pipe); };
    pass.setBindGroup(0, meshBind);
    for (const m of meshes.values()) {
      if (!m.draw || m.hull || m.picture) continue;
      use(m.jumping ? meshJumpPipe : meshPipe);
      pass.setVertexBuffer(0, m.buffer);
      pass.setVertexBuffer(1, instanceBuffer, m.offset * INST_FLOATS * 4);
      pass.draw(m.verts, m.draw);
    }
    for (const m of meshes.values()) {
      if (!m.draw || !m.hull || renderer.skip === 'hulls') continue;
      use(m.jumping ? fleetJumpPipe : fleetPipe);
      pass.setBindGroup(1, m.group);
      pass.setVertexBuffer(1, instanceBuffer, m.offset * INST_FLOATS * 4);
      for (const p of m.now) drawPart(pass, p, m.draw);
    }
    if (renderer.skip !== 'sky') {
      pass.setPipeline(skyPipe);
      pass.setBindGroup(0, targets.sky);
      pass.draw(3);
    }
    // their soft edges blend with whatever is behind them, so they come after the sky
    if (pictures && renderer.skip !== 'hulls') { pass.setBindGroup(0, meshBind); pictures.draw(pass, instanceBuffer); }
    pass.setBindGroup(0, plainBind);
    if (shields) {
      pass.setPipeline(shieldPipe);
      pass.setVertexBuffer(0, sphereBuffer);
      pass.setVertexBuffer(1, shieldBuffer);
      pass.draw(sphere.length / 3, shields);
    }
    if (sprites && renderer.skip !== 'sprites') {
      pass.setPipeline(spritePipe);
      pass.setVertexBuffer(0, spriteBuffer);
      pass.draw(6, sprites);
    }
    pass.end();

    if (renderer.skip !== 'bloom') {
      for (let i = 0; i < targets.mips.length; i++) full(enc, targets.mips[i], downPipe, targets.down[i]);
      for (let i = targets.mips.length - 2; i >= 0; i--) full(enc, targets.mips[i], upPipe, targets.up[i], 'load');
    }
    full(enc, ctx.getCurrentTexture().createView(), finalPipe, targets.final);
    device.queue.submit([enc.finish()]);
  }

  return Object.assign(renderer, { pictures, device, errors, meshes, addMesh, addHull, hullPart, portrait, frameData, spriteData, shieldData, resize, draw, setEnvironment, previewPlanet, quality: Q, stats, gpu: [adapter.info?.vendor, adapter.info?.architecture, adapter.info?.description, compat && 'compatibility mode'].filter(Boolean).join(' ') });
}
