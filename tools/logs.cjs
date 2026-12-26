// Reads the server log.  node tools/logs.cjs [--problems] [--json] [--last 50] [--dir logs]
const path = require('node:path');
const {createLog} = require('../log.cjs');
const args = process.argv.slice(2), value = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const config = process.env.STARFALL_CONFIG || path.join(__dirname, '..', 'server.yaml');
const dir = path.resolve(value('--dir', path.join(path.dirname(config), 'logs')));
const list = createLog(dir).recent().filter(e => !args.includes('--problems') || e.level !== 'info').slice(-value('--last', 50));
if (!list.length) console.log('Nothing logged in ' + dir);
for (const {time, level, event, stack, trail, ...rest} of list) {
  if (args.includes('--json')) { console.log(JSON.stringify({time, level, event, stack, trail, ...rest})); continue; }
  console.log(`${time}  ${level.toUpperCase().padEnd(5)}  ${event}  ${JSON.stringify(rest)}`);
  if (stack) console.log(stack.replace(/^/gm, '    '));
  if (trail) console.log(trail.map(t => '    · ' + t).join('\n'));
}
