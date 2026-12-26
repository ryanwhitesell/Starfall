// ============================================================================
// Visual effects, driven by simulation events. Cosmetic only: may use Math.random.
// ============================================================================
const rand = (a, b) => a + Math.random() * (b - a);

function createFx(renderer) {
  const sprites = renderer.spriteData, Q = renderer.quality;
  const amount = Q.particles;
  const maxSprites = Q.sprites, maxParticles = Math.round(9000 * amount), maxDebris = Math.round(500 * amount);
  let nSprites = 0;
  const particles = [], rings = [], debris = [], flashes = [];
  // ships breaking up: still drawn, tumbling and burning, until they blow apart
  const hulks = [];
  const maxHulks = Math.round(70 * amount);
  const fx = { shake: 0, count: () => nSprites, focus: { x: 0, z: 0, r: 500 } };

  fx.begin = () => { nSprites = 0; };
  // shape: 0 glow, 1 line, 2 ring, 3 shockwave, 4 fireball, 5 plasma orb
  fx.sprite = (ax, ay, az, width, bx, by, bz, shape, r, g, b, a) => {
    if (nSprites >= maxSprites) return;
    const o = nSprites++ * SPRITE_FLOATS;
    sprites[o] = ax; sprites[o + 1] = ay; sprites[o + 2] = az; sprites[o + 3] = width;
    sprites[o + 4] = bx; sprites[o + 5] = by; sprites[o + 6] = bz; sprites[o + 7] = shape;
    sprites[o + 8] = r; sprites[o + 9] = g; sprites[o + 10] = b; sprites[o + 11] = a;
  };
  fx.glow = (x, y, z, size, c, k, a = 1) => fx.sprite(x, y, z, size, 0, 0, 0, 0, c[0] * k, c[1] * k, c[2] * k, a);
  fx.line = (ax, ay, az, bx, by, bz, width, c, k, a = 1) => fx.sprite(ax, ay, az, width, bx, by, bz, 1, c[0] * k, c[1] * k, c[2] * k, a);
  fx.ring = (x, y, z, radius, c, k, a = 1) => fx.sprite(x, y, z, radius, 0, 0, 0, 2, c[0] * k, c[1] * k, c[2] * k, a);
  fx.orb = (x, y, z, size, c, k, a = 1) => fx.sprite(x, y, z, size, 0, 0, 0, 5, c[0] * k, c[1] * k, c[2] * k, a);

  // kind: 0 glow, 4 fireball, 1 spark streak
  fx.particle = ({ x, y, z, vx = 0, vy = 0, vz = 0, size, grow = 0, life, color, k = 1, kind = 0, drag = 1.5 }) => {
    if (particles.length < maxParticles) particles.push({ x, y, z, vx, vy, vz, size, grow, life, color, k, kind, drag, age: 0 });
  };
  fx.flash = (x, y, z, radius, color, power, life) => { if (flashes.length < 200) flashes.push({ x, y, z, radius, color, power, life, age: 0 }); };
  const ring = (x, y, z, from, to, life, color, k) => { if (rings.length < 160) rings.push({ x, y, z, from, to, life, age: 0, color, k }); };
  // is this worth simulating at all?
  const seen = (x, z) => Math.abs(x - fx.focus.x) < fx.focus.r && Math.abs(z - fx.focus.z) < fx.focus.r;

  const sparks = (x, y, z, n, color, speed, life, size, k) => {
    for (let i = n * amount + Math.random(); i >= 1; i--) {
      const a = rand(0, Math.PI * 2), e = rand(-0.7, 0.9), s = rand(0.3, 1) * speed;
      fx.particle({ x, y, z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s, vz: Math.sin(a) * Math.cos(e) * s, life: life * rand(0.5, 1.3), size, color, k, kind: 1, drag: 2.2 });
    }
  };

  // A gun going off. caliber is the size of the turret, 0 for a gun built into the hull.
  const tongues = [];
  function blast(e, radius) {
    const { x, y, z, angle, caliber, weapon: { type, visual: v } } = e, c = Math.cos(angle), s = Math.sin(angle), close = fx.focus.r < 520;
    if (type === 'plasma' || (type === 'bomb' && !caliber) || (type === 'missile' && v.color[2] > 0.5)) {
      // alien emitters let go of a gathered charge
      const r = Math.min(v.width, radius * 0.06);
      fx.particle({ x, y, z, size: r * 5, life: 0.13, color: v.color, k: 3 });
      fx.particle({ x, y, z, size: r * 2.2, life: 0.1, color: [1, 1, 1], k: 4 });
      if (v.width > 0.7) { ring(x, y, z, r * 0.6, r * 6, 0.32, v.color, 0.9); fx.flash(x, y, z, v.light * 1.2, v.color, 6, 0.3); }
      if (close) for (let i = 0; i < 4 * amount; i++) { const a = angle + rand(-0.7, 0.7), p = rand(20, 60) * (0.1 + r); fx.particle({ x, y, z, vx: Math.cos(a) * p, vy: rand(-4, 4), vz: Math.sin(a) * p, size: 0.03 + r * 0.12, life: rand(0.12, 0.3), color: v.color, k: 3, kind: 1, drag: 5 }); }
      return;
    }
    if (type === 'missile' && caliber < 1) {
      // a rack: fire out of the back of the cell, and smoke left hanging
      const r = Math.min(v.width, radius * 0.045);
      tongues.push({ x, y, z, c: -c, s: -s, size: r * 7, wide: r * 1.5, life: 0.16, age: 0, color: [1, 0.55, 0.2], jets: false });
      fx.flash(x, y, z, v.light, v.color, 4, 0.25);
      if (close) for (let i = 0; i < 3 * amount; i++) fx.particle({ x, y, z, vx: -c * rand(3, 12), vy: rand(0.5, 3), vz: -s * rand(3, 12), size: r * 1.6, grow: r * 4, life: rand(0.5, 1.1), color: [0.5, 0.4, 0.33], k: 0.3, drag: 3 });
      return;
    }
    // kinetic guns: a tongue of flame, gas out of both sides of the brake, then smoke
    const heavy = v.width > 1 || caliber > 1, r = Math.min(Math.max(v.width * 1.1, caliber * 0.55), radius * (heavy ? 0.06 : 0.035)), len = heavy ? r * 15 : r * 7.5, col = heavy && !caliber ? [0.55, 0.8, 1] : [1, 0.66, 0.28];
    tongues.push({ x, y, z, c, s, size: len, wide: r * 1.5, life: heavy ? 0.24 : 0.085 + Math.min(0.06, caliber * 0.08), age: 0, color: col, jets: true });
    if (heavy || caliber > 0.25) fx.flash(x + c * len * 0.3, y + r, z + s * len * 0.3, heavy ? Math.min(v.light * 1.6, radius * 3) : 7 + caliber * 16, col, heavy ? 11 : 4.5, heavy ? 0.4 : 0.12);
    if (!close) return;
    for (let i = (heavy ? 9 : 0.5 + caliber * 2.4) * amount + Math.random(); i >= 1; i--) {
      const p = rand(5, 20) * (0.4 + r), a = angle + rand(-0.35, 0.35);
      fx.particle({ x: x + c * r, y, z: z + s * r, vx: Math.cos(a) * p, vy: rand(0, 2.5) * (0.4 + r), vz: Math.sin(a) * p, size: r * 1.5, grow: r * 4.2, life: rand(0.4, 0.9) * (heavy ? 1.7 : 1), color: [0.55, 0.42, 0.32], k: 0.26, drag: 4 });
    }
    if (heavy || caliber > 0.3) for (let i = (heavy ? 22 : 3) * amount; i > 0; i--) {
      const p = rand(25, 90) * Math.min(1, 0.15 + r), a = angle + rand(-0.22, 0.22);
      fx.particle({ x, y, z, vx: Math.cos(a) * p, vy: rand(-7, 7), vz: Math.sin(a) * p, size: 0.03 + r * 0.09, life: rand(0.15, 0.45), color: [1, 0.72, 0.38], k: 4, kind: 1, drag: 3 });
    }
    if (heavy) {
      ring(x, y, z, r, r * 11, 0.42, col, 1);
      if (fx.focus.r < 420) fx.shake = Math.max(fx.shake, Math.min(0.75, r * 0.5));
    }
  }

  function explode(x, y, z, r, color, carry) {
    fx.glow(x, y, z, r, color, 1);
    if (r > 1.5) fx.flash(x, y, z, r * 9, [1.0, 0.55, 0.22], 12 + r, 0.55);
    fx.particle({ x, y, z, size: r * 3.2, life: 0.16, color: [1, 0.86, 0.66], k: 5, grow: 1.5 });
    const balls = Math.max(2, Math.round((5 + r * 1.3) * amount));
    for (let i = 0; i < balls; i++) {
      const spread = r * 0.55;
      fx.particle({
        x: x + rand(-spread, spread), y: y + rand(-spread, spread) * 0.6, z: z + rand(-spread, spread),
        vx: rand(-3, 3) * (1 + r * 0.25) + carry[0], vy: rand(-2, 3), vz: rand(-3, 3) * (1 + r * 0.25) + carry[1],
        size: r * rand(0.6, 1.3), grow: r * rand(0.7, 1.4), life: rand(0.45, 1.0) * (1 + r * 0.06),
        color: Math.random() < 0.5 ? [1.0, 0.42, 0.08] : [1.0, 0.2, 0.04], k: rand(1.6, 3), kind: 4,
      });
    }
    sparks(x, y, z, Math.round(14 + r * 4), [1.0, 0.62, 0.25], 26 + r * 2.5, 0.8, 0.14 + r * 0.012, 4);
    if (r > 1.5) ring(x, y, z, r * 0.8, r * 6.5, 0.45 + r * 0.02, [0.55, 0.65, 1.0], 0.7);
    // slow embers that hang where something large went up
    if (r > 3) sparks(x, y, z, Math.round(r * 2), [1.0, 0.45, 0.12], 5 + r * 0.6, 2.4, 0.11 + r * 0.006, 3);
  }

  function scatter(x, y, z, cls, radius, carry, hull) {
    const pieces = cls === 0 ? 3 : Math.round(radius * 1.6);
    for (let i = 0; i < pieces * amount && debris.length < maxDebris; i++) {
      const a = rand(0, Math.PI * 2), s = rand(3, cls === 0 ? 18 : 14);
      debris.push({
        x, y, z, vx: Math.cos(a) * s + carry[0], vy: rand(-6, 6), vz: Math.sin(a) * s + carry[1],
        size: cls === 0 ? rand(0.15, 0.55) : rand(0.4, 1.7), rx: rand(0, 6), ry: rand(0, 6), sx: rand(-4, 4), sy: rand(-4, 4),
        life: rand(1.6, cls === 0 ? 3 : 6), age: 0, hull,
      });
    }
  }

  // the last blast, and what is thrown out by it
  function blowUp(x, y, z, cls, radius, col, carry, hull, aftershocks) {
    const big = cls >= 2;
    if (cls === 0) explode(x, y, z, 2.0, col, carry);
    else {
      const r = cls === 1 ? 4 : radius * (cls === 3 ? 0.75 : 0.62);
      explode(x, y + (cls === 3 ? 3 : 0), z, r, col, carry);
      // secondary detonations along the hull
      if (big) {
        for (let i = 0; i < Math.round(radius * aftershocks); i++) {
          const s = radius * 0.9;
          flashes.push({ delay: rand(0.1, radius > 16 ? 2.6 : 1.3), boom: [x + rand(-s, s), y + rand(-3, 6), z + rand(-s, s), rand(1.5, radius * 0.28), col] });
        }
        ring(x, y, z, radius, radius * 8, 0.9, [1.0, 0.75, 0.45], 0.5);
        if (radius > 12) fx.shake = Math.max(fx.shake, 1.1);
      }
    }
    scatter(x, y, z, cls, radius, carry, hull);
  }

  function breakUp(e, col, carry, hull, mark) {
    const small = e.cls === 0;
    if (hulks.length >= maxHulks || !renderer.meshes.has(e.model) || (small && Math.random() > 0.45)) return false;
    const spin = small ? 9 : e.cls === 1 ? 2.2 : e.cls === 2 ? 0.7 : 0.28;
    // a first hit tears it open
    explode(e.x, e.y, e.z, small ? 0.9 : Math.min(3, e.radius * 0.22), col, carry);
    hulks.push({
      model: e.model, x: e.x, y: e.y, z: e.z, cls: e.cls, radius: e.radius, scale: e.scale || 1, col, hull, mark,
      vx: carry[0] * (small ? 2.4 : 0.9) + rand(-2, 2), vy: small ? rand(-7, 3) : rand(-1.2, 0.4), vz: carry[1] * (small ? 2.4 : 0.9) + rand(-2, 2),
      yaw: e.heading, pitch: 0, roll: 0, wy: rand(-0.4, 0.4) * spin, wp: rand(-0.5, 0.5) * spin, wr: (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 1) * spin,
      age: 0, life: small ? rand(0.45, 1.0) : e.cls === 1 ? rand(0.8, 1.4) : e.cls === 2 ? rand(1.6, 2.2) : rand(2.8, 3.6), next: 0.15,
    });
    return true;
  }

  function updateHulks(dt) {
    let n = 0;
    for (const h of hulks) {
      h.age += dt;
      const carry = [h.vx * 0.5, h.vz * 0.5];
      if (h.age >= h.life) { blowUp(h.x, h.y, h.z, h.cls, h.radius, h.col, carry, h.hull, 0.3); continue; }
      hulks[n++] = h;
      const slow = Math.exp(-(h.cls === 0 ? 0.3 : 0.6) * dt);
      h.vx *= slow; h.vy *= slow; h.vz *= slow;
      h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
      h.yaw += h.wy * dt; h.pitch += h.wp * dt; h.roll += h.wr * dt;
      // engines out, hull glowing where it is torn
      const whole = renderer.meshes.get(h.model), mesh = renderer.meshes.get(fx.focus.r < 520 ? h.model : `${h.model}:far`) || whole;
      writeInstance(whole.hull && fx.focus.r < 520 ? whole.medium : mesh, h.x, h.y, h.z, h.yaw, h.pitch, h.roll, h.scale, h.hull, 0.58, [1.0, 0.4, 0.1], 0, 0, h.mark);
      if (whole.hull && fx.focus.r < 520) wreckGuns(whole, h);
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
      const along = () => {
        const a = rand(-0.9, 0.9) * h.radius, b = rand(-0.35, 0.35) * h.radius;
        return [h.x + c * a - s * b, h.y + rand(-0.15, 0.3) * h.radius, h.z + s * a + c * b];
      };
      if (Math.random() < dt * (h.cls === 0 ? 30 : 14 + h.radius) * amount) {
        const [x, y, z] = h.cls === 0 ? [h.x, h.y, h.z] : along();
        const size = Math.max(0.5, h.radius * 0.17);
        fx.particle({ x, y, z, vy: rand(0, 2), size, grow: size * 1.8, life: rand(0.35, 0.8), color: [1.0, 0.33, 0.05], k: 1.7, kind: 4 });
      }
      h.next -= dt;
      if (h.cls >= 2 && h.next <= 0) {
        h.next = rand(0.12, 0.34);
        const [x, y, z] = along();
        explode(x, y, z, rand(1.2, h.radius * 0.2), h.col, carry);
      }
      // power arcing across a dying warship
      if (h.cls >= 2 && Math.random() < dt * 14) {
        let from = along();
        for (let i = 0; i < 4; i++) {
          const j = h.radius * 0.22;
          const to = [from[0] + rand(-j, j), from[1] + rand(-j, j) * 0.6, from[2] + rand(-j, j)];
          fx.line(from[0], from[1], from[2], to[0], to[1], to[2], 0.22, [0.55, 0.75, 1.0], 3, 0.9);
          from = to;
        }
      }
    }
    hulks.length = n;
  }

  fx.handle = (events, sim, look) => {
    let jumpRings = 0;
    for (const e of events) {
      if (e.t === 'fire') {
        if (!seen(e.x, e.z)) continue;
        if (e.caliber !== undefined) {
          // the simulation keeps ships level: put the flash where the banked hull has its muzzle
          const s = sim.byId.get(e.ship);
          if (s) e.y += (s.ry ?? s.y) - s.y - ((e.z - s.z) * Math.cos(s.heading) - (e.x - s.x) * Math.sin(s.heading)) * Math.sin(s.bank || 0);
          blast(e, s ? s.def.radius : 10);
          continue;
        }
        const v = e.weapon.visual, kind = e.weapon.type;
        fx.particle({ x: e.x, y: e.y, z: e.z, size: v.width * (kind === 'bullet' ? 8 : 4.5), life: 0.07, color: kind === 'bullet' ? [1, 0.8, 0.45] : v.color, k: v.glow });
        if (kind === 'missile' || kind === 'bomb') fx.flash(e.x, e.y, e.z, v.light, v.color, 4, 0.25);
        // a tongue of flame or light out of the muzzle, when close enough to see
        else if (fx.focus.r < 520) fx.particle({ x: e.x, y: e.y, z: e.z, vx: Math.cos(e.angle) * 80, vz: Math.sin(e.angle) * 80, drag: 14, size: v.width * 1.7, life: 0.07, color: kind === 'bullet' ? [1, 0.7, 0.3] : v.color, k: 3, kind: 1 });
      } else if (e.t === 'beam') {
        if (!seen(e.x, e.z)) continue;
        const v = e.weapon.visual;
        fx.flash(e.x, e.y, e.z, v.light, v.color, 7, 0.6);
      } else if (e.t === 'hit') {
        if (!seen(e.x, e.z)) continue;
        const v = e.weapon.visual, kind = e.weapon.type;
        const shield = e.layer === 'shield';
        fx.particle({ x: e.x, y: e.y, z: e.z, size: v.impact * (kind === 'plasma' ? 2 : 1.4), life: kind === 'plasma' ? 0.26 : 0.16, color: v.color, k: 2.6 });
        if (kind === 'plasma') sparks(e.x, e.y, e.z, 4, v.color, 9, 0.45, 0.22, 3);
        else sparks(e.x, e.y, e.z, shield ? 2 : 6, shield ? v.color : [1.0, 0.7, 0.3], shield ? 12 : 22, 0.3, 0.1, 3.5);
        if (!shield && e.big && Math.random() < 0.35) fx.flash(e.x, e.y, e.z, v.light * 0.7, [1, 0.6, 0.3], 4, 0.2);
      } else if (e.t === 'splash') {
        if (!seen(e.x, e.z)) continue;
        const v = e.weapon.visual;
        if (e.weapon.type === 'plasma') {
          fx.particle({ x: e.x, y: e.y, z: e.z, size: e.weapon.splash * 0.7, grow: e.weapon.splash * 0.5, life: 0.35, color: v.color, k: 2.2 });
          sparks(e.x, e.y, e.z, 7, v.color, 18, 0.5, 0.2, 3);
          fx.flash(e.x, e.y, e.z, v.light * 1.5, v.color, 6, 0.35);
        } else {
          explode(e.x, e.y, e.z, Math.min(4, v.impact * 0.55), v.color, [0, 0]);
          if (e.weapon.splash > 6) ring(e.x, e.y, e.z, 1, e.weapon.splash * 1.3, 0.4, v.color, 0.6);
        }
      } else if (e.t === 'death') {
        const col = look(e.p).engine;
        if (!seen(e.x, e.z)) continue;
        const carry = [Math.cos(e.heading) * e.speed * 0.5, Math.sin(e.heading) * e.speed * 0.5];
        const station = FLEET_HULLS.stations.includes(e.model), model = station ? stationKey(e.model.slice(0, e.model.lastIndexOf('_')), G.setup.players[e.p]) : e.model;
        const hulled = renderer.meshes.get(model)?.hull, own = hulled && (station ? stationPaint(G.setup.players[e.p], look(e.p).hull) : FLEET_FINISH[sim.players[e.p]?.sub]), paint = own?.[1] || look(e.p).hull;
        if (!breakUp({ ...e, model }, col, carry, paint, own?.[0] || 0)) blowUp(e.x, e.y, e.z, e.cls, e.radius, col, carry, paint, 0.7);
      } else if (e.t === 'placed' || e.t === 'ready') {
        ring(e.x, -2, e.z, 2, (e.radius || 8) * 3, 0.7, [0.3, 1.0, 0.6], 0.8);
      } else if (e.t === 'captured') {
        ring(e.x, e.y, e.z, 12, 1, 0.5, look(e.p).mark, 2);
        sparks(e.x, e.y, e.z, 14, look(e.p).mark, 16, 0.6, 0.18, 4);
      } else if (e.t === 'intercept') {
        if (!seen(e.x, e.z)) continue;
        const c = e.weapon.visual.color;
        fx.particle({ x: e.tx, y: e.ty, z: e.tz, size: 2, grow: 3, life: 0.25, color: c, k: 3 });
        for (let i = 1; i < 6; i++) {
          const u = i / 6;
          fx.particle({ x: e.x + (e.tx - e.x) * u, y: e.y + (e.ty - e.y) * u, z: e.z + (e.tz - e.z) * u, size: 0.35, life: 0.12, color: c, k: 3 });
        }
        sparks(e.tx, e.ty, e.tz, 5, [1, 0.7, 0.3], 14, 0.3, 0.1, 3);
      } else if (e.t === 'wall') {
        fx.particle({ x: e.x, y: e.y, z: e.z, size: 2.5, life: 0.2, color: [0.3, 0.8, 1.0], k: 2.5 });
        ring(e.x, e.y, e.z, 0.5, 5, 0.25, [0.3, 0.8, 1.0], 0.8);
      } else if (e.t === 'emp') {
        ring(e.x, 0, e.z, 4, e.radius * 1.1, 0.6, [0.8, 0.5, 1.0], 1.4);
        fx.flash(e.x, 6, e.z, 60, [0.6, 0.3, 1.0], 10, 0.5);
      } else if (e.t === 'ram') {
        if (!seen(e.x, e.z)) continue;
        sparks(e.x, e.y, e.z, 16, [1.0, 0.7, 0.3], 30, 0.5, 0.18, 4);
        fx.flash(e.x, e.y, e.z, 30, [1.0, 0.6, 0.3], 7, 0.25);
      } else if (e.t === 'ability') {
        const col = look(e.p).mark;
        ring(e.x, 0, e.z, 3, e.radius * 1.15, 0.8, col, 1.8);
        ring(e.x, 0, e.z, e.radius, 2, 0.5, col, 1.1);
        fx.flash(e.x, 10, e.z, e.radius * 2, col, 9, 0.7);
        const tint = { bloom: [0.3, 1.0, 0.45], frenzy: [1.0, 0.25, 0.1], silence: [0.6, 0.35, 1.0], weaken: [0.8, 0.2, 1.0], vanish: [0.3, 0.8, 1.0] }[e.effect] || col;
        for (let i = 0; i < 60 * amount; i++) {
          const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * e.radius;
          fx.particle({ x: e.x + Math.cos(a) * d, y: rand(-4, 8), z: e.z + Math.sin(a) * d, vy: rand(2, 9), size: rand(0.5, 1.4), life: rand(0.6, 1.6), color: tint, k: 2.5 });
        }
      } else if (e.t === 'burst') {
        if (!seen(e.x, e.z)) continue;
        explode(e.x, e.y, e.z, 2.6, [1.0, 0.2, 0.3], [0, 0]);
        ring(e.x, e.y, e.z, 1, e.radius * 1.4, 0.4, [1.0, 0.3, 0.4], 0.7);
      } else if (e.t === 'lift' && seen(e.x,e.z)) {
        fx.particle({x:e.x,y:0,z:e.z,vx:(e.tx-e.x)*2,vy:e.ty*2,vz:(e.tz-e.z)*2,size:.65,life:.5,color:[.2,.95,1],k:3});
      } else if (e.t === 'gate') {
        // the ship leaves as a streak of light toward its exit
        const dx = e.tx - e.x, dz = e.tz - e.z, d = Math.hypot(dx, dz) || 1, c = look(e.p).engine;
        if (seen(e.x, e.z)) { ring(e.x, 0, e.z, e.radius * 0.5, 26, 0.5, c, 1.2); fx.flash(e.x, 0, e.z, 30, c, 5, 0.22); }
        for (let i = 0; i < 9; i++) fx.particle({ x: e.x + dx / d * i * 4, y: 0, z: e.z + dz / d * i * 4, vx: dx / d * (160 + i * 40), vz: dz / d * (160 + i * 40), size: 0.7 + e.radius * 0.06, life: 0.45, color: c, k: 4, kind: 1 });
      } else if (e.t === 'warpIn') {
        if (jumpRings >= 48 || !seen(e.x,e.z)) continue;
        jumpRings++;
        if (sim.players[e.p]?.faction==='human') {
          fx.flash(e.x,0,e.z,e.radius*4,[.45,.8,1],6,.26);
          ring(e.x,0,e.z,1,e.radius*3,.55,[.62,.86,1],1);
        }
        ring(e.x, 0, e.z, e.radius * 0.8, e.radius * 2.4, 0.48, [0.34,0.21,0.68], 0.6);
        fx.shake = Math.max(fx.shake, Math.min(0.42,e.radius*0.025));
      } else if (e.t === 'strike') {
        for (let i = 0; i < 16; i++) {
          const a = rand(0, Math.PI * 2), d = rand(0, 30);
          flashes.push({ delay: rand(0, 0.9), boom: [e.x + Math.cos(a) * d, rand(-3, 6), e.z + Math.sin(a) * d, rand(3, 7), [1.0, 0.8, 0.5]] });
        }
        ring(e.x, 0, e.z, 5, 55, 0.8, [1.0, 0.8, 0.5], 0.6);
        fx.flash(e.x, 20, e.z, 170, [1.0, 0.85, 0.6], 18, 1.1);
        fx.shake = Math.max(fx.shake, 1.6);
      }
    }
  };

  // advance and emit everything that lives in the effects system
  fx.update = (dt, lights) => {
    fx.shake = Math.max(0, fx.shake - dt * 2.2);
    let n = 0;
    for (const p of particles) {
      p.age += dt;
      if (p.age >= p.life) continue;
      particles[n++] = p;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp; p.vy *= damp; p.vz *= damp;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = p.age / p.life, fade = 1 - t;
      const size = p.size + p.grow * (1 - fade * fade);
      if (p.kind === 1) {
        const tail = 0.05;
        fx.line(p.x, p.y, p.z, p.x - p.vx * tail, p.y - p.vy * tail, p.z - p.vz * tail, p.size, p.color, p.k, fade);
      } else if (p.kind === 4) {
        // cools from bright orange to a dull red as it spreads
        const cool = fade * fade;
        fx.sprite(p.x, p.y, p.z, size, 0, 0, 0, 4, p.color[0] * p.k * (0.25 + cool), p.color[1] * p.k * cool, p.color[2] * p.k * cool, fade);
      } else fx.glow(p.x, p.y, p.z, size, p.color, p.k, fade);
    }
    particles.length = n;

    n = 0;
    for (const r of rings) {
      r.age += dt;
      if (r.age >= r.life) continue;
      rings[n++] = r;
      const t = r.age / r.life;
      fx.sprite(r.x, r.y, r.z, r.from + (r.to - r.from) * (1 - (1 - t) ** 3), 0, 0, 0, 3, r.color[0] * r.k, r.color[1] * r.k, r.color[2] * r.k, (1 - t) * (1 - t));
    }
    rings.length = n;

    n = 0;
    for (const m of tongues) {
      m.age += dt;
      if (m.age >= m.life) continue;
      tongues[n++] = m;
      const t = m.age / m.life, k = (1 - t) * (1 - t), l = m.size * (0.55 + 0.45 * Math.sqrt(t)), w = m.wide * (0.6 + 0.8 * t);
      const { x, y, z, c, s, color } = m;
      fx.line(x, y, z, x + c * l, y, z + s * l, w * 1.5, color, 2.4, k);
      fx.line(x, y, z, x + c * l * 0.55, y, z + s * l * 0.55, w * 0.75, [1, 0.95, 0.86], 5, k);
      fx.glow(x + c * w * 0.4, y, z + s * w * 0.4, w * 3.4, color, 2.2, k);
      if (m.jets) for (const d of [-1, 1]) {
        const jx = c * 0.35 - s * d, jz = s * 0.35 + c * d;
        fx.line(x, y, z, x + jx * l * 0.34, y, z + jz * l * 0.34, w * 0.8, color, 2, k * 0.8);
      }
    }
    tongues.length = n;

    updateHulks(dt);

    const rock = renderer.meshes.get('debris');
    n = 0;
    for (const d of debris) {
      d.age += dt;
      if (d.age >= d.life) continue;
      debris[n++] = d;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      const slow = Math.exp(-0.5 * dt);
      d.vx *= slow; d.vz *= slow; d.vy *= slow;
      d.rx += d.sx * dt; d.ry += d.sy * dt;
      const fade = Math.min(1, (d.life - d.age) / 0.8), hot = Math.max(0, 1 - d.age / 1.4);
      writeInstance(rock, d.x, d.y, d.z, d.rx, 0, d.ry, d.size * fade, d.hull, 0.8, [1.0, 0.3, 0.05], hot * 4);
      if (hot > 0 && Math.random() < dt * 12 * amount) fx.particle({ x: d.x, y: d.y, z: d.z, size: d.size * 1.3, life: 0.45, color: [1.0, 0.35, 0.06], k: 1.4 * hot });
    }
    debris.length = n;

    n = 0;
    let booms = 3;
    for (const f of flashes) {
      if (f.boom) {
        f.delay -= dt;
        if (f.delay > 0 || booms <= 0) { flashes[n++] = f; continue; }
        booms--;
        explode(f.boom[0], f.boom[1], f.boom[2], f.boom[3], f.boom[4], [0, 0]);
        continue;
      }
      f.age += dt;
      if (f.age >= f.life) continue;
      flashes[n++] = f;
    }
    flashes.length = n;
    // newest flashes win the limited light slots
    const slots = [8, 16, 32][Q.level];
    let nl = 0;
    for (let i = flashes.length - 1; i >= 0 && nl < slots; i--) {
      const f = flashes[i];
      if (f.boom) continue;
      const k = f.power * (1 - f.age / f.life), o = LIGHT_BASE + nl++ * 8;
      lights[o] = f.x; lights[o + 1] = f.y + 1.5; lights[o + 2] = f.z; lights[o + 3] = f.radius;
      lights[o + 4] = f.color[0] * k; lights[o + 5] = f.color[1] * k; lights[o + 6] = f.color[2] * k; lights[o + 7] = 0;
    }
    for (; nl < MAX_LIGHTS; nl++) lights[LIGHT_BASE + nl * 8 + 3] = 0;
  };

  fx.clear = () => { particles.length = rings.length = debris.length = flashes.length = tongues.length = hulks.length = 0; fx.shake = 0; };
  return fx;
}

// model matrix = translate * rotY(-yaw) * rotZ(pitch) * rotX(roll) * scale
function writeInstance(mesh, x, y, z, yaw, pitch, roll, scale, hull, damage, accent, power, jump = 0, livery = 0, serial = 0) {
  if (!mesh) return;
  if ((mesh.count + 1) * INST_FLOATS > mesh.data.length) {
    if (mesh.count >= MAX_INSTANCES) return;
    const bigger = new Float32Array(mesh.data.length * 2);
    bigger.set(mesh.data);
    mesh.data = bigger;
  }
  if (jump > 0) mesh.jumping = true;
  const d = mesh.data, o = mesh.count++ * INST_FLOATS;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = pitch ? Math.cos(pitch) : 1, sp = pitch ? Math.sin(pitch) : 0, cr = roll ? Math.cos(roll) : 1, sr = roll ? Math.sin(roll) : 0;
  d[o] = cy * cp * scale; d[o + 1] = sp * scale; d[o + 2] = sy * cp * scale; d[o + 3] = jump;
  d[o + 4] = (-cy * sp * cr - sy * sr) * scale; d[o + 5] = cp * cr * scale; d[o + 6] = (-sy * sp * cr + cy * sr) * scale; d[o + 7] = livery;
  d[o + 8] = (cy * sp * sr - sy * cr) * scale; d[o + 9] = -cp * sr * scale; d[o + 10] = (sy * sp * sr + cy * cr) * scale; d[o + 11] = serial;
  d[o + 12] = x; d[o + 13] = y; d[o + 14] = z; d[o + 15] = 1;
  d[o + 16] = hull[0]; d[o + 17] = hull[1]; d[o + 18] = hull[2]; d[o + 19] = damage;
  d[o + 20] = accent[0]; d[o + 21] = accent[1]; d[o + 22] = accent[2]; d[o + 23] = power;
}
