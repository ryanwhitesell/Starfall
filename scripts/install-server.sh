#!/usr/bin/env bash
# Hosts Starfall Reach as a website, with multiplayer, on a Linux server with no screen.
# For Arch-based systems such as CachyOS. Run from the project folder, as your normal user:
#
#   bash scripts/install-server.sh game.example.com
#
# The domain must already point at this server, with ports 80 and 443 open.
set -euo pipefail

domain="${1:-}"
if [[ -z "$domain" ]]; then
  echo "Usage: bash scripts/install-server.sh your.domain.name"
  exit 1
fi
if ! command -v pacman >/dev/null || ! command -v systemctl >/dev/null; then
  echo "This script needs pacman and systemd (Arch, CachyOS and the like)."
  echo "Elsewhere: build with 'cargo build --release' in native/, run"
  echo "  native/target/release/starfall --web starfall.html"
  echo "and put an HTTPS proxy in front of http://127.0.0.1:7777"
  exit 1
fi

root="$(cd "$(dirname "$0")/.." && pwd)"

packages=(base-devel pkgconf alsa-lib caddy)
command -v cargo >/dev/null || packages+=(rust)
echo "Installing what the server needs (pacman may ask for your password)..."
sudo pacman -S --needed "${packages[@]}"

echo "Building (several minutes the first time)..."
(cd "$root/native" && cargo build --release)

echo "Setting up the game service..."
sudo tee /etc/systemd/system/starfall-web.service >/dev/null <<EOF
[Unit]
Description=Starfall Reach web server
After=network-online.target
Wants=network-online.target

[Service]
User=$(id -un)
ExecStart="$root/native/target/release/starfall" --web "$root/starfall.html"
Restart=on-failure
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable starfall-web
sudo systemctl restart starfall-web

echo
echo "The game is running on this server. Last step: give it HTTPS with Caddy."
echo "Add this to /etc/caddy/Caddyfile:"
echo
echo "$domain {"
echo "    reverse_proxy 127.0.0.1:7777"
echo "}"
echo
echo "then run:   sudo systemctl enable caddy && sudo systemctl restart caddy"
echo "and open:   https://$domain"
echo
echo "To update later:   git pull && bash scripts/install-server.sh $domain"
echo "To see its log:    journalctl -u starfall-web"
