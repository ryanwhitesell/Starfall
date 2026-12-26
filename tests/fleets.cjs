const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {DATA,rosterOf}=require('../dist/rules.cjs');
const source=['dmath','tech','ai','sim','powers','meshes','fleet-models','sockets','blueprints','shipyard','fleet/kit','fleet/human','fleet/alien','fleet/stations','fleet/hull','fleet/store'].map(f=>readFileSync('src/'+f+'.js','utf8')).join('\n');
const {createSim,MODELS,buildModel}=new Function('DATA',source+'\ninstallFleet();return {createSim,MODELS,buildModel}')(DATA);
function battle(mode='war',i=0){
  return createSim(DATA,{mode,seed:881,map:DATA.maps.duel,cap:500,fleetSize:500,
    players:['human','alien'].map((faction,team)=>{
      const sub=Object.keys(DATA.factions[faction].subs)[i];
      const fleet=Object.fromEntries(rosterOf(DATA,faction,sub).map(k=>[k,1]));
      return {faction,team,sub,control:'human',fleet};
    })});
}
test('all expansion hulls render at both detail levels and fit their gameplay scale',()=>{
  const hulls=Object.values(DATA.ships).filter(d=>['human','alien'].includes(d.faction));
  assert.equal(hulls.length,54);
  for(const d of hulls) for(const detail of [true,false]){
    const mesh=buildModel(MODELS[d.model],detail,d.radius);
    assert.ok(mesh.data.length && mesh.data.every(Number.isFinite),d.name);
    let size=0;
    for(let i=0;i<mesh.data.length;i+=7)size=Math.max(size,Math.abs(mesh.data[i]),Math.abs(mesh.data[i+2]));
    assert.ok(size>d.radius*.6 && size<d.radius*2,d.name+' '+size);
  }
});
test('expanded fleets resolve all weapons and replay identically across all branches',()=>{
  for(let i=0;i<4;i++){
    const a=battle('fleet',i),b=battle('fleet',i);
    for(const s of a.ships){
      assert.ok(s.guns.every(g=>g.w.visual && Number.isFinite(g.w.damage)),s.type);
      assert.equal(s.def.shield>0,s.p===1);
    }
    for(const sim of [a,b]){
      for(const s of sim.ships){s.x*=.12;s.z*=.35;}
      for(let k=0;k<450;k++)sim.step([]);
      assert.ok(sim.ships.every(s=>Number.isFinite(s.x+s.z+s.hull)));
    }
    assert.equal(a.hash(),b.hash());
  }
});
test('marines transfer weakened hostile production and release queued population',()=>{
  const sim=battle();
  const ship=(p,type,x)=>sim.byId.get(sim.spawn(p,type,x,0,0).members[0]);
  ship(0,'drop_carrier',0);
  const yard=ship(1,'shipyard',20);
  yard.hull=yard.def.hull*.25;yard.lastHit=sim.time;yard.armor=yard.shield=0;
  sim.players[1].queued=2;
  yard.queue.push({n:2,unit:'glider',type:'glider'});
  for(let i=0;i<16;i++)sim.step([]);
  assert.equal(yard.p,0);
  assert.equal(sim.players[1].queued,0);
  assert.equal(sim.squads.get(yard.squad).p,0);
});
test('phase leaper blinks on movement and must recharge',()=>{
  const sim=battle('war',3);
  const ids=sim.spawn(1,'phase_leaper',0,0,0).members;
  const s=sim.byId.get(ids[0]);
  sim.command({p:1,kind:'move',ids,x:180,z:0});
  assert.equal(s.x,85);
  sim.command({p:1,kind:'move',ids,x:200,z:0});
  assert.equal(s.x,85);
});
test('line navy strike and alien gravity salvage work in skirmish',()=>{
  const sim=battle();
  const pl=sim.players[0];
  pl.flux=500;pl.abilityReady=0;
  sim.command({kind:'ability',p:0,x:0,z:0});
  assert.equal(sim.strikes.length,1);
  sim.spawn(1,'spire_anchor',40,50,0);
  const w={x:43,z:50,alloy:100,age:0};
  sim.wrecks.push(w);
  for(let i=0;i<20;i++) sim.step([]);
  assert.ok(w.alloy<100);
});
test('a captured ship can fire its guns',()=>{
  const sim=battle();
  const ship=(p,type,x,z=0)=>sim.byId.get(sim.spawn(p,type,x,z,0).members[0]);
  ship(1,'hookbill',0);
  const prize=ship(0,'sovereign',24);
  prize.hull=prize.def.hull*.2; prize.armor=prize.shield=0;
  for(let i=0;i<16&&prize.p===0;i++)sim.step([]);
  assert.equal(prize.p,1);
  const target=ship(0,'trident_mass',prize.x+60);
  let shots=0;
  for(let i=0;i<300;i++){sim.step([]);if(prize.fired>0)shots++;prize.hull=Math.max(prize.hull,prize.def.hull*.5);}
  assert.ok(shots>0 && target.alive,'it fired at its old side');
});
test('the Brood Ark keeps a wing of twelve and stops there',()=>{
  const sim=battle();
  const start=new Set(sim.ships.filter(s=>s.type==='glider').map(s=>s.id));
  for(const s of sim.ships)if(s.def.flags.carrier)s.alive=false;
  sim.spawn(1,'brood_ark',0,0,0);
  for(let i=0;i<3000;i++)sim.step([]);
  assert.equal(sim.ships.filter(s=>s.p===1&&s.type==='glider'&&s.alive&&!start.has(s.id)).length,12);
});
test('carriers refill a wing of their own but never build a free army',()=>{
  const sim=battle();
  const start=new Set(sim.ships.filter(s=>s.type==='glider').map(s=>s.id));
  sim.spawn(1,'wasp_queen',0,0,0);
  sim.spawn(1,'orchid',80,0,0);
  const drones=()=>sim.ships.filter(s=>s.p===1&&s.type==='glider'&&s.alive&&!start.has(s.id));
  for(let i=0;i<3000;i++)sim.step([]);
  assert.equal(drones().length,sim.ships.filter(s=>s.type==='wasp_queen').length+8);
  const lost=drones()[0]; lost.alive=false;
  for(let i=0;i<800;i++)sim.step([]);
  assert.equal(drones().length,sim.ships.filter(s=>s.type==='wasp_queen').length+8);
});
test('a glassing lance keeps one fire burning instead of stacking new ones',()=>{
  const map={...DATA.maps.duel,nodes:[],starts:[{x:0,z:0},{x:60,z:0}]};
  const sim=createSim(DATA,{mode:'range',map,seed:7,cap:500,players:['human','alien'].map((faction,i)=>({faction,team:i,color:i,control:'none',name:''}))});
  sim.spawn(1,'sun_lance',0,0,Math.PI);
  sim.spawn(0,'sovereign',-90,0,0);
  let most=0;
  for(let i=0;i<900;i++){sim.step([]);most=Math.max(most,sim.zones.length);}
  assert.ok(most>=1&&most<=2,`${most} fires at once`);
});
