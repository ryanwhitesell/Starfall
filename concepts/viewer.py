from pathlib import Path
import json
p=Path('Viewer.html')
s=p.read_text(errors='replace')
s='''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Starfall Reach | Fleet viewer</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#060c15;color:#e0ebf7;font:15px system-ui;--accent:#84e3ff}main{display:flex;flex-direction:column;min-height:100dvh}nav,section,footer{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:10px 3vw;background:#0b1421;border-bottom:1px solid #273244}nav b{letter-spacing:.18em;margin-right:auto;color:var(--accent)}button,a{font:inherit;color:#b3c6dd;border:1px solid transparent;background:transparent;padding:7px 11px;border-radius:5px;cursor:pointer;text-decoration:none}button:hover,a:hover{color:white;border-color:#55718d}button[aria-pressed=true],#file{color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,#071222);border-color:color-mix(in srgb,var(--accent) 40%,transparent)}section{background:#080f1a}article{position:relative;flex:1;min-height:340px}canvas{display:block;position:absolute;width:100%;height:100%;touch-action:none;cursor:grab}canvas:active{cursor:grabbing}header{position:absolute;top:16px;left:3vw;pointer-events:none;text-shadow:0 1px 6px #000}h1{margin:0;font-size:clamp(22px,2.3vw,36px)}small{color:var(--accent);letter-spacing:.09em;text-transform:uppercase}footer{font-size:14px;color:#a5b7ce}#info{margin-right:auto}aside{padding:7px 3vw;color:#879bad;font-size:13px}#reference{margin-left:auto}@media(max-width:780px){button,a{padding:5px;font-size:13px}nav b{width:100%}header{top:6px}}
</style>
<main><nav><b>STARFALL / 3D</b><div id="tabs"></div><a href="Atlas.html">Fleet atlas</a></nav>
<section id="list"></section>
<article><canvas id="c"></canvas><header><small id="role"></small><h1 id="titleName"></h1></header></article>
<footer><span id="info"></span><button onclick="camera(0)">Reset</button><button onclick="camera(1)">Top</button><button onclick="camera(2)">Side</button><button onclick="camera(3)">Stern</button><button id="lod" onclick="detail=!detail;show(model)">Toggle detail</button><a id="file">Download GLB</a></footer>
<aside>Drag to orbit &nbsp; / &nbsp; Shift-drag to pan &nbsp; / &nbsp; Scroll to zoom &nbsp; / &nbsp; Arrow keys to browse &nbsp; / &nbsp; <a id="reference" target="_blank">Concept art</a></aside></main>
<script src="fleet.js"></script><script src="stations.js"></script><script>
const labels=['Meridian Station','Marrow Throne','Port Ransom',...shipNames],families=['Stations','Lumen Concord','Hollow Dominion','Rustfang Corsairs'],starts=[0,3,9,15,21],roles=['Earth Star Fleet Command','Mutant Empire','Pirate Consortium',...'''+json.dumps([r.split('|')[1] for r in Path('ships.txt').read_text(encoding='utf-8-sig').splitlines()])+'''];
let dx=0,dy=0;
const group=i=>i<3?0:1+Math.floor((i-3)/6),faction=i=>i<3?i:group(i)-1;
function pick(i){location.hash=labels[i].replaceAll(' ','-')}
function loadAsset(){show(Math.max(0,labels.findIndex(n=>n.replaceAll(' ','-')===location.hash.slice(1))))}
function step(delta){let a=group(model),l=starts[a],n=starts[a+1]-l;pick(l+(model-l+n+delta)%n)}
function camera(mode,paint=true){
 dx=dy=0;
 let i=model;
 x=mode===3?-Math.PI/2:mode?0:i<3?[-.29,.04,-.29][i]:-.29;
 y=mode===1?Math.PI/2:mode===2?0:mode===3?.2:i<3?[.42,.19,.23][i]:.78;
 z=i<3?[.0102,.0096,.0101][i]:Math.min(.0132,.00925*Math.max(1,c.clientWidth/c.clientHeight));
 if(paint)draw()
}
function menu(i){
 let a=group(i),f=faction(i);
 document.body.style.setProperty('--accent',['#84e3ff','#c7fa74','#ffc27e'][f]);
 tabs.innerHTML=families.map((n,k)=>'<button aria-pressed="'+(k===a)+'" onclick="pick('+starts[k]+')">'+n+'</button>').join('');
 list.innerHTML=labels.map((n,k)=>group(k)===a?'<button aria-pressed="'+(k===i)+'" onclick="pick('+k+')">'+n+'</button>':'').join('');
 titleName.textContent=labels[i];role.textContent=roles[i];reference.href=(i<3?['MeridianRef','MarrowRef','RansomRef'][i]:['Lumen','Hollow','Rustfang'][f])+'.png';
}
''' +s[s.index('let g=c.getContext'):]
s=s.replace('uniform vec4 cam;', 'uniform vec4 cam;uniform vec2 pan;').replace(',-.005),1.);}',',-.005),1.);gl_Position.xy+=pan;}')
s=s[:s.index('function show(i)')]+'''function show(i){let changed=model!==i;model=i;menu(i);if(changed)camera(0,false);''' +s[s.index('g.useProgram(p);g.uniform1i(g.getUniformLocation(p,"station")'):]
s=s.replace('"station"),i)','"station"),faction(i))').replace("'station'),model)","'station'),faction(model))")
s=s[:s.index('let name=i===2')] + """let name=labels[i].replaceAll(' ','-');file.href=name+(detail?'':'-low')+'.glb';file.download=file.href.split('/').pop();info.textContent=(detail?'Full detail':'Low detail')+' · '+items.reduce((a,b)=>a+b.count/3,0).toLocaleString()+' triangles';draw()}
""" +s[s.index('const main=p'):]
s=s.replace('function draw(){g.useProgram(p);','function draw(){g.useProgram(p);g.uniform2f(g.getUniformLocation(p,"pan"),dx,dy);')
s=s[:s.index('c.onpointerdown')]+'''c.onpointerdown=e=>c.setPointerCapture(e.pointerId);
c.onpointermove=e=>{if(e.buttons){if(e.shiftKey){dx+=2*e.movementX/c.clientWidth;dy-=2*e.movementY/c.clientHeight}else{x+=e.movementX*.01;y+=e.movementY*.01}draw()}};
c.onwheel=e=>{e.preventDefault();z=Math.max(.003,Math.min(.09,z*Math.exp(-e.deltaY*.001)));draw()};
onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}};
onresize=draw;onhashchange=loadAsset;loadAsset()
</script>'''
p.write_text(s,encoding='utf8')
p=Path('atlas.py')
s=p.read_text().replace('<b>{role}</b><p>{body}',"""<b>{role}</b>{('<a href="Viewer.html#'+title.replace(' ','-')+'">Inspect 3D model</a>') if i<3 else ''}<p>{body}""")
p.write_text(s)
