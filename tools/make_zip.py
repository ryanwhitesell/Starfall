"""Build the Windows game from the current commit and zip it for friends.

    python tools/make_zip.py      ->  releases/Starfall-Reach.zip
"""
import os, pathlib, subprocess, sys, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
git = lambda *a: subprocess.check_output(['git', *a], cwd=root, encoding='utf8').strip()
if git('status', '--porcelain', '--untracked-files=no'):
    sys.exit('commit your changes first, so the zip knows which version it is')
env = {**os.environ, 'STARFALL_COMMIT': git('rev-parse', 'HEAD')}
subprocess.run(['cargo', 'build', '--release', '--manifest-path', 'native/Cargo.toml'], cwd=root, env=env, check=True)

HOW_TO = """STARFALL REACH

1. Extract this whole folder somewhere you can write to, such as your Desktop
   or Documents. Do not run the game from inside the zip.
2. Double-click "Starfall Reach.exe".
   Windows may say it protected your PC, because the game is not signed.
   Choose "More info", then "Run anyway" - only if you got this from someone you trust.

Updates: choose Updates in the main menu to get the newest version from GitHub.
Your ships, weapons, maps and settings are kept (in the starfall-save folder).
Play online with the same version as your friends.

starfall.html is the browser version (needs Chrome or Edge with WebGPU).
starfall-designer.html shows the tech tree and balance editor.
"""

out = root / 'releases' / 'Starfall-Reach.zip'
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(root / 'native/target/release/starfall.exe', 'Starfall Reach/Starfall Reach.exe')
    for page in ['starfall.html', 'starfall-designer.html']:
        z.write(root / page, f'Starfall Reach/{page}')
    z.writestr('Starfall Reach/HOW TO PLAY.txt', HOW_TO.replace('\n', '\r\n'))
print(f'{out} ({out.stat().st_size / 1e6:.1f} MB), version {env["STARFALL_COMMIT"][:7]}')
