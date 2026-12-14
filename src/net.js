// ============================================================================
// Online play without a game server.
//
// Players connect directly to the host (WebRTC). They swap one "invite" and one
// "reply" code by any messenger. Everyone runs the same simulation; only commands
// travel, in turns of 3 steps that the host puts in order ("lockstep").
// ============================================================================
const TURN = 3;                 // simulation steps per turn (100 ms)
const MAX_AHEAD = 25;           // turns the host may run ahead of the slowest player
const NET_VERSION = (() => {    // players must run the same build
  let h = 2166136261;
  const text = BUILD + JSON.stringify([DATA.ships, DATA.structures, DATA.weapons, DATA.upgrades, DATA.factions]);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
})();

// ---------------------------------------------------------------- codes
async function packCode(object) {
  const stream = new Blob([JSON.stringify(object)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return `SR1.${btoa(text)}`;
}
async function unpackCode(code) {
  const clean = code.replace(/\s+/g, '');
  if (!clean.startsWith('SR1.') || clean.length > 20000) throw new Error('That does not look like a Starfall code.');
  const bytes = Uint8Array.from(atob(clean.slice(4)), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(stream).text());
}

function newPeer(internet) {
  // the public STUN server only tells each side its own internet address
  return new RTCPeerConnection({ iceServers: internet ? [{ urls: 'stun:stun.l.google.com:19302' }] : [] });
}
// wait until the connection has gathered its addresses, so one code holds everything
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { if (pc.iceGatheringState === 'complete') resolve(); };
    pc.addEventListener('icegatheringstatechange', done);
    setTimeout(resolve, 4000);
  });
}
// large messages (map and custom designs) are split up
function sendJson(channel, message) {
  if (channel.readyState !== 'open') return;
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
function createSession(isHost, internet, name) {
  const net = {
    isHost, internet, name: cleanName(name), me: 0, ping: 0, waiting: false, phase: 0,
    peers: [],        // host: one per guest; guest: just the host
    lobby: null,      // {map, cap, slots} as the host has it
    status: '', onChange: () => {},
  };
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

  // make an invite code for one more player
  net.invite = async (slot) => {
    const pc = newPeer(internet);
    const channel = pc.createDataChannel('game', { ordered: true });
    const peer = { pc, channel, slot: null, want: slot, acked: 0, ready: false };
    const drop = () => {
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
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) drop(); };
    channel.onclose = drop;
    receiveJson(channel, (m) => {
      if (m.t === 'hello' && peer.slot === null) {
        if (m.version !== NET_VERSION) { sendJson(channel, { t: 'refuse', why: 'Your game is a different version from the host’s.' }); return; }
        const slots = net.lobby.slots;
        let at = slots[peer.want]?.control === 'open' ? peer.want : slots.findIndex((s) => s.control === 'open');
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
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    net.peers.push(peer);
    peer.code = await packCode({ type: 'offer', sdp: pc.localDescription.sdp });
    return peer;
  };

  net.accept = async (peer, code) => {
    const answer = await unpackCode(code);
    if (answer.type !== 'answer') throw new Error('That is an invite code. Paste the reply code your friend sent back.');
    await peer.pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
  };

  net.start = async (setup) => {
    running = true;
    // host and guests must start from byte-identical content, so tidy it once before sending
    setup = { ...setup, map: cleanMap(setup.map), custom: cleanCustom(setup.custom) };
    for (const peer of net.peers) if (peer.slot !== null) sendJson(peer.channel, { t: 'start', setup, you: peer.slot, time: performance.now() });
    net.me = 0;
    await startMatch(setup, 'online', net);
  };

  // ------------------------------------------------ guest
  net.join = async (code) => {
    const offer = await unpackCode(code);
    if (offer.type !== 'offer') throw new Error('Paste the invite code from the host.');
    const pc = newPeer(internet);
    const peer = { pc, channel: null };
    net.peers = [peer];
    const lost = () => {
      if (!net.peers.length) return;
      net.peers = [];
      if (running) { chatLine('Game', 'Connection to the host was lost.'); net.waiting = false; net.dead = true; toast('Connection to the host was lost. Open the menu to leave.', 30); }
      else { net.status = 'Connection to the host was lost.'; net.onChange(); }
    };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) lost(); };
    pc.ondatachannel = (e) => {
      peer.channel = e.channel;
      e.channel.onclose = lost;
      e.channel.onopen = () => sendJson(e.channel, { t: 'hello', name: net.name, version: NET_VERSION });
      receiveJson(e.channel, (m) => {
        if (m.t === 'lobby') { net.lobby = m.lobby; net.me = m.you; net.status = 'Connected. Waiting for the host to start.'; net.onChange(); }
        else if (m.t === 'refuse') { net.status = cleanText(m.why); net.onChange(); }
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
          startMatch(setup, 'online', net).then(() => sendJson(e.channel, { t: 'ready' }));
        } else if (m.t === 'turn') turns.set(m.n, m);
      });
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    return packCode({ type: 'answer', sdp: pc.localDescription.sdp });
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
    const peers = net.peers;
    net.peers = [];
    for (const peer of peers) { try { peer.pc.close(); } catch { /* already closed */ } }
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

function copyButton(id) { return `<button data-copy="${id}">Copy</button>`; }
function wireCopy(root) {
  root.querySelectorAll('[data-copy]').forEach((b) => {
    b.onclick = () => {
      const box = root.querySelector(`#${b.dataset.copy}`);
      box.select();
      (navigator.clipboard?.writeText(box.value) || Promise.reject()).catch(() => document.execCommand('copy'));
      b.textContent = 'Copied';
    };
  });
}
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
    <p>Up to 8 players. No game server: you and your friends connect directly by swapping two short codes.</p>
    <div class="row"><label>Your name <input id="playerName" maxlength="18" value="${esc(store.get('name', 'Player'))}"></label></div>
    <div class="row"><label>Where is everyone? <select id="reach">${option('net', 'Over the internet', store.get('reach', 'net'))}${option('lan', 'Same local network', store.get('reach', 'net'))}</select></label></div>
    <p class="dim">“Over the internet” asks a public Google STUN server what your internet address is. The game itself never passes through it. Some strict networks block direct connections.</p>
    <div class="row"><button id="hostGame">Host a match</button><button id="joinGame">Join a match</button></div>
    <p id="warn" class="error"></p>
    <button data-go="main">Back</button>`,
  wire(root) {
    closeLobby();
    const begin = (host) => {
      if (typeof RTCPeerConnection === 'undefined' || typeof CompressionStream === 'undefined') { root.querySelector('#warn').textContent = 'This browser cannot make peer-to-peer connections.'; return; }
      const name = root.querySelector('#playerName').value, reach = root.querySelector('#reach').value;
      store.set('name', name); store.set('reach', reach);
      lobby = createSession(host, reach === 'net', name);
      showScreen(host ? 'host' : 'join');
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
    const invites = lobby.peers.filter((q) => q.slot === null);
    return `<h2>Host a match</h2>
      ${setupForm(d, true)}
      <div class="row"><button id="invite" ${free ? '' : 'disabled'}>Invite a player</button><span class="dim">${free} open place${free === 1 ? '' : 's'}</span></div>
      ${invites.map((q, i) => `<div class="invite"><b>1.</b> Send this invite code to one friend:<div class="row"><textarea readonly id="code${i}">${q.code}</textarea>${copyButton(`code${i}`)}</div>
        <b>2.</b> Paste the reply code they send back:<div class="row"><textarea id="reply${i}" placeholder="SR1.…"></textarea><button data-accept="${i}">Connect</button></div></div>`).join('')}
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
    wireCopy(root);
    wireLobbyChat(root);
    root.querySelector('#invite').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Preparing…';
      try { await lobby.invite(lobby.lobby.slots.findIndex((s) => s.control === 'open')); lobby.status = ''; } catch (err) { lobby.status = err.message; }
      redraw();
    };
    root.querySelectorAll('[data-accept]').forEach((b) => {
      b.onclick = async () => {
        const i = +b.dataset.accept;
        const peer = lobby.peers.filter((q) => q.slot === null)[i];
        try {
          await lobby.accept(peer, root.querySelector(`#reply${i}`).value);
          b.textContent = 'Connecting…'; b.disabled = true;
        } catch (err) { root.querySelector('#warn').textContent = err.message; }
      };
    });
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
        <b>1.</b> Paste the invite code from the host:<div class="row"><textarea id="offer" placeholder="SR1.…">${esc(lobby.offer || '')}</textarea><button id="make">Make reply code</button></div>
        ${lobby.reply ? `<b>2.</b> Send this reply code back to the host, then wait:<div class="row"><textarea readonly id="replyOut">${lobby.reply}</textarea>${copyButton('replyOut')}</div>` : ''}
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
    wireCopy(root);
    const make = root.querySelector('#make');
    if (make) {
      make.onclick = async () => {
        lobby.offer = root.querySelector('#offer').value;
        make.disabled = true; make.textContent = 'Preparing…';
        try { lobby.reply = await lobby.join(lobby.offer); lobby.status = 'Waiting for the host to paste your reply…'; } catch (err) { lobby.status = err.message; }
        if (!lobby.lobby) showScreen('join');
      };
    }
    const pick = root.querySelector('#pick');
    if (pick) pick.onchange = () => lobby.pick(pick.value);
    const pickSub = root.querySelector('#pickSub');
    if (pickSub) pickSub.onchange = () => lobby.pick(pick.value, pickSub.value);
    if (root.querySelector('#lobbyForm')) wireLobbyChat(root);
  },
};
