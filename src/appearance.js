// Cosmetic choices never replace simulation definitions or use the simulation RNG.
function shipShape(id, {seed, catalog}) {
  const def = DATA.ships[id];
  return seed ? customModel(randomDesign(makeRng(seed),catalog !== 2), def.radius) : MODELS[def.model];
}

function loadShipStyles(players) {
  G.shipStyles = players.map((player,p) => {
    const result = {};
    for (const [id,style] of Object.entries(player.styles || {})) {
      if (!Object.hasOwn(DATA.ships,id)) continue;
      const entry = {hull: PAINTS[style.paint]?.[1]};
      if (style.seed) {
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
        <div class="row"><button id="rollShape">Random model</button><button id="resetShape">Original model</button></div>
        <p class="dim" id="styleInfo"></p>
      </div>
    </div>
    <p class="dim">Changes apply to this ship type in battle. Stats, weapons and player markings stay the same.</p>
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
    panel.querySelector('#resetShape').disabled = !style.seed;
    panel.querySelector('#styleInfo').textContent = style.seed ? 'Random model selected' : 'Original model selected';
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
  panel.querySelector('#rollShape').onclick = () => change({seed:crypto.getRandomValues(new Uint32Array(1))[0] || 1,catalog:2});
  panel.querySelector('#resetShape').onclick = () => change({seed:0});
}

// Draw an angled view of the actual mesh without replacing the menu battle.
function previewShip(canvas,slot,id,style) {
  const ctx = canvas.getContext('2d');
  const data = buildModel(shipShape(id,style),true,DATA.ships[id].radius).data;
  const color = PLAYER_COLORS[slot.color];
  const sub = subKey(DATA,slot.faction,slot.sub);
  const hull = PAINTS[style.paint]?.[1] || branchPaint[sub] || DATA.factions[slot.faction].hull;
  const palette = [hull,branchTrim[sub] || color.accent,color.engine,[.035,.045,.065],branchTrim[sub] || color.engine,[.055,.16,.25]];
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
}
