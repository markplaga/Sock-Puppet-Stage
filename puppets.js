// Sock puppet wardrobe: the catalog of puppets, their materials and add-ons, and the Actor that
// performs one puppet on the stage. Every puppet shares the one knitted sock model from Blender
// (puppet.json); each look changes the knit pattern and colors, the eyes, the head shape and extras
// such as felt ears, yarn hair or a pom-pom nose. Some looks add knitted parts modeled in Blender
// (the sock monkey's muzzle and ears, monkey.json), skinned to the same rig.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MORE_PUPPETS, MORE_PATTERNS_GLSL, fabricOf, makeFabricTextures, makeDresser } from './wardrobe.js';

const C = (hex) => new THREE.Color(hex);                         // sRGB hex, stored linear
const L = (r, g, b) => new THREE.Color().setRGB(r, g, b);        // linear values, as in the Blender scene

// pattern types used by the knit shader
const P = { BANDS: 0, STRIPES: 1, HEATHER: 2, ARGYLE: 3, RAINBOW: 4, DOTS: 5, TOE: 6, DOLL: 7 };

// ------------------------------------------------------------------ the catalog
// colors: [main, second, accent, extra]. pat: [type, a, b, c] (see knitPattern below).
// shape: [length, height, width] of the head and sleeve.
export const PUPPETS = [
  { id: 'teal', name: 'Teal Classic', blurb: 'Mismatched button eyes',
    colors: [L(0.006, 0.072, 0.080), L(0.62, 0.52, 0.36), L(0.40, 0.085, 0.035)], pat: [P.BANDS, 0, 0, 0],
    eyes: { kind: 'buttons', a: L(0.008, 0.008, 0.01), b: L(0.72, 0.60, 0.42), threadA: L(0.7, 0.62, 0.48), threadB: L(0.45, 0.03, 0.03) },
    shape: [1, 1, 1] },
  { id: 'candy', name: 'Candy Stripe', blurb: 'Googly eyes and yellow yarn hair',
    colors: [C('#b3121f'), C('#f2ebe0'), C('#f08aa0')], pat: [P.STRIPES, 6, 3, 1],
    eyes: { kind: 'googly' }, hair: { color: C('#f2c230'), loops: 16 },
    shape: [1.04, 1.0, 0.96] },
  { id: 'oatmeal', name: 'Oatmeal', blurb: 'Floppy felt ears and a pom-pom nose',
    colors: [C('#b9a587'), C('#6f5a43'), C('#e8dcc6')], pat: [P.HEATHER, 0.16, 0.12, 0],
    eyes: { kind: 'felt', iris: C('#4a3424') }, ears: { kind: 'floppy', color: C('#5b4030') }, nose: { color: C('#3a281c') },
    shape: [0.98, 1.02, 1.04] },
  { id: 'argyle', name: 'Professor Argyle', blurb: 'Long face and cream buttons',
    colors: [C('#1c2a4a'), C('#6b1d2a'), C('#d7b15a')], pat: [P.ARGYLE, 10, 14, 0.06],
    eyes: { kind: 'buttons', a: C('#efe3c8'), b: C('#efe3c8'), threadA: C('#1c2a4a'), threadB: C('#1c2a4a') },
    shape: [1.1, 0.97, 0.95] },
  { id: 'rainbow', name: 'Rainbow', blurb: 'Rainbow stripes and googly eyes',
    colors: [C('#ffffff'), C('#ffffff'), C('#ffffff')], pat: [P.RAINBOW, 5, 0, 0.02],
    eyes: { kind: 'googly' }, nose: { color: C('#e23b3b') },
    shape: [1.0, 1.0, 1.0] },
  { id: 'midnight', name: 'Midnight', blurb: 'Pointed ears and green felt eyes',
    colors: [C('#1d1c22'), C('#4a4752'), C('#2b2930')], pat: [P.HEATHER, 0.14, 0.1, 0],
    eyes: { kind: 'felt', iris: C('#4caf50') }, ears: { kind: 'pointy', color: C('#1b1a1f'), inner: C('#d98aa0') }, nose: { color: C('#e48aa4'), small: true },
    shape: [0.97, 1.0, 1.0] },
  { id: 'mustard', name: 'Mustard', blurb: 'Gray toe and red yarn hair',
    colors: [C('#d19a1e'), C('#8c8f94'), C('#b3261e')], pat: [P.TOE, 140, 128, 0],
    eyes: { kind: 'buttons', a: L(0.008, 0.008, 0.01), b: L(0.008, 0.008, 0.01), threadA: C('#f2ebe0'), threadB: C('#f2ebe0') },
    hair: { color: C('#b3261e'), loops: 20 },
    shape: [0.96, 1.05, 1.08] },
  { id: 'lilac', name: 'Lilac Dots', blurb: 'Polka dots and round ears',
    colors: [C('#9b86c4'), C('#f6f0fa'), C('#6c5a96')], pat: [P.DOTS, 10, 2.2, 0],
    eyes: { kind: 'googly' }, ears: { kind: 'round', color: C('#6c5a96'), inner: C('#f6f0fa') },
    shape: [1.0, 1.0, 1.02] },
  { id: 'monkey', name: 'Sock Monkey', blurb: 'Red heel lips and a stuffed muzzle',
    colors: [L(0.048, 0.028, 0.016), L(0.020, 0.012, 0.008), L(0.16, 0.12, 0.085)], pat: [P.HEATHER, 0.16, 0.10, 0],
    eyes: { kind: 'buttons', a: L(0.008, 0.008, 0.01), b: L(0.008, 0.008, 0.01), threadA: L(0.7, 0.64, 0.52), threadB: L(0.7, 0.64, 0.52) },
    // muzzle and ears modeled in Blender (tools/build_sock_monkey.py -> monkey.json), knit in these yarns
    extras: 'monkey', sheen: L(0.20, 0.13, 0.08),
    yarns: {
      MonkeyMuzzle: { colors: [L(0.74, 0.68, 0.56), L(0.60, 0.54, 0.43), L(0.86, 0.83, 0.76)], pat: [P.HEATHER, 0.18, 0.10, 0], sheen: L(0.8, 0.76, 0.7) },
      MonkeyLip: { colors: [L(0.36, 0.012, 0.016), L(0.22, 0.007, 0.010), L(0.36, 0.012, 0.016)], pat: [P.HEATHER, 0.15, 0, 0], sheen: L(0.6, 0.25, 0.22) },
    },
    shape: [1.0, 1.0, 1.0] },
  // rag dolls after Johnny Gruelle's own storybook drawings (Raggedy Ann Stories 1918, Raggedy Andy Stories 1920):
  // cream cloth face, black shoe-button eyes, red triangle nose, a mop of red yarn loops.
  // colors: [face, clothes, collar]. pat: [DOLL, face from row, collar from row, 1 = print dress, 2 = sailor collar]
  { id: 'ann', name: 'Raggedy Ann', blurb: 'Red yarn loops and a blue print dress',
    colors: [C('#efe1ca'), C('#2c5597'), C('#f7f3ec')], pat: [P.DOLL, 130, 114, 1], sheen: L(0.36, 0.34, 0.31),
    eyes: { kind: 'buttons', a: L(0.006, 0.006, 0.008), b: L(0.006, 0.006, 0.008), threadA: L(0.05, 0.05, 0.05), threadB: L(0.05, 0.05, 0.05) },
    nose: { kind: 'triangle', color: C('#b0141f') },
    hair: { style: 'mop', color: C('#7c0a08'), loops: 190, thick: 0.0021, len: [0.016, 0.028], sideLen: 0.9, droop: 1.3, region: [-0.01, 0.082, 0.072], sideBack: 0.02 },
    shape: [0.98, 1.02, 1.04] },
  { id: 'andy', name: 'Raggedy Andy', blurb: 'Sailor suit, sailor cap, red yarn mop',
    colors: [C('#efe1ca'), C('#1b315e'), C('#f7f3ec')], pat: [P.DOLL, 130, 114, 2], sheen: L(0.36, 0.34, 0.31),
    eyes: { kind: 'buttons', a: L(0.006, 0.006, 0.008), b: L(0.006, 0.006, 0.008), threadA: L(0.05, 0.05, 0.05), threadB: L(0.05, 0.05, 0.05) },
    nose: { kind: 'triangle', color: C('#b0141f') },
    hair: { style: 'mop', color: C('#7c0a08'), loops: 170, thick: 0.002, len: [0.010, 0.016], underCap: true, sideLen: 0.3, droop: 0.4, region: [0.0, 0.084, 0.08], sideBack: 0.01 },
    cap: { color: C('#f4f1ea'), band: C('#1b315e') },
    shape: [1.0, 1.0, 1.0] },
];
// thirty more looks, with their own fabrics and add-ons, live in wardrobe.js
for (const p of MORE_PUPPETS) if (!PUPPETS.some((q) => q.id === p.id)) PUPPETS.push(p);
export const puppetById = (id) => PUPPETS.find((p) => p.id === id) || PUPPETS[0];

// ------------------------------------------------------------------ knit shader
// Stitch coordinates: the sock's U runs around it (10 units = 80 stitches), V along it (8 stitch rows per unit).
const KNIT_FRAG_HEAD = (/* glsl */`
varying vec2 vKUv;
uniform sampler2D uKnitAO;
uniform vec3 uC0, uC1, uC2, uC3;
uniform vec4 uPat, uPat2;
uniform vec4 uSurf;          // x: knit relief, y: accent glow, z: sparkle, w: whole-cloth glow
float kAcc = 0.0, kRough = -1.0, kMetal = -1.0;   // set by a pattern: accent (glows), shine overrides
vec3 kNrm = vec3(0.0);       // per-stitch normal tilt (sequins)
vec2 kF;                     // stitch coordinates, not rounded
float kHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 kHue(float h) {
  vec3 c = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  c = 0.16 + 0.70 * c;
  return pow(c, vec3(2.2));
}
WARDROBE_PATTERNS
vec3 knitPattern(vec2 st) {
  float id = uPat.x, col = st.x, row = st.y;
  if (id > 7.5) return morePattern(st);          // wardrobe.js patterns, 8 and up
  if (id < 0.5) {                                   // bands: the original teal sock
    vec3 c = uC0;
    if (row >= 10.0 && row < 25.0) c = (row >= 16.0 && row < 19.0) ? uC2 : uC1;
    if (row >= 40.0 && row < 55.0) c = (row >= 46.0 && row < 49.0) ? uC2 : uC1;
    if (row >= 84.0 && row < 99.0) c = (row >= 90.0 && row < 93.0) ? uC2 : uC1;
    return c;
  }
  if (id < 1.5) {                                   // stripes: every a rows, b rows of the second color, accent row
    float m = mod(row, uPat.y);
    vec3 c = m < uPat.z ? uC1 : uC0;
    if (uPat.w > 0.5 && abs(m - uPat.z) < 0.5) { c = uC2; kAcc = 1.0; }
    return c;
  }
  if (id < 2.5) {                                   // heather: flecks of two other yarns
    float r = kHash(st);
    return r < uPat.y ? uC1 : (r < uPat.y + uPat.z ? uC2 : uC0);
  }
  if (id < 3.5) {                                   // argyle: diamonds a stitches wide, b rows tall, crossing lines
    vec2 a = (st + 0.5) / uPat.yz;
    float p = a.x + a.y, q = a.x - a.y;
    vec3 c = mod(floor(p) + floor(q), 2.0) < 1.0 ? uC0 : uC1;
    float lp = abs(fract(p + 0.5) - 0.5), lq = abs(fract(q + 0.5) - 0.5);
    if (min(lp, lq) < uPat.w) c = uC2;
    return c;
  }
  if (id < 4.5) {                                   // rainbow: a rows per color
    return kHue(fract(floor(row / uPat.y) / 6.0 + uPat.w));
  }
  if (id < 5.5) {                                   // dots: a stitch grid, b stitch radius
    vec2 g = st / uPat.y;
    float off = mod(floor(g.y), 2.0) * 0.5;
    vec2 f = (fract(vec2(g.x + off, g.y)) - 0.5) * uPat.y;
    return length(f) < uPat.z ? uC1 : uC0;
  }
  if (id > 6.5) {                                   // doll: face from row a, collar from row b, clothes below
    if (row >= uPat.y) return uC0;
    if (row >= uPat.z) {
      if (uPat.w > 1.5 && (abs(row - uPat.z - 1.0) < 0.5 || abs(row - uPat.z - 3.0) < 0.5)) return uC1;   // sailor stripes
      return uC2;
    }
    if (uPat.w > 0.5 && uPat.w < 1.5) {             // little print: a dot every 6 stitches, every 5 rows, staggered
      float sh = mod(floor(row / 5.0), 2.0) * 3.0;
      if (mod(row, 5.0) < 0.5 && mod(col + sh, 6.0) < 0.5) return uC2;
    }
    return uC1;
  }
  vec3 c = uC0;                                     // toe: contrast toe from row a, stripe from row b, cuff
  if (row >= uPat.y) c = uC1;
  if (row >= uPat.z && row < uPat.z + 3.0) c = uC2;
  if (row < 14.0) c = mod(row, 4.0) < 2.0 ? uC1 : uC2;
  return c;
}
vec3 knitColor(vec2 uv) {
  float vb = 1.0 - uv.y;                            // glTF stores V flipped
  vec3 kao = texture2D(uKnitAO, uv).rgb;            // r = cavity, g = per-stitch random, b = ply
  kF = vec2(uv.x * 8.0, vb * 8.0);
  vec3 c = knitPattern(floor(kF));
  c *= mix(1.0, (0.86 + 0.26 * kao.g) * (0.82 + 0.34 * kao.b) * kao.r, uSurf.x);
  return c;
}
`).replace('WARDROBE_PATTERNS', MORE_PATTERNS_GLSL);

// ------------------------------------------------------------------ the kit: materials and builders, made once the model loads
export function createPuppetKit({ base, renderer, tex, extras = {} }) {
  const { knitAO, knitNormal, feltNormal, fuzzTex } = tex;
  // knitted parts from extra Blender files, skinned to the same rig: kept as geometry + skin, bound per actor
  const extraParts = {};
  for (const [key, scn] of Object.entries(extras)) {
    if (!scn) continue;
    const list = [];
    scn.updateMatrixWorld(true);
    scn.traverse((o) => {
      if (o.isSkinnedMesh) list.push({ geometry: o.geometry, mat: o.material.name, joints: o.skeleton.bones.map((b) => b.name),
        inv: o.skeleton.boneInverses, bindMatrix: o.bindMatrix.clone() });
    });
    extraParts[key] = list;
  }
  // points on top of the head (model space, at rest) with the sock's own skin weights there: where a mop of yarn
  // hair is sewn on, so each loop moves with the knit under it when the mouth opens
  const headPoints = [];
  base.traverse((o) => {
    if (!o.isSkinnedMesh || o.material.name !== 'KnitWool' || headPoints.length) return;
    const { position: pos, normal: nor, skinIndex: si, skinWeight: sw } = o.geometry.attributes;
    for (let i = 0; i < pos.count; i += 2) {
      if (pos.getY(i) < 0.068 || pos.getX(i) < -0.02) continue;
      headPoints.push({ p: new THREE.Vector3().fromBufferAttribute(pos, i), n: new THREE.Vector3().fromBufferAttribute(nor, i).normalize(),
        si: [0, 1, 2, 3].map((k) => si.getComponent(i, k)), sw: [0, 1, 2, 3].map((k) => sw.getComponent(i, k)) });
    }
  });
  // fabrics (wardrobe.js): how the cloth reflects light and how long its fuzz is; plain knit by default
  const fabricTex = Object.assign({ fuzz: fuzzTex }, makeFabricTextures());

  function knitPatch(shader, u) {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vKUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvKUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + KNIT_FRAG_HEAD)
      .replace('#include <map_fragment>', 'diffuseColor.rgb = knitColor(vKUv);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (kRough >= 0.0) roughnessFactor = kRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (kMetal >= 0.0) metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + kNrm);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += kAcc * uC2 * uSurf.y + diffuseColor.rgb * uSurf.w;');
  }
  function knitUniforms(v) {
    const fab = fabricOf(v);
    return {
      uKnitAO: { value: knitAO },
      uC0: { value: v.colors[0] }, uC1: { value: v.colors[1] }, uC2: { value: v.colors[2] }, uC3: { value: v.colors[3] || v.colors[0] },
      uPat: { value: new THREE.Vector4(...v.pat) }, uPat2: { value: new THREE.Vector4(...(v.pat2 || [0, 0, 0, 0])) },
      uSurf: { value: new THREE.Vector4(fab.knit, fab.glow, fab.sparkle, fab.selfGlow) },
    };
  }
  function knitMaterial(v) {
    const fab = fabricOf(v);
    const nmap = fab.normal === 'knit' ? knitNormal : fab.normal === 'felt' ? feltNormal : null;
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: fab.rough, metalness: fab.metal, sheen: fab.sheen, sheenRoughness: fab.sheenRough, sheenColor: v.sheen || fab.sheenColor || L(0.75, 0.85, 0.9),
      specularIntensity: fab.spec, clearcoat: fab.clearcoat, clearcoatRoughness: fab.clearcoatRough,
      normalMap: nmap, normalScale: new THREE.Vector2(fab.normalScale, -fab.normalScale),
      transparent: fab.opacity < 1, opacity: fab.opacity,
    });
    const u = knitUniforms(v);
    m.onBeforeCompile = (s) => knitPatch(s, u);
    m.customProgramCacheKey = () => 'knit2';
    return m;
  }
  function fuzzMaterial(v, i) {
    const fz = fabricOf(v).fuzz;
    const f = (i + 1) / fz.layers;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, transparent: fabricOf(v).opacity < 1, opacity: fabricOf(v).opacity });
    const u = Object.assign(knitUniforms(v), { uFuzz: { value: fabricTex[fz.tex] || fuzzTex }, uShell: { value: fz.step * (i + 1) }, uCut: { value: fz.cut[0] + (fz.cut[1] - fz.cut[0]) * f },
      uFzScale: { value: new THREE.Vector2(fz.scale[0], fz.scale[1]) }, uDroop: { value: fz.droop * f * f }, uTip: { value: 1.05 + fz.tip * f } });
    m.onBeforeCompile = (s) => {
      knitPatch(s, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uShell, uDroop;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += normalize(objectNormal) * uShell;\ntransformed.y -= uDroop;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uFuzz;\nuniform float uCut, uTip;\nuniform vec2 uFzScale;')
        .replace('diffuseColor.rgb = knitColor(vKUv);',
          'float fz = texture2D(uFuzz, vKUv * uFzScale).r;\nif (fz < uCut) discard;\ndiffuseColor.rgb = knitColor(vKUv) * (uTip + 0.25 * fz);');
    };
    m.customProgramCacheKey = () => 'fuzz3_' + i;
    return m;
  }

  feltNormal.repeat.set(7, 7);
  const felt = (c, sheenC = new THREE.Color(0.8, 0.75, 0.7)) => new THREE.MeshPhysicalMaterial({
    color: c, roughness: 0.95, sheen: 1.0, sheenRoughness: 0.35, sheenColor: sheenC, specularIntensity: 0.2,
    normalMap: feltNormal, normalScale: new THREE.Vector2(0.5, -0.5) });
  const plastic = (c, rough, coat) => new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.06 });
  const yarn = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.88, sheen: 1.0, sheenRoughness: 0.45, sheenColor: c.clone().lerp(new THREE.Color(1, 1, 1), 0.5), specularIntensity: 0.2 });
  const shared = {
    MouthFelt: felt(L(0.17, 0.012, 0.018), L(0.6, 0.2, 0.22)),
    TongueFelt: felt(L(0.34, 0.045, 0.055), L(0.8, 0.35, 0.35)),
    white: plastic(L(0.85, 0.85, 0.83), 0.25, 0.6),
    black: plastic(L(0.006, 0.006, 0.008), 0.2, 0.8),
    dome: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false }),
    feltWhite: felt(L(0.78, 0.76, 0.70)),
    feltBlack: felt(L(0.01, 0.01, 0.012)),
  };

  // ---------------- where things sit on the head, in model space at rest (measured from puppet.json)
  const EYE = [
    { p: new THREE.Vector3(0.0993, 0.0988, -0.0327), n: new THREE.Vector3(0.205, 0.86, -0.467) },
    { p: new THREE.Vector3(0.0993, 0.0992, 0.0330), n: new THREE.Vector3(0.184, 0.869, 0.46) },
  ];
  const EAR = [
    { p: new THREE.Vector3(0.0595, 0.1050, -0.0398), n: new THREE.Vector3(0.102, 0.871, -0.481) },
    { p: new THREE.Vector3(0.0595, 0.1055, 0.0402), n: new THREE.Vector3(0.146, 0.883, 0.446) },
  ];
  const CROWN = { p: new THREE.Vector3(0.0726, 0.1114, 0), n: new THREE.Vector3(0.341, 0.94, 0.002) };
  const NOSE = { p: new THREE.Vector3(0.1412, 0.0767, 0), n: new THREE.Vector3(0.902, 0.432, -0.004) };

  // a frame on the surface: local +Y along the normal, local +X toward the front of the head (+x)
  function surfaceMatrix(p, n, lift = 0) {
    const y = n.clone().normalize();
    const x = new THREE.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    m.setPosition(p.clone().addScaledVector(y, lift));
    return m;
  }
  // attach a part (built in its surface frame) to a bone, given the bone's rest matrix in model space
  function attach(bone, boneRestInv, part, frame) {
    part.matrixAutoUpdate = true;
    const m = new THREE.Matrix4().multiplyMatrices(boneRestInv, frame);
    m.decompose(part.position, part.quaternion, part.scale);
    bone.add(part);
    part.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return part;
  }

  // ---------------- parts
  const googlyGeo = {
    base: new THREE.CylinderGeometry(0.0118, 0.0118, 0.0016, 40),
    pupil: new THREE.CylinderGeometry(0.0064, 0.0064, 0.0006, 32),
    dome: new THREE.SphereGeometry(0.0118, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
  };
  function googlyEye() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(googlyGeo.base, shared.white); base.position.y = 0.0008;
    const pupil = new THREE.Mesh(googlyGeo.pupil, shared.black); pupil.position.y = 0.0019;
    const dome = new THREE.Mesh(googlyGeo.dome, shared.dome); dome.position.y = 0.0016; dome.scale.y = 0.42; dome.castShadow = false;
    dome.renderOrder = 2;
    g.add(base, pupil, dome);
    g.userData.googly = { pupil, off: new THREE.Vector2(), vel: new THREE.Vector2(), max: 0.0118 - 0.0064 - 0.0004, lastPos: null, lastVel: null };
    return g;
  }
  const feltGeo = {
    white: new THREE.CylinderGeometry(0.0108, 0.0108, 0.0012, 36),
    iris: new THREE.CylinderGeometry(0.0062, 0.0062, 0.0008, 32),
    pupil: new THREE.CylinderGeometry(0.0032, 0.0032, 0.0006, 24),
    glint: new THREE.CylinderGeometry(0.0013, 0.0013, 0.0004, 16),
  };
  function feltEye(iris, side) {
    const g = new THREE.Group();
    const w = new THREE.Mesh(feltGeo.white, shared.feltWhite); w.position.y = 0.0006;
    const i = new THREE.Mesh(feltGeo.iris, felt(iris)); i.position.set(0.0022, 0.0014, 0);
    const p = new THREE.Mesh(feltGeo.pupil, shared.feltBlack); p.position.set(0.0024, 0.0019, 0);
    const gl = new THREE.Mesh(feltGeo.glint, shared.feltWhite); gl.position.set(0.0040, 0.0023, -0.0016 * side);
    g.add(w, i, p, gl);
    return g;
  }
  const earGeoCache = {};
  function earGeo(kind) {
    if (earGeoCache[kind]) return earGeoCache[kind];
    const s = new THREE.Shape();
    if (kind === 'pointy') {
      s.moveTo(-0.014, 0); s.quadraticCurveTo(-0.010, 0.020, 0.0, 0.031); s.quadraticCurveTo(0.010, 0.020, 0.014, 0); s.closePath();
    } else if (kind === 'round') {
      s.absellipse(0, 0.0105, 0.0135, 0.0125, 0, Math.PI * 2, false);
    } else {   // floppy: a long rounded flap hanging from y = 0
      s.moveTo(-0.010, 0); s.bezierCurveTo(-0.016, -0.02, -0.014, -0.05, 0.0, -0.056); s.bezierCurveTo(0.014, -0.05, 0.016, -0.02, 0.010, 0); s.closePath();
    }
    return (earGeoCache[kind] = new THREE.ExtrudeGeometry(s, { depth: 0.0016, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0006, bevelSegments: 2, curveSegments: 18 }));
  }
  function ear(spec, side) {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(earGeo(spec.kind), felt(spec.color));
    outer.position.z = -0.0008;
    g.add(outer);
    if (spec.inner && spec.kind !== 'floppy') {
      const inner = new THREE.Mesh(earGeo(spec.kind), felt(spec.inner));
      inner.scale.set(0.62, 0.62, 0.5); inner.position.set(0, spec.kind === 'round' ? 0.004 : 0.003, 0.0012);
      g.add(inner);
    }
    // the shape is drawn in X/Y with its thickness along Z; stand it on the head (Y up), facing forward (+X)
    const holder = new THREE.Group();
    g.rotation.y = -Math.PI / 2;          // shape face now looks along +X, toward the front
    if (spec.kind === 'floppy') {
      // hinge at the top of the head, flap hangs down the side, a little away from it
      holder.add(g);
      holder.rotation.x = -side * 0.95;   // hang the flap down and out over the side of the head
      holder.position.y = 0.001;
    } else {
      holder.add(g);
      holder.rotation.x = -side * 0.3;    // stand a little more upright than the head's curve
      holder.rotation.z = 0.22;           // lean back
    }
    return holder;
  }
  function yarnHair(spec, rnd) {
    const g = new THREE.Group();
    const mat = yarn(spec.color);
    for (let i = 0; i < spec.loops; i++) {
      const a = rnd() * Math.PI * 2, r0 = 0.002 + rnd() * 0.009;
      const sx = Math.cos(a) * r0 * 1.4, sz = Math.sin(a) * r0;
      const h = 0.018 + rnd() * 0.016, lean = (rnd() - 0.5) * 0.02;
      const dirx = Math.cos(a) * 0.012 + lean, dirz = Math.sin(a) * 0.012;
      const pts = [
        new THREE.Vector3(sx, 0, sz),
        new THREE.Vector3(sx + dirx * 0.6, h * 0.65, sz + dirz * 0.6),
        new THREE.Vector3(sx + dirx * 1.0 + 0.003, h, sz + dirz * 1.0),
        new THREE.Vector3(sx + dirx * 0.7 + 0.006, h * 0.75, sz + dirz * 0.7 + 0.003),
        new THREE.Vector3(sx + 0.003, 0, sz + 0.002),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.0017, 7, false), mat);
      g.add(tube);
    }
    return g;
  }
  function pomPom(spec) {
    const r = spec.small ? 0.0055 : 0.0085;
    const geo = new THREE.IcosahedronGeometry(r, 4);
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = Math.sin(v.x * 2100) * Math.sin(v.y * 1900 + 1.3) * Math.sin(v.z * 2300 + 0.7);
      v.multiplyScalar(1 + 0.07 * n);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, felt(spec.color, spec.color.clone().lerp(new THREE.Color(1, 1, 1), 0.6)));
    m.position.y = r * 0.7;
    const g = new THREE.Group(); g.add(m);
    return g;
  }

  // where Raggedy Andy's cap sits, and the doll's triangle nose
  const CAP = { p: new THREE.Vector3(0.046, 0.111, 0.006), n: new THREE.Vector3(0.06, 1, 0.12) };
  const TRI_NOSE = { p: new THREE.Vector3(0.1275, 0.0935, 0), n: new THREE.Vector3(0.62, 0.79, 0) };
  // a rag doll's mop: yarn loops sewn all over the back and top of the head; on the sides they hang down
  function mopHairGeometry(spec, rnd) {
    // on top of the head the loops reach up to just behind the eyes; on the sides they stay further back, clear of the face
    const cand = headPoints.filter((a) => a.p.x >= spec.region[0] && a.p.y >= spec.region[2]
      && a.p.x <= spec.region[1] - (a.n.y > 0.8 ? 0 : spec.sideBack || 0) && EYE.every((e) => a.p.distanceTo(e.p) > 0.018)
      && !(spec.underCap && a.p.distanceTo(CAP.p) < 0.019));
    if (!cand.length) return null;
    const down = new THREE.Vector3(0, -1, 0), geos = [];
    for (let i = 0; i < spec.loops; i++) {
      const a = cand[Math.floor(rnd() * cand.length)];
      const side = THREE.MathUtils.clamp(1 - a.n.y, 0, 1);          // 0 on top of the head, 1 on its side
      const L = (spec.len[0] + rnd() * (spec.len[1] - spec.len[0])) * (1 + spec.sideLen * side);
      const sag = spec.droop * side * L;
      const t = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
      t.addScaledVector(a.n, -t.dot(a.n)).normalize().multiplyScalar(0.004 + rnd() * 0.003);
      const lean = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(0.35 * L);
      const P = (f, w, g) => a.p.clone().addScaledVector(a.n, f * L).addScaledVector(t, w).addScaledVector(down, g * sag).addScaledVector(lean, f);
      const pts = [P(-0.06, 0, 0), P(0.5, -0.2, 0.3), P(0.92, 0.35, 0.8), P(1.0, 1.05, 1.0), P(0.62, 1.55, 0.7), P(-0.06, 1.2, 0)];
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, spec.thick || 0.0018, 6, false);
      const n = tube.attributes.position.count;
      tube.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n }, () => a.si).flat(), 4));
      tube.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => a.sw).flat(), 4));
      geos.push(tube);
    }
    const g = mergeGeometries(geos);
    geos.forEach((x) => x.dispose());
    return g;
  }
  // a stiff part sewn onto the head at a point: baked into model space and skinned like the knit under that point,
  // so it rides the sock exactly when the mouth opens
  function sewOn(group, frame, km, parent) {
    let best = headPoints[0], d = Infinity;
    const at = new THREE.Vector3().setFromMatrixPosition(frame);
    for (const h of headPoints) { const dd = h.p.distanceToSquared(at); if (dd < d) { d = dd; best = h; } }
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(frame, o.matrixWorld));
      const n = g.attributes.position.count;
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n }, () => best.si).flat(), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => best.sw).flat(), 4));
      const sm = new THREE.SkinnedMesh(g, o.material);
      sm.bind(km.skeleton, km.bindMatrix);
      sm.frustumCulled = false; sm.castShadow = true; sm.receiveShadow = true;
      parent.add(sm);
    });
  }

  // a red felt triangle, point toward the eyes
  let triGeo = null;
  function triangleNose(spec) {
    if (!triGeo) {
      const s = new THREE.Shape(), h = 0.017, w = 0.018;
      s.moveTo(-0.62 * h, 0); s.lineTo(0.38 * h, w / 2); s.lineTo(0.38 * h, -w / 2); s.closePath();
      triGeo = new THREE.ExtrudeGeometry(s, { depth: 0.0014, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0007, bevelSegments: 2 });
    }
    const m = new THREE.Mesh(triGeo, felt(spec.color, spec.color.clone().lerp(new THREE.Color(1, 1, 1), 0.2)));
    m.rotation.x = -Math.PI / 2;          // shape plane onto the head, thickness out along the normal
    m.position.y = 0.0003;
    const g = new THREE.Group(); g.add(m);
    return g;
  }
  // a little white sailor cap with a rolled brim, worn tipped back and to one side
  let capGeo = null;
  function sailorCap(spec) {
    if (!capGeo) {
      const prof = [[0.0185, -0.002], [0.0225, 0.0005], [0.0242, 0.004], [0.0236, 0.0072], [0.0212, 0.0085], [0.0196, 0.0078],
        [0.0192, 0.011], [0.0182, 0.0165], [0.0150, 0.0205], [0.0090, 0.0225], [0.0, 0.023]].map(([r, y]) => new THREE.Vector2(r, y));
      capGeo = {
        cap: new THREE.LatheGeometry(prof, 48),
        band: new THREE.TorusGeometry(0.0194, 0.0011, 8, 48),
      };
    }
    const cloth = felt(spec.color);
    cloth.side = THREE.DoubleSide;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(capGeo.cap, cloth));
    const band = new THREE.Mesh(capGeo.band, felt(spec.band)); band.rotation.x = Math.PI / 2; band.position.y = 0.0098;
    g.add(band);
    const tip = new THREE.Group(); tip.add(g);
    g.rotation.set(0.42, 0, 0.2);          // tipped back and over to one side
    g.position.y = -0.0035;
    g.scale.setScalar(1.0);
    return tip;
  }
  // the wardrobe's tailor: builds each look's add-ons once, then dresses every actor wearing it
  const baseKnit = (() => { let m = null; base.traverse((o) => { if (!m && o.isSkinnedMesh && o.material.name === 'KnitWool') m = o; }); return m; })();
  const dresser = makeDresser({ THREE, knitMesh: baseKnit, felt, plastic, yarn, knitMaterial, fuzzMaterial, googlyEye, feltEye, ear, pomPom, shared, EYE, EAR, CROWN, NOSE });

  // ---------------- per-look materials, made once and shared by every actor wearing that look
  const looks = new Map();
  function look(v) {
    if (looks.has(v.id)) return looks.get(v.id);
    const k = {
      knit: knitMaterial(v),
      fuzz: Array.from({ length: fabricOf(v).fuzz.layers }, (_, i) => fuzzMaterial(v, i)),
    };
    for (const [name, y] of Object.entries(v.yarns || {})) {
      k[name] = knitMaterial(y);
      k[name + '_fuzz'] = Array.from({ length: fabricOf(y).fuzz.layers }, (_, i) => fuzzMaterial(y, i));
    }
    if (v.hair && v.hair.style === 'mop') {
      let seed = 7; for (const ch of v.id) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
      const rnd = () => ((seed = (seed * 16807 + 1) % 2147483647) / 2147483647);
      k.hairGeo = mopHairGeometry(v.hair, rnd);
      k.hairMat = new THREE.MeshPhysicalMaterial({ color: v.hair.color, roughness: 0.92, sheen: 0.6, sheenRoughness: 0.5,
        sheenColor: v.hair.color.clone().multiplyScalar(2.2), specularIntensity: 0.15 });
    }
    if (v.eyes.kind === 'buttons') {
      k.ButtonBlack = plastic(v.eyes.a, 0.22, 0.8);
      k.ButtonCream = plastic(v.eyes.b, 0.3, 0.5);
      k.ThreadCream = felt(v.eyes.threadA);
      k.ThreadRed = felt(v.eyes.threadB);
    }
    looks.set(v.id, k);
    return k;
  }

  // ------------------------------------------------------------------ one puppet on the stage
  const OPEN_MAX = THREE.MathUtils.degToRad(48);
  const AXIS_Z = new THREE.Vector3(0, 0, 1), qTmp = new THREE.Quaternion();
  const vTmp = new THREE.Vector3(), qW = new THREE.Quaternion();

  class Actor {
    constructor(variantId) {
      this.hand = new THREE.Group();     // follows the hand across the stage
      this.yawG = new THREE.Group();     // turns about the forearm
      this.nodG = new THREE.Group();     // nods about the wrist bend
      this.hand.add(this.yawG); this.yawG.add(this.nodG);
      this.nodG.position.set(0.06, 0, 0); // the model's forearm axis sits at x = -0.06
      // targets (set by controls or the network) and smoothed values
      this.S = { facing: 0.5, facingT: 0.5, mouth: 0, mouthT: 0, x: 0, y: 0, xT: 0, yT: 0, nod: 0, nodT: 0, handActive: false, slot: 0, slotT: 0, range: 0.2, rangeT: 0.2, enter: 0 };
      this.phase = Math.random() * 10;
      this.googlies = [];
      this.variant = null;
      this.setVariant(variantId);
    }
    setVariant(id) {
      const v = puppetById(id);
      if (this.variant && this.variant.id === v.id) return;
      if (this.model) this.nodG.remove(this.model);
      this.variant = v;
      const k = look(v);
      const model = SkeletonUtils.clone(base);
      let jawUp = null, jawLo = null;
      const knitMeshes = [];
      model.traverse((o) => {
        if (o.isBone && o.name === 'jaw_upper') jawUp = o;
        if (o.isBone && o.name === 'jaw_lower') jawLo = o;
        if (o.isMesh) {
          const name = o.material.name;
          if (name === 'KnitWool') { o.material = k.knit; knitMeshes.push(o); }
          else if (shared[name]) o.material = shared[name];
          else if (k[name]) o.material = k[name];
          o.castShadow = true; o.receiveShadow = true;
          o.frustumCulled = false;      // skinned bounds move with the jaw
          if (/^(ButtonEye|Thread)/.test(o.name) && v.eyes.kind !== 'buttons') o.visible = false;
        }
      });
      for (const km of knitMeshes) {
        for (let i = 0; i < k.fuzz.length; i++) {
          const shell = new THREE.SkinnedMesh(km.geometry, k.fuzz[i]);
          shell.bind(km.skeleton, km.bindMatrix);
          shell.frustumCulled = false; shell.castShadow = false; shell.receiveShadow = true;
          km.parent.add(shell);
        }
      }
      // knitted parts from an extra Blender file: bind to this puppet's own bones, beside the sock
      if (v.extras && extraParts[v.extras] && knitMeshes.length) {
        const boneBy = {};
        model.traverse((o) => { if (o.isBone) boneBy[o.name] = o; });
        const host = knitMeshes[0].parent;
        for (const part of extraParts[v.extras]) {
          if (!part.joints.every((n) => boneBy[n])) continue;
          const skel = new THREE.Skeleton(part.joints.map((n) => boneBy[n]), part.inv);
          const yarn = part.mat === 'KnitWool' ? { m: k.knit, fuzz: k.fuzz } : { m: k[part.mat], fuzz: k[part.mat + '_fuzz'] };
          if (!yarn.m) continue;
          const mk = (mat, shell) => {
            const sm = new THREE.SkinnedMesh(part.geometry, mat);
            sm.bind(skel, part.bindMatrix);
            sm.frustumCulled = false; sm.castShadow = !shell; sm.receiveShadow = true;
            host.add(sm);
          };
          mk(yarn.m, false);
          for (const f of yarn.fuzz || []) mk(f, true);
        }
      }
      // extras ride on the upper jaw; place them using the rest pose
      model.updateMatrixWorld(true);
      const upInv = jawUp.matrixWorld.clone().invert();
      this.googlies = [];
      let seed = 0; for (const ch of v.id) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
      const rnd = () => ((seed = (seed * 16807 + 1) % 2147483647) / 2147483647);
      EYE.forEach((e, i) => {
        const side = i === 0 ? -1 : 1;
        if (v.eyes.kind === 'googly') this.googlies.push(attach(jawUp, upInv, googlyEye(), surfaceMatrix(e.p, e.n, -0.0006)));
        if (v.eyes.kind === 'felt') attach(jawUp, upInv, feltEye(v.eyes.iris, side), surfaceMatrix(e.p, e.n, -0.0003));
      });
      if (v.ears) EAR.forEach((e, i) => attach(jawUp, upInv, ear(v.ears, i === 0 ? -1 : 1), surfaceMatrix(e.p, e.n, -0.0012)));
      if (v.hair && v.hair.style === 'mop' && k.hairGeo && knitMeshes.length) {
        const km = knitMeshes[0], sm = new THREE.SkinnedMesh(k.hairGeo, k.hairMat);
        sm.bind(km.skeleton, km.bindMatrix);
        sm.frustumCulled = false; sm.castShadow = true; sm.receiveShadow = true;
        km.parent.add(sm);
      } else if (v.hair && v.hair.style !== 'mop') attach(jawUp, upInv, yarnHair(v.hair, rnd), surfaceMatrix(CROWN.p, CROWN.n, -0.0015));
      if (v.cap && knitMeshes.length) sewOn(sailorCap(v.cap), surfaceMatrix(CAP.p, CAP.n), knitMeshes[0], knitMeshes[0].parent);
      if (v.nose && v.nose.kind === 'triangle') attach(jawUp, upInv, triangleNose(v.nose), surfaceMatrix(TRI_NOSE.p, TRI_NOSE.n, -0.0004));
      else if (v.nose) attach(jawUp, upInv, pomPom(v.nose), surfaceMatrix(NOSE.p, NOSE.n, -0.002));
      // the wardrobe's add-ons: hats, glasses, hair, teeth, collars, capes and their own eyes
      if (v.dress && knitMeshes.length) {
        const bones = {};
        model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
        this.googlies.push(...dresser.dress(v, { bones, knitMesh: knitMeshes[0], attach }));
      }

      model.scale.set(v.shape[0], v.shape[1], v.shape[2]);
      this.model = model; this.jawUp = jawUp; this.jawLo = jawLo;
      this.upRest = jawUp.quaternion.clone(); this.loRest = jawLo.quaternion.clone();
      for (const gE of this.googlies) gE.userData.googly.lastPos = null;
      this.nodG.add(model);
    }
    // dt seconds, t clock time, idle: add breathing and sway when no hand drives it
    update(dt, t) {
      const S = this.S, damp = (c, tg, r) => tg + (c - tg) * Math.exp(-r * dt);
      S.mouth = damp(S.mouth, S.mouthT, S.handActive ? 22 : 18);
      S.facing = damp(S.facing, S.facingT, S.handActive ? 9 : 6);
      S.x = damp(S.x, S.xT, 8); S.y = damp(S.y, S.yT, 8);
      S.nod = damp(S.nod, S.nodT, 6);
      S.slot = damp(S.slot, S.slotT, 3); S.range = damp(S.range, S.rangeT, 3);
      S.enter = damp(S.enter, 1, 2.2);
      const tt = t + this.phase;
      const idle = !S.handActive;
      const bob = idle ? 0.004 * Math.sin(tt * 1.7) + 0.002 * Math.sin(tt * 0.63) : 0;
      // S.x and S.y are -1..1 within this puppet's space on the stage
      const px = S.slot + S.x * S.range;
      const py = S.y >= 0 ? S.y * 0.04 : S.y * 0.07;
      const rise = (1 - S.enter) * -0.32;    // pops up from below the playboard when it arrives
      this.hand.position.set(px, py + bob + rise, 0);
      this.hand.rotation.z = (idle ? 0.025 * Math.sin(tt * 0.9) : 0) - (S.x - S.xT) * S.range * 0.6;
      this.yawG.rotation.y = -Math.PI / 2 + S.facing * Math.PI / 2;
      this.nodG.rotation.z = -0.12 + S.nod + 0.10 * S.mouth;
      const a = S.mouth * OPEN_MAX;
      this.jawUp.quaternion.copy(this.upRest).premultiply(qTmp.setFromAxisAngle(AXIS_Z, 0.42 * a));
      this.jawLo.quaternion.copy(this.loRest).premultiply(qTmp.setFromAxisAngle(AXIS_Z, -0.58 * a));
      if (this.googlies.length) this.updateGooglies(dt);
    }
    // googly pupils: pulled by gravity, flung by the head moving, rattle inside the rim
    updateGooglies(dt) {
      if (dt <= 0) return;
      for (const gE of this.googlies) {
        const G = gE.userData.googly;
        gE.updateWorldMatrix(true, false);
        const pos = vTmp.setFromMatrixPosition(gE.matrixWorld).clone();
        let acc = new THREE.Vector3(0, -9.8, 0);
        if (G.lastPos) {
          const vel = pos.clone().sub(G.lastPos).divideScalar(dt);
          if (G.lastVel) acc.sub(vel.clone().sub(G.lastVel).divideScalar(dt).clampLength(0, 60));
          G.lastVel = vel;
        }
        G.lastPos = pos;
        gE.getWorldQuaternion(qW).invert();
        acc.applyQuaternion(qW);                      // into the eye's frame: X and Z lie in the eye's face
        G.vel.x += acc.x * dt * 0.06; G.vel.y += acc.z * dt * 0.06;
        G.vel.multiplyScalar(Math.exp(-2.5 * dt));
        G.off.addScaledVector(G.vel, dt);
        const l = G.off.length();
        if (l > G.max) {                              // bounce off the rim
          const n = G.off.clone().divideScalar(l);
          G.off.copy(n).multiplyScalar(G.max);
          const vn = G.vel.dot(n);
          if (vn > 0) G.vel.addScaledVector(n, -1.5 * vn);
        }
        G.pupil.position.x = G.off.x; G.pupil.position.z = G.off.y;
      }
    }
    dispose() { /* geometry and materials are shared; nothing to free per actor */ }
  }

  return { Actor, PUPPETS, look };
}
