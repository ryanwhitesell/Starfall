const http = require('node:http');
const {readFileSync} = require('node:fs');
const {randomBytes, randomInt} = require('node:crypto');
const {WebSocketServer} = require('ws');
const admin = require('./admin.cjs');
const {DATA, BUILD, PROTOCOL, cleanName, cleanText, cleanCommand, subKey, rosterOf} = require('./dist/rules.cjs');

const token = () => randomBytes(18).toString('base64url');
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
function check(ok) { if (!ok) throw Error('Invalid settings'); }
function send(ws, message) {
  if (ws?.readyState !== 1) return;
  if (ws.bufferedAmount > 2e6) return ws.terminate();
  ws.send(JSON.stringify(message));
}
function refuse(ws, why) {
  send(ws, {t:'refuse', why});
  ws.close();
}
function fleetFor(s, fleet) {
  if (!fleet) return;
  const allowed = rosterOf(DATA, s.faction, s.sub);
  return Object.fromEntries(Object.entries(fleet).filter(([id,n]) => allowed.includes(id) && integer(n,500)));
}
function settings(d, members) {
  const slots = d.slots;
  check(Array.isArray(slots) && slots.length >= 2 && slots.length <= 8);
  check(typeof d.map === 'string' && /^[\w-]{1,80}$/.test(d.map));
  check(!DATA.maps[d.map] || DATA.maps[d.map].starts.length === slots.length);
  check(integer(d.cap,500) && d.cap >= 20 && ['skirmish','fleet'].includes(d.mode));
  for (const key of ['color','place']) check(new Set(slots.map(s=>s[key])).size === slots.length);
  const guests = new Map(members.slice(1).map(p=>[p.id,p]));
  const next = slots.map((s,i) => {
    check(integer(s.color,7) && integer(s.place,slots.length-1) && integer(s.team,7));
    check(typeof s.faction === 'string' && Object.hasOwn(DATA.factions,s.faction));
    check(i === 0 ? s.control === 'human' : ['net','open','closed','ai'].includes(s.control));
    const slot = {control:s.control, color:s.color, place:s.place, team:s.team,
      level:['easy','hard'].includes(s.level)?s.level:'normal',
      bonus:[50,75,100,125,150,200].includes(s.bonus)?s.bonus:100,
      faction:s.faction, sub:subKey(DATA,s.faction,s.sub)};
    if (s.control === 'net') {
      const guest = guests.get(s.member);
      check(guest);
      guests.delete(s.member);
      const old = guest.room.d.slots[guest.slot];
      Object.assign(slot,{member:guest.id,name:guest.name,faction:old.faction,sub:old.sub,fleet:old.fleet});
    } else {
      if (!i) Object.assign(slot,{name:members[0].name,member:members[0].id});
      if (s.fleet) slot.fleet = Object.fromEntries(Object.entries(s.fleet).slice(0,40).filter(([k,v])=>/^[\w-]+$/.test(k)&&integer(v,500)));
    }
    return slot;
  });
  check(!guests.size);
  for (const p of members) p.slot = next.findIndex(s=>s.member===p.id);
  const rules = Object.fromEntries(Object.entries(d.rules || {}).filter(([k,v])=>
    ['alloy','flux','data','income','richness','build','research','squads','tier','allies','short'].includes(k) && integer(v,100000)));
  return {slots:next, rules, rulesOpen:!!d.rulesOpen, mode:d.mode,map:d.map,mapName:cleanText(d.mapName),
    cap:d.cap,points:integer(d.points,50000)?d.points:4000,tier:integer(d.tier,3)?d.tier:0};
}

class Room {
  constructor(name,listed) {
    this.id = token();
    this.name = name;
    this.creator = token();
    this.secret = listed ? '' : token();
    this.members = [];
    this.updated = Date.now();
    this.revision = 0;
    this.turn = 0;
    this.history = new Map();
    this.hashes = new Map();
    this.pending = [];
    this.stalls = 0;
  }
  broadcast(m) { for (const p of this.members) send(p.ws,m); }
  snapshot(p, error) {
    send(p.ws,{t:'lobby',lobby:this.d,you:p.slot,revision:this.revision, error,
      room:{id:this.id,name:this.name,secret:this.secret,external:this.external}});
  }
  share() {
    this.updated = Date.now();
    this.revision++;
    for (const p of this.members) this.snapshot(p);
  }
  join(ws,m) {
    if (this.running) {
      const p = this.members.find(p=>p.resume===m.resume);
      if (!p || !integer(m.next,this.turn) || this.turn-m.next>600 || m.next<=p.ack)
        return refuse(ws,'Match underway or reconnect expired. Reloading loses match state.');
      const previous = p.ws;
      p.ws = ws;
      ws.player = p;
      previous?.terminate();
      p.until = null;
      send(ws,{t:'resumed'});
      for (let n=m.next;n<this.turn;n++) send(ws,this.history.get(n));
      return;
    }
    const p = {id:token(),resume:token(),ws,room:this,name:cleanName(m.name),slot:0,ack:-1};
    if (this.creator) {
      if (m.creator !== this.creator) return refuse(ws,'Waiting for the creator.');
      this.d = settings(m.lobby,[p]);
      this.creator = null;
    } else {
      if (this.secret && this.secret!==m.secret) return refuse(ws,'Invalid invitation.');
      p.slot = this.d.slots.findIndex(s=>s.control==='open');
      if (p.slot<0) return refuse(ws,'Match full.');
      Object.assign(this.d.slots[p.slot],{control:'net',name:p.name,member:p.id,fleet:undefined});
    }
    const mine = this.d.slots[p.slot];
    const pref = m.preferences;
    if (typeof pref?.faction === 'string' && Object.hasOwn(DATA.factions,pref.faction)) {
      mine.faction = pref.faction;
      mine.sub = subKey(DATA,mine.faction,pref.sub);
      const other = this.d.slots.find(s=>s.color===pref.color);
      if (integer(pref.color,7) && (!other || other.control==='open')) {
        if (other) other.color=mine.color;
        mine.color=pref.color;
      }
    }
    ws.player = p;
    this.members.push(p);
    send(ws,{t:'welcome',resume:p.resume});
    this.share();
  }
  remove(p) {
    this.members = this.members.filter(x=>x!==p);
    if (!this.members.length) return this.end('Room closed.');
    if (this.running) {
      this.pending.push({kind:'depart',p:p.slot});
      return;
    }
    const slots = this.d.slots;
    slots[p.slot] = {...slots[p.slot],control:'open',member:undefined,name:undefined,fleet:undefined};
    if (!p.slot) {
      const owner = this.members[0];
      [slots[0],slots[owner.slot]] = [slots[owner.slot],slots[0]];
      slots[0].control = 'human';
      owner.slot = 0;
      if (!Object.hasOwn(DATA.maps,this.d.map)) {
        const map = Object.keys(DATA.maps).find(k=>DATA.maps[k].starts.length===slots.length);
        if (!map) return this.end('Custom map unavailable.');
        this.d.map = map;
        this.d.mapName = DATA.maps[map].name;
      }
    }
    this.share();
  }
  start(setup) {
    const d = this.d;
    check(setup.map.starts.length === d.slots.length);
    const players = d.slots.map(s=>({...s,control:s.control==='open'?'closed':s.control,
      name:s.name || (s.control==='ai'?'AI '+(s.color+1):'Player'),
      points:Math.max(500,Math.min(50000,Math.round(d.points*s.bonus/100)))}));
    check(new Set(players.filter(p=>p.control!=='closed').map(p=>p.team)).size>=2);
    const custom = setup.custom || {};
    check(Array.isArray(setup.map.starts) && setup.map.starts.every(s=>Number.isFinite(s.x) && Number.isFinite(s.z)));
    check(Object.keys(custom.ships||{}).every(k=>/^s_[a-z0-9]{3,24}$/.test(k)));
    this.base = {...DATA.ships,...DATA.structures,...custom.ships};
    const start={t:'start',setup:{players,custom,map:setup.map,balance:setup.balance,seed:randomInt(1e9),
      mode:d.mode==='fleet'?'fleet':'war',tier:d.mode==='fleet'?d.tier:0,cap:d.cap,
      rules:d.mode==='fleet'?undefined:{...d.rules,bonus:players.map(p=>p.bonus)}}};
    check(JSON.stringify(start).length<=512000);
    this.running=true;
    this.since=Date.now();
    this.broadcast(start);
  }
  message(p,m) {
    if (m.t==='leave') { p.ws.player=null; p.ws.close(); return this.remove(p); }
    if (m.t==='ping') return send(p.ws,{t:'pong',time:Number(m.time)});
    if (m.t==='chat') {
      const text = cleanText(m.text);
      if (text) this.broadcast({t:'chat',p:p.slot,text});
      return;
    }
    if (!this.running) {
      const s=this.d.slots[p.slot];
      if (m.t==='pick' && typeof m.faction==='string' && Object.hasOwn(DATA.factions,m.faction)) {
        if (s.faction!==m.faction || s.sub!==m.sub) delete s.fleet;
        s.faction=m.faction;
        s.sub=subKey(DATA,s.faction,m.sub);
        if (integer(m.color,7)) {
          const other=this.d.slots.find(x=>x.color===m.color);
          if (other) other.color=s.color;
          s.color=m.color;
        }
      } else if (m.t==='fleet') s.fleet=fleetFor(s,m.fleet);
      else if (!p.slot && ['settings','start'].includes(m.t)) {
        if (m.revision!==this.revision) return this.snapshot(p,'Lobby changed. Check settings and retry.');
        if (m.t==='start') return this.start(m.setup);
        this.d=settings(m.lobby,this.members);
      } else return;
      return this.share();
    }
    if (m.t==='ready') p.ready=true;
    if (m.t==='cmd' && p.ready && this.pending.length<256) {
      const cmd=cleanCommand(m.cmd,p.slot,this.base);
      if (cmd) this.pending.push(cmd);
    }
    if (m.t==='ack' && integer(m.turn,this.turn-1) && m.turn>p.ack) {
      p.ack=m.turn;
      p.progress=Date.now();
      if (m.turn%30===0 && ['number','string'].includes(typeof m.hash)) {
        if (this.hashes.has(m.turn) && this.hashes.get(m.turn)!==m.hash)
          return this.end('Desync in room '+this.id+' at turn '+m.turn);
        this.hashes.set(m.turn,m.hash);
      }
    }
  }
  tick(now) {
    if (!this.running) {
      if (now-this.updated>(this.creator?30000:1800000)) this.end('Lobby expired.');
      return;
    }
    for (const p of [...this.members]) {
      if (p.until && now>=p.until) this.remove(p);
      else if (!p.until && (!p.ready || this.turn-p.ack>25) && now-(p.progress||this.since)>60000) {
        refuse(p.ws,'Loading or playback timed out.');
        this.remove(p);
      }
    }
    if (this.closed) return;
    if (this.members.some(p=>!p.ready || this.turn-p.ack>25)) {
      if (!this.waiting && this.turn) this.stalls++;
      this.waiting=true;
      return;
    }
    this.waiting=false;
    const n=this.turn++;
    const turn={t:'turn',n,cmds:this.pending.splice(0)};
    this.history.set(n,turn);
    this.history.delete(n-600);
    this.hashes.delete(n-600);
    this.broadcast(turn);
  }
  end(reason) {
    this.desync=reason.startsWith('Desync');
    this.closed=true;
    for (const p of this.members) if (p.ws) refuse(p.ws,reason);
    this.members=[];
  }
}

function createServer(options={}) {
  const instance=token();
  const active=options.active;
  const rooms=new Map();
  const handleAdmin=active && admin.createAdmin({...options,instance,roomCount:()=>rooms.size});
  const files=new Map(['index.html','starfall-designer.html'].map(f=>['/'+f,readFileSync(__dirname+'/dist/'+f)]));
  // TLS may terminate at the proxy. Match the browser origin independently
  // of the internal Host header, for both room creation and socket upgrades.
  const origins = active ? admin.origins(active) : new Set((process.env.ORIGIN || '').split(',').map(s=>s.trim()).filter(Boolean));
  const originOK = req => origins.size
    ? origins.has(req.headers.origin)
    : req.headers.origin === 'http://' + req.headers.host;
  let draining=false, lastTick=Date.now();
  const metrics={disconnects:0,desyncs:0,stalls:0,maxTickDelayMs:0};
  const server=http.createServer(async(req,res)=>{
    const reply=(status,value,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(Buffer.isBuffer(value)?value:JSON.stringify(value));
    };
    const path=req.url.split('?')[0];
    if (path==='/favicon.ico') return reply(204,null);
    if (path==='/health') return reply(draining?503:200,{build:BUILD,instance,rooms:rooms.size,draining,...metrics});
    if (path==='/api/admin' && handleAdmin) {
      if (!originOK(req)) return reply(403,{error:'Origin is not allowed.'});
      try { return await handleAdmin(req,res,reply); }
      catch { return reply(500,{error:'Server administration unavailable.'}); }
    }
    if (path==='/api/rooms' && req.method==='POST') {
      if (!originOK(req)) return reply(403,{});
      try {
        let body='';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body+=chunk;
          if (body.length>1024) return reply(413,{});
        }
        const m=JSON.parse(body);
        if (draining || rooms.size>=100) return reply(503,{});
        const room=new Room(cleanText(m.name).slice(0,32)||'Match',m.listed===true);
        room.external=active?.external;
        rooms.set(room.id,room);
        return reply(201,{id:room.id,name:room.name,creator:room.creator,secret:room.secret});
      } catch { return reply(400,{}); }
    }
    if (path==='/api/rooms') return reply(draining?503:200,[...rooms.values()]
      .filter(r=>!r.secret && r.d && !r.closed && !r.running && r.d.slots.some(s=>s.control==='open'))
      .map(r=>({id:r.id,name:r.name,players:r.members.length,mode:r.d.mode,build:BUILD})));
    const file=files.get(path==='/'?'/index.html':path);
    return file?reply(200,file,'text/html; charset=utf-8'):reply(404,{});
  });
  const sockets=new WebSocketServer({server,path:'/ws',maxPayload:512000,
    verifyClient:({req})=>originOK(req)&&sockets.clients.size<800});
  sockets.on('connection',ws=>{
    ws.on('error',()=>ws.terminate());
    ws.alive=true;
    ws.on('pong',()=>ws.alive=true);
    const deadline=setTimeout(()=>{if (!ws.player) ws.terminate();},10000);
    let start=Date.now(), count=0, bytes=0;
    ws.on('message',(raw,binary)=>{
      if (ws.readyState!==1) return;
      if (Date.now()-start>=1000) { start=Date.now(); count=bytes=0; }
      if (binary || ++count>100 || (bytes+=raw.length)>1e6) return ws.terminate();
      const p=ws.player;
      try {
        const m=JSON.parse(raw);
        if (p) {
          if (p.ws===ws && p.room.members.includes(p)) p.room.message(p,m);
          return;
        }
        if (m.t!=='hello'||m.version!==BUILD||m.protocol!==PROTOCOL) return refuse(ws,'Version changed. Refresh the page.');
        const room=rooms.get(m.id);
        if (!room || room.closed || (draining && !room.running)) return refuse(ws,'Room unavailable or expired.');
        room.join(ws,m);
      } catch {
        if (p && !p.room.running) p.room.snapshot(p,'Invalid lobby settings.');
        else refuse(ws,'Invalid session message.');
      }
    });
    ws.on('close',()=>{
      clearTimeout(deadline);
      const p=ws.player;
      if (!p || p.ws!==ws || !p.room.members.includes(p)) return;
      if (!p.room.running) return p.room.remove(p);
      metrics.disconnects++;
      p.ws=null;
      p.until=Date.now()+30000;
    });
  });
  const clock=setInterval(()=>{
    const now=Date.now();
    metrics.maxTickDelayMs=Math.max(metrics.maxTickDelayMs,now-lastTick-100);
    lastTick=now;
    for (const r of rooms.values()) {
      r.tick(now);
      metrics.stalls+=r.stalls;
      r.stalls=0;
      if (r.closed) {
        if (r.desync) metrics.desyncs++;
        rooms.delete(r.id);
      }
    }
    if (draining && !rooms.size && server.listening) server.close();
  },100);
  const heartbeat=setInterval(()=>{
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive=false; ws.ping(); }
    }
  },10000);
  server.drain=()=>{ draining=true; };
  server.on('close',()=>{clearInterval(clock); clearInterval(heartbeat); sockets.close();});
  return server;
}
module.exports={createServer,Room};
if (require.main===module) {
  const file=process.env.STARFALL_CONFIG || __dirname+'/server.yaml';
  if (process.argv.includes('--worker')) {
    const active=admin.load(file);
    const server=createServer({file,active,restart:()=>process.exit(75)});
    server.listen(active.port,active.host,()=>{
      console.log('Starfall listening on',active.host,active.port);
      process.send?.('ready');
    });
    process.on('SIGUSR2',server.drain);
    process.on('disconnect',()=>process.exit(0));
  } else {
    // Keep one small supervisor alive while the entire game process is replaced.
    let child, previous, stopping=false;
    function launch() {
      let ready=false;
      child=require('node:child_process').fork(__filename,['--worker'],{cwd:__dirname,windowsHide:true});
      child.on('message',msg=>{
        if (msg==='ready') {
          ready=true;
          previous=admin.load(file);
        }
      });
      child.on('exit',code=>{
        if (stopping) return;
        if (code===75 && ready) return launch();
        if (!ready && previous) {
          console.error('Startup failed. Restoring the previous listener settings.');
          admin.save(file,previous);
          previous=null;
          return launch();
        }
        process.exitCode=code ?? 1;
      });
    }
    for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{stopping=true; child.kill();});
    process.on('SIGUSR2',()=>child.kill('SIGUSR2'));
    launch();
  }
}
