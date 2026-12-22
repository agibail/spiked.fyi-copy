#!/bin/sh
# Uploads the site to the server and restarts it. Run from your Mac, in the project folder,
# every time you change the site:
#   sh deploy/deploy.sh        Check, show what changed, ask, then upload.
#   sh deploy/deploy.sh -y     Same, without asking.
# Uses the "spiked" host from ~/.ssh/config (deploy/README.md step 0). Connect your VPN first.
#
# Never uploads the local database (.data), hidden files, these deploy scripts, the
# _process working folder, or data.js.
# The server's data.js is made by publish.js from real reports, so the local placeholder
# venues never go live.
set -euf  # -f: no filename globbing, so the ".*" exclude below reaches rsync as written
cd "$(dirname "$0")/.."

# One SSH connection for the whole run, so the key's passphrase is asked for once.
SSH="ssh -o ControlMaster=auto -o ControlPath=$HOME/.ssh/cm-%C -o ControlPersist=60"
EXCLUDES="--exclude .* --exclude deploy --exclude data.js --exclude _process"

echo "== Checking the code"
NODE=$(command -v node || echo "$HOME/.local/node/bin/node")
if [ -x "$NODE" ]; then
  find . -name '*.js' -not -path './_process/*' -not -path './deploy/*' -not -path './.*' \
    -exec "$NODE" --check {} \; || { echo "A script has a syntax error (above). Nothing was uploaded."; exit 1; }
else
  echo "Node isn't installed here, so skipping the syntax check."
fi

echo "== Changes to upload"
# macOS ships openrsync, which has no --chmod, so permissions are set on the server below.
CHANGES=$(rsync -rlt --delete -n -i -e "$SSH" $EXCLUDES ./ spiked:/srv/spiked/ | grep -v '^\.d' || true)
if [ -z "$CHANGES" ]; then
  echo "Nothing has changed since the last deploy."
  exit 0
fi
echo "$CHANGES" | sed 's/^/  /'

if [ "${1:-}" != "-y" ]; then
  printf "Upload these changes? [y/N] "
  read -r answer
  [ "$answer" = y ] || [ "$answer" = Y ] || { echo "Cancelled. Nothing was uploaded."; exit 1; }
fi

echo "== Uploading"
rsync -rlt --delete -e "$SSH" $EXCLUDES ./ spiked:/srv/spiked/

$SSH spiked 'set -e
  # Site files readable by the app; the private .data folder is left alone.
  find /srv/spiked -path /srv/spiked/.data -prune -o -exec chmod u=rwX,go=rX {} +
  systemctl restart spiked
  sleep 1
  systemctl is-active --quiet spiked || { echo "The site did not start. See: journalctl -u spiked"; exit 1; }
  cd /srv/spiked
  # First deploy: write an empty data.js (no venues) from the new, empty database.
  [ -f data.js ] || node publish.js
'

echo "== Checking the live site"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' https://spiked.fyi/ || true)
if [ "$STATUS" = 200 ]; then
  echo "Deployed. https://spiked.fyi is up."
else
  echo "Uploaded, but https://spiked.fyi answered '$STATUS' instead of 200. On the first deploy, wait a minute for the certificate and try again."
fi
