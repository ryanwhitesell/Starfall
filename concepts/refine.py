from pathlib import Path
p=Path('fleet.js')
s=p.read_text(encoding='utf-8-sig')
s=s.replace('if(mode===2&&i%2===0)', '''// Recessed service decks and hardpoints on the hull shoulders.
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
    if(mode===2&&i%2===0)''')
s=s.replace('for(let i=-2;i<=2;i++){\n   let h=r*','''if(D)for(let j=0;j<16;j++){
   let a=T*j/16;
   let pos=(w,h)=>[x+r*w*C(a),y+r*h,z+r*w*S(a)];
   line(F?17:23,pos(1.23,-.6),pos(.53,1.2),.34,6);
   if(j%2===0){
     let [X,Y,Z]=pos(.49,1.21);
     stem(2,X,Y,Z,r*.56,.51,.18);stem(6,X,Y+r*.56,Z,.3,.18)
   }
  }
  for(let i=-2;i<=2;i++){
   let h=r*''')
s=s.replace('for(let j=0;j<3;j++){\n      let X=-24','''for(let j=0;j<8;j++){
      let a=T*j/8;
      let p=(x,r)=>[x,r*C(a),r*S(a)];
      tube(0,[[p(-37,5),3.6],[p(-23,17),1.74],[p(-20,30),1.1]],8);
      line(3,p(-20,30),p(-1,4),.65);
      if(D)line(5,p(-23,16),p(-19,30),.21);
    }
    for(let j=0;j<3;j++){
      let X=-24''')
s=s.replace('egg(4,x,y,z,w,h,d);','''egg(4,x,y,z,w,h,d);
  if(D)for(let s of sides){
   pipe(3,t=>[x+w*C(T*t/2),y+h*.44*S(T*t/2),z+s*d*.94*S(T*t/2)],.41,32,6);
   for(let i=0;i<24;i++){
    let a=(i+.5)*T/48;
    stem(i%3?24:27,x+w*C(a),y+h*.44*S(a),z+s*d*.93*S(a),.65+rand()*1.3,.58,.17,5);
   }
  }''')
s=s.replace('for(let i=-1;i<=1;i++)drive(-85,0,10*i','''if(D){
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
  for(let i=-1;i<=1;i++)drive(-85,0,10*i''')
s=s.replace('if(D)for(let j=0;j<4;j++){\n      let a=j*.36+.14;', '''if(D)for(let j=0;j<6;j++){
      let a=j*.258+.14;''').replace('pipe(j%2?11:8,t=>[x+w*.95*C(T*t/2),y+h*(.2+S(t*T/2)*C(a)),z+s*d*S(t*T/2)*S(a)],.25,21,5)','''pipe(j%2?11:7,t=>{
        let b=a+.23*S(t*8+j);
        return [x+w*.94*C(T*t/2),y+h*(.2+1.003*S(t*T/2)*C(b)),z+s*d*S(t*T/2)*S(b)]
      },j%2?.32:.65,21,5)''')
s=s.replace('for(let i=-1;i<=1;i++)drive(-85,0,11*i,5);\n  if(D)for(let s of sides){','''for(let i=-1;i<=1;i++)drive(-85,0,11*i,5);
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
    }''')
p.write_text(s)
p=Path('Viewer.html')
s=p.read_text().replace('if(tint.w>0.)color=tint.rgb*(1.02+.23*tex);','''if(tint.w>0.)color=tint.rgb*(1.02+.23*tex);
 if(mat==10)color=vec3(.47,.96,.065)*(.22+.71*diff+.36*tex)+vec3(.17,.15,.08)*spec;
 if(mat==4)color+=vec3(.03,.17,.23)*pow(1.-abs(N.z),2.);''')
s=s.replace('Math.min(.0132,.00925','Math.min(.0142,.00925')
p.write_text(s)
