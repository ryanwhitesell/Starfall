from pathlib import Path
old=Path('../Starfall-Atlas/Viewer.html').read_text(encoding='utf8')
s=old[:old.index('<main>')].replace('Fleet viewer','Origin').replace('#84e3ff','#e8ca92')
s+='''<style>nav b{letter-spacing:.24em}aside{display:flex;align-items:center;gap:16px;flex-wrap:wrap}aside p{margin:4px 0;color:#c9d0db;max-width:75ch;font-size:15px}header{pointer-events:none}#tips{margin-left:auto}button{font-size:14px}nav,section,footer{background:#0e141c}h1{font-weight:500}</style>
<main><nav><b>STARFALL / ORIGIN</b><div id="tabs"></div><a href="Lineup.html">Compare fleets</a></nav>
<section id="list"></section>
<article><canvas id="c"></canvas><header><small id="role"></small><h1 id="titleName"></h1></header></article>
<footer><span id="info"></span><button onclick="camera(0)">Reset</button><button onclick="camera(1)">Top</button><button onclick="camera(2)">Side</button><button onclick="camera(3)">Stern</button><button id="mask" onclick="sil=!sil;this.setAttribute('aria-pressed',sil);draw()">Silhouette</button><button id="lod" onclick="detail=!detail;show(model)">Toggle detail</button><a id="file">Download GLB</a></footer>
<aside><p id="lore"></p><div id="tips">Drag to orbit · Shift-drag to pan · Scroll to zoom · ← → to browse</div></aside></main>
<script src="origin.js"></script><script>
let dx=0,dy=0,sil=false;
const faction=i=>Math.floor(i/7),slug=i=>labels[i].replaceAll(' ','-');
function pick(i){location.hash=slug(i)}
function step(d){pick((model+d+42)%42)}
function loadAsset(){show(Math.max(0,labels.findIndex((_,i)=>slug(i)===location.hash.slice(1))))}
function camera(mode,paint=true){
 dx=dy=0;x=mode===3?-Math.PI/2:mode?0:-.42;
 y=mode===1?Math.PI/2:mode===2?0:mode===3?.14:.75;
 z=.0117;if(paint)draw()
}
function menu(i){
 let a=faction(i);
 document.body.style.setProperty('--accent','#'+palette[6*a+5]);
 tabs.innerHTML=cultures.map(([n],k)=>'<button aria-pressed="'+(a===k)+'" onclick="pick('+(k*7+i%7)+')">'+n+'</button>').join('');
 list.innerHTML=labels.map((n,k)=>faction(k)===a?'<button aria-pressed="'+(k===i)+'" onclick="pick('+k+')">'+n+'</button>':'').join('');
 role.textContent=cultures[a][0]+' / '+['Interceptor','Bomber','Corvette','Frigate','Capital','Specialist','Station'][i%7];
 lore.textContent=cultures[a][1];titleName.textContent=labels[i];
}
'''
s+=old[old.index('let g=c.getContext'):old.index(' float sheen=')]
s+=''' if(silhouette){col=vec4(vec3(.88),.02);return;}
 float d=max(dot(N,L),0.);
 float edge=pow(max(0.,dot(N,normalize(vec3(.8,.32,-.5)))),2.);
 float spot=pow(max(0.,dot(N,normalize(L+V))),26.);
 vec3 tintLight=station==5?vec3(.86,.17,.14):station==2?vec3(.69,.88,.26):vec3(.4,.65,1.);
 paint*=.63+.7*tex;
 vec3 color=paint*(vec3(.22,.28,.38)+vec3(1.04,.94,.85)*d)+spot*.26+tintLight*edge*.37;
 if(tint.w>.1)color=tint.rgb*(1.12+.27*tex);
 col=vec4(color,tint.w>0.?1.:.015);
}`);
'''+old[old.index('g.linkProgram(p);'):]
s=s.replace('uniform int mat,station;', 'uniform int mat,station;uniform bool silhouette;').replace('g.enable(g.DEPTH_TEST);\nlet w=',"g.enable(g.DEPTH_TEST);g.uniform1i(g.getUniformLocation(p,'silhouette'),sil?1:0);\nlet w=")
a=s.index('[5,6,10,12');b=s.index('?.75',a);s=s[:a]+'j%6>=4'+s[b:]
s=s.replace('?.75:0','? .75:0')
Path('Viewer.html').write_text(s,encoding='utf8')
e=Path('../Starfall-Atlas/export.cjs').read_text()
e="""const fs=require('fs'),{geometry,palette,labels}=require('./origin');
for(let m=0;m<labels.length;m++)for(let d of [true,false]){
let name=labels[m].replaceAll(' ','-')+(d?'':'-low'),chunks=[],offset=0,primitives=[],accessors=[],bufferViews=[];
let materials=palette.map((v,i)=>{let c=v.match(/../g).map(x=>(parseInt(x,16)/255)**2.2);return {pbrMetallicRoughness:{baseColorFactor:[...c,1],metallicFactor:Math.floor(m/7)===2?.08:.51,roughnessFactor:.38},emissiveFactor:c.map(n=>n*(i%6>=4?.93:.035)),doubleSided:true}});
"""+e[e.index('geometry(m,d).forEach'):]
Path('export.cjs').write_text(e)
