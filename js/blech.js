// Weiche Karosserie, nur optisch: Jedes Auto steckt in einem Gitter aus 7 × 5 × 13 Knoten, die über Federn verbunden sind.
// Aufprälle stauchen das Gitter dauerhaft, danach schwingen gelockerte Teile nach. Die Grafikkarte verbiegt damit Blech,
// Glas und Anbauteile. Die Fahrphysik rechnet weiter mit dem starren Wagen.
const Blech = (() => {
  const { clamp, lerp, smooth } = World, NX = 7, NY = 5, NZ = 13, N = NX * NY * NZ, H = 1 / 120, opt = { k: 1 };
  const id = (x, y, z) => x + NX * (y + NY * z), BA = [], BB = [];
  for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1]]) for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const X = x + a, Y = y + b, Z = z + c; if (X < NX && Y >= 0 && Y < NY && Z >= 0 && Z < NZ) { BA.push(id(x, y, z)); BB.push(id(X, Y, Z)); } }
  const M = BA.length, cnt = new Float32Array(N); for (let i = 0; i < M; i++) { cnt[BA[i]]++; cnt[BB[i]]++; }
  const rnd = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

  // ---------- Shader ----------
  const VERT = `
    uniform highp sampler2D uBl;uniform vec3 uB0,uBs;uniform float uBk;varying float vBl;
    vec4 blech(vec3 p,inout vec3 n){
      if(uBk<.5)return vec4(0.);
      vec3 g=clamp((p-uB0)*uBs,vec3(0.),vec3(${NX - 1}.,${NY - 1}.,${NZ - 1}.)-.001),i=floor(g),f=g-i;ivec2 a=ivec2(int(i.x)+int(i.y)*${NX},int(i.z));
      vec4 A=texelFetch(uBl,a,0),B=texelFetch(uBl,a+ivec2(1,0),0),C=texelFetch(uBl,a+ivec2(${NX},0),0),D=texelFetch(uBl,a+ivec2(${NX + 1},0),0),E=texelFetch(uBl,a+ivec2(0,1),0),F=texelFetch(uBl,a+ivec2(1,1),0),G=texelFetch(uBl,a+ivec2(${NX},1),0),I=texelFetch(uBl,a+ivec2(${NX + 1},1),0);
      vec4 ab=mix(A,B,f.x),cd=mix(C,D,f.x),ef=mix(E,F,f.x),gi=mix(G,I,f.x),lo=mix(ab,cd,f.y),hi=mix(ef,gi,f.y),u=mix(lo,hi,f.z);
      vec3 dx=mix(mix(B-A,D-C,f.y),mix(F-E,I-G,f.y),f.z).xyz*uBs.x,dy=mix(cd-ab,gi-ef,f.z).xyz*uBs.y,dz=(hi-lo).xyz*uBs.z;
      // Knitterfalten: gefaltete Wellen, deren Höhe mit der Stauchung wächst
      float k=smoothstep(.06,.55,u.w)*BLK;vec3 k1=vec3(5.,2.,17.),k2=vec3(3.,11.,-13.),k3=vec3(15.,6.,4.),d1=vec3(.2,1.,.25),d2=vec3(1.,.1,.2),d3=vec3(0.,.55,1.);
      vec3 ph=vec3(dot(p,k1)+1.6*sin(p.x*4.1),dot(p,k2)+1.3*sin(p.z*5.3),dot(p,k3)+1.5*sin(p.y*6.7)),s=sin(ph),r=(abs(s)-.5)*k,c=sign(s)*cos(ph)*k;
      u.xyz+=d1*r.x+d2*r.y+d3*r.z;dx+=d1*c.x*k1.x+d2*c.y*k2.x+d3*c.z*k3.x;dy+=d1*c.x*k1.y+d2*c.y*k2.y+d3*c.z*k3.y;dz+=d1*c.x*k1.z+d2*c.y*k2.z+d3*c.z*k3.z;
      dx.x+=1.;dy.y+=1.;dz.z+=1.;vec3 m=cross(dy,dz)*n.x+cross(dz,dx)*n.y+cross(dx,dy)*n.z;if(dot(m,m)>1e-6)n=normalize(m);return u;
    }`;
  // Risse im Glas (x = Linie, y = Zufall je Scherbe) und Kratzer im Lack
  const FRAG = `
    varying float vBl;
    vec2 bH(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5);}
    vec2 riss(vec3 q){vec2 p=vec2(q.x+q.z*.8,q.y*1.4+q.z*.25)*7.5,i=floor(p),f=p-i,id=vec2(0.);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=g+bH(i+g)-f;float d=dot(o,o);if(d<a){b=a;a=d;id=i+g;}else if(d<b)b=d;}return vec2(1.-smoothstep(.0,.05,sqrt(b)-sqrt(a)),bH(id+7.).x);}
    float bN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bH(i).x,bH(i+vec2(1.,0.)).x,f.x),mix(bH(i+vec2(0.,1.)).x,bH(i+vec2(1.,1.)).x,f.x),f.y);}
    float kratz(vec3 q){float k=smoothstep(.12,.75,vBl);if(k<=0.)return 0.;vec2 p=vec2(q.x+q.y*.5,q.z+q.y*.3);float a=bN(p*3.1+4.),l=bN(vec2(p.x*7.+p.y*2.,p.y*95.)),m=bN(vec2(p.x*120.,p.y*6.+p.x*3.)),c=bN(p*38.)*.6+bN(p*90.)*.4;float z=k*(.35+a);return clamp(smoothstep(.93-z*.2,1.-z*.18,max(l,m))*.7+smoothstep(.97-z*.27,1.02-z*.27,c),0.,1.);}`;
  function patch(p, s, amp) {
    Object.assign(p.uniforms, s.u); p.vertexShader = Look.sub(p.vertexShader, { '#include <common>': `#include <common>\n#define BLK ${amp}\n${VERT}` });
    const lit = p.vertexShader.includes('#include <beginnormal_vertex>') && p.vertexShader.includes('#include <defaultnormal_vertex>') && !p.fragmentShader.includes('packDepthToRGBA');
    p.vertexShader = Look.sub(p.vertexShader, lit ? { '#include <beginnormal_vertex>': '#include <beginnormal_vertex>\nvec4 bl=blech(position,objectNormal);vBl=bl.w;', '#include <begin_vertex>': '#include <begin_vertex>\ntransformed+=bl.xyz;' } : { '#include <begin_vertex>': '#include <begin_vertex>\n{vec3 bn=vec3(0.,1.,0.);vec4 bl=blech(position,bn);vBl=bl.w;transformed+=bl.xyz;}' });
    p.fragmentShader = Look.sub(p.fragmentShader, { '#include <common>': '#include <common>\n' + FRAG });
  }
  // Material an ein Gitter hängen (own = Material gehört nur diesem Auto, sonst wird es kopiert)
  function wrap(m, s, own, amp = '.022') {
    const f = m.onBeforeCompile, key = m.customProgramCacheKey(), c = own ? m : m.clone(); c.onBeforeCompile = (p, r) => { f.call(c, p, r); patch(p, s, amp); }; c.customProgramCacheKey = () => key + '|blech' + amp; if (!own) s.own.push(c); return c;
  }

  class Soft {
    constructor(spec, S) {
      const y0 = spec.clear - spec.cgH, y1 = spec.hgt - spec.cgH, x = S.hw + .03, d = this.d = [2 * x / (NX - 1), (y1 - y0) / (NY - 1), (S.zf - S.zr) / (NZ - 1)], o = this.o = [-x, y0, S.zr]; this.S = S; this.spec = spec; this.own = [];
      this.r = new Float32Array(N * 3); this.im = new Float32Array(N); for (let z = 0; z < NZ; z++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = id(i, j, z), Z = o[2] + z * d[2]; this.r.set([o[0] + i * d[0], o[1] + j * d[1], Z], k * 3); this.im[k] = Z < S.D.cowl && Z > S.zr + .7 ? .35 : 1; } // Fahrgastzelle ist steifer
      this.l0 = new Float32Array(M); for (let i = 0; i < M; i++) this.l0[i] = this.len(this.r, i);
      this.x = this.r.slice(); this.q = this.r.slice(); this.h = this.r.slice(); this.data = new Float32Array(N * 4); this.tex = new THREE.DataTexture(this.data, NX * NY, NZ, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
      this.u = { uBl: { value: this.tex }, uB0: { value: new THREE.Vector3(...o) }, uBs: { value: new THREE.Vector3(1 / d[0], 1 / d[1], 1 / d[2]) }, uBk: { value: 0 } };
      this.zero = { h: this.r, dm: new Float32Array(N), l: this.l0, max: 0, front: 0, lamp: 1 }; this.depth = wrap(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this, true); this.a = [0, 0, 0]; this.reset();
    }
    len(p, i) { const a = BA[i] * 3, b = BB[i] * 3; return Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); }
    reset() { this.restore(this.zero); }
    // Zustände werden nie verändert, nur ersetzt: Zurückspulen kann sie direkt wieder einsetzen
    restore(s) { if (this.st === s && !this.an) return; this.st = s; this.an = null; this.h.set(s.h); this.x.set(s.h); this.q.set(s.h); this.sleep = 9; this.recent = []; this.up(); }
    get damaged() { return this.st.max > .02; }

    // Aufprall: P = Punkt, n = Richtung ins Auto (Welt), v = Tempo, c = Hindernis oder null für Boden, pose = {p, R}
    hit(P, n, v, c, pose, share = 1) {
      if (!opt.k || v < 1.6) return 0; const now = performance.now(); this.recent = this.recent.filter(e => now - e.t < 350); const old = this.recent.find(e => e.c === c); if (old && (c || this.recent.length > 2) && v < old.v * 1.15) return 0; this.recent.push({ c, v, t: now });
      const R = pose.R, p = pose.p, S = this.S, loc = (x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z], ln = loc(...n), lp = loc(P[0] - p[0], P[1] - p[1], P[2] - p[2]), n0 = lp[0] * ln[0] + lp[1] * ln[1] + lp[2] * ln[2], [a, b, e] = ln.map(q => q * q);
      const Lz = ln[2] < 0 ? Math.max(.75, (S.zf - S.D.cowl) * 1.1) : 1.15, L = a * .95 + b * .75 + e * Lz, cap = a * .36 + b * (ln[1] < 0 ? .3 : .1) + e * Lz * .55;
      let pole = 0, cx, cz, r = 0, box; if (c) { if (c.r !== undefined) { pole = 1; cx = c.x; cz = c.z; r = c.r; } else { const cs = Math.cos(c.rot), sn = Math.sin(c.rot), nu = Math.abs(n[0] * cs - n[2] * sn), nw = Math.abs(n[0] * sn + n[2] * cs); if (Math.max(nu, nw) < .97) { pole = 1; cx = P[0]; cz = P[2]; r = .08; } else box = [cs, sn, nu > nw]; } }
      const s = Math.min(cap, .042 * (v - 1.4) * share * opt.k * (pole ? 1.25 : 1)), rest = this.r, h0 = this.st.h, h1 = h0.slice(), seed = Math.random() * 99, soft = q => Math.exp(-(q > 0 ? q * q : 0) / .11);
      for (let i = 0; i < N; i++) {
        const k = i * 3, x = rest[k], y = rest[k + 1], z = rest[k + 2], q0 = Math.max(0, x * ln[0] + y * ln[1] + z * ln[2] - n0), w = 1 - q0 / L; if (w <= 0) continue; let g;
        if (!c) g = soft(Math.hypot(x - lp[0], y - lp[1], z - lp[2]) - q0 - .25); else {
          const X = p[0] + R[0] * x + R[3] * y + R[6] * z, Y = p[1] + R[1] * x + R[4] * y + R[7] * z, Z = p[2] + R[2] * x + R[5] * y + R[8] * z; g = soft(Math.max(Y - c.y1, c.y0 - Y));
          if (pole) g *= soft(Math.abs((X - cx) * n[2] - (Z - cz) * n[0]) - r); else { const ex = X - c.x, ez = Z - c.z; g *= soft(box[2] ? Math.abs(ex * box[1] + ez * box[0]) - c.hz : Math.abs(ex * box[0] - ez * box[1]) - c.hx); } }
        const had = Math.max(0, (h0[k] - x) * ln[0] + (h0[k + 1] - y) * ln[1] + (h0[k + 2] - z) * ln[2]), ww = Math.pow(w, 1.25), lim = cap * 1.25 * g * ww, D = Math.max(0, Math.min(lim, Math.hypot(had, s * g * ww)) - had) * (.72 + .5 * rnd(i, seed)); if (D < .001) continue;
        const bu = 4 * w * (1 - w) * D * .42, top = clamp((y - this.o[1]) / (this.d[1] * (NY - 1)) * 2 - .7, -.4, 1); // gestauchtes Blech weicht nach oben und zur Seite aus
        h1[k] += ln[0] * D + (1 - a) * bu * clamp(x / S.hw, -1, 1) * .8 + (rnd(i, seed + 1) - .5) * D * .22; h1[k + 1] += ln[1] * D + (1 - b) * bu * top + (rnd(i, seed + 2) - .5) * D * .3; h1[k + 2] += ln[2] * D;
      }
      // Blech lässt sich falten, aber kaum dehnen: Nachbarn werden mitgezogen
      const im = this.im, l0 = this.l0; for (let t = 0; t < 14; t++) for (let i = 0; i < M; i++) { const A = BA[i] * 3, B = BB[i] * 3, dx = h1[A] - h1[B], dy = h1[A + 1] - h1[B + 1], dz = h1[A + 2] - h1[B + 2], l = Math.hypot(dx, dy, dz) || 1e-6, T = l > l0[i] * 1.07 ? l0[i] * 1.07 : l < l0[i] * .3 ? l0[i] * .3 : 0; if (!T) continue; const wa = im[BA[i]], wb = im[BB[i]], f = (T - l) / l / (wa + wb) * .9; h1[A] += dx * f * wa; h1[A + 1] += dy * f * wa; h1[A + 2] += dz * f * wa; h1[B] -= dx * f * wb; h1[B + 1] -= dy * f * wb; h1[B + 2] -= dz * f * wb; }
      const dm = new Float32Array(N), l = new Float32Array(M); for (let i = 0; i < M; i++) { l[i] = this.len(h1, i); const e = Math.abs(l[i] / l0[i] - 1); dm[BA[i]] += e; dm[BB[i]] += e; } let max = 0, fr = 0, nf = 0, la = 0, nl = 0; const od = this.st.dm;
      for (let i = 0; i < N; i++) { dm[i] = Math.max(od[i], Math.min(1, dm[i] / cnt[i] * 3.2)); max = Math.max(max, dm[i]); if (rest[i * 3 + 2] > S.D.cowl) { fr += dm[i]; nf++; } if (i >= N - NX * NY) { la += dm[i]; nl++; } }
      this.st = { h: h1, dm, l, max, front: nf ? fr / nf : 0, lamp: 1 - smooth(.1, .5, la / nl) }; this.an = { h0: this.h.slice(), t: 0, T: clamp(s * 2 / v, .035, .1) }; this.sleep = 0; this.wake = 1;
      const kick = Math.min(v, 12) * H * .5; for (let i = 0; i < N; i++) { const f = kick * (.3 + rnd(i, seed)); this.q[i * 3] += ln[0] * f; this.q[i * 3 + 1] += ln[1] * f; this.q[i * 3 + 2] += ln[2] * f; } return s;
    }

    // Nachschwingen; acc = Beschleunigung des Wagens in Wagenachsen
    step(dt, acc) {
      if (!this.damaged || !(dt > 0)) return; const A = this.a, st = this.st; for (let i = 0; i < 3; i++) A[i] = lerp(A[i], clamp(-(acc?.[i] || 0), -45, 45), .5); if (Math.hypot(...A) > 2) this.sleep = 0; if (this.sleep > .8 && !this.an) return; this.sleep += dt;
      const n = clamp(Math.round(dt / H), 1, 5), { x, q, h } = this, dm = st.dm, l = st.l, ax = A[0] * H * H, ay = A[1] * H * H, az = A[2] * H * H;
      for (let s = 0; s < n; s++) {
        if (this.an) { const a = this.an; a.t += Math.min(H, dt / n); const k = Math.min(1, a.t / a.T), e = 1 - (1 - k) * (1 - k); for (let i = 0; i < N * 3; i++) h[i] = a.h0[i] + (st.h[i] - a.h0[i]) * e; if (k >= 1) this.an = null; }
        for (let i = 0; i < N; i++) { const k = i * 3, lo = Math.min(1, dm[i] * 1.6), c = .55 - .48 * lo; let v = x[k]; x[k] += (v - q[k]) * .94 + ax * lo; q[k] = v; v = x[k + 1]; x[k + 1] += (v - q[k + 1]) * .94 + ay * lo; q[k + 1] = v; v = x[k + 2]; x[k + 2] += (v - q[k + 2]) * .94 + az * lo; q[k + 2] = v; for (let j = k; j < k + 3; j++) x[j] += (h[j] - x[j]) * c; }
        if (!this.an) for (let i = 0; i < M; i++) { const a = BA[i] * 3, b = BB[i] * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (l[i] - L) / L * .16; x[a] += dx * f; x[a + 1] += dy * f; x[a + 2] += dz * f; x[b] -= dx * f; x[b + 1] -= dy * f; x[b + 2] -= dz * f; }
      }
      this.up();
    }
    up() { const { data: d, x, r } = this, dm = this.st.dm; for (let i = 0; i < N; i++) { d[i * 4] = x[i * 3] - r[i * 3]; d[i * 4 + 1] = x[i * 3 + 1] - r[i * 3 + 1]; d[i * 4 + 2] = x[i * 3 + 2] - r[i * 3 + 2]; d[i * 4 + 3] = dm[i]; } this.tex.needsUpdate = true; this.u.uBk.value = this.damaged ? 1 : 0; }
    // Verschiebung an einem Punkt in Wagenachsen
    at(x, y, z) { const g = [clamp((x - this.o[0]) / this.d[0], 0, NX - 1.001), clamp((y - this.o[1]) / this.d[1], 0, NY - 1.001), clamp((z - this.o[2]) / this.d[2], 0, NZ - 1.001)], i = g.map(Math.floor), f = g.map((v, k) => v - i[k]), o = [0, 0, 0]; for (let k = 0; k < 8; k++) { const a = k & 1, b = k >> 1 & 1, c = k >> 2, w = (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]), j = id(i[0] + a, i[1] + b, i[2] + c) * 4; for (let m = 0; m < 3; m++) o[m] += this.data[j + m] * w; } return o; }
    // Räder in verbogenen Radhäusern stehen schief
    wheel(W, steer) { if (!this.damaged) { W.rotation.y = steer; W.rotation.z = 0; return; } const p = W.position, x = p.x, y = p.y, z = p.z, m = this.at(x, y, z), a = this.at(x, y, z + .3), b = this.at(x, y, z - .3), c = this.at(x, y + .3, z), d = this.at(x, y - .1, z); p.x += clamp(m[0], -.2, .2) * .8; p.z += clamp(m[2], -.3, .3) * .8; W.rotation.y = steer + clamp((a[0] - b[0]) / .6, -.3, .3) * .8; W.rotation.z = clamp((d[0] - c[0]) / .4, -.3, .3) * .8; }
    dispose() { this.tex.dispose(); this.depth.dispose(); for (const m of this.own) m.dispose(); }
  }
  const yaw = (x, y, z, a) => ({ p: [x, y, z], R: [Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)] });
  return { Soft, wrap, opt, yaw };
})();
