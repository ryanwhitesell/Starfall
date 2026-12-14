# Space Fighter RTS: Design and Build Plan

Working title: **Starfall Reach**. All names here are placeholders you can change.

## Where it stands

All stages are built, including sound and music, the nine sub-factions and a tutorial. Since this plan was written:

- Factions now differ by weapon technology (lasers, plasma, ballistics) and by which objective feeds their special currency.
- Up to 8 players, unit caps of 100 to 500, and serverless online multiplayer were added.
- The code is plain JavaScript with its own renderer, and there is also a native Rust version in `native/` (see README).
- The sub-factions differ a little from the table below: there is no fog of war, so Farsight marks enemies instead of revealing an area.

The sections below are the original design.

## 1. The game in one page

A real-time strategy game about fighter squadrons and light capital ships. You mine asteroids and nebulae, build a base on a station platform, research technology, defend it with towers, and destroy the enemy's Command Nexus.

**Design pillars**
1. **Spectacle that stays readable.** Detailed ships and weapon effects, but you can always tell who is winning.
2. **Everything is editable.** The shipped ships, weapons, maps and galaxy are made with the same editors the player uses.
3. **Distinct factions.** They differ in how they play, not just in colour.

**Play rules**
- Ships move on a flat tactical plane, with small height offsets and banking for looks. Full 3D movement is much harder to control and adds little.
- Fighters are ordered as squadrons; capital ships individually.
- Modes: Skirmish (against AI), Conquest (on a galaxy map), and Sandbox (test your designs).

## 2. Economy

| Resource | Source | Used for |
|---|---|---|
| **Alloy** | Asteroid fields | Ships and structures |
| **Flux** | Nebula clouds | Energy weapons, abilities, advanced ships |
| **Data** | Derelict wrecks, research buildings | Research and upgrades |

**Power** is a capacity rather than a stockpile: reactors supply it, and structures and towers draw it. When short, towers fire slower.

## 3. Factions

| | **Lumen Concord** (positive) | **Hollow Dominion** (negative) | **Rustfang Corsairs** (pirates) |
|---|---|---|---|
| Fantasy | Alliance of free worlds | Machine-cult empire | Raider clans |
| Strength | Shields, repair, coordination | Numbers, damage over time | Speed, ambush, theft |
| Weakness | Expensive | Fragile without its hive links | Weak armour |
| Faction trait | Shields recharge faster near allies | Destroyed ships refund some Alloy | Kills and raids on enemy structures steal resources |
| Look | White and teal, smooth curves | Black and crimson, spines | Rust and amber, welded scrap |

### Sub-factions

You pick a faction, then one sub-faction. Each gives a passive, a commander ability (on cooldown, costs Flux) and one unique unit.

| Faction | Sub-faction | Passive | Commander ability | Unique unit |
|---|---|---|---|---|
| Concord | **Aegis Order** | +15% shield strength | *Bulwark:* dome that blocks incoming fire | **Warden**, shield-projecting cruiser |
| Concord | **Verdant Fleet** | Slow self-repair on all ships | *Bloom:* area repair burst | **Mender**, repair drone carrier |
| Concord | **Starwatch** | +20% sensor and weapon range | *Farsight:* reveals any area | **Lancer**, long-range sniper frigate |
| Dominion | **The Choir** | Nearby ships share damage bonuses | *Dissonance:* disables enemy abilities | **Cantor**, aura flagship |
| Dominion | **Blight Forge** | Weapons apply corrosion | *Plague Cloud:* lingering damage zone | **Rotwing**, area-poison bomber |
| Dominion | **Null Court** | Ion damage drains shields faster | *Silence:* area EMP | **Eraser**, stealth disruptor |
| Corsairs | **Redjaw Clan** | +25% damage against structures | *Blood Frenzy:* fire-rate surge | **Ripper**, ramming gunship |
| Corsairs | **Ghost Tide** | Ships cloak while idle | *Vanish:* cloak a whole group | **Wraith**, cloaked torpedo raider |
| Corsairs | **Scrap Barons** | Salvage wrecks for Alloy | *Jury-Rig:* revive recent wrecks briefly | **Magpie**, capture tug that steals disabled ships |

## 4. Units and upgrades

Every unit and structure has **three upgrade tiers** (Mk I, II, III), bought in order with Data and Alloy. Upgrades apply to all copies you own and visibly change the model: added armour plates, bigger engines, new glow. Mk III changes how the unit plays.

Each faction has the same six roles, so balance stays manageable.

| Unit | Mk I | Mk II | Mk III |
|---|---|---|---|
| **Concord** | | | |
| Sparrow (interceptor) | Faster thrusters | Twin pulse cannons | Evasive roll dodges missiles |
| Halberd (bomber) | Bigger payload | Armoured cockpit | Torpedoes pierce shields |
| Sentinel (gunship) | Extra turret | Shield booster | Intercepts missiles for allies |
| Beacon (support) | Faster repair | Repairs two targets | Emergency shield on an ally |
| Resolve (frigate) | Reinforced hull | Longer beam range | Beam splits to a second target |
| Dawnbringer (carrier) | Faster launches | Extra squadron | Recalls and rebuilds lost fighters |
| **Dominion** | | | |
| Needle (interceptor) | Cheaper build | Larger squadron | Explodes on death |
| Maw (bomber) | Corrosive warheads | Faster reload | Cluster bombs |
| Thorn (gunship) | Spine armour | Flak barrage | Reflects some damage |
| Leech (support) | Longer tether | Drains two targets | Converts drained shields into its own |
| Ossuary (frigate) | Thicker hull | Ion lance | Lance leaves a damaging trail |
| Throne (carrier) | Drone swarm | Faster drone production | Drones are built from nearby wrecks |
| **Corsairs** | | | |
| Jackal (interceptor) | Afterburner | Shredder rounds | Short-range blink jump |
| Cutlass (bomber) | Mine drop | EMP bombs | Attacks without breaking cloak once |
| Brawler (gunship) | Welded plating | Harpoon tether | Drags captured fighters |
| Tinker (support) | Field repairs | Deploys decoys | Hijacks enemy drones |
| Marauder (frigate) | Extra broadside | Boarding pods | Captures crippled ships |
| Leviathan (carrier) | Scrap armour | Hidden gun decks | Jumps across the map |
| **Unique** | | | |
| Warden | Wider dome | Faster recharge | Dome reflects projectiles |
| Mender | More drones | Tougher drones | Drones revive fighters |
| Lancer | Longer range | Armour-piercing | Charged shot through a line of ships |
| Cantor | Wider aura | Stronger aura | Second aura slows enemies |
| Rotwing | Bigger cloud | Stacking corrosion | Corrosion spreads between ships |
| Eraser | Better cloak | Longer EMP | Permanently strips one upgrade effect while in range |
| Ripper | Ram damage | Ram stun | Survives a fatal hit once |
| Wraith | Faster while cloaked | Twin torpedoes | Re-cloaks right after a kill |
| Magpie | Stronger tractor | Faster capture | Captured ships keep upgrades |

## 5. Structures and upgrades

All factions share these roles, each with its own model and materials.

| Structure | Mk I | Mk II | Mk III |
|---|---|---|---|
| **Core** | | | |
| Command Nexus (HQ) | Armour | Larger build radius | Superweapon slot |
| Shipyard | Faster builds | Gunship and frigate unlock | Carrier unlock, parallel queue |
| **Resource** | | | |
| Alloy Extractor | Faster mining | Extra drone | Refinery: +20% yield |
| Flux Siphon | Faster draw | Larger storage | Slowly regrows its cloud |
| Salvage Array | Wider reach | Faster processing | Recovers Data from wrecks |
| Reactor | More Power | Armoured core | Overcharge: temporary tower boost |
| **Research** | | | |
| Laboratory | Faster research | Second project slot | Unlocks sub-faction capstone |
| Weapon Forge | Damage tech | Exotic weapon types | Unlocks a custom weapon slot |
| Engineering Bay | Hull tech | Shield tech | Unlocks a custom ship slot |
| **Defence** | | | |
| Point Defence Turret | Fire rate | Shoots down missiles | Quad barrels |
| Rail Bastion | Range | Armour piercing | Shot passes through targets |
| Missile Battery | Larger salvo | Homing upgrade | Cluster warheads |
| Shield Pylon | Radius | Recharge rate | Links pylons into a wall |
| Disruptor Spire | Stronger slow | Reveals cloaked ships | Periodic EMP pulse |

**Stage 3 stand-ins.** Some tiers above depend on content from later stages. Until then:

| Tier | For now |
|---|---|
| Shipyard II and III | Unlocks frigates; parallel queue (no gunship or carrier yet) |
| Laboratory III | Doubles Data output |
| Weapon Forge I to III | +8%, +16%, +25% weapon damage |
| Engineering Bay III | Ships repair themselves |
| Flux Siphon II | The cloud lasts longer |
| Disruptor Spire II | Drains enemy shields (nothing cloaks yet) |

## 6. Editors

All editors save plain JSON files that the game loads directly. Each has undo/redo, import/export, a validation panel and a **Test now** button.

### 6.1 Weapon creator

| Group | Settings |
|---|---|
| Type | Autocannon, pulse, beam, rail, missile, torpedo, bomb, flak, mine, drone bay, tractor |
| Damage | Damage per hit, damage type (kinetic, thermal, explosive, ion), critical chance |
| Delivery | Fire rate, burst size, range, projectile speed, spread, tracking, splash radius, charge time |
| Effects | Burn, corrosion, EMP, slow, armour shred, shield pierce, chain, pull, push |
| Visuals | Muzzle flash; projectile or beam shape; colour gradient; glow; trail; particles; impact; explosion; dynamic light; camera shake |
| Sound | Fire, travel and impact, synthesised with pitch and texture controls |

- **Live firing range:** the preview fires at a target dummy and shows damage per second against shields, armour and hull.
- **Power budget:** each stat and effect costs points, which set the weapon's price and power draw. Without this, a custom weapon can simply do everything for free.

| Damage type | Shields | Armour | Hull |
|---|---|---|---|
| Kinetic | weak | normal | strong |
| Thermal | normal | strong | normal |
| Explosive | weak | strong | strong |
| Ion | very strong | weak | weak |

### 6.2 Ship builder

- Pick a **hull class** (fighter, gunship, frigate, carrier). It sets the size limit and number of slots.
- Snap on **modules**: cockpit, wings, engines, armour, shield generator, hangar, sensors, special system.
- Attach weapons from the weapon creator to **hardpoints**, with firing arcs shown.
- Mirror symmetry, scale and rotate parts, paint layers, decals, engine colour.
- Stats, cost and build time come from the parts; players never type them in.
- Define how the model changes at Mk I, II and III.

### 6.3 Map editor

- Map size and symmetry (none, mirror, rotational)
- Brushes for asteroid fields, nebulae, debris and ion storms
- Resource nodes, start positions, capturable neutral structures, jump gates
- Backdrop: stars, planets, sun direction and colour, fog
- Triggers for scenarios: condition, then action
- Validation: start positions reachable, resources balanced

Terrain effects: asteroids block large ships, nebulae hide units, ion storms drain shields.

### 6.4 Galaxy editor

- Place star systems and connect them with hyperlanes
- Each system has a star type, planets, an owner, an income bonus and one or more battle maps
- Faction starting territories, neutral pirate havens and special events
- Procedural generator (seed, size, shape) as a starting point you can edit
- Conquest mode: move fleets between systems; when fleets meet, play the RTS battle or auto-resolve

## 7. Visual detail

- **Ships:** modular meshes with physically based materials, panel lines, emissive windows, animated turrets and engine nozzles
- **Damage states:** scorching, sparks and venting fire as health drops; breakup into debris on death
- **Effects:** GPU particles, beam shaders, ribbon trails, shield ripples where hit, shockwaves
- **Environment:** volumetric nebulae, layered starfield, planets with atmospheres, rim lighting from the system's star
- **Post-processing:** bloom, tone mapping, anti-aliasing, restrained motion blur
- **Scaling:** lower-detail models at distance, instancing, Low/Medium/High presets
- **Readability:** team colour outlines, clear health bars, effects dim when zoomed far out

**Performance target:** 400 ships and their effects at 60 fps at 2560×1440 on an RTX 5070 Ti.

## 8. Technology

**A browser game in plain JavaScript with its own WebGPU renderer and HTML for the interface.** (The first draft proposed TypeScript and Three.js. Stage 1 showed that neither is needed, so there is nothing to install or download.)

- The four editors are mostly forms, lists and panels, which HTML does well.
- **No server needed.** You double-click one HTML file and the whole game runs, offline. It can be wrapped as a desktop app later.
- Ships and effects are generated in code, as Abyssal Garden does, so no artist pipeline is needed.

### Running without a server

Browsers restrict what a page opened from disk may load, so the game is designed around that from the start:

- The build bundles the code, the shaders and the shipped JSON content into **a single HTML file**, as Abyssal Garden does. Nothing is fetched while it runs.
- Ships, effects and sound are generated in code. Any image or model added later is embedded in the file.
- Background work, such as pathfinding, runs in workers created from code inside the same file.
- Your designs and saved games are kept in the browser's storage. **Export to file** is the real backup, because clearing browser data erases that storage.
- You share a custom ship, weapon, map or galaxy by sending its JSON file.
- Building from source needs Python. Playing needs only a current Chrome or Edge.
- If multiplayer is added later, it would need a network connection, but single-player would never depend on it.

Stage 1 is done only when the built file works opened straight from disk with the network off.

```
data/       ships, weapons and battles as JSON
src/sim.js  game rules, fixed 30 Hz step, no rendering code
src/        meshes, shaders, renderer, effects, game shell
build.py    packs everything into starfall.html
```

Two rules matter most:
- **The simulation is separate and deterministic** (same inputs, same result). That makes replays and testing easy and keeps multiplayer possible later.
- **Content is data, not code.** Adding a unit or weapon means adding a JSON file.

## 9. Build order

Each stage ends with something you can play.

| Stage | Contents | Done when |
|---|---|---|
| 1. Flight and fire | Camera, selection, movement, two ship types, weapons, explosions | Two squadrons fight and it looks good |
| 2. Base | Alloy and Flux, extractors, shipyard, two towers, win condition | A full match against a passive enemy |
| 3. Opponent and depth | AI, research, upgrades, all structures | You can lose to the AI |
| 4. Weapon creator | All weapon settings, firing range, budget | A new weapon works in a match |
| 5. Ship builder | Modules, hardpoints, paint | A custom ship works in a match |
| 6. Factions | All three, nine sub-factions, all units | Each faction can win against each other |
| 7. Map editor | Brushes, objects, validation | A custom map plays correctly |
| 8. Galaxy editor and Conquest | Systems, hyperlanes, fleets | A short campaign can be finished |
| 9. Polish | Sound, music, tutorial, balance, performance | Meets the performance target |

The weapon and ship formats are designed in stage 1, so the editors later are interfaces over data the game already uses.

**Not in the first version:** online multiplayer, a story campaign, mod sharing.

## 10. Risks

| Risk | Answer |
|---|---|
| Scope is very large | Finish each stage before the next; stage 3 is already a complete small game |
| Custom designs break balance | Power budget; option to disallow custom content in a match |
| Effects bury the action | Test large battles from stage 1; scale effects with zoom |
| Pathfinding with many ships | Flow fields for groups, simple avoidance |
| Code-made ships look samey | Strong faction shape rules; allow imported glTF models later |
