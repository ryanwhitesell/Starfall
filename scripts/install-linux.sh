#!/usr/bin/env bash
# Builds and installs Starfall Reach on CachyOS or any Arch-based Linux.
# Run from the project folder:   bash scripts/install-linux.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
target="$HOME/.local/opt/starfall"

if ! command -v pacman >/dev/null; then
  echo "This script is for Arch-based systems such as CachyOS."
  echo "Elsewhere, install a C toolchain, Rust, pkg-config, the ALSA headers and a Vulkan driver, then run:"
  echo "  cd native && cargo build --release"
  exit 1
fi

# compiler, sound headers, and what the window and graphics load when the game starts
packages=(base-devel pkgconf alsa-lib vulkan-icd-loader libxkbcommon wayland libx11 libxcursor libxrandr libxi)
# a Rust you installed yourself (for example with rustup) is left alone
command -v cargo >/dev/null || packages+=(rust)
echo "Installing what the build needs (pacman may ask for your password)..."
sudo pacman -S --needed "${packages[@]}"

echo "Building (a few minutes the first time)..."
(cd "$root/native" && cargo build --release)

mkdir -p "$target" "$HOME/.local/share/applications"
install -m755 "$root/native/target/release/starfall" "$target/starfall"
cat > "$HOME/.local/share/applications/starfall-reach.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Starfall Reach
Comment=Space fighter strategy
Exec="$target/starfall"
Path=$target
Categories=Game;StrategyGame;
Terminal=false
EOF

echo
echo "Done. Start it from your application menu, or run: $target/starfall"
echo "Saved games and designs are kept in $target/starfall-save"
echo "The game draws with Vulkan. If it will not start, check that your graphics card's Vulkan driver is installed."
