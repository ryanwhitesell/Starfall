// The shared editor tools in a real browser: undo, typed numbers, saving, views, the firing test and the map.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const server = require('../server.cjs').createServer();

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true,
      args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', e => { if (!errors.length) console.error(e.stack); errors.push(e.message); });
    await page.goto('http://127.0.0.1:' + server.address().port);
    const go = name => page.locator(`[data-go=${name}]`).first().click();
    const value = key => page.inputValue(`[data-key="${key}"]`);
    const settle = () => page.waitForTimeout(600);
    await go('editors');
    await go('ships');
    await page.waitForFunction(() => game.sim.ships.some(s => s.type === 's_view'));

    await page.locator('.slider:has([data-key="d.length"]) output').click();
    await page.keyboard.type('1.55');
    await page.keyboard.press('Enter');
    await settle();
    assert.equal(await value('d.length'), '1.55');
    await page.keyboard.press('Control+z');
    assert.equal(await value('d.length'), '1');
    await page.keyboard.press('Control+y');
    assert.equal(await value('d.length'), '1.55');
    await settle();
    await page.locator('[data-key="d.length"]').dblclick();
    await settle();
    assert.equal(await value('d.length'), '1');
    console.log('Typing, undo, redo and reset work');

    await page.click('#save');
    assert.match(await page.textContent('#save'), /Saved/);
    await page.click('#saveCopy');
    assert.deepEqual((await page.locator('[data-load]').allTextContents()).sort(), ['New ship', 'New ship copy']);
    await page.click('[data-view=Side]');
    assert.ok(await page.evaluate(() => Math.abs(game.cam.yaw + Math.PI / 2) < 0.01));
    await page.click('[data-fire]');
    await page.waitForFunction(() => +/^(\d+) damage/.exec(document.querySelector('#dps')?.textContent)?.[1] > 0, null, { timeout: 60000 });
    const dps = parseInt(await page.textContent('#dps'));
    assert.ok(dps < 1000, 'damage per second was ' + dps);
    await page.click('[data-fire]');
    console.log('Saving, views and the firing test work: ' + dps + ' damage per second');

    await go('editors');
    await go('maps');
    let box;
    // the panel is centred, so it moves when its contents grow
    const measure = async () => { await page.waitForTimeout(150); box = await page.locator('#mapCanvas').boundingBox(); }, at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
    const nodes = async () => { await page.evaluate(() => { document.querySelector('#menu details').open = true; }); await page.click('#exportBtn'); const out = JSON.parse(await page.inputValue('#shareText')).map.nodes; await measure(); return out; };
    await measure();
    await page.mouse.click(...at(0.3, 0.4));
    let made = await nodes();
    assert.equal(made.length, 2);
    await page.mouse.move(...at(0.3, 0.4));
    await page.mouse.down();
    await page.mouse.move(...at(0.2, 0.3), { steps: 4 });
    await page.mouse.up();
    const moved = await nodes();
    assert.equal(moved.length, 2);
    assert.ok(moved[0].x < made[0].x - 50 && Math.abs(moved[0].x + moved[1].x) < 3, 'the mirrored field follows');
    await page.mouse.click(...at(0.2, 0.3), { button: 'right' });
    assert.equal((await nodes()).length, 0);
    await page.click('[data-step=undo]');
    assert.equal((await nodes()).length, 2);
    assert.deepEqual(errors, []);
    console.log('Map: placing, dragging with its mirror, erasing and undo work');
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
