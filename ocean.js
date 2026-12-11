import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* =========================================================
   NAWA — 3D RIVER
   Scroll progress (0 → 1) drives the camera from the surface
   down to the riverbed. It gets darker as you go.
   ========================================================= */

const DEPTH = 580;           // world units the camera descends
const TAU = Math.PI * 2;

const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const FOG = /* glsl */ `
uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
varying float vFogDepth;
float fogF(){ return smoothstep(uFogNear, uFogFar, vFogDepth); }
vec3 applyFog(vec3 c){ return mix(c, uFogColor, fogF()); }`;

// Water colour by scroll progress
const COLOR_STOPS = [
  [0.00, "#2f80ab"],
  [0.10, "#22668e"],
  [0.24, "#164b6c"],
  [0.42, "#0d324d"],
  [0.62, "#061b2e"],
  [0.82, "#020a13"],
  [1.00, "#000000"],
].map(([p, c]) => [p, new THREE.Color(c)]);

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

export function initOcean(canvas, { onProgress } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 6, 70);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400);
  camera.position.set(0, 0, 12);

  const U = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color() },
    uFogNear: { value: 6 },
    uFogFar: { value: 70 },
    uLight: { value: 1 },
  };

  // ---------------- lights ----------------
  const hemi = new THREE.HemisphereLight(0xd8efff, 0x040810, 1.4);
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(4, 30, 10);
  const lamp = new THREE.PointLight(0xfff2d8, 0, 70, 1.4); // soft lamp so the riverbed stays visible
  scene.add(hemi, sun, lamp);

  // ---------------- background gradient dome ----------------
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uColor: U.uFogColor, uLight: U.uLight, uTime: U.uTime },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uLight; varying vec3 vDir;
        void main(){
          float up = smoothstep(-0.2, 0.9, vDir.y);
          vec3 top = uColor*1.9 + vec3(0.06,0.14,0.2)*uLight;
          vec3 bot = uColor*0.45;
          vec3 c = mix(bot, top, up*up);
          c = mix(c, uColor, smoothstep(0.35, 0.0, abs(vDir.y)) * 0.6);
          gl_FragColor = vec4(c, 1.);
        }`,
    })
  );
  dome.renderOrder = -10;
  scene.add(dome);

  // ---------------- water surface (seen from below) ----------------
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(500, 500, 1, 1),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime; varying vec3 vW; ${NOISE}
        void main(){
          vec2 p = vW.xz*0.06;
          float n = snoise(vec3(p, uTime*0.12));
          float n2 = snoise(vec3(p*2.7 + 9., uTime*0.2));
          float caustic = pow(1. - abs(n*0.6 + n2*0.4), 6.);
          float d = length(vW.xz - cameraPosition.xz);
          float window = smoothstep(90., 0., d);
          vec3 c = mix(vec3(0.2,0.45,0.62), vec3(0.88,0.97,1.0), caustic*0.8 + window*0.25);
          float a = (0.35 + caustic*0.5) * smoothstep(240., 20., d);
          gl_FragColor = vec4(c, a);
        }`,
    })
  );
  surface.rotation.x = Math.PI / 2;
  surface.position.y = 18;
  scene.add(surface);

  // ---------------- god rays ----------------
  const rayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uRay: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; uniform float uRay; varying vec2 vUv;
      void main(){
        float edge = pow(sin(vUv.x*3.14159), 2.);
        float fall = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float flick = 0.65 + 0.35*sin(uTime*0.7 + vUv.x*6.0 + vUv.y*3.0);
        gl_FragColor = vec4(vec3(0.8,0.95,1.0), edge*fall*flick*0.09*uRay);
      }`,
  });
  const rays = [];
  for (let i = 0; i < 12; i++) {
    const w = rand(2, 9);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 110), rayMat);
    m.position.set(rand(-34, 34), -36, rand(-40, 2));
    m.userData = { tilt: rand(-0.22, 0.05), speed: rand(0.05, 0.2), phase: rand(0, TAU) };
    rays.push(m);
    scene.add(m);
  }

  // ---------------- marine snow + bioluminescent plankton ----------------
  const SNOW = 7000;
  const snowGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(SNOW * 3), sr = new Float32Array(SNOW);
  for (let i = 0; i < SNOW; i++) {
    sp[i * 3] = rand(-45, 45);
    sp[i * 3 + 1] = rand(-DEPTH - 40, 16);
    sp[i * 3 + 2] = rand(-55, 11);
    sr[i] = Math.random();
  }
  snowGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  snowGeo.setAttribute("aR", new THREE.BufferAttribute(sr, 1));
  const snowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uPR: { value: renderer.getPixelRatio() } },
    vertexShader: `uniform float uTime; uniform float uPR; attribute float aR;
      varying float vA; varying float vDeep; varying float vBlink; varying float vFogDepth;
      void main(){
        vec3 p = position;
        float fall = mod(uTime*(0.15 + aR*0.35), 14.);
        p.y -= fall;
        float flow = mod(p.x + 45. + uTime*(0.8 + aR*1.6), 90.);
        p.x = flow - 45.;
        p.z += cos(uTime*0.25 + aR*30.)*0.6;
        float edgeFade = smoothstep(0., 8., flow) * smoothstep(90., 82., flow);
        vec4 mv = modelViewMatrix*vec4(p,1.);
        vFogDepth = -mv.z;
        vDeep = smoothstep(-260., -400., p.y);
        vBlink = pow(max(0., sin(uTime*(0.6+aR*1.6) + aR*80.)), 10.);
        vA = sin(3.14159*fall/14.) * edgeFade;
        float size = mix(1.0 + aR*2.2, 1.2 + aR*3.5 + vBlink*5.*step(.55, aR), vDeep);
        gl_PointSize = size * uPR * (60. / max(1., -mv.z));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform float uLight; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
      varying float vA; varying float vDeep; varying float vBlink; varying float vFogDepth;
      void main(){
        float d = length(gl_PointCoord - .5);
        float disc = smoothstep(.5, .0, d);
        float f = smoothstep(uFogNear*0.5, uFogFar*1.3, vFogDepth);
        vec3 snow = vec3(0.85,0.94,1.0) * (0.45 + 0.5*uLight);
        vec3 bio = vec3(1.0,0.86,0.55) * (0.22 + vBlink*1.1);
        vec3 c = mix(snow, bio, vDeep);
        gl_FragColor = vec4(c, disc * vA * (1.-f) * 0.75);
      }`,
  });
  // ensure shared refs (spread copies the objects, which is what we want: same uniform objects)
  scene.add(new THREE.Points(snowGeo, snowMat));

  // ---------------- bubbles near the surface ----------------
  const BUB = 220;
  const bGeo = new THREE.BufferGeometry();
  const bp = new Float32Array(BUB * 3), br = new Float32Array(BUB);
  for (let i = 0; i < BUB; i++) { bp[i*3] = rand(-16, 16); bp[i*3+1] = rand(-30, 0); bp[i*3+2] = rand(-14, 8); br[i] = Math.random(); }
  bGeo.setAttribute("position", new THREE.BufferAttribute(bp, 3));
  bGeo.setAttribute("aR", new THREE.BufferAttribute(br, 1));
  const bubbles = new THREE.Points(bGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uLight: U.uLight, uPR: { value: renderer.getPixelRatio() } },
    vertexShader: `uniform float uTime; uniform float uPR; attribute float aR; varying float vA;
      void main(){
        vec3 p = position;
        float rise = mod(uTime*(1.2 + aR*2.0) + aR*30., 34.);
        p.y += rise;
        p.x += sin(uTime*2.0 + aR*20.)*0.15;
        vA = smoothstep(0., 4., rise) * smoothstep(34., 26., rise);
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_PointSize = min(28., (1.2 + aR*3.) * uPR * (45. / max(1., -mv.z)));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform float uLight; varying float vA;
      void main(){
        float d = length(gl_PointCoord - .5);
        float ring = smoothstep(.5,.42,d) * (smoothstep(.25,.45,d) + smoothstep(.2,.0,length(gl_PointCoord-vec2(.35,.35)))*0.8);
        gl_FragColor = vec4(vec3(0.9,1.,1.), ring*vA*0.55*uLight);
      }`,
  }));
  scene.add(bubbles);

  // =========================================================
  //  KOI
  // =========================================================
  const KOI_VERT = /* glsl */ `
    uniform float uPhase; uniform float uAmp; uniform vec3 uRoot; uniform float uFin;
    varying vec3 vLocal; varying vec3 vN; varying vec3 vWorld; varying float vFogDepth;
    vec3 swim(vec3 p){
      float t = clamp((0.95 - p.x) / 3.05, 0., 1.);
      float a = (0.035 + 0.42*t*t) * uAmp;
      p.z += sin(p.x*2.3 + uPhase) * a;
      if (uFin > 0.5) {
        float r = length(p - uRoot);
        p.y += sin(uPhase*0.9 + r*4.5) * 0.07 * r * uAmp;
      }
      return p;
    }
    void main(){
      vLocal = position;
      vec3 p = swim(position);
      vec4 w = modelMatrix*vec4(p,1.);
      vWorld = w.xyz;
      vN = normalize(mat3(modelMatrix)*normal);
      vec4 mv = viewMatrix*w;
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix*mv;
    }`;

  const KOI_BODY_FRAG = /* glsl */ `
    uniform float uLight; uniform float uSeed; uniform float uSolid;
    varying vec3 vLocal; varying vec3 vN; varying vec3 vWorld;
    ${FOG}
    ${NOISE}
    void main(){
      vec3 v = normalize(cameraPosition - vWorld);
      vec3 n = normalize(vN); if (dot(n, v) < 0.) n = -n;
      float pat = snoise(vLocal*vec3(1.3,2.4,2.4) + uSeed) + 0.45*snoise(vLocal*4.5 + uSeed*3.1);
      float black = smoothstep(0.18, 0.32, pat);
      black *= smoothstep(0.98, 0.6, vLocal.x);         // white nose
      vec3 base = mix(vec3(0.96,0.94,0.9), vec3(0.025,0.03,0.035), black);
      // scales
      float ang = atan(vLocal.y, vLocal.z);
      vec2 sc = vec2(vLocal.x*15., ang*5.5);
      sc.y += mod(floor(sc.x), 2.)*0.5;
      vec2 f = fract(sc) - vec2(0.0, 0.5);
      float scale = smoothstep(0.42, 0.5, length(f*vec2(1.,1.2))) * smoothstep(0.62,0.5,length(f*vec2(1.,1.2)));
      vec3 L = normalize(vec3(0.3, 1.0, 0.25));
      float dif = 0.38 + 0.62*max(dot(n, L), 0.);
      float rim = pow(1. - max(dot(n, v), 0.), 2.4);
      float spec = pow(max(dot(reflect(-L, n), v), 0.), 28.);
      vec3 c = base*dif;
      c += scale * (0.08 + 0.12*(1.-black)) ;
      c += rim * vec3(0.55,0.85,0.95) * 0.45;
      c += spec * 0.45;
      c *= mix(0.22, 1.0, uLight);
      if (uSolid > 0.5) c = vec3(0.01);
      gl_FragColor = vec4(applyFog(c), 1.);
    }`;

  const KOI_FIN_FRAG = /* glsl */ `
    uniform float uLight; uniform float uSeed; uniform vec3 uRoot; uniform float uLen; uniform float uVertical;
    varying vec3 vLocal; varying vec3 vWorld;
    ${FOG}
    ${NOISE}
    void main(){
      vec3 d = vLocal - uRoot;
      float r = length(d);
      float ang = uVertical > 0.5 ? atan(d.y, d.x) : atan(d.z, d.x);
      float rays = 0.5 + 0.5*sin(ang*46. + r*3.);
      float tip = smoothstep(0., uLen, r);
      float spot = smoothstep(0.35, 0.55, snoise(vLocal*2.2 + uSeed));
      vec3 c = mix(vec3(0.93,0.95,0.95), vec3(0.06), spot*0.85) * (0.55 + 0.45*rays);
      c += vec3(0.5,0.85,1.0)*tip*0.15;
      c *= mix(0.12, 1.0, uLight);
      float a = (0.78 - 0.5*tip) * (0.65 + 0.35*rays);
      gl_FragColor = vec4(applyFog(c), a * (1. - fogF()*0.7));
    }`;

  // ---- shared koi geometry ----
  const koiGeo = (() => {
    const prof = [[0.0, -1.03], [0.045, -1.0], [0.08, -0.86], [0.15, -0.6], [0.235, -0.3], [0.305, 0.0],
      [0.335, 0.3], [0.32, 0.55], [0.26, 0.76], [0.16, 0.92], [0.07, 0.99], [0.0, 1.02]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const pts = new THREE.SplineCurve(prof).getPoints(56).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
    const body = new THREE.LatheGeometry(pts, 44);
    body.rotateZ(-Math.PI / 2);
    body.scale(1, 0.82, 1.05);
    body.computeVertexNormals();

    const flat = (shape, seg = 28) => { const g = new THREE.ShapeGeometry(shape, seg); g.rotateX(Math.PI / 2); return g; };

    // butterfly tail (horizontal, flowing like the logo)
    const ts = new THREE.Shape();
    ts.moveTo(-0.92, 0);
    ts.bezierCurveTo(-1.15, 0.12, -1.55, 0.55, -2.15, 0.66);
    ts.bezierCurveTo(-1.92, 0.36, -1.82, 0.14, -1.95, 0.0);
    ts.bezierCurveTo(-1.82, -0.14, -1.92, -0.36, -2.15, -0.66);
    ts.bezierCurveTo(-1.55, -0.55, -1.15, -0.12, -0.92, 0);
    const tail = flat(ts, 40);
    tail.translate(0, -0.02, 0);

    // pectoral fin (+z), mirrored for -z
    const ps = new THREE.Shape();
    ps.moveTo(0.5, 0.17);
    ps.bezierCurveTo(0.48, 0.5, 0.18, 0.88, -0.08, 0.78);
    ps.bezierCurveTo(0.05, 0.52, 0.18, 0.32, 0.24, 0.15);
    ps.closePath();
    const pectL = flat(ps); pectL.translate(0, -0.13, 0);
    const pectR = pectL.clone(); pectR.scale(1, 1, -1);

    // pelvic fins: smaller copies further back
    const pelvL = pectL.clone(); pelvL.translate(-0.38, 0.13, -0.17); pelvL.scale(0.55, 1, 0.55); pelvL.translate(-0.15, -0.05, 0.03);
    const pelvR = pelvL.clone(); pelvR.scale(1, 1, -1);

    // dorsal fin (vertical)
    const ds = new THREE.Shape();
    ds.moveTo(0.36, 0.24);
    ds.bezierCurveTo(0.22, 0.44, -0.3, 0.42, -0.68, 0.13);
    ds.lineTo(-0.62, 0.1);
    ds.bezierCurveTo(-0.25, 0.22, 0.1, 0.27, 0.36, 0.24);
    const dorsal = new THREE.ShapeGeometry(ds, 24);

    const eye = new THREE.SphereGeometry(0.035, 10, 8);
    const eyeL = eye.clone().translate(0.8, 0.07, 0.15);
    const eyeR = eye.clone().translate(0.8, 0.07, -0.15);

    return {
      body, eyeL, eyeR,
      fins: [
        { g: tail, root: [-0.95, 0, 0], len: 1.3, v: 0 },
        { g: pectL, root: [0.38, -0.13, 0.17], len: 0.75, v: 0 },
        { g: pectR, root: [0.38, -0.13, -0.17], len: 0.75, v: 0 },
        { g: pelvL, root: [-0.35, -0.15, 0.1], len: 0.4, v: 0 },
        { g: pelvR, root: [-0.35, -0.15, -0.1], len: 0.4, v: 0 },
        { g: dorsal, root: [0.3, 0.25, 0], len: 0.6, v: 1 },
      ],
    };
  })();

  function createKoi(scale = 1) {
    const ku = {
      uPhase: { value: rand(0, 50) },
      uAmp: { value: 1 },
      uSeed: { value: rand(0, 100) },
    };
    const common = { uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar, uLight: U.uLight, uTime: U.uTime, ...ku };
    const bodyMat = new THREE.ShaderMaterial({
      uniforms: { ...common, uRoot: { value: new THREE.Vector3() }, uFin: { value: 0 }, uSolid: { value: 0 } },
      vertexShader: KOI_VERT, fragmentShader: KOI_BODY_FRAG, side: THREE.DoubleSide,
    });
    const eyeMat = new THREE.ShaderMaterial({
      uniforms: { ...common, uRoot: { value: new THREE.Vector3() }, uFin: { value: 0 }, uSolid: { value: 1 } },
      vertexShader: KOI_VERT, fragmentShader: KOI_BODY_FRAG,
    });
    const outer = new THREE.Group();
    const inner = new THREE.Group();
    inner.rotation.y = -Math.PI / 2;   // fish model faces +x; lookAt aims +z
    inner.scale.setScalar(scale);
    outer.add(inner);
    inner.add(new THREE.Mesh(koiGeo.body, bodyMat));
    inner.add(new THREE.Mesh(koiGeo.eyeL, eyeMat), new THREE.Mesh(koiGeo.eyeR, eyeMat));
    for (const f of koiGeo.fins) {
      const m = new THREE.Mesh(f.g, new THREE.ShaderMaterial({
        uniforms: { ...common, uRoot: { value: new THREE.Vector3(...f.root) }, uFin: { value: 1 }, uLen: { value: f.len }, uVertical: { value: f.v } },
        vertexShader: KOI_VERT, fragmentShader: KOI_FIN_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      m.renderOrder = 2;
      inner.add(m);
    }
    scene.add(outer);
    return { group: outer, inner, ku };
  }

  // hero koi — swims across the hero as you scroll
  const hero = createKoi(2.3);
  // school of koi around the surface
  const kois = [];
  for (let i = 0; i < 8; i++) {
    const k = createKoi(rand(0.8, 1.35));
    k.path = {
      cx: rand(-8, 8), cy: i < 4 ? rand(-8, -40) : rand(-55, -85), cz: rand(-22, -6),
      rx: rand(7, 15), rz: rand(4, 9), a: rand(0, TAU),
      speed: rand(1.4, 2.6) * (Math.random() < 0.5 ? -1 : 1), bob: rand(0, TAU),
    };
    kois.push(k);
  }

  // =========================================================
  //  SILVER FISH SCHOOLS (sunlight → twilight)
  // =========================================================
  // small river fish: streamlined body + forked tail + dorsal fin; head points +z
  const fishGeo = (() => {
    const prof = [[0, -0.36], [0.02, -0.34], [0.045, -0.24], [0.085, -0.08], [0.105, 0.06], [0.1, 0.18], [0.075, 0.28], [0.035, 0.35], [0, 0.375]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const pts = new THREE.SplineCurve(prof).getPoints(24).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
    const body = new THREE.LatheGeometry(pts, 14);
    body.rotateX(Math.PI / 2);        // y → z: head at +z
    body.scale(0.42, 1, 1);           // laterally compressed like a real fish
    body.scale(1, 1.15, 1);

    const ts = new THREE.Shape();      // forked tail in the vertical plane
    ts.moveTo(-0.33, 0);
    ts.quadraticCurveTo(-0.42, 0.06, -0.56, 0.17);
    ts.quadraticCurveTo(-0.5, 0.06, -0.49, 0);
    ts.quadraticCurveTo(-0.5, -0.06, -0.56, -0.17);
    ts.quadraticCurveTo(-0.42, -0.06, -0.33, 0);
    const tail = new THREE.ShapeGeometry(ts, 6);
    tail.rotateY(-Math.PI / 2);        // x → z

    const dsh = new THREE.Shape();     // dorsal fin
    dsh.moveTo(0.08, 0.1); dsh.lineTo(-0.04, 0.2); dsh.lineTo(-0.1, 0.09); dsh.closePath();
    const dorsal = new THREE.ShapeGeometry(dsh);
    dorsal.rotateY(-Math.PI / 2);

    const parts = [body, tail, dorsal].map((g) => {
      g = g.index ? g.toNonIndexed() : g;
      ["uv"].forEach((a) => g.deleteAttribute(a));
      const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const back = THREE.MathUtils.smoothstep(y, -0.01, 0.07);   // dark back, silver belly
        const c = new THREE.Color(0xdfe9ef).lerp(new THREE.Color(0x2e4a5c), back);
        col.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return g;
    });
    const g = mergeGeometries(parts);
    g.computeVertexNormals();
    g.scale(1.7, 1.7, 1.7);
    return g;
  })();
  const fishMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide });
  fishMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float sw = smoothstep(0.25, -0.75, position.z);
      transformed.x += sin(position.z * 7.0 - uTime * 11.0 + float(gl_InstanceID) * 0.83) * 0.09 * sw;`);
  };
  const schools = [
    { n: 260, cy: -84, r: 15, speed: 0.22, spread: 4.5 },
    { n: 180, cy: -122, r: 10, speed: -0.3, spread: 3.2 },
  ].map((s) => {
    const mesh = new THREE.InstancedMesh(fishGeo, fishMat, s.n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    s.off = Array.from({ length: s.n }, () => ({
      lag: rand(0, 0.9), r: rand(-s.spread, s.spread), y: rand(-s.spread, s.spread) * 0.6, ph: rand(0, TAU),
    }));
    s.mesh = mesh;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return s;
  });
  const dummy = new THREE.Object3D();

  // =========================================================
  //  RIVER — koi at every depth, plants, lily pads, stones
  // =========================================================

  // more koi further down the river (they stay with you as you dive)
  const deepKoi = [];
  const DEEP_LEVELS = [-150, -205, -260, -320, -380, -440, -500];
  DEEP_LEVELS.forEach((cy, li) => {
    const n = 2 + (li % 2);
    for (let i = 0; i < n; i++) {
      const k = createKoi(rand(0.9, 1.6));
      k.path = {
        cx: rand(-6, 6), cy: cy + rand(-10, 10), cz: rand(-20, -4),
        rx: rand(6, 14), rz: rand(3, 8), a: rand(0, TAU),
        speed: rand(1.2, 2.2) * (li % 2 ? -1 : 1), bob: rand(0, TAU),
      };
      deepKoi.push(k);
    }
  });
  kois.push(...deepKoi);

  // a pair of koi circling each other on the riverbed — like the logo
  const pair = [createKoi(1.7), createKoi(1.7)];
  pair.forEach((k, i) => { k.pairPhase = i * Math.PI; });

  // ---- swaying water plants (eelgrass ribbons rising from the riverbed) ----
  const plantMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uLight: U.uLight, uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar },
    vertexShader: `uniform float uTime; attribute float aSeed; varying vec2 vUv; varying float vFogDepth; varying float vS;
      void main(){
        vUv = uv; vS = aSeed;
        vec3 p = position;
        float h = uv.y;
        p.x += sin(uTime*0.5 + aSeed*10. + h*6.) * h * 2.2 + h*h*3.0;
        p.z += cos(uTime*0.4 + aSeed*7. + h*4.) * h * 1.2;
        vec4 mv = modelViewMatrix*instanceMatrix*vec4(p,1.);
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform float uLight; varying vec2 vUv; varying float vS; ${FOG}
      void main(){
        float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
        float tip = smoothstep(1.0, 0.85, vUv.y);
        vec3 c = mix(vec3(0.05,0.12,0.06), vec3(0.22,0.42,0.2), vUv.y*0.6 + vS*0.3);
        c *= mix(0.25, 1.0, uLight);
        c += vec3(0.4,0.6,0.3) * smoothstep(0.4,0.5,abs(vUv.x-0.5)) * 0.08 * uLight;
        gl_FragColor = vec4(applyFog(c), edge * tip * (1. - fogF()*0.85) * 0.95);
      }`,
  });
  {
    const blade = new THREE.PlaneGeometry(1, 1, 1, 40);
    blade.translate(0, 0.5, 0);
    const N = 70;
    const seeds = new Float32Array(N);
    const plants = new THREE.InstancedMesh(blade, plantMat, N);
    const floorY = -DEPTH - 22;
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1;
      const h = rand(120, DEPTH + 30);
      dummy.position.set(side * rand(16, 42), floorY, rand(-60, -10));
      dummy.rotation.set(0, rand(-0.6, 0.6), 0);
      dummy.scale.set(rand(0.8, 2.2), h, 1);
      dummy.updateMatrix();
      plants.setMatrixAt(i, dummy.matrix);
      seeds[i] = Math.random();
    }
    blade.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
    plants.frustumCulled = false;
    plants.renderOrder = 1;
    scene.add(plants);
  }

  // ---- lily pads + lotus on the surface (silhouettes from below) ----
  {
    const pad = new THREE.CircleGeometry(1, 40, 0.25, TAU - 0.5);
    pad.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({ color: 0x0a1a14, transparent: true, opacity: 0.92, side: THREE.DoubleSide, fog: false });
    const pads = new THREE.InstancedMesh(pad, padMat, 34);
    for (let i = 0; i < 34; i++) {
      const s = rand(1.2, 3.4);
      dummy.position.set(rand(-40, 40), 17.6, rand(-70, 6));
      dummy.rotation.set(0, rand(0, TAU), 0);
      dummy.scale.set(s, 1, s);
      dummy.updateMatrix();
      pads.setMatrixAt(i, dummy.matrix);
    }
    scene.add(pads);
  }

  // ---- stones on the riverbed ----
  const stoneGeo = new THREE.DodecahedronGeometry(1, 1);
  const stones = new THREE.InstancedMesh(stoneGeo, new THREE.MeshStandardMaterial({ color: 0x4a5148, roughness: 0.9, flatShading: true }), 140);
  {
    for (let i = 0; i < 140; i++) {
      const s = Math.pow(Math.random(), 2) * 3.5 + 0.4;
      dummy.position.set(rand(-50, 50), -DEPTH - 20 + s * 0.2, rand(-70, 8));
      dummy.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
      dummy.scale.set(s * rand(1, 1.6), s * rand(0.45, 0.75), s);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
    }
    scene.add(stones);
  }

  // =========================================================
  //  RIVERBED
  // =========================================================
  const floorGeo = new THREE.PlaneGeometry(260, 260, 160, 160);
  floorGeo.rotateX(-Math.PI / 2);
  {
    const pos = floorGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = Math.sin(x * 0.08) * Math.cos(z * 0.07) * 2 + Math.sin(x * 0.23 + z * 0.17) * 0.8 + Math.sin(x * 0.6 - z * 0.5) * 0.25
        + Math.pow(Math.abs(x) / 60, 2) * 10;
      pos.setY(i, h);
    }
    floorGeo.computeVertexNormals();
  }
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: 0x3a3a2c, roughness: 1, metalness: 0, flatShading: true }));
  floor.position.set(0, -DEPTH - 22, -20);
  scene.add(floor);
  onProgress && onProgress(1);

  // =========================================================
  //  STATE + LOOP
  // =========================================================
  const state = { target: 0, p: 0, vel: 0, mx: 0, my: 0, smx: 0, smy: 0 };
  const tmpC = new THREE.Color();
  const v3 = new THREE.Vector3(), v3b = new THREE.Vector3();

  function waterColor(p, out) {
    for (let i = 1; i < COLOR_STOPS.length; i++) {
      if (p <= COLOR_STOPS[i][0]) {
        const [p0, c0] = COLOR_STOPS[i - 1], [p1, c1] = COLOR_STOPS[i];
        return out.copy(c0).lerp(c1, (p - p0) / (p1 - p0));
      }
    }
    return out.copy(COLOR_STOPS[COLOR_STOPS.length - 1][1]);
  }

  window.addEventListener("pointermove", (e) => {
    state.mx = (e.clientX / innerWidth) * 2 - 1;
    state.my = (e.clientY / innerHeight) * 2 - 1;
  });

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 0.8 ? 62 : 50;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }
  window.addEventListener("resize", resize);
  resize();

  const clock = new THREE.Clock();
  let last = 0;

  function frame() {
    const t = clock.getElapsedTime();
    const dt = Math.min(0.05, t - last); last = t;
    U.uTime.value = t;

    // smooth scroll
    const prevP = state.p;
    state.p = lerp(state.p, state.target, 1 - Math.pow(0.0015, dt));
    state.vel = lerp(state.vel, Math.abs(state.p - prevP) / Math.max(dt, 1e-3), 0.1);
    state.smx = lerp(state.smx, state.mx, 0.04);
    state.smy = lerp(state.smy, state.my, 0.04);
    const p = state.p;

    // water look
    waterColor(p, tmpC);
    U.uFogColor.value.copy(tmpC);
    scene.fog.color.copy(tmpC);
    renderer.setClearColor(tmpC);
    const light = lerp(1, 0.05, smooth(0, 0.85, p));
    U.uLight.value = light;
    U.uFogNear.value = lerp(6, 2, p);
    U.uFogFar.value = lerp(75, 42, smooth(0, 0.6, p));
    scene.fog.near = U.uFogNear.value; scene.fog.far = U.uFogFar.value;
    hemi.intensity = 1.4 * light;
    sun.intensity = 1.8 * light;
    rayMat.uniforms.uRay.value = 1 - smooth(0.02, 0.17, p);
    lamp.intensity = smooth(0.78, 0.95, p) * 380;

    // camera
    const camY = -p * DEPTH;
    const pitch = lerp(3.0, -1.2, smooth(0, 0.07, p)) - smooth(0.9, 1, p) * 6;
    camera.position.set(state.smx * 1.4, camY - state.smy * 0.7, 12);
    camera.lookAt(state.smx * 0.4, camY + pitch, 0);
    dome.position.copy(camera.position);
    lamp.position.set(camera.position.x, camY + 2, 6);
    surface.visible = camY > -110;

    // rays face the camera
    for (const r of rays) {
      r.visible = rayMat.uniforms.uRay.value > 0.01;
      r.rotation.set(0, Math.atan2(camera.position.x - r.position.x, camera.position.z - r.position.z), r.userData.tilt + Math.sin(t * r.userData.speed + r.userData.phase) * 0.04);
    }

    // hero koi: crosses the screen as you scroll the first screen
    const heroT = smooth(0, 0.11, p);
    const swimBoost = Math.min(4, state.vel * 60);
    hero.group.visible = p < 0.2;
    if (hero.group.visible) {
      const hx = lerp(6.5, -19, heroT) + Math.sin(t * 0.3) * 0.8;
      const hy = camY - 0.6 + Math.sin(t * 0.6) * 0.35 - heroT * 1.5;
      const hz = -1 + Math.sin(t * 0.25) * 0.6;
      hero.group.position.set(hx, hy, hz);
      v3.set(hx - 1, hy + Math.cos(t * 0.6) * 0.06 - heroT * 0.1, hz + Math.sin(t * 0.5) * 0.18 + 0.05);
      hero.group.lookAt(v3);
      hero.group.rotateZ(-0.55);            // tilt so the camera sees the koi's back pattern
      hero.ku.uPhase.value += dt * (3.2 + swimBoost * 2.5);
      hero.ku.uAmp.value = lerp(hero.ku.uAmp.value, 0.85 + swimBoost * 0.2, 0.05);
    }

    // koi school
    for (const k of kois) {
      const P = k.path;
      k.group.visible = Math.abs(camY - P.cy) < 60;
      if (!k.group.visible) continue;
      P.a += dt * P.speed / P.rx * (1 + swimBoost * 0.3);
      const pos = (a, out) => out.set(P.cx + Math.cos(a) * P.rx, P.cy + Math.sin(a * 1.5 + P.bob) * 1.4, P.cz + Math.sin(a) * P.rz);
      pos(P.a, v3); pos(P.a + 0.02 * Math.sign(P.speed), v3b);
      k.group.position.copy(v3);
      k.group.lookAt(v3b);
      k.group.rotateZ(Math.sign(P.speed) * 0.25);
      k.ku.uPhase.value += dt * (4 + Math.abs(P.speed) * 1.5 + swimBoost * 2);
    }

    // fish schools
    for (const s of schools) {
      const vis = Math.abs(camY - s.cy) < 70;
      s.mesh.visible = vis;
      if (!vis) continue;
      for (let i = 0; i < s.n; i++) {
        const o = s.off[i];
        const a = t * s.speed - o.lag * Math.sign(s.speed);
        const rr = s.r + o.r + Math.sin(t * 0.8 + o.ph) * 0.4;
        const pa = (aa, out) => out.set(Math.cos(aa) * rr * 1.4, s.cy + o.y + Math.sin(aa * 2 + o.ph) * 1.2, -16 + Math.sin(aa) * rr);
        pa(a, v3); pa(a + 0.03 * Math.sign(s.speed), v3b);
        dummy.position.copy(v3);
        dummy.lookAt(v3b);
        dummy.rotateY(Math.sin(t * 12 + o.ph) * 0.15);
        dummy.updateMatrix();
        s.mesh.setMatrixAt(i, dummy.matrix);
      }
      s.mesh.instanceMatrix.needsUpdate = true;
    }

    // koi pair circling on the riverbed
    for (const k of pair) {
      k.group.visible = p > 0.8;
      if (!k.group.visible) continue;
      const a = t * 0.45 + k.pairPhase;
      const at = (aa, out) => out.set(Math.cos(aa) * 3.2, -DEPTH - 12 + Math.sin(aa * 2) * 0.3, -6 + Math.sin(aa) * 3.2);
      at(a, v3); at(a + 0.02, v3b);
      k.group.position.copy(v3);
      k.group.lookAt(v3b);
      k.group.rotateZ(0.35);
      k.ku.uPhase.value += dt * 4.5;
    }

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    setProgress(p) { state.target = Math.min(1, Math.max(0, p)); },
    get progress() { return state.p; },
  };
}
