# Keeping reports untraceable

A report must not lead back to the person who sent it — not from what we store, not from what we publish, and not from anything a bar, a host or a subpoena could get from us. These are the rules for the site and for whatever backend and host it ends up on. If a choice breaks one of them, don't make it.

## What the site already does

- **No third parties.** No analytics, fonts, maps or scripts from other hosts. `_headers` sets a Content-Security-Policy so the browser refuses them even if one is added by mistake.
- **No cookies, storage or accounts.** Nothing is written to the visitor's device.
- **No referrer.** Leaving the site, or arriving from the QR code, carries no trail.
- **The form can't leak through the address bar.** It uses POST, so answers never end up in a URL, browser history or server logs, even if its script fails.
- **No autofill or cloud spellcheck.** Browsers won't save the answers. Spellcheck is off, because enhanced spellcheck in some browsers sends typed text to Google or Microsoft.
- **Answers are wiped after sending.** They can't be recovered with the back button or a restored tab.
- **The report page is never cached** (`Cache-Control: no-store`).
- **Only totals are public.** `data.js` holds one count per venue: no dates, no outcomes, no notes.
- **A venue appears only at 2+ reports.** A single report is never visible, and neither are the bar-name suggestions on the form.

## How the backend follows these rules

`server.js` takes reports at `POST /api/report` (and `POST /help/` when the form's script didn't run), `db.js` stores them in SQLite at `.data/reports.db`, `moderate.js` is for review and `publish.js` writes `data.js`.

- **No IPs, no logs.** The server never logs. The abuse limit (5 reports an hour per connection) keys each address by an HMAC whose secret is thrown away hourly, along with every counter. Nothing is written to disk.
- **No arrival time or order.** The table has no timestamp or auto-increment column. Each report gets a random 128-bit ID, and the table is `WITHOUT ROWID`, so rows sit sorted by that random ID. Moderators see them in that order too.
- **Only the form fields.** `db.clean()` keeps the eight fields, checks each against the form's allowed values, and drops anything else in the request.
- **Deleted means gone.** `secure_delete` overwrites deleted rows on disk and there's no write-ahead log. Approving or rejecting a report deletes its note; rejecting deletes the report. `node moderate.js purge` folds approved reports older than 12 months into per-venue totals and deletes them.
- **Batch publishing.** `node publish.js` (once a month) writes one total per venue, only at 2+ reports. Nothing else leaves the database.
- **The database is never served.** `server.js` refuses hidden folders and its own scripts. The file is readable only by the account running the server.

One trace is left by the filesystem rather than the database: the file's modified time shows when the last report or review happened. Keep the server's disk private, and keep backups (if any) on the same monthly schedule.

## Rules for the backend

1. **Never store or log IP addresses.** Turn off access logs on the app and the host, or confirm the host doesn't keep them. Rate-limit abuse in memory only (for example a counter that forgets after an hour), never by writing IPs down.
2. **Never store when a report arrived.** Keep only the month the person entered. Don't keep a created-at time, an auto-increment ID or the order reports came in. Give each report a random ID and store them in no meaningful order.
3. **Store only the form fields:** venue, borough, hood, month, who, type, outcome, details. Not headers, user agent, language, screen size or anything else the request carries.
4. **Publish on a schedule, not live.** Update the public counts once a month, in one batch. If a count goes up the night after someone's visit, the bar knows who it was.
5. **Publish totals only.** One number per venue, at 2 or more separate reports. Never publish dates, outcomes, "who", methods or notes per venue. They're for moderation and for aggregate stats across the whole city.
6. **Never publish the notes.** Moderators read them. Delete each note once the report is checked, and delete the full reports on a fixed schedule (for example 12 months) once they're in the totals.
7. **No accounts, email or follow-ups.** If someone wants a reply, point them to support services. Don't collect contact details.
8. **Pick a host that doesn't log by default,** and where you can turn logging off entirely. Don't put the site behind a CDN that keeps request logs you can't disable.

## What no website can promise

- **The network still sees the visit.** The visitor's internet provider or network (a bar's Wi-Fi, a work phone) can see that they visited spiked.fyi, though not what they typed, because the site uses HTTPS. Mobile data or a private window is safer. Someone at real risk can use Tor Browser, and the site works with it since it needs no third-party scripts.
- **What the person writes can identify them.** A note like "I was there for my 30th birthday" can identify someone, which is why notes are never published.
- **Small numbers.** Even a total can hint at someone if the bar knows only one person got sick there. That's what the 2-report minimum and the monthly batching are for.

So the About page should say "we don't collect" and "we can't see" rather than "impossible to trace".
