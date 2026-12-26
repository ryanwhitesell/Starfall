# The closet: Lumen Concord, Hollow Dominion and Rustfang Corsairs

This branch is the whole game as it was on 26 December 2026, just before these three factions were taken out of `main`.
It still builds and runs: `python build.py`, then `node tools/start.cjs`.

| What | Where |
|---|---|
| Factions, sub-factions, commander abilities, ships, weapons, upgrades | `tools/make_data.py` (source), `data/*.json` (generated) |
| Ship models | `src/meshes.js` |
| Building models | `src/fleet/stations.js`: `NAVY.concord`, `NAVY.corsairs`, `BROOD.dominion` |
| Building finishes and sizes | `src/fleet/store.js` |
| Data doctrines | `src/tech.js` |
| Tutorial and default galaxy that use them | `src/tutorial.js`, `src/editors.js` |

To bring one back, copy its parts from here into `main` and run `python tools/make_data.py`, then `python build.py`.
