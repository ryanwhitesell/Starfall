// Fetches the live server's log and performance data with a read-only key, then sums them up.
//   node tools/fetch.cjs [profile|log|status] [options for tools/profile.cjs or tools/logs.cjs]
// Without a word it fetches everything. The address and key live in the git-ignored .env.remote:
//   STARFALL_URL=https://play.example.org
//   STARFALL_KEY=the key from Server admin
// Copies are kept in logs/remote/.
const fs = require('node:fs'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.join(__dirname, '..'), file = process.env.STARFALL_REMOTE || path.join(root, '.env.remote');
const dir = process.env.STARFALL_REMOTE_DIR || path.join(root, 'logs', 'remote');
const fail = text => { console.error(text); process.exit(1); };

const settings = {};
try {
  // the last line of a name wins, so a new key can simply be added at the end
  for (const line of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*(STARFALL_\w+)\s*=\s*(.*?)\s*$/);
    if (m) settings[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
} catch { fail(`No ${path.basename(file)} yet. See "Reading the data from another computer" in the README.`); }
const {STARFALL_URL: site, STARFALL_KEY: key} = settings;
if (!site || !key) fail(`${path.basename(file)} needs both STARFALL_URL and STARFALL_KEY. Create the key in Server admin.`);
if (!/^[\w-]{20,}$/.test(key)) fail('STARFALL_KEY does not look like a key from Server admin. Copy it again.');
const url = new URL(site);
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) fail('STARFALL_URL must be https, or the key could be read on the way.');

async function get(kind) {
  let res;
  // The proxy in front takes the Authorization header and the game the other. A redirect must never carry the key elsewhere.
  try { res = await fetch(new URL('/api/data?kind=' + kind, url), {headers: {'X-Starfall-Key': key, Authorization: 'Bearer ' + key}, redirect: 'error', signal: AbortSignal.timeout(60000)}); }
  catch (error) { fail(`Could not reach ${url.host}: ${error.cause?.message || error.message}`); }
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* a page from something in front of the game */ }
  if (res.ok && body) return body;
  if (body) fail(res.status === 401 ? 'The game refused the key. It was replaced or never created: make a new one in Server admin.' : `The game answered ${res.status}: ${body.error || ''}`);
  if (res.status === 404) fail('The live server is older than this tool. Update it from Server admin.');
  fail(`The proxy in front of ${url.host} answered ${res.status} before the game saw the request. ` + (res.status === 401 ? 'Add the key there as a bearer token.'
    : res.status === 403 ? 'It blocks this computer whatever the key: check its access rules, such as allowed countries or addresses.' : 'Check that the proxy and the game are running.'));
}

(async () => {
  const [first, ...rest] = process.argv.slice(2), kinds = ['status', 'profile', 'log'];
  const one = kinds.includes(first), options = one ? rest : [];
  fs.mkdirSync(dir, {recursive: true});
  const show = (tool, ...args) => console.log(execFileSync(process.execPath, [path.join(__dirname, tool), ...args, ...options], {encoding: 'utf8', maxBuffer: 1e8}));
  for (const kind of one ? [first] : kinds) {
    const data = await get(kind);
    if (kind === 'status') console.log('Server: ' + JSON.stringify(data));
    if (kind === 'profile') {
      const to = path.join(dir, 'profile.jsonl');
      fs.writeFileSync(to, data.text);
      console.log(`Performance data: ${data.text.split('\n').length - 1} entries`);
      show('profile.cjs', to);
    }
    if (kind === 'log') {
      fs.writeFileSync(path.join(dir, 'starfall.log'), data.entries.map(e => JSON.stringify(e) + '\n').join(''));
      console.log(`Log: ${data.entries.length} entries${options.length ? '' : ', problems only'}`);
      show('logs.cjs', '--dir', dir, ...(options.length ? [] : ['--problems']));
    }
  }
})();
