// 3D relief map of New York: every venue rises as a craggy mountain, taller the more reports it has.
// Rendered with WebGL written by hand, so the site still loads nothing from other hosts.
(function () {
  // Simplified borough outlines as [longitude, latitude] rings.
  const BOROUGHS = {
    Manhattan: [[
      [-74.017, 40.701], [-74.019, 40.709], [-74.013, 40.730], [-74.010, 40.755], [-73.999, 40.770],
      [-73.987, 40.786], [-73.972, 40.807], [-73.958, 40.825], [-73.944, 40.846], [-73.931, 40.864],
      [-73.922, 40.876], [-73.910, 40.873], [-73.927, 40.856], [-73.933, 40.835], [-73.934, 40.809],
      [-73.930, 40.796], [-73.942, 40.777], [-73.960, 40.756], [-73.971, 40.742], [-73.974, 40.727],
      [-73.978, 40.711], [-73.999, 40.706], [-74.010, 40.701]
    ]],
    Bronx: [[
      [-73.933, 40.800], [-73.933, 40.835], [-73.926, 40.860], [-73.915, 40.875], [-73.910, 40.878],
      [-73.920, 40.896], [-73.910, 40.915], [-73.860, 40.905], [-73.838, 40.895], [-73.800, 40.885],
      [-73.785, 40.870], [-73.792, 40.848], [-73.790, 40.815], [-73.820, 40.805], [-73.856, 40.810],
      [-73.880, 40.803], [-73.905, 40.798]
    ]],
    Queens: [[
      [-73.962, 40.740], [-73.945, 40.760], [-73.930, 40.780], [-73.905, 40.780], [-73.880, 40.785],
      [-73.860, 40.770], [-73.840, 40.790], [-73.800, 40.790], [-73.770, 40.790], [-73.750, 40.775],
      [-73.700, 40.760], [-73.700, 40.740], [-73.725, 40.720], [-73.730, 40.670], [-73.750, 40.640],
      [-73.790, 40.640], [-73.820, 40.650], [-73.860, 40.650], [-73.870, 40.680], [-73.900, 40.690],
      [-73.920, 40.710], [-73.940, 40.730]
    ], [
      [-73.940, 40.545], [-73.900, 40.560], [-73.820, 40.580], [-73.750, 40.590], [-73.740, 40.605],
      [-73.770, 40.600], [-73.830, 40.592], [-73.900, 40.570], [-73.938, 40.555]
    ]],
    Brooklyn: [[
      [-73.962, 40.738], [-73.940, 40.730], [-73.920, 40.710], [-73.900, 40.690], [-73.870, 40.680],
      [-73.860, 40.650], [-73.880, 40.625], [-73.910, 40.605], [-73.930, 40.585], [-73.965, 40.573],
      [-74.010, 40.575], [-74.040, 40.610], [-74.030, 40.640], [-74.015, 40.665], [-74.015, 40.685],
      [-73.998, 40.700], [-73.980, 40.706], [-73.968, 40.720]
    ]],
    "Staten Island": [[
      [-74.055, 40.645], [-74.070, 40.642], [-74.100, 40.645], [-74.150, 40.643], [-74.200, 40.635],
      [-74.205, 40.610], [-74.235, 40.555], [-74.255, 40.510], [-74.230, 40.500], [-74.190, 40.520],
      [-74.140, 40.540], [-74.090, 40.570], [-74.060, 40.595], [-74.055, 40.620]
    ]]
  };

  const LNG0 = -73.95, LAT0 = 40.74;
  const KX = 111.32 * Math.cos(LAT0 * Math.PI / 180), KY = 110.57; // km per degree
  const toXY = ([lng, lat]) => [(lng - LNG0) * KX, (lat - LAT0) * KY];

  const SLAB = 0.9;          // thickness of the land, km
  const PEAK_UNIT = 1.35;    // mountain height per report, km
  const SPREAD = [1.5, 0.45]; // mountain radius: base + per report, km
  const INK = "#141414", YELLOW = "#ffc51c";

  const shapes = Object.entries(BOROUGHS).map(([name, rings]) => {
    const pts = rings.map(r => r.map(toXY));
    const main = pts[0];
    const mid = main.reduce((m, p) => [m[0] + p[0] / main.length, m[1] + p[1] / main.length], [0, 0]);
    return { name, rings: pts, mid };
  });
  const rings = shapes.flatMap(s => s.rings);

  // Ridged value noise: gives the slopes their creases and knife-edge ridges.
  function hash(i, j) {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function ridged(x, y) {
    let sum = 0, amp = 0.55, freq = 1 / 1.6, weight = 1;
    for (let o = 0; o < 4; o++) {
      let n = 1 - Math.abs(noise(x * freq + o * 17.3, y * freq - o * 9.1) * 2 - 1);
      n *= n * weight;
      weight = Math.min(1, n * 1.6);
      sum += n * amp;
      amp *= 0.5;
      freq *= 2.1;
    }
    return Math.min(1, sum);
  }

  function nearestOnCoast(x, y) {
    let best = null, bestD = Infinity;
    rings.forEach(ring => ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
      const px = a[0] + t * dx, py = a[1] + t * dy, d = Math.hypot(x - px, y - py);
      if (d < bestD) { bestD = d; best = [px, py]; }
    }));
    return [best, bestD];
  }

  // The land is a grid of height samples; cells whose centers fall on land are drawn.
  // Grid points along the coast are pulled onto the shoreline so the edge isn't stair-stepped.
  // S is the grid spacing in km: finer when the browser allows 32-bit indices.
  let S, NX, NY, minX, minY, PX, PY, RIDGE, INDICES, walls;
  function makeMesh(spacing) {
    S = spacing;
    minX = minY = Infinity;
    let maxX = -Infinity, maxY = -Infinity;
    rings.flat().forEach(([x, y]) => {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    });
    NX = Math.ceil((maxX - minX) / S) + 2;
    NY = Math.ceil((maxY - minY) / S) + 2;
    const vx = i => minX + (i - 0.5) * S, vy = j => minY + (j - 0.5) * S;

    // Fill each row of cells between the points where it crosses the coastline.
    const land = new Uint8Array(NX * NY); // per cell (i, j) with corners (i..i+1, j..j+1)
    for (let j = 0; j < NY - 1; j++) {
      const y = vy(j + 0.5), cross = [];
      rings.forEach(ring => ring.forEach((a, n) => {
        const b = ring[(n + 1) % ring.length];
        if ((a[1] > y) !== (b[1] > y)) cross.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }));
      cross.sort((m, n) => m - n);
      for (let n = 0; n + 1 < cross.length; n += 2) {
        const from = Math.max(0, Math.ceil((cross[n] - minX) / S)), to = Math.min(NX - 2, Math.floor((cross[n + 1] - minX) / S));
        for (let i = from; i <= to; i++) land[j * NX + i] = 1;
      }
    }
    const isLand = (i, j) => i >= 0 && j >= 0 && i < NX - 1 && j < NY - 1 && land[j * NX + i] === 1;

    PX = new Float32Array(NX * NY);
    PY = new Float32Array(NX * NY);
    RIDGE = new Float32Array(NX * NY);
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        let x = vx(i), y = vy(j);
        const around = isLand(i - 1, j - 1) + isLand(i, j - 1) + isLand(i - 1, j) + isLand(i, j);
        if (around > 0 && around < 4) {
          const [p, d] = nearestOnCoast(x, y);
          if (d < S * 1.2) [x, y] = p;
        }
        PX[k] = x;
        PY[k] = y;
        RIDGE[k] = ridged(x, y);
      }
    }

    const tris = [];
    walls = []; // [vertex a, vertex b, outward x, outward y]
    for (let j = 0; j < NY - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        if (!isLand(i, j)) continue;
        const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
        tris.push(a, b, d, a, d, c);
        if (!isLand(i - 1, j)) walls.push([a, c, -1, 0]);
        if (!isLand(i + 1, j)) walls.push([d, b, 1, 0]);
        if (!isLand(i, j - 1)) walls.push([b, a, 0, -1]);
        if (!isLand(i, j + 1)) walls.push([c, d, 0, 1]);
      }
    }
    INDICES = NX * NY > 65535 ? new Uint32Array(tris) : new Uint16Array(tris);
  }

  const VERT = `
    attribute vec3 aPos; attribute vec3 aNormal; attribute float aHeat;
    uniform vec4 uCam;   // cos yaw, sin yaw, cos pitch, sin pitch
    uniform vec4 uView;  // distance, x scale, y scale, y offset
    varying vec3 vNormal; varying float vHeat; varying vec2 vXY;
    void main() {
      float x1 = aPos.x * uCam.x - aPos.y * uCam.y;
      float y1 = aPos.x * uCam.y + aPos.y * uCam.x;
      float depth = y1 * uCam.z - aPos.z * uCam.w + uView.x;
      float up = y1 * uCam.w + aPos.z * uCam.z;
      gl_Position = vec4(x1 * uView.y, up * uView.z + uView.w * depth, depth * 1.0067 - 2.0134, depth);
      vNormal = aNormal; vHeat = aHeat; vXY = aPos.xy;
    }`;
  // Matte white like a 3D print, cool grey in the shadows, red where a venue is notorious.
  const FRAG = `
    precision mediump float;
    uniform vec3 uLight; uniform vec3 uRing;
    varying vec3 vNormal; varying float vHeat; varying vec2 vXY;
    void main() {
      vec3 n = normalize(vNormal);
      float lit = clamp(dot(n, uLight) / uLight.z * 0.9, 0.0, 1.0);
      vec3 base = mix(vec3(0.975, 0.965, 0.945), vec3(0.86, 0.17, 0.13), vHeat);
      vec3 col = mix(base * vec3(0.36, 0.39, 0.5), base, pow(lit, 0.9));
      col *= 0.9 + 0.1 * n.z;
      if (uRing.z > 0.0) {
        float d = distance(vXY, uRing.xy);
        float band = smoothstep(uRing.z - 0.2, uRing.z - 0.08, d) * (1.0 - smoothstep(uRing.z + 0.08, uRing.z + 0.2, d));
        col = mix(col, vec3(0.08), band * 0.85);
      }
      gl_FragColor = vec4(col, 1.0);
    }`;

  window.SpikedMap = function (canvas, tip, onSelect) {
    const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
    const overlay = document.createElement("canvas");
    overlay.className = "labels";
    overlay.setAttribute("aria-hidden", "true");
    canvas.after(overlay);
    const ctx = overlay.getContext("2d");
    const api = { setVenues() {}, select() {}, zoom() {} };
    if (!gl) {
      tip.hidden = false;
      tip.classList.add("fallback");
      tip.textContent = "Your browser can't show the 3D map. The lists below have the same data.";
      return api;
    }

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let venues = [], peaks = [], hover = null, selected = null;
    let yaw = -0.3, pitch = 0.62, dist = 34;
    let W = 0, H = 0, F = 0, spinning = !still, dirty = true;
    let c = 1, s = 0, cp = 1, sp = 0;

    // --- GL setup ---
    function shader(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const loc = {
      pos: gl.getAttribLocation(prog, "aPos"),
      normal: gl.getAttribLocation(prog, "aNormal"),
      heat: gl.getAttribLocation(prog, "aHeat"),
      cam: gl.getUniformLocation(prog, "uCam"),
      view: gl.getUniformLocation(prog, "uView"),
      light: gl.getUniformLocation(prog, "uLight"),
      ring: gl.getUniformLocation(prog, "uRing")
    };
    makeMesh(gl.getExtension("OES_element_index_uint") ? 0.1 : 0.2);
    const indexType = INDICES instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    const terrainBuf = gl.createBuffer(), wallBuf = gl.createBuffer(), indexBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, INDICES, gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);

    const Z = new Float32Array(NX * NY), HEAT = new Float32Array(NX * NY);
    const terrain = new Float32Array(NX * NY * 7);
    const wallData = new Float32Array(walls.length * 6 * 7);

    // Raise one mountain per venue, then work out the surface normals for lighting.
    function build() {
      Z.fill(0);
      HEAT.fill(0);
      peaks = venues.map(v => {
        const [px, py] = toXY([v.lng, v.lat]);
        const height = v.count * PEAK_UNIT, R = SPREAD[0] + SPREAD[1] * v.count;
        const i0 = Math.max(0, Math.floor((px - 3 * R - minX) / S)), i1 = Math.min(NX - 1, Math.ceil((px + 3 * R - minX) / S) + 1);
        const j0 = Math.max(0, Math.floor((py - 3 * R - minY) / S)), j1 = Math.min(NY - 1, Math.ceil((py + 3 * R - minY) / S) + 1);
        const seed = px * 7.1 + py * 3.3;
        let top = 0, tx = px, ty = py;
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const k = j * NX + i, x = PX[k], y = PY[k];
            const t = Math.hypot(x - px, y - py) / R;
            const a = Math.atan2(y - py, x - px);
            // Spurs: ridges that run down from the summit, broken up by the general crags.
            const spur = ridged(seed + Math.cos(a) * 2.6 + t * 0.9, seed + Math.sin(a) * 2.6 - t * 0.7);
            const crag = 0.5 * spur + 0.5 * RIDGE[k];
            const core = Math.exp(-2.6 * Math.pow(t, 1.15));
            const shape = 0.72 * core + 0.28 * Math.exp(-0.9 * t * t);
            // Full height at the summit, so peak heights still match the counts.
            const rough = 1 - Math.min(1, t * 3) * (0.62 - 0.85 * crag);
            const z = Math.min(height, height * shape * rough);
            if (z > Z[k]) Z[k] = z;
            if (v.notorious) HEAT[k] = Math.max(HEAT[k], Math.min(1, core * 1.5));
            if (z > top) { top = z; tx = x; ty = y; }
          }
        }
        return { v, x: tx, y: ty, z: top };
      });

      for (let j = 0; j < NY; j++) {
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          Z[k] += 0.025 * RIDGE[k]; // faint texture on the flat land
        }
      }
      for (let j = 0; j < NY; j++) {
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          const dx = (Z[j * NX + Math.min(NX - 1, i + 1)] - Z[j * NX + Math.max(0, i - 1)]) / (2 * S);
          const dy = (Z[Math.min(NY - 1, j + 1) * NX + i] - Z[Math.max(0, j - 1) * NX + i]) / (2 * S);
          const len = Math.hypot(dx, dy, 1);
          terrain.set([PX[k], PY[k], Z[k], -dx / len, -dy / len, 1 / len, HEAT[k]], k * 7);
        }
      }
      // Sides of the slab: a quad hanging from each coastline edge down to the base.
      walls.forEach(([a, b, ox, oy], w) => {
        const ax = PX[a], ay = PY[a], bx = PX[b], by = PY[b];
        let nx = by - ay, ny = ax - bx;
        const len = Math.hypot(nx, ny) || 1;
        if (nx * ox + ny * oy < 0) { nx = -nx; ny = -ny; }
        const at = [ax, ay, Z[a]], bt = [bx, by, Z[b]], ab = [ax, ay, -SLAB], bb = [bx, by, -SLAB];
        [at, bt, bb, at, bb, ab].forEach((p, n) => wallData.set([...p, nx / len, ny / len, 0, 0], (w * 6 + n) * 7));
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuf);
      gl.bufferData(gl.ARRAY_BUFFER, terrain, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, wallBuf);
      gl.bufferData(gl.ARRAY_BUFFER, wallData, gl.DYNAMIC_DRAW);
    }

    function attribs(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc.pos);
      gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(loc.normal);
      gl.vertexAttribPointer(loc.normal, 3, gl.FLOAT, false, 28, 12);
      gl.enableVertexAttribArray(loc.heat);
      gl.vertexAttribPointer(loc.heat, 1, gl.FLOAT, false, 28, 24);
    }

    // Same camera as the vertex shader, for placing labels and finding what was tapped.
    function project(x, y, z) {
      const x1 = x * c - y * s, y1 = x * s + y * c;
      const depth = y1 * cp - z * sp + dist;
      const up = y1 * sp + z * cp;
      return [W / 2 + F * x1 / depth, H * 0.62 - F * up / depth, depth];
    }

    function label(text, x, y, font) {
      ctx.font = font;
      ctx.lineJoin = "round";
      ctx.lineWidth = 5;
      ctx.strokeStyle = YELLOW;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = INK;
      ctx.fillText(text, x, y);
    }

    function draw() {
      c = Math.cos(yaw); s = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(loc.cam, c, s, cp, sp);
      gl.uniform4f(loc.view, dist, (2 * F) / W, (2 * F) / H, 1 - 1.24);
      // The light stays at the viewer's upper left as the map turns, like a lamp over a model.
      const [lx, ly, lz] = [-0.68, 0.45, 0.58];
      gl.uniform3f(loc.light, lx * c + ly * s, -lx * s + ly * c, lz);
      const ringOn = peaks.find(p => p.v.name === (hover || selected));
      gl.uniform3f(loc.ring, ringOn ? ringOn.x : 0, ringOn ? ringOn.y : 0, ringOn ? SPREAD[0] + SPREAD[1] * ringOn.v.count : 0);

      attribs(terrainBuf);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
      gl.drawElements(gl.TRIANGLES, INDICES.length, indexType, 0);
      attribs(wallBuf);
      gl.drawArrays(gl.TRIANGLES, 0, walls.length * 6);

      // Labels on a 2D layer above the terrain.
      ctx.clearRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      shapes.forEach(sh => {
        const p = project(sh.mid[0], sh.mid[1], 0);
        ctx.font = "700 11px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = "rgba(20, 20, 20, 0.45)";
        ctx.fillText(sh.name.toUpperCase(), p[0], p[1]);
      });

      peaks.forEach(p => {
        p.apex = project(p.x, p.y, p.z);
        p.base = project(p.x, p.y, 0);
        p.active = p.v.name === selected || p.v.name === hover;
      });
      const taken = [];
      const fits = (x, y, w, h) => {
        const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        if (taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return false;
        taken.push(box);
        return true;
      };
      const sans = "system-ui, -apple-system, sans-serif";
      const rank = p => (p.active ? 2 : 0) + (p.v.notorious ? 1 : 0) + p.v.count / 100;
      peaks.slice().sort((a, b) => rank(b) - rank(a)).forEach(({ v, apex, active }) => {
        const [x, y] = apex;
        const count = String(v.count);
        if (!fits(x, y - 11, count.length * 8 + 8, 16) && !active) return;
        label(count, x, y - 11, `800 12px ${sans}`);
        if (v.notorious || active) {
          ctx.font = `800 13px ${sans}`;
          if (fits(x, y - 28, ctx.measureText(v.name).width + 8, 18) || active) {
            label(v.name, x, y - 28, ctx.font);
          }
        }
      });

      placeTip();
    }

    function placeTip() {
      const p = peaks.find(q => q.v.name === (hover || selected));
      if (!p) {
        tip.hidden = true;
        return;
      }
      tip.innerHTML = p.v.tip;
      tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half + 8, Math.min(W - half - 8, p.apex[0])) + "px";
      tip.style.top = Math.max(tip.offsetHeight + 8, p.apex[1] - 42) + "px";
    }

    // A mountain counts as hit near the line from its summit to its base, or on its label.
    function hitTest(px, py) {
      let best = null, bestDepth = Infinity;
      peaks.forEach(p => {
        if (!p.apex) return;
        const [ax, ay] = p.apex, [bx, by] = p.base;
        const len2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / len2));
        const near = Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay))) < 10 + 14 * t;
        const onLabel = Math.hypot(px - ax, py - (ay - 18)) < 14;
        if ((near || onLabel) && p.base[2] < bestDepth) {
          best = p.v.name;
          bestDepth = p.base[2];
        }
      });
      return best;
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      [canvas, overlay].forEach(cv => {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      F = Math.min(W * 1.2, H * 1.45);
      dirty = true;
    }

    const local = e => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    let drag = null;

    canvas.addEventListener("pointerdown", e => {
      drag = { x: e.clientX, y: e.clientY, moved: false };
      canvas.setPointerCapture(e.pointerId);
      spinning = false;
    });
    canvas.addEventListener("pointermove", e => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        drag.moved = true;
        yaw -= dx * 0.008;
        pitch = Math.max(0.35, Math.min(1.35, pitch + dy * 0.006));
        drag.x = e.clientX;
        drag.y = e.clientY;
        dirty = true;
        return;
      }
      if (e.pointerType !== "mouse") return;
      const name = hitTest(...local(e));
      canvas.style.cursor = name ? "pointer" : "grab";
      if (name !== hover) {
        hover = name;
        dirty = true;
      }
    });
    canvas.addEventListener("pointerup", e => {
      if (drag && !drag.moved) {
        selected = hitTest(...local(e));
        onSelect(selected);
        dirty = true;
      }
      drag = null;
    });
    canvas.addEventListener("pointercancel", () => { drag = null; });
    canvas.addEventListener("pointerleave", () => {
      if (hover) {
        hover = null;
        dirty = true;
      }
    });
    canvas.addEventListener("keydown", e => {
      const turn = { ArrowLeft: 0.15, ArrowRight: -0.15 }[e.key];
      const tilt = { ArrowUp: -0.08, ArrowDown: 0.08 }[e.key];
      if (turn == null && tilt == null) return;
      e.preventDefault();
      spinning = false;
      if (turn) yaw += turn;
      if (tilt) pitch = Math.max(0.35, Math.min(1.35, pitch + tilt));
      dirty = true;
    });
    // Pinch on a trackpad (ctrl + wheel) zooms; a plain wheel keeps scrolling the page.
    canvas.addEventListener("wheel", e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoom(Math.exp(e.deltaY * 0.01));
    }, { passive: false });
    window.addEventListener("resize", resize);

    function zoom(by) {
      dist = Math.max(14, Math.min(80, dist * by));
      dirty = true;
    }

    function frame() {
      if (spinning) {
        yaw += 0.0022;
        dirty = true;
      }
      if (dirty) {
        dirty = false;
        draw();
      }
      requestAnimationFrame(frame);
    }
    resize();
    build();
    frame();

    api.setVenues = list => {
      venues = list;
      if (selected && !list.some(v => v.name === selected)) selected = null;
      build();
      dirty = true;
    };
    api.select = name => {
      selected = name;
      spinning = false;
      dirty = true;
    };
    api.zoom = zoom;
    return api;
  };
})();
