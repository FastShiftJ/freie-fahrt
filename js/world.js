// Weltgenerator: Höhenfeld, Straßennetz, Platzierung und Kollisionskörper.
// Kein three.js hier, damit sich die Welt auch ohne Browser testen lässt.
const World = (() => {
  const SIZE = 6400, HALF = 3200, CELL = 5, N = 1280, W = N + 1;
  const T = { GRASS: 0, ROCK: 1, SAND: 2, SNOW: 3, DIRT: 4, ASPHALT: 5, GRAVEL: 6, CONCRETE: 7, WOOD: 8 };

  // ---------- Zufall und Rauschen ----------
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const perm = new Uint8Array(512), r0 = rng(1337);
  { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r0() * (i + 1) | 0;[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
  const GX = new Float32Array(256), GY = new Float32Array(256);
  for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i / 256 * Math.PI * 2) * 1.5; GY[i] = Math.sin(i / 256 * Math.PI * 2) * 1.5; }
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = perm[X] + Y, b = perm[X + 1] + Y, g0 = perm[a & 511], g1 = perm[b & 511], g2 = perm[a + 1 & 511], g3 = perm[b + 1 & 511];
    const n0 = GX[g0] * xf + GY[g0] * yf, n1 = GX[g1] * (xf - 1) + GY[g1] * yf, n2 = GX[g2] * xf + GY[g2] * (yf - 1), n3 = GX[g3] * (xf - 1) + GY[g3] * (yf - 1);
    const l = n0 + u * (n1 - n0); return l + v * (n2 + u * (n3 - n2) - l);
  }
  const fbm = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= .5; } return s; };
  const ridged = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { const n = 1 - Math.abs(noise(x, y)); s += a * n * n; x = x * 2.07 + 5.3; y = y * 2.07 + 11.9; a *= .48; } return s; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- Grundgelände ----------
  const flats = [
    { x: -1300, z: 950, rx: 560, rz: 400, y: 10, b: 260, s: 1 },   // Stadt
    { x: 1250, z: 1530, rx: 740, rz: 200, y: 16, b: 220, s: 1 },   // Flugplatz
    { x: -1680, z: -680, rx: 380, rz: 520, y: 18, b: 260, s: .82 },// Rennstrecke
    { x: 200, z: -2290, rx: 230, rz: 70, y: 44, b: 330, s: 1 },    // Dorf Nordkliff
    { x: 960, z: -1190, rx: 60, rz: 60, y: 335, b: 90, s: 1 },     // Gipfelparkplatz
  ];
  function base(x, z) {
    const ang = noise(x / 1100 + 3, z / 1100 + 8) * .075 + noise(x / 330, z / 330) * .022;
    const r = Math.hypot(x, z * 1.03) / HALF + ang;
    const isl = 1 - smooth(.80, .93, r);
    let h = 15 + 16 * fbm(x / 800 + 4, z / 800, 4) + 34 * Math.pow(Math.max(0, fbm(x / 620 + 40, z / 620 + 12, 4) + .12), 1.3) * 1.8;
    // Hauptberg: gleichmäßige Flanke, damit die Serpentinen hineinpassen
    const dx = (x - 900) / 1.15, dz = z + 1150, d = Math.sqrt(dx * dx + dz * dz + 9000);
    const cone = Math.max(0, 352 - .213 * d), mm = clamp(cone / 220, 0, 1);
    h = h * (1 - mm * .8) + cone * smooth(0, 60, cone) + mm * (ridged(x / 520, z / 520, 5) - .62) * 95 + mm * fbm(x / 120, z / 120, 3) * 16;
    // Schroffer Nebengipfel
    const p = Math.exp(-((x - 1560) ** 2 + (z + 1480) ** 2) / 210000);
    h += p * (150 + 210 * ridged(x / 330 + 9, z / 330, 5));
    // Dünen
    const du = 1 - smooth(260, 430, Math.hypot((x + 480) / 1.15, z - 1660));
    if (du > 0) h = lerp(h, 11 + 9 * (1 - Math.abs(noise(x / 85 + noise(z / 160, x / 160), z / 210))) + 3 * noise(x / 40, z / 60), du);
    for (const f of flats) {
      const q = Math.hypot(Math.max(0, Math.abs(x - f.x) - f.rx), Math.max(0, Math.abs(z - f.z) - f.rz));
      if (q < f.b) h = lerp(h, f.y + (f.s < 1 ? 5 * noise(x / 260, z / 260) : 0), (1 - smooth(0, f.b, q)) * f.s);
    }
    // Steinbruch mit Terrassen
    const qd = Math.hypot(x - 70, z - 230) + noise(x / 60, z / 60) * 16;
    if (qd < 260) { const st = (qd - 95) / 26, k = Math.floor(st), tr = 5 + Math.max(0, k + smooth(.7, 1, st - k)) * 7.5; h = Math.min(h + 14 * (1 - smooth(200, 260, qd)), Math.max(5, tr)); }
    // See
    const ld = Math.hypot(x + 950, (z + 230) * 1.15) + noise(x / 140, z / 140) * 50;
    h = lerp(h, -11, 1 - smooth(190, 320, ld));
    // Fjord
    const fx = Math.abs(x - 90 - 60 * noise(z / 380, 2)), fw = 62 + smooth(1000, 3000, z) * 90;
    if (z > 600) h = lerp(h, -16, (1 - smooth(fw, fw + 95, fx)) * smooth(640, 860, z));
    return lerp(-28, h, isl);
  }

  // ---------- Straßen: [x, z, y?] ----------
  const ROADS = [
    { id: 'kueste', name: 'Küstenstraße', hw: 4, closed: 1, grade: .085, minY: 5, pts: [[2330, -200], [2380, 350], [2260, 850], [2230, 1350], [1900, 1880], [1300, 2150], [650, 2180], [90, 2110, 16], [-420, 2190], [-1000, 2120], [-1560, 1800], [-1960, 1380], [-2170, 850], [-2330, 300], [-2280, -300], [-2380, -900], [-2050, -1500], [-1500, -2020], [-820, -2260], [-150, -2260], [450, -2290], [1050, -2310], [1680, -1980], [2130, -1450], [2220, -800]] },
    { id: 'b1', name: 'Schnellstraße B1', hw: 9.5, grade: .06, minY: 8, pts: [[-2320, 290], [-2000, 330], [-1300, 400], [-650, 560], [-150, 880, 20], [90, 960, 24], [340, 990, 20], [900, 960], [1500, 880], [1950, 640], [2360, 480]] },
    { id: 'rollbahn', name: 'Rollbahn', hw: 20, grade: .02, style: 'runway', pts: [[560, 1470], [900, 1470], [1500, 1470], [1940, 1470]] },
    { id: 'vorfeld', name: 'Testgelände', hw: 38, grade: .02, style: 'apron', pts: [[900, 1600], [1200, 1600], [1560, 1600]] },
    { id: 'haupt', name: 'Hauptstraße', hw: 5, town: 1, grade: .07, pts: [[-1300, 400], [-1300, 700], [-1300, 950], [-1300, 1250], [-1330, 1500], [-1440, 1870]] },
    { id: 's1', name: 'Marktstraße', hw: 4, town: 1, grade: .07, pts: [[-2125, 980], [-1800, 950], [-1300, 950], [-1000, 950], [-760, 950]] },
    { id: 's2', name: 'Nordring', hw: 4, town: 1, grade: .07, pts: [[-1700, 950], [-1700, 740], [-1640, 680], [-1300, 680], [-960, 680], [-900, 740], [-900, 950]] },
    { id: 's3', name: 'Südring', hw: 4, town: 1, grade: .07, pts: [[-1700, 950], [-1700, 1160], [-1640, 1220], [-1300, 1220], [-960, 1220], [-900, 1160], [-900, 950]] },
    { id: 's4', name: 'Lindenweg', hw: 3.5, town: 1, grade: .07, pts: [[-1500, 680], [-1500, 950], [-1500, 1220]] },
    { id: 's5', name: 'Birkenweg', hw: 3.5, town: 1, grade: .07, pts: [[-1100, 680], [-1100, 950], [-1100, 1220]] },
    { id: 'pass', name: 'Passstraße', hw: 3.8, grade: .12, pts: [[690, 975], [650, 740, 26], [610, 480, 40], [510, 250, 57], [560, 95, 68], [780, 40, 84], [1060, 15, 103], [1185, -45, 113], [1170, -125, 119], [1040, -150, 128], [800, -165, 144], [560, -200, 160], [445, -270, 169], [465, -350, 175], [590, -375, 184], [820, -385, 200], [1050, -405, 215], [1170, -475, 225], [1150, -555, 231], [1020, -575, 240], [800, -595, 254], [630, -640, 266], [545, -715, 274], [600, -790, 281], [760, -810, 292], [960, -850, 306], [1070, -960, 318], [1040, -1090, 329], [955, -1190, 335], [830, -1290, 331], [640, -1350, 316], [530, -1440, 301], [600, -1530, 289], [800, -1545, 272], [1010, -1590, 253], [1110, -1680, 239], [1040, -1770, 226], [840, -1790, 209], [610, -1810, 188], [470, -1890, 170], [490, -1990, 156], [650, -2030, 138], [800, -2080, 118], [820, -2160, 100], [700, -2200, 84], [540, -2170, 66], [380, -2190, 52], [240, -2280]] },
    { id: 'ring', name: 'Rennstrecke', hw: 6.5, closed: 1, grade: .06, style: 'track', pts: [[-2010, -300], [-2040, -620], [-1980, -960], [-1760, -1150], [-1500, -1110], [-1450, -930], [-1620, -830], [-1790, -740], [-1770, -590], [-1600, -560], [-1440, -610], [-1300, -520], [-1330, -330], [-1480, -240], [-1640, -290], [-1800, -160], [-1940, -160]] },
    { id: 'boxen', name: 'Zufahrt Rennstrecke', hw: 4, grade: .08, pts: [[-2285, -330], [-2150, -390], [-2020, -430]] },
    { id: 'flug', name: 'Flughafenstraße', hw: 4, grade: .08, pts: [[1000, 950], [960, 1200], [980, 1380], [980, 1480], [980, 1600], [960, 1800], [1000, 2170]] },
    { id: 'wald', name: 'Waldweg', hw: 2.8, dirt: 1, grade: .15, pts: [[-820, 520], [-640, 330], [-540, 60], [-520, -260], [-640, -560], [-820, -760], [-760, -1050], [-560, -1300], [-640, -1600], [-820, -1850], [-760, -2262]] },
    { id: 'bruch', name: 'Steinbruchweg', hw: 3, dirt: 1, grade: .15, pts: [[610, 480], [420, 420], [240, 330], [90, 230, 5.5], [-60, 130, 14], [-250, 120], [-400, -20], [-535, -100]] },
    { id: 'grat', name: 'Gratweg', hw: 2.8, dirt: 1, grade: .19, pts: [[1070, -960], [1230, -900], [1420, -960], [1620, -900], [1760, -720], [1900, -560], [1860, -380], [2010, -250], [2180, -300], [2320, -230]] },
    { id: 'alm', name: 'Almweg', hw: 2.8, dirt: 1, grade: .17, pts: [[-560, -1300], [-300, -1240], [-80, -1080], [160, -1040], [300, -860], [430, -760], [550, -715]] },
  ];

  const H = new Float32Array(W * W), MAT = new Uint8Array(W * W), EDGE = new Float32Array(W * W).fill(999);
  const idx = (i, j) => j * W + i;

  const HC = 25, HN = Math.ceil(SIZE / HC), roadHash = new Map();
  const hk = (x, z) => Math.floor((z + HALF) / HC) * HN + Math.floor((x + HALF) / HC);

  function catmull(p, closed) {
    const n = p.length, out = [], P = i => closed ? p[(i + n) % n] : p[clamp(i, 0, n - 1)];
    const hasY = p.some(q => q[2] !== undefined);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), st = Math.max(8, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.5));
      // zentripetale Tangenten verhindern Schleifen in engen Kehren
      const t1 = Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1, t2 = Math.sqrt(Math.hypot(c[0] - b[0], c[1] - b[1])) || 1, t3 = Math.sqrt(Math.hypot(d[0] - c[0], d[1] - c[1])) || 1;
      const m = k => [((b[k] - a[k]) / t1 - (c[k] - a[k]) / (t1 + t2) + (c[k] - b[k]) / t2) * t2, ((c[k] - b[k]) / t2 - (d[k] - b[k]) / (t2 + t3) + (d[k] - c[k]) / t3) * t2];
      const mx = m(0), mz = m(1);
      for (let s = 0; s < st; s++) {
        const t = s / st, t_2 = t * t, t_3 = t_2 * t, h1 = 2 * t_3 - 3 * t_2 + 1, h2 = t_3 - 2 * t_2 + t, h3 = -2 * t_3 + 3 * t_2, h4 = t_3 - t_2;
        out.push([h1 * b[0] + h2 * mx[0] + h3 * c[0] + h4 * mx[1], h1 * b[1] + h2 * mz[0] + h3 * c[1] + h4 * mz[1],
          hasY && b[2] !== undefined && c[2] !== undefined ? lerp(b[2], c[2], t) : (t === 0 ? b[2] : undefined)]);
      }
    }
    if (!closed) out.push(p[n - 1].slice()); else out.push(out[0].slice());
    return out;
  }
  function resample(pts, ds) {
    const out = [pts[0]]; let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const n = Math.round(L / ds), step = L / n; let acc = 0, next = step;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (out.length < n && acc + l >= next) { const t = (next - acc) / l; out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), a[2] !== undefined && b[2] !== undefined ? lerp(a[2], b[2], t) : (a[2] ?? b[2])]); next += step; }
      acc += l;
    }
    out.push(pts[pts.length - 1]); return { pts: out, step, L };
  }

  // Nächster Straßenpunkt; q wird wiederverwendet
  const q = { d: 0, y: 0, road: null, i: 0, t: 0, side: 0 };
  function nearestRoad(x, z, maxOrder = 1e9) {
    q.road = null; q.d = 1e9; const c = roadHash.get(hk(x, z)); if (!c) return q;
    let best = 1e9;
    for (let k = 0; k < c.length; k += 2) {
      const r = roads[c[k]]; if (r.order >= maxOrder) continue; const i = c[k + 1];
      const ax = r.x[i], az = r.z[i], bx = r.x[i + 1] - ax, bz = r.z[i + 1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
      const px = x - ax - bx * t, pz = z - az - bz * t, d = Math.sqrt(px * px + pz * pz), e = d - r.hw;
      if (e < best) { best = e; q.d = d; q.road = r; q.i = i; q.t = t; q.y = r.y[i] + (r.y[i + 1] - r.y[i]) * t; q.side = bx * pz - bz * px; }
    }
    return q;
  }
  const roads = [];
  function hashRoad(r) {
    const R = r.hw + 14; r.n = r.x.length - 1;
    for (let i = 0; i < r.n; i++) {
      const x0 = Math.min(r.x[i], r.x[i + 1]) - R, x1 = Math.max(r.x[i], r.x[i + 1]) + R, z0 = Math.min(r.z[i], r.z[i + 1]) - R, z1 = Math.max(r.z[i], r.z[i + 1]) + R;
      for (let gz = Math.floor((z0 + HALF) / HC); gz <= Math.floor((z1 + HALF) / HC); gz++) for (let gx = Math.floor((x0 + HALF) / HC); gx <= Math.floor((x1 + HALF) / HC); gx++) {
        const k = gz * HN + gx; let a = roadHash.get(k); if (!a) roadHash.set(k, a = []); a.push(r.order, i);
      }
    }
  }
  function buildRoads() {
    ROADS.forEach((def, order) => {
      if (!def.closed && !def.style) for (const e of [0, def.pts.length - 1]) { // Enden exakt auf die Zielstraße ziehen
        const p = def.pts[e]; let bd = 75, b = null; for (const o of roads) for (let i = 0; i < o.n; i++) { const d = Math.hypot(o.x[i] - p[0], o.z[i] - p[1]); if (d < bd) { bd = d; b = [o.x[i], o.z[i], p[2]]; } }
        if (b) def.pts[e] = b;
      }
      const rs = resample(catmull(def.pts, def.closed), 4), n = rs.pts.length, r = { ...def, order, step: rs.step, len: rs.L };
      r.surf = def.dirt ? T.GRAVEL : def.style === 'apron' ? T.CONCRETE : T.ASPHALT;
      r.x = Float32Array.from(rs.pts, p => p[0]); r.z = Float32Array.from(rs.pts, p => p[1]);
      const nat = Float32Array.from(rs.pts, p => base(p[0], p[1])), exp = rs.pts.map(p => p[2]);
      let y = Float32Array.from(nat, (v, i) => Math.max(exp[i] ?? v, def.minY ?? 2.5));
      const at = (a, i) => def.closed ? a[((i % (n - 1)) + n - 1) % (n - 1)] : a[clamp(i, 0, n - 1)];
      const blur = (a, k) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = -k; j <= k; j++) s += at(a, i + j); o[i] = s / (2 * k + 1); } return o; };
      const k = def.pts.every((p, i) => p[2] !== undefined || i === 0 || i === def.pts.length - 1) ? 7 : def.dirt ? 9 : 16;
      for (let s = 0; s < 3; s++) y = blur(y, k);
      const g = def.grade * rs.step, f = y.slice(), b = y.slice();
      for (let pass = 0; pass < 2; pass++) { for (let i = 1; i < n; i++) f[i] = clamp(f[i], f[i - 1] - g, f[i - 1] + g); if (def.closed) f[0] = f[n - 1]; }
      for (let pass = 0; pass < 2; pass++) { for (let i = n - 2; i >= 0; i--) b[i] = clamp(b[i], b[i + 1] - g, b[i + 1] + g); if (def.closed) b[n - 1] = b[0]; }
      for (let i = 0; i < n; i++) y[i] = (f[i] + b[i]) / 2;
      y = blur(blur(y, 5), 5);
      // Kreuzungen: Höhe an ältere Straßen anheften
      const pin = new Map(); r.mark = new Float32Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        const o = nearestRoad(r.x[i], r.z[i], order);
        if (o.road && o.d < o.road.hw + 5) pin.set(i, o.y);
        else if (def.pts.length < 25 && exp[i] !== undefined && def.pts.some(p => p[2] !== undefined && Math.hypot(p[0] - r.x[i], p[1] - r.z[i]) < rs.step * .6)) pin.set(i, exp[i]);
      }
      const ks = [...pin.keys()].sort((a, b) => a - b), del = new Float32Array(n);
      if (ks.length) {
        const D = i => pin.get(i) - y[i], F = Math.max(55, Math.max(...ks.map(k => Math.abs(D(k)))) * 1.6 / def.grade);
        for (let i = 0; i < n; i++) {
          let a = -1, c = -1; for (const kk of ks) { if (kk <= i) a = kk; if (kk >= i) { c = kk; break; } }
          if (def.closed) { if (a < 0) a = ks[ks.length - 1] - (n - 1); if (c < 0) c = ks[0] + n - 1; }
          const has = v => v !== -1 || def.closed, da = has(a) ? D(((a % (n - 1)) + n - 1) % (n - 1) || (a === n - 1 ? n - 1 : 0)) : 0, dc = has(c) ? D(c >= n ? c - (n - 1) : c) : 0;
          if (a === i || c === i) { del[i] = D(i); continue; }
          const wa = has(a) ? 1 - smooth(0, Math.min(F, has(c) ? c - a : F), i - a) : 0, wc = has(c) ? 1 - smooth(0, Math.min(F, has(a) ? c - a : F), c - i) : 0;
          del[i] = da * wa + dc * wc;
        }
        for (let i = 0; i < n; i++) y[i] += del[i];
      }
      if (def.closed) y[n - 1] = y[0];
      r.y = y; r.nat = nat; r.bridge = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (nat[i] < y[i] - 5 && (nat[i] < 1.2 || y[i] - nat[i] > (def.id === 'pass' ? 48 : 30)) && !def.dirt) r.bridge[i] = 1;
      r.tx = new Float32Array(n); r.tz = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = def.closed ? (i === 0 ? n - 2 : i - 1) : Math.max(0, i - 1), c = def.closed ? (i === n - 1 ? 1 : i + 1) : Math.min(n - 1, i + 1);
        const dx = r.x[c] - r.x[a], dz = r.z[c] - r.z[a], l = Math.hypot(dx, dz) || 1; r.tx[i] = dx / l; r.tz[i] = dz / l;
      }
      roads.push(r); hashRoad(r);
    });
    // Markierungen an Einmündungen unterbrechen
    for (const r of roads) for (let i = 0; i < r.x.length; i++) {
      const c = roadHash.get(hk(r.x[i], r.z[i])); if (!c) continue;
      for (let k = 0; k < c.length; k += 2) { if (c[k] === r.order) continue; const o = roads[c[k]], s = c[k + 1]; if (Math.hypot(o.x[s] - r.x[i], o.z[s] - r.z[i]) < o.hw + r.hw + 1) { r.mark[i] = 0; break; } }
    }
  }

  function carve() {
    const sw = new Float32Array(W * W), sy = new Float32Array(W * W);
    for (const r of roads) for (let i = 0; i < r.x.length; i++) {
      if (r.bridge[i]) continue;
      const R = r.hw + 78, i0 = Math.max(0, Math.ceil((r.x[i] - R + HALF) / CELL)), i1 = Math.min(N, Math.floor((r.x[i] + R + HALF) / CELL)), j0 = Math.max(0, Math.ceil((r.z[i] - R + HALF) / CELL)), j1 = Math.min(N, Math.floor((r.z[i] + R + HALF) / CELL));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const dx = k * CELL - HALF - r.x[i], dz = j * CELL - HALF - r.z[i], d2 = dx * dx + dz * dz, id = j * W + k, e = Math.sqrt(d2) - r.hw;
        if (e < EDGE[id]) EDGE[id] = e;
        const ee = Math.max(e, 0) + 1.5, w = 1 / (ee * ee * ee * ee) / (1 + (e < 0 ? d2 / 60 : r.hw * r.hw / 60)); sw[id] += w; sy[id] += w * r.y[i];
      }
    }
    for (let id = 0; id < W * W; id++) if (sw[id] > 0) {
      const y = sy[id] / sw[id], e = EDGE[id], diff = Math.abs(H[id] - y), B = clamp(9 + diff * 1.7, 12, 68);
      const t = smooth(6, 6 + B, e);
      if (t < 1) H[id] = lerp(y - .28, H[id], t);
    }
    // Unter Brücken muss das Gelände überall unter der Fahrbahn bleiben
    for (const r of roads) for (let i = 0; i < r.x.length; i++) if (r.bridge[i]) {
      const R = r.hw + 9;
      for (let j = Math.ceil((r.z[i] - R + HALF) / CELL); j <= (r.z[i] + R + HALF) / CELL; j++) for (let k = Math.ceil((r.x[i] - R + HALF) / CELL); k <= (r.x[i] + R + HALF) / CELL; k++) {
        const d = Math.hypot(k * CELL - HALF - r.x[i], j * CELL - HALF - r.z[i]); if (d < R) { const id = j * W + k; H[id] = Math.min(H[id], r.y[i] - .4); EDGE[id] = Math.min(EDGE[id], d - r.hw); }
      }
    }
  }

  // ---------- Bodenabfrage ----------
  function terrainH(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - .001), fz = clamp((z + HALF) / CELL, 0, N - .001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * W + i;
    const a = H[k], b = H[k + 1], c = H[k + W], d = H[k + W + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  const matAt = (x, z) => MAT[clamp(Math.round((z + HALF) / CELL), 0, N) * W + clamp(Math.round((x + HALF) / CELL), 0, N)];
  const edgeAt = (x, z) => EDGE[clamp(Math.round((z + HALF) / CELL), 0, N) * W + clamp(Math.round((x + HALF) / CELL), 0, N)];

  const ramps = []; // {x,z,rot,len,wid,h,kind,y}
  function rampH(r, x, z) {
    const c = Math.cos(r.rot), s = Math.sin(r.rot), dx = x - r.x, dz = z - r.z, u = dx * s + dz * c, v = dx * c - dz * s;
    if (Math.abs(v) > r.wid / 2 || u < 0 || u > r.len) return -1e9;
    const t = u / r.len;
    if (r.kind === 'table') { const e = r.len * .3; return r.y + r.h * (u < e ? u / e : u > r.len - e ? (r.len - u) / e : 1); }
    if (r.kind === 'curve') return r.y + r.h * t * t;
    if (r.kind === 'waves') return r.y + r.h * (.5 - .5 * Math.cos(t * Math.PI * 2 * r.n));
    if (r.kind === 'offset') return r.y + r.h * (.5 - .5 * Math.cos(t * Math.PI * 2 * r.n + (v > 0 ? Math.PI : 0))) * smooth(0, .06, t) * smooth(1, .94, t);
    if (r.kind === 'stairs') { const k = Math.floor(t * 2 * r.n); return r.y + r.h * (k < r.n ? k + 1 : 2 * r.n - k) / r.n; }
    if (r.kind === 'bank') return r.y + r.h * (v / r.wid + .5) * smooth(0, .15, t) * smooth(1, .85, t);
    return r.y + r.h * t;
  }
  // Fahrbahn an der Stelle; Nebenstraßen gleiten an Einmündungen auf die Ebene der Hauptstraße
  const sr = { d: 0, y: 0, road: null };
  function surfRoad(x, z) {
    nearestRoad(x, z); sr.d = q.d; sr.y = q.y; sr.road = q.road; if (!q.road || q.road.order === 0) return sr;
    nearestRoad(x, z, sr.road.order); if (!q.road) return sr; const e = q.d - q.road.hw;
    if (e < 0) { sr.d = q.d; sr.y = q.y; sr.road = q.road; } else if (e < 10) sr.y = lerp(q.y, sr.y, smooth(0, 10, e));
    return sr;
  }
  const g = { h: 0, t: 0, road: null };
  function ground(x, z, yRef = 1e9) {
    let h = terrainH(x, z), t = matAt(x, z); g.road = null;
    const o = surfRoad(x, z);
    if (o.road) {
      const e = o.d - o.road.hw;
      if (e < 2.4) {
        const y = o.y - (e < 0 ? 0 : e < .8 ? e * .06 : .05 + (e - .8) * (o.road.town ? .04 : .35));
        if (y > h && yRef > y - 1.4) { h = y; t = e < 0 ? o.road.surf : e < 1 ? T.GRAVEL : T.GRASS; g.road = e < 0 ? o.road : null; }
      }
    }
    for (let i = 0; i < ramps.length; i++) { const r = ramps[i]; if (Math.abs(x - r.x) > r.R || Math.abs(z - r.z) > r.R) continue; const y = rampH(r, x, z); if (y > h && yRef > y - .7) { h = y; t = r.dirt ? T.DIRT : T.WOOD; } }
    g.h = h; g.t = t; return g;
  }

  // ---------- Kollisionskörper ----------
  const CC = 20, colHash = new Map();
  const ck = (x, z) => Math.floor((z + 4000) / CC) * 500 + Math.floor((x + 4000) / CC);
  function addCol(c) {
    const R = c.r ?? Math.hypot(c.hx, c.hz);
    // schmale lange Körper (Leitplanken) sind kurz genug für das Rundum-Raster
    for (let gz = Math.floor((c.z - R + 4000) / CC); gz <= Math.floor((c.z + R + 4000) / CC); gz++) for (let gx = Math.floor((c.x - R + 4000) / CC); gx <= Math.floor((c.x + R + 4000) / CC); gx++) {
      const k = gz * 500 + gx; let a = colHash.get(k); if (!a) colHash.set(k, a = []); a.push(c);
    }
    return c;
  }
  const near = [];
  function collidersNear(x, z, R) {
    near.length = 0; const seen = new Set();
    for (let gz = Math.floor((z - R + 4000) / CC); gz <= Math.floor((z + R + 4000) / CC); gz++) for (let gx = Math.floor((x - R + 4000) / CC); gx <= Math.floor((x + R + 4000) / CC); gx++) {
      const a = colHash.get(gz * 500 + gx); if (a) for (const c of a) if (!seen.has(c)) { seen.add(c); near.push(c); }
    }
    return near;
  }

  // ---------- Platzierung ----------
  const buildings = [], trees = [], rocks = [], rails = [], lamps = [], signs = [], turbines = [], props = [], poles = [], cams = [];
  const placed = [];
  function freeSpot(x, z, R, edge) { if (edgeAt(x, z) < edge) return false; for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < p.R + R) return false; return true; }
  function addBuilding(b) {
    b.y = Math.min(terrainH(x0(b, -1, -1), z0(b, -1, -1)), terrainH(x0(b, 1, -1), z0(b, 1, -1)), terrainH(x0(b, 1, 1), z0(b, 1, 1)), terrainH(x0(b, -1, 1), z0(b, -1, 1))) - .1;
    buildings.push(b); placed.push({ x: b.x, z: b.z, R: Math.hypot(b.w, b.d) / 2 });
    if (!b.open) addCol({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, rot: b.rot, y0: b.y - 3, y1: b.y + b.h, kind: 'haus' });
  }
  const x0 = (b, u, v) => b.x + Math.cos(b.rot) * b.w / 2 * u + Math.sin(b.rot) * b.d / 2 * v, z0 = (b, u, v) => b.z - Math.sin(b.rot) * b.w / 2 * u + Math.cos(b.rot) * b.d / 2 * v;

  function populate() {
    const R = rng(77);
    const road = id => roads.find(r => r.id === id);
    // Testgelände
    const addRamp = o => { o.R = Math.hypot(o.len, o.wid) + 1; o.y = o.y ?? Math.max(ground(o.x, o.z).h, ground(o.x + Math.sin(o.rot) * o.len * .5, o.z + Math.cos(o.rot) * o.len * .5).h) - .02; ramps.push(o);
      const c = Math.cos(o.rot), s = Math.sin(o.rot); if (!o.kind || o.kind === 'curve') { // Rückwand
        addCol({ x: o.x + s * (o.len + .25), z: o.z + c * (o.len + .25), hx: o.wid / 2, hz: .25, rot: o.rot, y0: o.y - 1, y1: o.y + o.h - .35, kind: 'rampe' });
        const seg = 4; for (let k = 1; k < seg; k++) for (const sd of [-1, 1]) { const u = (k + .5) / seg * o.len, hh = o.h * (o.kind ? (k / seg) ** 2 : k / seg); if (hh < .5) continue; addCol({ x: o.x + s * u + c * sd * (o.wid / 2 - .2), z: o.z + c * u - s * sd * (o.wid / 2 - .2), hx: .2, hz: o.len / seg / 2, rot: o.rot, y0: o.y - 1, y1: o.y + hh - .35, kind: 'rampe' }); }
      } };
    const E = Math.PI / 2;
    addRamp({ x: 1130, z: 1580, rot: E, len: 12, wid: 6, h: 1.6 });
    addRamp({ x: 1180, z: 1580, rot: -E, len: 14, wid: 6, h: 1.2 });
    addRamp({ x: 1240, z: 1575, rot: E, len: 18, wid: 8, h: 4.2, kind: 'curve' });
    addRamp({ x: 1330, z: 1575, rot: E, len: 40, wid: 8, h: 3, kind: 'table' });
    addRamp({ x: 1120, z: 1600, rot: E, len: 70, wid: 6, h: .28, kind: 'waves', n: 12 });
    addRamp({ x: 1220, z: 1600, rot: E, len: 60, wid: 6, h: .42, kind: 'offset', n: 6 });
    addRamp({ x: 1310, z: 1600, rot: E, len: 16, wid: 6, h: 1.1, kind: 'stairs', n: 7 });
    addRamp({ x: 1350, z: 1602, rot: E, len: 60, wid: 9, h: 3.4, kind: 'bank' });
    addRamp({ x: 1640, z: 1470, rot: E, len: 26, wid: 10, h: 5.5, kind: 'curve' });
    addRamp({ x: -545, z: 1590, rot: .4, len: 12, wid: 7, h: 2.6, dirt: 1 });
    addRamp({ x: 60, z: 262, rot: 2.6, len: 11, wid: 7, h: 2.4, dirt: 1 });
    addRamp({ x: 850, z: -1218, rot: -2.05, len: 9, wid: 6, h: 1.5 });
    for (let i = 0; i < 14; i++) props.push({ k: 'cone', x: 1130 + i * 18, z: 1624 + (i % 2 ? .6 : -.6) });
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6 - i; j++) props.push({ k: 'box', x: 1470, z: 1590 + (j - (5 - i) / 2) * 1.25, dy: i * 1.2 });
    for (let i = 0; i < 16; i++) props.push({ k: 'barrel', x: 1440 + (i % 4) * .9, z: 1620 + (i >> 2) * .9 });
    for (let i = 0; i < 12; i++) props.push({ k: 'barrel', x: 40 + R() * 60, z: 200 + R() * 60 });

    // Stadt: Häuser entlang der Straßen
    const cols = ['#e9dfc9', '#d9c3a0', '#c98f6a', '#e8e6df', '#b9c2c0', '#d8b27c', '#c4a79a', '#a9b58f', '#e3cfae'];
    const roofs = ['#8c3b2a', '#7a3427', '#59463c', '#4a4c52', '#9b4a33'];
    const line = (id, o) => {
      const r = road(id); for (const side of [-1, 1]) {
        let s = o.from ?? 14; const end = Math.min(r.len - 14, o.to ?? 1e9);
        while (s < end) {
          const tall = Math.hypot(r.x[Math.floor(s / r.step)] + 1300, r.z[Math.floor(s / r.step)] - 950) < 230 && !o.village, w = tall ? 14 + R() * 10 : 9 + R() * 5, d = tall ? 12 + R() * 4 : 8.5 + R() * 3, i = Math.min(r.n, Math.round((s + w / 2) / r.step));
          const off = r.hw + (tall ? 5.2 : 7 + R() * 5) + d / 2, x = r.x[i] - r.tz[i] * off * side, z = r.z[i] + r.tx[i] * off * side;
          if (!r.bridge[i] && freeSpot(x, z, Math.hypot(w, d) / 2 - 1, d / 2 + 2.2) && Math.abs(terrainH(x, z) - r.y[i]) < 2.5) {
            const fl = tall ? 3 + (R() * 3 | 0) : 1 + (R() * 2 | 0);
            addBuilding({ k: 'haus', x, z, w, d, h: fl * 3.1 + .6, rot: Math.atan2(r.tz[i] * side, -r.tx[i] * side), fl, col: cols[R() * cols.length | 0], roof: roofs[R() * roofs.length | 0], flat: tall && R() < .35, seed: R() });
          }
          s += w + (tall ? 2 + R() * 3 : 7 + R() * 14) * (o.gap ?? 1);
        }
      }
    };
    // Sonderbauten zuerst, damit sie Platz bekommen
    addBuilding({ k: 'kirche', x: -1262, z: 1000, w: 13, d: 26, h: 12, rot: 0, col: '#ece7da', roof: '#5a3a30' });
    addBuilding({ k: 'tanke', x: -1335, z: 505, w: 16, d: 10, h: 5, rot: E, open: 1 });
    addBuilding({ k: 'tanke', x: 1130, z: 1000 + 20, w: 16, d: 10, h: 5, rot: 0, open: 1 });
    addBuilding({ k: 'halle', x: 1040, z: 1700, w: 44, d: 34, h: 13, rot: Math.PI, col: '#9fb0b8', roof: '#c9d2d4' });
    addBuilding({ k: 'halle', x: 1100, z: 1700, w: 44, d: 34, h: 13, rot: Math.PI, col: '#b8a58a', roof: '#c9d2d4' });
    addBuilding({ k: 'halle', x: 1160, z: 1700, w: 44, d: 34, h: 13, rot: Math.PI, col: '#9fb0b8', roof: '#c9d2d4' });
    addBuilding({ k: 'tower', x: 1235, z: 1690, w: 9, d: 9, h: 26, rot: 0, col: '#e6e6e0' });
    addBuilding({ k: 'tribuene', x: -2062, z: -505, w: 60, d: 12, h: 8, rot: -Math.PI / 2 + .03, col: '#8d959b' });
    addBuilding({ k: 'halle', x: -2085, z: -560 - 60, w: 30, d: 16, h: 7, rot: -Math.PI / 2, col: '#d9534a', roof: '#ddd' });
    for (const [x, z, r] of [[-430, 480, .3], [330, 1230, 1.1], [-560, 1180, 2], [1780, 1080, .4], [-1050, -1500, .8], [-1900, 420, 0], [760, 560, .2]]) if (terrainH(x, z) > 3) addBuilding({ k: 'scheune', x, z, w: 13, d: 22, h: 6.5, rot: r, col: '#8b2f26', roof: '#5b5f63' });
    { let a = -2.3; let bx = -2400, bz = 1500; for (let t = 1500; t < 3000; t += 4) { const x = -Math.cos(.62) * t, z = Math.sin(.62) * t; if (terrainH(x, z) > 3) { bx = x; bz = z; } } addBuilding({ k: 'leuchtturm', x: bx, z: bz, w: 7, d: 7, h: 27, rot: a }); }
    addBuilding({ k: 'funkturm', x: 1010, z: -1235, w: 6, d: 6, h: 58, rot: 0 });
    addBuilding({ k: 'haus', x: 905, z: -1135, w: 16, d: 10, h: 6.8, rot: .7, fl: 2, col: '#8a6a4a', roof: '#4a3a30', seed: .4 });
    line('haupt', {}); line('s1', {}); line('s2', { from: 30 }); line('s3', { from: 30 }); line('s4', {}); line('s5', {});
    { const r = road('kueste'); let i = 0; while (i < r.n && Math.hypot(r.x[i] - 20, r.z[i] + 2270) > 60) i++; line('kueste', { village: 1, from: i * r.step, to: i * r.step + 420, gap: .7 }); }

    // Leitplanken an Abhängen und Brücken
    for (const r of roads) {
      if (r.style === 'runway' || r.style === 'apron' || r.dirt) continue;
      for (const side of [-1, 1]) {
        const on = new Uint8Array(r.n);
        for (let i = 0; i < r.n; i++) {
          const m = Math.min(r.n, i + 1), nx = -(r.tz[i] + r.tz[m]) / 2 * side, nz = (r.tx[i] + r.tx[m]) / 2 * side, cx = (r.x[i] + r.x[m]) / 2, cz = (r.z[i] + r.z[m]) / 2, cy = (r.y[i] + r.y[m]) / 2, o = r.hw + 16;
          const drop = cy - terrainH(cx + nx * o, cz + nz * o), br = r.bridge[i] || r.bridge[m];
          if (br || drop > (r.id === 'pass' ? 4.2 : 5.5)) on[i] = br ? 2 : 1;
        }
        for (let i = 1; i < r.n - 1; i++) if (!on[i] && on[i - 1] && on[i + 1]) on[i] = 1;
        for (let i = 0; i < r.n; i++) if (on[i]) {
          const o = r.hw + (on[i] === 2 ? .35 : .95), P = k => [r.x[k] - r.tz[k] * o * side, r.z[k] + r.tx[k] * o * side], a = P(i), b = P(i + 1), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
          // nicht über einmündende Straßen bauen
          const c = roadHash.get(hk(mx, mz)); let bad = false; if (c) for (let k = 0; k < c.length; k += 2) { const ot = roads[c[k]], s = c[k + 1]; if (ot === r) { if (Math.abs(s - i) > 12 && Math.abs(s - i) < r.n - 12 && Math.hypot(ot.x[s] - mx, ot.z[s] - mz) < ot.hw + .5) bad = true; } else if (Math.hypot(ot.x[s] - mx, ot.z[s] - mz) < ot.hw + 5) bad = true; } if (bad) continue;
          rails.push({ ax: a[0], ay: r.y[i], az: a[1], bx: b[0], by: r.y[i + 1], bz: b[1], br: on[i] === 2 });
          addCol({ x: mx, z: mz, hx: .22, hz: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + .1, rot: Math.atan2(b[0] - a[0], b[1] - a[1]), y0: Math.min(r.y[i], r.y[i + 1]) - .6, y1: Math.max(r.y[i], r.y[i + 1]) + .95, kind: 'planke' });
        }
      }
    }
    // Laternen
    for (const r of roads) if (r.town || r.id === 'b1') for (let i = 6, s = 1; i < r.n - 3; i += r.town ? 9 : 15, s = -s) {
      if (!r.mark[i]) continue; const o = r.hw + 1.7, x = r.x[i] - r.tz[i] * o * s, z = r.z[i] + r.tx[i] * o * s; if (edgeAt(x, z) < -1 || r.bridge[i]) continue;
      lamps.push({ x, z, y: ground(x, z).h, rot: Math.atan2(r.tz[i] * s, -r.tx[i] * s) }); addCol({ x, z, r: .14, y0: r.y[i] - 1, y1: r.y[i] + 7, kind: 'mast' });
    }
    // Leitpfosten auf Landstraßen
    for (const r of roads) if (['kueste', 'pass', 'flug'].includes(r.id)) for (let i = 5; i < r.n; i += 10) for (const s of [-1, 1]) { const o = r.hw + .7, x = r.x[i] - r.tz[i] * o * s, z = r.z[i] + r.tx[i] * o * s; if (r.mark[i] && !r.bridge[i]) poles.push({ x, z, y: ground(x, z).h, rot: Math.atan2(r.tx[i], r.tz[i]) }); }
    // Windräder
    for (const [x, z] of [[1500, -760], [1690, -560], [1770, -210], [1960, -30], [2050, -640]]) { const y = terrainH(x, z); if (edgeAt(x, z) < 12) continue; turbines.push({ x, z, y }); placed.push({ x, z, R: 8 }); addCol({ x, z, r: 2, y0: y - 3, y1: y + 60, kind: 'mast' }); }
    // Blitzer
    for (const [id, f] of [['b1', .28], ['b1', .74], ['kueste', .12], ['kueste', .62], ['haupt', .4], ['pass', .06]]) { const r = road(id), i = Math.round(f * r.n), o = r.hw + 2.4, x = r.x[i] - r.tz[i] * o, z = r.z[i] + r.tx[i] * o; cams.push({ x, z, y: ground(x, z).h, rx: r.x[i], rz: r.z[i], hw: r.hw, tx: r.tx[i], tz: r.tz[i], limit: r.town ? 50 : id === 'b1' ? 130 : id === 'pass' ? 70 : 100, id: id + f, name: r.name, rot: Math.atan2(r.tx[i], r.tz[i]) }); addCol({ x, z, r: .3, y0: r.y[i] - 1, y1: r.y[i] + 2, kind: 'mast' }); }

    // Bäume
    for (let gz = -3100; gz < 3100; gz += 13) for (let gx = -3100; gx < 3100; gx += 13) {
      const x = gx + R() * 13, z = gz + R() * 13, rr = R(), sc = R(), rot = R(), kr = R(); const y = terrainH(x, z); if (y < 3) continue;
      const mat = matAt(x, z), e = edgeAt(x, z); if (mat === T.SAND || mat === T.SNOW || mat === T.ROCK && rr > .06) continue; if (e < 5.5) continue;
      const f = fbm(x / 420 + 70, z / 420 + 20, 3); let dens = smooth(-.02, .22, f) * .85 + .018;
      if (y > 60) dens = Math.max(dens, .28) * (1 - smooth(235, 310, y));
      if (Math.abs(x + 1300) < 520 && Math.abs(z - 950) < 400) dens = .11; if (Math.abs(x - 1250) < 760 && Math.abs(z - 1530) < 230) dens = 0; if (Math.hypot(x - 70, z - 230) < 215) dens = 0;
      if (Math.abs(x + 1680) < 420 && Math.abs(z + 680) < 560) dens *= e < 18 ? 0 : .35;
      if (Math.hypot((x + 480) / 1.15, z - 1660) < 380) dens = 0;
      if (rr > dens || !freeSpotFast(x, z)) continue;
      const con = kr < smooth(20, 130, y) * .85 + .22, s = .7 + sc * .75; trees.push({ x, y: y - .15, z, s, rot: rot * 6.28, con, c: sc });
      addCol({ x, z, r: (con ? .26 : .3) * s, y0: y - 1, y1: y + 6, kind: 'baum' });
    }
    // Felsen
    for (let i = 0; i < 2600; i++) { const x = (R() * 2 - 1) * 2900, z = (R() * 2 - 1) * 2900, s = .5 + R() * R() * 3.2, y = terrainH(x, z), m = matAt(x, z), rot = R() * 6.28, sq = R(); if (y < -1 || edgeAt(x, z) < 6 + s || !(m === T.ROCK || y > 60 && sq < .5 || y < 6 && sq < .25 || Math.hypot(x - 70, z - 230) < 210) || !freeSpotFast(x, z)) continue; rocks.push({ x, y: y - s * .2, z, s, rot }); if (s > .9) addCol({ x, z, r: s * .82, y0: y - 1, y1: y + s * .75, kind: 'fels' }); }
  }
  function freeSpotFast(x, z) { for (const p of placed) if (Math.abs(p.x - x) < p.R + 3 && Math.abs(p.z - z) < p.R + 3) return false; return true; }

  function materials() {
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * W + i, x = i * CELL - HALF, z = j * CELL - HALF, h = H[k], a = H[j * W + Math.max(0, i - 1)], b = H[j * W + Math.min(N, i + 1)], c = H[Math.max(0, j - 1) * W + i], d = H[Math.min(N, j + 1) * W + i];
      const sl = Math.hypot(b - a, d - c) / (2 * CELL), n = noise(x / 45, z / 45);
      let m = T.GRASS;
      if (h < 3.4 + n * 1.6 || Math.hypot((x + 480) / 1.15, z - 1660) < 395 + n * 30) m = T.SAND;
      if (sl > .72 + n * .16 && h > 4) m = T.ROCK;
      if (h > 330 + n * 28 && sl < 1.05 && Math.hypot(x - 1560, z + 1480) < 900 && EDGE[k] > 3) m = T.SNOW;
      if (Math.hypot(x - 70, z - 230) < 205 + n * 12 && h < 62) m = sl > .55 ? T.ROCK : T.DIRT;
      MAT[k] = m;
    }
  }

  const spots = [
    { id: 'stadt', name: 'Hafenau', sub: 'Stadtmitte', road: 'haupt', at: [-1300, 860] },
    { id: 'test', name: 'Testgelände', sub: 'Rampen und Hindernisse', x: 1060, z: 1580, rot: Math.PI / 2 },
    { id: 'pass', name: 'Passstraße', sub: 'Serpentinen zum Gipfel', road: 'pass', at: [540, 170] },
    { id: 'gipfel', name: 'Gipfel', sub: 'Parkplatz auf 333 m', road: 'pass', at: [990, -1150] },
    { id: 'ring', name: 'Rennstrecke', sub: 'Rundkurs, 3,6 km', road: 'ring', at: [-2020, -400] },
    { id: 'b1', name: 'Schnellstraße', sub: 'Vollgas über die Fjordbrücke', road: 'b1', at: [-420, 700] },
    { id: 'bruch', name: 'Steinbruch', sub: 'Terrassen und Schotter', x: 110, z: 235, rot: -1.3 },
    { id: 'duenen', name: 'Dünen', sub: 'Tiefer Sand', x: -480, z: 1700, rot: .4 },
    { id: 'kliff', name: 'Nordkliff', sub: 'Dorf an der Küste', road: 'kueste', at: [120, -2275] },
    { id: 'wald', name: 'Waldweg', sub: 'Schotter am Bergsee', road: 'wald', at: [-540, 60] },
  ];
  function nearestOn(id, x, z) { const r = roads.find(r => r.id === id); let b = 0, bd = 1e9; for (let i = 0; i < r.n; i++) { const d = Math.hypot(r.x[i] - x, r.z[i] - z); if (d < bd) { bd = d; b = i; } } return { r, i: b, d: bd }; }
  function laneSpot(r, i) { const o = r.style ? 0 : r.hw * .5; return { x: r.x[i] - r.tz[i] * o, z: r.z[i] + r.tx[i] * o, rot: Math.atan2(r.tx[i], r.tz[i]) }; }

  async function build(progress = () => { }) {
    for (let j = 0; j <= N; j++) { for (let i = 0; i <= N; i++) H[j * W + i] = base(i * CELL - HALF, j * CELL - HALF); if (j % 64 === 0) await progress(.55 * j / N, 'Gelände wird geformt'); }
    await progress(.56, 'Straßen werden gebaut'); buildRoads();
    await progress(.62, 'Straßen werden gebaut'); carve(); materials();
    await progress(.7, 'Häuser und Wälder entstehen'); populate();
    for (const s of spots) if (s.road) { const { r, i } = nearestOn(s.road, ...s.at); Object.assign(s, laneSpot(r, i)); }
    await progress(.78, 'Häuser und Wälder entstehen');
  }
  return { SIZE, HALF, CELL, N, W, T, H, MAT, EDGE, build, ground, terrainH, matAt, edgeAt, nearestRoad, surfRoad, nearestOn, laneSpot, roads, ramps, rampH, buildings, trees, rocks, rails, lamps, turbines, props, poles, cams, spots, addCol, collidersNear, noise, fbm, rng, clamp, lerp, smooth };
})();
if (typeof module !== 'undefined') module.exports = World;
