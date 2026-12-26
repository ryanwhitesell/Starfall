installFleet();
LOOKS.iron=['#858582','#cfb98d','#7ccfff','#34363c','#ffa640','#172533'];
LOOKS.thorn=['#786759','#e9cf99','#4ce3bf','#2a272c','#5eeaba','#202533'];
const frames={H:[0,240,480,690,1024],A:[0,240,481,686,1024],B:[0,256,512,768,1024],C:[0,256,497,730,1024],D:[0,256,511,754,1024],E:[0,256,511,754,1024],F:[0,256,505,737,1024]};
const refs={},pictures={};
const roleNames={interceptor:'Fighter',gunship:'Corvette',capital:'Capital ship',special:'Support',bomber:'Bomber',frigate:'Frigate'};
const ships=Object.values(CONCEPTS).map(b=>{
 const n=+b.id.slice(1),alien=b.id[0]==='A',s=DATA.ships[b.ship];
 const role=yardBase(b.id).role;
 const d=stockDesign(b.id);
 return {...b,alien,role,name:s?.name||b.name,look:alien?n>12?'thorn':'acore':'iron',model:yardModel(d,50)};
});
for(const [id,s] of Object.entries(DATA.ships))if(!CONCEPT_BY_UNIT[id])ships.push({id,name:s.name,role:s.role,look:({dominion:'acore',concord:'core',corsairs:'militia'})[s.faction],model:MODELS[s.model],features:s.faction,legacy:true});
const angles={angle:[.51,.68],top:[0,Math.PI/2],bottom:[0,-Math.PI/2],side:[0,0],front:[-Math.PI/2,0],rear:[Math.PI/2,0]};
let selected,active,yaw,pitch,zoom,spin,wire=false,thrust=false,fire=false,shown=ships,favorites=new Set();
try{favorites=new Set(JSON.parse(localStorage.hangarStars||'[]'))}catch{}
const add=(el,k,label)=>el.add(new Option(label,k));
for(const [k,v] of Object.entries(roleNames))add($('role'),k,v);
for(const k of DRIVES)add($('drive'),k,k+' '+CONCEPTS[k].name);
add($('drive'),'stock','Original');
add($('gun'),'','Stock mounts');
for(const k of new Set(Object.values(YARD_PARTS).flat()))add($('gun'),k,DATA.weapons[k].name);
function download(name,obj){
 const a=document.createElement('a');a.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(obj,null,2));a.download=name+'.json';a.click();
}
$('export').onclick=()=>download('Starfall-favorites',[...favorites]);
function design(){const d=stockDesign(selected.id);d.drive=$('drive').value;if($('gun').value)d.parts[0]=$('gun').value;return d}
$('save').onclick=()=>download(selected.id,{blueprint:design(),role:selected.role});
function renderCards(){
 const q=$('query').value.toLowerCase(),f=$('filter').value;
 shown=ships.filter(s=>(!f||(f==='fav'?favorites.has(s.id):f==='assigned'?s.ship:f==='legacy'?s.legacy:s.id[0]===f))&&(!$('role').value||$('role').value===s.role)&&(s.name+' '+s.id+' '+s.features).toLowerCase().includes(q));
 $('total').textContent=shown.length+' models';
 $('list').replaceChildren();
 for(const s of shown){
  const card=document.createElement('button');card.className='card';
  card.innerHTML='<img alt=""><b>'+s.id+'</b> &nbsp; '+s.name+'<small>'+roleNames[s.role]+(favorites.has(s.id)?' &nbsp; ★':'')+'</small>';
  card.firstChild.src=pictures[s.id];card.onclick=()=>open(s);$('list').append(card);
 }
}
for(const id of ['query','filter','role'])$(id).oninput=renderCards;
function refresh(){
 if(!selected)return;
 if(built.preview){if(built.preview.edges)gl.deleteBuffer(built.preview.edges);gl.deleteBuffer(built.preview.buffer);delete built.preview}
 active=selected;
 if(!selected.legacy){
 const d=design();
 active={...selected,id:'preview',model:m=>{
  yardModel(d,50)(m);
  if(thrust)for(const [x,y,z,r,u=-1,v=0] of m.engines)m.spike([x,y,z],[x+u*r*5,y,z+v*r*5],r*.68,2);
  if(fire)d.parts.forEach((w,i)=>{const [x,y,z]=hardpoint(d,i,w,50);m.spike([x,y,z],[x+19,y,z],.8,4)});
 }};
 }
}
function open(s){
 selected=s; $('stage').hidden=false;document.body.style.overflow='hidden';
 $('name').textContent=s.id+' / '+s.name;
 $('info').textContent=roleNames[s.role]+' · '+s.features;
 $('ref').hidden=s.legacy||false;if(!s.legacy)$('ref').src=refs[s.id];
 for(const k of ['drive','gun','power','fire','save'])$(k).hidden=!!s.legacy;
 $('drive').value=s.drive||'stock';$('gun').value='';
 for(const opt of $('gun').options)opt.disabled=!s.legacy && !!opt.value && !!partConflict(yardBase(s.id),0,opt.value);
 $('star').classList.toggle('on',favorites.has(s.id));
 zoom=1;refresh();
}
function step(k){open(shown[(shown.indexOf(selected)+k+shown.length)%shown.length])}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('star').onclick=()=>{const id=selected.id;if(!favorites.delete(id))favorites.add(id);$('star').classList.toggle('on',favorites.has(id));try{localStorage.hangarStars=JSON.stringify([...favorites])}catch{}};
$('close').onclick=()=>{selected=null;document.body.style.overflow='';$('stage').hidden=true;renderCards()};
onkeydown=e=>{if(!selected||e.target.tagName==='SELECT')return;if(e.key==='Escape')$('close').click();if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1)};
$('drive').onchange=$('gun').onchange=refresh;
$('power').onclick=()=>{thrust=!thrust;$('power').classList.toggle('on',thrust);refresh()};
$('fire').onclick=()=>{fire=!fire;$('fire').classList.toggle('on',fire);refresh()};
$('wire').onclick=()=>{wire=!wire;$('wire').classList.toggle('on',wire)};
function rotate(k){spin=k;$('spin').classList.toggle('on',k)}
$('spin').onclick=()=>rotate(!spin);
for(const b of document.querySelectorAll('[data-v]'))b.onclick=()=>{[yaw,pitch]=angles[b.dataset.v];rotate(false)};
[yaw,pitch]=angles.angle;rotate(true);
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);rotate(false)};
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){yaw+=e.movementX*.01;pitch=Math.max(-1.57,Math.min(1.57,pitch+e.movementY*.01))}};
canvas.onwheel=e=>{e.preventDefault();zoom=Math.max(.5,Math.min(4,zoom*Math.exp(-e.deltaY*.001)))};
let last=0;
function frame(t){
 if(selected){
 if(spin)yaw+=Math.min(t-last,50)*.00045;
 const w=canvas.clientWidth*devicePixelRatio|0,h=canvas.clientHeight*devicePixelRatio|0;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 if(w&&h)draw(active,yaw,pitch,zoom*Math.min(1.5,Math.max(1,w/h)),w,h);
 }
 last=t;requestAnimationFrame(frame)
}
async function init(){
 const proof=location.hash.slice(1);
 const page=Object.keys(sheets).includes(proof);
 if(proof==='navy'){
   document.querySelector('header').hidden=$('list').hidden=true;
   const panel=$('proof');
   panel.hidden=false;
   panel.style.cssText='width:1280px;display:grid;grid-template-columns:1fr 1fr;background:#344153;gap:1px';
   canvas.width=1280;canvas.height=620;
   for(const id of ['H29','H27','H31','H35','H03','H38']){
     const s=ships.find(ship=>ship.id===id);
     draw(s,.49,.82,id==='H38'?1.55:1.74,1280,620);
     const card=document.createElement('div');
     card.style.cssText='position:relative;background:#080f19';
     card.innerHTML='<img style="width:100%;display:block"><b style="position:absolute;top:16px;left:20px;color:#f5c274;letter-spacing:2px">'+s.id+' &nbsp; / &nbsp; '+s.name.toUpperCase()+'</b>';
     card.firstChild.src=canvas.toDataURL();
     panel.append(card);
   }
   window.hangar={count:6,error:gl.getError()};
   return;
 }
 if(proof==='human')$('filter').value='H';
 if(page){document.querySelector('header').hidden=$('list').hidden=true;$('proof').hidden=false}
 canvas.width=480;canvas.height=240;
 for(const [k,url] of Object.entries(sheets)){
 if(page&&proof!==k)continue;
 const img=new Image();img.src=url;await img.decode();
 const [prefix,offset]=({H:['H',0],A:['A',0],B:['A',12],C:['A',24],D:['H',12],E:['H',24],F:['H',36]})[k];
 for(let i=0;i<12;i++){
 const tile=document.createElement('canvas'),row=Math.floor(i/3),y=frames[k][row];
 tile.width=512;tile.height=frames[k][row+1]-y;
 tile.getContext('2d').drawImage(img,-(i%3)*512,-y);
 refs[prefix+String(offset+i+1).padStart(2,'0')]=tile.toDataURL();
 }
 }
 for(const s of ships){
 if(page&&!refs[s.id])continue;
 draw(s,0,Math.PI/2,s.alien?2.1:2.31,480,240);const top=canvas.toDataURL();
 draw(s,.51,.68,1.95,480,240);pictures[s.id]=canvas.toDataURL();
 gl.deleteBuffer(built[s.id].buffer);delete built[s.id];
 if(page){const row=document.createElement('article');for(const url of [refs[s.id],top,pictures[s.id]]){const img=new Image();img.src=url;row.append(img)}$('proof').append(row)}
 }
 if(!page){renderCards();requestAnimationFrame(frame)}
 window.hangar={count:Object.keys(pictures).length,error:gl.getError()};
}
init().catch(e=>{console.error(e);$('list').textContent=e.message});

