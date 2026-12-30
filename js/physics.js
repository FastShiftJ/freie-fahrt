// Fahrphysik: starrer Körper, vier Radaufhängungen, Reifen mit kombiniertem Schlupf,
// Motor, Kupplung, Getriebe und Differenziale. Läuft mit festen 480 Hz.
const Physics = (() => {
  const { clamp, lerp, smooth, T } = World;
  const DT = 1 / 480, G = 9.81;
  //           Haftung, Spitzenschlupf-Faktor, Abfall C, Rollwiderstand, Unebenheit
  const SURF = {
    [T.GRASS]: [.62, 2.0, 1.15, .045, .028], [T.ROCK]: [.8, 1.4, 1.25, .025, .05], [T.SAND]: [.52, 2.8, 1.05, .1, .02],
    [T.SNOW]: [.34, 1.6, 1.12, .035, .015], [T.DIRT]: [.66, 2.0, 1.12, .035, .03], [T.ASPHALT]: [1.03, 1, 1.4, .012, 0],
    [T.GRAVEL]: [.68, 2.0, 1.1, .024, .014], [T.CONCRETE]: [1.02, 1, 1.4, .012, .002], [T.WOOD]: [.92, 1.1, 1.35, .013, 0],
  };
  const wetMul = t => t === T.ASPHALT || t === T.CONCRETE || t === T.WOOD ? .68 : t === T.SNOW ? .9 : .82;

  function curve(c, rpm) { // [[rpm, Nm], ...]
    if (rpm <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (rpm <= c[i][0]) return lerp(c[i - 1][1], c[i][1], (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0])); return c[c.length - 1][1];
  }

  class Vehicle {
    constructor(spec) {
      this.s = spec; this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.R = new Float64Array(9);
      const s = spec, L = s.wb, f = s.cgF; // cgF: Gewichtsanteil vorn
      this.wheels = [0, 1, 2, 3].map(i => {
        const front = i < 2, side = i % 2 ? -1 : 1, share = (front ? f : 1 - f) * s.mass / 2, w0 = (front ? s.freqF : s.freqR) * 2 * Math.PI;
        const k = share * w0 * w0, c = 2 * share * w0;
        return { i, front, side, x: side * (front ? s.trF : s.trR) / 2, z: front ? L * (1 - f) : -L * f, R: front ? s.rF : s.rR, k, cb: c * s.damp * .75, cr: c * s.damp * 1.25, travel: s.travel, sag: share * G / k, Fz0: share * G,
          I: s.Iw ?? 1.1, om: 0, rot: 0, c: 0, cp: 0, ux: 0, uy: 0, steer: 0, Fz: 0, Fx: 0, Fy: 0, rho: 0, sx: 0, sy: 0, vx: 0, on: false, surf: 0, cx: 0, cy: 0, cz: 0, nx: 0, ny: 1, nz: 0, driven: front ? s.awd > 0 : s.awd < 1, abs: 0 };
      });
      // Aufhängungspunkt so, dass das Auto im Stand auf seiner Soll-Höhe liegt (Nullpunkt = Schwerpunkt)
      for (const w of this.wheels) w.y = w.R + s.travel - Math.min(w.sag, s.travel * .7) - s.cgH;
      const X = s.wid / 2, Y0 = s.clear - s.cgH, Y1 = s.hgt - s.cgH, zf = s.noseZ, zr = s.tailZ, ym = s.belt - s.cgH;
      this.hits = []; this.cc = null; this.hull = []; for (const sx of [-1, 1]) {
        this.hull.push([sx * X * .86, Y0 + .06, zf - .05], [sx * X * .86, Y0 + .08, zr + .05], [sx * X * .95, Y0, 0], [sx * X, ym - .1, zf - .3], [sx * X, ym - .05, zr + .2], [sx * X * .72, Y1, s.roofZ[0]], [sx * X * .72, Y1, s.roofZ[1]], [sx * X, ym, 0]);
      }
      this.hull.push([0, Y0 + .02, 0]);
      this.per = []; for (const sx of [-1, -.5, 0, .5, 1]) this.per.push([sx * X * (Math.abs(sx) === 1 ? .9 : 1), zf], [sx * X * (Math.abs(sx) === 1 ? .9 : 1), zr]); for (let i = 1; i < 6; i++) for (const sx of [-1, 1]) this.per.push([sx * X, lerp(zr, zf, i / 6)]);
      this.box = { hx: X, zf, zr, y0: Y0, y1: Y1 };
      const m = s.mass, a = s.wid, b = s.hgt * .9, c = zf - zr; this.Ii = [12 / (m * (b * b + c * c)) / (s.iMul ?? 1), 12 / (m * (a * a + c * c)) / (s.iMul ?? 1), 12 / (m * (a * a + b * b)) / 1.15]; this.im = 1 / m;
      this.in = { thr: 0, brk: 0, steer: 0, hand: 0 }; this.ctl = { thr: 0, brk: 0, steer: 0 };
      this.gear = 1; this.rpm = s.idle; this.we = s.idle * Math.PI / 30; this.shift = 0; this.auto = true; this.boost = 0; this.revHold = 0; this.lastShift = 9;
      this.as = { abs: true, tc: true, esc: true, help: true }; this.act = { abs: 0, tc: 0, esc: 0 };
      this.hit = 0; this.hitV = [0, 0, 0]; this.hitP = [0, 0, 0]; this.scrape = 0; this.air = 0; this.gx = this.gz = 0; this.wet = 0; this.engine = true; this.water = 0; this.near = []; this.dyn = []; this.pv = [0, 0, 0]; this.speed = 0; this.vf = 0; this.vl = 0; this.load = 0; this.cut = 0;
      this.mat();
    }
    mat() {
      const [x, y, z, w] = this.q, R = this.R;
      R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y + z * w); R[2] = 2 * (x * z - y * w);
      R[3] = 2 * (x * y - z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z + x * w);
      R[6] = 2 * (x * z + y * w); R[7] = 2 * (y * z - x * w); R[8] = 1 - 2 * (x * x + y * y);
    }
    place(x, z, rot, y) {
      const g = World.ground(x, z, y ?? 1e9).h; this.p = [x, g + this.s.cgH + .12, z];
      // an Hang ausrichten
      const L = this.s.wb / 2, sn = Math.sin(rot), cs = Math.cos(rot), yr = y ?? 1e9, pitch = -Math.atan2(World.ground(x + sn * L, z + cs * L, yr).h - World.ground(x - sn * L, z - cs * L, yr).h, this.s.wb), roll = Math.atan2(World.ground(x + cs * .8, z - sn * .8, yr).h - World.ground(x - cs * .8, z + sn * .8, yr).h, 1.6);
      const a = [0, Math.sin(rot / 2), 0, Math.cos(rot / 2)], b = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)], c = [0, 0, Math.sin(roll / 2), Math.cos(roll / 2)];
      this.q = qmul(qmul(a, b), c); this.v = [0, 0, 0]; this.w = [0, 0, 0]; for (const w of this.wheels) { w.om = w.ux = w.uy = 0; w.c = w.cp = w.sag; }
      this.gear = 1; this.shift = 0; this.engine = true; this.we = this.s.idle * Math.PI / 30; this.hit = 0; this.water = 0; this.pv = [0, 0, 0]; this.mat();
    }
    // r: Hebelarm, J: Impuls
    impulse(rx, ry, rz, jx, jy, jz) {
      this.v[0] += jx * this.im; this.v[1] += jy * this.im; this.v[2] += jz * this.im; this.torque(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
    }
    torque(tx, ty, tz) {
      const R = this.R, I = this.Ii, a = (R[0] * tx + R[1] * ty + R[2] * tz) * I[0], b = (R[3] * tx + R[4] * ty + R[5] * tz) * I[1], c = (R[6] * tx + R[7] * ty + R[8] * tz) * I[2];
      this.w[0] += R[0] * a + R[3] * b + R[6] * c; this.w[1] += R[1] * a + R[4] * b + R[7] * c; this.w[2] += R[2] * a + R[5] * b + R[8] * c;
    }
    invMass(rx, ry, rz, nx, ny, nz) {
      const tx = ry * nz - rz * ny, ty = rz * nx - rx * nz, tz = rx * ny - ry * nx, R = this.R, I = this.Ii;
      const a = R[0] * tx + R[1] * ty + R[2] * tz, b = R[3] * tx + R[4] * ty + R[5] * tz, c = R[6] * tx + R[7] * ty + R[8] * tz;
      return this.im + a * a * I[0] + b * b * I[1] + c * c * I[2];
    }
    // Kontakt lösen; b = optionales zweites Fahrzeug in der Ebene {x,z,vx,vz,w,m,I}
    contact(px, py, pz, nx, ny, nz, pen, mu, rest, b) {
      const rx = px - this.p[0], ry = py - this.p[1], rz = pz - this.p[2], v = this.v, w = this.w;
      let vx = v[0] + w[1] * rz - w[2] * ry, vy = v[1] + w[2] * rx - w[0] * rz, vz = v[2] + w[0] * ry - w[1] * rx, k = this.invMass(rx, ry, rz, nx, ny, nz), bx, bz;
      if (b) { bx = px - b.x; bz = pz - b.z; vx -= b.vx + b.w * bz; vz -= b.vz - b.w * bx; const c = bz * nx - bx * nz; k += 1 / b.m + c * c / b.I; }
      const vn = vx * nx + vy * ny + vz * nz, bias = Math.min(pen * 14, 2.2);
      if (vn > bias) return;
      const j = ((vn < -1.2 ? -vn * rest : 0) + bias - vn) / k; let tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz; const vt = Math.hypot(tx, ty, tz); let f = 0;
      if (vt > 1e-4) { tx /= vt; ty /= vt; tz /= vt; f = Math.min(mu * j, vt / this.invMass(rx, ry, rz, tx, ty, tz) * .8); }
      const jx = nx * j - tx * f, jy = ny * j - ty * f, jz = nz * j - tz * f; this.impulse(rx, ry, rz, jx, jy, jz);
      if (b) { b.vx -= jx / b.m; b.vz -= jz / b.m; b.w -= (bz * jx - bx * jz) / b.I; b.hit = Math.max(b.hit || 0, j / b.m); }
      if (vn < -1.6 && this.hits.length < 24) this.hits.push({ P: [px, py, pz], n: [nx, ny, nz], v: -vn, c: this.cc, b, p: this.p.slice(), R: this.R.slice() }); if (-vn > this.hit) { this.hit = -vn; this.hitP = [px, py, pz]; } if (vt > 2) this.scrape = Math.max(this.scrape, Math.min(1, vt / 20)); this.scP = [px, py, pz];
    }

    step(dt) { // dt = Bildzeit; Aufruf mit Vielfachen von DT
      const v = this.v; this.near = World.collidersNear(this.p[0], this.p[2], 6 + Math.hypot(v[0], v[2]) * dt).slice();
      this.scrape *= .8; const n = Math.max(1, Math.round(dt / DT)); const v0 = v.slice();
      for (let i = 0; i < n; i++) this.sub(DT);
      const R = this.R, a = [0, 1, 2].map(i => (v[i] - v0[i]) / (n * DT)); this.gx = lerp(this.gx, (a[0] * R[0] + a[1] * R[1] + a[2] * R[2]) / G, .15); this.gz = lerp(this.gz, (a[0] * R[6] + a[1] * R[7] + a[2] * R[8]) / G, .15);
    }

    sub(dt) {
      const s = this.s, R = this.R, p = this.p, v = this.v, W = this.wheels; this.mat();
      const Ux = R[3], Uy = R[4], Uz = R[5], Fx = R[6], Fy = R[7], Fz = R[8], Lx = R[0], Ly = R[1], Lz = R[2];
      const vf = v[0] * Fx + v[1] * Fy + v[2] * Fz, vl = v[0] * Lx + v[1] * Ly + v[2] * Lz, sp = Math.hypot(v[0], v[1], v[2]); this.vf = vf; this.vl = vl; this.speed = sp;
      // ---------- Lenkung ----------
      const I = this.in, C = this.ctl, L = s.wb, av = Math.abs(vf);
      let lim = Math.min(s.lock, 1.25 * G * L / Math.max(av * av, 1) + .13 * (this.as.help ? 1 : 1.5)), bias = 0;
      if (this.as.help && vf > 5) { const beta = Math.atan2(vl + this.w[1] * W[0].z, vf); bias = clamp(beta * .62, -.5, .5); }
      const tgt = clamp(I.steer * lim + bias, -s.lock, s.lock), rate = I.direct ? 14 : lerp(3.4, 2.1, Math.min(1, av / 45)), ds = clamp(tgt - C.steer, -rate * dt, rate * dt); C.steer += ds;
      const st = C.steer, tn = Math.tan(st); if (Math.abs(tn) > 1e-4) { const r = L / tn; W[0].steer = Math.atan(L / (r - W[0].x)); W[1].steer = Math.atan(L / (r - W[1].x)); } else W[0].steer = W[1].steer = st;
      C.thr += clamp(I.thr - C.thr, -8 * dt, 5 * dt); C.brk += clamp(I.brk - C.brk, -10 * dt, 6 * dt);

      // ---------- Kräfte am Aufbau ----------
      v[1] -= G * dt; const drag = .6 * s.cda * sp * dt * this.im; v[0] -= v[0] * drag; v[1] -= v[1] * drag; v[2] -= v[2] * drag;
      if (s.cla) { const dn = .6 * s.cla * vf * vf * dt; this.impulse(Fx * W[0].z, Fy * W[0].z, Fz * W[0].z, -Ux * dn * .44, -Uy * dn * .44, -Uz * dn * .44); this.impulse(Fx * W[2].z, Fy * W[2].z, Fz * W[2].z, -Ux * dn * .56, -Uy * dn * .56, -Uz * dn * .56); }
      const sub = clamp((0.3 - (p[1] - s.cgH)) / 1.4, 0, 1); this.water = sub;
      if (sub > 0) { const k = Math.exp(-dt * 2.4 * sub); v[0] *= k; v[1] = v[1] * k + G * dt * sub * .8; v[2] *= k; this.w[0] *= k; this.w[1] *= k; this.w[2] *= k; if (sub > .75) this.engine = false; }

      // ---------- Federung ----------
      let ground = 0; const wx = this.w;
      for (const w of W) {
        const ax = p[0] + Lx * w.x + Ux * w.y + Fx * w.z, ay = p[1] + Ly * w.x + Uy * w.y + Fy * w.z, az = p[2] + Lz * w.x + Uz * w.y + Fz * w.z;
        const hx = ax - Ux * w.travel, hy = ay - Uy * w.travel, hz = az - Uz * w.travel; w.on = false; w.Fz = 0;
        if (Uy < .15) { w.cp = w.c; w.c = Math.max(0, w.c - 4 * dt); continue; }
        const cs = Math.cos(w.steer), sn = Math.sin(w.steer), wfx = Fx * cs + Lx * sn, wfz = Fz * cs + Lz * sn, yR = hy + w.R * .5;
        let top = -1e9, gh = 0, surf = 0, nh = 0, fh = 0, bh = 0;
        for (let k = -2; k <= 2; k++) {
          const o = k * w.R * .42, g = World.ground(hx + wfx * o, hz + wfz * o, yR), y = g.h + Math.sqrt(w.R * w.R - o * o); let h = g.h;
          if (k === 0) { surf = g.t; gh = h; } if (k === 1) fh = h; if (k === -1) bh = h; if (y > top) top = y;
        }
        const S = SURF[surf], b = S[4]; if (b) top += b * (World.noise(hx * 1.7, hz * 1.7) + .5 * World.noise(hx * 4.1, hz * 4.1)) * Math.min(1, sp / 3);
        w.cp = w.c; const c = (top - hy) / Uy; if (c <= 0) { w.c = Math.max(0, w.c - 5 * dt); w.hubY = w.c; continue; }
        w.c = Math.min(c, w.travel + .22);
        const lh = World.ground(hx + wfz * .3, hz - wfx * .3, yR).h, dF = clamp((fh - bh) / (w.R * .84), -1.2, 1.2), dL = clamp((lh - gh) / .3, -1.2, 1.2);
        let nx = -(dF * wfx + dL * wfz), nz = -(dF * wfz - dL * wfx), ny = 1; const nl = Math.hypot(nx, ny, nz); w.nx = nx / nl; w.ny = 1 / nl; w.nz = nz / nl;
        w.on = true; w.surf = surf; w.cx = hx + Ux * w.c; w.cz = hz + Uz * w.c; w.cy = gh; w.hy = hy + Uy * w.c;
        ground++;
      }
      this.air = ground ? 0 : this.air + dt;
      for (const w of W) if (w.on) {
        const o = W[w.i ^ 1], cd = clamp((w.c - w.cp) / dt, -3.5, 3.5);
        let F = w.k * w.c + (cd > 0 ? w.cb : w.cr) * cd + (w.front ? s.arbF : s.arbR) * (w.c - o.c); const bs = w.c - w.travel * .86; if (bs > 0) F += w.k * 9 * bs + w.cb * 2.2 * Math.max(0, cd) * Math.min(1, bs / .03);
        w.Fz = clamp(F, 0, w.Fz0 * 9);
      }

      // ---------- Assistenten ----------
      const drv = W.filter(w => w.driven); let thr = C.thr, tc = 0;
      if (this.as.tc) { let m = 0; for (const w of drv) if (w.on) m = Math.max(m, w.kap); const lim = SURF[drv[0].surf][1] * .13 + (av < 6 ? .25 : 0); if (m > lim && C.thr > 0) tc = clamp((m - lim) * 5, 0, .92); }
      this.tcF = lerp(this.tcF || 0, tc, .12); thr *= 1 - this.tcF; this.act.tc = Math.max(this.act.tc - dt * 4, this.tcF > .12 ? 1 : 0);
      let yb = 0; if (this.as.esc && vf > 7 && !I.hand && ground > 2) {
        const want = clamp(vf * Math.tan(st) / (L + .0024 * L * vf * vf), -.95 * G / vf, .95 * G / vf), err = this.w[1] * Uy - want, be = Math.atan2(vl, vf);
        if (Math.abs(err) > .16 + 1.5 / (vf + 5) || Math.abs(be) > .16) yb = clamp(err * 1.5 + (Math.abs(be) > .16 ? -be * 1.2 : 0), -1, 1);
      }
      if (yb) { thr *= .35; this.act.esc = 1; } else this.act.esc = Math.max(0, this.act.esc - dt * 4);

      // ---------- Antrieb ----------
      const r = this.gear === 0 ? 0 : this.gear < 0 ? -s.rev * s.final : s.gears[this.gear - 1] * s.final; let wd = 0, wt = 0; for (const w of drv) { const k = w.front ? s.awd / 2 : (1 - s.awd) / 2; wd += w.om * k; wt += w.I / k * k; }
      this.lastShift += dt; if (this.shift > 0) { this.shift -= dt; if (this.shift <= 0) { this.gear = this.nextGear; this.lastShift = 0; } }
      const rpm = this.we * 30 / Math.PI; let cl = this.shift > 0 || !r ? 0 : 1; const wg = wd * r;
      if (this.engine && cl) { const launch = s.idle * 1.15 * Math.PI / 30; if (wg < launch * 1.2) cl = clamp((this.we - s.idle * .92 * Math.PI / 30) / (s.launch * Math.PI / 30), 0, 1) * (thr > .02 ? 1 : .12); }
      if (I.hand > .5 && !s.keepHand && this.gear > 0 && s.awd < 1) cl *= .0;
      if (rpm > s.red) this.cut = .045; this.cut -= dt; const on = this.engine && this.cut <= 0;
      this.boost = lerp(this.boost, thr * clamp((rpm - 1200) / 2000, 0, 1), dt * (thr > this.boost ? 3 : 9)); const tb = s.turbo ? 1 - s.turbo + s.turbo * this.boost : 1, tShift = this.shift > 0 ? .15 : 1;
      let Te = on ? curve(s.torque, rpm) * thr * tShift * tb : 0; Te -= (s.fric ?? 18) + rpm * (s.fricV ?? .0085); if (this.engine && rpm < s.idle) Te += (s.idle - rpm) * .35 + (s.fric ?? 18) + 8;
      this.load = lerp(this.load, on ? thr * tShift : 0, .05);
      const Ie = s.Ie ?? .16; this.we += Te / Ie * dt; let Tc = 0;
      if (cl > 0) { const Ig = drv.length * drv[0].I / (r * r), J = (this.we - wg) / (1 / Ie + 1 / Ig), mx = (s.clutch ?? s.peak * 2.2) * cl; Tc = clamp(J / dt * .5, -mx, mx); this.we -= Tc / Ie * dt; }
      if (this.we < 0) this.we = 0; this.rpm = this.we * 30 / Math.PI; const Tw = Tc * r;
      for (const w of W) w.T = 0; for (const w of drv) w.T = Tw * (w.front ? s.awd / 2 : (1 - s.awd) / 2);
      const lock = (a, b, pre, fac) => { const m = pre + Math.abs(a.T + b.T) * fac, J = clamp((a.om - b.om) * a.I / 2 / dt * .4, -m, m); a.T -= J; b.T += J; };
      if (s.awd > 0) lock(W[0], W[1], s.lsdF?.[0] ?? 15, s.lsdF?.[1] ?? .08); if (s.awd < 1) lock(W[2], W[3], s.lsdR?.[0] ?? 20, s.lsdR?.[1] ?? .1);
      if (s.awd > 0 && s.awd < 1 && s.center) { const a = (W[0].om + W[1].om - W[2].om - W[3].om) / 2, J = clamp(a * W[0].I / dt * .2, -s.center, s.center); W[0].T -= J / 2; W[1].T -= J / 2; W[2].T += J / 2; W[3].T += J / 2; }

      // ---------- Reifen ----------
      let anyAbs = 0; const wet = this.wet;
      for (const w of W) {
        let bt = C.brk * s.brake * (w.front ? s.bias : 1 - s.bias) / 2; if (this.as.abs && w.on && C.brk > .1 && av > 2.5 && w.kap < -(.11 * SURF[w.surf][1])) { w.abs = Math.min(.96, w.abs + 14 * dt); anyAbs = 1; } else w.abs = Math.max(0, w.abs - 9 * dt); bt *= 1 - w.abs;
        if (yb && (w.side > 0 ? yb < 0 : yb > 0)) bt += Math.abs(yb) * s.brake * (w.front ? .22 : .06); if (!w.front) bt += I.hand * s.hand; if (!this.engine && sub) bt += 200;
        const om0 = w.om; let Tt = 0; w.Fx = w.Fy = 0;
        if (w.on && w.Fz > 0) {
          const S = SURF[w.surf], cs = Math.cos(w.steer), sn = Math.sin(w.steer), nx = w.nx, ny = w.ny, nz = w.nz; let fx = Fx * cs + Lx * sn, fy = Fy * cs + Ly * sn, fz = Fz * cs + Lz * sn; const d = fx * nx + fy * ny + fz * nz; fx -= nx * d; fy -= ny * d; fz -= nz * d; const l = 1 / Math.hypot(fx, fy, fz); fx *= l; fy *= l; fz *= l;
          const lx = ny * fz - nz * fy, ly = nz * fx - nx * fz, lz = nx * fy - ny * fx, rx = w.cx - p[0], ry = w.cy - p[1], rz = w.cz - p[2];
          const cvx = v[0] + wx[1] * rz - wx[2] * ry, cvy = v[1] + wx[2] * rx - wx[0] * rz, cvz = v[2] + wx[0] * ry - wx[1] * rx, vx = cvx * fx + cvy * fy + cvz * fz, vy = cvx * lx + cvy * ly + cvz * lz;
          const rm = w.om * w.R, sx = rm - vx, sy = -vy, ref = Math.max(Math.abs(vx), Math.abs(rm)), lX = .2, lY = .32, r1 = ref / lX + .5, r2 = Math.max(ref, Math.abs(vy) * .5) / lY + .5, e1 = Math.exp(-r1 * dt), e2 = Math.exp(-r2 * dt);
          w.ux = w.ux * e1 + sx * (1 - e1) / r1; w.uy = w.uy * e2 + sy * (1 - e2) / r2;
          const kp = s.kp * S[1], ap = s.ap * S[1], low = .012 / (1 + (ref / 2.5) ** 2); let a = (w.ux / lX + sx * low) / kp, b = (w.uy / lY + sy * low * 2) / ap, rho = Math.hypot(a, b); w.kap = w.ux / lX;
          if (rho > 14) { const k = 14 / rho; w.ux *= k; w.uy *= k; a *= k; b *= k; rho = 14; }
          const Cc = S[2], B = Math.tan(Math.PI / 2 / Cc), grip = S[0] * (wet ? lerp(1, wetMul(w.surf), wet) : 1) * (S[0] > .9 ? s.mu : s.muOff) * (w.front ? s.gF ?? 1 : s.gR ?? 1), mu = grip * clamp(1.05 - .055 * w.Fz / w.Fz0, .7, 1.05), F = mu * w.Fz * Math.sin(Cc * Math.atan(B * rho)), k = rho > 1e-6 ? F / rho : 0;
          w.Fx = a * k; w.Fy = b * k; w.rho = rho; w.sx = sx; w.sy = sy; w.vx = vx;
          let N = w.Fz, roll = 0; if (S[3] > .03) roll = -Math.sign(vx) * Math.min(Math.abs(vx), 1) * w.Fz * (S[3] * s.soft + .0015 * Math.abs(vx) * S[3] * 10);
          const jx = (nx * N + fx * (w.Fx + roll) + lx * w.Fy) * dt, jy = (ny * N + fy * (w.Fx + roll) + ly * w.Fy) * dt, jz = (nz * N + fz * (w.Fx + roll) + lz * w.Fy) * dt;
          this.impulse(rx + Ux * s.rc, ry + Uy * s.rc, rz + Uz * s.rc, jx, jy, jz); Tt = w.Fx * w.R; bt += S[3] < .03 ? w.Fz * S[3] * w.R : w.Fz * .012 * w.R;
        } else { w.rho = 0; w.sx = w.sy = 0; w.kap = 0; bt += 4; }
        w.om += (w.T - Tt) / w.I * dt; const db = bt / w.I * dt; w.om = Math.abs(w.om) <= db ? 0 : w.om - Math.sign(w.om) * db; w.rot += w.om * dt;
      }
      this.act.abs = Math.max(this.act.abs - dt * 4, anyAbs);

      // ---------- Karosserie gegen Boden und Hindernisse ----------
      const reach = this.box.zf + 1;
      for (const h of this.hull) {
        const x = p[0] + Lx * h[0] + Ux * h[1] + Fx * h[2], y = p[1] + Ly * h[0] + Uy * h[1] + Fy * h[2], z = p[2] + Lz * h[0] + Uz * h[1] + Fz * h[2], g = World.ground(x, z, y + .35), pen = g.h - y;
        if (pen > 0) { const gh = g.h, soft = g.t !== T.ASPHALT, a = World.ground(x + .35, z, y + .35).h - gh, b = World.ground(x, z + .35, y + .35).h - gh; let nx = -clamp(a / .35, -1, 1), nz = -clamp(b / .35, -1, 1); const l = Math.hypot(nx, 1, nz); this.contact(x, y, z, nx / l, 1 / l, nz / l, Math.min(pen, .3), soft ? .5 : .38, .12); }
      }
      const cy = p[1]; for (const c of this.near) { this.cc = c; this.collide(c, reach, cy, dt); } for (const c of this.dyn) { this.cc = c; this.collide(c, reach, cy, dt); } this.cc = null;

      // ---------- Integration ----------
      for (let i = 0; i < 3; i++) { p[i] += v[i] * dt; wx[i] = clamp(wx[i], -14, 14); }
      wx[0] *= .9996; wx[1] *= .9998; wx[2] *= .9996; const q = this.q, ox = wx[0] * dt / 2, oy = wx[1] * dt / 2, oz = wx[2] * dt / 2, [a, b, c, d] = q;
      q[0] += ox * d + oy * c - oz * b; q[1] += oy * d + oz * a - ox * c; q[2] += oz * d + ox * b - oy * a; q[3] += -ox * a - oy * b - oz * c; const ql = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= ql; q[1] *= ql; q[2] *= ql; q[3] *= ql;
    }

    collide(c, reach, cy, dt) {
      const p = this.p, R = this.R, B = this.box; const dx = c.x - p[0], dz = c.z - p[2], Rr = (c.r ?? c.hx + c.hz) + reach + 1.2; if (dx * dx + dz * dz > Rr * Rr) return; if (cy + B.y0 > c.y1 + .3 || cy + B.y1 < c.y0) return;
      const fl = Math.hypot(R[6], R[8]) || 1, fx = R[6] / fl, fz = R[8] / fl, lx = fz, lz = -fx, b = c.body; // Wagenachsen in der Ebene
      const pyAt = z => clamp(cy + R[7] * z, c.y0, c.y1);
      if (c.r !== undefined) {
        const u = dx * lx + dz * lz, w = dx * fx + dz * fz, qu = clamp(u, -B.hx, B.hx), qw = clamp(w, B.zr, B.zf); let du = qu - u, dw = qw - w, d = Math.hypot(du, dw); if (d >= c.r) return; const low = cy + R[7] * qw + B.y0; if (low > c.y1) return;
        let nu, nw, pen; if (d > 1e-4) { nu = du / d; nw = dw / d; pen = c.r - d; } else { const a = B.hx - Math.abs(u), e = Math.min(B.zf - w, w - B.zr); if (a < e) { nu = -Math.sign(u); nw = 0; pen = a + c.r; } else { nu = 0; nw = B.zf - w < w - B.zr ? -1 : 1; pen = e + c.r; } }
        this.contact(p[0] + lx * qu + fx * qw, Math.min(pyAt(qw), Math.max(low + .1, c.y1 - .1)), p[2] + lz * qu + fz * qw, lx * nu + fx * nw, 0, lz * nu + fz * nw, pen, .35, .15, b); return;
      }
      const cs = Math.cos(c.rot), sn = Math.sin(c.rot), hx = c.hx, hz = c.hz;
      for (const h of this.per) {
        const x = p[0] + lx * h[0] + fx * h[1], z = p[2] + lz * h[0] + fz * h[1], ex = x - c.x, ez = z - c.z, u = ex * cs - ez * sn, w = ex * sn + ez * cs, a = hx - Math.abs(u), e = hz - Math.abs(w); if (a <= 0 || e <= 0) continue; const y = cy + R[7] * h[1] + R[1] * h[0]; if (y + B.y0 > c.y1 || y + B.y1 < c.y0) continue;
        let nu = 0, nw = 0, pen; if (a < e || hz > hx * 6) { // dünne Planke: zur Seite des Schwerpunkts drücken
          nu = hz > hx * 6 && !b ? Math.sign((p[0] - c.x) * cs - (p[2] - c.z) * sn) || 1 : Math.sign(u) || 1; pen = hx - u * nu; } else { nw = Math.sign(w) || 1; pen = e; }
        this.contact(x, clamp(y, y + B.y0 + .15, c.y1), z, nu * cs + nw * sn, 0, -nu * sn + nw * cs, Math.min(pen, .4), c.kind === 'planke' ? .18 : .32, .12, b);
      }
      if (hz <= hx * 6) for (const su of [-1, 1]) for (const sw of [-1, 1]) { // Gebäudeecke im Wagen
        const x = c.x + cs * hx * su + sn * hz * sw, z = c.z - sn * hx * su + cs * hz * sw, ex = x - p[0], ez = z - p[2], u = ex * lx + ez * lz, w = ex * fx + ez * fz; if (Math.abs(u) >= B.hx || w <= B.zr || w >= B.zf) continue;
        const a = B.hx - Math.abs(u), e1 = B.zf - w, e2 = w - B.zr; if (cy + B.y0 > c.y1) continue; let nu = 0, nw = 0, pen; if (a < e1 && a < e2) { nu = -Math.sign(u); pen = a; } else if (e1 < e2) { nw = -1; pen = e1; } else { nw = 1; pen = e2; }
        this.contact(x, pyAt(w), z, lx * nu + fx * nw, 0, lz * nu + fz * nw, Math.min(pen, .4), .3, .12, b);
      }
    }

    // ---------- Getriebe ----------
    setGear(g) { if (g === this.gear && this.shift <= 0) return; if (this.shift > 0 && this.nextGear === g) return; this.nextGear = clamp(g, -1, this.s.gears.length); this.shift = this.s.shift; }
    // Eingaben: gas/bremse 0..1, lenk -1..1 (links positiv). Automatik: Bremse im Stand = Rückwärtsgang
    control(gas, brk, steer, hand, direct) {
      const I = this.in; I.steer = steer; I.hand = hand; I.direct = direct;
      if (!this.auto) { I.thr = gas; I.brk = brk; return; }
      const slow = Math.abs(this.vf) < 1.2, s = this.s;
      if (this.gear < 0) { I.thr = brk; I.brk = gas; if (gas > .1 && this.vf > -1.2 && this.shift <= 0) this.setGear(1); return; }
      I.thr = gas; I.brk = brk; if (brk > .1 && gas < .05 && slow && this.vf < .8) { this.setGear(-1); return; }
      if (this.gear === 0) this.setGear(1); if (this.shift > 0 || this.lastShift < .35) return;
      const rpm = this.rpm, up = lerp(s.shiftUp[0], s.shiftUp[1], I.thr), g = this.gear, W = this.wheels; let slip = 0; for (const w of W) if (w.driven) slip = Math.max(slip, w.on ? w.sx : 9);
      const road = Math.abs(this.vf) / W[2].R * s.final * 30 / Math.PI; // Drehzahl aus Fahrgeschwindigkeit
      if (g < s.gears.length && rpm > up && (road * s.gears[g - 1] > up * .82 || slip < 2)) this.setGear(g + 1);
      else if (g > 1) { const lower = road * s.gears[g - 2], dn = lerp(s.shiftUp[0] * .72, s.shiftUp[1] * .8, I.thr * I.thr); if (lower < dn * (road * s.gears[g - 1] < s.idle * 1.4 ? 9 : 1) && lower < s.red * .92) this.setGear(g - 1); }
    }
  }
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  return { Vehicle, SURF, DT };
})();
if (typeof module !== 'undefined') module.exports = Physics;
