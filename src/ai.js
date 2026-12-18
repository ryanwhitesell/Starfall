// ============================================================================
// Computer opponent. Plays by the same rules as a human, through commands.
// ============================================================================
const DIFFICULTY = {
  easy: { think: 3.0, income: 0.75, firstAttack: 330, waveStart: 0.3, army: 0.55, towers: 2, research: 1, builders: 2, grow: 0.75 },
  normal: { think: 1.6, income: 1.0, firstAttack: 240, waveStart: 0.35, army: 0.85, towers: 3, research: 2, builders: 3, grow: 1.0 },
  hard: { think: 0.9, income: 1.35, firstAttack: 170, waveStart: 0.35, army: 1.0, towers: 5, research: 3, builders: 4, grow: 1.3 },
};

// what to own, in the order to get there; repeats mean "another one"
const BUILD_ORDER = [
  'extractor', 'extractor', 'market', 'shipyard', 'siphon', 'market', 'lab', 'pdturret', 'reactor', 'market', 'drydock', 'pdturret',
  'forge', 'bastion', 'bay', 'market', 'salvage', 'battery', 'shipyard', 'market', 'pylon', 'pdturret', 'disruptor', 'bastion',
  'lab', 'drydock', 'pylon', 'extractor', 'siphon', 'reactor', 'market', 'shipyard', 'battery', 'bastion', 'lab', 'forge',
  'bay', 'reactor', 'pdturret', 'pylon', 'market', 'drydock', 'disruptor', 'battery', 'bastion', 'pdturret', 'reactor', 'shipyard',
  'lab', 'market', 'pylon', 'forge', 'bay', 'salvage', 'drydock', 'bastion', 'battery', 'pdturret', 'disruptor', 'reactor',
  'market', 'pylon', 'bastion', 'battery', 'shipyard', 'drydock', 'lab', 'reactor', 'pdturret', 'bastion', 'battery', 'pylon',
  'disruptor', 'forge', 'bay', 'reactor', 'bastion', 'battery', 'pdturret', 'reactor', 'market', 'shipyard', 'battery', 'bastion',
  'lab', 'pylon', 'drydock', 'pdturret', 'forge', 'bay', 'disruptor', 'reactor', 'bastion', 'battery', 'pdturret', 'pylon',
  'shipyard', 'lab', 'salvage', 'bastion', 'battery', 'reactor', 'pdturret', 'disruptor', 'pylon', 'drydock', 'bastion', 'battery',
  'forge', 'bay', 'reactor', 'reactor', 'market', 'shipyard', 'battery', 'bastion', 'lab', 'pylon', 'drydock', 'pdturret',
  'forge', 'bay', 'disruptor', 'reactor', 'bastion', 'battery', 'pdturret', 'pylon', 'shipyard', 'lab', 'salvage', 'bastion',
  'battery', 'reactor', 'pdturret', 'disruptor', 'pylon', 'drydock', 'bastion', 'battery', 'forge', 'bay', 'reactor',
];
const DEFENCE = ['pdturret', 'bastion', 'battery', 'pylon', 'disruptor'];
// share of the army by role
const MIX = { interceptor: 0.36, bomber: 0.14, gunship: 0.22, frigate: 0.2, capital: 0.05, special: 0.03 };

function createCommander(sim, p, level) {
  const skill = DIFFICULTY[level] || DIFFICULTY.normal;
  const me = sim.players[p], faction = sim.data.factions[me.faction];
  const home = sim.setup.map.starts[p];
  const toCentre = sim.facing(p);
  const fx = dcos(toCentre), fz = dsin(toCentre);
  me.income = skill.income;
  const research = ['shipyard', 'drydock', faction.units[0], 'forge', 'extractor', faction.units[3], faction.units[2], 'pdturret', 'bay', 'lab',
    faction.units[1], 'bastion', faction.units[4], 'nexus', me.roster[5], 'battery', 'siphon', 'reactor', 'pylon', 'disruptor', 'salvage'];
  let timer = 1 + p * 0.13, wave = skill.waveStart, expedition = 0, scout = 0;
  const attacking = new Set();

  const dist = (a, b) => dlen(a.x - b.x, a.z - b.z);
  const send = (kind, list, x, z) => list.length && sim.command({ kind, p, ids: list.map((s) => s.id), x, z });
  let mine = [], theirs = [];

  function look() {
    mine = []; theirs = [];
    for (const s of sim.ships) (s.p === p ? mine : s.side !== me.side ? theirs : []).push(s);
  }

  // first legal spot on widening circles around a point
  function findSpot(type, cx, cz) {
    for (let r = 0; r <= 240; r += 14) {
      const n = Math.max(1, Math.round((TAU * r) / 24));
      for (let i = 0; i < n; i++) {
        const a = toCentre + (i / n) * TAU;
        const at = sim.placement(p, type, cx + dcos(a) * r, cz + dsin(a) * r);
        if (at.ok) return at;
      }
    }
    return null;
  }

  function construct(nexus) {
    const have = {};
    let towers = 0, building = 0;
    for (const s of mine) {
      if (!s.def.structure) continue;
      have[s.type] = (have[s.type] || 0) + 1;
      if (DEFENCE.includes(s.type)) towers++;
      if (s.progress < 1) building++;
    }
    // several things go up at once, and the whole base keeps growing as the game goes on
    if (building >= skill.builders) return 0;
    const total = mine.filter((s) => s.def.structure).length, room = (16 + sim.time / 25) * skill.grow;
    const need = {};
    let want = BUILD_ORDER.find((type) => {
      need[type] = (need[type] || 0) + 1;
      if (DEFENCE.includes(type) && towers >= skill.towers * 2 + Math.floor(sim.time / 150)) return false;
      // a building with a limit is skipped once it is reached
      if (sim.base[type].limit && (have[type] || 0) >= sim.base[type].limit) return false;
      if (type === 'extractor' || type === 'siphon') {
        const kind = type === 'siphon' ? 'flux' : 'alloy';
        if (!sim.nodes.some((n) => n.kind === kind && !n.owner && n.amount > 0 && dist(n, nexus) < 170)) return false;
      }
      return (have[type] || 0) < need[type];
    });
    if (me.draw > me.supply - 3) want = 'reactor';
    else if (total >= room) return 0;
    if (!want) return 0;
    const cost = sim.def(p, want).cost;
    if (me.alloy < cost.alloy || me.flux < cost.flux) return cost.alloy;
    const extracts = want === 'extractor' ? 'alloy' : want === 'siphon' ? 'flux' : null;
    let at = null;
    if (extracts) {
      let node = null;
      for (const n of sim.nodes) if (n.kind === extracts && !n.owner && n.amount > 0 && (!node || dist(n, nexus) < dist(node, nexus))) node = n;
      if (node) at = findSpot(want, node.x, node.z);
    } else {
      if (DEFENCE.includes(want)) {
        // arcs of defences facing the enemy, each row further out
        const k = Math.floor(towers / 2);
        const forward = 66 + Math.floor(k / 6) * 24, flank = (towers % 2 ? 1 : -1) * (18 + (k % 6) * 24);
        at = findSpot(want, nexus.x + fx * forward - fz * flank, nexus.z + fz * forward + fx * flank);
      } else {
        // everything else spirals out from the nexus, a little further for each building
        const a = total * 2.39996 + toCentre, r = 48 + 15 * Math.sqrt(total);
        at = findSpot(want, nexus.x + dcos(a) * r, nexus.z + dsin(a) * r);
      }
    }
    if (at) sim.command({ kind: 'build', p, type: want, x: at.x, z: at.z });
    return 0;
  }

  // one squadron takes neutral sites and escorts new mines
  function expand(nexus) {
    let escort = mine.filter((s) => s.squad === expedition);
    if (!escort.length) {
      const free = mine.find((s) => s.def.role === 'interceptor' && !attacking.has(s.id));
      if (!free || sim.time < 45) return;
      expedition = free.squad;
      escort = mine.filter((s) => s.squad === expedition);
    }
    let goal = null, best = Infinity;
    let ore = 0, gas = 0;
    for (const n of sim.nodes) if (n.owner && sim.byId.get(n.owner)?.p === p && n.amount > 600) { if (n.kind === 'alloy') ore++; else gas++; }
    const needOre = ore < 3 && me.alloy >= 140;
    const consider = (o, weight) => {
      const d = dist(o, nexus) * weight;
      if (d < best) { best = d; goal = o; }
    };
    for (const o of sim.objectives) {
      if (o.owner >= 0 && sim.players[o.owner].side === me.side) continue;
      consider(o, (o.kind === faction.source ? 0.8 : 1.2) * (needOre ? 1.6 : 1));
    }
    for (const n of sim.nodes) {
      if (n.owner || n.amount <= 0) continue;
      if (n.kind === 'alloy' && needOre) consider(n, ore < 2 ? 0.4 : 0.7);
      else if (n.kind === 'flux' && gas < 2 && me.alloy >= 200) consider(n, 1);
    }
    if (!goal) return;
    send('attackMove', escort.filter((s) => s.order.kind === 'idle' && dist(s, goal) > 24), goal.x, goal.z);
    if (goal.amount) {
      const type = goal.kind === 'alloy' ? 'extractor' : 'siphon';
      if (sim.placement(p, type, goal.x, goal.z).ok) sim.command({ kind: 'build', p, type, x: goal.x, z: goal.z });
    }
  }

  // `saving` is Alloy set aside for a building or an upgrade
  function produce(saving) {
    const count = {};
    let army = 0;
    for (const s of mine) {
      if (!s.def.structure) { count[s.def.role] = (count[s.def.role] || 0) + 1; army++; }
      if (s.queue) for (const q of s.queue) { const r = sim.def(p, q.type).role; count[r] = (count[r] || 0) + q.n; army += q.n; }
    }
    const goal = Math.round(sim.cap * skill.army);
    // while the base is small for the time of the game, buildings get the Alloy before more ships do
    const growing = mine.filter((s) => s.def.structure).length < (16 + sim.time / 25) * skill.grow * 0.65;
    const yards = mine.filter((s) => s.queue && s.progress >= 1).sort((a, b) => (b.type === 'drydock') - (a.type === 'drydock'));
    for (const yard of yards) {
      if (yard.queue.length >= 2 || army >= goal) continue;
      let pick = null, gap = -Infinity;
      for (const unit of me.roster) {
        const o = sim.order(yard, unit);
        if (o.locked) continue;
        const role = sim.def(p, unit).role;
        // specialists with no fleet limit are worth fielding in numbers
        const limit = sim.limitOf(sim.def(p, unit));
        const share = role === 'special' && limit === Infinity ? 0.12 : MIX[role];
        // a flagship that can be paid for comes before anything else
        const flagship = role === 'special' && limit < Infinity && army >= goal * 0.3;
        const deficit = flagship ? 1 : share - (count[role] || 0) / Math.max(army, 30);
        if (role === 'special' && me.favor < o.cost.favor) continue;
        if (deficit > gap) { gap = deficit; pick = { unit, cost: o.cost, n: o.n, role }; }
      }
      if (!pick) continue;
      const enough = me.alloy >= pick.cost.alloy && me.flux >= pick.cost.flux;
      if (!enough) {
        // a big ship worth waiting for: the other yards leave the Alloy alone
        if (yard.type === 'drydock' && army >= goal * 0.25 && me.flux >= pick.cost.flux) saving = Math.max(saving, pick.cost.alloy);
        continue;
      }
      // a fair fleet comes first; after that, take turns between saving up and building ships
      if (army >= goal * (growing ? 0.25 : 0.5) && yard.type !== 'drydock' && (growing || sim.time % 90 < 35) && me.alloy < pick.cost.alloy + saving) continue;
      sim.command({ kind: 'produce', p, id: yard.id, unit: pick.unit });
      count[pick.role] = (count[pick.role] || 0) + pick.n;
      army += pick.n;
    }
  }

  function study() {
    const doctrine = faction.doctrine;
    if (doctrine && !sim.nextResearch(p, doctrine).reason && (me.levels[doctrine] || 0) < skill.research) sim.command({ kind: 'research', p, type: doctrine });
    const types = new Set(mine.map((s) => s.type));
    for (let tier = 0; tier < skill.research; tier++) {
      for (const type of research) {
        if ((me.levels[type] || 0) !== tier || !types.has(type)) continue;
        const next = sim.nextResearch(p, type);
        if (next.reason && next.reason !== 'Not enough resources') continue;
        if (!next.reason) { sim.command({ kind: 'research', p, type }); return 0; }
        // worth saving for only once the Data is there
        return me.data >= next.cost.data ? next.cost.alloy : 0;
      }
    }
    return 0;
  }

  function fight(nexus) {
    const army = mine.filter((s) => !s.def.structure && s.squad !== expedition);
    for (const id of attacking) if (!sim.byId.get(id)) attacking.delete(id);
    const threat = theirs.find((s) => !s.def.structure && dist(s, nexus) < 180);
    if (threat) {
      send('attackMove', army.filter((s) => s.order.kind === 'idle' && !s.target), threat.x, threat.z);
      return;
    }
    const gather = { x: nexus.x + fx * 80, z: nexus.z + fz * 80 };
    const waiting = army.filter((s) => !attacking.has(s.id));
    // strike when the fleet is big enough; late in a long game, strike with what there is
    const enough = Math.max(14, sim.cap * skill.army * wave * (sim.time > 900 ? 0.7 : 1));
    if (sim.time >= skill.firstAttack && army.length >= enough && waiting.length >= Math.max(8, army.length * 0.4)) {
      for (const s of army) attacking.add(s.id);
      wave = Math.min(0.8, wave + 0.08);
    } else {
      send('attackMove', waiting.filter((s) => s.order.kind === 'idle' && !s.target && dist(s, gather) > 70), gather.x, gather.z);
    }
    if (!attacking.size) return;
    const force = army.filter((s) => attacking.has(s.id) && s.order.kind === 'idle' && !s.target);
    if (!force.length) return;
    // finish off whoever is nearest to home
    let goal = null, best = Infinity;
    for (const s of theirs) {
      if (!s.def.structure) continue;
      const d = dist(s, nexus) * (s.def.kind === 'nexus' ? 1.15 : 1);
      if (d < best) { best = d; goal = s; }
    }
    goal ||= theirs[0];
    if (goal) send('attackMove', force, goal.x, goal.z);
  }

  // have damaged ships and buildings mended once there is alloy to spare
  function mend() {
    if (me.alloy < 300) return;
    const hurt = mine.filter((s) => !s.repairing && s.progress >= 1 && sim.time - s.lastHit > 4 && s.hull + s.armor < (s.def.hull + s.def.armor) * 0.75);
    if (hurt.length) sim.command({ kind: 'repair', p, ids: hurt.slice(0, 40).map((s) => s.id), on: true });
  }

  function useStrike() {
    if (!me.has.strike || sim.time < me.strikeReady || me.flux < STRIKE.flux) return;
    let target = null, best = 0;
    for (const s of theirs) if (s.def.structure && (s.def.cost?.alloy || 500) > best) { best = s.def.cost?.alloy || 500; target = s; }
    if (target) sim.command({ kind: 'strike', p, x: target.x, z: target.z });
  }

  // aim the commander ability where it does the most good
  function useAbility() {
    const power = subOf(sim.data, me.faction, me.sub).ability;
    if (level === 'easy' || sim.time < me.abilityReady || me.flux < power.flux) return;
    const hurt = (s) => sim.time - s.lastHit < 2;
    const offensive = ['mark', 'weaken', 'plague', 'silence'].includes(power.effect);
    let pool, anchors;
    if (power.effect === 'juryrig') {
      pool = sim.wrecks.filter((w) => w.type);
      anchors = pool;
    } else {
      pool = offensive ? theirs.filter((s) => mine.some((m) => dist(m, s) < 130)) : mine.filter(hurt);
      anchors = pool;
    }
    let best = null, most = power.effect === 'juryrig' ? 3 : 4;
    for (let i = 0; i < anchors.length; i += 1 + (anchors.length >> 5)) {
      const a = anchors[i];
      let n = 0;
      for (const s of pool) if (dist(s, a) < power.radius) n += s.def?.cls >= 2 ? 3 : 1;
      if (n > most) { most = n; best = a; }
    }
    if (best) sim.command({ kind: 'ability', p, x: best.x, z: best.z });
  }

  return {
    think(dt) {
      timer -= dt;
      if (timer > 0 || sim.winner >= 0 || !me.alive) return;
      timer = skill.think;
      look();
      const nexus = mine.find((s) => s.def.kind === 'nexus') || { x: home.x, z: home.z };
      const building = construct(nexus);
      expand(nexus);
      const upgrade = study();
      produce(Math.max(building, upgrade));
      fight(nexus);
      useStrike();
      useAbility();
      mend();
    },
  };
}
