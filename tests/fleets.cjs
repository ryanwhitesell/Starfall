const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {DATA,rosterOf}=require('../dist/rules.cjs');
const source=['dmath','tech','ai','sim','powers','meshes','fleet-models','sockets','blueprints','shipyard','fleet/kit','fleet/human','fleet/alien','fleet/hull','fleet/store'].map(f=>readFileSync('src/'+f+'.js','utf8')).join('\n');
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
  assert.equal(hulls.length,44);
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
