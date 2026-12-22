// Report database. Built-in SQLite (node:sqlite), no dependencies.
//
// The schema follows PRIVACY.md: only the form fields are stored, nothing records
// when a report arrived, and nothing records the order reports came in.
//   - Each report gets a random ID. The table is WITHOUT ROWID, so rows are kept
//     sorted by that random ID instead of by insertion order.
//   - No created-at column, no auto-increment, no IP, no user agent.
//   - secure_delete overwrites deleted notes and reports on disk instead of
//     leaving them in free pages, and journal_mode=DELETE leaves no WAL file behind.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

// Lives in a hidden folder, which server.js never serves.
const FILE = process.env.SPIKED_DB || path.join(__dirname, ".data", "reports.db");

const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island", "Outside NYC"];
const WHO = ["me", "friend"];
const TYPES = ["drink", "needle", "unsure"];
const OUTCOMES = ["symptoms", "hospital", "tested-positive", "unspecified"];
const FIELDS = ["venue", "borough", "hood", "month", "who", "type", "outcome", "details"];

function open() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(FILE);
  db.exec(`
    PRAGMA journal_mode = DELETE;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS reports (
      id      TEXT PRIMARY KEY,
      venue   TEXT NOT NULL,
      borough TEXT NOT NULL,
      hood    TEXT NOT NULL DEFAULT '',
      month   TEXT NOT NULL,
      who     TEXT NOT NULL,
      type    TEXT NOT NULL,
      outcome TEXT NOT NULL,
      details TEXT,
      status  TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected'))
    ) WITHOUT ROWID;
    -- Counts carried over from approved reports that have since been deleted (see purge).
    CREATE TABLE IF NOT EXISTS totals (
      venue   TEXT NOT NULL,
      borough TEXT NOT NULL,
      count   INTEGER NOT NULL,
      PRIMARY KEY (venue, borough)
    ) WITHOUT ROWID;
  `);
  fs.chmodSync(FILE, 0o600);
  return db;
}

// Turns whatever was posted into a clean report, or returns null if it isn't one.
// Anything not in FIELDS is dropped.
function clean(input) {
  if (!input || typeof input !== "object") return null;
  const r = Object.fromEntries(FIELDS.map(f => [f, String(input[f] ?? "").replace(/\s+/g, " ").trim()]));
  r.details = String(input.details ?? "").trim(); // keep line breaks in notes

  const now = new Date().toISOString().slice(0, 7);
  if (!r.venue || r.venue.length > 120) return null;
  if (r.hood.length > 120 || r.details.length > 1000) return null;
  if (!BOROUGHS.includes(r.borough) || !WHO.includes(r.who) || !TYPES.includes(r.type) || !OUTCOMES.includes(r.outcome)) return null;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.month) || r.month < "2000-01" || r.month > now) return null;
  return r;
}

function add(db, report) {
  db.prepare(`INSERT INTO reports (id, venue, borough, hood, month, who, type, outcome, details)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(crypto.randomBytes(16).toString("hex"), report.venue, report.borough, report.hood,
      report.month, report.who, report.type, report.outcome, report.details || null);
}

module.exports = { open, clean, add, FILE, FIELDS };
