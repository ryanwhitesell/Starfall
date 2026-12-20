// Run after python build.py. Measure horizontal extents at both detail levels.
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const {DATA} = require('../dist/rules.cjs');
const code = ['dmath','tech','sim','meshes','structures'].map(f=>readFileSync('src/'+f+'.js','utf8')).join('\n');
const {MODELS,STRUCTURES,buildModel,buildStructure} = new Function('DATA',code+'\nreturn {MODELS,STRUCTURES,buildModel,buildStructure}')(DATA);
function measure({data,engines}) {
  assert(data.length && data.length%21===0);
  let radius = 0;
  for(let i=0;i<data.length;i+=7) {
    for(let j=0;j<7;j++) assert(Number.isFinite(data[i+j]));
    radius=Math.max(radius,Math.hypot(data[i],data[i+2]));
  }
  assert(engines.flat().every(Number.isFinite));
  return +radius.toFixed(1);
}
console.log('Model, footprint radius, near/far mesh radii');
function audit(id,footprint,sizes) {
  assert(Math.min(...sizes)>0,id+' has an empty mesh');
  assert(Math.max(...sizes)/Math.min(...sizes)<1.2,id+' changes too much between detail levels or factions');
  if(footprint) {
    const ratio = Math.max(...sizes)/footprint;
    assert(ratio>0.9 && ratio<1.7,id+' is out of proportion to its footprint');
  }
  console.log(id,footprint||'-',sizes.join(' / '));
  return Math.max(...sizes);
}
const hulls={};
for(const [id,d] of Object.entries(DATA.ships)) {
  hulls[id]=audit(id,d.radius,[true,false].map(detail=>measure(buildModel(MODELS[d.model],detail,d.radius))));
}
for(const faction of Object.values(DATA.factions)) {
  const [fighter,bomber,corvette,frigate,capital]=faction.units.map(id=>hulls[id]);
  assert(fighter<bomber && bomber<corvette && corvette<frigate && frigate*2<capital);
}
const stations={};
for(const id of Object.keys(STRUCTURES)) {
  const sizes=Object.keys(DATA.factions).flatMap(f=>[true,false].map(detail=>measure(buildStructure(id,f,detail))));
  stations[id]=audit(id,DATA.structures[id]?.radius,sizes);
}
assert(stations.nexus>stations.drydock && stations.drydock>stations.shipyard);
assert(stations.bastion>stations.battery && stations.battery>stations.pdturret);
