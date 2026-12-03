// NUNYA launch film — the picture. A deterministic three.js stage: window.renderFrame(t) draws time t.
// The app on every screen is real: frames recorded from the live site (scripts/video/record*.mjs).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CUES as C, DURATION } from "./cues.js";

const qs = new URLSearchParams(location.search);
const W = +qs.get("w") || 1920, H = +qs.get("h") || 1080, ASPECT = W / H;
const PORTRAIT = ASPECT < 0.8, SQUARE = !PORTRAIT && ASPECT < 1.3;
const pick = (land, sq, port) => (PORTRAIT ? port : SQUARE ? sq : land);
const U = pick(H / 1080, W / 1080, W / 1080); // type unit

// ── easing ───────────────────────────────────────────────────────────────
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, s, d) => clamp((t - s) / d);
const lerp = (a, b, p) => a + (b - a) * p;
const outCubic = (p) => 1 - (1 - p) ** 3;
const outQuint = (p) => 1 - (1 - p) ** 5;
const outExpo = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));
const inCubic = (p) => p ** 3;
const inOutCubic = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const inOutQuart = (p) => (p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2);
const inOutSine = (p) => -(Math.cos(Math.PI * p) - 1) / 2;
const outBack = (p, s = 1.8) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const LIME = new THREE.Color("#c6ff4a"), BONE = new THREE.Color("#ecefe8");
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── renderer + post ──────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
document.getElementById("stage").appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(35, ASPECT, 0.05, 800);

{
  // Studio environment for reflections: a soft top strip, a lime bar, a green fill (same rig as the hero orb).
  const env = new THREE.Scene();
  const card = (color, k, pos, scale) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.scale.set(...scale, 1);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  card("#ffffff", 0.9, [1, 4, 3], [5, 0.8]);
  card("#ffffff", 0.7, [-3, 2, 4], [1.2, 3]);
  card("#c6ff4a", 0.55, [-5, 0, 1], [0.6, 6]);
  card("#2c5a43", 0.8, [3, -3, 2], [4, 2]);
  card("#ffffff", 0.35, [4, 1, -4], [2, 4]);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.02).texture;
}
const key = new THREE.DirectionalLight(0xffffff, 1.4);
key.position.set(3, 5, 6);
scene.add(key);
const rimLime = new THREE.PointLight(0xc6ff4a, 0, 14, 2);
scene.add(rimLime);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: 6, aperture: 0.002, maxblur: 0.008 });
composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.45, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uFrame: { value: 0 }, uRes: { value: new THREE.Vector2(W, H) }, uGrain: { value: 0.035 }, uVig: { value: 0.55 }, uCA: { value: 0.0035 }, uFlash: { value: 0 }, uFade: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uFrame, uGrain, uVig, uCA, uFlash, uFade; uniform vec2 uRes; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423) + uFrame * 0.6180339); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec2 d = vUv - 0.5;
      float ca = uCA * dot(d, d) * 4.0;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d * ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * ca).b);
      // grade: inky blacks with a faint green cast, soft shoulder on highlights
      c = c / (1.0 + c * 0.06);
      c += vec3(-0.004, 0.003, -0.002) * (1.0 - c);
      vec2 dv = d * vec2(uRes.x / uRes.y, 1.0);
      float vig = smoothstep(1.05, 0.2, length(dv) * (uRes.x > uRes.y ? 0.95 : 1.25));
      c *= mix(1.0, vig, uVig);
      c += (hash(vUv * uRes) - 0.5) * uGrain;
      c = mix(c, vec3(0.94, 1.0, 0.86), uFlash);
      gl_FragColor = vec4(c * uFade, 1.0);
    }`,
});
composer.addPass(grade);

// ── shared textures ──────────────────────────────────────────────────────
function radial(stops, size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GLOW = radial([[0, "rgba(198,255,74,0.6)"], [0.35, "rgba(198,255,74,0.14)"], [1, "rgba(198,255,74,0)"]]);
const SOFT = radial([[0, "rgba(236,239,232,0.5)"], [0.4, "rgba(236,239,232,0.08)"], [1, "rgba(236,239,232,0)"]]);
const STAR = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.translate(128, 128);
  g.scale(128 / 5.2, 128 / 5.2);
  g.fillStyle = "#c6ff4a";
  g.beginPath();
  g.moveTo(0, -5); g.lineTo(1.2, -1.2); g.lineTo(5, 0); g.lineTo(1.2, 1.2); g.lineTo(0, 5); g.lineTo(-1.2, 1.2); g.lineTo(-5, 0); g.lineTo(-1.2, -1.2);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

// ── dust ─────────────────────────────────────────────────────────────────
const dust = (() => {
  const n = 1600, r = rng(7), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const rad = 3 + Math.pow(r(), 0.6) * 26, th = r() * Math.PI * 2, ph = Math.acos(2 * r() - 1);
    pos.set([rad * Math.sin(ph) * Math.cos(th), rad * Math.cos(ph) * 0.7, rad * Math.sin(ph) * Math.sin(th)], i * 3);
    const c = r() < 0.12 ? LIME : new THREE.Color("#cfd6c8");
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.03, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(p);
  return p;
})();

// ── the public ledger: readouts in an atlas, plain and encrypted ─────────
const CELLS = 32, CW = 1024, CH = 128;
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
async function buildAtlases() {
  await document.fonts.load('500 40px "Geist Mono"');
  const r = rng(1337);
  const a4 = () => Array.from({ length: 4 }, () => B58[(r() * 58) | 0]).join("");
  const make = (enc) => {
    const c = document.createElement("canvas");
    c.width = 2048; c.height = 2048;
    const g = c.getContext("2d");
    const rr = rng(99);
    for (let i = 0; i < CELLS; i++) {
      const x = (i % 2) * CW, y = Math.floor(i / 2) * CH;
      const rnd = rng(1000 + i);
      const mag = Math.exp(lerp(Math.log(0.8), Math.log(48000), rnd()));
      const amt = mag.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const sym = rnd() < 0.68 ? "SOL" : "USDC";
      const from = a4() + "··" + a4(), to = a4() + "··" + a4();
      g.font = '500 44px "Geist Mono"';
      const aw = g.measureText(amt).width;
      if (enc) {
        // encrypted: the amount becomes a hatched lime bar, like the app's privacy lens
        const bx = x + 28, by = y + 44, bh = 34;
        g.save();
        g.beginPath();
        g.roundRect(bx, by, aw, bh, 6);
        g.clip();
        g.fillStyle = "#c6ff4a";
        g.fillRect(bx, by, aw, bh);
        g.strokeStyle = "rgba(10,12,8,0.5)";
        g.lineWidth = 5;
        for (let k = -bh; k < aw + bh; k += 13) { g.beginPath(); g.moveTo(bx + k, by + bh); g.lineTo(bx + k + bh, by); g.stroke(); }
        g.restore();
      } else {
        g.fillStyle = "#ecefe8";
        g.fillText(amt, x + 28, y + 76);
      }
      g.font = '500 26px "Geist Mono"';
      g.fillStyle = enc ? "#c6ff4a" : "#a3a8a0";
      g.fillText(sym, x + 40 + aw, y + 76);
      g.fillStyle = "#6b706a";
      g.fillText(`${from}  →  ${to}`, x + 130 + aw, y + 76);
      void rr;
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { plain: make(false), enc: make(true) };
}

function readoutMaterial(atlases) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uPlain: { value: atlases.plain }, uEnc: { value: atlases.enc }, uCell: { value: new THREE.Vector2(0.5, CH / 2048) },
      uFocus: { value: 10 }, uAperture: { value: 0.25 }, uOpacity: { value: 1 }, uNear: { value: 0.6 }, uFar: { value: 140 },
      uWaveC: { value: v3(0, 0, 0) }, uWaveR: { value: -10 }, uBoost: { value: 0 },
    },
    vertexShader: `
      attribute vec2 aCell; attribute float aBright; uniform vec2 uCell;
      varying vec2 vUv; varying float vDepth; varying vec3 vWorld; varying float vBright;
      void main(){
        vUv = aCell + uv * uCell;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec4 mv = viewMatrix * world;
        vDepth = -mv.z; vBright = aBright;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uPlain, uEnc; uniform float uFocus, uAperture, uOpacity, uNear, uFar, uWaveR, uBoost; uniform vec3 uWaveC;
      varying vec2 vUv; varying float vDepth; varying vec3 vWorld; varying float vBright;
      void main(){
        float blur = clamp(abs(vDepth - uFocus) * uAperture, 0.0, 5.0);
        vec4 p = texture2D(uPlain, vUv, blur);
        vec4 e = texture2D(uEnc, vUv, blur);
        float d = distance(vWorld, uWaveC);
        float k = smoothstep(uWaveR, uWaveR - 2.0, d);
        vec4 c = mix(p, e, k);
        float front = smoothstep(2.0, 0.0, abs(d - uWaveR)) * step(0.0, uWaveR);
        float a = c.a * uOpacity * vBright * (1.0 + uBoost);
        a *= smoothstep(uNear, uNear + 2.0, vDepth) * (1.0 - smoothstep(uFar * 0.5, uFar, vDepth));
        a /= (1.0 + blur * 0.5);
        gl_FragColor = vec4(c.rgb + vec3(0.78, 1.0, 0.29) * front * 0.9, a);
      }`,
  });
}

// Tunnel of public transfers the camera dives through (+z → toward the map at the origin).
const TUNNEL = { n: 1100, z0: 34, z1: 330 };
let tunnel, mapReadouts, mapMat, tunnelMat;
const MAP = { nodes: [], lines: null, lineMat: null, nodeMesh: null, you: null, youHalo: null, n: 34 };

function buildLedger(atlases) {
  tunnelMat = readoutMaterial(atlases);
  const geo = new THREE.PlaneGeometry(4, 0.5);
  const n = TUNNEL.n, r = rng(21);
  const cell = new Float32Array(n * 2), bright = new Float32Array(n);
  tunnel = new THREE.InstancedMesh(geo, tunnelMat, n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const z = lerp(TUNNEL.z0, TUNNEL.z1, r());
    const ang = r() * Math.PI * 2, rad = 1.4 + Math.pow(r(), 0.8) * 9;
    o.position.set(Math.cos(ang) * rad * 1.25, Math.sin(ang) * rad * 0.8, z);
    o.rotation.set(0, (r() - 0.5) * 0.5, 0);
    o.scale.setScalar(0.55 + r() * 0.9);
    o.updateMatrix();
    tunnel.setMatrixAt(i, o.matrix);
    const c = (r() * CELLS) | 0;
    cell.set([(c % 2) * 0.5, 1 - (Math.floor(c / 2) + 1) * (CH / 2048)], i * 2);
    bright[i] = 0.45 + r() * 0.55;
  }
  // the hero readout the camera rack-focuses onto during the freeze
  o.position.set(0.7, -0.42, 89.2); o.rotation.set(0, -0.22, 0); o.scale.setScalar(0.55); o.updateMatrix();
  tunnel.setMatrixAt(0, o.matrix);
  bright[0] = 1.6;
  geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
  geo.setAttribute("aBright", new THREE.InstancedBufferAttribute(bright, 1));
  scene.add(tunnel);

  // The map of one wallet: you, and everyone you've paid.
  const r2 = rng(5);
  for (let i = 0; i < MAP.n; i++) {
    const th = r2() * Math.PI * 2, ph = Math.acos(2 * r2() - 1), rad = 2.6 + Math.pow(r2(), 0.7) * 7.5;
    MAP.nodes.push({ home: v3(rad * Math.sin(ph) * Math.cos(th), rad * Math.cos(ph) * 0.55, rad * Math.sin(ph) * Math.sin(th)), order: 0 });
  }
  MAP.nodes.sort((a, b) => a.home.length() - b.home.length());
  MAP.nodes.forEach((nd, i) => (nd.order = i * 0.11));
  MAP.nodeMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: BONE, transparent: true }), MAP.n);
  scene.add(MAP.nodeMesh);
  MAP.you = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), new THREE.MeshBasicMaterial({ color: LIME, transparent: true }));
  scene.add(MAP.you);
  MAP.youHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  MAP.youHalo.scale.setScalar(2.4);
  scene.add(MAP.youHalo);

  mapMat = readoutMaterial(atlases);
  const g2 = new THREE.PlaneGeometry(4, 0.5);
  const cell2 = new Float32Array(MAP.n * 2), br2 = new Float32Array(MAP.n);
  mapReadouts = new THREE.InstancedMesh(g2, mapMat, MAP.n);
  for (let i = 0; i < MAP.n; i++) {
    const c = (i * 7 + 3) % CELLS;
    cell2.set([(c % 2) * 0.5, 1 - (Math.floor(c / 2) + 1) * (CH / 2048)], i * 2);
    br2[i] = 1;
  }
  g2.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell2, 2));
  g2.setAttribute("aBright", new THREE.InstancedBufferAttribute(br2, 1));
  scene.add(mapReadouts);

  // lines: you → each node, plus a few node → node hops
  const segs = [];
  MAP.nodes.forEach((nd, i) => segs.push([-1, i, nd.order]));
  const r3 = rng(77);
  for (let k = 0; k < 18; k++) {
    const a = (r3() * MAP.n) | 0, b = (r3() * MAP.n) | 0;
    if (a !== b) segs.push([a, b, 1.4 + MAP.nodes[a].order]);
  }
  MAP.segs = segs;
  const pos = new Float32Array(segs.length * 6), progA = new Float32Array(segs.length * 2), ordA = new Float32Array(segs.length * 2);
  segs.forEach(([, , ord], i) => { progA.set([0, 1], i * 2); ordA.set([ord, ord], i * 2); });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  lg.setAttribute("aProg", new THREE.BufferAttribute(progA, 1));
  lg.setAttribute("aOrder", new THREE.BufferAttribute(ordA, 1));
  MAP.lineMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uReveal: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0 }, uFade: { value: 1 }, uLime: { value: 0 }, uDanger: { value: 0 } },
    vertexShader: `attribute float aProg; attribute float aOrder; varying float vProg; varying float vOrder;
      void main(){ vProg = aProg; vOrder = aOrder; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uReveal, uTime, uPulse, uFade, uLime, uDanger; varying float vProg; varying float vOrder;
      void main(){
        float r = clamp(uReveal - vOrder, 0.0, 1.0);
        float shown = step(vProg, r);
        float tip = smoothstep(0.3, 0.0, r - vProg) * shown * step(r, 0.999);
        float pulse = uPulse * smoothstep(0.07, 0.0, abs(fract(uTime * 0.8 + vOrder * 0.37) - vProg));
        vec3 base = mix(vec3(0.93, 0.94, 0.91) * 0.5, vec3(0.78, 1.0, 0.29), clamp(uLime + tip, 0.0, 1.0));
        // "until quantum": every signature this key ever made turns forgeable
        float flick = 0.75 + 0.25 * sin(uTime * 38.0 + vOrder * 9.0);
        base = mix(base, vec3(1.0, 0.36, 0.28) * flick, uDanger * (1.0 - uLime));
        float a = shown * (0.32 + tip * 0.68 + pulse) * uFade;
        gl_FragColor = vec4(base + vec3(0.78, 1.0, 0.29) * pulse, a);
      }`,
  });
  MAP.lines = new THREE.LineSegments(lg, MAP.lineMat);
  MAP.lines.frustumCulled = false;
  scene.add(MAP.lines);
}
function layoutMap(implode, t) {
  const o = new THREE.Object3D();
  const k = inCubic(implode);
  const P = MAP.nodes.map((nd, i) => {
    const wob = v3(Math.sin(t * 0.4 + i) * 0.05, Math.cos(t * 0.3 + i * 2) * 0.05, 0);
    return nd.home.clone().add(wob).multiplyScalar(1 - k);
  });
  P.forEach((p, i) => {
    o.position.copy(p); o.scale.setScalar(1 - k * 0.6); o.rotation.set(0, 0, 0); o.updateMatrix();
    MAP.nodeMesh.setMatrixAt(i, o.matrix);
    o.position.copy(p).add(v3(1.25, 0.16, 0)); o.scale.setScalar(0.66 * (1 - k * 0.8));
    o.lookAt(camera.position.clone().add(v3(0.2, 0.14, 0)));
    o.updateMatrix();
    mapReadouts.setMatrixAt(i, o.matrix);
  });
  MAP.nodeMesh.instanceMatrix.needsUpdate = true;
  mapReadouts.instanceMatrix.needsUpdate = true;
  const pos = MAP.lines.geometry.attributes.position;
  MAP.segs.forEach(([a, b], i) => {
    const A = a < 0 ? v3(0, 0, 0) : P[a], B = P[b];
    pos.setXYZ(i * 2, A.x, A.y, A.z);
    pos.setXYZ(i * 2 + 1, B.x, B.y, B.z);
  });
  pos.needsUpdate = true;
}

// ── the artifact: black glass orb wearing a lime ring ────────────────────
const orb = new THREE.Group();
{
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(1.18, 128, 96), new THREE.MeshPhysicalMaterial({ color: "#050605", roughness: 0.14, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 })));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
  glow.scale.setScalar(7.5); glow.position.z = -1.6; glow.material.opacity = 0.2;
  orb.add(glow);
  orb.userData.glow = glow;
  const ring = new THREE.Group();
  ring.rotation.set(1.22, 0.1, -0.42);
  ring.add(new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.0085, 12, 360), new THREE.MeshBasicMaterial({ color: LIME })));
  ring.add(new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.05, 12, 360), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending })));
  ring.add(new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.003, 8, 360), new THREE.MeshBasicMaterial({ color: "#e6ecdf", transparent: true, opacity: 0.2 })));
  const frags = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#0d0f0c", emissive: LIME, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.6 }), 18);
  ring.add(frags);
  orb.add(ring);
  orb.userData.ring = ring;
  orb.userData.frags = frags;
  const shell = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.52, 2)), new THREE.MeshBasicMaterial({ color: "#e6ecdf", transparent: true, opacity: 0.04, depthWrite: false }));
  orb.add(shell);
  orb.userData.shell = shell;
  scene.add(orb);
}
function animateOrb(t, scale) {
  orb.visible = scale > 0.001;
  orb.scale.setScalar(Math.max(scale, 0.0001));
  const { ring, frags, shell } = orb.userData;
  ring.rotation.z = -0.42 + Math.sin(t * 0.25) * 0.05;
  shell.rotation.set(t * 0.025, t * 0.05, 0);
  const o = new THREE.Object3D();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + t * (0.12 + (i % 5) * 0.015), r = 1.95 + (i % 3) * 0.09 + Math.sin(i * 12.9) * 0.05;
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, Math.sin(i * 3.1) * 0.05);
    o.rotation.set(t * 0.6 + i, t * 0.4 + i * 2, 0);
    o.scale.setScalar(0.028 + (i % 4) * 0.012);
    o.updateMatrix();
    frags.setMatrixAt(i, o.matrix);
  }
  frags.instanceMatrix.needsUpdate = true;
}

// ── devices ──────────────────────────────────────────────────────────────
function roundedRect(w, h, r, seg = 10) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, seg);
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  return g;
}
const glassMat = () => new THREE.MeshStandardMaterial({ color: "#2e2e2e", metalness: 1, roughness: 0.2, envMapIntensity: 0.35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const PENDING = [];
class Screen {
  constructor(w, h, r) {
    this.tex = new THREE.Texture();
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, color: "#ffffff" });
    this.mesh = new THREE.Mesh(roundedRect(w, h, r), this.mat);
    this.mix = new THREE.Mesh(roundedRect(w, h, r), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    this.mix.position.z = 0.0004;
    this.mixTex = new THREE.Texture();
    this.mixTex.colorSpace = THREE.SRGBColorSpace;
    this.mixTex.anisotropy = 8;
    this.mix.material.map = this.mixTex;
    this.cur = null; this.curB = null;
  }
  static cache = new Map();
  static async img(url) {
    if (!Screen.cache.has(url)) {
      if (Screen.cache.size > 40) Screen.cache.delete(Screen.cache.keys().next().value);
      const im = new Image();
      im.src = url;
      Screen.cache.set(url, im.decode().then(() => im));
    }
    return Screen.cache.get(url);
  }
  show(frame) {
    const p = this._show(frame);
    PENDING.push(p);
    return p;
  }
  async _show(frame) {
    if (!frame) return;
    if (frame.a.endsWith("missing.jpg")) return;
    if (frame.a !== this.cur) { this.tex.image = await Screen.img(frame.a); this.tex.needsUpdate = true; this.cur = frame.a; }
    if (frame.b) {
      if (frame.b !== this.curB) { this.mixTex.image = await Screen.img(frame.b); this.mixTex.needsUpdate = true; this.curB = frame.b; }
      this.mix.material.opacity = frame.mix;
    } else this.mix.material.opacity = 0;
  }
}
function buildPhone() {
  const g = new THREE.Group();
  const W_ = 1.0, H_ = 2.1, D = 0.1;
  const body = new THREE.Mesh(new RoundedBoxGeometry(W_, H_, D, 8, 0.14), new THREE.MeshPhysicalMaterial({ color: "#161816", metalness: 0.92, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1.1 }));
  g.add(body);
  const front = new THREE.Mesh(roundedRect(W_ - 0.02, H_ - 0.02, 0.125), new THREE.MeshPhysicalMaterial({ color: "#020202", roughness: 0.04, metalness: 0, clearcoat: 1, envMapIntensity: 0.25 }));
  front.position.z = D / 2 + 0.0005;
  g.add(front);
  const sw = 0.94, sh = sw / (390 / 844);
  const screen = new Screen(sw, sh, 0.105);
  screen.mesh.position.z = D / 2 + 0.0012;
  screen.mix.position.z = D / 2 + 0.0016;
  g.add(screen.mesh, screen.mix);
  const glass = new THREE.Mesh(roundedRect(W_ - 0.02, H_ - 0.02, 0.125), glassMat());
  glass.position.z = D / 2 + 0.003;
  g.add(glass);
  const island = new THREE.Mesh(roundedRect(0.29, 0.085, 0.0425, 16), new THREE.MeshBasicMaterial({ color: "#000" }));
  island.position.set(0, sh / 2 - 0.062, D / 2 + 0.0022);
  g.add(island);
  const btnMat = body.material;
  for (const [y, h, side] of [[0.48, 0.22, 1], [0.6, 0.12, -1], [0.38, 0.17, -1], [0.16, 0.17, -1]]) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(0.018, h, 0.05, 2, 0.008), btnMat);
    b.position.set(side * (W_ / 2 + 0.006), y, 0);
    g.add(b);
  }
  g.userData = { screen, sw, sh, z: D / 2 };
  scene.add(g);
  return g;
}
function buildDisplay() {
  const g = new THREE.Group();
  const sw = 3.2, sh = 2.0, W_ = 3.3, H_ = 2.1, D = 0.07;
  const body = new THREE.Mesh(new RoundedBoxGeometry(W_, H_, D, 6, 0.05), new THREE.MeshPhysicalMaterial({ color: "#2a2c2a", metalness: 1, roughness: 0.32, envMapIntensity: 1.1 }));
  g.add(body);
  const front = new THREE.Mesh(roundedRect(W_ - 0.02, H_ - 0.02, 0.045), new THREE.MeshPhysicalMaterial({ color: "#030303", roughness: 0.05, clearcoat: 1, envMapIntensity: 0.25 }));
  front.position.z = D / 2 + 0.0005;
  g.add(front);
  const screen = new Screen(sw, sh, 0.012);
  screen.mesh.position.z = D / 2 + 0.0012;
  screen.mix.position.z = D / 2 + 0.0016;
  g.add(screen.mesh, screen.mix);
  const glass = new THREE.Mesh(roundedRect(W_ - 0.02, H_ - 0.02, 0.045), glassMat());
  glass.position.z = D / 2 + 0.003;
  g.add(glass);
  g.userData = { screen, sw, sh, z: D / 2 };
  scene.add(g);
  return g;
}
/** World point on a device screen at (u, v) ∈ [0,1]² (v = 0 at the top of the page). */
function screenPoint(dev, u, v) {
  const { sw, sh, z } = dev.userData;
  dev.updateMatrixWorld();
  return v3((u - 0.5) * sw, (0.5 - v) * sh, z).applyMatrix4(dev.matrixWorld);
}
function screenNormal(dev) {
  return v3(0, 0, 1).applyQuaternion(dev.getWorldQuaternion(new THREE.Quaternion()));
}

// ── recorded clips → frames ──────────────────────────────────────────────
const clips = {};
async function loadClip(name) {
  const r = await fetch(`/rec/${name}/index.json`);
  // a missing recording renders as a blank screen (lets the stage be previewed while recording)
  clips[name] = r.ok ? await r.json() : { frames: [{ t: 0, f: "missing.jpg" }], marks: new Proxy({}, { get: () => 0 }) };
}
const markT = (c, v) => {
  if (typeof v === "number") return v;
  const m = v.match(/^([A-Za-z]+)([+-][\d.]+)?$/);
  return c.marks[m[1]] + Number(m[2] ?? 0);
};
function frameFile(name, src) {
  const fr = clips[name].frames;
  let lo = 0, hi = fr.length - 1;
  if (src <= fr[0].t) return `/rec/${name}/${fr[0].f}`;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (fr[mid].t <= src) lo = mid; else hi = mid - 1; }
  return `/rec/${name}/${fr[lo].f}`;
}
/** A cut through one clip: [from, to, speed] segments (marks allowed); joins dissolve. */
function cut(name, segs) {
  const c = clips[name];
  let acc = 0;
  const parts = segs.map(([a, b, sp = 1]) => { const s = markT(c, a), e = markT(c, b), d = Math.max(0.5, (e - s) / sp); const p = { s, e, sp, at: acc, d }; acc += d; return p; });
  return {
    dur: acc,
    at(t) {
      t = clamp(t, 0, acc - 1e-4);
      let i = parts.findIndex((p) => t < p.at + p.d);
      if (i < 0) i = parts.length - 1;
      const p = parts[i];
      const base = frameFile(name, p.s + (t - p.at) * p.sp);
      if (i > 0 && t - p.at < 0.2) return { a: frameFile(name, parts[i - 1].e), b: base, mix: inOutCubic((t - p.at) / 0.2) };
      return { a: base };
    },
  };
}

// ── type ─────────────────────────────────────────────────────────────────
const typeRoot = document.getElementById("type");
const copies = [];
/**
 * A line of on-screen copy. lines: [[ [text, cls?], … ], …]. Glyphs rise through a mask (the logo-reveal motion),
 * leave upward. pos: {x, y, align} as fractions of the frame, per format.
 */
function copy({ at, out, lines, plines, size, pos, stagger = 0.016, exit = "up" }) {
  const el = document.createElement("div");
  el.className = "copy";
  const L = ((PORTRAIT || SQUARE) && plines) || lines;
  const spans = [];
  L.forEach((segs) => {
    const line = document.createElement("span");
    line.className = "line";
    const inner = document.createElement("span");
    const row = [];
    for (const [text, cls] of segs) {
      for (const ch of text) {
        const s = document.createElement("span");
        s.className = "ch" + (cls ? " " + cls : "");
        s.textContent = ch === " " ? " " : ch;
        inner.appendChild(s);
        row.push(s);
      }
    }
    line.appendChild(inner);
    el.appendChild(line);
    spans.push(row);
  });
  const px = (Array.isArray(size) ? pick(...size) : size) * U;
  el.style.fontSize = px + "px";
  const p = Array.isArray(pos) ? pick(...pos) : pos;
  el.style.textAlign = p.align ?? "center";
  typeRoot.appendChild(el);
  const r = el.getBoundingClientRect();
  const left = p.align === "left" ? p.x * W : p.align === "right" ? p.x * W - r.width : p.x * W - r.width / 2;
  el.style.left = left + "px";
  el.style.top = p.y * H - r.height / 2 + "px";
  const c = { at, out, spans, el, stagger, exit };
  copies.push(c);
  return c;
}
function drawCopies(t) {
  for (const c of copies) {
    const live = t >= c.at - 0.05 && t <= c.out + 0.9;
    c.el.style.visibility = live ? "visible" : "hidden";
    if (!live) continue;
    let gi = 0;
    c.spans.forEach((row, li) => {
      const ex = c.exit === "cut" ? (t >= c.out ? 1 : 0) : inOutQuart(prog(t, c.out + li * 0.05, 0.45));
      row.forEach((s) => {
        const p = outExpo(prog(t, c.at + li * 0.09 + gi * c.stagger, 0.75));
        gi++;
        const y = (1 - p) * 108 - ex * 112;
        s.style.transform = `translate3d(0, ${y.toFixed(2)}%, 0)`;
        s.style.opacity = c.exit === "cut" && ex ? 0 : (0.15 + 0.85 * p).toFixed(3);
      });
    });
  }
}

// ── the end card (DOM, crisp) ────────────────────────────────────────────
const end = document.createElement("div");
end.id = "end";
end.innerHTML = `
  <div id="lock" style="position:relative;display:flex;align-items:center">
    <svg id="mark" viewBox="0 0 32 32" style="overflow:visible">
      <circle id="mglow" cx="26" cy="8.5" r="11" fill="url(#mg)" opacity="0"/>
      <defs><radialGradient id="mg"><stop offset="0" stop-color="#c6ff4a"/><stop offset="1" stop-color="#c6ff4a" stop-opacity="0"/></radialGradient></defs>
      <path id="lid" d="M3.5 15.5 Q14.5 26 25.5 15.5" fill="none" stroke="#ecefe8" stroke-width="2.2" stroke-linecap="round"/>
      <line class="lash" x1="8" y1="19.4" x2="8" y2="19.4" stroke="#ecefe8" stroke-width="1.8" stroke-linecap="round"/>
      <line class="lash" x1="14.5" y1="21" x2="14.5" y2="21" stroke="#ecefe8" stroke-width="1.8" stroke-linecap="round"/>
      <line class="lash" x1="21" y1="19.4" x2="21" y2="19.4" stroke="#ecefe8" stroke-width="1.8" stroke-linecap="round"/>
      <g id="spark"><path d="M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z" fill="#c6ff4a"/></g>
    </svg>
    <div id="word" style="display:flex;overflow:hidden;font-weight:600;letter-spacing:0.125em;line-height:1;padding:0.08em 0 0.12em"></div>
  </div>
  <div id="tag" class="copy" style="position:relative;line-height:1.05"></div>
  <div id="cta" style="position:relative;display:flex;align-items:center;gap:0.9em;font-family:'Geist Mono';letter-spacing:0.04em;color:#a3a8a0"></div>`;
typeRoot.appendChild(end);
const LASH_TO = [[6.3, 23.2], [14.5, 25.2], [22.7, 23.2]];
const LID_LEN = 25.6;
let endState;
function buildEnd() {
  const M = pick(150, 150, 150) * U, F = pick(128, 128, 120) * U;
  const mark = end.querySelector("#mark");
  mark.style.width = mark.style.height = M + "px";
  const word = end.querySelector("#word");
  word.style.fontSize = F + "px";
  word.style.marginLeft = M * 0.28 + "px";
  word.innerHTML = [..."NUNYA"].map((c) => `<span class="ch" style="display:inline-block">${c}</span>`).join("");
  word.lastChild.style.marginRight = "-0.125em";
  const lid = end.querySelector("#lid");
  lid.style.strokeDasharray = LID_LEN;
  const tag = end.querySelector("#tag");
  tag.style.fontSize = pick(58, 56, 60) * U + "px";
  tag.style.marginTop = pick(70, 70, 90) * U + "px";
  tag.innerHTML = `<span class="line"><span>${[..."None of their "].map((c) => `<span class="ch">${c === " " ? " " : c}</span>`).join("")}${[..."business."].map((c) => `<span class="ch lime acc">${c}</span>`).join("")}</span></span>`;
  const cta = end.querySelector("#cta");
  cta.style.fontSize = pick(24, 24, 28) * U + "px";
  cta.style.marginTop = pick(56, 56, 70) * U + "px";
  cta.innerHTML = `<span style="display:inline-flex;align-items:center;gap:.6em;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:.62em 1.15em;color:#ecefe8">Open the app <span style="color:#c6ff4a">→</span></span><span>nunyabiz.fun</span>`;
  // the mark starts centred alone, then slides left to make room for the wordmark
  const lock = end.querySelector("#lock");
  const full = lock.getBoundingClientRect().width;
  endState = { M, F, slide: full / 2 - M / 2 + M * 0.03 };
}
function drawEnd(t) {
  const lt = t - C.logo;
  end.style.visibility = lt >= 0 ? "visible" : "hidden";
  if (lt < 0) return;
  const lid = outCubic(prog(lt, 0.1, 0.8));
  end.querySelector("#lid").style.strokeDashoffset = LID_LEN * (1 - lid);
  end.querySelector("#lid").style.opacity = lid > 0 ? 1 : 0;
  end.querySelectorAll(".lash").forEach((l, i) => {
    const p = outBack(prog(lt, 0.62 + i * 0.09, 0.4), 1.6);
    const x1 = +l.getAttribute("x1"), y1 = +l.getAttribute("y1");
    l.setAttribute("x2", lerp(x1, LASH_TO[i][0], p));
    l.setAttribute("y2", lerp(y1, LASH_TO[i][1], p));
    l.style.opacity = p > 0 ? 1 : 0;
  });
  const sp = prog(lt, 1.05, 0.6);
  const tw = Math.sin(Math.PI * prog(lt, 3.2, 0.55)) * 0.16;
  const sc = (sp > 0 ? outBack(sp, 2.2) : 0) + tw;
  end.querySelector("#spark").setAttribute("transform", `translate(26 8.5) rotate(${((1 - outCubic(sp)) * -140).toFixed(2)}) scale(${Math.max(sc, 0.0001).toFixed(4)}) translate(-26 -8.5)`);
  end.querySelector("#mglow").setAttribute("opacity", (sp > 0 ? Math.max(0, Math.sin(Math.PI * prog(lt, 1.05, 1.3))) * 0.42 : 0).toFixed(3));
  const slide = inOutQuart(prog(lt, 1.5, 0.8));
  end.querySelector("#lock").style.transform = `translateX(${(endState.slide * (1 - slide)).toFixed(2)}px)`;
  end.querySelector("#word").style.visibility = lt > 1.9 ? "visible" : "hidden";
  end.querySelectorAll("#word .ch").forEach((s, i) => {
    const p = outExpo(prog(lt, 2.05 + i * 0.07, 0.75));
    s.style.transform = `translateY(${((1 - p) * 110).toFixed(2)}%)`;
    s.style.opacity = (0.15 + 0.85 * p).toFixed(3);
  });
  const tg = t - C.tagline;
  end.querySelectorAll("#tag .ch").forEach((s, i) => {
    const p = outExpo(prog(tg, i * 0.018, 0.8));
    s.style.transform = `translateY(${((1 - p) * 108).toFixed(2)}%)`;
    s.style.opacity = (0.15 + 0.85 * p).toFixed(3);
  });
  const ct = outExpo(prog(t, C.cta, 0.9));
  const cta = end.querySelector("#cta");
  cta.style.opacity = ct.toFixed(3);
  cta.style.transform = `translateY(${((1 - ct) * 14).toFixed(2)}px)`;
}

// ── camera helpers ───────────────────────────────────────────────────────
const tmpT = v3(0, 0, 0);
/** vertical fov, widened on narrow frames so `fitW` (0..1) of the landscape width stays in view */
function fovFor(base, fitW = 0) {
  const landA = 16 / 9;
  if (ASPECT >= landA - 0.01) return base;
  const h = Math.atan(Math.tan(THREE.MathUtils.degToRad(base) / 2) * landA);
  const keepW = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h) / ASPECT));
  return lerp(base, keepW, fitW);
}
function look(pos, target, fov, fitW = 0, roll = 0) {
  camera.position.copy(pos);
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.lookAt(target);
  camera.fov = fovFor(fov, fitW);
  camera.updateProjectionMatrix();
  tmpT.copy(target);
}
const orbitPos = (center, r, az, el) => v3(center.x + r * Math.sin(az) * Math.cos(el), center.y + r * Math.sin(el), center.z + r * Math.cos(az) * Math.cos(el));
function dof(on, focusDist, aperture = 0.0025, maxblur = 0.008) {
  bokeh.enabled = on;
  bokeh.uniforms.focus.value = focusDist;
  bokeh.uniforms.aperture.value = aperture;
  bokeh.uniforms.maxblur.value = maxblur;
}

// ── build ────────────────────────────────────────────────────────────────
let phone, display, atlases, haze, flare;
const S = {}; // cuts
async function init() {
  await Promise.all([document.fonts.load('600 80px "Geist"'), document.fonts.load('500 80px "Geist"'), document.fonts.load('700 80px "Bricolage"'), document.fonts.load('500 40px "Geist Mono"')]);
  atlases = await buildAtlases();
  buildLedger(atlases);
  phone = buildPhone();
  display = buildDisplay();
  haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  scene.add(haze);
  flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: STAR, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(flare);
  await Promise.all(["send", "vault", "m-hero", "m-pay", "m-checkout"].map(loadClip));
  S.hero = cut("m-hero", [["dom+0.15", "dom+4.0", 1.45]]);
  // the vault: phrase → created → withdrawn with a one-time key → the next key is live
  S.vault = cut("vault", [["phrase+0.4", "phrase+2.0", 1.25], ["created-0.15", "created+1.35", 1.25], ["withdrawn-0.2", "withdrawn+1.5", 1.3], ["keytwo+0.3", "keytwo+1.9", 1.3]]);
  S.vaultKey = cut("vault", [["keytwo+0.4", "keytwo+2.2", 0.6]]);
  S.send = cut("send", [["form+0.3", "found+0.6", 4.2], ["sent-0.2", "sent+1.6", 1.2]]);
  S.pay = cut("m-pay", [["ready-1.0", "paying+0.4", 1.8], ["paid-0.2", "paid+2.0", 1.25]]);
  S.checkout = cut("m-checkout", [["shown-0.9", "shown+0.2", 1], ["paid-0.2", "paid+2.2", 1.25]]);
  S.lens = cut("send", [["found+1.0", "found+2.4", 0.5]]);
  S.paidSend = cut("send", [["sent+0.4", "sent+2.6", 0.6]]);
  buildCopy();
  buildEnd();
}

function buildCopy() {
  const big = [118, 104, 96];
  const L = { x: 0.07, y: 0.5, align: "left" }, R = { x: 0.93, y: 0.5, align: "right" }, TOP = { x: 0.5, y: 0.17, align: "center" }, MID = { x: 0.5, y: 0.5, align: "center" };
  const featL = [L, { x: 0.5, y: 0.16, align: "center" }, TOP];
  const featR = [R, { x: 0.5, y: 0.16, align: "center" }, TOP];
  // 01–02
  copy({ at: C.copyEvery, out: C.map - 0.12, lines: [[["Every key on Solana"]], [["has an "], ["expiry date.", "lime"]]], plines: [[["Every key"]], [["on Solana has an"]], [["expiry date.", "lime"]]], size: big, pos: [{ x: 0.07, y: 0.74, align: "left" }, { x: 0.07, y: 0.76, align: "left" }, { x: 0.08, y: 0.76, align: "left" }], exit: "cut", stagger: 0.011 });
  copy({ at: C.who, out: C.much - 0.08, lines: [[["One key."]]], size: big, pos: MID, exit: "cut", stagger: 0.012 });
  copy({ at: C.much, out: C.often - 0.08, lines: [[["Every signature."]]], size: big, pos: MID, exit: "cut", stagger: 0.012 });
  copy({ at: C.often, out: C.forever - 0.08, lines: [[["Forever."]]], size: big, pos: MID, exit: "cut", stagger: 0.012 });
  copy({ at: C.forever, out: C.push + 0.25, lines: [[["Until quantum."]]], size: [150, 132, 124], pos: MID, stagger: 0.03 });
  // 04
  copy({ at: C.vault + 0.25, out: C.vault + 1.85, lines: [[["The quantum"]], [["vault.", "lime"]]], size: [124, 108, 100], pos: featL });
  copy({ at: C.send + 0.3, out: C.pay - 0.5, lines: [[["Send it."]], [["Quietly.", "lime"]]], size: big, pos: featR });
  copy({ at: C.pay + 0.3, out: C.checkout - 0.5, lines: [[["Get paid"]], [["with a "], ["link.", "lime"]]], size: big, pos: featL });
  copy({ at: C.checkout + 0.3, out: C.peak - 0.45, lines: [[["Take payments."]], [["Keep the "], ["receipts.", "lime"]]], plines: [[["Take payments."]], [["Keep the"]], [["receipts.", "lime"]]], size: big, pos: featR });
  // 05
  const pk = [132, 116, 104];
  copy({ at: C.peak + 0.5, out: C.peak + 1.5, lines: [[["Hash-based"]], [["keys.", "lime"]]], size: pk, pos: MID, exit: "cut" });
  copy({ at: C.peak + 2.0, out: C.peak + 3.0, lines: [[["One key."]], [["One signature.", "lime"]]], size: pk, pos: MID, exit: "cut" });
  copy({ at: C.peak + 3.5, out: C.tableau, lines: [[["Amounts,"]], [["encrypted.", "lime"]]], size: pk, pos: MID, exit: "cut" });
  copy({ at: C.audience, out: C.cut, lines: [[["Keys that outlast"]], [["the future.", "lime"]]], plines: [[["Keys that"]], [["outlast"]], [["the future.", "lime"]]], size: [100, 88, 92], pos: [{ x: 0.5, y: 0.2, align: "center" }, { x: 0.5, y: 0.18, align: "center" }, { x: 0.5, y: 0.17, align: "center" }], exit: "cut" });
}

// ── direction: one function per scene ───────────────────────────────────
function hideAll() {
  tunnel.visible = mapReadouts.visible = MAP.nodeMesh.visible = MAP.lines.visible = MAP.you.visible = MAP.youHalo.visible = false;
  phone.visible = display.visible = false;
  orb.visible = false;
  haze.visible = flare.visible = false;
  orb.userData.glow.material.opacity = 0.2;
  dust.visible = true;
  dust.material.opacity = 0.5;
  rimLime.intensity = 0;
  dof(false, 6);
  bloom.strength = 0.45;
  bloom.threshold = 0.88;
  grade.uniforms.uFlash.value = 0;
  grade.uniforms.uFade.value = 1;
}
const PHONE_REST = { pos: v3(0, 0, 0), rot: new THREE.Euler(0, 0, 0) };
function pose(dev, pos, rx, ry, rz = 0, s = 1) {
  dev.visible = true;
  dev.position.copy(pos);
  dev.rotation.set(rx, ry, rz);
  dev.scale.setScalar(s);
}
const side = (land, sq, port) => pick(land, sq, port);

/** Phone feature shot: phone on the left third (centred on narrow frames), slow turn, then a dolly in on the key moment. */
function phoneShot(t, t0, t1, clip, { ry, rx, end, sx, flip = false }) {
  const m = flip ? -1 : 1;
  const p = inOutSine(prog(t, t0, t1 - t0));
  const dolly = inOutCubic(prog(t, lerp(t0, t1, 0.58), (t1 - t0) * 0.4));
  const pos = v3(side(-0.85 * m, 0, 0), side(0, -0.25, -0.4), 0);
  pose(phone, pos, rx, lerp(ry[0], ry[1], outCubic(p)), 0);
  phone.userData.screen.show(clip.at(t - t0));
  const focus = pos.clone().add(v3(side(0.85 * m, 0, 0), side(0, 0.3, 0.5), 0));
  const far = focus.clone().add(v3(lerp(sx[0], sx[1], p), lerp(-0.12, 0.1, p), lerp(4.5, 3.9, p)));
  const pt = screenPoint(phone, end[0], end[1]);
  const near = pt.clone().add(screenNormal(phone).multiplyScalar(2.45)).add(v3(side(0.55 * m, 0, 0), side(0, 0.2, 0.35), 0));
  const cam = far.clone().lerp(near, dolly);
  look(cam, focus.clone().lerp(pt.clone().add(v3(side(0.55 * m, 0, 0), side(0, 0.2, 0.35), 0)), dolly), pick(34, 40, 44), 0);
  dof(true, cam.distanceTo(pt), 0.0022, 0.007);
  haze.position.set(pos.x + 1.2, 0.5, -3); haze.scale.setScalar(8); haze.material.opacity = 0.07;
}

async function direct(t) {
  hideAll();
  const sc = [];
  // ── 01 HOOK + 02 BUILD: the public ledger ──────────────────────────────
  if (t < C.map) {
    tunnel.visible = true;
    // spark in the void, then the dive
    const camZ0 = 360, camZFreeze = 96.5, camZEnd = 93.6;
    let z;
    if (t < C.rush) z = camZ0;
    else if (t < C.freeze) z = lerp(camZ0, camZFreeze + 1.2, outQuint(prog(t, C.rush, C.freeze - C.rush)));
    else z = lerp(camZFreeze + 1.2, camZEnd, inOutSine(prog(t, C.freeze, C.map - C.freeze)));
    const shake = t > C.rush && t < C.freeze ? (1 - prog(t, C.rush, 1.2)) * 0.05 : 0;
    const roll = lerp(0.12, -0.03, outCubic(prog(t, C.rush, 2.6)));
    look(v3(Math.sin(t * 61) * shake, Math.cos(t * 47) * shake, z), v3(0.15, -0.1, z - 10), lerp(62, 40, outCubic(prog(t, C.rush, 1.8))), 0.2, roll);
    // focus: far during the dive, racks onto the hero readout in the freeze
    const rack = inOutCubic(prog(t, C.freeze + 0.15, 0.9));
    tunnelMat.uniforms.uFocus.value = lerp(18, camera.position.z - 89.2, rack);
    tunnelMat.uniforms.uAperture.value = lerp(0.06, 0.55, prog(t, C.freeze - 0.2, 0.6));
    tunnelMat.uniforms.uOpacity.value = outCubic(prog(t, C.rush - 0.05, 0.5)) * (1 - prog(t, C.map - 0.12, 0.1));
    tunnelMat.uniforms.uWaveR.value = -10;
    // the spark: a single glint that the camera punches through
    flare.visible = t < C.rush + 0.35;
    const fp = outBack(prog(t, 0, 0.22), 2.4);
    flare.position.set(0, 0, camZ0 - 6 + (t > C.rush ? -1 : 0));
    flare.material.rotation = (1 - outCubic(prog(t, 0, 0.5))) * -2.4;
    flare.scale.setScalar(Math.max(0.001, fp * 0.55 + prog(t, C.rush, 0.3) * 4));
    flare.material.opacity = 1 - prog(t, C.rush + 0.05, 0.3);
    haze.visible = true;
    haze.position.set(0, 0, camZ0 - 9);
    haze.scale.setScalar(5);
    haze.material.opacity = 0.5 * (1 - prog(t, C.rush, 0.4)) * prog(t, 0, 0.15);
    dust.visible = false;
    bloom.strength = 0.6;
    grade.uniforms.uFlash.value = t > C.rush ? 0.3 * (1 - outCubic(prog(t, C.rush, 0.09))) : 0;
    return;
  }
  // ── 02 BUILD: the map of one wallet ─────────────────────────────────────
  if (t < C.drop + 1.6) {
    const lt = t - C.map;
    const implode = prog(t, C.implode, 0.55);
    layoutMap(implode, t);
    mapReadouts.visible = MAP.nodeMesh.visible = MAP.lines.visible = MAP.you.visible = MAP.youHalo.visible = implode < 1;
    // camera: starts close on "you", pulls back while orbiting, then pushes in for the drop
    const pull = outCubic(prog(t, C.map, C.forever - C.map + 0.6));
    const push = inCubic(prog(t, C.push, C.drop - C.push));
    let r = lerp(4.2, 21, pull);
    r = lerp(r, 7.5, push);
    const az = lerp(-0.9, 0.55, inOutSine(prog(t, C.map, 5)));
    const el = lerp(0.12, 0.38, pull) - push * 0.15;
    const post = prog(t, C.drop, 1.6);
    r = lerp(r, 5.6, outCubic(post));
    look(orbitPos(v3(0, 0, 0), r, az + post * 0.5, el), v3(0, 0, 0), pick(38, 44, 50), 0.35);
    const whip = t < C.map + 0.25 ? 1 - outCubic(prog(t, C.map, 0.25)) : 0; // arrive with a whip
    camera.rotateY(whip * 0.35);
    // lines draw on "who", amounts brighten on "much", pulses on "often"
    MAP.lineMat.uniforms.uReveal.value = lerp(0, 6, outCubic(prog(t, C.who - 0.1, 1.9)));
    MAP.lineMat.uniforms.uPulse.value = prog(t, C.often, 0.3) * (1 - prog(t, C.drop, 0.4));
    MAP.lineMat.uniforms.uTime.value = t;
    MAP.lineMat.uniforms.uLime.value = prog(t, C.drop, 0.4);
    const danger = outCubic(prog(t, C.forever, 0.35)) * (1 - prog(t, C.drop, 0.25));
    MAP.lineMat.uniforms.uDanger.value = danger;
    MAP.nodeMesh.material.color.copy(BONE).lerp(new THREE.Color("#ff6b5a"), danger * 0.85);
    MAP.you.material.color.copy(LIME).lerp(new THREE.Color("#ff6b5a"), danger);
    MAP.youHalo.material.color.setScalar(1).lerp(new THREE.Color("#ff5a4a"), danger);
    MAP.lineMat.uniforms.uFade.value = (1 - prog(t, C.drop + 0.5, 0.4)) * outCubic(prog(t, C.map, 0.3));
    mapMat.uniforms.uOpacity.value = outCubic(prog(t, C.map + 0.1, 0.8)) * (1 - prog(t, C.implode, 0.4));
    mapMat.uniforms.uBoost.value = 1.2 * Math.sin(Math.PI * prog(t, C.much, 1.0)) + 0.9 * Math.sin(Math.PI * prog(t, C.drop, 0.9));
    mapMat.uniforms.uFocus.value = r;
    mapMat.uniforms.uAperture.value = 0.07;
    mapMat.uniforms.uWaveC.value.set(0, 0, 0);
    mapMat.uniforms.uWaveR.value = t < C.drop ? -10 : lerp(0, 16, outCubic(prog(t, C.drop, 0.75)));
    MAP.nodeMesh.material.opacity = outCubic(prog(t, C.map, 0.5)) * (1 - implode);
    MAP.you.scale.setScalar(1 + Math.sin(t * 5) * 0.06 + prog(t, C.push, 0.6) * 0.3);
    MAP.youHalo.material.opacity = (0.45 + prog(t, C.push, 0.6) * 0.25) * (1 - prog(t, C.drop, 0.5));
    MAP.you.material.opacity = 1 - prog(t, C.orb, 0.2);
    dust.material.opacity = 0.35;
    // the orb is born where "you" was
    const born = prog(t, C.orb, 0.9);
    if (born > 0) { animateOrb(t, outBack(born, 1.4)); orb.position.set(0, 0, 0); }
    grade.uniforms.uFlash.value = Math.max(t > C.drop ? 0.32 * (1 - prog(t, C.drop, 0.25)) : 0, t > C.orb ? 0.45 * (1 - prog(t, C.orb, 0.3)) : 0);
    bloom.strength = 0.5 + (t > C.drop ? 0.15 * (1 - prog(t, C.drop, 1)) : 0);
    return;
  }
  // ── 03 REVEAL: the orb, then the phone rises through the ring ───────────
  if (t < C.vault) {
    animateOrb(t, 1);
    orb.position.set(0, 0, 0);
    const lt = t - (C.drop + 1.6);
    if (t < C.phoneRise) {
      // macro orbit across the ring
      const p = prog(t, C.drop + 1.6, C.phoneRise - C.drop - 1.6);
      const cam = orbitPos(v3(0, 0, 0), lerp(5.6, 3.6, inOutSine(p)), 0.3 + p * 0.9, lerp(0.05, -0.12, p));
      look(cam, v3(0.25, 0.1, 0), pick(34, 40, 46), 0.4);
      dof(true, cam.length() - 1.0, 0.0035, 0.01);
      rimLime.intensity = 6;
      rimLime.position.set(-3, 0.5, 2);
    } else {
      const p = prog(t, C.phoneRise, C.vault - C.phoneRise);
      const rise = outQuint(prog(t, C.phoneRise, 1.5));
      const py = pick(0, 0, -0.15);
      pose(phone, v3(0, lerp(-4.2, py, rise), 2.6), lerp(0.5, 0.06, rise), lerp(-0.9, -0.16, outCubic(p)), lerp(0.25, 0, rise));
      phone.userData.screen.show(S.hero.at(Math.max(0, t - C.phoneRise - 0.35)));
      const cam = v3(lerp(0.9, 0.35, p), lerp(-0.4, 0.1, p), lerp(8.4, 6.3, inOutSine(p)));
      look(cam, v3(0, lerp(-0.6, py, rise), 2.6), pick(30, 36, 40), 0.15);
      dof(true, cam.distanceTo(phone.position), 0.0045, 0.012);
      orb.scale.setScalar(1.15);
      orb.position.set(0, 0.3, -1.5);
      rimLime.intensity = 1.5;
      rimLime.position.set(-2.4, 0.6, 0.5);
      orb.userData.glow.material.opacity = 0.1;
    }
    return;
  }
  // ── 04 EXPERIENCE ───────────────────────────────────────────────────────
  if (t < C.peak) {
    orb.visible = false;
    haze.visible = true;
    dust.material.opacity = 0.32;
    rimLime.intensity = 0;
    bloom.threshold = 0.95;
    const swing = (s0, s1) => inOutSine(prog(t, s0, s1 - s0));
    /** A floating display: device on one side, copy on the other. `at` walks the camera target across the page. */
    const displayShot = (t0, t1, clip, sideSign, at) => {
      const p = swing(t0, t1);
      const dx = side(0.75 * sideSign, 0, 0), dy = side(0, -0.35, -0.75);
      pose(display, v3(dx, dy, 0), 0.02, sideSign * lerp(-0.42, -0.12, outCubic(p)), 0);
      display.userData.screen.show(clip.at(t - t0));
      const [u, v, dist, centre = 0] = at(t - t0, p);
      const target = screenPoint(display, side(u, 0.5, 0.5), v);
      const cam = target.clone().add(v3(sideSign * lerp(2.6, 0.9, p) * side(1, 0.6, 0.35), lerp(0.35, 0.1, p), dist * side(1, 1.05, 0.95)));
      look(cam, target.clone().add(v3(side(-0.95 * sideSign * (1 - centre), 0, 0), side(0, 0.15, 0.55) * (1 - centre), 0)), pick(34, 40, 44), pick(0.75, 0.9, 0.48));
      dof(true, cam.distanceTo(target), 0.0018, 0.006);
      haze.position.set(dx - 1.5 * sideSign, 0.4, -3); haze.scale.setScalar(9); haze.material.opacity = 0.07;
    };
    if (t < C.send) {
      // QUANTUM VAULT — phrase, created, a withdrawal signed by a one-time key, the next key live
      const K = [[0, 0.4, 0.6], [1.25, 0.41, 0.34], [2.5, 0.42, 0.27], [3.9, 0.42, 0.27], [5, 0.34, 0.16]];
      displayShot(C.vault, C.send, S.vault, 1, (lt, p) => {
        let i = K.findIndex((k) => lt < k[0]);
        if (i < 0) i = K.length - 1;
        const k0 = K[Math.max(0, i - 1)], k1 = K[i];
        const q = inOutCubic(clamp((lt - k0[0]) / Math.max(0.001, k1[0] - k0[0])));
        // title up for the first two seconds, then the camera pushes in on the action
        const push = inOutCubic(prog(lt, 1.9, 1.0));
        return [lerp(k0[1], k1[1], q), lerp(k0[2], k1[2], q), lerp(lerp(4.7, 4.1, clamp(lt / 1.9)), 2.35, push), push];
      });
    } else if (t < C.pay) {
      // SEND — mirrored: display left, copy right
      displayShot(C.send, C.pay, S.send, -1, (lt, p) => [lerp(0.42, 0.36, p), lerp(0.5, 0.52, p), lerp(4.8, 3.2, p)]);
    } else if (t < C.checkout) {
      // PAY LINK — the payer's phone; product framing, then a dolly onto "Paid. Quietly."
      phoneShot(t, C.pay, C.checkout, S.pay, { ry: [-0.5, -0.14], rx: 0.04, end: [0.5, 0.42], sx: [0.55, -0.15], flip: true });
    } else {
      // CHECKOUT — phone at the counter: QR, then the order flips to Paid
      phoneShot(t, C.checkout, C.peak, S.checkout, { ry: [-0.45, -0.12], rx: -0.06, end: [0.4, 0.5], sx: [0.5, -0.1] });
    }
    // whip between features
    for (const b of [C.send, C.pay, C.checkout]) {
      const w = t < b ? inCubic(prog(t, b - 0.22, 0.22)) : 1 - outCubic(prog(t, b, 0.28));
      if (w > 0) camera.rotateY((t < b ? -1 : 1) * w * 0.28);
    }
    return;
  }
  // ── 05 PEAK: macro beats, then the tableau ──────────────────────────────
  if (t < C.cut) {
    if (t < C.tableau) {
      // three phrases; each opens on a beat-cut pair of macro shots, then the words land over the same shot, dimmed and defocused
      const lt = t - C.peak, ph = Math.min(2, Math.floor(lt / 1.5)), pt = lt - ph * 1.5;
      const angle = pt < 0.25 ? 0 : 1;
      const PH = [
        [() => { pose(display, v3(0, 0, 0), 0, -0.25); display.userData.screen.show(S.vaultKey.at(pt * 0.6)); return { dev: display, u: 0.33, v: 0.13, off: v3(0.5, 0.1, 0.95), roll: 0.05 }; },
         () => { pose(display, v3(0, 0, 0), 0, 0.2); display.userData.screen.show(S.vaultKey.at(pt * 0.6)); return { dev: display, u: 0.79, v: 0.1, off: v3(-0.4, -0.12, 0.85), roll: -0.06 }; }],
        [() => { animateOrb(t, 1); orb.position.set(0, 0, 0); return { orb: 0 }; },
         () => { animateOrb(t, 1); orb.position.set(0, 0, 0); return { orb: 1 }; }],
        [() => { pose(display, v3(0, 0, 0), 0, -0.25); display.userData.screen.show(S.lens.at(pt * 0.6 + 0.3)); return { dev: display, u: 0.74, v: 0.57, off: v3(0.55, 0.12, 1.0), roll: 0.05 }; },
         () => { pose(display, v3(0, 0, 0), 0, 0.2); display.userData.screen.show(S.lens.at(pt * 0.6 + 0.3)); return { dev: display, u: 0.8, v: 0.66, off: v3(-0.4, -0.18, 0.8), roll: -0.06 }; }],
      ];
      const sh = PH[ph][angle]();
      const drift = outCubic(angle === 0 ? pt / 0.25 : clamp((pt - 0.25) / 1.25));
      const card = outCubic(prog(pt, 0.5, 0.18));
      if (sh.orb !== undefined) {
        const cam = orbitPos(v3(0, 0, 0), lerp(sh.orb ? 2.9 : 3.5, sh.orb ? 2.6 : 3.2, drift), (sh.orb ? 2.2 : 0.9) + drift * 0.25, sh.orb ? -0.15 : 0.1);
        look(cam, v3(0.6, 0.3, 0), 40, 0.5);
        dof(true, cam.length() - 1.2, lerp(0.006, 0.02, card), lerp(0.014, 0.03, card));
      } else {
        const target = screenPoint(sh.dev, sh.u, sh.v);
        const n = screenNormal(sh.dev);
        const cam = target.clone().add(sh.off.clone().multiplyScalar(lerp(1, 0.85, drift))).add(n.multiplyScalar(0.05));
        look(cam, target, 38, 0.4, sh.roll * (1 - drift * 0.5));
        dof(true, cam.distanceTo(target), lerp(0.0045, 0.03, card), lerp(0.012, 0.03, card));
      }
      rimLime.intensity = 0;
      bloom.threshold = 0.95;
      dust.visible = false;
      grade.uniforms.uFade.value = lerp(1, 0.2, card);
      grade.uniforms.uFlash.value = pt < 0.5 ? 0.1 * (1 - prog(pt % 0.25, 0, 0.1)) : 0;
      return;
    }
    // tableau: phone + display, the orb rising behind like an eclipse
    const p = prog(t, C.tableau, C.cut - C.tableau);
    animateOrb(t, 1.6);
    orb.position.set(0, lerp(-1.6, 0.6, outCubic(p)), -4.5);
    const L_ = side(1, 0.8, 0.6);
    pose(display, v3(-0.75 * L_, side(-0.15, -0.35, -0.5), -0.4), 0, 0.22, 0, side(1, 0.9, 0.8));
    pose(phone, v3(side(1.55, 1.2, 0.75), side(-0.45, -0.6, -0.95), 0.9), 0.02, -0.28, 0, side(1, 0.95, 0.95));
    display.userData.screen.show(S.vaultKey.at(Math.min(S.vaultKey.dur - 0.1, p * 2.5)));
    phone.userData.screen.show(S.hero.at(S.hero.dur - 0.1));
    const cam = v3(lerp(0.6, 0.1, p), lerp(0.15, 0.3, p), lerp(7.6, 6.2, inOutSine(p)));
    look(cam, v3(0.1, side(-0.05, -0.1, 0.2), 0), pick(34, 42, 52), 0.85);
    dof(true, cam.z - 0.3, 0.0012, 0.005);
    rimLime.intensity = 0;
    bloom.threshold = 0.93;
    haze.visible = true; haze.position.set(0, 0.5, -5); haze.scale.setScalar(14); haze.material.opacity = lerp(0.03, 0.09, p);
    bloom.strength = lerp(0.4, 0.6, p);
    grade.uniforms.uFlash.value = t > C.tableau ? 0.35 * (1 - prog(t, C.tableau, 0.22)) : 0;
    return;
  }
  // ── 06 BRAND ────────────────────────────────────────────────────────────
  dust.visible = t > C.logo;
  dust.material.opacity = 0.22 * prog(t, C.logo + 1, 2);
  look(v3(Math.sin(t * 0.05) * 0.4, 0, 14), v3(0, 0, 0), 40, 0);
  grade.uniforms.uFade.value = t < C.logo ? 0 : 1;
}

let frameNo = 0;
window.renderFrame = async (t) => {
  frameNo++;
  grade.uniforms.uFrame.value = frameNo % 997;
  await direct(t);
  // let any screen textures that just changed decode before drawing
  // never let one slow decode hang the render
  await Promise.race([Promise.all(PENDING.splice(0)), new Promise((r) => setTimeout(r, 8000))]);
  drawCopies(t);
  drawEnd(t);
  composer.render();
  await new Promise((r) => requestAnimationFrame(() => r()));
};
window.DURATION = DURATION;
await init();
window.filmReady = true;
