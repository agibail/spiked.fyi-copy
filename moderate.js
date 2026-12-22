// Moderation, run on the server by a moderator. Never exposed over the web.
//
//   node moderate.js            Review pending reports one at a time.
//   node moderate.js purge [N]  Fold approved reports for incidents more than N months ago
//                               (default 12) into the venue totals, then delete them.
//
// Reviewing a report deletes its note either way (PRIVACY.md rule 6), and a
// rejected report is deleted outright. Reports come up in random-ID order,
// which says nothing about when they arrived.
const readline = require("readline");
const reports = require("./db");

const db = reports.open();

async function review() {
  const pending = db.prepare("SELECT * FROM reports WHERE status = 'pending'").all();
  if (!pending.length) return console.log("No reports waiting.");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async q => { process.stdout.write(q); return (await lines.next()).value ?? "q"; };
  const approve = db.prepare("UPDATE reports SET status = 'approved', venue = ?, details = NULL WHERE id = ?");
  const reject = db.prepare("DELETE FROM reports WHERE id = ?");

  for (const [i, r] of pending.entries()) {
    console.log(`\n${i + 1} of ${pending.length}`);
    console.log(`  Venue    ${r.venue}`);
    console.log(`  Where    ${[r.hood, r.borough].filter(Boolean).join(", ")}`);
    console.log(`  Month    ${r.month}`);
    console.log(`  Who      ${r.who}   How ${r.type}   After ${r.outcome}`);
    if (r.details) console.log(`  Notes    ${r.details.replace(/\n/g, "\n           ")}`);

    let venue = r.venue;
    for (;;) {
      const a = (await ask("[a]pprove  [e]dit venue name, then approve  [r]eject  [s]kip  [q]uit: ")).trim().toLowerCase();
      if (a === "e") {
        venue = (await ask(`Venue name as it should be published [${venue}]: `)).trim() || venue;
        approve.run(venue, r.id);
      } else if (a === "a") approve.run(venue, r.id);
      else if (a === "r") reject.run(r.id);
      else if (a === "q") return rl.close();
      else if (a !== "s") continue;
      break;
    }
  }
  rl.close();
}

function purge(months) {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - months);
  const cutoff = d.toISOString().slice(0, 7);
  db.exec("BEGIN");
  db.prepare(`INSERT INTO totals (venue, borough, count)
              SELECT venue, borough, COUNT(*) FROM reports WHERE status = 'approved' AND month < ? GROUP BY venue, borough
              ON CONFLICT (venue, borough) DO UPDATE SET count = count + excluded.count`).run(cutoff);
  const { changes } = db.prepare("DELETE FROM reports WHERE status = 'approved' AND month < ?").run(cutoff);
  db.exec("COMMIT");
  db.exec("VACUUM");
  console.log(`Folded ${changes} report(s) from before ${cutoff} into the totals and deleted them.`);
}

if (process.argv[2] === "purge") purge(process.argv[3] ? Number(process.argv[3]) : 12);
else review();
