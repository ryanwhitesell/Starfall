// Every browser plays the same ordered stream, including the lobby owner.
const TURN = 3;
async function webMatches() {
  try {
    const res = await fetch('/api/rooms', {cache:'no-store',signal:AbortSignal.timeout(8000)});
    if (res.ok) return await res.json();
  } catch {}
  return null;
}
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
function createSession(name, room) {
  const net = {name:cleanName(name), room, status:'Connecting…', me:0, phase:0, ping:0};
  let channel, resume, retry, deadline, revision, closed=false, running=false, loaded=false;
  let playing=false, stalled=0, clock=0, turn=0, tickInTurn=0;
  const turns = new Map();
  const colorOf = (p) => PLAYER_COLORS[(running ? G.setup.players[p]?.color : net.lobby?.slots[p]?.color) ?? p]?.css;
  const nameOf = (p) => (running ? G.setup.players[p]?.name : net.lobby?.slots[p]?.name) || 'Player';
  const send = m => {
    if (channel?.readyState === WebSocket.OPEN) channel.send(JSON.stringify(m));
  };
  net.chat = text => send({t:'chat',text:cleanText(text)});
  net.pick = (faction,sub,color) => send({t:'pick',faction,sub,color,
    fleet:lastFleet({faction,sub,control:'net'})});
  net.styles = store.get('online.styles',{}) || {};
  net.style = (id,style) => send({t:'style',id,style});
  net.sendFleet = fleet => send({t:'fleet',fleet});
  net.issue = cmd => {
    if (!running || deadline) return;
    const order = cleanCommand(cmd,net.me,G.sim.base);
    if (order) send({t:'cmd',cmd:order});
  };
  net.shareLobby = () => {
    net.lobby.mapName = allMaps()[net.lobby.map].name;
    send({t:'settings',lobby:net.lobby,revision});
  };
  net.start = ({map,custom,balance}) => send({t:'start',setup:{map,custom,balance},revision});
  const ping = setInterval(()=>send({t:'ping',time:performance.now()}),3000);
  net.leave = () => {
    if (closed) return;
    closed=true;
    running=false;
    clearTimeout(retry);
    clearInterval(ping);
    stopTicker();
    send({t:'leave'});
    channel?.close();
  };
  function fail(why) {
    net.status=why;
    net.dead=true;
    net.waiting=false;
    if (running) { chatLine('Game',why); toast(why,30); }
    else { net.lobby=null; showScreen('join'); }
    net.leave();
  }
  net.connect = () => {
    const url = new URL('/ws',location.href);
    url.protocol = location.protocol==='https:'?'wss:':'ws:';
    channel = new WebSocket(url);
    channel.onopen = () => {
      const hello={t:'hello',protocol:PROTOCOL,version:BUILD,id:room.id,name:net.name,
        preferences:store.get('online.player',null), styles:net.styles};
      if (running) Object.assign(hello,{resume,next:turn});
      else if (room.creator) {
        const d=draft('skirmish');
        const previous=store.get('online.host',null);
        if (previous && Object.hasOwn(allMaps(),previous.map)) {
          const {map,mode,cap,points,tier,rules}=previous;
          Object.assign(d,{...matchOptions(previous),map,mode,cap,points,tier,rules,slots:defaultSlots(allMaps()[map])});
        }
        d.slots.forEach((s,i)=>{ s.control=i?'open':'human'; delete s.name; delete s.fleet; });
        const pref=hello.preferences;
        if (pref && Object.hasOwn(DATA.factions,pref.faction)) {
          Object.assign(d.slots[0],{faction:pref.faction,sub:pref.sub});
        }
        d.slots[0].fleet=lastFleet(d.slots[0]);
        d.mapName=allMaps()[d.map].name;
        Object.assign(hello,{creator:room.creator,lobby:d});
      } else {
        hello.secret=room.secret;
        if (hello.preferences && Object.hasOwn(DATA.factions,hello.preferences.faction))
          hello.fleet=lastFleet({...hello.preferences,control:'net'});
      }
      send(hello);
    };
    channel.onclose = () => {
      if (closed) return;
      if (!running) return fail('Disconnected. Return to Online multiplayer and try again.');
      if (!deadline) {
        deadline=Date.now()+30000;
        net.waiting=true;
        chatLine('Game','Reconnecting… Keep this page open.');
      }
      if (Date.now()>=deadline) return fail('Reconnect expired. Leave via the menu.');
      retry=setTimeout(net.connect,1000);
    };
    channel.onmessage = async e => {
      if (closed) return;
      const m=JSON.parse(e.data);
      if (m.t==='welcome') resume=m.resume;
      if (m.t==='refuse') return fail(m.why);
      if (m.t==='pong') net.ping=Math.round(performance.now()-m.time);
      if (m.t==='resumed') {
        deadline=null;
        chatLine('Game','Reconnected.');
        if (loaded) send({t:'ready'});
      }

      if (m.t==='chat') chatLine(nameOf(m.p),m.text,colorOf(m.p));
      if (m.t==='lobby') {
        revision=m.revision;
        net.room=m.room;
        net.me=m.you;
        if (!m.you) m.lobby.open=net.lobby?.open;
        net.lobby=m.lobby;
        const {faction,sub,color}=net.lobby.slots[net.me];
        store.set('online.player',{faction,sub,color});
        if (!net.me) {
          const {map,mode,cap,points,tier,rules}=net.lobby;
          store.set('online.host',{...matchOptions(net.lobby),map,mode,cap,points,tier,rules});
        }
        net.status=m.error || (m.you?'Waiting for the creator to start.':'');
        showScreen(m.you?'join':'host');
      }
      if (m.t==='start') {
        running=true;
        try {
          const setup=m.setup;
          setup.map=cleanMap(setup.map);
          setup.custom=cleanCustom(setup.custom);
          setup.balance=cleanBalance(setup.balance);
          setup.fleetSize=setup.cap;
          await startMatch(setup,'online',net);
          loaded=true;
          send({t:'ready'});
        } catch {
          running=false;
          fail('Match data could not be loaded. Return to multiplayer and try again.');
        }
      }
      if (m.t==='turn' && m.n>=turn) turns.set(m.n,m);
    };
  };
  // advance the simulation by up to `real` seconds; returns steps taken
  net.frame = (real, step) => {
    if (closed || deadline) return 0;
    let steps = 0;
    // The playback clock runs a little slow when few turns are waiting and a little fast when many are, so the buffer holds steady
    const queued = turns.size;
    const rate = queued <= 1 ? 0.85 : queued <= 4 ? 1 : 1 + Math.min(0.5, (queued - 4) * 0.12);
    clock = Math.min(clock + real * rate, 0.5);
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
      for (const cmd of commands) if (cmd.kind==='depart') chatLine('Game',nameOf(cmd.p)+' left the match.');
      step(commands.filter(c=>c.kind!=='depart'));

      clock = Math.max(0, clock - DT); steps++; budget--;
      if (++tickInTurn === TURN) {
        turns.delete(turn);
        if (turn % 5 === 0) send({t:'ack',turn,hash:turn%30===0?G.sim.hash():undefined});
        tickInTurn = 0; turn++;
      }
    }
    // a turn that is late must not store up time to be spent in a rush when it arrives
    if (!turns.has(turn) && tickInTurn === 0) {
      clock = Math.min(clock, DT);
      stalled += real;
      if (stalled > 1.2) playing = false;
    } else stalled = 0;
    net.waiting = !net.dead && !playing ? stalled > 1 : !net.dead && stalled > 0.8;
    net.phase = clamp(clock / DT, 0, 1);
    return steps;
  };
  // browsers pause hidden tabs; keep the match moving for the others
  let ticker = null, lastTick = performance.now();
  const stopTicker = () => { ticker?.terminate(); ticker = null; };
  const workerUrl = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' }));
  ticker = new Worker(workerUrl);
  URL.revokeObjectURL(workerUrl);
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
function enterSession(name,room) {
  store.set('name',cleanName(name));
  lobby=createSession(name,room);
  history.replaceState(null,'',location.pathname);
  showScreen('join');
  lobby.connect();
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
    $('playerName').onchange=()=>store.set('name',cleanName(name()));
    const [id,secret] = (location.hash.startsWith('#join=') ? location.hash.slice(6) : '').split('.');
    body.innerHTML = `
      ${id ? '<button id="accept">Join invited match</button><p class="dim">Enter your name above to join.</p>' : ''}
      <div class="row"><label>Match name <input id="matchName" maxlength="32" value="${esc(store.get('matchName','Starfall match'))}"></label>
      <label><input type="checkbox" id="listed" ${store.get('online.listed',false)?'checked':''}> List publicly</label><button id="hostGame">Create game</button></div>
      <p class="dim">Unlisted games are invite-only. Keep the page open during play. Reloading loses match progress.</p>
      <h3>Open matches</h3><div id="matches">Checking…</div>`;
    if (id) $('accept').onclick=()=>enterSession(name(),{id,secret,name:'Invited match'});
    $('hostGame').onclick=async e=>{
      const button=e.currentTarget;
      button.disabled=true;
      const title=cleanText($('matchName').value).slice(0,32);
      store.set('matchName',title);
      store.set('online.listed',$('listed').checked);
      try {
        const res=await fetch('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({name:title,listed:$('listed').checked}),signal:AbortSignal.timeout(8000)});
        if (!res.ok) throw Error();
        const room=await res.json();
        if (button.isConnected) enterSession(name(),room);
      } catch {
        if (button.isConnected) $('warn').textContent='Cannot create game. Please retry.';
        button.disabled=false;
      }
    };
    async function refresh() {
      if (!body.isConnected) return;
      const matches=await webMatches();
      if (!body.isConnected) return;
      const list=$('matches');
      if (!matches) {
        list.innerHTML='Multiplayer unavailable. <button id="retry">Retry</button>';
        $('retry').onclick=refresh;
        return;
      }
      list.innerHTML=matches.map((m,i)=>`<div class="row"><button data-match="${i}">Join</button>
        <b>${esc(m.name)}</b><span class="dim">${esc(m.mode)} · ${m.players} joined</span></div>`).join('') || '<p class="dim">No public games yet.</p>';
      list.querySelectorAll('[data-match]').forEach(b=>b.onclick=()=>enterSession(name(),matches[b.dataset.match]));
      setTimeout(refresh,2500);
    }
    refresh();
  },
};

screens.host = {
  wide: true,
  html() {
    const d = lobby.lobby;
    const free = d.slots.filter((s) => s.control === 'open').length;
    return `<h2>Host a match</h2>
      <div class="row"><label>Game type <select data-field="mode">${option('waves','Waves',d.mode)}${option('skirmish', 'Skirmish: build a base', d.mode)}${option('fleet', 'Fleet battle: spend points on ships', d.mode)}</select></label></div>
      ${setupForm(d, true)}
      ${appearancePanel(d.slots[0])}
      ${d.mode === 'fleet' ? fleetBuilder(d, true) : ''}
      <p>${free ? free+' open · '+(lobby.room.secret?'Invite only':'Public') : 'Match full'}</p>
      <div class="row"><input readonly id="invite" aria-label="Invitation link" value="${esc((lobby.room.external || location.origin)+'/#join='+lobby.room.id+'.'+lobby.room.secret)}"><button id="copyInvite">Copy invite link</button></div>
      <p id="warn" class="error">${esc(lobby.status)}</p>
      ${lobbyChat()}
      <p class="dim">Open places nobody joins are left empty.</p>
      <button id="go">Start the match</button> <button data-go="online">Back</button>`;
  },
  wire(root) {
    const box = root.querySelector('.box');
    $('copyInvite').onclick=async e=>{
      const button=e.currentTarget;
      try { await navigator.clipboard.writeText($('invite').value); button.textContent='Copied'; }
      catch { $('invite').select(); button.textContent='Select and copy'; }
    };
    const redraw = () => { if (currentScreen === 'host') showScreen('host'); };
    wireSetup(box, lobby.lobby, () => { lobby.shareLobby(); redraw(); }, true);
    wireAppearance(root,lobby);
    if (lobby.lobby.mode === 'fleet') wireFleetBuilder(root, lobby.lobby, () => { lobby.shareLobby(); redraw(); });
    wireLobbyChat(root);
    root.querySelector('#go').onclick = () => {
      const setup = makeSetup(lobby.lobby);
      if (soloSide(setup)) { root.querySelector('#warn').textContent = setup.waves?.variant === 'defense' ? 'Choose a larger map or leave a slot for the invading AI.' : 'At least two different teams need to take part.'; return; }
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
        <p>${esc(lobby.room.name)}</p>
        <p id="warn" class="error">${esc(lobby.status)}</p>
        <button data-go="online">Back</button>`;
    }
    const map = l.mapName || allMaps()[l.map]?.name || l.map;
    const fleet = l.mode === 'fleet';
    l.open = guestOpen;
    return `<h2>Lobby</h2><p>${esc(lobby.status)}</p>
      <p class="dim">${l.mode === 'waves' ? `Waves · ${esc(l.variant)} every ${l.seconds}s${l.variant === 'production' ? '' : ` × ${l.count}`}` : fleet ? 'Fleet battle' : 'Skirmish'} · ${esc(l.planet)} / ${esc(l.orbit)} · Map: ${esc(map)} · ${esc(l.cap)} units per player${fleet ? ` · ${Number(l.points).toLocaleString('en-US')} points${TIER_NAMES[l.tier] && l.tier ? ` · ships start at ${TIER_NAMES[l.tier]}` : ''}` : ''}</p>
      <table class="slots">${l.slots.map((s, i) => `<tr><td style="color:${PLAYER_COLORS[s.color]?.css}">${i === lobby.me ? `<select id="pickColor" style="color:${PLAYER_COLORS[s.color]?.css}">${PLAYER_COLORS.map((c, k) => option(k, `■ ${c.name}`, s.color)).join('')}</select>` : '■'}</td><td>${esc(s.control === 'net' || s.control === 'human' ? s.name : s.control === 'ai' ? `AI ${s.level}` : s.control)}</td>
        <td>${i === lobby.me ? `<select id="pick">${FACTION_IDS().map((f) => option(f, DATA.factions[f].name, s.faction)).join('')}</select> <select id="pickSub">${subOptions(s.faction, s.sub)}</select>` : DATA.factions[s.faction] ? `${DATA.factions[s.faction].name}<br><small>${esc(subOf(DATA, s.faction, s.sub).name)}</small>` : ''}</td><td>${l.mode === 'waves' && l.variant === 'defense' ? (s.control === 'ai' ? 'Invaders' : s.control === 'open' || s.control === 'closed' ? 'Spare' : 'Defenders') : `Team ${Number(s.team)+1}`}</td><td class="dim">Start ${(s.place ?? i) + 1}</td></tr>`).join('')}</table>
      ${appearancePanel(l.slots[lobby.me])}
      ${fleet && l.slots[lobby.me] ? fleetPanel(l, lobby.me, true, true) : ''}
      ${lobbyChat()}
      <button data-go="online">Leave</button>`;
  },
  wire(root) {
    const pick = root.querySelector('#pick');
    const color = () => +root.querySelector('#pickColor').value;
    if (pick) pick.onchange = () => lobby.pick(pick.value, undefined, color());
    const pickSub = root.querySelector('#pickSub');
    if (pickSub) pickSub.onchange = () => lobby.pick(pick.value, pickSub.value, color());
    const pickColor = root.querySelector('#pickColor');
    if (pickColor) pickColor.onchange = () => lobby.pick(pick.value, pickSub.value, color());
    if (root.querySelector('#lobbyForm')) wireLobbyChat(root);
    const l = lobby.lobby;
    if (l) wireAppearance(root,lobby);
    if (l && l.mode === 'fleet' && l.slots[lobby.me]) {
      root.querySelectorAll('details[data-fleet]').forEach((el) => el.addEventListener('toggle', () => { guestOpen = el.open ? +el.dataset.fleet : null; }));
      wireFleetBuilder(root, l, () => showScreen('join'), (slot) => { guestOpen = l.open; lobby.sendFleet(slot.fleet || null); });
    }
  },
};
