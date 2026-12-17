// The wardrobe: thirty more sock puppet looks, the fabrics they're made of, and the add-ons sewn onto them
// (hats, glasses, hair, teeth, collars, capes...). Every look is still the one knitted sock from Blender
// with the same mouth rig, so it opens, turns and plays together exactly like the first nine.
//
// Add-ons are built once per look from simple shapes, in the sock's own model space, snapped onto its
// surface, then copied onto every puppet wearing that look and fixed to the bone they sit on (the upper
// jaw, the lower jaw, or the arm), so they ride along when the mouth opens.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = (hex) => new THREE.Color(hex);

// knit pattern numbers (0-7 are in puppets.js; 7 is the rag doll)
const P = { BANDS: 0, STRIPES: 1, HEATHER: 2, ARGYLE: 3, RAINBOW: 4, DOTS: 5, TOE: 6,
  PLAID: 8, CABLE: 9, TIEDYE: 10, HERRING: 11, PATCH: 12, SEQUIN: 13, LACE: 14, CORD: 15, DENIM: 16, BURLAP: 17, BAND: 18, GLOW: 19 };

// ------------------------------------------------------------------ the extra knit patterns (GLSL)
// st: whole stitches (col runs around the sock, 80 to a round, top of the head near 21; row runs from the
// cuff to the toe, the head from about 110). kF: the same, not rounded.
export const MORE_PATTERNS_GLSL = /* glsl */`
float kNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(kHash(i), kHash(i + vec2(1.0, 0.0)), f.x), mix(kHash(i + vec2(0.0, 1.0)), kHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 kVivid(float h) {
  vec3 c = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return pow(0.06 + 0.88 * c, vec3(2.2));
}
vec3 morePattern(vec2 st) {
  float id = uPat.x, col = st.x, row = st.y;
  vec2 f = kF;
  if (id < 8.5) {                                   // plaid / buffalo check: a-stitch checks, c thin overcheck
    float a = uPat.y;
    float h = mod(floor(f.x / a), 2.0), v = mod(floor(f.y / a), 2.0);
    vec3 c = (h + v > 1.5) ? uC1 : (h + v > 0.5 ? uC2 : uC0);
    if (uPat.z > 0.0 && (abs(mod(f.x, a * 2.0) - a * 0.5) < uPat.z || abs(mod(f.y, a * 2.0) - a * 0.5) < uPat.z)) c = uC3;
    return c * (0.94 + 0.12 * kHash(st));
  }
  if (id < 9.5) {                                   // cables: a-stitch ropes twisting every b rows, purl channels between
    float w = uPat.y + 2.0, m = mod(f.x, w);
    if (m >= uPat.y) return uC1 * (0.75 + 0.15 * kHash(st));
    float x = m / uPat.y, t = fract(f.y / uPat.z);
    float s1 = 0.5 + 0.3 * sin(6.2832 * t), s2 = 0.5 - 0.3 * sin(6.2832 * t);
    float top = cos(6.2832 * t) > 0.0 ? s1 : s2, under = cos(6.2832 * t) > 0.0 ? s2 : s1;
    float lit = 1.0 - smoothstep(0.0, 0.26, abs(x - top));
    float low = 1.0 - smoothstep(0.0, 0.22, abs(x - under));
    return uC0 * (0.62 + 0.55 * max(lit, 0.55 * low));
  }
  if (id < 10.5) {                                   // tie-dye: a spiral from the top of the head, white crinkle lines
    vec2 d = vec2(mod(f.x - 21.0 + 40.0, 80.0) - 40.0, (f.y - 150.0) * 0.9);
    float r = length(d), ang = atan(d.y, d.x) / 6.2832;
    float wob = 0.10 * kNoise(f * 0.18);
    vec3 c = kVivid(fract(ang + r * 0.028 + wob + uPat.y));
    float line = abs(fract(r * 0.05 + ang * 2.0 + 0.3 * kNoise(f * 0.25)) - 0.5);
    return mix(c, uC0, (1.0 - smoothstep(0.03, 0.12, line)) * 0.75);
  }
  if (id < 11.5) {                                  // herringbone: a-stitch columns of b-row zigzags, flecked
    float band = floor(f.x / uPat.y), dir = mod(band, 2.0) < 1.0 ? 1.0 : -1.0;
    float t = fract((f.y + dir * mod(f.x, uPat.y)) / uPat.z);
    vec3 c = t < 0.5 ? uC0 : uC1;
    if (kHash(st + 3.0) < 0.07) c = uC2;
    return c;
  }
  if (id < 12.5) {                                  // patchwork: a-stitch squares in four fabrics, stitched seams
    vec2 g = f / uPat.y, cell = floor(g), q = fract(g);
    float h = kHash(cell + 7.0), h2 = kHash(cell + 19.0), m = kHash(cell + 3.0);
    vec3 c = h < 0.25 ? uC0 : (h < 0.5 ? uC1 : (h < 0.75 ? uC2 : uC3));
    c *= 0.78 + 0.4 * h2;
    if (m < 0.33) { if (mod(floor((q.x + q.y) * 7.0), 2.0) < 1.0) c *= 0.72; }
    else if (m < 0.66) { if (length(fract(q * 4.0) - 0.5) < 0.17) c = mix(c, vec3(0.8, 0.76, 0.66), 0.75); }
    float e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
    if (e < 0.035) c *= 0.4;
    else if (e < 0.075 && fract((q.x + q.y) * 9.0) < 0.5) c = vec3(0.78, 0.74, 0.62);
    return c;
  }
  if (id < 13.5) {                                  // sequins: overlapping a x b scales, each tilted its own way
    vec2 g = vec2(f.x / uPat.y, f.y / uPat.z);
    float off = mod(floor(g.y), 2.0) * 0.5;
    vec2 cell = floor(vec2(g.x + off, g.y)), q = fract(vec2(g.x + off, g.y)) - 0.5;
    float h = kHash(cell);
    vec3 c = mix(uC0, uC1, h);
    if (length(q * vec2(1.0, 0.85)) > 0.5) c = uC2 * 0.4;
    c *= 0.8 + 0.4 * (0.5 - q.y);
    kRough = 0.16 + 0.22 * kHash(cell + 5.0); kMetal = 0.85;
    kNrm = vec3(kHash(cell + 1.0) - 0.5, kHash(cell + 2.0) - 0.5, 0.0) * uSurf.z;
    if (h > 0.94) kAcc = 1.0;
    return c;
  }
  if (id < 14.5) {                                  // lace: eyelets on an a-stitch lattice, scalloped bands every b rows
    vec2 g = f / uPat.y;
    vec2 q = fract(vec2(g.x + mod(floor(g.y), 2.0) * 0.5, g.y)) - 0.5;
    vec3 c = uC0;
    float d = length(q);
    if (d < 0.17) c = uC1; else if (d < 0.25) c = uC0 * 1.15;
    float lv = abs(fract((f.x + f.y) / uPat.y) - 0.5), lw = abs(fract((f.x - f.y) / uPat.y) - 0.5);
    if (min(lv, lw) < 0.04 && d > 0.25) c = mix(c, uC2, 0.6);
    float s = mod(f.y, uPat.z), sc = abs(fract(f.x / 3.0) - 0.5);
    if (s < 1.0 + sc * 1.8) c = uC2;
    return c;
  }
  if (id < 15.5) {                                  // corduroy: wales running along the sock
    float w = 0.5 + 0.5 * cos(f.x / uPat.y * 6.2832);
    return mix(uC1, uC0, smoothstep(0.1, 0.9, w)) * (0.95 + 0.1 * kHash(vec2(st.x, floor(f.y * 0.5))));
  }
  if (id < 16.5) {                                  // denim: twill diagonals, slubs and faded patches
    vec2 u = floor(f * 2.0);
    vec3 c = mod(u.x + u.y, 4.0) < 3.0 ? uC0 : uC1;
    c *= 0.85 + 0.3 * kNoise(vec2(f.x * 0.3, f.y * 3.0));
    return mix(c, uC2, smoothstep(0.55, 0.9, kNoise(f * 0.07)) * 0.55);
  }
  if (id < 17.5) {                                  // burlap: coarse over-under weave with open gaps
    vec2 u = f * uPat.y, q = fract(u);
    float over = mod(floor(u.x) + floor(u.y), 2.0);
    vec3 c = uC0 * (0.75 + 0.45 * kNoise(over > 0.5 ? vec2(u.x * 4.0, floor(u.y)) : vec2(floor(u.x), u.y * 4.0)));
    float sh = over > 0.5 ? abs(q.y - 0.5) : abs(q.x - 0.5);
    c *= 1.05 - 0.5 * sh;
    if (q.x > 0.78 && q.y > 0.78) c = uC1;
    if (kHash(floor(u)) > 0.93) c = uC2;
    return c;
  }
  if (id < 18.5) {                                  // band: a few stripes between rows a and b, c rows apart
    vec3 c = kHash(st) < 0.08 ? uC2 : uC0;
    if (f.y >= uPat.y && f.y < uPat.z && mod(f.y - uPat.y, uPat.w) < uPat.w * 0.5) c = uC1;
    return c;
  }
  // glow: heathered dark yarn with glowing stripes every a rows, b rows wide
  vec3 c = kHash(st) < uPat.w ? uC1 : uC0;
  if (mod(row, uPat.y) < uPat.z) { c = uC2; kAcc = 1.0; }
  return c;
}
`;

// ------------------------------------------------------------------ fabrics
// knit: how much of the knitted stitch relief shows. normal: 'knit', 'felt' or 'none' bump.
// fuzz: shells of loose fibers over the cloth (layers, spacing, how sparse from first to last, texture scale,
// droop toward the cuff, tip lightening).
const FAB_DEFAULT = { knit: 1, normal: 'knit', normalScale: 0.85, rough: 0.9, metal: 0, sheen: 0.8, sheenRough: 0.55, spec: 0.25,
  clearcoat: 0, clearcoatRough: 0.1, opacity: 1, glow: 0, sparkle: 0, selfGlow: 0,
  fuzz: { layers: 4, step: 0.00032, cut: [0.25, 0.85], scale: [1, 1.4], droop: 0, tip: 0, tex: 'fuzz' } };   // as the first nine
const FABRICS = {
  felt: { knit: 0, normal: 'felt', normalScale: 0.5, rough: 1, sheen: 0.6, sheenRough: 0.5, spec: 0.12,
    fuzz: { layers: 2, step: 0.00025, cut: [0.55, 0.8] } },
  velvet: { knit: 0.1, normal: 'felt', normalScale: 0.12, rough: 0.85, sheen: 0.55, sheenRough: 0.35, spec: 0.05,
    fuzz: { layers: 2, step: 0.0002, cut: [0.3, 0.6], scale: [2, 2] } },
  velour: { knit: 0.12, normal: 'felt', normalScale: 0.15, rough: 0.45, metal: 0.55, sheen: 1, sheenRough: 0.3, spec: 0.5, sheenColor: new THREE.Color(0.9, 0.92, 0.95),
    fuzz: { layers: 2, step: 0.0002, cut: [0.35, 0.65], scale: [2, 2] } },
  silk: { knit: 0.04, normal: 'none', rough: 0.32, sheen: 1, sheenRough: 0.2, spec: 0.6, opacity: 0.86, selfGlow: 0.06, sheenColor: new THREE.Color(0.85, 0.9, 1),
    fuzz: { layers: 0 } },
  spandex: { knit: 0, normal: 'none', rough: 0.32, sheen: 0.25, spec: 0.7, clearcoat: 0.9, clearcoatRough: 0.22, fuzz: { layers: 0 } },
  sequin: { knit: 0.1, normal: 'none', rough: 0.3, metal: 0.6, spec: 0.8, sheen: 0.2, sparkle: 0.9, glow: 0.6, fuzz: { layers: 0 } },
  fur: { knit: 0.25, fuzz: { layers: 12, step: 0.0011, cut: [0.18, 0.9], scale: [0.55, 0.55], droop: 0.006, tip: 0.25, tex: 'fur' } },
  shag: { knit: 0.3, fuzz: { layers: 9, step: 0.0008, cut: [0.2, 0.88], scale: [0.6, 0.6], droop: 0.003, tip: 0.2, tex: 'fur' } },
  boucle: { knit: 0.35, fuzz: { layers: 6, step: 0.00065, cut: [0.3, 0.8], scale: [0.7, 0.9], tip: 0.1, tex: 'boucle' } },
  mohair: { knit: 0.6, fuzz: { layers: 8, step: 0.0009, cut: [0.6, 0.93], scale: [0.7, 0.5], droop: 0.0015, tip: 0.3 } },
  fleece: { knit: 0.15, normal: 'felt', normalScale: 0.4, sheen: 1, sheenRough: 0.45, fuzz: { layers: 4, step: 0.00045, cut: [0.15, 0.6], scale: [1.4, 1.4], tex: 'fur' } },
  chenille: { knit: 0.2, normal: 'felt', normalScale: 0.3, sheen: 1, sheenRough: 0.3, fuzz: { layers: 4, step: 0.0005, cut: [0.12, 0.5], scale: [1.6, 1.6], tex: 'fur' } },
  terry: { knit: 0.45, fuzz: { layers: 3, step: 0.00055, cut: [0.25, 0.65], scale: [1.3, 1.3], tex: 'boucle' } },
  muslin: { knit: 0, normal: 'felt', normalScale: 0.22, rough: 0.95, sheen: 0.5, sheenRough: 0.6, fuzz: { layers: 1, step: 0.0002, cut: [0.75, 0.75] } },
  denim: { knit: 0, normal: 'felt', normalScale: 0.3, rough: 0.9, sheen: 0.4, fuzz: { layers: 1, step: 0.0002, cut: [0.8, 0.8] } },
  burlap: { knit: 0, normal: 'knit', normalScale: 0.35, rough: 0.95, sheen: 0.4, fuzz: { layers: 3, step: 0.0006, cut: [0.65, 0.9], scale: [0.8, 0.8] } },
  corduroy: { knit: 0, normal: 'none', rough: 0.85, sheen: 1, sheenRough: 0.4, fuzz: { layers: 2, step: 0.00025, cut: [0.35, 0.6], scale: [2, 2] } },
  lace: { knit: 0.35 },
  glowknit: { glow: 1.6 },
};
const fabCache = new WeakMap();
export function fabricOf(v) {
  if (fabCache.has(v)) return fabCache.get(v);
  const spec = typeof v.fabric === 'string' ? FABRICS[v.fabric] : (v.fabric || {});
  const f = Object.assign({}, FAB_DEFAULT, spec, { fuzz: Object.assign({}, FAB_DEFAULT.fuzz, spec.fuzz || {}) });
  // the wardrobe's looks get a sheen in their own color, so dark cloth stays dark under the stage lights
  // (the first nine keep the stage's cool sheen exactly as before)
  if ((v.dress || v.part) && !spec.sheenColor && !v.sheen) f.sheenColor = v.colors[0].clone().lerp(new THREE.Color(1, 1, 1), 0.1).multiplyScalar(0.75);
  fabCache.set(v, f);
  return f;
}

// fiber masks for long fur and looped boucle, made in code (R = strength)
export function makeFabricTextures() {
  const N = 256;
  const rnd = mulberry(7);
  const mk = (data) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  };
  const fur = new Uint8Array(N * N);
  for (let i = 0; i < 9000; i++) {            // strands: a dot per hair, strongest in the middle
    const x = Math.floor(rnd() * N), y = Math.floor(rnd() * N), v = 120 + rnd() * 135;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = ((y + dy + N) % N) * N + ((x + dx + N) % N), w = dx || dy ? 0.55 : 1;
      fur[k] = Math.max(fur[k], v * w);
    }
  }
  const boucle = new Uint8Array(N * N);
  for (let i = 0; i < 900; i++) {             // little loops of yarn
    const cx = rnd() * N, cy = rnd() * N, r = 2.5 + rnd() * 4, v = 140 + rnd() * 115;
    for (let a = 0; a < 40; a++) {
      const t = a / 40 * Math.PI * 2, x = Math.floor(cx + Math.cos(t) * r), y = Math.floor(cy + Math.sin(t) * r * 0.8);
      const k = ((y + N) % N) * N + ((x + N) % N);
      boucle[k] = Math.max(boucle[k], v);
    }
  }
  return { fur: mk(fur), boucle: mk(boucle) };
}

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ geometry helpers (model space)
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// a tube along points, tapering from r0 to r1; uv: x around, y along (both 0..1)
function taper(points, r0, r1, o = {}) {
  const closed = !!o.closed;
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const seg = o.seg || Math.max(6, points.length * 5), rad = o.radial || 8;
  const frames = curve.computeFrenetFrames(seg, closed);
  const pos = [], nor = [], uv = [], idx = [];
  const rows = closed ? seg : seg + 1;
  for (let i = 0; i < rows; i++) {
    const t = i / seg, p = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i];
    const r = o.rFn ? o.rFn(t) : r0 + (r1 - r0) * t;
    for (let j = 0; j <= rad; j++) {
      const a = j / rad * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      const n = V(N.x * cs + B.x * sn, N.y * cs + B.y * sn, N.z * cs + B.z * sn);
      const fl = o.flat || 1;          // flatten across the binormal (ribbons)
      pos.push(p.x + r * (N.x * cs + B.x * sn * fl), p.y + r * (N.y * cs + B.y * sn * fl), p.z + r * (N.z * cs + B.z * sn * fl));
      nor.push(n.x, n.y, n.z); uv.push(j / rad, t);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * (rad + 1) + j, b = ((i + 1) % rows) * (rad + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (!closed) {                         // cap both ends
    for (const [i, s] of [[0, -1], [seg, 1]]) {
      const p = curve.getPointAt(i / seg), T = curve.getTangentAt(i / seg).multiplyScalar(s);
      const c = pos.length / 3; pos.push(p.x, p.y, p.z); nor.push(T.x, T.y, T.z); uv.push(0.5, i / seg);
      for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j; idx.push(...(s < 0 ? [c, a + 1, a] : [c, a, a + 1])); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
// make a part's uv read as knitting: `around` stitches around, `along` rows along
function knitUV(g, around, along, swap = false) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    let u = uv.getX(i), v = uv.getY(i);
    if (swap) [u, v] = [v, u];
    uv.setXY(i, u * around / 8, 1 - v * along / 8);
  }
  return g;
}
// ring path around the arm (the sock's sleeve), center x -0.0605, radius about 0.0365
function neckRing(y, r = 0.0385, sag = 0, n = 24) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, c = Math.cos(a);
    pts.push(V(-0.0605 + Math.cos(a) * r, y - sag * Math.max(0, c) ** 2, 0.0015 + Math.sin(a) * r));
  }
  return pts;
}
function sphere(r, p, det = 2) { const g = new THREE.IcosahedronGeometry(r, det); g.translate(p.x, p.y, p.z); return g; }
// a frame on a surface: +Y along n, +X along `along` (default toward the front of the head)
function frame(p, n, lift = 0, along = V(1, 0, 0), scale = 1) {
  const y = n.clone().normalize();
  let x = along.clone().addScaledVector(y, -along.dot(y));
  if (x.lengthSq() < 1e-6) x = V(0, 0, 1).addScaledVector(y, -y.z);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  if (scale !== 1) m.scale(V(scale, scale, scale));
  m.setPosition(p.clone().addScaledVector(y, lift));
  return m;
}
const geoOf = (g, m) => (m ? g.applyMatrix4(m) : g);
function flatShape(pts, depth = 0.0012, bevel = 0.0004) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  return g;
}
function lathe(profile, segs = 40) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  if (pts[0].y > pts[pts.length - 1].y) pts.reverse();          // bottom to top, so the faces look outward
  return new THREE.LatheGeometry(pts, segs);
}

// canvas textures for printed cloth (bandanas, hat patches, lace)
function canvasTex(w, h, draw, repeat = [1, 1], srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const dotsTex = (bg, dot, rep) => canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = dot;
  for (const [x, y] of [[16, 16], [48, 48]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
}, rep);
const checkTex = (a, b, rep) => canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b;
  g.globalAlpha = 0.55; g.fillRect(0, 0, 32, 64); g.fillRect(0, 0, 64, 32); g.globalAlpha = 1; g.fillRect(0, 0, 32, 32);
  g.fillStyle = 'rgba(255,240,200,0.6)'; g.fillRect(14, 0, 3, 64); g.fillRect(0, 46, 64, 3);
}, rep);

// ------------------------------------------------------------------ the tailor
export function makeDresser(kit) {
  const { knitMesh, felt, plastic, yarn, knitMaterial, fuzzMaterial, googlyEye, feltEye, ear, pomPom, shared, EYE, CROWN, NOSE } = kit;
  const geo = knitMesh.geometry;
  const PA = geo.attributes.position, NA = geo.attributes.normal, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight;
  const boneNames = knitMesh.skeleton.bones.map((b) => b.name);
  const nV = PA.count;
  const domBone = new Array(nV);
  for (let i = 0; i < nV; i++) {
    let best = 0, bj = 0;
    for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > best) { best = w; bj = SI.getComponent(i, k); } }
    domBone[i] = boneNames[bj];
  }
  // the knit surface point nearest to p, with its normal and the bone that carries it
  function snap(p) {
    if (Array.isArray(p)) p = V(...p);
    let bi = 0, bd = Infinity;
    for (let i = 0; i < nV; i++) {
      const dx = PA.getX(i) - p.x, dy = PA.getY(i) - p.y, dz = PA.getZ(i) - p.z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    return { p: V(PA.getX(bi), PA.getY(bi), PA.getZ(bi)), n: V(NA.getX(bi), NA.getY(bi), NA.getZ(bi)).normalize(), bone: domBone[bi] };
  }

  // shared materials for add-ons
  const mats = new Map();
  const memo = (key, mk) => (mats.has(key) ? mats.get(key) : (mats.set(key, mk()), mats.get(key)));
  const M = {
    felt: (hex) => memo('f' + hex, () => felt(C(hex), C(hex).lerp(new THREE.Color(1, 1, 1), 0.06).multiplyScalar(0.75))),
    yarn: (hex) => memo('y' + hex, () => new THREE.MeshPhysicalMaterial({ color: C(hex), roughness: 0.9, sheen: 0.7, sheenRoughness: 0.5,
      sheenColor: C(hex).lerp(new THREE.Color(1, 1, 1), 0.08).multiplyScalar(0.8), specularIntensity: 0.15 })),
    plastic: (hex, r = 0.3, cc = 0.6) => memo('p' + hex + r + cc, () => plastic(C(hex), r, cc)),
    metal: (hex, r = 0.28) => memo('m' + hex + r, () => new THREE.MeshPhysicalMaterial({ color: C(hex), metalness: 1, roughness: r, clearcoat: 0.3 })),
    glass: (hex = '#ffffff', op = 0.22) => memo('g' + hex + op, () => new THREE.MeshPhysicalMaterial({ color: C(hex), roughness: 0.05, transparent: true, opacity: op, clearcoat: 1, depthWrite: false })),
    glow: (hex, k = 2.2) => memo('e' + hex + k, () => new THREE.MeshStandardMaterial({ color: C(hex), emissive: C(hex), emissiveIntensity: k, roughness: 0.6 })),
    cloth: (hex, o = {}) => memo('c' + hex + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color: C(hex), roughness: o.rough ?? 0.8, sheen: o.sheen ?? 0.6, sheenRoughness: 0.45,
      sheenColor: C(hex).lerp(new THREE.Color(1, 1, 1), 0.08).multiplyScalar(0.8), side: o.side || THREE.FrontSide, transparent: !!o.opacity, opacity: o.opacity ?? 1,
      specularIntensity: o.spec ?? 0.15, iridescence: o.irid || 0, map: o.map || null, alphaTest: o.alphaTest || 0, depthWrite: o.opacity ? false : true })),
    knit: (spec) => knitMaterial(spec),
  };
  const knitPart = (colors, pat = [P.HEATHER, 0.12, 0.06, 0], fabric = { normalScale: 0.45, sheen: 0.6 }) => ({ id: 'part', part: true, colors: colors.map(C), pat, fabric });

  // ---------------- per look: a template of parts, built once
  const templates = new Map();
  function build(v) {
    const items = [];
    const rnd = mulberry([...v.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) | 0);
    const groups = new Map();          // merged static geometry by bone + material
    const add = (g, mat, bone, m) => {
      geoOf(g, m);
      const key = bone + '|' + mat.uuid;
      if (!groups.has(key)) groups.set(key, { bone, mat, geos: [] });
      groups.get(key).geos.push(g.index ? g.toNonIndexed() : g);
    };
    const b = {
      rnd, V, P, M, snap, frame, taper, knitUV, neckRing, sphere, flatShape, lathe, knitPart,
      EYE, CROWN, NOSE,
      add,
      // a whole object (keeps its own transforms); `at` is a snap result or a point to snap
      put(obj, at, o = {}) {
        const s = at.isVector3 || Array.isArray(at) ? snap(Array.isArray(at) ? V(...at) : at) : at;
        const n = o.n ? (Array.isArray(o.n) ? V(...o.n) : o.n) : s.n;
        items.push({ kind: 'obj', obj, bone: o.bone || s.bone, frame: frame(s.p, n, o.lift || 0, o.along || V(1, 0, 0), o.scale || 1) });
      },
      // made fresh for every puppet (googly eyes keep their own state)
      make(fn, at, o = {}) {
        const s = at.isVector3 || Array.isArray(at) ? snap(Array.isArray(at) ? V(...at) : at) : at;
        const n = o.n ? (Array.isArray(o.n) ? V(...o.n) : o.n) : s.n;
        items.push({ kind: 'make', make: fn, googly: !!o.googly, bone: o.bone || s.bone, frame: frame(s.p, n, o.lift || 0, o.along || V(1, 0, 0), o.scale || 1) });
      },
      // a cloth layer that follows the sock's own surface (masks, caps, collars), skinned like the sock.
      // fn(p, n) > 0 inside; the edge is cut where it crosses 0, so it can be smooth
      shell(fn, mat, o = {}) {
        const off = o.offset ?? 0.0012;
        const vals = new Float32Array(nV), p = V(0, 0, 0), n = V(0, 0, 0);
        for (let i = 0; i < nV; i++) { p.set(PA.getX(i), PA.getY(i), PA.getZ(i)); n.set(NA.getX(i), NA.getY(i), NA.getZ(i)); vals[i] = fn(p, n); }
        const idx = geo.index.array, keep = [], map = new Map();
        for (let t = 0; t < idx.length; t += 3) {
          const a = idx[t], c = idx[t + 1], d = idx[t + 2];
          if (Math.max(vals[a], vals[c], vals[d]) <= 0) continue;
          for (const k of [a, c, d]) { if (!map.has(k)) map.set(k, map.size); keep.push(map.get(k)); }
        }
        const cnt = map.size, pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2),
          si = new Uint16Array(cnt * 4), sw = new Float32Array(cnt * 4), inn = new Float32Array(cnt);
        const UV = geo.attributes.uv;
        for (const [k, j] of map) {
          const nx = NA.getX(k), ny = NA.getY(k), nz = NA.getZ(k);
          pos.set([PA.getX(k) + nx * off, PA.getY(k) + ny * off, PA.getZ(k) + nz * off], j * 3);
          nor.set([nx, ny, nz], j * 3); uv.set([UV.getX(k), UV.getY(k)], j * 2);
          for (let q = 0; q < 4; q++) { si[j * 4 + q] = SI.getComponent(k, q); sw[j * 4 + q] = SW.getComponent(k, q); }
          inn[j] = vals[k];
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
        g.setAttribute('aIn', new THREE.BufferAttribute(inn, 1));
        g.setIndex(keep);
        items.push({ kind: 'shell', geometry: g, material: clipped(mat) });
      },
      // strands of yarn, hair or straw from surface points: [{at, dir, len}], merged per bone
      strands(list, mat, o = {}) {
        for (const s of list) {
          const root = s.at.p ? s.at : snap(s.at);
          const d = (s.dir || root.n).clone().normalize();
          const pts = [];
          const grav = o.gravity ?? 0.5, curl = o.curl ?? 0;
          const side = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
          for (let k = 0; k <= 4; k++) {
            const t = k / 4;
            const q = root.p.clone().addScaledVector(root.n, -0.0008).addScaledVector(d, s.len * t);
            q.y -= grav * s.len * t * t;
            if (curl) q.addScaledVector(side, Math.sin(t * Math.PI * (1.5 + rnd())) * curl * s.len * t);
            pts.push(q);
          }
          add(taper(pts, s.r0 ?? o.r0 ?? 0.0016, s.r1 ?? o.r1 ?? 0.0005, { radial: o.radial || 5, seg: 8 }), s.mat || mat, o.bone || root.bone);
        }
      },
      // eyes
      feltEyes(o = {}) {
        EYE.forEach((e, i) => {
          if (o.only !== undefined && o.only !== i) return;
          const side = i === 0 ? -1 : 1;
          const g = feltEye(C(o.iris || '#3a2a1c'), side);
          if (o.pupil === 'slit') { g.children[2].scale.set(1.3, 1, 0.32); }
          if (o.glowIris) { g.children[1].material = M.glow(o.glowIris, 1.6); g.children[2].visible = false; }
          if (o.white) g.children[0].material = M.felt(o.white);
          if (o.lashes) {
            const lg = [];
            for (let k = 0; k < 7; k++) {
              const a = (k / 6 - 0.5) * 2.0, r = 0.0108;
              const p0 = V(-Math.cos(a) * r, 0.0012, Math.sin(a) * r);
              const dir = V(-Math.cos(a) * 0.9, 0.7, Math.sin(a) * 0.9).normalize();
              lg.push(taper([p0, p0.clone().addScaledVector(dir, 0.004), p0.clone().addScaledVector(dir, 0.007).add(V(0.001, 0.0015, 0))], 0.0006, 0.0002, { radial: 4, seg: 5 }));
            }
            g.add(new THREE.Mesh(mergeGeometries(lg), M.felt(o.lashes)));
          }
          b.put(g, { p: e.p, n: e.n, bone: 'jaw_upper' }, { lift: (o.lift ?? -0.0003), scale: o.scale || 1 });
        });
      },
      googly(at, o = {}) { b.make(() => googlyEye(), at, { lift: o.lift ?? -0.0006, scale: o.scale || 1, googly: true, bone: o.bone, n: o.n }); },
      googlyEyes(o = {}) { EYE.forEach((e) => b.googly({ p: e.p, n: e.n, bone: 'jaw_upper' }, o)); },
      // round or half-moon glasses sitting over the eyes, temples running back to the ears
      glasses(o = {}) {
        const r = o.r || 0.0132, w = o.wire || 0.0009, lift = o.lift ?? 0.006, mat = o.mat || M.metal(o.color || '#c9b27a');
        const centers = [];
        EYE.forEach((e) => {
          const m = frame(e.p, e.n, lift, V(1, 0, 0));
          const ring = new THREE.TorusGeometry(r, w, 8, 40, o.half ? Math.PI : Math.PI * 2);
          ring.rotateX(Math.PI / 2);
          if (o.half) ring.rotateY(Math.PI / 2);
          add(ring, mat, 'jaw_upper', m);
          const lens = new THREE.CircleGeometry(r, 32, o.half ? -Math.PI / 2 : 0, o.half ? Math.PI : Math.PI * 2); lens.rotateX(-Math.PI / 2);
          add(lens, o.lens || M.glass(), 'jaw_upper', m);
          centers.push(new THREE.Vector3().setFromMatrixPosition(m));
        });
        const [a, c] = centers;
        const inA = a.clone().lerp(c, r / a.distanceTo(c)), inC = c.clone().lerp(a, r / a.distanceTo(c));
        const mid = inA.clone().lerp(inC, 0.5).add(V(0.002, 0.003, 0));
        add(taper([inA, mid, inC], w, w, { radial: 5, seg: 10 }), mat, 'jaw_upper');
        for (const [cc, s] of [[a, -1], [c, 1]]) {
          const out = cc.clone().add(V(-0.002, 0, s * r));
          const end = V(0.045, 0.098, s * 0.052);
          add(taper([out, out.clone().lerp(end, 0.5).add(V(0, 0.004, s * 0.006)), end], w, w, { radial: 5, seg: 10 }), mat, 'jaw_upper');
        }
      },
    };
    v.dress(b);
    for (const { bone, mat, geos } of groups.values()) {
      const merged = mergeGeometries(geos);
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      items.push({ kind: 'obj', obj: mesh, bone, frame: new THREE.Matrix4() });
    }
    return items;
  }
  const clipCache = new Map();
  function clipped(mat) {
    if (clipCache.has(mat)) return clipCache.get(mat);
    const m = mat.clone();
    const prev = mat.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(m, s, r);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aIn;\nvarying float vIn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIn = aIn;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vIn;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vIn < 0.0) discard;');
    };
    const key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
    m.customProgramCacheKey = () => 'shell_' + key;
    clipCache.set(mat, m);
    return m;
  }

  // ---------------- dress one puppet: returns any googly eyes it got
  function dress(v, { bones, knitMesh: km, attach }) {
    if (!templates.has(v.id)) templates.set(v.id, build(v));
    const inv = {};
    for (const [name, bone] of Object.entries(bones)) inv[name] = bone.matrixWorld.clone().invert();
    const googlies = [];
    for (const it of templates.get(v.id)) {
      if (it.kind === 'shell') {
        const sm = new THREE.SkinnedMesh(it.geometry, it.material);
        sm.bind(km.skeleton, km.bindMatrix);
        sm.frustumCulled = false; sm.castShadow = true; sm.receiveShadow = true;
        km.parent.add(sm);
        continue;
      }
      const bone = bones[it.bone] || bones.root;
      const obj = it.kind === 'make' ? it.make() : it.obj.clone();
      attach(bone, inv[it.bone] || inv.root, obj, it.frame);
      obj.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      if (it.googly) googlies.push(obj);
    }
    return googlies;
  }
  return { dress };
}

// ------------------------------------------------------------------ handy spots on the sock (model space, at rest)
// eyes on top of the head near x 0.099; the crown 0.07; the nose tip 0.14; the lips meet at y 0.060 and run
// round the front in a U from (0.064, ±0.052) to (0.145, 0); the arm is a tube centered at x -0.0605.
const lipPoint = (phi, y = 0.0605) => V(0.064 + 0.081 * Math.cos(phi), y, 0.052 * Math.sin(phi));
const lipOut = (phi) => V(Math.cos(phi) / 0.081, 0, Math.sin(phi) / 0.052).normalize();

// ------------------------------------------------------------------ add-ons used by several looks
function hatFrame(b, x = 0.052, tilt = 0.25) {
  const s = b.snap(V(x, 0.13, 0));
  const n = s.n.clone().lerp(UP, 0.6).normalize().applyAxisAngle(V(0, 0, 1), tilt);
  return b.frame(s.p, n, -0.004);
}
function mustache(b, hex, o = {}) {
  const list = [];
  for (const s of [-1, 1]) for (let k = 0; k < (o.count || 9); k++) {
    const t = k / ((o.count || 9) - 1);
    const at = V(0.1445 - 0.004 * t, 0.069 + 0.004 * (1 - t), s * (0.003 + 0.012 * t));
    list.push({ at, dir: V(0.6, -0.4, s * (0.5 + 1.3 * t)), len: (o.len || 0.022) * (0.7 + 0.5 * b.rnd()) });
  }
  b.strands(list, b.M.yarn(hex), { r0: o.r || 0.0018, r1: 0.0006, gravity: o.droop ?? 0.35, bone: 'jaw_upper' });
}
function brows(b, hex, o = {}) {
  const list = [];
  b.EYE.forEach((e, i) => {
    const s = i === 0 ? -1 : 1;
    for (let k = 0; k < (o.count || 14); k++) {
      const t = b.rnd() * 2 - 1;
      const at = e.p.clone().add(V(-0.014 + 0.002 * Math.abs(t), 0.003, s * 0.004 + t * 0.011));
      list.push({ at, dir: V(-1, 0.3 + 0.2 * b.rnd(), s * (0.35 + 0.3 * b.rnd()) + t * 0.3), len: (o.len || 0.012) * (0.7 + 0.6 * b.rnd()) });
    }
  });
  b.strands(list, b.M.yarn(hex), { r0: o.r || 0.0012, r1: 0.0005, gravity: 0.3, curl: 0.2, bone: 'jaw_upper' });
}
function teeth(b, hex, o = {}) {
  const n = o.n || 8, mat = b.M.felt(hex);
  for (let i = 0; i < n; i++) {
    const phi = (i / (n - 1) - 0.5) * (o.span || 2.2);
    const p = lipPoint(phi, 0.0612), out = lipOut(phi);
    const tan = new THREE.Vector3().crossVectors(UP, out).normalize();
    const w = (o.w || 0.0075) * (0.85 + 0.3 * b.rnd()), h = (o.h || 0.009) * (0.8 + 0.4 * b.rnd());
    const g = b.flatShape([[-w / 2, 0.002], [w / 2, 0.002], [w * 0.08, -h], [-w * 0.08, -h]], 0.0014, 0.0005);
    const m = new THREE.Matrix4().makeBasis(tan, UP, out).setPosition(p.clone().addScaledVector(out, 0.0016));
    b.add(g, mat, 'jaw_upper', m);
  }
}
function collarRing(b, items, y, r, mat, size, rows = 1, sag = 0.006) {
  for (let row = 0; row < rows; row++) {
    const n = items;
    for (let i = 0; i < n; i++) {
      const a = (i + row * 0.5) / n * Math.PI * 2, c = Math.cos(a);
      const p = V(-0.0605 + Math.cos(a) * (r + row * 0.001), y - row * size * 1.6 - sag * Math.max(0, c) ** 2, 0.0015 + Math.sin(a) * (r + row * 0.001));
      const out = V(Math.cos(a), 0.25, Math.sin(a)).normalize();
      const g = new THREE.CylinderGeometry(size, size, size * 0.18, 14);
      b.add(g, mat, 'root', b.frame(p, out, 0, UP));
    }
  }
}
function antenna(b, at, tipHex, o = {}) {
  const s = b.snap(at);
  const len = o.len || 0.05, dir = s.n.clone().lerp(UP, 0.5).normalize().add(V(o.lean || 0, 0, (at[2] || 0) * 8)).normalize();
  const p0 = s.p.clone().addScaledVector(s.n, -0.001);
  const pts = [p0, p0.clone().addScaledVector(dir, len * 0.5).add(V(0.004, 0, 0)), p0.clone().addScaledVector(dir, len)];
  b.add(b.taper(pts, o.r || 0.0016, (o.r || 0.0016) * 0.8, { radial: 6, seg: 10 }), o.stem || b.M.felt('#1d1d1d'), 'jaw_upper');
  const tip = pts[2];
  if (o.glow) b.add(b.sphere(o.tipR || 0.0055, tip, 3), b.M.glow(tipHex, 1.8), 'jaw_upper');
  else b.put(pomPomPart(b, tipHex, o.tipR), { p: tip, n: dir, bone: 'jaw_upper' }, { lift: -0.004 });
}
function pomPomPart(b, hex, r = 0.0055) {
  const geo = new THREE.IcosahedronGeometry(r, 4), pos = geo.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 2100) * Math.sin(v.y * 1900 + 1.3) * Math.sin(v.z * 2300 + 0.7);
    v.multiplyScalar(1 + 0.08 * n); pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, b.M.felt(hex)); m.position.y = r * 0.8;
  const g = new THREE.Group(); g.add(m); return g;
}
// a band of cloth hugging the head: |x - x0 - k(y)| < w, upper head only
const headBand = (x0, w, lean = 0.12, minY = 0.064) => (p) => Math.min(w - Math.abs(p.x - x0 - lean * (p.y - 0.1)), p.y - minY);
const neckBand = (y0, y1) => (p) => Math.min(p.y - y0, y1 - p.y, -0.018 - p.x);
const near = (c, r) => (p) => r - p.distanceTo(c);

// ------------------------------------------------------------------ the thirty looks
// colors: [main, second, accent, extra]; pat: [pattern, a, b, c]; fabric: see FABRICS; eyes.kind 'custom'
// means the look's dress() makes its own eyes. group: where it sits in the Puppets picker.
const ALL_LOOKS = [
  { id: 'grandpa', name: 'Argyle Grandpa', blurb: 'Bushy brows and spectacles', group: 'people',
    colors: [C('#6a6d74'), C('#3d4046'), C('#9b2433')], pat: [P.ARGYLE, 10, 14, 0.05],
    eyes: { kind: 'custom' }, shape: [1.02, 0.98, 1.0],
    dress(b) {
      b.feltEyes({ iris: '#4b6fa5', scale: 0.82 });
      brows(b, '#e4e1da', { count: 22, len: 0.013, r: 0.0014 });
      b.glasses({ r: 0.0128, color: '#b9babd', lift: 0.0055 });
      mustache(b, '#ebe8e0', { count: 11, len: 0.02, r: 0.002 });
      const list = [];      // white tufts over the ears
      for (const s of [-1, 1]) for (let k = 0; k < 16; k++) list.push({ at: [0.03 + b.rnd() * 0.02, 0.08 + b.rnd() * 0.012, s * 0.06], dir: V(-0.6, 0.3, s), len: 0.012 + b.rnd() * 0.008 });
      b.strands(list, b.M.yarn('#e9e6de'), { r0: 0.0013, r1: 0.0005, curl: 0.3, gravity: 0.2 });
    } },
  { id: 'jester', name: 'Toe-Sock Jester', blurb: 'Rainbow toes for a floppy jester hat', group: 'people',
    colors: [C('#ffffff'), C('#ffffff'), C('#ffffff')], pat: [P.RAINBOW, 4, 0, 0.55],
    eyes: { kind: 'googly' }, nose: { color: C('#e23b3b') }, shape: [1.0, 1.0, 1.0],
    dress(b) {
      const toes = [['#c4201a', -0.035, -1], ['#e8a90c', 0, 0], ['#1d52b8', 0.035, 1], ['#21803a', -0.018, -0.5], ['#6e2a96', 0.018, 0.5]];
      for (const [hex, z, s] of toes) {
        const root = b.snap(V(0.055, 0.12, z)), p0 = root.p.clone().addScaledVector(root.n, -0.003);
        const up = Math.abs(s) < 0.6 ? 0.045 : 0.035;
        const pts = [p0, p0.clone().add(V(-0.004, up * 0.6, s * 0.012)), p0.clone().add(V(-0.012, up, s * 0.03)), p0.clone().add(V(-0.03, up * 0.85, s * 0.05)), p0.clone().add(V(-0.045, up * 0.45, s * 0.06))];
        const g = b.knitUV(b.taper(pts, 0.011, 0.0035, { radial: 14, seg: 30 }), 12, 22);
        b.add(g, b.M.knit(b.knitPart([hex, hex, hex], [P.HEATHER, 0.1, 0.05, 0])), 'jaw_upper');
        b.add(b.sphere(0.0048, pts[4].clone().add(V(-0.002, -0.004, 0)), 2), b.M.metal('#d9b44a', 0.25), 'jaw_upper');
      }
    } },
  { id: 'coach', name: 'Tube-Sock Coach', blurb: 'Gym sock stripes, ball cap and whistle', group: 'people',
    colors: [C('#efeee9'), C('#c8202a'), C('#d9d6cc')], pat: [P.BAND, 84, 103, 6],
    eyes: { kind: 'custom' }, shape: [1.0, 1.0, 1.0],
    dress(b) {
      b.feltEyes({ iris: '#5a3b22', scale: 0.95 });
      brows(b, '#5a3b22', { count: 10, len: 0.01 });
      // ball cap: crown, button and a visor out front
      const m = hatFrame(b, 0.05, 0.15), navy = b.M.knit(b.knitPart(['#1f2f57', '#192545', '#2a3b6b'], [P.HEATHER, 0.15, 0.05, 0], 'felt'));
      const crown = b.lathe([[0, 0.031], [0.014, 0.03], [0.028, 0.024], [0.037, 0.013], [0.042, 0.0], [0.043, -0.006]], 40);
      crown.scale(1.12, 1, 1);
      b.add(b.knitUV(crown, 70, 10), navy, 'jaw_upper', m);
      b.add(b.sphere(0.004, V(0, 0.031, 0)), b.M.felt('#c8202a'), 'jaw_upper', m);
      const visor = new THREE.CylinderGeometry(0.06, 0.06, 0.002, 40, 1, false, -0.85, 1.7);
      const vp = visor.attributes.position;
      for (let i = 0; i < vp.count; i++) {
        const x = vp.getX(i), z = vp.getZ(i), r = Math.hypot(x, z);
        if (r < 0.03) { const k = 0.044 / Math.max(r, 1e-4); vp.setXYZ(i, x * k, vp.getY(i), z * k); }
        vp.setY(i, vp.getY(i) - 0.15 * z * z - 0.05 * Math.max(0, Math.hypot(x, z) - 0.044));
      }
      visor.computeVertexNormals();
      visor.rotateY(Math.PI / 2);
      b.add(visor, b.M.felt('#1f2f57'), 'jaw_upper', m.clone().multiply(new THREE.Matrix4().makeTranslation(0.004, -0.003, 0)));
      // lanyard and whistle
      const ring = b.neckRing(-0.004, 0.0368, 0.018);
      b.add(b.taper(ring, 0.0011, 0.0011, { closed: true, radial: 5, seg: 60 }), b.M.cloth('#c8202a'), 'root');
      const w0 = V(-0.0195, -0.03, 0.012);
      const body = new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 20); body.rotateX(Math.PI / 2);
      b.add(body, b.M.metal('#d8dbe0', 0.2), 'root', new THREE.Matrix4().makeTranslation(w0.x, w0.y, w0.z));
      const mouth = new THREE.BoxGeometry(0.006, 0.004, 0.011);
      b.add(mouth, b.M.metal('#d8dbe0', 0.2), 'root', new THREE.Matrix4().makeTranslation(w0.x, w0.y + 0.002, w0.z + 0.01));
      b.add(new THREE.TorusGeometry(0.0022, 0.0006, 6, 16), b.M.metal('#d8dbe0', 0.2), 'root', new THREE.Matrix4().makeTranslation(w0.x, w0.y + 0.006, w0.z - 0.004));
    } },
  { id: 'monster', name: 'Fuzzy Monster', blurb: 'Long shaggy fur, one big eye, felt teeth', group: 'creatures',
    colors: [C('#2bb0c2'), C('#1a7d8f'), C('#78d9e3')], pat: [P.HEATHER, 0.3, 0.18, 0], fabric: 'fur',
    eyes: { kind: 'custom' }, shape: [1.02, 1.05, 1.06],
    dress(b) {
      b.googly([0.098, 0.12, 0], { scale: 2.05, lift: 0.002, n: [0.3, 0.95, 0], bone: 'jaw_upper' });
      teeth(b, '#fbf8ef', { n: 6, span: 2.0, w: 0.011, h: 0.014 });
    } },
  { id: 'dragon', name: 'Knit Dragon', blurb: 'Green cable knit and felt spikes', group: 'creatures',
    colors: [C('#2c7d33'), C('#1a4f1f'), C('#f2a531')], pat: [P.CABLE, 6, 10, 0],
    eyes: { kind: 'custom' }, shape: [1.06, 0.98, 0.98],
    dress(b) {
      b.feltEyes({ iris: '#f2c12e', pupil: 'slit', scale: 1.05 });
      // spikes down the middle of the head and the back of the neck
      const path = [];
      for (let x = 0.09; x >= -0.03; x -= 0.016) path.push(V(x, 0.13, 0));
      for (let y = 0.07; y >= -0.13; y -= 0.022) path.push(V(-0.12, y, 0));
      const spikeMat = b.M.felt('#f2a531');
      path.forEach((q, i) => {
        const s = b.snap(q), nxt = path[Math.min(path.length - 1, i + 1)], prv = path[Math.max(0, i - 1)];
        const along = prv.clone().sub(nxt).normalize();
        const h = 0.016 - Math.abs(i - 5) * 0.0009, w = 0.013;
        const g = b.flatShape([[-w / 2, -0.002], [w / 2, -0.002], [w * 0.38, h * 0.6], [-w * 0.05, h]], 0.0018, 0.0006);
        b.add(g, spikeMat, s.bone, b.frame(s.p, s.n, 0, along));
      });
      // nostrils
      for (const z of [-0.008, 0.008]) b.add(b.sphere(0.0022, V(0.1425, 0.079, z)).scale(1, 0.6, 1), b.M.felt('#163b19'), 'jaw_upper');
      for (const z of [-0.008, 0.008]) { const g = new THREE.IcosahedronGeometry(0.0024, 2); g.scale(0.7, 0.45, 1); b.add(g, b.M.felt('#163b19'), 'jaw_upper', new THREE.Matrix4().makeTranslation(0.1428, 0.0795, z)); }
      // little horns
      for (const s of [-1, 1]) {
        const r = b.snap(V(0.055, 0.12, s * 0.03)), p0 = r.p.clone().addScaledVector(r.n, -0.002);
        b.add(b.taper([p0, p0.clone().add(V(-0.008, 0.012, s * 0.004)), p0.clone().add(V(-0.02, 0.018, s * 0.007))], 0.0045, 0.0007, { radial: 10, seg: 14 }), b.M.felt('#efe2b8'), 'jaw_upper');
      }
    } },
  { id: 'diva', name: 'Velvet Opera Diva', blurb: 'Burgundy velvet, sequin collar, long lashes', group: 'people',
    colors: [C('#3a0510'), C('#2c030b'), C('#4a0816')], pat: [P.HEATHER, 0, 0, 0], fabric: 'velvet',
    eyes: { kind: 'custom' }, shape: [1.0, 1.02, 0.98],
    dress(b) {
      b.feltEyes({ iris: '#5b2a86', lashes: '#120a0c', scale: 1.02 });
      collarRing(b, 22, 0.006, 0.0395, b.M.metal('#e7c45a', 0.22), 0.0034, 2, 0.008);
      collarRing(b, 22, -0.006, 0.0405, b.M.metal('#d0a8e8', 0.2), 0.003, 1, 0.01);
      // a feather plume over one ear
      const r = b.snap(V(0.045, 0.11, 0.045)), p0 = r.p.clone().addScaledVector(r.n, -0.002);
      const spine = [p0, p0.clone().add(V(-0.006, 0.03, 0.01)), p0.clone().add(V(-0.022, 0.055, 0.02)), p0.clone().add(V(-0.045, 0.065, 0.026))];
      b.add(b.taper(spine, 0.0012, 0.0004, { radial: 5, seg: 16 }), b.M.felt('#c23a7c'), 'jaw_upper');
      const curve = new THREE.CatmullRomCurve3(spine), list = [];
      for (let k = 0; k < 60; k++) {
        const t = 0.15 + 0.85 * (k / 60), q = curve.getPointAt(t), tg = curve.getTangentAt(t);
        const s = k % 2 ? 1 : -1, side = new THREE.Vector3().crossVectors(tg, V(0.2, 0.3, 1).normalize()).normalize().multiplyScalar(s);
        list.push({ at: { p: q, n: side, bone: 'jaw_upper' }, dir: side.clone().add(tg.clone().multiplyScalar(0.8)), len: 0.012 * Math.sin(t * Math.PI) + 0.004 });
      }
      b.strands(list, b.M.yarn('#e0569a'), { r0: 0.0011, r1: 0.0003, gravity: 0.25, curl: 0.3, bone: 'jaw_upper' });
    } },
  { id: 'ragdoll', name: 'Button-Eyed Ragdoll', blurb: 'Muslin, mismatched buttons, yarn pigtails', group: 'people',
    colors: [C('#e3c9a0'), C('#d4b88c'), C('#ead6b4')], pat: [P.HEATHER, 0.06, 0.03, 0], fabric: 'muslin',
    eyes: { kind: 'buttons', a: C('#2a5bb0'), b: C('#c2402b'), threadA: C('#efe5cf'), threadB: C('#2b2b2b') },
    hair: { color: C('#5a3216'), loops: 12 }, shape: [0.98, 1.0, 1.02],
    dress(b) {
      const hair = b.M.cloth('#4a2810', { sheen: 0.3 });
      for (const s of [-1, 1]) {      // a braid over each ear, tied with a ribbon
        const root = b.snap(V(0.03, 0.1, s * 0.05)), p0 = root.p.clone();
        const path = [p0, p0.clone().add(V(-0.006, -0.012, s * 0.012)), p0.clone().add(V(-0.008, -0.035, s * 0.02)), p0.clone().add(V(-0.006, -0.06, s * 0.022))];
        const curve = new THREE.CatmullRomCurve3(path);
        for (let strand = 0; strand < 3; strand++) {
          const pts = [];
          for (let k = 0; k <= 24; k++) {
            const t = k / 24, q = curve.getPointAt(t), ph = t * Math.PI * 8 + strand * Math.PI * 2 / 3;
            pts.push(q.add(V(Math.cos(ph) * 0.0024, 0, Math.sin(ph) * 0.0024 * s)));
          }
          b.add(b.taper(pts, 0.0028, 0.0024, { radial: 6, seg: 60 }), hair, 'root');
        }
        const end = curve.getPointAt(1), list = [];
        for (let k = 0; k < 12; k++) list.push({ at: { p: end, n: V(0, -1, 0), bone: 'root' }, dir: V((b.rnd() - 0.5) * 0.6, -1, (b.rnd() - 0.5) * 0.6), len: 0.012 + b.rnd() * 0.006 });
        b.strands(list, hair, { r0: 0.0014, r1: 0.0006, gravity: 0.1, bone: 'root' });
        const tie = curve.getPointAt(0.82);
        const bow = b.flatShape([[0, 0], [0.008, 0.005], [0.008, -0.005], [0, 0], [-0.008, 0.005], [-0.008, -0.005]], 0.0012, 0.0004);
        b.add(bow, b.M.felt('#3d7fd1'), 'root', b.frame(tie, V(s, 0, 0.3), 0.003, UP));
      }
      for (const s of [-1, 1]) {      // rosy cheeks
        const r = b.snap(V(0.11, 0.075, s * 0.06));
        const g = new THREE.CylinderGeometry(0.0075, 0.0075, 0.0008, 24);
        b.add(g, b.M.felt('#e88f8a'), r.bone, b.frame(r.p, r.n, 0.0003));
      }
    } },
  { id: 'sheep', name: 'Wool Sheep', blurb: 'Cream boucle and a black felt face', group: 'animals',
    colors: [C('#efe6d2'), C('#d8ccb4'), C('#fff8ea')], pat: [P.HEATHER, 0.15, 0.1, 0], fabric: 'boucle',
    eyes: { kind: 'custom' }, ears: { kind: 'floppy', color: C('#1f1c1b') }, hair: { color: C('#f2ebdc'), loops: 30 }, shape: [0.96, 1.04, 1.06],
    dress(b) {
      const c = V(0.064, 0.06, 0);
      b.shell((p, n) => Math.min(p.x - 0.074 + 0.25 * Math.max(0, p.y - 0.1) * 4, Math.abs(p.y - 0.06) - 0.0035,
        n.dot(p.clone().sub(c).normalize()) - 0.2), b.M.felt('#1d1b1a'), { offset: 0.0045 });
      b.feltEyes({ iris: '#5a4632', scale: 0.9, white: '#f0ead8', lift: 0.004 });
    } },
  { id: 'owl', name: 'Felt Owl Professor', blurb: 'Mortarboard, big round eyes and glasses', group: 'animals',
    colors: [C('#7b5332'), C('#6a4529'), C('#8c623d')], pat: [P.HEATHER, 0, 0, 0], fabric: 'felt',
    eyes: { kind: 'custom' }, ears: { kind: 'pointy', color: C('#5a3a20'), inner: C('#c9a06d') }, shape: [0.94, 1.06, 1.04],
    dress(b) {
      b.EYE.forEach((e) => {
        const g = new THREE.CylinderGeometry(0.0175, 0.0175, 0.0012, 36);
        b.add(g, b.M.felt('#d8b98a'), 'jaw_upper', b.frame(e.p, e.n, -0.0002));
      });
      b.feltEyes({ iris: '#f0a823', scale: 1.3, lift: 0.0007 });
      b.glasses({ r: 0.0172, color: '#2b2522', wire: 0.0011, lift: 0.0065, mat: b.M.plastic('#2b2522', 0.25, 0.7) });
      const beak = new THREE.ConeGeometry(0.0075, 0.02, 16); beak.translate(0, 0.008, 0);
      b.add(beak, b.M.felt('#e8962a'), 'jaw_upper', b.frame(V(0.141, 0.075, 0), V(0.6, -0.8, 0), 0));
      // mortarboard
      const m = hatFrame(b, 0.05, 0.3), black = b.M.felt('#1b1b1e');
      b.add(b.lathe([[0, 0.016], [0.022, 0.015], [0.032, 0.008], [0.036, 0.0], [0.036, -0.006]], 36), black, 'jaw_upper', m);
      const board = new THREE.BoxGeometry(0.082, 0.0025, 0.082); board.rotateY(Math.PI / 4);
      b.add(board, black, 'jaw_upper', m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.018, 0)));
      b.add(b.sphere(0.0028, V(0, 0.0205, 0)), b.M.felt('#d4a937'), 'jaw_upper', m);
      const t0 = V(0, 0.0205, 0), t1 = V(0.0, 0.021, 0.04), t2 = V(0.002, 0.004, 0.056);
      b.add(b.taper([t0, t1.clone().lerp(t0, 0.5).add(V(0, 0.001, 0)), t1, t2], 0.0007, 0.0007, { radial: 5, seg: 16 }), b.M.yarn('#d4a937'), 'jaw_upper', m);
      const tassel = [];
      for (let k = 0; k < 14; k++) tassel.push({ at: { p: t2.clone().applyMatrix4(m), n: V(0, -1, 0), bone: 'jaw_upper' }, dir: V((b.rnd() - 0.5) * 0.4, -1, (b.rnd() - 0.5) * 0.4), len: 0.014 + b.rnd() * 0.004 });
      b.strands(tassel, b.M.yarn('#d4a937'), { r0: 0.0009, r1: 0.0006, gravity: 0, bone: 'jaw_upper' });
    } },
  { id: 'cowboy', name: 'Denim Cowboy', blurb: 'Jeans leg, bandana, yarn mustache', group: 'people',
    colors: [C('#1f3a66'), C('#4e6a98'), C('#7590bd')], pat: [P.DENIM, 0, 0, 0], fabric: 'denim',
    eyes: { kind: 'custom' }, shape: [1.0, 1.0, 1.0],
    dress(b) {
      b.feltEyes({ iris: '#5b3a1e', scale: 0.92 });
      mustache(b, '#6a3d1c', { count: 12, len: 0.026, r: 0.0022, droop: 0.6 });
      // cowboy hat: creased crown and a brim curled up at the sides
      const m = hatFrame(b, 0.052, 0.18), tan = b.M.felt('#b7895a');
      const crown = b.lathe([[0.0, 0.046], [0.012, 0.045], [0.02, 0.043], [0.026, 0.035], [0.029, 0.018], [0.031, 0.0], [0.032, -0.004]], 40);
      const cp = crown.attributes.position;
      for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i), y = cp.getY(i); cp.setY(i, y - (y > 0.036 ? 0.005 * Math.exp(-((z / 0.01) ** 2)) * (y - 0.036) / 0.01 : 0)); cp.setX(i, x * 1.15); }
      crown.computeVertexNormals();
      b.add(crown, tan, 'jaw_upper', m);
      const brim = new THREE.RingGeometry(0.026, 0.072, 48, 3); brim.rotateX(-Math.PI / 2);
      const bp = brim.attributes.position;
      for (let i = 0; i < bp.count; i++) { const x = bp.getX(i) * 1.12, z = bp.getZ(i); bp.setXYZ(i, x, 0.001 + 5 * Math.max(0, Math.abs(z) - 0.03) ** 2 - 1.2 * Math.max(0, Math.abs(x) - 0.035) ** 2, z); }
      brim.computeVertexNormals();
      b.add(new THREE.Mesh(brim).geometry, b.M.cloth('#b7895a', { side: THREE.DoubleSide, sheen: 1 }), 'jaw_upper', m);
      // bandana knotted round the neck, the point hanging in front
      const red = b.M.cloth('#ffffff', { map: dotsTex('#b3221d', '#f4efe6', [6, 3]), side: THREE.DoubleSide, rough: 0.85 });
      b.add(b.taper(b.neckRing(0.004, 0.0362, 0.004), 0.0042, 0.0042, { closed: true, radial: 10, seg: 48, flat: 0.55 }), b.M.cloth('#a8201b'), 'root');
      const tri = new THREE.BufferGeometry();
      const tp = [], tu = [];
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 8; j++) {
        const u = i / 10 - 0.5, v = j / 8, w = (1 - v) * 0.075;
        const z = u * w, y = 0.0 - v * 0.05, x = -0.019 + 0.008 * v - 12 * z * z;
        tp.push(x, y, z); tu.push(u, v);
      }
      const ti = [];
      for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j, c = (i + 1) * 9 + j; ti.push(a, c, a + 1, c, c + 1, a + 1); }
      tri.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2)); tri.setIndex(ti); tri.computeVertexNormals();
      b.add(tri, red, 'root');
    } },
  { id: 'scientist', name: 'Mohair Mad Scientist', blurb: 'Wild white hair and brass goggles', group: 'people',
    colors: [C('#a7aec0'), C('#8b92a6'), C('#c3c8d6')], pat: [P.HEATHER, 0.25, 0.1, 0], fabric: 'mohair',
    eyes: { kind: 'googly' }, shape: [1.0, 1.02, 1.0],
    dress(b) {
      const brass = b.M.metal('#b88a3c', 0.3);
      b.EYE.forEach((e) => {
        const m = b.frame(e.p, e.n, 0.003);
        const rim = new THREE.CylinderGeometry(0.0158, 0.0165, 0.007, 36, 1, true); rim.translate(0, 0.0005, 0);
        b.add(rim, brass, 'jaw_upper', m);
        b.add(new THREE.TorusGeometry(0.0158, 0.0014, 8, 36).rotateX(Math.PI / 2).translate(0, 0.004, 0), brass, 'jaw_upper', m);
        b.add(new THREE.CircleGeometry(0.0155, 32).rotateX(-Math.PI / 2).translate(0, 0.0035, 0), b.M.glass('#9fe0b0', 0.28), 'jaw_upper', m);
      });
      b.shell((p) => Math.min(headBand(0.099, 0.0045, 0.0, 0.088)(p), Math.min(p.distanceTo(b.EYE[0].p), p.distanceTo(b.EYE[1].p)) - 0.016), b.M.cloth('#3b2a1e', { rough: 0.7 }), { offset: 0.0009 });
      const list = [];
      for (let k = 0; k < 260; k++) {
        const a = b.rnd() * Math.PI - Math.PI / 2, x = -0.035 + b.rnd() * 0.095;
        const at = [x, 0.08 + 0.05 * Math.cos(a), 0.065 * Math.sin(a)];
        const s = b.snap(V(...at));
        if (s.p.x > 0.075 && Math.abs(s.p.z) < 0.045) continue;     // keep the face clear
        list.push({ at: s, dir: s.n.clone().add(V(-0.6 + b.rnd() * 0.6, 0.3 * b.rnd(), (b.rnd() - 0.5) * 0.6)), len: 0.012 + b.rnd() * 0.016 });
      }
      b.strands(list, b.M.yarn('#f4f3ef'), { r0: 0.0016, r1: 0.0007, gravity: 0.1, curl: 0.9 });
    } },
  { id: 'bear', name: 'Corduroy Bear', blurb: 'Stitched snout and a plaid patch', group: 'animals',
    colors: [C('#8b5a30'), C('#5f3c1d'), C('#a87040')], pat: [P.CORD, 1.0, 0, 0], fabric: 'corduroy',
    eyes: { kind: 'buttons', a: C('#141214'), b: C('#141214'), threadA: C('#e8d9b8'), threadB: C('#e8d9b8') },
    ears: { kind: 'round', color: C('#6f4524'), inner: C('#d7b48a') }, nose: { color: C('#24170f') }, shape: [0.98, 1.03, 1.04],
    dress(b) {
      b.shell(near(V(0.142, 0.072, 0), 0.026), b.M.felt('#d6b489'), { offset: 0.0016 });
      // stitches round the snout
      const st = b.M.felt('#3a2614');
      for (let k = 0; k < 16; k++) {
        const a = k / 16 * Math.PI * 2, s = b.snap(V(0.142 + Math.cos(a) * 0.024 * 0.6, 0.072 + Math.sin(a) * 0.024 * 0.7, Math.cos(a) * 0.0 + Math.sin(a) * 0 + Math.cos(a + 1.57) * 0.024));
        const g = new THREE.CapsuleGeometry(0.0006, 0.003, 2, 6); g.rotateZ(Math.PI / 2);
        b.add(g, st, s.bone, b.frame(s.p, s.n, 0.0018, V(0, 1, 0)));
      }
      // a plaid patch with cross stitches on one side of the head
      const c = V(0.02, 0.085, 0.055);
      b.shell((p) => Math.min(0.012 - Math.abs(p.x - c.x), 0.011 - Math.abs(p.y - c.y), p.z), b.M.cloth('#a33a2b', { map: checkTex('#a33a2b', '#2d4a2b', [14, 14]) }), { offset: 0.0012 });
      for (const [dx, dy] of [[-0.011, -0.01], [0.011, -0.01], [-0.011, 0.01], [0.011, 0.01]]) {
        const s = b.snap(V(c.x + dx, c.y + dy, 0.06));
        for (const r of [0.8, -0.8]) {
          const g = new THREE.CapsuleGeometry(0.0006, 0.0035, 2, 6); g.rotateZ(Math.PI / 2); g.rotateY(r);
          b.add(g, b.M.felt('#efe2c0'), s.bone, b.frame(s.p, s.n, 0.0019));
        }
      }
    } },
  { id: 'fish', name: 'Sequin Fish', blurb: 'Organza fins and kissy lips', group: 'animals',
    colors: [C('#ff7a1c'), C('#ffc04a'), C('#ffe08a')], pat: [P.SEQUIN, 1.3, 1.1, 0], fabric: 'sequin',
    eyes: { kind: 'custom' }, shape: [1.04, 0.98, 0.96],
    dress(b) {
      b.EYE.forEach((e) => b.googly({ p: e.p.clone().add(V(-0.004, -0.003, Math.sign(e.p.z) * 0.006)), n: e.n.clone().add(V(0, -0.2, Math.sign(e.p.z) * 0.4)).normalize(), bone: 'jaw_upper' }, { scale: 1.3, lift: -0.0004 }));
      const fin = b.M.cloth('#ff4f8f', { opacity: 0.72, side: THREE.DoubleSide, irid: 1, rough: 0.35, sheen: 1 });
      const fan = (len, spread, rays = 9) => {
        const g = new THREE.BufferGeometry(), pos = [], idx = [];
        pos.push(0, 0, 0);
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24 - 0.5) * spread, r = len * (0.85 + 0.15 * Math.cos(i / 24 * Math.PI * rays * 2));
          pos.push(Math.cos(a) * r, Math.sin(a) * r, 0.002 * Math.sin(i));
        }
        for (let i = 1; i <= 24; i++) idx.push(0, i, i + 1);
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
        return g;
      };
      for (const s of [-1, 1]) {      // side fins behind the mouth corners
        const r = b.snap(V(0.045, 0.06, s * 0.06));
        const g = fan(0.042, 1.3); g.rotateY(Math.PI);
        b.add(g, fin, 'root', b.frame(r.p, V(0, 0, s), -0.001, V(1, -0.25, 0)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
      }
      const top = b.snap(V(0.01, 0.12, 0));      // dorsal fin
      const d = fan(0.048, 1.2); d.rotateZ(Math.PI * 0.62);
      b.add(d, fin, 'root', new THREE.Matrix4().makeTranslation(top.p.x, top.p.y - 0.002, 0));
      const tail = fan(0.06, 1.4); tail.rotateZ(Math.PI);      // tail down the back of the arm
      b.add(tail, fin, 'root', new THREE.Matrix4().makeTranslation(-0.094, -0.045, 0));
      // kissy lips
      const lip = (bone, y, flip) => {
        const g = new THREE.TorusGeometry(0.0095, 0.0036, 10, 24, Math.PI); g.scale(1, 0.55, 1); g.rotateY(Math.PI / 2);
        if (flip) g.rotateX(Math.PI);
        b.add(g, b.M.plastic('#e8457a', 0.35, 0.8), bone, new THREE.Matrix4().makeTranslation(0.1445, y, 0));
      };
      lip('jaw_upper', 0.0625, false); lip('jaw_lower', 0.0575, true);
    } },
  { id: 'snowman', name: 'Fleece Snowman', blurb: 'Carrot nose, coal eyes, knit scarf', group: 'creatures',
    colors: [C('#f5f5f2'), C('#e2e7ec'), C('#ffffff')], pat: [P.HEATHER, 0.2, 0.05, 0], fabric: 'fleece',
    eyes: { kind: 'custom' }, shape: [0.98, 1.04, 1.04],
    dress(b) {
      b.EYE.forEach((e) => {
        const g = new THREE.IcosahedronGeometry(0.0062, 2), ps = g.attributes.position;
        for (let i = 0; i < ps.count; i++) { const k = 1 + 0.12 * Math.sin(ps.getX(i) * 900 + ps.getZ(i) * 700); ps.setXYZ(i, ps.getX(i) * k, ps.getY(i) * k * 0.75, ps.getZ(i) * k); }
        g.computeVertexNormals();
        b.add(g, b.M.plastic('#101012', 0.7, 0.1), 'jaw_upper', b.frame(e.p, e.n, 0.002));
      });
      const carrot = b.taper([V(0, 0, 0), V(0.012, 0, 0), V(0.026, 0.001, 0), V(0.04, 0.003, 0)], 0.0072, 0.0012, { radial: 12, seg: 20 });
      const cp = carrot.attributes.position;
      for (let i = 0; i < cp.count; i++) { const x = cp.getX(i); const k = 1 + 0.06 * Math.sin(x * 900); cp.setY(i, cp.getY(i) * k); cp.setZ(i, cp.getZ(i) * k); }
      carrot.computeVertexNormals();
      b.add(carrot, b.M.felt('#ef7d1a'), 'jaw_upper', new THREE.Matrix4().makeRotationZ(-0.25).setPosition(0.137, 0.078, 0));
      // knit scarf with a hanging end
      const scarfTex = canvasTex(64, 64, (g, w, h) => { ['#c8202a', '#f2efe6', '#2f7a3a', '#f2efe6'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w / 4, 0, w / 4, h); }); }, [4, 1]);
      const scarf = b.M.cloth('#ffffff', { map: scarfTex, rough: 0.9, sheen: 0.4, side: THREE.DoubleSide });
      b.add(b.knitUV(b.taper(b.neckRing(-0.022, 0.0385, 0.004), 0.0065, 0.0065, { closed: true, radial: 14, seg: 60 }), 10, 64, true), scarf, 'root');
      const end = [V(-0.03, -0.022, 0.028), V(-0.024, -0.04, 0.037), V(-0.022, -0.062, 0.039), V(-0.023, -0.088, 0.037)];
      b.add(b.knitUV(b.taper(end, 0.0075, 0.0072, { radial: 12, seg: 24, flat: 0.45 }), 10, 22, true), scarf, 'root');
      const fr = [];
      for (let k = 0; k < 8; k++) fr.push({ at: { p: V(-0.021 + (k - 3.5) * 0.0015, -0.071, 0.034), n: V(0, -1, 0), bone: 'root' }, dir: V(0, -1, 0), len: 0.008 });
      b.strands(fr, b.M.yarn('#c8202a'), { r0: 0.0009, r1: 0.0008, gravity: 0, bone: 'root' });
      // a little top hat
      const m = hatFrame(b, 0.045, 0.35);
      b.add(new THREE.CylinderGeometry(0.022, 0.024, 0.032, 32).translate(0, 0.016, 0), b.M.felt('#1a1a1d'), 'jaw_upper', m);
      b.add(new THREE.CylinderGeometry(0.039, 0.039, 0.0025, 40), b.M.felt('#1a1a1d'), 'jaw_upper', m);
      b.add(new THREE.CylinderGeometry(0.0243, 0.0243, 0.006, 32, 1, true).translate(0, 0.004, 0), b.M.felt('#c8202a'), 'jaw_upper', m);
    } },
  { id: 'detective', name: 'Tweed Detective', blurb: 'Deerstalker cap and a pipe', group: 'people',
    colors: [C('#7a6a52'), C('#4b402f'), C('#9b5a34'), C('#a49279')], pat: [P.HERRING, 3, 6, 0],
    eyes: { kind: 'custom' }, shape: [1.04, 0.98, 0.98],
    dress(b) {
      b.feltEyes({ iris: '#6b7785', scale: 0.9 });
      brows(b, '#4b3a28', { count: 9, len: 0.009 });
      const tweed = b.M.knit(b.knitPart(['#8a7354', '#5b4a35', '#3f6150', '#b39c76'], [P.PLAID, 4, 0.25, 0], 'felt'));
      const m = hatFrame(b, 0.05, 0.12);
      b.add(b.knitUV(b.lathe([[0, 0.028], [0.016, 0.027], [0.03, 0.019], [0.038, 0.007], [0.041, -0.004]], 40), 60, 10), tweed, 'jaw_upper', m);
      for (const s of [-1, 1]) {        // front and back peaks
        const g = new THREE.CylinderGeometry(0.058, 0.058, 0.0018, 30, 1, false, -0.7, 1.4);
        const vp = g.attributes.position;
        for (let i = 0; i < vp.count; i++) { const x = vp.getX(i), z = vp.getZ(i), r = Math.hypot(x, z); if (r < 0.03) { const k = 0.038 / Math.max(r, 1e-4); vp.setXYZ(i, x * k, vp.getY(i), z * k); } vp.setY(i, vp.getY(i) - 0.35 * Math.max(0, Math.hypot(vp.getX(i), vp.getZ(i)) - 0.038)); }
        g.computeVertexNormals(); g.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
        b.add(b.knitUV(g, 20, 20), tweed, 'jaw_upper', m);
      }
      b.add(b.sphere(0.0035, V(0, 0.028, 0)), tweed, 'jaw_upper', m);
      // ear flaps tied up on top
      for (const s of [-1, 1]) b.add(b.taper([V(0, 0.002, s * 0.039), V(0, 0.02, s * 0.03), V(0, 0.026, s * 0.012)], 0.006, 0.004, { radial: 8, seg: 10, flat: 0.3 }), tweed, 'jaw_upper', m);
      // pipe at the corner of the mouth
      const wood = b.M.plastic('#5a2f16', 0.45, 0.4), stem = b.M.plastic('#141414', 0.3, 0.6);
      const c0 = V(0.07, 0.058, 0.05), c1 = V(0.075, 0.052, 0.07), c2 = V(0.08, 0.05, 0.085);
      b.add(b.taper([c0, c1, c2], 0.0018, 0.0022, { radial: 8, seg: 10 }), stem, 'jaw_lower');
      const bowl = b.lathe([[0.0035, 0.0], [0.0062, 0.002], [0.0068, 0.01], [0.0062, 0.016], [0.0052, 0.016], [0.0052, 0.004], [0.0001, 0.004]], 24);
      b.add(bowl, wood, 'jaw_lower', new THREE.Matrix4().makeTranslation(c2.x + 0.002, c2.y - 0.004, c2.z + 0.004));
      b.add(new THREE.CircleGeometry(0.0051, 20).rotateX(-Math.PI / 2).translate(c2.x + 0.002, c2.y + 0.008, c2.z + 0.004), b.M.felt('#1d0f08'), 'jaw_lower');
    } },
  { id: 'ghost', name: 'Silk Ghost', blurb: 'Sheer white silk and glowing eyes', group: 'creatures',
    colors: [C('#f6f7fb'), C('#e5e9f3'), C('#ffffff')], pat: [P.HEATHER, 0.3, 0.05, 0], fabric: 'silk',
    eyes: { kind: 'custom' }, shape: [1.0, 1.06, 1.02],
    dress(b) {
      b.EYE.forEach((e) => {
        const g = new THREE.CylinderGeometry(0.0105, 0.0105, 0.0012, 32); g.scale(0.8, 1, 1.15);
        b.add(g, b.M.cloth('#050508', { sheen: 0.1, rough: 0.95 }), 'jaw_upper', b.frame(e.p, e.n, 0.0002));
        const i = new THREE.CylinderGeometry(0.0062, 0.0062, 0.0012, 28); i.scale(0.8, 1, 1.15); i.translate(0.0012, 0.0006, 0);
        b.add(i, b.M.glow('#2fe8ff', 4), 'jaw_upper', b.frame(e.p, e.n, 0.0004));
      });
    } },
  { id: 'caterpillar', name: 'Chenille Caterpillar', blurb: 'Fuzzy segments and little feet', group: 'animals',
    colors: [C('#5fae3b'), C('#a8d24a'), C('#e9f2a0')], pat: [P.STRIPES, 14, 7, 0], fabric: 'chenille',
    eyes: { kind: 'googly' }, nose: { color: C('#e86a8e'), small: true }, shape: [1.0, 1.02, 1.02],
    dress(b) {
      const ringMat = b.M.knit(b.knitPart(['#3f8a2a', '#4f9c34', '#2e6b1e'], [P.HEATHER, 0.2, 0.1, 0], 'chenille'));
      [0.012, -0.03, -0.072, -0.114].forEach((y, i) => {
        b.add(b.knitUV(b.taper(b.neckRing(y, 0.0362, 0), 0.0042, 0.0042, { closed: true, radial: 10, seg: 50 }), 6, 70, true), ringMat, 'root');
        if (i > 0) for (const s of [-1, 1]) b.put(pomPomPart(b, '#f08a24', 0.0055), [-0.03, y - 0.006, s * 0.028], { n: [0.6, -0.4, s * 0.7] });
      });
      antenna(b, [0.068, 0.13, -0.02], '#f08a24', { len: 0.04, r: 0.0013, tipR: 0.005 });
      antenna(b, [0.068, 0.13, 0.02], '#f08a24', { len: 0.04, r: 0.0013, tipR: 0.005 });
    } },
  { id: 'lumberjack', name: 'Plaid Lumberjack', blurb: 'Buffalo check and a ginger beard', group: 'people',
    colors: [C('#7e0d12'), C('#141111'), C('#3a0a0c')], pat: [P.PLAID, 8, 0, 0],
    eyes: { kind: 'custom' }, shape: [1.0, 1.02, 1.06],
    dress(b) {
      b.feltEyes({ iris: '#5b3a1e', scale: 0.92 });
      brows(b, '#b4561f', { count: 14, len: 0.011, r: 0.0014 });
      const ginger = b.M.yarn('#c2621f'), ginger2 = b.M.yarn('#9c4714');
      const list = [];
      for (let k = 0; k < 170; k++) {
        const x = 0.06 + b.rnd() * 0.082, a = (b.rnd() - 0.5) * Math.PI * 0.9;
        const at = V(x, 0.045 - Math.cos(a) * 0.025, Math.sin(a) * 0.055 * Math.min(1, (0.15 - x) / 0.04));
        const s = b.snap(at);
        if (s.bone !== 'jaw_lower') continue;
        list.push({ at: s, dir: V(0.35 + 0.3 * b.rnd(), -1, s.n.z * 0.8), len: 0.018 + b.rnd() * 0.018 * (x / 0.14), mat: b.rnd() < 0.4 ? ginger2 : ginger });
      }
      b.strands(list, ginger, { r0: 0.0019, r1: 0.0006, gravity: 0.25, curl: 0.35, bone: 'jaw_lower' });
      mustache(b, '#c2621f', { count: 10, len: 0.02, r: 0.002 });
      // charcoal beanie with a cuff and a pom-pom
      const knit = b.M.knit(b.knitPart(['#3a3c40', '#2a2c30', '#4a4c50'], [P.CORD, 1, 0, 0]));
      const cap = V(0.045, 0.118, 0);
      b.shell(near(cap, 0.05), knit, { offset: 0.0035 });
      b.shell((p) => Math.min(0.05 - p.distanceTo(cap), p.distanceTo(cap) - 0.039), knit, { offset: 0.006 });
      b.put(pomPomPart(b, '#b31e24', 0.011), b.snap(V(0.045, 0.13, 0)), { lift: 0.0012 });
    } },
  { id: 'alien', name: 'Pom-Pom Alien', blurb: 'Lime green with antennae and three eyes', group: 'creatures',
    colors: [C('#9fdc2a'), C('#78b81a'), C('#c6f06a')], pat: [P.DOTS, 9, 1.8, 0], fabric: 'fleece',
    eyes: { kind: 'googly' }, shape: [1.0, 1.04, 1.04],
    dress(b) {
      b.googly([0.118, 0.105, 0], { scale: 1.15, n: [0.55, 0.83, 0], bone: 'jaw_upper' });
      antenna(b, [0.06, 0.13, -0.022], '#ff5fae', { len: 0.055, r: 0.0017, stem: b.M.felt('#78b81a'), tipR: 0.0075 });
      antenna(b, [0.06, 0.13, 0.022], '#ff5fae', { len: 0.055, r: 0.0017, stem: b.M.felt('#78b81a'), tipR: 0.0075 });
    } },
  { id: 'pirate', name: 'Terrycloth Pirate', blurb: 'Eye patch and a gold earring', group: 'people',
    colors: [C('#8a1717'), C('#eee8dc'), C('#5e0e0e')], pat: [P.STRIPES, 9, 4, 0], fabric: 'terry',
    eyes: { kind: 'custom' }, shape: [1.02, 1.0, 1.02],
    dress(b) {
      const eL = b.EYE[0];
      b.feltEyes({ iris: '#3d6b3a', scale: 0.92, only: 1 });
      // the patch and its string, round the head
      const patch = new THREE.CylinderGeometry(0.0125, 0.0125, 0.0014, 30); patch.scale(0.9, 1, 1.1);
      b.add(patch, b.M.felt('#121212'), 'jaw_upper', b.frame(eL.p, eL.n, 0.0006));
      b.shell((p) => Math.min(0.0016 - Math.abs((p.x - eL.p.x) + 0.55 * (p.z - eL.p.z)), p.y - 0.067), b.M.cloth('#121212', { rough: 0.6 }), { offset: 0.0008 });
      // bandana over the top and back of the head, knotted behind
      const band = b.M.cloth('#ffffff', { map: dotsTex('#a3161b', '#f2ece0', [2.5, 2.5]), rough: 0.75 });
      b.shell((p) => Math.min(0.072 - p.x - 0.25 * (p.y - 0.1), p.y - 0.082 + 0.3 * Math.max(0, -p.x)), band, { offset: 0.0022 });
      const k0 = b.snap(V(-0.06, 0.08, 0));
      for (const s of [-1, 1]) b.add(b.taper([k0.p, k0.p.clone().add(V(-0.012, -0.01, s * 0.008)), k0.p.clone().add(V(-0.018, -0.028, s * 0.012))], 0.004, 0.0025, { radial: 8, seg: 10, flat: 0.35 }), band, 'root');
      b.add(b.sphere(0.0055, k0.p.clone().add(V(-0.003, 0, 0))), band, 'root');
      b.add(new THREE.TorusGeometry(0.0062, 0.001, 8, 28), b.M.metal('#e0b54a', 0.2), 'root', new THREE.Matrix4().makeTranslation(0.04, 0.072, 0.061));
      mustache(b, '#151515', { count: 10, len: 0.024, r: 0.0018, droop: 0.7 });
    } },
  { id: 'grandma', name: 'Lace Grandma', blurb: 'Pastel lace, lace cap and pearls', group: 'people',
    colors: [C('#e7b6c8'), C('#b07a91'), C('#f6eee2')], pat: [P.LACE, 5, 10, 0], fabric: 'lace',
    eyes: { kind: 'custom' }, shape: [0.98, 1.0, 1.0],
    dress(b) {
      b.feltEyes({ iris: '#6c8fc4', scale: 0.82, lashes: '#5a4a52' });
      b.glasses({ r: 0.0128, half: true, color: '#d7b35a', lift: 0.006 });
      const lace = canvasTex(128, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h); g.strokeStyle = '#fffaf0'; g.lineWidth = 7;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(i * 64, j * 64, 22, 0, 7); g.stroke(); g.beginPath(); g.arc(i * 64 + 32, j * 64 + 32, 12, 0, 7); g.stroke(); }
        g.lineWidth = 4; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.stroke(); }
      }, [9, 9]);
      const cap = V(0.035, 0.112, 0);
      b.shell((p) => 0.042 + 0.0035 * Math.sin(Math.atan2(p.z, p.x - cap.x) * 14) - p.distanceTo(cap), b.M.cloth('#fffaf0', { map: lace, alphaTest: 0.4, side: THREE.DoubleSide }), { offset: 0.0016 });
      // a string of pearls
      const pearls = b.M.plastic('#f4efe6', 0.18, 1);
      b.neckRing(-0.002, 0.0405, 0.012, 34).forEach((q) => b.add(b.sphere(0.0033, q, 2), pearls, 'root'));
      // gray curls peeking out under the cap
      const list = [];
      for (let k = 0; k < 40; k++) { const a = (b.rnd() - 0.5) * 2.4; list.push({ at: [0.035 + Math.cos(a) * -0.04, 0.085, Math.sin(a) * 0.06], len: 0.007 + b.rnd() * 0.004 }); }
      b.strands(list, b.M.yarn('#c9c6c2'), { r0: 0.0022, r1: 0.0016, curl: 0.8, gravity: 0.3 });
    } },
  { id: 'lion', name: 'Faux-Fur Lion', blurb: 'Golden fur and a shaggy mane', group: 'animals',
    colors: [C('#d9a443'), C('#b9812d'), C('#ebc36c')], pat: [P.HEATHER, 0.3, 0.15, 0], fabric: 'shag',
    eyes: { kind: 'custom' }, ears: { kind: 'round', color: C('#c48f37'), inner: C('#8a5a22') }, nose: { color: C('#4a2a17') }, shape: [1.0, 1.04, 1.06],
    dress(b) {
      b.feltEyes({ iris: '#c98a1c', scale: 0.95 });
      const mane1 = b.M.yarn('#9b521c'), mane2 = b.M.yarn('#c26b22'), mane3 = b.M.yarn('#7a3d14');
      const list = [];
      for (let k = 0; k < 340; k++) {
        const a = (b.rnd() - 0.5) * Math.PI * 1.15, back = b.rnd();
        let at;
        if (back < 0.7) at = V(0.03 + b.rnd() * 0.025, 0.085 + Math.cos(a) * 0.05, Math.sin(a) * 0.075);   // ring round the face
        else at = V(-0.12, 0.08 - b.rnd() * 0.14, (b.rnd() - 0.5) * 0.05);                            // down the back of the neck
        const s = b.snap(at);
        if (s.p.y < 0.045 && s.p.x > 0) continue;
        list.push({ at: s, dir: s.n.clone().add(V(-0.5, 0.1, 0)), len: 0.022 + b.rnd() * 0.022, mat: [mane1, mane2, mane3][Math.floor(b.rnd() * 3)] });
      }
      b.strands(list, mane1, { r0: 0.0026, r1: 0.0007, gravity: 0.35, curl: 0.3, radial: 5 });
    } },
  { id: 'hero', name: 'Spandex Superhero', blurb: 'Shiny suit, mask and a cape', group: 'people',
    colors: [C('#1f50d6'), C('#1f50d6'), C('#f2b705')], pat: [P.TOE, 999, 100, 0], fabric: 'spandex',
    eyes: { kind: 'custom' }, shape: [1.0, 1.0, 1.04],
    dress(b) {
      const [e0, e1] = b.EYE;
      b.shell((p) => {
        const hw = 0.012 + 0.01 * Math.min(1, Math.abs(p.z) / 0.05);
        return Math.min(hw - Math.abs(p.x - 0.099 + 0.004 * Math.abs(p.z) / 0.05), p.y - 0.066, Math.min(p.distanceTo(e0.p), p.distanceTo(e1.p)) - 0.012);
      }, b.M.cloth('#d91e2a', { rough: 0.35, sheen: 0.5 }), { offset: 0.001 });
      b.feltEyes({ iris: '#1c2340', scale: 0.88 });
      // cape from the shoulders
      const capeM = b.M.cloth('#d91e2a', { side: THREE.DoubleSide, rough: 0.4, sheen: 1 });
      const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
      const NU = 24, NV = 16;
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
        const u = i / NU, v = j / NV, a = Math.PI * (0.55 + 0.9 * u);
        const r = 0.041 + 0.05 * v * v + 0.003 * Math.sin(u * Math.PI * 7) * v;
        pos.push(-0.0605 + Math.cos(a) * r - 0.01 * v, 0.008 - v * 0.2, 0.0015 + Math.sin(a) * r); uv.push(u, v);
      }
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, c = (i + 1) * (NV + 1) + j; idx.push(a, c, a + 1, c, c + 1, a + 1); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      b.add(g, capeM, 'root');
      b.add(b.taper(b.neckRing(0.008, 0.041, 0), 0.0028, 0.0028, { closed: true, radial: 6, seg: 50 }), b.M.metal('#f2b705', 0.3), 'root');
    } },
  { id: 'scarecrow', name: 'Burlap Scarecrow', blurb: 'Raffia hair and a patched hat', group: 'people',
    colors: [C('#b8935a'), C('#4f3b20'), C('#d3b57c')], pat: [P.BURLAP, 1.1, 0, 0], fabric: 'burlap',
    eyes: { kind: 'buttons', a: C('#141214'), b: C('#141214'), threadA: C('#d9c48f'), threadB: C('#d9c48f') }, shape: [1.0, 1.0, 1.02],
    dress(b) {
      const straw = b.M.felt('#e3c25e'), straw2 = b.M.felt('#c9a240');
      const list = [];
      for (let k = 0; k < 120; k++) {
        const a = (b.rnd() - 0.5) * Math.PI * 1.3, at = V(0.02 - Math.cos(a) * 0.045 + 0.02, 0.083 + b.rnd() * 0.01, Math.sin(a) * 0.065);
        const s = b.snap(at);
        list.push({ at: s, dir: s.n.clone().add(V(-0.3, -0.4, 0)), len: 0.016 + b.rnd() * 0.018, mat: b.rnd() < 0.5 ? straw : straw2 });
      }
      b.strands(list, straw, { r0: 0.0012, r1: 0.0008, radial: 3, gravity: 0.2, curl: 0.15 });
      // floppy hat with a patch
      const m = hatFrame(b, 0.045, 0.2), hatM = b.M.felt('#6d5130');
      const crown = b.lathe([[0, 0.034], [0.012, 0.033], [0.022, 0.028], [0.029, 0.016], [0.032, 0.0], [0.033, -0.004]], 36);
      const cp = crown.attributes.position;
      for (let i = 0; i < cp.count; i++) cp.setY(i, cp.getY(i) * (1 + 0.15 * Math.sin(cp.getX(i) * 200 + cp.getZ(i) * 120)));
      crown.computeVertexNormals();
      b.add(crown, hatM, 'jaw_upper', m);
      const brim = new THREE.RingGeometry(0.028, 0.07, 48, 2); brim.rotateX(-Math.PI / 2);
      const bp = brim.attributes.position;
      for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z); bp.setY(i, -0.25 * Math.max(0, r - 0.03) + 0.006 * Math.sin(Math.atan2(z, x) * 5) * (r - 0.028) / 0.04); }
      brim.computeVertexNormals();
      b.add(brim, b.M.cloth('#6d5130', { side: THREE.DoubleSide, sheen: 1 }), 'jaw_upper', m);
      const patch = new THREE.PlaneGeometry(0.014, 0.012);
      b.add(patch, b.M.cloth('#8a2a2a', { map: checkTex('#8a2a2a', '#26425e', [2, 2]) }), 'jaw_upper', m.clone().multiply(new THREE.Matrix4().makeRotationY(0.5)).multiply(new THREE.Matrix4().makeTranslation(0.008, 0.016, 0.0305)));
      b.add(b.taper(b.neckRing(0, 0.03, 0).map((q) => q.clone().sub(V(-0.0605, 0, 0.0015)).add(V(0, 0.005, 0))), 0.0022, 0.0022, { closed: true, radial: 6, seg: 40 }), b.M.cloth('#2f5a2a'), 'jaw_upper', m);
      // stitched smile at the mouth corners
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        const phi = s * (1.15 + k * 0.12), p = lipPoint(phi, 0.064), out = lipOut(phi);
        const g = new THREE.CapsuleGeometry(0.0006, 0.007, 2, 6);
        b.add(g, b.M.felt('#2a1c10'), 'jaw_upper', b.frame(p.addScaledVector(out, 0.002), out, 0, V(0, 1, 0)));
      }
    } },
  { id: 'hippie', name: 'Tie-Dye Hippie', blurb: 'Swirly tie-dye and a flower headband', group: 'people',
    colors: [C('#fffdf6'), C('#fffdf6'), C('#fffdf6')], pat: [P.TIEDYE, 0.1, 0, 0],
    eyes: { kind: 'custom' }, shape: [1.0, 1.0, 1.0],
    dress(b) {
      b.feltEyes({ iris: '#6a4a2a', scale: 0.85 });
      b.glasses({ r: 0.0134, color: '#d7b35a', lift: 0.0055, lens: b.M.glass('#ff8cc8', 0.4) });
      b.shell(headBand(0.054, 0.0042, 0.25), b.M.felt('#7a4c2a'), { offset: 0.0012 });
      const daisy = (center, petal) => {
        const grp = new THREE.Group();
        for (let i = 0; i < 9; i++) {
          const g = new THREE.SphereGeometry(0.0034, 10, 6); g.scale(1.6, 0.3, 0.7); g.translate(0.0055, 0, 0); g.rotateY(i / 9 * Math.PI * 2);
          grp.add(new THREE.Mesh(g, b.M.felt(petal)));
        }
        const c = new THREE.SphereGeometry(0.0032, 12, 8); c.scale(1, 0.5, 1); c.translate(0, 0.0008, 0);
        grp.add(new THREE.Mesh(c, b.M.felt(center)));
        return grp;
      };
      [[-0.05, '#ffffff'], [-0.025, '#ff7eb6'], [0, '#ffffff'], [0.025, '#ffd23f'], [0.05, '#ffffff']].forEach(([z, petal]) => {
        const s = b.snap(V(0.054 + 0.25 * 0.01, 0.12, z));
        b.put(daisy('#f2b705', petal), s, { lift: 0.0012 });
      });
    } },
  { id: 'robot', name: 'Velour Robot', blurb: 'Silver velour, bolts and an antenna', group: 'creatures',
    colors: [C('#b9bec8'), C('#8c929d'), C('#d3d7de')], pat: [P.HEATHER, 0.08, 0.05, 0], fabric: 'velour',
    eyes: { kind: 'custom' }, shape: [1.04, 0.98, 1.06],
    dress(b) {
      const steel = b.M.metal('#9aa1ab', 0.32), dark = b.M.metal('#4a4f57', 0.4);
      b.EYE.forEach((e) => {
        const m = b.frame(e.p, e.n, 0.0016);
        b.add(new THREE.BoxGeometry(0.021, 0.004, 0.021), steel, 'jaw_upper', m);
        b.add(new THREE.BoxGeometry(0.015, 0.0015, 0.015).translate(0, 0.0022, 0), b.M.glow('#3ff0ff', 2.2), 'jaw_upper', m);
      });
      const bolt = (at, bone) => {
        const s = b.snap(V(...at)), m = b.frame(s.p, s.n, 0.0004);
        b.add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.0012, 20), dark, bone || s.bone, m);
        b.add(new THREE.CylinderGeometry(0.0042, 0.0042, 0.003, 6).translate(0, 0.0018, 0), steel, bone || s.bone, m);
      };
      for (const s of [-1, 1]) { bolt([0.06, 0.08, s * 0.065]); bolt([-0.06, -0.02, s * 0.045]); bolt([-0.06, -0.07, s * 0.045]); }
      antenna(b, [0.055, 0.13, 0], '#ff3b3b', { len: 0.045, r: 0.0016, stem: steel, glow: true, tipR: 0.0055 });
      // a speaker grille across the snout
      for (let k = 0; k < 4; k++) {
        const s = b.snap(V(0.13 - k * 0.0, 0.09, 0)), y = 0.0 + k * 0.004;
        b.add(new THREE.CapsuleGeometry(0.0009, 0.016, 2, 8).rotateX(Math.PI / 2), dark, 'jaw_upper', b.frame(s.p.clone().add(V(-0.009 + k * 0.006, 0.0, 0)), s.n, 0.0008 + y * 0));
      }
    } },
  { id: 'butler', name: 'Herringbone Butler', blurb: 'Bow tie, wing collar and monocle', group: 'people',
    colors: [C('#55585e'), C('#35373c'), C('#7b7e85')], pat: [P.HERRING, 3, 5, 0],
    eyes: { kind: 'custom' }, shape: [1.04, 1.0, 0.98],
    dress(b) {
      b.feltEyes({ iris: '#3a3f4a', scale: 0.86 });
      brows(b, '#3b3b3d', { count: 8, len: 0.009 });
      mustache(b, '#4a4a4e', { count: 8, len: 0.016, r: 0.0014, droop: 0.1 });
      const e = b.EYE[1], gold = b.M.metal('#d9b44a', 0.22);
      const m = b.frame(e.p, e.n, 0.0055);
      b.add(new THREE.TorusGeometry(0.0128, 0.0011, 8, 40).rotateX(Math.PI / 2), gold, 'jaw_upper', m);
      b.add(new THREE.CircleGeometry(0.0126, 32).rotateX(-Math.PI / 2), b.M.glass('#ffffff', 0.18), 'jaw_upper', m);
      const c0 = V(0.0128 * -0.2, 0, 0.0126).applyMatrix4(m);
      b.add(b.taper([c0, c0.clone().add(V(-0.02, -0.012, 0.012)), c0.clone().add(V(-0.04, -0.03, 0.02))], 0.0005, 0.0005, { radial: 4, seg: 20 }), gold, 'jaw_upper');
      // white wing collar and a black bow tie
      b.shell((p) => Math.min(neckBand(-0.012, 0.006)(p) + 0.03, p.y + 0.012 + 0.02 * Math.max(0, p.x + 0.04), 0.006 - p.y), b.M.felt('#f6f4ee'), { offset: 0.0012 });
      const bow = b.flatShape([[0, 0], [0.013, 0.008], [0.015, 0], [0.013, -0.008], [0, 0], [-0.013, -0.008], [-0.015, 0], [-0.013, 0.008]], 0.0045, 0.0015);
      const silk = b.M.plastic('#121214', 0.35, 0.5);
      const at = V(-0.0215, -0.004, 0);
      b.add(bow, silk, 'root', new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(at.x, at.y, at.z));
      b.add(b.sphere(0.0034, at.clone().add(V(0.0022, 0, 0))), silk, 'root');
    } },
  { id: 'frog', name: 'Felt Frog Prince', blurb: 'Green felt and a golden crown', group: 'animals',
    colors: [C('#4caf4f'), C('#3b8f3e'), C('#9fd36b')], pat: [P.HEATHER, 0.05, 0.03, 0], fabric: 'felt',
    eyes: { kind: 'custom' }, shape: [0.98, 0.96, 1.08],
    dress(b) {
      b.EYE.forEach((e) => {
        const dome = new THREE.SphereGeometry(0.0145, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
        b.add(dome, b.M.felt('#4caf4f'), 'jaw_upper', b.frame(e.p, e.n, -0.002));
      });
      b.feltEyes({ iris: '#c7a11e', scale: 0.98, lift: 0.0118 });
      // crown
      const gold = b.M.metal('#e8c04a', 0.22);
      const m = hatFrame(b, 0.05, 0.1);
      const band = new THREE.CylinderGeometry(0.024, 0.026, 0.012, 60, 4, true);
      const bp = band.attributes.position;
      for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); if (y > 0.005) { const a = Math.atan2(bp.getZ(i), bp.getX(i)); bp.setY(i, y + 0.014 * Math.abs(Math.cos(a * 2.5)) ** 3); } }
      band.computeVertexNormals();
      band.translate(0, 0.006, 0);
      b.add(band, b.M.metal('#e8c04a', 0.22).clone(), 'jaw_upper', m);
      const gems = ['#d4262e', '#2a5bd4', '#d4262e', '#2a5bd4', '#d4262e'];
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        b.add(b.sphere(0.0028, V(Math.cos(a) * 0.0245, 0.026, Math.sin(a) * 0.0245)), gold, 'jaw_upper', m);
        b.add(b.sphere(0.0024, V(Math.cos(a + Math.PI / 5) * 0.026, 0.009, Math.sin(a + Math.PI / 5) * 0.026)), b.M.plastic(gems[i], 0.1, 1), 'jaw_upper', m);
      }
    } },
  { id: 'cat', name: 'Patchwork Quilt Cat', blurb: 'Scrap-square patches, whiskers, a tail', group: 'animals',
    colors: [C('#c4524b'), C('#4f7fb8'), C('#e6b84a'), C('#6aa452')], pat: [P.PATCH, 9, 0, 0],
    eyes: { kind: 'custom' }, ears: { kind: 'pointy', color: C('#c4524b'), inner: C('#f0b9b0') }, nose: { color: C('#f08aa0'), small: true }, shape: [0.98, 1.0, 1.02],
    dress(b) {
      b.feltEyes({ iris: '#4caf50', pupil: 'slit', scale: 0.95 });
      const wh = [];
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) wh.push({ at: { p: V(0.136, 0.072 + (k - 1) * 0.004, s * 0.022), n: V(0.3, 0, s), bone: 'jaw_upper' }, dir: V(0.15, (k - 1) * 0.25, s), len: 0.045 });
      b.strands(wh, b.M.plastic('#2a2a2a', 0.4, 0.3), { r0: 0.00055, r1: 0.0003, gravity: 0.1, bone: 'jaw_upper' });
      const tail = [V(-0.094, -0.05, 0), V(-0.115, -0.06, 0.004), V(-0.14, -0.05, 0.01), V(-0.155, -0.02, 0.006), V(-0.15, 0.01, -0.004), V(-0.138, 0.025, -0.01)];
      b.add(b.knitUV(b.taper(tail, 0.0085, 0.0055, { radial: 14, seg: 40 }), 16, 40), b.M.knit({ id: 'cat-tail', colors: [C('#c4524b'), C('#4f7fb8'), C('#e6b84a'), C('#6aa452')], pat: [P.PATCH, 5, 0, 0] }), 'root');
    } },
  { id: 'critter', name: 'Glow Yarn Night Critter', blurb: 'Dark sock with glowing eyes and stripes', group: 'creatures',
    colors: [C('#141a33'), C('#252e52'), C('#3dff9e')], pat: [P.GLOW, 16, 2, 0.15], fabric: 'glowknit',
    eyes: { kind: 'custom' }, ears: { kind: 'pointy', color: C('#151a30'), inner: C('#2a6b52') }, shape: [0.98, 1.04, 1.0],
    dress(b) {
      b.EYE.forEach((e) => {
        const g = new THREE.CylinderGeometry(0.0125, 0.0125, 0.0014, 32);
        b.add(g, b.M.glow('#d8ff4a', 1.4), 'jaw_upper', b.frame(e.p, e.n, 0.0002));
        const p = new THREE.CylinderGeometry(0.0045, 0.0045, 0.0012, 20); p.scale(0.55, 1, 1.3); p.translate(0.0015, 0.0008, 0);
        b.add(p, b.M.felt('#07080c'), 'jaw_upper', b.frame(e.p, e.n, 0.0004));
      });
      teeth(b, '#f4f2ea', { n: 2, span: 0.7, w: 0.006, h: 0.007 });
    } },
];

// Looks go live in batches of ten; raise this as each batch is finished.
const LIVE = 20;
export const MORE_PUPPETS = ALL_LOOKS.slice(0, LIVE);
