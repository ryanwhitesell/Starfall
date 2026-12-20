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
    if(process.argv.includes('hud')){
      const errors=[];
      a.on('pageerror',e=>errors.push(e.message));
      a.setDefaultTimeout(15000);
      await a.click('[data-go=skirmish]');
      await a.click('#go');
      await a.waitForFunction(()=>game.G.started && game.sim.time>1);
      await a.hover('#build [data-act=build][data-arg=reactor]');
      await a.waitForFunction(()=>document.querySelector('#buildingTip:not([hidden])')?.textContent.includes('Reactor'));
      const base=await a.evaluate(()=>{
        const nexus=game.sim.ships.find(s=>s.p===0 && s.type==='nexus');
        return game.screen(nexus.x,nexus.z);
      });
      await a.mouse.move(base.x,base.y);
      await a.waitForFunction(()=>document.querySelector('#buildingTip:not([hidden])')?.textContent.includes('Command Nexus'));
      console.log('Structure tooltips passed');
      for(const close of ['button','escape','outside']){
        await a.click('#build [data-act=open]');
        await a.waitForSelector('#research .track');
        if(close==='button'){
          await a.evaluate(()=>document.querySelector('#research').scrollTop=1000);
          await a.click('#research [data-act=close]');
        } else if(close==='escape') await a.keyboard.press('Escape');
        else await a.mouse.click(3,120);
        console.log('Checking research dismissal',close);
        await a.waitForSelector('#research',{state:'hidden'});
        if(await a.evaluate(()=>game.G.paused)) throw Error('Unexpected pause');
      }
      console.log('Research close controls passed');
      await a.waitForFunction(()=>game.sound.ctx?.state==='running' && game.sound.playing());
      console.log(await a.evaluate(()=>{
        const tracks=[game.sound.playing()];
        for(const heat of [0,1,1]){
          game.sound.heat=heat;
          game.sound.skip();
          tracks.push(game.sound.playing());
        }
        return tracks;
      }));
      await a.waitForTimeout(1800);
      if(errors.length || await a.evaluate(()=>game.errors.length)) throw Error(errors.join(', ')||'GPU error');
      return;
    }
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
    if(process.argv.includes('waves')){
      await a.selectOption('[data-field=mode]','waves');
      await a.selectOption('[data-field=variant]','assembly');
      await a.selectOption('[data-field=seconds]','30');
      await a.selectOption('[data-field=planet]','siege');
      await a.selectOption('[data-field=orbit]','near');
      await b.waitForFunction(()=>game.lobby.lobby.planet==='siege' && game.lobby.lobby.orbit==='near');
    }
    if(process.argv.includes('fleet')){
      await a.selectOption('[data-field=mode]','fleet');
      await b.waitForSelector('[data-presets]',{state:'attached'});
      await b.click('#appearance summary');
      await b.selectOption('#stylePaint','cobalt');
      await b.click('#rollShape');
      await b.waitForSelector('#resetShape:enabled');
      await b.click('#resetShape');
      await b.click('#rollShape');
      const style=await b.evaluate(()=>game.lobby.styles[game.lobby.styleShip]);
      if (!style.seed || style.paint!=='cobalt') throw Error('Ship appearance not applied');
      await b.click('details[data-fleet] summary');
      await b.click('[data-custom]');
      await b.fill('[data-preset-name]','Line');
      await b.click('[data-preset-save]');
      await b.click('[data-empty]');
      await b.click('[data-more]:enabled >> nth=0');
      await b.fill('[data-preset-name]','Scout');
      await b.click('[data-preset-save]');
      const fleet=await b.evaluate(()=>game.lobby.lobby.slots[1].fleet);
      if (Object.values(fleet).reduce((n,v)=>n+v,0)!==1) throw Error('Scout fleet must contain one squad');
      if (await b.locator('[data-preset-list] option').count()!==2) throw Error('Missing presets');
      await b.selectOption('[data-preset-list]',{label:'Line'});
      await b.click('[data-preset-load]');
      await b.waitForFunction(()=>Object.keys(game.lobby.lobby.slots[1].fleet||{}).length>1);
      await b.selectOption('[data-preset-list]',{label:'Scout'});
      await b.click('[data-preset-load]');
      await a.waitForFunction(expected=>JSON.stringify(game.lobby.lobby.slots[1].fleet)===JSON.stringify(expected),fleet,{timeout:7000});
      const sub=await b.inputValue('#pickSub');
      await b.selectOption('#pickSub',{index:1});
      await b.waitForSelector('[data-preset-list]:disabled',{state:'attached'});
      await b.selectOption('#pickSub',sub);
      await b.waitForSelector('[data-preset-list]:enabled',{state:'attached'});
      await b.waitForFunction(expected=>JSON.stringify(game.lobby.lobby.slots[1].fleet)===JSON.stringify(expected),fleet);
      const invite=await a.inputValue('#invite');
      await b.click('[data-go=online]');
      await a.waitForFunction(()=>game.lobby.lobby.slots[1].control==='open');
      await b.goto(invite);
      await b.reload();
      await b.click('#accept');
      await b.waitForSelector('#pick');
      await a.waitForFunction(expected=>JSON.stringify(game.lobby.lobby.slots[1].fleet)===JSON.stringify(expected),fleet,{timeout:7000});
      if (await b.locator('[data-preset-list] option').count()!==2) throw Error('Preset reload failed');
      console.log('Guest presets, sub-faction switching and rejoin passed');
      await a.click('details[data-fleet="0"] summary');
      await a.click('[data-custom="0"]');
      await a.fill('[data-preset-name]','Host fleet');
      await a.click('[data-preset-save]');
      await a.waitForSelector('[data-preset-list]:enabled');
      a.once('dialog',d=>d.accept());
      await a.click('[data-preset-delete]');
      await a.waitForSelector('[data-preset-list]:disabled');
    }
    await b.fill('#lobbyText','Ready!');
    await b.press('#lobbyText','Enter');
    await a.waitForFunction(()=>document.getElementById('lobbyLog').textContent.includes('Ready!'));
    await a.click('#go');
    for (const p of [a,b]) {
      await p.waitForFunction(()=>game.G.started && game.sim.time>3);
      if (await p.evaluate(()=>game.G.net.dead)) throw Error('Match ended early');
      if (process.argv.includes('fleet')) {
        const appearance=await p.evaluate(()=>Object.values(game.G.shipStyles[1]).some(s=>s.hull && game.G.renderer.meshes.has(s.mesh)));
        if (!appearance) throw Error('Missing guest ship appearance');
      }
      console.log(await p.evaluate(()=>[game.G.me,game.sim.time,game.G.net.dead,game.G.setup.mode]));
    }
    if(process.argv.includes('waves')){
      await a.locator('#waves [data-act=waveAdd]').first().click();
      await b.click('#waves [data-act=warp]');
      await b.click('#mini');
      await Promise.all([a,b].map(p=>p.waitForFunction(()=>game.sim.players[0].queued && game.sim.players[1].drop.x!==game.sim.setup.map.starts[1].x)));
      for (const p of [a,b]) {
        await p.waitForFunction(()=>game.sim.wave.index && game.sim.ships.some(s=>s.jumpTick===900),null,{timeout:150000});
        if(await p.evaluate(()=>game.errors.length)) throw Error('WebGPU error');
      }
      console.log('Wave orders, marker and shared drop passed');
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
