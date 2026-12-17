"""Zip the game for friends: Windows by default, or a tar.gz for Linux.

    python tools/make_zip.py                 builds the current commit  ->  releases/Starfall-Reach.zip
    python tools/make_zip.py --exe F --out O [--linux]    packs a program that is already built
"""
import argparse, io, os, pathlib, subprocess, sys, tarfile, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
git = lambda *a: subprocess.check_output(['git', *a], cwd=root, encoding='utf8').strip()

ap = argparse.ArgumentParser()
ap.add_argument('--exe', help='a program that is already built')
ap.add_argument('--out', help='where to write the archive')
ap.add_argument('--linux', action='store_true', help='pack a Linux program as a tar.gz')
args = ap.parse_args()

if args.exe:
    exe = pathlib.Path(args.exe)
else:
    if args.linux:
        sys.exit('build the Linux program on Linux, then pass it with --exe')
    if git('status', '--porcelain', '--untracked-files=no'):
        sys.exit('commit your changes first, so the zip knows which version it is')
    subprocess.run(['cargo', 'build', '--release', '--manifest-path', 'native/Cargo.toml'], cwd=root,
                   env={**os.environ, 'STARFALL_COMMIT': git('rev-parse', 'HEAD')}, check=True)
    exe = root / 'native/target/release/starfall.exe'

HOW_TO_WINDOWS = """STARFALL REACH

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

HOW_TO_LINUX = """STARFALL REACH

1. Extract this whole folder somewhere you can write to, such as your home folder.
2. Open a terminal in the folder and run:   ./starfall
   It needs a graphics driver with Vulkan, and the usual desktop libraries
   (ALSA for sound, X11 or Wayland, libxkbcommon).

Updates: choose Updates in the main menu to get the newest version from GitHub.
Your ships, weapons, maps and settings are kept (in the starfall-save folder).
Play online with the same version as your friends.

starfall.html is the browser version (needs Chrome or Edge with WebGPU).
starfall-designer.html shows the tech tree and balance editor.
"""

pages = [root / 'starfall.html', root / 'starfall-designer.html']
if args.linux:
    out = pathlib.Path(args.out) if args.out else root / 'releases' / 'Starfall-Reach-Linux.tar.gz'
    out.parent.mkdir(exist_ok=True)
    with tarfile.open(out, 'w:gz') as t:
        t.add(exe, 'Starfall Reach/starfall', filter=lambda i: (setattr(i, 'mode', 0o755), i)[1])
        for page in pages:
            t.add(page, f'Starfall Reach/{page.name}', filter=lambda i: (setattr(i, 'mode', 0o644), i)[1])
        note = HOW_TO_LINUX.encode()
        info = tarfile.TarInfo('Starfall Reach/HOW TO PLAY.txt')
        info.size, info.mode = len(note), 0o644
        t.addfile(info, io.BytesIO(note))
else:
    out = pathlib.Path(args.out) if args.out else root / 'releases' / 'Starfall-Reach.zip'
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(exe, 'Starfall Reach/Starfall Reach.exe')
        for page in pages:
            z.write(page, f'Starfall Reach/{page.name}')
        z.writestr('Starfall Reach/HOW TO PLAY.txt', HOW_TO_WINDOWS.replace('\n', '\r\n'))
print(f'{out} ({out.stat().st_size / 1e6:.1f} MB)')
