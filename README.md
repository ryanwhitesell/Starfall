# Starfall Reach

A space RTS in one file. Double-click `starfall.html` to play. It needs a browser with WebGPU (current Chrome, Edge or Safari) and no server or internet; only online multiplayer uses a connection.

There is also a native Windows version written in Rust: **`Starfall Reach.exe`**. It is one file, needs no browser, and saves your settings and creations in a `starfall-save` folder beside it. It plays the same as the browser version with two differences, listed under [The Rust version](#the-rust-version).

## Play

- **Tutorial:** twelve steps, from moving the camera to destroying a base.
- **Skirmish:** build a base, hold objectives and destroy every enemy Command Nexus. 2 to 8 sides, computer or closed, with teams. Unit cap 100 (standard) to 500 per player.
- **Fleet battle:** no building; every side starts with a full fleet.
- **Online multiplayer:** up to 8 players with chat.
- **Galaxy conquest:** win battles to take a galaxy system by system.
- **Editors:** weapon creator, ship builder, map editor, galaxy editor.

### Factions

| Faction | Weapons | Earns its special currency by | Doctrines |
|---|---|---|---|
| Lumen Concord | Lasers | Holding **Relays** (Accord) | Shields |
| Hollow Dominion | Plasma | **Destroying** the enemy (Tithe) | Damage |
| Rustfang Corsairs | Autocannon and bombs | Holding **Derelicts** (Plunder) | Speed |

Each has a fighter, bomber, corvette, frigate and capital ship. The capital ship needs the Capital Drydock's second upgrade.

### Sub-factions

Pick one with your faction. It adds a passive, a commander ability (`R`, costs Flux) and one ship bought with your faction currency.

| Sub-faction | Passive | Ability | Ship |
|---|---|---|---|
| Aegis Order | Stronger shields | Bulwark: dome that stops incoming fire | Warden, recharges nearby shields |
| Verdant Fleet | Slow self-repair | Bloom: area repair | Mender, repairs nearby ships |
| Starwatch | Longer range and sensors | Farsight: reveals enemies, they take more damage | Lancer, long-range sniper |
| The Choir | Grouped ships hit harder | Dissonance: halves enemy damage | Cantor, slows enemies |
| Blight Forge | Weapons corrode | Plague Cloud | Rotwing, leaves poison clouds |
| Null Court | More damage to shields | Silence: stops enemy guns | Eraser, cloaked disruptor |
| Redjaw Clan | More damage to buildings | Blood Frenzy: faster fire | Ripper, rams |
| Ghost Tide | Ships cloak while waiting | Vanish: cloaks a group | Wraith, cloaked torpedoes |
| Scrap Barons | Salvages wrecks | Jury-Rig: wrecks fight for you | Magpie, steals ships |

The Warden, Cantor, Magpie, Mender and Lancer need the Capital Drydock; the other four come from the Shipyard. A cloaked ship is only seen from close by, or under Farsight.

**Warping in large ships.** Frigates, capital ships and other large ships do not leave the shipyard. When one is finished, press `0` (or its Warp in button) and click the map or minimap where it should drop out of light speed. It arrives 2.5 seconds later, visible to everyone, and cannot arrive close to an enemy base. Computer players still launch theirs from the shipyard.

## Tech tree and balance editor

Open `starfall-designer.html`. The first tab shows, for each faction and sub-faction, what every building, ship and technology needs and what it leads to. The second tab charts unit stats and lets you change them as percentages, for everything, one faction or one unit.

Use **Download balance.json** to save your changes. In the Windows version, put the file beside `Starfall Reach.exe`; it is read at the start of every match. In the browser version, load it under Settings. In online games the host's file applies to everyone. The tutorial always uses standard values.

## Ship and weapon editors

The ship builder has ten hulls, nine wing sets, bolt-on prows and fins, spines and armour plating, hull paint, up to six engines, two extra gun mounts, and two special systems (missile dodging, self-repair, cloaking, a second life, missile interception or a death blast). Everything that makes a ship stronger also makes it dearer.

The weapon creator can set a firing arc and burst rhythm, specialise a gun against fighters, capital ships or structures, and add jamming, shield drain or shots that pass through targets.

## Changing the models

Ship and base shapes are written once, in `src/meshes.js` and `src/structures.js`. After changing them, run `python tools/export_models.py` (needs Chrome) so the Windows version picks them up, then rebuild both.

## Sound

Effects and music are generated while you play, so there are no audio files. Volumes are under Settings and in the pause menu. Sound starts at your first click or tap.

### Controls

Mouse and keyboard controls are listed in the game (`/` shows them). On a touchscreen: tap to select, tap the ground to move, tap an enemy to attack, drag to pan, pinch to zoom and twist to rotate. **Box select** drags a selection box.

## Online play

One player chooses **Host a match**, makes an invite code for each friend and sends it by any messenger. The friend chooses **Join a match**, pastes it, and sends back a reply code. Choose "Over the internet" unless everyone is on the same network; that option asks Google's public STUN server for your address. Very strict networks can block direct connections.

## Tablets

Graphics start on Low or Medium on touch devices and can be changed in Settings. Playing needs the file to be opened by a browser with WebGPU. Android Chrome can open some local files; iPads cannot run a local HTML file easily, so there the file needs to be put on any static web host.

## The Rust version

`Starfall Reach.exe` follows the same rules as the browser game, down to identical results from the same commands, and reads the same data files.

- **Online play is over UDP** (the host listens on port 7777), with its own resending of lost packets. No router settings are needed: the guest types the host's address and, if that does not connect, gives the host the address shown while connecting, which the host pastes into "Let them in". For internet matches both players' computers ask Google's public STUN server what their address looks like from outside. A few strict routers and mobile networks still block this; a private network tool works there. Windows may ask to allow the game through its firewall. It cannot connect to the browser version.
- **Saved creations are separate.** Use Export and Import to move weapons, ships, maps and galaxies between the two.

The source is in `native/`. After changing data or code:

```powershell
cargo build --release --manifest-path native/Cargo.toml
```

The result is `native/target/release/starfall.exe`. `starfall.exe --selftest` plays through the tutorial, checks custom designs and runs a two-player match over the local machine. The shaders are read from `src/shaders.js`, so both versions share them.

## Changing it

The numbers come from `tools/make_data.py`, which writes `data/*.json`. After editing:

```powershell
python tools/make_data.py
```

```powershell
python build.py
```

| File | Contents |
|---|---|
| `src/sim.js`, `powers.js`, `ai.js`, `tech.js` | Rules and computer opponent (deterministic, no graphics) |
| `src/meshes.js`, `structures.js` | Ship and building models |
| `src/shaders.js`, `render.js`, `fx.js`, `scene.js` | Graphics |
| `src/sound.js`, `tutorial.js` | Sound and music; the tutorial |
| `src/hud.js`, `input.js`, `menu.js` | Interface |
| `src/net.js`, `editors.js` | Online play and editors |

Earlier stages are kept in `releases/`. The original design is in [PLAN.md](PLAN.md).
