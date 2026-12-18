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

Use **Download balance.json** to save your changes. In the Windows version, put the file beside `Starfall Reach.exe`; it is read at the start of every match. In the browser version, load it under Settings. In online games the host's file applies to everyone. The tutorial always uses standard values.

## Ship and weapon editors

The ship builder has ten hulls, nine wing sets, bolt-on prows and fins, spines and armour plating, hull paint, up to six engines, two extra gun mounts, and two special systems (missile dodging, self-repair, cloaking, a second life, missile interception or a death blast). Everything that makes a ship stronger also makes it dearer.

The weapon creator can set a firing arc and burst rhythm, specialise a gun against fighters, capital ships or structures, and add jamming, shield drain or shots that pass through targets.

## Linux (CachyOS and other Arch-based systems)

The native version also builds for Linux. Get the project, then run the script:

```bash
git clone https://github.com/ryanwhitesell/Starfall.git
cd Starfall
bash scripts/install-linux.sh
```

It installs the build tools with `pacman`, builds the game, installs it to `~/.local/opt/starfall` and adds it to the application menu. It needs a graphics driver with Vulkan. To update, use **Updates** in the main menu (it downloads the prebuilt Linux program from GitHub), or run `git pull` and then the script again.

Linux and Windows players can play each other when both are built from the same version of the project.

## Hosting it as a website

A Linux server with no screen can serve the game and run its multiplayer. Point a domain at it, open ports 80 and 443, then:

```bash
git clone https://github.com/ryanwhitesell/Starfall.git
cd Starfall
bash scripts/install-server.sh game.example.com
```

The script builds the program, runs it as a service on `127.0.0.1:7777` and prints the three lines to add to Caddy, which provides HTTPS. Players open the site, choose Online multiplayer, then host a match or join one from the list. There are no accounts or passwords: anyone who can open the site can see and join an open match. The game needs a browser with WebGPU.

## A dedicated server

The same program can run as a server with no window and no player of its own, on a spare computer or a Linux box:

```
"Starfall Reach.exe" --server            (Windows)
./starfall --server                      (Linux)
```

It opens a lobby on UDP port 7777, waits for players, starts the match by itself and runs it. When the match is over, or everyone has left, it opens a fresh lobby. Players join it from **Multiplayer**, typing the server's address, exactly as they would join a friend. Forward UDP port 7777 on the router if the server is at home. The server and its players must run the same version.

The first run writes `server.json` beside the program. Edit it to choose the server's name, the map (`duel`, `rings`, `crossfire`, `maelstrom`, `pit`, `expanse`, `dust`, `bounty`, `diagonal`, `trident`, `quarters`, `pentagon`, `hexgate`, `arena`, `ringfort`, or one of your own), how many places there are, the unit cap, the match rules, and how long it waits for more players once the minimum has joined. With `"teams": "coop"` the players are one team against computer players that fill the empty places (`"fill": "ai"`, at `ai_level` easy, normal or hard); with `"ffa"` everyone plays for themselves. `--port`, `--name`, `--map`, `--players`, `--cap` and `--bind` override the file. What happens is printed and kept in `server.log`.

`starfall --probe ADDRESS [seconds]` joins a server as a player with no window and plays along, printing a fingerprint of the game now and then. Run it to check that a server works and that its matches stay in step.

## Sharing and updates

`python tools/make_zip.py` builds `releases/Starfall-Reach.zip`, which friends extract and play. Every build on GitHub also attaches `Starfall-Reach-Windows.zip` and `Starfall-Reach-Linux.tar.gz` to the `latest-build` release, ready to share.

Their copy updates itself from the **Updates** screen. Every push to `main` is built by GitHub Actions (`.github/workflows/build.yml`) and published as the `latest-build` release, so a new commit reaches players a few minutes after it is pushed. The game contacts GitHub only when the player presses Check for updates, and checks each download against the published SHA-256 before replacing anything. Saved creations and settings are not touched. Updating covers Windows and Linux.

## Changing the models

Ship and base shapes are written once, in `src/meshes.js` and `src/structures.js`. After changing them, run `python tools/export_models.py` (needs Chrome) so the Windows version picks them up, then rebuild both.

## Fleet battle customisation

On the Fleet battle screen you can choose the ships each side brings, including your own designs, and have every ship start with tier I, II or III upgrades. A fleet cannot exceed the unit cap, and capital and specialist ships have the same limits as in a normal match. A side left on the standard mix gets the usual balanced fleet.

## Sound

Effects and music are generated while you play, so there are no audio files. Volumes are under Settings and in the pause menu. Sound starts at your first click or tap.

### Controls

Mouse and keyboard controls are listed in the game (`/` shows them). On a touchscreen: tap to select, tap the ground to move, tap an enemy to attack, drag to pan, pinch to zoom and twist to rotate. **Box select** drags a selection box.

## Online play

Both versions play by IP address, with up to 8 players and in-game chat. There is no game server.

- **Windows and Linux program:** one player chooses Host, the others type the host's address and Join. See below for the details.
- **Browser (`starfall.html`):** a web page cannot accept connections, so the host also runs `Starfall Reach.exe`, chooses Online multiplayer and **Start the browser relay**, then opens `starfall.html` on the same computer and chooses Host. Friends open their own copy of `starfall.html`, type the host's IP address and Join. Everyone needs the same version of the file. On the same network that is all; over the internet the host has to forward TCP port 7777 on their router.

The program and the browser game cannot play each other.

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
