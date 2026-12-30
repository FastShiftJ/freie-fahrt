// Baut die Fahrzeugmodelle: eine geloftete Karosserie, deren Fenster, Fugen, Leuchten
// und Grill auf ein Texturblatt (Seite, Dach, Front, Heck) gezeichnet werden. Aus einem Höhenblatt entsteht das
// Relief der Fugen und Rahmen; Scheiben, Innenraum, Räder und Anbauteile sind eigene Körper mit gefasten Kanten.
const Cars = (() => {
  const { lerp, clamp, smooth } = World;
  const SHAPE = {
    kolibri: { cab: .77, sh: [[-2.28, .93], [-1.5, .96], [.6, .92], [1.3, .85], [1.78, .68]], top: [[-2.28, 1.02], [-2.2, 1.12], [-1.92, 1.4], [-1.5, 1.46], [-.3, 1.475], [.05, 1.42], [.88, .97], [1.4, .89], [1.78, .72]], win: [-1.98, .78], pil: [-.42, -1.38], doors: [.62, -.42, -1.3], cowl: .86, rf: .08, rb: [-1.6, -2.22], rim: 5, bump: .5 },
    falke: { cab: .72, sh: [[-2.32, .9], [-1.4, .94], [0, .87], [1.3, .83], [2.07, .6]], top: [[-2.32, .96], [-1.95, .985], [-1.05, 1.27], [-.45, 1.335], [0, 1.285], [.78, .93], [1.4, .87], [2.07, .645]], win: [-1.62, .66], pil: [-.72], doors: [.62, -.75], cowl: .78, rf: .02, rb: [-1.0, -1.85], rim: 10, lip: 1 },
    orkan: { cab: .66, sh: [[-2, .88], [-1.1, .9], [0, .76], [1.5, .76], [2.0, .64], [2.42, .45]], top: [[-2, .92], [-1.5, .95], [-.6, 1.12], [0, 1.165], [.35, 1.11], [1.32, .79], [1.7, .75], [2.42, .48]], win: [-.85, 1.0], pil: [], doors: [.95, -.42], cowl: 1.3, rf: .38, rb: [-.62, -1.5], rim: 5, wing: 1, scoop: 1 },
    bison: { cab: .83, sh: [[-2.45, 1.27], [.9, 1.27], [1.5, 1.21], [1.9, 1.1]], top: [[-2.45, 1.86], [-2.36, 1.94], [.1, 1.955], [.32, 1.89], [.8, 1.33], [1.6, 1.27], [1.9, 1.17]], win: [-2.25, .7], pil: [-.48, -1.42], doors: [.62, -.48, -1.36], cowl: .79, rf: .3, rim: 6, trim: 1, rack: 1 },
    baron: { cab: .74, sh: [[-2.6, .94], [-1.4, 1.0], [-.7, .93], [.2, .91], [1.3, .91], [2.3, .8]], top: [[-2.6, .98], [-2.1, 1.01], [-1.2, 1.32], [-.7, 1.365], [-.2, 1.32], [.48, .98], [1.3, .965], [2.3, .85]], win: [-1.68, .4], pil: [-.9], doors: [.42, -.95], cowl: .5, rf: -.18, rb: [-1.15, -2.02], rim: 5, stripe: 1 },
    packer: { cab: .86, sh: [[-3, 1.35], [1.3, 1.35], [2, 1.14], [2.7, .92]], top: [[-3, 2.5], [-2.92, 2.55], [.9, 2.555], [1.15, 2.48], [1.98, 1.36], [2.7, 1.02]], win: [.35, 1.75], pil: [], doors: [1.55, .3, -1.05], cowl: 1.96, rf: 1.16, rim: 6, trim: 1, van: 1 },
  };
  const poly = pts => x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; };
  const soft = (f, r) => x => { let s = 0, w = 0; for (let i = -4; i <= 4; i++) { const k = 5 - Math.abs(i); s += f(x + i / 4 * r) * k; w += k; } return s / w; };

  function shape(s) {
    const D = SHAPE[s.id], hw = s.wid / 2, zf = s.noseZ, zr = s.tailZ, zc = (zf + zr) / 2, hl = (zf - zr) / 2;
    const yS = soft(poly(D.sh), .12), yT0 = soft(poly(D.top), .09), yT = z => Math.max(yT0(z), yS(z) + .02);
    const rc = D.trim ? .1 : D.van ? .13 : .2, wz = z => { const t = Math.min(1, Math.abs(z - zc) / hl), u = clamp((t * hl - hl + rc) / rc, 0, 1); return hw * (1 - .1 * Math.pow(t, 5)) - rc * (1 - Math.sqrt(1 - u * u * .97)); };
    const WF = s.wb * (1 - s.cgF), WR = -s.wb * s.cgF, aF = s.rF * 1.13, aR = s.rR * 1.13;
    const yB = z => { let y = s.clear + .03 + (z > WF ? smooth(WF, zf, z) * .1 : 0) + (z < WR ? smooth(-WR, -zr, -z) * .13 : 0); for (const [c, a, r] of [[WF, aF, s.rF], [WR, aR, s.rR]]) { const d = Math.abs(z - c); if (d < a) y = Math.max(y, r + Math.sqrt(a * a - d * d)); } return y; };
    const roofH = s.hgt - s.belt, wS = z => wz(z) * .975, wTop = z => lerp(wS(z) * .955, wS(z) * D.cab, smooth(.05, roofH * .95, yT(z) - yS(z)));
    return { D, rc, hw, zf, zr, zc, hl, yS, yT, wz, yB, WF, WR, aF, aR, wS, wTop, roofH };
  }

  // Querschnitt an z: Punkte von der Schwellerkante bis zur Mitte
  const NS = 18, NW = 7, NC = 6, NR = 8;
  function ring(S, z) {
    const o = [], b = S.yB(z), s = S.yS(z), t = S.yT(z), w = S.wz(z), ws = S.wS(z), wt = S.wTop(z), full = S.yB(S.zc);
    for (let i = 0; i <= NS; i++) { const y = lerp(b, s, i / NS), k = clamp((y - full) / (s - full), 0, 1); o.push([w * (1 - .075 * Math.pow(1 - k, 2.4) - .025 * Math.pow(k, 5) - .02 * Math.exp(-(((k - .5) / .075) ** 2)) + .008 * Math.exp(-(((k - .68) / .07) ** 2))), y]); }
    const h = t - s, r = Math.min(.09, h * .5);
    for (let i = 1; i <= NW; i++) o.push([lerp(ws * .965, wt, i / NW), lerp(s + h * .03, t - r, i / NW)]);
    for (let i = 1; i <= NC; i++) { const a = i / NC * Math.PI / 2; o.push([wt - .1 * (1 - Math.cos(a)), t - r + r * .82 * Math.sin(a)]); }
    const xe = o[o.length - 1][0], ye = o[o.length - 1][1]; for (let i = 1; i <= NR; i++) { const k = i / NR; o.push([xe * (1 - k), ye + r * .18 * (1 - (1 - k) ** 2) + .02 * (1 - (1 - k) ** 2)]); }
    return o;
  }

  function bodyGeo(s, S, at, ns = 130) {
    const zs = new Set(); for (let i = 0; i <= ns; i++) { const t = i / ns; zs.add(+(lerp(S.zr, S.zf, t * .6 + .4 * (.5 - .5 * Math.cos(Math.PI * t)))).toFixed(4)); }
    for (const [c, a] of [[S.WF, S.aF], [S.WR, S.aR]]) for (const k of [1, .985, .94, .86, .74, .6, .4, .2, 0]) for (const q of [-1, 1]) { zs.add(+(c + q * a * k).toFixed(4)); if (k === 1) zs.add(+(c + q * (a + .004)).toFixed(4)); }
    for (let i = 0; i <= 10; i++) { const d = S.rc * (1 - Math.sin(i / 10 * Math.PI / 2)); zs.add(+(S.zf - d).toFixed(4)); zs.add(+(S.zr + d).toFixed(4)); }
    const Z = [...zs].filter(z => z >= S.zr && z <= S.zf).sort((a, b) => a - b), M = NS + NW + NC + NR + 1, F = 2 * M - 1;
    const P = []; const bow = (x, y, z) => { const e = smooth(.55, 1, Math.abs(z - S.zc) / S.hl), q = x / S.hw, m = (y - .62) / .6; return z - Math.sign(z - S.zc) * e * (.2 * q * q + (s.id === 'packer' || s.id === 'bison' ? .02 : .05) * m * m); };
    for (const z of Z) { const r = ring(S, z); for (let j = 0; j < F; j++) { const k = j < M ? j : 2 * (M - 1) - j, sg = j < M ? 1 : -1, x = r[k][0] * sg, y = r[k][1]; P.push(x, y - s.cgH, bow(x, y, z)); } }
    const tri = [], V = (i, j) => i * F + j; for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < F - 1; j++) tri.push(V(i, j), V(i, j + 1), V(i + 1, j), V(i + 1, j), V(i, j + 1), V(i + 1, j + 1));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(tri); g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal, op = [], on = [], uv = [];
    const put = (idx, proj) => { for (const i of idx) { const x = pos.getX(i), y = pos.getY(i) + s.cgH, z = pos.getZ(i); op.push(x, pos.getY(i), z); on.push(nor.getX(i), nor.getY(i), nor.getZ(i)); uv.push(...at[proj](x, y, z)); } };
    for (let k = 0; k < tri.length; k += 3) { const t = [tri[k], tri[k + 1], tri[k + 2]]; let nx = 0, ny = 0, nz = 0; for (const i of t) { nx += nor.getX(i); ny += nor.getY(i); nz += nor.getZ(i); } const j = Math.min(t[0] % F, t[1] % F, t[2] % F), jj = j < M ? j : 2 * (M - 1) - j - 1; nx = Math.abs(nx);
      const side = jj < NS + NW + 1; put(t, side && nx > Math.abs(nz) * 1.25 ? 'side' : Math.abs(nz) > Math.abs(ny) * 1.8 && nz * (pos.getZ(t[0]) - S.zc) > 0 ? (nz > 0 ? 'front' : 'rear') : side && nx > .3 ? 'side' : 'top'); }
    // Front- und Heckfläche
    for (const [zi, pr] of [[Z.length - 1, 'front'], [0, 'rear']]) {
      const z = Z[zi], r = ring(S, z), sg = pr === 'front' ? 1 : -1, nx = 12; const pt = (j, i) => { const x = lerp(-r[j][0], r[j][0], i / nx), y = r[j][1]; return [x, y, bow(x, y, z)]; };
      for (let j = 0; j < M - 1; j++) for (let i = 0; i < nx; i++) { const a = pt(j, i), b = pt(j, i + 1), c = pt(j + 1, i), d = pt(j + 1, i + 1); for (const p of sg > 0 ? [a, b, c, c, b, d] : [a, c, b, c, d, b]) { const e = j / (M - 1), q = clamp(p[0] / (S.wz(z) || 1), -1, 1), n = new THREE.Vector3(q * .35 + 1.5 * q ** 9, (e - .45) * .5, sg).normalize(); op.push(p[0], p[1] - s.cgH, p[2]); on.push(n.x, n.y, n.z); uv.push(...at[pr](p[0], p[1])); } }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(op, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // Unterboden mit Radkästen
    const up = [], ui = []; Z.forEach((z, i) => { const r = ring(S, z)[0], w = r[0] - .012, y = r[1] - s.cgH + .004; up.push(-w, y, bow(-w, r[1], z), w, y, bow(w, r[1], z)); if (i) { const a = (i - 1) * 2; ui.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    const U = new THREE.BufferGeometry(); U.setAttribute('position', new THREE.Float32BufferAttribute(up, 3)); U.setIndex(ui); U.computeVertexNormals();
    return [G, U];
  }

  // ---------- Texturblatt ----------
  function sheet(s, S, color, size) {
    const m = .06, L = S.zf - S.zr + 2 * m, HH = s.hgt + 2 * m, WW = s.wid + 2 * m, sc = Math.min(1 / L, 1 / (2 * HH + WW)); // in Blattanteilen je Meter
    const yT = HH * sc, yF = yT + WW * sc;
    const U = { side: (z, y) => [(z - S.zr + m) * sc, (s.hgt + m - y) * sc], top: (x, z) => [(z - S.zr + m) * sc, yT + (x + S.hw + m) * sc], front: (x, y) => [(x + S.hw + m) * sc, yF + (s.hgt + m - y) * sc], rear: (x, y) => [(WW - x + S.hw + m) * sc, yF + (s.hgt + m - y) * sc] };
    const at = { side: (x, y, z) => { const a = U.side(z, y); return [a[0], 1 - a[1]]; }, top: (x, y, z) => { const a = U.top(x, z); return [a[0], 1 - a[1]]; }, front: (x, y) => { const a = U.front(x, y); return [a[0], 1 - a[1]]; }, rear: (x, y) => { const a = U.rear(x, y); return [a[0], 1 - a[1]]; } };
    const mk = z => { const c = document.createElement('canvas'); c.width = c.height = z; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round'; return [c, g]; };
    const [cA, A] = mk(size), [cR, R] = mk(size / 2), [cE, E] = mk(size / 2), hs = size / 2, [cH, HG] = mk(hs);
    const D = S.D, rm = (r, m, k = 0) => `rgb(${k},${r * 255 | 0},${m * 255 | 0})`; HG.fillStyle = 'rgb(160,160,160)'; HG.fillRect(0, 0, hs, hs); let view = 'side';
    const path = (g, z, pts, close = true) => { g.beginPath(); pts.forEach((p, i) => { const a = U[view](p[0], p[1]); i ? g.lineTo(a[0] * z, a[1] * z) : g.moveTo(a[0] * z, a[1] * z); }); if (close) g.closePath(); };
    const fill = (pts, col, mat) => { path(A, size, pts); A.fillStyle = col; A.fill(); if (mat) { path(R, size / 2, pts); R.fillStyle = rm(mat[0], mat[1], mat === gm ? 255 : mat[0] === .3 || mat[0] < .13 ? 128 : 0); R.fill(); const v = mat === gm ? 128 : mat === bm ? 60 : 146; path(HG, hs, pts); HG.fillStyle = `rgb(${v},${v},${v})`; HG.fill(); } };
    const glow = (pts, col) => { path(E, size / 2, pts); E.fillStyle = col; E.fill(); };
    const line = (pts, col, w, close = false) => { path(A, size, pts, close); A.strokeStyle = col; A.lineWidth = w * sc * size; A.stroke(); if (col === ln) { path(HG, hs, pts, close); HG.lineWidth = Math.max(2.2, w * 1.9 * sc * hs); HG.strokeStyle = 'rgb(112,112,112)'; HG.stroke(); HG.lineWidth = Math.max(1.1, w * .8 * sc * hs); HG.strokeStyle = 'rgb(20,20,20)'; HG.stroke(); } else if (/^#0/.test(col) && w > .012) { path(R, size / 2, pts, close); R.strokeStyle = rm(.45, 0); R.lineWidth = w * sc * size / 2; R.stroke(); path(HG, hs, pts, close); HG.strokeStyle = 'rgb(105,105,105)'; HG.lineWidth = w * sc * hs; HG.stroke(); } };
    // Scheinwerfer und Rückleuchten: Gehäuse, Reflektoren, Lichtleiter; Gitter für Lufteinlässe
    const inside = (g, z, p, f) => { g.save(); path(g, z, p); g.clip(); f(); g.restore(); };
    const bb = p => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [1e9, 1e9, -1e9, -1e9]);
    const lamp = (p, tail) => { const b = bb(p), w = b[2] - b[0], h = b[3] - b[1], n = Math.max(1, Math.min(3, Math.round(w / Math.max(.05, h * 1.1)))); inside(A, size, p, () => { A.fillStyle = tail ? '#3a0508' : '#15191c'; A.fillRect(0, 0, size, size); for (let i = 0; i < n; i++) { const c = U[view](b[0] + w * (i + .5) / n, (b[1] + b[3]) / 2), ra = Math.min(h * .46, w / n * .46) * sc * size, g = A.createRadialGradient(c[0] * size, c[1] * size, 0, c[0] * size, c[1] * size, ra); for (const [o, k] of tail ? [[0, '#ff5a50'], [.35, '#c8191c'], [.8, '#7d0c10'], [1, '#4a070a']] : [[0, '#ffffff'], [.3, '#cfe0ea'], [.55, '#59666f'], [.8, '#e8eef2'], [1, '#2a3136']]) g.addColorStop(o, k); A.fillStyle = g; A.beginPath(); A.arc(c[0] * size, c[1] * size, ra, 0, 7); A.fill(); } });
      line([...p.slice(0, Math.ceil(p.length / 2))], tail ? '#ff6a5e' : '#eef6fb', .012); };
    const mesh = (p, st = .032) => { const b = bb(p); inside(A, size, p, () => { A.strokeStyle = '#33383c'; A.lineWidth = .007 * sc * size; A.beginPath(); for (let x = b[0] - 1; x < b[2] + 1; x += st) for (const q of [-1, 1]) { const c = U[view](x, b[1]), d = U[view](x + q * (b[3] - b[1]), b[3]); A.moveTo(c[0] * size, c[1] * size); A.lineTo(d[0] * size, d[1] * size); } A.stroke(); }); inside(HG, hs, p, () => { HG.strokeStyle = 'rgb(120,120,120)'; HG.lineWidth = Math.max(1, .008 * sc * hs); HG.beginPath(); for (let x = b[0] - 1; x < b[2] + 1; x += st) for (const q of [-1, 1]) { const c = U[view](x, b[1]), d = U[view](x + q * (b[3] - b[1]), b[3]); HG.moveTo(c[0] * hs, c[1] * hs); HG.lineTo(d[0] * hs, d[1] * hs); } HG.stroke(); }); };
    const GL = size > 512 ? '#20272b' : '#0b1116', gm = [.03, 0], BK = '#101214', bm = [.62, .05], ln = 'rgba(0,0,0,.8)'; const rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
    const rr = (cx, cy, w, h, r = .03) => { const o = []; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= 4; i++) { const a = (a0 + i * 22.5) * Math.PI / 180; o.push([cx + sx * (w / 2 - r) + r * Math.cos(a), cy + sy * (h / 2 - r) + r * Math.sin(a)]); } return o; };
    A.fillStyle = color; A.fillRect(0, 0, size, size); R.fillStyle = rm(.36, .5, 128); R.fillRect(0, 0, size, size); E.fillStyle = '#000'; E.fillRect(0, 0, size, size);
    
    const range = (a, b, n, f) => Array.from({ length: n + 1 }, (_, i) => f(lerp(a, b, i / n)));

    // Seite
    view = 'side'; { const sillT = s.clear + .15; if (D.trim) fill([[S.zr, 0], [S.zf, 0], [S.zf, sillT + .12], [S.zr, sillT + .12]], '#25282a', [.75, 0]); else fill([[S.zr, 0], [S.zf, 0], [S.zf, sillT - .02], [S.zr, sillT - .02]], BK, bm);
      for (const [c, a, r] of [[S.WF, S.aF, s.rF], [S.WR, S.aR, s.rR]]) { const arc = k => range(-.3, Math.PI + .3, 26, t => [c + Math.cos(t) * k, r + Math.sin(t) * k]); if (D.trim) fill([...arc(a + .085), ...arc(a - .05).reverse()], '#25282a', [.75, 0]); else line(arc(a + .012), 'rgba(0,0,0,.35)', .02); }
      const [w0, w1] = D.win, wb = z => S.yS(z) + .045, wt = z => S.yT(z) - .1; let zz = range(w0, w1, 60, z => z).filter(z => wt(z) > wb(z) + .015);
      const w = [...zz.map(z => [z, wb(z)]), ...zz.slice().reverse().map(z => [z, wt(z)])]; line(w, '#0a0b0c', .035, true); fill(w, GL, gm);
      A.save(); path(A, size, w); A.clip(); const p0 = U.side(0, s.hgt), p1 = U.side(0, s.belt), gr = A.createLinearGradient(0, p0[1] * size, 0, p1[1] * size); gr.addColorStop(0, 'rgba(120,150,170,.28)'); gr.addColorStop(1, 'rgba(20,30,38,0)'); A.fillStyle = gr; A.fillRect(0, 0, size, size); A.restore();
      for (const z of D.pil) line([[z, wb(z) - .02], [z - .03, wt(z) + .06]], '#101214', .085);
      const yl = sillT + (D.trim ? .14 : .03); D.doors.forEach((z, i) => { let bot = yl; for (const [c, a, r] of [[S.WF, S.aF, s.rF], [S.WR, S.aR, s.rR]]) { const d = Math.abs(z - c); if (d < a + .05) bot = Math.max(bot, r + Math.sqrt(Math.max(0, (a + .05) ** 2 - d * d))); } line([[z, bot], [z + (i ? -.02 : .03), S.yS(z) + .02]], ln, .011); });
      line([[D.doors[0], yl], [D.doors[D.doors.length - 1], yl]], ln, .011); if (D.van) { line([[-1.05, yl], [-1.05, 2.35], [.3, 2.35], [.3, yl]], ln, .012); line([[-2.8, 1.42], [-1.15, 1.42]], 'rgba(0,0,0,.4)', .03); fill(rect(-2.85, 1.5, -1.2, 2.3), 'rgba(0,0,0,.035)'); }
      for (let i = 1; i < D.doors.length; i++) { const z = D.doors[i] + .17, y = S.yS(z) - .11; fill(rr(z, y, .24, .06, .028), 'rgba(0,0,0,.35)', [.5, .1]); }
      line(range(S.zr + .1, S.zf - .15, 40, z => [z, lerp(S.yB(S.zc), S.yS(z), .66)]), 'rgba(255,255,255,.1)', .02); line(range(S.zr + .1, S.zf - .15, 40, z => [z, lerp(S.yB(S.zc), S.yS(z), .66) - .022]), 'rgba(0,0,0,.2)', .02);
      if (D.scoop) { fill([[-.35, .5], [-.95, .78], [-.72, .42]], '#0c0d0e', bm); line([[.95, .3], [-.3, .42]], 'rgba(0,0,0,.45)', .05); }
      // Leuchten laufen um die Ecke
      const hy = S.yS(S.zf) - .07, hl = [[S.zf, hy + .04], [S.zf - .36, hy + .13], [S.zf - .3, hy + .02], [S.zf, hy - .1]]; if (!D.van || 1) { fill(hl, '#dfe7ea', [.08, .3]); lamp(hl); line(hl, '#0b0c0d', .014, true); glow(hl, '#500'); }
      const ty = D.van ? 1.2 : S.yS(S.zr) - .12, tl = D.van || D.rack ? rect(S.zr, ty - .22, S.zr + .1, ty + .14) : [[S.zr, ty + .07], [S.zr + .26, ty + .06], [S.zr + .2, ty - .03], [S.zr, ty - .08]]; fill(tl, '#7d0f12', [.1, .1]); lamp(tl, 1); glow(tl, '#0a0');
    }
    // Dach, Haube, Scheiben von oben
    view = 'top'; const T2 = (x, z) => [x, z]; { const band = (a, b, inset, n = 16) => { const l = range(a, b, n, z => T2(Math.max(0, S.wTop(z) - inset), z)); return [...l, ...l.slice().reverse().map(p => [-p[0], p[1]])]; };
      const ws = band(D.cowl - .02, D.rf + .02, .075); line(ws, '#0a0b0c', .05, true); fill(ws, GL, gm); if (D.rb) { const rw = band(D.rb[0], D.rb[1] + .08, .09); line(rw, '#0a0b0c', .05, true); fill(rw, GL, gm); }
      line([T2(-S.wS(D.cowl) * .9, D.cowl + .1), T2(S.wS(D.cowl) * .9, D.cowl + .1)], '#0d0e0f', .07);
      const hf = S.zf - .16, hb = [T2(S.wS(D.cowl) * .9, D.cowl + .14), T2(S.wS(hf) * .82, hf), T2(-S.wS(hf) * .82, hf), T2(-S.wS(D.cowl) * .9, D.cowl + .14)]; line(hb, ln, .012, true);
      line([T2(.35, D.cowl + .2), T2(.42, hf - .1)], 'rgba(0,0,0,.14)', .03); line([T2(-.35, D.cowl + .2), T2(-.42, hf - .1)], 'rgba(0,0,0,.14)', .03);
      if (D.rb && !D.scoop && D.rb[1] > S.zr + .3) line([T2(.68, D.rb[1] - .08), T2(.68, S.zr + .1), T2(-.68, S.zr + .1), T2(-.68, D.rb[1] - .08)], ln, .012);
      if (D.stripe) for (const x of [-.24, .24]) for (const [a, b] of [[S.zr, D.rb[1] - .06], [D.rb[0] + .08, D.rf - .06], [D.cowl + .1, S.zf]]) fill(rect(x - .13, a, x + .13, b), '#f1efe8', [.3, .1]);
      if (D.scoop) { for (let i = 0; i < 4; i++) fill(rect(-.42, -1.62 + i * .16, .42, -1.54 + i * .16), '#0b0c0d', bm); fill([T2(.2, 1.75), T2(.6, 1.85), T2(.55, 2.02), T2(.25, 1.95)], '#0b0c0d', bm); fill([T2(-.2, 1.75), T2(-.6, 1.85), T2(-.55, 2.02), T2(-.25, 1.95)], '#0b0c0d', bm); }
      if (s.id === 'kolibri') { const r = rr(0, -.55, .78, .62, .08); fill(r, GL, gm); line(r, '#0a0b0c', .02, true); }
      if (D.rack) for (const z of [.1, -.9, -1.9]) line([T2(-.7, z), T2(.7, z)], 'rgba(0,0,0,.25)', .05);
      const hy = S.zf; for (const q of [-1, 1]) { const p = [T2(q * .5, hy), T2(q * S.hw, hy), T2(q * S.hw, hy - .42), T2(q * .62, hy - .1)]; fill(p, '#23282b', [.08, .2]); line(p, '#0b0c0d', .014, true); glow(p, '#300'); }
    }
    const plate = (y, txt) => { fill(rr(0, y, .54, .13, .015), '#f4f4ee', [.5, 0]); line(rr(0, y, .54, .13, .015), '#111', .01, true); { const q = view === 'rear' ? -1 : 1; fill(rect(-.262 * q, y - .055, -.218 * q, y + .055), '#1b4fa8'); }; const a = U[view](view === 'rear' ? -.024 : .024, y - .042); A.fillStyle = '#111'; A.font = `700 ${.1 * sc * size}px "Barlow Semi Condensed", sans-serif`; A.textAlign = 'center'; A.fillText(txt, a[0] * size, a[1] * size); };
    const mir = (f) => { for (const q of [-1, 1]) f(q); };
    // Front
    view = 'front'; { const yh = S.yS(S.zf), y0 = s.clear; fill(rect(-S.hw, 0, S.hw, y0 + (D.trim ? .24 : .07)), D.trim ? '#25282a' : BK, bm);
      if (D.van) { fill(rr(0, yh - .1, 1.0, .2, .04), BK, bm); for (let i = 0; i < 3; i++) line([[-.44, yh - .04 - i * .06], [.44, yh - .04 - i * .06]], '#54585b', .014); fill(rr(0, y0 + .16, 1.3, .14, .04), '#0c0d0e', bm); plate(y0 + .33, 'HFN PK 35'); }
      else if (D.rack) { fill(rr(0, yh - .13, 1.12, .24, .04), BK, bm); for (let i = 0; i < 7; i++) fill(rr(-.42 + i * .14, yh - .13, .06, .19, .02), '#050606', bm); plate(y0 + .2, 'HFN BI 44'); }
      else if (D.stripe) { fill(rr(0, yh - .15, 1.62, .2, .05), '#0a0b0c', bm); mesh(rr(0, yh - .15, 1.62, .2, .05)); line([[-.75, yh - .15], [.75, yh - .15]], '#80868a', .012); fill(rr(0, y0 + .15, 1.25, .13, .04), '#0a0b0c', bm); mir(q => fill(rect(q * .24 - .13, yh - .03, q * .24 + .13, yh + .3), '#f1efe8', [.3, .1])); plate(y0 + .28, 'HFN V 8'); }
      else if (D.scoop) { mir(q => { const p = [[q * .3, .16], [q * .92, .16], [q * .9, .36], [q * .42, .3]]; fill(p, '#0a0b0c', bm); mesh(p); }); fill(rr(0, .2, .5, .09, .02), '#0a0b0c', bm); plate(.31, 'HFN OR 1'); }
      else { fill(rr(0, yh - .14, s.id === 'falke' ? .7 : .82, s.id === 'falke' ? .16 : .09, .04), '#0a0b0c', bm); fill(rr(0, y0 + .17, 1.16, .17, .05), '#0a0b0c', bm); mesh(rr(0, y0 + .17, 1.16, .17, .05)); mesh(rr(0, yh - .14, s.id === 'falke' ? .7 : .82, s.id === 'falke' ? .16 : .09, .04)); for (let i = 0; i < 3; i++) line([[-.5, y0 + .12 + i * .045], [.5, y0 + .12 + i * .045]], '#2c3033', .009); mir(q => fill(rr(q * .7, y0 + .17, .14, .12, .03), '#0a0b0c', bm)); plate(y0 + .31, s.id === 'falke' ? 'HFN GT 34' : 'HFN KO 16'); }
      mir(q => { const hy = yh - (D.scoop ? .06 : .13); let p = D.stripe ? null : D.rack ? range(0, 6.28, 20, a => [q * .73 + Math.cos(a) * .115, yh - .13 + Math.sin(a) * .115]) : D.van ? [[q * .56, hy + .1], [q * .92, hy + .16], [q * .94, hy - .1], [q * .6, hy - .06]] : [[q * .46, hy + .015], [q * .92, hy + .1], [q * .94, hy - .03], [q * .5, hy - .065]];
        if (p) { fill(p, '#c9d3d8', [.06, .3]); lamp(p); line(p, '#0b0c0d', .016, true); glow(p, '#f00'); } else for (const x of [.5, .69]) { const c = range(0, 6.28, 20, a => [q * x + Math.cos(a) * .078, yh - .15 + Math.sin(a) * .078]); fill(c, '#dfe5e2', [.08, .3]); lamp(c); line(c, '#8c9296', .014, true); glow(c, '#f00'); }
      });
    }
    // Heck
    view = 'rear'; { const yh = S.yS(S.zr), y0 = s.clear + .1; fill(rect(-S.hw, 0, S.hw, y0 + (D.trim ? .22 : .1)), D.trim ? '#25282a' : BK, bm);
      if (D.van || D.rack || s.id === 'kolibri') { // steile Heckscheibe
        const t = D.van ? 2.36 : S.yT(D.rack ? S.zr + .1 : -1.95) - .06, b = D.van ? 1.55 : yh + .09, wb = D.van ? .76 : S.hw * .8, wt = D.van ? .74 : S.hw * .66;
        if (D.van) mir(q => { const p = [[q * .1, b], [q * wb, b], [q * wt, t], [q * .1, t]]; line(p, '#0a0b0c', .03, true); fill(p, GL, gm); }); else { const p = [[-wb, b], [wb, b], [wt, t], [-wt, t]]; line(p, '#0a0b0c', .04, true); fill(p, GL, gm); }
        if (D.van) { line([[0, y0 + .15], [0, 2.45]], ln, .014); fill(rr(.12, 1.2, .05, .2, .015), BK, bm); } else line([[-S.hw * .84, y0 + .2], [-S.hw * .84, yh], [S.hw * .84, yh], [S.hw * .84, y0 + .2]], ln, .012); }
      mir(q => { let p; if (D.van) p = rr(q * .9, 1.18, .12, .36, .02); else if (D.rack) p = rr(q * .84, 1.05, .14, .34, .02); else if (D.stripe) { for (const x of [.42, .58, .74]) { const c = rr(q * x, yh - .13, .12, .13, .02); fill(c, '#8f1216', [.12, .1]); lamp(c, 1); glow(c, '#0f0'); } } else if (D.scoop) p = rr(q * .62, yh - .13, .5, .055, .02); else if (s.id === 'falke') p = [[q * .3, yh - .1], [q * .9, yh - .07], [q * .9, yh - .19], [q * .34, yh - .15]]; else p = [[q * .52, yh - .05], [q * .86, yh], [q * .86, yh - .22], [q * .6, yh - .2]];
        if (p) { fill(p, '#8f1216', [.1, .15]); lamp(p, 1); line(p, '#1a0506', .012, true); glow(p, '#0f0'); } const rv = rr(q * (D.van ? .9 : .45), D.van ? .93 : y0 + .2, .1, .045, .015); fill(rv, '#dadfe0', [.1, .1]); glow(rv, '#00f'); });
      if (D.stripe) { fill(rect(-.3, yh - .2, .3, yh - .06), '#0c0d0e', bm); mir(q => fill(rect(q * .24 - .13, yh - .02, q * .24 + .13, yh + .3), '#f1efe8', [.3, .1])); } if (D.scoop) { fill(rr(0, y0 + .17, 1.5, .2, .05), '#0a0b0c', bm); for (let i = -4; i < 5; i++) line([[i * .15, y0 + .02], [i * .15, y0 + .15]], '#26292b', .015); }
      plate(D.van ? 1.02 : D.rack ? .95 : D.stripe ? y0 + .22 : yh - (D.scoop ? .26 : .3), { kolibri: 'HFN KO 16', falke: 'HFN GT 34', orkan: 'HFN OR 1', bison: 'HFN BI 44', baron: 'HFN V 8', packer: 'HFN PK 35' }[s.id]);
    }
    const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    // Höhenblatt in Normalen umrechnen
    const hd = HG.getImageData(0, 0, hs, hs), h = hd.data, o = new Uint8Array(hs * hs * 4), g = (x, y) => h[(Math.min(hs - 1, Math.max(0, y)) * hs + Math.min(hs - 1, Math.max(0, x))) * 4]; for (let y = 0; y < hs; y++) for (let x = 0; x < hs; x++) { const a = (g(x - 1, y - 1) + 2 * g(x - 1, y) + g(x - 1, y + 1) - g(x + 1, y - 1) - 2 * g(x + 1, y) - g(x + 1, y + 1)) / 170, b = (g(x - 1, y - 1) + 2 * g(x, y - 1) + g(x + 1, y - 1) - g(x - 1, y + 1) - 2 * g(x, y + 1) - g(x + 1, y + 1)) / 170, l = 127 / Math.hypot(a, b, 1), k = ((hs - 1 - y) * hs + x) * 4; o[k] = 128 + a * l; o[k + 1] = 128 - b * l; o[k + 2] = 128 + l; o[k + 3] = 255; }
    const nt = new THREE.DataTexture(o, hs, hs); nt.magFilter = THREE.LinearFilter; nt.minFilter = THREE.LinearMipmapLinearFilter; nt.generateMipmaps = true; nt.anisotropy = 4; nt.needsUpdate = true;
    return { at, map: tex(cA, true), rm: tex(cR), em: tex(cE), nm: nt };
  }

  function merge(list) { // [geo, farbe]
    const p = [], n = [], c = [], col = new THREE.Color(); for (let [g, f] of list) { if (g.index) g = g.toNonIndexed(); col.set(f); const a = g.attributes.position, b = g.attributes.normal; for (let i = 0; i < a.count; i++) { p.push(a.getX(i), a.getY(i), a.getZ(i)); n.push(b.getX(i), b.getY(i), b.getZ(i)); c.push(col.r, col.g, col.b); } }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return o;
  }
  const move = (g, x, y, z, rx, ry, rz) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
  let SEG = 5; function rbox(w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { // Quader mit runden Kanten, damit jede Kante Licht fängt
    r = Math.min(r, w / 2, h / 2, d / 2) * .98; const g = new THREE.BoxGeometry(1, 1, 1, SEG, SEG, SEG).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), H = [w / 2, h / 2, d / 2], m = (t, H) => { const a = Math.abs(t), s = Math.sign(t); return a > .49 ? s * H : a > .25 ? s * (H - r * .42) : a > .05 ? s * (H - r) : 0; };
    for (let i = 0; i < p.count; i++) { v.set(m(p.getX(i), H[0]), m(p.getY(i), H[1]), m(p.getZ(i), H[2])); c.set(clamp(v.x, r - H[0], H[0] - r), clamp(v.y, r - H[1], H[1] - r), clamp(v.z, r - H[2], H[2] - r)); v.sub(c); if (v.lengthSq() < 1e-12) v.set(n.getX(i), n.getY(i), n.getZ(i)); v.normalize(); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); } return move(g, x, y, z, rx, ry, rz); }
  const tube = (pts, r, n = 40, k = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), n, r, k);
  const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
  const cyl = (r1, r2, h, n, x = 0, y = 0, z = 0, ax = 'y') => { const g = new THREE.CylinderGeometry(r1, r2, h, n); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g.translate(x, y, z); };
  // Spiegelung der Umgebung aus dem laufend erneuerten Würfelbild
  const PROBE = THREE.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;', 'vec3 cr=envMapColor.rgb;if(uCubeK>.5)cr=mix(textureLod(uCube,reflectVec,sqrt(roughness)*5.).rgb,cr,smoothstep(.3,.65,roughness));return min(cr,vec3(30.))*envMapIntensity;');
  const probed = f => Look.sub(f, { '#include <common>': '#include <common>\nuniform samplerCube uCube;uniform float uCubeK;', '#include <envmap_physical_pars_fragment>': PROBE });
  const pm = (o, key = 'auto') => Look.extend(new THREE.MeshStandardMaterial(o), key, p => { p.fragmentShader = probed(p.fragmentShader); });
  const mats = {
    rubber: pm({ vertexColors: true, roughness: .86, metalness: 0 }), metal: pm({ vertexColors: true, roughness: .24, metalness: .95 }),
    trim: pm({ vertexColors: true, roughness: .46, metalness: .1 }), under: new THREE.MeshStandardMaterial({ color: 0x0a0b0b, roughness: 1, side: THREE.DoubleSide }), cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, envMapIntensity: .5 }),
  };
  const lack = new THREE.MeshPhysicalMaterial({ roughness: .4, metalness: .3, clearcoat: 1, clearcoatRoughness: .03, vertexColors: true }); Look.extend(lack, 'anbau', p => { p.fragmentShader = probed(p.fragmentShader); });

  function wheelGeo(R, w, n, off, lo) { // Achse = x, Außenseite +x
    const h = w / 2, r = R * (off ? .58 : .7), V2 = (a, b) => new THREE.Vector2(a, b), lathe = (l, k, q = lo ? 26 : 56) => new THREE.LatheGeometry(l.map(p => V2(p[0], p[1])), q).rotateZ(-Math.PI / 2);
    const side = q => [[r * .97, .8], [r + .008, .95], [r + .016, .99], [lerp(r, R, .38), 1.05], [lerp(r, R, .4), 1.03], [lerp(r, R, .62), 1.06], [lerp(r, R, .64), 1.03], [R * .955, .99], [R * .985, .87], [R, .66]].map(p => [p[0], q * h * p[1]]), tread = off || lo ? [] : [-.52, -.2, .2, .52].flatMap(x => [[R, x * h - .006], [R - .009, x * h - .004], [R - .009, x * h + .004], [R, x * h + .006]]);
    const dark = [[lathe([...side(-1), ...tread, ...side(1).reverse()], 0), '#17181a']], N = off ? 30 : lo ? 0 : 64;
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; for (const q of [-1, 1]) dark.push(off ? [rbox(w * .44, .032, .06, .008, q * w * .25, R + .006, 0).rotateX(a + q * .06), '#131415'] : [box(h * .3, .006, .012, q * h * .79, R - .001, 0, 0, q * .3).rotateX(a + q * .02), '#0a0b0b']); }
    dark.push([cyl(r * .95, r * .95, .02, 28, -h * .35, 0, 0, 'x'), '#0a0b0c'], [rbox(.085, .1, .19, .025, h * .02, r * .56, .07, .3), '#b3201c']);
    const m = [[lathe([[r * .2, h * .02], [r * .76, h * .02], [r * .76, h * .02 + .026], [r * .2, h * .02 + .026]], 0, 40), '#8b8f92'], [lathe([[r * .9, -h * .7], [r * .88, h * .2], [r * .92, h * .62], [r * .965, h * .8], [r * .975, h * .93], [r * 1.0, h * .985], [r * 1.022, h * .95], [r * 1.015, h * .82]], 0), '#c9ccd0'], [cyl(r * .2, r * .26, h * .42, 28, h * .5, 0, 0, 'x'), '#b9bcc0'], [cyl(r * .13, r * .14, .02, 24, h * .74, 0, 0, 'x'), '#1b1d1f']];
    for (let i = 0; i < (lo ? 0 : 24); i++) m.push([cyl(.0045, .0045, .029, 6, h * .02 + .013, r * (i % 2 ? .62 : .5), 0, 'x').rotateX(i / 24 * 6.283), '#1c1e20']); // gelochte Bremsscheibe
    const lug = lo ? 0 : n === 6 ? 6 : 5; for (let i = 0; i < lug; i++) m.push([cyl(.009, .011, .022, 6, h * .72, r * .17, 0, 'x').rotateX((i + .5) / lug * 6.283), '#85898d']);
    // Speichen: konisches Profil mit Fase, zum Felgenhorn hin auslaufend
    const bw = n === 10 ? .026 : n === 6 ? .055 : .04, spoke = o => { const s = new THREE.Shape(), a = r * .15, b = r * .93; s.moveTo(-bw * .8, a); s.quadraticCurveTo(-bw * .5, lerp(a, b, .4), -bw * (n === 6 ? 1.05 : .62), b); s.lineTo(bw * (n === 6 ? 1.05 : .62), b); s.quadraticCurveTo(bw * .5, lerp(a, b, .4), bw * .8, a); const g = new THREE.ExtrudeGeometry(s, { depth: .014, bevelEnabled: true, bevelThickness: .01, bevelSize: .008, bevelSegments: lo ? 1 : 3, curveSegments: lo ? 2 : 6 }), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) + h * (.62 + .2 * Math.pow(y / r, 2)) - .02); } g.rotateY(Math.PI / 2); g.translate(0, 0, o); g.computeVertexNormals(); return g; };
    const cs = off ? '#4a4d50' : n === 10 ? '#9ea3a8' : '#c3c6ca'; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; for (const q of n === 5 ? [-.13, .13] : [0]) m.push([spoke(0).rotateX(a + q), cs]); }
    return [merge(dark), merge(m), r, h];
  }
  // Drehende Felge bei Tempo: verwischte Scheibe statt einzelner Speichen
  let blurT; function blurTex() { if (blurT) return blurT; const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), q = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [o, k] of [[0, 'rgba(190,194,198,1)'], [.16, 'rgba(200,204,208,1)'], [.2, 'rgba(120,124,128,.85)'], [.5, 'rgba(120,124,128,.55)'], [.85, 'rgba(150,154,158,.5)'], [.93, 'rgba(210,213,216,.95)'], [1, 'rgba(170,174,178,0)']]) q.addColorStop(o, k); g.fillStyle = q; g.fillRect(0, 0, 256, 256); blurT = new THREE.CanvasTexture(c); blurT.colorSpace = THREE.SRGBColorSpace; return blurT; }

  function build(spec, color = spec.color, size = 2048) { const old = SEG; SEG = size > 512 ? 5 : 3; try { return make(spec, color, size); } finally { SEG = old; } }
  function make(spec, color, size) {
    const S = shape(spec), D = S.D, sh = sheet(spec, S, color, size), [bg, ug] = bodyGeo(spec, S, sh.at, size > 512 ? 130 : 44), g = new THREE.Group(), y0 = -spec.cgH;
    const u = { head: { value: 0 }, tail: { value: 0 }, rev: { value: 0 } };
    const real = size > 512, mat = new THREE.MeshPhysicalMaterial({ map: sh.map, normalMap: sh.nm, roughnessMap: sh.rm, metalnessMap: sh.rm, roughness: 1, metalness: 1, emissiveMap: sh.em, emissive: 0xffffff, clearcoat: 1, clearcoatRoughness: .025, side: real ? THREE.DoubleSide : THREE.FrontSide }); mat.normalScale.set(.6, .6);
    Look.extend(mat, 'lack' + real, p => { p.uniforms.uHead = u.head; p.uniforms.uTail = u.tail; p.uniforms.uRev = u.rev; p.vertexShader = Look.sub(p.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vO;', '#include <begin_vertex>': '#include <begin_vertex>\nvO=position;' }); p.fragmentShader = Look.sub(probed(p.fragmentShader), { '#include <common>': '#include <common>\nuniform float uHead,uTail,uRev;varying vec3 vO;float gK,gS;', '#include <color_fragment>': `gK=texture2D(roughnessMap,vMapUv).r;gS=0.;if(vBl>.05){if(gK>.8){vec2 c=riss(vO);gS=c.x*smoothstep(.08,.2,vBl)*.8;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.6),gS);}else{gS=kratz(vO);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05),vec3(.3,.29,.28),bN(vO.zy*21.+vO.x*13.)),gS);}}${real ? 'if(gK>.8)discard;if(!gl_FrontFacing)diffuseColor.rgb=vec3(.018);' : ''}`, '#include <metalnessmap_fragment>': `#include <metalnessmap_fragment>\nif(gK>.8){roughnessFactor=.04;metalnessFactor=0.;}if(!gl_FrontFacing){roughnessFactor=.95;metalnessFactor=0.;}roughnessFactor=mix(roughnessFactor,.55,gS);`,
      // Schmutz an Schwellern und feine Metallic-Körner unter dem Klarlack
      '#include <normal_fragment_maps>': '#include <normal_fragment_maps>\nif(gK>.3&&gK<.8){float d=length(vViewPosition);vec3 fl=fract(sin(vec3(dot(floor(vO*900.),vec3(12.9,78.2,37.7)),dot(floor(vO*900.),vec3(39.3,11.1,83.1)),dot(floor(vO*900.),vec3(73.1,52.2,9.7))))*43758.5)-.5;normal=normalize(normal+fl*.07*(1.-smoothstep(1.,4.,d)));}', '#include <lights_physical_fragment>': '#include <lights_physical_fragment>\nmaterial.clearcoat*=gl_FrontFacing?smoothstep(.2,.45,gK)*.95*(1.-gS):0.;material.clearcoatRoughness=max(.03,material.clearcoatRoughness);',
      '#include <emissivemap_fragment>': 'vec3 em=texture2D(emissiveMap,vEmissiveMapUv).rgb*(gl_FrontFacing?1.:0.)*(1.-smoothstep(.14,.3,vBl));totalEmissiveRadiance=(vec3(1.,.93,.8)*em.r*uHead+vec3(1.,.03,.02)*em.g*uTail+vec3(1.)*em.b*uRev)*(.25+dot(diffuseColor.rgb,vec3(.8)));' }); });
    const body = new THREE.Mesh(bg, mat); body.castShadow = true; g.add(body); const under = new THREE.Mesh(ug, mats.under); g.add(under); const extra = []; let glass;
    if (real) { // getöntes Glas auf derselben Form, dahinter der Innenraum
      glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1210, roughness: .02, metalness: 0, transparent: true, opacity: .42, depthWrite: false, specularIntensity: 1, ior: 1.52 }); Look.extend(glass, 'glas', p => { p.uniforms.uRm = { value: sh.rm }; p.vertexShader = Look.sub(p.vertexShader, { '#include <common>': '#include <common>\nvarying vec2 vQ;varying vec3 vO;', '#include <begin_vertex>': '#include <begin_vertex>\nvQ=uv;vO=position;' }); p.fragmentShader = Look.sub(probed(p.fragmentShader), { '#include <common>': '#include <common>\nvarying vec2 vQ;varying vec3 vO;uniform sampler2D uRm;', '#include <color_fragment>': 'if(texture2D(uRm,vQ).r<=.8)discard;if(vBl>.05){vec2 c=riss(vO);if(c.y<smoothstep(.2,.7,vBl)*1.05)discard;float s=c.x*smoothstep(.07,.16,vBl)*.75;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.8,.8),s);diffuseColor.a=mix(diffuseColor.a,.9,s);}', '#include <opaque_fragment>': 'float fz=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),5.);diffuseColor.a=mix(diffuseColor.a,1.,fz*.9);outgoingLight/=max(diffuseColor.a,.2);outgoingLight*=max(diffuseColor.a,.2);\n#include <opaque_fragment>' }); });
      const gl = new THREE.Mesh(bg, glass); gl.renderOrder = 4; g.add(gl); extra.push(gl); const cab = new THREE.Mesh(cabin(spec, S), mats.cloth); cab.receiveShadow = true; g.add(cab); extra.push(cab);
    }
    const tr = [], me = [], pa = [], ys = z => S.yS(z) + y0, mz = D.win[1] - .12;
    for (const q of [-1, 1]) { const mx = q * (S.wS(mz) + .09), my = ys(mz) + .1; tr.push([rbox(.15, .028, .06, .012, mx - q * .07, my - .045, mz), '#15171a']); (D.trim ? tr : pa).push([rbox(.2, .125, .12, .055, mx + q * .02, my, mz, 0, q * .12), D.trim ? '#1c1e20' : color]); me.push([rbox(.165, .095, .012, .005, mx + q * .02, my, mz - .058, 0, q * .12), '#dfe6ea']); }
    const ez = S.zr - .02; for (const x of D.van ? [-.5] : D.rack ? [.55] : D.scoop ? [-.16, .16] : s2(spec)) { me.push([new THREE.LatheGeometry([[.037, -.09], [.045, -.09], [.049, -.084], [.05, -.07], [.046, .08]].map(p => new THREE.Vector2(...p)), 24).rotateX(Math.PI / 2).translate(x, spec.clear + .16 + y0, ez + .05), '#b8bcc0']); tr.push([cyl(.038, .038, .1, 12, x, spec.clear + .16 + y0, ez + .06, 'z'), '#050505']); }
    { // Türgriffe, Radlaufkanten, Schweller, Wischer, Antenne, Lippe und Diffusor
      for (const q of [-1, 1]) {
        for (let i = 1; i < D.doors.length; i++) { const z = D.doors[i] + .17, y = S.yS(z) - .11, x = S.wz(z) * .985; (D.trim ? tr : pa).push([rbox(.022, .028, .19, .011, q * (x + .012), y + y0, z), D.trim ? '#1c1e20' : color]); }
        for (const [c, a, rr] of [[S.WF, S.aF, spec.rF], [S.WR, S.aR, spec.rR]]) { const P = []; for (let i = 0; i <= 18; i++) { const t = -.12 + (Math.PI + .24) * i / 18, z = c + Math.cos(t) * (a + .004), y = rr + Math.sin(t) * (a + .004); if (y < spec.clear + .04) continue; P.push([q * (S.wz(z) * (.985 - .07 * Math.pow(1 - clamp((y - S.yB(S.zc)) / (S.yS(z) - S.yB(S.zc)), 0, 1), 2.4)) + (D.trim ? .018 : .004)), y + y0, z]); } if (P.length > 4) (D.trim ? tr : pa).push([tube(P, D.trim ? .036 : .015, 36), D.trim ? '#1f2224' : color]); }
        tr.push([rbox(.07, .07, spec.wb - S.aF - S.aR - .06, .025, q * (S.hw * .915), spec.clear + .06 + y0, (S.WF - S.aF + S.WR + S.aR) / 2), '#141617']);
        if (!D.van) for (const e of [0]) { const zc = D.cowl + .06; tr.push([tube([[q * .12 - .3, S.yT(zc) + .012 + y0, zc], [q * .12 + .02, S.yT(zc - .06) + .02 + y0, zc - .06], [q * .12 + .34, S.yT(zc - .1) + .022 + y0, zc - .11]], .008, 10, 5), '#0c0d0e']); }
      }
      tr.push([rbox(S.wz(S.zf - .2) * 1.72, .03, .2, .012, 0, S.yB(S.zf - .2) + .005 + y0, S.zf - .3), '#101214']); if (!D.trim) { tr.push([rbox(S.hw * 1.3, .05, .2, .02, 0, S.yB(S.zr + .12) + .01 + y0, S.zr + .16), '#101214']); for (let i = -2; i <= 2; i++) tr.push([rbox(.014, .1, .24, .005, i * .19, S.yB(S.zr + .12) - .02 + y0, S.zr + .16), '#101214']); }
      const az = D.rb ? D.rb[0] - .02 : S.zr + .5; tr.push([rbox(.035, .055, .15, .016, 0, S.yT(az) + .03 + y0, az), '#121416']); }
    if (D.wing) { for (const q of [-1, 1]) { tr.push([box(.03, .2, .16, q * .55, .98 + y0, -1.78, -.2), '#101214'], [box(.02, .13, .34, q * .88, 1.1 + y0, -1.84), '#101214']); } tr.push([box(1.76, .025, .3, 0, 1.09 + y0, -1.84, .12), '#101214'], [rbox(S.wz(S.zf - .3) * 1.8, .02, .2, .008, 0, S.yB(S.zf - .3) - .005 + y0, S.zf - .37), '#101214']); }
    if (D.lip) { const w = S.wS(S.zr + .15) * 1.7; pa.push([rbox(w, .026, .18, .012, 0, S.yT(S.zr + .1) + .045 + y0, S.zr + .13, .22), color]); }
    if (D.rack) {
      const Y = 2.03 + y0; for (const q of [-1, 1]) { tr.push([cyl(.02, .02, 1.95, 6, q * .68, Y, -.95, 'z'), '#17191b']); for (const z of [-.05, -.95, -1.85]) tr.push([box(.03, .12, .04, q * .68, Y - .06, z), '#17191b']); } for (let i = 0; i < 9; i++) tr.push([box(1.34, .02, .045, 0, Y, -.02 - i * .235), '#17191b']);
      tr.push([rbox(.85, .26, .5, .04, .15, Y + .14, -.75), '#6f6240'], [rbox(.34, .3, .44, .05, -.42, Y + .16, -1.45), '#8a2a1a']); for (const x of [-.45, -.15, .15, .45]) tr.push([cyl(.07, .075, .07, 14, x, Y + .07, .06, 'z'), '#0e0f10'], [cyl(.062, .062, .075, 14, x, Y + .07, .062, 'z'), '#f3efd8']);
      const zf = S.zf + .1, yb = .62 + y0; tr.push([rbox(1.66, .2, .16, .045, 0, yb, zf - .06), '#1b1d1f']); for (const q of [-1, 1]) tr.push([cyl(.028, .028, .5, 8, q * .3, yb + .3, zf), '#1b1d1f']); tr.push([cyl(.028, .028, .62, 8, 0, yb + .55, zf, 'x'), '#1b1d1f'], [cyl(.045, .045, 1.05, 8, -S.hw * .93, 1.55 + y0, .62), '#17191b'], [box(.1, .12, .13, -S.hw * .93, 2.1 + y0, .64), '#17191b']);
      const [a, b] = wheelGeo(.4, .24, 6, 1); a.rotateY(Math.PI / 2).translate(0, 1.32 + y0, S.zr - .16); b.rotateY(Math.PI / 2).translate(0, 1.32 + y0, S.zr - .16); g.add(new THREE.Mesh(a, mats.rubber), new THREE.Mesh(b, mats.metal));
    }
    if (D.trim && !D.rack) for (const q of [-1, 1]) tr.push([box(.03, .09, 2.9, q * (S.hw - .005), .62 + y0, -.1), '#25282a']);
    const mt = new THREE.Mesh(merge(tr), mats.trim), mm = new THREE.Mesh(merge(me), mats.metal); mt.castShadow = true; g.add(mt, mm); extra.push(mt, mm); if (pa.length) { const m = new THREE.Mesh(merge(pa), lack); m.castShadow = true; g.add(m); extra.push(m); }
    const blur = new THREE.MeshStandardMaterial({ map: blurTex(), transparent: true, opacity: 0, roughness: .35, metalness: .6, depthWrite: false });
    const wheels = []; for (let i = 0; i < 4; i++) { const f = i < 2, R = f ? spec.rF : spec.rR, w = { kolibri: .2, falke: f ? .23 : .26, orkan: f ? .25 : .32, bison: .28, baron: .25, packer: .22 }[spec.id], lo = size <= 512, key = f + spec.id + lo, [a, b, wr, wh] = wcache[key] ??= wheelGeo(R, w, D.rim, spec.id === 'bison', lo); const W = new THREE.Group(), sp = new THREE.Group(); const t = new THREE.Mesh(a, mats.rubber), r = new THREE.Mesh(b, mats.metal); t.castShadow = r.castShadow = true; const bd = new THREE.Mesh(blurGeo, blur); bd.scale.set(1, wr * .985, wr * .985); bd.position.x = wh * .86; bd.renderOrder = 3; bd.visible = false; sp.add(t, r, bd); if (i % 2) sp.rotation.y = Math.PI; W.add(sp); W.userData = { sp, rim: r, bd, flip: i % 2 ? -1 : 1 }; g.add(W); wheels.push(W); }
    // Alles außer Rädern und Cockpit hängt am weichen Gitter
    const soft = new Blech.Soft(spec, S), copy = new Map(); for (const m of g.children) if (m.isMesh) { const q = m.material, own = q === mat || q === glass; if (!copy.has(q)) copy.set(q, Blech.wrap(q, soft, own, own ? '.022' : '.008')); m.material = copy.get(q); if (m.castShadow) m.customDepthMaterial = soft.depth; }
    const it = interior(spec, S, color); g.add(it.g); it.g.visible = false;
    g.traverse(m => { if (m.isMesh) { m.layers.set(2); if (m !== body && !m.material.transparent) m.receiveShadow = true; } }); body.receiveShadow = true;
    const spin = (om, dt) => { const k = smooth(.35, 1.1, Math.abs(om) * dt), q = blur.opacity = k; for (const W of wheels) { W.userData.bd.visible = q > .02; W.userData.rim.visible = q < .97; } };
    return { g, soft, body, under, extra, wheels, u, S, spin, inner: it, mats: [mat], dispose() { soft.dispose(); sh.nm.dispose(); glass?.dispose(); blur.dispose(); sh.map.dispose(); sh.rm.dispose(); sh.em.dispose(); mat.dispose(); bg.dispose(); ug.dispose(); it.tex.dispose(); } };
  }
  const blurGeo = new THREE.CircleGeometry(1, 40).rotateY(Math.PI / 2);
  const wcache = {}, s2 = s => s.id === 'kolibri' ? [-.5] : [-.62, .62];

  // Kabine, wie man sie von außen durch die Scheiben sieht: Sitze, Armaturenbrett, Lenkrad, Boden
  function cabin(s, S) {
    const D = S.D, y0 = -s.cgH, c = D.cowl, w = S.wS(c) * .9, ry = S.yT(D.rf) + y0, ez = Math.min(D.rf - .52, c - 1.12), L = [], base = Math.max(s.clear + .12 + y0, ry - 1.18), seat = (x, z, W) => { const top = Math.min(ry - .2, S.yT(z - .3) + y0 - .24), h = top - base - .3; L.push([rbox(W, .16, .52, .06, x, base + .26, z + .28), '#1b1d20'], [rbox(W, h, .15, .06, x, base + .3 + h / 2, z - .04, -.2), '#1f2225'], [rbox(W * .55, .17, .1, .045, x, top + .02, z - .16, -.15), '#17191b'], [rbox(W * .5, h * .7, .02, .01, x, base + .34 + h / 2, z + .045, -.2), '#3a3e42']); };
    for (const q of [-1, 1]) seat(q * w * .46, ez - .12, Math.min(.5, w * .72)); if (!D.van && !D.scoop && ez - .95 > S.zr + .5) seat(0, ez - .95, w * 1.5);
    L.push([rbox(w * 1.96, .2, .42, .08, 0, S.yS(c) + y0 - .13, c - .22), '#15171a'], [rbox(w * 1.9, .03, S.zf * 0 + (c - (D.van ? -.4 : D.win[0])) * .98, .01, 0, base + .02, (c + (D.van ? -.4 : D.win[0])) / 2), '#0d0e0f'], [rbox(.2, .22, .8, .05, 0, base + .2, ez + .35), '#17191c']); const g = new THREE.TorusGeometry(.18, .017, 10, 30).rotateX(.38 + Math.PI).translate(w * .46, S.yS(c) + y0 - .06, c - .62); L.push([g, '#0e0f10'], [rbox(.12, .1, .05, .03, w * .46, S.yS(c) + y0 - .06, c - .62), '#17191b']);
    if (D.van) L.push([rbox(w * 1.7, S.yT(-.45) + y0 - base - .1, .05, .01, 0, (S.yT(-.45) + y0 - .1 + base) / 2, -.45), '#34383b']); return merge(L);
  }

  // Innenraum für die Cockpit-Ansicht
  function interior(s, S, color) {
    const D = S.D, g = new THREE.Group(), y0 = -s.cgH, c = D.cowl, by = S.yS(c) + y0, w = S.wS(c) * .93, rf = D.rf, ry = S.yT(rf) + y0 - .05, wt = S.wTop(rf) - .04, L = [], dk = '#1d2023';
    const ex = w * .42, ez = lerp(c, rf, 1) - .52, ey = ry - .16; // Augpunkt links
    const bar = (a, b, r, col) => { const d = new THREE.Vector3().subVectors(b, a), G = new THREE.BoxGeometry(r, d.length(), r * 1.5); G.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); G.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); L.push([G, col]); };
    const V = (x, y, z) => new THREE.Vector3(x, y, z); for (const q of [-1, 1]) { bar(V(q * w, by, c), V(q * wt, ry, rf), .06, '#202326'); bar(V(q * w * 1.02, by - .02, c), V(q * w * 1.02, by - .02, rf - 1.4), .08, '#2a2d30'); bar(V(q * wt, ry, rf), V(q * wt, ry, rf - 1.4), .07, '#202326'); bar(V(q * wt, ry, rf - 1.0), V(q * w, by, rf - 1.05), .09, '#202326'); }
    L.push([box(wt * 2 + .1, .04, 1.5, 0, ry + .04, rf - .74), '#4a4d50'], [rbox(w * 2, .18, .46, .06, 0, by - .1, c - .2), dk], [rbox(w * 2, .3, .2, .05, 0, by - .3, c - .42), '#15171a'], [rbox(.52, .12, .24, .05, ex, by - .01, c - .36, -.15), '#101214'], [rbox(.3, .19, .03, .012, 0, by + .02, c - .44, -.2), '#0a0b0c'], [rbox(.24, .07, .05, .022, 0, ry - .07, rf - .02), '#101214']); for (const x of [-w * .82, -.24, .24, w * .82]) { L.push([rbox(.13, .075, .03, .014, x, by - .16, c - .525), '#0b0c0d']); for (let i = 0; i < 4; i++) L.push([box(.115, .004, .012, x, by - .185 + i * .017, c - .538), '#3a3e42']); }
    for (const q of [-1, 1]) L.push([box(.05, .42, 1.6, q * w * 1.01, by - .26, rf - .55), '#24272a']);
    const m = new THREE.Mesh(merge(L), mats.trim); g.add(m);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; const dash = new THREE.Mesh(new THREE.PlaneGeometry(.34, .15), new THREE.MeshBasicMaterial({ map: tex })); dash.position.set(ex, by + .0, c - .5); dash.rotation.set(-.25, Math.PI, 0, 'YXZ'); dash.rotation.y = Math.PI; dash.rotation.x = .25; g.add(dash);
    const wh = new THREE.Group(), ws = []; ws.push([new THREE.TorusGeometry(.18, .017, 8, 36), '#141618'], [cyl(.055, .06, .05, 18, 0, 0, 0, 'z'), '#1b1e20']); for (const a of [0, Math.PI, -Math.PI / 2]) ws.push([box(.15, .03, .018, .1, 0, 0).rotateZ(a), '#2b2f32']); ws.push([box(.03, .025, .02, 0, .18, .004), '#c3261f']); const wm = new THREE.Mesh(merge(ws), mats.trim); wh.add(wm); wh.position.set(ex, by - .06, c - .66); wh.rotation.x = .38; g.add(wh);
    return { g, dash: dash.material, wheel: wm, tex, cv, eye: [ex, ey, Math.min(ez, c - 1.12)] };
  }
  return { build, shape, merge, box, rbox, cyl, mats, seg(n) { SEG = n; } };
})();
