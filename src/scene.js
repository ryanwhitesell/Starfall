// ============================================================================
// Turns the simulation into instances and sprites. Camera lives here too.
// ============================================================================
const cam = { x: 0, z: 0, dist: 210, wantDist: 210, yaw: -Math.PI / 2, pitch: 0.92, fov: 0.75 };
const view = { eye: [0, 0, 0], f: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], w: 1, h: 1, th: 1, aspect: 1, renderH: innerHeight, screenH: innerHeight };

function updateCamera(dt, time) {
  cam.dist += (cam.wantDist - cam.dist) * Math.min(1, dt * 10);
  const lim = G.sim ? G.sim.size : 420;
  cam.x = clamp(cam.x, -lim, lim);
  cam.z = clamp(cam.z, -lim, lim);
  const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const shake = G.fx.shake * G.fx.shake * 1.2;
  const e = view.eye;
  e[0] = cam.x - c * cp * cam.dist + Math.sin(time * 71) * shake;
  e[1] = sp * cam.dist + Math.sin(time * 89) * shake;
  e[2] = cam.z - s * cp * cam.dist + Math.cos(time * 63) * shake;
  view.f = [c * cp, -sp, s * cp];
  view.r = [-s, 0, c];
  view.u = [c * sp, cp, s * sp];
  view.th = Math.tan(cam.fov / 2);
  // Extend only the bottom of the frustum. World positions above the dock
  // project to the same pixels regardless of the transparency slider.
  const visible = view.screenH / view.renderH;
  view.aspect = view.w / (view.h * visible);
  const extra = view.th * (1 / visible - 1);
  view.bottom = view.th + 2 * extra;

  // editors slide the subject out from under their side panel
  const slide = (view.shift || 0) * cam.dist * view.th * view.aspect * (innerWidth > 700 ? 1 : 0);
  e[0] += view.r[0] * slide; e[2] += view.r[2] * slide;

  const d = G.renderer.frameData, { f, r, u } = view;
  const near = 2, far = 6000, sx = 1 / (view.th * view.aspect), sy = 1 / view.th, k = far / (far - near);
  const dot = (v) => v[0] * e[0] + v[1] * e[1] + v[2] * e[2];
  const er = dot(r), eu = dot(u), ef = dot(f);
  // column-major projection * view
  d.set([
    r[0] * sx, u[0] * sy, f[0] * k, f[0],
    r[1] * sx, u[1] * sy, f[1] * k, f[1],
    r[2] * sx, u[2] * sy, f[2] * k, f[2],
    -er * sx, -eu * sy, -ef * k - near * k, -ef,
  ], 0);
  d[64] = hudLayout.gridSize;
  // Clip-space Y and the sky's ray directions must use the same offset.
  for (let i=1; i<16; i+=4) d[i] = visible*d[i] + (1-visible)*d[i+2];
  d.set([e[0], e[1], e[2], time, r[0], r[1], r[2], view.th * view.aspect,
    u[0], u[1], u[2], view.th + extra,
    f[0]-extra*u[0], f[1]-extra*u[1], f[2]-extra*u[2], lim], 16);
  G.fx.focus.x = cam.x; G.fx.focus.z = cam.z; G.fx.focus.r = cam.dist * 1.9 + 120;
}

function project(x, y, z) {
  const dx = x - view.eye[0], dy = y - view.eye[1], dz = z - view.eye[2];
  const depth = dx * view.f[0] + dy * view.f[1] + dz * view.f[2];
  if (depth < 1) return null;
  const px = (dx * view.r[0] + dy * view.r[1] + dz * view.r[2]) / (depth * view.th * view.aspect);
  const py = (dx * view.u[0] + dy * view.u[1] + dz * view.u[2]) / (depth * view.th);
  return { x: (px * 0.5 + 0.5) * innerWidth, y: (0.5 - py * 0.5) * view.screenH, scale: view.screenH / (2 * depth * view.th) };
}

function groundAt(sx, sy) {
  const nx = (sx / innerWidth) * 2 - 1, ny = 1 - (sy / view.screenH) * 2;
  const d = [0, 1, 2].map((i) => view.f[i] + view.r[i] * nx * view.th * view.aspect + view.u[i] * ny * view.th);
  if (d[1] > -0.02) return null;
  const t = -view.eye[1] / d[1];
  return { x: view.eye[0] + d[0] * t, z: view.eye[2] + d[2] * t };
}

// ---------------------------------------------------------------- meshes
const meshNames = new Set();
function loadMeshes() {
  const r = G.renderer;
  r.addMesh('yardRotor',buildModel(impeller,true).data);
  r.addMesh('yardVector',buildModel(m=>{
    m.nozzle(0,0,0,1.8,7);
    for(const x of [1,4.5])m.torus(x,0,0,2,.34,0,14,'x');
  },true).data);
  r.addMesh('yardTurret',buildModel(m=>m.turret(0,-.1875,0,3.75,2),true).data);
  loadTurrets();
  r.addMesh('yardPiston',buildModel(m=>m.gun(0,0,0,9,1.7),true).data);
  for (const name of Object.keys(MODELS)) addShipMesh(name, MODELS[name], DATA.ships[name]?.radius || 4);
  for (const name of Object.keys(KITS)) {
    const near = buildModel(KITS[name], true), far = buildModel(KITS[name], false);
    r.addMesh(name, near.data); r.addMesh(`${name}:far`, far.data);
  }
  r.addMesh('debris', rockMesh(3, 1));
  for (const [name, seed] of [['rockA', 11], ['rockB', 29], ['rockC', 47]]) {
    r.addMesh(name, rockMesh(seed, r.quality.level ? 3 : 2)); r.addMesh(`${name}:far`, rockMesh(seed, 1));
  }
}
function addShipMesh(name, fn, radius) {
  if(fn.hull)return addHullMesh(name,fn);
  if(fn.rig && name!=='s_view' && name!=='s_hover')fn=fn.rig();
  if(fn.animate)fn=fn.animate();
  const near = buildModel(fn, true, radius), far = buildModel(fn, false, radius);
  G.renderer.addMesh(name, near.data, { engines: near.engines, mounts:fn.mounts,motion:fn.motion });
  G.renderer.addMesh(`${name}:far`, far.data, { engines: far.engines });
  if(fn.medium){
    const mid=buildModel(fn.medium,true,radius);
    G.renderer.addMesh(name+':mid',mid.data,{engines:mid.engines,mounts:fn.mounts,motion:fn.motion});
    G.renderer.meshes.get(name).medium=G.renderer.meshes.get(name+':mid');
  }
  else if(G.renderer.meshes.has(name+':mid')){
    G.renderer.meshes.get(name+':mid').buffer.destroy();
    G.renderer.meshes.delete(name+':mid');
  }
  meshNames.add(name);
}

// ---------------------------------------------------------------- scenery
let rocks = [], fieldRocks = [];
function makeScenery() {
  const sim = G.sim, density = G.renderer.quality.rocks, r = makeRng(77);
  rocks = [];
  const reach = sim.size * 0.8;
  const clusters = Array.from({ length: 7 }, () => [(r() - 0.5) * 2 * reach, (r() - 0.5) * 2 * reach]);
  for (let i = 0; i < 420 * density; i++) {
    const [cx, cz] = clusters[i % clusters.length];
    const big = r() < 0.05;
    rocks.push({
      mesh: ['rockA', 'rockB', 'rockC'][i % 3],
      x: cx + (r() - 0.5) * 180, y: -115 - r() * 175, z: cz + (r() - 0.5) * 180,
      size: big ? 5 + r() * 5 : 0.6 + r() * r() * 3.6, a: r() * 6, b: r() * 6, spin: (r() - 0.5) * 0.1,
      tone: [0.032 + r() * 0.018, 0.03 + r() * 0.012, 0.029 + r() * 0.012], glow: r() < 0.1 ? 1.5 : 0,
    });
  }
  fieldRocks = [];
  const f = makeRng(505);
  for (const n of sim.nodes) {
    if (n.kind !== 'alloy') continue;
    for (let i = 0; i < 40 * density + 8; i++) {
      const a = f() * Math.PI * 2, d = 8 + f() * 19;
      fieldRocks.push({
        node: n, mesh: ['rockA', 'rockB', 'rockC'][i % 3], x: n.x + Math.cos(a) * d, z: n.z + Math.sin(a) * d, y: -8 - f() * 10,
        size: 0.8 + f() * f() * 4.2, a: f() * 6, b: f() * 6, spin: (f() - 0.5) * 0.3,
        tone: [0.12 + f() * 0.06, 0.082 + f() * 0.025, 0.055 + f() * 0.02],
      });
    }
  }
}

const ORE = [1.0, 0.62, 0.2], GAS = [0.55, 0.25, 1.0], GAS2 = [0.1, 0.75, 0.8];
const onScreen = (p, margin) => p && p.x > -margin && p.x < innerWidth + margin && p.y > -margin && p.y < view.screenH + margin;

function drawScenery(time) {
  const meshes = G.renderer.meshes, fx = G.fx;
  const { eye, f, r, u } = view, halfW = view.th * view.aspect, halfH = view.bottom, pxPerUnit = view.screenH / (2 * view.th);
  const put = (o, size) => {
    const dx = o.x - eye[0], dy = o.y - eye[1], dz = o.z - eye[2];
    const depth = dx * f[0] + dy * f[1] + dz * f[2];
    if (depth < 1) return;
    const px = (size * pxPerUnit) / depth, reach = size + ((px + 40) * depth) / pxPerUnit;
    if (Math.abs(dx * r[0] + dz * r[2]) > depth * halfW + reach || Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) > depth * halfH + reach) return;
    writeInstance(meshes.get(px > 30 ? o.mesh : farName(o.mesh)), o.x, o.y, o.z, o.a + time * o.spin, 0, o.b + time * o.spin * 0.6, size, o.tone, 0.3, ORE, o.glow ?? 2);
  };
  for (const r of rocks) put(r, r.size);
  for (const r of fieldRocks) put(r, r.size * (0.3 + 0.7 * (r.node.amount / r.node.max)));
  for (const n of G.sim.nodes) {
    if (!onScreen(project(n.x, -8, n.z), 200)) continue;
    const left = n.amount / n.max;
    if (n.kind === 'flux') {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + time * (0.05 + (i % 3) * 0.02), d = 4 + (i * 2.3) % 14;
        fx.glow(n.x + Math.cos(a) * d, -8 + (i % 4), n.z + Math.sin(a) * d, 11 + (i % 3) * 4, i % 2 ? GAS : GAS2, 0.55, 0.25 + left * 0.35);
      }
      for (let i = 0; i < 22 * left; i++) {
        const a = i * 1.7 + time * (0.4 + (i % 5) * 0.08), d = 5 + (i * 3.1) % 16;
        fx.glow(n.x + Math.cos(a) * d, -5 + Math.sin(time + i) * 3, n.z + Math.sin(a) * d, 0.7, i % 2 ? GAS : GAS2, 3);
      }
    }
    if (!n.owner && n.amount > 0) fx.ring(n.x, -3, n.z, 9, n.kind === 'alloy' ? ORE : GAS, 0.6, 0.55);
  }
}

// ---------------------------------------------------------------- units
const dodges = new Map();
function dodgeRoll(id, time) {
  const from = dodges.get(id);
  if (from === undefined) return 0;
  const t = (time - from) / 0.6;
  if (t >= 1) { dodges.delete(id); return 0; }
  return t * Math.PI * 2;
}

const HIDDEN = 1e9;
// a cloaked enemy that nothing of ours has spotted
const unseen = (s) => s.cloak && G.started && s.side !== G.sim.players[G.me].side && G.sim.time - s.spotted > 1;
const GHOST = [0.03, 0.09, 0.14];
const farNames = new Map();
const farName = (name) => farNames.get(name) || farNames.set(name, `${name}:far`).get(name);
const KIT_NEAR = ['', 'kit1', 'kit2', 'kit3'], KIT_FAR = KIT_NEAR.map((k) => `${k}:far`);
// rings round units and buildings help find things while the view is moving; once it holds still they fade away
const ringState = { x: 0, z: 0, dist: 0, yaw: 0, pitch: 0, at: 0 };
let ringK = 1, ringSel = 0.45;
// how the rings round things behave: 'auto' fades them when the view holds still, 'always' keeps them, 'selected' only shows them on what is selected, 'off' hides them all
const ringMode = () => store.get('rings', 'auto');
function updateRingFade(time) {
  const s = ringState;
  const moved = Math.abs(cam.x - s.x) + Math.abs(cam.z - s.z) + Math.abs(cam.dist - s.dist) * 0.3 + (Math.abs(cam.yaw - s.yaw) + Math.abs(cam.pitch - s.pitch)) * 40 > 0.12;
  if (moved) { s.x = cam.x; s.z = cam.z; s.dist = cam.dist; s.yaw = cam.yaw; s.pitch = cam.pitch; s.at = time; }
  ringK = clamp(1 - (time - s.at - 2.0) / 1.0, 0, 1);
  const mode = ringMode();
  if (mode === 'always') ringK = 1;
  else if (mode === 'selected' || mode === 'off') ringK = 0;
  ringSel = mode === 'off' ? 0 : Math.max(ringK, 0.45);
  ringK *= hudLayout.lineBrightness;
  ringSel *= hudLayout.lineBrightness;
}
function buildScene(alpha, dt, time) {
  updateRingFade(time);
  const renderer = G.renderer, fx = G.fx, sim = G.sim, Q = renderer.quality;
  const meshes = renderer.meshes;
  for (const m of meshes.values()) { m.count = 0; m.jumping = false; }
  gunsDrawn = 0;
  fx.begin();
  drawScenery(time);

  let nShields = 0;
  const sd = renderer.shieldData;
  const margin = 80, busy = sim.ships.length > 700, pictures = renderer.pictures?.on && renderer.pictures, midPx = pictures ? Math.max(Q.midPx, 90) : Q.midPx;
  const vx = view.eye[0], vy = view.eye[1], vz = view.eye[2], f = view.f, r = view.r, u = view.u;
  const halfW = view.th * view.aspect, halfH = view.bottom, pxPerUnit = view.screenH / (2 * view.th);

  for (let n = 0; n < sim.ships.length; n++) {
    const s = sim.ships[n], def = s.def;
    const x = s.px + (s.x - s.px) * alpha, z = s.pz + (s.z - s.pz) * alpha;
    s.rx = x; s.rz = z; s.ry = s.y;
    // cull and measure without allocating
    const dx = x - vx, dy = s.y - vy, dz = z - vz;
    const depth = dx * f[0] + dy * f[1] + dz * f[2];
    const reach = def.radius * 2 + margin * (depth / pxPerUnit);
    if (depth < 1 || Math.abs(dx * r[0] + dz * r[2]) > depth * halfW + reach || Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) > depth * halfH + reach) {
      s.px_ = HIDDEN;
      continue;
    }
    if (unseen(s)) { s.px_ = HIDDEN; continue; }
    // The editors show a ship's own paint. A stealth ship parked there would cloak within seconds.
    const cloaked = s.cloak && !G.preview;
    const px = (def.radius * pxPerUnit) / depth;   // radius on screen
    s.px_ = px;
    const preview = s.type === 's_view' && G.shipHover;
    const look = preview || lookOf(s.p);
    const isSel = G.selected.has(s.id);
    if (G.inspect === s.id) fx.ring(x, s.ry, z, def.radius * (1.35 + 0.08 * Math.sin(time * 5)), [1.0, 0.35, 0.3], 1.5, 0.9 * hudLayout.lineBrightness);
    if (def.structure) {
      drawStructure(s, time, dt, look, px);
    } else {
      const heading = s.ph + wrapAngle(s.heading - s.ph) * alpha;
      const bank = s.pbank + (s.bank - s.pbank) * alpha;
      const y = s.y + Math.sin(time * 0.9 + s.id * 1.7) * (def.fighter ? 0.35 : 0.2);
      s.ry = y;
      const total = def.hull + def.armor;
      const health = (s.hull + s.armor) / total;
      const thrust = def.speed && !cloaked ? clamp(s.speed / def.speed, 0.12, 1) : 0.12;
      const style = preview || G.shipStyles?.[s.p]?.[s.type];
      const finish=preview?.finish||def.design?.finish;
      const branch = branchPaint[finish]?finish:sim.players?.[s.p]?.sub;
      const livery = cloaked || !branchPaint[branch] ? 0 : def.faction==='human' ? (branch==='militia'?2:1) : branch==='silent' && !style?.hull ? 4 : 3;
      const hull = cloaked ? GHOST : style?.hull || (s.def.design && PAINTS[s.def.design.paint]?.[1]) || branchPaint[branch] || look.hull, accent = cloaked ? GHOST : branchTrim[branch] || look.accent;
      const roll = bank + dodgeRoll(s.id, time);
      const plain = G.renderer.skip === 'detail', detailed = px > Q.lodPx && !plain, now = sim.time + (alpha - 1) * DT;
      const name = style?.mesh || def.model;
      let mesh = meshes.get(detailed ? name : farName(name));
      if (mesh?.tiny && (px < Q.tinyPx || plain)) mesh = mesh.tiny;
      if(detailed && (px<(mesh?.hull?Q.hullPx:55) || pictures) && !G.preview && mesh?.medium)mesh=(px<midPx && mesh.medium.low) || mesh.medium;
      const damage = health < 1 ? clamp(1 - health, 0, 1) : 0;
      const jump = s.jumpTick === undefined ? 0 : Math.max(0,1-(sim.tick-s.jumpTick+alpha)/14);
      if (mesh?.hull) {
        const own = FLEET_FINISH[branch], paint = cloaked ? GHOST : style?.hull || (def.design && PAINTS[def.design.paint]?.[1]) || own?.[1] || look.hull, mark = cloaked ? 9 : own?.[0] || 0;
        const still = pictures && px <= Q.picturePx && !plain && !G.preview && !cloaked && !jump && pictures.get(meshes.get(name), s.p, paint, mark, look.engine, def.radius / (def.scale || 1));
        writeInstance(still || mesh, x, y, z, heading, 0, roll, def.scale || 1, paint, damage, look.engine, thrust, jump, mark, s.id);
        if (detailed && !still) drawGuns(s, mesh, x, y, z, heading, roll, px, paint, damage, look.engine, mark, jump, now, G.paused ? 0 : dt * G.speed);
        if (jump <= 0.35 && !cloaked && px > 6 && !busy) drawCharge(s, x, y, z, heading, roll, now, dt);
      } else writeInstance(mesh, x, y, z, heading, 0, roll, def.scale || 1, hull, damage, accent, thrust, jump, livery, s.id);
      if (jump > 0.35) continue;
      // light pooling inside the open alien hulls
      if (detailed && mesh?.halos?.length && !cloaked) {
        const c = Math.cos(heading), sn = Math.sin(heading), cr = Math.cos(roll), sr = Math.sin(roll), beat = 0.16 * (1 - damage * 0.7) * (0.85 + 0.15 * Math.sin(time * 1.3 + s.id));
        for (const [hx, hy, hz, r] of mesh.halos) { const side = hz * cr + hy * sr; fx.glow(x + c * hx - sn * side, y + hy * cr - hz * sr, z + sn * hx + c * side, r, mesh.glow, beat); }
      }
      if (cloaked && px > 3) fx.ring(x, y, z, def.radius * (1.1 + 0.15 * Math.sin(time * 4 + s.id)), [0.3, 0.8, 1.0], 0.5, 0.3);
      // a green pulse while a repair is under way
      if (s.repairing && px > 3 && sim.time - s.lastHit > REPAIR.quiet) {
        const r = def.radius, g = [0.35, 1.0, 0.6];
        fx.ring(x, y, z, r * (0.9 + 0.25 * ((time * 1.5 + s.id * 0.37) % 1)), g, 0.7, 0.5);
        // green motes rise off the hull and a plus sign floats above it
        for (let i = 0; i < 4; i++) {
          const k = (time * 0.7 + i / 4 + s.id * 0.13) % 1, a = i * 1.57 + s.id;
          fx.glow(x + Math.cos(a) * r * 0.6, y + k * r * 1.1, z + Math.sin(a) * r * 0.6, Math.max(1.2, r * 0.16), g, 2.4, 1 - k);
        }
        const top = y + r * 1.25 + Math.sin(time * 3 + s.id) * r * 0.08, arm = Math.max(2, r * 0.3), pulse = 0.65 + 0.35 * Math.sin(time * 5 + s.id);
        fx.line(x - arm, top, z, x + arm, top, z, Math.max(0.8, r * 0.09), g, 2.2, pulse);
        fx.line(x, top - arm, z, x, top + arm, z, Math.max(0.8, r * 0.09), g, 2.2, pulse);
      }
      // upgrade tiers bolt parts onto the hull
      if (def.level && px > 8 && mesh?.hull) {
        // the fleet's hulls are finished shapes: a light above the bridge for each tier instead
        const [tx, ty, tz] = mesh.tips[2].map((v) => v * (def.scale || 1)), ch = Math.cos(heading), sh = Math.sin(heading), size = def.radius * 0.05 + 0.05;
        for (let k = 0; k < def.level; k++) {
          const up = ty + size * (1.2 + k * 1.7), side = tz * Math.cos(roll) + up * Math.sin(roll);
          fx.glow(x + ch * tx - sh * side, y + up * Math.cos(roll) - tz * Math.sin(roll), z + sh * tx + ch * side, size, look.engine, 2.6);
        }
      } else if (def.level && px > 8) {
        for (let k = 1; k <= def.level; k++) {
          writeInstance(meshes.get(detailed ? KIT_NEAR[k] : KIT_FAR[k]), x, y, z, heading, 0, roll, def.radius / (def.fighter ? 2.6 : 3.3), hull, damage, accent, thrust);
        }
      }
      const c = Math.cos(heading), sn = Math.sin(heading);
      const motion=mesh?.motion;
      if(motion?.family==='H46'){
        const {sx,sy,sz,f}=motion;
        for(const bearing of [-23,4]){
          const offset=bearing*sx,side=8*sy*Math.sin(roll);
          const angle=time*Math.sign(bearing)*2.7;
          writeInstance(meshes.get('yardRotor'),x+c*offset-sn*side,y+8*sy*Math.cos(roll),z+sn*offset+c*side,
            heading+angle,-Math.sin(angle)*roll,Math.cos(angle)*roll,Math.min(sx,sz)*f,hull,damage,accent,thrust);
        }
      }
      if(mesh?.mounts && !mesh.hull){
        const cb=Math.cos(roll),sb=-Math.sin(roll);
        for(let j=0;j<mesh.mounts.length;j++){
          const {at,reach,piston,scale}=mesh.mounts[j];
          if(!reach&&!piston)continue;
          const gun=s.guns[j],aim=gun?.aim||0;
          const recoil=piston?Math.max(0,1-(sim.time-(gun?.lastShot??-1))/.42)*3*scale:0;
          const along=at[0]-(reach||0)-recoil, side=at[2]*cb-at[1]*sb, up=at[1]*cb+at[2]*sb;
          writeInstance(meshes.get(piston?'yardPiston':'yardTurret'),x+c*along-sn*side,y+up,z+sn*along+c*side,
            heading+aim,-Math.sin(aim)*roll,Math.cos(aim)*roll,piston?scale:reach/6,hull,damage,accent,thrust);
        }
      }
      if(detailed && !mesh?.hull && !cloaked && (def.design?.blueprint || CONCEPT_BY_UNIT[s.type])==='H29' && (!def.design || fitting(def.design.parts?.[0])==='spinal')){
        const gun=s.guns[0],charge=gun?1-clamp(gun.cd/gun.w.cooldown,0,1):.5+.5*Math.sin(time*3);
        const r=def.radius/52, h=y+11*r*(def.design?.height||1), u=r*(def.design?.length||1);
        for(let j=0;j<10*charge;j++){
          const offset=(j*6-16)*u;
          fx.glow(x+c*offset,h,z+sn*offset,3*r,[.32,.8,1],1+charge,charge);
        }
      }
      // Keep the solid gimbal visible while suppressing exhaust in cloak.
      if (motion?.family==='H39' || (!cloaked && px > (busy ? 6 : 3.5))) {
        const cb = Math.cos(roll), sb = -Math.sin(roll);   // a positive roll lowers the +z side
        const engines = mesh?.engines || [];
        const count = detailed ? engines.length : Math.min(2, engines.length);
        const k = def.scale || 1;
        for (let i = 0; i < count; i++) {
          let [ex, ey, ez, size, dx=-1, dz=0] = engines[i];
          if(motion?.family==='H39'){
            const turn=clamp(bank*.6,-.35,.35)+(G.preview ? .18*Math.sin(time*2+i) : 0);
            const angle=Math.atan2(-dz,-dx)+turn;
            dx=-Math.cos(angle);dz=-Math.sin(angle);
            const arm=7*Math.min(motion.sx,motion.sz)+1.55*size;
            ex+=arm*dx;ez+=arm*dz;
            const side=ez*cb-ey*sb;
            writeInstance(meshes.get('yardVector'),x+c*ex-sn*side,y+ey*cb+ez*sb,z+sn*ex+c*side,
              heading+angle,-Math.sin(angle)*roll,Math.cos(angle)*roll,size/1.8,hull,damage,accent,thrust);
            if(cloaked)continue;
          }
          const tx=c*dx-sn*dz*cb,tz=sn*dx+c*dz*cb,ty=dz*sb;
          const side = (ez * cb - ey * sb) * k, up = (ey * cb + ez * sb) * k;
          const ax = x + c * ex * k - sn * side, ay = y + up, az = z + sn * ex * k + c * side;
          // Forward-facing braking jets idle at cruise. Outboard jets pulse in turns.
          const power = dx>.7 ? Math.max(.04,1-thrust) : Math.abs(dz)>.65 ? .1+Math.min(.9,Math.abs(bank)*2) : thrust;
          const len = size * (def.fighter ? 19 : 10) * power * (0.92 + 0.08 * Math.sin(time * 53 + s.id)) * k;
          if (detailed) fx.glow(ax, ay, az, size * 2.6 * k, look.engine, 0.6 + power * 0.8);
          fx.line(ax, ay, az, ax + tx * len, ay + ty * len, az + tz * len, size * k, look.engine, 1.6, 0.3 + 0.6 * power);
          // a white-hot core down the middle of the plume
          if (detailed && !busy && power > 0.2) fx.line(ax, ay, az, ax + tx * len * 0.36, ay + ty * len * 0.36, az + tz * len * 0.36, size * k * 0.45, [0.85, 0.92, 1.0], 2.2, 0.75 * power);
        }
      } else if (!cloaked || px < 6) {
        // too small to read: a single light in the player's colour
        fx.glow(x - c * def.radius, y, z - sn * def.radius, Math.max(def.radius * 0.9, depth * 0.0028), look.engine, 1.3);
      }
      // warning strobes at the wingtips and masthead of the larger ships
      if (detailed && !def.fighter && !cloaked && px > 16 && mesh?.tips) {
        const beat = (time * 0.62 + s.id * 0.37) % 1;
        if (beat < 0.05 || (beat > 0.11 && beat < 0.16)) {
          const cr = Math.cos(roll), sr = -Math.sin(roll), size = mesh.hull ? def.radius * 0.05 + 0.06 : def.radius * 0.06 + 0.35;
          for (const tip of mesh.tips) {
            const K = def.scale || 1, tx = tip[0] * K, ty = tip[1] * K, tz = tip[2] * K;
            const side = tz * cr - ty * sr, up = ty * cr + tz * sr;
            fx.glow(x + c * tx - sn * side, y + up, z + sn * tx + c * side, size, [1.0, 0.93, 0.85], 2.6);
          }
        }
      }
      // burning hulls vent fire
      if (health < 0.45 && px > 8 && Math.random() < dt * (def.fighter ? 5 : 14) * Q.particles) {
        const off = rand(-0.6, 0.6) * def.radius;
        fx.particle({ x: x + c * off, y: y + 0.6, z: z + sn * off, vx: rand(-2, 2), vy: rand(1, 4), vz: rand(-2, 2), size: def.radius * 0.2, grow: def.radius * 0.26, life: rand(0.3, 0.8), color: [1.0, 0.3, 0.05], k: 1.6, kind: 4 });
      }
      // team markers: always for the selection, otherwise only where they help
      if (isSel) fx.ring(x, y - 1.2, z, def.radius * 1.55, [0.4, 1.0, 0.6], 0.9, 0.6 * ringSel);
      else if (ringK > 0.02 && !busy && px > 5 && (!def.fighter || Q.level === 2)) fx.ring(x, y - 1.2, z, def.radius * 1.2, look.mark, 0.4, clamp((cam.dist - 60) / 300, 0.08, 0.5) * 0.55 * ringK);
      if (cam.dist > 250 && px > 3.5) fx.glow(x, y + 0.5, z, depth * (def.fighter ? 0.0032 : 0.005), look.mark, 0.8);
      if (def.aura && px > 10) fx.ring(x, -3, z, def.aura.radius, def.aura.slow ? GAS : look.mark, 0.6, (isSel ? 0.3 : 0.1) * (isSel ? ringSel : ringK));
      if (def.capture && isSel) fx.ring(x, -3, z, def.capture, look.mark, 0.6, 0.25 * ringSel);
    }
    if (s.shieldFlash > 0 && px > 4 && nShields < Q.shields) {
      const col = look.engine;
      sd.set([x, s.ry + (def.structure ? 2 : 0), z, def.radius * 1.35, s.shieldDX, 0, s.shieldDZ, s.shieldFlash, col[0], col[1], col[2], 1], nShields++ * SHIELD_FLOATS);
    }
  }

  drawShots(alpha, dt, time);
  drawBeams(dt, time);
  drawMarkers(dt);
  drawHazards(time);
  drawBuildAids(time);
  if (tutorial.mark && G.started) {
    const m = tutorial.mark, r = 16 + 4 * Math.sin(time * 4);
    fx.ring(m.x, 0, m.z, r, [1.0, 0.85, 0.3], 2.6, 0.95);
    fx.line(m.x, 14, m.z, m.x, 46, m.z, 1.1, [1.0, 0.85, 0.3], 2, 0.8);
  }
  fx.update(G.paused ? 0 : dt * G.speed, renderer.frameData);
  return { sprites: fx.count(), shields: nShields };
}

function drawShots(alpha, dt, time) {
  const fx = G.fx, focus = fx.focus, shots = G.sim.shots;
  const thin = shots.length > 1500;
  for (let i = 0; i < shots.length; i++) {
    const q = shots[i];
    if (Math.abs(q.x - focus.x) > focus.r || Math.abs(q.z - focus.z) > focus.r) continue;
    const v = q.w.visual, kind = q.w.type;
    // the same shell from a smaller hull is a smaller shell
    const width = q.bore ? Math.min(v.width, q.bore * (kind === 'bullet' ? 0.11 : 0.15)) : v.width;
    const x = q.px + (q.x - q.px) * alpha, y = q.py + (q.y - q.py) * alpha, z = q.pz + (q.z - q.pz) * alpha;
    if (kind === 'missile') {
      const k = Math.min(q.age, 0.22);
      fx.line(x, y, z, x - q.vx * k, y - q.vy * k, z - q.vz * k, width, v.trail, 2.2, 0.8);
      fx.glow(x, y, z, width * 4.5, v.color, v.glow);
      if (!G.paused && !thin && Math.random() < dt * 30) fx.particle({ x, y, z, size: width * (q.w.smoke ? 1.8 : 1), grow: width * (q.w.smoke ? 4 : 2), life: q.w.smoke ? 1.2 : 0.55, color: q.w.smoke ? [.48,.42,.36] : v.trail, k: q.w.smoke ? 0.22 : 0.8 });
    } else if (kind === 'plasma') {
      const k = v.length / (q.w.speed || 1);
      fx.orb(x, y, z, width * 2.2, v.color, v.glow * 0.8);
      fx.line(x, y, z, x - q.vx * k * 2.5, y - q.vy * k * 2.5, z - q.vz * k * 2.5, width, v.color, 1.2, 0.5);
      if (width > 1.5) {
        fx.glow(x, y, z, width * 4.5, v.color, 0.7);
        if (!G.paused && Math.random() < dt * 20) fx.particle({ x, y, z, vx: rand(-6, 6), vy: rand(-6, 6), vz: rand(-6, 6), size: 0.5, life: 0.4, color: v.color, k: 2 });
      }
    } else if (kind === 'bomb') {
      if (q.w.damageType === 'plasma') {
        fx.orb(x, y, z, width * 2.4, v.color, v.glow);
        fx.glow(x, y, z, width * 5, v.color, 0.6);
      } else {
        const k = 0.02;
        fx.line(x, y, z, x - q.vx * k, y - q.vy * k, z - q.vz * k, width * 0.7, [0.35, 0.32, 0.3], 1.3);
        fx.glow(x - q.vx * k, y - q.vy * k, z - q.vz * k, width * 2, v.color, 1.8);
      }
    } else {
      // laser bolts are long clean lines; bullets are short hot tracers
      const k = v.length / (q.w.speed || 1);
      fx.line(x, y, z, x - q.vx * k, y - q.vy * k, z - q.vz * k, width, v.color, v.glow);
      if (kind === 'pulse' && !thin) fx.glow(x, y, z, width * 3, v.color, 0.9);
      if (kind === 'bullet') fx.glow(x, y, z, width * 2, [1, 0.9, 0.7], 2);
    }
  }
}

function drawBeams(dt, time) {
  const fx = G.fx;
  for (const b of G.sim.beams) {
    const s = G.sim.byId.get(b.ship), t = G.sim.byId.get(b.target);
    if (!s || !t || s.rx === undefined || t.rx === undefined) continue;
    const v = b.w.visual;
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    const ax = s.rx + c * b.at[0] - sn * b.at[2], ay = s.ry + b.at[1] - b.at[2] * Math.sin(s.bank || 0), az = s.rz + sn * b.at[0] + c * b.at[2];
    const env = Math.min(1, b.time * 7, (b.w.duration - b.time) * 4);
    const wob = 1 + Math.sin(time * 60) * 0.12;
    const sweep = b.w.sweep ? (b.time/b.w.duration-.5)*1.8*t.def.radius : 0;
    const tx = t.rx + Math.sin(time * 9 + b.ship) * t.def.radius * 0.25 - sn*sweep;
    const tz = t.rz + Math.cos(time * 7) * t.def.radius * 0.25 + c*sweep;
    fx.line(ax, ay, az, tx, t.ry, tz, v.width * wob * env, v.color, v.glow);
    fx.line(ax, ay, az, tx, t.ry, tz, v.width * 3 * env, v.color, 0.35);
    fx.glow(ax, ay, az, v.width * 4 * env, v.color, v.glow);
    fx.glow(tx, t.ry, tz, v.impact * 2 * env * wob, v.color, v.glow);
    if (!G.paused && Math.random() < dt * 30) {
      fx.particle({ x: tx, y: t.ry, z: tz, vx: rand(-16, 16), vy: rand(-6, 12), vz: rand(-16, 16), size: 0.14, life: 0.35, color: v.color, k: 4, kind: 1 });
    }
  }
}

function drawMarkers(dt) {
  const markers = G.markers;
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i];
    m.age += dt;
    if (m.age > 0.8) { markers.splice(i, 1); continue; }
    const t = m.target && G.sim.byId.get(m.target);
    const k = 1 - m.age / 0.8;
    G.fx.ring(t ? t.x : m.x, t ? t.y : 0, t ? t.z : m.z, (t ? t.def.radius * 1.6 : 3) + k * 6, m.color, 2, k);
  }
  // pings: a pillar of light with rings running outward, sized so it reads from any distance
  for (const p of livePings()) {
    const color = lookOf(p.p).engine, size = Math.max(10, cam.dist * 0.05), fade = Math.min(1, (PING_SECONDS - p.age) * 1.5);
    G.fx.line(p.x, 0, p.z, p.x, size * 3, p.z, size * 0.035, color, 2.5, fade);
    G.fx.ring(p.x, 0, p.z, size * 0.3, color, 2.5, fade);
    for (const shift of [0, 0.5]) { const wave = (p.age * 1.2 + shift) % 1; G.fx.ring(p.x, 0, p.z, size * (0.3 + wave), color, 2, fade * (1 - wave)); }
  }
}

// wrecks, barriers, lingering fields and incoming strikes
function drawHazards(time) {
  const fx = G.fx, sim = G.sim, debris = G.renderer.meshes.get('debris');
  sim.wrecks.forEach((w, i) => {
    if (Math.abs(w.x - fx.focus.x) > fx.focus.r || Math.abs(w.z - fx.focus.z) > fx.focus.r) return;
    for (let k = 0; k < 2; k++) {
      const a = w.x * 3 + w.z + k * 2.4 + i;
      writeInstance(debris, w.x + Math.cos(a) * (1 + k), -5 - k, w.z + Math.sin(a) * (1 + k), a + time * 0.2, 0, a * 2 + time * 0.15, 0.55 + k * 0.3, [0.09, 0.08, 0.08], 0.6, ORE, 0.6);
    }
  });
  for (const w of sim.walls) {
    const color = lookOf(w.p).mark;
    for (const y of [-1, 3, 7]) fx.line(w.ax, y, w.az, w.bx, y, w.bz, 0.3, color, 1.6, 0.45 + 0.2 * Math.sin(time * 5 + y));
  }
  for (const f of sim.fields) {
    const color = lookOf(f.p).mark, fade = Math.min(1, f.time);
    fx.ring(f.x, -2, f.z, f.radius, color, 2.2, 0.85 * fade);
    if (f.kind !== 'dome') { fx.ring(f.x, -2, f.z, f.radius * (0.3 + 0.7 * ((time * 0.8) % 1)), [1.0, 0.45, 0.3], 1.6, 0.4 * fade); continue; }
    for (const k of [0.45, 0.75, 0.93]) fx.ring(f.x, f.radius * k * 0.8, f.z, f.radius * Math.sqrt(1 - k * k), color, 1.4, 0.45 * fade);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + time * 0.3, ca = Math.cos(a) * f.radius, sa = Math.sin(a) * f.radius;
      fx.line(f.x + ca, -2, f.z + sa, f.x + ca * 0.55, f.radius * 0.66, f.z + sa * 0.55, 0.25, color, 1.4, 0.35 * fade);
    }
  }
  for (const zone of sim.zones) fx.glow(zone.x, -1, zone.z, zone.radius * 1.2, zone.damageType === 'ion' ? [0.75, 0.2, 1.0] : [1.0, 0.25, 0.7], 0.9, Math.min(0.5, zone.time * 0.3));
  for (const w of sim.warps) {
    const near = 1 - w.time / WARP.delay, r = sim.def(w.p,w.type).radius;
    fx.ring(w.x,0,w.z,r*(1.65-0.65*near),[0.32,0.18,0.55],2,0.3+near*0.5);
  }
  for (const s of sim.strikes) {
    const near = 1 - s.time / STRIKE.delay;
    fx.ring(s.x, 0, s.z, STRIKE.radius, [1.0, 0.35, 0.2], 2.5, 0.9);
    fx.ring(s.x, 0, s.z, STRIKE.radius * (1 - near) + 2, [1.0, 0.8, 0.4], 2.5, 0.9);
    fx.line(s.x, 500, s.z, s.x, 0, s.z, 0.4 + near * near * 6, [1.0, 0.8, 0.5], 3, 0.3 + near * 0.7);
  }
}

// miniguns wind up when they fire, glow, and run down again
const miniguns = new WeakMap();
function drawMiniguns(s, mesh, y, yaw, rise, tint, damage, dark, finish, dt, px) {
  const g = miniguns.get(s) || { angle: 0, speed: 0, heat: 0, seen: -9 }, k = s.def.radius / HULL_HALF * rise, fx = G.fx;
  miniguns.set(s, g);
  let shot = -9;
  for (const gun of s.guns) if (gun.lastShot > shot) shot = gun.lastShot;
  const firing = G.sim.time - shot < 0.3, step = G.paused ? 0 : dt;
  g.speed += ((firing ? 34 : 0) - g.speed) * Math.min(1, step * (firing ? 9 : 1.1));
  g.angle = (g.angle + g.speed * step) % (Math.PI * 2);
  g.heat = clamp(g.heat + step * (firing ? 0.5 : -0.35), 0, 1);
  const c = Math.cos(yaw), sn = Math.sin(yaw), shake = firing && !G.paused ? s.def.radius * 0.012 : 0;
  for (const side of [1, -1]) {
    const lx = 8 * k + rand(-shake, shake), lz = 17 * k * side, x = s.x + c * lx - sn * lz, z = s.z + sn * lx + c * lz;
    writeInstance(mesh, x, y + 47 * k, z, yaw, 0, g.angle * side, rise * (s.def.scale || 1), tint, damage, s.def.faction === 'alien' ? [1, 0.4, 0.2] : [1, 0.6, 0.2], g.heat * dark, 0, finish, s.id);
    // spent cases tumbling out of the breech
    if (firing && step && px > 24 && Math.random() < step * 16) fx.particle({ x: x - c * 14 * k, y: y + 44 * k, z: z - sn * 14 * k, vx: -sn * side * rand(5, 9), vy: rand(1, 4), vz: c * side * rand(5, 9), size: s.def.radius * 0.022, life: 0.6, color: [1, 0.72, 0.28], k: 1.6, kind: 1 });
  }
}

const DIMMED = [0, 0, 0];
function drawStructure(s, time, dt, look, px) {
  const fx = G.fx, meshes = G.renderer.meshes, Q = G.renderer.quality;
  const def = s.def, player = G.setup.players[s.p], faction = player.faction;
  const built = s.progress >= 1;
  const health = (s.hull + s.armor) / (def.hull + def.armor);
  const damage = built ? clamp(1 - health, 0, 1) : 0;
  const rise = (0.35 + 0.65 * s.progress) * (def.scale || 1), grown = 0.35 + 0.65 * s.progress;
  const { x, y, z } = s;
  const step = (key) => { const m = stationMesh(key); return !m ? undefined : px > Q.hullPx && !G.renderer.pictures?.on ? m : px > Q.midPx ? m.medium : px > (Q.lite ? 40 : 14) ? m.medium.low : (px < Q.tinyPx && m.far.tiny) || m.far; };
  const yaw = def.kind === 'gate' ? s.heading : G.sim.facing(s.p);
  const isSel = G.selected.has(s.id);
  if (isSel || G.inspect === s.id || hud.hoverBuilding === s) {
    drawCoverage(x,z,defenseRange(def),hostile(s) ? [1,0.28,0.16] : [0.18,0.95,0.95]);
  }
  // short of power, whatever draws on it sags and blinks, and everything strains
  const power = G.sim.players[s.p].power;
  const strain = built && power < 1 ? 1 - power : 0, eater = def.power < 0;
  const [finish, paint] = stationPaint(player, look.hull);
  let dark = 1, tint = paint;
  if (strain > 0 && eater) {
    const blink = Math.sin(time * 21 + s.id * 3.1) + Math.sin(time * 8.3 + s.id * 1.7) > 1.5 - strain * 2.2;
    dark = blink ? 0.04 : 0.1 + 0.3 * power;
    const k = 0.5 + 0.5 * power;
    tint = DIMMED;
    tint[0] = paint[0] * k; tint[1] = paint[1] * k; tint[2] = paint[2] * k;
  }
  const body = step(stationKey(def.model, player));
  writeInstance(body, x, y, z, yaw, 0, 0, rise, tint, damage, look.engine, dark, 0, finish, s.id);
  const head = step(stationKey(`${def.model}_head`, player));
  if (head) {
    // the gun slams back as it fires and runs out again
    let shot = -9;
    for (const g of s.guns) if (g.lastShot > shot) shot = g.lastShot;
    const spin = step(stationKey(`${def.model}_spin`, player));
    const kick = spin ? 0 : Math.max(0, 1 - (G.sim.time - shot) / 0.4) ** 2 * def.radius * 0.13;
    if (spin) drawMiniguns(s, spin, y, s.heading, grown, tint, damage, dark, finish, dt, px);
    writeInstance(head, x - Math.cos(s.heading) * kick, y, z - Math.sin(s.heading) * kick, s.heading, 0, 0, rise, tint, damage, look.engine, dark, 0, finish, s.id);
  }
  if (def.kind === 'nexus') {
    const brood = faction === 'alien';
    const ring = stationKey('nexusring', player), lift = ring.endsWith(faction) ? (brood ? 13 : 16) * rise : 0;   // a branch's own ring is modelled in place
    writeInstance(step(ring), x, y + lift, z, time * (brood ? -0.12 : 0.25), 0, 0, rise, paint, damage, look.engine, 1, 0, finish, s.id);
  }
  if (def.kind === 'gate' && built && px > 4) {
    // light drawn in from the rim, brighter while it can throw
    const open = power >= 0.5 && G.sim.gateExit(s).ok, c = Math.cos(yaw), sn = Math.sin(yaw), R = def.radius * 0.7, col = open ? look.engine : [1, 0.25, 0.1];
    for (let i = 0; i < 18; i++) {
      const q = (time * (open ? 0.55 : 0.1) + i * 0.618) % 1, a = i * 2.4 + time * 0.7 + q * 2, r = R * (1 - q), a2 = a + 0.22, r2 = r * 0.86;
      fx.line(x - sn * Math.sin(a) * r, y + 5 + Math.cos(a) * r, z + c * Math.sin(a) * r, x - sn * Math.sin(a2) * r2, y + 5 + Math.cos(a2) * r2, z + c * Math.sin(a2) * r2, 0.35, col, 1.6, Math.sin(q * Math.PI) * (open ? 0.7 : 0.25));
    }
    fx.glow(x, y + 5, z, R * 0.8, col, open ? 0.35 : 0.12);
  }
  if (built && px > 26 && body?.halos.length) {
    const c = Math.cos(yaw), sn = Math.sin(yaw), beat = 0.16 * (1 - damage * 0.7) * dark * (0.85 + 0.15 * Math.sin(time * 1.1 + s.id));
    for (const [hx, hy, hz, r] of body.halos) fx.glow(x + c * hx - sn * hz, y + hy, z + sn * hx + c * hz, r, body.glow || look.engine, beat);
  }
  if (isSel) fx.ring(x, y - 1, z, def.radius * 1.3, [0.4, 1.0, 0.6], 0.9, 0.65 * ringSel);
  else if (ringK > 0.02) fx.ring(x, y - 1, z, def.radius * 1.3, look.mark, 0.4, 0.18 * ringK);
  if (!built) {
    // welding sparks and a progress ring
    fx.ring(x, y + s.progress * 10, z, def.radius * 1.1, look.mark, 1.4, 0.8);
    if (!G.paused && px > 6 && Math.random() < dt * 25) {
      const a = Math.random() * Math.PI * 2, d = def.radius * rand(0.3, 0.9);
      fx.particle({ x: x + Math.cos(a) * d, y: y + rand(-2, 6), z: z + Math.sin(a) * d, vx: rand(-6, 6), vy: rand(2, 9), vz: rand(-6, 6), size: 0.14, life: 0.5, color: [1.0, 0.75, 0.3], k: 5, kind: 1 });
    }
    return;
  }
  // a badly hurt building burns: flames and sparks, worse the nearer it is to dying
  if (built && health < 0.55 && px > 5) {
    const sev = (0.55 - health) / 0.55;
    for (let i = 0; i < 1 + Math.round(sev * 2); i++) {
      const a = s.id * 2.4 + i * 2.1, r = def.radius * 0.5, flick = 0.7 + 0.3 * Math.sin(time * (9 + i * 3) + s.id);
      fx.glow(x + Math.cos(a) * r, y + def.radius * (0.4 + 0.2 * i), z + Math.sin(a) * r, 2 + sev * 2.5, [1.0, 0.42, 0.1], (1.4 + sev * 2) * flick, 0.8);
    }
    if (!G.paused && Math.random() < dt * (3 + sev * 14)) {
      const a = Math.random() * Math.PI * 2, d = def.radius * rand(0.1, 0.7);
      fx.particle({ x: x + Math.cos(a) * d, y: y + rand(0, def.radius * 0.8), z: z + Math.sin(a) * d, vx: rand(-1, 1), vy: rand(4, 9), vz: rand(-1, 1), size: rand(0.8, 1.6) * (1 + sev), grow: 1.2, life: rand(0.6, 1.1), color: Math.random() < 0.5 ? [1.0, 0.42, 0.08] : [1.0, 0.2, 0.04], k: 2, kind: 4 });
    }
    if (sev > 0.4 && !G.paused && Math.random() < dt * sev * 9) {
      fx.particle({ x, y: y + def.radius * 0.6, z, vx: rand(-10, 10), vy: rand(2, 12), vz: rand(-10, 10), size: 0.14, life: 0.5, color: [1.0, 0.7, 0.3], k: 5, kind: 1 });
    }
  }
  if (strain > 0 && px > 5) {
    // a red warning light, and sparks flying from the starved machinery
    const pulse = 0.5 + 0.5 * Math.sin(time * 6 + s.id);
    fx.glow(x, y + def.radius * 1.15, z, 2 + strain * 2, [1.0, 0.25, 0.15], 1.2 + 1.8 * pulse, 0.5 + 0.5 * strain);
    if (!G.paused && Math.random() < dt * strain * (eater ? 7 : 12)) {
      const a = Math.random() * Math.PI * 2, d = def.radius * rand(0.2, 1.0);
      const ax = x + Math.cos(a) * d, ay = y + rand(-1, def.radius * 0.9), az = z + Math.sin(a) * d;
      fx.particle({ x: ax, y: ay, z: az, vx: rand(-9, 9), vy: rand(1, 10), vz: rand(-9, 9), size: 0.16, life: 0.45, color: [0.75, 0.9, 1.0], k: 5, kind: 1 });
      fx.particle({ x: ax, y: ay, z: az, size: 1.6, life: 0.1, color: [0.7, 0.85, 1.0], k: 4 });
    }
  }
  // one orbiting light per upgrade tier, on its own ring
  for (let i = 0; i < def.level; i++) {
    const a = time * (0.7 + i * 0.25) * (i % 2 ? -1 : 1) + i * 2.1;
    const r = def.radius * 1.15, h = y + 4 + i * 2.2;
    fx.glow(x + Math.cos(a) * r, h, z + Math.sin(a) * r, 1.5, look.mark, 3);
    fx.line(x + Math.cos(a) * r, h, z + Math.sin(a) * r, x + Math.cos(a - 0.5) * r, h, z + Math.sin(a - 0.5) * r, 0.3, look.mark, 2, 0.8);
  }
  if (def.aura) {
    // faint until the tower is selected
    const color = def.aura.slow ? GAS : look.mark;
    const show = isSel ? 0.7 * ringSel : 0.25 * ringK;
    fx.ring(x, -3, z, def.aura.radius, color, 0.7, (0.22 + 0.08 * Math.sin(time * 2 + s.id)) * show);
    const t = (time * 0.35 + s.id * 0.37) % 1;
    fx.ring(x, -3, z, def.aura.radius * (def.aura.slow ? 1 - t : t) + 1, color, 0.8, 0.25 * Math.sin(t * Math.PI) * show);
  }
  if (s.node && s.node.amount > 0) {
    if (def.extracts === 'alloy') {
      for (let i = 0; i < (def.flags.drone ? 4 : 3); i++) {
        // mining drones shuttle between the platform and the rocks
        const a = time * 0.5 + i * 2.09 + s.id, swing = 0.5 + 0.5 * Math.sin(time * 0.9 + i * 2);
        const d = 8 + swing * 11, dx = x + Math.cos(a) * d, dz = z + Math.sin(a) * d, dy = y - 1 - swing * 4;
        fx.glow(dx, dy, dz, 1.1, look.engine, 2.2);
        if (swing > 0.6) fx.line(dx, dy, dz, dx + Math.cos(a) * 3, dy - 5, dz + Math.sin(a) * 3, 0.22, ORE, 3, (swing - 0.6) * 2.5);
      }
    } else {
      for (let i = 0; i < 14; i++) {
        const t = (time * 0.35 + i / 14) % 1, a = i * 2.4 + t * 5, d = 17 * (1 - t) + 1;
        fx.glow(x + Math.cos(a) * d, y - 4 + t * 8, z + Math.sin(a) * d, 0.9, i % 2 ? GAS : GAS2, 3, Math.sin(t * Math.PI));
      }
      fx.glow(x, y + 6, z, 4, GAS, 1.6);
    }
  }
  if (s.wreck) {
    fx.line(x, y + 3, z, s.wreck.x, -5, s.wreck.z, 0.35, ORE, 2.5, 0.7 + 0.3 * Math.sin(time * 20));
    fx.glow(s.wreck.x, -5, s.wreck.z, 3, ORE, 1.5);
  }
  if (s.queue && s.queue.length) {
    const sweep = Math.sin(time * 3) * def.radius * 0.6;
    for (const side of [-0.45, 0.45]) fx.line(x + sweep, y + 4, z + side * def.radius, x + sweep * 0.6, y - 1, z, 0.25, look.mark, 3, 0.8);
    fx.glow(x + sweep * 0.6, y - 1, z, 3, look.mark, 2.5);
  }
  if (health < 0.5 && !G.paused && Math.random() < dt * 8) {
    fx.particle({ x: x + rand(-0.6, 0.6) * def.radius, y: y + rand(0, 4), z: z + rand(-0.6, 0.6) * def.radius, vy: rand(2, 6), size: 1.4, grow: 3, life: rand(0.5, 1.1), color: [1.0, 0.3, 0.05], k: 1.6, kind: 4 });
  }
}

// rally point, strike reticle and the ghost of a structure being placed
// Use the effective weapon stats so researched range and balance overrides
// are reflected in both placement previews and live coverage.
function defenseRange(def) {
  if (def.kind !== 'defence') return 0;
  return def.guns.reduce((range,g) => Math.max(range,g.w.range),def.aura?.radius || 0);
}
function drawCoverage(x,z,radius,color) {
  if (!radius || !hudLayout.lineBrightness) return;
  G.fx.ring(x,-2,z,radius,color,1.6,0.9*hudLayout.lineBrightness);
}
// The edge of the map shows only near the pointer, or where an order went past it.
let edgeK = 0;
function drawEdge(time) {
  const half = G.sim.size, now = performance.now(), sent = G.edge && now < G.edge.until ? G.edge : null;
  const g = mouse.inside ? groundAt(mouse.x, mouse.y) : null, near = g && half - Math.max(Math.abs(g.x), Math.abs(g.z)) < 16 + cam.dist * 0.05;
  edgeK += ((near ? 1 : 0) - edgeK) * 0.12;
  const show = (x, z, col, bright, alpha) => {
    const px = clamp(x, -half, half), pz = clamp(z, -half, half), span = 60 + cam.dist * 0.35;
    for (const [a, b, ox, oz] of [[1, 0, 0, -half], [1, 0, 0, half], [0, 1, -half, 0], [0, 1, half, 0]]) {
      const away = a ? Math.abs(z - oz) * (Math.sign(z) === Math.sign(oz) && Math.abs(z) > half ? 0 : 1) : Math.abs(x - ox) * (Math.sign(x) === Math.sign(ox) && Math.abs(x) > half ? 0 : 1);
      if (away > span) continue;
      const mid = a ? px : pz, step = span / 12;
      for (let t = -12; t < 12; t++) {
        const u = mid + t * step, v = u + step;
        if (v < -half || u > half) continue;
        const f = (1 - Math.abs(t + 0.5) / 12) ** 1.5 * (1 - away / span) * alpha, p = Math.max(-half, u), q = Math.min(half, v), w = 0.3 + cam.dist * 0.0014;
        G.fx.line(a ? p : ox, 0, b ? p : oz, a ? q : ox, 0, b ? q : oz, w, col, bright, f);
        if (t % 2 === 0) G.fx.line(a ? p : ox, 0, b ? p : oz, a ? p : ox, 5 + cam.dist * 0.012, b ? p : oz, w * 0.6, col, bright, f * 0.5);
      }
    }
  };
  if (edgeK > 0.02 && g) show(g.x, g.z, [0.2, 0.7, 1.0], 1.3, edgeK * 0.8);
  if (sent) show(sent.x, sent.z, [1.0, 0.36, 0.06], 1.1, Math.min(1, (sent.until - now) / 700) * (0.75 + 0.25 * Math.sin(time * 14)));
}
function drawBuildAids(time) {
  const fx = G.fx, sim = G.sim;
  if (sim.wave && !(sim.wave.done && sim.wave.variant === 'assembly')) {
    const at = sim.players[G.me].drop;
    fx.ring(at.x,0,at.z,32 + 2*Math.sin(time*3),[0.2,1,0.8],1.5,hudLayout.lineBrightness);
  }
  const yard = selectedOwn((s) => s.queue);
  if (yard && yard.rallyX !== null) {
    fx.ring(yard.rallyX, 0, yard.rallyZ, 4 + Math.sin(time * 4), [0.4, 1.0, 0.6], 1.6, hudLayout.lineBrightness);
    fx.line(yard.x, 0, yard.z, yard.rallyX, 0, yard.rallyZ, 0.25, [0.4, 1.0, 0.6], 0.8, 0.5 * hudLayout.lineBrightness);
  }
  const ring = selectedOwn((s) => s.def.kind === 'gate') || (hud.hoverBuilding?.def.kind === 'gate' && !hostile(hud.hoverBuilding) ? hud.hoverBuilding : null);
  if (ring) {
    const at = sim.gateExit(ring), col = at.ok ? [0.3, 0.85, 1.0] : [1.0, 0.3, 0.2], d = Math.hypot(at.x - ring.x, at.z - ring.z) || 1, k = (time * 0.8) % 1;
    fx.ring(at.x, 0, at.z, 14 + Math.sin(time * 4), col, 1.6, 0.8); fx.ring(at.x, 0, at.z, 14 * (1 - k), col, 1, 0.6);
    for (let q = 0; q < d; q += 16) { const u = (q + k * 16) / d, v = Math.min(1, u + 8 / d); if (u < 1) fx.line(ring.x + (at.x - ring.x) * u, 0, ring.z + (at.z - ring.z) * u, ring.x + (at.x - ring.x) * v, 0, ring.z + (at.z - ring.z) * v, 0.35, col, 1.2, 0.6); }
    if (G.selected.has(ring.id)) fx.ring(ring.x, 0, ring.z, ring.def.throw, col, 0.5, 0.18);
  }
  drawEdge(time);
  if (G.warping) {
    const g = groundAt(mouse.x, mouse.y);
    if (g) {
      const at = sim.warpSpot(G.me, g.x, g.z), r = G.warping === 'wave' ? 32 : sim.def(G.me, G.warping).radius + 4;
      fx.ring(at.x, 0, at.z, r, at.ok ? [0.4, 0.8, 1.0] : [1.0, 0.3, 0.2], 2, 0.9);
      fx.ring(at.x, 0, at.z, r * 0.5, at.ok ? [0.4, 0.8, 1.0] : [1.0, 0.3, 0.2], 1, 0.6);
    }
  }
  if (G.aiming) {
    const g = groundAt(mouse.x, mouse.y);
    if (g) fx.ring(g.x, 0, g.z, STRIKE.radius, [1.0, 0.5, 0.2], 2, 0.9);
  }
  hud.placementReason = '';
  if (!G.placing) return;
  const def = sim.def(G.me, G.placing), player = G.setup.players[G.me];
  const g = groundAt(mouse.x, mouse.y);
  if (!g) return;
  const at = sim.placement(G.me, G.placing, g.x, g.z);
  hud.placementReason = at.reason;
  const tint = at.ok ? [0.15, 0.9, 0.4] : [1.0, 0.15, 0.1];
  const yaw = sim.facing(G.me), size = def.scale || 1;
  writeInstance(stationMesh(stationKey(def.model, player)), at.x, -5, at.z, yaw, 0, 0, size, tint, 0, tint, 1);
  const head = stationMesh(stationKey(`${def.model}_head`, player));
  if (head) writeInstance(head, at.x, -5, at.z, yaw, 0, 0, size, tint, 0, tint, 1);
  const spin = stationMesh(stationKey(`${def.model}_spin`, player)), k = def.radius / HULL_HALF, cy = Math.cos(yaw), sy = Math.sin(yaw);
  if (spin) for (const side of [17, -17]) writeInstance(spin, at.x + (cy * 8 - sy * side) * k, -5 + 47 * k, at.z + (sy * 8 + cy * side) * k, yaw, 0, 0, size, tint, 0, tint, 0);
  fx.ring(at.x, -2, at.z, def.radius * 1.3, tint, 2, 1);
  drawCoverage(at.x,at.z,defenseRange(def) || def.reach,tint);
}
