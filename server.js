// Site server and report intake. No dependencies, and it never logs requests or visitor IPs.
// Run: node server.js   (then open http://127.0.0.1:8417)
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const reports = require("./db");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8417;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

// Response headers come from _headers, the same file the live host reads.
// Each rule is a path line ("/*" matches by prefix) followed by indented "Name: value" lines.
const RULES = [];
fs.readFileSync(path.join(ROOT, "_headers"), "utf8").split("\n").forEach(line => {
  if (!line.trim() || line.trim().startsWith("#")) return;
  if (!/^\s/.test(line)) RULES.push({ path: line.trim(), headers: {} });
  else if (RULES.length) {
    const i = line.indexOf(":");
    RULES[RULES.length - 1].headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
});
const headersFor = urlPath => Object.assign({}, ...RULES
  .filter(r => r.path.endsWith("*") ? urlPath.startsWith(r.path.slice(0, -1)) : urlPath === r.path)
  .map(r => r.headers));

// Server-side scripts that must never be served, alongside hidden and _ files.
const PRIVATE = new Set(["server.js", "db.js", "moderate.js", "publish.js"]);

const db = reports.open();

// Abuse limit, kept in memory only (PRIVACY.md rule 1). Addresses are never stored:
// each is turned into an HMAC with a secret that is thrown away, together with
// every counter, at the end of each hour.
const LIMIT = 5; // reports per address per hour
let secret = crypto.randomBytes(32), seen = new Map();
setInterval(() => { secret = crypto.randomBytes(32); seen = new Map(); }, 60 * 60 * 1000).unref();
// Behind Caddy every request arrives from 127.0.0.1, so with TRUST_PROXY set the visitor's
// address comes from the X-Forwarded-For header Caddy adds. That's safe to trust because
// the server only listens on 127.0.0.1, where only Caddy can reach it.
function overLimit(req) {
  const address = (process.env.TRUST_PROXY && req.headers["x-forwarded-for"]) || req.socket.remoteAddress || "";
  const key = crypto.createHmac("sha256", secret).update(address).digest("base64");
  const n = (seen.get(key) || 0) + 1;
  seen.set(key, n);
  return n > LIMIT;
}

// Reads a small request body. Reports are tiny, so anything large is refused.
function readBody(req, done) {
  let size = 0, chunks = [];
  req.on("data", c => {
    size += c.length;
    if (size > 8192) { chunks = null; req.destroy(); }
    else if (chunks) chunks.push(c);
  });
  req.on("end", () => chunks && done(Buffer.concat(chunks).toString("utf8")));
}

// POST /api/report takes JSON from help.js. POST /help/ takes the plain form,
// for when the script didn't run. Neither response carries anything about the report.
function intake(req, res, urlPath) {
  const json = urlPath === "/api/report";
  const reply = (status, message) => {
    if (json) res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ ok: status === 200, message }));
    else if (status === 200) res.writeHead(303, { Location: "/help/thanks.html", "Cache-Control": "no-store" }).end();
    else res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(message);
  };
  if (overLimit(req)) return reply(429, "Too many reports from this connection. Please try again later.");
  readBody(req, body => {
    let input = null;
    try { input = json ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body)); } catch {}
    const report = reports.clean(input);
    if (!report) return reply(400, "Some answers were missing or not valid. Please check the form and try again.");
    try { reports.add(db, report); } catch { return reply(500, "Your report couldn't be saved. Please try again."); }
    reply(200, "Thank you.");
  });
}

http.createServer((req, res) => {
  let urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (req.method === "POST" && (urlPath === "/api/report" || urlPath === "/help/")) return intake(req, res, urlPath);
  if (urlPath.endsWith("/")) urlPath += "index.html";
  const file = path.join(ROOT, path.normalize(urlPath));

  // Stay inside the project folder and never serve hidden files (the database), config files (_headers) or server code.
  if (!file.startsWith(ROOT + path.sep) || /(^|[\\/])[._]/.test(path.relative(ROOT, file)) || PRIVATE.has(path.relative(ROOT, file))) {
    res.writeHead(404).end("Not found");
    return;
  }

  // Folders like /help redirect to /help/, the way static hosts do.
  if (!urlPath.endsWith("/index.html") && fs.existsSync(path.join(file, "index.html"))) {
    res.writeHead(301, { Location: urlPath + "/" }).end();
    return;
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end("Not found");
      return;
    }
    res.writeHead(200, {
      ...headersFor(urlPath),
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream"
    });
    res.end(data);
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Spikked running at http://127.0.0.1:${PORT}`);
});
