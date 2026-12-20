# Starfall Reach web multiplayer plan

Baseline reviewed at `8fde047`. The repository now includes a hosted client and Node.js room service. See [the deployment instructions](README.md#deploying-the-website) for setup. The findings below describe the original checkout. Public rollout, cross-network load testing and rollback validation remain operational steps.

## Player experience

Open the HTTPS site in a WebGPU-capable desktop browser, enter a display name, and choose **Create game** or **Join game**. A creator can copy an invite link or list the game publicly. An invite opens the correct lobby after the name prompt. Players choose teams and fleets, chat, and play. Nobody installs software, enters an IP address, opens ports, or runs a server.

Keep tutorial, solo modes, editors and the balance designer. Show a useful compatibility screen if GPU initialization fails. If multiplayer is unavailable, offer Retry and keep solo play accessible.

## What the repository already provides

| Area | Finding | Decision |
| --- | --- | --- |
| Build | `build.py` validates data and bundles JavaScript into two tracked HTML files. `.github/workflows/build.yml` uploads them as artifacts. No native client target appears in this checkout. | Keep the build step in CI. Publish a website and retire the file download workflow. |
| Connectivity | `tools/relay.py --web` already serves HTML and lists matches. In `src/net.js`, a failed discovery request can lead to the manual IP flow. | Replace both relay modes with one hosted session service. Remove the fallback. |
| Match ownership | `createSession` gives the host browser a connection per guest. It assigns slots, checks commands and broadcasts turns from `net.frame`. | Give every browser one connection to its room. The creator retains lobby controls only. |
| Simulation | Browsers run three steps per 100 ms turn. Guests buffer turns. The host checks acknowledgements and compares state hashes every 30 turns. | Preserve deterministic simulation, including `src/dmath.js`, and reuse the guest playback path for everyone. |
| Persistence | `src/state.js` and `src/designer.js` use local storage. | Choose the permanent domain before launch. Test export and import for existing file users. Their saved data will not automatically follow them to HTTPS. |

## Recommended architecture

Run one long-lived Node.js service with a maintained WebSocket library behind an HTTPS endpoint. Serve the built site and API on the same origin. Start with one region and in-memory rooms. This removes the standalone relay and its launcher. The operator still runs a backend that owns room state and creates the ordered turn stream. Static hosting alone cannot do that.

The service runs no rendering or world simulation. This keeps the first release suitable for casual matches. It cannot independently verify combat outcomes or prevent a modified client from seeing hidden information. Defer ranked play and full server simulation. A process restart ends active rooms, so drain matches before deployments.

### Proposed session contract

1. **Discover.** `GET /api/rooms` returns public, joinable rooms with mode, occupancy and build. `POST /api/rooms` allocates a room and a one-use creator credential. Default to unlisted rooms with a random invite secret in the URL fragment. Keep creator credentials out of links.
2. **Connect.** Open `/ws` over WSS. Send room ID, name, build, protocol version and applicable credential in the first message. Reject incompatible, full, expired and started rooms with distinct messages. Bind permissions and slot to the connection. Return a lobby snapshot and a private resume token.
3. **Configure.** Accept settings and start requests only from the owner. Validate each player's own faction, sub-faction and fleet. Freeze one seed, map, balance, AI configuration and roster at start. Wait for every player to acknowledge loading before turn zero.
4. **Play.** Queue validated commands by server arrival order. Every 100 ms emit a numbered turn, even if empty. Apply commands only on the first step. Remove the creator's local command shortcut. Measure input delay before tuning the existing three-turn buffer.
5. **Recover.** Validate monotonic acknowledgements against sent turns. Pause at the existing 25-turn lead limit. Retain at least 60 seconds of turns for a proposed 30-second reconnect window. Resume an intact simulation from its last completed turn, accounting for partially processed turns. A full reload loses world state and requires a future snapshot feature. Explain this in the UI.
6. **Resolve failures.** Transfer lobby ownership on departure. During play, after the grace period, broadcast a turn-indexed departure that leaves the slot idle and removes it from acknowledgement checks. End when no humans remain. Compare hashes at identical turns and stop on disagreement with a match ID and turn for diagnosis. Expire abandoned rooms and clear tokens on closure.

## Delivery sequence

| Change | Work | Ready when |
| --- | --- | --- |
| 1. Establish a baseline | Record fixed-seed skirmish and fleet command fixtures. Extract shared command, lobby and fleet validation from `src/net.js` into pure functions consumed by the browser bundle and service. Extend the build fingerprint to cover all gameplay data, including maps, and version the wire protocol separately. | Replaying fixtures gives identical hashes before and after extraction. Changing map data invalidates compatibility. |
| 2. Ship a staging site | Add an output directory to `build.py` for `index.html` and the designer. Update links and CI. Add the service, health check, public list, private invites and lobby controls. Use a local development command for the same routes. | Two fresh browser profiles on separate networks can join by link and by listing. An outage never prompts for an address. |
| 3. Move the match clock | Implement the room lifecycle above. Split browser transport, lobby UI and turn playback out of `src/net.js`. Keep the simulation step interface stable. | Two to eight browsers complete both modes with matching hashes. Closing the creator's tab in a three-player match lets the other two continue after the grace period. |
| 4. Prepare production | Validate socket origins, message schemas, sizes, rates and queue bounds. Limit rooms and idle connections. Render names and chat as text. Track room counts, tick delay, stalls, disconnects and desyncs without logging secrets or chat. Test save migration and add missing export/import controls. | Invalid commands cannot affect another slot. Slow clients, stale tabs, duplicate joins, disconnects and service restarts have tested outcomes. |
| 5. Cut over and clean up | Deploy client and service together. Revalidate HTML on navigation. Stop new admissions before draining old rooms. Keep the prior tested deployment for rollback. Replace README launch instructions and CI artifact-only delivery. | A fresh visitor can finish a match on the production URL without any local tooling. Verify a rollback on staging. |

### Removal checklist after staging passes

- Delete `tools/relay.py` and `Start the relay.bat`. Remove port 7777, stored host addresses, IP forms, relay routes, per-guest host sockets and file-mode multiplayer instructions.
- Stop tracking generated root HTML once CI builds and publishes from a clean checkout. Ignore build output. Keep `src/template.html`, `src/designer.html`, data tools and Python build validation. Preserve the in-game Relay objectives that earn Data.
- Check repository release settings separately for legacy downloads or external packaging jobs before archiving anything. No such jobs appear in the reviewed workflow.

## Launch checks

Run protocol tests in CI with simulated sockets and a controllable clock. Include simultaneous final-slot joins, unauthorized settings changes, oversized fleets, missing readiness, impossible acknowledgements and room isolation. Use real WebGPU devices for browser acceptance.

Before opening public listings, run a 30-minute eight-player match and a separate match with humans and AI. Exercise custom maps, balance files, large fleets, background tabs, latency and temporary network loss. Require matching hashes, no duplicate commands and bounded queues. Measure concurrent room capacity on the chosen host before setting admission limits. Keep the site invite-only until these checks pass.
