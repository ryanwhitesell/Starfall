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
function describeLobbyMap(d) {
  const map = lobbyMaps(d)[d.map];
  d.mapName = map.name;
  if (Object.hasOwn(DATA.maps,d.map)) delete d.layout;
  else {
    const {size,starts,env,seed,nodes} = cleanMap(map);
    d.layout = {size,starts,env,seed,nodes};
  }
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
  net.mark = (x,z) => send({t:'mark',x:Math.round(x),z:Math.round(z)});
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
  net.toggleReady = () => send({t:'lobbyReady',revision,value:!net.readySlots.includes(net.me)});
  net.shareLobby = () => {
    describeLobbyMap(net.lobby);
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
    crashlog.report(running?'match dropped':'lobby closed',why,{},running?'error':'warn');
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
        describeLobbyMap(d);
        Object.assign(hello,{creator:room.creator,lobby:d});
      } else {
        hello.secret=room.secret;
        if (hello.preferences && Object.hasOwn(DATA.factions,hello.preferences.faction))
          hello.fleet=lastFleet({...hello.preferences,control:'net'});
      }
      send(hello);
    };
    channel.onclose = e => {
      if (closed) return;
      if (!running) return fail('Disconnected. Return to Online multiplayer and try again.');
      if (!deadline) {
        deadline=Date.now()+30000;
        net.waiting=true;
        crashlog.report('connection lost','Reconnecting (code '+e.code+')',{turn},'warn');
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
        crashlog.note('reconnected');
        chatLine('Game','Reconnected.');
        if (loaded) send({t:'ready'});
      }

      if (m.t==='mark' && loaded) showPing(m.p,m.x,m.z);
      if (m.t==='chat') chatLine(nameOf(m.p),m.text,colorOf(m.p));
      if (m.t==='lobbyReady' && m.revision===revision) {
        net.readySlots=m.readySlots;
        if (lobby===net) updateReadyDisplay(net);
      }
      if (m.t==='lobby') {
        net.readySlots=m.readySlots || [];
        revision=m.revision;
        net.room=m.room;
        net.me=m.you;
        m.lobby.open=net.lobby?.open;
        if (net.lobby) m.lobby.rulesOpen=net.lobby.rulesOpen;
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
          setup.map=scaleBattleMap(cleanMap(setup.map),setup.mapScale);
          setup.custom=cleanCustom(setup.custom);
          setup.balance=cleanBalance(setup.balance);
          setup.fleetSize=setup.cap;
          await startMatch(setup,'online',net);
          loaded=true;
          send({t:'ready'});
        } catch (error) {
          crashlog.report('match failed to load',error);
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

function updateReadyDisplay(net) {
  const button = $('lobbyReady');
  if (!button) return;
  const badges = document.querySelectorAll('[data-ready-slot]');
  for (const badge of badges) {
    const ready = net.readySlots.includes(+badge.dataset.readySlot);
    badge.classList.toggle('isReady',ready);
    badge.textContent = ready ? 'Ready' : 'Waiting';
  }
  const mine = net.readySlots.includes(net.me);
  button.textContent = mine ? 'Unready' : 'Ready';
  button.setAttribute('aria-pressed',String(mine));
  $('readyCount').textContent = net.readySlots.length === badges.length
    ? 'Everyone ready' : net.readySlots.length + ' / ' + badges.length + ' ready';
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

screens.host = screens.join = {
  wide: true,
  html() {
    const d = lobby.lobby, guest = lobby.me !== 0;
    if (!d) return `<h2>Join a match</h2><p>${esc(lobby.room.name)}</p>
      <p id="warn" class="error">${esc(lobby.status)}</p><button data-go="online">Back</button>`;
    const free = d.slots.filter((s) => s.control === 'open').length;
    return `<h2>Multiplayer lobby</h2><p class="dim">${esc(lobby.room.name)} &middot; Host: ${esc(d.slots[0].name)}</p>
      <div class="row"><label>Game type <select data-field="mode">${option('waves','Waves',d.mode)}${option('skirmish', 'Skirmish: build a base', d.mode)}${option('fleet', 'Fleet battle: spend points on ships', d.mode)}</select></label></div>
      ${setupForm(d, true)}
      ${appearancePanel(d.slots[lobby.me])}
      ${d.mode === 'fleet' ? fleetBuilder(d, true, lobby.me) : ''}
      <p>${free ? free+' open · '+(lobby.room.secret?'Invite only':'Public') : 'Match full'}</p>
      <div class="row"><input readonly id="invite" aria-label="Invitation link" value="${esc((lobby.room.external || location.origin)+'/#join='+lobby.room.id+'.'+lobby.room.secret)}"><button id="copyInvite">Copy invite link</button></div>
      <p id="warn" class="error">${esc(lobby.status)}</p>
      ${lobbyChat()}
      <p class="dim">Open places nobody joins are left empty.</p>
      <div class="row"><button id="lobbyReady">Ready</button><span id="readyCount" aria-live="polite"></span></div>
      <button id="go" ${guest ? 'disabled' : ''}>Start the match</button> <button data-go="online">Leave</button>`;
  },
  wire(root) {
    const d = lobby.lobby, me = lobby.me;
    if (!d) return;
    const box = root.querySelector('.box');
    $('copyInvite').onclick=async e=>{
      const button=e.currentTarget;
      try { await navigator.clipboard.writeText($('invite').value); button.textContent='Copied'; }
      catch { $('invite').select(); button.textContent='Select and copy'; }
    };
    wireAppearance(root,lobby);
    wireLobbyChat(root);
    $('lobbyReady').onclick=lobby.toggleReady;
    updateReadyDisplay(lobby);
    const redraw = () => showScreen(me ? 'join' : 'host');
    const own = field => box.querySelector(`[data-slot="${me}"][data-field="${field}"]`);
    const faction = own('faction'), sub = own('sub'), color = own('color');
    faction.id='pick'; sub.id='pickSub'; color.id='pickColor';
    if (me) {
      for (const el of [faction,sub,color]) el.onchange = e => {
        e.stopPropagation();
        lobby.pick(faction.value, el === faction ? undefined : sub.value, +color.value);
      };
    }
    // Wait for the authoritative snapshot, since changing maps can move our slot.
    wireSetup(box,d,lobby.shareLobby,true);
    if (d.mode === 'fleet') wireFleetBuilder(root,d,redraw,slot=>{
      if (me && slot === d.slots[me]) lobby.sendFleet(slot.fleet || null);
      else lobby.shareLobby();
    });
    wireLobbyColors(box);
    if (me) return;
    root.querySelector('#go').onclick = () => {
      const setup = makeSetup(lobby.lobby,true);
      if (soloSide(setup)) { root.querySelector('#warn').textContent = setup.waves?.variant === 'defense' ? 'Choose a larger map or leave a slot for the invading AI.' : 'At least two different teams need to take part.'; return; }
      lobby.start(setup);
    };
  },
};


// Native option styling varies by OS. Use a popover for true swatches and
// keep the select as the source of change events and the older-browser fallback.
function wireLobbyColors(box) {
  if (!HTMLElement.prototype.showPopover) return;
  for (const select of box.querySelectorAll('select[data-field="color"]')) {
    const trigger = document.createElement('button');
    const palette = document.createElement('div');
    const label = c => `<span style="background:${c.css}"></span>${c.name}`;
    trigger.type = 'button';
    trigger.className = 'colorChoice';
    trigger.innerHTML = label(PLAYER_COLORS[select.value]) + (select.disabled ? '' : ' &#9662;');
    trigger.disabled = select.disabled;
    trigger.setAttribute('aria-label','Player '+(+select.dataset.slot+1)+' color: '+PLAYER_COLORS[select.value].name);
    select.hidden = true;
    select.after(trigger);
    if (select.disabled) continue;
    palette.popover = 'auto';
    palette.className = 'colorPalette panel';
    palette.setAttribute('aria-label','Choose player color');
    palette.innerHTML = PLAYER_COLORS.map((c,i) =>
      `<button type="button" data-color="${i}" aria-pressed="${i===+select.value}">${label(c)}</button>`).join('');
    trigger.after(palette);
    trigger.popoverTargetElement = palette;
    palette.ontoggle = () => {
      if (!palette.matches(':popover-open')) return;
      const rect = trigger.getBoundingClientRect(), h = palette.offsetHeight;
      palette.style.left = Math.max(6,Math.min(rect.left,innerWidth-palette.offsetWidth-6))+'px';
      palette.style.top = Math.max(6,rect.bottom+h+10<=innerHeight ? rect.bottom+4 : rect.top-h-4)+'px';
      palette.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    palette.onclick = e => {
      const button = e.target.closest('[data-color]');
      if (!button) return;
      palette.hidePopover();
      if (select.value === button.dataset.color) return;
      select.value = button.dataset.color;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    };
    palette.onkeydown = e => {
      const offset = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[e.key];
      if (!offset) return;
      e.preventDefault();
      const buttons = [...palette.children];
      buttons[(buttons.indexOf(document.activeElement)+offset+buttons.length)%buttons.length].focus();
    };
  }
}
