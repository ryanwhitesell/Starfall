"""Build the portable design reviewer. Run after python build.py."""
from pathlib import Path
import json,re
base=Path(__file__).resolve().parents[1]
def read(p): return (base/p).read_text(encoding='utf8')
source=read('Starfall-Hangar.html')
gallery=read('concepts/Fleet.html')
images=dict(re.findall(r'\.(\w) i\{background-image:url\((data:image/png;base64,[^)]+)',gallery))
assert len(images)==7
def between(t,a,b):return t[t.index(a):t.index(b,t.index(a))]
data=json.loads(between(read('dist/index.html'),'const DATA = ',';\nconst BUILD')[13:])
js='const DATA='+json.dumps({'ships':data['ships'],'weapons':data['weapons']})+';\n'
js+=between(read('src/sim.js'),'const makeRng','// damage type')
js+=read('src/meshes.js').split('function rockMesh')[0]+';\n'
for f in ['fleet-models','sockets','blueprints','shipyard','fleet/kit','fleet/human','fleet/alien','fleet/stations','fleet/hull','fleet/store']: js+=read('src/'+f+'.js')+';\n'
js+="const sheets="+json.dumps(images)+";\n"
js+=between(source,'const LOOKS =','const ROSTER=')
gl=between(source,'const $ = (id)','// the list, with a picture')
gl=gl.replace('(MODELS[ship.id])(m);','ship.model(m);').replace('smoothNormals(data, ship.alien ? 0.6 : 0.95)','data').replace("if(!gl){","if(!gl){")
gl=gl.replace('glow=(i==2||i==4)', '''if(i==7)vc=vec3(.99,.97,.88);
if(i==8)vc=vec3(.46,.43,.33);
if(i==9)vc=vec3(.20,.56,1.);
if(i==10)vc=vec3(.81,.32,.12);
glow=(i==2||i==4||i==9)''')
gl=gl.replace('gl.drawArrays(gl.TRIANGLES, 0, count);','''if(wire){
    const item=built[ship.id];
    if(!item.edges){
      item.edges=gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,item.edges);
      const indices=new Uint32Array(count*2);
      for(let j=0;j<count;j+=3)indices.set([j,j+1,j+1,j+2,j+2,j],j*2);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,item.edges);
    gl.drawElements(gl.LINES,count*2,gl.UNSIGNED_INT,0);
  }else gl.drawArrays(gl.TRIANGLES,0,count);''')
gl=gl.replace('precision mediump float','precision highp float').replace('vec3 c=vc*(1.-panels*v*.14);','''
vec2 uv=vp.xz*vec2(10.,23.);
if(panels<.5)uv.x+=abs(uv.y)*.72;
uv.x+=floor(uv.y)*.45;
vec2 e=abs(fract(uv)-.5);
float mx=max(e.x,e.y);
float seam=smoothstep(.448,.498,mx);
float edge=smoothstep(.38,.447,mx)-seam;
float tone=fract(sin(dot(floor(uv),vec2(131.2,17.9)))*157.5);
vec3 c=vc*(.65+.3*tone-.18*v)*(1.-seam*.58)+edge*.08;
if(panels>.5){
  vec2 panel=fract(uv);
  float bolt=1.-smoothstep(.024,.05,length(abs(panel-.5)-vec2(.39,.33)));
  c=vc*(.68+.24*tone-.16*v)*(1.-seam*.4)+edge*.076+bolt*.14;
}
''').replace('(.24+.85*key)','(.12+1.12*key)').replace('3.3 * zoom','3.3 * zoom')
js+=gl+'\n'+read('tools/hangar.js')
html=read('tools/hangar.html').replace('/*JS*/','(()=>{\n'+js+'\n})();')
(base/'Starfall-Concept-Hangar.html').write_text(html,encoding='utf8')
print(len(html))

