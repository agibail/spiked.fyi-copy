// Report form. Sends only the form fields to /api/report; see PRIVACY.md.
(function () {
  const form = document.getElementById("report");
  const month = document.getElementById("month");
  month.max = new Date().toISOString().slice(0, 7);
  month.value = month.max;

  // Suggest venues that are already public, so the same bar isn't spelled five ways.
  // Only listed venues: suggesting one with a single report would reveal that someone reported it.
  const listed = (window.SPIKED_VENUES || []).filter(v => v.count >= 2);
  const known = document.getElementById("known");
  listed.map(v => v.name).sort().forEach(name => known.append(new Option(name)));

  const venue = document.getElementById("venue");
  const hood = document.getElementById("hood");
  venue.addEventListener("change", () => {
    const match = listed.find(v => v.name === venue.value.trim());
    if (!match) return;
    const pick = form.querySelector(`input[name=borough][value="${match.borough}"]`);
    if (pick) pick.checked = true;
    if (!hood.value) hood.value = match.hood;
  });

  // Only these fields are ever sent. No time of submission, device, language or
  // screen details are added, and the request carries no cookies or referrer. See PRIVACY.md.
  // Without this script the form still posts the same fields to /help/.
  const FIELDS = ["venue", "borough", "hood", "month", "who", "type", "outcome", "details"];
  const button = form.querySelector("button[type=submit]");
  const status = document.getElementById("status");

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const data = new FormData(form);
    const report = Object.fromEntries(FIELDS.map(f => [f, String(data.get(f) || "").trim()]));

    button.disabled = true;
    status.textContent = "Sending…";
    let message = "Your report couldn't be sent. Check your connection and try again.";
    try {
      const res = await fetch("/api/report", {
        method: "POST", body: JSON.stringify(report),
        headers: { "Content-Type": "application/json" },
        credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store"
      });
      const reply = await res.json().catch(() => ({}));
      if (res.ok && reply.ok) {
        // Wipe the answers so they can't be recovered with the back button or a restored tab.
        form.reset();
        status.textContent = "";
        document.getElementById("formcard").style.display = "none";
        document.getElementById("thanks").style.display = "block";
        window.scrollTo(0, 0);
        return;
      }
      if (reply.message) message = reply.message;
    } catch {}
    // Keep the answers on failure so nothing has to be typed again.
    status.textContent = message;
    button.disabled = false;
  });

  // If the browser restores this page from its back/forward cache, clear it again.
  window.addEventListener("pageshow", e => {
    if (e.persisted) form.reset();
  });
})();
