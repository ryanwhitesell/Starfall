// IDs 39-41 preserve the original fleet IDs. All stations are +Y up.
const enemyStations=['Prism Sepulchre','Pelagic Bloom','Solar Basilica'];
function buildEnemyStation(id,D,{groups,seq,skin,tube,line,quad,add,mul,arc,tower,spoke,P}){
 const T=Math.PI*2,C=Math.cos,S=Math.sin,signs=[-1,1];
 const mix=(a,b,t)=>add(mul(a,1-t),mul(b,t));
 function curve(m,f,r,n=32,q=7){
  let k=D?n:Math.max(4,Math.ceil(n*.32));
  tube(m,seq(k+1,i=>[f(i/k),typeof r==='function'?r(i/k):r]),D?q:4)
 }
 function pole(m,x,z,levels,n=12){
  tube(m,levels.map(([y,r])=>[[x,y,z],r]),D?n:Math.min(n,8))
 }
 function orb(m,p,w,h,d,n=16){
  let k=D?n:8;
  skin(m,seq(k/2+1,i=>seq(k,j=>{
   let a=j*T/k,b=(i/k-.25)*T*.999;
   return add(p,[w*C(a)*C(b),h*S(b),d*S(a)*C(b)])
  })))
 }
 function block(m,x,y,z,w,h,d){
  skin(m,signs.map(s=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+a*w/2,y+b*h/2,z+s*d/2])))
 }
 if(id===39){
  // Two interlocking orbital meridians surround a faceted memory vault.
  function shard(r,a,y,w,h){
   let v=(i,k,l)=>add(P(r,a,y),P(l*w,a+i*T/6,k*h));
   for(let i=0;i<6;i++)for(let s of signs){
    let p=v(i,0,1),q=v(i+1,0,1),b=v(i+.32,.49*s,.73),c=v(i+1.32,.49*s,.73),u=v(i+.7,s,.006);
    quad(i%3?38:37,p,q,c,b);quad((i+s+6)%3?38:37,b,c,u,u);
    if(D||w>5){line(37,p,b,.026*w);line(37,b,u,.026*w);line(36,p,q,.044*w)}
    if(w>10)for(let j=1;j<6;j++){
      let t=j/6;
      line(38,mix(b,u,t),mix(c,u,t),.15)
    }
   }
  }
  shard(0,0,12,16,45);
  if(D)for(let i=0;i<6;i++){
   let a=i*T/6,b=a+T/6;
   // Triangulated copper trusses beneath the hexagonal flight decks.
   for(let k=0;k<7;k++){
    let r=41-k*4.7,y=-24-k*6.3;
    let pt=(t,h)=>mix(P(r+1.8+h,a,y+h),P(r+1.8+h,b,y+h),t);
    for(let j=0;j<12;j++){
     line(36,pt(j/12,-.3),pt((j+.5)/12,-3.6),.19);
     line(38,pt((j+.5)/12,-3.6),pt((j+1)/12,-.3),.21);
     line(j%3?37:36,pt(j/12,-2),pt((j+.38)/12,-2),.19)
    }
   }
   for(let j=0;j<3;j++){
    let h=1.5+j*7;
    line(36,P(15,a,-10),P(23,a,h),.57);
    shard(23,a,h,1.6,3.5)
   }
  }
  for(let j=0;j<2;j++){
   let a=j*T/4+.31;
   let p=(u,r,z)=>add(P(r*C(u),a,9+r*S(u)),P(z,a+T/4,0));
   for(let i=0;i<8;i++){
    let b=T*i/8+.025,l=T/8-.067,R=60+8*j;
    const pt=(t,w,z)=>p(b+t*l,R+w,z);
    let n=D?18:6;
    skin(35,seq(n+1,k=>[[3,2],[2,3],[-2,3],[-3,2],[-3,-2],[-2,-3],[2,-3],[3,-2]].map(([w,z])=>pt(k/n,w,z))));
    for(let s of signs){
     for(let w of [-2,2])curve(36,t=>pt(t,w,3.05*s),.33,16,5);
     curve(37,t=>pt(t,-3.08,s),.22,16,5);
     if(D)for(let k=0;k<10;k++){
      let u=k/10;
      line(36,pt(u,-2,3.1*s),pt(u+.097,2,3.1*s),.16);
      line(k%3?38:37,pt(u,3.1,s),pt(u+.063,3.1,s),.26)
     }
    }
    if(i%2===0)for(let k=0;k<4;k++){
     let t=(k+.5)/4;
     line(36,pt(t,-3,0),pt(t,-8,0),1,6);
     orb(37,pt(t,-8,0),1.14,1.14,1.14,8)
    }
   }
  }
  // Stepped hexagonal undercroft with docking galleries.
  tower(35,0,0,[[-80,.1],[-48,19],[-28,39],[-20,41],[-12,25]],6);
  for(let j=0;j<8;j++){
   let r=41-j*4.7,y=-24-j*6.3;
   tower(35,0,0,[[y-5,r-4],[y,r+2],[y+1,r+2]],6);
   tower(36,0,0,[[y,r+2.3],[y+.65,r+2.3]],6);
   tower(37,0,0,[[y-1.2,r+1.04],[y-.74,r+1.6]],6);
  }
  for(let j=0;j<6;j++){
   let a=j*T/6;
   spoke(35,a,[[19,-23,13,4],[50,-15,9,4],[74,-6,12,6],[98,-2,.22,.2]]);
   for(let s of signs){
    let point=(r,y,w)=>add(P(r,a,y),P(s*w,a+T/4,0));
    for(let [r,y,w,R,Y,W] of [[24,-18,11,50,-11,9],[50,-11,9,74,0,12],[74,0,12,98,-2,0]]){
     line(36,point(r,y,w),point(R,Y,W),.64,6);
     line(37,point(r,y,w*.6),point(R,Y,W*.6),.24)
    }
    if(D)for(let k=0;k<15;k++){
     let t=k/15;
     line(36,point(50+24*t,-10+11*t,9+3*t),point(51+24*t,-10+11*t,6+2*t),.18);
     line(37,point(50+24*t,-15+9*t,9.2+3*t),point(51+24*t,-14.6+9*t,9.2+3*t),.22)
    }
   }
   tower(35,73,a,[[-23,.2],[-13,7],[-3,10],[2,9],[5,5]],6);
   shard(73,a,11,5,16);
   tube(35,[[P(73,a,-6),6],[P(80,a,-17),4],[P(91,a,-38),.08]],5);
   line(36,P(84,a,-17),P(91,a,-38),.34);
   if(D){
    for(let j=0;j<6;j++){
     let p=(r,h)=>add(P(73,a,h),P(r,a+j*T/6,0));
     line(36,p(10,-4),p(6,8),.47);line(37,p(6,8),p(5,13),.24);
    }
    for(let k=0;k<10;k++){
     let r=28+k*2.8,h=-16+(r-24)*.34;
     for(let s of signs){
      let p=(v,y)=>add(P(r,a,h+y),P(v*s,a+T/4,0));
      line(36,p(2,.43),p(9,.43),.17);
      line(37,p(3,.56),p(4.6,.56),.24);
      line(32,p(6,.58),p(8,.58),.42)
     }
    }
   }
   for(let k=0;k<6;k++){
    let b=a+.065+k*.155;
    arc(35,78,-7,9,4,b,b+.144,D?6:2);
    for(let s of signs)arc(36,78+s*4,-4.85,.68,.6,b,b+.144,4);
    arc(37,82.6,-7,.32,.7,b,b+.14,4);
    if(D)for(let l=0;l<6;l++){
     let t=b+l*.024;
     line(36,P(74,t,-4.81),P(82,t+.023,-4.81),.18);
     arc(37,76,-4.8,1,.33,t,t+.012,1)
    }
   }
   if(j%2===0)for(let k=0;k<5;k++){
    let b=a+.22+k*.15;
    shard(85,b,4+7*S(k),1.4+k*.22,4+k)
   }
   for(let k=0;k<3;k++){
    let r=24+5*k;
    tower(35,r,a,[[-20,3.8],[-9,2.8],[2+k*3,.15]],5);
    line(36,P(r+3,a,-19),P(r,a,3+k*3),.36)
   }
  }
 }
 if(id===40){
  // A scalloped mantle grown in twelve radial lobes.
  const lobe=(a,t,v)=>{
   let w=C(v*T/4),r=5+49*t+12*w*t*t;
   return P(r,a+.257*v+.19*t,49-41*t*t+7*w*t-8*t**5*(1-w))
  };
  orb(40,[0,13,0],48,31,48,36);
  orb(41,[0,25,0],38,26,38,28);
  for(let j=0;j<12;j++){
   let a=T*j/12,pt=(t,v)=>lobe(a,t,v);
   let n=D?26:10,h=D?12:6;
   for(let i=0;i<n;i++)for(let k=0;k<h;k++){
    let t=i/n,b=(i+1)/n,u=2*k/h-1,v=2*(k+1)/h-1;
    quad(i>n*.87?41:k===0||k===h-1?39:j%3?40:41,pt(t,u),pt(b,u),pt(b,v),pt(t,v))
   }
   for(let s of signs){
    curve(47,t=>pt(t,s*.98),t=>.45+1.25*t,28);
    curve(39,t=>pt(t,s*.57),.52,25);
    if(D)for(let k=0;k<8;k++){
     let u=.23+k*.087;
     curve(47,t=>pt(u+t*.12,s*t*.92),.18,11,4);
     orb(42,pt(u,s*.65),.57,.6,.57,8)
    }
   }
   curve(42,t=>pt(.995,2*t-1),.42,20);
   curve(41,t=>P(52+18*S(t*2),a+.18,11-41*t),t=>4*(1-t)+.06,18);
   let p=P(46,a+.18,3);
   orb(39,p,7,9,7);orb(42,P(49,a+.18,3),5,6,5);
   // Feeding tendrils with double rows of light organs.
   let tail=t=>P(37+12*S(t*6+j*.9)+13*t,a+.18+.46*t+.12*S(t*8),5-t*(j%2?54:74));
   curve(39,tail,t=>.09+4.6*(1-t)**1.8,44,10);
   for(let s of signs){
    let vein=t=>add(tail(t),P((1-t)**1.8*4.6,a+s*1.13+t*5,0));
    curve(41,vein,t=>.08+.65*(1-t),36,5);
    if(D)for(let i=3;i<22;i++){
     let t=i/23;
     line(42,vein(t),vein(t+.008),.48-.32*t,5)
    }
   }
   if(j%2===0){
    // Curled pectoral fins with branching rays.
    const fin=(u,v)=>P(43+u*(52-14*v),a+.25+.55*v+.22*u,6+7*S(v*5)+u*(18-41*v)+5*S(15*v)*u*u);
    let n=D?30:12;
    for(let i=0;i<n;i++)for(let k=0;k<8;k++){
     let u=k/8,b=u+.125,v=i/n,w=(i+1)/n;
     quad(k===7?41:k<2?39:40,fin(u,v),fin(b,v),fin(b,w),fin(u,w))
    }
    for(let k=0;k<=10;k++){
     let v=k/10;
     curve(k%3?41:47,t=>fin(t,v),t=>.19+1.12*(1-t),19,5);
     if(D)for(let i=0;i<6;i++)orb(42,fin(.54+i*.074,v),.34,.37,.34,8)
    }
    curve(47,t=>fin(1,t),.52,36);
    curve(39,t=>fin(t,0),t=>2.3-1.97*t,24);
   }
  }
  // Spiral shell and pearl at the crown.
  const coil=(t,a)=>P(3+26*t+(2+7*t)*C(a),t*T*1.83,55-14*t+(2+7*t)*S(a));
  let n=D?152:56,q=D?20:9;
  skin(39,seq(n+1,i=>seq(q,j=>coil(i/n,j*T/q))));
  for(let i=0;i<42;i++){
   curve(i%4?41:47,t=>coil(i/42,t*T),.21+.26*i/42,24,5)
  }
  orb(42,[0,57,0],4,5,4,18);
  for(let j=0;j<3;j++)curve(j===1?42:41,t=>P(34+j*3,t*T,-7+j*2+2*S(t*T*12)),.85,144,6);
  for(let i=0;i<7;i++){
   let a=i*T/7;
   curve(41,t=>P(18-12*t,a+3*t,-8-70*t),t=>3.2-3*t,42);
   curve(42,t=>P(21-15*t,a+3*t,-8-70*t),.28,42,5)
  }
 }
 if(id===41){
  function spire(x,z,y,r,h){
   pole(46,x,z,[[y-3,r],[y+.48*h,r],[y+.71*h,.81*r],[y+h,.07]],8);
   pole(44,x,z,[[y+.24*h,1.01*r],[y+.5*h,1.01*r]],8);
   for(let t of [0,.22,.53,.67])pole(43,x,z,[[y+h*t,1.09*r],[y+h*t+.65,1.08*r]],8);
   for(let i=0;i<8;i++){
    let a=T*i/8,p=(w,t)=>add([x,y+t*h,z],P(r*w,a,0));
    line(43,p(1,0),p(1,.68),.27);
    line(43,p(1,.68),p(0,1),.19);
    if(D){
     line(45,p(1.02,.28),p(1.02,.43),.19);
     line(43,p(1,.58),p(1,.81),.24)
    }
   }
   pole(43,x,z,[[y+h,.26],[y+h+3,.16]],5)
  }
  function nave(a,L,w,h,count){
   let pt=(r,y,z)=>add(P(r,a,y),P(z,a+T/4,0));
   spoke(46,a,[[0,1,w,10],[L-5,1,w,10],[L+1,1,w*.83,8]]);
   skin(46,[0,L].map(r=>seq(17,i=>pt(r,10+h*.56+h*.44*S(T*i/32),-w*C(T*i/32))).concat([pt(r,9,w),pt(r,9,-w)])));
   for(let i=0;i<count;i++){
    let x=(i+.5)*L/count,b=L/count*.38;
    for(let s of signs){
     let face=(u,v)=>pt(x+u*b,10+v*h,s*(w+.12));
     quad(44,face(-1,0),face(1,0),face(1,.39),face(-1,.39));
     quad(45,face(-1,.39),face(1,.39),face(0,.58),face(0,.58));
     line(43,face(0,0),face(0,.58),.21);
     for(let k of signs){
      line(43,face(k,0),face(k,.39),.26);line(43,face(k,.39),face(0,.58),.24)
     }
     line(43,pt(x,-9,s*w),pt(x,10,s*w),.48);
     line(45,pt(x,-5,s*(w+.3)),pt(x,5,s*(w+.3)),.32);
     if(D)for(let j=0;j<4;j++){
      let roof=(v,u)=>pt(x+b*u,10+h*(.56+.45*C(v)),s*w*1.018*S(v));
      let v=.18+j*.28;
      quad(j%2?44:45,roof(v,-.7),roof(v,.7),roof(v+.23,.7),roof(v+.23,-.7));
      line(43,roof(v,0),roof(v+.26,0),.17)
     }
    }
    curve(43,t=>pt(x-b*1.2,10+h*(.56+.449*S(T*t/2)),-w*1.012*C(t*T/2)),.4,20,5)
   }
   // Recessed sanctuary doors and a rose window at the end of every nave.
   const face=(u,v)=>pt(L+1.1,v,u);
   for(let j=-2;j<=2;j++){
    let x=j*w*.31;
    let H=5-1.6*Math.abs(j);
    quad(44,face(x-1,-7),face(x+1,-7),face(x+1,H),face(x-1,H));
    for(let s of signs){
     line(43,face(x+s,-7),face(x+s,H),.17);
     line(43,face(x+s,H),face(x,H+1.5),.2)
    }
    line(45,face(x,-6),face(x,H-.5),.23)
   }
   let rose=(t,r)=>pt(L+.27,10+h*.37+r*S(t*T),r*C(t*T));
   curve(43,t=>rose(t,4.15),.49,32);
   for(let j=0;j<12;j++){
    quad(j%2?44:45,rose(0,0),rose(j/12,4),rose((j+1)/12,4),rose(0,0));
    line(43,rose(0,0),rose(j/12,4),.18)
   }
   if(D)for(let k=0;k<count;k++)for(let s of signs){
    let r=(k+.5)*L/count;
    for(let j=0;j<3;j++){
     let x=r-2+j*2;
     line(43,pt(x,-8,w*s),pt(x,6,w*s),.21);
     for(let v=-6;v<=4;v+=2)line(v%4?45:44,pt(x+.74,v,s*(w+.11)),pt(x+.74,v+.9,s*(w+.11)),.24)
    }
   }
   for(let s of signs)for(let y of [-8,7,10])line(43,pt(0,y,w*s),pt(L,y,w*s),.61)
  }
  tower(46,0,0,[[-71,.18],[-49,9],[-33,19],[-12,29],[8,29],[26,16]],12);
  for(let j=0;j<4;j++){
   let a=j*T/4,L=j===1?86:j===3?57:66;
   nave(a,L,j%2?12:10,j%2?17:13,j%2?10:8);
   for(let s of signs){
    for(let k=0;k<4;k++){
     let [x,,z]=add(P(20+k*(L-23)/3,a,0),P(s*11,a+T/4,0));
     spire(x,z,8,k===3?5:3.1,k===3?23:15);
    }
    curve(43,t=>add(P(13+t*43,a,39-29*Math.sqrt(t)),P(s*9,a+T/4,0)),.87,22)
   }
  }
  spire(0,0,17,13,54);
  for(let j=0;j<8;j++){
   let a=j*T/8,[x,,z]=P(18,a,0);
   spire(x,z,15,4.7,25+j%2*8);
   let R=52;
   if(j%2){
    spoke(46,a,[[10,-2,8,5],[41,-9,4,4],[57,-7,7,5]]);
    let [u,,v]=P(R,a,0);
    spire(u,v,-5,6,24);
    for(let s of signs)curve(43,t=>P(19+t*34,a+s*.12*S(t*T/2),22-26*t-8*S(T*t/2)),.55)
   }
  }
  // Radiant rose window behind the crossing.
  let sun=(r,a,z=0)=>[r*C(a),14+r*S(a),-24+z];
  for(let r of [41,51,55]){
   curve(46,t=>sun(r,t*T),2.3,100,8);
   for(let s of signs)curve(43,t=>sun(r,t*T,2*s),.62,108,5)
  }
  for(let j=0;j<48;j++){
   let a=j*T/48,b=a+T/48;
   quad(j%3?44:45,sun(41,a),sun(51,a),sun(51,b),sun(41,b));
   let R=j%4===0?75:j%2?60:67;
   tube(43,[[sun(38,a),.64],[sun(54,a),1.6],[sun(R,a),.07]],6);
   if(D){
    line(43,sun(46,a,1),sun(51,(a+b)/2,1),.22);
    line(43,sun(46,b,1),sun(51,(a+b)/2,1),.22);
    orb(45,sun(55,a,2),.64,.64,.66,8)
   }
  }
  // Chain-hung braziers beneath the four arms.
  for(let i=0;i<4;i++){
   let a=i*T/4,[x,,z]=P(48,a,0),y=-36;
   pole(46,x,z,[[y-8,5],[y-3,9],[y+2,8],[y+7,4],[y+9,1]],20);
   pole(45,x,z,[[y-9,5],[y-5,8]],20);
   for(let t of [-5,-2,3])pole(43,x,z,[[y+t,9],[y+t+.7,9]],20);
   for(let j=0;j<12;j++){
    let b=j*T/12;
    curve(43,t=>add([x,y-6+t*14,z],P(5+4*S(t*T/2),b,0)),.36,12,5);
    if(j%4===0){
     let p=add([x,y+4,z],P(6,b,0)),q=add([x,-5,z],P(10,b,0));
     line(43,p,q,.24);
     if(D)for(let k=0;k<16;k++)curve(43,t=>add(mix(p,q,k/16),P(.77*C(t*T),b+k*T/4,1.3*S(t*T))),.16,10,4)
    }
   }
  }
  for(let k=0;k<6;k++){
   let y=-16-k*6,r=28-k*3;
   tower(43,0,0,[[y-1,r],[y,r+.6]],12);
   tower(44,0,0,[[y-3,r-.6],[y-1,r]],12)
  }
  // Execution gates on each transept, with slanted armored shutters.
  for(let j=0;j<4;j++){
   let a=j*T/4,L=j===1?86:j===3?57:66;
   const at=(r,y,z)=>add(P(r,a,y),P(z,a+T/4,0));
   for(let s of signs){
    let p=(r,y,z)=>at(r,y,s*z);
    tube(48,[[p(L-19,3,11),6],[p(L-5,9,15),5],[p(L+6,19,17),2.9],[p(L+10,32,14),.08]],6);
    line(50,p(L+1.4,7,0),p(L+1.4,12,9),.91,7);
    line(48,p(L+1.2,10,0),p(L+1.2,15,10),2.3,6);
    for(let k=0;k<4;k++){
     let z=1.2+2.45*k;
     tube(48,[[p(L+1,4,z),1.33],[p(L+1,-5,z),1.25],[p(L+6,-18+k*2,z),.06]],5)
    }
    for(let k=0;k<5;k++){
     let r=19+k*(L-21)/5;
     tube(48,[[p(r,2,9),4],[p(r+3,10,17),3],[p(r+10,17,24),.08]],5);
     line(50,p(r,3,13),p(r+6,13,21),.33)
    }
   }
  }
  for(let j=0;j<16;j++){
   let a=j*T/16;
   tube(48,[[P(19,a,-21),4],[P(30,a,-34),3.6],[P(34,a,-54),1.75],[P(29,a,-69+8*(j%2)),.08]],6);
   line(50,P(32,a,-31),P(35,a,-53),.38);
   if(j%2===0)tube(46,[[P(11,a,36),4.6],[P(18,a,56),3.7],[P(16,a,74),.08]],6)
  }
 }
 return groups
}
if(typeof module!=='undefined')module.exports={enemyStations,buildEnemyStation};
