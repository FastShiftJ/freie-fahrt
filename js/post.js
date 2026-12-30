// Bildaufbau: Spiegelbild, HDR-Szene, Umgebungsverdeckung, volumetrischer Dunst, Partikel, Bewegungsunschärfe, Lichtschein, Filmkurve.
const Post = (() => {
  const V3 = THREE.Vector3, V4 = THREE.Vector4, M4 = THREE.Matrix4, v = x => ({ value: x }), { clamp } = World, NC = 5;
  let R, Q, w = 0, h = 0, rt = {}, bl = [], qs, qm, qc, U, mirCam, cube, face = 0, fxScene = new THREE.Scene(), black, tick = 0, scale = 1, rN = 0;
  const pvp = new M4(), vp = new M4(), ivp = new M4(), opt = { blur: 1, level: 3 };
  const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const POS = 'uniform highp sampler2D tZ;uniform mat4 uIP,uIV;vec3 vpos(vec2 u,float z){vec4 q=uIP*vec4(vec3(u,z)*2.-1.,1.);return q.xyz/q.w;}';
  const IGN = 'float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}';
  const mat = (fs, un, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp sampler2D;varying vec2 u;bool bad(vec4 c){return any(isnan(c))||any(isinf(c));}\n' + fs, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false, ...o });
  let mAO, mBl, mHz, mCo, mVel, mMB, mDn, mUp, mFin;

  function init(r, q, sun) {
    R = r; Q = q; R.shadowMap.autoUpdate = false; R.info.autoReset = false; qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); qm.frustumCulled = false; qs = new THREE.Scene(); qs.add(qm);
    black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); black.needsUpdate = true; Look.uni.uMir.value = black; mirCam = new THREE.PerspectiveCamera(); mirCam.layers.set(0); mirCam.layers.enable(2); mirCam.layers.enable(3);
    const u = Look.uni; U = { tZ: v(null), uIP: v(new M4()), uIV: v(new M4()), uCam: v(new V3()), uPx: v(new THREE.Vector2()), uP11: v(1), uSh: v(null), uShM: { get value() { return sun.shadow.matrix; } }, uShOn: v(0), uFog: v(new V4(.00016, 160, 0, 0)), uExp: v(.3), uTime: u.uTime, uFocus: u.uFocus, uShR: u.uShR, uSunD: u.uSunD, uSunC: u.uSunC, uSH: u.uSH, uDet: u.uDet, uCloud: u.uCloud, uSkyT: u.uSkyT, uLM: u.uLM, uWet: u.uWet, uRainK: u.uRainK };
    // Verdeckung aus der Tiefe: Ecken, Radkästen und Kontaktflächen werden dunkler
    mAO = mat(`${POS}${IGN}uniform vec2 uPx;uniform float uP11;void main(){float z=texture2D(tZ,u).r;vec3 p=vpos(u,z);if(z>=1.||-p.z>220.){gl_FragColor=vec4(1.,min(-p.z,6e4),0.,1.);return;}
      vec3 a=dFdx(p),b=dFdy(p);vec3 n=normalize(cross(a,b));float rad=clamp(1.15,.0,-p.z*.22+.12),pr=rad*uP11*.5/-p.z,ph=ign(gl_FragCoord.xy)*6.283,o=0.;
      for(int i=0;i<11;i++){float f=(float(i)+.6)/11.,t=ph+float(i)*2.3999;vec2 q=u+vec2(cos(t)*uPx.y/uPx.x,sin(t))*pr*f;vec3 d=vpos(q,texture2D(tZ,q).r)-p;float l=dot(d,d);o+=max(0.,dot(d,n)-.012*-p.z*.12-.01)/(l+.012)*sqrt(l)*max(0.,1.-l/(rad*rad*1.6));}
      gl_FragColor=vec4(mix(pow(clamp(1.-o*.17,0.,1.),1.5),1.,smoothstep(120.,220.,-p.z)),-p.z,0.,1.);}`, { tZ: U.tZ, uIP: U.uIP, uIV: U.uIV, uPx: U.uPx, uP11: U.uP11 });
    mBl = mat(`uniform sampler2D tA,tD;uniform vec2 uPx;void main(){float z=texture2D(tD,u).g,w=0.;vec4 s=vec4(0.);for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 q=u+vec2(x,y)*uPx;float k=exp(-abs(texture2D(tD,q).g-z)/(.06*z+.05))+1e-4;vec4 a=texture2D(tA,q);if(bad(a)||!(k>0.))continue;s+=a*k;w+=k;}gl_FragColor=w>0.?s/w:vec4(0.,0.,0.,1.);}`, { tA: v(null), tD: v(null), uPx: v(new THREE.Vector2()) });
    // Dunst: entlang des Sehstrahls wird Licht eingesammelt, verschattet durch Schattenkarte, Berge und Wolken
    const HZ = `uniform vec3 uCam,uFocus,uSunD,uSunC;uniform vec4 uFog;uniform sampler2D uSH,uDet;uniform float uShR,uTime,uCloud;${Look.SKYMAP}
      float rho(vec3 p){return uFog.x*exp(-max(p.y,0.)/uFog.y)+uFog.z;}
      float hg(float m,float g){return .0796*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5);}`;
    mHz = mat(`${POS}${IGN}${HZ}
#include <packing>

      uniform sampler2D uSh;uniform mat4 uShM;uniform float uShOn;
      float vis(vec3 p,float t){float s=smoothstep(-6.,14.,p.y-texture2D(uSH,p.xz/6420.+.5).r);if(uShOn>.5){float k=1.-smoothstep(uShR*.8,uShR,distance(p.xz,uFocus.xz));if(k>0.){vec4 q=uShM*vec4(p,1.);if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z<1.){float d=unpackRGBAToDepth(texture2D(uSh,q.xy));s*=mix(1.,step(q.z,d+.002),k);}}}vec2 c=p.xz+uSunD.xz/max(.2,uSunD.y)*420.;float n=texture2D(uDet,c/5200.+uTime*.0009).g*.65+texture2D(uDet,c/1700.+uTime*.0014).g*.35;return s*(1.-uCloud*smoothstep(.5,.62,n));}
      void main(){float z=texture2D(tZ,u).r;vec3 p=vpos(u,min(z,.999999)),d=(uIV*vec4(normalize(p),0.)).xyz;float L=z>=1.?5200.:min(length(p),5200.);
        vec3 far=skyL(normalize(vec3(d.x,max(d.y,.035),d.z))),o=vec3(0.),T=vec3(1.);float m=dot(d,uSunD),j=ign(gl_FragCoord.xy),t0=0.;vec3 glow=uSunC*(hg(m,.72)*.16+hg(m,.3)*.05);
        const int N=STEPS;for(int i=0;i<N;i++){float f=(float(i)+1.)/float(N),t1=L*mix(f*f*f,f,.03),dt=t1-t0,t=t0+dt*j;t0=t1;vec3 q=uCam+d*t;float r=rho(q),a=vis(q,t);vec3 s=exp(-r*vec3(.82,1.,1.22)*dt);vec3 li=far*mix(.3,1.,a)+glow*a*(1.-smoothstep(300.,1800.,t));o+=T*(1.-s)*li;T*=s;}
        gl_FragColor=vec4(o,dot(T,vec3(.3333)));}`.replace('STEPS', Q.haze), { ...U });
    mCo = mat(`${POS}uniform sampler2D tC,tA,tH;uniform vec2 uPx;void main(){vec4 c=texture2D(tC,u);if(bad(c))c=vec4(0.,0.,0.,1.);float z=texture2D(tZ,u).r,zl=-vpos(u,z).z;
      vec2 h=uPx*2.,f=u/h-.5,b=floor(f);f-=b;vec4 H=vec4(0.);float A=0.,W=0.;for(int i=0;i<4;i++){vec2 o=vec2(mod(float(i),2.),floor(float(i)*.5)),q=(b+o+.5)*h;vec4 a=texture2D(tA,q);vec2 g=mix(1.-f,f,o);float k=(g.x*g.y+1e-3)*(1./(1e-3+abs(a.g-min(zl,6e4))/max(zl,.1)));H+=texture2D(tH,q)*k;A+=a.r*k;W+=k;}H/=W;A/=W;if(bad(H))H=vec4(0.,0.,0.,1.);if(!(A>=0.&&A<=1.))A=clamp(A,0.,1.);if(isnan(A))A=1.;
      if(z<1.)c.rgb*=mix(vec3(1.),vec3(A)*(1.-(1.-A)*vec3(-.06,0.,.05)),.92);gl_FragColor=vec4(c.rgb*H.a+H.rgb,1.);}`, { tC: v(null), tA: v(null), tH: v(null), tZ: U.tZ, uIP: U.uIP, uIV: U.uIV, uPx: U.uPx });
    // Geschwindigkeit je Bildpunkt; Autos bewegen sich mit ihrem eigenen Starrkörper
    mVel = mat(`${POS}uniform mat4 uPV,uCI[${NC}],uCP[${NC}];uniform vec4 uCB[${NC}],uCZ[${NC}];void main(){float z=texture2D(tZ,u).r;vec4 p=uIV*vec4(vpos(u,min(z,.99999)),1.);vec4 q=uPV*p;float f=0.;
      for(int i=0;i<${NC};i++){if(uCB[i].x<=0.)continue;vec3 l=(uCI[i]*p).xyz;if(abs(l.x)<uCB[i].x&&l.y>uCB[i].y&&l.y<uCB[i].z&&l.z>uCZ[i].x&&l.z<uCZ[i].y){q=uCP[i]*vec4(l,1.);f=1.;break;}}
      vec2 o=u-(q.xy/q.w*.5+.5);if(q.w<=0.)o=vec2(0.);gl_FragColor=vec4(o,f,-vpos(u,z).z);}`, { tZ: U.tZ, uIP: U.uIP, uIV: U.uIV, uPV: v(new M4()), uCI: v(Array.from({ length: NC }, () => new M4())), uCP: v(Array.from({ length: NC }, () => new M4())), uCB: v(Array.from({ length: NC }, () => new V4())), uCZ: v(Array.from({ length: NC }, () => new V4())) });
    mMB = mat(`${IGN}uniform sampler2D tC,tV;uniform float uK;void main(){vec4 m=texture2D(tV,u);vec2 d=m.xy*uK;float l=length(d);vec3 c=texture2D(tC,u).rgb;if(bad(m)||!(l<8.))l=0.;d*=min(1.,.028/max(l,1e-5));if(l<.0007){gl_FragColor=vec4(c,1.);return;}float j=ign(gl_FragCoord.xy)-.5,W=1.;const int N=${Q.mbN};
      for(int i=0;i<N;i++){vec2 q=u+d*((float(i)+.5+j)/float(N)-.5);vec4 s=texture2D(tV,q);float k=abs(s.z-m.z)>.5?0.:1.;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)k=0.;c+=texture2D(tC,q).rgb*k;W+=k;}gl_FragColor=vec4(c/W,1.);}`, { tC: v(null), tV: v(null), uK: v(1) });
    mDn = mat(`uniform sampler2D tC;uniform vec2 uPx;uniform float uF;vec3 g(vec2 o){vec3 c=min(texture2D(tC,u+o*uPx).rgb,vec3(60.));if(bad(c.rgbr))c=vec3(0.);return uF>.5?c/(1.+max(c.r,max(c.g,c.b))*.06):c;}void main(){vec3 c=g(vec2(0.))*.25+(g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.125+(g(vec2(-1.7,0.))+g(vec2(1.7,0.))+g(vec2(0.,-1.7))+g(vec2(0.,1.7)))*.0625;gl_FragColor=vec4(c,1.);}`, { tC: v(null), uPx: v(new THREE.Vector2()), uF: v(0) });
    mUp = mat(`uniform sampler2D tC;uniform vec2 uPx;uniform float uK;void main(){vec3 c=texture2D(tC,u).rgb*.25;for(int i=0;i<4;i++){float a=float(i)*1.5708;c+=texture2D(tC,u+vec2(cos(a),sin(a))*uPx).rgb*.125+texture2D(tC,u+vec2(cos(a+.785),sin(a+.785))*uPx*1.3).rgb*.0625;}gl_FragColor=vec4(c*uK,1.);}`, { tC: v(null), uPx: v(new THREE.Vector2()), uK: v(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    mFin = mat(`${IGN}uniform sampler2D tC,tB;uniform float uExp,uTime,uA;uniform vec3 uTint;uniform vec2 uPx;
      vec3 aces(vec3 c){c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.432951)+.238081;return mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b);}
      vec3 tm(vec2 o){vec3 c=texture2D(tC,u+o*uPx).rgb*uExp;if(bad(c.rgbr))c=vec3(0.);return c/(1.+max(c.r,max(c.g,c.b)));}
      void main(){vec3 e=tm(vec2(0.)),n=tm(vec2(0.,1.)),s=tm(vec2(0.,-1.)),w=tm(vec2(-1.,0.)),o=tm(vec2(1.,0.)),lo=min(e,min(min(n,s),min(w,o))),hi=max(e,max(max(n,s),max(w,o)));vec3 k=sqrt(clamp(min(lo,1.-hi)/max(hi,vec3(1e-4)),0.,1.))*-.17;e=clamp((e+(n+s+w+o)*k)/(1.+4.*k),0.,.985);e/=1.-max(e.r,max(e.g,e.b));vec3 c=mix(e/max(uExp,1e-4),texture2D(tB,u).rgb*.24,.07);vec2 q=u-.5;q.x*=uA;c*=uExp*uTint*(1.-smoothstep(.35,1.25,length(q))*.42);c=clamp(aces(c/.6),0.,1.);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.06);float gn=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233))+fract(uTime*3.7)*61.)*43758.5453);c+=(gn-.5)*(.0045+.012*l*(1.-l));
      gl_FragColor=vec4(mix(pow(c,vec3(.41666))*1.055-.055,c*12.92,vec3(lessThanEqual(c,vec3(.0031308)))),1.);}`, { tC: v(null), tB: v(null), uExp: U.uExp, uTime: U.uTime, uA: v(1), uPx: U.uPx, uTint: v(new THREE.Color(1, 1, 1)) });
    if (Q.cube) { cube = new THREE.WebGLCubeRenderTarget(Q.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); cube.cam = new THREE.CubeCamera(.6, 1100, cube); cube.cam.coordinateSystem = R.coordinateSystem; cube.cam.updateCoordinateSystem(); Look.uni.uCube.value = cube.texture; }
  }
  let ms = 0; // Bildgröße der Kette; die Leinwand selbst bleibt gleich groß, sonst blitzt sie beim Umstellen schwarz auf
  function size() {
    const s = R.getDrawingBufferSize(new THREE.Vector2()), nw = Math.round(s.x * scale), nh = Math.round(s.y * scale); if (nw === w && nh === h && ms === Q.msaa) return; w = nw; h = nh; ms = Q.msaa; first = true; for (const k in rt) rt[k].dispose(); bl.forEach(b => b.dispose()); const t = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    const dz = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); rt = { a: t(w, h, { depthBuffer: true, depthTexture: dz, samples: Q.msaa }), b: t(w, h), c: t(w, h), ao: t(w / 2, h / 2), ao2: t(w / 2, h / 2), hz: t(w / 2, h / 2), hz2: t(w / 2, h / 2), v: t(w / 2, h / 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) };
    if (Q.mirror) rt.m = new THREE.WebGLRenderTarget(Math.max(1, w * Q.mirror | 0), Math.max(1, h * Q.mirror | 0), { type: THREE.HalfFloatType }); bl = []; for (let i = 0, a = w / 2, b = h / 2; i < 6 && b > 6; i++, a /= 2, b /= 2) bl.push(t(a, b)); U.tZ.value = dz; U.uPx.value.set(1 / w, 1 / h);
  }
  const pass = (m, t) => { qm.material = m; R.setRenderTarget(t); R.render(qs, qc); };

  // ---------- Planare Spiegelung ----------
  const n = new V3(), p0 = new V3(), a = new V3(), b = new V3(), t4 = new V4(), q4 = new V4(), pl = new THREE.Plane();
  function mirror(scene, cam, plane, K) {
    const u = Look.uni; u.uMirK.value = 0; if (!plane || !rt.m) { u.uMir.value = black; return false; } n.copy(plane.n); p0.copy(plane.p); a.setFromMatrixPosition(cam.matrixWorld); const d = a.clone().sub(p0).dot(n); if (d < .05) { u.uMir.value = black; return false; }
    mirCam.position.copy(a).addScaledVector(n, -2 * d); cam.getWorldDirection(b); const look = b.clone().reflect(n).add(mirCam.position); mirCam.up.set(0, 1, 0).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())).reflect(n); mirCam.lookAt(look); mirCam.projectionMatrix.copy(cam.projectionMatrix); mirCam.near = cam.near; mirCam.far = cam.far; mirCam.updateMatrixWorld();
    u.uMirM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mirCam.projectionMatrix).multiply(mirCam.matrixWorldInverse); u.uMirP.value.set(n.x, n.y, n.z, -n.dot(p0));
    pl.setFromNormalAndCoplanarPoint(n, p0).applyMatrix4(mirCam.matrixWorldInverse); t4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const P = mirCam.projectionMatrix, e = P.elements; q4.set((Math.sign(t4.x) + e[8]) / e[0], (Math.sign(t4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); t4.multiplyScalar(2 / t4.dot(q4)); e[2] = t4.x; e[6] = t4.y; e[10] = t4.z + 1 - .003; e[14] = t4.w;
    u.uMir.value = black; const cp = R.localClippingEnabled; R.localClippingEnabled = false; R.setRenderTarget(rt.m); R.render(scene, mirCam); R.localClippingEnabled = cp; u.uMir.value = rt.m.texture; u.uMirK.value = K; return true;
  }

  // Nebenansichten zeigen auch nahe Bäume als Abbild, das spart Millionen Dreiecke
  const far = f => { const r = Flora.fu.uR, v = r.value; r.value = 0; f(); r.value = v; };

  // ---------- Bewegte Autos für die Unschärfe ----------
  const cars = new Map(); let cutP = new V3(), cutD = new V3(), first = true;
  function movers(list) { // [{o: Object3D, s: spec, main}]
    const C = mVel.uniforms; for (let i = 0; i < NC; i++) { const L = list[i]; if (!L) { C.uCB.value[i].x = 0; continue; } const s = L.s, m = L.o.matrixWorld; let pr = cars.get(L.o); if (!pr) cars.set(L.o, pr = m.clone()); C.uCI.value[i].copy(m).invert(); C.uCP.value[i].multiplyMatrices(pvp, pr); C.uCB.value[i].set(s.wid / 2 + .12, -s.cgH + .05, s.hgt - s.cgH + .3, 0); C.uCZ.value[i].set(s.tailZ - .25, s.noseZ + .25, 0, 0); }
    return () => { for (const L of list) cars.get(L.o)?.copy(L.o.matrixWorld); };
  }

  function render(scene, cam, dt, o) {
    size(); R.info.reset(); cam.updateMatrixWorld(); scene.updateMatrixWorld(); const sun = o.sun, u = Look.uni; R.toneMapping = THREE.NoToneMapping;
    U.uIP.value.copy(cam.projectionMatrixInverse); U.uIV.value.copy(cam.matrixWorld); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); U.uP11.value = cam.projectionMatrix.elements[5]; vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    // Pfützen- und Lackspiegelung wechseln sich ab. Das Spiegelbild wird dazwischen räumlich richtig weiterverwendet.
    rN++; if (!Q.mirror || !o.plane) u.uMirK.value = 0; else if (first || Q.mirN < 2 || rN % 2 === 0 || !u.uMirK.value) far(() => mirror(scene, cam, o.plane, o.planeK)); else u.uMirK.value = o.planeK;
    R.shadowMap.needsUpdate = true; R.setRenderTarget(rt.a); R.render(scene, cam); U.uSh.value = sun.shadow.map?.texture || black; U.uShOn.value = sun.shadow.map && sun.castShadow ? 1 : 0;
    if (Q.ao) { pass(mAO, rt.ao); mBl.uniforms.tD.value = rt.ao.texture; mBl.uniforms.uPx.value.set(2 / w, 2 / h); mBl.uniforms.tA.value = rt.ao.texture; pass(mBl, rt.ao2); } else pass(mAO, rt.ao2);
    pass(mHz, rt.hz); mBl.uniforms.tD.value = rt.ao2.texture; mBl.uniforms.uPx.value.set(2 / w, 2 / h); mBl.uniforms.tA.value = rt.hz.texture; pass(mBl, rt.hz2);
    mCo.uniforms.tC.value = rt.a.texture; mCo.uniforms.tA.value = rt.ao2.texture; mCo.uniforms.tH.value = rt.hz2.texture; pass(mCo, rt.b);
    R.autoClear = false; R.setRenderTarget(rt.b); R.render(fxScene, cam); R.autoClear = true;
    let src = rt.b; b.setFromMatrixColumn(cam.matrixWorld, 2); const cut = first || cutP.distanceTo(U.uCam.value) > Math.max(6, 160 * dt) || cutD.dot(b) < .8 || cam.fov !== mVel.fov && Math.abs(cam.fov - mVel.fov) > 4; first = false; cutP.copy(U.uCam.value); cutD.copy(b); mVel.fov = cam.fov;
    const done = movers(o.cars); if (opt.blur > .01 && !cut && dt > 0) { mVel.uniforms.uPV.value.copy(pvp); pass(mVel, rt.v); mMB.uniforms.tC.value = rt.b.texture; mMB.uniforms.tV.value = rt.v.texture; mMB.uniforms.uK.value = clamp(.011 / dt, 0, 1) * opt.blur; pass(mMB, rt.c); src = rt.c; } done(); pvp.copy(vp);
    let q = src; bl.forEach((t, i) => { mDn.uniforms.tC.value = q.texture; mDn.uniforms.uPx.value.set(1 / q.width, 1 / q.height); mDn.uniforms.uF.value = i ? 0 : 1; pass(mDn, t); q = t; }); R.autoClear = false; for (let i = bl.length - 1; i > 0; i--) { mUp.uniforms.tC.value = bl[i].texture; mUp.uniforms.uPx.value.set(1 / bl[i].width, 1 / bl[i].height); mUp.uniforms.uK.value = .85; pass(mUp, bl[i - 1]); } R.autoClear = true;
    mFin.uniforms.tC.value = src.texture; mFin.uniforms.tB.value = bl[0].texture; mFin.uniforms.uA.value = w / h; pass(mFin, null);
    // Umgebungsspiegelung im Lack: je Bild eine Würfelseite
    if (cube && o.probe && (!cube.ready || Q.cubeN < 2 || rN % Q.cubeN === 1)) { const K = u.uMirK.value, M = u.uMir.value; u.uMirK.value = 0; u.uMir.value = black; far(() => { const c = cube.cam; c.position.copy(o.probe); c.updateMatrixWorld(); R.localClippingEnabled = false; for (let k = 0; k < (cube.ready ? 1 : 6); k++) { const f = face = (face + 1) % 6; cube.texture.generateMipmaps = true; R.setRenderTarget(cube, f); R.render(scene, c.children[f]); } }); cube.ready = true; u.uCubeK.value = 1; R.localClippingEnabled = true; u.uMirK.value = K; u.uMir.value = M; }
    R.setRenderTarget(null);
  }
  // Beim Laden alles einmal übersetzen, damit unterwegs nichts stockt
  function warm(scene, cam) { size(); try { R.setRenderTarget(rt.a); R.compile(scene, cam); R.setRenderTarget(rt.b); R.compile(fxScene, cam); } catch { } mMB.uniforms.tC.value = rt.b.texture; mMB.uniforms.tV.value = rt.v.texture; pass(mVel, rt.v); pass(mMB, rt.c); R.setRenderTarget(null); }
  function cut() { first = true; if (cube) cube.ready = false; }
  return { init, render, cut, warm, opt, fxScene, set scale(v) { scale = v; }, get U() { return U; }, get rt() { return rt; } };
})();
