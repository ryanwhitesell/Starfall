const cultures=[
 ['The Lockout','Shipbreakers who welded a blockade fleet out of prison docks. Sliding blast doors swallow targets whole.','Clamp|Kiln|Headwall|Deadbolt|Black Site|Impound|The Pit','b74a20 49382f 1c2026 d39c45 ff7622 ffdf9a'],
 ['Vellum','Exiles riding radiation pressure. Each razor-thin fold can turn edge-on to vanish or open to reflect a beam.','Kite|Quill|Split Fan|Heron|Whiteout|Shroud|The Unfolding','aea89d 54505b 292632 a4342b ff4838 ffcf97'],
 ['The Blight','One colony in thousands of pressurized bladders. Wounded cells rupture into clouds of dormant offspring.','Bud|Puffball|Yoke|Sourvine|Bloat|Nurse|Mother Rot','56622c 46364a 261b2a a69156 b5e544 ff836e'],
 ['The Omission','Holes in space held open by orbiting fragments. Their weapons erase the matter caught between the tips.','Notch|Pale Moon|Opposition|Transit|Occultation|Afterimage|The Missing Hour','343143 1c1c2c 100e1c 797194 a467ff e3baff'],
 ['Far Relay','Deep-space prospectors living on the cold side of their own radiators. They fire from beyond visual range, then coast in silence.','Spark|Freight|Switchyard|Long Count|Winter Array|Repeater|Terminus','788797 393d46 172030 274578 5fd7fc fff4ce'],
 ['The Molt','A hunting caste that wears the shells of its kills. Hooked limbs anchor the body while a barbed tail strikes from above.','Tick|Stinger|Widow|Mantis|Centipede|Shears|The Husk','7c2434 3c222d 211a23 b49778 ff254d ffb15d']
];
const labels=cultures.flatMap(c=>c[2].split('|')),palette=cultures.flatMap(c=>c[3].split(' '));
function geometry(id,D=true){
 const f=Math.floor(id/7),k=id%7,home=k===6,G=palette.map(()=>[]),T=Math.PI*2,S=Math.sin,C=Math.cos,sign=[-1,1];
 const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)),add=(a,b)=>a.map((x,i)=>x+b[i]),mul=(a,t)=>a.map(x=>x*t),sub=(a,b)=>add(a,mul(b,-1)),mix=(a,b,t)=>add(a,mul(sub(b,a),t)),cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a],unit=a=>mul(a,1/(Math.hypot(...a)||1)),P=(r,a,h=0)=>[r*C(a),h,r*S(a)];
 let seed=1234+id;const rand=()=> (seed=seed*16807%2147483647)/2147483647;
 function tri(m,a,b,c){let n=unit(cross(sub(b,a),sub(c,a)));if(Math.hypot(...n)<.99)return;for(let p of [a,b,c])G[f*6+m].push(...p,...n)}
 function quad(m,a,b,c,d){tri(m,a,b,c);tri(m,a,c,d)}
 function skin(m,rows,cap=true){
  let n=rows[0].length;
  for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++){let a=rows[j-1],b=rows[j],l=(i+1)%n;quad(m,a[i],a[l],b[l],b[i])}
  if(cap)for(let a of [rows[0].slice().reverse(),rows.at(-1)])for(let i=2;i<n;i++)tri(m,a[0],a[i-1],a[i])
 }
 function pipe(m,pts,n=8){
  let u; n=D?n:Math.min(5,n);
  skin(m,pts.map(([p,r],i)=>{
   let t=unit(sub(pts[Math.min(i+1,pts.length-1)][0],pts[Math.max(0,i-1)][0]));
   if(!u)u=Math.abs(t[1])>.95?[1,0,0]:[0,1,0];
   let v=unit(cross(t,u));u=cross(v,t);
   return seq(n,j=>add(p,add(mul(u,r*C(T*j/n)),mul(v,r*S(T*j/n)))))
  }))
 }
 const rod=(m,a,b,r=.3,h=r,n=6)=>pipe(m,[[a,r],[b,h]],n);
 function curve(m,fn,r,N=20,n=6){let l=D?N:Math.ceil(N*.38);pipe(m,seq(l+1,i=>[fn(i/l),typeof r==='function'?r(i/l):r]),n)}
 function ball(m,p,x,y=x,z=x,n=18){
  n=D?n:8;
  skin(m,seq(n/2+1,j=>seq(n,i=>{let a=T*i/n,b=(j/n-.25)*T;return add(p,[x*C(a)*C(b),y*S(b),-z*S(a)*C(b)])})))
 }
 function box(m,x,y,z,w,h,d,b=.14){
  let R=Math.min(w,h,d)*b;
  skin(m,[[0,-1],[R,-1],[R,1],[0,1]].map(([r,s])=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,c])=>[x+a*(w/2-R+r),y+s*(h/2-r),z+c*(d/2-R+r)])))
 }
 if(f===0){
  function slab(x,y,z,w,h,d,m){
   box(2,x,y,z,w,h,d);
   let N=Math.max(2,Math.round(w/9)),M=Math.max(1,Math.round(d/11));
   for(let i=0;i<N;i++)for(let j=0;j<M;j++){
    let X=x+w*((i+.5)/N-.5),Z=z+d*((j+.5)/M-.5),Y=y+h*.5;
    box(rand()<.18?1:m,X,Y,Z,w/N-.48,2.5,d/M-.45);
    if(D){
     for(let s of sign)for(let t of sign)box(2,X+s*w/N*.38,Y+1.28,Z+t*d/M*.35,.47,.18,.47);
     if((i+j)%4===0)for(let t=-2;t<=2;t++)box(2,X+t,Y+1.34,Z,.62,.29,d/M*.6)
    }
   }
   for(let s of sign){
    for(let i=0;i<N;i++){
     let X=x+w*((i+.5)/N-.5),Z=z+s*d*.49;
     box(i%3?1:0,X,y,Z,w/N-.6,h*.83,2);
     for(let j=0;j<(D?5:1);j++)box(i%3?5:4,X+(j-2)*w/N*.15,y+.11*h,Z+s*1.05,w/N*.09,.52,.24)
    }
    box(1,x+s*w*.48,y,z,3,h*.8,d*.85);
    for(let q=0;q<7;q++)box(s<0?4:2,x+s*(w*.48+1.6),y,z+(q-3)*d*.1,.4,h*.52,d*.064)
   }
  }
  // Rectangular footprints are dock modules, ordered from keel to gantry.
  const plans=[
   [[-21,0,0,41,16,50],[10,0,-20,58,11,11],[19,0,20,76,11,11]],
   [[-12,0,0,66,25,43],[26,-4,0,40,34,52],[-24,15,9,28,9,16]],
   [[-22,0,0,62,16,24],[15,0,0,23,26,112],[32,0,-44,26,16,24],[32,0,44,26,16,24]],
   [[-20,0,-15,73,24,29],[5,0,10,106,11,14],[-27,0,29,28,22,26],[51,0,15,24,21,22]],
   [[0,0,0,108,28,41],[-20,0,-33,71,35,28],[20,0,32,77,20,25],[-15,20,1,42,17,29],[43,0,-23,30,16,16]],
   [[-31,0,0,24,26,76],[9,0,29,82,8,19],[34,0,10,25,11,30],[-14,10,-25,38,23,25]],
   [[-48,0,0,28,47,108],[48,0,0,28,47,108],[0,0,-43,88,27,23],[0,-12,44,86,20,22],[-28,33,-36,68,20,31],[39,-29,24,35,24,58]]
  ];
  if(k===3)box(1,-27,0,2,22,14,17);
  if(k===1)for(let i=0;i<3;i++){
   box(2,44,2,(i-1)*15,21,14,11);
   for(let j=0;j<4;j++)box(3,54,3+j*2,(i-1)*15,2,1,10)
  }
  plans[k].forEach((a,i)=>slab(...a,i%3?1:0));
  for(let s of sign){
   let [x,y,z,w,h,d]=plans[k][0],X=x-w*.39,Z=z+s*d*.32;
   box(1,X,h*.7,Z,9,h*.61,6);
   for(let j=0;j<5;j++)rod(2,[X+j-2,h*.91,Z],[X+j-2,h+rand()*10,Z],.39)
  }
  if(home||k===5)for(let j=0;j<3;j++){
   let z=home?-25+j*25:15+j*4,y=home?31:25;
   box(3,-34,y-9,z,4,28,4);box(3,-8,y,z,60,4,3);
   rod(2,[21,y,z],[21,-2,z],.28);box(0,21,-4,z,5,5,4);
   for(let i=0;i<11;i++)rod(2,[-37+i*5,y-2,z+1.5],[-32+i*5,y+2,z+1.5],.49)
  }
 }
 if(f===1){
  // Creased asymmetric foil. Each pleat is a pair of faces with a physical spar.
  function fold(A,B,H,n){
   const at=(u,v)=>add(mix(H,mix(A,B,u),v),[0,v*(1-v)*7+v*(2*Math.abs((u*n)%1-.5)-.5)*7,0]);
   for(let i=0;i<2*n;i++){
    let a=i/(2*n),b=(i+1)/(2*n);
    for(let j=0;j<9;j++){
     let t=j/9,l=(j+1)/9;
     quad(j===7?3:i%2?1:0,at(a,t),at(b,t),at(b,l),at(a,l));
     if(D)rod(2,at(a,t),at(b,t),.062)
    }
    curve(i%4?2:3,t=>at(a,t),t=>.54-.43*t,10,5);
    if(D)for(let j=0;j<6;j++)rod(4,at(a,.84+j*.021),at(a,.85+j*.021),.122)
   }
   for(let p of [A,B])rod(2,H,p,1.38,.14)
  }
  const wings=[
   [[-54,10,-31],[-9,-7,-12],[58,1,0],[-54,10,31]],
   [[-37,-21,-38],[29,23,-22],[36,-16,30],[-39,19,39],[-37,-21,-38]],
   [[-49,6,-51],[30,-9,-36],[7,0,-4],[35,12,45],[-59,1,37]],
   [[-6,-14,-65],[37,6,-20],[59,2,0],[-34,18,31],[-31,-2,55]],
   [[-56,0,-57],[-18,20,-42],[21,-4,-37],[63,1,0],[21,-4,37],[-18,20,42],[-56,0,57]],
   [[-48,17,-33],[21,-23,-44],[34,22,17],[-16,-9,43]]
  ];
  if(home)for(let j=0;j<10;j++){
   let a=T*j/10;fold(P(66,a,28*S(3*a)),P(45,a+.57,-21*C(a)),P(12,a,0),9);
   fold(P(38,a,47),P(34,a+.44,22),[0,0,0],6)
  }else{
   let w=wings[k];
   for(let i=1;i<w.length;i++)fold(w[i-1],w[i],[k===2?-21:-7,2,0],7);
   if(k===5||k===2)fold([-41,-12,-18],[-51,12,22],[33,3,0],9)
  }
  let p=home?[0,-51,0]:[-45,0,0],q=home?[0,54,0]:[60,0,0];
  pipe(2,[[p,.05],[mix(p,q,.39),home?15:5],[mix(p,q,.6),home?9:4],[q,.05]],6);
  for(let i=0;i<28;i++){
   let t=.24+i*.016;let r=(home?12:5)*(1-Math.abs(.44-t)*2);
   rod(i%4?1:4,mix(p,q,t),mix(p,q,t+.006),r*1.25,r*1.25,6)
  }
 }
 if(f===2){
  function pod(p,r){
   ball(1,p,r,r*.97,r,24);
   for(let j=0;j<7;j++){
    let a=T*j/7;
    curve(j%2?0:2,t=>add(p,P(r*S(t*T/2),a+t*.9,r*C(t*T/2))),t=>.14+.085*r*S(t*T/2),24,5)
   }
   for(let j=0;j<(D?14:4);j++){
    let a=j*2.399,v=1-2*(j+.5)/(D?14:4),b=add(p,P(r*Math.sqrt(1-v*v),a,r*v));
    ball(j%4?0:3,b,.16*r,.16*r,.16*r,8);
    ball(j%3?4:5,add(b,mul(sub(b,p),.12)),.069*r,.069*r,.069*r,8)
   }
  }
  let poses=[
   [[0,0,0,22],[-18,4,9,9],[15,8,-12,11]],
   [[-27,0,0,25],[1,0,-13,12],[15,0,-23,9],[34,0,-29,6],[1,0,13,12],[15,0,23,9],[34,0,29,6]],
   [[0,0,-26,21],[0,0,26,21],[0,3,0,10]],
   seq(8,i=>[i*12-43,7*S(i),14*C(i*.76),16-i*1.32]),
   seq(12,i=>[...P(39,i*T/12,10*S(3*i*T/12)),12+i%3*2]),
   [[-14,0,0,22],[13,0,0,14],[33,-5,0,10],[29,8,17,9],[29,6,-17,9]],
   seq(24,i=>[...P(17+14*(i%6),T*Math.floor(i/6)/4+.13*(i%6),11*S(i)),20-1.85*(i%6)])
  ][k];
  if(home)ball(2,[0,0,0],22,40,22);
  poses.forEach(([x,y,z,r],i)=>{
   let p=[x,y,z];pod(p,r);
   if(k===4)rod(2,p,poses[(i+1)%12].slice(0,3),5);
   else if(!home)rod(2,p,[0,0,0],4);
   for(let j=0;j<(home?3:7);j++){
    let a=T*rand(),n=home?18:13+rand()*17,fn=t=>add(p,P(r*.76+t*n,a+.29*S(t*5),-r*.35-t*t*n*.64));
    curve(0,fn,t=>1.48-t,19);ball(4,fn(1),1.2,1.2,1.2,8);
    if(D)for(let b=1;b<6;b++)ball(b%2?1:3,fn(b/7),1.7,1.7,1.7,8)
   }
  })
 }
 if(f===3){
  // Detached monoliths trace sections of an invisible gravitational lens.
  function lens(r,w,start,length,tilt,offset,N){
   let pos=(t,v,h)=>{
    let a=start+t*length,R=r+w*v;
    return add(offset,[R*C(a),R*S(a)*S(tilt)+h*C(tilt),R*S(a)*C(tilt)-h*S(tilt)])
   };
   for(let i=0;i<N;i++){
    let a=(i+.03)/N,b=(i+.97)/N;
    let depth=t=>.1+.94*(S(t*T*.5)**.65);
    let path=(t,u,h)=>pos(t,u*depth(t),h*w*depth(t));
    skin(0,seq(6,j=>{let t=a+(b-a)*j/5;return [[-1,0],[-.16,.71],[.73,.42],[1,0],[.74,-.33],[0,-.54]].map(([u,h])=>path(t,u,h))}));
    for(let s of sign){
     curve(4,t=>path(a+(b-a)*t,-.95,.066*s),.27,9);
     if(D)for(let k=0;k<7;k++){
      let t=a+(b-a)*k/7;
      rod(k===0?3:2,path(t,.04,.67*s),path(t,.85,.27*s),.17)
     }
    }
    if(i%4===0)rod(2,path(a,.8,0),pos(a,1.64,.4),w*.21,.04,4)
   }
  }
  if(k===0)lens(33,8,1.13,4.1,.18,[4,0,0],13);
  if(k===1){lens(29,16,.2,5.61,.24,[0,0,0],16);lens(19,6,2,4,1.5,[0,0,0],8)}
  if(k===2)for(let s of sign)lens(44,8,s<0?3.42:.28,2.58,.1*s,[0,0,0],15);
  if(k===3)for(let i=0;i<4;i++)lens(23-i*3,5,.7,4.95,1.25,[i*25-39,0,0],12);
  if(k===4)for(let i=0;i<3;i++)lens(52-i*13,7,i*2.25,4.35,i*.39,[0,0,0],20);
  if(k===5)for(let i=0;i<3;i++)lens(24,6,i*T/3-.23,3.9,.34,P(23,i*T/3),11);
  if(home)for(let i=0;i<5;i++)lens(58-i*6,5,i*1.4,5.4,i*.79,[0,0,0],26);
  if(k===1)for(let s of sign)lens(46,3,s<0?2.2:4.5,1.04,.78,[0,0,0],7);
  let R=home?20:k===4?15:k===3?5:8;
  ball(2,[0,0,0],R,R,R,32);
  for(let i=0;i<3;i++)curve(i?3:5,t=>P(R*(1.03+i*.19),t*T,1.6*S(t*T*2+i)),.34,80);
  for(let i=0;i<(D?52:12);i++){
   let p=P(R*(1.4+rand()*.68),T*rand(),R*(rand()-.5));
   rod(i%5?3:5,p,add(p,[.18,rand()*3,.3]),.35,.06,4)
  }
 }
 if(f===4){
  function keel(A,B,r){
   let axis=unit(sub(B,A)),a=unit(cross(axis,[0,1,0])),b=cross(axis,a);
   let pt=(t,i)=>add(mix(A,B,t),add(mul(a,r*C(i*T/3)),mul(b,r*S(i*T/3))));
   let N=D?16:7;
   for(let i=0;i<3;i++){
    rod(0,pt(0,i),pt(1,i),.67);
    for(let j=0;j<N;j++){
     let t=j/N;
     rod(1,pt(t,i),pt(t,i+1),.49);rod(0,pt(t,i),pt((j+1)/N,i+1),.31);
     if(D)rod(5,pt(t,i),pt(t+.006,i),.85)
    }
   }
   for(let s of [0,1]){
    let p=s?B:A;
    rod(1,add(p,mul(axis,-3)),add(p,mul(axis,3)),r*1.37,r*1.37,16);
    rod(s?5:4,add(p,mul(axis,s?3:-3)),add(p,mul(axis,s?3.4:-3.4)),r,r,16)
   }
  }
  function array(x,z,w,l,y){
   box(3,x,y,z,w,.8,l);let N=D?16:4;
   for(let j=0;j<=N;j++)box(j%4?2:0,x,y,z-l/2+l*j/N,w,.96,.18);
   for(let s of sign)box(0,x+s*w*.48,y,z,.36,1.1,l);
   if(D)for(let j=1;j<8;j++)box(1,x+w*(j/8-.5),y,z,.11,.92,l)
  }
  let L=[39,44,47,69,65,37,58][k];
  keel([-L,0,0],[L,0,0],4);
  if(home)for(let i=1;i<4;i++){
   let p=P(58,i*T/8);
   keel(p,mul(p,-1),4);
   for(let s of sign)ball(0,mul(p,s),9,12,9)
  }
  if(k===2)for(let s of sign){keel([-40,0,s*26],[40,0,s*26],3);keel([-20,0,0],[-20,0,s*26],3)}
  if(k===5){
   let K=D?40:16;
   for(let j=0;j<K;j++){
    let pt=(i,t)=>[-5+22*t*t,38*C(T*i/K)*t,38*S(T*i/K)*t];
    for(let i=0;i<9;i++)quad(j%4?0:1,pt(j,i/9),pt(j+1,i/9),pt(j+1,(i+1)/9),pt(j,(i+1)/9));
    rod(0,pt(j,1),[32,0,0],.17)
   }
  }
  for(let s of sign){
   let N=[1,0,2,1,6,0,3][k];
   for(let i=0;i<N;i++){
    let x=k===4?-42+i*16:k===6?-26+i*26:k===3?-42:i*32-14,d=[21,0,15,32,39,0,41][k];
    if(k!==0||s===1){array(x,s*(d/2+6),k===6?14:11,d,0);rod(1,[x,0,0],[x,0,s*(d+7)],.75)}
   }
   for(let j=0;j<(k===1?5:2);j++){
    let x=(k===1?-32:-L+10)+j*15;
    ball(0,[x,0,8*s],8,6,6);rod(1,[x-8,0,8*s],[x+8,0,8*s],2);
    for(let i=0;i<3;i++)curve(1,t=>[x+i*2-2,5.95*S(t*T),8*s+5.95*C(t*T)],.27,26)
   }
  }
  for(let s of sign){
   let x=-L-3;
   if(s===1)for(let j=0;j<3;j++){
    let p=[x,3*C(j*T/3),3*S(j*T/3)];
    rod(2,p,add(p,[-5,0,0]),1.1,2.26,12);
    rod(4,add(p,[-5,0,0]),add(p,[-5.28,0,0]),1.66)
   }
   if(D)for(let j=0;j<10;j++){
    let p=[-L+5+j*2.2,0,7*s];
    rod(1,p,add(p,[0,-6,s*3]),.21);
    box(3,p[0],-6,p[2]+s*3,1.9,.48,4)
   }
  }
  for(let i=0;i<5;i++)rod(i%2?1:0,[L-9,i-2,0],[L+8+3*C(i),i-2,0],.38)
 }
 if(f===5){
  function armor(p,r){
   ball(2,p,r*1.13,r*.8,r);
   for(let s of sign){
    let at=(t,v)=>add(p,[r*(2*t-1),r*.93*S(t*T/2)*C(v),s*r*1.08*S(t*T/2)*S(v)]);
    let N=D?15:6;
    for(let i=0;i<N;i++)for(let j=0;j<7;j++){
     let a=i/N,b=(i+1)/N,v=.12+j*.21;
     quad(j===6?1:0,at(a,v),at(b,v),at(b,v+.21),at(a,v+.21))
    }
    curve(3,t=>at(t,1.54),.51);curve(4,t=>at(t,.12),.24)
   }
  }
  let n=[2,3,4,3,8,2,10][k],r=home?25:k===1?19:k===4?12:14;
  if(home)armor([0,0,0],26);
  else for(let i=0;i<n;i++)armor([(i-(n-1)/2)*13,0,0],r*(.86+.2*S(i)));
  for(let i=0;i<n;i++)for(let s of sign){
   let x=(i-(n-1)/2)*13,u=i/(n-1)-.5,L=[22,29,44,37,27,35,48][k],a=home?(i+(s+1)*5)*T/20:0;
   function p(d,h,z){return home?P(z,a+d*.009,h):[x+d,h,s*z]}
   let A=p(0,0,r*.55),B=p(19*u,14,r+L*.35),Q=p(33*u,9,r+L*.68),E=p(54*u+9,-14,r+L*.87);
   for(let [b,c,w] of [[A,B,3.85],[B,Q,2.8],[Q,E,2.28]]){
    rod(2,b,c,w,w*.52,9);
    rod(0,mix(b,c,.15),mix(b,c,.77),w*1.15,w*.8,7);
    ball(1,c,w,w,w,12);
    if(D)for(let j=0;j<5;j++)rod(j===0?4:1,mix(b,c,.19+j*.11),mix(b,c,.22+j*.11),w*(1.16-.056*j))
   }
   rod(3,E,p(55*u+15,-23,L*.61+r),2.3,.03)
  }
  if(home)for(let j=0;j<8;j++){
   const p=P(15,T*j/8,-20);rod(1,[0,0,0],p,3);
   for(let i=0;i<4;i++)ball(i===3?4:1,add(p,[0,-4*i,0]),5-i*.62)
  }
  let X=(n-1)*6.5;
  if(!home)for(let s of sign){
   let H=k===5?37:k===3?29:14;
   pipe(0,[[[X,0,s*7],5],[[X+H*.5,5,s*H*.63],5],[[X+H,3,s*H*.52],3],[[X+H*1.35,0,s*4],.05]],9);
   for(let j=0;j<4;j++)ball(4,[X+7,6,s*(2+j*2.2)],1.55,1.55,1.55,10)
  }
  if(k===1||k===3||home){
   let at=t=>[-X*(home?0:1)-34*S(T*t*.72),45*(1-C(T*t*.72))*.62,6*S(t*T)];
   for(let j=0;j<13;j++)armor(at(j/13),6-.19*j);
   rod(3,at(.91),add(at(.91),[15,-16,0]),3,.05)
  }
 }
 // Normalize each individual inspection model, preserving proportions.
 let lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 for(let a of G)for(let i=0;i<a.length;i+=6)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],a[i+j]);hi[j]=Math.max(hi[j],a[i+j])}
 let center=mix(lo,hi,.5),scale=145/Math.max(...sub(hi,lo));
 for(let a of G)for(let i=0;i<a.length;i+=6)for(let j=0;j<3;j++)a[i+j]=(a[i+j]-center[j])*scale;
 return G
}
if(typeof module!=='undefined')module.exports={geometry,labels,palette,cultures};
