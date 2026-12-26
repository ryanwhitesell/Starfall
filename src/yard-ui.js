// The hangar passes a design to the same builder used by saved ships.
let yardUndo=[], mirrorParts=false, liveSockets=true, selectedSocket=0;
function openBlueprint(raw,carry=false){
  if(carry && shipSpec?.design.blueprint){
    const previous=makeShip(shipSpec,{}), base=yardBase(raw.blueprint);
    const conflicts=[],parts=previous.design.parts;
    const count=base.weapons.length+previous.hardpoints;
    for(const [i,w] of parts.entries()){
      const why=i>=count?'No matching mount':partConflict(base,i,w);
      if(why && w!=='empty')conflicts.push('Mount '+(i+1)+' '+DATA.weapons[w].name+' — '+why);
    }
    if(conflicts.length&&!confirm(conflicts.join('\n')+'\nRestore incompatible mounts to the new defaults?'))return;
    raw={...previous.design,blueprint:raw.blueprint,parts:Array.from({length:count},(_,i)=>
      partConflict(base,i,parts[i])?(base.weapons[i]?.weapon||'empty'):parts[i])};
  }
  const design=cleanDesign(raw);
  if(!design.blueprint)throw Error('Unknown blueprint');
  const b=CONCEPTS[design.blueprint], base=yardBase(b.id);
  shipSpec={...(carry&&shipSpec?.design.blueprint?shipSpec:freshShip()),faction:base.faction,role:base.role,name:b.ship?base.name:b.name,design,guns:design.parts.slice()};
  shipId=null;
  selectedSocket=0; designHistory=[]; yardUndo=[]; designLocked=false; shipSliderLocks.clear();
  const refresh=G.preview;
  showScreen('ships');
  if(refresh)showShip();
}
screens.conceptHangar={
  wide:true,
  html(){
    const FLEETS={human:'Human Navy',alien:'Alien Conclave',concord:'Lumen Concord',dominion:'Hollow Dominion',corsairs:'Corsairs'};
    const yards=FLEET_HULLS.stations.filter(k=>!/_head_|ring_/.test(k)).map(k=>{
      const i=k.lastIndexOf('_'),of=k.slice(i+1),kind=k.slice(0,i),fleet=stationFaction(of), branches=Object.entries(DATA.factions[fleet].subs).filter(([id])=>STATION_LOOK[id]===of).map(([,s])=>s.name);
      return '<button data-station="'+k+'" title="Click to enlarge"><canvas width="520" height="280" style="width:100%"></canvas>'+(DATA.structures[kind]?.name||kind)+'<br><small>'+[FLEETS[fleet],...(branches.length?[branches.join(', ')]:[]),'Building'].join(' / ')+'</small></button>';
    }).join('');
    return '<h2>Concept hangar</h2><p>Select a hull to start a new design. Use Refit in the builder to transfer your equipment. Edited loadouts are available in solo play only.</p>'+
      '<div class="row"><input id="findHull" placeholder="ID, name or class" aria-label="Search hulls"><button data-go="ships">Ship builder</button><button data-go="editors">Back</button></div>'+
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:6px">'+
      Object.values(CONCEPTS).map(b=>{
        const s=yardBase(b.id);
        return '<button data-hull="'+b.id+'" title="'+b.features+'"><canvas width="520" height="280" style="width:100%"></canvas>'+b.id+' · '+(b.ship?s.name:b.name)+'<br><small>'+s.faction+' / '+(ROLE_NAMES[s.role]||'Support')+'</small></button>';
      }).join('')+yards+'</div>';
  },
  wire(root){
    const cards=root.querySelectorAll('[data-hull],[data-station]');
    const observer=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries){
        if(!target.isConnected){observer.disconnect();break}
        if(!isIntersecting)continue;
        observer.unobserve(target);
        const id=target.dataset.hull;
        if(!id){previewStation(target.firstChild,target.dataset.station);continue}
        previewShip(target.firstChild,{color:0,faction:yardBase(id).faction},null,{design:stockDesign(id),thumb:true});
      }
    });
    for(const card of cards){
      observer.observe(card);
      card.onclick=()=>{
        if(card.dataset.hull)return openBlueprint(stockDesign(card.dataset.hull));
        const big=card.style.gridColumn==='',c=card.firstChild;
        card.style.gridColumn=big?'1 / -1':'';
        c.width=big?1560:520;c.height=big?840:280;
        previewStation(c,card.dataset.station);
        if(big)card.scrollIntoView({block:'nearest'});
      };
    }
    root.querySelector('#findHull').oninput=e=>{
      for(const card of cards)card.style.display=card.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())?'':'none';
    };
  }
};
function rollBlueprint(d,rng=Math.random){
  const next={...d,drive:DRIVES[Math.floor(rng()*12)],vector:Math.round(rng()*32-16),plates:Math.floor(rng()*4)};
  for(const k of ['length','width','height','spacing','engineScale'])next[k]=.8+Math.round(rng()*8)*.05;
  return cleanDesign(next);
}
function yardControls(ship){
  const d=ship.design,b=CONCEPTS[d.blueprint];
  return '<h3>'+b.id+' · '+b.name+'</h3><p>'+b.features+'. Edited loadouts are solo only.</p>'+
    '<label class="slider"><span>Refit onto</span><select id="refitHull">'+Object.values(CONCEPTS).map(c=>option(c.id,c.id+' · '+(DATA.ships[c.ship]?.name||c.name),b.id)).join('')+'</select></label>'+
    '<label class="tick"><input id="liveSockets" type="checkbox" '+(liveSockets?'checked':'')+'> Show live hardpoints</label>'+
    '<div class="row"><button id="stockHull">Restore original</button><button id="classicHull">Classic builder</button></div>'+
    pick('d.finish','Fleet finish',d.finish,[['auto','Match sub-faction'],...(ship.faction==='human'?
      [['line','Gunmetal / amber'],['militia','Olive / hazard'],['engineers','White / navy'],['ops','Black operations']]:
      [['vassal','Violet / cyan'],['artisans','Pearl / gold'],['zealot','Crimson'],['silent','Iridescent teal']])])+
    pick('d.paint','Hull paint',d.paint,Object.entries(PAINTS).map(([k,[label]])=>[k,label]))+
    pick('d.drive','Propulsion',d.drive,[['stock','Original'],...DRIVES.map(k=>[k,k+' '+CONCEPTS[k].name])])+
    '<label><input type="checkbox" data-key="d.mirror" '+(d.mirror?'checked':'')+'> Mirror propulsion</label>'+
    [['spacing','Engine spacing',.7,1.3],['engineScale','Engine size',.75,1.25],['vector','Cant °',-20,20,1],
      ['length','Length',.7,1.5],['width','Width',.7,1.5],['height','Height',.7,1.5],['size','Overall size',.6,1.6],
      // a fleet ship's hull comes finished
      ...(SOCKETS[CONCEPTS[d.blueprint].ship]?[]:[['plates','Armor',0,3,1],['detail','Detail',0,3,1],['trim','Running lights',0,1,1]])]
      .map(([k,l,a,b,s])=>slider('d.'+k,l,d[k],a,b,s||.05)).join('');
}
function changePart(s,i,id,preview=false){
  const base=yardBase(s.design.blueprint);
  if(!preview){
    yardUndo.push(s.guns.slice());
    if(yardUndo.length>30)yardUndo.shift();
  }
  s.guns[i]=id;
  const pair=i%2?i+1:i-1;
  if(mirrorParts&&i&&pair<base.weapons.length+s.hardpoints&&!partConflict(base,pair,id))s.guns[pair]=id;
}
function yardWeapons(ship){
  const d=ship.design,base=yardBase(d.blueprint);
  return '<canvas id="sockets" width="520" height="280" style="width:100%;cursor:pointer"></canvas>'+
    '<label><input id="mirror" type="checkbox" '+(mirrorParts?'checked':'')+'> Mirror compatible pairs</label> <button id="undoGun" '+(yardUndo.length?'':'disabled')+'>Undo fitting</button>'+
    d.parts.map((w,i)=>{
      const list=[...sortEntries('mounts',YARD_PARTS[base.faction].map(k=>[k,DATA.weapons[k]])).map(([k])=>k),'empty'],choices=[],notes=[];
      const current=DATA.weapons[w];
      for(const k of list){
        const why=partConflict(base,i,k),a=DATA.weapons[k],name=a?.name||'Remove';
        if(why)notes.push(name+' — '+why);
        else choices.push([k,a?name+' · '+Math.round(weaponPoints(a))+' pts · '+a.damage+' × '+(a.burst||1)+' · range '+a.range+' · '+a.cooldown+'s · track '+(a.tracking||0):name]);
      }
      return pick('g.'+i,'Mount '+(i+1),w,choices)+(current?'<small>'+current.name+' · '+current.damage+' damage × '+(current.burst||1)+' · '+current.range+' range · '+current.cooldown+'s reload</small>':'')+'<details><summary>Restrictions</summary>'+notes.join('<br>')+'</details>';
    }).join('');
}
function wireYard(root,redraw){
  const ship=makeShip(shipSpec,{}),d=ship.design;
  root.querySelector('#refitHull').onchange=e=>{
    openBlueprint(stockDesign(e.target.value),true);
    e.target.value=d.blueprint;
  };
  root.querySelector('#stockHull').onclick=()=>openBlueprint(stockDesign(d.blueprint));
  root.querySelector('#classicHull').onclick=()=>{shipSpec=null;shipId=null;designHistory=[];yardUndo=[];shipSliderLocks.clear();designLocked=false;redraw();showShip()};
  root.querySelector('#mirror').onchange=e=>mirrorParts=e.target.checked;
  root.querySelector('#undoGun').onclick=()=>{shipSpec.guns=yardUndo.pop();redraw();showShip()};
  const canvas=root.querySelector('#sockets'),ctx=canvas.getContext('2d');
  const extent=previewShip(canvas,{color:0,faction:ship.faction},null,{design:d,paint:d.paint});
  let bg=ctx.getImageData(0,0,520,280);
  canvas.onportrait=()=>{bg=ctx.getImageData(0,0,520,280);mark(selectedSocket);};
  const points=d.parts.map((w,i)=>{
    const [x,y,z]=hardpoint(d,i,w,10);
    return [260+(.94*x+.34*z)/extent,140+(-.22*x-.76*y+.61*z)/extent];
  });
  // Fan out close labels and retain a leader to each actual discharge point.
  const tags=points.map(([x,y],i)=>[Math.max(110,Math.min(494,x)),i%2?246:34]);
  for(let i=0;i<tags.length;i++)for(let j=0;j<i;j++)
    if(tags[i][1]===tags[j][1]&&Math.abs(tags[i][0]-tags[j][0])<36)tags[i][0]=tags[j][0]-40;
  function mark(active){
    selectedSocket=active;
    ctx.putImageData(bg,0,0);
    const [u,v]=points[active],arc=DATA.weapons[d.parts[active]]?.arc||0;
    ctx.beginPath();ctx.moveTo(u,v);ctx.arc(u,v,110,-.23-arc,-.23+arc);ctx.fillStyle='#ffc45150';ctx.fill();
    tags.forEach(([x,y],i)=>{
      const tint=i===active?'#ffcb53':active&&i===(active%2?active+1:active-1)?'#a0ffba':'#89dfff';
      ctx.beginPath();ctx.moveTo(...points[i]);ctx.lineTo(x,y);ctx.strokeStyle=tint;ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.fillStyle=tint;ctx.fill();
      ctx.fillStyle='#081322';ctx.font='bold 18px sans-serif';ctx.textAlign='center';ctx.fillText(i+1,x,y+6);
    });
  }
  mark(Math.min(selectedSocket,tags.length-1));
  const overlay=document.createElement('div');
  overlay.id='socketOverlay';
  overlay.style.cssText='position:fixed;inset:0;pointer-events:none;overflow:hidden';
  overlay.hidden=!liveSockets;
  root.append(overlay);
  root.querySelector('#liveSockets').onchange=e=>{
    liveSockets=e.target.checked;
    overlay.hidden=!liveSockets;
  };
  const controls=tags.map((_,i)=>{
    const button=document.createElement('button'),line=document.createElement('div');
    button.style.cssText='pointer-events:auto;position:absolute;width:29px;height:29px;border-radius:50%;padding:0;background:#0b1728';
    line.style.cssText='position:absolute;height:1px;transform-origin:left center;opacity:.8';
    button.textContent=i+1;
    button.setAttribute('aria-label','Fit mount '+(i+1));
    button.onclick=()=>openSocket(i);
    overlay.append(line,button);
    return {line,button};
  });
  function openSocket(i){
    mark(i);
    const picker=root.querySelector('[data-picker="g.'+i+'"]');
    picker.scrollIntoView({block:'center'});
    picker.click();
  }
  const panel=root.firstElementChild;
  overlay.paint=unit=>{
    const left=panel.getBoundingClientRect().right+20;
    const right=innerWidth-22;
    if(right-left<115){overlay.style.visibility='hidden';return}
    overlay.style.visibility='visible';
    const design=G.shipHover?.design || unit.def.design;
    if(!design?.blueprint)return;
    const width=Math.min(70,(right-left)/(Math.ceil(controls.length/2)+1));
    // Anchor labels to the rotation center. Only the leaders should follow idle bobbing.
    const center=project(unit.rx,0,unit.rz);
    for(const [i,{line,button}] of controls.entries()){
      const [x,y,z]=hardpoint(design,i,design.parts[i],unit.def.radius);
      const pt=project(unit.rx+x,unit.ry+y,unit.rz+z);
      const hide=!pt||!center||pt.x<left||pt.x>innerWidth||pt.y<0||pt.y>innerHeight;
      line.hidden=button.hidden=hide;
      if(hide)continue;
      const tint=i===selectedSocket?'#ffcb53':selectedSocket&&i===(selectedSocket%2?selectedSocket+1:selectedSocket-1)?'#a0ffba':'#89dfff';
      const cols=Math.ceil((controls.length-i%2)/2);
      const u=clamp(center.x,left+width*(cols-1)/2,right-width*(cols-1)/2)+width*(Math.floor(i/2)-(cols-1)/2);
      const v=clamp(center.y+(i%2?1:-1)*Math.min(innerHeight*.37,center.scale*unit.def.radius+35),25,innerHeight-25);
      button.style.transform='translate('+Math.round(u-14)+'px,'+Math.round(v-14)+'px)';
      button.style.color=button.style.borderColor=line.style.backgroundColor=tint;
      line.style.width=Math.hypot(u-pt.x,v-pt.y)+'px';
      line.style.transform='translate('+pt.x+'px,'+pt.y+'px) rotate('+Math.atan2(v-pt.y,u-pt.x)+'rad)';
    }
  };
  tags.forEach((_,i)=>root.querySelector('[data-picker="g.'+i+'"]').onfocus=()=>mark(i));
  canvas.onclick=e=>{
    const i=tags.findIndex(([x,y])=>Math.hypot(x-e.offsetX*520/canvas.clientWidth,y-e.offsetY*280/canvas.clientHeight)<20);
    if(i>=0)openSocket(i);
  };
}
