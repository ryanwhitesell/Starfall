// Shipyard geometry. All modules author in the same socket space.
const ORIGINAL_MODELS = {...MODELS};
// In a still mesh the vanes are baked. The game instances the same geometry
// at each bearing so that motion is independent of simulation state.
function impeller(m){
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    strut(m,[2*Math.cos(a+.7),1,2*Math.sin(a+.7)],[8*Math.cos(a),0,8*Math.sin(a)],.76,j%2?1:3);
  }
}
function yardModel(d,radius=10,rigged=false,moving=false) {
  // The fleet's own ships wear their authored hulls. bare asks for just the engines of a refit.
  if(!d.bare && SOCKETS[CONCEPTS[d.blueprint].ship])return hullModel(d,radius);
  const id=d.blueprint, alien=id[0]==='A', n=+id.slice(1);
  const family=d.drive==='stock'||!d.drive?CONCEPTS[id].drive:d.drive;
  const draw=m=>{
    const fine=m.detail && d.detail!==0;
    const close=fine && d.detail!==1;
    const pair=fn=>{fn(-1);fn(1)};
    const beam=(a,b,w=.55,mat=3)=>strut(m,a,b,w,mat);
    const plateLevel=d.plates||0;
    const box=m.box, section=(x,l,z,w,y,h,mat=0)=>{
      const a=x-l/2,b=x+l/2,k=Math.min(2,l*.18);
      m.loft([[a,w*.39,h*.39],[a+k,w*.5,h*.5],[b-k,w*.5,h*.5],[b,w*.36,h*.38]],8,mat,{cz:z,cy:y,power:.32});
    };
    const block=(x,l,z,w,h,y=0)=>{
      section(x,l,z,w,y,h,3);
      if(!close){box(x,y+h*.32,z,l*.94,h*.46,w*.93,0);return}
      const steps=Math.max(1,Math.round(l/16));
      const t=l/steps;
      for(let j=0;j<steps;j++){
        const at=x-l/2+t*(j+.5), top=y+h*.5;
        section(at,t-.24,z,w*.96,top,h*.33);
        const deck=top+h*.17;
        if((j+n)%4===1) {
          for(let dx=-3;dx<=3;dx++)box(at+dx,deck+.1,z,.54,.36,w*.56,3);
        } else {
          section(at+1,t*.55,z,w*.5,deck,.85,j%2?3:0);
          box(at+1,deck+.52,z,t*.31,.35,w*.27,3);
        }
        if (w>=7 && l>=10) {
          for(const side of [-1,1]){
            const rail=z+side*w*.39;
            box(at,deck,rail,t*.83,.47,.76,3);
            box(at-1,deck+.28,rail,t*.47,.27,.32,1);
            box(at+2,deck+.26,rail,.7,.34,.52,4);
          }
          m.greeble(172+j*17+n,at-t*.45,at+t*.45,z-w*.4,z+w*.4,deck,d.detail===3?16:7,.84);
        }
        if(j%2===0) for(let v=-2;v<=2;v++)box(at+v*.68,top+h*.175,z-w*.2,.35,.17,w*.22,3);
        pair(s=>{
          box(at,y,z+s*w*.49,t*.82,h*.58,.82,0);
          const wall=z+s*(w*.49+.46);
          if(t>8 && h>=6){
            box(at,y,wall,t*.69,h*.37,.28,3);
            const rising=(j+n)%2?1:-1;
            beam([at-t*.27,y-h*.19*rising,wall],[at-t*.08,y+h*.19*rising,wall],.36,0);
            beam([at+t*.08,y-h*.19*rising,wall],[at+t*.27,y+h*.19*rising,wall],.36,0);
            box(at,y-h*.26,wall,t*.89,.47,.64,8);
            if((n+j)%3===0)for(let f=0;f<4;f++)
              box(at+t*.16+f*.61,y,wall+s*.21,.26,h*.3,.2,0);
          }
          for(let v=-1;v<=1;v++)box(at+v*.75,y+.3,wall+s*.22,.46,.26,.31,4);
          if(plateLevel)box(at,top,z+s*w*.46,t*.77,h*(.18+plateLevel*.09),.8+plateLevel*.42,0);
          if(plateLevel===3)box(at,y-h*.2,z+s*w*.55,t*.95,h*.3,.91,1);
        });
        box(at,y-h*.46,z,t*.86,h*.19,w*.74,0);
      }
    };
    const core=(a,b,w,h=9)=>block((a+b)/2,b-a,0,w,h);
    const pods=(x,l,z,w,h=7)=>pair(s=>block(x,l,s*z,w,h));
    const wing=(pts,h=4,y=0)=>pair(s=>{
      const p=pts.map(([x,z])=>[x,z*s]);
      m.plate(p,y,h,3);
      m.plate(p.map(([x,z])=>[x*.96,z*.97]),y+h*.46,h*.48,0);
      if(fine)for(let j=1;j<p.length;j++){
        const a=p[j-1],b=p[j];beam([a[0]*.95,y+h*.73,a[1]*.96],[b[0]*.95,y+h*.73,b[1]*.96],.26,1);
      }
    });
    const bridge=(x,y=6,z=0)=>{
      section(x,12,z,7,y,3);
      if(fine){section(x-1,7,z,5,y+2,2,3);box(x+2,y+2,z,.38,.42,4,4);
        box(x-1,y+3.3,z,6.5,1,5,0);
        for(let i=0;i<3;i++)box(x-3+i,y+4,z-1+i,.23,4+i,.23,3)}
    };
    const rails=(x,l,z,w=6)=>pair(s=>{
      block(x,l,z*s,w,6);
      box(x+l*.23,4,z*s,l*.47,.6,w*.54,3);
      box(x+l*.23,4.35,z*s,l*.45,.2,w*.11,9);
      if(fine)for(let j=1;j<6;j++)box(x+l*j/14,4.6,z*s,.5,.3,w*.65,0);
    });
    const runway=(z,w)=>{
      section(0,86,z,w,0,6,0);
      if(fine)for(let i=-35;i<40;i+=10)pair(s=>{
        section(i,8,z+s*w*.47,w*.11,0,6,3);
        box(i,1,z+s*w*.526,4,.6,.3,4);
        box(i,4.53,z+s*w*.28,2.8,.15,.5,1);
      });
      box(0,4.1,z,82,.62,w*.91,3);
      if(fine)for(let i=-7;i<=7;i++)pair(s=>{
        box(i*5,4.51,z+s*w*.34,1.2,.12,.29,4);
        box(i*5,4.49,z+s*w*.22,3,.11,.17,7);
      });
      pair(s=>box(0,4.45,z+s*w*.4,81,.12,.28,4));
      if(fine)for(let j=-7;j<=7;j++)box(j*5,4.5,z,2.9,.11,.27,7);
    };
    const bank=(x,z,count)=>pair(s=>{
      for(let j=0;j<count;j++){
        const a=x+j*5;
        box(a,6,s*z,4.65,2.5,5,3);
        if(fine){box(a,7.35,s*z,4,.22,4.4,n===28?0:1);
          for(const sign of [-1,1])beam([a-1.8,7.52,s*z+sign*1.8],[a+1.8,7.52,s*z-sign*1.8],.22,3)}
      }
    });
    const bay=(x,z,s)=>{
      section(x,17,z,11,0,6,0);
      box(x,3.5,z,13,1,9,3);box(x,4.1,z+s*2,11,.2,.9,2);
      if(fine)for(let i=-4;i<=4;i+=2)box(x+i,4.1,z+s*3.6,.85,.3,1,1);
      pair(t=>box(x+t*6.5,5,z,1.1,2.8,8,0));
      box(x,6,z-s*2,13,1,4.6,0);
    };
    const deckGuns=(x,z,k)=>pair(s=>m.turret(x,6,s*z,k,3));
    const coils=(a,b,y)=>{
      box((a+b)/2,y,0,b-a,3,4,3);
      box((a+b)/2,y+1.55,0,b-a,.28,.84,9);
      for(let x=a+1;x<b;x+=5) m.torus(x,y,0,2.55,.27,9,10,'x');
    };
    // The fore and aft stations each describe the inner/outer edges of one
    // shoulder. Loft a bevel around the slab and leave a black gasket below.
    function mantle(a,b,inner,outer,tipIn,tipOut,y,band=.55,mat=0,side=0){
      const l=b-a, w=outer-inner, v=tipOut-tipIn;
      const cut=Math.min(l*.2,w*.65), rake=Math.min(l*.29,v*.97);
      const boundary=[[a,inner+cut*.43],[a+cut,inner],[b-rake*.26,tipIn],
        [b,tipIn+v*.27],[b-rake,tipOut],[a+cut*.42,outer],[a,outer-cut*.36]];
      const mx=(a+b)*.5,mz=(inner+outer+tipIn+tipOut)*.25;
      const depth=Math.min(3.1,w*.38);
      for(const s of side?[side]:[-1,1]){
        const rim=boundary.map(([x,z])=>[x,z*s]);
        const lid=rim.map(([x,z])=>[mx+(x-mx)*.964,mz*s+(z-mz*s)*.84]);
        if(!fine){m.plate(rim,y-depth*.64,depth*1.28,mat);continue}
        m.plate(rim,y-depth,depth*1.55,3);
        m.plate(lid,y-.38,.76,mat);
        for(let i=0;i<rim.length;i++){
          const k=(i+1)%rim.length;
          const at=(p,h)=>[p[0],h,p[1]];
          const edge=[at(rim[i],y-depth*.32),at(lid[i],y),at(lid[k],y),at(rim[k],y-depth*.32)];
          m.quad(...(s>0?edge:edge.reverse()),i===3?8:mat);
          if(close && i!==1)beam(edge[1],edge[2],.085,0);
        }
        // Paint follows the taper of the plate even on narrow outriggers.
        const across=(u,t)=>[a+l*u,s*((inner+w*t)*(1-u)+(tipIn+v*t)*u)];
        if(band){
          const stripe=Math.min(.084,1.85/l);
          for(const shift of [0,stripe*1.64]){
            const r=band+shift, q=r-Math.min(.12,.38*w/l);
            m.plate([across(r,.115),across(r+stripe,.115),across(q+stripe,.885),across(q,.885)],y+.049,.09,7);
          }
        }
        for(const u of [.28,.72]){
          if(band && Math.abs(band-u)<.21)continue;
          const p=across(u,.5);
          beam([p[0]-w*.1,y+.05,across(u,.14)[1]],[p[0]+w*.1,y+.05,across(u,.85)[1]],.07,3);
        }
        const [x,z]=across(.23,.48);
        if(close && w>5){
          for(let i=0;i<4;i++)box(x+i*.57,y+.09,z,.28,.19,w*.34,3);
          for(const u of [.24,.66])for(const t of [.19,.8]){
            const p=across(u,t);
            box(p[0],y+.13,p[1],.44,.23,.39,3);
          }
        }
        if(close && l>25 && w>6){
          const p=across(.49,.95);
          box(p[0],y-depth*.52,p[1],l*.3,.9,1.7,3);
          for(let j=-2;j<=2;j++)box(p[0]+j*l*.05,y-depth*.49,p[1]+s*.89,.64,.32,.22,4);
        }
        const [x1,z1]=across(.37,.98);
        box(x1,y-depth*.66,z1,2,.42,.58,4);
      }
    }
    // Heavy mantlets carry narrow paired bores forward of the prow.
    function lance(root,end,z,y,r=1){
      pair(s=>{
        const v=s*z,l=end-root;
        if(!fine){box(root+l*.5,y,v,l,1.9*r,3*r,3);return}
        section(root+l*.19,l*.55,v,r*4.7,y,3*r,3);
        section(root+l*.12,l*.38,v,r*4.3,y+1.3*r,2*r);
        for(const j of [-1,1]){
          const h=v+j*.86*r;
          box(root+l*.63,y,h,l*.73,1.12*r,1.15*r,3);
          box(end-1.8*r,y,h,3.6*r,1.48*r,1.54*r,0);
          box(end+.06,y,h,.18,1.1*r,1.2*r,3);
          if(fine)box(end+.16,y,h,.1,.42*r,.61*r,9);
        }
        if(fine)for(let j=0;j<4;j++)box(root+l*.36+j*.9,y+1.68*r,v,.42,.4,3.6*r,8);
      });
    }
    function prow(start,end,z,halfWidth,y){
      pair(s=>{
        const w=halfWidth;
        if(!fine){m.loft([[start,w,3],[end,w*.29,1.25]],8,0,{cy:y,cz:s*z});return}
        m.loft([[start,w*.72,2.1],[start+4,w,3.5],[end-6,w*.58,2.6],[end,w*.29,1.25]],
          8,0,{cy:y,cz:s*z,power:.38});
        box(end,y,z*s,.38,1.83,w*.54,3);
        box(end+.2,y,z*s,.12,.36,w*.4,9);
      });
    }
    function navalArmor(){
      switch(n){
        case 1:case 13:case 25:case 27:{
          const span=n===25?15:n===1?18:21;
          mantle(-41,-14,5,15,5,13,7,.58,8);
          mantle(22,45,2,span-1,4,span, n===27?10:8,.49,8);
          lance(30,49,span-3,2,.82);
          if(n===27){
            section(19,11,0,12,7,4,3);
            section(19,9,0,10,9,2,0);
            box(20,10.3,0,5,.74,6,3);
            box(1,7,0,32,1,9,3);
            for(let j=-12;j<19;j+=5)box(j,7.7,0,1.6,1.2,9,0);
            pair(s=>box(2,8,4.6*s,33,1.3,1.1,8));
          }
          break;
        }
        case 2:case 14:case 18:
          mantle(-31,14,8,n===14?17:20,4,8,5.8,.42,n===18?3:8);
          mantle(-17,34,.9,7,.55,3.9,7,0);
          lance(11,42,5,1,.66);
          break;
        case 3:
          mantle(-36,2,6,15,5,13,9,0,0,-1);
          mantle(-8,40,.2,6,.35,3,6.4,.56,8,1);
          lance(18,48,4,1,.75);break;
        case 4:case 16:case 26:{
          const z=n===16?15:11;
          mantle(-34,n===26?9:1,z-6,z+6,z-5,z+4,8.6,.56,8);
          mantle(-8,27,z-4,z+4,z-2.9,z+3,6.1,0);
          lance(13,49,z,1.8,.92);break;
        }
        case 5:mantle(16,45,9,21,5,14,6,.44,8);lance(26,50,7,2,.8);break;
        case 6:case 17:
          mantle(-40,-17,2,n===6?9:15,2,10,8,.49,8);
          prow(29,49,3,4,2);break;
        case 7:case 19:case 22:
          mantle(-40,-10,4,15,7,14,10.3,.48,8);
          mantle(6,43,4,n===22?19:13,2,9,8.7,.6);
          lance(23,50,7,3,1.16);break;
        case 8:case 11:case 23:
          mantle(-39,-9,11,17,12,17,8.8,.52,8,1);
          prow(33,48,n===8?10:13,5,1);
          lance(22,45,n===8?16:20,0,.59);break;
        case 9:mantle(-34,10,6,17,7,12,8,.58,8);prow(14,45,4,5,2);break;
        case 10:case 34:
          mantle(-43,-4,5,20,5,13,9.4,.45,8);
          mantle(9,n===10?32:45,4,12,5,n===10?9:14,8.2,.5,8);
          lance(20,49,n===10?5:9,3,1.12);break;
        case 12:case 24:case 36:
          mantle(-39,9,5,21,5,15,9.8,.56,8);
          mantle(-16,35,5.1,12,6,10,7.5,0);
          lance(18,50,8.4,3,1.02);break;
        case 15:case 28:
          mantle(-41,-14,3,18,6,16,9.6,0);
          if(n===28)mantle(-13,39,13,22,7,14,9.2,.55,8);
          else mantle(-26,22,.2,6,.3,4,7.9,0,8);
          prow(28,49,3,4,2);break;
        case 20:mantle(-36,-16,16,23,16,22,6.5,.46,8);break;
        case 21:case 29:
          mantle(-36,5,6,18,5,14,10,.48,8);
          mantle(-14,42,5,13,4,8,8.4,0);
          lance(16,47,6.2,2,.65);break;
        case 30:
          mantle(-37,17,8,17,7,15,9,.58,8,-1);
          mantle(-30,9,8,17,8,14,8.2,.4,8,1);
          lance(19,50,2,4,.72);break;
        case 31:case 33:
          mantle(-40,-9,.2,8,.2,6,7.8,0);
          mantle(6,45,.22,7,.22,5,7.9,.53,8);
          if(n===33)for(let j=0;j<3;j++)mantle(-24+j*16,-7+j*16,10,18,10,15,7.4,0,8);
          prow(27,49,3,4,2);break;
        case 32:
          mantle(-39,-7,9,19,9,18,7.7,0);
          mantle(-2,41,9,19,10,18,7.7,.48,8);
          lance(24,49,14,2,.93);break;
        case 35:
          mantle(-27,33,11,21,11,16,9.6,.49,8);
          mantle(-40,9,3,11,4,8,10.3,0);
          break;
        case 37:mantle(20,42,4,15,8,21,7.4,.42,8);break;
        case 38:lance(5,49,4,2,.68);break;
        case 39:mantle(-22,19,4,14,4,11,7.5,.42,8);prow(21,49,3,4,2);break;
        case 40:mantle(-6,30,2,10,1,6,8,.58,8);lance(18,48,4,1,.7);break;
        case 41:mantle(-37,25,5,20,.6,5,5.4,0,3);lance(12,47,3,1,.54);break;
        case 42:mantle(-33,24,11,18,8,17,8.4,.6,8);lance(28,48,6,2,.9);break;
        case 43:mantle(-34,26,2,10,2,8,7,.53);lance(15,48,6,2,.91);break;
        case 44:mantle(-35,16,5,16,4,11,8,.46,8,1);break;
        case 45:mantle(-11,25,3,16,3,10,7.8,.49,8);prow(27,49,4,4,2);break;
        case 46:mantle(15,44,2,15,2,6,7,.45,8);lance(25,47,5,2,.75);break;
        case 47:mantle(-38,24,2,9,1,6,6.6,.59,8);prow(28,49,3,4,2);break;
        case 48:mantle(-39,16,10,22,3,9,7,.51,8);lance(19,49,4,3,.72);break;
      }
    }
    function human(){
      switch(n){
        case 1:case 13:case 27:
          core(-40,38,10);pods(-28,24,9,10);block(34,n===27?24:19,0,n===1?35:43,9);
          if(n===27){
            wing([[9,3],[26,21],[44,21],[40,1]],7,2);
            pair(s=>{
              section(34,20,s*13,13,7,3,0);
              beam([25,9,s*4],[37,9,s*19],1,1);
              beam([29,9,s*4],[41,9,s*19],.5,1);
            });
          }
          if(n===13)pods(36,12,21,6,12);
          if(n===27){pods(-29,29,13,8);for(let i=-10;i<=15;i+=5)box(i,5,0,2,1,11,3)}
          if(n===13){deckGuns(39,17,4);deckGuns(39,7,4)}
          bridge(-21);break;
        case 2:case 14:case 18:case 41:
          core(-36,28,13);wing(n===41?[[-40,0],[-35,24],[45,1]]:n===14?[[-22,2],[-12,21],[0,21],[23,4]]:n===18?[[-32,1],[-39,14],[-13,11],[41,1]]:[[-20,2],[-34,20],[-17,23],[19,11],[39,1]],6);
          wing([[-31,0],[-20,11],[48,.6]],5,2);
          if(n===14){
            pods(-28,24,14,9);pods(-10,12,21,4);
            pair(s=>beam([-28,5,s*17],[-18,5,s*10],1,1));
          }
          if(n===18)wing([[-38,22],[-22,8],[18,3],[-16,19]],2,2);
          if(n!==41){deckGuns(-7,9,4);bridge(-15)}
          break;
        case 3:
          core(-42,6,19,10);
          block(-16,37,-12,8,8);core(-10,34,11);
          wing([[7,0],[20,7],[47,2],[48,0]],6);
          section(29,31,0,6,4,3,0);
          m.loft([[-29,7,7],[-26,10,10],[-11,10,10],[-8,7,7]],16,3,{cz:13});
          for(const x of [-26,-22,-15,-11])m.torus(x,0,13,10,.88,0,16,'x');
          bank(-23,7,5);bridge(-18,8);break;
        case 15:case 28:
          core(-41,36,14);wing([[-32,0],[-20,n===28?21:15],[24,16],[48,1]],6);
          pods(-2,61,12,9);
          if(n===28){pods(-9,56,18,8,10);core(-39,-9,34,13);wing([[15,2],[24,17],[45,6],[45,1]],6,1)}
          bank(n===28?-6:-22,10,n===28?7:10);
          if(n===15)bank(-22,15,10);
          if(n===28)pair(s=>beam([15,8,s*20],[29,8,s*12],1.2,1));bridge(-25,n===28?9:6);break;
        case 4:case 16:case 26:
          core(-41,-12,n===4?29:34);rails(5,82,n===16?15:11,n===26?11:8);
          if(n===26)pods(-12,42,11,14,10);
          if(n===16)pods(-30,23,16,11);
          bridge(-26);break;
        case 5:core(-42,41,13);pods(-29,24,9,8);wing([[40,0],[45,12],[25,25],[12,20],[28,3]],7);bridge(-17);break;
        case 6:case 17:
          core(-42,-13,16);core(26,43,12);
          pair(s=>{beam([-20,0,4*s],[33,0,4*s],1.2);for(let j=-14;j<26;j+=5)beam([j,0,4*s],[j+5,0,-4*s],.55)});
          if(n===6)for(const x of [-27,21]){pods(x,17,20,5);box(x,0,0,3,3,41,3)}
          else{
            block(-29,21,0,32,10);
            for(let j=-1;j<=1;j++){
              beam([2+j*10,0,3],[2+j*10,0,12],1.4,3);
              section(2+j*10,9,12,9,0,7,1);
              box(2+j*10,4,12,8,.4,6,3);
              box(2+j*10,4.4,12,1,.6,6,1);
            }
            section(-8,13,-6,9,3,7,3);
            beam([-7,2,-3],[-1,7,-15],1.3,1);beam([-1,7,-15],[14,7,-18],1,1);beam([14,7,-18],[14,0,-18],.25);box(14,0,-18,2,2,2,1)}
          bridge(-26,7);break;
        case 7:case 19:case 22:case 35:
          core(-42,43,n===22?33:21,10);pods(-4,65,n===22?17:11,8,8);
          if(n===7||n===19){
            for(let j=-27;j<=30;j+=n===19?14:19)pair(s=>{
              section(j,9,s*14,8,4,5,3);
              m.turret(j,8,s*14,4,3);
              if(n===19)beam([j,7,s*13],[j+2,7,s*20],.64,1);
            });
            if(n===7){
              section(-26,18,0,16,7,5);
              wing([[-35,1],[-32,12],[-14,8],[-4,1]],3,8);
            }
          }else if(n===22){
            for(const x of [-23,-3,17]){
              section(x,14,0,18,8,6,3);section(x-1,12,0,14,11,2,8);
              deckGuns(x,12,6);
            }
            wing([[15,0],[20,18],[43,8],[43,0]],8,2);
          }
          if(n===35){
            wing([[-28,2],[-12,20],[27,19],[45,13],[45,3]],7,1);
            pair(s=>{
              block(-17,25,12*s,10,7,5);
              section(7,27,14*s,8,7,2,0);
              beam([8,8,17*s],[20,8,12*s],1,1);
              beam([13,8,17*s],[25,8,12*s],.6,1);
            });
            pods(9,64,13,12,11);
            for(const z of [-9,0,9]){
              section(34,23,z,6,7,5,3);
              m.torus(46,7,z,2.6,.55,0,14,'x');
              m.torus(46,7,z,1.8,.28,2,12,'x');
              box(34,9.6,z,22,.5,3.9,3);
              box(35,9.92,z,20,.32,.81,9);
              if(fine)for(let j=0;j<7;j++)box(26+j*2.7,10.15,z,.38,.22,2.7,0);
            }
          }
          if(n===7||n===22)for(let x=-12;x<=31;x+=18)m.turret(x,n===22?13:10,0,6,3);
          bridge(-30,7);break;
        case 8:case 11:case 23:
          section(-6,74,0,10,0,5,3);if(n===8){runway(0,30);block(-15,36,13,7,6,5);bridge(-14,10,13);wing([[38,0],[39,14],[47,8],[47,0]],4,1)}else pair(s=>runway(s*(n===11?12:13),n===11?19:15));
          bridge(-26,6,n===8?12:n===23?-13:0);break;
        case 9:case 21:case 30:
          core(-42,16,19);pods(-14,n===30?54:42,12,10);
          if(n===9){core(7,33,12,6);wing([[10,1],[15,9],[43,3],[43,0]],5);m.lathe([[10,4],[8,12],[5,15]],0,{x:-7});m.gun(48,12,0,55,3)}
          if(n===21)coils(-10,46,7);
          if(n===30){block(20,65,0,7,7,3);block(-7,38,-14,10,9);section(48,12,0,5,8,5)}
          bridge(-28);break;
        case 10:case 34:
          core(-40,28,n===10?16:11);pods(-26,29,13,11,12);
          if(n===34){
            pair(s=>beam([-35,6,s*18],[-22,6,s*10],1.5,1));
            pods(12,48,8,6,6);
          }else pods(0,34,9,8,8);
          if(n===10){pods(-27,26,17,7,9);for(let i=-25;i<12;i+=13){section(i,10,0,12,8,6);bridge(i,12)}core(12,43,9)}
          else {
            pods(26,21,9,12,10);
            prow(26,46,9,6,1);
          }break;
        case 12:case 24:case 36:
          core(-40,n===36?26:18,16,11);wing([[-40,4],[-32,21],[1,19],[48,6],[15,4]],8);
          pods(-21,36,14,12,10);rails(18,55,9,n===12?8:6);
          if(n===24){
            pods(-2,43,13,10,10);
            wing([[-28,6],[-18,18],[40,6],[18,5]],5,6);
            pair(s=>beam([-6,10,s*16],[8,10,s*10],1.3,1));
          }
          if(n===12)wing([[-20,4],[-21,18],[45,9],[38,6]],4,6);
          if(n===36){wing([[9,0],[10,6],[41,.6]],5,2);section(29,30,0,5,6,6,3);section(23,19,0,6,9,2,0);
            box(35,9,0,15,.5,1,1);
            pods(-23,22,19,7);pods(-32,12,21,6);deckGuns(-13,12,5)}
          bridge(-22,8);break;
        case 20:core(-41,42,14);
          section(-3,17,0,17,6,4,3);
          for(const s of [-1,1])beam([-8,8,s*5],[2,8,-s*5],1.2,1);
          for(const x of [-23,21])pair(s=>{
          beam([x,0,s*4],[x*1.2,0,s*19],2);block(x*1.2,20,s*19,8,7);box(x*1.2,4,s*19,3,1,6,1)
        });break;
        case 25:core(-40,39,11);pods(-26,23,10,10);block(33,21,0,29,10);bridge(-14);break;
        case 29:
          core(-42,44,10,5);pods(-5,72,11,13,10);pods(-23,32,16,10,8);
          pair(sign=>{
              beam([-25,6,sign*19],[15,6,sign*10],2.4,0);
              beam([5,7,sign*7],[35,7,sign*7],1.3,1);
              beam([4,7,sign*7],[38,4,sign*3],1.1,3);
          });
          if(fitting(d.parts?.[0])==='spinal')coils(-18,46,9);
          else bank(-13,3,9);
          bridge(-28);break;
        case 31:core(-42,37,15);pair(s=>{for(let j=0;j<4;j++)bay(-29+j*19,12*s,s)});bridge(-25);break;
        case 32:pods(0,88,14,11,9);for(const x of [-26,25])block(x,8,0,28,5);bridge(-22,6,-14);break;
        case 33:core(-40,46,14);pods(-30,18,14,13,11);pair(s=>{for(let j=0;j<3;j++){
            const u=-16+j*16;
            bay(u,12*s,s);
            beam([u+4,6,16*s],[u+8,6,9*s],1.5,0);
          }});bridge(-26);break;
        case 37:
          core(-30,40,6,6);block(34,14,0,37,9);
          wing([[11,2],[32,19],[41,2]],5);
          pair(s=>beam([15,3,1*s],[32,4,15*s],1.2,0));break;
        case 38:core(-27,43,10,7);bridge(-4);break;
        case 39:core(-36,31,28,6);core(10,46,9,7);bridge(11);break;
        case 40:core(-25,44,10);block(14,42,0,16,9);bridge(6);break;
        case 42:pods(0,76,13,9);block(33,16,0,29,9);wing([[34,0],[34,15],[48,.5]],7);break;
        case 43:core(-42,44,19);bridge(-9);break;
        case 44:core(-38,36,12);block(-11,52,10,9,8);m.gun(47,1,14,67,2);break;
        case 45:core(-18,46,13);pods(1,35,10,9);bridge(1);break;
        case 46:core(-40,26,29);wing([[-37,0],[-29,20],[45,3]],5);break;
        case 47:core(-41,44,11);wing([[-39,1],[-16,9],[28,7],[45,1]],6);pods(-6,50,6,4);bridge(5);break;
        case 48:core(-29,24,12,5);wing([[5,0],[6,11],[47,1]],6,1);
          wing([[-44,23],[-39,7],[31,3],[-15,16]],8);
          wing([[0,1],[0,12],[43,.4]],7);
          pods(-6,56,9,8);break;
      }
    }
    // Curved, tapered cross sections for carapaces, mandibles and swept foils.
    function organic(){
      const dark=n>12;
      function shell(x,l,w,h,y=0,z=0,mat=0){
        m.loft([[-.52,.1],[-.37,.8],[-.16,1],[.1,.93],[.35,.56],[.53,.04]].map(([a,b])=>[a*l,b*w,b*h]),fine?16:6,mat,{cx:x,cz:z,cy:y});
      }
      function arm(a,b,start,bend,end,width,rise=0,base=0,layer=0,mirror=true){
        for(const s of mirror?[-1,1]:[1]){
          const at=t=>{
            const u=1-t;
            return [a+(b-a)*t,base+rise*Math.sin(t*Math.PI),s*(u*u*start+2*t*u*bend+t*t*end)];
          };
          const steps=close?(d.detail===3?26:18):fine?10:5;
          let prev;
          for(let j=0;j<=steps;j++){
            const t=j/steps,[x,y,z]=at(t);
            const w=width*(.012+Math.pow(1-t,.82)*(.47+Math.sin(Math.PI*Math.pow(t,.58))*.75));
            const h=w*(dark?.59:.42)*(1+plateLevel*.11);
            const ring=[[0,h],[w*.65,h*.45],[w,0],[w*.4,-h*.8],[0,-h],[-w*.72,-h*.6],[-w,0],[-w*.74,h*.5]].map(([v,u])=>[x,y+u,z+v]);
            if(prev){
              for(let k=0;k<8;k++){
                const q=(k+1)%8,mat=k===6&&fine?1:k===3?3:layer;
                const face=[prev[k],ring[k],ring[q],prev[q]];
                m.quad(...(a>b?face:face.reverse()),mat);
              }
              if(close){
                beam(prev[0],ring[0],dark?.14:.23,(j%5===0||!dark)?4:1);
                if(!dark||plateLevel){
                  beam(prev[2],ring[2],.21,j%6?1:4);
                  beam(prev[6],ring[6],.21,j%6?1:4);
                }
                if(j%3===0){
                  beam(ring[7],ring[0],.22,3);
                  beam(ring[0],ring[1],.22,3);
                }
                beam(prev[1],ring[1],.12,1);
                beam(prev[7],ring[7],.12,1);
                if(dark&&j%2===0)beam(prev[5],ring[5],.15,4);
                if(dark && j<14 && j%2===0)m.spike(ring[s>0?6:2],[x-2,y+.6,z-s*(w+1.7)],.82,1);
              }
            }
            prev=ring;
          }
        }
      }
      const pearl=(x,r,y=0)=>{
        m.lathe(Array.from({length:13},(_,j)=>[Math.max(.01,r*Math.sin(j*Math.PI/12)),y-r*Math.cos(j*Math.PI/12)]),1,{x,n:24});
        if(fine){
          m.torus(x,y,0,r,.33,4,28,'x');
          m.torus(x,y,0,r,.32,4,30);
          for(const s of [-1,1])m.torus(x,y+s*r*.58,0,r*.82,.28,4,28);
        }
      };
      const ribs=(a,b,z,count)=>{for(let i=0;i<count;i++)pair(s=>beam([a+(b-a)*i/count,0,s*2],[a+(b-a)*(i+.6)/count,0,z*s],.45,3))};
      const crest=(x,h)=>{shell(x,24,6,3,6);m.spike([x,5,0],[x-3,h,0],2,1);};
      const crown=count=>{
        for(let j=0;j<count;j++){
          const tip=n===24?47-j*2+Math.sin(j*4)*5:47-j*5;
          arm(-40+j*2,tip,2+j,34-j*3,15-j*3,n===24?2.2+j%3*.52:n===36?3-j*.22:4.4-j*.23,7-j*1.9,-3+j*.8,j%3===1?3:0);
        }
      };
      if(dark){
        // Curved overlapping keels, inset conduits and side ribs.
        const short=[13,14,15,18,20,21,22,23,26,27,30,34,35].includes(n);
        const stop=short?-13:[25,29,32,33].includes(n)?-3:33;
        arm(-43,stop,1,11,1,3.4,6,3,3);
        arm(-41,stop-3,1,13,2,2.2,7,3);
        if(fine) {
          arm(-42,stop,0,5,0,.64,8,3,1);
          for(let j=1;j<=8;j++){
            const t=j/9,x=-41+(stop+40)*t, y=3+Math.sin(t*Math.PI)*8;
            pair(s=>beam([x,y,s*2],[x+2,y-2,s*6],.3,j%4?3:4));
          }
        }
      }
      switch(n){
        case 1:case 2:case 6:
          shell(0,86,7,5);shell(28,26,4,3,3,0,1);
          arm(-24,n===2?40:14,3,n===2?30:29,n===2?6:23,n===2?11:6,4);
          arm(-37,9,1,20,4,4,-3);
          arm(-28,43,3,7,1,2.8,6);
          if(n===1){arm(-32,29,3,22,5,3,7);arm(4,-32,2,17,22,6,6,2)}
          if(n===2){arm(-13,36,6,13,2,14,4,2);arm(32,-19,2,17,12,10,6,1);shell(-5,37,13,6,1);arm(-25,20,18,13,1,6,6,4)}
          if(n===6){arm(28,-30,0,20,22,7,-2);arm(-18,4,9,19,23,5,5);shell(-16,19,8,4,4)}
          if(n===6)arm(-15,37,2,23,2,5,6);
          break;
        case 3:case 4:case 8:case 11:
          shell(-28,31,8,6);
          if(n===3||n===4){
            shell(3,89,4,4);
            arm(-30,25,4,12,2,2.6,5);
            arm(-21,7,3,12,11,3,-6);
          }
          if(n===3){
            shell(-36,13,8,7,2);
            arm(-31,12,3,20,11,2,-6);
            pair(s=>shell(-2,11,2,1,3,10*s,1));
          }
          if(n===4){for(let j=0;j<5;j++)arm(-34+j*15,-22+j*15,17*Math.sin(j*.6),19*Math.sin((j+.5)*.6),17*Math.sin((j+1)*.6),1.7);break}
          arm(-39,44,2,n===3?38:35,n===11?1:9,n===11?7:5,4);
          if(n!==3){pearl(6,7);m.torus(6,0,0,9,.5,1,36);pair(s=>beam([6,0,6*s],[7,3,18*s],.28,4))}
          if(n===8){
            arm(-33,35,2,22,16,2.4,-4);crest(-20,9);
            arm(-12,40,13,19,14,3.6,3);
            m.torus(6,0,0,9,.55,4,32,'x');
          }
          if(n===11){
            shell(37,16,6,5);crest(-32,14);
            for(const x of [-18,6,27])pair(s=>{
              m.spike([x,1,16*s],[x+3,3,23*s],2.4,1);
              shell(x,9,3,2,2,16*s);
            });
          }
          break;
        case 5:shell(9,72,9,5);shell(-12,47,21,9);
          for(let i=0;i<12;i++)m.shaped(([x,y,z])=>[x*Math.cos(i*.524)-z*Math.sin(i*.524)-12,y,z*Math.cos(i*.524)+x*Math.sin(i*.524)],1,()=>arm(1,20,2,12,1,3,3,7,0,false));
          pearl(-12,4,10);break;
        case 7:case 19:case 28:case 31:
          shell(0,87,n===31?10:8,7);
          for(let j=0;j<(n===28?6:4);j++)arm(-42+j*10,8+j*12,2,23-j*1.8,n===31?17-j*2:3,6-j*.56,6-j*.6,j*.45);
          if(n===31){
            for(let j=0;j<4;j++){
              arm(-39+j*10,12+j*10,1,30-j*2,22-j*6,5.7,12,2+j);
              arm(-36+j*10,20+j*10,4,25-j*2,13-j*3,.7,14,3+j,1);
            }
            arm(8,41,4,2,9,2,4,6);
          }
          if(n===28)for(let j=0;j<5;j++)arm(-40+j*12,10+j*8,2,27,16-j*3,4.8-j*.42,6,3);
          if(n===19)for(let j=0;j<4;j++){
            arm(-9,47-j*2,10,17,j*4,.42,3-j);
            arm(-34+j*14,13+j*10,2,26-j*2,12-j,3,9,3);
          }
          if(n===7){
            shell(4,36,11,6,7,0,1);arm(-24,49,5,24,5,5,8);
            for(let j=0;j<3;j++)arm(-36+j*12,-14+j*9,5,19,23-j*2,4,-2);
            arm(0,47,2,18,6,5,4,7);arm(15,48,6,6,2,2,5,5);
          }
          break;
        case 9:shell(14,54,15,7);arm(-13,39,16,22,1,6,8);arm(-16,45,19,14,1,9,4);arm(-12,36,22,13,4,11,5,1);
          for(let j=-3;j<=3;j++){const z=j*5;const end=-42+Math.abs(j)*3+Math.sin(j*2)*4;arm(end,13,z,z+(j%2?13:-8),z*.5,1,3+j,0,1,false);shell(end,9,2,1,0,z)}break;
        case 10:case 12:
          shell(0,90,9,6);for(let j=0;j<4;j++){
            shell(-j*4,83-j*14,11-j*1.7,3,j*4);
            shell(-j*4,79-j*14,11-j*1.7,2,j*4-1,0,4);
            arm(-37+j*5,46-j*8,4,21-j,4+j*3,3,5,j*2);
          }
          if(n===10){
            arm(-18,44,4,19,11,4,-4);pearl(3,4,11);
            for(let j=0;j<3;j++){
              arm(-35,32-j*6,1,24-j*2,9,2.1,3,6+j*3,1);
              crest(-12+j*9,20-j*2);
            }
          }
          if(n===12)for(let j=0;j<3;j++)arm(-35+j*18,-5+j*16,7,27,21,6,12,3);
          crest(-14,23);break;
        case 13:case 15:case 20:case 27:case 32:
          shell(-32,26,11,5);
          arm(-40,47,3,n===13?19:n===27?29:21,n===13?7:n===27?12:13,n===13?2.7:n===32?2.5:5,4);
          if([15,32].includes(n))shell(2,87,4,3);
          if(n===20)arm(-35,48,1,9,4,3.5,-2);
          ribs(-35,n===27?-17:0,12,5);
          if(n===27)arm(-40,42,1,24,12,.85,1);
          if(n===13)arm(-38,12,2,20,17,1.8,8);
          if(n===32){arm(-39,48,3,10,9,2,1);ribs(-26,28,8,8)}
          break;
        case 14:case 18:case 23:
          shell(-19,47,7,4);shell(2,89,2,2);
          arm(-43,47,1,30,3,5,n===18?21:18,0,0,false);
          arm(-43,38,1,-16,-3,2,-4,0,3,false);
          ribs(-36,18,8,5);
          if(n===18){arm(-39,38,0,4,1,2,3);arm(-41,19,3,29,13,1.8,12,0,0,false)}
          if(n===23){
            for(let j=0;j<3;j++)arm(16,-45,1,25,14+j*3,.55,7-j*3,0,1);
            arm(-40,46,1,17,1,4,10);crest(-29,19);m.torus(-32,0,0,12,.45,1,32,'x')}
          break;
        case 16:case 24:case 36:
          shell(-14,61,n===24?10:14,9);crown(n===24?8:6);
          if(n===36){arm(-43,49,2,9,0,3,8,4);arm(-43,40,1,25,17,2,6,5)}
          if(n===36)for(let j=-3;j<=3;j++)shell(5,86-Math.abs(j)*6,1.3,2,2,j*5);
          if(n===16)arm(-42,40,4,34,10,5,9);break;
        case 17:case 25:case 29:
          shell(-2,90,n===25?1.75:3,3);arm(-39,n===25?8:23,2,20,21,n===17?2.5:3,8);
          arm(-25,43,1,n===17?5:12,n===17?2:12,2.8,-2);
          if(n===29)arm(-27,35,3,16,14,2,4);
          if(n===25)arm(-18,44,3,16,9,1.3,2);
          break;
        case 21:case 26:case 33:
          shell(-30,28,10,7);arm(-42,41,1,36,9,7,5);
          if(n!==21)shell(0,90,4,3);
          for(let i=0;i<(n===26?2:6);i++)arm(-37,3+i*3,1,10+i*2,i*2+1,2,2-i*.8);
          if(n===33){
            ribs(-30,9,13,8);
            arm(-33,38,2,13,2,2,2,1);
            for(let x=-21;x<17;x+=6)pair(s=>beam([x,3,4*s],[x+6,2,13*s],.4,1));
          }break;
        case 22:case 30:case 34:case 35:
          shell(-29,31,8,6);arm(-42,45,2,32,n===34?2:10,5,5);
          if(n===30){shell(31,30,3,3);shell(0,90,1.1,1);pair(s=>{beam([-21,2,0],[0,3,14*s]);beam([0,3,14*s],[26,2,0])})}
          else shell(0,88,n===35?9:3.6,6);
          if(n===35){arm(-30,42,5,32,3,2.6,12);arm(35,-47,4,24,21,.44,13);arm(43,-46,3,19,17,.4,-6);for(let i=0;i<4;i++)arm(-34,45,2,8+i*4,4-i,.44,5-i,4);arm(-39,39,5,35,5,3,-5);m.torus(-27,0,0,13,.45,1,24,'x')}
          else if(n!==30)ribs(-25,26,14,n===34?7:4);
          if(n===34)for(let j=-24;j<24;j+=12)pair(s=>{
            beam([j,1,s*14],[j+12,1,0],.45,1);
            beam([j,1,0],[j+12,1,s*14],.45,1);
          });
          if(n===22)arm(-37,42,3,22,5,2,-4);
          break;
      }
    }
    function propulsion(){
      const drive=family;
      const spacing=d.spacing||1, f=d.engineScale||1;
      function nozzle(x,z,r,angle=0,y=0,body=7){
        const a=(angle+(Math.sign(z)||1)*(d.vector||0))*Math.PI/180, c=Math.cos(a),s=Math.sin(a);
        const at=([u,v,w])=>[x+c*u*f-s*w*f,y+v*f,z+s*u*f+c*w*f];
        m.shaped(at,f,()=>{
          m.nozzle(0,0,0,r,body);
          if(!alien && fine){
            m.loft([[-.66,r*.64,r*.64],[.08,r*.68,r*.68]],12,9);
            m.torus(-.7,0,0,r*.68,r*.1,3,12,'x');
            m.torus(-.85,0,0,r*.46,r*.08,2,12,'x');
            m.torus(-.78,0,0,r*.84,r*.072,9,12,'x');
            if(close && r>2)for(let j=0;j<8;j++){
              const a=j*Math.PI/4,p=r*Math.cos(a),q=r*Math.sin(a);
              beam([.3,p,q],[body*.73,p*.98,q*.98],r*.09,0);
            }
          }
          if(fine)for(const u of [1,body*.65])m.torus(u,0,0,r*1.06,.34,0,14,'x');
        });
        const u=c*(d.length||1),v=s*(d.width||1),len=Math.hypot(u,v);
        m.engines.at(-1).push(-u/len,-v/len);
      }
      const home=alien?-33:-24;
      const socket=(x,z,width=2.3,y=0)=>beam([home,0,0],[x,y,z],width,3);
      switch(drive){
        case 'H37':
          socket(-38,0,3);m.loft([[-47,8,8],[-33,9,9],[-26,4,4]],16,0);nozzle(-51,0,7,0,0,10);
          for(let j=-44;j<-28;j+=4)m.torus(j,0,0,8,.7,3,18,'x');break;
        case 'H38':
          pair(s=>{const z=s*19*spacing;
            socket(-28,z,3);
            if(!alien){
              beam([-17,1,0],[-28,1,z],1.8,0);
              beam([-23,2,0],[-31,2,z],.48,8);
              for(let j=1;j<=3;j++)beam([-24-j,2,j*z*.21],[-17-j*2.5,2,j*z*.21],.52,3);
            }
            m.shaped(([x,y,v])=>[-32+x*.95+v*s*.31,y,z-x*s*.31+v*.95],1,()=>block(0,19,0,9,8));
            if(!alien)mantle(-42,-19,Math.abs(z)-4,Math.abs(z)+5,Math.abs(z)-7,Math.abs(z),6,.46,8,s);
            nozzle(-46,z+s*4.5,3.4,-s*19)});break;
        case 'H39':
          for(const x of [-30,24])pair(s=>{
            const z=19*s*spacing;socket(x,z,2);m.lathe([[6,-3],[8,1],[6.5,5]],3,{x,z,n:14});
            m.lathe([[5,5],[3.2,6]],0,{x,z});
            m.torus(x,5,z,4,.7,0,16);
            if(moving && fine){
              const a=((x<0?-s*30:-s*150)+s*(d.vector||0))*Math.PI/180;
              m.engines.push([x,1,z,1.8*f,-Math.cos(a),-Math.sin(a)]);
            }else nozzle(x+Math.sign(x)*9,z+s*4,1.8,x<0?-s*30:-s*150,1);
          });break;
        case 'H40':
          socket(-30,0);pair(s=>nozzle(-42,9*s*spacing,1.8,-s*12));m.torus(-25,0,0,18*spacing,3.6*f,alien?1:10,48);
          for(const r of [-3,3])m.torus(-25,0,0,18*spacing+r*f,.82,3,44);
          for(let j=0;j<32;j++){let a=j*Math.PI/16;beam([-25+15*spacing*Math.cos(a),2.7,15*spacing*Math.sin(a)],[-25+21*spacing*Math.cos(a),2.7,21*spacing*Math.sin(a)],.45,j%4?0:4)}
          break;
        case 'H41':
          socket(-42,0);box(-42,0,0,6,4,40*spacing,3);box(-45,0,0,1,1.7*f,39*spacing,2);
          for(let j=-3;j<=3;j++)m.engines.push([-45,0,j*5*spacing,1,-1,0]);break;
        case 'H42':
          pair(s=>{const z=s*12*spacing;socket(-28,z);block(-28,16,z,6,5,4);nozzle(-16,z*.69,2,s*157,5,12)});break;
        case 'H43':
          pair(s=>{for(let j=-3;j<=3;j+=2){const x=j*10,z=17*s*spacing;beam([x,1,0],[x,1,z],1.35);nozzle(x+3,z+s*3,1.45,-s*133,1)}});break;
        case 'H44':
          socket(-23,-12*spacing,3);m.loft([[-40,6,6],[-29,8,8],[30,8,8],[42,1,1]],16,alien?1:10,{cz:-12*spacing});
          for(let j=-36;j<=30;j+=11){
            m.torus(j,0,-12*spacing,7.9,.65,3,20,'x');
            if(fine)m.torus(j+.83,0,-12*spacing,8,.28,0,20,'x');
          }
          pair(s=>beam([-29,5,-12*spacing+4*s],[30,5,-12*spacing+4*s],.5,3));
          beam([-8,2,0],[8,2,10],2,0);
          nozzle(-47,-12*spacing,5);break;
        case 'H45':
          pair(s=>{beam([-44,0,12*s],[-6,0,5*s],1.5);beam([-32,0,10*s],[-12,0,6*s],2.2,0)});
          for(let j=-4;j<4;j++)beam([-47+j*j*.38,0,j*5],[-47+(j+1)**2*.38,0,(j+1)*5],3,0);
          socket(-29,0);nozzle(-31,0,3);break;
        case 'H46':
          pair(s=>{socket(-34,8*s*spacing);nozzle(-41,8*s*spacing,2.4)});
          for(const x of [-23,4]){
            section(x,26,0,25,5,5,3);
            m.torus(x,8,0,10*f,1.6,0,24);
            m.torus(x,8,0,8*f,.48,alien?2:9,24);
            if(!moving||!fine)m.shaped(([u,v,w])=>[x+u*f,8+v,w*f],f,()=>impeller(m));
            m.lathe([[2,8],[2.5,9],[1.6,10]],2,{x});
          }break;
        case 'H47':pair(s=>{const z=Math.max(19,25*spacing)*s;
          beam([33,0,0],[27,0,z],2.6);beam([40,0,0],[28,0,z],1.2,0);
          block(23,14,z,6,5);nozzle(13,z,2.2,-s*5)});break;
        case 'H48':
          pair(s=>{beam([-43,1,s*15*spacing],[21,1,0],3);beam([-43,3,s*15*spacing],[21,3,0],.5,1)});
          coils(-37,22,6);nozzle(-42,0,2.3,0,6);break;
        default:
          if(alien){
            const x=n===23?-42:-41; m.torus(x,0,0,4.5,.75,1,18,'x');
            nozzle(x-3,0,3.6);
          } else {
            const count=[6,14,16,26,32].includes(n)?2:[1,13,25,27,28,29,31,33,34,35,36].includes(n)?3:n%3+2;
            for(let j=0;j<count;j++){
              const z=(j-(count-1)/2)*(count===2&&[14,16,26,32].includes(n)?26:count===3?8.3:5.7);
              socket(-40,z*spacing,2.3);
              const r=count<=3?3.18:2.35;
              if(fine)section(-40,9,z*spacing,r*2.55,.1,r*2.6,3);
              nozzle(-47,z*spacing,r);
              if(fine){
                box(-40,r*1.3,z*spacing,6,.5,r*1.65,0);
                for(let k=0;k<4;k++)box(-42+k*1.24,r*1.44,z*spacing,.6,.3,r,3);
              }
            }
          }
      }
    }
    function shellWeapon(x,y,z,k,type,tip,w){
      if(type==='rack'){
        m.lathe([[2*k,y-k],[2.1*k,y+k],[.5*k,y+2*k]],1,{x,z});
        m.torus(x,y+.8*k,z,2.4*k,.4*k,4,20);
        return;
      }
      if(w==='shards')for(let j=-1;j<=1;j++){
        m.spike([x,y+k,z+j*1.5*k],[tip[0],tip[1],z+j*k],.7*k,4);
      }
      const end=tip[0],l=Math.max(4,end-x);
      m.loft([[x-4*k,1.7*k,1.3*k],[x,2.5*k,1.9*k],[x+l,.34,.34]],12,3,{cz:z,cy:y});
      pair(s=>beam([x-3*k,y,z+s*1.6*k],[end,tip[1],z+s*.52*k],.42*k,1));
      m.torus(end,tip[1],z,.7*k,.22*k,4,12,'x');
    }
    function mounts(){
      for(const [i,w] of (d.parts||[]).entries()){
        if(!w||w==='empty')continue;
        const {base:[x,y,z],tip,type,size:k}=socketFor(d,i,w);
        beam([CONCEPTS[id].pad[0],0,CONCEPTS[id].pad[2]],[x,y,z],1.6*k,3);
        if(alien){
          pair(s=>beam([x-4*k,Math.max(0,y-6),z+s*3*k],[x,y,z],.54*k,1));
        }
        if(alien){
          shellWeapon(x,y,z,k,type,tip,w);
        }else if(type==='rack'){
          section(x,8*k,z,6*k,y,3*k,3);
          if(w==='nuclear'){
            m.loft([[-6,2.6,2.6],[5,2.6,2.6],[7,1.5,1.5]],14,3,{cx:x,cy:y,cz:z});
            for(const dx of [-4,-2,4])m.torus(x+dx,y,z,2.7,.45,1,14,'x');
            continue;
          }
          for(let j=-1;j<=1;j++)pair(s=>box(x+2*j*k,y+1.7*k,z+s*k,1.45*k,.52*k,1.6*k,1));
        }else if(type==='spinal'){
          if(rigged){
            const l=tip[0]-x-5;
            box(x+l/2,tip[1],z,l,2.3,2.3,3);
          }else {
            m.gun(tip[0],tip[1],tip[2],tip[0]-x,1.7);
            m.loft([[-3,1.55,1.55],[-1,1.76,1.76],[.12,1.58,1.58]],10,3,{cx:tip[0],cy:tip[1],cz:z});
            m.torus(tip[0]+.14,tip[1],z,1.12,.21,9,12,'x');
          }
          for(let j=x;j<tip[0]-1;j+=4)m.torus(j,tip[1],z,1.8,.34,j%3?0:9,10,'x');

        }else if(type==='emitter'){
          m.torus(x+3*k,y+k,z,2*k,.65*k,4,12,'x');
          m.loft([[x,2*k,2*k],[x+6*k,.5*k,.5*k]],10,1,{cy:y+k,cz:z});
        }else if(!rigged)m.turret(x,y+.8125*k,z,3.75*k,2);
      }
    }
    const [sx,sy,sz]=yardScale(d,radius);
    m.shaped(([x,y,z])=>[x*sx,y*sy,z*sz],Math.min(sy,sz),()=>{
      if(d.bare);
      else if(alien && n===23)m.shaped(([x,y,z])=>[-x,y,-z],1,organic);
      else if(alien)organic();
      else {
        // Draw inboard at the nose. Weapons and drive sockets keep their true dimensions.
        const shape={
          3:[6,.54],7:[16,.54],8:[33,.64],9:[7,.74],10:[4,.6],12:[0,.71],15:[21,.48],
          19:[24,.59],22:[9,.48],24:[0,.73],28:[18,.67],29:[-13,.46],
          33:[10,.65],36:[1,.72],38:[14,.57],39:[11,.64],43:[30,.77],45:[5,.44],48:[10,.53]
        }[n];
        if(shape){
          const [start,end]=shape;
          m.shaped(([x,y,z])=>[x,y,z*(1-(1-end)*Math.max(0,(x-start)/(46-start)))],1,human);
        }else human();
        navalArmor();
      }
      const first=m.engines.length;
      if(d.mirror){
        // Reflect across the centerline, then restore outward normals.
        const start=m.out.length;
        m.shaped(([x,y,z])=>[x,y,-z],1,propulsion);
        for(let j=start;j<m.out.length;j+=21){
          for(let k=0;k<7;k++){
            const a=j+7+k,b=a+7,t=m.out[a];m.out[a]=m.out[b];m.out[b]=t;
          }
          for(let k=0;k<3;k++)for(let v=3;v<6;v++)m.out[j+k*7+v]*=-1;
        }
        for(let j=first;j<m.engines.length;j++)m.engines[j][5]*=-1;
      }else propulsion();
      if(fine && !d.bare) mounts();
      if(d.trim===0)for(let i=6;i<m.out.length;i+=7)if(m.out[i]===4||m.out[i]===9)m.out[i]=1;
    });
  };
  if(d.detail>1)draw.medium=yardModel({...d,detail:1},radius,rigged,moving);
  if(d.detail!==0 && (family==='H39'||family==='H46')){
    if(!moving)draw.animate=()=>yardModel(d,radius,rigged,true);
    else {
      const [sx,sy,sz]=yardScale(d,radius);
      draw.motion={family,sx,sy,sz,f:d.engineScale||1};
    }
  }
  if(!alien && d.detail!==0 && !rigged)draw.rig=()=>yardModel(d,radius,true);
  if(rigged)draw.mounts=d.parts.map((w,i)=>{
    if(w==='empty')return null;
    const {reach,at}=mountData(d,i,w,radius);
    return {at,reach,piston:fitting(w)==='spinal',scale:yardScale(d,radius)[0]};
  }).filter(Boolean);
  return draw;
}
function stockDesign(id){
  const bp=CONCEPTS[id], unit=yardBase(id);
  return {blueprint:id,drive:bp.drive,detail:2,parts:unit?.weapons.map(g=>g.weapon)||[]};
}
function installFleet(){
  for(const [unit,id] of Object.entries(CONCEPT_BY_UNIT)){
    const base=DATA.ships[unit],d=stockDesign(id);
    MODELS[base.model]=yardModel(d,base.radius);
  }
}
