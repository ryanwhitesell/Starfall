# Records every model the browser game builds, so the Rust version can rebuild the same shapes.
# The art is written once, in src/meshes.js and src/structures.js. Run:  python tools/export_models.py
import html
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

root = pathlib.Path(__file__).resolve().parent.parent
chrome = shutil.which('chrome') or r'C:/Program Files/Google/Chrome/Application/chrome.exe'

# a stand-in for the mesh builder that only writes down what it is asked to draw
RECORDER = '''
function recorder(ops) {
  const m = { detail: true, out: [], engines: [] };
  const op = (name, ...args) => { ops.push([name, ...args]); };
  m.tri = (a, b, c, mat) => op('tri', a, b, c, mat);
  m.quad = (a, b, c, d, mat) => op('quad', a, b, c, d, mat);
  m.loft = (s, sides, mat, o = {}) => op('loft', s, sides, mat, o.cx || 0, o.cy || 0, o.cz || 0, o.power || 1);
  m.armor = (s, mat, o = {}) => op('armor', s, mat, o.cx || 0, o.cy || 0, o.cz || 0);
  m.plate = (p, y, t, mat, d = 0) => op('plate', p, y, t, mat, d);
  m.wings = (p, y, t, mat, d = 0) => op('wings', p, y, t, mat, d);
  m.blade = (p, y, t, mat, d = 0) => op('blade', p, y, t, mat, d);
  m.blades = (p, y, t, mat, d = 0) => op('blades', p, y, t, mat, d);
  m.fin = (p, z, t, mat, lean = 0) => op('fin', p, z, t, mat, lean);
  m.box = (...a) => op('box', ...a);
  m.lathe = (p, mat, o = {}) => op('lathe', p, mat, o.x || 0, o.z || 0, o.n || 16);
  m.torus = (x, y, z, R, r, mat, n = 32, axis = 'y') => op('torus', x, y, z, R, r, mat, n, axis === 'y' ? 0 : 1);
  m.nozzle = (...a) => op('nozzle', ...a);
  m.turret = (x, y, z, s, barrels = 2) => op('turret', x, y, z, s, barrels);
  m.gun = (x, y, z, len, r) => op('gun', x, y, z, len, r);
  m.spike = (a, b, r, mat) => op('spike', a, b, r, mat);
  m.greeble = (...a) => op('greeble', ...a);
  m.antenna = (...a) => op('antenna', ...a);
  // close-up detail is kept apart so the far models can leave it out
  m.fine = (draw) => { const from = ops.length; draw(); ops.push(['fine', ops.splice(from)]); };
  return m;
}
const record = (fn) => { const ops = []; fn(recorder(ops)); return ops; };
const out = { ships: {}, structures: {}, parts: {} };
for (const [name, fn] of Object.entries({ ...MODELS, ...KITS })) out.ships[name] = record(fn);
for (const faction of ['concord', 'dominion', 'corsairs']) {
  for (const [name, fn] of Object.entries(STRUCTURES)) {
    const ops = [];
    const kit = stationKit(recorder(ops), faction);
    fn(kit, faction);
    kit.fine(() => dressStation(kit, name, faction));
    out.structures[`${name}_${faction}`] = { scale: STRUCTURE_SCALE[name] || 1, ops };
  }
}
if (typeof PARTS !== 'undefined') for (const [name, fn] of Object.entries(PARTS)) out.parts[name] = record(fn);
// short numbers keep the file small without moving any vertex visibly
return JSON.stringify(out, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
'''


def main():
    source = '\n'.join((root / 'src' / f).read_text(encoding='utf8') for f in ['dmath.js', 'state.js', 'sim.js', 'meshes.js', 'structures.js'])
    page = ('<!DOCTYPE html><meta charset="utf-8"><body><script>try{const result=(()=>{const DATA={};\n'
            + source + RECORDER + "})();document.body.textContent='RESULT'+result+'END'}catch(e){document.body.textContent='RESULTERR '+e.stack+'END'}</script>")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as work:
        file = pathlib.Path(work) / 'export.html'
        file.write_text(page, encoding='utf8')
        run = subprocess.run([chrome, '--headless', '--disable-gpu', '--dump-dom', f'--user-data-dir={work}/profile', file.as_uri()],
                             capture_output=True, text=True, encoding='utf8', timeout=300)
    found = re.search(r'RESULT(.*)END', run.stdout, re.S)
    if not found:
        sys.exit('no output from Chrome')
    text = html.unescape(found.group(1))
    if text.startswith('ERR'):
        sys.exit(text)
    models = json.loads(text)
    (root / 'native' / 'models.json').write_text(json.dumps(models, separators=(',', ':')), encoding='utf8')
    print(f"native/models.json: {len(models['ships'])} ship models, {len(models['structures'])} structures, {len(models['parts'])} design parts")


if __name__ == '__main__':
    main()
