// ============================================================================
// Sub-faction commander abilities. Part of the simulation: no DOM, no rendering.
// ============================================================================

// `kit` is what the simulation lends us: near, addSquad
function castPower(sim, kit, p, x, z) {
  const pl = sim.players[p];
  const power = subOf(sim.data, pl.faction, pl.sub).ability;
  if (sim.time < pl.abilityReady || pl.flux < power.flux) return;
  const r = power.radius;
  const inside = [];
  kit.near(x, z, r + 24, (o) => { if (o.alive && dlen(o.x - x, o.z - z) <= r + o.def.radius) inside.push(o); });
  const friends = inside.filter((o) => o.side === pl.side);
  const field = (kind, time) => sim.fields.push({ kind, p, side: pl.side, x, z, radius: r, time });

  switch (power.effect) {
    case 'orbital':
      sim.strikes.push({p,side:pl.side,x,z,time:STRIKE.delay});
      sim.events.push({t:'strikeWarn',x,z,p});
      break;
    case 'repairfield': field('repair',15); break;
    case 'dome': field('dome', 10); break;
    case 'frenzy': for (const s of friends) s.frenzy = 8; break;
    case 'vanish': for (const s of friends) if (!s.def.structure) { s.cloakTime = 14; s.fired = -99; } break;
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
