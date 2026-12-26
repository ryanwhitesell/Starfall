// Cosmetic choices never replace simulation definitions or use the simulation RNG.
function shipShape(id, {seed, catalog, drive}) {
  const def = DATA.ships[id];
  if(!seed && CONCEPT_BY_UNIT[id] && DRIVES.includes(drive))return yardModel({...stockDesign(CONCEPT_BY_UNIT[id]),drive},def.radius);
  return seed ? customModel(randomDesign(makeRng(seed),catalog !== 2), def.radius) : MODELS[def.model];
}

function loadShipStyles(players) {
  G.shipStyles = players.map((player,p) => {
    const result = {};
    for (const [id,style] of Object.entries(player.styles || {})) {
      if (!Object.hasOwn(DATA.ships,id)) continue;
      const entry = {hull: PAINTS[style.paint]?.[1]};
      if (style.seed || style.drive) {
        // Reuse these mesh slots between matches, irrespective of the random seed.
        entry.mesh = 'look_' + p + '_' + id;
        addShipMesh(entry.mesh, shipShape(id,style), DATA.ships[id].radius);
      }
      result[id] = entry;
    }
    return result;
  });
}

function appearancePanel(slot) {
  const ids = rosterOf(DATA,slot.faction,slot.sub);
  return `<details id="appearance" class="fleet" ${lobby.appearanceOpen ? 'open' : ''}>
    <summary><b>Ship appearance</b> <span class="dim">Paint and random models</span></summary>
    <div class="row">
      <canvas width="520" height="300" aria-label="Ship model preview"></canvas>
      <div>
        <div class="row"><label>Ship <select id="styleShip">${ids.map(id=>option(id,esc(DATA.ships[id].name),lobby.styleShip)).join('')}</select></label></div>
        <div class="row"><label>Hull paint <select id="stylePaint">${Object.entries(PAINTS).map(([id,[label]])=>option(id,label,'faction')).join('')}</select></label></div>
        <label id="driveRow">Propulsion <select id="styleDrive"><option value="">Original</option>${DRIVES.map(k=>option(k,k+' '+CONCEPTS[k].name,'')).join('')}</select></label>
        <div class="row"><button id="rollShape">Random model</button><button id="resetShape">Original model</button></div>
        <p class="dim" id="styleInfo"></p>
      </div>
    </div>
    <p class="dim">Paint and propulsion are cosmetic. Creator loadouts are solo only.</p>
  </details>`;
}

function wireAppearance(root,net) {
  const panel = root.querySelector('#appearance');
  const ship = panel.querySelector('#styleShip'), paint = panel.querySelector('#stylePaint');
  const slot = net.lobby.slots[net.me];
  const draw = () => {
    const id = net.styleShip = ship.value;
    const style = net.styles[id] || {};
    paint.value = style.paint || 'faction';
    panel.querySelector('#driveRow').hidden=!CONCEPT_BY_UNIT[id];
    panel.querySelector('#styleDrive').value=style.drive||'';
    panel.querySelector('#resetShape').disabled = !style.seed && !style.drive;
    panel.querySelector('#styleInfo').textContent = style.seed ? 'Random model selected' : style.drive?'Custom drive selected':'Original model selected';
    previewShip(panel.querySelector('canvas'),slot,id,style);
  };
  const change = patch => {
    const id = ship.value;
    const style = net.styles[id] = {...net.styles[id],...patch};
    net.style(id,style);
    draw();
    if (!store.set('online.styles',net.styles)) panel.querySelector('#styleInfo').textContent='Applied for this session only. Browser storage unavailable.';
  };
  panel.ontoggle = () => {
    if (!panel.isConnected) return;
    net.appearanceOpen = panel.open;
    if (panel.open) draw();
  };
  ship.onchange = draw;
  paint.onchange = () => change({paint:paint.value});
  panel.querySelector('#styleDrive').onchange=e=>change({drive:e.target.value,seed:0});
  panel.querySelector('#rollShape').onclick = () => change({seed:crypto.getRandomValues(new Uint32Array(1))[0] || 1,drive:null,catalog:2});
  panel.querySelector('#resetShape').onclick = () => change({seed:0,drive:null});
}

// The fleet's hulls are drawn by the graphics card with the game's own materials.
let portraits = 0;
function previewHull(canvas,slot,style,fn) {
  const {unit,scale:[sx,sy,sz],drive} = fn.hull;
  const sub = branchPaint[style.design?.finish]?style.design.finish:subKey(DATA,slot.faction,slot.sub);
  const [finish,base] = FLEET_FINISH[sub] || [0,DATA.factions[slot.faction].hull];
  const look = {finish,hull:PAINTS[style.paint]?.[1] || base,accent:PLAYER_COLORS[slot.color].engine};
  const far = hullStore.get(unit,2), points = new Float32Array(FLEET_HULLS.extent(unit));
  let extent = 0;
  for(let i=0;i<points.length;i+=3) {
    const x=points[i]*sx, y=points[i+1]*sy, z=points[i+2]*sz;
    extent=Math.max(extent,Math.abs(.94*x+.34*z)/235,Math.abs(-.22*x-.76*y+.61*z)/133);
  }
  const lod = style.thumb ? 3 : 4, ticket = canvas.portrait = ++portraits;
  const draw = () => {
    if(canvas.portrait!==ticket)return;
    const refit = drive ? refitEngines(fn.hull.d) : [];
    const picture = G.renderer.portrait({scale:[sx,sy,sz],tone:hullTone(unit),stripes:far.stripes,glow:far.glow,parts:()=>[hullStore.get(unit,lod),...refit]},look,extent,canvas.width,canvas.height);
    canvas.getContext('2d').drawImage(picture,0,0);
    for(const p of refit)p.buffer.destroy();
    canvas.onportrait?.();
  };
  draw();
  if(!hullStore.ready.has(unit+'/'+lod))hullStore.want(unit,lod).then(draw);
  return extent;
}

// which faction a building's look belongs to
const stationFaction=of=>DATA.factions[of]?of:of==='keep'?'human':'alien';
// a building with its gun and ring in place, in its fleet's colours
function previewStation(canvas,key) {
  const i=key.lastIndexOf('_'), of=key.slice(i+1), kind=key.slice(0,i), faction=stationFaction(of);
  const [finish,hull]=stationPaint({faction,sub:Object.keys(DATA.factions[faction].subs)[0]},DATA.factions[faction].hull);
  const parts=[key,...[kind+'_head_'+of,kind+'_still_'+of,...(faction===of?[]:[kind+'ring_'+of])].filter(FLEET_HULLS.has)], points=FLEET_HULLS.extent(key).concat(parts[1]?FLEET_HULLS.extent(parts[1]):[]);
  let extent=0;
  for(let j=0;j<points.length;j+=3)extent=Math.max(extent,Math.abs(.94*points[j]+.34*points[j+2])/235,Math.abs(-.22*points[j]-.76*points[j+1]+.61*points[j+2])/133);
  const far=hullStore.get(key,2), ticket=canvas.portrait=++portraits;
  const draw=()=>{
    if(canvas.portrait!==ticket)return;
    canvas.getContext('2d').drawImage(G.renderer.portrait({scale:[1,1,1],tone:1,stripes:far.stripes,glow:far.glow,parts:()=>parts.map(k=>hullStore.get(k,3))},{finish,hull,accent:PLAYER_COLORS[0].engine},extent,canvas.width,canvas.height),0,0);
  };
  Promise.all(parts.map(k=>hullStore.want(k,3))).then(draw);
}

// Draw an angled view of the actual mesh without replacing the menu battle.
function previewShip(canvas,slot,id,style) {
  const ctx = canvas.getContext('2d');
  const fn = style.design ? yardModel(style.design,10) : shipShape(id,style);
  if(fn.hull)return previewHull(canvas,slot,style,fn);
  const data = style.design ? buildModel(yardModel(style.design,10),!style.thumb,10).data : buildModel(shipShape(id,style),true,DATA.ships[id].radius).data;
  const color = PLAYER_COLORS[slot.color];
  const sub = branchPaint[style.design?.finish]?style.design.finish:subKey(DATA,slot.faction,slot.sub);
  const hull = PAINTS[style.paint]?.[1] || branchPaint[sub] || DATA.factions[slot.faction].hull;
  const palette = [hull,branchTrim[sub] || color.accent,color.engine,[.035,.045,.065],branchTrim[sub] || color.engine,[.055,.16,.25],null,[.79,.76,.66],[.18,.165,.11],[.25,.63,1],[.38,.105,.032]];
  const faces = [];
  let extent = 0;
  for (let i=0; i<data.length; i+=21) {
    const points = [];
    let depth = 0;
    for (let j=i; j<i+21; j+=7) {
      const x=data[j], y=data[j+1], z=data[j+2];
      const u=.94*x+.34*z, v=-.22*x-.76*y+.61*z;
      extent=Math.max(extent, Math.abs(u)/235, Math.abs(v)/133);
      points.push([u,v]);
      depth+=-.26*x+.65*y+.71*z;
    }
    const light = .42 + .65*Math.max(0,.3*data[i+3]+.86*data[i+4]-.4*data[i+5]);
    const mat=data[i+6], base=palette[mat] || hull;
    const rgb=base.map(c=>Math.round(255*Math.sqrt(Math.min(1,c*(mat===2 || mat===4 ? 2 : light)))));
    faces.push({depth,points,fill:'rgb('+rgb.join(',')+')'});
  }
  ctx.fillStyle='#080e19';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.scale(1/extent,1/extent);
  for (const face of faces.sort((a,b)=>a.depth-b.depth)) {
    ctx.beginPath();
    for (const [x,y] of face.points) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle=ctx.strokeStyle=face.fill;
    ctx.lineWidth=extent*.55;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  return extent;
}
