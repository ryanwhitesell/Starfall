# Starfall overnight build | Concept fleet and modular ship creator

Work autonomously in the Starfall repository. Implement this brief, run the game, inspect the results, fix problems, and leave a working local build and a standalone review gallery. Make reasonable design decisions without waiting for routine preference questions. Use the available session for actual work. Save progress after each batch so another session can resume. Do not push, deploy, restart the live server, change credentials or overwrite personal work.

## What the player should get

Open the hangar, choose any one of 84 illustrated designs, rotate a detailed 3D ship, send it to the creator, swap propulsion, change individual weapon mounts, save, reload, and fly that exact design. Give the 22 Human Navy and 21 Alien Conclave ships distinctive art-directed defaults. Preserve the 24 legacy ships, existing match balance, ship IDs, saves, presets, custom designs and multiplayer compatibility. The 84 designs are selectable visual blueprints, not 84 extra combat classes. Keep the original artwork and current draft models available for comparison.

## Start with the actual images

Use concepts/Fleet.html in this repository. It contains all seven original PNG sheets embedded as base64 data URLs in CSS rules for classes H, A, B, C, D, E and F. Read the gallery first and use its source images for visual comparisons. The original filenames below identify the source sheets if separately available.

Each sheet has three columns and four rows. Read left to right, top to bottom. Locate files by these unique filename prefixes.

| IDs | File prefix | Reference |
|---|---|---|
| H01-H12 | exec-c92c58cf | Human three-quarter views |
| H13-H24 | exec-1a4fd214 | Human overhead combat and support hulls |
| H25-H36 | exec-01d6fde7 | Human capital ships |
| H37-H48 | exec-49718dc1 | Human propulsion studies and their complete hulls |
| A01-A12 | exec-acdea089 | Violet organic alien fleet |
| A13-A24 | exec-d2dd0999 | Blackthorn side and oblique profiles |
| A25-A36 | exec-b24d867c | Blackthorn overhead silhouettes |

Visually inspect all seven sheets before assigning ships. If the PNGs are missing, read the embedded gallery images. Preserve the gallery's per-row framing where borders vary. If neither source is available, continue the engineering work and clearly flag visual matching as blocked. Do not substitute the old draft viewer as the reference. Keep absolute local paths out of runtime code.

Create a manifest mapping every concept ID to its reference, geometry recipe, named ship if assigned, scale, materials, mount types and default propulsion. For each design record three distinctive visible features. Match the outline, length-to-width ratio, dominant masses, gaps, bow, stern and engine placement first. Infer depth and unseen surfaces consistently. Do not assume different images are views of the same ship. Do not reuse the same mesh with different names, colors or small appendages to claim coverage.

## Implementation order

1. Inspect git status, build.py, src/fleets.py, meshes.js, fleet-models.js, editors.js, ship-pickers.js, appearance.js, scene.js, render.js, shaders.js, fx.js, tech.js, sim.js, protocol.js, net.js, server.cjs, existing viewer files and tests. Preserve untracked design and concept work. Establish baseline build, frame times, mesh costs and tests.
2. Prove the complete workflow early with H29, H31, H36, A08, A24 and A31. Use H38 and H47 as contrasting engine swaps. Verify one physical weapon swap through combat. Compare overhead and oblique renders against the artwork, correct weak matches, then reuse the successful construction techniques.
3. Complete the whole catalog in batches. Prioritize human capital ships and all propulsion options, then both alien families, then remaining hulls. Cover all 43 named defaults. Keep a per-ID checklist in a project progress file. Do not stop after the proof models.
4. Integrate all creator features, run visual and gameplay checks, optimize and package. If time runs short leave each completed batch usable and report missing IDs precisely.

## Art direction and geometry

Use true 3D geometry visible from every angle. No concept-image billboards, pasted screenshots, flat cutouts, or generic procedural replacements. The overhead game camera is the primary view. Also finish the sides, underside, exhaust cavities and rear. Follow the game's +X forward, +Y up convention. Keep the gameplay origin and radius stable when changing modules. Never let a tiny antenna shrink a battleship.

Human ships should read as constructed machines. Use tiered chamfered armor, reinforced structural spines, deep recessed channels, dark exposed trusses, pipes with believable connections, panel breaks, access doors, bolted plates, radiator banks, missile cells, flight decks, hangar mouths with illuminated interiors, recessed bridges, tracking turrets, docking rails and shielded engine plumbing where the art calls for them. Use tiny windows and maintenance markings to establish capital scale. Retain gunmetal with stencils and amber lamps, patched olive with hazard stripes, and white/navy parade finishes. Preserve team readability. Avoid uniformly scattering noise over every surface.

A01-A12 need flowing shell plates, continuous curved seams, luminous channels, pearl or violet ceramic surfaces and suspended mechanisms. Blackthorn needs long tapering serrated blades, curved silver or black-bronze armor, dark negative space, fine internal trusses, tension filaments and restrained emerald lights. Keep their structures distinct even in silhouette. Support pearl/gold, crimson chitin, cyan/violet and angle-dependent iridescent teal finishes.

For every ship build three levels of detail: large structural forms, functional assemblies, and fine surface treatment. Use geometry for profiles and deep recesses, instanced or batched parts for repeats, and shader or atlas detail for tiny fasteners, wear and numbers. Detail must retain the meaning of the reference. H29 should visibly charge along its spinal channel. H31 should have eight readable recessed bays. H35 should show three axial gun mouths. A31 should retain layered hooked plates. A36 should retain its layered spear fan.

## Propulsion is a selectable physical assembly

Provide all twelve drive families in a labeled visual picker with thumbnails and source IDs. Each H37-H48 ship should also exist as its own complete default design.

| ID | Physical design |
|---|---|
| H37 | One oversized fusion bell on a narrow reinforced neck |
| H38 | Twin outward-canted nacelles on swept pylons |
| H39 | Four articulated corner pods with swiveling nozzles |
| H40 | Open copper induction ring surrounding the aft spine |
| H41 | Flush continuous ribbon exhaust along a stealth wedge |
| H42 | Inboard braking jets inside a twin-hull channel |
| H43 | Distributed maneuvering jets along both flanks |
| H44 | Asymmetric heavy booster with structural counterbalance |
| H45 | Pulse plate on extended shock-absorber struts |
| H46 | Twin recessed dorsal gravity impellers |
| H47 | Forward-mounted outriggers firing aft along clear side lanes |
| H48 | Open forked stern with an exposed plasma acceleration trench |

Implement named attachment sockets, local transforms, dimensions, clearance envelopes, exhaust vectors and animation pivots. Remove replaced engines and their effects. Fit adapters by hull class. Make all twelve available on human capital ships and offer scaled or stylistically adapted versions on other hulls where feasible. Explain any genuine incompatibility in the picker. A drive change must alter geometry and thrust behavior visually. Include orientation, spacing, scale and mirrored placement controls within safe limits. Orient flames, glow, particles and trails using actual nozzle transforms. Distinguish forward thrust, braking and lateral jets. Keep propulsion cosmetic for existing multiplayer balance unless the existing creator's validated budget supports performance changes.

## Weapons are individually selectable

Show clickable numbered hardpoints on the live model and a matching accessible list. Highlight the selected mount, firing arc and any paired mount. Offer independent selection, optional mirrored changes, remove, reset and undo. Filter by weapon family, ship class, size, power, recoil clearance and arc. Show why unavailable choices are disabled. Show damage, range, reload, tracking, point cost and total budget changes before committing.

Human examples include autocannon turrets, flak, point defense, missile racks, nuclear tubes and spinal mass drivers. Alien examples include guided plasma, plasma orbs, crystal launchers, sweeping emitters and capital glassing beams. Fit the correct physical part to each socket. Massive axial weapons need a structural corridor. A launch rack should have cells, a turret should turn, and a driver should recoil along its bore. Weapons must fire from their visible muzzles. Verify damage, cooldown, ordnance interception, burst count and projectile origin in the simulation. Preserve existing role restrictions and rare weapon limits. Never allow a visual edit to silently grant a free combat advantage.

## Creator, storage and multiplayer

Preserve current creator functionality, including slider locks, hover previews, seeded randomization, existing custom models, paint, save/load and import/export. Add blueprint, hull components, armor, propulsion, weapons, trim and detail controls. Randomize within each fleet's design language. Locked settings survive rerolls. Hover is temporary and cancels cleanly. Preserve valid choices when changing hulls and clearly identify any mount conflicts before discarding changes. Allow reverting to the handcrafted default.

Use a versioned compact design schema with stable IDs. Existing saves must round-trip. Keep old generator versions for old seeds. Reuse one model assembly path for the hangar, creator, lobby, match and debris. Multiplayer appearance changes remain cosmetic. Combat loadout changes must use validated shared rules, account for cost, reset ready votes and appear consistently on both clients. Validate all IDs, compatibility, quantities, numeric bounds and total costs server-side. Never accept arbitrary client weapon stats, geometry or code. Keep render animation separate from deterministic simulation. If a combat customization cannot be safely synchronized, keep it in solo and visibly disable it online pending validation.

## Review and completion

Deliver an offline single-file Starfall-Concept-Hangar.html alongside the existing viewer, with searchable concept IDs, ship names, filters by faction and class, original reference next to live 3D, top-down, three-quarter, side, rear, underside, rotate, zoom, spin, wireframe, engine demonstration, weapon preview and an exportable favorites list. Include all 84 concepts and all named game ships with clear links between defaults and blueprints. Add an in-game path from the hangar to the creator. Preserve the original Fleet.html and Starfall-Hangar.html.

Generate comparison sheets for every concept with the original, overhead model and oblique model side by side. Inspect them visually. Mark each match reviewed, needs revision or missing. Correct silhouette mismatches, buried weapons, intersecting parts, clipped fins, disconnected geometry, identical engines and incorrect scale. Inspect at actual gameplay zoom as well as close range. A passing mesh test alone does not establish visual quality.

Run python build.py, node --test tests/*.cjs, relevant tools/smoke.cjs modes and additional automated checks. Test every model at every detail level, all 12 drives on representative hulls, saved design migration, locks and hover cancellation, weapon swaps and firing, invalid loadouts, two-client consistency, readiness, reconnection and sustained combat. Check browser shader errors, missing assets, non-finite geometry and memory growth across repeated swaps. Cache and dispose meshes correctly. Benchmark comparable 100- and 500-unit scenes before and after. Use lower detail at distance and retain the high-detail hangar models. Document actual measurements and any unavailable checks.

Finish with direct links to the viewer, comparison sheets and progress file, a concise coverage table, test results, unresolved issues, and exact local launch steps. Distinguish implemented, visually reviewed and tested work. Do not claim unreviewed designs match their references.
