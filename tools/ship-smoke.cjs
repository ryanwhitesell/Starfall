const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const server = require('../server.cjs').createServer();

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true,
      args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1024, height: 720 } });
    const errors = [];
    page.on('pageerror', e => { if (!errors.length) console.error(e.stack); errors.push(e.message); });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.click('[data-go=editors]');
    await page.click('[data-go=ships]');
    await page.waitForFunction(()=>game.sim.ships.some(s=>s.type==='s_view'));
    const hull = page.locator('[data-picker="d.hull"]');
    const original = await hull.textContent();
    await hull.click();
    await page.locator('#shipChoices [data-value="reactor"]').hover();
    await page.waitForFunction(()=>game.G.shipHover?.mesh==='s_hover');
    assert.equal(await hull.textContent(), original);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>game.G.shipHover),null);
    assert.equal(await hull.textContent(),original);
    await hull.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.equal(await hull.textContent(),'fork');
    await page.waitForFunction(()=>game.sim.ships.some(s=>s.def.design?.hull==='fork'));
    for (const [key,value] of Object.entries({paint:'jade',wings:'halo',wings2:'feather',prow:'harpoon',fins:'sail',tower:'beacon',engineLayout:'arc'})) {
      const button=page.locator('[data-picker="d.'+key+'"]');
      await button.click();
      const item=page.locator('#shipChoices [data-value="'+value+'"]');
      await item.hover();
      await page.waitForFunction(()=>game.G.shipHover?.mesh==='s_hover');
      await item.click();
      await page.waitForFunction(([key,value])=>game.sim.ships.some(s=>s.def.design?.[key]===value),[key,value]);
    }
    console.log('Hover, cancellation, keyboard and click selection passed');
    const sliders = page.locator('#menu input[type=range]');
    const values = () => sliders.evaluateAll(inputs => Object.fromEntries(inputs.map(el => [el.dataset.key,el.value])));
    const count = await sliders.count();
    assert.ok(count > 20);
    assert.equal(await page.locator('[data-lock-slider]').count(), count);
    await page.locator('[data-lock-slider]').evaluateAll(buttons => buttons.forEach(b => b.click()));
    await page.locator('[data-key="d.engines"]').press('End');
    const before = await values();
    assert.equal(before['d.engines'], '8');
    for (let i=0; i<3; i++) {
      await page.click('#random');
      assert.deepEqual(await values(),before);
      assert.equal(await page.locator('[data-lock-slider][aria-pressed=true]').count(),count);
    }
    await page.click('[data-lock-slider="d.engines"]');
    await page.click('#random');
    const after = await values();
    assert.ok(+after['d.engines'] <= 4);
    assert.deepEqual({...after,'d.engines':'8'},before);
    await page.click('#undoRandom');
    assert.deepEqual(await values(),before);
    assert.deepEqual(errors,[]);
    console.log(count+' slider locks, manual edits, repeated rolls, unlocking and undo passed');
    await page.reload();
    const play = async () => {
      await page.click('[data-go=skirmish]');
      await page.click('#go');
      await page.waitForSelector('#lineBrightness');
    };
    await play();
    await page.locator('#lineBrightness').press('Home');
    await page.locator('#lineBrightness').press('ArrowRight');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('starfall.hudLayout')).lineBrightness),0.05);
    await page.reload();
    await play();
    await page.waitForFunction(()=>document.querySelector('#lineBrightness').value==='0.05');
    assert.deepEqual(errors,[]);
    console.log('Line brightness persisted after reloading');
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
