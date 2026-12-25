const palette=['d8e4f5','193884','263045','ce8b37','148bb9','59ecff','ffcb72','382339','663450','f6d5a3','94dc16','507710','cc4dff','524d50','777075','373339','bc2731','e99932','363947','f5ddad','091b24','497183','872f23'];
const slots=[0,1,3,1,5,4,4,0,3,1,4,5,4,6,6,6,1,1,3,0,3,5,1];
function geometry(marrow,detail=true){
const groups=palette.map(()=>[]),T=Math.PI*2,C=Math.cos,S=Math.sin,P=(r,a,y)=>[r*C(a),y,r*S(a)],add=(p,q)=>p.map((v,i)=>v+q[i]),mul=(p,k)=>p.map(v=>v*k),sub=(p,q)=>add(p,mul(q,-1)),cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x],unit=p=>mul(p,1/(Math.hypot(...p)||1));
let seed=85;function rnd(){seed=seed*16807%2147483647;return seed/2147483647}
function tri(m,a,b,c){let n=unit(cross(sub(b,a),sub(c,a)));if(Math.hypot(...n)>.9)for(let p of [a,b,c])groups[m].push(...p,...n)}
function quad(m,a,b,c,d){tri(m,a,b,c);tri(m,a,c,d)}
function skin(m,rows,cap=true){let n=rows[0].length;for(let i=1;i<rows.length;i++){let a=rows[i-1],b=rows[i];for(let j=0;j<n;j++){let k=(j+1)%n;quad(m,a[j],a[k],b[k],b[j])}}
if(cap)for(let i=1;i<n-1;i++){let a=rows[0],b=rows.at(-1);tri(m,a[0],a[i+1],a[i]);tri(m,b[0],b[i],b[i+1])}}
const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
function tube(m,path,n=detail?10:5){let u;skin(m,path.map(([p,r],i)=>{let t=unit(sub(path[Math.min(i+1,path.length-1)][0],path[Math.max(0,i-1)][0]));if(!u)u=Math.abs(t[1])>.9?[1,0,0]:[0,1,0];let v=unit(cross(t,u));u=cross(v,t);return seq(n,j=>add(p,add(mul(u,r*C(T*j/n)),mul(v,r*S(T*j/n))))) }))}
function tower(m,r,a,profile,n=detail?40:12){tube(m,profile.map(([y,w])=>[P(r,a,y),w]),n)}
function arc(m,r,y,w,h,a=0,b=T,n=Math.ceil((b-a)*(detail?24:8))){skin(m,seq(n+1,i=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([x,z])=>P(r+x*w/2,a+(b-a)*i/n,y+z*h/2))),b-a<T-.001)}
function spoke(m,a,profile){skin(m,profile.map(([r,y,w,h])=>[[1,1],[1,-1],[-1,-1],[-1,1]].map(([x,z])=>add(P(r,a,y+x*h),P(z*w,a+T/4,0)))))}
if(marrow===2){
  // Port Ransom. The gap between rocks stays open beneath the market.
  const iron=18,red=16,brass=17,bone=19,ink=20;
  const bar=(m,a,b,r=.26,n=detail?6:4)=>tube(m,[[a,r],[b,r]],n);
  function box(m,x,y,z,w,h,d){
    skin(m,[-1,1].map(k=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*w/2,y+j*h/2,z+k*d/2])));
  }
  function rock(x,y,z,w,h,d,key){
    let n=w<10?9:detail?36:13,l=w<10?6:detail?21:9;
    skin(13,seq(l+1,j=>seq(n,i=>{
      let a=T*i/n+.14*S(j*5),b=Math.PI*(j/l-.5),f=C(b);
      let r=f*(1+.11*S(5*a+3*b+key)+.08*C(4*a-7*b)+.18*(rnd()-.5));
      return [x+w*(r*C(a)+.13*S(3*b)),y+h*(S(b)+f*.09*(rnd()-.5)),z+d*r*S(a)]
    })));
  }
  function dome(x,y,z,r){
    const n=detail?24:10;
    const shell=(m,p)=>tube(m,p.map(([h,w])=>[[x,y+h*r,z],w*r]),n);
    shell(iron,[[-.65,1.1],[.1,1.1],[.23,1]]);
    shell(6,[[.09,1.11],[.16,1.11]]);
    shell(21,seq(9,i=>[.22+.89*S(i*T/32),C(i*T/32)]));
    shell(brass,[[.22,1.04],[.29,1.04]]);
    if(detail)for(let i=0;i<12;i++)tube(iron,seq(9,j=>[add([x,y,z],P(r*C(j*T/32),i*T/12,r*(.22+.89*S(j*T/32)))),.17]),4);
    bar(brass,[x,y+r,z],[x,y+1.42*r,z],.32)
  }
  function dock(x,y,z,r,sign){
    const point=(u,v,k)=>[x+r*u,y+r*v,z+sign*k*r];
    const ring=(m,a,b,w)=>tube(m,[[point(0,0,a),r*w],[point(0,0,b),r*w]],detail?16:8);
    ring(iron,-1.65,0,1.16);ring(red,0,.18,1.1);ring(brass,.18,.22,1);
    ring(5,.22,.234,.91);ring(ink,.235,.24,.84);
    for(let i=0;i<8;i++){
      let a=i*T/8;bar(iron,point(.95*C(a),.95*S(a),.3),point(1.18*C(a),1.18*S(a),.3),r*.075,5);
    }
    box(iron,...point(0,-.47,.68),1.55*r,.13*r,1.35*r);
    for(let s of [-1,1])box(5,...point(s*.7,-.39,.77),.32,.22,r);
    if(detail){
      for(let i=0;i<24;i++){
        let a=i*T/24;
        bar(i%3?iron:brass,point(1.05*C(a),1.05*S(a),.19),point(1.14*C(a),1.14*S(a),-.48),r*.052,5);
        box(6,...point(1.06*C(a),1.06*S(a),.22),.48,.48,.45);
      }
      for(let j=-2;j<=2;j++)box(j===2?5:4,...point(0,j*.21,.26),r*(1.3-.09*j*j),.24,.22);
      tube(bone,[[point(0,-.22,.45),r*.2],[point(0,-.22,1),r*.21],[point(0,-.22,1.5),.3]],6);
      box(red,...point(0,-.24,.73),r*.91,.85,r*.4)
    }
  }
  function crane(x,y,z,s){
    box(iron,x,y,z,6,5,6);
    for(let i of [-1,1])bar(brass,[x+i*1.4,y,z],[x+i*1.4,y+22,z],.56);
    for(let i=0;i<6;i++)bar(brass,[x-1.4,y+3*i,z],[x+1.4,y+3*i+3,z]);
    let tip=[x+23*s,y+25,z];
    box(brass,x-3*s,y+18,z,7,4,5);
    for(let j of [0,3])bar(brass,[x,y+18+j,z],tip,.46);
    if(detail)for(let i=0;i<10;i++)bar(brass,[x+s*2.3*i,y+18+.7*i,z],[x+s*2.3*(i+1),y+21+.4*(i+1),z]);
    bar(iron,[x,y+18,z],[x,y+29,z],.45);bar(iron,[x,y+29,z],tip,.16);
    bar(iron,tip,add(tip,[0,-13,0]),.15);box(red,...add(tip,[0,-14,0]),4,3,3);
  }
  function sail(x,y,z,s,k){
    const pt=(u,v)=>[x+s*k*(u*29+v*3),y-k*(v*19+6*u-2*S(u*3.14)),z+k*(5*S(u*3.14)+2*S(v*3.14))];
    bar(iron,[x,y-42*k,z],[x,y+3,z],.6);
    bar(brass,pt(0,0),pt(1,0),.31);
    for(let i=0;i<12;i++)for(let j=0;j<6;j++){
      let u=i/12,v=j/6,a=u+1/12,b=v+1/6;
      quad(i===9&&j===4?22:red,pt(u,v),pt(a,v),pt(a,b),pt(u,b));
    }
    for(let v of [0,1])tube(brass,seq(13,i=>[pt(i/12,v),.18]),4);
    for(let t of [-1,1]){
      let mark=(u,v)=>add(pt(.5+t*u,v),[0,0,.45]);
      tube(bone,seq(10,i=>[mark(-.21+i*.047,.82-i*.066),.47*k]),5);
      tube(bone,seq(9,i=>[mark(.17+.07*C(i*.52),.27-.1*S(i*.52)),.43*k]),5);
    }
  }
  for(let s of [-1,1]){
    let x=58*s,y=s<0?29:21;
    seed=s+207;
    rock(x,-8,0,36,y+13,36,s);
    rock(x-s*6,-31,1,26,27,22,3*s);
    if(detail)for(let i=0;i<20;i++){
      let a=T*i/20;rock(x+29*C(a),-18+16*rnd(),29*S(a),5,5+rnd()*7,5,i);
    }
    seed=917+s;
    box(iron,x,y-3,0,46,6,36);
    dome(x-7*s,y,3,10);dome(x+10*s,y,-5,7);
    crane(x-17*s,y,-11,-s);
    dock(x,y-23,41,12,1);dock(x-7*s,y-42,39,7,1);dock(x,y-24,-41,10,-1);
    for(let i=0;i<12;i++){
      let a=i*T/12,b=x+21*C(a),c=17*S(a),h=4+7*rnd();
      box(i%3?iron:red,b,y,c,6,h,6);
      box(6,b,y+h*.27,c,6.12,.51,6.12);
      if(detail)bar(i%2?brass:iron,[b,y,c],[b,y+h+9*rnd(),c],.31);
    }
    if(detail)for(let j=0;j<14;j++){
      let u=x-19+j*2.9;
      bar(iron,[u,y-8,22],[u,y-2,16],.48);
      box(iron,u,y-6,22,2.8,3,4);
      box(6,u,y-5,24.05,1.9,.45,.2);
      if(j%4===0)bar(brass,[u,y-6,22],[u,y-13,35],.36);
    }
    if(detail)for(let i=0;i<75;i++){
      let a=T*i/75,b=x+25*C(a),c=21*S(a),h=y-7+8*rnd();
      box(i%4?iron:22,b,h,c,3,5,3);box(6,b,h+1,c,3.1,.5,3.1)
    }
  }
  sail(-68,65,12,1,1.13);sail(69,48,15,1,.85);sail(39,26,23,1,.67);
  // Modular pressure tunnel above a suspended bazaar
  bar(iron,[-55,19,-6],[55,19,-6],7,12);
  for(let i=-6;i<=6;i++){
    let x=i*7;
    bar([red,18,bone,22][(i+8)%4],[x-3.2,19,-6],[x+3.2,19,-6],7.4,12);
    box(iron,x,25,-6,6,4,6);box(6,x,26,-6,6.1,.48,6.1);
    if(detail)for(let j of [-1,1])for(let k=-2;k<=2;k++)box(6,x+k,19,-6+j*7.45,.61,.56,.25);
  }
  for(let j of [-1,1]){
    tube(iron,seq(33,i=>[[i*2.5-40,13-17*S(i*T/64),j*12],.38]),5);
    for(let i=-3;i<=3;i++)bar(iron,[i*10,13-17*C(i*T/16),j*12],[i*10,-13,j*12],.2);
  }
  for(let j=-2;j<=2;j++){
    let z=7*j,y=-10-j*2;
    box(iron,0,y,z,82,4,7);box(6,0,y,z+3.55,80,.45,.18);
    for(let i=-4;i<=4;i++){
      let x=i*8,peak=y+7+2.8*(.5+.5*S(i*17+j*7));
      box(22,x,y+3,z,6,3,5);box(6,x,y+4,z,6.1,1.25,5.1);
      for(let s of [-1,1])quad([red,22,brass,22,red][(i+2*j+10)%5],[x-4,y+6,z+s*3],[x+4,y+6,z+s*3],[x+3,peak,z],[x-3,peak,z]);
      if(detail)for(let s of [-1,1])bar(iron,[x+s*3,y+2,z],[x+s*3,peak,z],.13);
    }
  }
  return groups
}

if(!marrow){
arc(2,87,0,21,8);arc(4,78,4,6,6);arc(5,76,6.9,1,.5);
for(let i=0;i<(detail?72:24);i++){let d=T/(detail?72:24),a=i*d,b=a+d*.978;
arc(i%12===0?1:0,91,4,14,3,a,b,4);arc(0,89,-4,18,2,a,b,4);
arc(3,87,5.6,6,.5,a,b,4);
if(detail){arc(1,94,5.55,1.4,.3,a,b,4);arc(0,78,6,7,.65,a,a+.007,1);arc(0,75,4,1,5,a,a+.007,1);
for(let j=0;j<6;j++){let t=a+j*d/6;arc(2,87,5.88,6,.1,t,t+.0015,1);arc(j%3?6:5,97.58,-.4,.26,.65,t,t+.008,1)}
if(i%3===0){tower(0,91,a,[[5,2],[7,1.5],[8,.8]],8);tower(2,91,a,[[8,.2],[10+rnd()*5,.05]],5)}
}}
for(let i=0;i<3;i++){let a=i*T/3;
spoke(0,a,[[12,1,16,5],[32,1,8,3],[58,0,5,2],[78,1,10,4],[94,2,8,4]]);
spoke(1,a,[[18,6,5,.4],[40,3.6,2,.5],[59,2,1,.4],[88,6,3,.5]]);
for(let s of [-1,1])tube(0,seq(19,j=>{let t=j/18;return [P(3+28*(1-t)**3,a+s*.24,5+62*t),.12+3*(1-t)]}));
tower(0,83,a,[[4,7],[7,6],[9,4],[10,2]],12);
}
tower(0,0,0,[[-39,.2],[-19,5],[-7,16],[-5,22],[4,22],[7,19],[10,18],[13,11],[25,7],[57,2],[78,.08]]);
for(let [y,r] of [[-9,15],[6,21],[10,18],[14,11],[22,8],[37,5]]){arc(3,r,y,1.7,1);arc(4,r,y-1.4,1.6,1.5)}
if(detail)for(let i=0;i<60;i++){let a=i*T/60;arc(6,21.92,0,.4,1,a,a+.06,2);tower(1,17,a,[[10,.7],[11+rnd()*4,.18]],5);if(i%5===0)tower(3,5,a,[[22,1.1],[43+rnd()*21,.05]],6)}
}else{
tower(11,0,0,[[-69,.2],[-32,10],[2,18],[39,10],[60,.1]]);
for(let j=-3;j<=3;j++){let y=j*14,r=18-Math.abs(j)*2.7;tower(10,0,0,seq(11,k=>[y-10+2*k,r*(.44+.63*S(Math.PI*k/10))]),detail?24:9)}
for(let i=0;i<10;i++){let a=i*T/10;
tube(7,seq(27,j=>{let t=j/26;return [P(2+18*S(Math.PI*t),a+.55*S(7*t),-71+130*t),.3+3.5*S(Math.PI*t)]}));
if(i%2===0)tube(9,seq(17,j=>{let t=j/16;return [P(16+9*S(t*2.8),a+.4*t,29+45*t),6*(1-t)**1.4+.04]}));
}
if(detail)for(let i=0;i<5;i++){
let a=T*i/5;
for(let j=0;j<6;j++)tube(8,seq(15,k=>{let t=k/14;return [P(17+4*S(Math.PI*t),a+t*1.26,-35+j*13+10*t),1.1]}),6)
tower(7,22,a,[[24,5],[32,5],[45,2],[59,.1]],9)
}
for(let k=0;k<2;k++){
let R=k?92:73,y=k?-5:11;
arc(7,R,y,5,3);arc(8,R+2,y,1,1);
for(let i=0;i<5;i++){let a=(i+k*.5)*T/5;
tube(7,seq(21,j=>{let t=j/20;return [P(12+(R-12)*t,a+.27*S(t*3.14),y+(k?-1:1)*23*(1-t)**3),3+9*(1-t)**3]}));
tower(12,R,a,[[y-9,7],[y-8,7]],9);tower(7,R,a,[[y-20,.1],[y-8,7],[y,10],[y+5,6],[y+18,.15]],9);

for(let s=-1;s<=1;s++)tube(s?8:10,seq(10,j=>[P(R+4*S(j*.5)+j*.65,a+s*.045+j*.009,y-6-j*3),1.2-.12*j]),6);
}
if(detail)for(let i=0;i<120;i++){let a=i*T/120,h=3+rnd()**3*14;tower(7,R,a,[[y-h,.04],[y,1.8],[y+h*.65,.05]],5);arc(i%7?6:12,R+2.6,y,.4,.45,a,a+.016,1)}
}
if(detail)for(let i=0;i<40;i++){let a=T*i/65,r=23+rnd()*10,h=rnd()*31+12;
if(i%8>3)continue; tower(7,r,a,[[-h,.05],[-6,3],[9,3],[h,.07]],6);
for(let j=0;j<9;j++)tower(j%5?6:12,r+3,a,[[-6+j*1.8,.35],[-5.5+j*1.8,.35]],4)}
}
return groups}
function stationMesh(marrow,detail=true,scale=1){let g=geometry(marrow,detail),data=new Float32Array(g.reduce((n,b)=>n+b.length/6*7,0)),k=0;g.forEach((b,m)=>{for(let i=0;i<b.length;i+=6)data.set([b[i]*scale,b[i+1]*scale,b[i+2]*scale,...b.slice(i+3,i+6),slots[m]],k),k+=7});return {data,engines:[]}}
if(typeof module!=='undefined')module.exports={geometry,palette,stationMesh};
