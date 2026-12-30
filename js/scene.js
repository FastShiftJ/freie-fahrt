// Darstellung der Welt: Gelände mit Detailstufen und Verschiebung, Himmel, Wasser, Straßen, Gebäude.
const Scenery = (() => {
  const { H, N, W, CELL, HALF, T, MAT, EDGE, lerp, clamp, smooth, noise } = World;
  const { merge, box, cyl } = Cars, C = c => new THREE.Color(c), V3 = THREE.Vector3, { extend, sub, uni: LU } = Look;
  const uni = { cam: LU.uFocus, time: LU.uTime, wet: LU.uWet, night: { value: 0 } };
  let scene, renderer, Q, detail;

  // kachelbares Rauschen: r fein, g Flecken, b Wellenhöhe
  function noiseTex(size = 256) {
    const d = new Uint8Array(size * size * 4), per = (x, y, f, s) => { const u = x / size * f, v = y / size * f, a = u / f, b = v / f, n = (p, q) => noise(p + s, q + s * 1.7); return n(u, v) * (1 - a) * (1 - b) + n(u - f, v) * a * (1 - b) + n(u, v - f) * (1 - a) * b + n(u - f, v - f) * a * b; };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, k = [[96, .5, 48, .5], [6, .6, 13, .45], [9, .55, 21, .4]]; k.forEach((q, j) => { d[i + j] = clamp((per(x, y, q[0], j * 31 + 3) * q[1] + per(x, y, q[2], j * 17 + 9) * q[3]) * 190 + 128, 0, 255); }); d[i + 3] = 255; }
    const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  function normalTex(size = 256) {
    const h = new Float32Array(size * size), src = detail.image.data; for (let i = 0; i < size * size; i++) h[i] = src[i * 4 + 2] / 255 + src[i * 4] / 1400; const d = new Uint8Array(size * size * 4), at = (x, y) => h[(y & size - 1) * size + (x & size - 1)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const v = new V3((at(x - 1, y) - at(x + 1, y)) * 5, (at(x, y - 1) - at(x, y + 1)) * 5, 1).normalize(), i = (y * size + x) * 4; d[i] = v.x * 127 + 128; d[i + 1] = v.y * 127 + 128; d[i + 2] = v.z * 127 + 128; d[i + 3] = 255; }
    const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }

  // ---------- Gelände ----------
  const CH = 64, NC = N / CH, chunks = [], LOD = [1, 2, 4, 8, 16], indexes = [], ter = { uCol: { value: null }, uSpl: { value: null }, uNrm: { value: null }, uHgt: { value: null }, uHH: { value: null }, uPO: { value: new V3() } };
  let tMat, patch, pStep = 1;
  const PAL = { g1: C('#5b7232'), g2: C('#7a8549'), g3: C('#43582a'), g4: C('#7c7a50'), dirt: C('#8d7452') };
  const tc = C('#000'), tc2 = C('#000');
  function vColor(k, x, z, h) { // Grundton der Wiese
    const n = noise(x / 75, z / 75), e = EDGE[k]; tc.copy(PAL.g1).lerp(PAL.g2, clamp(.4 + n * .9, 0, 1)); const f = smooth(0, .24, World.fbm(x / 420 + 70, z / 420 + 20, 3)); tc.lerp(PAL.g3, f * .75); tc.lerp(PAL.g4, smooth(150, 300, h) * .8); if (e > 0 && e < 4) tc.lerp(PAL.dirt, .3 * (1 - e / 4)); return tc;
  }
  function groundMaps() {
    const dt = (d, w, f, t, m, l) => { const x = new THREE.DataTexture(d, w, w, f, t); x.magFilter = l ? THREE.LinearFilter : THREE.NearestFilter; x.minFilter = m ? THREE.LinearMipmapLinearFilter : l ? THREE.LinearFilter : THREE.NearestFilter; x.generateMipmaps = !!m; if (m) x.anisotropy = 4; x.needsUpdate = true; return x; };
    const M = N / 2 + 1, c = new Uint8Array(M * M * 4), sp = new Uint8Array(W * W * 4), nr = new Uint8Array(W * W * 4), hh = new Uint16Array(W * W), th = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = j * 2 * W + i * 2, q = vColor(k, i * 10 - HALF, j * 10 - HALF, H[k]), o = (j * M + i) * 4; c[o] = Math.sqrt(q.r) * 255; c[o + 1] = Math.sqrt(q.g) * 255; c[o + 2] = Math.sqrt(q.b) * 255; c[o + 3] = 255; }
    const ch = { [T.ROCK]: 0, [T.SAND]: 1, [T.SNOW]: 2, [T.DIRT]: 3 }; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = j * W + i, m = ch[MAT[k]]; if (m !== undefined) sp[k * 4 + m] = 255; const a = H[j * W + Math.max(0, i - 1)] - H[j * W + Math.min(N, i + 1)], b = H[Math.max(0, j - 1) * W + i] - H[Math.min(N, j + 1) * W + i], l = 127 / Math.hypot(a, b, 2 * CELL); nr[k * 4] = 128 + a * l; nr[k * 4 + 1] = 128 + b * l; nr[k * 4 + 2] = clamp(EDGE[k] * 12 + 60, 0, 255); nr[k * 4 + 3] = 255; hh[k] = th(H[k]); }
    ter.uCol.value = dt(c, M, THREE.RGBAFormat, THREE.UnsignedByteType, 1, 1); ter.uSpl.value = dt(sp, W, THREE.RGBAFormat, THREE.UnsignedByteType, 1, 1); ter.uNrm.value = dt(nr, W, THREE.RGBAFormat, THREE.UnsignedByteType, 1, 1); ter.uHgt.value = dt(H instanceof Float32Array ? H : new Float32Array(H), W, THREE.RedFormat, THREE.FloatType, 0, 0); ter.uHH.value = dt(hh, W, THREE.RedFormat, THREE.HalfFloatType, 0, 1);
  }
  function chunkGeo(ci, cj, l) {
    const s = LOD[l], n = CH / s, F = n + 1, cnt = F * F + F * 4, p = new Float32Array(cnt * 3), nr = new Int8Array(cnt * 4), i0 = ci * CH, j0 = cj * CH; let o = 0;
    const put = (i, j, drop) => {
      const gi = i0 + i * s, gj = j0 + j * s, k = gj * W + gi, x = gi * CELL - HALF, z = gj * CELL - HALF; let h = H[k];
      if (s > 1 && EDGE[k] < s * 6 + 10) { const r = s >> 1; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const u = gi + a, v = gj + b; if (u >= 0 && v >= 0 && u <= N && v <= N) h = Math.min(h, H[v * W + u]); } h -= s * .12; }
      p[o * 3] = x; p[o * 3 + 1] = h - drop; p[o * 3 + 2] = z;
      const a = H[gj * W + Math.max(0, gi - 1)], b = H[gj * W + Math.min(N, gi + 1)], c = H[Math.max(0, gj - 1) * W + gi], d = H[Math.min(N, gj + 1) * W + gi], nx = a - b, nz = c - d, ny = 2 * CELL, L = 127 / Math.hypot(nx, ny, nz); nr[o * 4] = nx * L; nr[o * 4 + 1] = ny * L; nr[o * 4 + 2] = nz * L;
      o++;
    };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(i, j, 0); const dr = s * 1.6 + 1; for (let i = 0; i <= n; i++) put(i, 0, dr); for (let i = 0; i <= n; i++) put(i, n, dr); for (let i = 0; i <= n; i++) put(0, i, dr); for (let i = 0; i <= n; i++) put(n, i, dr);
    if (!indexes[l]) { const a = [], v = (i, j) => j * F + i; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a.push(v(i, j), v(i, j + 1), v(i + 1, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1)); const b = F * F; for (let i = 0; i < n; i++) { const q = (e, f, g, h) => a.push(e, f, g, g, f, h); q(b + i, v(i, 0), b + i + 1, v(i + 1, 0)); q(v(i, n), b + F + i, v(i + 1, n), b + F + i + 1); q(v(0, i), b + 2 * F + i, v(0, i + 1), b + 2 * F + i + 1); q(b + 3 * F + i, v(n, i), b + 3 * F + i + 1, v(n, i + 1)); } indexes[l] = new THREE.BufferAttribute(new Uint16Array(a), 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 4, true)); g.setIndex(indexes[l]); g.computeBoundingSphere(); return g;
  }
  // Gewichte der Bodenarten, gemeinsam für Eckpunkt- und Bildpunkt-Shader
  const SPLAT = `uniform sampler2D uCol,uSpl,uNrm;
    vec2 mapUv(vec2 p){return ((p+${HALF}.)/${CELL}.+.5)/${W}.;}
    vec4 splat(vec2 p,vec3 n1){return texture2D(uSpl,mapUv(p+(n1.xy-.5)*9.));}`;
  function terrainMat(disp) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); extend(m, 'boden' + disp + Q.relief, p => {
      Object.assign(p.uniforms, ter);
      p.vertexShader = sub('precision highp sampler2DArray;\n' + p.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vP;varying vec2 vDn;' + (disp ? `uniform highp sampler2D uHgt;uniform sampler2DArray uTF;uniform sampler2D uDet;uniform vec3 uPO;${SPLAT}
        float hAt(ivec2 c){return texelFetch(uHgt,clamp(c,ivec2(0),ivec2(${N})),0).r;}
        float hgt(vec2 p){vec2 f=(p+${HALF}.)/${CELL}.;ivec2 i=ivec2(floor(f));vec2 q=f-vec2(i);float a=hAt(i),b=hAt(i+ivec2(1,0)),c=hAt(i+ivec2(0,1)),d=hAt(i+1);return q.x+q.y<=1.?a+(b-a)*q.x+(c-a)*q.y:d+(c-d)*(1.-q.x)+(b-d)*(1.-q.y);}
        float disp(vec2 p){vec4 s=splat(p,textureLod(uDet,p/37.,0.).rgb);float g=max(0.,1.-dot(s,vec4(1.)));float n=textureLod(uDet,p/9.,0.).g,k=textureLod(uDet,p/3.1,0.).b;
          return g*(n*.05+k*.03)+s.x*(textureLod(uTF,vec3(p/9.,1.),3.).b*.13)+s.y*(textureLod(uTF,vec3(p/5.,2.),3.).b*.07+n*.04)+s.z*(textureLod(uTF,vec3(p/11.,3.),3.).b*.09+n*.05)+s.w*(textureLod(uTF,vec3(p/8.,4.),3.5).b*.07+k*.04);}` : ''),
        '#include <begin_vertex>': disp ? 'vec3 transformed=vec3(position.x+uPO.x,0.,position.z+uPO.z);{vec2 q=transformed.xz;float e=texture2D(uNrm,mapUv(q)).b,am=(1.-smoothstep(uPO.y*.72,uPO.y*.96,max(abs(position.x),abs(position.z))))*smoothstep(.24,.36,e);float d=disp(q);transformed.y=hgt(q)+(d+.012)*am-.03*(1.-smoothstep(0.,.05,am));vDn=vec2(disp(q+vec2(.12,0.))-d,disp(q+vec2(0.,.12))-d)/.12*am;}vP=transformed;' : '#include <begin_vertex>\nvP=position;vDn=vec2(0.);' });
      p.fragmentShader = sub(p.fragmentShader, { '#include <common>': '#include <common>\nvarying vec3 vP;varying vec2 vDn;float rgh;vec3 nWp;\n' + Look.ARR + SPLAT, '#include <color_fragment>': `
        float dist=length(vViewPosition);vec3 b=texture2D(uDet,vP.xz/61.).rgb,c0=texture2D(uDet,vP.xz/410.).rgb,a=texture2D(uDet,vP.xz/13.).rgb;
        vec4 nm=texture2D(uNrm,mapUv(vP.xz));vec2 nx=nm.xy*2.-1.;vec3 nW=normalize(vec3(nx.x-vDn.x,sqrt(max(.02,1.-dot(nx,nx))),nx.y-vDn.y));
        vec3 gt=texture2D(uCol,((vP.xz+${HALF}.)/10.+.5)/${N/2+1}.).rgb;gt*=gt;vec4 s=splat(vP.xz,texture2D(uDet,vP.xz/37.).rgb);vec4 lm=texture2D(uLM,vP.xz/6400.+.5);
        float steep=smoothstep(.87,.7,nW.y+(b.g-.5)*.12)*step(3.5,vP.y);s.x=max(s.x,steep*(1.-s.z*.4));s.yzw*=1.-steep;float can=(1.-lm.g)*(1.-steep);s.w=max(s.w,can*.8);s.w=max(s.w,(1.-smoothstep(.26,.46,nm.b+(a.g-.5)*.2))*.55*(1.-s.y)*(1.-s.x));float g=max(0.,1.-dot(s,vec4(1.)));
        vec2 u=vP.xz,dx=dFdx(u),dy=dFdy(u);
        #if RELIEF>0
        if(dist<26.){vec3 V=normalize(cameraPosition-vP);float L0=0.,sc=3.1,dp=.05,mw=g;if(s.x>mw){mw=s.x;L0=1.;sc=5.;dp=.13;}if(s.y>mw){mw=s.y;L0=2.;sc=2.6;dp=.05;}if(s.z>mw){mw=s.z;L0=3.;sc=4.;dp=.03;}if(s.w>mw){L0=4.;sc=3.3;dp=.05;}
          vec2 q=relief(u/sc,L0,-V.xz/max(V.y,.28)*dp/sc*(1.-dist/26.),float(RELIEF),dx/sc,dy/sc);u=q*sc;}
        #endif
        vec3 col=vec3(0.),fr=vec3(0.);float W0=1e-4,R0=0.;float far=smoothstep(22.,150.,dist),k;vec3 cc,ff;
        #define ADD(w,rr) k=(w)*(.06+ff.z*ff.z)*(w);col+=cc*k;fr+=ff*k;R0+=(rr)*k;W0+=k;
        if(g>.01){cc=TA(u/3.1,0.,dx/3.1,dy/3.1);ff=TF(u/3.1,0.,dx/3.1,dy/3.1);vec3 c2=TA(u.yx/23.,0.,dx.yx/23.,dy.yx/23.);cc=mix(cc,c2,.3+.45*far);cc=mix(vec3(dot(cc,vec3(.35,.5,.15))),cc,.55)*gt*1.12;ff.xy*=1.-far;ADD(g,.93)}
        if(s.x>.01){vec3 an=abs(nW);an=pow(an,vec3(5.));an/=an.x+an.y+an.z;vec3 q=vP/5.,qx=dFdx(q),qy=dFdy(q);q.xz=u/5.;cc=TA(q.xz,1.,qx.xz,qy.xz)*an.y;ff=TF(q.xz,1.,qx.xz,qy.xz);vec3 n3=vec3(ff.x,0.,ff.y)*an.y;float hh=ff.z*an.y;if(an.y<.97){cc+=TA(q.zy,1.,qx.zy,qy.zy)*an.x+TA(q.xy,1.,qx.xy,qy.xy)*an.z;vec3 f1=TF(q.zy,1.,qx.zy,qy.zy),f2=TF(q.xy,1.,qx.xy,qy.xy);n3+=vec3(0.,f1.y,f1.x)*an.x+vec3(f2.xy,0.)*an.z;hh+=f1.z*an.x+f2.z*an.z;}vec3 c2=TA(q.xy/7.,1.,qx.xy/7.,qy.xy/7.)*an.z+TA(q.zy/7.,1.,qx.zy/7.,qy.zy/7.)*an.x+TA(q.xz/7.,1.,qx.xz/7.,qy.xz/7.)*an.y;cc=mix(cc,c2,.45+.25*far)*mix(vec3(.215,.2,.18),vec3(.31,.285,.24),smoothstep(.3,.7,b.b+sin(vP.y*.33+b.g*5.)*.22));ff=vec3(n3.x,n3.z,hh);ADD(s.x,.86)}
        if(s.y>.01){cc=TA(u/3.6,2.,dx/3.6,dy/3.6);ff=TF(u/3.6,2.,dx/3.6,dy/3.6);vec3 f2=TF(u/11.,2.,dx/11.,dy/11.);ff.xy=ff.xy*(1.-far)*.42+f2.xy*.42;float we=1.-smoothstep(.25,1.6,vP.y+(b.g-.5)*1.2);cc*=vec3(.53,.415,.265)*mix(1.,.42,we);ff.xy*=1.-we*.7;ADD(s.y,mix(.9,.28,we))}
        if(s.z>.01){cc=TA(u/4.,3.,dx/4.,dy/4.)*vec3(.78,.82,.89);ff=TF(u/4.,3.,dx/4.,dy/4.);ff.xy*=.7;ADD(s.z,.62)}
        if(s.w>.01){cc=TA(u/3.3,4.,dx/3.3,dy/3.3);ff=TF(u/3.3,4.,dx/3.3,dy/3.3);vec3 c2=TA(u.yx/19.,4.,dx.yx/19.,dy.yx/19.);cc=mix(cc,c2,.3+.4*far)*mix(vec3(.215,.152,.095),vec3(.115,.082,.05),can);ff.xy*=1.-far;ADD(s.w,.95)}
        col/=W0;fr/=W0;rgh=R0/W0;col*=.66+.7*mix(b.g,c0.g,.5);col.r*=1.+(b.b-.5)*.16;
        float wt=uWet*.8;col*=1.-wt*.42;rgh=mix(rgh,.45,wt*.7);nWp=normalize(nW+vec3(fr.x,0.,fr.y)*mix(1.,.55,far)*.95);col*=mix(1.,.62+.6*fr.z,1.-far);diffuseColor.rgb=col;`,
        '#include <roughnessmap_fragment>': 'float roughnessFactor=rgh;', '#include <normal_fragment_maps>': 'normal=normalize((viewMatrix*vec4(nWp,0.)).xyz);' }).replace('#define LOOK', '#define LOOK\n#define RELIEF ' + Q.relief);
    }); m.envMapIntensity = .9; return m;
  }
  function terrain() {
    groundMaps(); tMat = terrainMat(0); for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const m = new THREE.Mesh(undefined, tMat); m.receiveShadow = true; m.matrixAutoUpdate = false; chunks.push({ i, j, x: (i + .5) * CH * CELL - HALF, z: (j + .5) * CH * CELL - HALF, l: -1, m }); scene.add(m); }
    if (Q.patch) { // feines Netz um das Auto: die Höhenkarten verschieben hier echte Eckpunkte
      const n = Q.patch, s = pStep = Q.patchS, p = new Float32Array((n + 1) ** 2 * 3), ix = new Uint32Array(n * n * 6); let o = 0; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { p[o++] = (i - n / 2) * s; p[o++] = 0; p[o++] = (j - n / 2) * s; } o = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; if ((i + j) & 1) { ix.set([a, b, a + 1, a + 1, b, b + 1], o); } else ix.set([a, b, b + 1, a, b + 1, a + 1], o); o += 6; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); patch = new THREE.Mesh(g, terrainMat(1)); patch.frustumCulled = false; patch.receiveShadow = true; patch.layers.set(1); ter.uPO.value.y = n * s / 2; scene.add(patch); }
  }
  function lodFor(c, x, z) { const d = Math.max(0, Math.hypot(c.x - x, c.z - z) - 220) / Q.lod; return d < 260 ? 0 : d < 700 ? 1 : d < 1500 ? 2 : d < 2700 ? 3 : 4; }
  function updateChunks(x, z, budget) {
    let best = null; for (const c of chunks) { const l = lodFor(c, x, z); if (l !== c.l) { const pr = (c.l < 0 ? 1e4 : 0) + Math.abs(l - c.l) * 400 - Math.hypot(c.x - x, c.z - z); if (budget > 50) { setLod(c, l); } else if (!best || pr > best.pr) best = { c, l, pr }; } }
    if (best && budget <= 50) setLod(best.c, best.l);
  }
  function setLod(c, l) { if (c.l >= 0) c.m.geometry.dispose(); c.m.geometry = chunkGeo(c.i, c.j, l); c.l = l; }

  // ---------- Himmel und Licht ----------
  let sky, skyU, sun, hemi, envRT, pm, envScene, envM;
  const st = { zen: C('#000'), hor: C('#000'), sun: C('#000'), dir: new V3(), hour: 10, rain: 0, night: 0, exp: .3, low: 0, light: C('#000') };
  const CLOUD = `float cn(vec2 q){return texture2D(uDet,q).g*.55+texture2D(uDet,q*2.7+.31+uTime*.0003).g*.26+texture2D(uDet,q*7.3).b*.13+texture2D(uDet,q*19.).g*.06;}
    vec4 clouds(vec3 v,vec3 bg){if(v.y<.012)return vec4(0.);float m=max(dot(v,uSunD),0.);vec2 p=v.xz/(v.y+.11),q=p*.034+uTime*.0005;float cov=mix(.545,.3,uR),n=cn(q),k=smoothstep(cov,cov+.13,n)*smoothstep(.012,.12,v.y);
      vec2 sd=uSunD.xz/(max(uSunD.y,.12)+.25)*.0055;float od=0.;for(int i=1;i<5;i++)od+=max(0.,cn(q+sd*float(i))-cov);float th=max(0.,n-cov);float lit=exp(-od*7.5)*.85+.15*exp(-od*2.),pow1=1.-.55*exp(-th*22.);
      vec3 c=uSunC*(.19*lit*pow1+.55*pow(m,7.)*exp(-th*13.)*.5)+skyL(vec3(0.,1.,0.))*.75+bg*.26;c=mix(c,uRC*(1.05-.5*smoothstep(0.,.3,th)),uR*.92);
      float ci=smoothstep(.46,.75,texture2D(uDet,p*vec2(.011,.045)+uTime*.0002).g*.6+texture2D(uDet,p*vec2(.05,.12)).b*.4)*smoothstep(.05,.3,v.y)*.42*(1.-uR);vec3 cc=uSunC*(.11+.4*pow(m,6.))+bg*.4;float a=k*.94;return vec4(mix(cc,c,a/max(1e-3,a+ci*(1.-a))),a+ci*(1.-a));}`;
  function buildSky() {
    skyU = { uSkyT: LU.uSkyT, uSunD: LU.uSunD, uSunC: LU.uSunC, uTime: LU.uTime, uDet: LU.uDet, uN: { value: 0 }, uR: { value: 0 }, uRC: { value: C('#000') }, uGr: { value: C('#000') }, uMoon: { value: 0 } };
    const VS = 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', HEAD = `varying vec3 d;uniform vec3 uSunD,uSunC,uRC,uGr;uniform float uTime,uN,uR,uMoon;uniform sampler2D uDet;${Look.SKYMAP}${CLOUD}`;
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: skyU, vertexShader: VS, fragmentShader: HEAD + `
      float h1(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
      void main(){vec3 v=normalize(d);vec3 c=skyL(v);float s=max(dot(v,uSunD),0.);vec4 k=clouds(v,c);
      if(uN>.05&&v.y>0.){vec3 g=floor(v*150.);float r=h1(g),sd=length(fract(v*150.)-.5);c+=vec3(.9,.95,1.)*step(.996,r)*(r-.996)*26.*smoothstep(.34,.1,sd)*uN*smoothstep(0.,.25,v.y)*(1.-uR);}
      c+=mix(uSunC*30.,vec3(.9,.95,1.1)*.6,uN)*smoothstep(mix(.99996,.99990,uN),mix(.99999,.99993,uN),s)*(1.-uR);
      c=mix(c,k.rgb,k.a);if(v.y<0.)c=mix(c,uGr,smoothstep(0.,-.06,v.y));gl_FragColor=vec4(min(c,vec3(60.)),1.);}` });
    sky = new THREE.Mesh(new THREE.SphereGeometry(100, 40, 24), mat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
    envM = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: skyU, vertexShader: VS, fragmentShader: HEAD + 'void main(){vec3 v=normalize(d);vec3 c=skyL(v);vec4 k=clouds(v,c);c=mix(c,k.rgb,k.a);c=mix(c,uGr,smoothstep(.01,-.03,v.y));gl_FragColor=vec4(min(c,vec3(14.)),1.);}' });
    envScene = new THREE.Scene(); const e = new THREE.Mesh(sky.geometry, envM); e.frustumCulled = false; envScene.add(e); pm = new THREE.PMREMGenerator(renderer);
    sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = Q.shadow > 0; if (Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); const s = sun.shadow.camera, r = Q.shadowR; s.left = s.bottom = -r; s.right = s.top = r; s.near = 10; s.far = 460; sun.shadow.bias = -.0005; sun.shadow.normalBias = .07; } scene.add(sun, sun.target); LU.uShR.value = Q.shadow ? Q.shadowR : 0;
    hemi = new THREE.HemisphereLight(0xffffff, 0x555544, 1); scene.add(hemi); scene.fog = null;
  }
  let envAt = -99, envRain = -1, puddle = 0;
  function setTime(h, rain) {
    st.hour = h; st.rain = rain; st.night = 1 - smooth(5, 5.9, h) + smooth(20, 20.9, h); const day = h > 5.4 && h < 20.2, k = day ? (h - 5.4) / 14.8 : ((h + 24 - 20.2) % 24) / 9.2, el = Math.sin(k * Math.PI) * (day ? 1.05 : .8) + .045, az = lerp(-1.9, 1.7, k); st.dir.set(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el) * .7 + .25).normalize();
    const d = st.dir, sd = { x: d.x, y: day ? d.y : -.12, z: d.z }, fade = day ? smooth(5.4, 5.8, h) * smooth(20.2, 19.85, h) : smooth(20.2, 20.7, h > 12 ? h : 24) * smooth(5.4, 5, h > 12 ? 0 : h); if (day) st.sun.setRGB(Look.sunT(d.y, 0), Look.sunT(d.y, 1), Look.sunT(d.y, 2)).multiplyScalar(17 * fade); else st.sun.setRGB(.30, .42, .72).multiplyScalar(.55 * fade); st.sun.multiplyScalar(1 - rain * .93);
    // mittlere Himmelshelligkeit für Umgebungslicht und Belichtung
    const S = [0, 0, 0]; let w = 0; for (let i = 0; i < 14; i++) { const y = (i + .5) / 14, r = Math.sqrt(1 - y * y), a = i * 2.4, q = Look.skyJS(Math.cos(a) * r, y, Math.sin(a) * r, sd); for (let c = 0; c < 3; c++) S[c] += q[c] * y * (1 - st.night) + [.014, .022, .046][c] * y * st.night; w += y; } for (let c = 0; c < 3; c++) S[c] /= w; const sl = S[0] * .3 + S[1] * .55 + S[2] * .15; if (rain > 0) for (let c = 0; c < 3; c++) S[c] = lerp(S[c], sl * [.60, .64, .70][c], rain * .9);
    st.hor.setRGB(sl * .74, sl * .8, sl * .88); skyU.uRC.value.copy(st.hor); st.zen.setRGB(...S); const lum = c => c.r * .3 + c.g * .59 + c.b * .11, sunE = lum(st.sun) * Math.max(.22, d.y), skyE = lum(st.zen) * Math.PI; const gr = [.13, .125, .075]; skyU.uGr.value.setRGB(...[0, 1, 2].map(c => gr[c] * ([st.sun.r, st.sun.g, st.sun.b][c] * d.y + S[c] * Math.PI) / Math.PI));
    st.light.setRGB(...[st.sun.r, st.sun.g, st.sun.b].map((q, i) => (q * Math.max(.15, d.y) + S[i] * Math.PI) / Math.PI)); const L = .18 * (sunE + skyE) / Math.PI; st.exp = Math.min(5.5, .19 * lerp(1.5, 1, day ? smooth(.55, .15, d.y) : 1) / Math.pow(L, .86) * lerp(1, .4, st.night)); st.low = day ? smooth(.5, .12, d.y) : 0;
    sun.color.copy(st.sun).multiplyScalar(1 / Math.max(st.sun.r, st.sun.g, st.sun.b, 1e-6)); sun.intensity = Math.max(st.sun.r, st.sun.g, st.sun.b); LU.uSunC.value.copy(st.sun); hemi.color.copy(st.zen); hemi.intensity = Math.PI; hemi.groundColor.copy(skyU.uGr.value); skyU.uN.value = st.night; skyU.uR.value = rain; uni.night.value = st.night; uni.wet.value = Math.max(rain, puddle); LU.uRainK.value = rain; LU.uCloud.value = (day ? .62 : 0) * (1 - rain) * smooth(.12, .4, d.y);
    if (Post.U) { Post.U.uExp.value = st.exp; const f = Post.U.uFog.value; f.x = lerp(lerp(.00005, .00042, st.low), .00085, rain); f.y = lerp(170, 75, st.low) + rain * 300; f.z = .000012 + rain * .0001; }
    if (Math.abs(h - envAt) > .12 || Math.abs(rain - envRain) > .08 || rain !== envRain && (rain === 0 || rain === 1)) { envAt = h; envRain = rain; Look.updateSun(day ? d : new V3(d.x, Math.max(.2, d.y), d.z), st.night, rain, st.hor); if (!day) LU.uSunD.value.copy(d); const rt = pm.fromScene(envScene, 0, .1, 300); scene.environment = rt.texture; envRT?.dispose(); envRT = rt; } else LU.uSunD.value.copy(d);
    if (lampGlow) { lampGlow.visible = lampPool.visible = st.night > .05; lampGlow.material.opacity = st.night * .75 / st.exp; lampPool.material.opacity = st.night * .3 / st.exp; }
    if (wallMat) wallMat.emissiveIntensity = st.night * .32; if (lampHead) lampHead.emissiveIntensity = st.night * 3;
  }

  // ---------- Wasser: planare Spiegelung, Tiefe aus der Höhenkarte, Brandung ----------
  let water; function buildWater() {
    const nt = normalTex(), m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .06, metalness: 0, ior: 1.33, transparent: true });
    extend(m, 'wasser', p => { p.uniforms.uNt = { value: nt }; p.uniforms.uHH = ter.uHH; p.vertexShader = sub(p.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vW;', '#include <begin_vertex>': '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;' }); p.fragmentShader = sub(p.fragmentShader, { '#include <common>': '#include <common>\nuniform sampler2D uNt,uHH;varying vec3 vW;float rgh;vec3 nWp;' + Look.MIRROR,
      '#include <color_fragment>': `float wd=length(vViewPosition);vec2 hu=((vW.xz+${HALF}.)/${CELL}.+.5)/${W}.;float dep=max(0.,-texture2D(uHH,hu).r);if(hu.x<0.||hu.y<0.||hu.x>1.||hu.y>1.)dep=60.;
        vec2 a=texture2D(uNt,vW.xz/9.+uTime*vec2(.031,.019)).xy*.7+texture2D(uNt,vW.xz/23.-uTime*vec2(.017,.023)).xy+texture2D(uNt,vW.zx/71.+uTime*.009).xy*1.2-1.45;float sh=smoothstep(0.,3.5,dep);nWp=normalize(vec3(a.x*(.2+.34*sh),1.+wd*.0016,a.y*(.2+.34*sh)));rgh=.055+min(.2,wd*.00016);
        vec3 ab=exp(-dep*vec3(.62,.16,.13));vec3 wc=mix(vec3(.004,.030,.040),vec3(.10,.26,.23),ab.g*.6);float n1=texture2D(uDet,vW.xz/11.+uTime*.012).b,n2=texture2D(uDet,vW.xz/2.3-uTime*.02).r,se=sin(dep*3.4-uTime*.85+n1*7.);
        float fo=smoothstep(1.25,.0,dep+(n1-.5)*1.6)*smoothstep(.15,.75,se*.5+.5)*smoothstep(.36,.62,n2+.12)+smoothstep(.22,.0,dep)*.6*smoothstep(.3,.6,n2+.1);fo=clamp(fo,0.,.9)*step(.001,dep);diffuseColor=vec4(mix(wc,vec3(.75),fo),mix(mix(.12,.97,1.-ab.r*ab.g),1.,fo));rgh=mix(rgh,.7,fo);`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=rgh;', '#include <normal_fragment_maps>': 'normal=normalize((viewMatrix*vec4(nWp,0.)).xyz);', '#include <lights_fragment_maps>': '#include <lights_fragment_maps>\n{vec4 mi=mirror(vec3(vW.x,0.,vW.z),nWp.xz*vec2(.11,.16),.0016);radiance=mix(radiance,mi.rgb,mi.a);}', '#include <opaque_fragment>': 'float fz=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),5.);diffuseColor.a=mix(diffuseColor.a,1.,fz);\n#include <opaque_fragment>' }); });
    const g = new THREE.CircleGeometry(16000, 64); g.rotateX(-Math.PI / 2); water = new THREE.Mesh(g, m); water.renderOrder = 2; water.receiveShadow = true; water.layers.set(1); scene.add(water);
  }

  // ---------- Straßen ----------
  const STYLE = { runway: 4, apron: 5, track: 6 };
  function roadMat(order) {
    const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 - (20 - order) * 3 });
    return extend(m, 'strasse' + Q.relief, p => {
      p.vertexShader = sub(p.vertexShader, { '#include <common>': '#include <common>\nattribute vec4 aR;attribute float aS;varying vec4 vR;varying float vS;varying vec3 vW,vNw;', '#include <begin_vertex>': '#include <begin_vertex>\nvR=aR;vS=aS;vW=position;vNw=normal;' });
      p.fragmentShader = sub(p.fragmentShader, { '#include <common>': `#include <common>
        varying vec4 vR;varying float vS;varying vec3 vW,vNw;float rgh,gPud;vec3 nWp;${Look.ARR}${Look.MIRROR}
        float ln(float x,float c,float w){float f=fwidth(x)*.8+.002;return (1.-smoothstep(w-f,w+f,abs(x-c)))*min(1.,w*2./f);}
        float dash(float v,float on,float per){float f=fwidth(v)+.01,q=mod(v,per);return smoothstep(0.,f,q)*(1.-smoothstep(on-f,on,q));}
        float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`,
        '#include <color_fragment>': `
        float u=vR.x,v=vR.y,mk=smoothstep(.35,.65,vR.z),hw=vR.w,au=abs(u),dist=length(vViewPosition),nk=1.-smoothstep(25.,120.,dist);vec3 a=texture2D(uDet,vW.xz/2.7).rgb,b=texture2D(uDet,vW.xz/29.).rgb,e=texture2D(uDet,vW.xz/9.).rgb;vec2 dx=dFdx(vW.xz),dy=dFdy(vW.xz),P=vW.xz;vec3 V=normalize(cameraPosition-vW);vec2 st=-V.xz/max(V.y,.26);
        bool town=vS>1.5&&vS<2.5,dirt=vS>2.5&&vS<3.5,conc=vS>3.5&&vS<5.5,trk=vS>5.5&&vS<6.5;float sh=smoothstep(hw-.02,hw+.05,au+(town?0.:(e.r-.5)*.25));
        // Fahrbahn
        float lay=dirt?4.:5.,sc=dirt?3.4:1.9,dp=dirt?.07:.011;vec2 q=P/sc;
        #if RELIEF>0
        if(dist<(dirt?30.:9.))q=relief(q,lay,st*dp/sc,float(RELIEF),dx/sc,dy/sc);
        #endif
        vec3 as=TA(q,lay,dx/sc,dy/sc),f=TF(q,lay,dx/sc,dy/sc),as2=TA(P.yx/8.3,5.,dx.yx/8.3,dy.yx/8.3);float lane=vS<.5||vS>6.5?hw*.5:hw*.25,tr=exp(-pow(abs((abs(mod(u+hw,lane*2.)-lane)-.78)/.34),2.)),oil=exp(-pow(abs((abs(mod(u+hw,lane*2.)-lane))/.3),2.)),L=0.,rut=0.;float r0=.88;
        if(dirt){float t2=exp(-pow(abs((au-.8)/.42),2.));rut=t2;vec3 gv=TA(P/2.6,6.,dx/2.6,dy/2.6),gf=TF(P/2.6,6.,dx/2.6,dy/2.6);float gk=smoothstep(.35,.75,gf.z*.8+e.g*.5-t2*.25);as=mix(as*mix(vec3(.17,.12,.075),vec3(.27,.205,.14),clamp(t2*.8+(b.g-.4),0.,1.)),gv*vec3(.25,.215,.165),gk);f=mix(f,gf,gk);vec3 gg=TA(P/2.4,0.,dx/2.4,dy/2.4)*vec3(.115,.135,.045);as=mix(as,gg,(1.-smoothstep(.1,.42,au+(e.g-.5)*.9))*.85);r0=.95;}
        else if(conc){as=mix(vec3(dot(as,vec3(.333))),as2,.35)*(vS<4.5?vec3(.115,.118,.12):vec3(.27,.265,.25));if(vS>4.5){vec2 g=abs(fract(vec2(u,v)/7.5)-.5);float jn=step(.4965,max(g.x,g.y))*nk;as*=(1.-.55*jn)*(.9+.2*hs(floor(vec2(u,v)/7.5+.5)));f.z-=jn*.4;}else as*=1.-.45*exp(-u*u/30.)*(.6+.6*b.g);}
        else{as=mix(as,as*as2,.5)*(trk?vec3(.068,.069,.072):vec3(.092,.091,.089));as*=.72+.62*b.g;as*=1.+.13*tr;as*=1.-.2*oil*(.4+e.g);r0-=.14*tr;
          float cell=floor(v/23.),hq=floor(vR.w*10.+.5),h1=hs(vec2(cell,hq)),h2=hs(vec2(cell,hq+3.)),px=(h2-.5)*hw*1.2,pw=.9+h1*1.3,pv=mod(v,23.)-11.5,pl=1.5+h2*5.;float pd=max(abs(u-px)-pw,abs(pv)-pl);if(h1>.62&&!trk){float in1=1.-smoothstep(-.02,.02,pd);as*=mix(1.,.62,in1);as*=1.-.55*(1.-smoothstep(.03,.06,abs(pd)));f.xy*=mix(1.,.6,in1);}
          as=mix(as,vec3(.17,.145,.105)*(.5+f.z),smoothstep(hw-.75,hw-.02,au+(e.g-.5)*.7)*.45*(town?.4:1.));}
        if(vS<.5||vS>6.5){L=max(ln(u,0.,.06)*dash(v,4.,12.),ln(au,hw-.22,.06));if(vS>6.5)L=max(ln(u,0.,.06),ln(au,hw-.2,.06));L*=mk;}
        else if(vS<1.5){L=max(max(ln(au,.32,.07),ln(au,hw-1.7,.09)),ln(au,(hw-1.7)*.5+.16,.07)*dash(v,6.,18.))*mk;}
        else if(town){L=ln(u,0.,.05)*dash(v,3.,9.)*mk;}
        else if(vS>3.5&&vS<4.5){L=max(ln(u,0.,.3)*dash(v,30.,50.),ln(au,hw-1.2,.35));if(v>30.&&v<60.||v<1350.&&v>1320.)L=max(L,step(.45,fract(u/2.4))*step(au,hw-3.));}
        else if(trk){L=ln(au,hw-1.15,.08);float k=smoothstep(hw-1.,hw-.95,au);as=mix(as,mix(vec3(.50,.035,.03),vec3(.6),step(.5,fract(v/3.)))*(.6+.5*f.z),k);as*=1.-.35*exp(-pow(abs((u-sin(v*.012)*3.)/1.7),2.))*(1.-k);float s=step(abs(v-40.),.9);as=mix(as,vec3(step(.5,fract(u*.55+step(.0,v-40.)*.5))*.65),s*(1.-k));}
        float wear=smoothstep(.12,.42,f.z+.42-e.g*.42-b.r*.12+.1);L*=mix(.92,wear,nk*.9);as=mix(as,vec3(.60,.59,.55)*(.8+.2*a.r),L*.94);f.xy*=1.-L*.55;r0=mix(r0,.62,L);
        // Rand: Gehweg, Bankett, Gras
        if(sh>.001){vec3 gr,gf;float gr0=.95;if(town){vec2 pq=P/1.9;
          #if RELIEF>0
          if(dist<22.)pq=relief(pq,7.,st*.028/1.9,float(RELIEF),dx/1.9,dy/1.9);
          #endif
          gr=TA(pq,7.,dx/1.9,dy/1.9)*vec3(.27,.255,.235)*(.75+.5*b.g);gf=TF(pq,7.,dx/1.9,dy/1.9);gr0=.85;float kb=1.-smoothstep(hw+.17,hw+.2,au);vec3 cs=vec3(.36,.35,.33)*(.7+.4*a.r)*(1.-.6*step(.985,fract(v)));gr=mix(gr,cs,kb);gf.xy*=1.-kb;gr*=1.-.65*(1.-smoothstep(hw,hw+.05,au));}
          else{vec2 pq=P/2.6;
          #if RELIEF>0
          if(dist<20.)pq=relief(pq,6.,st*.06/2.6,float(RELIEF),dx/2.6,dy/2.6);
          #endif
          gr=TA(pq,6.,dx/2.6,dy/2.6)*vec3(.225,.2,.16);gf=TF(pq,6.,dx/2.6,dy/2.6);vec3 g2=TA(P/3.1,0.,dx/3.1,dy/3.1)*vec3(.125,.14,.05),h2=TF(P/3.1,0.,dx/3.1,dy/3.1);float gk=smoothstep(.3,.62,smoothstep(hw+.15,hw+1.7,au)*1.1+h2.z*.35-gf.z*.3+(e.g-.5)*.8+(trk?.6:0.));gr=mix(gr,g2,gk);gf=mix(gf,h2,gk);}
          as=mix(as,gr,sh);f=mix(f,gf,sh);r0=mix(r0,gr0,sh);}
        // Nässe: Film auf den Kuppen, Pfützen in Spurrinnen und Senken
        float lvl=uWet*(dirt?1.1:1.),dip=b.g*.7+e.b*.2-f.z*.07+.10*tr*(1.-sh)+rut*.16+smoothstep(hw-1.1,hw-.1,au)*.09*(1.-sh);gPud=smoothstep(0.,.05,dip-mix(.80,.46,lvl))*smoothstep(0.,.12,uWet)*(1.-sh*(town?.3:.85));float film=clamp(uWet*1.5-.05,0.,1.)*(town?1.:1.-sh*.4);
        as*=1.-.46*max(film*.85,gPud);rgh=mix(mix(r0,.36,film*.75),.03,gPud);vec2 rp=vec2(0.);if(uRainK>.02&&gPud>.01&&dist<50.){vec2 g=vW.xz*2.6;for(int i=0;i<2;i++){vec2 c=floor(g+float(i)*.5),o=fract(g+float(i)*.5)-.5;float t=fract(uTime*1.4+hs(c+float(i)*7.)),d=length(o)*2.;rp+=normalize(o+1e-4)*sin((d-t)*22.)*exp(-pow(abs((d-t)*7.),2.))*(1.-t)*uRainK*.16;}}
        nWp=normalize(normalize(vNw)+vec3(f.x,0.,f.y)*mix(dirt?.9:.62,.0,gPud)*mix(.45,1.,nk)*(1.-film*.35)+vec3(rp.x,0.,rp.y));as*=mix(1.,.7+.42*f.z,nk*(1.-gPud));diffuseColor.rgb=as;`,
        '#include <roughnessmap_fragment>': 'float roughnessFactor=rgh;', '#include <normal_fragment_maps>': 'normal=normalize((viewMatrix*vec4(nWp,0.)).xyz);',
        '#include <lights_fragment_maps>': '#include <lights_fragment_maps>\n{float k=max(gPud,clamp(uWet*1.5-.05,0.,1.)*.45);if(k>.01&&dist<140.){vec3 dn=nWp-normalize(vNw);vec4 mi=mirror(vW,dn.xz*.09,mix(.011,.0007,gPud));radiance=mix(radiance,mi.rgb,mi.a*k*(1.-smoothstep(90.,140.,dist)));}}' }).replace('#define LOOK', '#define LOOK\n#define RELIEF ' + Q.relief);
    });
  }
  // Stoff mit Eckpunktfarbe, Schmutz und feiner Körnung
  function stoff(key, rough, grain, metal = 0) { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }); return extend(m, 'stoff' + key, p => { p.vertexShader = sub(p.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vWp,vWn;', '#include <begin_vertex>': `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vWp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;vWn=mat3(modelMatrix)*mat3(instanceMatrix)*normal;
      #else
      vWp=(modelMatrix*vec4(position,1.)).xyz;vWn=mat3(modelMatrix)*normal;
      #endif` }); p.fragmentShader = sub(p.fragmentShader, { '#include <common>': '#include <common>\nvarying vec3 vWp,vWn;float gG;', '#include <color_fragment>': `#include <color_fragment>\nvec3 an=abs(vWn);vec2 gq=an.y>.6?vWp.xz:an.x>an.z?vWp.zy:vWp.xy;vec3 g1=texture2D(uDet,gq/3.7).rgb,g2=texture2D(uDet,gq/vec2(1.3,6.)).rgb;gG=g1.r*.5+g2.g*.5;diffuseColor.rgb*=1.+(gG-.5)*${grain.toFixed(2)}+(texture2D(uDet,gq/19.).g-.5)*${(grain * .7).toFixed(2)};diffuseColor.rgb*=1.-uWet*.25*step(.5,vWn.y);`, '#include <roughnessmap_fragment>': 'float roughnessFactor=clamp(roughness+(gG-.5)*.3-uRainK*.25,.05,1.);' }); }); }
  const TF = 'mat3 tf(vec3 p,vec3 n,vec2 q){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(q),d=dFdy(q);vec3 x=cross(b,n),y=cross(n,a),t=x*c.x+y*d.x,s=x*c.y+y*d.y;float k=inversesqrt(max(1e-12,max(dot(t,t),dot(s,s))));return mat3(t*k,s*k,n);}';
  function houseMats(fe) {
    const w = new THREE.MeshStandardMaterial({ map: Look.T.wall, vertexColors: true, roughness: .92, emissiveMap: fe, emissive: 0xffffff, emissiveIntensity: 0 }); extend(w, 'wand', p => { p.uniforms.uF = { value: Look.T.wallF }; p.vertexShader = sub(p.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vWp;', '#include <begin_vertex>': '#include <begin_vertex>\nvWp=position;' }); p.fragmentShader = sub(p.fragmentShader, { '#include <common>': '#include <common>\nvarying vec3 vWp;uniform sampler2D uF;vec3 gF;float gM;' + TF,
      '#include <map_fragment>': 'vec4 sm=texture2D(map,vMapUv);gF=texture2D(uF,vMapUv).rgb;gM=smoothstep(.3,.7,gF.b);float lu=dot(sm.rgb,vec3(.333));', '#include <color_fragment>': 'vec3 g1=texture2D(uDet,vec2(vWp.x+vWp.z,vWp.y)/7.).rgb,g2=texture2D(uDet,vec2(vWp.x+vWp.z,vWp.y*.16)/2.3).rgb;vec2 fq=abs(fract(vMapUv*4.)-.5);float fr=step(fq.x,.285)*step(fq.y,.325);vec3 wc=mix(sm.rgb*mix(vColor,vec3(.92),fr),sm.rgb*.55,gM);wc*=1.-(1.-gM)*(.24*smoothstep(.45,.8,g2.g)+.16*(g1.g-.4));diffuseColor.rgb=wc;', '#include <roughnessmap_fragment>': 'float roughnessFactor=mix(.92,.05,gM);', '#include <normal_fragment_maps>': '{mat3 t=tf(-vViewPosition,normal,vMapUv);vec2 c=floor(vMapUv*4.);vec2 r=fract(sin(vec2(dot(c,vec2(12.9,78.2)),dot(c,vec2(39.3,11.1))))*43758.5)-.5;vec2 d=gF.xy*2.-1.;normal=normalize(t*vec3(mix(vec2(d.x,-d.y)*.9,r*.035,gM),1.));}', '#include <lights_physical_fragment>': '#include <lights_physical_fragment>\nmaterial.specularColor=mix(material.specularColor,vec3(.09),gM);' }); });
    const r = new THREE.MeshStandardMaterial({ map: Look.T.roof, vertexColors: true, roughness: .8 }); extend(r, 'dach', p => { p.uniforms.uF = { value: Look.T.roofF }; p.vertexShader = sub(p.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vWp;', '#include <begin_vertex>': '#include <begin_vertex>\nvWp=position;' }); p.fragmentShader = sub(p.fragmentShader, { '#include <common>': '#include <common>\nvarying vec3 vWp;uniform sampler2D uF;' + TF, '#include <color_fragment>': '#include <color_fragment>\ndiffuseColor.rgb*=.75+.5*texture2D(uDet,vWp.xz/11.).g;diffuseColor.rgb*=1.-uWet*.3;', '#include <roughnessmap_fragment>': 'float roughnessFactor=mix(.8,.35,uWet);', '#include <normal_fragment_maps>': '{mat3 t=tf(-vViewPosition,normal,vMapUv);vec2 d=texture2D(uF,vMapUv).xy*2.-1.;normal=normalize(t*vec3(d.x,-d.y,1.));}' }); });
    return [w, r];
  }

    function roads() {
    const brd = [];
    for (const r of World.roads) {
      const mat = roadMat(r.order), style = r.dirt ? 3 : r.town ? 2 : r.id === 'b1' ? 1 : r.id === 'pass' ? 7 : STYLE[r.style] || 0, prof = [[-r.hw - 2.4, -.61], [-r.hw - .8, -.05], [-r.hw, 0], [0, 0], [r.hw, 0], [r.hw + .8, -.05], [r.hw + 2.4, -.61]], P = prof.length; if (r.town) { prof[0][0] = -r.hw - 2.6; prof[0][1] = -.12; prof[6][0] = r.hw + 2.6; prof[6][1] = -.12; }
      for (let s = 0; s < r.n; s += 64) {
        const e = Math.min(r.n, s + 64), p = [], a = [], st = [], ix = [];
        for (let i = s; i <= e; i++) for (let k = 0; k < P; k++) {
          const o = prof[k][0], x = r.x[i] - r.tz[i] * o, z = r.z[i] + r.tx[i] * o; let y = r.y[i]; if (r.order) { const q = World.nearestRoad(x, z, r.order); if (q.road) { const d = q.d - q.road.hw; y = d < 0 ? q.y - .015 : d < 10 ? lerp(q.y, y, smooth(0, 10, d)) : y; } }
          p.push(x, y + prof[k][1], z); a.push(o, i * r.step, r.mark[i], r.hw); st.push(style); if (i < e && k < P - 1) { const q = (i - s) * P + k; ix.push(q, q + 1, q + P, q + P, q + 1, q + P + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('aS', new THREE.Float32BufferAttribute(st, 1)); g.setIndex(ix); g.computeVertexNormals(); const nn = g.attributes.normal; if (nn.getY(3) < 0) { for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; g.setIndex(ix); g.computeVertexNormals(); }
        const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = -r.order * .01; scene.add(m);
      }
      // Brücken
      for (let i = 0; i < r.n; i++) if (r.bridge[i]) {
        const j = i + 1, L = Math.hypot(r.x[j] - r.x[i], r.z[j] - r.z[i]), rot = Math.atan2(r.x[j] - r.x[i], r.z[j] - r.z[i]), pi = Math.atan2(r.y[j] - r.y[i], L), mx = (r.x[i] + r.x[j]) / 2, mz = (r.z[i] + r.z[j]) / 2, my = (r.y[i] + r.y[j]) / 2;
        brd.push([box(r.hw * 2 + 1.6, 1.1, L + .3, 0, -.64, 0).rotateX(-pi).rotateY(rot).translate(mx, my, mz), '#a19f97']); const gy = World.terrainH(mx, mz);
        if (i % 9 === 4 && my - gy > 5) { const h = my - gy + 1; brd.push([box(r.hw * 1.5, h, 1.7, 0, -h / 2 - 1, 0).rotateY(rot).translate(mx, my, mz), '#8f8d86']); for (const q of [-.5, 0, .5]) World.addCol({ x: mx + Math.cos(rot) * r.hw * q * 1.2, z: mz - Math.sin(rot) * r.hw * q * 1.2, r: 1.1, y0: gy - 2, y1: my - 1.8, kind: 'haus' }); }
      }
      if (r.id === 'b1') { // Schrägseilbrücke über den Fjord
        const b = [...r.bridge.keys()].filter(i => r.bridge[i]), i0 = b[0], i1 = b[b.length - 1], len = i1 - i0;
        for (const f of [.24, .76]) { const i = Math.round(i0 + len * f), rot = Math.atan2(r.tx[i], r.tz[i]), y = r.y[i]; for (const q of [-1, 1]) { const o = r.hw + 1.7, x = r.x[i] - r.tz[i] * o * q, z = r.z[i] + r.tx[i] * o * q; brd.push([box(1.7, 74, 2.6, 0, 37 - 24, 0).rotateY(rot).translate(x, y, z), '#d8d6cf']); World.addCol({ x, z, r: 1.3, y0: y - 30, y1: y + 40, kind: 'haus' });
            for (let k = 1; k <= 7; k++) for (const d of [-1, 1]) { const j = clamp(i + d * k * 2, i0 - 1, i1 + 1), a = new V3(x, y + 47 - k * 1.2, z), e = new V3(r.x[j] - r.tz[j] * (r.hw + .9) * q, r.y[j], r.z[j] + r.tx[j] * (r.hw + .9) * q), v = new V3().subVectors(e, a), g = new THREE.CylinderGeometry(.07, .07, v.length(), 5, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), v.clone().normalize())); g.translate((a.x + e.x) / 2, (a.y + e.y) / 2, (a.z + e.z) / 2); brd.push([g, '#e8e6df']); } }
          brd.push([box(r.hw * 2 + 3.4, 1.8, 2, 0, 44, 0).rotateY(rot).translate(r.x[i], y, r.z[i]), '#d8d6cf']); }
      }
    }
    if (brd.length) { const m = new THREE.Mesh(merge(brd), stoff('beton', .85, .5)); m.castShadow = m.receiveShadow = true; scene.add(m); }
    // Leitplanken
    const bg = new THREE.BufferGeometry(), f = [[.02, .48], [-.03, .5], [-.035, .53], [.035, .575], [.035, .61], [-.035, .65], [.035, .69], [.035, .725], [-.035, .77], [-.03, .8], [.02, .82]], bp = [], bi = []; for (const z of [-.5, .5]) for (const q of f) bp.push(q[0], q[1], z); for (let k = 0; k < 10; k++) bi.push(k, k + 1, k + 11, k + 11, k + 1, k + 12); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setIndex(bi); bg.computeVertexNormals();
    const rm = new THREE.MeshStandardMaterial({ color: 0x9da3a6, roughness: .42, metalness: .85, side: THREE.DoubleSide }), n = World.rails.length, a = new THREE.InstancedMesh(bg, rm, n), b = new THREE.InstancedMesh(box(.08, .95, .12, .06, .3, 0), rm, n), o = new THREE.Object3D(); World.rails.forEach((r, i) => { o.position.set((r.ax + r.bx) / 2, (r.ay + r.by) / 2, (r.az + r.bz) / 2); const L = Math.hypot(r.bx - r.ax, r.bz - r.az); o.rotation.set(-Math.atan2(r.by - r.ay, L), Math.atan2(r.bx - r.ax, r.bz - r.az), 0, 'YXZ'); o.scale.set(1, 1, L * 1.03); o.updateMatrix(); a.setMatrixAt(i, o.matrix); o.scale.set(1, 1, 1); o.updateMatrix(); b.setMatrixAt(i, o.matrix); }); a.frustumCulled = b.frustumCulled = false; a.castShadow = b.castShadow = a.receiveShadow = true; scene.add(a, b);
  }

  // ---------- Gebäude ----------
  let wallMat, lampHead, lampGlow, lampPool; const rotors = [];
  function facade() { // 4 x 4 Felder zu je 3,2 x 3,1 m
    const S = 512, c = document.createElement('canvas'), e = document.createElement('canvas'); c.width = c.height = e.width = e.height = S; const g = c.getContext('2d'), h = e.getContext('2d'), R = World.rng(5); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); h.fillStyle = '#000'; h.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(90,80,60,${R() * .07})`; g.fillRect(R() * S, R() * S, 3 + R() * 9, 2 + R() * 4); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = i * 128 + 36, y = j * 128 + 30, w = 56, k = 66; g.fillStyle = 'rgba(60,50,40,.35)'; g.fillRect(x - 6, y - 5, w + 14, k + 14); g.fillStyle = '#f3f1ea'; g.fillRect(x - 5, y - 5, w + 10, k + 10); g.fillStyle = '#c4bfb2'; g.fillRect(x - 8, y + k + 4, w + 16, 5); const gr = g.createLinearGradient(x, y, x + w, y + k); gr.addColorStop(0, '#5d7484'); gr.addColorStop(.5, '#1f2a33'); gr.addColorStop(1, '#10161b'); g.fillStyle = gr; g.fillRect(x, y, w, k); g.fillStyle = '#f3f1ea'; g.fillRect(x + w / 2 - 2, y, 4, k); g.fillRect(x, y + k * .32, w, 3); if ((i + j) % 3 === 0) { g.fillStyle = '#e2ddd0'; g.globalAlpha = .55; g.fillRect(x, y, w * .3, k); g.fillRect(x + w * .75, y, w * .25, k); g.globalAlpha = 1; }
      if (R() < .55) { h.fillStyle = ['#ffcf83', '#ffdca4', '#ffc06a', '#dfe9ff'][R() * 4 | 0]; h.fillRect(x, y, w, k); h.fillStyle = '#000'; h.fillRect(x + w / 2 - 2, y, 4, k); } }
    const t = q => { const a = new THREE.CanvasTexture(q); a.wrapS = a.wrapT = THREE.RepeatWrapping; a.colorSpace = THREE.SRGBColorSpace; a.anisotropy = 4; return a; }; return [t(c), t(e)];
  }
  function buildings() {
    const wall = { p: [], n: [], u: [], c: [] }, roof = { p: [], n: [], u: [], c: [] }, L = [], M = new THREE.Matrix4(), v = new V3(), nn = new V3(), col = C('#000');
    const quad = (B, b, pts, uv, color) => { M.makeRotationY(b.rot); M.setPosition(b.x, b.y, b.z); const P = pts.map(q => new V3(...q).applyMatrix4(M)); nn.subVectors(P[1], P[0]).cross(v.subVectors(P[2], P[0])).normalize(); col.set(color); const tri = pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]; for (const i of tri) { B.p.push(P[i].x, P[i].y, P[i].z); B.n.push(nn.x, nn.y, nn.z); B.u.push(...uv[i]); B.c.push(col.r, col.g, col.b); } };
    const add = (b, g, color) => L.push([g.rotateY(b.rot).translate(b.x, b.y, b.z), color]);
    const walls = (b, h, color, win = 1) => { const w = b.w / 2, d = b.d / 2, nx = Math.max(1, Math.round(b.w / 3.2)) / 4, nz = Math.max(1, Math.round(b.d / 3.2)) / 4, o = (b.seed * 4 | 0) / 4 || 0, ny = h / 3.1 / 4 * win, y0 = .4 / 12.4; const U = n => win ? [[o, y0], [o + n, y0], [o + n, y0 + ny], [o, y0 + ny]] : [[0, 0], [.05, 0], [.05, .05], [0, .05]]; const B = -.8; for (const [a, c, n] of [[[-w, d], [w, d], nx], [[w, d], [w, -d], nz], [[w, -d], [-w, -d], nx], [[-w, -d], [-w, d], nz]]) { const uv = U(n); quad(wall, b, [[a[0], 0, a[1]], [c[0], 0, c[1]], [c[0], h, c[1]], [a[0], h, a[1]]], uv, color); quad(wall, b, [[a[0], B, a[1]], [c[0], B, c[1]], [c[0], .02, c[1]], [a[0], .02, a[1]]], [[0, 0], [.03, 0], [.03, .02], [0, .02]], '#8b8780'); } };
    const gable = (b, h, k, color, wc, ov = .5) => { const w = b.w / 2, d = b.d / 2, r = d * k, oy = ov * k, s = (x, z) => [x / 3, z / 3], H = h + r, l = Math.hypot(d + ov, r + oy); for (const q of [1, -1]) { quad(roof, b, q > 0 ? [[-w - ov, h - oy, d + ov], [w + ov, h - oy, d + ov], [w + ov, H, 0], [-w - ov, H, 0]] : [[w + ov, h - oy, -d - ov], [-w - ov, h - oy, -d - ov], [-w - ov, H, 0], [w + ov, H, 0]], [s(0, 0), s(b.w + 2 * ov, 0), s(b.w + 2 * ov, l), s(0, l)], color); quad(roof, b, q > 0 ? [[w + ov, h - oy - .16, d + ov], [-w - ov, h - oy - .16, d + ov], [-w - ov, H - .16, 0], [w + ov, H - .16, 0]] : [[-w - ov, h - oy - .16, -d - ov], [w + ov, h - oy - .16, -d - ov], [w + ov, H - .16, 0], [-w - ov, H - .16, 0]], [[0, 0], [0, 0], [0, 0], [0, 0]], '#4d443b'); }
      quad(wall, b, [[w, h, d], [w, h, -d], [w, H, 0]], [[0, 0], [.03, 0], [.03, .02]], wc); quad(wall, b, [[-w, h, -d], [-w, h, d], [-w, H, 0]], [[0, 0], [.03, 0], [.03, .02]], wc); };
    const post = (b, x, z, r, h) => { const c = Math.cos(b.rot), s = Math.sin(b.rot); World.addCol({ x: b.x + c * x + s * z, z: b.z - s * x + c * z, r, y0: b.y - 1, y1: b.y + h, kind: 'mast' }); };
    for (const b of World.buildings) {
      if (b.k === 'haus') { walls(b, b.h, b.col); { // Sockel, Gesims, Dachrinne, Fallrohre
          add(b, box(b.w + .14, 1.5, b.d + .14, 0, -.35, 0), '#77736b'); add(b, box(b.w + .22, .16, b.d + .22, 0, b.h - .28, 0), '#d5d0c4'); add(b, box(b.w + .34, .12, b.d + .34, 0, b.h - .14, 0), '#e0dbd0'); for (const q of [-1, 1]) { if (!b.flat) add(b, cyl(.09, .09, b.w + 1, 8, 0, b.h - (b.w > 13 ? .3 : .4), q * (b.d / 2 + .56), 'x'), '#6d6458'); add(b, cyl(.05, .05, b.h - .4, 7, q * (b.w / 2 - .35), b.h / 2 - .2, b.d / 2 + .1), '#6d6458'); } if (b.h > 8 && b.seed > .45) for (let y = 1; y < Math.floor(b.h / 3.1); y++) { const x = (b.seed > .7 ? -1 : 1) * Math.min(3.2, b.w * .25); add(b, box(2.5, .14, 1.15, x, y * 3.1 + .12, b.d / 2 + .57), '#b9b4a8'); add(b, box(2.5, .05, .05, x, y * 3.1 + 1.15, b.d / 2 + 1.1), '#22262a'); for (let k = -6; k <= 6; k++) add(b, box(.022, 1, .022, x + k * .2, y * 3.1 + .65, b.d / 2 + 1.1), '#22262a'); for (const q of [-1, 1]) add(b, box(.03, .05, 1.1, x + q * 1.24, y * 3.1 + 1.15, b.d / 2 + .57), '#22262a'); } } if (b.flat) { add(b, box(b.w + .4, .5, b.d + .4, 0, b.h + .1, 0), '#6f6c66'); add(b, box(2.6, 1.6, 2.2, b.w * .2, b.h + 1, 0), '#a5a29a'); } else { gable(b, b.h, b.w > 13 ? .62 : .8, b.roof, b.col); add(b, box(.7, 1.7, .7, b.w * .24, b.h + b.d * .36, -b.d * .14), '#8a4a38'); }
        add(b, box(1.25, 2.3, .16, b.w * .02, 1.15, b.d / 2 + .02), ['#5a3a28', '#2f4a3f', '#33475f', '#7a2f28'][b.seed * 4 | 0]); add(b, box(1.7, .22, 1, b.w * .02, .1, b.d / 2 + .5), '#a5a29a'); add(b, box(1.7, .1, .9, b.w * .02, 2.6, b.d / 2 + .4), '#6b5d50'); if (b.w > 13.5) add(b, box(b.w * .7, .12, 1.3, 0, 3.05, b.d / 2 + .7), ['#b5402f', '#2f6a5a', '#d6a12f'][b.seed * 3 | 0]); }
      if (b.k === 'kirche') { walls(b, b.h, b.col, 0); gable(b, b.h, 1.1, b.roof, b.col); for (const q of [-1, 1]) for (let i = 0; i < 4; i++) add(b, box(.1, 5, 1.3, q * 6.5, 6, -8 + i * 5), '#2a3a48'); add(b, box(7, 27, 7, 0, 13.5, 14), b.col); add(b, new THREE.ConeGeometry(5.4, 15, 4).rotateY(Math.PI / 4).translate(0, 34.4, 14), b.roof); add(b, box(1.8, 3.4, .2, 0, 1.7, 17.5), '#4a2f20'); for (const q of [-1, 1]) add(b, new THREE.CylinderGeometry(1.5, 1.5, .12, 24).rotateX(Math.PI / 2).translate(0, 22, 14 + q * 3.52), '#f5f2e8'); add(b, box(.14, 1.3, .05, 0, 22.5, 17.65), '#111'); add(b, box(.9, .14, .05, .4, 22, 17.65), '#111'); post(b, 0, 14, 3.8, 27); }
      if (b.k === 'tanke') { add(b, box(16, .9, 10, 0, 5.2, 0), '#f2f2ee'); add(b, box(16.1, .4, 10.1, 0, 5.2, 0), '#c3261f'); for (const x of [-5, 5]) { add(b, box(.45, 5, .45, x, 2.5, 0), '#d8d8d4'); add(b, box(4.4, .18, 1.2, x, .1, 0), '#9b9a94'); add(b, box(.95, 1.9, .6, x + 1, 1.05, 0), '#c3261f'); add(b, box(.8, .5, .62, x + 1, 1.5, 0), '#12181c'); post(b, x, 0, .35, 5); post(b, x + 1, 0, .5, 2); } add(b, box(14, 3.6, 6, 0, 1.8, -10), '#e8e8e2'); add(b, box(12, 2.2, .1, 0, 1.4, -6.95), '#1c2830'); add(b, box(14.2, .5, 6.2, 0, 3.7, -10), '#c3261f'); add(b, box(26, .06, 14, 0, .12, 0), '#6b6c6c'); const c = Math.cos(b.rot), s = Math.sin(b.rot); World.addCol({ x: b.x - s * 10, z: b.z - c * 10, hx: 7, hz: 3, rot: b.rot, y0: b.y - 2, y1: b.y + 4, kind: 'haus' }); }
      if (b.k === 'halle') { walls(b, b.h * .62, b.col, 0); const g = new THREE.CylinderGeometry(b.w / 2 + .4, b.w / 2 + .4, b.d + 1, 28, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, .3, 1).translate(0, b.h * .62, 0); add(b, g, b.roof); add(b, box(b.w * .72, b.h * .52, .3, 0, b.h * .26, b.d / 2 + .02), '#59666d'); for (let i = -4; i <= 4; i++) add(b, box(.12, b.h * .52, .4, i * b.w * .08, b.h * .26, b.d / 2 + .05), '#3e484e'); }
      if (b.k === 'tower') { add(b, box(6, 21, 6, 0, 10.5, 0), b.col); add(b, cyl(5.6, 4.4, 3.4, 8, 0, 22.6), '#1b2730'); add(b, cyl(6, 6, .5, 8, 0, 24.5), '#e6e6e0'); add(b, cyl(5, 3.4, 1, 8, 0, 20.6), '#d2d2cc'); add(b, cyl(.06, .1, 6, 5, 0, 27), '#c3261f'); }
      if (b.k === 'tribuene') { for (let i = 0; i < 7; i++) { add(b, box(b.w, .9 + i * .8, 1.5, 0, (.9 + i * .8) / 2, b.d / 2 - 1 - i * 1.5), i % 2 ? '#8b9095' : '#a4a9ad'); add(b, box(b.w - 2, .35, .4, 0, 1.1 + i * .8, b.d / 2 - 1.2 - i * 1.5), i % 2 ? '#c3261f' : '#e8e8e4'); } add(b, box(b.w + 2, .3, 11, 0, 11, -1, .06), '#e9e9e5'); for (let i = -3; i <= 3; i++) add(b, box(.35, 11, .35, i * 9.5, 5.5, -b.d / 2 + .5), '#59666d'); }
      if (b.k === 'scheune') { walls(b, b.h, b.col, 0); gable(b, b.h, 0, b.roof, b.col, .1); gable({ ...b, rot: b.rot + Math.PI / 2, w: b.d, d: b.w }, b.h, .75, b.roof, b.col); add(b, box(5, 4.6, .2, 0, 2.3, b.d / 2 + .05), '#e9e4d8'); add(b, box(4.4, 4.1, .25, 0, 2.1, b.d / 2 + .06), '#6d221c'); }
      if (b.k === 'leuchtturm') { for (let i = 0; i < 5; i++) add(b, cyl(lerp(3.2, 2.1, (i + 1) / 5), lerp(3.2, 2.1, i / 5), 4.6, 20, 0, 2.3 + i * 4.6), i % 2 ? '#f3f1ea' : '#c3261f'); add(b, cyl(3, 3, .4, 20, 0, 23.2), '#2a2d30'); add(b, cyl(1.5, 1.5, 2.6, 12, 0, 24.6), '#ffe9ae'); add(b, new THREE.ConeGeometry(2, 1.8, 16).translate(0, 26.8, 0), '#c3261f'); }
      if (b.k === 'funkturm') { for (let i = 0; i < 8; i++) add(b, cyl(lerp(1.7, .3, (i + 1) / 8), lerp(1.7, .3, i / 8), 7, 6, 0, 3.5 + i * 7), i % 2 ? '#f3f1ea' : '#c3261f'); for (const y of [22, 30, 37]) for (const a of [0, 2, 4]) add(b, cyl(1, 1, .5, 14, 0, 0, 0, 'z').translate(0, y, 1.5).rotateY(a + y), '#e8e8e4'); add(b, box(5, 3, 4, 4.5, 1.5, 0), '#d5d2c8'); }
    }
    const G = B => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3)); return g; };
    const [, fe] = facade(), hm = houseMats(fe); wallMat = hm[0]; const plain = stoff('', .72, .5);

    // Rampen, Schilder, Masten
    for (const r of World.ramps) { const n = r.kind ? 48 : 1, p = [], ix = [], w = r.wid / 2, nv = r.kind === 'offset' || r.kind === 'bank' ? 4 : 1, f = nv + 1; for (let i = 0; i <= n; i++) for (let k = 0; k <= nv; k++) { const u = r.len * i / n, vv = lerp(-w, w, k / nv), c = Math.cos(r.rot), s = Math.sin(r.rot), u2 = clamp(u, .001, r.len - .001), v2 = clamp(vv, -w + .001, w - .001); p.push(r.x + s * u + c * vv, World.rampH(r, r.x + s * u2 + c * v2, r.z + c * u2 - s * v2), r.z + c * u - s * vv); if (i < n && k < nv) { const q = i * f + k; ix.push(q, q + f, q + 1, q + 1, q + f, q + f + 1); } }
      const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); top.setIndex(ix); top.computeVertexNormals(); L.push([top, r.dirt ? '#8d7452' : r.kind === 'waves' || r.kind === 'offset' ? '#d6a12f' : '#c9a26a']);
      const sp = [], si = []; for (let i = 0; i <= n; i++) for (const k of [0, nv]) { const q = (i * f + k) * 3; sp.push(p[q], p[q + 1], p[q + 2], p[q], r.y - .3, p[q + 2]); if (i < n) { const a = i * 4 + (k ? 2 : 0), b = a + 4; k ? si.push(a, a + 1, b, b, a + 1, b + 1) : si.push(a, b, a + 1, a + 1, b, b + 1); } } const e = n * 4; si.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si); const s2 = sg.toNonIndexed(); s2.computeVertexNormals(); L.push([s2, r.dirt ? '#6b563c' : '#c3261f']); }
    for (const c of World.cams) { L.push([box(.12, 1.9, .12, 0, .8, 0).rotateY(c.rot).translate(c.x, c.y, c.z), '#5b5f63'], [box(.5, .75, .42, 0, 1.75, 0).rotateY(c.rot).translate(c.x, c.y, c.z), '#c9ccd0'], [cyl(.13, .13, .1, 14, 0, 1.85, -.22, 'z').rotateY(c.rot).translate(c.x, c.y, c.z), '#15181b']); }
    for (const t of World.turbines) { L.push([cyl(1.1, 2, 62, 16, t.x, t.y + 30, t.z), '#eceeee'], [box(2.6, 2.8, 7, 0, 62, .6).rotateY(2.4).translate(t.x, t.y, t.z), '#eceeee']); const bl = []; for (let i = 0; i < 3; i++) bl.push([new THREE.ConeGeometry(.95, 30, 5).scale(1, 1, .28).translate(0, 16, 0).rotateZ(i * 2.094), '#f2f4f4']); bl.push([new THREE.SphereGeometry(1.3, 12, 8), '#eceeee']); const m = new THREE.Mesh(merge(bl), plain), h = new THREE.Group(); h.position.set(t.x + Math.sin(2.4) * -3.6, t.y + 62, t.z + Math.cos(2.4) * -3.6); h.rotation.y = 2.4; h.add(m); m.rotation.z = t.x; rotors.push(m); scene.add(h); }
    const bw = new THREE.Mesh(G(wall), wallMat), br = new THREE.Mesh(G(roof), hm[1]), bp = new THREE.Mesh(merge(L), plain); for (const m of [bw, br, bp]) { m.castShadow = m.receiveShadow = true; scene.add(m); } bp.layers.set(3);
    // Laternen
    const o = new THREE.Object3D(), n = World.lamps.length, lp = new THREE.InstancedMesh(merge([[cyl(.06, .1, 6.6, 6, 0, 3.3, 0), '#5b6165'], [box(.09, .09, 1.7, 0, 6.6, .8), '#5b6165'], [box(.3, .1, .7, 0, 6.6, 1.7), '#474c50']]), plain, n); lampHead = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffc070, emissiveIntensity: 0 }); const lh = new THREE.InstancedMesh(box(.24, .03, .56, 0, 6.54, 1.7), lampHead, n), gp = []; const gc = document.createElement('canvas'); gc.width = gc.height = 64; const q = gc.getContext('2d'), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); for (let i = 0; i <= 12; i++) { const t = i / 12; gr.addColorStop(t, `rgba(255,${215 - 25 * t | 0},${155 - 40 * t | 0},${(Math.pow(1 - t, 3.2)).toFixed(3)})`); } q.fillStyle = gr; q.fillRect(0, 0, 64, 64); const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
    lampPool = new THREE.InstancedMesh(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: gt, color: 0xffa64d, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -90 }), n);
    World.lamps.forEach((l, i) => { o.position.set(l.x, l.y, l.z); o.rotation.set(0, l.rot, 0); o.updateMatrix(); lp.setMatrixAt(i, o.matrix); lh.setMatrixAt(i, o.matrix); const X = l.x + Math.sin(l.rot) * 1.8, Z = l.z + Math.cos(l.rot) * 1.8; gp.push(X, l.y + 6.4, Z); o.position.set(X, l.y + .5, Z); o.updateMatrix(); lampPool.setMatrixAt(i, o.matrix); }); lp.frustumCulled = lh.frustumCulled = lampPool.frustumCulled = false; lampPool.renderOrder = 1; scene.add(lp, lh, lampPool);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); lampGlow = new THREE.Points(pg, new THREE.PointsMaterial({ map: gt, color: 0xffb765, size: 4.2, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); lampGlow.frustumCulled = false; lampGlow.renderOrder = 3; scene.add(lampGlow); lampGlow.visible = lampPool.visible = false;
    // Leitpfosten
    const po = new THREE.InstancedMesh(merge([[box(.11, 1, .09, 0, .45, 0), '#f1f1ec'], [box(.115, .2, .095, 0, .78, 0), '#17191b'], [box(.05, .13, .1, 0, .78, 0), '#ffd9a0']]), plain, World.poles.length); World.poles.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.rot, 0); o.updateMatrix(); po.setMatrixAt(i, o.matrix); }); po.frustumCulled = false; scene.add(po);
    signs(plain);
  }
  function signTex(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
  const FONT = '"Barlow Semi Condensed", "DIN Alternate", "Arial Narrow", sans-serif';
  function signs(plain) {
    const poles = [], put = (tex, w, h, x, z, rot, y0 = 1.5) => { const y = World.ground(x, z).h, m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: .42 })); m.position.set(x, y + y0 + h / 2, z); m.rotation.y = rot; scene.add(m); const b = new THREE.Mesh(m.geometry, new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: .5, metalness: .6 })); b.position.copy(m.position); b.rotation.y = rot + Math.PI; b.translateZ(.02); scene.add(b); for (const q of w > 1.2 ? [-1, 1] : [0]) { const X = x + Math.cos(rot) * q * w * .36 - Math.sin(rot) * .04, Z = z - Math.sin(rot) * q * w * .36 - Math.cos(rot) * .04; poles.push([cyl(.035, .035, y0 + h, 6, X, y + (y0 + h) / 2, Z), '#8d9296']); World.addCol({ x: X, z: Z, r: .06, y0: y - 1, y1: y + y0 + h, kind: 'mast' }); } };
    const side = (id, at, dir, off = 2.6) => { const { r, i } = World.nearestOn(id, ...at), o = r.hw + off; return [r.x[i] - r.tz[i] * o * dir, r.z[i] + r.tx[i] * o * dir, Math.atan2(r.tx[i], r.tz[i]) + (dir > 0 ? Math.PI : 0)]; };
    const town = (n, s) => signTex(512, 256, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcb05'; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 18); g.fill(); g.fillStyle = '#111'; g.textAlign = 'center'; g.font = `600 92px ${FONT}`; g.fillText(n, w / 2, 128); g.font = `500 44px ${FONT}`; g.fillText(s, w / 2, 200); });
    const tH = town('Hafenau', 'Inselkreis'), tN = town('Nordkliff', 'Inselkreis'); for (const [id, at, d] of [['haupt', [-1300, 440], 1], ['s1', [-2050, 970], 1], ['haupt', [-1420, 1810], -1]]) { const p = side(id, at, d); put(tH, 1.9, .95, p[0], p[1], p[2]); } for (const [at, d] of [[[-90, -2262], 1], [[500, -2293], -1]]) { const p = side('kueste', at, d); put(tN, 1.9, .95, p[0], p[1], p[2]); }
    const way = (bg, fg, rows) => signTex(512, 96 * rows.length + 24, (g, w, h) => { g.fillStyle = fg; g.fillRect(0, 0, w, h); g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 14); g.fill(); g.fillStyle = fg; g.textBaseline = 'middle'; rows.forEach((r, i) => { const y = 12 + 96 * i + 50; g.font = `600 54px ${FONT}`; g.textAlign = r[1] === '>' ? 'right' : 'left'; g.fillText(r[0], r[1] === '>' ? w - 100 : 100, y); g.lineWidth = 9; g.strokeStyle = fg; g.beginPath(); if (r[1] === '^') { g.moveTo(52, y + 26); g.lineTo(52, y - 24); g.moveTo(34, y - 6); g.lineTo(52, y - 26); g.lineTo(70, y - 6); } else { const s = r[1] === '>' ? 1 : -1, x = s > 0 ? w - 52 : 52; g.moveTo(x - 26 * s, y); g.lineTo(x + 24 * s, y); g.moveTo(x + 6 * s, y - 18); g.lineTo(x + 26 * s, y); g.lineTo(x + 6 * s, y + 18); } g.stroke(); }); });
    for (const [id, at, d, rows, blue] of [['b1', [-1480, 380], 1, [['Hafenau', '>'], ['Testgelände', '^'], ['Passstraße', '^']], 1], ['b1', [-1120, 440], -1, [['Hafenau', '<'], ['Rennstrecke', '^']], 1], ['b1', [540, 975], 1, [['Passstraße', '<'], ['Testgelände', '^']], 1], ['b1', [860, 962], 1, [['Testgelände', '>'], ['Ostküste', '^']], 1], ['b1', [1160, 935], -1, [['Testgelände', '<'], ['Hafenau', '^']], 1], ['kueste', [-2285, -180], 1, [['Rennstrecke', '>'], ['Nordkliff', '^']]], ['kueste', [-2300, 480], 1, [['Hafenau B1', '>'], ['Nordkliff', '^']]], ['kueste', [-1700, 1650], -1, [['Dünen', '^'], ['Hafenau', '<']]], ['pass', [650, 760], 1, [['Gipfel', '^'], ['Steinbruch', '<']]]]) { const p = side(id, at, d, 3.6), h = rows.length * .62 + .15; put(way(blue ? '#1559a8' : '#ffcb05', blue ? '#fff' : '#111', rows), 3.3, h, p[0], p[1], p[2], 1.7); }
    // Kurventafeln in engen Kehren
    const cv = signTex(128, 128, (g, w) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.fillStyle = '#d0201b'; g.beginPath(); g.moveTo(20, 8); g.lineTo(62, 8); g.lineTo(108, 64); g.lineTo(62, 120); g.lineTo(20, 120); g.lineTo(66, 64); g.fill(); }), cp = []; for (const r of World.roads) if (r.id === 'pass') for (let i = 6; i < r.n - 6; i += 3) { const cr = r.tx[i - 3] * r.tz[i + 3] - r.tz[i - 3] * r.tx[i + 3]; if (Math.abs(cr) < .42) continue; const s = cr > 0 ? 1 : -1, o = r.hw + 1.75, x = r.x[i] - r.tz[i] * o * s, z = r.z[i] + r.tx[i] * o * s; if (World.nearestRoad(x, z).d < r.hw + 1) continue; cp.push([x, World.ground(x, z).h, z, Math.atan2(r.tz[i] * s, -r.tx[i] * s), s]); }
    const o = new THREE.Object3D(), im = new THREE.InstancedMesh(new THREE.PlaneGeometry(.75, .75), new THREE.MeshStandardMaterial({ map: cv, side: THREE.DoubleSide, roughness: .45 }), Math.max(1, cp.length)); cp.forEach((c, i) => { o.position.set(c[0], c[1] + 1.35, c[2]); o.rotation.set(0, c[3], c[4] > 0 ? 0 : Math.PI); o.updateMatrix(); im.setMatrixAt(i, o.matrix); poles.push([cyl(.03, .03, 1.1, 5, c[0], c[1] + .5, c[2]), '#8d9296']); }); im.frustumCulled = false; scene.add(im); scene.add(new THREE.Mesh(merge(poles), plain));
  }

  async function build(sc, r, quality, progress) {
    scene = sc; renderer = r; Q = quality; detail = noiseTex(); LU.uDet.value = detail; Look.initShadow(r, Q); buildSky(); terrain(); buildWater(); await progress(.8, 'Straßen werden asphaltiert'); roads(); await progress(.84, 'Hafenau wird gebaut'); buildings(); await progress(.89, 'Bäume werden gepflanzt'); Flora.build(sc, r, Q, vColor); await progress(.93, 'Bäume werden gepflanzt');
  }
  // Spiegelebene wählen: nasse Straße unter dem Auto oder nahe Wasserfläche
  const pN = new V3(0, 1, 0), pP = new V3(), wN = new V3(0, 1, 0), wP = new V3(), pp = {}; let pk = 0, pm1 = '';
  function plane(cam, veh, dt) {
    const x = veh[0], z = veh[2], c = cam.position; let wantW = 0; if (c.y < 45) for (let i = 0; i < 12 && !wantW; i++) { const a = i * .524; for (const r of [25, 70, 140]) if (World.terrainH(clamp(x + Math.sin(a) * r, -3190, 3190), clamp(z + Math.cos(a) * r, -3190, 3190)) < -.4) { wantW = 1; break; } }
    const o = World.nearestRoad(x, z), on = o.road && o.d < o.road.hw + 3, mode = LU.uWet.value > .02 && on ? 's' : wantW ? 'w' : ''; if (mode !== pm1) { pk -= dt * 4; if (pk <= 0) { pk = 0; pm1 = mode; pN.set(0, 0, 0); } } else pk = Math.min(1, pk + dt * 2.5); if (!pm1) return null;
    if (pm1 === 'w') return { n: wN, p: wP, k: pk }; const g = World.ground(x, z, veh[1] + .5), h = 6, hx = World.ground(x + h, z, veh[1] + 1).h - World.ground(x - h, z, veh[1] + 1).h, hz = World.ground(x, z + h, veh[1] + 1).h - World.ground(x, z - h, veh[1] + 1).h; let nx = -hx / (2 * h), nz = -hz / (2 * h); if (o.road) { const r = o.road, i = clamp(Math.round(World.nearestOn(r.id, x, z).i), 1, r.n - 1), s = (r.y[i + 1 > r.n ? i : i + 1] - r.y[i - 1]) / (2 * r.step); nx = -r.tx[i] * s; nz = -r.tz[i] * s; pP.set(r.x[i], r.y[i], r.z[i]); } else pP.set(x, g.h, z);
    wq.set(nx, 1, nz).normalize(); if (pN.lengthSq() < .1) pN.copy(wq); pN.lerp(wq, 1 - Math.exp(-dt * 8)).normalize(); return { n: pN, p: pP, k: pk };
  } const wq = new V3();
  function update(cam, focus, dt) {
    uni.cam.value.copy(focus); uni.time.value += dt; sky.position.copy(cam.position); water.position.x = cam.position.x; water.position.z = cam.position.z; Flora.update(focus.x, focus.z); updateChunks(focus.x, focus.z, 1); for (const m of rotors) m.rotation.z += dt * 1.1;
    if (patch) { const s = pStep * 2; ter.uPO.value.x = Math.round(focus.x / s) * s; ter.uPO.value.z = Math.round(focus.z / s) * s; }
    if (sun.castShadow) { const s = Q.shadowR * 2 / Q.shadow * 4, x = Math.round(focus.x / s) * s, z = Math.round(focus.z / s) * s, y = Math.round(focus.y / s) * s; sun.target.position.set(x, y, z); sun.position.copy(st.dir).multiplyScalar(220).add(sun.target.position); } else { sun.target.position.copy(focus); sun.position.copy(st.dir).multiplyScalar(200).add(focus); }
  }
  return { build, update, setTime, stoff, updateChunks, st, uni, plane, set puddle(v) { puddle = v; uni.wet.value = Math.max(st.rain, v); }, get sun() { return sun; }, get detail() { return detail; } };
})();
