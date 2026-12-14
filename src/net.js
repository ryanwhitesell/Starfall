// ============================================================================
// Online play without a game server.
//
// Players join the host by IP address. A web page cannot accept connections, so
// the host runs the desktop program's relay, which passes messages between the
// browsers (WebSocket). Everyone runs the same simulation; only commands travel,
// in turns of 3 steps that the host puts in order ("lockstep").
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
function createSession(isHost, name, address) {
  const net = {
    isHost, address, name: cleanName(name), me: 0, ping: 0, waiting: false, phase: 0,
    peers: [],        // host: one per guest; guest: just the host
    lobby: null,      // {map, cap, slots} as the host has it
    status: '', onChange: () => {},
  };
  // host: the connection the relay will give to the next guest
  let spare = null, retry = 0, closed = false;
  // in-match state
  let running = false, turn = 0, tickInTurn = 0, clock = 0, pending = [];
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
  const shareLobby = () => {
    for (const peer of net.peers) if (peer.slot !== null) sendJson(peer.channel, { t: 'lobby', lobby: net.lobby, you: peer.slot, version: NET_VERSION });
    net.onChange();
  };
  net.shareLobby = shareLobby;

  // wait at the relay for the next player
  net.listen = () => {
    if (spare || running || closed) return;
    const url = relayUrl(net.address, 'host');
    if (!url) { net.status = 'That is not an address.'; net.onChange(); return; }
    const channel = new WebSocket(url);
    const peer = { channel, slot: null, acked: 0, ready: false };
    spare = peer;
    const drop = () => {
      if (spare === peer) {
        spare = null;
        if (running || closed) return;
        net.listening = false;
        net.status = 'No relay found. Start Starfall Reach.exe, choose Online multiplayer and start the browser relay.';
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
        Object.assign(net.lobby.slots[peer.slot], { control: 'open', name: undefined });
        shareLobby();
      }
    };
    channel.onopen = () => { net.listening = true; net.status = ''; net.onChange(); };
    channel.onclose = drop;
    receiveJson(channel, (m) => {
      // the first word from a guest: this connection is theirs now, so wait for the next one
      if (spare === peer) { spare = null; net.peers.push(peer); net.listen(); }
      if (m.t === 'hello' && peer.slot === null) {
        if (m.version !== NET_VERSION) { sendJson(channel, { t: 'refuse', why: 'Your game is a different version from the host’s.' }); return; }
        const slots = net.lobby.slots;
        const at = slots.findIndex((s) => s.control === 'open');
        if (at < 0 || running) { sendJson(channel, { t: 'refuse', why: 'There is no free place in this match.' }); return; }
        peer.slot = at;
        Object.assign(slots[at], { control: 'net', name: cleanName(m.name) });
        chatLine('Game', `${slots[at].name} joined`);
        shareLobby();
      } else if (peer.slot === null) return;
      else if (m.t === 'pick' && !running && Object.hasOwn(DATA.factions, m.faction)) { Object.assign(net.lobby.slots[peer.slot], { faction: m.faction, sub: subKey(DATA, m.faction, m.sub) }); shareLobby(); }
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
    const url = relayUrl(net.address, 'join');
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
      if (!reached) net.status = 'Could not reach that address. Check it, and that the host has the browser relay running.';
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
        startMatch(setup, 'online', net).then(() => sendJson(channel, { t: 'ready' }));
      } else if (m.t === 'turn') turns.set(m.n, m);
    });
  };

  net.pick = (faction, sub) => { if (net.peers[0]?.channel) sendJson(net.peers[0].channel, { t: 'pick', faction, sub }); };

  // ------------------------------------------------ both, during a match
  net.issue = (cmd) => {
    if (!running) return;
    if (isHost) pending.push(cmd);
    else if (net.peers[0]) sendJson(net.peers[0].channel, { t: 'cmd', cmd });
  };

  // advance the simulation by up to `real` seconds; returns steps taken
  net.frame = (real, step) => {
    let steps = 0;
    clock = Math.min(clock + real, 0.5);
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
      // run a little faster when turns have piled up
      const backlog = turns.size;
      let budget = Math.floor(clock / DT) + (backlog > 6 ? Math.min(6, backlog - 4) : 0);
      net.waiting = !net.dead && !turns.has(turn) && tickInTurn === 0 && clock > 0.4;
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

screens.online = {
  html: () => `
    <h2>Online multiplayer</h2>
    <p>Up to 8 players. Friends join by the host’s IP address. No game server: the host runs <b>Starfall Reach.exe</b> and starts its browser relay (under Online multiplayer), which passes messages between the browsers.</p>
    <div class="row"><label>Your name <input id="playerName" maxlength="18" value="${esc(store.get('name', 'Player'))}"></label></div>
    <div class="row"><button id="hostGame">Host a match</button><span class="dim">with the relay running on this computer</span></div>
    <div class="row"><label>Host’s IP address <input id="hostAddress" maxlength="80" placeholder="192.168.1.20" value="${esc(store.get('address', ''))}"></label><button id="joinGame">Join</button></div>
    <p id="warn" class="error"></p>
    <button data-go="main">Back</button>`,
  wire(root) {
    closeLobby();
    const begin = (host) => {
      const name = root.querySelector('#playerName').value;
      const address = host ? 'localhost' : root.querySelector('#hostAddress').value.trim();
      if (!host && !relayUrl(address, 'join')) { root.querySelector('#warn').textContent = 'Type the host’s IP address, such as 192.168.1.20.'; return; }
      store.set('name', name);
      if (!host) store.set('address', address);
      lobby = createSession(host, name, address);
      showScreen(host ? 'host' : 'join');
      if (host) lobby.listen(); else lobby.join();
    };
    root.querySelector('#hostGame').onclick = () => begin(true);
    root.querySelector('#joinGame').onclick = () => begin(false);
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
      ${setupForm(d, true)}
      <p class="${lobby.listening ? '' : 'dim'}">${lobby.listening ? `Ready: friends choose <b>Join</b> and type the IP address shown by Starfall Reach.exe. ${free} open place${free === 1 ? '' : 's'}.` : 'Looking for the relay on this computer…'}</p>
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
    wireLobbyChat(root);
    root.querySelector('#go').onclick = () => {
      const setup = makeSetup(lobby.lobby);
      if (soloSide(setup)) { root.querySelector('#warn').textContent = 'At least two different teams need to take part.'; return; }
      lobby.start(setup);
    };
  },
};

screens.join = {
  wide: true,
  html() {
    const l = lobby.lobby;
    if (!l) {
      return `<h2>Join a match</h2>
        <p>${esc(lobby.address)}</p>
        <p id="warn" class="error">${esc(lobby.status)}</p>
        <button data-go="online">Back</button>`;
    }
    const map = l.mapName || allMaps()[l.map]?.name || l.map;
    return `<h2>Lobby</h2><p>${esc(lobby.status)}</p>
      <p class="dim">Map: ${esc(map)} · ${esc(l.cap)} units per player</p>
      <table class="slots">${l.slots.map((s, i) => `<tr><td style="color:${PLAYER_COLORS[s.color]?.css}">■</td><td>${esc(s.control === 'net' || s.control === 'human' ? s.name : s.control === 'ai' ? `AI ${s.level}` : s.control)}</td>
        <td>${i === lobby.me ? `<select id="pick">${FACTION_IDS().map((f) => option(f, DATA.factions[f].name, s.faction)).join('')}</select> <select id="pickSub">${subOptions(s.faction, s.sub)}</select>` : DATA.factions[s.faction] ? `${DATA.factions[s.faction].name}<br><small>${esc(subOf(DATA, s.faction, s.sub).name)}</small>` : ''}</td><td>Team ${Number(s.team) + 1}</td></tr>`).join('')}</table>
      ${lobbyChat()}
      <button data-go="online">Leave</button>`;
  },
  wire(root) {
    lobby.onChange = () => { if (currentScreen === 'join') showScreen('join'); };
    const pick = root.querySelector('#pick');
    if (pick) pick.onchange = () => lobby.pick(pick.value);
    const pickSub = root.querySelector('#pickSub');
    if (pickSub) pickSub.onchange = () => lobby.pick(pick.value, pickSub.value);
    if (root.querySelector('#lobbyForm')) wireLobbyChat(root);
  },
};
