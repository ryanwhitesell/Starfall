// ============================================================================
// Sub-faction commander abilities. Part of the simulation: no DOM, no rendering.
// ============================================================================
const RAISED_LIMIT = 8;    // most wrecks one Jury-Rig brings back

// `kit` is what the simulation lends us: near, addSquad
function castPower(sim, kit, p, x, z) {
  const pl = sim.players[p];
  const power = subOf(sim.data, pl.faction, pl.sub).ability;
  if (sim.time < pl.abilityReady || pl.flux < power.flux) return;
  const r = power.radius;
  const inside = [];
  kit.near(x, z, r + 24, (o) => { if (o.alive && dlen(o.x - x, o.z - z) <= r + o.def.radius) inside.push(o); });
  const friends = inside.filter((o) => o.side === pl.side);
  const foes = inside.filter((o) => o.side !== pl.side);
  const field = (kind, time) => sim.fields.push({ kind, p, side: pl.side, x, z, radius: r, time });

  switch (power.effect) {
    case 'orbital':
      sim.strikes.push({p,side:pl.side,x,z,time:STRIKE.delay});
      sim.events.push({t:'strikeWarn',x,z,p});
      break;
    case 'repairfield': field('repair',15); break;
    case 'dome': field('dome', 10); break;
    case 'mark': field('mark', 10); break;
    case 'bloom':
      for (const s of friends) {
        if (s.progress < 1) continue;
        s.hull = Math.min(s.def.hull, s.hull + s.def.hull * 0.35);
        s.armor = Math.min(s.def.armor, s.armor + s.def.armor * 0.35);
      }
      break;
    case 'weaken': {
      const delayed = new Set();
      for (const s of foes) { s.weak = 8; delayed.add(s.p); }
      for (const q of delayed) sim.players[q].abilityReady = Math.max(sim.players[q].abilityReady, sim.time) + 25;
      break;
    }
    case 'plague': if (sim.zones.length < 60) sim.zones.push({ p, side: pl.side, x, z, radius: r, dps: 26, time: 10, damageType: 'plasma' }); break;
    case 'silence': for (const s of foes) s.stun = Math.max(s.stun, 5); break;
    case 'frenzy': for (const s of friends) s.frenzy = 8; break;
    case 'vanish': for (const s of friends) if (!s.def.structure) { s.cloakTime = 14; s.fired = -99; } break;
    case 'juryrig': {
      let raised = 0;
      for (const w of sim.wrecks) {
        if (raised >= RAISED_LIMIT || !w.type || dlen(w.x - x, w.z - z) > r) continue;
        const squad = kit.addSquad(p, w.type, w.x, w.z, sim.facing(p), 1, true);
        const ship = sim.byId.get(squad.members[0]);
        ship.life = 30; ship.hull = ship.def.hull * 0.6; ship.shield = 0;
        w.type = null; w.alloy = 0;
        raised++;
      }
      if (!raised) return;   // nothing to raise: keep the Flux
      break;
    }
  }
  pl.flux -= power.flux;
  pl.abilityReady = sim.time + power.cooldown;
  sim.events.push({ t: 'ability', effect: power.effect, x, z, radius: r, p });
}

// does this enemy dome stop something travelling from (ax, az) to (bx, bz)?
function domeBlocks(sim, side, ax, az, bx, bz) {
  for (const f of sim.fields) {
    if (f.kind !== 'dome' || f.side === side) continue;
    if (dlen(bx - f.x, bz - f.z) < f.radius && dlen(ax - f.x, az - f.z) >= f.radius) return true;
  }
  return false;
}
