#!/bin/sh
# One-time server setup. Run as root on a fresh Debian 13 server:   sh setup.sh
# Safe to run again. See deploy/README.md for the full steps.
#
# What it sets up, following PRIVACY.md:
#   - Node (for server.js and its built-in SQLite) under a locked-down "spiked" account.
#   - Caddy in front for HTTPS. No access logs, and its own log is discarded.
#   - System logs kept in memory only, so nothing about visitors or logins lands on disk.
#   - A firewall, automatic security updates, and SSH by key only.
set -eu

DOMAIN=spiked.fyi
APP=/srv/spiked

echo "== Packages"
apt-get update
apt-get -y upgrade
apt-get install -y caddy curl xz-utils rsync ufw unattended-upgrades

echo "== Node"
# node:sqlite needs Node 22.13 or newer; Debian's own Node is too old, so take
# the official build from nodejs.org and check it against the published checksum.
case "$(uname -m)" in
  x86_64) ARCH=x64 ;;
  aarch64) ARCH=arm64 ;;
  *) echo "Unsupported CPU: $(uname -m)"; exit 1 ;;
esac
BASE=https://nodejs.org/dist/latest-v24.x
TARBALL=$(curl -fsSL "$BASE/SHASUMS256.txt" | grep "linux-$ARCH.tar.xz" | awk '{print $2}')
TMP=$(mktemp -d)
curl -fsSL "$BASE/$TARBALL" -o "$TMP/$TARBALL"
curl -fsSL "$BASE/SHASUMS256.txt" | grep " $TARBALL\$" | (cd "$TMP" && sha256sum -c -)
rm -rf /opt/node && mkdir -p /opt/node
tar -xJf "$TMP/$TARBALL" -C /opt/node --strip-components=1
rm -rf "$TMP"
ln -sf /opt/node/bin/node /usr/local/bin/node
node --version

echo "== App account and folders"
id spiked >/dev/null 2>&1 || useradd --system --home-dir "$APP" --shell /usr/sbin/nologin spiked
mkdir -p "$APP/.data"
chown spiked:spiked "$APP/.data"
chmod 700 "$APP/.data"

echo "== App service"
cat > /etc/systemd/system/spiked.service <<EOF
[Unit]
Description=Spiked
After=network.target

[Service]
User=spiked
Group=spiked
WorkingDirectory=$APP
ExecStart=/opt/node/bin/node server.js
Environment=PORT=8417 TRUST_PROXY=1
Restart=always
StandardOutput=null
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
ReadWritePaths=$APP/.data

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable spiked

echo "== Caddy"
cat > /etc/caddy/Caddyfile <<EOF
{
	log {
		output discard
	}
}

$DOMAIN {
	reverse_proxy 127.0.0.1:8417
	header -Server
}

www.$DOMAIN {
	redir https://$DOMAIN{uri} permanent
}
EOF
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
systemctl restart caddy

echo "== Logs in memory only"
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=volatile\nRuntimeMaxUse=16M\n' > /etc/systemd/journald.conf.d/volatile.conf
systemctl restart systemd-journald
rm -rf /var/log/journal/*
# rsyslog would copy every log line (SSH logins with their IPs included) to /var/log.
if dpkg -s rsyslog >/dev/null 2>&1; then apt-get purge -y rsyslog; rm -f /var/log/auth.log* /var/log/syslog*; fi

echo "== Automatic security updates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<EOF
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
cat > /etc/apt/apt.conf.d/52spiked-reboot <<EOF
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF

echo "== Firewall"
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "== SSH by key only"
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/no-passwords.conf
  systemctl reload ssh
  echo "Password logins are off. Only your SSH key works now."
else
  echo "WARNING: no SSH key in /root/.ssh/authorized_keys, so password logins are still on."
  echo "Add your key (deploy/README.md step 3), then run this script again."
fi

echo
echo "Setup done. Next, from your Mac:  sh deploy/deploy.sh"
