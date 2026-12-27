# Bundles data/*.json and src/*.js into the hosted game.
# Run:  python build.py
import hashlib
import json
import pathlib

here = pathlib.Path(__file__).parent
# concatenation order matters
FILES = ['crashlog.js', 'dmath.js', 'state.js', 'profiler.js', 'tech.js', 'ai.js', 'sim.js', 'powers.js', 'meshes.js', 'fleet-models.js', 'sockets.js', 'blueprints.js', 'shipyard.js',
         'fleet/kit.js', 'fleet/human.js', 'fleet/alien.js', 'fleet/stations.js', 'fleet/hull.js', 'fleet/store.js', 'shaders.js', 'fleet/shader.js', 'pictures.js', 'render.js', 'fx.js', 'sound.js', 'fleet/guns.js',
         'scene.js', 'hud.js', 'input.js', 'menu.js', 'admin.js', 'ship-pickers.js', 'protocol.js', 'fleet-presets.js', 'appearance.js', 'net.js', 'editors.js', 'edit-tools.js', 'sizes.js', 'speedtest.js', 'yard-ui.js', 'tutorial.js', 'main.js']

data = {p.stem: json.loads(p.read_text(encoding='utf8')) for p in sorted((here / 'data').glob('*.json'))}

from src.fleets import expand_fleets
expand_fleets(data)

# catch broken content here, not in the middle of a battle
units = {**data['ships'], **data['structures']}
for unit_id, unit in units.items():
    for mount in unit['weapons']:
        w = mount['weapon']
        ok = w in data['weapons'] or all(f'{w}_{f}' in data['weapons'] for f in data['factions'])
        assert ok, f'{unit_id}: unknown weapon {w}'
    assert len(data['upgrades'].get(unit_id, [])) == 3, f'{unit_id}: needs three upgrade tiers'
for faction_id, faction in data['factions'].items():
    assert all(u in data['ships'] for u in faction['units']), f'{faction_id}: unknown unit'
    assert len(faction['subs']) in (3,4) and all(x['unit'] in data['ships'] for x in faction['subs'].values()), f'{faction_id}: sub-factions'

for map_id, m in data['maps'].items():
    assert len(m['starts']) >= 2, f'{map_id}: needs at least two starts'

code = '\n'.join((here / 'src' / f).read_text(encoding='utf8') for f in FILES)
js = 'const DATA = ' + json.dumps(data, separators=(',', ':')) + ';\n'
# online players must run the same game: this stamp changes whenever the code does
js += f"const BUILD = '{hashlib.sha256((code + js).encode()).hexdigest()[:12]}';\n"
out = here / 'dist'
out.mkdir(exist_ok=True)
# Use the same data, version and validators on the match server.
server = js + '\n'.join((here / 'src' / f).read_text(encoding='utf8') for f in ['sockets.js', 'blueprints.js', 'tech.js', 'protocol.js'])
(out / 'rules.cjs').write_text(server + '\nmodule.exports={DATA,BUILD,PROTOCOL,PAINTS,DRIVES,CONCEPT_BY_UNIT,matchOptions,scaleBattleMap,configureMatch,cleanCommand,cleanName,cleanText,subKey,rosterOf};', encoding='utf8')
js += code
# everything runs inside one async function; startup errors are shown on screen
wrapped = ("(async()=>{\n" + js + "\n})().catch(e=>{console.error(e);dispatchEvent(new ErrorEvent('error',{error:e,message:e.message}));document.getElementById('loading').hidden=true;"
           "document.getElementById('error').textContent='Failed to start: '+e.message});")
html = (here / 'src' / 'template.html').read_text(encoding='utf8').replace('/*SCRIPT*/', wrapped)
(out / 'index.html').write_text(html, encoding='utf8')
# what a browser needs to install the game as an app
for name in ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']:
    (out / name).write_bytes((here / 'src' / 'app' / name).read_bytes())
print(f'index.html: {len(html.encode()) / 1024:.1f} kB')

# the designer page: tech tree and balance editor, using the game's own stat rules
tool = 'const DATA = ' + json.dumps(data, separators=(',', ':')) + ';\n'
tool += '\n'.join((here / 'src' / f).read_text(encoding='utf8') for f in ['tech.js', 'designer.js'])
page = (here / 'src' / 'designer.html').read_text(encoding='utf8').replace('/*SCRIPT*/', '(()=>{\n' + tool + '\n})();')
(out / 'starfall-designer.html').write_text(page, encoding='utf8')
print(f'starfall-designer.html: {len(page.encode()) / 1024:.1f} kB')
