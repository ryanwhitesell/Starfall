# Starfall Reach

A browser-based space RTS. Visit the game site in a WebGPU-capable browser. Solo modes and editors run locally after the page loads. Multiplayer uses the site's session service.

## Play

- **Tutorial:** twelve steps, from moving the camera to destroying a base.
- **Waves** is available from the main menu and the multiplayer game type selector. Pick a drop interval from 30 to 180 seconds. Use **Set drop zone** and click the battlefield or minimap to move your marker before a drop. Enemy structures block nearby jumps. Blocked squads fall back toward your starting area.
  - **Base production** holds completed ships until the next drop. Waiting ships still use unit capacity. Normal base victory rules apply.
  - **Co-op defense** puts all human players on one team. Leave at least one slot for the invaders. AI slots each launch attacks, or a spare slot becomes the attacker. Defeat the last attackers after 3 to 20 waves. Friendly drops continue during cleanup.
  - **Fleet assembly** gives each player a new points budget per drop, without bases. Pick squads during the countdown or leave the order empty for a mixed fleet. Survivors count toward the cap. The last team standing after the final drop wins.
- **Planet and orbit** settings in match setup override the map backdrop. Choose Skimming, Very low, Low, Standard or Distant, from closest to farthest. Inhabited and Under siege worlds generate cities from the match seed. Surface battles are visual only.
- **Skirmish:** build a base, secure resource fields and destroy every enemy Command Nexus. 2 to 8 sides, computer or closed, with teams. Unit cap 100 (standard) to 500 per player.
- **Fleet battle:** no building; every side spends a points budget (1,000 to 20,000, with a handicap per player) on squads of ships, within the unit cap. A squad costs about a fifth of its Alloy and Flux price. A side that chooses nothing gets a standard mix. Also playable online: any player can switch the game type, and each player picks their own ships in the lobby.
- **Online multiplayer:** up to 8 players with chat, private invitations and public lobbies.
- **Galaxy conquest:** win battles to take a galaxy system by system.
- **Editors:** weapon creator, ship builder, ship and building sizes, map editor, galaxy editor.

### Factions

| Faction | Weapons |
|---|---|
| Human Navy | Mass drivers, autocannons, missiles |
| Alien Conclave | Guided plasma, crystal shards, beams |

The original three factions (Lumen Concord, Hollow Dominion and Rustfang Corsairs) are retired. Their ships, buildings, weapons and rules are kept, still playable, on the [`closet/original-factions`](https://github.com/ryanwhitesell/Starfall/tree/closet/original-factions) branch.

**Human Navy** ships trade shields for armour and deal 20% more damage below 65% hull. The Drop Carrier automatically boards a nearby unshielded enemy ship or completed building at 35% hull or less. Command Nexuses are immune. Captures require free unit capacity for ships and have a 45-second cooldown per carrier. Flak Barges, Sawbacks, Brickworks and Citadels can intercept missiles. The Vengeance is a heavy cruiser between the frigates and the capital ships: it needs no drydock upgrade, and its four fixed siege cannons fire one at a time, alternating between its two arms, so keep its bow on the target. Nightjars, the Vesper frigate and the Umbra capital ship are cloaked whenever they have not fired or been hit for a few seconds. Drop Carriers and Warden Keels keep a wing of eight Darts and replace the ones they lose.

**Alien Conclave** ships rely on regenerating shields. Small ships cloak outside combat. Give a move order more than 24 units away to blink up to 38 units, or 85 for a Phase Leaper. Blink recharges in 18 seconds. Hookbills use the boarding rules above on ships only. Spire Anchors and Gravity Snares recover Alloy from nearby wrecks. Six crystal hits within a rolling two-second window trigger a burst. This side has two cruisers with four plasma lances: the Ravager, and the quicker Widow. Nine capital ships can be built: Tide Sovereign, Sun Lance, Orchid, Dread Maw, Thorn Cathedral, Brood Ark, Eclipse Gate, Basilisk and Obelisk. The last two stand taller than they are wide: the Basilisk has the thickest hull, and the slow Obelisk recharges the shields of ships near it. Orchids and Dread Maws keep a wing of eight Gliders and the slower Brood Ark twelve; each Wasp Queen keeps two. The Eclipse Gate carries more of its strength in shields.

All factions use Alloy and Flux for ships. Laboratories supply Data. Extractors and siphons harvest Alloy and Flux. Hover over a structure or its build button for details. During placement, a solid cyan outline shows the combined build area. Dashed red lines mark excluded ground. Extractors and siphons highlight eligible fields. Placing, hovering over or selecting a defense shows the current firing range or support radius, including upgrades. Friendly ranges are cyan, enemy ranges red, and placement previews follow build validity. Close research with the pinned Close button, Escape or a click outside.

Each has a fighter, bomber, corvette, frigate and capital ship. The capital ship needs the Capital Drydock's second upgrade. Completed player capitals wait in reserve. Choose Warp in or press 0, then pick a location. In Waves, the capital joins the next timed drop at that location.

### Sub-factions

Pick one with your faction. It adds a passive, a commander ability (`R`, costs Flux) and a specialist ship bought with Alloy and Flux.

Some branches also build their own version of the main buildings: the Line Navy and Fleet Engineers have a keep for a Command Nexus, and the Zealot Order and Silent Blades a bladed Command Nexus, Shipyard and Capital Drydock. The difference is in looks only.

| Sub-faction | Passive | Ability | Ship |
|---|---|---|---|
| Line Navy | Stronger armour and guns | Planetary defence gun | Flak Barge |
| Black Ops | Idle cloak | Blackout | Siege Barge with nuclear torpedoes |
| Colonial Militia | Cheaper ships with less hull | Breakthrough | Minelayer |
| Fleet Engineers | Self-repair | Deploy repair field | Field Tender |
| The Zealot Order | Stronger beams | Fervour | Spire Anchor |
| The Artisans | Shield and hull bonuses | Sanctuary | Mender Bloom |
| Vassal Swarm | Cheaper ships with weaker shields | Swarm surge | Gravity Snare |
| Silent Blades | Faster camouflage | Ambush | Phase Leaper |

Specialist ships come from the Capital Drydock. A cloaked ship is only seen from close by.

**Point Defence** towers carry two miniguns that spin up on fighters and bombers. Their upgrades add a faster spin, missile interception and armour-piercing rounds.

**Warping in large ships.** Frigates, capital ships and other large ships do not leave the shipyard. When one is finished, press `0` (or its Warp in button) and click the map or minimap where it should drop out of light speed. It arrives 2.5 seconds later, visible to everyone, and cannot arrive close to an enemy base. Computer players still launch theirs from the shipyard.

**Acceleration Ring** (`\`, 400 Alloy and 150 Flux, needs a Shipyard, up to four). Your ships that fly into it are thrown to its exit and fire faster for four seconds after they land. Select the ring and right-click to place the exit, up to 420 units away. Right-click the ring with ships selected to send them through. It throws one group every eight seconds, needs power, and will not throw ships into an enemy base. Computer players do not build it.

**Edge of the battle area.** It stays invisible until the pointer is near it or an order goes past it. Ships stop there.

## Tech tree and balance editor

Open **Settings → Open designer**. The first tab shows, for each faction and sub-faction, what every building, ship and technology needs and what it leads to. The second tab charts unit stats and lets you change them as percentages, for everything, one faction or one unit.

Use **Download balance.json** to save your changes. Load the file under **Settings → Balance file**. In online games the host's file applies to everyone. The tutorial always uses standard values.

### Ship and building sizes

Open **Editors → Ship and building sizes** to see everything side by side at its true size and change each one from 25% to 300%. Buildings have a size for each faction. Sizes are saved in the browser and used in every new match you start. In online games the host's sizes apply. A larger ship keeps its hull, guns and range, but is easier to hit and needs more room. **Copy sizes and notes** gives the list as text.

The **Grid size** slider, there and in the toolbar along the top of the battle screen, sets the distance between the battlefield's grid lines.

## Online multiplayer

Choose **Multiplayer**, enter your name, and select **Create game**. Games are unlisted by default. Use **Copy invite link** to share a private game or select **List publicly** before creating a room. Guests open the link, enter a name and select **Join invited match**, or choose **Join** beside a public game.

Hosts and guests share one lobby with the same start chart, rules, player slots, ship appearance and chat. Use the color dropdown to choose a named swatch. Everyone can change the game type, map, rules, slot assignments, factions and AI fleets. Selecting a custom map shares that map with the room. The **Map size** setting in solo Skirmish, Fleet Battle, Waves and multiplayer scales both dimensions, starting positions and resource locations from 75% to 175% in 25% steps. At 100% the original map is unchanged. Unit sizes, ranges and deposit amounts stay fixed. Set unused slots to AI or leave them open. Players customize their own fleets and ship appearance. Use **Ready** to signal that your choices are final. Everyone can see the votes. Match settings, fleet changes and joins or departures clear all votes. Chat and ship appearance changes keep them. The host can start without waiting for votes. Ownership transfers if the creator leaves the lobby. An active match continues independently of the creator.

Choose **Planet / Randomized** in solo or multiplayer setup to generate a world. The preview shows the full planet. Use **Reroll planet** to try another without changing gameplay randomness. In multiplayer, anyone can reroll. Everyone sees the new preview and ready votes reset. Orbit is still a separate choice.

In **Fleet Battle**, expand your own fleet to edit squads. Your last selection returns automatically for each faction and sub-faction pairing. Enter a name and choose **Save preset** to keep a snapshot. Choose a saved name and **Load** to use it, or **Delete** to remove it without changing your current fleet. Saving under an existing name asks before replacing it. Each match still enforces its own points, ship and unit limits. Guests can use built-in ships only.

In either multiplayer mode, expand **Ship appearance** to preview a ship, choose hull paint, roll a **Random model** or restore the **Original model**. Each choice applies to that built-in ship type across your presets. Other players see the same look in battle. Cosmetics leave stats, hit detection, cost and weapons unchanged. Presets and appearances are saved in this browser for this site.

Keep the tab open. A brief interruption can reconnect for up to 30 seconds using the existing game state. Refreshing loses that state. After departure, the player's units receive no more orders. If the game versions differ, refresh before joining.

Saves are browser- and site-specific. Use the editors' text export and import tools to move designs, maps and galaxies from the old file version. Galaxy conquest now offers campaign export and import. An older version without campaign export cannot transfer that progress automatically. Import balance files in Settings.

## Ship and weapon editors

Move the camera with WASD, turn it with Q and E or a right-drag, and zoom with the wheel. The buttons under the ship jump to fixed views, start the turntable, or fire the ship's guns at a target and show the damage per second.

Every editor has undo and redo (Ctrl+Z, Ctrl+Y), a bar with Save and **Save as new** that stays in view, numbers you can click to type, and sliders that reset on a double-click. The ship builder's bar compares the design with the stock ship. In the map editor, drag a start or field to move it with its mirrored copies, and right-click to erase.

The Concept hangar shows every hull and building, and names the branches that have a building to themselves.

The ship builder offers 18 hulls, 17 wing styles plus wingless flight, a second set of wings, prows, fins, towers, 11 paint choices and up to eight engines. Open a design dropdown and hover or use the arrow keys to preview a part. Click or press Enter to apply it. Escape or clicking away cancels the preview. Weapon choices show the resulting ship cost.

Use the padlock beside a slider to preserve its value during **Random shape**. You can still adjust a locked slider by hand. Individual locks stay with the draft until you load or import another ship.

In battle, **Line brightness** beside **Transparency** dims ship and structure rings, range indicators and rally lines. The browser remembers the setting independently of panel transparency.

The weapon creator can set a firing arc and burst rhythm, specialise a gun against fighters, capital ships or structures, and add jamming, shield drain or shots that pass through targets.

## Local development

Install Node.js 24 with npm and Python 3.12+ on the development machine. From the project root run

```sh
npm ci
python build.py
npm test
npm start
```

Visit [localhost](http://localhost:3000/) in two browser windows. Rebuild and restart after source or data changes. Python only runs at build time. The server serves the game and designer from `dist/` and keeps the generated server rules private. To regenerate game data edit `tools/make_data.py`, run it and rebuild.

For optional browser checks with Chrome installed, run `npm install --no-save --package-lock=false playwright-core@1.66.1`, then `node tools/smoke.cjs`, `node tools/smoke.cjs fleet` `node tools/editor-smoke.cjs`, `node tools/profile-smoke.cjs` and `node tools/admin-smoke.cjs`. They launch temporary headless Chrome profiles with software WebGPU.

## Installing it as an app

On the HTTPS address, choose **Install app** in the main menu, or in Chrome's own menu **Install app** or **Add to Home screen**. On an iPad or iPhone use Safari's **Share → Add to Home Screen**. The app is the same game with its own icon and the whole screen: it still loads from the server, so it needs the connection and is always up to date.

## Server admin

Open **Server admin** from the main menu over HTTPS or localhost. Settings are saved in the git-ignored `server.yaml` beside the server. Set `STARFALL_CONFIG` to choose another file. On first launch the server imports `HOST`, `PORT` and `ORIGIN` from the environment or legacy `.env.starfall`. The first origin becomes the external address and the others become aliases. After that, edit the YAML or use the menu.

On a fresh installation set `STARFALL_ADMIN_PASSWORD` for the first launch to enable administration. Only a salted password hash goes into YAML. To reset it, stop the service, back up the YAML, and initialize a fresh configuration with the new password and desired network settings. Protect the YAML file and restrict admin access at the proxy. The admin session stays in memory for up to ten minutes.

- **Save settings** writes the bind IP, port and external address for the next start. Use `0.0.0.0` for all IPv4 interfaces. A bare public hostname defaults to HTTPS. The external origin is allowed for room creation and WebSocket upgrades and supplies the base URL for invite links. Add other permitted origins to the YAML `aliases` list.
- **Restart** saves the settings, closes every room and relaunches the game under its Node supervisor. Update your proxy upstream if the listener changes. For recovery, edit the YAML on the server and start Node again.
- **Update and restart** runs `git pull --ff-only`, builds with Python, checks module loading and then restarts. Use a trusted upstream and a checkout with noninteractive Git access. Conflicts or build errors stop the restart. A successful pull may have changed files on disk even if the build fails. Install new dependencies separately when needed. The runtime Docker image has no Git checkout or Python, so deploy a new image for container updates.

**Log** (shown once you sign in) lists what went wrong, newest first: script and graphics errors from players' browsers, tabs that crashed, lost connections, desyncs, held-up matches and server crashes. Open an entry for its details, or choose **Download** for a text copy.

The log is written to the git-ignored `logs/starfall.log` beside `server.yaml`, 2 MB at most plus one older file. Read it on the server with `node tools/logs.cjs --problems`. When a match breaks, its setup and every order are saved next to it as `match-*.json`; the last ten are kept. The log holds player names, room ids, browser versions and graphics card names. It leaves out network addresses, chat, invitation secrets and passwords.

### Performance measurements

Every browser measures how smoothly the game runs and sends a short summary to the server twice a minute: frame times, how the work was divided, what was on screen, and the kind of device. No names, rooms or chat are included. It is on by default; a player can switch it off in **Settings**.

**Settings → Run speed test** draws one fixed battle from three distances, then again with parts of the picture left out, and saves the result with the rest. It takes a minute or two. Run it before and after a change to compare them.

**Settings → Draw ships as pictures** is a trial for the Low and Medium settings. Each ship is drawn once in detail from 48 directions when it first appears, and the battle then shows the nearest picture instead of the solid model. Ships close to the camera stay solid. It is off by default, and the speed test measures it either way.

Measurements go to the git-ignored `logs/profile.jsonl`, 20 MB at most plus one older file. Choose **Download performance data** in Server admin, then sum the file up with `node tools/profile.cjs starfall-profile.txt`. On the server itself, `node tools/profile.cjs` needs no file.

### Reading the data from another computer

1. In Server admin choose **Create read-only key** and copy the key. Only its hash is stored, in `server.yaml`. The key reads the log, the performance data and the server's status; it cannot change anything. Creating another one replaces it.
2. If a proxy asks visitors to sign in, let it also accept the same key as a bearer token. In NetBird: edit the service, **Authentication → Header Auth → Bearer Token**. NetBird removes that header before the game sees it, so the tool sends the key to the game in a second one, `X-Starfall-Key`.
3. Put the address and key in the git-ignored `.env.remote` as `STARFALL_URL=https://…` and `STARFALL_KEY=…`.

Then `node tools/fetch.cjs` fetches everything and sums it up. `node tools/fetch.cjs profile --device android` and `node tools/fetch.cjs log --last 100` narrow it down. Copies are kept in `logs/remote/`.

Player names, faction, sub-faction, available color, match title, listing preference and host rules are remembered per browser origin. Room secrets and admin credentials are excluded from player storage.

## Deploying the website

For a PC behind a TLS proxy, set the external address to the public HTTPS origin even when the proxy forwards to HTTP.

Build the Dockerfile and run one long-lived instance. Set `ORIGIN` to the exact public HTTPS origin without a trailing slash. Example for a reverse proxy on the same host

```sh
docker build -t starfall:release .
docker run --name starfall -v starfall-config:/config -p 127.0.0.1:3000:3000 -e STARFALL_ADMIN_PASSWORD -e ORIGIN=https://play.example.org starfall:release
```

Replace the example origin with your domain. Route the whole site including WebSocket upgrades at `/ws` to port 3000. Terminate TLS at the proxy, use a socket timeout longer than the 10-second heartbeat, and limit request rates at the edge. The container accepts `PORT` and binds to all interfaces inside the container. Direct Node runs default to loopback and HTTP for development. Use HTTPS for remote WebGPU players. Static hosting alone cannot run the match service.

Check `/health` for the build ID, live rooms, disconnects, stalls, desyncs and peak tick delay. Rooms live in process memory. Avoid autoscaling, sleep and automatic restarts during matches. On Linux send `SIGUSR2` to stop new admissions and drain rooms before swapping images. Keep the previous image and environment available for rollback. Restarting drops active rooms. CI builds and tests the app without publishing it.

The server assigns players, freezes settings and sequences commands. Browsers simulate the world and compare hashes. This supports casual play and does not enforce competitive anti-cheat. Before public rollout, test on separate networks, verify long games on real devices, and size the service for expected load.

## Fleet battle customisation

On the Fleet battle screen you can choose the ships each side brings, including your own designs, and have every ship start with tier I, II or III upgrades. A fleet cannot exceed the unit cap, and capital and specialist ships have the same limits as in a normal match. A side left on the standard mix gets the usual balanced fleet.

## Sound

The original score is five pieces for synthesized piano, violin, cello and strings. Each starts quietly and fills out, and combat brings in drums and faster pieces. Volumes are under Settings and in the pause menu. Sound starts at your first click or tap.

### Controls

Mouse and keyboard controls are listed in the game (`/` shows them). **Ping** in the top bar, or `-`, marks a spot on the map or minimap for everyone on your team. On a touchscreen: tap to select, tap the ground to move, tap an enemy to attack, drag to pan, pinch to zoom and twist to rotate. **Box select** drags a selection box.

## Tablets

Open the HTTPS site in a WebGPU-capable browser. A plain `http://` address on your network will not work, because browsers only allow WebGPU on secure pages and on localhost. Older Android devices use Chrome's WebGPU compatibility mode (Chrome 146 or later), on Low graphics unless you choose otherwise. Graphics start on Low or Medium on touch devices and can be changed in Settings.
