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
    if(process.argv.includes('yard')){
      const assert=require('node:assert/strict');
      await a.click('[data-go=editors]');
      await a.click('[data-go=conceptHangar]');
      assert.equal(await a.locator('[data-hull]').count(),95);
      await a.click('[data-hull=H29]');
      await a.waitForFunction(()=>game.G.preview && game.sim?.ships.length);
      // the camera moves with WASD, also from a slider, but not while typing a name
      const place=()=>a.evaluate(()=>[game.cam.x,game.cam.z]);
      await a.locator('[data-key="d.length"]').focus();
      const from=await place();
      await a.keyboard.down('w');
      await a.waitForFunction(([x,z])=>Math.hypot(game.cam.x-x,game.cam.z-z)>1,from);
      await a.keyboard.up('w');
      assert.equal(await a.inputValue('[data-key="d.length"]'),'1');
      const name=a.locator('.box input[type=text], .box input:not([type])').first(), still=await place();
      await name.press('d',{delay:300});
      assert.deepEqual(await place(),still);
      await a.evaluate(()=>document.activeElement.blur());
      await a.click('#socketOverlay button:first-of-type');
      await a.waitForSelector('#shipChoices');
      await a.keyboard.press('Escape');
      const choose=async(k,id)=>a.locator('[data-key="'+k+'"]').evaluate((el,v)=>{
        el.value=v;
        if(el.value!==v)throw Error('No option '+v);
        el.dispatchEvent(new Event('input',{bubbles:true}));
      },id);
      const meshCount=await a.evaluate(()=>game.G.renderer.meshes.size);
      for(const drive of ['H39','H46','H39','H46']){
        await choose('d.drive',drive);
        await a.waitForFunction(id=>game.G.renderer.meshes.get('s_view')?.motion?.family===id,drive);
        await a.waitForFunction(id=>game.G.renderer.meshes.get(id==='H39'?'yardVector':'yardRotor')?.count>0,drive);
        assert.equal(await a.evaluate(()=>game.G.renderer.meshes.size),meshCount);
      }
      await choose('d.drive','H38');
      await choose('g.0','swarm');
      await a.click('#save');
      await a.click('[data-load]');
      await a.click('summary:text-is("Export / import as text")');
      await a.click('#exportBtn');
      const {ship}=JSON.parse(await a.inputValue('#shareText'));
      assert.equal(ship.design.drive,'H38');
      assert.equal(ship.weapons[0].weapon,'swarm');
      await a.click('[data-picker="d.drive"]');
      await a.locator('#shipChoices [data-value=H47]').hover();
      await a.waitForFunction(()=>!!game.G.shipHover);
      await a.keyboard.press('Escape');
      await a.waitForFunction(()=>!game.G.shipHover);
      await a.click('#exportBtn');
      assert.equal(JSON.parse(await a.inputValue('#shareText')).ship.design.drive,'H38');
      await a.click('[data-lock-slider="d.spacing"]');
      await a.click('#random');
      assert.equal(await a.inputValue('[data-key="d.spacing"]'),'1');
      await a.click('#undoRandom');
      await a.waitForFunction(()=>game.sim?.ships.some(s=>s.type==='s_view'));
      await a.screenshot({path:'review/builder.png'});
      assert.deepEqual(await a.evaluate(()=>game.errors),[]);
      const result=await a.evaluate(async saved=>{
        const s={...saved,model:'s_yard'};
        const players=[{faction:'human',sub:'line',control:'human',fleet:{s_yard:1},team:0,color:0},
          {faction:'alien',sub:'silent',control:'ai',fleet:{orchid:1},team:1,color:1}];
        await game.start({mode:'fleet',map:game.data.maps.duel,cap:300,fleetSize:300,seed:324,custom:{ships:{s_yard:s},weapons:{}},players});
        const unit=game.sim.ships.find(s=>s.type==='s_yard');
        return [unit?.guns[0].w.name,unit?.def.design.drive,game.G.renderer.meshes.has('s_yard:mid'),game.errors];
      },ship);
      assert.deepEqual(result,['Swarm launcher','H38',true,[]]);
      console.log('H29 assembly, weapon, storage, hover, locks and solo launch OK');
      return;
    }
    if(process.argv.includes('fleets')){
      await a.click('[data-go=fleet]');
      for (const [i,faction] of ['human','alien'].entries()){
        const slot='[data-slot="'+i+'"]';
        await a.selectOption(slot+'[data-field=faction]',faction);
        for (let j=0;j<4;j++) await a.selectOption(slot+'[data-field=sub]',{index:j});
      }
      await a.click('#go');
      await a.waitForFunction(()=>game.G.started && game.sim.time>4);
      await a.screenshot({path:'review/match.png'});
      const result=await a.evaluate(()=>[game.sim.players.map(p=>p.faction),game.errors]);
      console.log(result);
      if(result[0].join()!=='human,alien'||result[1].length) throw Error('Fleet render failed');
      return;
    }
    if(process.argv.includes('solo')){
      for(const [mode,percent] of [['skirmish',75],['fleet',150],['waves',175]]){
        await a.click('[data-go='+mode+']');
        const globe=a.locator('#planetPreview canvas');
        await globe.waitFor();
        if(await a.locator('#rerollPlanet').count()) throw Error('Unexpected reroll on a preset');
        await a.selectOption('[data-field=planet]','random');
        const before=await globe.getAttribute('data-world');
        await a.click('#rerollPlanet');
        const world=await globe.getAttribute('data-world');
        if(before===world) throw Error('Reroll did not change planet');
        await a.selectOption('[data-field=mapScale]',String(percent));
        if(await globe.getAttribute('data-world')!==world) throw Error('Map size rerolled planet');
        await a.click('#go');
        await a.waitForFunction(()=>game.G.started && game.sim.tick>10);
        if (await a.evaluate(()=> 'random/'+game.G.setup.planetSeed)!==world) throw Error('Solo planet changed at launch');
        const valid=await a.evaluate(([mode,percent])=>{
          const {map}=game.G.setup;
          return game.sim.size===420*percent/100 && map.starts[0].x===-300*percent/100 &&
            map.nodes[0].z===82*percent/100 && game.setup(mode).map.size===map.size &&
            game.data.maps.duel.size===420 && !game.errors.length;
        },[mode,percent]);
        if(!valid) throw Error('Solo scale or saved setting failed in '+mode);
        console.log(mode,percent+'% map scale and persistence passed');
        await a.reload();
        await a.waitForFunction(()=>window.game);
      }
      return;
    }
    if(process.argv.includes('hud')){
      const errors=[];
      a.on('pageerror',e=>errors.push(e.message));
      a.setDefaultTimeout(15000);
      await a.click('[data-go=skirmish]');
      await a.click('#go');
      await a.waitForFunction(()=>game.G.started && game.sim.time>1);
      const checkTransparency=async (value,floating)=>{
        await a.locator('#barAlpha').evaluate((slider,v)=>{
          slider.value=String(v);
          slider.dispatchEvent(new Event('input',{bubbles:true}));
        },value);
        await a.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await a.waitForTimeout(250);
        const colors=await a.evaluate(()=>{
          const alpha=selector=>{
            const style=getComputedStyle(document.querySelector(selector));
            const channels=style.backgroundColor.match(/[0-9.]+/g);
            return Number(channels[3] ?? 1);
          };
          return ['#top','#barTools','#bar','#mini','#cards','#side','#build .body button','#top button'].map(alpha);
        });
        const expected=1-value;
        const panels=floating ? [expected,expected,0,expected,expected,expected] : [expected,expected,expected,0,0,0];
        if(panels.some((v,i)=>Math.abs(v-colors[i])>0.01) || colors.slice(6).some(v=>v>expected+0.01))
          throw Error('Incorrect HUD surface opacity: '+colors);
      };
      await checkTransparency(0,false);
      await checkTransparency(0.85,false);
      // Read the rendered scene directly after submission. CSS opacity alone
      // cannot detect a canvas that ends above the dock.
      const underDock=await a.evaluate(()=>new Promise(resolve=>{
        const r=game.G.renderer, draw=r.draw;
        r.draw=(...args)=>{
          draw(...args);
          r.draw=draw;
          const canvas=document.getElementById('view'), dock=document.getElementById('bar').getBoundingClientRect();
          const probe=document.createElement('canvas');
          probe.width=64; probe.height=16;
          const ctx=probe.getContext('2d');
          const y=Math.floor(dock.top*canvas.height/innerHeight);
          ctx.drawImage(canvas,0,y,canvas.width,canvas.height-y,0,0,64,16);
          const pixels=new Uint32Array(ctx.getImageData(0,0,64,16).data.buffer);
          resolve(canvas.getBoundingClientRect().bottom>=dock.bottom-1 && new Set(pixels).size>8);
        };
      }));
      if (!underDock) throw Error('No battlefield under dock');
      console.log('Verified rendered battlefield pixels under translucent dock');
      await a.click('#lockBar');
      await a.locator('.grip[data-i="0"]').dragTo(a.locator('#overlay'),{targetPosition:{x:100,y:250}});
      await a.waitForSelector('#bar.floating',{state:'attached'});
      await checkTransparency(0.6,true);
      await a.click('#dockBar');
      await a.waitForSelector('#bar:not(.floating)',{state:'attached'});
      await a.click('#lockBar');
      await checkTransparency(0.6,false);
      console.log('Docked and floating transparency passed');
      await a.hover('#build [data-act=build][data-arg=reactor]');
      await a.waitForFunction(()=>document.querySelector('#buildingTip:not([hidden])')?.textContent.includes('Reactor'));
      const base=await a.evaluate(()=>{
        const nexus=game.sim.ships.find(s=>s.p===0 && s.type==='nexus');
        return game.screen(nexus.x,nexus.z);
      });
      await a.mouse.move(base.x,base.y);
      await a.waitForFunction(()=>document.querySelector('#buildingTip:not([hidden])')?.textContent.includes('Command Nexus'));
      console.log('Structure tooltips passed');
      const tower=await a.evaluate(()=>{
        const {sim,G}=game;
        const {x,z}=sim.setup.map.starts[0];
        sim.players[0].levels.bastion=1;
        delete sim.players[0].defs.bastion;
        if (sim.def(0,'bastion').guns[0].w.range!==198) throw Error('Range fixture did not upgrade');
        const id=sim.spawn(0,'bastion',x+65,z+26,0).members[0];
        const s=sim.byId.get(id);
        const ring=G.fx.ring;
        window.ranges=[];
        G.fx.ring=(...args)=>{
          if (Math.abs(args[3]-198)<0.01 && args[6]>0) window.ranges.push({placing:G.placing,selected:G.selected.has(id),x:args[0]});
          ring(...args);
        };
        return {...game.screen(s.x,s.z),wx:s.x};
      });
      await a.click('[data-act=tab][data-arg=defenses]');
      await a.click('[data-act=build][data-arg=bastion]');
      await a.mouse.move(base.x,base.y);
      await a.waitForFunction(()=>ranges.some(r=>r.placing==='bastion'));
      await a.evaluate(()=>{
        game.cam.dist=game.cam.wantDist=500;
        window.outlineColors=()=>{
          const c=document.querySelector('#overlay');
          const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          let cyan=0,red=0;
          for(let i=0;i<pixels.length;i+=4){
            if(pixels[i+3]<200) continue;
            if(pixels[i]===84 && pixels[i+1]===237 && pixels[i+2]===255) cyan++;
            if(pixels[i]===255 && pixels[i+1]===128 && pixels[i+2]===102) red++;
          }
          return {cyan,red};
        };
      });
      await a.waitForFunction(()=>outlineColors().cyan>20 && outlineColors().red>20);
      await a.keyboard.press('Escape');
      await a.waitForFunction(()=>outlineColors().cyan===0 && outlineColors().red===0);
      await a.keyboard.press('k');
      await a.waitForFunction(()=>game.G.placing==='reactor' && outlineColors().cyan>20 && outlineColors().red>20);
      await a.keyboard.press('Escape');
      await a.keyboard.press('x');
      await a.waitForFunction(()=>game.G.placing==='extractor' && outlineColors().cyan>20 && outlineColors().red===0);
      await a.evaluate(()=>{game.cam.dist=game.cam.wantDist=210;});
      console.log('Defense, building and resource outlines passed');
      await a.keyboard.press('Escape');
      await a.mouse.move(tower.x,tower.y);
      await a.waitForFunction(x=>ranges.some(r=>!r.placing && !r.selected && r.x===x),tower.wx);
      await a.mouse.click(tower.x,tower.y);
      await a.mouse.move(5,100);
      await a.waitForFunction(()=>ranges.some(r=>r.selected) && document.querySelector('#buildingTip').hidden);
      await a.waitForSelector('#build [data-act=sell]');
      if(await a.locator('#build [data-arg=upgrades]').count() || !await a.locator('#build .tab.active[data-arg=defenses]').count())
        throw Error('Selecting a tower should keep the Defenses tab open');
      console.log('Upgraded Bastion range shown on placement, hover and selection');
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
    if(process.argv.includes('expansion')){
      await a.selectOption('#pick','human');
      await b.waitForFunction(()=>game.lobby.lobby.slots[0].faction==='human');
      await b.selectOption('#pick','alien');
      await a.waitForFunction(()=>game.lobby.lobby.slots[1].faction==='alien');
    }
    for (const p of [a,b]) {
      await p.waitForSelector('.startChart');
      if (await p.locator('[data-field]:disabled,[data-rule]:disabled').count() || await p.isDisabled('#go') !== (p===b)) throw Error('Lobby permissions');
      await p.click('#pickColor + .colorChoice');
      const colors=await p.locator('.colorPalette:popover-open span').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor));
      if (new Set(colors).size!==8) throw Error('Missing distinct swatches');
      const color=p===a?4:3, slot=p===a?0:1;
      await p.click('.colorPalette:popover-open [data-color="'+color+'"]');
      await Promise.all([a,b].map(page=>page.waitForFunction(([i,c])=>game.lobby.lobby.slots[i].color===c,[slot,color])));
    }
    const lobbyState=p=>p.evaluate(()=>[...document.querySelectorAll('[data-field],[data-rule]')].map(el=>el.value).join('|')+document.querySelector('.startChart').innerHTML);
    if (await lobbyState(a)!==await lobbyState(b)) throw Error('Lobby settings mismatch');
    await Promise.all([a,b].map(p=>p.click('#lobbyReady')));
    await a.waitForFunction(()=>document.querySelector('#readyCount').textContent==='Everyone ready');
    await b.click('#lobbyReady');
    await a.waitForSelector('[data-ready-slot="1"]:not(.isReady)');
    await b.click('#lobbyReady');
    await a.waitForFunction(()=>document.querySelectorAll('.readyBadge.isReady').length===2);
    await b.selectOption('[data-field=planet]','random');
    await Promise.all([a,b].map(p=>p.waitForFunction(()=>document.querySelector('#readyCount').textContent==='0 / 2 ready' && game.lobby.lobby.planet==='random')));
    const planetKey=p=>p.locator('#planetPreview canvas').getAttribute('data-world');
    const previous=await planetKey(a);
    await a.click('#lobbyReady');
    await b.waitForSelector('[data-ready-slot="0"].isReady');
    await b.click('#rerollPlanet');
    await Promise.all([a,b].map(p=>p.waitForFunction(key=>document.querySelector('#planetPreview canvas').dataset.world!==key && !document.querySelector('.readyBadge.isReady'),previous)));
    const selected=await planetKey(a);
    if (selected!==await planetKey(b)) throw Error('Planet previews disagree');
    if (await a.isDisabled('#go')) throw Error('Ready votes blocked start');
    console.log('Shared lobby, color swatches, ready toggles and settings reset passed');
    if(process.argv.includes('waves')){
      await b.selectOption('[data-field=map]','maelstrom');
      await a.waitForFunction(()=>game.lobby.lobby.map==='maelstrom');
      await b.selectOption('[data-field=map]','duel');
      await a.waitForFunction(()=>game.lobby.lobby.map==='duel');
      await b.selectOption('[data-field=mapScale]','175');
      await a.waitForFunction(()=>game.lobby.lobby.mapScale===175);
      await b.selectOption('[data-field=mode]','waves');
      await a.waitForFunction(()=>game.lobby.lobby.mode==='waves');
      await a.selectOption('[data-field=variant]','assembly');
      await a.selectOption('[data-field=seconds]','30');
      await a.selectOption('[data-field=planet]','siege');
      await a.selectOption('[data-field=orbit]','veryLow');
      await b.waitForFunction(()=>game.lobby.lobby.orbit==='veryLow');
      await a.selectOption('[data-field=orbit]','surface');
      await b.waitForFunction(()=>game.lobby.lobby.planet==='siege' && game.lobby.lobby.orbit==='surface');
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
      await b.click('details[data-fleet="1"] summary');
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
    let world;
    for (const p of [a,b]) {
      await p.waitForFunction(()=>game.G.started && game.sim.time>3);
      if (!process.argv.includes('waves')) {
        if (await p.evaluate(()=> 'random/'+game.G.setup.planetSeed)!==selected) throw Error('Planet changed at launch');
        const params=await p.evaluate(()=>Array.from(game.G.renderer.frameData.slice(40,64)));
        if (!params[19] || (world && world!==JSON.stringify(params))) throw Error('Random planet mismatch');
        world=JSON.stringify(params);
      }
      if (await p.evaluate(()=>game.G.net.dead)) throw Error('Match ended early');
      if (process.argv.includes('fleet')) {
        const appearance=await p.evaluate(()=>Object.values(game.G.shipStyles[1]).some(s=>s.hull && game.G.renderer.meshes.has(s.mesh)));
        if (!appearance) throw Error('Missing guest ship appearance');
      }
      console.log(await p.evaluate(()=>[game.G.me,game.sim.time,game.G.net.dead,game.G.setup.mode]));
    }
    if(process.argv.includes('waves')){
      for(const p of [a,b]) {
        if(!await p.evaluate(()=>game.sim.size===735 && Math.abs(game.G.setup.map.starts[0].x)===525))
          throw Error('Map dimensions did not scale on both clients');
      }
      console.log('Both clients loaded the 175% arena');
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
