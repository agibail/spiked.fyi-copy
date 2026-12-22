# Hosting Spiked

How to put the site on the Skhron server, run it for a year and shut it down. Every connection to the server goes through a VPN (or Tor), so the host never sees your home IP. Follow [PRIVACY.md](../PRIVACY.md) for anything this doesn't cover.

**What's in this folder**

- `setup.sh` is run once on the server. It installs Node and Caddy (for HTTPS), and turns off logging. It also adds a firewall, automatic updates and key-only SSH.
- `deploy.sh` is run from your Mac every time you change the site. It uploads the code and restarts the server.

Never put the server's password, your private key or the database into this folder or any chat.

## 0. On your Mac, once

Turn on your VPN's **kill switch** (sometimes called "always-on" or "block connections without VPN"). Then if the VPN drops, your Mac stops connecting instead of reaching the server from your home IP. Connect the VPN before every step below.

If you haven't made an SSH key yet:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/spiked
```

Add this to the end of `~/.ssh/config`, which you can create if it doesn't exist. Replace `SERVER_IPV4` with your server's IPv4 address:

```
Host spiked
  HostName SERVER_IPV4
  User root
  IdentityFile ~/.ssh/spiked
```

After this, `ssh spiked` connects to the server, and so do `scp` and `rsync`.

**Using Tor instead of a VPN:** run `brew install tor` and `brew services start tor`, then add this line under `IdentityFile`. It sends every connection through Tor:

```
  ProxyCommand nc -X 5 -x 127.0.0.1:9050 %h %p
```

## 1. When the server shows as active

1. In the Skhron client area, write down the server's **IPv4** and **IPv6** addresses.
2. Check the operating system. If it isn't **Debian 13**, use **Reinstall** in the panel and pick Debian 13.
3. Check that the **IPv4 add-on** is on the service.

## 2. Point the domain at the server (Njalla)

In Njalla, open the domain and go to **DNS**. Delete any parking records Njalla added, then add these four:

| Type | Name | Value |
|---|---|---|
| A | `@` | server IPv4 |
| A | `www` | server IPv4 |
| AAAA | `@` | server IPv6 |
| AAAA | `www` | server IPv6 |

Changes can take up to an hour to spread. You can check with `dig +short spiked.fyi`, which should print your IPv4 address.

## 3. First login

If you gave Skhron your SSH key when ordering, check that it works:

```bash
ssh spiked
```

If you only got a root password, add your key with the command below. It asks for the password once, then never again:

```bash
ssh-copy-id -i ~/.ssh/spiked.pub spiked
```

The first connection asks you to confirm the server's fingerprint. Type `yes`.

## 4. Set up the server

From the project folder on your Mac:

```bash
scp deploy/setup.sh spiked:
```

```bash
ssh spiked 'sh setup.sh'
```

It takes a few minutes. At the end it should say **"Password logins are off"**. If it warns that no SSH key was found, go back to step 3 and run it again.

## 5. Upload the site

```bash
sh deploy/deploy.sh
```

It should end with **"Deployed."** The first time, it creates an empty database and an empty venue list on the server. The fake venues in your local `data.js` are never uploaded.

## 6. Check it

1. Open **https://spiked.fyi** on your phone, using mobile data. If HTTPS fails, the DNS from step 2 hasn't spread yet. Wait, then reload. Caddy gets the certificate on its own.
2. **http://www.spiked.fyi** should send you to https://spiked.fyi.
3. Send a test report through the form, then reject it in moderation (step 7) so it's deleted.
4. Optional: check the headers. The answer should include `content-security-policy` and `referrer-policy: no-referrer`:

```bash
curl -sI https://spiked.fyi
```

## 7. Running it

Log in with `ssh spiked`, then `cd /srv/spiked` for all of these.

**Reviewing reports**, whenever you like. Approving or rejecting deletes the notes:

```bash
node moderate.js
```

**Publishing**, once a month on a fixed day, never right after a report comes in (PRIVACY.md rule 4). Preview first, then publish:

```bash
node publish.js --dry-run
```

```bash
node publish.js
```

For a newly listed venue, add `hood`, `lng` and `lat` by hand in `/srv/spiked/data.js` (`nano data.js`) so it shows on the map. Later publishes keep them.

**Deleting old reports**, monthly. This folds reports from more than 12 months ago into the totals and deletes them:

```bash
node moderate.js purge
```

**Changing the site:** edit the files on your Mac, then run `sh deploy/deploy.sh` again. It checks the scripts for syntax errors, lists the files that changed and asks before uploading. Add `-y` to skip the question. At the end it checks that https://spiked.fyi is up. It never touches the server's database or `data.js`.

**Backups (optional).** If you keep one, copy the database monthly into an encrypted disk image on your Mac (made in Disk Utility with encryption on), and delete old copies:

```bash
scp spiked:/srv/spiked/.data/reports.db /Volumes/YOUR_ENCRYPTED_IMAGE/
```

**If something breaks:** `ssh spiked 'systemctl status spiked caddy'` shows whether both are running. The logs are in memory only and clear on reboot. The server installs security updates and restarts itself at 04:00 when needed.

## 8. Calendar reminders

- **Monthly:** moderate, publish, purge.
- **11 months after you paid:** decide whether to renew. Renew both the **Skhron server** and the **Njalla domain**, since each expires on its own.

## 9. Shutting it down

1. Optional: keep the public `data.js` totals.
2. Delete the database and wipe the logs:

```bash
ssh spiked 'systemctl stop spiked && shred -u /srv/spiked/.data/reports.db* && journalctl --rotate && journalctl --vacuum-time=1s'
```

3. In the Skhron panel, **reinstall** the server (wiping the disk), then cancel it.
4. Delete the DNS records at Njalla, and let the domain expire or keep it so no one else can take it.
