const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const scrypt = promisify(crypto.scrypt);
const YAML = require('yaml');

function validate(input) {
  const host = String(input.host || '').trim();
  const port = input.port;
  if (!net.isIP(host) && host !== 'localhost') throw Error('Enter an IPv4 or IPv6 bind address or localhost.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Port must be between 1 and 65535.');
  let external = String(input.external || '').trim();
  if (external) {
    try {
      const url = new URL(external.includes('://') ? external : 'https://' + external);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
          url.pathname !== '/' || url.search || url.hash) throw Error();
      external = url.origin;
    } catch { throw Error('Use a hostname or HTTP(S) origin without a path.'); }
  }
  return {host, port, external};
}

function save(file, value) {
  const tmp = file + '.' + crypto.randomUUID();
  fs.writeFileSync(tmp, YAML.stringify(value), {mode:0o600, flag:'wx'});
  try { fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, {force:true}); }
}

function load(file) {
  if (fs.existsSync(file)) {
    const data = YAML.parse(fs.readFileSync(file, 'utf8'));
    return {...data, ...validate(data)};
  }
  const legacy = path.join(__dirname, '.env.starfall');
  if (fs.existsSync(legacy)) process.loadEnvFile(legacy);
  const [external, ...aliases] = (process.env.ORIGIN || '').split(',').map(s=>s.trim());
  const data = validate({host:process.env.HOST || '127.0.0.1', port:Number(process.env.PORT || 3000), external});
  data.aliases = aliases.filter(Boolean);
  const password = process.env.STARFALL_ADMIN_PASSWORD;
  if (password) {
    const salt = crypto.randomBytes(16).toString('hex');
    data.admin = {salt, hash:crypto.scryptSync(password,salt,32).toString('hex')};
  }
  save(file, data);
  return data;
}

function origins(config) {
  const result = new Set([config.external, ...(config.aliases || [])].filter(Boolean));
  const hosts = ['localhost','127.0.0.1','[::1]'];
  if (!['0.0.0.0','::'].includes(config.host)) hosts.push(net.isIPv6(config.host)?'['+config.host+']':config.host);
  for (const host of hosts) result.add(new URL('http://'+host+':'+config.port).origin);
  return result;
}

async function checkBind(config, active) {
  if (config.host === active.host && config.port === active.port) return;
  // A wildcard listener already owns all interface addresses on its port.
  const addresses = Object.values(require('node:os').networkInterfaces()).flat().map(a=>a.address);
  if (!['localhost','0.0.0.0','::'].includes(config.host) && !addresses.includes(config.host))
    throw Error('Bind address is not assigned to this computer.');
  if (config.port === active.port) return;
  await new Promise((resolve,reject)=>{
    const probe = net.createServer();
    probe.on('error',()=>reject(Error('Cannot bind that address and port.')));
    probe.listen(config.port,config.host,()=>probe.close(resolve));
  });
}

async function update(root) {
  const options = {cwd:root, windowsHide:true, timeout:120000,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}};
  for (const [label, tool, args] of [
    ['Git pull','git',['pull','--ff-only']],
    ['Build',process.platform==='win32'?'python':'python3',['build.py']],
    ['Startup check',process.execPath,['-e',"require('./server.cjs');require('./admin.cjs')"]]
  ]) {
    try { await execFile(tool,args,options); }
    catch { throw Error(label+' failed. Check the checkout, dependencies and server access. The running game was kept online.'); }
  }
}

function createAdmin({file, active, restart, roomCount, instance, log}) {
  let saved = active;
  let busy = false;
  const sessions = new Map();
  const attempts = [];
  const view = ({host,port,external})=>({host,port,external});
  const status = ()=>({active:view(active), saved:view(saved), rooms:roomCount(), instance, reader:!!saved.reader});
  const digest = key=>crypto.createHash('sha256').update(key).digest();
  // The read-only key opens the log and the measurements, and nothing else.
  function canRead(req) {
    const key=req.headers['x-starfall-key'];
    return typeof key==='string' && /^[a-f0-9]{64}$/.test(saved.reader || '') && crypto.timingSafeEqual(digest(key),Buffer.from(saved.reader,'hex'));
  }
  return {canRead, async handle(req,res,reply) {
    const error = (code,message)=>reply(code,{error:message});
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json'))
      return error(405,'JSON POST required.');
    const source = new URL(req.headers.origin);
    if (source.protocol !== 'https:' && !['localhost','127.0.0.1','[::1]'].includes(source.hostname))
      return error(403,'Use HTTPS or localhost to administer the server.');
    let m;
    try {
      let body='';
      for await (const chunk of req.setEncoding('utf8')) {
        body+=chunk;
        if (body.length>4096) return error(413,'Request too large.');
      }
      m=JSON.parse(body);
      if (typeof m?.action !== 'string') throw Error();
    } catch { return error(400,'Invalid request.'); }
    const now=Date.now();
    for (const [key,expiry] of sessions) if (expiry<=now) sessions.delete(key);
    if (m.action==='login') {
      if (!active.admin) return error(403,'Admin password has not been configured.');
      while (attempts.length && attempts[0]<=now-60000) attempts.shift();
      if (attempts.length>=8) return error(429,'Too many login attempts. Wait one minute.');
      attempts.push(now);
      const key=await scrypt(String(m.password || ''),active.admin.salt,32);
      if (!crypto.timingSafeEqual(key,Buffer.from(active.admin.hash,'hex'))) return error(401,'Incorrect password.');
      const token=crypto.randomBytes(32).toString('base64url');
      sessions.set(token,now+600000);
      return reply(200,{...status(),token});
    }
    const token=req.headers['x-starfall-admin'];
    if (!sessions.has(token)) return error(401,'Session expired. Open Server admin again.');
    if (m.action==='logout') { sessions.delete(token); return reply(200,{}); }
    if (m.action==='logs') return reply(200,{entries:log.recent().reverse()});
    if (m.action==='profile') return reply(200,{text:log.profiles()});
    if (busy) return error(409,'A server change is already in progress.');
    if (m.action==='key') {
      // Shown once; only its hash is kept. A new key replaces the old one at once.
      const key=crypto.randomBytes(32).toString('base64url'), next={...saved,reader:digest(key).toString('hex')};
      try { save(file,next); }
      catch { return error(400,'Could not write server.yaml. Check file permissions.'); }
      saved=next;
      log.info('admin created a read-only key');
      return reply(200,{key});
    }
    if (!['save','restart','update'].includes(m.action)) return error(400,'Unknown action.');
    busy=true;
    try {
      const next={...saved,...validate(m.config)};
      await checkBind(next,active);
      if (m.action==='update') await update(__dirname);
      try { save(file,next); }
      catch { throw Error('Could not write server.yaml. Check file permissions.'); }
      saved=next;
      log.info('admin '+m.action);
      if (m.action==='save') {
        busy=false;
        return reply(200,status());
      }
      res.once('finish',restart);
      reply(202,status());
    } catch (e) {
      busy=false;
      log.warn('admin '+m.action+' failed',{message:e.message});
      return error(400,e.message);
    }
  }};
}

module.exports={load,save,validate,origins,createAdmin,update};
