// Gemeinsame Grundlage der Darstellung: Texturen, Atmosphäre, Fernschatten und Shader-Bausteine für alle Materialien.
const Look = (() => {
  const { H, N, W, CELL, HALF, clamp, lerp, smooth } = World, V3 = THREE.Vector3, v = x => ({ value: x });
  const uni = { // von allen beleuchteten Materialien geteilt
    uTime: v(0), uFocus: v(new V3()), uShR: v(90), uLM: v(null), uSH: v(null), uDet: v(null), uCloud: v(0), uSunD: v(new V3(0, 1, 0)), uSunC: v(new THREE.Color()), uSkyT: v(null),
    uTA: v(null), uTF: v(null), uWet: v(0), uRainK: v(0), uMir: v(null), uMirM: v(new THREE.Matrix4()), uMirP: v(new THREE.Vector4(0, 1, 0, 0)), uMirK: v(0), uCube: v(null), uCubeK: v(0), uCarI: v(new THREE.Matrix4()), uCarH: v(new THREE.Vector4(1, 2, .5, 0)),
  };
  const own = Object.keys(uni);

  // ---------- Bausteine ----------
  const PARS = `
    precision highp sampler2D;
    uniform float uTime,uShR,uCloud,uWet,uRainK;uniform vec3 uFocus,uSunD,uSunC;uniform sampler2D uLM,uSH,uDet;
    uniform mat4 uCarI;uniform vec4 uCarH;
    // Verschattung des Bodens unter dem eigenen Auto
    float carAO(vec3 w){vec3 c=(uCarI*vec4(w,1.)).xyz;vec2 d=max(abs(c.xz)-uCarH.xy*vec2(.8,.88),0.);float h=c.y+uCarH.z;return 1.-uCarH.w*(1.-smoothstep(0.,.6,length(d)))*smoothstep(.2,.02,h)*smoothstep(-.7,-.2,h);}
    float gSun=1.,gAO=1.;vec3 gW=vec3(0.);
    float sunTerr(vec3 w){float s=texture2D(uSH,w.xz/6420.+.5).r;return smoothstep(-3.,7.,w.y-s);}
    float cloudSh(vec3 w){vec2 q=w.xz+uSunD.xz/max(.2,uSunD.y)*420.;float n=texture2D(uDet,q/5200.+uTime*.0009).g*.65+texture2D(uDet,q/1700.+uTime*.0014).g*.35;return 1.-uCloud*smoothstep(.5,.62,n);}
    float farSun(vec3 w,float near){vec4 l=texture2D(uLM,w.xz/6400.+.5);gAO=1.-(1.-l.g)*.62;float f=smoothstep(uShR*.72,uShR*.97,distance(w.xz,uFocus.xz));return mix(near,l.r,f)*sunTerr(w)*cloudSh(w);}
  `;
  const ARR = `
    precision highp sampler2DArray;uniform sampler2DArray uTA,uTF;
    vec3 TA(vec2 u,float l,vec2 a,vec2 b){vec3 c=textureGrad(uTA,vec3(u,l),a,b).rgb;return c*c*4.;}
    vec3 TF(vec2 u,float l,vec2 a,vec2 b){vec3 c=textureGrad(uTF,vec3(u,l),a,b).rgb;return vec3(c.xy*2.-1.,c.z);}
    // Reliefverschiebung: Sehstrahl durch die Höhenkarte verfolgen
    vec2 relief(vec2 u,float l,vec2 st,float n,vec2 a,vec2 b){vec2 d=st/n,q=u;float z=0.,h=1.-textureGrad(uTF,vec3(q,l),a,b).b,ph=h,pz=0.;for(int i=0;i<16;i++){if(float(i)>=n||z>=h)break;pz=z;ph=h;q+=d;z+=1./n;h=1.-textureGrad(uTF,vec3(q,l),a,b).b;}float k=clamp((h-z)/min(-1e-4,(h-z)-(ph-pz)),0.,1.);return q-d*k;}
  `;
  const MIRROR = `
    uniform sampler2D uMir;uniform mat4 uMirM;uniform vec4 uMirP;uniform float uMirK;
    vec4 mirror(vec3 w,vec2 wob,float blur){vec4 q=uMirM*vec4(w,1.);vec2 u=q.xy/q.w+wob;float off=abs(dot(uMirP.xyz,w)+uMirP.w);vec3 c=vec3(0.);for(int i=0;i<5;i++){float t=float(i)-2.;c+=min(texture2D(uMir,u+vec2(sin(t*2.4),t*1.6)*blur).rgb,vec3(20.));}vec2 e=smoothstep(vec2(0.),vec2(.04),u)*smoothstep(vec2(0.),vec2(.04),1.-u);return vec4(c*.2,uMirK*e.x*e.y*(1.-smoothstep(.25,.8,off)));}
  `;
  { // Bausteine von three.js erweitern: Fernschatten, Wolkenschatten, Laubdach-Verschattung für jedes Material
    const S = THREE.ShaderChunk; let f = S.lights_fragment_begin;
    f = f.replace('IncidentLight directLight;', `#define GSUN\n#ifdef LOOK\n gW=cameraPosition+(-vViewPosition)*mat3(viewMatrix);\n#endif\nIncidentLight directLight;`);
    const a = f.indexOf('getDirectionalLightInfo( directionalLight, directLight );'), b = f.indexOf('RE_Direct( directLight', a); if (a < 0 || b < 0) console.warn('Lichtbaustein nicht gefunden');
    f = f.slice(0, a) + `getDirectionalLightInfo( directionalLight, directLight );
      #ifdef LOOK
      { float sh=1.;
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
        directionalLightShadow = directionalLightShadows[ i ];
        sh = receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
      #endif
      gSun=farSun(gW,sh); directLight.color*=gSun; }
      #endif
      ` + f.slice(b);
    f = f.replace(/#if \( NUM_HEMI_LIGHTS > 0 \)/, '#if ( NUM_HEMI_LIGHTS > 0 ) && !( defined( STANDARD ) && defined( USE_ENVMAP ) )'); S.lights_fragment_begin = f;
    S.aomap_fragment += '\n#if defined( GSUN ) && defined( LOOK )\ngAO*=carAO(gW);reflectedLight.indirectDiffuse*=gAO;\n#ifdef STANDARD\nreflectedLight.indirectSpecular*=mix(1.,gAO,.85);\n#endif\n#endif\n';
    S.opaque_fragment += '\ngl_FragColor.rgb=mix(clamp(gl_FragColor.rgb,0.,9.),vec3(0.),vec3(isnan(gl_FragColor.rgb)));\n';
  }
  const base = p => { if (!p.fragmentShader.includes('lights_fragment_begin')) return; for (const k of own) p.uniforms[k] = uni[k]; p.fragmentShader = '#define LOOK\n' + p.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS); };
  THREE.Material.prototype.onBeforeCompile = base; // gilt für alle Materialien ohne eigene Erweiterung
  const extend = (m, key, f) => { m.onBeforeCompile = p => { base(p); f(p); }; m.customProgramCacheKey = () => key; return m; };
  const sub = (s, o) => { for (const k in o) { if (!s.includes(k)) console.warn('Baustein fehlt:', k); s = s.replace(k, () => o[k]); } return s; };

  // ---------- Texturen ----------
  const T = {}; let plainTex = false;
  const pic = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  const readable = i => { try { const c = document.createElement('canvas').getContext('2d'); c.drawImage(i, 0, 0, 1, 1); c.getImageData(0, 0, 1, 1); return true; } catch { return false; } };
  // Darf der Browser die Bilddatei nicht auslesen, kommt dasselbe Bild aus der eingebetteten Fassung
  async function image(n) {
    const i = location.protocol === 'file:' ? null : await pic('tex/' + n); if (i && readable(i)) return i;
    await new Promise(r => { const s = document.createElement('script'); s.src = 'tex/' + n + '.js'; s.onload = s.onerror = r; document.head.append(s); });
    const d = window.TEX?.[n], j = d && await pic(d); if (d) delete window.TEX[n]; if (!j) console.warn('Textur fehlt:', n); return j || null;
  }
  function flatCanvas(c) { const e = document.createElement('canvas'); e.width = e.height = 4; const g = e.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 4, 4); return e; }
  function tex(i, srgb, an = 8, alt = '#808080') { const t = new THREE.Texture(i && !plainTex ? i : flatCanvas(alt)); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = an; t.needsUpdate = true; return t; }
  // Streifen aus 8 Quadraten in eine Array-Textur legen. Alle Verkleinerungsstufen werden hier berechnet und einzeln
  // hochgeladen: Manche Grafiktreiber erzeugen sie für Array-Texturen nicht, dann wäre der Boden ab wenigen Metern schwarz.
  function array(R, i, S, an, alt) {
    const lv = []; for (let s = S; s >= 1; s >>= 1) lv.push(new Uint8Array(s * s * 32)); const cv = lv.map((_, k) => { const c = document.createElement('canvas'); c.width = c.height = S >> k; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return [c, g]; });
    for (let l = 0; l < 8; l++) for (let k = 0; k < lv.length; k++) { const s = S >> k, g = cv[k][1]; if (k) g.drawImage(cv[k - 1][0], 0, 0, s, s); else if (i && !plainTex) g.drawImage(i, 0, l * i.width, i.width, i.width, 0, 0, S, S); else { g.fillStyle = alt; g.fillRect(0, 0, S, S); } lv[k].set(g.getImageData(0, 0, s, s).data, l * s * s * 4); }
    const t = new THREE.DataArrayTexture(null, S, S, 8), up = () => {
      const gl = R.getContext(), A = gl.TEXTURE_2D_ARRAY, x = gl.createTexture(), e = gl.getExtension('EXT_texture_filter_anisotropic'); R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(A, x);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texStorage3D(A, lv.length, gl.RGBA8, S, S, 8); lv.forEach((d, k) => gl.texSubImage3D(A, k, 0, 0, 0, S >> k, S >> k, 8, gl.RGBA, gl.UNSIGNED_BYTE, d));
      gl.texParameteri(A, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(A, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(A, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (e) gl.texParameterf(A, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(an, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      const p = R.properties.get(t); p.__webglTexture = x; p.__webglInit = true; };
    up(); R.domElement.addEventListener('webglcontextrestored', up); return t;
  }
  async function load(Q, R) {
    const L = await Promise.all(['boden_farbe.jpg', 'boden_form.jpg', 'laub.webp', 'rinde.jpg', 'rinde_n.jpg', 'fassade.jpg', 'fassade_form.jpg', 'dach.jpg', 'dach_form.jpg', 'holz.jpg', 'holz_n.jpg'].map(image));
    try { const c = document.createElement('canvas').getContext('2d'); if (L[3]) { c.drawImage(L[3], 0, 0, 1, 1); c.getImageData(0, 0, 1, 1); } } catch { plainTex = true; console.warn('Texturen brauchen einen Webserver, es wird ohne sie gezeichnet.'); }
    uni.uTA.value = array(R, L[0], Q.tex, Q.an, '#808080'); uni.uTF.value = array(R, L[1], Q.tex, Q.an, '#808080');
    T.leaf = tex(L[2], true, 4, '#4a6a30'); T.leaf.wrapS = T.leaf.wrapT = THREE.ClampToEdgeWrapping; T.bark = tex(L[3], true, 4, '#5a4a38'); T.barkN = tex(L[4], false, 4, '#8080ff'); T.wall = tex(L[5], true, Q.an, '#dddddd'); T.wallF = tex(L[6], false, Q.an, '#808000'); T.roof = tex(L[7], true, Q.an, '#bbbbbb'); T.roofF = tex(L[8], false, Q.an, '#808080'); T.wood = tex(L[9], true, Q.an, '#8a7460'); T.woodN = tex(L[10], false, Q.an, '#8080ff');
  }

  // ---------- Atmosphäre: Einfachstreuung von Luft und Dunst, auf der CPU für Lichtfarben und im Shader für den Himmel ----------
  const RE = 6360e3, RA = 6420e3, BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [.65e-6, 1.9e-6, .085e-6]; let BM = 5e-6; const E0 = 22, HM = 1300;
  const hitA = (h, m) => { const r = RE + h, b = r * m; return -b + Math.sqrt(Math.max(0, b * b - r * r + RA * RA)); };
  function depth(h, m, n = 8) { const L = hitA(h, m), d = L / n; let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = (i + .5) * d, y = Math.sqrt((RE + h) ** 2 + t * t + 2 * (RE + h) * t * m) - RE; if (y < -200) return [1e9, 1e9]; a += Math.exp(-Math.max(0, y) / 8000) * d; b += Math.exp(-Math.max(0, y) / HM) * d; } return [a, b]; }
  function skyJS(x, y, z, s) { // Leuchtdichte in Blickrichtung
    y = Math.max(y, .003); const l = Math.hypot(x, y, z), mu = (x * s.x + y * s.y + z * s.z) / l, m = y / l, L = hitA(20, m), n = 12, o = [0, 0, 0], g = .76, pr = .0597 * (1 + mu * mu), pm = .1194 * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5)); let a = 0, b = 0, t0 = 0;
    for (let i = 0; i < n; i++) { const t1 = L * ((i + 1) / n) ** 2, d = t1 - t0, t = (t0 + t1) / 2; t0 = t1; const R = Math.sqrt(RE * RE + t * t + 2 * RE * t * m), h = Math.max(0, R - RE), hr = Math.exp(-h / 8000) * d, hm = Math.exp(-h / HM) * d; a += hr; b += hm; const ms = clamp((RE * s.y + t * mu) / R, -1, 1), q = depth(h, ms, 5); for (let k = 0; k < 3; k++) { const T1 = Math.exp(-(BR[k] + BO[k]) * (a + q[0]) - BM * 1.1 * (b + q[1])), T2 = Math.exp(-BR[k] * a - BM * b); o[k] += E0 * T1 * (BR[k] * hr * pr + BM * hm * pm) + E0 * .035 * T2 * (BR[k] * hr + BM * hm) * smooth(-.12, .25, s.y) * (1 - .35 * T2); } }
    return o;
  }
  const sunT = (y, k) => { const q = depth(20, Math.max(y, .012), 16); return Math.exp(-(BR[k] + BO[k]) * q[0] - BM * 1.1 * q[1]); };
  const SKYGL = `
    const float RE=6360e3,RA=6420e3;const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6),BO=vec3(.65e-6,1.9e-6,.085e-6);uniform float uBM;
    float hitA(float h,float m){float r=RE+h,b=r*m;return -b+sqrt(max(0.,b*b-r*r+RA*RA));}
    vec2 dep(float h,float m){float L=hitA(h,m),d=L/6.;vec2 a=vec2(0.);for(int i=0;i<6;i++){float t=(float(i)+.5)*d,y=sqrt((RE+h)*(RE+h)+t*t+2.*(RE+h)*t*m)-RE;if(y<-200.)return vec2(1e9);a+=vec2(exp(-max(0.,y)/8000.),exp(-max(0.,y)/1300.))*d;}return a;}
    vec3 atmo(vec3 v,vec3 s){v.y=max(v.y,.003);v=normalize(v);float mu=dot(v,s),L=hitA(20.,v.y),g=.76,pr=.0597*(1.+mu*mu),pm=.1194*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5)),a=0.,b=0.,t0=0.;vec3 o=vec3(0.);
      for(int i=0;i<20;i++){float q=(float(i)+1.)/20.,t1=L*q*q,d=t1-t0,t=(t0+t1)*.5;t0=t1;float R=sqrt(RE*RE+t*t+2.*RE*t*v.y),h=max(0.,R-RE),hr=exp(-h/8000.)*d,hm=exp(-h/1300.)*d;a+=hr;b+=hm;vec2 e=dep(h,clamp((RE*s.y+t*mu)/R,-1.,1.));vec3 T1=exp(-(BR+BO)*(a+e.x)-uBM*1.1*(b+e.y)),T2=exp(-BR*a-uBM*b);o+=22.*T1*(BR*hr*pr+uBM*hm*pm)+22.*.035*T2*(BR*hr+uBM*hm)*smoothstep(-.12,.25,s.y)*(1.-.35*T2);}return o;}`;
  const SKYMAP = `uniform sampler2D uSkyT;vec3 skyL(vec3 d){d=normalize(d);float e=asin(clamp(d.y,-1.,1.))/1.5707963;return texture2D(uSkyT,vec2(atan(d.z,d.x)/6.2831853+.5,.5+.5*sign(e)*sqrt(abs(e)))).rgb;}`;

  // ---------- Fernschatten ----------
  let renderer, lmRT, lmScene, lmCam, lmU, shT, skyRT, skyQ, skyS, q1;
  const SN = 321, shD = new Uint16Array(SN * SN), shF = new Float32Array(SN * SN); let hc;
  function terrainShadow(d) { // Schattenhöhe je Punkt: vom Licht weg fortschreitend, das Maximum aus Gelände und Schatten davor
    if (!hc) { hc = new Float32Array(SN * SN); for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) { let m = -1e9; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) m = Math.max(m, H[Math.min(N, j * 4 + b) * W + Math.min(N, i * 4 + a)]); hc[j * SN + i] = (m + H[Math.min(N, j * 4) * W + Math.min(N, i * 4)]) / 2; } }
    const l = Math.hypot(d.x, d.z) || 1e-6, dx = d.x / l, dz = d.z / l, ax = Math.abs(dx) > Math.abs(dz), st = 1 / Math.max(Math.abs(dx), Math.abs(dz)), drop = st * 20 * Math.max(.02, d.y) / l, sx = ax ? Math.sign(dx) : dx * st, sz = ax ? dz * st : Math.sign(dz), s = ax ? sx : sz;
    for (let a = 0; a < SN; a++) { const u = s > 0 ? SN - 1 - a : a; for (let b = 0; b < SN; b++) { const i = ax ? u : b, j = ax ? b : u; let o = -200; if (a) { const q = (ax ? j + sz : i + sx), q0 = clamp(Math.floor(q), 0, SN - 2), f = clamp(q - q0, 0, 1), k0 = ax ? q0 * SN + i + sx : (j + sz) * SN + q0, k1 = ax ? k0 + SN : k0 + 1, g = k => Math.max(shF[k], hc[k]); o = g(k0) * (1 - f) + g(k1) * f - drop; } shF[j * SN + i] = o; } }
    const th = THREE.DataUtils.toHalfFloat; for (let i = 0; i < SN * SN; i++) shD[i] = th(shF[i]); shT.needsUpdate = true;
  }
  function initShadow(r, Q) {
    renderer = r; shT = new THREE.DataTexture(shD, SN, SN, THREE.RedFormat, THREE.HalfFloatType); shT.magFilter = shT.minFilter = THREE.LinearFilter; uni.uSH.value = shT;
    lmRT = new THREE.WebGLRenderTarget(Q.lm, Q.lm, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); uni.uLM.value = lmRT.texture; lmScene = new THREE.Scene(); lmCam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, -1, 1);
    lmU = { uD: { value: new THREE.Vector4() } }; const g = new THREE.InstancedBufferGeometry(), n = World.trees.length, a = new Float32Array(n * 4), b = new Float32Array(n); World.trees.forEach((t, i) => { a.set([t.x, t.z, t.s * (t.con ? 1.9 : 2.9), t.s * (t.con ? 10.5 : 7.6)], i * 4); b[i] = t.con ? 1 : 0; });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('aT', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(b, 1));
    const mk = (vs, fs) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: lmU, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, transparent: true, vertexShader: `attribute vec4 aT;attribute float aC;uniform vec4 uD;varying vec3 k;void main(){vec2 w;${vs}gl_Position=vec4(w.x/${HALF}.,w.y/${HALF}.,0.,1.);}`, fragmentShader: `varying vec3 k;void main(){${fs}}` })); m.frustumCulled = false; lmScene.add(m); };
    mk('float L=aT.w*uD.z;k=vec3(position.xy,aC);w=aT.xy+uD.xy*position.y*L+vec2(-uD.y,uD.x)*position.x*aT.z*1.15;', 'float x=abs(k.x),y=k.y,wd=k.z>.5?1.-y*.85:(y<.3?.3:sqrt(max(0.,1.-pow(abs((y-.68)/.36),2.))));float s=smoothstep(wd,wd-.45,x)*smoothstep(0.,.05,y)*smoothstep(1.,.8,y);gl_FragColor=vec4(1.-s*.82,1.,1.,1.);');
    mk('vec2 q=vec2(position.x,position.y*2.-1.);k=vec3(q,0.);w=aT.xy+q*aT.z*2.1;', 'float s=smoothstep(1.,.1,length(k.xy));gl_FragColor=vec4(1.,1.-s*.42,1.,1.);');
    q1 = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); q1.frustumCulled = false; skyS = new THREE.Scene(); skyS.add(q1); skyRT = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }); uni.uSkyT.value = skyRT.texture;
    skyQ = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uBM: { value: BM }, uS: uni.uSunD, uN: { value: 0 }, uR: { value: 0 }, uRC: { value: new THREE.Color() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform vec3 uS,uRC;uniform float uN,uR;${SKYGL}
      void main(){float k=u.y*2.-1.,e=sign(k)*k*k*1.5707963,a=(u.x-.5)*6.2831853;vec3 d=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e));vec3 c=uN<1.?atmo(vec3(d.x,abs(d.y),d.z),uS)*(1.-uN):vec3(0.);float h=abs(d.y);c+=uN*mix(vec3(.030,.043,.075),vec3(.006,.012,.034),pow(h,.45));c=mix(c,uRC*mix(1.,.62,pow(h,.5)),uR*.94);gl_FragColor=vec4(c,1.);}` });
  }
  const gc = new THREE.Color(); function updateSun(dir, night, rain, rc) {
    BM = lerp(4.5e-6, 9e-6, smooth(.5, .1, dir.y)); uni.uSunD.value.copy(dir); terrainShadow(dir);
    const l = Math.hypot(dir.x, dir.z) || 1; lmU.uD.value.set(-dir.x / l, -dir.z / l, Math.min(6.5, l / Math.max(.05, dir.y)), 0); const old = renderer.getRenderTarget(), oc = renderer.getClearColor(gc).getHex(), oa = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(lmRT); renderer.setClearColor(0xffffff, 1); renderer.render(lmScene, lmCam);
    q1.material = skyQ; skyQ.uniforms.uBM.value = BM; skyQ.uniforms.uN.value = night; skyQ.uniforms.uR.value = rain; skyQ.uniforms.uRC.value.copy(rc); renderer.setRenderTarget(skyRT); renderer.render(skyS, lmCam); renderer.setRenderTarget(old); renderer.setClearColor(oc, oa); renderer.autoClear = ac;
  }
  return { uni, extend, sub, base, load, T, ARR, MIRROR, SKYMAP, PARS, skyJS, sunT, initShadow, updateSun, get plain() { return plainTex; } };
})();
