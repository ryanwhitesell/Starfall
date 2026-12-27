const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {WebSocket} = require('ws');
const {createServer, Room} = require('../server.cjs');
const {BUILD,PROTOCOL,DATA,cleanCommand,scaleBattleMap} = require('../dist/rules.cjs');

function draft(map='duel',mode='skirmish') {
  return {mode,map,cap:100,points:4000,slots:DATA.maps[map].starts.map((_,i)=>({
    faction:Object.keys(DATA.factions)[i%2],color:i,place:i,team:i,control:i?'open':'human'
  }))};
}
function fake() {
  return {readyState:1,messages:[],send(raw){this.messages.push(JSON.parse(raw));},close(){this.readyState=3;}};
}
function roomWith(count,mode='skirmish') {
  const r=new Room('test',true);
  const lobby=draft(count>2?'maelstrom':'duel',mode);
  r.join(fake(),{creator:r.creator,lobby});
  for(let i=1;i<count;i++) r.join(fake(),{name:'Guest '+i});
  return r;
}

test('private invites, listings, build checks and last slot over real sockets',{timeout:8000},async t=>{
  const server=createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/rooms';
  const sockets=[];
  t.after(()=>{for(const ws of sockets)ws.terminate();server.close();});
  const list=()=>fetch(api).then(r=>r.json());
  const create=listed=>fetch(api,{method:'POST',headers:{origin},body:JSON.stringify({listed,name:'Room'})}).then(r=>r.json());
  function connect(data){
    return new Promise((resolve,reject)=>{
      const ws=new WebSocket(origin.replace('http','ws')+'/ws',{origin});
      sockets.push(ws);
      ws.on('error',reject);
      ws.on('open',()=>ws.send(JSON.stringify({t:'hello',version:BUILD,protocol:PROTOCOL,...data})));
      ws.on('message',raw=>{
        const m=JSON.parse(raw);
        if (['refuse','lobby'].includes(m.t)) resolve(m);
      });
    });
  }
  assert.equal((await fetch(origin)).status,200);
  assert.equal((await fetch(origin+'/rules.cjs')).status,404);
  assert.equal((await fetch(api,{method:'POST'})).status,403);
  const a=await create(false);
  assert.equal((await connect({...a,lobby:draft()})).you,0);
  assert.deepEqual(await list(),[]);
  assert.equal((await connect({id:a.id})).t,'refuse');
  assert.equal((await connect({...a,version:'old'})).t,'refuse');
  assert.equal((await connect({id:a.id,secret:a.secret})).you,1);
  const b=await create(true);
  await connect({...b,lobby:draft()});
  assert.deepEqual((await list()).map(r=>r.id),[b.id]);
  const result=await Promise.all([connect({id:b.id}),connect({id:b.id})]);
  assert.deepEqual(result.map(m=>m.t).sort(),['lobby','refuse']);
  assert.deepEqual(await list(),[]);
});

test('lobby readiness is advisory, revision-bound and separate from loading',()=>{
  const r=roomWith(2), [host,guest]=r.members;
  const vote=(p,value=true,revision=r.revision)=>r.message(p,{t:'lobbyReady',revision,value});
  const revision=r.revision;
  vote(host);
  vote(guest);
  assert.deepEqual(host.ws.messages.at(-1).readySlots,[0,1]);
  assert.equal(r.revision,revision);
  vote(guest,false);
  r.message(host,{t:'chat',text:'hello'});
  r.message(guest,{t:'style',id:'unknown'});
  assert.deepEqual(r.readySlots(),[0]);
  vote(guest);
  r.message(guest,{t:'settings',revision,lobby:{...r.d,planet:'random'}});
  vote(guest,true,revision);
  assert.deepEqual(r.readySlots(),[]);
  vote(guest);
  r.message(guest,{t:'fleet',fleet:{}});
  assert.deepEqual(r.readySlots(),[]);
  vote(host);
  r.message(host,{t:'start',revision:r.revision,setup:{map:DATA.maps.duel}});
  assert.ok(r.running);
  assert.equal(host.ws.messages.at(-1).setup.planet,'random');
  assert.ok(!host.ready && !guest.ready);
});

test('guest planet reroll resets votes and survives settings edits and match start',()=>{
  const room=roomWith(2), [host,guest]=room.members;
  const edit=(p,changes)=>room.message(p,{t:'settings',revision:room.revision,lobby:{...room.d,...changes}});
  edit(host,{planet:'random',planetSeed:42});
  room.message(host,{t:'lobbyReady',revision:room.revision,value:true});
  edit(guest,{planetSeed:0});
  assert.deepEqual(room.readySlots(),[]);
  for(const p of room.members) assert.equal(p.ws.messages.at(-1).lobby.planetSeed,0);
  edit(host,{orbit:'surface'});
  room.start({map:DATA.maps.duel});
  for(const p of room.members) assert.equal(p.ws.messages.at(-1).setup.planetSeed,0);
});

test('map pings reach only the sender\'s team, and only while playing',()=>{
  const r=roomWith(4), [host,ally,...foes]=r.members;
  const marks=p=>p.ws.messages.filter(m=>m.t==='mark');
  r.d.slots.forEach((s,i)=>{s.team=i<2?0:1;});
  r.message(host,{t:'mark',x:1,z:2});
  assert.equal(marks(host).length,0);
  r.start({map:DATA.maps.maelstrom});
  r.message(host,{t:'mark',x:120,z:-45});
  r.message(host,{t:'mark',x:1,z:1});
  r.message(ally,{t:'mark',x:'far',z:1});
  r.message(ally,{t:'mark',x:1e9,z:1});
  for(const p of [host,ally]) assert.deepEqual(marks(p),[{t:'mark',p:0,x:120,z:-45}]);
  for(const p of foes) assert.equal(marks(p).length,0);
});

test('joining and leaving clears lobby votes',()=>{
  const r=roomWith(1), host=r.members[0];
  r.message(host,{t:'lobbyReady',value:true,revision:r.revision});
  r.join(fake(),{name:'New player'});
  assert.deepEqual(r.readySlots(),[]);
  r.message(host,{t:'lobbyReady',value:true,revision:r.revision});
  r.remove(r.members[1]);
  assert.deepEqual(r.readySlots(),[]);
});

test('guests can edit shared settings and stale writes cannot overwrite them',()=>{
  const r=roomWith(3), [host,guest,other]=r.members;
  const revision=r.revision, lobby=structuredClone(r.d);
  lobby.mode='waves';
  lobby.mapScale=175;
  lobby.rules={income:150};
  lobby.slots[0].fleet={invalid:1};
  lobby.slots[2].bonus=150;
  lobby.slots[3].control='ai';
  r.message(guest,{t:'settings',revision,lobby});
  for(const p of [host,other]) r.message(p,{t:'settings',revision,lobby:{...lobby,mode:'fleet'}});
  assert.equal(r.d.mode,'waves');
  assert.equal(r.d.mapScale,175);
  assert.equal(r.d.rules.income,150);
  assert.equal(r.d.slots[0].fleet,undefined);
  assert.equal(r.d.slots[2].bonus,150);
  assert.equal(r.d.slots[3].control,'ai');
});

test('guest custom maps survive host transfer',()=>{
  const r=roomWith(2), [host,guest]=r.members;
  const layout={size:420,starts:[{x:120,z:30},{x:-180,z:-20}],env:'city',seed:1,
    nodes:[{kind:'alloy',amount:500,x:10,z:0}]};
  r.message(guest,{t:'settings',revision:r.revision,lobby:{...r.d,map:'custom',layout}});
  r.remove(host);
  assert.deepEqual(r.d.layout,layout);
  assert.equal(r.d.map,'custom');
});

test('creator transfer, restricted settings and valid fleet choices',()=>{
  const r=roomWith(3,'fleet');
  const [a,b,c]=r.members;
  r.message(b,{t:'start',revision:r.revision});
  assert.ok(!r.running);
  const ship=DATA.factions.alien.units[0];
  r.message(b,{t:'fleet',fleet:{[ship]:501,invalid:1}});
  assert.deepEqual(r.d.slots[1].fleet,{});
  r.message(b,{t:'fleet',fleet:{[ship]:2}});
  r.remove(a);
  assert.equal(b.slot,0);
  assert.equal(r.d.slots[0].fleet[ship],2);
  assert.equal(c.slot,2);
  assert.equal(r.d.slots[1].control,'open');
});

test('eight players, readiness, slot binding, backpressure, resume and departure',()=>{
  const r=roomWith(8);
  const [a,b,...others]=r.members;
  const now=Date.now();
  r.start({map:DATA.maps.maelstrom});
  for(const p of others) r.message(p,{t:'ready'});
  r.message(a,{t:'ready'});
  r.tick(now);
  assert.equal(r.turn,0);
  r.message(b,{t:'ready'});
  r.message(b,{t:'cmd',cmd:{kind:'repair',p:0,ids:[1],on:false}});
  for(let i=0;i<40;i++) r.tick(now+i*100);
  assert.equal(r.turn,25);
  assert.equal(r.history.get(0).cmds[0].p,1);
  assert.equal(r.history.get(0).cmds[0].on,false);
  r.message(b,{t:'ack',turn:100});
  assert.equal(b.ack,-1);
  b.ws=null;
  const ws=fake();
  r.join(ws,{resume:b.resume,next:20});
  assert.deepEqual(ws.messages.slice(1).map(m=>m.n),[20,21,22,23,24]);
  a.ws=null;
  a.until=now+30000;
  for(const p of [b,...others]) r.message(p,{t:'ack',turn:24});
  r.tick(now+30001);
  assert.equal(r.members.length,7);
  assert.deepEqual(r.history.get(25).cmds,[{kind:'depart',p:0}]);
  r.message(b,{t:'ack',turn:25});
  assert.equal(b.ack,25);
});

test('desync stops the match and malformed commands are dropped',()=>{
  assert.equal(cleanCommand({kind:'move',ids:[1]},0,{}),null);
  const r=roomWith(2);
  r.start({map:DATA.maps.duel});
  for(const p of r.members) r.message(p,{t:'ready'});
  r.tick(Date.now());
  for(const p of r.members) r.message(p,{t:'ack',turn:0,hash:p.slot});
  assert.ok(r.closed);
});

const code=['dmath','tech','ai','sim','powers'].map(f=>readFileSync('src/'+f+'.js','utf8')).join('\n');
const createSim=new Function('DATA',code+'\nreturn createSim')(DATA);
for(const mode of ['skirmish','fleet']) test(mode+' seeded replay',()=>{
  const r=roomWith(2,mode);
  r.start({map:DATA.maps.duel});
  const setup=r.members[0].ws.messages.at(-1).setup;
  setup.seed=4315;
  setup.fleetSize=100;
  const sims=[0,1].map(()=>createSim(DATA,structuredClone(setup)));
  const ids=sims[0].ships.filter(s=>s.p===0&&!s.def.structure).map(s=>s.id);
  assert.ok(ids.length);
  const cmd=cleanCommand({kind:'move',x:0,z:0,ids},0,{});
  for(let i=0;i<180;i++){
    for(const sim of sims) sim.step(i===3?[cmd]:[]);
    if(i%30===29) assert.equal(sims[0].hash(),sims[1].hash());
  }
  assert.equal(sims[0].hash(),mode==='fleet'?3513979195:2930271215);
});

test('thirty simulated minutes keep replay and hash buffers bounded',()=>{
  const r=roomWith(8);
  r.start({map:DATA.maps.maelstrom});
  for(const p of r.members){
    r.message(p,{t:'ready'});
    p.ws.send=()=>{};
  }
  const start=Date.now();
  for(let i=0;i<18000;i++){
    r.tick(start+i*100);
    if(i%5===0) for(const p of r.members) r.message(p,{t:'ack',turn:i,hash:i});
  }
  assert.equal(r.turn,18000);
  assert.equal(r.history.size,600);
  assert.equal(r.hashes.size,20);
});

test('a missing ready expires without holding the other players',()=>{
  const r=roomWith(3);
  r.start({map:DATA.maps.maelstrom});
  for(const p of r.members.slice(1)) r.message(p,{t:'ready'});
  r.tick(r.since+60001);
  assert.equal(r.members.length,2);
  assert.equal(r.turn,1);
});

test('AI setup, slot remapping and stale owner changes',()=>{
  const r=roomWith(2);
  const [host,guest]=r.members;
  const larger=draft('maelstrom');
  larger.slots[7]= {...r.d.slots[1],color:7,place:7};
  larger.slots[2].control='ai';
  const revision=r.revision;
  r.message(host,{t:'settings',revision,lobby:larger});
  assert.equal(guest.slot,7);
  r.message(host,{t:'start',revision,setup:{map:DATA.maps.maelstrom}});
  assert.ok(!r.running);
  r.message(host,{t:'start',revision:r.revision,setup:{map:DATA.maps.maelstrom}});
  assert.equal(guest.ws.messages.at(-1).setup.players[2].control,'ai');
});

test('TLS proxy accepts configured browser origins on HTTP and WebSocket routes',async t=>{
  const old=process.env.ORIGIN;
  let server;
  try {
    process.env.ORIGIN='https://play.example.org, http://localhost:3000';
    server=createServer();
  } finally {
    if (old===undefined) delete process.env.ORIGIN;
    else process.env.ORIGIN=old;
  }
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const address='127.0.0.1:'+server.address().port;
  for(const [origin,allowed] of [['https://play.example.org',true],['http://localhost:3000',true],['https://play.example.org.invalid',false]]) {
    const response=await fetch('http://'+address+'/api/rooms',{method:'POST',headers:{origin},body:'{}'});
    assert.equal(response.status,allowed?201:403);
    const accepted=await new Promise(resolve=>{
      const ws=new WebSocket('ws://'+address+'/ws',{origin,handshakeTimeout:3000});
      ws.on('open',()=>{ws.close();resolve(true);});
      ws.on('error',()=>resolve(false));
    });
    assert.equal(accepted,allowed);
  }
});

test('restored guest fleets and cosmetic changes are restricted to the current roster',()=>{
  const r=roomWith(2,'fleet');
  const [a,b]=r.members;
  const faction='alien', sub='vassal';
  const specialist=DATA.factions[faction].subs[sub].unit;
  const old=DATA.factions[faction].subs.silent.unit;
  r.message(b,{t:'pick',faction,sub,fleet:{[specialist]:1,[old]:2,unknown:3}});
  assert.deepEqual(r.d.slots[b.slot].fleet,{[specialist]:1});
  r.message(b,{t:'style',id:specialist,style:{paint:'steel',seed:123,hull:9999}});
  r.message(b,{t:'style',id:old,style:{paint:'steel',seed:222}});
  const id=DATA.factions[faction].units[0];
  r.message(b,{t:'style',id,style:{paint:'unknown',seed:-10}});
  r.start({map:DATA.maps.duel});
  const setup=a.ws.messages.at(-1).setup;
  assert.deepEqual(setup,b.ws.messages.at(-1).setup);
  assert.deepEqual(setup.players[0].styles,{});
  assert.deepEqual(setup.players[1].styles,{[specialist]:{paint:'steel',seed:123},[id]:{paint:'faction',seed:0}});
  const styled=createSim(DATA,structuredClone(setup));
  delete setup.players[1].styles;
  const standard=createSim(DATA,setup);
  for(let i=0;i<180;i++){ styled.step([]); standard.step([]); }
  assert.equal(styled.hash(),standard.hash());
});

function waveMatch(variant) {
  const r = roomWith(variant==='defense'?1:2,'waves');
  Object.assign(r.d,{variant,count:3,seconds:30,planet:'siege',orbit:'near'});
  r.start({map:DATA.maps.duel});
  const setup=r.members[0].ws.messages.at(-1).setup;
  assert.equal(setup.waves.variant,variant);
  assert.equal(setup.planet,'siege');
  assert.equal(setup.orbit,'near');
  setup.seed=4315;
  return createSim(DATA,setup);
}
function advance(sim,to) {
  while(sim.tick<to) sim.step([]);
}
test('assembly waits, validates roster and points, repeats and respects the final drop',()=>{
  const sims=[waveMatch('assembly'),waveMatch('assembly')];
  for(const sim of sims) {
    const p=sim.players[0], type=p.roster[0];
    assert.equal(sim.ships.length,0);
    assert.equal(cleanCommand({kind:'dropZone',x:1},0,sim.base),null);
    sim.step([{kind:'waveAdd',p:0,type:'nexus'}]);
    assert.equal(p.queued,0);
    sim.step(Array(512).fill({kind:'waveAdd',p:0,type}));
    assert.ok(p.spent<=p.points && p.queued<=100);
    sim.step([{kind:'waveClear',p:0},{kind:'waveAdd',p:0,type},{kind:'dropZone',p:0,x:-120,z:67}]);
    advance(sim,899);
    assert.equal(sim.ships.length,0);
    assert.equal(sim.winner,-1);
    sim.step([]);
    assert.equal(p.queued,0);
    assert.equal(p.spent,0);
    assert.ok(sim.ships.some(s=>s.p===0 && s.type===type && Math.abs(s.x+120)<15 && s.jumpTick===900));
    assert.ok(sim.ships.some(s=>s.p===1));
    advance(sim,2700);
    assert.equal(sim.wave.done,true);
    assert.ok(sim.players.every(p=>p.units<=100));
    sim.step([{kind:'resign',p:1}]);
    advance(sim,2710);
    assert.equal(sim.winner,0);
  }
  assert.equal(sims[0].hash(),sims[1].hash());
});
test('production holds finished squads, rejects hostile drop zones',()=>{
  const sim=waveMatch('production'), p=sim.players[0], type=p.roster[0];
  assert.equal(sim.placement(0,'reactor',50,0).ok,false);
  const yard=sim.spawn(0,'shipyard',-245,40,0).members[0];
  p.alloy=p.flux=5000;
  sim.step([{kind:'produce',p:0,id:yard,unit:type},{kind:'dropZone',p:0,x:300,z:0}]);
  assert.notEqual(p.drop.x,300);
  advance(sim,899);
  assert.equal(p.batch.length,1);
  assert.ok(p.queued>0);
  sim.step([]);
  assert.equal(p.queued,0);
  assert.ok(sim.ships.some(s=>s.jumpTick===900));
});
test('defense spawns attackers without bases and ends after the last group dies',()=>{
  const sim=waveMatch('defense');
  assert.ok(sim.players[1].invader);
  sim.ships.find(s=>s.type==='nexus').hull=1e8; // isolate the final-wave victory check
  advance(sim,899);
  assert.equal(sim.winner,-1);
  assert.ok(sim.ships.every(s=>s.p===0));
  sim.step([]);
  assert.ok(sim.ships.some(s=>s.p===1 && s.jumpTick===900));
  advance(sim,2700);
  assert.equal(sim.winner,-1);
  sim.step([{kind:'resign',p:1}]);
  advance(sim,2710);
  assert.equal(sim.winner,0);
});

test('co-op defense joins humans on one team and reserves one spare start',()=>{
  const r=roomWith(3,'waves');
  Object.assign(r.d,{variant:'defense',seconds:-1,count:10000,orbit:'bad',planet:'bad'});
  r.start({map:DATA.maps.maelstrom});
  const setup=r.members[0].ws.messages.at(-1).setup;
  assert.deepEqual(setup.waves,{variant:'defense',seconds:60,count:5});
  assert.equal(setup.planet,'map');
  assert.equal(setup.orbit,'standard');
  assert.equal(setup.players.filter(p=>p.control==='ai').length,1);
  assert.ok(setup.players.slice(0,3).every(p=>p.team===0));
  const sim=createSim(DATA,setup);
  sim.step([0,1].map(p=>({kind:'resign',p})));
  advance(sim,10);
  assert.equal(sim.winner,-1);
  sim.step([{kind:'resign',p:2}]);
  advance(sim,20);
  assert.equal(sim.winner,1);
});

test('maximum assembly drop respects every player cap and keeps coordinates finite',()=>{
  const r=roomWith(8,'waves');
  Object.assign(r.d,{variant:'assembly',seconds:30,count:3,points:50000,cap:500});
  r.start({map:DATA.maps.maelstrom});
  const setup=r.members[0].ws.messages.at(-1).setup;
  setup.seed=42;
  const sim=createSim(DATA,setup);
  advance(sim,930);
  assert.ok(sim.ships.length>3000);
  assert.ok(sim.players.every(p=>p.units<=500 && p.queued===0));
  assert.ok(sim.ships.every(s=>Number.isFinite(s.x+s.z+s.hull)));
});

for(const mode of ['skirmish','waves']) test(mode+' holds completed player capitals until assigned a legal drop',()=>{
  const r=roomWith(2,mode);
  Object.assign(r.d,{variant:'production',seconds:30,rules:{tier:2,alloy:10000,flux:5000,build:400}});
  r.start({map:DATA.maps.duel});
  const sim=createSim(DATA,r.members[0].ws.messages.at(-1).setup);
  const p=sim.players[1], type=p.roster[4];
  p.levels.drydock=2;
  const yard=sim.spawn(1,'drydock',235,30,0).members[0];
  sim.step([cleanCommand({kind:'produce',id:yard,unit:type},1,sim.base)]);
  advance(sim,950);
  assert.equal(p.queued,1);
  assert.equal(p.reserve[0].type,type);
  const deployed=()=>sim.ships.find(s=>s.type===type);
  assert.equal(deployed(),undefined);
  const order=x=>cleanCommand({kind:'warpin',type,x,z:60},1,sim.base);
  sim.step([order(-300)]);
  assert.equal(p.reserve.length,1);
  sim.step([order(100)]);
  assert.equal(p.reserve.length,0);
  assert.equal(p.queued,1);
  if(sim.wave) { advance(sim,1799); assert.equal(deployed(),undefined); }
  advance(sim,sim.wave?1800:1100);
  assert.equal(p.queued,0);
  assert.equal(deployed().p,1);
  assert.ok(deployed().jumpTick>950);
  if(sim.wave) assert.deepEqual([deployed().x,deployed().z],[100,60]);
});

test('an acceleration ring throws its own ships and those sent to it, never past an enemy base',()=>{
  const room=roomWith(2);
  room.start({map:DATA.maps.duel});
  const setup=room.members[0].ws.messages.at(-1).setup;
  const run=()=>{
    const sim=createSim(DATA,structuredClone(setup)), get=q=>sim.byId.get(q.members[0]);
    const base=sim.ships.find(s=>s.p===1&&s.def.kind==='nexus'), way=Math.sign(base.x||1);
    sim.players[1].alloy=9999;
    sim.spawn(1,'reactor',base.x,base.z+70,0);
    const ring=get(sim.spawn(1,'gate',base.x-way*60,0,0));
    const order=(kind,ids,x,z,target)=>cleanCommand({kind,ids,x,z,target},1,sim.base);
    // the exit is held to the ring's reach
    sim.step([order('rally',[ring.id],ring.x,5000)]);
    assert.ok(Math.abs(Math.hypot(ring.rallyX-ring.x,ring.rallyZ-ring.z))<=ring.def.throw+.01);
    sim.step([order('rally',[ring.id],ring.x-way*90,120)]);
    const exit=sim.gateExit(ring), type=sim.players[1].roster[3];
    assert.ok(exit.ok);
    const ship=get(sim.spawn(1,type,ring.x+way*45,0,0)), foe=get(sim.spawn(0,type,ring.x,2,0));
    sim.step([order('move',[ship.id],ring.x,ring.z,ring.id)]);
    assert.equal(ship.order.gate,ring.id);
    advance(sim,400);
    assert.ok(ship.jumpTick>0);
    assert.ok(Math.hypot(ship.x-exit.x,ship.z-exit.z)<70);
    assert.equal(foe.jumpTick,undefined);
    // an exit beside an enemy base keeps the ring shut
    const enemy=sim.ships.find(s=>s.p===0&&s.def.kind==='nexus');
    ring.rallyX=enemy.x;ring.rallyZ=enemy.z;
    assert.equal(sim.gateExit(ring).ok,false);
    const late=get(sim.spawn(1,type,ring.x+4,0,0));
    sim.step([order('move',[late.id],ring.x,ring.z,ring.id)]);
    advance(sim,60);
    assert.equal(late.jumpTick,undefined);
    return sim.ships.map(s=>[s.id,s.x,s.z,s.heading]);
  };
  assert.deepEqual(run(),run());
});

test('all ship costs use standard resources and laboratory research spends Data',()=>{
  for(const ship of Object.values(DATA.ships)) assert.deepEqual(Object.keys(ship.cost).sort(),['alloy','flux']);
  assert.deepEqual(Object.keys(DATA.factions),['human','alien']);
  const sim=waveMatch('production'), p=sim.players[1], type=DATA.factions[p.faction].units[0];
  sim.spawn(1,'lab',p.x??0,p.z??0,0);
  sim.step([]);
  const {cost}=sim.nextResearch(1,type);
  assert.ok(cost.data>0);
  Object.assign(p,{alloy:5000,flux:5000,data:cost.data});
  sim.step([{kind:'research',type,p:1}]);
  assert.equal(p.projects.length,1);
  assert.ok(p.data<1);
});

test('defense range and damage are consistent across factions',()=>{
  for(const f of Object.keys(DATA.factions)) {
    for(const [id,gun,range,minDamage] of [['pdturret','pd',94,1.9],['battery','battery',156,52],['bastion','heavy',165,137]]) {
      const w=DATA.weapons[gun+'_'+f];
      assert.equal(w.range,range);
      assert.ok(w.damage>=minDamage);
      assert.ok(DATA.structures[id].sight>=range);
    }
  }
});

test('custom-map guests receive the host chart and both lower orbits',()=>{
  const room=new Room('custom',true);
  const lobby={...draft(),map:'custom',mapName:'Test map',orbit:'veryLow',
    layout:{size:420,starts:[{x:120,z:30,extra:1},{x:-180,z:-20}]}};
  room.join(fake(),{creator:room.creator,lobby});
  room.join(fake(),{name:'Guest'});
  const guest=room.members[1].ws;
  const snapshot=()=>guest.messages.at(-1).lobby;
  assert.equal(snapshot().orbit,'veryLow');
  assert.deepEqual(snapshot().layout,{size:420,starts:[{x:120,z:30},{x:-180,z:-20}]});
  room.message(room.members[0],{t:'settings',revision:room.revision,lobby:{...room.d,orbit:'surface'}});
  assert.equal(snapshot().orbit,'surface');
  room.start({map:{...DATA.maps.duel,starts:snapshot().layout.starts}});
  assert.equal(guest.messages.at(-1).setup.orbit,'surface');
});

test('custom chart rejects invalid or out-of-bounds start positions',()=>{
  for(const x of [Infinity,NaN,-500,'100']) {
    const room=new Room('invalid',true);
    const lobby={...draft(),map:'custom',layout:{size:420,starts:[{x,z:0},{x:120,z:0}]}};
    assert.throws(()=>room.join(fake(),{creator:room.creator,lobby}));
  }
});

test('multiplayer map size scales space once and preserves starter mining access',()=>{
  for(const map of Object.values(DATA.maps)) for(const percent of [75,100,125,150,175]){
    const scaled=scaleBattleMap(map,percent);
    assert.equal(scaled.size,map.size*percent/100);
    assert.equal(scaled.starts.length,map.starts.length);
    assert.equal(scaled.nodes.length,map.nodes.length);
    for(const [i,node] of scaled.nodes.entries()){
      assert.equal(node.amount,map.nodes[i].amount);
      assert.equal(node.x,map.nodes[i].x*percent/100);
      assert.equal(node.z,map.nodes[i].z*percent/100);
    }
    for(const [i,start] of scaled.starts.entries()){
      assert.equal(start.x,map.starts[i].x*percent/100);
      assert.equal(start.z,map.starts[i].z*percent/100);
      const local=scaled.nodes.filter(n=>Math.hypot(n.x-start.x,n.z-start.z)<DATA.structures.nexus.buildRange);
      for(const kind of ['alloy','flux']) assert.ok(local.some(n=>n.kind===kind),map.id+' '+percent+' '+kind);
    }
  }
});
test('host map scale is validated and shared with every client',()=>{
  for(const [value,expected] of [[175,175],[75,75],[900,100],[0,100],['125',100]]){
    const r=roomWith(2);
    r.message(r.members[0],{t:'settings',revision:r.revision,lobby:{...r.d,mapScale:value}});
    assert.equal(r.d.mapScale,expected);
    r.start({map:DATA.maps.duel});
    for(const member of r.members) assert.equal(member.ws.messages.at(-1).setup.mapScale,expected);
  }
});

test('construction zones match spatial placement rules for friendly, allied and hostile structures',()=>{
  const sim=waveMatch('production');
  const player=sim.players[0];
  player.alloy=player.flux=5000;
  const base=sim.ships.find(s=>s.type==='nexus' && s.p===0);
  const ally=sim.players[1];
  ally.side=player.side;
  const allied=sim.byId.get(sim.spawn(1,'reactor',-130,0,0).members[0]);
  allied.progress=0.5;
  assert.equal(sim.buildZones(0,'reactor').supply.length,1);
  allied.progress=1;
  assert.equal(sim.buildZones(0,'reactor').supply.length,2);
  for(const type of ['reactor','pdturret','bastion']){
    const {supply,blocked}=sim.buildZones(0,type);
    assert.equal(supply[0].r,base.def.buildRange);
    assert.equal(blocked[0].r,base.def.radius+sim.def(0,type).radius+4);
    for(let x=-400;x<=400;x+=17) for(let z=-160;z<=160;z+=13){
      const inside=c=>Math.hypot(x-c.x,z-c.z)<c.r;
      assert.equal(sim.placement(0,type,x,z).ok,supply.some(inside)&&!blocked.some(inside),type+' '+x+','+z);
    }
  }
  assert.equal(sim.buildZones(0,'extractor').fields.length,2);
  assert.equal(sim.buildZones(0,'siphon').fields.length,1);
});

test('cosmetic engine swaps are whitelisted and shared without modifying combat',()=>{
  const r=roomWith(2,'fleet'),[a,b]=r.members;
  r.message(b,{t:'pick',faction:'human',sub:'line'});
  r.message(b,{t:'style',id:'dart',style:{drive:'H38',parts:['nuclear'],damage:9999}});
  r.message(b,{t:'style',id:'anvil',style:{drive:'untrusted'}});
  r.start({map:DATA.maps.duel});
  const setup=a.ws.messages.at(-1).setup;
  assert.deepEqual(setup,b.ws.messages.at(-1).setup);
  assert.deepEqual(setup.players[1].styles.dart,{drive:'H38',paint:'faction',seed:0});
  assert.equal(setup.players[1].styles.anvil.drive,undefined);
});

test('a desync is logged with both players and the whole match saved',()=>{
  const saved=[], logged=[];
  const r=roomWith(2);
  r.log={info:(event,d)=>logged.push({event,...d}),warn(){},error:(event,d)=>logged.push({event,...d}),match:m=>{saved.push(m);return 'match.json';}};
  const [a,b]=r.members;
  r.message(a,{t:'start',revision:r.revision,setup:{map:DATA.maps.duel}});
  r.message(a,{t:'ready'});r.message(b,{t:'ready'});
  r.message(a,{t:'cmd',cmd:{kind:'stop',ids:[1]}});
  for(let i=0;i<40;i++){
    r.tick(Date.now());
    r.message(a,{t:'ack',turn:i,hash:i});r.message(b,{t:'ack',turn:i,hash:i===30?'other':i});
    if(r.closed)break;
  }
  const entry=logged.find(e=>e.event==='desync');
  assert.equal(entry.mismatchTurn,30);
  assert.deepEqual(entry.hashes.map(h=>h.slot),[0,1]);
  assert.equal(entry.saved,'match.json');
  assert.ok(saved[0].setup.seed>=0 && saved[0].turns.length===1);
});

test('matches run at the smallest and largest unit sizes',()=>{
  const ids=[...Object.keys(DATA.ships),...Object.keys(DATA.structures).flatMap(k=>['human','alien'].map(f=>`${k}_${f}`))];
  for(const size of [1,1000]) for(const mode of ['fleet','war']) {
    const sim=createSim(DATA,{mode,map:DATA.maps.duel,seed:3,cap:60,balance:{units:Object.fromEntries(ids.map(id=>[id,{size}]))},
      players:['human','alien'].map((faction,i)=>({faction,team:i,color:i,control:'ai',level:'normal'}))});
    for(let i=0;i<1500;i++) sim.step([]);
    for(const s of sim.ships) assert.ok([s.x,s.y,s.z,s.hull,s.def.radius].every(Number.isFinite),`${mode} ${size}% ${s.type}`);
  }
});

test('unit sizes scale the hull, guns and collision, per faction for buildings, and stay in step',()=>{
  const units={longbow:{size:200},vengeance:{size:50},pdturret_alien:{size:150},wasp_queen:{size:9999}};
  const match=balance=>createSim(DATA,{mode:'fleet',map:DATA.maps.duel,seed:3,cap:60,balance,players:['human','alien'].map((faction,i)=>({faction,team:i,color:i,control:'ai',level:'normal'}))});
  const balance={units}, plain=match(null), sized=match(balance);
  const def=(id,f,b)=>(b?sized:plain).def(f==='human'?0:1,id);
  assert.equal(sized.data.balance.units.wasp_queen.size,1000);
  assert.equal(match({units:{longbow:{size:100}}}).data.balance,null);
  assert.equal(match({all:{size:200}}).data.balance,null);
  const was=def('longbow','human',null), now=def('longbow','human',balance);
  assert.equal(now.radius,was.radius*2);
  assert.equal(now.hull,was.hull);
  now.guns.forEach((g,i)=>{
    assert.deepEqual(g.at,was.guns[i].at.map(v=>v*2));
    (g.muzzles||[]).forEach((m,j)=>assert.deepEqual(m.p,was.guns[i].muzzles[j].p.map(v=>v*2)));
    assert.equal(g.w.range,was.guns[i].w.range);
  });
  assert.equal(def('pdturret','alien',balance).radius,def('pdturret','alien',null).radius*1.5);
  assert.equal(def('pdturret','human',balance).radius,def('pdturret','human',null).radius);
  const run=()=>{
    const sim=match(balance);
    for(let i=0;i<600;i++) sim.step([]);
    assert.ok(sim.ships.length>0);
    return sim.ships.map(s=>[s.id,s.x,s.z,s.hull,s.def.radius]);
  };
  assert.deepEqual(run(),run());
});
