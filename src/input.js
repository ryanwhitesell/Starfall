// ============================================================================
// Mouse, keyboard and touch.
// ============================================================================
const mouse = { x: 0, y: 0, box: null, rotating: null, pan: null, inside: false };

// which button does what: 'classic', 'swapped' (left orders, right selects) or 'smart' (one button does both)
const MOUSE_SCHEMES = [
  ['classic', 'Classic', 'Left click selects, left drag draws a box, right click gives orders.'],
  ['swapped', 'Left click orders', 'Left click gives orders; right click selects, and right drag draws a box.'],
  ['smart', 'One button', 'Left click selects your ships, or orders them when it lands on the ground or an enemy. Right click orders as well. Esc lets go.'],
];
const mouseSettings = () => ({ scheme: 'classic', edge: false, ...store.get('mouse', {}) });
const keys = new Set();
const touches = new Map();
let pinch = null, lastTap = { time: 0, x: 0, y: 0 }, lastGroup = { n: 0, time: 0 };

function centreOnSelection() {
  const list = [...G.selected].map((id) => G.sim.byId.get(id)).filter(Boolean);
  if (!list.length) return;
  cam.x = list.reduce((a, s) => a + s.x, 0) / list.length;
  cam.z = list.reduce((a, s) => a + s.z, 0) / list.length;
}

function shipAt(sx, sy, filter) {
  let best = null, bestD = Infinity;
  for (const s of G.sim.ships) {
    if (s.px_ === HIDDEN || (filter && !filter(s))) continue;
    const p = project(s.rx ?? s.x, s.ry ?? s.y, s.rz ?? s.z);
    if (!p) continue;
    const r = Math.max(G.touch ? 24 : 13, s.def.radius * p.scale * 1.1);
    const d = Math.hypot(p.x - sx, p.y - sy) / r;
    if (d < 1 && d < bestD) { bestD = d; best = s; }
  }
  return best;
}
const mine = (s) => s.p === G.me;
const hostile = (s) => G.sim.players[s.p].side !== G.sim.players[G.me].side;

function select(ids, add) {
  // fighters are commanded as squadrons
  const sim = G.sim, next = add ? new Set(G.selected) : new Set();
  for (const id of ids) {
    const s = sim.byId.get(id);
    if (s) for (const m of sim.squads.get(s.squad).members) next.add(m);
  }
  G.selected = next;
  G.inspect = 0;
  hud.timer = 0;
}
const selectArmy = () => select(G.sim.ships.filter((s) => mine(s) && !s.def.structure).map((s) => s.id));
function selectSameType(s) {
  select(G.sim.ships.filter((o) => mine(o) && o.type === s.type && o.px_ !== HIDDEN).map((o) => o.id));
}
function selectBox(a, b, add) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const boxed = G.sim.ships.filter((s) => {
    if (!mine(s)) return false;
    const p = project(s.x, s.y, s.z);
    return p && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  });
  // ships take priority over buildings in a drag box
  const mobile = boxed.filter((s) => !s.def.structure);
  select((mobile.length ? mobile : boxed).map((s) => s.id), add);
}

// light up the edge of the map where something was sent past it
function showEdge(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) <= G.sim.size) return false;
  G.edge = { x, z, until: performance.now() + 1800 };
  return true;
}
function order(kind, x, z, target) {
  if (!G.selected.size) return;
  if (!target && showEdge(x, z)) toast('Edge of the battle area. Ships will stop there.', 2);
  issue({ kind, ids: [...G.selected], x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, target });
  if (kind === 'stop') return;
  const t = target && G.sim.byId.get(target), lim = G.sim.size;
  G.markers.push({ x: t ? t.x : clamp(x, -lim, lim), z: t ? t.z : clamp(z, -lim, lim), target, age: 0, color: kind === 'move' ? [0.3, 1.0, 0.55] : [1.0, 0.45, 0.25] });
}
function orderAt(sx, sy, attackMove) {
  const enemy = shipAt(sx, sy, hostile);
  if (enemy) return order('attack', enemy.x, enemy.z, enemy.id);
  const g = groundAt(sx, sy);
  if (!g) return;
  const flying = [...G.selected].some((id) => G.sim.byId.get(id)?.def.structure === undefined || !G.sim.byId.get(id).def.structure);
  const ring = flying && !attackMove && G.sim.ships.find((s) => s.alive && s.def.kind === 'gate' && s.progress >= 1 && !hostile(s) && Math.hypot(s.x - g.x, s.z - g.z) < s.def.radius);
  if (ring) { order('move', ring.x, ring.z, ring.id); return toast(G.sim.gateExit(ring).ok ? 'Into the acceleration ring' : 'The ring cannot open there: too close to an enemy base', 2); }
  // with only buildings selected, this sets the rally point
  if ([...G.selected].every((id) => G.sim.byId.get(id)?.def.structure)) {
    if (G.selected.size) { issue({ kind: 'rally', ids: [...G.selected], x: g.x, z: g.z }); toast(selectedOwn((s) => s.def.kind === 'gate') ? 'Ring exit set' : 'Rally point set', 1.5); }
  } else order(attackMove ? 'attackMove' : 'move', g.x, g.z);
}

function zoom(factor) { cam.wantDist = clamp(cam.wantDist * factor, G.preview ? 8 : 28, G.sim ? G.sim.size * 1.7 : 600); }
// slide the view so the point under the finger stays under it
function dragPan(from, to) {
  const a = groundAt(from.x, from.y), b = groundAt(to.x, to.y);
  if (a && b) { cam.x += clamp(a.x - b.x, -80, 80); cam.z += clamp(a.z - b.z, -80, 80); }
}

// a tap on a touch screen means whatever makes most sense there
function tap(x, y) {
  if (G.pinging) { const g = groundAt(x, y); return g && pingAt(g.x, g.z); }
  if (G.aiming) return strikeAt(x, y);
  if (G.warping) { const g = groundAt(x, y); return g && warpAt(g.x, g.z); }
  if (G.casting) return castAt(x, y);
  if (G.placing) return placeAt(x, y);
  if (G.attackArmed) { G.attackArmed = false; return orderAt(x, y, true); }
  const own = shipAt(x, y, mine);
  const now = performance.now();
  const double = now - lastTap.time < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30;
  lastTap = { time: now, x, y };
  if (own) return double ? selectSameType(own) : select([own.id]);
  if (G.selected.size) return orderAt(x, y, false);
  const foe = shipAt(x, y, hostile);
  G.inspect = foe ? foe.id : 0;
}

function bindInput(overlay, mini) {
  overlay.addEventListener('contextmenu', (e) => e.preventDefault());
  // Dismiss research before a background click can select a ship or issue an order.
  addEventListener('pointerdown', e => {
    if (!G.started || $('research').hidden || e.target.closest('#research, [data-act="open"]')) return;
    $('research').hidden = true;
    if (e.target === overlay || e.target === mini) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
  overlay.addEventListener('pointerdown', (e) => {
    if (!G.started) return;
    try { overlay.setPointerCapture(e.pointerId); } catch { /* synthetic events have no capture */ }
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (e.pointerType === 'touch') {
      G.touch = true;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        mouse.box = null;
      } else if (G.boxMode) mouse.box = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button === 1) { e.preventDefault(); mouse.rotating = { x: e.clientX, y: e.clientY }; return; }
    if (G.pinging) { if (e.button === 0) { const g = groundAt(e.clientX, e.clientY); if (g) pingAt(g.x, g.z); } else G.pinging = false; return; }
    if (G.aiming) { if (e.button === 0) strikeAt(e.clientX, e.clientY); else G.aiming = false; return; }
    if (G.warping) { if (e.button === 0) { const g = groundAt(e.clientX, e.clientY); if (g) warpAt(g.x, g.z, e.shiftKey); } else G.warping = null; return; }
    if (G.casting) { if (e.button === 0) castAt(e.clientX, e.clientY); else G.casting = false; return; }
    if (G.placing) { if (e.button === 0) placeAt(e.clientX, e.clientY, e.shiftKey); else G.placing = null; return; }
    const swapped = mouseSettings().scheme === 'swapped';
    const selecting = swapped ? 2 : 0;
    if (e.button === 0 && G.attackArmed) { G.attackArmed = false; orderAt(e.clientX, e.clientY, true); return; }
    if (e.button === selecting) mouse.box = { x: e.clientX, y: e.clientY, button: selecting };
    else if (e.button === 0 || e.button === 2) { G.attackArmed = false; orderAt(e.clientX, e.clientY, false); }
  });

  overlay.addEventListener('pointerleave', () => { mouse.inside = false; });
  overlay.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.inside = e.pointerType !== 'touch';
    if (e.pointerType === 'touch') {
      const t = touches.get(e.pointerId);
      if (!t) return;
      const prev = { x: t.x, y: t.y };
      t.x = e.clientX; t.y = e.clientY;
      if (Math.hypot(t.x - t.sx, t.y - t.sy) > 12) t.moved = true;
      if (touches.size === 2 && pinch) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), angle = Math.atan2(b.y - a.y, b.x - a.x);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (d > 20) zoom(pinch.d / d);
        cam.yaw -= wrapAngle(angle - pinch.angle);
        dragPan(pinch, mid);
        pinch = { d, angle, ...mid };
        a.moved = b.moved = true;
      } else if (touches.size === 1 && t.moved && !mouse.box) dragPan(prev, t);
      return;
    }
    if (mouse.rotating) {
      cam.yaw += (e.clientX - mouse.rotating.x) * 0.005;
      cam.pitch = clamp(cam.pitch + (e.clientY - mouse.rotating.y) * 0.004, 0.3, 1.45);
      mouse.rotating = { x: e.clientX, y: e.clientY };
    }
  });

  const release = (e) => {
    if (e.pointerType === 'touch') {
      const t = touches.get(e.pointerId);
      touches.delete(e.pointerId);
      if (touches.size < 2) pinch = null;
      if (!t) return;
      if (mouse.box) {
        const box = mouse.box;
        mouse.box = null;
        if (t.moved) { selectBox(box, { x: t.x, y: t.y }); setBoxMode(false); return; }
      }
      if (!t.moved && !touches.size && e.type === 'pointerup') tap(t.x, t.y);
      return;
    }
    if (e.button === 1) mouse.rotating = null;
    if (!mouse.box || e.button !== mouse.box.button) return;
    const a = mouse.box;
    mouse.box = null;
    if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 6) {
      const s = shipAt(e.clientX, e.clientY, mine);
      if (s) select([s.id], e.shiftKey);
      else if (mouseSettings().scheme === 'smart' && G.selected.size && !e.shiftKey) orderAt(e.clientX, e.clientY, false);
      else {
        // clicking an enemy looks at it (its health shows) and keeps what you have selected
        const foe = shipAt(e.clientX, e.clientY, hostile);
        G.inspect = foe ? foe.id : 0;
        if (!foe && !e.shiftKey) G.selected = new Set();
      }
      hud.timer = 0;
      return;
    }
    selectBox(a, { x: e.clientX, y: e.clientY }, e.shiftKey);
  };
  overlay.addEventListener('pointerup', release);
  overlay.addEventListener('pointercancel', release);
  overlay.addEventListener('dblclick', (e) => {
    const s = shipAt(e.clientX, e.clientY, mine);
    if (s && G.started) selectSameType(s);
  });
  overlay.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  addEventListener('blur', () => { keys.clear(); mouse.box = mouse.rotating = null; touches.clear(); pinch = null; });

  addEventListener('keydown', (e) => {
    if (G.preview && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // A slider keeps the focus after it is dragged, so letters still move the camera there.
      // Arrow keys belong to whichever control has the focus.
      if (e.target.matches?.('textarea, select, input:not([type=range]):not([type=checkbox])')) return;
      if (/^Key[WASDQE]$/.test(e.code) || (e.code.startsWith('Arrow') && e.target === document.body)) {
        keys.add(e.code);
        editorCam.spin = false;
      }
      return;
    }
    if (!G.started || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches?.('input, textarea, select')) return;
    keys.add(e.code);
    if (e.repeat) return;
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) {
      const n = digit[1];
      if (e.shiftKey) G.groups[n] = [...G.selected];
      else if (G.groups[n]) {
        select(G.groups[n].filter((id) => G.sim.byId.has(id)));
        // pressed twice quickly: go there
        if (lastGroup.n === n && performance.now() - lastGroup.time < 400) centreOnSelection();
        lastGroup = { n, time: performance.now() };
      }
      return;
    }
    if (e.code === 'Enter' && G.net) { e.preventDefault(); $('chatInput').focus(); }
    else if (e.code === 'Space') { e.preventDefault(); if (!G.net) G.paused = !G.paused; }
    else if (baseKey(e.code)) e.preventDefault();
    else if (e.code === 'KeyF' && G.selected.size) { G.attackArmed = true; G.pinging = false; }
    else if (e.code === 'Minus') armPing();
    else if (e.code === 'Backquote' && G.selected.size) order('stop');
    else if (e.code === 'Escape') { if (!closePanels()) { if (G.inspect) G.inspect = 0; else if (G.selected.size || G.attackArmed) { G.attackArmed = false; G.selected = new Set(); } else togglePause(); } }
    else if (e.code === 'KeyZ') selectArmy();
    else if (e.code === 'Home') { e.preventDefault(); centreOnSelection(); }
    else if (e.code === 'Tab') { e.preventDefault(); if (hud.alertAt) { cam.x = hud.alertAt.x; cam.z = hud.alertAt.z; } }
    else if (e.code === 'Quote') toggleRepair();
    else if (e.code === 'KeyT' && !G.net) G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 4 : G.speed === 4 ? 0.5 : 1;
    else if (e.code === 'Slash') $('help').hidden = !$('help').hidden;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));

  const miniPoint = (e) => {
    const b = mini.getBoundingClientRect(), size = G.sim.size;
    // the minimap is turned so that your base is at the bottom
    const a = G.sim.facing(G.me), c = Math.cos(a), s = Math.sin(a);
    const right = (((e.clientX - b.left) / b.width) * 2 - 1) * size, up = (1 - ((e.clientY - b.top) / b.height) * 2) * size;
    return { x: up * c - right * s, z: up * s + right * c };
  };
  let dragging = false;
  mini.addEventListener('pointerdown', (e) => {
    const p = miniPoint(e);
    if (G.pinging) { if (e.button === 0) pingAt(p.x, p.z); else G.pinging = false; return; }
    if (G.warping) { if (e.button === 0) warpAt(p.x, p.z, e.shiftKey); else G.warping = null; return; }
    if (e.button === 2 || (e.pointerType === 'touch' && G.attackArmed)) { order(G.attackArmed ? 'attackMove' : 'move', p.x, p.z); G.attackArmed = false; return; }
    dragging = true;
    try { mini.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    cam.x = p.x; cam.z = p.z;
  });
  mini.addEventListener('pointermove', (e) => { if (dragging) { const p = miniPoint(e); cam.x = p.x; cam.z = p.z; } });
  mini.addEventListener('pointerup', () => (dragging = false));
  mini.addEventListener('contextmenu', (e) => e.preventDefault());
}

function panKeys(dt) {
  if (!G.sim) return;
  let mx = 0, mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyQ')) cam.yaw -= dt * 1.4;
  if (keys.has('KeyE')) cam.yaw += dt * 1.4;
  // at the edge of the screen the view slides that way, if that is how the player likes it
  if (!G.preview && mouse.inside && !G.touch && mouseSettings().edge) {
    if (mouse.x < 6) mx -= 1; else if (mouse.x > innerWidth - 6) mx += 1;
    if (mouse.y < 4) mz += 1; else if (mouse.y > innerHeight - 6) mz -= 1;
  }
  const pan = cam.dist * 0.9 * dt, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
  cam.x += (c * mz - s * mx) * pan;
  cam.z += (s * mz + c * mx) * pan;
  // the ship being built must stay findable
  if (G.preview && framed?.size && (mx || mz)) { const far = framed.size * (framed.fire ? 0.8 : 0.4); cam.x = clamp(cam.x, -far, far); cam.z = clamp(cam.z, -far, far); }
}

function setBoxMode(on) {
  G.boxMode = on;
  $('boxButton').classList.toggle('active', on);
}
// the on-screen buttons, mainly for touch
function actionButton(act) {
  if (act === 'army') selectArmy();
  else if (act === 'box') setBoxMode(!G.boxMode);
  else if (act === 'attack') { G.attackArmed = !G.attackArmed && G.selected.size > 0; G.pinging = false; }
  else if (act === 'ping') armPing();
  else if (act === 'stop') order('stop');
  else if (act === 'none') { G.selected = new Set(); G.attackArmed = false; closePanels(); }
  else if (act === 'in') zoom(0.75);
  else if (act === 'out') zoom(1.33);
  else if (act === 'menu') togglePause();
  hud.timer = 0;
}
