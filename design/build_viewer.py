# Bundles the game's mesh builder, its human core models and the draft ships into one page.
# Run:  python design/build_viewer.py
import pathlib

here = pathlib.Path(__file__).parent
meshes = (here.parent / 'src' / 'meshes.js').read_text(encoding='utf8')
# the builder and the shared shapes, then only the five human core models
builder = meshes[meshes.index('function builder('):meshes.index('const MODELS = {')]
human = meshes[meshes.index('const MODELS = {'):meshes.index('  warden(m) {')] + '};\n'
rng = '''const makeRng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };\n'''
code = rng + builder + human + (here / 'ships.js').read_text(encoding='utf8') + (here / 'viewer.js').read_text(encoding='utf8')
page = (here / 'viewer.html').read_text(encoding='utf8').replace('/*CODE*/', '(()=>{\n' + code + '\n})();')
(here / 'ship-viewer.html').write_text(page, encoding='utf8')
print(f'ship-viewer.html: {len(page.encode()) / 1024:.1f} kB')
