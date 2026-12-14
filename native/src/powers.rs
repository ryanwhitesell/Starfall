//! Sub-faction commander abilities (port of powers.js).
use crate::data::DamageType;
use crate::dmath::dlen;
use crate::sim::{Event, Field, FieldKind, Sim, Zone};

const RAISED_LIMIT: u32 = 8; // most wrecks one Jury-Rig brings back

pub fn cast(sim: &mut Sim, p: usize, x: f64, z: f64) {
    let pl = &sim.players[p];
    let side = pl.side;
    let power = sim.data.sub(&pl.faction, &pl.sub).ability.clone();
    if sim.time < pl.ability_ready || pl.flux < power.flux {
        return;
    }
    let r = power.radius;
    let inside: Vec<usize> = sim
        .near(x, z, r + 24.0, 0)
        .into_iter()
        .map(|i| i as usize)
        .filter(|&i| {
            let o = &sim.ships[i];
            o.alive && dlen(o.x - x, o.z - z) <= r + o.def.u.radius
        })
        .collect();
    let friends = inside.iter().copied().filter(|&i| sim.ships[i].side == side).collect::<Vec<_>>();
    let foes = inside.iter().copied().filter(|&i| sim.ships[i].side != side).collect::<Vec<_>>();
    let field = |sim: &mut Sim, kind, time| sim.fields.push(Field { kind, p, side, x, z, radius: r, time });

    match power.effect.as_str() {
        "dome" => field(sim, FieldKind::Dome, 10.0),
        "mark" => field(sim, FieldKind::Mark, 10.0),
        "bloom" => {
            for i in friends {
                let s = &mut sim.ships[i];
                if s.progress < 1.0 {
                    continue;
                }
                s.hull = s.def.u.hull.min(s.hull + s.def.u.hull * 0.35);
                s.armor = s.def.u.armor.min(s.armor + s.def.u.armor * 0.35);
            }
        }
        "weaken" => {
            let mut delayed: Vec<usize> = Vec::new();
            for i in foes {
                sim.ships[i].weak = 8.0;
                let owner = sim.ships[i].p;
                if !delayed.contains(&owner) {
                    delayed.push(owner);
                }
            }
            for q in delayed {
                sim.players[q].ability_ready = sim.players[q].ability_ready.max(sim.time) + 25.0;
            }
        }
        "plague" => {
            if sim.zones.len() < 60 {
                sim.zones.push(Zone { p, side, x, z, radius: r, dps: 26.0, time: 10.0, damage_type: DamageType::Plasma });
            }
        }
        "silence" => {
            for i in foes {
                sim.ships[i].stun = sim.ships[i].stun.max(5.0);
            }
        }
        "frenzy" => {
            for i in friends {
                sim.ships[i].frenzy = 8.0;
            }
        }
        "vanish" => {
            for i in friends {
                let s = &mut sim.ships[i];
                if !s.def.structure {
                    s.cloak_time = 14.0;
                    s.fired = -99.0;
                }
            }
        }
        "juryrig" => {
            let mut raised = 0;
            for w in 0..sim.wrecks.len() {
                let wreck = &sim.wrecks[w];
                let (wx, wz) = (wreck.x, wreck.z);
                let Some(ty) = wreck.ty else { continue };
                if raised >= RAISED_LIMIT || dlen(wx - x, wz - z) > r {
                    continue;
                }
                let heading = sim.facing(p);
                let squad = sim.add_squad(p, ty, wx, wz, heading, 1.0, true);
                let i = sim.only(squad);
                let s = &mut sim.ships[i];
                s.life = 30.0;
                s.hull = s.def.u.hull * 0.6;
                s.shield = 0.0;
                sim.wrecks[w].ty = None;
                sim.wrecks[w].alloy = 0.0;
                raised += 1;
            }
            if raised == 0 {
                return; // nothing to raise: keep the Flux
            }
        }
        _ => {}
    }
    sim.players[p].flux -= power.flux;
    sim.players[p].ability_ready = sim.time + power.cooldown;
    sim.events.push(Event::Ability { effect: power.effect, x, z, radius: r, p });
}

/// does this enemy dome stop something travelling from (ax, az) to (bx, bz)?
pub fn dome_blocks(fields: &[Field], side: i32, ax: f64, az: f64, bx: f64, bz: f64) -> bool {
    fields.iter().any(|f| f.kind == FieldKind::Dome && f.side != side && dlen(bx - f.x, bz - f.z) < f.radius && dlen(ax - f.x, az - f.z) >= f.radius)
}
