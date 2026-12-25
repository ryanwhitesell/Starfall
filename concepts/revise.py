from pathlib import Path
s=Path('v1/stations.js').read_text().replace("'872f23']","'872f23','95abc1','557054','cf7439','734437','88936b','663926','aec6cf','892d25','ffffdb','455160','cbb17e','a9ff31']").replace('3,5,1];','3,5,1,0,6,1,3,6,3,0,1,4,3,1,4];')
s=s.replace('if(marrow===2){','''function line(m,a,b,r=.15,n=4){tube(m,[[a,r],[b,r]],n)}
function cable(a,b,drop,r=.1,m=18){
  tube(m,seq(17,i=>[add(add(mul(a,1-i/16),mul(b,i/16)),[0,-drop*S(i*T/32),0]),r]),4)
}
if(marrow===2){''')
s=s.replace('36:13,l=w<10?6:detail?21','82:13,l=w<10?6:detail?50').replace('.18*(rnd()-.5)', '.045*(rnd()-.5)+.039*C(13*a+14*b)+.028*S(23*a-17*b)').replace('f*.09','f*.026').replace('.14*S(j*5)', '.017*S(j*5)').replace('skin(13,seq','skin(13,seq').replace('rock(x,-8,0,36','rock(x,-8,0,39').replace('26,27,22','29,32,25')
s=s.replace('5*S(u*3.14)+2*S(v*3.14)','5*S(u*3.14)+2*S(v*3.14)+.48*S(19*u+3*v)').replace('quad(i===9&&j===4?22:red','quad(i===9&&j===4?22:(i+j*3)%7===0?30:red')
s=s.replace('for(let t of [-1,1]){','''if(detail){
      for(let i of [0,3,6,9,12])tube(22,seq(10,j=>[pt(i/12,j/9),.085]),4)
      for(let i of [0,1])cable(pt(i,0),[x+33*s*i*k,y-37*k,z-8],2,.12);
      for(let i=0;i<7;i++)bar(brass,[x-.85,y-5*i,z],[x+.85,y-5*i,z],.16)
    }
    for(let t of [-1,1]){''')
s=s.replace('for(let s of [-1,1]){\n    let x=58','''for(let s of [-1,1]){
    let x=58''')
s=s.replace('  // Modular','''  if(detail){
    seed=873;
    for(let s of [-1,1]){
      let x=58*s,y=s<0?29:21;
      // Staggered shipping containers, portholes and access walks
      for(let tier=0;tier<3;tier++)for(let i=0;i<28;i++){
        let a=i*T/28+.09*tier,r=26+3*tier;
        let X=x+r*C(a),Z=r*S(a),Y=y-3-tier*4.5+rnd()*2;
        box(iron,X,Y-1.8,Z,8,.8,7);
        box([22,18,32,28,26][i%5],X,Y,Z,5.8,3.6,5.2);
        for(let k=0;k<5;k++){
          box(iron,X-2.5+k*1.25,Y,Z,.13,3.9,5.42);
          if(rnd()<.78)box(rnd()<.08?5:6,X-2+k,Y+.64,Z,.55,.55,5.5);
        }
        if(i%3===0)bar(iron,[X,Y,Z],[X,Y+4+6*rnd(),Z],.22);
      }
      for(let i=0;i<7;i++){
        let X=x+s*(14+i*1.5),Z=-8+i*2;
        tube(iron,[[[X,y,Z],1.24],[[X,y+8+i*.75,Z],1.24],[[X,y+11+i*.75,Z],.65]],8);
        bar(brass,[X,y+7+i*.75,Z],[X,y+7.5+i*.75,Z],1.35);
      }
      for(let i=0;i<12;i++){
        let a=i*T/12;
        cable([x+20*C(a),y-3,20*S(a)],[x+33*C(a+.85),y-16,34*S(a+.85)],9+rnd()*12,.19);
      }
      for(let j=0;j<2;j++){
        let X=x-j*7*s,Y=y-23-j*19,r=j?7:12,Z=j?39:41;
        for(let i=0;i<17;i++){
          let a=i*T/17;
          box(i%3?iron:26,X+1.2*r*C(a),Y+1.2*r*S(a),Z-4,3,3,9);
          box(i%2?6:5,X+1.2*r*C(a),Y+1.2*r*S(a),Z+.6,.68,.4,.35);
        }
      }
    }
    for(let i=0;i<7;i++){
      let a=[-42,18+i*.65,1+i*.62],b=[42,18+i*.65,1+i*.62];
      cable(a,b,6+2*i,.16,i%3?18:28);
      if(i===6)for(let j=0;j<31;j++)box(j%5?6:31,-42+84*j/30,a[1]-18*S(j*T/60),a[2],.45,.76,.46);
    }
    for(let i=-10;i<=10;i++){
      let X=i*3.5;
      box(iron,X,-16,18.5,3.45,3.7,2);
      box(6,X,-15.4,19.6,2,.39,.25);
      bar(brass,[X,-17,20],[X+3.5,-13.4,20],.2);
      if(i%3===0)cable([X,-17,19],[X+8,-17,19],4+rnd()*7,.19)
    }
  }
  // Modular''')
s=s.replace('  return groups','  return groups').replace('let x=i*8,peak=y+7+2.8','let x=i*8,peak=y+6+5.8').replace('  for(let j=-2;j<=2;j++){\n    let z','  for(let j=-2;j<=2;j++){\n    let z')
s=s.replace('if(!marrow){','''if(!marrow){
if(detail){
  // Three recessed promenade levels, segmented hull plating, inner gardens
  for(let i=0;i<144;i++){
    let a=i*T/144,b=a+T/144;
    arc(i%9?0:23,96.85,5.63,2,.23,a,b-.0014,3);
    arc(i%6?23:2,98.15,2.6,.62,1.75,a,b-.0017,3);
    arc(i%8?0:1,98,-3.4,1,1.7,a,b-.0017,3);
    arc(2,97.7,.05,.55,3.1,a,b,3);
    for(let j=0;j<5;j++){
      let t=a+.0085*j;
      for(let k=-1;k<2;k++)if(rnd()>.22)arc(rnd()>.86?5:6,98.04,k*.91,.2,.32,t,t+.0045,1)
    }
    for(let j=0;j<3;j++)arc(28,85+j*2,5.89,.1,.11,a,b,2);
    arc(24,74,2.85,3.6,.62,a,b,3);
    for(let j=0;j<3;j++){
      let t=a+j*.014,r=73+rnd()*1.8,h=3.6+2*rnd();
      tower(j%2?24:27,r,t,[[3,.25],[h-.6,.72],[h,.13]],5)
    }
    if(i%2===0)tube(29,seq(9,j=>[P(78+5*C(j*T/16),a,3+4*S(j*T/16)),.14]),5)
    if(i%6===0){
      arc(2,90,5.9,13,.3,a,a+.008,1);
      tower(2,96,a,[[5,1.8],[7,1.6],[8,.8]],8);
      tower(31,96,a,[[8,.35],[8.6,.32]],6);
    }
  }
  for(let j=0;j<3;j++){
    let a=j*T/3;
    for(let side of [-1,1]){
      for(let k=0;k<3;k++){
        let pts=seq(33,i=>{let t=i/32;return [add(P(17+62*t,a,3.55+2*C(T*t)-k*.97),P(side*(5.7+6.9*(2*t-1)**2),a+T/4,0)),k===1?.27:.56]});
        tube([23,5,2][k],pts,6)
      }
      for(let i=0;i<16;i++){
        let t=i/16;
        line(23,add(P(27+45*t,a,3.4+1.6*C(t*T)),P(side*2,a+T/4,0)),add(P(27+45*t,a,3.4+1.6*C(t*T)),P(side*6,a+T/4,0)),.12)
      }
    }
  }
  for(let i=0;i<18;i++){
    let a=i*T/18;
    tube(i%3?1:3,seq(24,j=>{let t=j/23;return [P(1+10*(1-t)**2,a,12+53*t),.08+.85*(1-t)]}),6);
    for(let j=0;j<12;j++)arc(j%4?6:5,10*(1-j/16)+1,14+j*2.1,.4,.38,a,a+.1,2)
  }
  for(let j=0;j<5;j++)for(let i=0;i<90;i++)arc(i%7?6:5,22.08,j*1.3-3,.25,.42,i*T/90,i*T/90+.036,1);
}
''')
s=s.replace('tower(11,0,0,','''if(detail){
  // Ribbed carapace with open slots around the central organs
  for(let i=0;i<5;i++){
    let a=i*T/5;
    for(let side of [-1,1]){
      for(let k=0;k<7;k++){
        let h=46-13*k,r=10+11*S((k+.5)*T/14);
        tube(k%3?7:8,seq(25,j=>{let t=j/24;return [P(r*(.65+.57*S(t*T/2)),a+side*.57*t,h-15*t+3*S(t*T)),.16+2.35*S(t*T/2)]}),8);
      }
      tube(33,seq(33,j=>{let t=j/32;return [P(5+15*S(t*T/2),a+side*.31*S(t*12),-56+101*t),.4+.32*S(t*17)]}),5);
    }
    for(let k=0;k<6;k++){
      let angle=a+.07*k-.18;
      tube(k%2?8:7,seq(24,j=>{let t=j/23;return [P(21+16*S(t*2.65),angle+.3*t,5+t*(34-k*2)),.07+(1-t)*3.2]}),7);
    }
    for(let j=0;j<13;j++){
      let t=j/16;
      tower(28,16+9*S(t*2.8),a+.4*t,[[29+45*t,6.35*(1-t)**1.4],[29.42+45*t,6.4*(1-t)**1.4]],12);
    }
  }
  for(let k=0;k<2;k++)for(let i=0;i<5;i++){
    let R=k?92:73,y=k?-5:11,a=(i+k*.5)*T/5;
    for(let s of [-1,1]){
      for(let h of [0,1,2]){
        tube(h===1?8:7,seq(26,j=>{let t=j/25;return [P(16+(R-16)*t,a+.27*S(t*3.14)+s*(.07+.16*(1-t)),y+(k?-1:1)*22*(1-t)**3+S(t*3.14)*(6-6*h)),.35+1.5*(1-t)]}),6)
      }
      tube(7,seq(25,j=>{let t=j/24;return [P(R+2+9*S(t*3),a+s*(.1-.065*t),y+2-24*t),.1+3*(1-t)]}),7)
    }
    for(let j=0;j<14;j++){
      let b=j*T/14;
      let p=add(P(R,a,y),P(6,b,0));
      tube(j%4?7:10,seq(18,l=>{let t=l/17;return [add(p,[S(7*t+b)*3,-4-(12+j%5*5)*t,4*C(t*5+b)]),.08+.62*(1-t)]}),5);
    }
    for(let j=0;j<32;j++){
      let b=a+j*T/160;
      for(let h of [-1,1])arc(j%9?6:10,R+2.65,y+h*.98,.27,.31,b,b+.019,1)
    }
  }
}
tower(11,0,0,''').replace('i<40;i++){let a=i*T/65','i<40;i++){let a=i*T/40').replace('if(i%8>3)','if(i%8>1)').replace('16+9*S(t*2.8),a+.4*t,29+45*t),6*','16+9*S(t*2.8),a+.4*t,29+45*t),6*')
Path('stations.js').write_text(s)
