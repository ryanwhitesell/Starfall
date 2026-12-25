from pathlib import Path
p=Path('stations.js')
s=p.read_text().replace('bar(iron,tip,add(tip,[0,-13,0]),.15)','bar(33,tip,add(tip,[0,-13,0]),.24)').replace('bar([red,18,bone,22][(i+8)%4]','bar([22,18,32,28][(i+8)%4]').replace('box(6,x,y+4,z,6.1,1.25,5.1)','box(6,x,y+3.75,z,4.8,.55,5.1)').replace('box(6,0,y,z+3.55,80,.45,.18)','box(25,0,y,z+3.55,80,.29,.18)').replace('if(detail)for(let j of [-1,1])for(let k=-2;k<=2;k++)box','''if(detail){
      for(let j of [-1,1]){
        bar(iron,[x+3,19,-6],[x+3.82,19,-6],7.85,16);
        bar(33,[x+2.85,19,-6],[x+3,19,-6],7.88,16);
        box(iron,x,19,-6+j*7.28,6.3,2.1,.65);
        box(28,x,16,-6+j*7,6.1,1,.7);
        for(let t=-2;t<=2;t++)box(t===1?26:32,x+t,22,-6+j*6.7,.72,1.62,.6);
        for(let k=-2;k<=2;k++)box(6,x+k,19,-6+j*7.67,.56,.39,.28);
      }
      if(i%3===0)dome(x,27,-6,3.6);
      else {
        box(i%2?22:18,x,28,-6,5,3,4);
        for(let t=-1;t<=1;t++)bar(iron,[x+t,29,-6],[x+t,32+2*S(i+t),-6],.23)
      }
    }
    if(detail)for(let j of [-1,1])for(let k=-2;k<=2;k++)box''')
s=s.replace('r=18-Math.abs(j)*2.7','r=21.8-Math.abs(j)*3.9').replace('3+9*(1-t)**3','2.35+6*(1-t)**3').replace('3.5*S(Math.PI*t)','2.4*S(Math.PI*t)').replace('y-8,7],[y,10],[y+5,6],[y+18,.15]],9);','''y-8,7],[y-2,8],[y+2,7],[y+5,5],[y+8,3.4],[y+18,.15]],16);
if(detail)for(let q=0;q<13;q++){
 let b=q*T/13;
 let at=(r,h)=>add(P(R,a,y+h),P(r,b,0));
 tube(q%3?7:8,[[at(4,-14),.1],[at(8,-6),1.15],[at(8.6,1),.9],[at(6,6),.63],[at(5,9+7*S(q*3)**2),.03]],6);
 line(q%4?6:10,at(8.1,-3),at(8.1,-2.55),.23);
}''').replace('a+s*.24,5+62*t','a+s*.24,3+64*t').replace('3+28*(1-t)**3','3+24*(1-t)**3').replace('arc(5,76,6.9,1,.5)','arc(5,76,6.9,.42,.32)')
p.write_text(s)
p=Path('Viewer.html')
s=p.read_text().replace('1.14+.37*tex','1.02+.23*tex').replace('1.)*.38','1.)*.22').replace('grad*2.7','grad*1.35').replace('vec3(.6,.23,.035)','vec3(.34,.125,.014)').replace('x=i===2?-.25:.46','x=i===2?-.29:i===1?.04:.68').replace('?.17:i===1?.13:.35','?.23:i===1?.19:.42').replace('1.15,.98,.78','1.04,.89,.73').replace('c.clientWidth*1.6','c.clientWidth*2').replace('c.clientHeight*1.6','c.clientHeight*2').replace('· Scroll to zoom','· Scroll to zoom · <a style="padding:2px 6px" href="v1/Viewer.html">Original viewer</a>')
p.write_text(s)
p=Path('check.cjs')
s=p.read_text().replace('width:850,height:650','width:1536,height:1000').replace("await p.locator('a').getAttribute","await p.locator('#file').getAttribute").replace('await p.locator("a").getAttribute','await p.locator("#file").getAttribute').replace("await p.locator('canvas').screenshot", """if(await p.evaluate(()=>g.getError()))throw Error(name);await p.locator('canvas').screenshot""")
p.write_text(s)
