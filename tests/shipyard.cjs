const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {DATA}=require('../dist/rules.cjs');
const source=['dmath','tech','ai','sim','powers','meshes','fleet-models','sockets','blueprints','shipyard','fleet/kit','fleet/human','fleet/alien','fleet/stations','fleet/hull','fleet/store','protocol','editors','yard-ui']
 .map(f=>readFileSync('src/'+f+'.js','utf8').split('// ---------------------------------------------------------------- maps')[0]).join('\n');
const {createSim,MODELS,buildModel,stockDesign,makeShip,cleanCustom,CONCEPTS,DRIVES,yardModel,hardpoint,rollBlueprint}=new Function('DATA','screens',source+'\ninstallFleet();return {createSim,MODELS,buildModel,stockDesign,makeShip,cleanCustom,CONCEPTS,DRIVES,yardModel,hardpoint,rollBlueprint}')(DATA,{});
test('all concepts resolve, normalize, serialize and build at game LODs',()=>{
  assert.equal(Object.keys(CONCEPTS).length,95);
  const unique=new Set(),cost=[0,0];
  for(const b of Object.values(CONCEPTS)){
    const d=stockDesign(b.id),s=makeShip({design:d},{});
    assert.ok(s.cost.alloy>0,b.id);
    assert.deepEqual(cleanCustom(JSON.parse(JSON.stringify({ships:{s_abc:s}}))).ships.s_abc.design,s.design);
    if(b.ship)assert.deepEqual(s.weapons,DATA.ships[b.ship].weapons);
    for(const detail of [false,1,true]){
      const model=yardModel(s.design,s.radius);
      const m=buildModel(detail===1?model.medium:model,!!detail,s.radius);
      assert.ok(m.data.length&&m.data.every(Number.isFinite),b.id);
      assert.ok(m.engines.length&&m.engines.flat().every(Number.isFinite),b.id);
      if(detail!==1)cost[+detail]+=m.data.length/21;
      if(detail===true)unique.add(require('node:crypto').createHash('sha256').update(m.data).digest('hex'));
    }
  }
  assert.equal(unique.size,95);
  console.log('Average far / near triangles',cost.map(v=>Math.round(v/85)));
});
test('six proof hulls accept all drives at both levels',()=>{
  assert.equal(DRIVES.length,12);
  for(const id of ['H29','H31','H36','A08','A24','A31'])for(const drive of DRIVES){
    const d={...rollBlueprint(stockDesign(id),()=>.8),drive,mirror:id.startsWith('A')};
    for(const detail of [true,false]){
      const m=buildModel(yardModel(d,12),detail,12);
      assert.ok(m.engines.length&&m.engines.flat().every(Number.isFinite),id+drive);
      assert.ok(m.data.every(Number.isFinite));
    }
  }
});
test('weapon IDs and empty sockets survive storage, invalid fittings fall back safely',()=>{
  const design=stockDesign('H29');
  const s=makeShip({design,guns:['swarm','empty','r_flak','nuclear']},{});
  assert.deepEqual(s.weapons.map(g=>g.weapon),['swarm','r_flak','r_point']);
  assert.deepEqual(s.weapons[1].at,hardpoint(design,2,'r_flak',s.radius));
  const saved=cleanCustom({ships:{s_abc:s}}).ships.s_abc;
  assert.deepEqual(saved.weapons,s.weapons);
  assert.deepEqual(saved.cost,s.cost);
  assert.equal(makeShip({design:{...design,drive:'__proto__',spacing:999},guns:['glass']},{}).design.spacing,1.3);
  assert.equal(makeShip({design:{blueprint:'__proto__'}},{}).design.blueprint,undefined);
});

function gunRange(interception=false){
  const ship=makeShip({design:stockDesign('H29'),guns:['swarm','empty','empty','empty']},{});
  const dummy={...ship,systems:interception?['intercept']:[],weapons:interception?ship.weapons:[],armor:0,hull:10000,shield:0,turn:0,speed:0};
  const sim=createSim(DATA,{mode:'range',map:{...DATA.maps.duel,nodes:[]},seed:682,cap:300,
    custom:{ships:{s_test:{...ship,turn:0,speed:0},s_target:dummy},weapons:{}},
    players:[0,1].map(team=>({team,control:'none',faction:'human',sub:'line'}))});
  sim.spawn(0,'s_test',0,0,0);
  sim.spawn(1,'s_target',60,0,Math.PI);
  const [a,b]=sim.ships;
  a.target=b.id;
  a.guns[0].cd=0;
  return {a,b,sim};
}
test('a swapped rack emits its full burst at the socket and damages a target',()=>{
  const {a,b,sim}=gunRange();
  const g=a.guns[0],w=DATA.weapons.swarm;
  assert.equal(g.w.name,w.name);
  assert.equal(g.w.burst,w.burst);
  let total=0,first=0;
  const hp=b.hull;
  for(let i=0;i<120;i++){
    sim.step([]);
    for(const ev of sim.events)if(ev.t==='fire'){
      if(!total){
        first=sim.time;
        assert.ok(Math.abs(ev.x-a.x-g.at[0])<.001);
        assert.ok(Math.abs(ev.y-a.y-g.at[1])<.001);
        assert.ok(Math.abs(ev.z-a.z-g.at[2])<.001);
        assert.ok(g.cd>w.cooldown*.8);
      }
      if(sim.time-first<w.cooldown*.8)total++;
    }
  }
  assert.equal(total,w.burst);
  assert.ok(b.hull<hp);
});
test('point defence can intercept modular missiles',()=>{
  const {sim}=gunRange(true);
  let stopped=0;
  for(let i=0;i<180;i++){
    sim.step([]);
    stopped+=sim.events.filter(e=>e.t==='intercept').length;
  }
  assert.ok(stopped>0);
});

test('legacy generator designs keep their shape, weapons, price and ID',()=>{
  const legacy=makeShip({name:'Wayfarer',role:'frigate',faction:'concord',design:{width:1.4,engineLayout:'twin'},guns:['r_gun']},{});
  const saved=cleanCustom({ships:{s_old:{...legacy,model:'s_old'}}});
  assert.equal(saved.ships.s_old.design.blueprint,undefined);
  assert.equal(saved.ships.s_old.design.width,1.4);
  assert.equal(saved.ships.s_old.weapons[0].weapon,'r_gun');
  assert.deepEqual(cleanCustom(JSON.parse(JSON.stringify(saved))),saved);
});
test('rotating cannon fires off-axis from its physical muzzle',()=>{
  const ship=makeShip({design:stockDesign('H29'),guns:['r_point','empty','empty','empty']},{});
  const sim=createSim(DATA,{mode:'range',map:{...DATA.maps.duel,nodes:[]},seed:11,cap:300,
    custom:{ships:{s_turn:{...ship,turn:0,speed:0}},weapons:{}},
    players:[0,1].map(team=>({team,control:'none',faction:'human',sub:'line'}))});
  sim.spawn(0,'s_turn',0,0,0);
  sim.spawn(1,'s_turn',35,20,Math.PI);
  const [a,b]=sim.ships;
  a.target=b.id;
  a.guns[0].cd=0;
  b.guns[0].cd=100;
  for(let i=0;i<40;i++){
    sim.step([]);
    const shot=sim.events.find(e=>e.t==='fire');
    if(shot){
      const g=a.guns[0],u=shot.x-a.x-g.at[0]+g.reach,v=shot.z-a.z-g.at[2];
      assert.ok(g.aim>0&&v>0);
      assert.ok(Math.abs(Math.hypot(u,v)-g.reach)<.35);
      return;
    }
  }
  assert.fail('Turret did not fire');
});
test('a saved modular fleet stays deterministic across 3600 ticks',()=>{
  const d=stockDesign('H29'),ship=makeShip({design:d,guns:['swarm','r_flak','r_gun','r_point']},{});
  const setup={mode:'fleet',map:DATA.maps.duel,seed:559,cap:300,fleetSize:300,
    custom:cleanCustom({ships:{s_test:ship}}),
    players:[{team:0,control:'human',faction:'human',sub:'line',fleet:{s_test:1,dart:10}},
      {team:1,control:'human',faction:'alien',sub:'vassal',fleet:{glider:10,orchid:1}}]};
  const a=createSim(DATA,structuredClone(setup)),b=createSim(DATA,structuredClone(setup));
  assert.ok(a.ships.some(s=>s.type==='s_test'));
  for(let j=0;j<3600;j++){
    a.step([]);b.step([]);
    if(j%180===0)assert.equal(a.hash(),b.hash());
  }
  assert.ok(a.ships.every(s=>Number.isFinite(s.x+s.z+s.hull)));
});

test('rigged propulsion bounds remain finite across all 1020 hull and drive pairings',()=>{
  for(const id of Object.keys(CONCEPTS))for(const drive of DRIVES){
    const d={...stockDesign(id),drive,spacing:1.3,engineScale:1.25,vector:20,mirror:true};
    const model=yardModel(d,52);
    const m=buildModel(model.rig?model.rig():model,false,52);
    assert.ok(m.engines.length,id+drive);
    for(const [x,y,z,r,u,v] of m.engines){
      assert.ok(Math.hypot(x,y,z)<80&&r>0&&r<12,id+drive);
      assert.ok(Math.abs(Math.hypot(u,v)-1)<1e-5,id+drive);
    }
    for(let k=0;k<m.data.length;k+=7)assert.ok(Math.hypot(m.data[k],m.data[k+1],m.data[k+2])<85,id+drive);
  }
});
test('every fleet ship fires from the guns on its hull, in turn',()=>{
  const {sockets,loadHulls}=require('../tools/sockets.cjs');
  const hulls=loadHulls(),table=sockets(DATA,hulls);
  assert.equal(Object.keys(table).length,54);
  const written=new Function(readFileSync('src/sockets.js','utf8')+';return SOCKETS')();
  assert.deepEqual(written,table,'run node tools/sockets.cjs');
  for(const unit of Object.keys(table)){
    const {weapons}=DATA.ships[unit],turrets=new Set();
    for(const w of weapons)for(const m of w.muzzles)if(m.turret>=0)turrets.add(m.turret);
    // a bomber that carries only missiles keeps its turrets for show
    if(weapons.some(w=>w.muzzles.some(m=>m.reach)))assert.equal(turrets.size,hulls.shape(unit,2).mounts.length,unit+' has a turret that never fires');
  }
  for(const unit of ['sovereign','vengeance','flak_barge','siege_barge','talon','tide_sovereign']){
    const run=()=>{
      const sim=createSim(DATA,{mode:'range',map:{...DATA.maps.duel,nodes:[]},seed:4,cap:300,
        players:[0,1].map(team=>({team,control:'none',faction:DATA.ships[unit].faction,sub:Object.keys(DATA.factions[DATA.ships[unit].faction].subs)[0]}))});
      sim.spawn(0,unit,0,0,.4);sim.spawn(1,'citadel',38,16,Math.PI);
      const from=new Set(),[a]=sim.ships;
      let shots=0;
      for(let i=0;i<900;i++){
        sim.step([]);
        for(const e of sim.events)if(e.t==='fire'&&e.ship===a.id){
          shots++;
          assert.ok(Math.hypot(e.x-a.x,e.z-a.z)<a.def.radius*1.8,unit+' fires from outside its hull');
        }
        a.guns.forEach((g,n)=>g.hot.forEach((h,j)=>{if(h.time>0)from.add(n+'/'+j);}));
      }
      return {shots,from:[...from].sort(),x:a.x,z:a.z};
    };
    const one=run();
    assert.ok(one.from.length>1,unit+' uses one muzzle only');
    assert.deepEqual(run(),one);
  }
});
test('the Vengeance fires its four great guns one at a time, arm by arm',()=>{
  // dead ahead, off to one side, and close in, where an arm could look masked
  for(const [x,z] of [[90,0],[80,35],[45,20],[40,-20]]){
    const sim=createSim(DATA,{mode:'range',map:{...DATA.maps.duel,nodes:[]},seed:9,cap:300,
      players:[0,1].map(team=>({team,control:'none',faction:'human',sub:'line'}))});
    sim.spawn(0,'vengeance',0,0,0);sim.spawn(1,'citadel',x,z,Math.PI);
    const [a,b]=sim.ships,fired=[];
    a.target=b.id;b.guns.forEach(g=>{g.cd=1e9;});
    for(let i=0;i<900;i++){
      b.hull=b.def.hull;b.armor=b.def.armor;
      sim.step([]);
      const now=a.guns[0].hot.flatMap((h,j)=>h.time===sim.time?[j]:[]);
      assert.ok(now.length<2,'two great guns at once');
      fired.push(...now);
    }
    assert.ok(fired.length>=8,'fired '+fired.length+' at '+x+','+z);
    const side=j=>Math.sign(a.guns[0].muzzles[j].p[2]);
    for(let i=1;i<fired.length;i++)assert.equal(side(fired[i]),-side(fired[i-1]),'same arm twice');
    assert.equal(new Set(fired).size,4);
  }
});
