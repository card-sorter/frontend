#!/usr/bin/env bash
set -euo pipefail

# Run on the target host (Raspberry Pi) from the project root.

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$REPO_DIR"

# Check if npm is installed
if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required but not found. Install Node/npm and re-run." >&2
  exit 1
fi

# Ask for websocket host/IP and write .env
DEFAULT_HOST="$(hostname -I 2>/dev/null | awk '{print $1}')"
DEFAULT_HOST="${DEFAULT_HOST:-localhost}"
read -rp "Websocket host/IP [${DEFAULT_HOST}]: " WS_HOST
WS_HOST="${WS_HOST:-$DEFAULT_HOST}"

echo "REACT_APP_HOST_WS=ws://${WS_HOST}:8888/socket" > "${REPO_DIR}/.env"
echo "Wrote .env with REACT_APP_HOST_WS=ws://${WS_HOST}:8888/socket"

# Install dependencies and build the frontend
echo "Installing dependencies..."
npm install

echo "Building frontend..."
npm run build

# Install and start a systemd service to serve the built app using `serve`
if ! command -v serve >/dev/null 2>&1; then
  echo "'serve' not found. Installing globally..."
  npm install -g serve
fi

SERVE_BIN="$(command -v serve)"
SERVICE_FILE="/etc/systemd/system/front.service"

echo "Writing systemd unit to ${SERVICE_FILE} ..."
sudo tee "${SERVICE_FILE}" >/dev/null <<EOF
[Unit]
Description=Frontend static server
After=network.target

[Service]
Type=simple
User=${USER}
WorkingDirectory=${REPO_DIR}
ExecStart=${SERVE_BIN} -s ${REPO_DIR}/build -l 3000
Restart=on-failure
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF

echo "Enabling and starting front.service ..."
sudo systemctl daemon-reload
sudo systemctl enable front.service
sudo systemctl restart front.service

echo "Done. Service 'front.service' is serving ${REPO_DIR}/build on port 3000."
