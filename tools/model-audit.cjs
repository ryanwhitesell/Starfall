// Run after python build.py. Measure horizontal extents at both detail levels.
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const {DATA} = require('../dist/rules.cjs');
const code = ['dmath','tech','sim','meshes','fleet/kit','fleet/human','fleet/alien','fleet/stations','fleet/hull'].map(f=>readFileSync('src/'+f+'.js','utf8')).join('\n');
const {MODELS,buildModel,H,NAMES} = new Function('DATA',code+'\nconst H=fleetHulls();return {MODELS,buildModel,H,NAMES:H.stations.filter(k=>k.endsWith("_human")&&!/_(head|spin|still)_|ring_/.test(k)).map(k=>k.slice(0,-6))}')(DATA);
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
  assert(Math.max(...sizes)/Math.min(...sizes)<(footprint&&DATA.structures[id]?1.4:1.4),id+' changes too much between detail levels or factions');
  if(footprint) {
    const ratio = Math.max(...sizes)/footprint;
    assert(ratio>0.9 && ratio<1.7,id+' is out of proportion to its footprint');
  }
  console.log(id,footprint||'-',sizes.join(' / '));
  return Math.max(...sizes);
}
const hulls={};
const stationSize=(key,lod)=>{const {data}=H.shape(key,lod,false);let r=0;for(let i=0;i<data.length;i+=H.STEP){assert(Number.isFinite(data[i]+data[i+1]+data[i+2]));r=Math.max(r,Math.hypot(data[i],data[i+2]))}return r};
for(const [id,d] of Object.entries(DATA.ships)) {
  if(H.has(d.model)) { hulls[id]=audit(id,d.radius,[0,1,2].map(lod=>+(stationSize(d.model,lod)*d.radius/52).toFixed(1))); continue; }
  hulls[id]=audit(id,d.radius,[true,false].map(detail=>measure(buildModel(MODELS[d.model],detail,d.radius))));
}
for(const faction of Object.values(DATA.factions)) {
  const [fighter,bomber,corvette,frigate,capital]=faction.units.map(id=>hulls[id]);
  assert(fighter<bomber && bomber<corvette && corvette<frigate && frigate*2<capital);
}
const stations={};
// a building is authored 52 units in radius whatever its footprint; both looks must fill it alike
for(const id of NAMES) {
  const sizes=Object.keys(DATA.factions).flatMap(f=>[0,1,2].map(lod=>+(stationSize(id+'_'+f,lod)*DATA.structures[id].radius/52).toFixed(1)));
  stations[id]=audit(id,DATA.structures[id]?.radius,sizes);
}
// the dock has to be able to hold what it builds
assert(stations.nexus>stations.shipyard && stations.drydock>stations.shipyard);
for(const [id,d] of Object.entries(DATA.ships)) if(d.role==="capital") assert(stations.drydock>hulls[id],id+" does not fit its dock");
assert(stations.bastion>stations.battery && stations.battery>stations.pdturret);
