# Starfall concept fleet

[Open the portable hangar](Starfall-Concept-Hangar.html) · [Review all 84 designs](review/CHECKLIST.md) · [Assembly manifest](review/manifest.json)

## Human Navy revision

[Six close-up renders](review/navy.png) · [Human ships only](Starfall-Concept-Hangar.html#human)

All 48 human recipes now use angled, layered armor and a different arrangement of weapon housings, bridge equipment or side pods by hull. The capital pass preserves the parallel barrels on H35, the eight openings on H31 and the open frame on H32. Paired identification stripes, dark gaskets, flank trusses, recessed optics and engine collars are part of the mesh. New fixed gun housings are cosmetic. Fitted weapons still use the existing combat sockets and costs. The ship creator, match renderer and offline gallery use the same hull recipes.

The latest visual pass still flags H07, H12 and H28. See the checklist for the specific differences. The figures in the earlier performance table are historical. On the same SwiftShader benchmark the naval revision measured 853.74 ms mean for 96 ships (68,712 triangles) and 1,348.21 ms for 482 (191,592 triangles). The larger fleet drew about 17% more triangles than the initial concept pass. This is a software renderer, so real GPU performance remains unverified.

## Local review

Open Starfall-Concept-Hangar.html in a WebGL2 browser. Everything needed for the gallery, including the artwork, is embedded. Search by name or ID, click a ship, drag to rotate and scroll to zoom. Use the power and fire controls to illustrate exhaust and discharge positions. The gallery exports favorites and a design JSON file. To bring a design into the game, paste the contents of its JSON file into **Editors → Ship builder → Export / import as text** and click **Import**. The standalone preview shows the primary weapon. The game handles all individual sockets.

For the game on an existing checkout with dependencies installed, run these commands from the project directory. The temporary loopback listener leaves the configured server and credentials alone.

```powershell
python build.py
node -e "require('./server.cjs').createServer().listen(3107,'127.0.0.1')"
```

Visit [the preview](http://127.0.0.1:3107/) in Chrome or Edge with WebGPU. Use Ctrl+C to end this preview. A clean checkout also needs Node.js, Python 3 and `npm ci` before launch. The normal configured launcher is `Start Starfall.cmd` or `node server.cjs` after building. The configured server reads its files at startup. This work has not restarted it.

Use **Editors → Concept hangar** to select a hull, then rotate with right-drag. Choose H29 and try H38 and H47. Click a numbered socket or use its keyboard-accessible picker. Optional mounts can be emptied. Primary weapons are required. Use Refit to carry compatible parts to another blueprint. Selecting a new card starts a fresh design. Save, then choose the matching faction in a solo Fleet Battle. Custom designs also appear in that faction's production panel. Multiplayer uses the 43 new defaults and lets players change paint and propulsion. Edited combat designs stay in solo play. The server rejects blueprint loadouts at match start.

## Scope and evidence

| Batch | Comparison | Result |
| --- | --- | --- |
| H01–H12 | [Human studies](review/H.png) | Twelve hulls, including the side tank, truss and carriers |
| H13–H24 | [Human overhead](review/D.png) | Twelve hulls including crane, silos, clamps and split prows |
| H25–H36 | [Capital ships](review/E.png) | Twelve hulls including a charge channel, eight hangar bays and triple axial apertures |
| H37–H48 | [Propulsion](review/F.png) | Twelve complete ships and twelve swappable drive assemblies |
| A01–A12 | [Violet](review/A.png) | Twelve ceramic designs with curved shells, vanes and suspended cores |
| A13–A24 | [Blackthorn profiles](review/B.png) | Twelve blade and cage constructions |
| A25–A36 | [Blackthorn overhead](review/C.png) | Twelve more hulls with ribs, hooks, open keels and spear fans |

Every comparison row shows the original, overhead model and oblique model. I visually inspected the seven contact sheets and revised the meshes over several passes. **69 reviewed, 15 need further visual work, 0 missing.** The checklist describes remaining differences by ID. A sheet review covers silhouette and visible assemblies. It does not establish exact fidelity from every camera angle. Depth and hidden surfaces are inferred. [Creator capture](review/builder.png) and [gameplay capture](review/match.png) show WebGPU rendering. The offline renderer uses separate lighting and materials.

The 84 blueprints reuse existing combat classes. 22 Human Navy and 21 Alien Conclave defaults use the new meshes. All 24 legacy units remain available. The original [reference gallery](concepts/Fleet.html), [draft viewer](Starfall-Hangar.html) and draft builders are preserved. Each manifest entry records the reference tile, recipe, scale, assigned unit if any, fallback class, visual features, material family, rest sockets, propulsion and triangle counts. Dimensions use +X forward, +Y up and 52 model units per gameplay radius.

## Engineering checks

- Built with `python build.py`. Regenerate the separate gallery and reports with `python tools/hangar.py`, `node tools/manifest.cjs` and `node tools/proof.cjs`. Browser checks use playwright-core and installed Chrome.
- `node --test tests/*.cjs` passed 47 tests. All 84 near meshes have unique geometry hashes. Far, intermediate and near geometry are finite. Average triangles per hull were 856, 4,977 and 13,497 respectively. Maximums were 2,492, 10,066 and 30,900.
- Tested 1,008 hull/drive combinations at distance with enlarged, mirrored drives. H29, H31, H36, A08, A24 and A31 also exercised all twelve drives up close. Bounds tests detect invalid output, not every possible physical overlap.
- Checked legacy save round trips, invalid fittings, removed mounts, cost reconstruction, a rotating gun muzzle, rack projectile origin, burst, cooldown, damage and interception. Two copies of a saved custom fleet produced matching simulation hashes over 3,600 ticks.
- Chrome checked 108 viewer entries and seven sheets with no WebGL errors reported. The game smoke modes are `node tools/smoke.cjs yard`, `node tools/smoke.cjs fleets` and `node tools/smoke.cjs fleet`. The yard check clicked a live hardpoint, saved and reloaded an H29 with H38 propulsion and a swarm launcher, cancelled an H47 hover, exercised a slider lock and launched the saved design into a solo fleet. Multiplayer checks cover readiness resets, sharing settings, presets, rejoining, reconnecting and agreement on a winner.
- The ship shader mistakenly used the livery and serial number as homogeneous transform components. Correcting that prevented stretched geometry across the viewport. Replaced GPU buffers are destroyed. Unused saved designs are discarded between setups. Chrome confirmed the mesh count stayed constant over four alternating H39/H46 swaps and both animated assemblies submitted visible instances. No long-duration GPU heap trace was taken.

## Limitations

The material and surface details are procedural. The original illustrations have more handcrafted variation. Equipment rules use faction, class, socket and weapon restrictions with the existing price formula. There is no continuous collision solver or separate reactor simulation. Extreme settings can place pods, weapons and armor through each other. Some fixed structural barrels remain visible after a weapon swap. Human turrets pivot on firing and drivers have a recoiling muzzle. The other fittings use fixed geometry. Exhaust follows mount vectors, with different power responses for braking and maneuvering jets. H39 nozzles turn with bank and H46 impellers rotate in the game. The portable viewer shows these assemblies at rest. Full edited loadouts need authoritative validation before online use.


## Performance

`node tools/concept-bench.cjs` runs the built client with a fixed seed, human and alien fleets, a 960 × 540 viewport and SwiftShader. Each sample covers 12 frames at distance 900 after two simulated seconds. The requested caps of 100 and 500 yielded 96 and 482 ships. The measurements below use the last full fleet pass before adding H39 and H46 moving assemblies. Those two alternative drives were not fitted to the default fleets.

| Units | Build | Mean frame ms | p95 ms | Scene CPU ms | Simulation step ms | Triangles |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 96 | Original | 4439 | 5147 | 0.63 | 0.47 | 72,342 |
| 96 | Concept | 697.52 | 761.9 | 0.35 | 0.40 | 61,180 |
| 482 | Original | 6531 | 7623 | 0.54 | 0.97 | 215,580 |
| 482 | Concept | 1154.81 | 1381.6 | 0.52 | 0.93 | 163,736 |

These are software-rendered frame times. Hardware FPS and long-session GPU memory use remain unmeasured. The baseline included the transform defect, so the timing improvement combines several changes. Near meshes include the fittings, mid-distance meshes reduce plating and rib subdivisions, and distant meshes omit small fittings. No gameplay timers depend on these visual levels.


## The authored fleet

The 43 human and alien ships now wear hulls authored in `src/fleet/`, not the blueprint recipes above. The other 41 blueprints and the 24 legacy units are unchanged.

- `kit.js`, `human.js` and `alien.js` hold the geometry at three levels of detail. `design/fleet/build.py` bundles the same files into a separate viewing page.
- `hull.js` packs vertices and bakes shading. `store.js` builds hulls in background workers and shows a coarser level until the finer one is ready.
- `shader.js` is the fleet's own material shading. `guns.js` turns turrets, recoils each barrel, heats muzzles and charges spinal guns and alien emitters. It never writes to the simulation.
- `src/sockets.js` lists every muzzle and is generated: run `python build.py` then `node tools/sockets.cjs` after changing a hull, and build again. A test fails when it is out of date.
- Guns of a battery fire in turn, from the muzzle that can see the target. All clients choose the same muzzle.
