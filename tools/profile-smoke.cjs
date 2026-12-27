// The recorder and the speed test in a real page, saved by a real server.  node tools/profile-smoke.cjs
const {chromium}=require('playwright-core');
const {createServer}=require('../server.cjs'), {createLog}=require('../log.cjs');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path'), assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'starfall-profile-')), log=createLog(dir), server=createServer({log});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const real=process.argv.includes('--gpu');
  const browser=await chromium.launch({channel:'chrome',headless:true,args:real?['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11']:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:real?1280:640,height:real?800:400}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(40000);
    await page.addInitScript(()=>localStorage.setItem('starfall.quality','"low"'));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>window.game);
    const read=()=>log.profiles().split('\n').filter(Boolean).map(l=>JSON.parse(l));
    // the ordinary recorder, on without being asked
    await page.evaluate(()=>game.start(game.setup('skirmish',{})));
    await page.waitForFunction(()=>game.profiler.queued>=3,null,{timeout:40000});
    await page.evaluate(()=>game.profiler.send());
    const play=read().find(e=>e.kind==='play');
    assert.ok(play && play.frames>0 && play.frame.length===4 && play.device.browser && play.build);
    assert.ok(read().some(e=>e.kind==='match loaded') && read().some(e=>e.kind==='started'));
    await page.evaluate(()=>document.querySelector('#quit').click());
    await page.waitForFunction(()=>!game.G.started && !document.querySelector('#menu').hidden);
    // the speed test, from its button
    await page.click('[data-go=settings]');
    await page.click('#speedTest');
    await page.waitForFunction(()=>/Zoomed out/.test(document.querySelector('#speedStage')?.textContent),null,{timeout:60000});
    if(real) await page.screenshot({path:path.join(os.tmpdir(),'speed1.png')});
    await page.waitForSelector('table.speed',{timeout:120000});
    if(real) await page.screenshot({path:path.join(os.tmpdir(),'speed2.png')});
    const test=read().find(e=>e.kind==='speed test');
    assert.equal(test.stages.length,16);
    assert.ok(test.stages.every(s=>s.fps>0 && s.parts && 'draw' in s.parts));
    assert.equal(await page.evaluate(()=>game.G.renderer.skip),'');
    // switched off, nothing is sent
    await page.click('[data-go=settings]');
    await page.uncheck('#profile');
    const before=read().length;
    await page.evaluate(()=>{game.profiler.add('play',{x:1});return game.profiler.send()});
    assert.equal(read().length,before);
    assert.deepEqual(errors,[]);
    const out=execFileSync(process.execPath,[path.join(__dirname,'profile.cjs'),path.join(dir,'profile.jsonl')],{encoding:'utf8'});
    assert.match(out,/Speed test at/);
    console.log(out);
  } finally { await browser.close(); server.close(); fs.rmSync(dir,{recursive:true,force:true}); }
  process.exit();
})().catch(e=>{ console.error(e); process.exit(1); });
