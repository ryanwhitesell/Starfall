const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const {spawn,execFileSync} = require('node:child_process');
const {setTimeout:pause} = require('node:timers/promises');
const {validate,load} = require('../admin.cjs');

test('external host normalization and invalid listener settings',()=>{
  const base={host:'::1',port:3000};
  assert.equal(validate({...base,external:'game.example.org:8443'}).external,'https://game.example.org:8443');
  for (const bad of [{port:0},{port:65536},{host:'*'},{external:'https://name:pass@example.com'},{external:'https://example.com/x'}])
    assert.throws(()=>validate({...base,...bad}));
});

async function freePort() {
  const probe=net.createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  return port;
}

test('authenticated save, process restart, local Git update and rebuild',{timeout:60000},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'starfall-admin-'));
  const upstream=path.join(dir,'upstream'), work=path.join(dir,'work');
  const root=path.resolve(__dirname,'..');
  let proc;
  t.after(async()=>{
    if (proc && proc.exitCode===null && !proc.signalCode) {
      proc.kill();
      await new Promise(resolve=>proc.once('exit',resolve));
    }
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  });
  fs.mkdirSync(upstream);
  for(const name of ['server.cjs','admin.cjs','log.cjs','src','build.py','data'])
    fs.cpSync(path.join(root,name),path.join(upstream,name),{recursive:true});
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.org','-c','commit.gpgsign=false','-c','core.autocrlf=false',...args],{cwd:upstream,stdio:'pipe'});
  git('init','-q');
  git('add','.');
  git('commit','-qm','initial');
  git('clone','-q',upstream,work);
  fs.cpSync(path.join(root,'dist'),path.join(work,'dist'),{recursive:true});
  const file=path.join(work,'server.yaml');
  const port=await freePort();
  const password=require('node:crypto').randomUUID();
  const env={...process.env,HOST:'127.0.0.1',PORT:String(port),ORIGIN:'https://game.example.org',
    STARFALL_CONFIG:file,STARFALL_ADMIN_PASSWORD:password,NODE_PATH:path.join(root,'node_modules')};
  proc=spawn(process.execPath,['server.cjs'],{cwd:work,env,windowsHide:true,stdio:['ignore','ignore','inherit']});
  let url='http://127.0.0.1:'+port;
  async function waitForServer(previous) {
    for(let i=0;i<100;i++){
      try {
        const response=await fetch(url+'/health');
        const health=await response.json();
        if (health.instance!==previous) return health;
      } catch {}
      await pause(100);
    }
    throw Error('New server did not start');
  }
  let token='';
  const request=async(action,data={},expected=200,origin=url)=>{
    const res=await fetch(url+'/api/admin',{method:'POST',headers:{origin,'content-type':'application/json','x-starfall-admin':token},body:JSON.stringify({action,...data})});
    const body=await res.json();
    assert.equal(res.status,expected,body.error);
    return body;
  };
  const first=await waitForServer();
  await request('restart',{},401);
  await request('login',{password:'wrong'},401);
  await request('login',{password},403,'https://other.example.org');
  const auth=await request('login',{password},200,'https://game.example.org');
  token=auth.token;
  assert.ok(token);
  assert.ok(!JSON.stringify(auth).includes('hash'));
  const config={host:'127.0.0.1',port:await freePort(),external:'new.example.org'};
  await request('save',{config});
  assert.equal(load(file).external,'https://new.example.org');
  // the read-only key: shown once, stored as a hash, good for reading only
  const data=async(key,kind='status')=>{ const res=await fetch(url+'/api/data?kind='+kind,{headers:key?{'x-starfall-key':key}:{}}); return [res.status,await res.json()]; };
  assert.equal((await data())[0],401);
  assert.equal((await data('undefined'))[0],401);
  const {key:oldKey}=await request('key'), {key}=await request('key');
  assert.ok(!fs.readFileSync(file,'utf8').includes(key));
  assert.equal((await data(oldKey))[0],401);
  assert.equal((await data(key))[1].build,first.build);
  assert.equal((await data(key,'other'))[0],400);
  assert.ok((await data(key,'log'))[1].entries.some(e=>e.event==='admin created a read-only key'));
  assert.equal((await fetch(url+'/api/admin',{method:'POST',headers:{origin:url,'content-type':'application/json','x-starfall-admin':key,'x-starfall-key':key},body:'{"action":"logs"}'})).status,401);
  await fetch(url+'/api/profile',{method:'POST',headers:{origin:url},body:JSON.stringify({page:'p',samples:[{kind:'started',seconds:3}]})});
  const remote=path.join(dir,'remote.env');
  const pull=(...args)=>require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[path.join(root,'tools','fetch.cjs'),...args],{env:{...process.env,STARFALL_REMOTE:remote,STARFALL_REMOTE_DIR:path.join(dir,'remote')}});
  fs.writeFileSync(remote,`STARFALL_URL=${url}\nSTARFALL_KEY=${oldKey}\n`);
  await assert.rejects(pull(),/refused the key/);
  fs.appendFileSync(remote,`STARFALL_KEY=${key}\r\n`);
  const pulled=(await pull()).stdout;
  assert.match(pulled,/Performance data: 1 entries/);
  assert.ok(!pulled.includes(key));
  assert.ok(!fs.readFileSync(file,'utf8').includes(password));
  await request('restart',{config},202);
  url='http://127.0.0.1:'+config.port;
  const second=await waitForServer(first.instance);
  assert.equal((await data(key))[0],200);
  await request('save',{config},401);
  await request('login',{password},403,'https://game.example.org');
  token=(await request('login',{password},200,'https://new.example.org')).token;
  fs.appendFileSync(path.join(upstream,'src','admin.js'),'\n// Updated fixture\n');
  git('commit','-qam','next build');
  await request('update',{config},202);
  const third=await waitForServer(second.instance);
  assert.notEqual(third.build,second.build);
  assert.match(await (await fetch(url)).text(),/Updated fixture/);
  token=(await request('login',{password})).token;
  git('remote','-v');
  execFileSync('git',['remote','remove','origin'],{cwd:work});
  await request('update',{config},400);
  assert.equal((await (await fetch(url+'/health')).json()).instance,third.instance);
});

test('the log keeps server events and bounded player reports across a restart',async t=>{
  const {createLog}=require('../log.cjs'), {createServer}=require('../server.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'starfall-log-'));
  const log=createLog(dir), server=createServer({log});
  t.after(()=>{ server.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const post=async(body,origin=url)=>(await fetch(url+'/api/log',{method:'POST',headers:{origin},body})).status;
  assert.equal(await post(JSON.stringify({event:'script error',level:'error',message:'x'.repeat(9000),time:12,simTime:12,nested:{a:{b:{c:{d:1}}}}})),202);
  assert.equal(await post('{}','https://other.example.org'),403);
  assert.equal(await post('nonsense'),400);
  assert.equal(await post(JSON.stringify({event:'big',message:'x'.repeat(40000)})),413);
  const [entry]=log.recent();
  assert.equal(entry.event,'player: script error');
  assert.equal(entry.message.length,4000);
  assert.equal(entry.simTime,12);
  assert.ok(Date.parse(entry.time)>Date.now()-60000);
  let last;
  for(let i=0;i<70;i++) last=await post(JSON.stringify({event:'flood',level:'info'}));
  assert.equal(last,429);
  for(let i=0;i<12;i++) log.match({i});
  assert.equal(fs.readdirSync(dir).filter(f=>f.startsWith('match-')).length,10);
  fs.appendFileSync(log.file,'{"half a li');
  assert.equal(createLog(dir).recent()[0].event,'player: script error');
});

test('performance measurements go to their own bounded file',async t=>{
  const {createLog}=require('../log.cjs'), {createServer}=require('../server.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'starfall-profile-'));
  const log=createLog(dir), server=createServer({log});
  t.after(()=>{ server.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const post=async(body,origin=url)=>(await fetch(url+'/api/profile',{method:'POST',headers:{origin},body:typeof body==='string'?body:JSON.stringify(body)})).status;
  const sample={kind:'play',fps:31.5,frame:[30,50,60,90],ago:20,time:'never',parts:{draw:1}};
  assert.equal(await post({page:'p',build:'b',device:{browser:'x'.repeat(9000)},samples:[sample,sample]}),202);
  assert.equal(await post({samples:[sample]},'https://other.example.org'),403);
  for(const bad of ['nonsense',{},{samples:[]},{samples:[null]},{samples:[{}]},{samples:Array(21).fill(sample)}]) assert.equal(await post(bad),400);
  assert.equal(await post({samples:[{kind:'x'.repeat(70000)}]}),413);
  const lines=log.profiles().trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(lines.length,2);
  assert.equal(lines[0].fps,31.5);
  assert.equal(lines[0].device.browser.length,4000);
  const age=Date.now()-Date.parse(lines[0].time);
  assert.ok(age>=20000 && age<40000);
  assert.equal(log.recent().length,0);
  // the newest whole lines when there is too much to hand over
  assert.equal(log.profiles(log.profiles().length-10).trim().split('\n').length,1);
  let last;
  for(let i=0;i<250;i++) last=await post({samples:[sample]});
  assert.equal(last,429);
});
