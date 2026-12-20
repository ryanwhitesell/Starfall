// ============================================================================
// Online play through a WebSocket relay.
//
// A web page cannot accept connections, so a relay passes messages between the
// browsers (WebSocket). Either the page comes from a Starfall web server, which
// lists the open matches, or it was opened from a file and players join the
// host's IP address, where a compatible relay is running. Everyone runs the
// same simulation; only commands travel, in turns of 3 steps that the host puts
// in order ("lockstep").
// ============================================================================
const TURN = 3;                 // simulation steps per turn (100 ms)
const MAX_AHEAD = 25;           // turns the host may run ahead of the slowest player
const NET_VERSION = (() => {    // players must run the same build
  let h = 2166136261;
  const text = BUILD + JSON.stringify([DATA.ships, DATA.structures, DATA.weapons, DATA.upgrades, DATA.factions]);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
})();

// ---------------------------------------------------------------- addresses
const RELAY_PORT = 7777;
// the open matches if this page came from a Starfall web server, otherwise null
async function webMatches() {
  if (!location.protocol.startsWith('http')) return null;
  try {
    const answer = await fetch(new URL('relay/matches', location.href), { cache: 'no-store' });
    const list = answer.ok ? await answer.json() : null;
    return Array.isArray(list) ? list : null;
  } catch { return null; }
}
// a connection to the web server this page came from
function webUrl(path, params) {
  const url = new URL(`relay/${path}`, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.href;
}
// "192.168.1.20" or "192.168.1.20:7777" as a socket address, or null if it is neither
function relayUrl(address, path) {
  const text = String(address).trim().replace(/^(ws|http):\/\//i, '').replace(/\/+$/, '');
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(text)) return null;
  try { return new URL(`ws://${text.includes(':') ? text : `${text}:${RELAY_PORT}`}/${path}`).href; } catch { return null; }
}
// large messages (map and custom designs) are split up
function sendJson(channel, message) {
  if (channel.readyState !== WebSocket.OPEN) return;
  const text = JSON.stringify(message);
  if (text.length < 15000) return channel.send(text);
  for (let i = 0; i < text.length; i += 15000) channel.send(`+${i + 15000 >= text.length ? '1' : '0'}${text.slice(i, i + 15000)}`);
}
function receiveJson(channel, handle) {
  let parts = '';
  channel.onmessage = (e) => {
    let text = e.data;
    if (typeof text !== 'string') return;
    if (text[0] === '+') {
      parts += text.slice(2);
      if (parts.length > 2e6) parts = '';
      if (text[1] !== '1') return;
      text = parts; parts = '';
    }
    let message;
    try { message = JSON.parse(text); } catch { return; }
    if (message && typeof message === 'object') handle(message);
  };
}

// ---------------------------------------------------------------- commands from others
const KINDS = ['move', 'attackMove', 'attack', 'stop', 'rally', 'build', 'produce', 'unqueue', 'cancel', 'research', 'unresearch', 'strike', 'ability', 'resign', 'warpin'];
// keep only well-formed commands; the sender cannot choose which player it is
function cleanCommand(cmd, p) {
  if (!cmd || !KINDS.includes(cmd.kind)) return null;
  const out = { kind: cmd.kind, p };
  for (const key of ['x', 'z']) if (cmd[key] !== undefined) { if (!Number.isFinite(cmd[key])) return null; out[key] = clamp(cmd[key], -2000, 2000); }
  for (const key of ['id', 'target']) if (cmd[key] !== undefined) { if (!Number.isInteger(cmd[key])) return null; out[key] = cmd[key]; }
  for (const key of ['type', 'unit']) {
    if (cmd[key] === undefined) continue;
    const known = typeof cmd[key] === 'string' && (Object.hasOwn(G.sim.base, cmd[key]) || Object.hasOwn(DATA.upgrades, cmd[key]));
    if (!known) return null;
    out[key] = cmd[key];
  }
  // an order without a destination would put ships at "nowhere" in everyone's game
  if (['move', 'attackMove', 'rally', 'strike', 'ability', 'build', 'warpin'].includes(cmd.kind) && (out.x === undefined || out.z === undefined)) return null;
  if (cmd.kind === 'warpin' && out.type === undefined) return null;
  if (cmd.kind === 'attack' && out.target === undefined) return null;
  if (['move', 'attackMove', 'attack', 'stop', 'rally'].includes(cmd.kind)) {
    if (!Array.isArray(cmd.ids)) return null;
    out.ids = cmd.ids.slice(0, 700).filter(Number.isInteger);
  }
  return out;
}
const cleanText = (text) => String(text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160);
const cleanName = (name) => cleanText(name).slice(0, 18) || 'Player';

const chatHistory = [];
function chatLine(who, text, color) {
  chatHistory.push({ who, text, color });
  if (chatHistory.length > 8) chatHistory.shift();
  for (const log of [$('log'), $('lobbyLog')]) {
    if (log) addChatLine(log, who, text, color);
  }
}
function addChatLine(log, who, text, color) {
    const line = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = `${who}: `;
    if (color) name.style.color = color;
    line.append(name, document.createTextNode(text));
    log.append(line);
    while (log.children.length > 8) log.firstChild.remove();
    // messages fade from the battle view after a while
    if (log.id === 'log') setTimeout(() => line.remove(), 20000);
}

// ---------------------------------------------------------------- session
// `room` is the match on a web server ({id, name}); without it, `address` is the host's
function createSession(isHost, name, address, room = null) {
  const net = {
    isHost, address, room, name: cleanName(name), me: 0, ping: 0, waiting: false, phase: 0,
    peers: [],        // host: one per guest; guest: just the host
    lobby: null,      // {map, cap, slots} as the host has it
    status: '', onChange: () => {},
  };
  // host: the connection the relay will give to the next guest
  let spare = null, retry = 0, closed = false;
  // in-match state
  let running = false, turn = 0, tickInTurn = 0, clock = 0, pending = [];
  // a guest plays turns out of a small buffer, so uneven arrival does not show on screen
  let playing = false, stalled = 0;
  const turns = new Map(), hashes = new Map();

  const broadcast = (message) => { for (const peer of net.peers) sendJson(peer.channel, message); };
  const colorOf = (p) => PLAYER_COLORS[(running ? G.setup.players[p]?.color : net.lobby?.slots[p]?.color) ?? p]?.css;
  const nameOf = (p) => (running ? G.setup.players[p]?.name : net.lobby?.slots[p]?.name) || 'Player';

  net.chat = (text) => {
    const clean = cleanText(text);
    if (!clean) return;
    if (isHost) { broadcast({ t: 'chat', p: net.me, text: clean }); chatLine(nameOf(net.me), clean, colorOf(net.me)); }
    else sendJson(net.peers[0].channel, { t: 'chat', text: clean });
  };

  // ------------------------------------------------ host
  const hasRoom = () => !net.lobby || net.lobby.slots.some((s) => s.control === 'open');
  const shareLobby = () => {
    for (const peer of net.peers) if (peer.slot !== null) sendJson(peer.channel, { t: 'lobby', lobby: net.lobby, you: peer.slot, version: NET_VERSION });
    if (!hasRoom() && spare) { const full = spare; spare = null; full.channel.close(); }
    else net.listen();
    net.onChange();
  };
  net.shareLobby = shareLobby;

  // wait at the relay for the next player
  net.listen = () => {
    if (spare || running || closed || !hasRoom()) return;
    const url = room ? webUrl('host', { room: room.id, name: room.name }) : relayUrl(net.address, 'host');
    if (!url) { net.status = 'That is not an address.'; net.onChange(); return; }
    const channel = new WebSocket(url);
    const peer = { channel, slot: null, acked: 0, ready: false };
    spare = peer;
    const drop = () => {
      if (spare === peer) {
        spare = null;
        if (running || closed) return;
        net.listening = false;
        net.status = room ? 'Lost the game server. Trying again…' : 'No relay found. Hosting requires a Starfall relay on this computer at port 7777.';
        net.onChange();
        clearTimeout(retry);
        retry = setTimeout(net.listen, 2500);
        return;
      }
      const i = net.peers.indexOf(peer);
      if (i < 0) return;
      net.peers.splice(i, 1);
      if (peer.slot === null) return;
      if (running) {
        pending.push({ kind: 'resign', p: peer.slot });
        chatLine('Game', `${nameOf(peer.slot)} disconnected`);
      } else {
        Object.assign(net.lobby.slots[peer.slot], { control: 'open', name: undefined, fleet: undefined });
        shareLobby();
      }
    };
    channel.onopen = () => { net.listening = true; net.status = ''; net.onChange(); };
    channel.onclose = drop;
    receiveJson(channel, (m) => {
      // the first word from a guest: this connection is theirs now, so wait for the next one
      if (spare === peer) { spare = null; net.peers.push(peer); net.listen(); }
      if (m.t === 'hello' && peer.slot === null) {
        const refuse = (why) => { sendJson(channel, { t: 'refuse', why }); setTimeout(() => channel.close(), 500); };
        if (m.version !== NET_VERSION) { refuse('Your game is a different version from the host’s.'); return; }
        const slots = net.lobby.slots;
        const at = slots.findIndex((s) => s.control === 'open');
        if (at < 0 || running) { refuse('There is no free place in this match.'); return; }
        peer.slot = at;
        Object.assign(slots[at], { control: 'net', name: cleanName(m.name), fleet: undefined });
        chatLine('Game', `${slots[at].name} joined`);
        shareLobby();
      } else if (peer.slot === null) return;
      else if (m.t === 'pick' && !running && Object.hasOwn(DATA.factions, m.faction)) {
        const slots = net.lobby.slots, mine = slots[peer.slot];
        const before = `${mine.faction}/${mine.sub}`;
        Object.assign(mine, { faction: m.faction, sub: subKey(DATA, m.faction, m.sub) });
        if (before !== `${mine.faction}/${mine.sub}`) delete mine.fleet;
        // a guest chooses their own colour; if someone has it, they trade
        if (Number.isInteger(m.color) && PLAYER_COLORS[m.color] && m.color !== mine.color) {
          const other = slots.find((s) => s !== mine && s.color === m.color);
          if (other) other.color = mine.color;
          mine.color = m.color;
        }
        shareLobby();
      }
      else if (m.t === 'fleet' && !running) {
        // a guest's ships: only their faction's, whole squads, within reason; the battle holds them to their points
        const mine = net.lobby.slots[peer.slot];
        if (m.fleet === null) delete mine.fleet;
        else if (m.fleet && typeof m.fleet === 'object') {
          const own = rosterOf(DATA, mine.faction, mine.sub), fleet = {};
          for (const id of own) if (Object.hasOwn(m.fleet, id) && Number.isFinite(m.fleet[id]) && m.fleet[id] >= 1) fleet[id] = Math.min(500, Math.floor(m.fleet[id]));
          mine.fleet = fleet;
        }
        shareLobby();
      }
      else if (m.t === 'chat') {
        const text = cleanText(m.text);
        if (!text) return;
        broadcast({ t: 'chat', p: peer.slot, text });
        chatLine(nameOf(peer.slot), text, colorOf(peer.slot));
      } else if (m.t === 'ready') peer.ready = true;
      else if (m.t === 'cmd' && running) { const cmd = cleanCommand(m.cmd, peer.slot); if (cmd && pending.length < 2000) pending.push(cmd); }
      else if (m.t === 'ack') {
        if (!Number.isInteger(m.turn)) return;
        peer.acked = m.turn;
        peer.ping = Math.max(0, performance.now() - m.time);
        net.ping = Math.round(Math.max(...net.peers.map((q) => q.ping || 0)));
        if (m.hash !== undefined && hashes.has(m.turn) && hashes.get(m.turn) !== m.hash) {
          chatLine('Game', `${nameOf(peer.slot)}’s game no longer matches yours (desync).`);
          hashes.delete(m.turn);
        }
      }
    });
  };

  net.start = async (setup) => {
    running = true;
    clearTimeout(retry);
    spare?.channel.close();
    // host and guests must start from byte-identical content, so tidy it once before sending
    setup = { ...setup, map: cleanMap(setup.map), custom: cleanCustom(setup.custom) };
    for (const peer of net.peers) if (peer.slot !== null) sendJson(peer.channel, { t: 'start', setup, you: peer.slot, time: performance.now() });
    net.me = 0;
    await startMatch(setup, 'online', net);
  };

  // ------------------------------------------------ guest
  net.join = () => {
    const url = room ? webUrl('join', { room: room.id }) : relayUrl(net.address, 'join');
    if (!url) { net.status = 'Type the host’s IP address, such as 192.168.1.20.'; net.onChange(); return; }
    const channel = new WebSocket(url);
    const peer = { channel };
    let reached = false;
    net.peers = [peer];
    net.status = 'Connecting…';
    channel.onopen = () => { reached = true; sendJson(channel, { t: 'hello', name: net.name, version: NET_VERSION }); };
    channel.onclose = () => {
      if (!net.peers.length || closed) return;
      net.peers = [];
      if (running) { chatLine('Game', 'Connection to the host was lost.'); net.waiting = false; net.dead = true; toast('Connection to the host was lost. Open the menu to leave.', 30); return; }
      if (!reached) net.status = room ? 'Could not reach the game server.' : 'Could not reach that address. Check it, and that the host has the browser relay running.';
      else if (!net.refused) net.status = 'Connection to the host was lost.';
      net.onChange();
    };
    receiveJson(channel, (m) => {
      if (m.t === 'lobby') { net.lobby = m.lobby; net.me = m.you; net.status = 'Connected. Waiting for the host to start.'; net.onChange(); }
      else if (m.t === 'refuse') { net.refused = true; net.status = cleanText(m.why); net.onChange(); }
      else if (m.t === 'chat') chatLine(nameOf(m.p), cleanText(m.text), colorOf(m.p));
      else if (m.t === 'start') {
        running = true;
        net.me = m.you;
        // the host's map and designs are rebuilt field by field before use
        const setup = m.setup;
        setup.map = cleanMap(setup.map);
        setup.custom = cleanCustom(setup.custom);
        setup.players = setup.players.slice(0, 8).map((p) => ({ ...p, name: cleanName(p.name), faction: Object.hasOwn(DATA.factions, p.faction) ? p.faction : 'concord', sub: String(p.sub), color: num(p.color, 0, 7, 0) | 0 }));
        setup.cap = num(setup.cap, 20, 500, 100);
        setup.mode = setup.mode === 'fleet' ? 'fleet' : 'war';
        setup.fleetSize = setup.cap;
        setup.players.forEach((p) => { p.points = num(p.points, POINTS_RANGE[0], POINTS_RANGE[1], 4000) | 0; });
        startMatch(setup, 'online', net).then(() => sendJson(channel, { t: 'ready' }));
      } else if (m.t === 'turn') turns.set(m.n, m);
    });
  };

  net.sendFleet = (fleet) => { if (net.peers[0]?.channel) sendJson(net.peers[0].channel, { t: 'fleet', fleet }); };
  net.pick = (faction, sub, color) => { if (net.peers[0]?.channel) sendJson(net.peers[0].channel, { t: 'pick', faction, sub, color }); };

  // ------------------------------------------------ both, during a match
  net.issue = (cmd) => {
    if (!running) return;
    if (isHost) pending.push(cmd);
    else if (net.peers[0]) sendJson(net.peers[0].channel, { t: 'cmd', cmd });
  };

  // advance the simulation by up to `real` seconds; returns steps taken
  net.frame = (real, step) => {
    let steps = 0;
    // the guest's clock runs a little slow when few turns are waiting and a little fast when many are, so the buffer holds steady
    const queued = turns.size;
    const rate = isHost ? 1 : queued <= 1 ? 0.85 : queued <= 4 ? 1 : 1 + Math.min(0.5, (queued - 4) * 0.12);
    clock = Math.min(clock + real * rate, 0.5);
    if (isHost) {
      // hold the game until everyone has loaded, and never run far ahead
      const slow = net.peers.some((q) => q.slot !== null && (!q.ready || turn - q.acked > MAX_AHEAD));
      net.waiting = slow;
      if (slow) { clock = 0; return 0; }
      while (clock >= DT && steps < 12) {
        let commands = [];
        if (tickInTurn === 0) {
          commands = pending.splice(0);
          broadcast({ t: 'turn', n: turn, cmds: commands, time: performance.now() });
        }
        step(commands);
        clock -= DT; steps++;
        if (++tickInTurn === TURN) {
          if (turn % 30 === 0) { hashes.set(turn, G.sim.hash()); hashes.delete(turn - 600); }
          tickInTurn = 0; turn++;
        }
      }
    } else {
      // start once a few turns are in hand, and again after a long gap
      if (!playing) {
        stalled += real;
        if (turns.size < 3 && stalled < 1.5) { clock = 0; net.waiting = !net.dead && stalled > 1; return 0; }
        playing = true;
      }
      let budget = Math.floor(clock / DT);
      while (budget > 0 && steps < 15) {
        let commands = [];
        let message = null;
        if (tickInTurn === 0) {
          message = turns.get(turn);
          if (!message) break;
          commands = message.cmds;
        }
        step(commands);
        if (message) net.lastTime = message.time;
        clock = Math.max(0, clock - DT); steps++; budget--;
        if (++tickInTurn === TURN) {
          turns.delete(turn);
          if (net.peers[0] && turn % 5 === 0) sendJson(net.peers[0].channel, { t: 'ack', turn, time: net.lastTime, hash: turn % 30 === 0 ? G.sim.hash() : undefined });
          tickInTurn = 0; turn++;
        }
      }
    }
    if (!isHost) {
      // a turn that is late must not store up time to be spent in a rush when it arrives
      if (!turns.has(turn) && tickInTurn === 0) {
        clock = Math.min(clock, DT);
        stalled += real;
        if (stalled > 1.2) playing = false;
      } else stalled = 0;
      net.waiting = !net.dead && !playing ? stalled > 1 : !net.dead && stalled > 0.8;
    }
    net.phase = clamp(clock / DT, 0, 1);
    return steps;
  };

  net.leave = () => {
    running = false;
    closed = true;
    clearTimeout(retry);
    const peers = spare ? [...net.peers, spare] : net.peers;
    net.peers = [];
    spare = null;
    for (const peer of peers) peer.channel.close();
    stopTicker();
  };

  // browsers pause hidden tabs; keep the match moving for the others
  let ticker = null, lastTick = performance.now();
  const stopTicker = () => { ticker?.terminate(); ticker = null; };
  ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
  ticker.onmessage = () => {
    const now = performance.now(), real = (now - lastTick) / 1000;
    lastTick = now;
    if (document.hidden && running && G.started && G.net === net) net.frame(Math.min(real, 0.2), stepSim);
  };
  return net;
}

// ---------------------------------------------------------------- screens
let lobby = null;   // the session being set up

function lobbyChat() {
  return '<div id="lobbyLog" class="lobbyLog"></div><form id="lobbyForm" class="row"><input id="lobbyText" maxlength="160" placeholder="Say something" autocomplete="off"><button>Send</button></form>';
}
function wireLobbyChat(root) {
  for (const m of chatHistory) addChatLine(root.querySelector('#lobbyLog'), m.who, m.text, m.color);
  root.querySelector('#lobbyForm').onsubmit = (e) => {
    e.preventDefault();
    const box = root.querySelector('#lobbyText');
    lobby.chat(box.value);
    box.value = '';
  };
}
function closeLobby() { lobby?.leave(); lobby = null; chatHistory.length = 0; }

// drop into a session and show its screen
function enterSession(host, name, address, room) {
  store.set('name', name);
  lobby = createSession(host, name, address, room);
  showScreen(host ? 'host' : 'join');
  if (host) lobby.listen(); else lobby.join();
}

screens.online = {
  html: () => `
    <h2>Online multiplayer</h2>
    <p>Up to 8 players.</p>
    <div class="row"><label>Your name <input id="playerName" maxlength="18" value="${esc(store.get('name', 'Player'))}"></label></div>
    <div id="onlineBody"><p class="dim">Looking for a game server…</p></div>
    <p id="warn" class="error"></p>
    <button data-go="main">Back</button>`,
  wire(root) {
    closeLobby();
    const body = root.querySelector('#onlineBody'), name = () => root.querySelector('#playerName').value;
    const byAddress = () => {
      body.innerHTML = `<p class="dim">Hosting requires a separate Starfall WebSocket relay running on this computer on port 7777. Friends join using the host’s IP address.</p>
        <div class="row"><button id="hostGame">Host a match</button><span class="dim">with the relay running on this computer</span></div>
        <div class="row"><label>Host’s IP address <input id="hostAddress" maxlength="80" placeholder="192.168.1.20" value="${esc(store.get('address', ''))}"></label><button id="joinGame">Join</button></div>`;
      body.querySelector('#hostGame').onclick = () => enterSession(true, name(), 'localhost');
      body.querySelector('#joinGame').onclick = () => {
        const address = body.querySelector('#hostAddress').value.trim();
        if (!relayUrl(address, 'join')) { root.querySelector('#warn').textContent = 'Type the host’s IP address, such as 192.168.1.20.'; return; }
        store.set('address', address);
        enterSession(false, name(), address);
      };
    };
    // the list keeps itself up to date for as long as this screen is showing
    const list = (matches) => {
      body.querySelector('#matches').innerHTML = matches.length
        ? matches.map((m, i) => `<div class="row"><button data-match="${i}">Join</button><b>${esc(cleanText(m.name) || 'A match')}</b><span class="dim">${Number(m.players) || 1} player${m.players > 1 ? 's' : ''}</span></div>`).join('')
        : '<p class="dim">Nobody is waiting for players. Host a match and it appears here for others.</p>';
      body.querySelectorAll('[data-match]').forEach((b) => (b.onclick = () => enterSession(false, name(), '', matches[+b.dataset.match])));
    };
    let shown = '';
    const refresh = async () => {
      const matches = await webMatches();
      if (!body.isConnected || currentScreen !== 'online') return;
      if (matches && JSON.stringify(matches) !== shown) { shown = JSON.stringify(matches); list(matches); }
      setTimeout(refresh, 2500);
    };
    webMatches().then((matches) => {
      if (!body.isConnected || currentScreen !== 'online') return;
      if (!matches) { byAddress(); return; }
      body.innerHTML = `<div class="row"><label>Match name <input id="matchName" maxlength="32" value="${esc(store.get('matchName', `${cleanName(name())}’s match`))}"></label><button id="hostGame">Host a match</button></div>
        <h3>Open matches</h3><div id="matches"></div>
        <p class="dim">Everyone who opens this site can see and join an open match.</p>`;
      body.querySelector('#hostGame').onclick = () => {
        const title = cleanText(body.querySelector('#matchName').value).slice(0, 32) || 'A match';
        store.set('matchName', title);
        const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
        enterSession(true, name(), '', { id, name: title });
      };
      shown = JSON.stringify(matches);
      list(matches);
      setTimeout(refresh, 2500);
    });
  },
};

screens.host = {
  wide: true,
  html() {
    if (!lobby.lobby) {
      const d = draft('skirmish');
      d.slots = d.slots.map((s, i) => (i === 0 ? { ...s, control: 'human', name: lobby.name } : { ...s, control: 'open', name: undefined }));
      lobby.lobby = d;
    }
    const d = lobby.lobby;
    const free = d.slots.filter((s) => s.control === 'open').length;
    return `<h2>Host a match</h2>
      <div class="row"><label>Game type <select data-field="mode">${option('skirmish', 'Skirmish: build a base', d.mode)}${option('fleet', 'Fleet battle: spend points on ships', d.mode)}</select></label></div>
      ${setupForm(d, true)}
      ${d.mode === 'fleet' ? fleetBuilder(d, true) : ''}
      <p class="${lobby.listening ? '' : 'dim'}">${!free ? 'The match is full.' : !lobby.listening ? (lobby.room ? 'Reaching the game server…' : 'Looking for the relay on this computer…') : `Ready: friends choose <b>Join</b> ${lobby.room ? `beside “${esc(lobby.room.name)}” under Online multiplayer` : 'and type the host’s IP address'}. ${free} open place${free === 1 ? '' : 's'}.`}</p>
      <p id="warn" class="error">${esc(lobby.status)}</p>
      ${lobbyChat()}
      <p class="dim">Open places nobody joins are left empty.</p>
      <button id="go">Start the match</button> <button data-go="online">Back</button>`;
  },
  wire(root) {
    const box = root.querySelector('.box');
    const redraw = () => { if (currentScreen === 'host') showScreen('host'); };
    lobby.onChange = redraw;
    wireSetup(box, lobby.lobby, () => { lobby.shareLobby(); redraw(); }, true);
    if (lobby.lobby.mode === 'fleet') wireFleetBuilder(root, lobby.lobby, () => { lobby.shareLobby(); redraw(); });
    wireLobbyChat(root);
    root.querySelector('#go').onclick = () => {
      const setup = makeSetup(lobby.lobby);
      if (soloSide(setup)) { root.querySelector('#warn').textContent = 'At least two different teams need to take part.'; return; }
      lobby.start(setup);
    };
  },
};

let guestOpen = null;   // which side's fleet is open on the join screen
screens.join = {
  wide: true,
  html() {
    const l = lobby.lobby;
    if (!l) {
      return `<h2>Join a match</h2>
        <p>${esc(lobby.room ? lobby.room.name : lobby.address)}</p>
        <p id="warn" class="error">${esc(lobby.status)}</p>
        <button data-go="online">Back</button>`;
    }
    const map = l.mapName || allMaps()[l.map]?.name || l.map;
    const fleet = l.mode === 'fleet';
    l.open = guestOpen;
    return `<h2>Lobby</h2><p>${esc(lobby.status)}</p>
      <p class="dim">${fleet ? 'Fleet battle' : 'Skirmish'} · Map: ${esc(map)} · ${esc(l.cap)} units per player${fleet ? ` · ${Number(l.points).toLocaleString('en-US')} points${TIER_NAMES[l.tier] && l.tier ? ` · ships start at ${TIER_NAMES[l.tier]}` : ''}` : ''}</p>
      <table class="slots">${l.slots.map((s, i) => `<tr><td style="color:${PLAYER_COLORS[s.color]?.css}">${i === lobby.me ? `<select id="pickColor" style="color:${PLAYER_COLORS[s.color]?.css}">${PLAYER_COLORS.map((c, k) => option(k, `■ ${c.name}`, s.color)).join('')}</select>` : '■'}</td><td>${esc(s.control === 'net' || s.control === 'human' ? s.name : s.control === 'ai' ? `AI ${s.level}` : s.control)}</td>
        <td>${i === lobby.me ? `<select id="pick">${FACTION_IDS().map((f) => option(f, DATA.factions[f].name, s.faction)).join('')}</select> <select id="pickSub">${subOptions(s.faction, s.sub)}</select>` : DATA.factions[s.faction] ? `${DATA.factions[s.faction].name}<br><small>${esc(subOf(DATA, s.faction, s.sub).name)}</small>` : ''}</td><td>Team ${Number(s.team) + 1}</td><td class="dim">Start ${(s.place ?? i) + 1}</td></tr>`).join('')}</table>
      ${fleet && l.slots[lobby.me] ? fleetPanel(l, lobby.me, true) : ''}
      ${lobbyChat()}
      <button data-go="online">Leave</button>`;
  },
  wire(root) {
    lobby.onChange = () => { if (currentScreen === 'join') showScreen('join'); };
    const pick = root.querySelector('#pick');
    const color = () => +root.querySelector('#pickColor').value;
    if (pick) pick.onchange = () => lobby.pick(pick.value, undefined, color());
    const pickSub = root.querySelector('#pickSub');
    if (pickSub) pickSub.onchange = () => lobby.pick(pick.value, pickSub.value, color());
    const pickColor = root.querySelector('#pickColor');
    if (pickColor) pickColor.onchange = () => lobby.pick(pick.value, pickSub.value, color());
    if (root.querySelector('#lobbyForm')) wireLobbyChat(root);
    const l = lobby.lobby;
    if (l && l.mode === 'fleet' && l.slots[lobby.me]) {
      root.querySelectorAll('details.fleet').forEach((el) => el.addEventListener('toggle', () => { guestOpen = el.open ? +el.dataset.fleet : null; }));
      wireFleetBuilder(root, l, () => showScreen('join'), (slot) => { guestOpen = l.open; lobby.sendFleet(slot.fleet || null); });
    }
  },
};
