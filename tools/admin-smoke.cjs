// Exercise the actual menu against a throwaway configuration.
const {chromium}=require('playwright-core');
const {createServer}=require('../server.cjs');
const {randomUUID,scryptSync}=require('node:crypto');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const dir=mkdtempSync(join(tmpdir(),'starfall-ui-'));
  const password=randomUUID(), salt=randomUUID();
  const active={host:'127.0.0.1',port:3000,external:'https://game.example.org',
    admin:{salt,hash:scryptSync(password,salt,32).toString('hex')}};
  const probe=require('node:net').createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  active.port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const server=createServer({active,file:join(dir,'server.yaml')});
  await new Promise(resolve=>server.listen(active.port,active.host,resolve));
  let browser;
  try {
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:1024,height:720}});
    page.setDefaultTimeout(40000);
    page.on('pageerror',err=>console.error(err.message));
    await page.goto('http://127.0.0.1:'+active.port);
    await page.click('[data-go=admin]');
    await page.fill('#adminPassword','wrong');
    await page.press('#adminPassword','Enter');
    await page.getByText('Incorrect password.').waitFor();
    await page.fill('#adminPassword',password);
    await page.press('#adminPassword','Enter');
    await page.waitForSelector('#adminExternal');
    assert.equal(await page.inputValue('#adminExternal'),active.external);
    await page.fill('#adminExternal','another.example.org');
    await page.click('[value=save]');
    await page.getByText('Saved to server.yaml.',{exact:false}).waitFor();
    assert.equal(await page.inputValue('#adminExternal'),'https://another.example.org');
    await page.click('#keyMake');
    await page.waitForFunction(()=>/^[\w-]{43}$/.test(document.querySelector('#keyText').value));
    if(process.argv[2]) await page.locator('#adminLogs').screenshot({path:process.argv[2]});
    await page.click('#adminBack');
    console.log('Admin password, save and sign out passed');
    await page.click('[data-go=online]');
    await page.fill('#playerName','Nova');
    await page.fill('#matchName','Eclipse');
    await page.click('#hostGame');
    assert.ok((await page.inputValue('#invite')).startsWith(active.external+'/#join='));
    await page.selectOption('[data-slot="0"][data-field="faction"]','alien');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('starfall.online.player')).faction==='alien');
    await page.reload();
    await page.click('[data-go=online]');
    assert.equal(await page.inputValue('#playerName'),'Nova');
    assert.equal(await page.inputValue('#matchName'),'Eclipse');
    await page.click('#hostGame');
    await page.waitForSelector('#invite');
    assert.equal(await page.inputValue('[data-slot="0"][data-field="faction"]'),'alien');
    assert.ok(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes(password));
    console.log('Public invite link and player preferences after reload passed');
  } finally {
    await browser?.close();
    server.close();
    rmSync(dir,{recursive:true,force:true});
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
