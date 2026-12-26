// Design coordinates: fore +X, dorsal +Y. One hull radius is 50 units.
// Label, visual landmarks, primary dorsal pad (x,y,z), stock drive, combat default.
const CONCEPTS = {};
function catalog(prefix, text) {
  text.trim().split('\n').forEach((line,i)=>{
    const [name,features,coords,drive,ship] = line.split('|');
    const id=prefix+String(i+1).padStart(2,'0');
    CONCEPTS[id]={id,name,features,pad:coords.split(' ').map(Number),drive:drive||'stock',ship};
  });
}
catalog('H',`
Breakwater|Hammer prow, narrow bridge, twin pods|25 6 0||hammerhead
Kestrel|Delta wings, raised bridge, double rails|7 6 0||delta_sabre
Drumline|Side tank, missiles, slender keel|0 6 0||warhound
Parallax|Twin rails, deep slot, short bridge|-24 7 0||tuning_fork
Hatchet|Swept bow, spine, stern blocks|4 6 0
Gantry|Open truss, four booms, needle bow|-22 6 0
Fusillade|Broadside, three turrets, armored belt|10 7 0
Landing|Single deck, side hangars, island|-24 7 12||drop_carrier
Monitor|Domed mount, long barrel, blunt keel|-12 8 0||siege_barge
Bastille|Tiered towers, six pods, twin foreblocks|14 8 0||citadel
Causeway|Two flight decks, trench, island|-26 7 0
Divide|Wedge, shoulder pods, split prow|-4 9 0
Mallet|Hammer nose, four batteries, waist|32 6 0||flak_barge
Talon|Delta, twin pods, inset guns|5 6 0||anvil
Salvo|Silo banks, tapered nose, dorsal spine|-6 6 0||gravedigger
Caliper|Narrow paired beams, square tips, engine collar|-24 6 0
Derrick|Crane, lattice, cargo bins|-24 6 0
Spectre|Faceted wedge, swept fins, needle|1 6 0||nightjar
Rampart|Turret rows, slab belt, keel|8 7 0||sawback
Lifeline|Four arms, orange clamps, repair badge|2 6 0||field_tender
Thunderhead|Coil barrel, cradle, flared armor|-20 6 0||longbow
Castle|Stepped plates, broad turrets, blunt nose|9 8 0
Runway|Twin strips, deep trench, tower|-28 7 0
Cleaver|Shoulders, split tip, central socket|0 8 0
Iron Gate|Rear pods, ribbed neck, box bow|-6 7 0
Bifrost|Twin drivers, blue coils, broad stern|-24 7 0
Bulwark|Wide armored prow, lattice neck, three drives|30 7 0||sovereign
Arsenal|Silo rows, octagonal belt, stepped fortress|-18 9 0||brickwork
Accelerator|Open coils, armored cheeks, core trench|-29 8 0||orbital_hammer
Offset|Projecting cannon, cutaway deck, side towers|-22 7 0
Dockyard|Eight bays, spine, chamfered prow|9 6 0||warden_keel
Bridge|Twin hulls, open rectangle, cross members|-25 6 14
Outpost|Six pods, narrow nose, broad stern|7 6 0
Bastion|Paired jaws, city blocks, narrow waist|-9 6 0
Triad|Three driver apertures, heavy bow, terraces|-12 8 0||trident_mass
Regent|Rail prongs, central beak, flared armor|-6 7 0
Fusion bell|Remote cylinder, long neck, hammerhead|26 6 0|H37
Splayed nacelles|V pylons, angled pods, narrow keel|9 5 0|H38
Corner vectors|Four pivots, broad deck, projecting prow|8 5 0|H39
Induction ring|Copper annulus, open center, offset bridge|14 6 0|H40
Ribbon drive|Dark delta, continuous slit, swept edge|0 4 0|H41|stingray
Inboard brakes|Twin arms, inside jets, front crossbar|30 6 0|H42
Side verniers|Flank jets, long slab, blunt tail|10 6 0|H43|minelayer
Offset booster|Exposed tank, side cannon, armored spine|1 6 0|H44
Pulse plate|Curved pusher, pistons, axial emitter|18 6 0|H45
Gravity impellers|Twin wells, radial vanes, thick belt|26 6 0|H46
Bow drives|Forward outriggers, long trails, slim core|14 6 0|H47|dart
Plasma trench|Forked tail, glowing channel, chisel nose|25 6 0|H48
Vengeance|Upright blade hull, twin arms, four great guns|0 6 0||vengeance
Vesper|Notched flying wing, canted tails, line drive|-2 8 0||vesper
Umbra|Faceted mountain, stepped keep, twin line drives|-6 20 0||umbra
`)
catalog('A',`
Swift|Needle bow, swept fins, satellite blades|8 5 0||stingtail
Manta|Broad sail, scalloped wings, eye|7 7 0||glider
Moon|Crescent, narrow keel, floating vanes|2 5 0||talon
Halo|Broken arc, filament, needle|1 5 0||broken_ring
Nautilus|Spiral shell, luminous seams, beak|14 7 0||bloat_ray
Petal|Two paired sails, pinched body, swept tips|4 5 0||trisk
Scarab|Layered carapace, claws, glass bow|8 8 0||wasp_queen
Furnace|Caged sphere, curved jaws, energy tethers|-24 6 0||sun_lance
Medusa|Canopy, tendrils, satellites|12 8 0||mender_bloom
Terraces|Stacked decks, spires, lanterns|16 9 0||tide_sovereign
Reliquary|Oval sanctuary, pearl, towers|-34 6 0||spire_anchor
Crown|Raised horns, ribbed shell, towers|11 8 0||orchid
Stiletto|Twin tips, filaments, empty throat|-22 5 0
Canopy|Single sweeping arch, lower blade, braces|-23 6 0
Trident|Three blades, open webs, sharp nose|-12 4 0
Briar|Nested spines, bronze dome, vents|-19 8 0
Harpoon|Long spear, dorsal fins, tail spike|-6 5 0
Sickle|Overhanging arch, cable stays, beak|-22 6 0
Scales|Overlapping leaves, wires, hidden core|-10 8 0||shroud
Array|Four prongs, skeletal stays, ribbed roots|-32 6 0
Reaper|Tall crescent, internal teeth, forked wings|-30 7 0||alien_maw
Vault|Long arcs, central spindle, internal ribs|-17 5 0
Silver ark|Reverse sail, looping cables, lower lance|22 10 0
Thicket|Dense serrations, twin horns, dark core|-19 8 0
Pincer|Two slim tips, angular vanes, split tail|0 4 0||needlefish
Eclipse|Heavy crescent, hooked points, spine|-6 5 0||sabre_ray
Shears|Open center, parallel scythes, rear web|-31 5 0
Leaf|Closed armor, segmented edges, lance|7 6 0||bellflower
Raptor|Four swept fins, long centerline, open ribs|0 5 0||phase_leaper
Prism|Suspended nose, diamond truss, inward arcs|-24 5 0||gravity_snare
Carapace|Nested hooks, layered shell, pointed mandibles|1 8 0
Prongs|Three long spines, green vents, braces|-8 5 0||split_crown
Harvester|Broad sweeping wings, inner ribs, needle|-4 6 0||hookbill
Lattice|Oval cage, zigzag ribs, inner dart|-14 5 0
Ascendant|Twin high arches, thick keel, braided tail|2 7 0
Thorn|Bronze crest, seven spears, black core|-12 8 0
Dread Maw|Ring of jaws, swallowed star, torn ribs|-6 14 0||dread_maw
Thorn Cathedral|Outer scythes, caged sun, crown spires|-14 16 0||thorn_cathedral
Ravager|Upright carapace, twin fists, four plasma lances|0 10 0||ravager
Brood Ark|Broad shell, flank hives, launch throats|-8 16 0||brood_ark
Eclipse Gate|Broken silver rings, long needle|-6 6 0||eclipse_gate
Widow|Eight reaching blades, burning abdomen|-20 14 0||widow
Basilisk|Rearing serpent, spread hood, scythe arms|-4 46 0||basilisk
Obelisk|Upright spindle, four tall scythes, lances|0 14 0||obelisk
`)
const DRIVES=Object.keys(CONCEPTS).filter(k=>CONCEPTS[k].drive===k);
const CONCEPT_BY_UNIT=Object.fromEntries(Object.values(CONCEPTS).filter(b=>b.ship).map(b=>[b.ship,b.id]));


// A socket records the gun pedestal and the discharge point in the same frame.
function fitting(id) {
  if (!id || id==='empty') return 'empty';
  if (['heavy_driver','driver','r_siege','glass'].includes(id)) return 'spinal';
  if (['swarm','nuclear','r_rocket','c_torp','r_bomb','d_bomb','orb'].includes(id)) return 'rack';
  if (['c_lance','sweep','guided','shards','d_bolt','d_caster'].includes(id)) return 'emitter';
  return 'turret';
}
const DECK_HEIGHT={
  H02:8,H03:9,H07:12,H08:13,H09:16,H10:15,H11:11,H12:9,H14:8,H15:9,H17:10,H18:9,
  H19:9,H20:10,H22:15,H23:11,H24:11,H27:10,H28:11,H30:11,H31:9,H33:9,H35:11,H36:10,
  H38:8,H39:10,H40:10,H42:8,H43:9,H46:10,H47:10,H48:9,
  A01:9,A02:12,A03:10,A04:10,A05:10,A06:10,A07:14,A08:10,A09:11,A10:16,A11:10,A12:13,
  A13:12,A14:14,A15:11,A16:12,A17:11,A18:16,A19:13,A20:11,A21:11,A22:13,A23:13,A24:11,
  A25:10,A26:10,A27:11,A28:12,A29:12,A30:11,A31:16,A32:10,A33:10,A34:10,A35:14,A36:12
};
function socketFor(d,i,weapon) {
  const [x,deck,z]=CONCEPTS[d.blueprint].pad;
  // Preserve clearance over raised bridges, folded sails and dorsal machinery.
  const y=Math.max(deck,DECK_HEIGHT[d.blueprint]||0);
  const type=fitting(weapon), size=i===0?1:.68;
  const base=[Math.max(-40,x-Math.floor((i+1)/2)*6),y+1,z+(i?((i%2)?1:-1)*(3+Math.floor((i-1)/2)*2):0)];
  const tip=base.slice();
  tip[0]+=type==='spinal'?Math.max(12,46-x):type==='rack'?0:6*size;
  tip[1]+=(type==='rack'?2:1)*size;
  if(weapon==='nuclear'){
    tip[0]=x+7;tip[1]=base[1];
  }
  return {base,tip,type,size};
}
function yardScale(d,r) {
  const k=r/52;
  return [k*(d.length||1),k*(d.height||1),k*(d.width||1)];
}
// The fleet ships carry their own guns: every muzzle on the hull, in world units.
function muzzlesOf(d,i,weapon,r){
  const unit=CONCEPTS[d.blueprint].ship, rows=SOCKETS[unit];
  if(!rows)return null;
  let row=rows[i]||rows[rows.length-1];
  // a turning gun fitted in place of a bow gun or missile rack goes to the hull's turrets
  if(weapon!==DATA.ships[unit].weapons[i]?.weapon && fitting(weapon)==='turret' && !row.some(m=>m.length>3))
    row=rows.find(q=>q.some(m=>m.length>3&&m[5]>=0))?.filter(m=>m.length>3)||row;
  const [a,b,c]=yardScale(d,r);
  return row.map(([x,y,z,reach,sides,turret])=>{
    const p=[x*a,y*b,z*c];
    return reach?{p,reach:reach*a,sides:sides.map(v=>v*a),turret}:{p};
  });
}
function hardpoint(d,i,weapon,r){
  const own=muzzlesOf(d,i,weapon,r)?.[0];
  if(own)return own.reach?[own.p[0]+own.reach,own.p[1],own.p[2]+own.sides[0]]:own.p.slice();
  const k=yardScale(d,r);
  return socketFor(d,i,weapon).tip.map((v,j)=>v*k[j]);
}

const YARD_PARTS={
  human:['r_gun','r_flak','r_point','swarm','r_bomb','r_cannon','r_hook','driver','r_siege','heavy_driver','nuclear'],
  alien:['d_bolt','d_point','shards','guided','d_bomb','d_caster','orb','sweep','c_lance','glass','r_hook']
};
function yardBase(id){
  const b=CONCEPTS[id],n=+id.slice(1);
  const line=id[0]==='H'?['dart','sawback','hammerhead','warden_keel']:['glider','talon','split_crown','tide_sovereign'];
  const alternate={H11:'drop_carrier',H23:'drop_carrier',H30:'orbital_hammer',H42:'trident_mass',H44:'trident_mass',A24:'orchid',A36:'orchid'};
  return DATA.ships[b.ship || alternate[id] || line[id[0]==='H'&&n>24?3:Math.floor((n-1)%12/3)]];
}
function partConflict(base,i,id){
  if(typeof id!=='string')return 'Unknown weapon';
  if(id===base.weapons[i]?.weapon)return '';
  if(id==='empty')return i?'':'Primary mount required';
  if(!YARD_PARTS[base.faction].includes(id))return 'Foreign system';
  if(id==='nuclear')return 'Siege Barge primary only';
  if(fitting(id)==='spinal'){
    if(i)return 'Requires axial clearance';
    if(['heavy_driver','glass'].includes(id)&&base.role!=='capital')return 'Capital power required';
    if(!['frigate','capital'].includes(base.role))return 'Requires reinforced keel';
  }
  if(['sweep','c_lance','r_cannon','d_mortar','orb'].includes(id)&&
      (['interceptor','bomber'].includes(base.role)||i>1))return 'Socket too small';
  if(i>0&&['r_bomb','d_bomb','r_hook'].includes(id))return 'Forward arc required';
  return '';
}
// Travel is the pivot-to-muzzle distance. Never accept a client-supplied pivot.
function mountData(d,i,weapon,r){
  const at=hardpoint(d,i,weapon,r), muzzles=muzzlesOf(d,i,weapon,r);
  if(muzzles)return muzzles[0].reach?{weapon,at,reach:muzzles[0].reach,muzzles}:{weapon,at,muzzles};
  if(d.blueprint[0]==='H' && fitting(weapon)==='turret'){
    const reach=6*socketFor(d,i,weapon).size*yardScale(d,r)[0];
    return {weapon,at,reach};
  }
  return {weapon,at};
}
for(const [unit,blueprint] of Object.entries(CONCEPT_BY_UNIT)){
  const ship=DATA.ships[unit];
  ship.weapons.forEach((g,i)=>Object.assign(g,mountData({blueprint},i,g.weapon,ship.radius)));
}
