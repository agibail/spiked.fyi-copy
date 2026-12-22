(function () {
  // A venue only appears once enough separate reports exist that no single one stands out.
  // The server should apply the same rule before publishing (PRIVACY.md); this is a backstop.
  const MIN_LISTED = 2;
  const NOTORIOUS = 3; // separate reports before a venue is called out

  const venues = (window.SPIKED_VENUES || [])
    .filter(v => v.count >= MIN_LISTED)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const boroughs = ["All", ...new Set(venues.map(v => v.borough))];
  let borough = "All";

  const el = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  venues.forEach(v => {
    v.notorious = v.count >= NOTORIOUS;
    v.where = [v.hood, v.borough].filter(Boolean).join(", ");
    v.tip = `<strong>${esc(v.name)}</strong><span>${esc(v.where)}</span><span>${v.count} separate reports</span>`;
  });

  const map = window.SpikedMap(el("map"), el("tip"), name => {
    document.querySelectorAll("#notorious button").forEach(b => b.classList.toggle("on", b.dataset.venue === name));
  });

  function render() {
    el("filters").innerHTML = boroughs
      .map(c => `<button class="${c === borough ? "on" : ""}" data-city="${esc(c)}">${esc(c)}</button>`)
      .join("");

    const shown = venues.filter(v => borough === "All" || v.borough === borough);
    map.setVenues(shown.filter(v => v.lng != null));

    const worst = shown.filter(v => v.notorious);
    el("notorious").innerHTML = worst.length
      ? worst.map((v, i) => `<li><button data-venue="${esc(v.name)}">
          <span class="rank">${i + 1}</span>
          <span class="who"><strong>${esc(v.name)}</strong><small>${esc(v.where)}</small></span>
          <span class="count">${v.count}<small>reports</small></span>
        </button></li>`).join("")
      : `<li class="empty">No venue ${borough === "All" ? "" : "in " + esc(borough) + " "}has ${NOTORIOUS} or more reports yet.</li>`;

    const max = shown.length ? shown[0].count : 1;
    el("venues").innerHTML = shown.map(v => `<div class="row">
        <div>${esc(v.name)}<small>${esc(v.where)}</small></div>
        <div class="track"><div class="fill${v.notorious ? " hot" : ""}" style="width:${(v.count / max) * 100}%"></div></div>
        <div class="n">${v.count}</div>
      </div>`).join("");
  }

  el("filters").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    borough = b.dataset.city;
    render();
  });

  el("zoom-in").addEventListener("click", () => map.zoom(0.8));
  el("zoom-out").addEventListener("click", () => map.zoom(1.25));

  el("notorious").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    map.select(b.dataset.venue);
    document.querySelectorAll("#notorious button").forEach(x => x.classList.toggle("on", x === b));
    el("map").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  render();
})();
