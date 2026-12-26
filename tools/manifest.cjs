// Run after build.py. Model measurements use the same source as the game.
const fs=require('node:fs');
const {DATA}=require('../dist/rules.cjs');
const src=['dmath','sim','meshes','fleet-models','sockets','blueprints','shipyard','fleet/kit','fleet/human','fleet/alien','fleet/stations','fleet/hull','fleet/store'].map(k=>fs.readFileSync('src/'+k+'.js','utf8')).join('\n');
const {CONCEPTS,stockDesign,yardModel,yardBase,buildModel,socketFor}=new Function('DATA',src+'\nreturn {CONCEPTS,stockDesign,yardModel,yardBase,buildModel,socketFor}')(DATA);
const revise={
 H07:'Further separate the centerline batteries',H12:'Sharpen the recess behind the split rails',
 H28:'More space between missile rows and raised keel',
 A02:'Fill wing membranes',A07:'Expose forward claws',A09:'Make canopy less angular',
 A10:'Increase terrace relief',A12:'Add forward hooked crest',A14:'Thinner asymmetric arch',
 A19:'More offset between leaf ends',A23:'Curl cables back toward hub',
 A25:'Open central cutouts',A29:'Narrow keel',A31:'Increase spacing between lower hooks',
 A35:'Loop outer cables around aft nacelle'
};
const rows=[];
// the Vengeance came after the reference sheets
const manifest=Object.values(CONCEPTS).filter(b=>b.id!=='H49').map(b=>{
 const n=+b.id.slice(1)-1,human=b.id.startsWith('H');
 const sheet=(human?'HDEF':'ABC')[Math.floor(n/12)],base=yardBase(b.id);
 const d=stockDesign(b.id),model=yardModel(d,base.radius);
 const meshes=[buildModel(model,false,base.radius),buildModel(model.medium,true,base.radius),buildModel(model,true,base.radius)];
 const triangles=meshes.map(m=>m.data.length/21);
 const note=revise[b.id],status=note?'Needs revision':'Reviewed';
 rows.push('| ['+b.id+']('+sheet+'.png) | '+(b.ship?base.name:b.name)+' | '+(b.ship||'—')+' | '+triangles.join(' / ')+' | '+status+(note?' — '+note:'')+' |');
 return {...b,reference:{source:'concepts/Fleet.html',sheet,row:1+Math.floor(n%12/3),column:1+n%3},
   recipe:'src/shipyard.js#'+(human?'human':'organic')+' case '+(n+1),radius:base.radius,unitsPerModelUnit:base.radius/52,
   base:base.model,role:base.role,materials:human?'iron':n<12?'acore':'thorn',engines:meshes[2].engines,
   mounts:d.parts.map((weapon,i)=>({weapon,...socketFor(d,i,weapon)})),triangles,status,note};
});
fs.mkdirSync('review',{recursive:true});
fs.writeFileSync('review/manifest.json',JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync('review/CHECKLIST.md',['# Concept review','','All 84 compared in overhead and three-quarter contact sheets. Each link opens the corresponding sheet. The original is on the left. Reviewed means the main silhouette is readable at sheet scale. Needs revision marks a specific remaining visual difference. No concept is missing.','','| ID | Name | Default unit | Far / mid / near triangles | Review |','|---|---|---|---|---|',...rows,''].join('\n'));
console.log(manifest.length+' designs, '+Object.keys(revise).length+' flagged for revision');
