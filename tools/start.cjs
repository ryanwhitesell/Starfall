// Check the configured listener before starting the supervisor in this console.
const { spawn } = require('node:child_process');
const { load } = require('../admin.cjs');

async function start() {
  const {host, port} = load(process.env.STARFALL_CONFIG || 'server.yaml');
  const address = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
  const url = 'http://' + (address.includes(':') ? '[' + address + ']' : address) + ':' + port;
  try {
    const response = await fetch(url + '/health', { signal: AbortSignal.timeout(2000), redirect: 'error' });
    const health = await response.json();
    if (health.instance && health.build && Number.isInteger(health.rooms)) {
      console.log('Starfall is already running at ' + url);
      return;
    }
  } catch { /* Let the server report any bind error. */ }
  console.log('Starting Starfall. Keep this window open. Press Ctrl+C to stop.');
  const child = spawn(process.execPath, ['server.cjs'], {stdio:'inherit'});
  child.on('exit', code => { process.exitCode = code ?? 1; });
}
start().catch(error => { console.error(error.message); process.exitCode = 1; });
