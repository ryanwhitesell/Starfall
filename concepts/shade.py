from pathlib import Path
p=Path('Viewer.html')
s=Path('v1/Viewer.html').read_text().replace('out vec3 n;', 'out vec3 n;out vec3 world;').replace('n=rot(nor);','world=pos;n=rot(nor);')
s=s[:s.index('precision highp')]+'''precision highp float;
in vec3 n;in vec3 world;uniform vec4 tint;uniform int mat,station;out vec4 col;
float hash(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noise(vec3 p){
 vec3 u=fract(p),i=floor(p);u=u*u*(3.-2.*u);
 vec3 a=vec3(1,0,0),b=a.yxz,c=a.zyx;
 return mix(mix(mix(hash(i),hash(i+a),u.x),mix(hash(i+b),hash(i+a+b),u.x),u.y),
 mix(mix(hash(i+c),hash(i+c+a),u.x),mix(hash(i+c+b),hash(i+c+a+b),u.x),u.y),u.z);
}
void main(){
 vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
 vec3 L=normalize(vec3(-.82,.92,.36)),V=vec3(0,0,1);
 vec3 p=world;
 float grain=noise(p*5.),rough=noise(p*1.45),cloud=noise(p*.34);
 float tex=.36*grain+.34*rough+.3*cloud;
 vec3 paint=tint.rgb;
 float sheen=.27;
 if(mat==13){
   float h=tex+.15*noise(p*.085);
   vec2 grad=vec2(dFdx(h),dFdy(h));
   N=normalize(N+vec3(-grad*2.7,0));
   paint=mix(vec3(.08,.065,.07),vec3(.65,.57,.49),smoothstep(.29,.84,h));
   sheen=.08;
 }else if(station==1){
   paint*=.54+.84*tex;
   paint+=vec3(.07,.028,.017)*smoothstep(.59,.68,tex);
   sheen=.43;
 }else{
   vec3 cell=abs(fract(p*vec3(.31,.55,.28))-.5);
   float grid=smoothstep(.46,.493,max(cell.x,max(cell.y,cell.z)));
   paint*=.84+.25*tex+.1*hash(floor(p*vec3(.31,.55,.28)))-grid*.13;
   if(station==2)paint=mix(paint,vec3(.43,.21,.095),smoothstep(.52,.84,tex)*.72);
 }
 if(mat==4||mat==21||mat==3)sheen=.8;
 float diff=max(dot(N,L),0.);
 float spec=pow(max(dot(N,normalize(L+V)),0.),38.);
 float rim=pow(max(dot(N,normalize(vec3(.97,.36,-.6))),0.),2.);
 vec3 key=vec3(1.15,.98,.78);
 vec3 fill=vec3(.24,.31,.48)*(.65+.35*N.y);
 vec3 edge=station==1?vec3(1.,.25,.16):vec3(.48,.71,1.);
 vec3 color=paint*(fill+key*diff)+spec*key*sheen+edge*rim*(.19+sheen);
 if(station==1) color+=vec3(.25,.57,.015)*exp(-abs(length(p.xz)-16.)*.26)*(.25+tex)*max(0.,-dot(normalize(p.xz),N.xz));
 if(station==2)color+=vec3(.6,.23,.035)*exp(-.052*length(p-vec3(0,-2,6)));
 if(tint.w>0.)color=tint.rgb*(1.14+.37*tex);
 col=vec4(color,tint.w>0.?1.:.01);
}`);
''' +s[s.index('g.linkProgram'):]
s=s.replace('alpha:true','alpha:false').replace('model=i;','model=i;g.useProgram(p);g.uniform1i(g.getUniformLocation(p,"station"),i);').replace('return {b,count','return {b,j,count').replace('[5,6,10,12]','[5,6,10,12,31,34]').replace('z=.009}', 'z=i===0?.0102:i===1?.0096:.0101}').replace('?.22:.38','?.17:i===1?.13:.35')
s=s.replace('function draw(){','''const main=p;
p=g.createProgram();
sh(g.VERTEX_SHADER,`#version 300 es
out vec2 uv;
void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0.,1.);}`);
sh(g.FRAGMENT_SHADER,`#version 300 es
precision highp float;
in vec2 uv;uniform sampler2D pic;uniform int station;out vec4 col;
float rand(vec2 x){vec3 a=fract(x.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){
 vec4 a=texture(pic,uv);vec3 c=a.rgb;
 if(a.a<.001){
  vec2 w=gl_FragCoord.xy/5.;
  float star=rand(floor(w));
  vec3 haze=station==1?vec3(.17,.035,.053):vec3(.027,.069,.125);
  c=vec3(.012,.019,.037)+haze*exp(-3.*distance(uv,vec2(.36,.63)));
  if(star>.993)c+=vec3(.86,.91,1.)*pow(star,160.)*exp(-23.*dot(fract(w)-.5,fract(w)-.5));
 }
 for(int i=1;i<=5;i++){
   vec4 b=textureLod(pic,uv,float(i));
   c+=b.rgb*min(b.a*2.,1.)*.38;
 }
 col=vec4(c,1.);
}`);
g.linkProgram(p);
const post=p;p=main;
const fb=g.createFramebuffer(),depth=g.createRenderbuffer(),tex=g.createTexture();
g.bindTexture(g.TEXTURE_2D,tex);
g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
function draw(){g.useProgram(p);g.enable(g.DEPTH_TEST);
''').replace('c.width=c.clientWidth*2;c.height=c.clientHeight*2;', '''let w=Math.round(c.clientWidth*1.6),h=Math.round(c.clientHeight*1.6);
g.bindFramebuffer(g.FRAMEBUFFER,fb);
if(c.width!==w||c.height!==h){
 c.width=w;c.height=h;
 g.bindTexture(g.TEXTURE_2D,tex);g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);
 g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
 g.bindRenderbuffer(g.RENDERBUFFER,depth);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT24,w,h);
 g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,depth);
}
''').replace("g.uniform4fv(g.getUniformLocation(p,'tint')","g.uniform1i(g.getUniformLocation(p,'mat'),o.j);g.uniform4fv(g.getUniformLocation(p,'tint')").replace('0,o.count)}}','''0,o.count)}
g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindTexture(g.TEXTURE_2D,tex);g.generateMipmap(g.TEXTURE_2D);
g.disable(g.DEPTH_TEST);g.useProgram(post);g.uniform1i(g.getUniformLocation(post,'station'),model);g.drawArrays(g.TRIANGLES,0,3);
}''')
p.write_text(s)
p=Path('export.cjs')
p.write_text(p.read_text().replace('[5,6,10,12]','[5,6,10,12,31,34]').replace('i===3?.85:.36,roughnessFactor:.36','i===13?0:i===3?.85:.36,roughnessFactor:i===13?.91:.36'))
