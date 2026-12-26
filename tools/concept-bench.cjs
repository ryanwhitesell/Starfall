const {chromium}=require('playwright-core'), fs=require('fs');
(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=swiftshader']});
 try{
 for (const n of [100,500]){
 const p=await b.newPage({viewport:{width:960,height:540}});
 p.on('pageerror',e=>console.error(e.message));
 const html=fs.readFileSync('dist/index.html','utf8').replace("const map = allMaps().maelstrom;","const map = allMaps().duel;").replace("for (const s of d.slots) s.control = 'ai';","d.map='duel'; d.slots.forEach((s,i)=>Object.assign(s,{control:'ai',faction:i?'alien':'human'})); d.cap="+n/2+"; d.points=50000;").replace('await startMatch(makeSetup(d));','await startMatch({...makeSetup(d),seed:813});').replace('view.w = 1920; view.h = 1080;', 'view.w = 960; view.h = 540;');
 await p.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:html}));
 await p.goto('http://localhost/');
 await p.waitForFunction(()=>window.game);
 console.log(n,await p.evaluate(()=>game.bench(2,900,12)));
 await p.close();
 }
 }finally{await b.close()}
})();

