const {chromium}=require('playwright-core');
const server=require('../server.cjs').createServer();
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port;
  let browser;
  const connections=[];
  server.on('upgrade',(_,socket)=>connections.push(socket));
  try {
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=swiftshader']});
    const page=async link=>{
      const p=await browser.newPage({viewport:{width:800,height:600}});
      p.setDefaultTimeout(60000);
      p.on('pageerror',e=>console.error(e.message));
      p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,300))});
      await p.goto(link);
      await p.waitForFunction(()=>window.game||document.getElementById('error').textContent);
      if (!await p.evaluate(()=>!!window.game)) throw Error(await p.locator('#error').textContent());
      return p;
    };
    const a=await page(url);
    await a.click('[data-go=conquest]');
    await a.click('summary');
    await a.click('#exportBtn');
    const saved=JSON.parse(await a.inputValue('#shareText'));
    if (!saved.systems.length) throw Error('Campaign export failed');
    a.once('dialog',dialog=>dialog.accept());
    await a.click('#importBtn');
    await a.click('[data-go=main]');
    await a.click('[data-go=online]');
    await a.click('#hostGame');
    await a.waitForSelector('#invite');
    console.log('created');
    const b=await page(await a.inputValue('#invite'));
    await b.click('#accept');
    await b.waitForSelector('#pick');
    console.log('joined');
    if(process.argv.includes('fleet')){
      await a.selectOption('[data-field=mode]','fleet');
      await b.waitForSelector('details.fleet',{state:'attached'});
    }
    await b.fill('#lobbyText','Ready!');
    await b.press('#lobbyText','Enter');
    await a.waitForFunction(()=>document.getElementById('lobbyLog').textContent.includes('Ready!'));
    await a.click('#go');
    for (const p of [a,b]) {
      await p.waitForFunction(()=>game.G.started && game.sim.time>3);
      if (await p.evaluate(()=>game.G.net.dead)) throw Error('Match ended early');
      console.log(await p.evaluate(()=>[game.G.me,game.sim.time,game.G.net.dead,game.G.setup.mode]));
    }
    connections[0].destroy();
    await a.waitForFunction(()=>document.getElementById('log').textContent.includes('Reconnected.'));
    await a.waitForFunction(()=>game.sim.time>6.5 && !game.G.net.dead);
    console.log('Creator reconnected and resumed playback');
    await b.evaluate(()=>game.G.net.issue({kind:'resign'}));
    await a.waitForFunction(()=>game.sim.winner===game.sim.players[0].side);
    await b.waitForFunction(()=>game.sim.winner===game.sim.players[0].side);
    console.log('Both clients agree on the winner');
  } catch(e){console.error(e); process.exitCode=1;}
  finally {await browser?.close();server.close();}
})();
