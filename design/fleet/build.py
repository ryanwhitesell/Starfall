# Bundles the fleet into one offline page.  Run:  python design/fleet/build.py
import pathlib

here = pathlib.Path(__file__).parent
read = lambda f: f.read_text(encoding='utf8')
# the hulls themselves are the game's own
game = here.parents[1] / 'src' / 'fleet'
code = '\n'.join([*(read(game / f) for f in ('kit.js', 'human.js', 'alien.js', 'stations.js')),
  'const FLEET_KIT = fleetKit(), { STRIDE, add, sub, cross, dot3, unit, kit } = FLEET_KIT, HUMAN = humanFleet(FLEET_KIT), ALIEN = alienFleet(FLEET_KIT);',
  read(here / 'render.js'), read(here / 'view.js')])
page = (here / 'page.html').read_text(encoding='utf8').replace('/*CODE*/', '(()=>{\n' + code + '\n})();')
(here / 'fleet-hangar.html').write_text(page, encoding='utf8')
print(f'fleet-hangar.html: {len(page.encode()) / 1024:.0f} kB')
