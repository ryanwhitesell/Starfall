# Starfall Reach

A space RTS in one file. Double-click `starfall.html` to play. It needs a browser with WebGPU (current Chrome, Edge or Safari) and no server or internet; only online multiplayer uses a connection.

## Play

- **Tutorial:** twelve steps, from moving the camera to destroying a base.
- **Skirmish:** build a base, hold objectives and destroy every enemy Command Nexus. 2 to 8 sides, computer or closed, with teams. Unit cap 100 (standard) to 500 per player.
- **Fleet battle:** no building; every side spends a points budget (1,000 to 20,000, with a handicap per player) on squads of ships, within the unit cap. A squad costs about a fifth of its Alloy, Flux and Favor price. A side that chooses nothing gets a standard mix. Also playable online: the host switches the game type, and each player picks their own ships in the lobby.
- **Online multiplayer:** up to 8 players with chat, through the relay in `tools/relay.py` (see below).
- **Galaxy conquest:** win battles to take a galaxy system by system.
- **Editors:** weapon creator, ship builder, map editor, galaxy editor.

### Factions

| Faction | Weapons | Earns its special currency by | Doctrines |
|---|---|---|---|
| Lumen Concord | Lasers | Plain Alloy and Flux | Shields |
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

Use **Download balance.json** to save your changes. Load the file under **Settings → Balance file**. In online games the host's file applies to everyone. The tutorial always uses standard values.

## Online multiplayer

A web page cannot accept connections, so players go through a small relay (`tools/relay.py`, Python 3, no extra packages).

**Start the relay:** on Windows, double-click **`Start the relay.bat`**. It shows the addresses friends can join with and keeps the relay running until you close its window.

**With friends, by IP address.** The host runs the relay on their computer (the shortcut above, or the command below) and opens `starfall.html`:

```
python tools/relay.py
```

Then choose Online multiplayer, then Host a match. Friends open their own `starfall.html`, choose Online multiplayer, type the host's IP address and press Join. Over the internet the host forwards TCP port 7777. Only a browser on the relay's own computer may host.

**As a website.** Serve the game and let anyone host or join from a list of open matches:

```
python tools/relay.py --web starfall.html
```

Put it behind a proxy that adds HTTPS if it is reachable from the internet. Options: `--port` (default 7777) and `--bind` (default all addresses).

Everyone must run the same build of the game. The host chooses Skirmish or Fleet battle; in a fleet battle each player picks their own ships in the lobby.

## Ship and weapon editors

The ship builder has ten hulls, nine wing sets, bolt-on prows and fins, spines and armour plating, hull paint, up to six engines, two extra gun mounts, and two special systems (missile dodging, self-repair, cloaking, a second life, missile interception or a death blast). Everything that makes a ship stronger also makes it dearer.

The weapon creator can set a firing arc and burst rhythm, specialise a gun against fighters, capital ships or structures, and add jamming, shield drain or shots that pass through targets.

## Building and sharing

Run `python build.py` from the project root to rebuild `starfall.html` and `starfall-designer.html`. Share the game by sending `starfall.html`. The designer is optional.

Edit the game in `src/`. Ship and base models are generated in the browser from `src/meshes.js` and `src/structures.js`. To change the built-in game data, edit `tools/make_data.py`, run `python tools/make_data.py`, then rebuild the HTML files.

## Fleet battle customisation

On the Fleet battle screen you can choose the ships each side brings, including your own designs, and have every ship start with tier I, II or III upgrades. A fleet cannot exceed the unit cap, and capital and specialist ships have the same limits as in a normal match. A side left on the standard mix gets the usual balanced fleet.

## Sound

Effects and music are generated while you play, so there are no audio files. Volumes are under Settings and in the pause menu. Sound starts at your first click or tap.

### Controls

Mouse and keyboard controls are listed in the game (`/` shows them). On a touchscreen: tap to select, tap the ground to move, tap an enemy to attack, drag to pan, pinch to zoom and twist to rotate. **Box select** drags a selection box.

## Online play

Online matches support up to eight players with chat. Everyone needs the same build. Multiplayer requires a compatible Starfall WebSocket relay, which is separate from the HTML files.

- On a site with a relay and match list, choose **Online multiplayer** to host or join a listed match.
- When opening the file locally, the host needs a relay running on the same computer on TCP port 7777. Friends choose **Join** and enter the host’s IP address.

## Tablets

Graphics start on Low or Medium on touch devices and can be changed in Settings. Playing needs the file to be opened by a browser with WebGPU. Android Chrome can open some local files; iPads cannot run a local HTML file easily, so there the file needs to be put on any static web host.
