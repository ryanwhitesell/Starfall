// WebGL2 renderer: shadowed key light, contact shading, bloom, procedural plating.
const VS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 m;
uniform mat4 VP;out vec3 vP,vN;flat out vec3 vM;out float vW;
void main(){vP=p;vN=n;vM=m;vW=m.z;gl_Position=VP*vec4(p,1.);}`;
const FS = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vP,vN;flat in vec3 vM;in float vW;
layout(location=0) out vec4 oLit;layout(location=1) out vec4 oNor;layout(location=2) out vec4 oEmi;
uniform vec3 eye,key,rimDir;uniform mat4 LP;uniform mat3 V;uniform sampler2DShadow shadow;uniform float texel,time,power;
uniform vec3 fin[6],inner;uniform vec4 stripes[8];uniform float slope[8];uniform int nStripe;
float h1(vec2 p){p=fract(p*vec2(.1031,.1030)+.07);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.31+p.y*3.1);}
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return noise(p)*.5+noise(p*2.1+7.)*.27+noise(p*4.3+3.)*.15+noise(p*9.1)*.08;}
// uneven plating by repeated splitting: distance to the seam, plate id, direction to the seam
vec4 plates(vec2 q,float S,float s){
 vec2 c=floor(q/S),lo=c*S,hi=lo+S;float h=h1(c+s*91.);
 for(int i=0;i<5;i++){vec2 z=hi-lo;h=fract(h*57.31+.137);if(i>1&&h<.27)break;float r=mix(.3,.7,fract(h*91.7));
  if(z.x>z.y){float m=lo.x+z.x*r;if(q.x<m){hi.x=m;h=fract(h*3.71+.11);}else{lo.x=m;h=fract(h*5.3+.47);}}
  else{float m=lo.y+z.y*r;if(q.y<m){hi.y=m;h=fract(h*4.13+.19);}else{lo.y=m;h=fract(h*6.7+.31);}}}
 vec2 a=q-lo,b=hi-q;float d=min(min(a.x,b.x),min(a.y,b.y));
 vec2 e=d==a.x?vec2(-1,0):d==b.x?vec2(1,0):d==a.y?vec2(0,-1):vec2(0,1);return vec4(d,h,e);}
vec2 cells(vec2 q){vec2 i=floor(q),f=fract(q);float a=8.,b=8.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),o=vec2(h1(i+g),h1(i+g+41.7));float d=length(g+o-f);if(d<a){b=a;a=d;}else b=min(b,d);}return vec2(b-a,a);}
float line(float d,float w){float f=fwidth(d)+1e-4;return (1.-smoothstep(w,w+f*1.4,d))*clamp(w*3./f,0.,1.);}
vec3 env(vec3 r){float u=r.y*.5+.5;vec3 c=mix(vec3(.012,.016,.028),vec3(.10,.13,.19),u*u);
 vec3 k=V*r;c+=vec3(1.5,1.4,1.25)*smoothstep(.72,.98,dot(k,normalize(vec3(-.55,.75,.35))));
 c+=vec3(.35,.6,1.)*.9*smoothstep(.75,1.,dot(k,normalize(vec3(.85,.1,-.5))));return c;}
float shade(vec3 P,vec3 N){vec4 q=LP*vec4(P+N*.22,1.);vec3 s=q.xyz*.5+.5;float a=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)a+=texture(shadow,vec3(s.xy+vec2(x,y)*texel*1.3,s.z-.0012));return a/9.;}
void main(){
 int m=int(vM.x+.5);float sd=vM.y;vec3 N=normalize(vN),E=normalize(eye-vP);if(dot(N,E)<0.&&m>=11)N=-N;
 vec3 A=abs(N);vec2 q=A.y>.6?vP.xz:A.z>A.x?vP.xy:vP.zy;vec3 ax=A.y>.6?vec3(1,0,0):A.z>A.x?vec3(1,0,0):vec3(0,0,1),ay=A.y>.6?vec3(0,0,1):vec3(0,1,0);
 vec3 c=vec3(.1),emi=vec3(0);float ro=.6,me=.3;
 float grime=fbm(vP*.35+sd*3.),fine=noise(vP*5.);bool lt=dot(inner,vec3(1))>0.;vec3 G=lt?inner:vec3(1.,.18,.015);
 if(m<=3||m==6||m==7||m==8||m==9||m==19){
  c=m==0?fin[0]:m==1?fin[1]:m==2?vec3(.030,.032,.037):m==3?vec3(.17,.175,.185):m==6?vec3(.40,.115,.022):m==7?vec3(.62,.62,.58):m==8?vec3(.50,.19,.085):m==9?vec3(.055,.058,.066):vec3(.5,.29,.03);
  me=m==3||m==8?.85:m==2?.55:.25;ro=m==3||m==8?.38:.58;
  c*=.72+.56*fract(sd*7.7);
  if(m!=2&&m!=8){vec4 a=plates(q,m==9?12.:8.5,floor(sd*40.)),b=plates(q+3.7,2.2,floor(sd*70.)+5.);
   c*=.80+.40*a.y;if(a.y>.72&&m<2)c=mix(c,m==0?fin[1]*.8:fin[0],.6);
   float l=line(a.x,.04),k=line(b.x,.02)*step(.62,a.y);
   vec3 e=ax*a.z+ay*a.w;N=normalize(N+e*(smoothstep(.17,.06,a.x)*.5));
   if(b.y>.86&&m<2){float g=fract(q.x*3.2);c*=mix(1.,.45,step(.5,g)*clamp(.25/fwidth(q.x*3.2),0.,1.));}
   c*=1.-.62*l;c*=1.-.38*k;ro+=.12*(a.y-.5);
   float edge=smoothstep(.22,.05,a.x)*(1.-l)*smoothstep(.45,.7,fine*.6+grime*.6);c=mix(c,vec3(.24,.24,.235),edge*.4);}
  else{c*=.7+.6*step(.5,fract(q.x*1.7+sd));}
  if(m==19){float g=step(.5,fract((q.x+q.y)*.55));c=mix(vec3(.03),c,g);}
  if(m<=1||m==6){for(int i=0;i<nStripe;i++){float az=abs(vP.z);if(az<stripes[i].y||az>stripes[i].z)continue;
    float u=vP.x-stripes[i].x-slope[i]*(az-.5*(stripes[i].y+stripes[i].z))-.4*slope[i]*vP.y,w=stripes[i].w;
    float s=smoothstep(w,w-.08,abs(u))+smoothstep(w,w-.08,abs(u-w*3.1));
    s*=smoothstep(.30,.42,fine*.35+grime*.75);c=mix(c,fin[2],clamp(s,0.,1.)*.93);}}
  // streaked grime, chipped rims
  float run=noise(vec3(vP.x*3.,vP.y*.5,vP.z*3.));c*=mix(1.,.55+.5*run,smoothstep(.42,.75,grime)*.75);
  float wear=vW*smoothstep(.30,.62,fine*.55+noise(vP*1.3)*.6);c=mix(c,vec3(.27,.27,.265),wear*.55);me=mix(me,.8,wear*.6);ro=mix(ro,.36,wear*.6);
 }else if(m==11||m==21){ // ceramic shell
  float f=pow(1.-max(dot(N,E),0.),2.),z=fbm(vP*.16+sd*5.);vec2 v=cells(q*.16+fbm(vP*.22)*1.5),w=cells(q*.6+9.);
  vec3 a=fin[3],b=fin[4];c=mix(a*.62,b*.72,smoothstep(.25,.75,z));c=mix(c,vec3(.06,.10,.24),smoothstep(.35,.85,fbm(vP*.12+20.)+.35*f)*.8);c=mix(vec3(dot(c,vec3(.33))),c,.72);
  c=mix(c,b*vec3(1.5,.6,1.3)+.03,f*.55);c*=.7+.35*fine+.2*fract(sd*9.);c*=1.-.75*smoothstep(.12,.0,vW)*step(.0001,vW);c=mix(c,vec3(.44,.30,.38),smoothstep(.9,1.,vW)*.75);
  float l=line(v.x,.022),k=line(w.x,.02);c=mix(c,vec3(.34,.20,.30),l*.4);c*=1.-.16*k;
  emi+=vec3(.5,.1,.7)*l*.012;c*=.62;me=.6;ro=.30+.18*fine;if(m==21){c=vec3(.018,.013,.028)+b*.05*z;ro=.42;}
 }else if(m==12){c=vec3(.50,.36,.40);me=.85;ro=.30;c*=.7+.5*fine;}
 else if(m==14){ // engraved silver
  float br=noise(vec3(vP.x*.9,vP.y*7.,vP.z*7.));vec4 w=plates(q*vec2(1.,1.6)+fbm(vP*.3)*2.,7.,2.);
  c=fin[5]*(.55+.35*br+.35*grime)*(.8+.35*fract(sd*5.));c*=1.-.45*line(w.x,.03);c*=1.-.85*smoothstep(.13,.0,vW)*step(.0001,vW);c=mix(c,vec3(.55,.50,.44),smoothstep(.88,1.,vW)*.8);
  c=mix(c,c*vec3(.50,.40,.31),smoothstep(.44,.68,grime)*.8);c*=.30+.34*smoothstep(-.6,1.,N.y);N=normalize(N+(vec3(noise(vP*3.),noise(vP*3.+9.),noise(vP*3.+19.))-.5)*.3);me=.85;ro=.40+.22*fine;}
 else if(m==15){c=vec3(.40,.27,.155)*(.6+.8*noise(vP*2.));me=.9;ro=.36;}
 else if(m==13){float f=max(dot(N,E),0.);vec4 w=plates(vP.xz+vP.y*.6,3.2,1.);N=normalize(N+(vec3(w.y,fract(w.y*7.),fract(w.y*13.))-.5)*.35);c=vec3(.022,.002,.024);emi=vec3(.46,.015,.36)*(.05+.60*pow(f,3.))*(.10+1.35*w.y*w.y)*(1.-.75*line(w.x,.05));me=.25;ro=.07;}
 else if(m==22){ // rough chitin
  float f=pow(1.-max(dot(N,E),0.),3.),r=noise(vec3(vP.x*1.2,vP.y*4.,vP.z*4.)),z=fbm(vP*.4+sd*7.);
  N=normalize(N+(vec3(noise(vP*2.6),noise(vP*2.6+9.),noise(vP*2.6+19.))-.5)*.75);c=mix(vec3(.022,.016,.026),fin[3]*.75,smoothstep(.35,.8,z))*(.55+.8*r)*(.7+.6*fract(sd*9.));
  c+=fin[4]*f*.35;c=mix(c,vec3(.36,.27,.27),smoothstep(.35,1.,vW)*(.25+.5*fine));c*=1.-.7*smoothstep(.12,.0,vW)*step(.0001,vW);me=.35;ro=.34+.25*fine;}
 else if(m==23){ // molten core under a cooling crust
  float z=fbm(vP*.32+vec3(time*.05,0,-time*.04)),v=1.-abs(2.*fbm(vP*.55+vec3(0,time*.06,3.))-1.),h=smoothstep(.30,.72,z)*.55+pow(v,5.)*.75;
  c=vec3(.03,.012,.008);emi=mix(G*G*.3,mix(G*1.5,mix(G,vec3(1.,.95,.75),.30)*2.0,smoothstep(.6,1.1,h)),smoothstep(.12,.7,h))*(.9+.16*sin(time*1.7));ro=.5;}
 else if(m==25){ // living skin lit by its veins
  float z=fbm(vP*.3+sd*5.);vec2 wp=q*.17+fbm(vP*.2)*1.8;float v=1.-smoothstep(.0,.16,cells(wp).x),w=1.-smoothstep(.0,.13,cells(wp*2.7+5.).x);
  float fl=.55+.45*sin(time*1.6-length(vP.xz)*.16+z*5.),rt=.22+.95*exp(-length(vP.xz-vec2(-4.,0.))*.052);
  c=mix(vec3(.030,.012,.040),fin[3]*.38+fin[4]*.02,smoothstep(.3,.75,z))*(.6+.6*fine);c=mix(c,c*.3,v);
  emi=G*(v*(.35+.65*fl)*1.25+w*.22+.05+.10*z)*rt;me=.1;ro=.55;}
 else if(m==26){ // the light inside
  float z=fbm(vec3(vP.x*.22-time*.7,vP.y*.7,vP.z*.7)+sd*9.);c=G*.08;emi=mix(G*.55,mix(G,vec3(1.,.78,.42),.22)*1.9,smoothstep(.34,.72,z))*(.88+.12*sin(time*1.3));ro=.3;}
 else if(m==20){float f=max(dot(N,E),0.),z=fbm(vP*.35+vec3(time*.08,0,0));c=vec3(.5,.4,.6);emi=mix(vec3(.20,.45,1.),vec3(1.,.35,.75),z)*(.10+.75*pow(1.-f,2.)+.55*smoothstep(.48,.66,z))*.62;c*=.35;ro=.12;}
 else{vec3 g=m==4?vec3(1.,.52,.13):m==5?vec3(.22,.60,1.):m==10?vec3(.10,.92,.95):m==16?vec3(.08,.85,.42):m==17?vec3(1.,.36,.08):vec3(.62,.22,1.);
  if(m==17&&lt)g=mix(G,vec3(1.,.8,.6),.1);float s=m==4?1.5*(.45+.85*fract(sd*13.)):m==17?(lt?.9:.42):2.6*power;if(m==16)s=1.5;if(m==10)s=1.9;emi=g*s;if(m==5||m==10)emi+=s*.18;c=g*.1;}
 if(lt&&(m==14||m==15||m==22||m==12)){vec3 ax2=vec3(clamp(vP.x,-34.,26.),.4,0.)-vP;float fr=length(ax2),tw=dot(N,ax2/max(fr,.01));bool bn=m==14||m==15;
  emi+=G*(bn?clamp(.14+.86*tw,0.,1.):max(tw,0.))*exp(-fr*(bn?.085:.10))*(bn?.75:.55)*(.35+.65*fine)*(.85+.15*sin(time*1.3-vP.x*.12));}
 float nl=max(dot(N,key),0.),sh=nl>0.?shade(vP,normalize(vN)):0.;
 vec3 F0=mix(vec3(.045),c,me),dif=c*(1.-me),H=normalize(key+E);float a=max(ro*ro,.02),nh=max(dot(N,H),0.),nv=max(dot(N,E),.03),d=nh*nh*(a*a-1.)+1.;
 vec3 Fr=F0+(1.-F0)*pow(1.-max(dot(H,E),0.),5.);vec3 spec=Fr*min(a*a/(3.1416*d*d)/(4.*mix(nl*nv,1.,.25)+.05),9.);
 vec3 lit=(dif+spec)*nl*sh*vec3(1.,.95,.88)*4.3;
 float rl=max(dot(N,rimDir),0.);lit+=(dif+F0*.8)*rl*vec3(.30,.55,1.)*1.9;
 lit+=dif*mix(vec3(.10,.13,.22),vec3(.36,.43,.58),N.y*.5+.5)*.9;
 vec3 R=reflect(-E,N);vec3 Fe=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
 lit+=Fe*mix(env(R),vec3(.16,.18,.23),ro*.8)*1.25;
 oLit=vec4(lit,1.);oNor=vec4(V*N,dot(vP-eye,-vec3(V[0].z,V[1].z,V[2].z)));oEmi=vec4(emi,1.);}`;
const SHADOW_FS = `#version 300 es
precision mediump float;void main(){}`;
const QUAD = `#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const AO_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D nor;uniform vec2 tanF;uniform float rad;
vec3 pos(vec2 u){float d=texture(nor,u).w;return vec3((u*2.-1.)*tanF*d,-d);}
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){vec4 g=texture(nor,uv);if(g.w<=0.){o=vec4(1);return;}vec3 P=pos(uv),N=normalize(g.xyz);float a=0.,r0=h(gl_FragCoord.xy)*6.2832;
 for(int i=0;i<20;i++){float t=(float(i)+.5)/20.,an=float(i)*2.39996+r0,z=1.-t*.92,s=sqrt(1.-z*z);vec3 d=vec3(cos(an)*s,sin(an)*s,z);
  vec3 T=normalize(cross(N,abs(N.y)<.9?vec3(0,1,0):vec3(1,0,0))),B=cross(N,T);d=T*d.x+B*d.y+N*d.z;float R=rad*mix(.12,1.,fract(float(i)*.618));R*=i%3==0?2.6:1.;
  vec3 S=P+N*.06+d*R;vec2 u=S.xy/(-S.z*tanF)*.5+.5;float q=texture(nor,u).w;if(q>0.){float df=-S.z-q;a+=step(.04,df)*smoothstep(1.,0.,(df-R)/(R*2.));}}
 o=vec4(1.-a/20.);}`;
const BLUR_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D src,nor;void main(){vec2 t=1./vec2(textureSize(src,0));float d=texture(nor,uv).w,a=0.,w=0.;
 for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 u=uv+(vec2(x,y)+.5)*t;float k=exp(-abs(texture(nor,u).w-d)*1.2);a+=texture(src,u).r*k;w+=k;}o=vec4(a/max(w,.001));}`;
const PLUME_VS = `#version 300 es
uniform mat4 VP;uniform vec3 o,d,eye;uniform float r,len;out vec2 q;
void main(){vec2 c=vec2(gl_VertexID%2,gl_VertexID/2);vec3 s=normalize(cross(d,eye-o));float x=mix(-.06,1.,c.x);q=vec2(x,c.y*2.-1.);gl_Position=VP*vec4(o+d*len*x+s*q.y*r*1.9,1.);}`;
const PLUME_FS = `#version 300 es
precision highp float;in vec2 q;layout(location=2) out vec4 e;layout(location=0) out vec4 a;layout(location=1) out vec4 b;uniform vec3 col;uniform float time,k;
void main(){float x=max(q.x,0.),w=mix(.62,.10,pow(x,.65)),y=abs(q.y)/w;float core=exp(-y*y*5.)*pow(1.-x,1.6),halo=exp(-y*y*1.3)*pow(1.-x,2.6);
 float fl=.9+.1*sin(time*31.+x*22.),di=1.+.45*cos(x*26.)*exp(-x*3.);float in0=smoothstep(-.06,.02,q.x);
 e=vec4((col*halo*.75+mix(col,vec3(1.),.75)*core*1.7*di)*fl*in0*k,1.);a=vec4(0);b=vec4(0);}`;
const DOWN_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D src;void main(){vec2 t=1./vec2(textureSize(src,0));vec3 c=texture(src,uv).rgb*.36;for(int i=0;i<4;i++){vec2 d=vec2(i%2,i/2)*2.-1.;c+=texture(src,uv+d*t).rgb*.16;}o=vec4(min(c,8.),1.);}`;
const UP_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D src;void main(){vec2 t=1./vec2(textureSize(src,0));vec3 c=texture(src,uv).rgb*.25;for(int i=0;i<4;i++){vec2 d=vec2(i%2,i/2)*2.-1.;c+=texture(src,uv+d*t).rgb*.0625;c+=texture(src,uv+(i<2?vec2(d.x,0):vec2(0,d.x))*t).rgb*.125;}o=vec4(c,1.);}`;
const MIX_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D lit,emi,ao,bloom,nor;uniform float asp,seed;uniform vec3 back;
float h(vec2 p){p=fract(p*vec2(123.34,456.21)+seed);p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 p=(uv-.5)*vec2(asp,1.);vec3 c;float d=texture(nor,uv).w;
 if(d<=0.){float f=ns(p*2.2)*.55+ns(p*4.7)*.3+ns(p*9.)*.15;c=back*(.10+.62*smoothstep(.38,.9,f))*smoothstep(1.25,.1,length(p))+vec3(.0015,.0022,.004);
  for(int i=0;i<2;i++){vec2 g=p*(i==0?46.:95.),k=floor(g),e=fract(g)-.5-.35*(vec2(h(k+3.),h(k+7.))-.5)*2.;float s=h(k);c+=vec3(.7,.8,1.)*smoothstep(.09,.0,length(e))*step(.94,s)*fract(s*83.)*(i==0?.7:.3);}}
 else c=texture(lit,uv).rgb*pow(texture(ao,uv).r,1.7);
 c+=texture(emi,uv).rgb+texture(bloom,uv).rgb*.16;c=aces(c*1.12);c=pow(c,vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.22);
 c*=1.-.28*smoothstep(.45,1.1,length(p));o=vec4(c+(h(uv*913.)-.5)*.012,1.);}`;
const COPY_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D src;void main(){o=texture(src,uv);}`;

function renderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  gl.getExtension('OES_texture_float_linear');
  const make = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const P = { main: make(VS, FS), shadow: make(VS, SHADOW_FS), ao: make(QUAD, AO_FS), blur: make(QUAD, BLUR_FS), plume: make(PLUME_VS, PLUME_FS), down: make(QUAD, DOWN_FS), up: make(QUAD, UP_FS), mix: make(QUAD, MIX_FS), copy: make(QUAD, COPY_FS) };
  const blank = gl.createVertexArray();
  const tex = (w, h, f, lin = true) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, lin ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const target = (list, depth) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); list.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); gl.drawBuffers(list.length ? list.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); return f; };
  const SH = 3072, shTex = tex(SH, SH, gl.DEPTH_COMPONENT24);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const shFbo = target([], shTex);
  let W = 0, H = 0, B = null;
  const size = (w, h) => {
    if (w === W && h === H) return; W = w; H = h;
    if (B) { for (const t of B.all) gl.deleteTexture(t); for (const f of B.fbos) gl.deleteFramebuffer(f); }
    const c = (k = 1, f = gl.RGBA16F, l) => tex(Math.max(2, W >> k), Math.max(2, H >> k), f, l);
    const lit = c(0), nor = c(0, gl.RGBA16F, false), emi = c(0), dep = c(0, gl.DEPTH_COMPONENT24, false), ao = c(0, gl.R8), ao2 = c(0, gl.R8), ldr = c(0, gl.RGBA8), mips = [1, 2, 3, 4, 5, 6].map((k) => c(k));
    B = { lit, nor, emi, dep, ao, ao2, ldr, mips, g: target([lit, nor, emi], dep), fAo: target([ao]), fAo2: target([ao2]), fLdr: target([ldr]), fM: mips.map((t) => target([t])) };
    B.all = [lit, nor, emi, dep, ao, ao2, ldr, ...mips]; B.fbos = [B.g, B.fAo, B.fAo2, B.fLdr, ...B.fM];
  };
  const use = (p, texs = {}) => { gl.useProgram(p.p); Object.entries(texs).forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[n], i); }); return p.u; };
  const pass = (f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const mul = (a, b) => { const r = new Float32Array(16); for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) r[c * 4 + i] += a[k * 4 + i] * b[c * 4 + k]; return r; };
  const upload = (built) => {
    const { data } = built, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < data.length; i += STRIDE) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], data[i + k]); hi[k] = Math.max(hi[k], data[i + k]); }
    const mid = lo.map((v, k) => (v + hi[k]) / 2); let rad = 0;
    for (let i = 0; i < data.length; i += STRIDE) rad = Math.max(rad, Math.hypot(data[i] - mid[0], data[i + 1] - mid[1], data[i + 2] - mid[2]));
    const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12); }
    return { vao, buf, count: data.length / STRIDE, mid, rad, lo, hi, plumes: built.plumes, stripes: built.stripes, glow: built.glow };
  };
  const free = (m) => { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.buf); };
  const PC = { 5: [0.12, 0.42, 1], 10: [0.05, 0.75, 0.85], 16: [0.05, 0.8, 0.35], 17: [1, 0.34, 0.06], 18: [0.6, 0.2, 1], 7: [0.75, 0.85, 1], 6: [1, 0.62, 0.12] };
  // o: yaw, pitch, zoom, w, h (canvas size), ss (supersampling), fin (18 numbers), back, power, pan
  const draw = (m, o) => {
    if (canvas.width !== o.w || canvas.height !== o.h) { canvas.width = o.w; canvas.height = o.h; }
    size(Math.round(o.w * o.ss), Math.round(o.h * o.ss));
    const cp = Math.cos(o.pitch), back = [Math.sin(o.yaw) * cp, Math.sin(o.pitch), Math.cos(o.yaw) * cp], right = [Math.cos(o.yaw), 0, -Math.sin(o.yaw)], up = cross(back, right);
    const asp = o.w / o.h, tf = Math.tan(0.24), fit = o.fit || m.rad, D = fit / tf / o.zoom / Math.min(1, asp), at = add(add(m.mid, right, (o.pan || [0, 0])[0]), up, (o.pan || [0, 0])[1]), eye = add(at, back, D);
    const V = new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot3(right, eye), -dot3(up, eye), -dot3(back, eye), 1]);
    const near = Math.max(0.5, D - m.rad * 2.2), far = D + m.rad * 6, Pj = new Float32Array(16); Pj[0] = 1 / tf / asp; Pj[5] = 1 / tf; Pj[10] = (far + near) / (near - far); Pj[11] = -1; Pj[14] = 2 * far * near / (near - far);
    const VP = mul(Pj, V), world = (v) => unit(add(add([right[0] * v[0], right[1] * v[0], right[2] * v[0]], up, v[1]), back, v[2]));
    const key = world([-0.55, 0.78, 0.38]), rim = world([0.8, 0.12, -0.6]);
    // shadow
    const kx = unit(cross([0.13, 1, 0.07], key)), ky = cross(key, kx), s = 1 / (m.rad * 1.03), L = new Float32Array([kx[0] * s, ky[0] * s, -key[0] * s, 0, kx[1] * s, ky[1] * s, -key[1] * s, 0, kx[2] * s, ky[2] * s, -key[2] * s, 0, -dot3(kx, m.mid) * s, -dot3(ky, m.mid) * s, dot3(key, m.mid) * s, 1]);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.bindVertexArray(m.vao);
    let u = use(P.shadow); gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); gl.uniformMatrix4fv(u.VP, false, L); gl.drawArrays(gl.TRIANGLES, 0, m.count); gl.disable(gl.POLYGON_OFFSET_FILL);
    // surfaces
    u = use(P.main, { shadow: shTex }); gl.bindFramebuffer(gl.FRAMEBUFFER, B.g); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(u.VP, false, VP); gl.uniformMatrix4fv(u.LP, false, L); gl.uniformMatrix3fv(u.V, false, new Float32Array([right[0], up[0], back[0], right[1], up[1], back[1], right[2], up[2], back[2]]));
    gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.key, key); gl.uniform3fv(u.rimDir, rim); gl.uniform1f(u.texel, 1 / SH); gl.uniform1f(u.time, o.time || 0); gl.uniform1f(u.power, o.power); gl.uniform3fv(u.fin, o.fin); gl.uniform3fv(u.inner, m.glow || [0, 0, 0]);
    const st = m.stripes.slice(0, 8); gl.uniform1i(u.nStripe, st.length); if (st.length) { gl.uniform4fv(u.stripes, st.flatMap(([x, a, b, , w]) => [x, a, b, w])); gl.uniform1fv(u.slope, st.map((q) => q[3])); }
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
    if (o.power > 0 && m.plumes.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(blank); u = use(P.plume); gl.uniformMatrix4fv(u.VP, false, VP); gl.uniform3fv(u.eye, eye); gl.uniform1f(u.time, o.time || 0);
      for (const p of m.plumes) { gl.uniform3fv(u.o, p.p); gl.uniform3fv(u.d, p.d); gl.uniform1f(u.r, p.r); gl.uniform1f(u.len, p.len * (0.35 + 0.65 * o.power)); gl.uniform1f(u.k, o.power * 0.9); gl.uniform3fv(u.col, (m.glow && [16, 17].includes(p.mat) && m.glow) || PC[p.mat] || PC[5]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(blank);
    u = use(P.ao, { nor: B.nor }); gl.uniform2f(u.tanF, tf * asp, tf); gl.uniform1f(u.rad, 1.5); pass(B.fAo, W, H);
    use(P.blur, { src: B.ao, nor: B.nor }); pass(B.fAo2, W, H);
    B.mips.forEach((_, i) => { use(P.down, { src: i ? B.mips[i - 1] : B.emi }); pass(B.fM[i], Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.mips.length - 1; i > 0; i--) { use(P.up, { src: B.mips[i] }); pass(B.fM[i - 1], Math.max(2, W >> i), Math.max(2, H >> i)); }
    gl.disable(gl.BLEND);
    u = use(P.mix, { lit: B.lit, emi: B.emi, ao: B.ao2, bloom: B.mips[0], nor: B.nor }); gl.uniform1f(u.asp, asp); gl.uniform1f(u.seed, 0.37); gl.uniform3fv(u.back, o.back); pass(B.fLdr, W, H);
    use(P.copy, { src: B.ldr }); pass(null, o.w, o.h);
  };
  return { upload, free, draw, gl };
}
