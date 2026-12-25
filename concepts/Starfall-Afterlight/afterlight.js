const cultures=[
 ['Rook Compact','They buried a city inside a battleship and kept the street names. Every orange hatch on a Rook hull is an evacuation route.','Shrike|Brass Knuckle|Rookery|Hammerfall|Last City|Switchblade|Bastion Nine','747e80 424e55 1a242c d78448 63cfff ffe8bf'],
 ['Vaeli','The Vaeli cross a star system without disturbing a grain of dust. When their crescent drives open, the stars behind them go dark.','Swallow|Selkie|Sundiver|Northstar|Sea of Glass|Looking Glass|Stillwater','c1c9cd 657d94 1e3044 245786 52ffea fff4c9'],
 ['Khar Dominion','The fleet is a moving succession war. A captain earns a terrace on the command deck for every rival house taken intact.','Vandal|Scourge|Tribunal|Black Edict|The Usurper|Oathkeeper|Thronefall','746e70 423c42 191921 9c2730 ff4834 ffbe79'],
 ['Nocturne','Their ships are grown around the same buried nervous system. When one of them sees you, every gun in the brood starts to turn.','Whisper|Widowmaker|Mourner|Nightjar|The Long Hunger|Siren|Sleeping God','554872 302646 151223 9473a0 c274ff 68f8ea'],
 ['Sable Run','Refugees built these ships to outrun the collapse of a star. They traded their lifeboats for bigger drives.','Heatstroke|Sidewinder|Bounty|Cut and Run|Sun Eater|Foxfire|The Breakers','b56d42 6f4034 24262d dccab1 ff9638 88eeff'],
 ['Orison','Only a narrow blade shows on approach. Then the ship rolls broadside, and an entire golden city rises above the horizon.','Vesper|Chalice|Arbiter|Highwater|A Thousand Suns|Augur|Gate of Dawn','9f865b 5c503d 192029 e4c680 70caff ffe492']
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
 const big=k>=3, smooth=f===1||f===3;
 // Sections run from stern to bow. Offset and rise are independent of beam and depth.
 function hull(rows,paint=0,complex=1,round=smooth){
  const profile=round?seq(20,i=>[S(T*i/20),C(T*i/20)]):[[0,1],[.56,1],[.84,.74],[1,.31],[1,-.26],[.8,-.73],[.42,-1],[0,-1],[-.42,-1],[-.8,-.73],[-1,-.26],[-1,.31],[-.84,.74],[-.56,1]];
  let base=rows.map(([x,w,h,z=0,y=0])=>[x,w,h,z,y]);
  function section(i,t){
   let a=base[i],b=base[i+1];
   if(!round)return mix(a,b,t);
   let u=base[Math.max(i-1,0)],v=base[Math.min(i+2,base.length-1)];
   return a.map((x,j)=>j===0?x+(b[j]-x)*t:x+.5*t*(b[j]-u[j]+t*(2*u[j]-5*x+4*b[j]-v[j]+t*(3*x-u[j]-3*b[j]+v[j]))))
  }
  function loc(row,u,v,extra=0){let [x,w,h,z,y]=row;return [x,y+v*(Math.max(.04,h)+extra),z+u*(Math.max(.04,w)+extra)]}
  let cuts=[];
  for(let i=0;i<base.length-1;i++){
   let count=D?Math.max(round?5:1,Math.ceil((base[i+1][0]-base[i][0])/(complex?4.7:8))):round?3:1;
   for(let j=0;j<count;j++)cuts.push(section(i,j/count))
  }
  cuts.push(base.at(-1));
  skin(D?2:paint,cuts.map(r=>profile.map(([u,v])=>loc(r,u,v))));
  if(!D)return;
  for(let j=1;j<cuts.length;j++){
   const a=cuts[j-1],b=cuts[j];
   for(let i=0;i<profile.length;i++){
    let [u,v]=profile[i],[U,V]=profile[(i+1)%profile.length],side=Math.abs(v+V)<.68;
    let band=Math.abs(u+U)/2;
    let m=side?2:band>.56&&band<.78?((j+id)%12<3?3:1):paint;
    if(!side&&rand()<.085)m=1;
    const pt=(t,s,e=.16)=>loc(mix(a,b,t),u+(U-u)*s,v+(V-v)*s,e);
    quad(m,pt(.012,.014),pt(.012,.986),pt(.988,.986),pt(.988,.014));
    if(!complex)continue;
    if(side&&a[2]>1.9){
      for(let l=0;l<5;l++){
       let t=l*.2+.03;
       if(rand()>.25)quad(l%4?5:4,pt(t,.4,.24),pt(t,.56,.24),pt(t+.11,.56,.24),pt(t+.11,.4,.24))
      }
      if(j%3===1)rod(1,pt(.16,0,.34),pt(.16,1,.34),.22);
    }
    if(band>.76&&band<.94&&j%4===0&&a[1]>4){
     for(let q=0;q<4;q++)rod(2,pt(.16+q*.2,.12,.31),pt(.16+q*.2,.76,.31),.14)
    }
    if(big&&band<.75&&Math.abs(v)>.72&&a[1]>5&&j%5!==0){
      let m=rand()<.74?1:paint;
      let h=.32+rand()*(k===4||home?1.32:.55),low=.12+rand()*.21,high=.72+rand()*.22;
      let start=.07,end=.68+rand()*.25;
      const lid=e=>[pt(start,low,e),pt(start,high,e),pt(end,high,e),pt(end,low,e)];
      if(!round){
       skin(m,[lid(.12),lid(h)]);
       if(j%3===2)for(let l=0;l<5;l++)rod(l===3?5:2,pt(.2+.085*l,.39,h+.09),pt(.2+.085*l,.66,h+.09),.085);
      }else if(i%2===0){
       rod(1,pt(0,.5,.26),pt(1,.5,.26),.14);
       if(j%3===1)rod(4,pt(.14,.5,.41),pt(.59,.5,.41),.105)
      }
    }
    if(band<.42&&v>.8&&j%7===0&&a[1]>8){
      quad(1,pt(.18,.21,.22),pt(.18,.82,.22),pt(.9,.82,.22),pt(.9,.21,.22));
      for(let q=0;q<4;q++)rod(2,pt(.3+q*.15,.28,.27),pt(.3+q*.15,.74,.27),.099)
    }
   }
  }
 }
 function pair(rows,m=0,c=1,r=smooth){for(let s of sign)hull(rows.map(([x,w,h,z,y])=>[x,w,h,s*z,y]),m,c,r)}
 function jet(x,y,z,r){
  let p=(m,a,b,w,v=w)=>rod(m,[x+a*r,y,z],[x+b*r,y,z],w*r,v*r,D?20:9);
  p(2,-1,1.6,1.07,1.2);p(1,-.75,.76,1.16,1.25);p(4,-1.02,-1,.9);p(5,-1.04,-1.02,.51);
  if(D)for(let j=0;j<16;j++){
   let a=T*j/16;
   rod(j%3?0:3,[x-r,y+r*C(a),z+r*S(a)],[x+.5*r,y+1.26*r*C(a),z+1.26*r*S(a)],.26)
  }
  for(let i=0;i<3;i++)p(i===1?4:2,-.62+.43*i,-.51+.43*i,1.25)
 }
 function guns(x,y,z,r=1){
  let pt=(i,j,k)=>[x+i*r,y+j*r,z+k*r];
  rod(2,pt(0,-2,0),pt(0,.7,0),r*3.25,r*3.25,12);
  rod(0,pt(0,.7,0),pt(0,2.85,0),r*3.18,r*2,8);
  for(let s of sign){
   rod(2,pt(0,2,s),pt(10,2.85,s),r*.59);
   rod(1,pt(1,2.1,s),pt(5,2.45,s),r*.94);
   rod(4,pt(10,2.85,s),pt(10.24,2.87,s),r*.46)
  }
 }
 function city(x,y,z,r){
  for(let i=0;i<4;i++){
   let w=r*(1-i*.16),h=y+i*r*.27;
   box(2,x-i,h,z,w*2,r*.45,w*1.32);
   box(i===2?3:0,x-i,h+r*.2,z,w*2.07,r*.18,w*1.4);
   if(D)for(let s of sign)for(let j=0;j<12;j++)box(5,x-i+w*(j/6-.93),h,z+s*w*.67,.51,.32,.22)
  }
  for(let j=-2;j<=2;j++)rod(1,[x-3,y+r,z+j],[x-3,y+r*(1.96-Math.abs(j)*.22),z+j],.27,.07)
 }
 function belt(r,h,w,m,tilt=0,n=1,gap=0){
  const pt=(a,R,y)=>[R*C(a),h+y*C(tilt)-R*S(a)*S(tilt),R*S(a)*C(tilt)+y*S(tilt)];
  for(let i=0;i<n;i++){
   let a=T*i/n,b=a+T/n-gap,N=Math.ceil((b-a)*(D?21:8));
   skin(m,seq(N+1,j=>[[1,.44],[.76,.73],[-.8,.73],[-1,0],[-.8,-.73],[.76,-.73],[1,-.44]].map(([u,v])=>pt(a+(b-a)*j/N,r+w*u,w*v))));
   for(let s of sign)curve(s===1?4:3,t=>pt(a+t*(b-a),r+w*1.01,w*.2*s),.29,N);
   if(D)for(let j=0;j<N;j++){
    let A=a+(b-a)*j/N;
    rod(j%5?1:3,pt(A,r-w*.75,w*.76),pt(A,r+w*.75,w*.76),.18);
    for(let l=0;l<3;l++)rod(5,pt(A+l*.012,r+w*1.02,-w*.24),pt(A+l*.012+.006,r+w*1.02,-w*.24),.14)
   }
  }
 }
 if(f===0){
  // Armored citadels, open launch trenches and deep underslung magazines.
  let width=[6,13,11,9,19,7][k];
  if(home){
   for(let i=-1;i<=1;i++){
    let z=i*38;
    hull([[-54,8,9,z],[-34,13,14,z],[36,13,14,z],[64,6,10,z]],1);
    for(let j=0;j<6;j++){
     let x=-37+j*16;
     box(j%2?0:1,x,15,z,13,9,23);box(4,x,14,z+11.6,9,.8,.35);
     for(let s of sign)box(3,x,20,z+s*8,11,.6,2)
    }
    city(-28,21,z,i?7:14)
   }
   for(let x of [-32,18])box(2,x,-7,0,14,13,95);
   for(let z of [-19,19])for(let x of [-32,18,36])box(3,x,0,z,3,3,23)
  }else{
   hull([[-68,width,8],[-45,width*1.18,10],[-14,width,9],[30,width*.88,7],[59,width*.64,5],[70,width*.53,3]]);
   let w=width;
   let plans=[
    [[-54,2,1,29],[-21,6,3,14],[1,3,2,7]],
    [[-59,7,7,16],[-24,9,9,18],[22,9,7,18],[40,4,4,14]],
    [[-20,7,6,9],[9,9,7,25],[21,8,8,28],[40,4,4,13]],
    [[-66,5,5,15],[-33,6,6,16],[22,3,4,11],[78,2,2,9]],
    [[-65,10,10,24],[-25,13,12,24],[8,11,10,22],[40,8,7,19],[63,5,5,15]],
    [[-58,5,5,10],[-47,7,7,36],[-34,6,6,37],[-24,2,3,8]]
   ];
   pair(plans[k],1);
   if(k===4||k===1)for(let s of sign){
    let z=k===4?34:24;
    for(let i=0;i<3;i++){
     let x=-39+i*24;
     box(2,x,0,s*z,20,14,8);
     box(1,x,7,s*z,22,3,10);
     box(0,x,-7,s*z,21,2,11);
     box(4,x,3,s*(z+4.14),16,.39,.38);
     if(D)for(let q=0;q<9;q++)box(q===2?3:1,x-8+2*q,-1,s*(z+4.1),1.65,5,.54)
    }
   }
   if(k===3)for(let s of sign)box(1,31,0,s*14,53,5,5);
   if(k===5)for(let s of sign)hull([[-51,6,4,s*35],[-33,7,4,s*40],[6,.2,.2,s*48]],1);
   if(k===4)for(let i=0;i<8;i++){
    let x=-55+i*5;
    box(i%2?1:0,x,13,-15,4.72,4+4*S(i*.45),7);
    rod(2,[x,12,-15],[x,20+9*S(i*.41),-15],.4)
   }
   for(let s of sign){
    jet(-67,0,s*w*.56,w*.38);
    if([1,3,4].includes(k))jet(plans[k][0][0],0,plans[k][0][3]*s,plans[k][0][1]*.82);
    if(k===5)for(let j=0;j<3;j++)ball(j===1?4:0,[-42,j*6-6,36*s],6,5,5);
    if(k===1||k===4)for(let j=0;j<5;j++){
      let x=-42+14*j,z=s*(k===4?28:22);
      box(0,x,-5,z,11,14,7);box(3,x,-5,z+s*3.5,2,11,.6);guns(x,10,z*.83,.9)
    }
    for(let j=0;j<9;j++)box(j%4?1:3,-47+10*j,2,s*w*.94,7,8,3)
   }
   if(k===0)ball(2,[9,8,0],17,4,4);
   else city(-26,10,0,k===4?12:6);
   for(let j=0;j<3;j++)guns(3+j*18,9-j,0,k===4?1.44:.73);
   hull([[-51,4,4,0,-8],[-9,6,6,0,-10],[53,3,3,0,-5]],2,0);
   rod(2,[14,0,0],[76,0,0],2.4);rod(4,[76,0,0],[77,0,0],1.75)
  }
 }
 if(f===1){
  // Offset drive gondolas and a split, lens-shaped forward habitat.
  if(home){
   belt(58,0,6,0,.09,3,.05);belt(39,0,3,1,1.08,2,.15);
   for(let i=0;i<3;i++){
    let a=i*T/3;rod(0,[0,0,0],P(58,a),4,6);
    ball(0,P(58,a),13,6,10,28);ball(3,P(58,a,3),10,4,7)
   }
   pipe(0,[[[0,-48,0],.1],[[0,-9,0],11],[[0,4,0],16],[[0,16,0],7],[[0,54,0],.16]],32)
  }else{
   let W=[15,25,32,19,37,23][k],X=[20,7,19,31,12,22][k],Z=[16,24,35,24,38,46][k],Y=[3,-10,9,13,-8,0][k];
   hull([[-51,4,4,0,-3],[-18,9,8,0,-4],[X,13,8],[X+31,1,1]],1);
   if(k!==3)hull([[X-27,2,2],[X-19,W*.76,5],[X,W,7],[X+21,W*.83,5],[X+36,.3,.2]]);
   else pair([[-9,1,1,6],[25,11,6,10],[56,7,4,13],[77,.2,.3,6]]);
   pair([[-50,.3,.4,Z,Y],[-30,5,3,Z*.8,Y*.83],[-9,5,3,Z*.37,Y*.27],[4,3,2,4]],0);
   for(let s of sign){
    for(let h of (k===4?[Y,Y+17]:[Y])){
     let z=s*Z;
     hull([[-75,1,1,z,h],[-63,4,4,z,h],[-45,5,5,z,h],[-12,3,3,z,h],[k===5?35:5,.2,.2,z,h]],0);
     rod(4,[-68,h+3,z],[-20,h+3,z],.71);
     rod(3,[-59,h,z+s*4],[-22,h,z+s*3],.63);
     jet(-65,h,z,3)
    }
    if(k===4)rod(0,[-35,-9,s*Z],[-35,9,s*Z],2);
    if(k===5)rod(0,[-22,0,s*Z],[14,0,s*14],2.1);
    if(k===1)ball(1,[-22,-10,11*s],18,6,5)
   }
   if(k===5){
    belt(26,11,2,3,.35);
    for(let s of sign)rod(0,[0,0,s*7],[0,11-9*s,24*s],1.55)
   }
   if(k===2)pair([[-34,3,2,27],[-6,4,3,37],[31,3,4,44],[53,.2,.1,31]],1);
   if(k===1)pair([[-70,4,4,6,-7],[-35,6,6,8,-8],[10,1,1,5,-3]],1);
   if(k===4){
    pair([[-46,1,1,38],[-27,6,3,31],[-4,5,3,27],[15,4,3,35],[43,1,1,39]]);
    for(let s of sign){
     for(let j=0;j<3;j++)curve(j===1?4:1,t=>[X+26*C(t*2.5-1.25),4+j*.43,s*(22*S(t*2.5-1.25))],.28,48);
     jet(-43,-4,s*5,3)
    }
   }
   ball(0,[X,6,0],15,5,9,32);ball(3,[X,9,0],10,3,6,24);
   for(let i=0;i<3;i++)curve(i===2?4:1,t=>[X+14*C(T*t),7+i,8*S(T*t)],.29,48);
   if(k===3)rod(4,[1,0,0],[51,0,0],.82)
  }
 }
 if(f===2){
  // Layered wedge cities with recessed broadsides.
  if(home){
   for(let j=-1;j<=1;j++){
    let x=j*34;
    pipe(1,[[[x,-48,0],.4],[[x,-16,0],17],[[x,19,0],15],[[x,57-18*Math.abs(j),0],.23]],5);
    for(let k=0;k<8;k++)rod(k%2?3:0,[x,-16+k*4,0],[x,-13+k*4,0],19-k*.46,18-k*.46,5)
   }
   pair([[-54,2,2,3],[0,12,9,42],[54,2,2,3]]);
  }else{
   let W=[26,22,39,18,43,28][k],H=[5,10,7,8,13,6][k];
   if(k===2||k===5)pair([[-56,8,6,16],[-36,11,7,24],[k===2?54:1,2,2,k===2?16:38]],1);
   hull([[-62,W*.72,H*.76],[-48,W,H],[k===1?19:-28,W*(k===1?.65:.84),H*.86],[74,.12,.14]]);
   if(k===1)pair([[-67,3,3,21],[-41,9,9,24],[16,7,7,21],[32,.1,.2,17]],1);
   if(k===2)pair([[-41,8,6,26],[-8,8,7,37],[51,2,1,30]],1);
   if(k===3)pair([[-64,.1,.2,36],[-38,6,4,18],[45,1,1,9]],3);
   if(k===4)for(let s of sign){
    hull([[-68,3,3,s*33],[-49,11,8,s*36],[-24,11,7,s*38],[24,6,5,s*30],[55,.2,.1,s*20]],1);
    for(let j=0;j<6;j++){
     let x=-54+j*11,z=s*(36-j*2);
     box(2,x,7,z,9,4,6);guns(x,9,z,.86)
    }
   }
   if(k===0||k===5)pair([[-72,.1,.1,W+12],[-44,7,3,W-3],[2,.2,.2,12]],3);
   for(let s of sign){
    for(let j=0;j<3;j++)jet(-62,s*H*.29,s*W*(j*.205+.1),Math.min(H*.3,W*.095));
    for(let j=0;j<5;j++){
     let x=-38+j*14;
     guns(x,H*(.82-j*.088),s*W*(.62-.08*j),1-j*.08)
    }
   }
   for(let j=0;j<(k===4?5:k===0?1:3);j++){
    let y=H+j*2.65,w=W*(.52-.075*j);
    hull([[-54+j*3,w*.8,2,0,y],[-41+j*3,w,2,0,y],[53-j*18,.4,.22,0,y-4]],j===2?3:1)
   }
   if(k!==0)city(-35,H+(k===4?11:6),0,k===4?11:6);
   if(k===1)pair([[-34,5,7,14,-9],[1,6,6,11,-8],[28,1,2,8,-4]],3)
  }
 }
 if(f===3){
  if(home){
   ball(2,[0,0,0],26,42,24,36);
   for(let j=0;j<9;j++){
    let a=j*T/9;
    curve(0,t=>P(13+38*S(t*T/2),a+.83*t,-60+118*t),t=>.25+6*S(t*T/2),56,12);
    curve(4,t=>P(14+44*S(t*T/2),a+.83*t,-60+118*t),.48,56);
    curve(1,t=>P(24+40*t,a+.75*t,10-32*t*t),t=>7*(1-t)+.05,24,10)
   }
  }else{
   let W=[9,19,13,11,23,15][k],L=[43,32,62,77,70,25][k],Z=[30,29,44,21,47,45][k];
   hull([[-57,1,1],[-39,W*.74,8],[-13,W,12],[12,W*.79,9],[L-10,.19,.22]]);
   for(let s of sign){
    let path=[[-62,1,1,6*s,-4],[-32,7,7,s*W],[-6,9,7,s*Z*.77,3],[17,6,5,s*Z,5],[L,0.3,.24,s*Z*.48,1]];
    hull(path);
    let h=k===1?-13:12;
    if(k===1||k===4||k===5)hull([[-53,1,1,6*s],[-22,8,7,s*W,h],[-4,8,6,s*Z*.51,h*1.52],[31,.13,.13,Z*.95*s,h*1.4]],1);
    if(k===5)hull([[-73,.18,.18,s*44],[-33,5,6,s*26],[-9,3,3,s*8]]);
    for(let j=0;j<10;j++){
     let x=-41+5*j,d=Math.sin((j+1)*T/23);
     curve(j%3?0:3,t=>[x+13*t-5*S(t*T/2),(3+11*d)*C(t*T/2),s*(W*.52+(W*.52+5)*S(t*T/2))],t=>.33+1.48*S(t*T/2),24,8);
     ball(5,[x,7+d*4,s*W*.58],.88,.76,.74,8)
    }
    let pt=t=>[9+(L-10)*t,5.15-3.85*t,s*Z*(.96-.49*t+.115*S(t*T/2))];
    curve(4,pt,t=>.85-.75*t,28,6)
   }
   ball(1,[-10,9,0],19,7,8,32);ball(4,[-3,12,0],10,4.6,3.8,24);
   for(let i=0;i<7;i++)curve(2,t=>[-13+3*i+2*S(t*T/2),12+5*S(t*T/2),5*C(t*T/2)],.41,18);
   if(k===2)for(let s of sign)curve(1,t=>[-19+41*t,13*S(t*T/2),s*(21+36*S(t*T/2))],t=>.16+3*S(t*T/2),40,9);
   if(k===1)ball(1,[-21,-9,0],32,18,21,36);
   if(k===4)for(let s of sign){
    for(let i=0;i<4;i++){
     let z=s*(13+i*6);
     curve(1,t=>[-37+81*t,-12*S(t*T/2)-i, z*(1+.21*S(t*T))],t=>.2+4*S(t*T/2),34,10)
    }
    hull([[-69,.3,.2,29*s,7],[-39,9,9,25*s,9],[-4,10,7,20*s,14],[18,1,1,s*10,3]],1)
   }
   if(k===3)hull([[0,5,4],[71,4,4],[88,.13,.15]],1)
  }
 }
 if(f===4){
  function motor(x,z,y,r,l){
   hull([[x,r,r,z,y],[x+l*.24,r*1.18,r*1.21,z,y],[x+l*.8,r*.92,r*.92,z,y],[x+l,r*.21,r*.23,z,y]],1,1,true);
   jet(x,y,z,r*.88);
   for(let i=0;i<6;i++){
    let X=x+l*(.08+i*.1);
    rod(i===2?3:2,[X,y,z],[X+1.4,y,z],r*(1.21-i*.034),r*(1.22-i*.034),14)
   }
   rod(4,[x,y+r*1.12,z],[x+l*.7,y+r,z],.57)
  }
  if(home){
   hull([[-65,5,6],[-34,18,22],[19,16,20],[64,7,12]],1);
   for(let i=0;i<7;i++){
    let x=-48+i*16,s=i%2?1:-1;
    box(2,x,0,0,6,8,89);
    for(let q of sign){
     motor(x-6,q*39,0,6,20);box(0,x,0,q*24,10,13,15);
     for(let j=0;j<4;j++)box(3,x+3*j-4,7,q*24,1,1,11)
    }
    city(x,19,s*6,6)
   }
   city(-8,26,0,14)
  }else{
   let w=[6,10,13,8,21,8][k],z=[14,20,27,16,30,23][k];
   hull([[-47,w,6],[-18,w*1.2,8],[31,w*.72,6],[68,1,1]]);
   let motors=[
    [[-63,14,1,6,40],[-63,-14,1,6,40]],
    [[-50,16,1,10,50],[-55,-14,1,7,56],[-53,0,-10,7,57]],
    [[-61,26,3,9,47],[-38,-18,-3,7,65]],
    [[-72,17,6,8,96],[-72,-17,-6,8,96]],
    [[-67,29,0,11,80],[-67,-29,0,11,80],[-64,7,14,8,52],[-64,-7,14,8,52],[-60,0,-11,12,69]],
    [[-65,22,-6,11,72],[-48,-12,3,5,30]]
   ][k];
   for(let [x,Z,Y,r,l] of motors){
    box(2,x+l*.62,Y*.5,Z*.5,l*.49,6,Math.abs(Z)+3);
    motor(x,Z,Y,r,l);
    for(let j=0;j<6;j++)box(0,x+l*.32+j*2.4,Y*.5+3.2,Z*.5,1.6,.65,Math.abs(Z)*.77)
   }
   if(k===0||k===2||k===5)pair([[-52,.22,.1,z+19,-6],[-13,7,3,z,0],[19,2,2,4]],0);
   if(k===3)for(let s of sign)hull([[-40,1,1,s*17],[4,6,5,s*18],[44,4,3,s*18],[70,.3,.16,s*14]],1);
   if(k===5)belt(27,4,2,3,1.43,2,.28);
   if(k===4)for(let s of sign){
    hull([[-36,5,5,s*22],[-3,9,5,s*27],[38,6,5,s*24],[57,.1,.1,s*16]],3);
    for(let i=0;i<4;i++)guns(i*9-4,5,s*24,.86);
    rod(2,[-24,7,s*24],[12,8,s*44],3,1);
    jet(-51,0,s*27,9)
   }
   if(k===1||k===4)for(let s of sign)for(let j=0;j<5;j++){
    let x=-9+j*8;box(0,x,-6,s*w,7.5,12,7);box(3,x,-5,s*(w+3.6),2,8,.3)
   }
   if(k===5||k===2)hull([[-32,4,4,-18],[-11,7,6,-27],[46,6,4,-24],[65,1,.3,-21]],3);
   if(k===5||k===2)box(2,4,0,-14,10,6,23);
   ball(2,[24,6,0],14,5.2,5.6);ball(3,[24,7,0],10,4.7,4.7);
   if(big)city(-3,9,0,6);
   for(let s of sign){guns(9,6,w*.79*s,.87);rod(2,[26,0,s*5],[72,0,s*5],1.2);rod(5,[72,0,5*s],[73,0,5*s],.73)}
  }
 }
 if(f===5){
  function vane(x,z,y,h,l,s){
   let B=[[0,0],[.76,.25],[1,.68],[.52,1],[.18,.91],[-.19,.47],[-.19,.16]];
   let p=(u,v,w)=>[x+l*(u-.33),y+s*h*v,z+w];
   for(let j=0;j<B.length;j++){
    let a=B[j],b=B[(j+1)%B.length];
    for(let q of sign){
     tri(j%3?0:1,p(...a,0),p(...b,0),p(.36,.37,q*5));
     rod(3,p(...a,0),p(.36,.37,q*5),.25)
    }
    rod(j%2?4:3,p(...a,0),p(...b,0),.51);
    if(D)for(let i=1;i<9;i++){
     let t=i/9;
     rod(i%4?2:5,mix(p(...a,0),p(.36,.37,5),t),mix(p(...b,0),p(.36,.37,5),t),.11)
    }
   }
  }
  if(home){
   belt(44,0,4,1,T/4);belt(40,0,2,3,T/4);
   for(let s of sign)for(let q of sign){
    vane(-8,q*21,0,56,51,s);rod(0,[0,0,0],[0,0,q*26],6)
   }
   hull([[-62,.1,.1],[-21,15,12],[31,12,11],[63,.1,.1]]);
   ball(4,[0,0,0],15,17,18)
  }else{
   let H=[26,33,39,43,56,32][k],w=[6,10,8,7,14,9][k];
   hull([[-58,3,4],[-30,w,9],[21,w*.78,8],[71,.2,.2]]);
   for(let s of sign){
    vane(k===2?s*17:-18,0,0,H,k===4?64:40,s);
    if(k===1||k===4||k===5)vane(12,s*6,0,H*.67,31,s);
    let Z=[19,12,31,14,29,34][k];
    hull([[-48,.12,.15,Z*s,-3],[-11,5,4,s*Z*.68,-2],[21,4,3,s*6],[52,.2,.1,s*5]],1);
    if(k===5||k===2)vane(-22,s*Z*.74,0,21,32,s);
    if(k===4||k===3)hull([[-43,4,5,0,s*11],[-9,6,7,0,s*13],[42,3,5,0,s*11],[72,.2,.2,0,s*8]]);
    if(k===0)rod(4,[0,0,0],[67,0,0],.43)
   }
   jet(-52,0,0,4);
   if(k===1)pair([[-34,2,2,3],[-8,7,8,18],[15,4,5,21],[30,.1,.1,5]],1);
   if(k===4){
    pair([[-42,1,1,4],[-18,6,4,22],[27,4,3,28],[43,.1,.1,12]]);
    for(let s of sign)for(let t of sign)rod(3,[-14,0,20*s],[0,t*30,0],1.5,.62)
   }
   if(k===5)belt(29,0,2,3,0,3,.15);
   for(let j=0;j<12;j++){
    let x=-30+j*5;rod(j%4?2:5,[x,-4,w*.88],[x,4,w*.88],.49)
   }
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
