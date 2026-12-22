// Monthly publish: rewrites data.js from the approved reports. Run it once a month,
// in one batch, never after each report (PRIVACY.md rule 4).
//
//   node publish.js            Write data.js.
//   node publish.js --dry-run  Print what would be published.
//
// Only one total per venue leaves the database, and only for venues with 2+ reports.
// Map coordinates aren't in the reports; they're kept from the current data.js, so a
// moderator adds lng/lat for a new venue there by hand and later publishes keep them.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const reports = require("./db");

const MIN_LISTED = 2;
const OUT = path.join(__dirname, "data.js");

const db = reports.open();
const rows = db.prepare(`
  SELECT venue, borough, SUM(n) AS count FROM (
    SELECT venue, borough, COUNT(*) AS n FROM reports WHERE status = 'approved' GROUP BY venue, borough
    UNION ALL
    SELECT venue, borough, count AS n FROM totals
  ) GROUP BY venue, borough`).all();

// Reports approved under slightly different spellings ("the copper lantern") count as one venue.
const key = (name, borough) => name.toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "") + "|" + borough;
const venues = new Map();
for (const r of rows) {
  const k = key(r.venue, r.borough);
  const v = venues.get(k) || { names: {}, borough: r.borough, count: 0 };
  v.names[r.venue] = (v.names[r.venue] || 0) + r.count;
  v.count += r.count;
  venues.set(k, v);
}

// Keep name, neighborhood and coordinates moderators already set for a venue.
const known = new Map();
try {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(OUT, "utf8"), box);
  for (const v of box.window.SPIKED_VENUES || []) known.set(key(v.name, v.borough), v);
} catch {}

const out = [...venues.entries()]
  .filter(([, v]) => v.count >= MIN_LISTED)
  .map(([k, v]) => {
    const was = known.get(k) || {};
    const name = was.name || Object.entries(v.names).sort((a, b) => b[1] - a[1])[0][0];
    return { name, borough: v.borough, hood: was.hood || "", lng: was.lng ?? null, lat: was.lat ?? null, count: v.count };
  })
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

const file = `// Published by publish.js. This file is public, so it only ever holds per-venue totals
// for venues with ${MIN_LISTED}+ reports. Individual reports (dates, outcomes, notes) never
// leave the server; see PRIVACY.md. Set hood, lng and lat by hand; later publishes keep them.
window.SPIKED_VENUES = [
${out.map(v => "  " + JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ')).join(",\n")}
];
`;

if (process.argv.includes("--dry-run")) process.stdout.write(file);
else {
  fs.writeFileSync(OUT, file);
  const missing = out.filter(v => v.lng == null).map(v => v.name);
  console.log(`Published ${out.length} venue(s) to data.js.`);
  if (missing.length) console.log(`Not on the map until you add lng/lat in data.js: ${missing.join(", ")}`);
}
