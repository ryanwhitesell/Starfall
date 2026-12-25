const shipNames=['Equinox','Breakwater','Parallax','Orchard','Far Meridian','Resolute','Spine Regent','Vesper Maw','Threefold Hymn','Gall Orchard','Blind Witness','Crown of Ash','Crooked Mile','Gatecrasher','Split Decision','Dead Letter','Prize Court','Last Dividend',"Splinter", "Reliquary", "Aperture", "Resonance", "Cairn", "Eclipse", "Skimmer", "Inkheart", "Clasp", "Ribbon", "Undertow", "Pearlmother", "Vigil", "Censer", "Anvil", "Pilgrim", "Basilica", "Aureole"];
function buildFleet(id,D,{groups,seq,skin,tube,line,quad,add,mul,cable}){
 const F=Math.floor(id/6),K=id%6,T=2*Math.PI,S=Math.sin,C=Math.cos;
 const sides=[-1,1],metal=[0,7,18,35,39,46][F],accent=[1,8,16,36,41,43][F],lamp=[5,12,6,37,42,45][F];
 let seed=id+671;function rand(){return (seed=seed*16807%2147483647)/2147483647}
 function box(m,x,y,z,w,h,d){
  skin(m,[-1,1].map(k=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*w/2,y+j*h/2,z+k*d/2])))
 }
 function stem(m,x,y,z,h,r,tip=r,n=12){tube(m,[[[x,y,z],r],[[x,y+h,z],tip]],D?n:6)}
 function pipe(m,fn,r,n=20,q=7){let l=D?n:Math.ceil(n/3);tube(m,seq(l+1,i=>[fn(i/l),typeof r==='function'?r(i/l):r]),D?q:4)}
 function egg(m,x,y,z,w,h,d){
  let n=D?24:10,l=D?14:6;
  skin(m,seq(l+1,j=>seq(n,i=>{let a=T*i/n,b=T*(j/l-.5)*.4995;return [x+w*S(b*.5),y+h*C(a)*C(b*.5),z+d*S(a)*C(b*.5)]})))
 }
 // Stations along the keel store X, half beam, half height, lateral offset and deck elevation.
 function hull(rows,base=metal,mode=F){
  const steps=D?Math.max(12,Math.floor((rows.at(-1)[0]-rows[0][0])/3)):rows.length-1;
  function sample(u){
   let x=rows[0][0]*(1-u)+rows.at(-1)[0]*u,j=1;
   while(j<rows.length-1&&rows[j][0]<x)j++;
   let a=rows[j-1],b=rows[j],t=(x-a[0])/(b[0]-a[0]);
   return seq(5,k=>(a[k]||0)*(1-t)+(b[k]||0)*t)
  }
  let profile=mode===1?seq(D?24:10,i=>[C(T*i/(D?24:10)),S(T*i/(D?24:10))]):[[1,-.52],[1,.52],[.67,.91],[.3,1],[-.33,1],[-.76,.8],[-1,.43],[-1,-.43],[-.76,-.8],[-.33,-1],[.3,-1],[.67,-.91]];
  let at=(u,v,h=1)=>{let [x,w,r,z,y]=sample(u);return [x,y+r*h,z+w*v]};
  skin(base,(D?seq(steps+1,i=>sample(i/steps)):rows).map(([x,w,r,z=0,y=0])=>profile.map(([h,v])=>[x,y+h*r,z+v*w])));
  if(!D)return;
  for(let s of sides){
   if(mode===1){
    for(let j=0;j<4;j++){
     let a=.32+j*.72;
     pipe(j===2?11:8,t=>at(t,s*1.015*S(a+.16*S(14*t)),1.015*C(a+.16*S(14*t))),t=>.09+.4*S(t*T/2),steps,5)
    }
    continue
   }
   for(let i=0;i<steps;i++){
    let a=(i+.02)/steps,b=(i+.98)/steps,[x,w,r,z,y]=sample((a+b)/2);
    if(w<1.25)continue;
    for(let k of [1,-1]){
      let m=mode===0?(F>=3?(i%11===2?2:metal):(i%11===2?23:0)):[18,32,22,28,18,32,16,26][Math.floor(rand()*8)];
      for(let [v,q,h,p,c] of [[.01,.49,1.025,1.025,m],[.53,.68,1.02,.9,mode===0?accent:2],[.7,.91,.88,.672,m],[.92,1.008,.65,.32,mode===0?(F>=3?accent:23):28]]){
       let points=[at(a,s*v,k*h),at(a,s*q,k*p),at(b,s*q,k*p),at(b,s*v,k*h)];
       if(s*k<0)points.reverse();quad(c,...points)
      }
    }
    quad(2,at(a,s*1.01,-.32),at(a,s*1.01,.32),at(b,s*1.01,.32),at(b,s*1.01,-.32));
    for(let j=0;j<3;j++){
     let u=(i+.2+j*.29)/steps;
     if(rand()>.18)quad(j===2&&i%6===0?5:6,at(u,s*1.023,-.115),at(u,s*1.023,.115),at(u+.15/steps,s*1.023,.115),at(u+.15/steps,s*1.023,-.115));
    }
    // Recessed service decks and hardpoints on the hull shoulders.
    if(w>4&&r>2){
      for(let k of sides){
        let [X,Y,Z]=at((a+b)/2,s*.79,k*.84);
        let anchor=(along,up,out)=>[X+along,Y+k*up,Z+s*out];
        let W=Math.min(2.15,w*.15);
        box(2,X,Y,Z,2.94,1.08,W);
        if(i%8<3){
          box(mode?28:23,X,Y+k*.64,Z,2.75,.41,W);
          for(let q=-1;q<=1;q++)box(32,X+q*.78,Y+k*.91,Z,.28,.19,W*.88)
        }else if(i%8===4){
          stem(2,X,Y,Z,1.35*k,W*.48,W*.48,10);
          stem(mode?17:29,X,Y+k*1.35,Z,.3*k,W*.47,W*.29,10);
          stem(6,X,Y+k*1.65,Z,.18*k,.18,.18,6);
        }else{
          for(let q of sides)line(q<0?32:mode?26:3,anchor(-1.52,.6,q*W*.24),anchor(1.52,.6,q*W*.24),.17,5);
        }
        if(i%9===0)line(2,at(a,s*.13,k*1.036),at(a,s*.54,k*1.036),.12)
        if(mode===2&&i%3===1){
          let [A,B,H]=at(a,s*.34,k*1.03);
          box(2,A,B,H,3.9,1.6,w*.25);
          box(i%2?22:32,A,B+k*.95,H,3.64,.58,w*.22);
          for(let q of sides)box(6,A+q*.79,B+k*.85,H,.64,.32,w*.26)
        }
      }
      for(let k of sides){
        line(mode?32:29,at(a,s*1.015,k*.265),at(b,s*1.015,k*.265),.23,6);
        if(i%3===0)line(18,at(a,s*1.012,-.36),at(a,s*1.012,.36),.39,6)
      }
    }
    if(mode===2&&i%2===0)box(2,x,y+r+.23,z+s*w*.34,1.5,.62,w*.25);
   }
   pipe(mode===0?(F>=3?accent:3):26,t=>at(t,s*.91,.69),.18,steps,5)
  }
 }
 function drive(x,y,z,r){
  let p=(m,a,b,w,v=w)=>tube(m,[[[x+a*r,y,z],r*w],[[x+b*r,y,z],r*v]],D?24:9);
  p(2,-1,2,1.05,.85);p(metal,-.6,1.4,1.13,1.22);p(5,-1.04,-1,.82);p(31,-1.07,-1.04,.49);
  if(!D)return;
  for(let i=0;i<6;i++)p(i===2?5:33,-.94+i*.32,-.85+i*.32,1.12+i*.028);
  for(let i=0;i<18;i++){
   let a=T*i/18;
   line(i%3?metal:accent,[x-r,y+r*C(a),z+r*S(a)],[x+r,y+1.25*r*C(a),z+1.25*r*S(a)],.26,5)
  }
 }
 function gun(x,y,z,k=1){
  let p=(a,b,c)=>[x+k*a,y+k*b,z+k*c];
  stem(2,x,y-2*k,z,k*3,3.6*k,3.9*k,16);
  stem(accent,x,y+k,z,.45*k,3.65*k);
  stem(metal,x,y+1.45*k,z,2.2*k,3.6*k,2.35*k,12);
  for(let s of sides){
   line(2,p(1,2.6,s),p(10,2.6,s),k*.54,8);
   line(F===1?9:32,p(1,2.6,s),p(5.5,2.6,s),k*.82,8);
   line(lamp,p(9.7,2.6,s),p(10.35,2.6,s),k*.6,7);
   if(D)for(let j=0;j<5;j++)line(33,p(3+j,2.6,s),p(3.24+j,2.6,s),k*(j<3?.91:.63),9)
  }
  if(D)for(let i=0;i<12;i++)box(i%4?6:lamp,...p(3.76*C(i*T/12),.55,3.76*S(i*T/12)),.38*k,.32*k,.38*k)
 }
 function bridge(x,y,z,r){
  for(let i=0;i<3;i++){
   let h=y+r*i*.42,w=r*(1-i*.21);
   stem(2,x,h-r*.32,z,r*.54,w,w*1.1,24);
   stem(F?28:4,x,h+r*.21,z,r*.13,w*1.1,w,24);
   stem(metal,x,h+r*.34,z,r*.12,w*1.04,w*.94,24);
   if(D)for(let j=0;j<36;j++){
    let a=j*T/36;
    box(j%5?6:5,x+1.086*w*C(a),h+.27*r,z+1.086*w*S(a),.38,.38,.38)
   }
  }
  if(D)for(let j=0;j<16;j++){
   let a=T*j/16;
   let pos=(w,h)=>[x+r*w*C(a),y+r*h,z+r*w*S(a)];
   line(F?17:23,pos(1.23,-.6),pos(.53,1.2),.34,6);
   if(j%2===0){
     let [X,Y,Z]=pos(.49,1.21);
     stem(2,X,Y,Z,r*.56,.51,.18);stem(6,X,Y+r*.56,Z,.3,.18)
   }
  }
  for(let i=-2;i<=2;i++){
   let h=r*(2.6-.36*Math.abs(i));
   stem(2,x,y+r,z+i*r*.17,h-r,.32,.08);stem(6,x,y+h,z+i*r*.17,.37,.14)
  }
 }
 function glass(x,y,z,w,h,d){
  egg(3,x,y-.6,z,w*1.05,h,d*1.05);egg(4,x,y,z,w,h,d);
  if(D)for(let s of sides){
   pipe(3,t=>[x+w*C(T*t/2),y+h*.44*S(T*t/2),z+s*d*.94*S(T*t/2)],.41,32,6);
   for(let i=0;i<24;i++){
    let a=(i+.5)*T/48;
    stem(i%3?24:27,x+w*C(a),y+h*.44*S(a),z+s*d*.93*S(a),.65+rand()*1.3,.58,.17,5);
   }
  }
  if(!D)return;
  for(let i=-7;i<=7;i++){
   let t=i/8,b=Math.sqrt(1-t*t);
   pipe(29,u=>[x+w*t,y+1.02*h*b*S(u*T/2),z+1.02*d*b*C(u*T/2)],.17,16,5)
  }
  for(let i=0;i<44;i++){
   let a=T*i/44;stem(i%3?24:27,x+w*.89*C(a),y+h*.4,z+d*.89*S(a),1+rand(),.59,.1,5)
  }
 }
 function solar(x,y,z,w,d,angle=0){
  const pt=(a,b,h)=>[x+a*C(angle)-b*S(angle),y+h,z+a*S(angle)+b*C(angle)];
  quad(3,pt(-w,-d,0),pt(-w,d,0),pt(w,d,0),pt(w,-d,0));
  if(D){
   for(let i=-10;i<=10;i++)line(i%5?28:2,pt(i*w/10,-d,.06),pt(i*w/10,d,.06),.075);
   for(let i=-3;i<=3;i++)line(2,pt(-w,i*d/3,.07),pt(w,i*d/3,.07),.106)
  }
 }
 if(F===0){
  if(K===0){
    hull([[-84,15,8],[-57,17,11],[-22,12,9],[1,10,7],[54,5,4],[96,.18,.15]]);
    for(let j=0;j<8;j++){
      let a=T*j/8;
      let p=(x,r)=>[x,r*C(a),r*S(a)];
      tube(0,[[p(-37,5),3.6],[p(-23,17),1.74],[p(-20,30),1.1]],8);
      line(3,p(-20,30),p(-1,4),.65);
      if(D)line(5,p(-23,16),p(-19,30),.21);
    }
    for(let j=0;j<3;j++){
      let X=-24+j*4;
      pipe(j===1?3:0,t=>[X,33*C(t*T),33*S(t*T)],j===1?3:2,96,10);
      if(D)for(let i=0;i<72;i++){
        let a=i*T/72;
        line(i%4?1:3,[X-2,35*C(a),35*S(a)],[X+2,35*C(a),35*S(a)],.45);
        line(5,[X-1,30.9*C(a),30.9*S(a)],[X+1,30.9*C(a),30.9*S(a)],.22)
      }
    }
    for(let s of sides)hull([[-86,.3,.25,26*s],[-66,7,3,17*s],[-37,3,2,10*s]]);
    bridge(-48,10,0,7);gun(9,7,0);gun(44,5,0,.76)
  }
  if(K===1){
    hull([[-84,13,8],[-46,16,9],[-8,28,11],[33,40,9],[60,32,6],[94,.2,.2]]);
    for(let s of sides){
      hull([[-22,.2,.2,48*s],[2,10,4,42*s],[28,20,7,31*s],[55,17,6,24*s],[81,.2,.2,6*s]]);
      solar(28,7.2,39*s,14,4,-s*.25);
      for(let i=0;i<4;i++)gun(4+13*i,8,(32-i*4)*s,.87)
    }
    glass(-3,9,0,28,7,13);bridge(-39,9,0,7)
  }
  if(K===2){
    hull([[-83,18,9],[-61,26,9],[-46,22,7],[-34,1,1]]);
    for(let s of sides){
      hull([[-77,4,4,14*s],[-48,13,8,21*s],[-18,11,7,23*s],[45,7,4,23*s],[95,.13,.12,23*s]]);
      solar(-5,7.3,23*s,13,3);glass(-47,7,18*s,14,4,7);
      for(let x of [-29,18,50])gun(x,x<0?8:x<30?6:4,23*s,.78)
    }
    bridge(-60,9,0,6)
  }
  if(K===3){
    hull([[-84,15,9],[-38,26,12],[-10,39,11],[22,31,9],[93,.15,.2]]);
    for(let s of sides){
      hull([[-72,.2,.15,48*s],[-39,11,5,37*s],[-14,16,9,29*s],[28,12,7,19*s],[72,.2,.2,6*s]]);
      glass(-5,9,22*s,32,8,13);
      gun(31,7,15*s,.75)
    }
    bridge(-43,11,0,9);gun(50,5,0)
  }
  if(K===4){
    hull([[-84,13,8],[-38,14,9],[2,12,7],[94,.17,.14]]);
    for(let s of sides){
      hull([[-37,.3,.3,8*s],[-22,31,5,27*s],[-8,32,6,30*s],[4,24,4,28*s],[19,.2,.2,8*s]]);
      glass(-11,5,s*34,10,5,25);
      stem(3,-11,0,s*59,7,4,2);gun(-10,6,s*56,.62);gun(19,6,s*6,.71)
    }
    bridge(-11,8,0,10)
  }
  if(K===5){
    hull([[-85,24,10],[-55,37,12],[6,28,10],[95,.21,.23]]);
    for(let s of sides){
      hull([[-68,13,5,20*s],[-20,13,6,15*s],[55,.3,.2,8*s]]);
      solar(-47,11.8,s*22,16,6,-s*.16);
      for(let i=0;i<4;i++)gun(-53+i*21,10-i*.95,(30-i*4)*s,.87)
    }
    for(let i=0;i<3;i++){let x=-41+i*39,y=13-3*i;stem(0,x,y-7,0,7,17-i*3,11-i*2,8);gun(x,y,0,2.2-i*.31)}
  }
  if(D){
   for(let i of sides){
    const width=[10,9,11,10,9,16][K];
    hull([[-84,2,2,i*width,4],[-69,3.6,2.7,i*width,8],[-47,2.7,1.5,i*width,9],[-35,.24,.15,i*width,7]],23);
    for(let j=0;j<7;j++){
      box(2,-72+j*3,10,i*width,2.4,.9,3.6);
      box(j%4?3:5,-72+j*3,10.52,i*width,1.9,.2,3.1);
    }
    if(K!==2){
     let start=[10,31,0,23,16,22][K],H=[7,10,0,9,6,8][K];
     hull([[start,2,1,i*3,H],[start+19,2,1.24,i*3,H*.79],[81,.18,.16,i,1.15]],23);
     line(5,[start,H+.6,i*3],[80,1.52,i],.23,6)
    }
   }
  }
  for(let i=-1;i<=1;i++)drive(-85,0,10*i,4.65);
  if(D)for(let s of sides)for(let i=0;i<22;i++){
    let x=-75+1.25*i;box(23,x,-6,6*s,.74,3,3);
    box(5,x,-7.6,6*s,.57,.25,1)
  }
 }
 if(F===1){
  function horn(x,y,z,dx,dy,dz,r,bend=0){
   let at=t=>[x+t*dx,y+t*dy+S(t*T/2)*r*.9,z+t*dz+bend*S(t*T/2)];
   pipe(9,at,t=>.065+r*(1-t)**1.36,21,10);
   pipe(7,t=>at(t*.31),t=>r*(1.26-.74*t),10,8);
   if(D)for(let j=2;j<=8;j++){
    let a=j/11;line(j%3?28:8,at(a),at(a+.009),r*(1-a)**1.36*1.06+.09,10)
   }
  }
  function cyst(x,y,z,w,h,d){
   egg(11,x,y,z,w,h,d);egg(10,x,y+.19*h,z,w*.91,h*.96,d*.94);
   for(let s of sides){
    pipe(7,t=>[x+w*C(T*t/2),y+h*.58*S(T*t/2),z+s*d*S(T*t/2)],.88);
    if(D)for(let j=0;j<6;j++){
      let a=j*.258+.14;
      pipe(j%2?11:7,t=>{
        let b=a+.23*S(t*8+j);
        return [x+w*.94*C(T*t/2),y+h*(.2+1.003*S(t*T/2)*C(b)),z+s*d*S(t*T/2)*S(b)]
      },j%2?.32:.65,21,5)
    }
   }
  }
  // Swept exoskeletons follow each independent rail, including the ventral surface.
  function ribs(x0,x1,z,w,h,n){
   for(let j=0;j<n;j++){
    let t=(j+.5)/n,x=x0+(x1-x0)*t,k=.62+.38*S(t*T/2);
    for(let s of sides){
     let path=u=>[x-w*.42*S(u*T/2)+w*.26*u,h*k*C(u*T/2),z+s*w*k*S(u*T/2)];
     pipe(7,path,u=>.33+1.85*S(u*T/2),21,8);
     if(D){
      pipe(8,u=>add(path(u),[.85,0,s*1.45*S(u*T/2)]),.39,21,5);
      for(let m=1;m<8;m++)line(m%4?6:12,add(path(m/9),[1.8,0,0]),add(path(m/9),[2.32,0,0]),.18,5)
     }
     if(j%2===0)horn(x-w*.41,0,z+s*w*k,10,3,s*6,1.9,2*s)
    }
   }
  }
  if(K===0){
    hull([[-84,14,8],[-54,21,13],[-24,18,13],[12,14,10],[53,9,7],[75,1,1]]);
    ribs(-79,63,0,22,15,17);
    for(let i=0;i<5;i++){
      let x=-63+i*23;
      cyst(x,9,0,10,6,8);
      horn(x,10,-8,18,14,-31+i*4,6,-7)
    }
    for(let s of sides){horn(47,0,s*6,45,1,s*15,8,9*s);gun(31,8,s*6)}
    gun(66,3,0,1.23)
  }
  if(K===1){
    hull([[-84,16,8],[-55,26,14],[-28,25,12],[-14,1,1]]);
    for(let s of sides){
      hull([[-68,5,4,12*s],[-39,15,11,25*s],[-8,13,10,37*s],[32,12,9,42*s],[64,5,6,34*s],[81,1,1,25*s]]);
      horn(40,0,42*s,51,0,-24*s,9,6*s);
      for(let i=0;i<7;i++){
       let x=-43+i*14,z=s*(42-.0038*(x-24)**2);
       cyst(x,8,z,7.5,6,6);horn(x,4,z+s*7,13,3,s*9,2.8,3*s);gun(x,4,z-s*11,.58)
      }
      ribs(-7,40,40*s,13,11,6)
    }
    cyst(-47,12,0,16,9,11)
  }
  if(K===2){
    hull([[-84,20,10],[-54,36,13],[-29,23,10],[-18,2,2]]);
    for(let i=-1;i<=1;i++){
      let z=i*29;
      hull([[-65,6,6,z*.7],[-38,11,9,z],[6,7,6,z],[64,4,4,z],[88,.25,.1,z]]);
      ribs(-39,51,z,8,7,9);horn(49,0,z,i?36:46,0,0,5);
      for(let j=0;j<3;j++)gun(-23+j*30,8-j*1.64,z,.81);
      cyst(-48,10,z*.78,12,7,8)
    }
  }
  if(K===3){
    hull([[-84,16,8],[-57,33,15],[-16,42,18],[34,38,16],[68,23,11],[92,1,1]]);
    for(let s of sides){
      for(let i=0;i<6;i++){
       let x=-56+i*20,z=s*(17+4*S(i*.61));
       cyst(x,10,z,12,13,12);
       horn(x,6,z*1.74,17,8,12*s,4,4*s);
       gun(x,16,s*4,.8)
      }
      horn(48,5,28*s,43,1,-18*s,6,6*s)
    }
    ribs(-75,79,0,43,25,13)
  }
  if(K===4){
    hull([[-84,13,9],[-45,14,11],[-12,26,15],[15,20,13],[41,9,8],[96,.15,.14]]);
    cyst(-9,5,0,25,19,19);cyst(-9,-12,0,20,9,14);
    for(let s of sides){
     for(let j=0;j<4;j++)pipe(j%2?8:7,t=>[-55+113*t,1+j*2,s*(8+S(t*T/2)*(16-j))],t=>.3+3.2*S(t*T/2),40,9);
     horn(-37,5,s*17,12,10,16*s,4,6*s);gun(34,7,s*6,.8)
    }
    ribs(-78,-38,0,15,12,6);ribs(32,77,0,9,8,6)
  }
  if(K===5){
    hull([[-84,21,9],[-57,34,16],[-23,38,19],[31,25,15],[92,.2,.2]]);
    for(let j=0;j<5;j++){
     let x=-59+23*j,k=1-Math.abs(j-1)*.12;
     horn(x,7,-18,18,29*k,-39*k,10*k,-10*k);
     horn(x,3,19,12,6,32*k,6*k,8*k);
     cyst(x,15*k,0,13,8,10);
     for(let s of sides)gun(x,13*k,19*s,1.03)
    }
    ribs(-78,57,0,39,20,18);horn(47,1,0,50,2,0,7)
  }
  for(let i=-1;i<=1;i++)drive(-85,0,11*i,5);
  for(let j=0;j<6;j++)for(let s of sides){
    let x=-80+j*4;
    horn(x,3,11*s,7,8,10*s,2.6,3*s);
    if(D)pipe(8,t=>[x+13*t,-4-10*S(t*T/2),s*(10+3*S(t*T))],.26,17,4)
  }
 }
 if(F===2){
  function rig(x,y,z,k){
   let at=(u,v)=>[x+k*(26*u+2*v),y+k*(23-16*v-6*u+1.6*S(u*T/2)),z+k*(4*S(u*T/2)+.49*S(u*T*4)+v*.5)];
   line(18,[x,y-5,z],[x,y+27*k,z],.69,8);
   for(let v of [0,1])pipe(17,t=>at(t,v),.18,24,4);
   let n=D?24:6;
   for(let i=0;i<n;i++)for(let j=0;j<6;j++){
    let a=i/n,b=(i+1)/n,u=j/6,v=(j+1)/6;
    quad((j*7+i)%13<3?30:16,at(a,u),at(a,v),at(b,v),at(b,u))
   }
   for(let s of sides){
    let pt=t=>add(at(.5+s*.23*t,.5+t*.32),[0,0,.55]);
    pipe(19,t=>pt(2*t-1),.41*k,25,6);
    pipe(19,t=>add(at(.5+s*(.16+.071*C(4*t)),.18-.1*S(4*t)),[0,0,.55]),.4*k);
    cable([x,y+26*k,z],[x-8,y,z+s*10],1,.12);
   }
   cable(at(1,0),[x+30*k,y,z],1,.18);
   if(D)for(let j=0;j<=8;j++)pipe(28,t=>at(j/8,t),.076,9,4)
  }
  function derrick(x,y,z,k){
   let p=(a,b,c=0)=>[x+k*a,y+k*b,z+k*c];
   stem(2,x,y-3,z,6,3,3);box(17,...p(0,5),5,5,4);
   for(let s of sides){
    line(17,p(0,5,s),p(0,18,s),.51);line(17,p(0,15,s),p(19,21,s),.37);
    line(17,p(0,18,s),p(19,21,s),.37)
   }
   for(let i=0;i<9;i++)line(17,p(i*2,15+i*.63),p(i*2+2,18+(i+1)*.315),.24);
   line(33,p(19,21),p(19,6),.18);box(16,...p(19,5),3.5,3,3)
  }
  function cargo(x,y,z,n){
    for(let i=0;i<n;i++){
      let X=x+i*6.5;
      box(2,X,y,z,6.4,4,7);
      box([22,16,18,26,32][i%5],X,y+.65,z,6.1,4,6.9);
      if(D)for(let j=-2;j<=2;j++){
        box(2,X+j*1.14,y+.6,z,.13,4.34,7.24);
        box(6,X+j*1.14,y+1.55,z,.44,.46,7.29)
      }
    }
  }
  function dome(x,y,z,r){
    egg(3,x,y,z,r,r*.82,r);egg(21,x,y+.45,z,r,r*.84,r);
    for(let i=0;i<(D?16:6);i++){
     let a=T*i/(D?16:6);
     pipe(18,t=>[x+r*C(a)*C(t*T/4),y+.55+r*.85*S(t*T/4),z+r*S(a)*C(t*T/4)],.24,12,4)
    }
    stem(6,x,y,z,1,r*1.03,r*1.03,24);stem(17,x,y+1,z,.8,r*1.03,r*1.03,24)
  }
  if(K===0){
   hull([[-83,16,10],[-48,23,13],[-14,13,11],[59,11,9],[80,5,5]]);
   hull([[-76,3,5,11],[-57,12,7,25],[-31,9,7,37],[10,8,6,41],[27,6,5,41]]);
   cargo(-9,12,0,10);bridge(-60,13,0,8);dome(-32,11,9,9);
   rig(-49,14,-9,1.47);derrick(-9,12,-7,.88);
   for(let s of sides){gun(66,8,s*5);line(2,[66,5,s*4],[92,5,s*4],1.3,8);line(33,[18,0,41+s*2],[46,0,41+s*2],1.3,9)}
   gun(-9,7,40,1.6);dome(-27,6,36,6)
  }
  if(K===1){
   hull([[-84,19,10],[-57,31,14],[31,39,15],[68,38,16],[82,33,10]]);
   for(let i=-4;i<=4;i++){
    let z=i*8;
    hull([[50,3.9,14,z],[76,3.9,18,z],[88,3.9,13,z,-6],[92,3.8,4,z,-16]],i%3?32:28);
    for(let j=0;j<4;j++)box(j%2?17:2,84+j*1.5,1-j*4,z,3,3.8,7)
   }
   for(let s of sides){cargo(-44,13,s*24,14);for(let i=0;i<3;i++)gun(-22+i*28,16,14*s,1.6)}
   rig(-61,13,-11,1.38);bridge(-48,15,6,11);gun(49,17,0,1.9)
  }
  if(K===2||K===4){
    hull([[-84,17,10],[-62,30,11],[-41,26,8],[-33,1,1]]);
    for(let s of sides){
     let z=s*(K===2?25:34);
     hull(K===2?[[-73,6,5,15*s],[-45,14,10,z],[55,12,9,z],[87,4,4,z]]:[[-71,7,6,14*s],[-43,11,8,28*s],[9,8,7,38*s],[46,7,6,36*s],[62,5,4,32*s]]);
     if(K===2){
      for(let j=0;j<3;j++){gun(-29+j*43,10,z,1.08);cargo(-18+j*43,9,z,3)}
      rig(-57,11,z,.82);
      for(let x of [10,46])line(33,[x,0,0],[x,0,z],.8)
     }else{
      derrick(-28,10,z,.95);cargo(-8,7,z,7);gun(36,7,z,1);
      hull([[46,6,6,s*36],[65,8,7,s*32],[78,6,6,s*21],[84,.2,.2,s*12]],26);
      for(let i=0;i<5;i++)line(19,[56+i*4,0,s*(29-i*2)],[57+i*4,0,s*(23-i*2)],1.46,5);
      stem(17,59,-7,s*33,14,5,5);
     }
    }
    bridge(-65,12,0,9);dome(-44,10,0,9);if(K===4)rig(-55,16,-4,1.22)
  }
  if(K===3){
    hull([[-84,16,9],[-54,27,11],[5,24,8],[94,.16,.15]]);
    for(let s of sides){
     hull([[-78,.2,.2,39*s],[-31,16,6,20*s],[35,6,4,12*s],[71,.1,.1,6*s]],22);
     hull([[-70,1,1,22*s,7],[-32,9,3,18*s,9],[22,.1,.2,6*s,7]],16);
     line(17,[7,5,10*s],[85,1,2*s],.52);gun(-27,12,18*s,.86);gun(12,8,11*s,.82)
    }
    bridge(-53,10,0,5);rig(-39,12,0,.6);line(33,[-4,7,0],[93,0,0],1.18,10)
  }
  if(K===5){
   hull([[-84,24,12],[-53,34,16],[26,36,14],[68,22,10],[91,2,2]]);
   for(let s of sides){
     cargo(-60,10,31*s,15);
     for(let j=0;j<4;j++)gun(-39+j*29,15-j*.7,(24-j*2)*s,1.48);
     dome(-48,15,s*11,8)
   }
   bridge(-58,16,0,9);rig(-41,19,-3,1.28);gun(8,16,0,2.22);gun(57,12,0,1.77)
  }
  for(let i=-1;i<=1;i++)drive(-85,0,11*i,5);
  if(D)for(let s of sides){
    // Aft service gantries, tanks, conduits and navigation lamps
    for(let j=0;j<5;j++){
      let X=-73+j*3.4,Z=s*(13+.55*j),H=[12,13,11,10,10,15][K];
      stem(18,X,H-7,Z,9,1.48,1.44);
      stem(j%2?22:26,X,H+2,Z,2+j*.58,1.4,1.34);
      stem(33,X,H+4+j*.58,Z,.63,1.52);
      stem(6,X,H+4.64+j*.58,Z,.19,.72);
      for(let a=0;a<3;a++)stem(17,X,H-2+a*2,Z,.3,1.56)
    }
    let hh=[12,15,11,10,10,15][K];
    cable([-74,hh+4,13*s],[-36,hh,8*s],2,.28,17);
    if(K===1||K===5){
      dome(-15,15,s*8,5);
      for(let j=0;j<5;j++){
       let x=-46+18*j;
       box(2,x,3,33*s,13,6,5);
       for(let q=0;q<4;q++){
        line(32,[x-5+q*3,3,33*s],[x-5+q*3,3,41*s],.83,8);
        line(17,[x-5+q*3,3,40*s],[x-5+q*3,3,40.4*s],1,8)
       }
      }
    }
    for(let j=0;j<5;j++)cable([-79,-6,10*s],[-42,-7,(14+j)*s],7+j,.28,j%2?28:2);
    cargo(-76,-9,s*9,5)
  }
 }
 // The three hostile fleets share ship scale, +X bow and +Y dorsal axes.
 if(F>=3){
  const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  function pathPoint(points,t){
   const u=t*(points.length-1),i=Math.min(points.length-2,Math.floor(u));
   let [a,b,c,d]=[-1,0,1,2].map(k=>points[Math.max(0,Math.min(points.length-1,i+k))]);
   let v=u-i;
   return b.map((x,j)=>x+.5*v*(c[j]-a[j]+v*(2*a[j]-5*x+4*c[j]-d[j]+v*(3*x-a[j]-3*c[j]+d[j]))))
  }
  function curve(m,pts,n=32,q=9){
   let l=D?n:Math.ceil(n/3);
   tube(m,seq(l+1,i=>{let a=pathPoint(pts,i/l);return [a.slice(0,3),Math.max(.045,a[3])]}),D?q:5)
  }
  function trail(m,fn,n,r){
   for(let i=0;i<n;i++){let p=fn((i+.5)/n);line(m,p,add(p,[.33,0,0]),r,5)}
  }
  function engines(count,span,r,x=-83){
   for(let i=0;i<count;i++){
    let z=span*(i/(count-1)-.5);
    drive(x,0,z,r);
    for(let s of sides)curve(metal,[[x-r,0,z+s*r,.45],[x+7,s*r,z+s*r,1.5],[x+26,0,z*.7,.15]],16)
   }
  }
  if(F===3){
   // Faceted crystals in copper sockets, with independent satellite shards.
   function crystal(x,y,z,r,h){
    let at=(i,v,w)=>[x+r*w*C(i*T/6),y+v*h,z+r*w*S(i*T/6)];
    for(let i=0;i<6;i++){
     let j=i+1,a=at(i,0,1),b=at(j,0,1);
     for(let s of sides){
      let c=at(i+.43,.54*s,.62),d=at(j+.43,.54*s,.62),p=at(i,s,.012);
      quad(i%3===1?37:38,a,b,d,c);quad(i%2?38:37,c,d,p,p);
      if(D&&r>1){line(29,a,c,.095);line(37,c,p,.093);line(36,a,b,.19)}
     }
    }
   }
   function spar(a,b,w,h){
    let [x,y,z]=a,[X,Y,Z]=b,L=Math.hypot(X-x,Z-z),dx=(z-Z)/L,dz=(X-x)/L;
    function pt(t,v,k){return add(mix(a,b,t),[v*w*dx,k*h,v*w*dz])}
    skin(35,[0,1].map(t=>[[.74,1],[1,.48],[1,-.48],[.74,-1],[-.74,-1],[-1,-.48],[-1,.48],[-.74,1]].map(([v,k])=>pt(t,v,k))));
    for(let s of sides)for(let k of sides){
     line(36,pt(0,s*.79,k),pt(1,s*.79,k),.47,6);
     if(!D)continue;
     let n=Math.ceil(L/5);
     for(let j=0;j<n;j++){
      let u=(j+.035)/n,v=(j+.965)/n;
      quad(j%4===0?2:35,pt(u,0,k*1.01),pt(v,0,k*1.01),pt(v,.7*s,k*1.01),pt(u,.7*s,k*1.01));
      line(36,pt(u,0,k*1.025),pt(v,.69*s,k*1.025),.135);
      line(j%3?38:37,pt(u,s*1.01,k*.28),pt(v,s*1.01,k*.28),.16,5);
      line(28,pt(u,s*.75,k),pt(u,s*1.02,0),.31);
      if(j%3===0)line(37,pt(u,s*.55,k*1.06),pt((u+v)/2,s*.55,k*1.06),.17)
     }
    }
   }
   function rail(rows){
    hull(rows,35,0);
    for(let i=1;i<rows.length;i++)for(let s of sides){
     let p=([x,w,h,z=0,y=0])=>[x,y+.72*h,z+s*.83*w];
     line(36,p(rows[i-1]),p(rows[i]),.45,6)
    }
   }
   function altar(x,y,z,r){
    stem(35,x,y-r*.62,z,r*.64,r*1.48,r*1.31,6);
    stem(36,x,y,z,r*.14,r*1.41,r*1.32,6);crystal(x,y+r*.63,z,r*.74,r*1.49);
    if(D)for(let j=0;j<3;j++){
     pipe(j===1?37:36,t=>[x+r*(1.16+.1*j)*C(t*T),y+r*(.18+.12*j),z+r*(1.16+.1*j)*S(t*T)],.22,36,5)
    }
    for(let j=0;j<6;j++){
     let a=j*T/6,pt=(w,h)=>[x+r*w*C(a),y+r*h,z+r*w*S(a)];
     line(36,pt(1.24,0),pt(.88,1.08),.49,6);
     if(D)for(let i=0;i<7;i++)line(i%3?38:37,pt(1.3-i*.05,i*.15),pt(1.35-i*.05,i*.15),.23)
    }
   }
   engines(3,21,4.6);
   if(D)for(let s of sides){
    for(let j=0;j<6;j++){
     let x=-80+j*3;
     box(36,x,7.9,s*7,1.8,.85,8);box(37,x,8.37,s*7,.68,.17,5)
    }
    line(36,[-81,8,s*12],[-53,11,s*13],.56)
   }
   if(K===0||K===5){
    rail([[-83,15,8],[-55,21,10],[-22,12,8],[38,7,5],[97,.18,.15]]);
    altar(-32,8,0,12);
    for(let s of sides){
     spar([-67,1,s*11],[-29,3,s*27],3,3);spar([-29,3,s*27],[12,1,s*6],3,3);
     if(K===0){
      rail([[-55,.2,.2,36*s],[-29,6,4,24*s],[3,.2,.2,16*s]]);
      spar([-23,2,10*s],[84,1,s*2],2,2);
      for(let j=0;j<13;j++){let x=-50+j*9,z=s*(20+10*S(j*4)-j*.55);crystal(x,10+5*S(j*7),z,1.2,2.7);line(36,[x-3,10+5*S(j*7),z],[x+4,10+5*S(j*7),z],.45)}
     }
     gun(16,6,6*s,.74)
    }
    if(K===5)for(let j=0;j<6;j++){
     let at=(t,r,h=0)=>[-11+r*C((j+t)*T/6+.2),h,r*S((j+t)*T/6+.2)];
     for(let i=0;i<6;i++){
      let a=i*.14,b=a+.14;
      spar(at(a,51),at(b,51),5.4,4);
      crystal(...at((a+b)/2,44),2.4,5);
      line(37,at(a,55,4.2),at(b,55,4.2),.25)
     }
     crystal(...at(.92,51),2,5)
    }
   }
   if(K===1){
    rail([[-83,14,7],[-42,29,9],[-10,33,11],[34,21,8],[94,.2,.2]]);
    for(let s of sides){
     spar([-72,4,10*s],[-16,5,41*s],4,4);
     spar([-16,5,41*s],[76,2,6*s],4,4);
     spar([-61,9,0],[-13,12,24*s],2.4,2);spar([-13,12,24*s],[53,7,0],2.4,2);
     gun(-39,10,19*s);gun(24,9,17*s);
     for(let i=0;i<5;i++)crystal(-28+13*i,13,s*9,3.9,6+4*S(i*.9))
    }
    altar(-9,11,0,10)
   }
   if(K===2||K===3){
    rail([[-83,17,8],[-58,24,10],[-38,15,7],[-29,.2,.2]]);
    for(let s of sides){
     let z=(K===2?41:25)*s;
     spar([-75,0,10*s],[-48,0,z],6,6);
     if(K===2){
      spar([-48,0,z],[89,0,0],5,5);
      spar([-48,0,z],[-44,0,0],3,4);
      gun(5,5,z*.62);gun(40,5,z*.36,.75)
     }else{
      rail([[-61,3,4,z],[-38,9,7,z],[48,6,5,z],[95,.14,.14,z]]);
      spar([-44,0,z*.73],[69,0,z*.88],1.32,2);
      for(let x of [-21,12,44])gun(x,6,z,.83)
     }
    }
    if(K===2){
     rail([[-55,9,8],[-19,7,6],[15,2,2]]);
     altar(-16,6,0,5);
     for(let i=0;i<8;i++)box(i%3?36:37,-4+i*3,4,0,1.1,3,8);
     for(let s of sides)line(36,[-17,4,3*s],[29,4,3*s],1.3,8)
    }
    altar(-52,9,0,11)
   }
   if(K===4){
    rail([[-84,18,9],[-43,44,14],[27,42,12],[95,.2,.2]]);
    for(let j=0;j<6;j++){
     let w=44-j*6.5,y=10+j*7;
     let pts=[[-17-w*1.31,y,0],[-14,y,w],[w*1.6-6,y,0],[-14,y,-w]];
     skin(35,[[-4,1],[3,.9]].map(([h,k])=>pts.map(([x,_,z])=>[x*k,y+h,z*k])));
     for(let i=0;i<4;i++){
      let a=pts[i],b=pts[(i+1)%4];
      spar(a,b,1.9,1.7);if(D)trail(37,t=>add(mix(a,b,t),[0,2,0]),14,.35)
     }
     for(let s of sides){crystal(-14,y+4,w*s,3,6);if(j<3)gun(14,y+4,w*s*.57)}
    }
    altar(-12,48,0,6)
   }
  }
  if(F===4){
   function fin(root,tip,s){
    let pt=(u,v)=>{let [x,y,z]=mix(pathPoint(root,u),pathPoint(tip,u),v);return [x,y+S(v*T/2)*(4+2*S(21*u))+v*v*1.7*S(44*u),s*z]};
    let n=D?52:12,l=D?13:4;
    for(let i=0;i<n;i++){
     let u=i/n,t=(i+1)/n;
     for(let j=0;j<l;j++){
      let v=j/l,w=(j+1)/l;
      quad(j===l-1?41:j<l*.3?39:40,pt(u,v),pt(t,v),pt(t,w),pt(u,w))
     }
    }
    for(let j=0;j<=12;j++){
     let u=j/12;
     pipe(j%3?41:47,v=>pt(u,v),v=>.09+.68*(1-v),22,5);
     if(D){
      for(let b of [-1,1])pipe(41,v=>pt(Math.min(1,Math.max(0,u+.036*v*b)),.37+.63*v),.14,12,4);
      trail(42,t=>pt(u,.46+.51*t),9,.32)
     }
    }
    pipe(42,t=>pt(t,.995),.19,52,5);pipe(39,t=>pt(t,.03),.84,50,6)
   }
   function body(rows){
    hull(rows,40,1);
    for(let s of sides){
     for(let i=1;i<rows.length;i++){
      let a=rows[i-1],b=rows[i];
      for(let k of [1,-1]){
       let at=(t,v)=>{let [x,w,h,z=0,y=0]=mix(a,b,t);return [x,y+k*h*C(v)*1.035,(z||0)+s*w*S(v)*1.035]};
       for(let j=0;j<8;j++){
        let u=j/8,v=(j+1)/8;
        quad(j<4?39:41,at(u,0),at(u,.8),at(v,.8),at(v,0));
        if(D){
         let point=t=>at(u+t*.115,1.05+.31*S(t*T/2));
         pipe(39,point,.49,9,5);line(42,at(u,1.19),at(u+.041,1.19),.38,5)
        }
       }
       if(D)for(let j=0;j<4;j++){
        const u=j/4;
        pipe(47,t=>at(u+.1*S(t*T/2),t*.8),.19,12,4);
        for(let v of [.26,.45,.68])line(42,at(u+.074,v),at(u+.092,v),.31,6)
       }
       pipe(47,t=>at(t,.8),.72);
       pipe(41,t=>at(t,1.52),.53)
      }
     }
    }
   }
   function pearl(x,y,z,r){
    egg(41,x,y,z,r*1.1,r,r);
    egg(42,x,y+r*.38,z,r*.76,r*.72,r*.76);
    for(let i=0;i<8;i++){
     let a=i*T/8;
     pipe(39,t=>[x+r*C(a+t*.57)*C(t*1.4),y+r*S(1.4*t),z+r*S(a+t*.57)*C(t*1.4)],t=>.12+.49*(1-t),12,5)
    }
   }
   function whisker(x,y,z,dx,dy,dz,r,phase){
    let at=t=>[x+dx*t,y+dy*t+(2+r)*S(8*t+phase)*t,z+dz*t+5*S(7*t+phase)*t];
    pipe(39,at,t=>.08+r*(1-t)**1.5,40,9);
    if(D)for(let j=0;j<24;j++){
     let t=j/24,R=r*(1-t)**1.5;
     line(j%3?42:41,add(at(t),[0,R,0]),add(at(t+.013),[0,R,0]),.12+R*.15,6)
    }
   }
   engines(3,19,4.5);
   if(K===0||K===4){
    body(K===0?[[-84,14,7],[-55,9,7],[-19,16,10],[23,13,9],[62,6,4],[96,.1,.1]]:[[-84,15,8],[-52,22,11],[-8,36,15],[44,24,10],[85,2,1]]);
    for(let s of sides){
     if(K===0){
      fin([[-45,2,8],[-18,6,11],[18,4,10],[46,2,7]],[[-63,0,59],[-23,9,51],[9,10,33],[46,2,7]],s);
      fin([[-81,1,8],[-58,3,6],[-41,2,9]],[[-90,5,34],[-72,3,26],[-41,2,9]],s);
     }else{
      fin([[-66,3,10],[-30,8,15],[23,10,18],[78,1,3]],[[-79,7,57],[-40,14,55],[26,7,42],[78,1,3]],s);
      for(let j=0;j<11;j++)whisker(22+j*5,4,s*(21-1.93*j),-28,-21-j*.9,4*s,.89,j)
      gun(6,14,s*13,1.2)
     }
     for(let j=0;j<5;j++)pearl(-48+j*19,7,s*(K?21:8),K?4:2.9)
    }
   }
   if(K===1){
    body([[-84,16,8],[-44,34,19],[0,37,22],[32,20,14],[45,9,7]]);
    for(let s of sides){
     fin([[-79,3,7],[-33,13,19],[21,11,13]],[[-86,11,36],[-38,14,49],[28,6,15]],s);
     pearl(23,12,s*15,7);
     for(let j=0;j<5;j++)whisker(30,j*4-8,s*(4+j*2),56+8*S(j*3),j*7-18,s*(j*5+5),3.7,j+s);
     for(let j=0;j<4;j++)pearl(-51+j*18,-7,28*s,7)
    }
    for(let j=0;j<8;j++)pipe(47,t=>[-62+j*10+7*S(t*T/2),21*S(t*T/2),32*C(t*T/2)],.73)
   }
   if(K===2){
    body([[-83,16,9],[-48,33,17],[-11,36,18],[26,17,10],[46,1,1]]);
    for(let s of sides){
     for(let i=0;i<4;i++){
      let x=-62+i*17;
      curve(39,[[x,2,19*s,6],[x-5,1,38*s,5],[x+6,-6,47*s,3],[x+16,-16,48*s,.1]]);
      pearl(x,-1,38*s,3)
     }
     curve(39,[[-9,1,21*s,8],[25,2,33*s,9],[62,0,30*s,6],[91,1,9*s,.1]]);
     curve(47,[[20,0,32*s,7],[49,1,18*s,4],[66,0,11*s,.1]]);
     for(let i=0;i<10;i++){
      let x=32+i*4.6,z=s*(31-.013*(x-38)**2);
      line(41,[x,1,z],[x+3,1,z-6*s],1.51,6);
      pearl(x,4,z+1*s,2.3)
     }
    }
    for(let j=0;j<3;j++)gun(-53+32*j,17,0,1.55)
   }
   if(K===3){
    const spine=[[-83,0,0,12],[-62,0,0,12],[-44,4,-17,11],[-14,7,-24,10],[32,1,-10,7],[93,0,-3,.1]];
    curve(39,spine,80,18);
    for(let s of sides){
     if(s===1)fin([[-61,2,4],[-42,4,16],[-12,7,23],[65,3,5]],[[-58,6,36],[-17,14,48],[26,7,27],[65,3,5]],-1);
     if(s===1)curve(40,[[-70,0,0,9],[-50,-3,23,9],[-11,-5,33,6],[24,-3,27,4],[53,1,35,.13]]);
     for(let j=0;j<7;j++)whisker(20,0,-13+s*j,-13-6*j,-11,s*10,1,j);
     for(let j=0;j<13;j++){
      let [x,y,z,r]=pathPoint(spine,j/15);
      pearl(x,y+r*.65,z+s*r*.67,r*.24);
      pipe(41,t=>[x+3*S(t*T/2),y+r*S(t*T/2),z+s*r*C(t*T/2)],.46,18)
     }
    }
    fin([[-68,0,0],[-45,0,20],[-10,1,28],[47,0,34]],[[-49,1,41],[-16,7,48],[16,9,40],[47,0,34]],1)
   }
   if(K===5){
    body([[-84,15,8],[-47,27,14],[-8,30,13],[45,15,9],[94,.2,.15]]);
    for(let s of sides){
     fin([[-75,0,9],[-20,7,20],[50,4,12]],[[-60,-6,47],[-9,6,45],[50,4,12]],s);
     for(let j=0;j<5;j++)pearl(-55+j*21,3,s*(26-j),5);
     for(let j=0;j<4;j++)whisker(39,0,9*s,36,-11,s*(j*4),1.4,j)
    }
    let at=(t,a)=>{let r=3+30*t,b=t*T*1.86+.6,w=2+12*t;return [-18+C(b)*(r+w*C(a)),19+w*S(a),S(b)*(r+w*C(a))]};
    let N=D?180:55,M=D?28:10;
    skin(39,seq(N+1,i=>seq(M,j=>at(i/N,j*T/M))));
    for(let i=0;i<42;i++){
     let t=i/42;
     pipe(i%4?47:41,u=>at(t+.009*S(u*T),u*T),.16+.54*t,30,5);
     if(D)pipe(42,u=>at(t+.006,u*T*.5),.15,16,4)
    }
    pearl(-18,22,0,4)
   }
  }
  if(F===5){
   // Vaulted aisles, lancet windows, flying buttresses and suspended censers.
   function lancet(x,y,z,w,h,s){
    let a=[x-w,y,z],b=[x+w,y,z],p=[x-w,y+h*.67,z],q=[x+w,y+h*.67,z],r=[x,y+h,z];
    quad(44,a,b,q,p);quad(44,p,q,r,r);
    line(43,a,p,.2);line(43,b,q,.2);
    for(let v of sides){
     let at=t=>[x+v*w*(1-t*t),y+h*(.67+.33*t),z+s*.09];
     pipe(43,at,.21,7,4);
     if(D)line(45,[x+v*w*.48,y+h*.1,z+s*.13],[x+v*w*.48,y+h*.65,z+s*.13],.13)
    }
    line(43,[x,y,z+s*.16],r,.14)
   }
   function chapel(x,y,z,L,w,h,count){
    box(46,x,y+h*.27,z,L,h*.68,w*2);
    skin(46,[-1,1].map(s=>seq(13,j=>[x+s*L/2,y+h*(.59+.41*S(j*T/24)),z-w*C(j*T/24)])));
    for(let s of sides){
     box(43,x,y,z+w*s,L+.3,.72,.72);
     box(43,x,y+h*.62,z+w*s,L+.3,.58,.76);
     for(let i=0;i<count;i++){
      let X=x-L/2+(i+.5)*L/count;
      lancet(X,y+.42,z+(w+.12)*s,L/count*.36,h*.55,s);
      if(D){
       line(43,[X,y+h*.34,z+s*w],[X,y-.6,z+s*(w+2)],.27);
       stem(43,X-L/count*.42,y,z+s*w,h*.87,.43,.07,6)
      }
     }
    }
    if(D){
     for(let i=0;i<count;i++)for(let side of sides){
      let X=x-L/2+(i+.5)*L/count;
      const roof=(u,v)=>[X+u*L/count,y+h*(.59+.416*C(v))+.09,z+side*w*1.009*S(v)];
      for(let j=0;j<5;j++){
       let a=.18+j*.19,b=a+.18,U=.34-j*.035;
       quad((j+i)%4?44:45,roof(-U,a),roof(U,a),roof(U,b),roof(-U,b))
      }
      for(let q of [-1,0,1])pipe(43,t=>roof(q*(.35-.18*t),.18+.95*t),.125,9,4)
      let v=roof(0,.03);stem(43,...v,1.4,.29,.09,6)
     }
    }
    for(let j=0;j<=count;j++)pipe(43,t=>[x-L/2+L*j/count,y+h*(.59+.41*S(t*T/2)),z-w*C(t*T/2)],.27,15,5)
   }
   function spire(x,y,z,r,h){
    stem(46,x,y-2,z,h*.56+2,r,r*.79,8);
    stem(44,x,y+h*.56,z,h*.15,r*.78,r*.73,8);
    stem(46,x,y+h*.71,z,h*.48,r,.08,8);
    for(let q of [.14,.53,.71])stem(43,x,y+h*q,z,.41,r*1.07,r*1.02,12);
    for(let i=0;i<8;i++){
     let a=T*i/8,pt=(w,t)=>[x+r*w*C(a),y+h*t,z+r*w*S(a)];
     line(43,pt(1,0),pt(.92,.71),.24);
     line(43,pt(.92,.71),pt(0,1.19),.15);
     if(D)line(43,pt(1,.48),pt(1,.8),.21)
    }
    stem(43,x,y+h*1.19,z,2,.24);stem(45,x,y+h*1.19+2,z,.6,.31)
   }
   function sun(x,y,z,r,n){
    for(let i=0;i<n;i++){
     let a=i*T/n,pt=(w,h=0)=>[x+r*w*C(a),y+h,z+r*w*S(a)];
     line(43,pt(.32),pt(i%2?1.1:1.3),r*.027,5);
     if(D)line(45,pt(.45,.2),pt(.86,.2),.24)
    }
    for(let f of [.36,.91,1])pipe(43,t=>[x+f*r*C(t*T),y,z+f*r*S(t*T)],.47,48,6);
    egg(45,x,y,z,.28*r,.17*r,.28*r)
   }
   function bell(x,y,z,r){
    let pts=[[-1,.54],[-.82,.86],[-.55,.98],[0,1],[.51,.86],[.76,.64],[1,.26],[1.14,.12]];
    tube(46,pts.map(([v,w])=>[[x,y+v*r,z],r*w]),D?32:12);
    stem(45,x,y-r,z,r*.34,r*.89,r*.94,24);
    for(let i=0;i<14;i++){
     let a=i*T/14;
     tube(43,pts.map(([v,w])=>[[x+r*w*C(a),y+v*r,z+r*w*S(a)],.4]),5);
     line(45,[x+r*.98*C(a),y-r*.56,z+r*.98*S(a)],[x+r*C(a),y,z+r*S(a)],.48)
    }
    for(let h of [-.7,-.48,.04])stem(43,x,y+r*h,z,.63,r*1.045,r*1.045,24);
    for(let s of sides){
     let p=[x,y+r*.69,z+s*r*.62],q=[x-6,y+2.5*r,z+s*r*.9];
     line(43,p,q,.4);
     if(D)for(let i=0;i<12;i++){
      let a=mix(p,q,i/12);
      pipe(43,t=>add(a,[i%2?.68*C(t*T):0,1.22*S(t*T),i%2?0:.68*C(t*T)]),.15,10,4)
     }
    }
   }
   let width=[10,21,16,9,26,14][K];
   hull([[-83,15,8],[-60,width,10],[-19,width+2,11],[41,width*.71,7],[94,.2,.2]],46,0);
   engines(3,20,4.66);
   chapel(-39,8,0,73,width*.72,10,13);
   chapel(17,6,0,42,width*.49,8,8);
   for(let s of sides){
    for(let i=0;i<6;i++)spire(-68+i*12,9,s*width*.82,1.6,8+5*(i%2));
    line(43,[-4,7,width*s],[93,.2,0],.58);
    for(let j=0;j<9;j++)line(43,[-68+j*7,5,s*width],[-66+j*7,-6,s*width],.47);
   }
   if(K===0){
    for(let s of sides){
     hull([[-50,.1,1,9*s],[-34,25,6,27*s],[-17,26,8,29*s],[-2,14,5,17*s],[11,.1,.1,7*s]],46,0);
     for(let j=0;j<3;j++)chapel(-24,6,18*s+12*j*s,23-j*3,5,8,4);
     spire(-24,6,s*48,6,21);gun(-10,7,s*36);
     line(43,[-26,8,47*s],[-26,8,60*s],1)
    }
    spire(-24,12,0,8,29);sun(11,15,0,9,14)
   }
   if(K===1){
    for(let s of sides){
     curve(46,[[-72,3,14*s,7],[-47,5,34*s,8],[6,6,37*s,6],[43,3,13*s,6]]);
     for(let i=0;i<4;i++)spire(-49+i*18,7,35*s,3,10+i*2);
     for(let i=0;i<14;i++){
       let x=-43+i*3.5;
       line(43,[x,4,40*s],[x,8,41*s],.28);
       line(45,[x,5,40.3*s],[x,7,40.85*s],.37)
     }
     chapel(-17,9,34*s,53,4,9,9);bell(-13,-12,26*s,14);
     for(let j=0;j<3;j++)cable([-42+j*10,9,35*s],[12+j*6,8,34*s],33,.38,43)
    }
    spire(-36,12,0,7,23)
   }
   if(K===2){
    hull([[22,12,7],[39,41,12],[63,46,14],[81,39,12],[87,14,9]],46,0);
    for(let s of sides){
     chapel(55,12,s*29,41,9,14,6);
     gun(-37,10,s*19,1.14);spire(55,12,40*s,5,17);
     for(let j=0;j<4;j++)box(43,79,3,s*(9+j*9),6,20,2)
    }
    sun(55,17,0,16,20);spire(-54,14,0,6,23)
   }
   if(K===3){
    spire(-45,14,0,6,25);sun(-14,18,0,11,16);
    for(let s of sides){
     hull([[-71,3,3,10*s],[-56,6,5,15*s],[-32,3,2,15*s],[45,.1,.1,7*s]],46,0);
     for(let j=0;j<3;j++)gun(-47+22*j,8,s*(14-j),.82)
    }
   }
   if(K===4){
    chapel(-29,16,0,74,12,13,12);chapel(-25,27,0,43,6,8,8);
    spire(-39,32,0,6,25);
    for(let s of sides){
     chapel(-21,10,21*s,93,6,9,14);
     for(let j=0;j<5;j++){
      let x=-57+j*17;
      spire(x,14,s*14,3.4,15+9*S(j*.79));
      curve(43,[[x,28,6*s,.7],[x,24,17*s,.77],[x,12,28*s,1]],12,5)
     }
     gun(34,8,12*s,1.3);gun(55,6,7*s)
    }
   }
   if(K===5){
    stem(46,-16,-4,0,8,45,45,56);stem(44,-16,4,0,1,41,41,56);
    for(let i=0;i<24;i++){
     let a=i*T/24;
     line(43,[-16,6,0],[-16+46*C(a),6,46*S(a)],.88);
     if(i%3===0)spire(-16+41*C(a),6,41*S(a),2.3,10)
    }
    sun(-16,8,0,44,48);spire(-16,14,0,7,25);
    for(let s of sides)bell(22,-8,s*20,6)
   }
   // Forged blades with a recessed furnace channel and a honed edge.
   function talon(s,path){
    let rows=path.map(([x,z,y,w,h])=>[[0,h],[-w*.74,h*.45],[-w,0],[-w*.7,-h*.5],[0,-h],[w,0]].map(([u,v])=>[x,y+v,s*(z+u)]));
    if(s<0)rows.forEach(r=>r.reverse());
    skin(48,rows);
    for(let j=1;j<path.length;j++){
     const pos=(i,v,k)=>{let [x,z,y,w,h]=path[i];return [x,y+h*k,s*(z+w*v)]};
     for(let [m,v,k,r] of [[49,1,0,.34],[50,-.71,.51,.31],[46,0,1,.46]]){
      line(m,pos(j-1,v,k),pos(j,v,k),r,6)
     }
     if(D)for(let b=0;b<4;b++){
      let t=b/4;
      line(46,mix(pos(j-1,0,1),pos(j,0,1),t),mix(pos(j-1,.93,.09),pos(j,.93,.09),t+.11),.19)
     }
    }
   }
   const blades=[
    [[-42,31,1,9,6],[-16,45,3,10,7],[17,51,7,6,4],[44,39,10,.1,.1]],
    [[-59,22,1,6,5],[-14,40,0,10,8],[28,43,-2,8,6],[66,22,-6,.1,.1]],
    [[29,31,3,10,8],[56,43,5,9,8],[80,47,4,6,4],[98,38,1,.1,.1]],
    [[-78,23,3,.1,.1],[-44,18,2,8,4],[1,13,1,6,4],[72,6,4,.1,.1]],
    [[-77,43,5,.1,.1],[-40,32,2,11,8],[10,32,2,10,7],[48,25,5,8,5],[91,13,8,.1,.1]],
    [[-49,28,2,7,5],[-14,43,4,8,5],[23,40,7,7,6],[62,18,9,.1,.1]]
   ];
   for(let s of sides){
    talon(s,blades[K]);
    if(K!==2)talon(s,[[12,width*.53,1,7,7],[42,12,3,7,6],[65,11,3,5,4],[96,5,0,.08,.08]]);
    let X=[-29,-42,40,-36,-57,-33][K],Z=[43,36,42,17,34,39][K];
    for(let i=0;i<4;i++){
     let x=X+i*7,z=Z+i*(K===0?1.7:K===3?-.87:.3);
     talon(s,[[x,z,3,4,4],[x+4,z+4,7,3,3],[x+10,z+9,12+(i%2)*5,.08,.08]]);
    }
    // Dorsal rail mortars with alternating recoil collars.
    let x=[-24,-19,39,-41,-31,-12][K],z=s*[33,30,27,13,27,31][K],y=[14,17,25,10,19,9][K];
    stem(46,x,5,z,y-4,6,5,10);
    stem(48,x,y,z,3,5,4,8);
    for(let q of sides){
     let p=t=>[x+t,y+3+t*.09,z+q*1.79];
     line(46,p(-4),p(22),1.52,10);
     for(let i=0;i<5;i++)line(i===3?50:48,p(i*4),p(i*4+1.4),1.77,10);
     line(48,p(20),p(24),1.9,8);
     line(50,p(24),p(24.3),1.24,8)
    }
    for(let i=0;i<4;i++){
     let x=-72+i*11;
     curve(46,[[x,6,s*width,3],[x-3,12,s*(width+3),2],[x-10,23+4*(i%2),s*(width+5),.05]],12,6)
    }
    for(let i=0;i<6;i++){
     let x=K===2?78:44+i*5;
     let z=K===2?5+i*5:10-i*.84;
     line(48,[x,4,s*z],[x+4,-6,s*z],2.35,6);
     tube(49,[[[x+4,-5,s*z],1.84],[[x+10,-14-(i%3)*3,s*(z-.9)],.05]],6)
    }
   }
   // Central keel cannon.
   line(46,[26,0,0],[94,0,0],3.4,10);
   for(let j=0;j<7;j++)line(j%3?48:50,[58+j*5,0,0],[60+j*5,0,0],3.9,10);
   line(50,[94,0,0],[95,0,0],2.6,10)
  }
 }

 // Faction-specific silhouettes visible at tactical zoom.
 if(F<5)for(let s of sides){
  function barb(m,p,q,t,r){
   tube(m,[[p,r],[q,r*.74],[t,.07]],D?8:5);
   if(D)line(F===0?5:F===1?11:F===2?16:F===3?37:42,add(p,[0,r,0]),add(q,[0,r*.74,0]),.27)
  }
  if(F===0){
   let z=K===2?23:0;
   let w=[9,24,7,18,9,21][K];
   for(let i=0;i<3;i++){
    let x=10+i*12,b=w*(1-i*.19);
    barb(2,[x,1,s*(z+b*.58)],[x+14,3,s*(z+b+4)],[x+48,4,s*(z+b+1)],3.25-i*.4)
   }
   for(let i=0;i<3;i++)barb(1,[-63+i*6,6,s*10],[-66+i*6,12,s*14],[-81+i*6,16,s*18],2.2);
  }
  if(F===1){
   for(let i=0;i<6;i++){
    let x=-73+6*i,z=[17,18,26,24,12,25][K];
    barb(7,[x,0,s*(z-6)],[x-4,6,s*(z+2)],[x-13,10,s*(z+9+i)],3)
   }
   let fx=[55,46,40,51,21,49][K],fz=[7,37,29,22,14,12][K];
   for(let j=0;j<6;j++){
    let x=fx+j*3.5,z=fz-(K===1||K===3?j*1.2:0);
    barb(9,[x,0,z*s],[x+3,-4,s*(z-2)],[x+8,-13+j,s*(z-6)],1.65)
   }
  }
  if(F===2){
   let b=[15,30,22,23,28,30][K];
   for(let i=0;i<7;i++){
    let x=-53+7*i,z=K===4?b+1.4*i:b;
    barb(i%2?28:18,[x,1,s*(z-3)],[x+4,3,s*(z+5)],[x+12,8,s*(z+13-i*.8)],3.25);
   }
   let z=[6,25,25,4,32,11][K],x=[61,63,59,40,42,52][K];
   barb(18,[x,0,z*s],[x+14,0,(z+3)*s],[x+34,2,(z-5)*s],4.8)
  }
  if(F===3){
   let x=[-46,-23,-45,-46,-28,-27][K],z=[18,34,37,26,38,22][K];
   for(let j=0;j<3;j++){
    let p=[x+5*j,3,z*s],q=[x+12+j*6,6,(z+6+j*3)*s],t=[x+32+10*j,10,(z+10+4*j)*s];
    barb(35,p,q,t,3.8);
    line(36,add(q,[0,2.7,0]),t,.32)
   }
  }
  if(F===4&&K!==3){
   let b=[9,21,24,10,23,22][K];
   for(let i=0;i<6;i++){
    let x=-57+i*9;
    barb(41,[x,4,b*s],[x-3,13,(b+4)*s],[x-12,21-i,(b+9)*s],3.2);
   }
  }
 }

 return groups
}
if(typeof module!=='undefined')module.exports={buildFleet,shipNames};
