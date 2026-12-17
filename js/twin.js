// Digital twin — built on the supplied concept model (mansoura-digital-twin.html / mansoura-plant.glb).
// Original geometry is preserved; additions from the BOQ: secondary CHW pumps (Item 4), make-up pumps (Item 6),
// air separators (Item 14), automatic expansion tanks (Item 11), condenser & distribution piping, and
// two fans per tower (8 tower-fan VFDs for 4 towers, Item 148). Geometry remains approximate (CAD unverified).
import * as T from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const STATUS_HEX = { run: 0x0aac23, standby: 0x6f8797, avail: 0x6f8797, warn: 0xfbb315, maint: 0xf18a59, blocked: 0xf18a59, fault: 0xdc3c3d };
export const FLOW_COLORS = { chws: '#338ced', chwr: '#00a888', cwh: '#e76624', cwc: '#d28e05', mk: '#9fd8ef' };

function buildPlant() {
  const root = new T.Group(); root.name = 'Mansoura_Cooling_Plant';
  const assets = [], fans = {}, spinners = {}, rings = {};
  const mat = (c, m = .35, r = .45) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
  const silver = mat(0xb4c4cf, .8, .3), blue = mat(0x204f76, .55, .35), dark = mat(0x172c39, .5, .55), concrete = mat(0x909a9f, .05, .88), rail = mat(0xd6e2e5, .85, .28), yellow = mat(0xe4b64c, .25, .5), panel = mat(0x7793a3, .7, .4), insul = mat(0xc9d3da, .6, .38), green = mat(0x2e6d5a, .4, .45), cw = mat(0x8a99a3, .75, .35);
  function mesh(g, geo, m, x, y, z, name = '') { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.name = name; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; }
  const box = (g, x, y, z, w, h, d, m, name) => mesh(g, new T.BoxGeometry(w, h, d), m, x, y, z, name);
  function cyl(g, a, b, r, m, name = '') { a = new T.Vector3(...a); b = new T.Vector3(...b); const d = b.clone().sub(a); const o = mesh(g, new T.CylinderGeometry(r, r, d.length(), 20), m, ...a.clone().add(b).multiplyScalar(.5).toArray(), name); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); return o; }
  function pipe(g, pts, r = .16, m = silver) { for (let i = 1; i < pts.length; i++) { cyl(g, pts[i - 1], pts[i], r, m, 'Pipe'); if (i < pts.length - 1) mesh(g, new T.SphereGeometry(r, 12, 8), m, ...pts[i], 'Elbow'); } }
  function flange(g, a, b, r) { const mid = new T.Vector3(...a).lerp(new T.Vector3(...b), .5), v = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize().multiplyScalar(.07); cyl(g, mid.clone().sub(v).toArray(), mid.clone().add(v).toArray(), r * 1.35, silver, 'Flange'); }
  function asset(id, type, x, z, data, ringR) {
    const g = new T.Group(); g.name = id; g.position.set(x, 0, z); g.userData = { id, type, ...data }; root.add(g); assets.push(g);
    const ring = new T.Mesh(new T.RingGeometry(ringR - .22, ringR, 56), new T.MeshBasicMaterial({ color: 0x6f8797, transparent: true, opacity: .5, side: T.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .05; ring.name = 'status_ring'; g.add(ring); rings[id] = ring; return g;
  }
  box(root, 0, -.3, 4, 70, .6, 58, concrete, 'Concrete_site');

  for (let i = 0; i < 4; i++) {
    const x = -21 + i * 14;
    const g = asset('CH-' + (i + 1), 'chiller', x, 8, { sub: 'chiller' }, 6.4);
    box(g, 0, .25, 0, 10, .5, 6.5, concrete, 'Chiller_plinth');
    for (const z of [-1.5, 1.5]) { cyl(g, [-3.8, 2, z], [3.8, 2, z], 1.05, blue, 'Shell_and_tube_vessel'); for (const xx of [-3.9, 3.9]) { cyl(g, [xx - .08, 2, z], [xx + .08, 2, z], 1.15, silver, 'Bolted_endplate'); for (let j = 0; j < 12; j++) { const a = j * Math.PI / 6; box(g, xx, 2 + Math.cos(a) * .98, z + Math.sin(a) * .98, .2, .1, .1, dark, 'Bolt'); } } for (const xx of [-2.7, 2.7]) box(g, xx, .9, z, .5, 1.2, 1.4, dark, 'Saddle'); }
    cyl(g, [-1, 4, 0], [1, 4, 0], 1.05, silver, 'Centrifugal_compressor'); cyl(g, [-2.3, 4, 0], [-1, 4, 0], .68, blue, 'Compressor_motor'); pipe(g, [[1, 4, 0], [2, 4, 0], [2, 2, 1.5]], .35); box(g, 2.5, 3.9, -1.4, 1.5, 1.8, .7, panel, 'Control_cabinet'); box(g, 2.5, 4.1, -1.77, .9, .65, .04, dark, 'Display');
    for (const s of [-1, 1]) { const zz = s * 1.5; pipe(g, [[-3.8, 2, zz], [-5, 2, zz], [-5, 5.8, zz], [-5, 5.8, zz + s * 2]], .28, insul); flange(g, [-5, 3, zz], [-5, 3.4, zz], .28); }
    g.userData.labelPosition = [0, 5.6, 0];

    const ct = asset('CT-' + (i + 1), 'tower', x, -12, { sub: 'tower' }, 7.6);
    box(ct, 0, .25, 0, 11.8, .5, 8.2, concrete, 'Tower_plinth'); for (const xx of [-4.7, 4.7]) for (const zz of [-2.8, 2.8]) box(ct, xx, 1, zz, .35, 1.7, .35, dark, 'Support'); box(ct, 0, 1.4, 0, 11.03, 1.2, 7.43, panel, 'Basin'); box(ct, 0, 4, 0, 11.03, 4.2, 7.43, silver, 'Galvanized_casing');
    for (const s of [-1, 1]) { box(ct, 0, 3.8, s * 3.73, 10.4, 3, .08, dark, 'Air_intake'); for (let hh = 2.4; hh < 5.3; hh += .22) box(ct, 0, hh, s * 3.81, 10.4, .055, .14, panel, 'Louver'); }
    fans[ct.name] = [];
    for (const fx of [-2.75, 2.75]) {
      cyl(ct, [fx, 6, 0], [fx, 6.6, 0], 2.05, silver, 'Axial_fan_stack'); cyl(ct, [fx, 6.6, 0], [fx, 6.64, 0], 1.9, dark, 'Fan_well');
      const fan = new T.Group(); fan.position.set(fx, 6.68, 0); ct.add(fan); fans[ct.name].push(fan);
      mesh(fan, new T.CylinderGeometry(.3, .3, .16, 16), silver, 0, .06, 0, 'Fan_hub');
      for (let j = 0; j < 6; j++) { const a = j * Math.PI / 3; const blade = box(fan, Math.cos(a) * .95, 0, Math.sin(a) * .95, 1.65, .07, .34, panel, 'Fan_blade'); blade.rotation.y = -a + .25; }
      for (const rr of [.8, 1.35, 1.85]) { const ring = mesh(ct, new T.TorusGeometry(rr, .018, 5, 48), rail, fx, 6.85, 0, 'Fan_guard'); ring.rotation.x = Math.PI / 2; }
    }
    for (const xx of [-5.4, 5.4]) for (const zz of [-3.6, 3.6]) cyl(ct, [xx, 6.1, zz], [xx, 7.3, zz], .035, rail, 'Guard_post'); for (const zz of [-3.6, 3.6]) for (const hh of [6.7, 7.3]) cyl(ct, [-5.4, hh, zz], [5.4, hh, zz], .035, rail, 'Safety_handrail'); for (const xx of [-5.4, 5.4]) for (const hh of [6.7, 7.3]) cyl(ct, [xx, hh, -3.6], [xx, hh, 3.6], .035, rail, 'Safety_handrail');
    for (const xx of [4.5, 5.1]) cyl(ct, [xx, .6, 3.95], [xx, 7.3, 3.95], .035, rail, 'Ladder'); for (let hh = .8; hh < 7.3; hh += .3) cyl(ct, [4.5, hh, 3.95], [5.1, hh, 3.95], .025, rail, 'Ladder_rung');
    pipe(ct, [[-2, 1.5, 3.7], [-2, 1.5, 5.5], [-2, .85, 5.5]], .32, cw); pipe(ct, [[2, 1.5, 3.7], [2, 1.5, 6.5], [2, .85, 6.5]], .32, cw); ct.userData.labelPosition = [0, 8.3, 0];
  }

  function pumpAsset(id, x, z, sub, motorScale = 1) {
    const g = asset(id, 'pump', x, z, { sub }, 2.3);
    box(g, 0, .18, 0, 3.8, .36, 2.4, concrete, 'Pump_plinth'); box(g, 0, .48, 0, 3.3, .2, 1.8, dark, 'Skid');
    cyl(g, [-1.5, 1.1, 0], [.1, 1.1, 0], .48 * motorScale, blue, 'Motor'); for (let k = -1.45; k < .1; k += .13) cyl(g, [k, 1.1, 0], [k + .035, 1.1, 0], .52 * motorScale, blue, 'Cooling_fin');
    const cp = cyl(g, [.2, 1.1, 0], [.8, 1.1, 0], .28, yellow, 'Coupling_guard'); box(cp, 0, 0, .29, .12, .5, .06, dark, 'Coupling_mark'); spinners[id] = cp;
    cyl(g, [1, 1.1, -.65], [1, 1.1, .65], .68, sub === 'schwp' ? green : blue, 'Split_case_pump'); pipe(g, [[1, 1.1, .65], [1, 1.1, 1.4], [1, 2.6, 1.4]], .2); g.userData.labelPosition = [0, 3.4, 0];
    return g;
  }
  for (let i = 0; i < 4; i++) {
    pumpAsset('CHWP-0' + (i + 1), -22 + i * 5.3, 17, 'chwp');
    pumpAsset('CWP-0' + (i + 1), -22 + i * 5.3, 21, 'cwp');
    pumpAsset('SCHWP-0' + (i + 1), -22 + i * 5.3, 26.2, 'schwp', 1.12);
  }
  for (let i = 0; i < 2; i++) { const g = pumpAsset('MKWP-0' + (i + 1), 30.5, -15 + i * 4.2, 'mkwp', .8); g.rotation.y = Math.PI / 2; g.scale.setScalar(.8); }
  for (let i = 0; i < 2; i++) {
    const g = asset('AS-0' + (i + 1), 'water', 5 + i * 4, 18.5, { sub: 'airsep' }, 1.6);
    box(g, 0, .2, 0, 2.2, .4, 2.2, concrete); cyl(g, [0, .4, 0], [0, 3.6, 0], .75, silver, 'Air_separator'); mesh(g, new T.SphereGeometry(.75, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), silver, 0, 3.6, 0); cyl(g, [0, 4.3, 0], [0, 4.7, 0], .08, dark, 'Auto_air_vent');
    cyl(g, [-1.4, 2, 0], [1.4, 2, 0], .3, insul); g.userData.labelPosition = [0, 5.4, 0];
  }
  for (let i = 0; i < 2; i++) {
    const g = asset('EXT-0' + (i + 1), 'water', 15 + i * 4, 18.5, { sub: 'exptank' }, 1.8);
    box(g, 0, .2, 0, 2.6, .4, 2.6, concrete); cyl(g, [0, .4, 0], [0, 3.2, 0], 1.0, mat(0xa83d3d, .3, .5), 'Expansion_tank_3m3'); mesh(g, new T.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xa83d3d, .3, .5), 0, 3.2, 0);
    g.userData.labelPosition = [0, 4.9, 0];
  }
  { const g = new T.Group(); g.position.set(24, 0, 18.5); root.add(g); box(g, 0, .2, 0, 3, .4, 2.2, concrete); box(g, 0, 1.3, 0, 2.4, 1.8, 1.4, panel, 'Pressurisation_unit'); }

  const piping = new T.Group(); piping.name = 'Distribution_pipework'; root.add(piping);
  for (const z of [-5.5, -6.5]) { pipe(piping, [[-29, .85, z], [28, .85, z]], .42, cw); }
  for (const z of [4.5, 11.5]) { pipe(piping, [[-28, 5.8, z], [27, 5.8, z]], .32, insul); for (let x = -26; x < 29; x += 7) { for (const zz of [3.6, 12.3]) box(piping, x, 2.8, zz, .18, 5.6, .18, dark, 'Pipe_support'); box(piping, x, 5.5, 8, .22, .2, 9, dark, 'Cross_support'); } }
  for (let i = 0; i < 4; i++) {
    const X = -21 + i * 14;
    pipe(piping, [[X + 5.6, .85, -6.5], [X + 5.6, .85, 9.5], [X + 5.6, 2, 9.5], [X + 3.95, 2, 9.5]], .26, cw);
    pipe(piping, [[X + 3.95, 2, 6.5], [X + 4.8, 2, 6.5], [X + 4.8, .85, 6.5], [X + 4.8, .85, -5.5]], .26, cw);
  }
  pipe(piping, [[27, 5.8, 11.5], [34, 5.8, 11.5]], .32, insul);
  pipe(piping, [[-28, 5.8, 4.5], [-31, 5.8, 4.5], [-31, 5.8, 24.9], [-31, 1.1, 24.9], [-4, 1.1, 24.9]], .32, insul);
  for (let i = 0; i < 4; i++) { const x = -22 + i * 5.3 + 1; pipe(piping, [[x, 1.1, 24.9], [x, 1.1, 25.55]], .22, insul); }
  pipe(piping, [[-21, 2.6, 27.6], [34, 2.6, 27.6]], .32, insul);
  pipe(piping, [[31.5, .6, -15], [31.5, .6, -18], [-27, .6, -18]], .12, silver);
  for (const z of [13.2, 14]) box(root, 0, .025, z, 58, .03, .08, yellow, 'Aisle_line');
  return { root, assets, fans, spinners, rings };
}

function flowPaths() {
  const P = [];
  for (let i = 0; i < 4; i++) {
    const X = -21 + i * 14, ch = 'CH-' + (i + 1);
    P.push({ key: ch + ':chwr', kind: 'chwr', pts: [[27, 5.8, 11.5], [X - 5, 5.8, 11.5], [X - 5, 5.8, 9.5], [X - 5, 2, 9.5], [X - 3.9, 2, 9.5]], ch });
    P.push({ key: ch + ':chws', kind: 'chws', pts: [[X - 3.9, 2, 6.5], [X - 5, 2, 6.5], [X - 5, 5.8, 6.5], [X - 5, 5.8, 4.5], [-28, 5.8, 4.5]], ch });
    P.push({ key: ch + ':cwc', kind: 'cwc', pts: [[X - 2, 1.5, -8.3], [X - 2, 1.5, -6.5], [X - 2, .85, -6.5], [X + 5.6, .85, -6.5], [X + 5.6, .85, 9.5], [X + 5.6, 2, 9.5], [X + 3.95, 2, 9.5]], ch });
    P.push({ key: ch + ':cwh', kind: 'cwh', pts: [[X + 3.95, 2, 6.5], [X + 4.8, 2, 6.5], [X + 4.8, .85, 6.5], [X + 4.8, .85, -5.5], [X + 2, .85, -5.5], [X + 2, 1.5, -5.5], [X + 2, 1.5, -8.3]], ch });
  }
  for (let i = 0; i < 4; i++) { const x = -22 + i * 5.3 + 1; P.push({ key: 'SCHWP-0' + (i + 1) + ':sec', kind: 'chws', pump: 'SCHWP-0' + (i + 1), pts: [[-28, 5.8, 4.5], [-31, 5.8, 4.5], [-31, 5.8, 24.9], [-31, 1.1, 24.9], [x, 1.1, 24.9], [x, 1.1, 27.6], [x, 2.6, 27.6], [34, 2.6, 27.6]] }); }
  P.push({ key: 'ret', kind: 'chwr', always: true, pts: [[34, 5.8, 11.5], [27, 5.8, 11.5]] });
  P.push({ key: 'mk', kind: 'mk', mk: true, pts: [[31.5, .6, -15], [31.5, .6, -18], [-27, .6, -18]] });
  return P;
}

// ---------------------------------------------------------------------------------------------
// SYSTEM LAYERS — exploded discipline view (technical sheet ↔ rendered twin), live-data driven.
// Layer 01 is the rendered twin itself; layers 02–04 are generated "drawing" layers below it.
// ---------------------------------------------------------------------------------------------
export const LAYER_SP = 26; // vertical spacing between layers (m, model units)
const ELEC = { mv: '#ff5fa2', lv: '#b48cff', bms: '#eef0ff' };
// identity colour per layer – each discipline reads as its own material: rendered · clay · circuit board · glowing pipes
export const LAYER_HEX = [0xf2f3f6, 0xe8c48a, 0xc4a8ff, 0x6fb8ff];
const CLAY = 0xe2c393, CLAY_IDLE = 0x8f877c;
let BMS_UI = ELEC.bms; // legend swatch follows the theme
const f0 = (v, d = 0) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

function mergeGeos(meshes) {
  const pos = [], nor = []; let n = 0;
  for (const m of meshes) { let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrixWorld); pos.push(g.attributes.position.array); nor.push(g.attributes.normal.array); n += g.attributes.position.array.length; g.dispose(); }
  const P = new Float32Array(n), N = new Float32Array(n); let o = 0; pos.forEach((a, i) => { P.set(a, o); N.set(nor[i], o); o += a.length; });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); return g;
}
function ghost(parent, meshes, { fill = 0xffffff, fillOp = .05, edge = 0xcfe3ee, edgeOp = .5, angle = 28, lit = false } = {}) {
  if (!meshes.length) return null;
  const geo = mergeGeos(meshes), g = new T.Group(); parent.add(g);
  const fm = lit ? new T.MeshLambertMaterial({ color: fill, transparent: true, opacity: fillOp }) : new T.MeshBasicMaterial({ color: fill, transparent: true, opacity: fillOp, depthWrite: false, side: T.DoubleSide }); fm.userData.op = fillOp;
  const em = new T.LineBasicMaterial({ color: edge, transparent: true, opacity: edgeOp }); em.userData.op = edgeOp;
  if (fillOp > 0) g.add(new T.Mesh(geo, fm)); g.add(new T.LineSegments(new T.EdgesGeometry(geo, angle), em));
  g.userData = { fm, em }; return g;
}
function tube(parent, pts, r, m) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const a = new T.Vector3(...pts[i - 1]), b = new T.Vector3(...pts[i]), d = b.clone().sub(a); if (d.length() < 1e-3) continue;
    const o = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 10), m); o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); parent.add(o); out.push(o);
    if (i < pts.length - 1) { const s = new T.Mesh(new T.SphereGeometry(r, 10, 6), m); s.position.set(...pts[i]); parent.add(s); }
  }
  return out;
}
function dashLine(parent, pts, color, op = .85) {
  const g = new T.BufferGeometry().setFromPoints(pts.map(p => new T.Vector3(...p)));
  const m = new T.LineDashedMaterial({ color, dashSize: .9, gapSize: .55, transparent: true, opacity: op }); m.userData.op = op;
  const l = new T.Line(g, m); l.computeLineDistances(); parent.add(l); return l;
}

function buildLayers(scene, root, assets) {
  root.updateMatrixWorld(true);
  const assetOf = o => { while (o && !assets.includes(o)) o = o.parent; return o; };
  const inPiping = o => { while (o) { if (o.name === 'Distribution_pipework') return true; o = o.parent; } return false; };
  const all = []; root.traverse(o => { if (o.isMesh && o.name !== 'status_ring' && o.name !== 'Aisle_line') all.push(o); });
  const isPipe = o => o.name === 'Pipe' || o.name === 'Elbow' || o.name === 'Flange';
  const layers = [1, 2, 3].map(k => { const g = new T.Group(); g.name = 'Layer_' + (k + 1); g.visible = false; scene.add(g); return g; });
  const fades = []; // materials whose opacity follows the explode progress
  const reg = x => { if (!x) return x; if (x.userData.fm) fades.push(x.userData.fm, x.userData.em); return x; };

  // ---- per-layer base plate: tinted sheet + coloured frame (layer 01's plate sits in the scene under the real model)
  const plates = [];
  const plate = (parent, k) => {
    const b = new T.Mesh(new T.BoxGeometry(77, .14, 65)); b.position.set(0, -.78, 4); b.updateMatrixWorld();
    const g = reg(ghost(parent, [b], { fill: LAYER_HEX[k], fillOp: k === 0 ? .05 : .085, edge: LAYER_HEX[k], edgeOp: .85, angle: 1 }));
    if (k === 0) plates.push(g); return g;
  };
  plate(scene, 0); layers.forEach((g, i) => plate(g, i + 1));

  // ---- Layer 02 · equipment & structure — solid clay massing model, units tinted only when not running normally
  const L2 = layers[0], assetGhost = {};
  const statics = all.filter(o => !assetOf(o) && (!inPiping(o) || /support/i.test(o.name)));
  reg(ghost(L2, statics, { fill: 0xcbb38c, fillOp: .5, edge: 0x6b5638, edgeOp: .35, lit: true }));
  for (const a of assets) {
    const ms = all.filter(o => assetOf(o) === a); const g = reg(ghost(L2, ms, { fill: CLAY, fillOp: .94, edge: 0x5a4630, edgeOp: .55, lit: true }));
    if (g) { assetGhost[a.name] = g; g.children.forEach(c => c.userData.assetId = a.name); }
  }

  // ---- Layer 03 · power & controls — violet "circuit board": equipment as faint footprints, bold cable routes
  const L3 = layers[1];
  const board = new T.GridHelper(76, 38, LAYER_HEX[2], LAYER_HEX[2]); board.position.set(0, -.66, 4); board.scale.z = 64 / 76;
  board.material.transparent = true; board.material.opacity = .16; board.material.userData.op = .16; board.material.depthWrite = false; fades.push(board.material); L3.add(board);
  reg(ghost(L3, all.filter(o => !isPipe(o) && assetOf(o)), { fill: LAYER_HEX[2], fillOp: .025, edge: LAYER_HEX[2], edgeOp: .13 }));
  const room = new T.Mesh(new T.BoxGeometry(6, 4.2, 8)); room.position.set(31.5, 2.1, -3); room.updateMatrixWorld();
  reg(ghost(L3, [room], { fill: LAYER_HEX[2], fillOp: .3, edge: 0xe3d6ff, edgeOp: 1 }));
  for (const [x, z] of [[29.4, -5.6], [31.5, -5.6], [33.6, -5.6]]) { const t = new T.Mesh(new T.BoxGeometry(1.6, 2.4, 1.4)); t.position.set(x, 1.2, z); t.updateMatrixWorld(); reg(ghost(L3, [t], { fill: 0xff5fa2, fillOp: .45, edge: 0xffb3d4, edgeOp: 1 })); }
  const feeders = {};
  const fMat = (c) => { const m = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .95 }); m.userData.op = .95; fades.push(m); return m; };
  for (let i = 0; i < 4; i++) {
    const X = -21 + i * 14, z = 1.0 + i * .38;
    feeders['CH-' + (i + 1)] = { kind: 'mv', m: fMat(ELEC.mv) }; tube(L3, [[28.5, .45, z], [X + 2.5, .45, z], [X + 2.5, .45, 6.6], [X + 2.5, 3.2, 6.6]], .28, feeders['CH-' + (i + 1)].m);
    const zt = -7.15 - i * .26;
    feeders['CT-' + (i + 1)] = { kind: 'lv', m: fMat(ELEC.lv) }; tube(L3, [[28.5, .45, zt], [X + 5.9, .45, zt], [X + 5.9, .45, -12], [X + 5.9, 6.6, -12], [X - 2.75, 6.6, -12]], .18, feeders['CT-' + (i + 1)].m);
  }
  const rows = [['CHWP', 17, 15.4], ['CWP', 21, 19.4], ['SCHWP', 26.2, 24.5]];
  for (const [p, rz, tz] of rows) for (let i = 0; i < 4; i++) {
    const id = p + '-0' + (i + 1), px = -22 + i * 5.3 - .7; feeders[id] = { kind: 'lv', m: fMat(ELEC.lv) };
    tube(L3, [[33.6, .45, 1 + (tz - 15) * .02], [33.6, .45, tz], [px, .45, tz], [px, .45, rz], [px, 1.0, rz]], .14, feeders[id].m);
  }
  for (let i = 0; i < 2; i++) { const id = 'MKWP-0' + (i + 1); feeders[id] = { kind: 'lv', m: fMat(ELEC.lv) }; tube(L3, [[33.2, .45, -7], [33.2, .45, -15 + i * 4.2], [30.5, .45, -15 + i * 4.2], [30.5, .9, -15 + i * 4.2]], .14, feeders[id].m); }
  const bms = [];
  bms.push(dashLine(L3, [[31.5, 4.4, -3], [31.5, 7.6, -3], [-29, 7.6, -3], [-29, 7.6, 2.6]], ELEC.bms));
  for (let i = 0; i < 4; i++) { const X = -21 + i * 14; bms.push(dashLine(L3, [[X + 2.5, 7.6, -3], [X + 2.5, 7.6, 6.6], [X + 2.5, 4.8, 6.6]], ELEC.bms)); bms.push(dashLine(L3, [[X, 7.6, -3], [X, 7.6, -8.3], [X, 6.6, -8.3]], ELEC.bms)); }
  bms.push(dashLine(L3, [[-29, 7.6, 2.6], [-29, 7.6, 14.6], [30, 7.6, 14.6]], ELEC.bms));
  fades.push(...bms.map(l => l.material));
  const lcps = [[-31.5, 1.2, 1.5], [-31.5, 1.2, -9], [28, 1.2, -12.5], [-29.5, 1.2, 15], [26.5, 1.2, 15]].map(p => { const b = new T.Mesh(new T.BoxGeometry(1.2, 2.2, .6)); b.position.set(...p); b.updateMatrixWorld(); return b; });
  reg(ghost(L3, lcps, { fill: 0xeef0ff, fillOp: .55, edge: 0xffffff, edgeOp: 1 }));

  // ---- Layer 04 · hydraulics — equipment almost gone, pipework glows (core + additive halo), live particles land here
  const L4 = layers[2];
  reg(ghost(L4, all.filter(o => !isPipe(o) && assetOf(o)), { fillOp: 0, edge: LAYER_HEX[3], edgeOp: .09 }));
  const RAD = { chws: .38, chwr: .38, cwc: .48, cwh: .48, mk: .18 };
  const circuits = flowPaths().map(p => {
    const m = new T.MeshBasicMaterial({ color: FLOW_COLORS[p.kind], transparent: true, opacity: .95 }); m.userData.op = .95; fades.push(m); tube(L4, p.pts, RAD[p.kind], m);
    const h = new T.MeshBasicMaterial({ color: FLOW_COLORS[p.kind], transparent: true, opacity: .16, depthWrite: false, blending: T.AdditiveBlending }); h.userData.op = .16; fades.push(h); tube(L4, p.pts, RAD[p.kind] * 2.6, h);
    return { ...p, m, h };
  });

  // ---- dimension strings & grid axes (per layer, incl. layer 01)
  const dims = [];
  for (let k = 0; k < 4; k++) {
    const y = -k * LAYER_SP + .05, zz = -27, pts = [];
    pts.push(-21, y, zz, 21, y, zz);
    for (const x of [-21, -7, 7, 21]) pts.push(x, y, zz - .7, x, y, zz + .7, x, y, zz, x, y, -25);
    pts.push(-35, y, -25, -35, y, 33, -35, y, 33, 35, y, 33);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    const m = new T.LineBasicMaterial({ color: LAYER_HEX[k], transparent: true, opacity: .8 }); m.userData.op = .8; fades.push(m);
    const l = new T.LineSegments(g, m); l.userData.k = k; l.visible = false; scene.add(l); dims.push(l);
  }

  const pick = Object.values(assetGhost).flatMap(g => g.children.filter(c => c.isMesh));
  function setProgress(e) {
    layers.forEach((g, i) => { g.visible = e > .002; g.position.y = -(i + 1) * LAYER_SP * e; });
    plates.forEach(p => { p.visible = e > .002; });
    dims.forEach(l => { l.visible = e > .002; l.position.y = l.userData.k * LAYER_SP * (1 - e) * 1; });
    for (const m of fades) m.opacity = m.userData.op * Math.min(1, e * 1.4);
  }
  function update(st, state) {
    for (const id in assetGhost) {
      const e = st[id], s = e ? e.status : 'run', g = assetGhost[id].userData;
      g.fm.color.setHex(s === 'run' ? CLAY : s === 'standby' || s === 'avail' ? CLAY_IDLE : STATUS_HEX[s] ?? CLAY_IDLE); g.fm.userData.op = s === 'standby' || s === 'avail' ? .55 : .94;
    }
    for (const id in feeders) { const e = st[id], on = !!e?.run, f = feeders[id]; f.m.color.set(on ? ELEC[f.kind] : '#5d5872'); f.m.userData.op = on ? 1 : .4; }
    for (const c of circuits) {
      let on = true; if (c.ch) on = st[c.ch]?.run; else if (c.pump) on = st[c.pump]?.run; else if (c.mk) on = state.water.mkOn || state.water.makeup > 0;
      c.m.color.set(on ? FLOW_COLORS[c.kind] : '#4a5563'); c.m.userData.op = on ? .95 : .25; c.h.userData.op = on ? .16 : 0;
    }
  }
  function setTheme(light) {
    const ink = light ? 0x2a2b33 : LAYER_HEX[0];
    plates[0].userData.fm.color.setHex(ink); plates[0].userData.em.color.setHex(ink); dims[0].material.color.setHex(ink);
    BMS_UI = light ? '#3b3d48' : ELEC.bms; bms.forEach(l => l.material.color.set(BMS_UI));
  }
  return { layers, setProgress, update, pick, setTheme };
}

// HTML overlay for the layer sheet: titles (left), legends (right), grid bubbles, levels, title block.
const LAYER_DEF = [
  { n: '01', name: 'Live plant twin', sub: 'Rendered model · live status, pins & animation' },
  { n: '02', name: 'Equipment & structure', sub: 'Solid clay massing · units change colour only on warning, fault or maintenance · BOQ Items 1–6, 11, 14' },
  { n: '03', name: 'Power & controls', sub: 'Circuit board · 6.6 kV / 0.4 kV feeders & BMS network · Items 126–160 · routes indicative' },
  { n: '04', name: 'Hydraulics', sub: 'Pipework only, glowing by circuit · primary–secondary CHW, condenser & make-up · live flow' }
];
function layerUI(host) {
  const ui = document.createElement('div'); ui.className = 'ly-ui'; ui.setAttribute('aria-hidden', 'true');
  ui.innerHTML = LAYER_DEF.map((d, k) => `
    <button class="ly-title" data-ly="${k}" tabindex="-1"><span class="ly-n">${d.n}</span><span><b>${d.name}</b><small>${d.sub}</small></span></button>
    <div class="ly-legend" data-ly="${k}"><h4>Legend · ${d.name}</h4><div class="ly-rows"></div></div>
    ${['+8.30', '+5.80', '±0.00'].map((v, j) => `<div class="ly-el" data-ly="${k}" data-j="${j}">${v}<em>${['Tower deck', 'CHW headers', 'Slab'][j]}</em></div>`).join('')}
    ${['A', 'B', 'C', 'D'].map((b, j) => `<div class="ly-bub" data-ly="${k}" data-j="${j}">${b}</div>`).join('')}
    ${[0, 1, 2].map(j => `<div class="ly-dim" data-ly="${k}" data-j="${j}">14.00</div>`).join('')}`).join('') +
    `<div class="ly-block"><b>Mansoura cooling plant</b><span>System layers · Central cooling plant · Project A70</span><span>Sheet TW-01 · Scale NTS · Concept model – CAD unverified</span><span class="ly-live">Live data · simulated</span></div>`;
  host.appendChild(ui); return ui;
}
function legendRows(k, s) {
  const row = (sw, label, val) => `<div class="ly-r">${sw || '<i></i>'}<span>${label}</span><b>${val}</b></div>`;
  const ln = c => `<i class="ly-sw" style="background:${c}"></i>`, dl = c => `<i class="ly-sw dash" style="--c:${c}"></i>`, dot = c => `<i class="ly-sw dot" style="background:${c}"></i>`;
  const cnt = a => `${a.filter(e => e.run).length}/${a.length}`, h = s.hyd, P = s.power;
  if (k === 0) return row(dot('#0aac23'), 'Running', s.counts.running) + row(dot('#6f8797'), 'Standby', s.counts.installed - s.counts.running - s.counts.unavailable) + row(dot('#f18a59'), 'Maint. / fault', s.counts.unavailable) + row('', 'Cooling load', f0(s.load) + ' TR') + row('', 'Plant efficiency', f0(s.kWTR, 3) + ' kW/TR');
  if (k === 1) return row(dot('#e2c393'), 'Chillers 4 × 2,250 TR', cnt(s.chillers)) + row(dot('#e2c393'), 'Cooling towers 4 × 6,750 GPM', cnt(s.towers)) + row(dot('#e2c393'), 'Pumps CHWP · SCHWP · CWP · MKWP', cnt([...s.chwp, ...s.schwp, ...s.cwp, ...s.mkwp])) + row('', 'Air separators · exp. tanks', '2 · 2') + row('', 'Availability', f0(s.availability, 1) + ' %');
  if (k === 2) return row(ln(ELEC.mv), '6.6 kV feeders → chillers', f0(P.chillers) + ' kW') + row(ln(ELEC.lv), '0.4 kV feeders → pumps, fans', f0(P.total - P.chillers) + ' kW') + row(dl(BMS_UI), 'BMS BACnet/IP · Modbus', 'LCP-01…08') + row('', 'TR 22/6.6 kV · 3 × 4,000 kVA', f0(s.elec.tr66Load * 100) + ' %') + row('', 'TR 22/0.4 kV · 2 × 2,500 kVA', f0(s.elec.tr04Load * 100) + ' %');
  return row(ln(FLOW_COLORS.chws), 'CHW supply', f0(h.chws, 1) + ' °C · ' + f0(h.secGPM * 0.227125) + ' m³/h') + row(ln(FLOW_COLORS.chwr), 'CHW return', f0(h.chwr, 1) + ' °C · ΔT ' + f0(h.dT, 1)) + row(ln(FLOW_COLORS.cwh), 'Condenser → tower', f0(h.cwr, 1) + ' °C') + row(ln(FLOW_COLORS.cwc), 'Condenser → chiller', f0(h.cws, 1) + ' °C') + row(ln(FLOW_COLORS.mk), 'Make-up water', f0(s.water.makeup, 1) + ' m³/h');
}

export function initTwin(host, { onSelect, onHover, onMode } = {}) {
  const scene = new T.Scene(); scene.background = null; scene.fog = new T.Fog(0x1b1c21, 130, 280);
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  host.prepend(renderer.domElement); renderer.domElement.setAttribute('aria-label', 'Interactive 3D digital twin of the cooling plant');
  const camera = new T.PerspectiveCamera(40, 1, .1, 600); const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .49; controls.minDistance = 10; controls.maxDistance = 420;
  scene.add(new T.HemisphereLight(0xd4eaff, 0x59616b, 2.3)); const sun = new T.DirectionalLight(0xffedcd, 3); sun.position.set(-25, 60, 35); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 45, bottom: -45 }); sun.shadow.bias = -.001; scene.add(sun); const fill = new T.DirectionalLight(0xaed4ff, 1); fill.position.set(30, 20, -35); scene.add(fill);
  const { root, assets, fans, spinners, rings } = buildPlant(); scene.add(root);
  const byId = Object.fromEntries(assets.map(a => [a.name, a]));
  const LY = buildLayers(scene, root, assets); const flowGroup = new T.Group(); scene.add(flowGroup);
  const lyUI = layerUI(host); const lyEls = [...lyUI.children];
  const X = { cur: 0, to: 0, dur: 1.9, from: 0, t0: 0 }; let lyLegendHTML = ['', '', '', ''];

  // flow particles
  const flows = flowPaths().map(p => {
    const v = p.pts.map(q => new T.Vector3(...q)); const seg = []; let L = 0; for (let i = 1; i < v.length; i++) { const l = v[i].distanceTo(v[i - 1]); seg.push([L, l, v[i - 1], v[i]]); L += l; }
    const n = Math.max(3, Math.floor(L / 1.5));
    const im = new T.InstancedMesh(new T.SphereGeometry(.16, 8, 6), new T.MeshBasicMaterial({ color: FLOW_COLORS[p.kind] }), n); im.frustumCulled = false; flowGroup.add(im);
    return { ...p, seg, L, n, im, off: Math.random() * 2, speed: 0, active: false };
  });
  const tmpM = new T.Matrix4(), tmpV = new T.Vector3();
  function placeFlow(f) { for (let k = 0; k < f.n; k++) { let u = ((k / f.n) * f.L + f.off) % f.L; let s = f.seg.find(x => u <= x[0] + x[1]) || f.seg.at(-1); tmpV.lerpVectors(s[2], s[3], (u - s[0]) / s[1]); tmpM.makeTranslation(tmpV.x, tmpV.y + .02, tmpV.z); f.im.setMatrixAt(k, tmpM); } f.im.instanceMatrix.needsUpdate = true; }

  // pins
  const layer = document.createElement('div'); layer.className = 'pins'; host.appendChild(layer);
  const pins = assets.map(g => { const b = document.createElement('button'); b.className = 'pin'; b.dataset.id = g.name; b.dataset.type = g.userData.type; b.dataset.sub = g.userData.sub; b.innerHTML = `<i></i><b>${g.name}</b><span></span>`; b.addEventListener('click', e => { e.stopPropagation(); select(g.name, true); }); layer.appendChild(b); return { g, b, v: b.querySelector('span') }; });
  const pinById = Object.fromEntries(pins.map(p => [p.g.name, p]));
  let filter = 'all', selected = null, labels = true;

  function highlight(id) {
    root.traverse(o => { if (o.isMesh && o.name !== 'status_ring') { if (!o.userData.m0) o.userData.m0 = o.material; o.material = o.userData.m0; } });
    if (id && byId[id]) byId[id].traverse(o => { if (o.isMesh && o.name !== 'status_ring') { o.material = o.material.clone(); o.material.emissive?.setHex(0x12677c); o.material.emissiveIntensity = .35; } });
  }
  function select(id, fromUser) { selected = id; highlight(id); pins.forEach(p => p.b.classList.toggle('sel', p.g.name === id)); onSelect?.(id, fromUser); }
  const tween = { on: false };
  function flyTo(pos, tgt) { Object.assign(tween, { on: true, t: 0, s: performance.now() / 1000, d: X.to !== X.cur ? 1.9 : 1.1, p0: camera.position.clone(), p1: new T.Vector3(...pos), q0: controls.target.clone(), q1: new T.Vector3(...tgt) }); }
  function home() { flyTo([-60, 50, 74], [2, 0, 8]); }
  function focus(id) { const g = byId[id]; if (!g) return; const p = g.position; const d = g.userData.type === 'pump' || g.userData.type === 'water' ? 14 : 26; flyTo([p.x - d * .8, d * .75, p.z + d], [p.x, 2, p.z]); }
  function setFilter(f) {
    filter = f; layer.dataset.filter = f;
    if (f === 'tower') flyTo([-50, 38, 22], [0, 2, -12]); else if (f === 'pump') flyTo([-38, 24, 52], [-10, 1, 22]); else if (f === 'chiller') flyTo([-50, 32, 48], [0, 2, 8]); else if (f === 'water') flyTo([45, 34, 30], [12, 2, 2]); else home();
  }
  let down = { x: 0, y: 0 };
  renderer.domElement.addEventListener('pointerdown', e => down = { x: e.clientX, y: e.clientY });
  renderer.domElement.addEventListener('pointerup', e => { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; const r = renderer.domElement.getBoundingClientRect(), p = new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), ray = new T.Raycaster(); ray.setFromCamera(p, camera); const hits = ray.intersectObjects([...assets, ...(X.cur > .5 ? LY.pick : [])], true).filter(h => h.object.name !== 'status_ring'); const hit = hits[0]; if (hit) { if (hit.object.userData.assetId) return select(hit.object.userData.assetId, true); let o = hit.object; while (o && !assets.includes(o)) o = o.parent; if (o) select(o.name, true); } else select(null, true); });

  let S = null, flowState = {};
  function update(state, pinText) {
    S = state;
    const st = {}; for (const k of ['chillers', 'towers', 'chwp', 'schwp', 'cwp', 'mkwp']) for (const e of state[k]) st[e.id] = e;
    for (const id in rings) {
      const e = st[id]; let s = e ? e.status : 'run';
      if (id.startsWith('AS-')) s = 'run'; if (id.startsWith('EXT-')) s = 'run';
      rings[id].material.color.setHex(STATUS_HEX[s] ?? 0x6f8797); rings[id].userData.run = e ? e.run : true; rings[id].userData.status = s;
      const p = pinById[id]; if (p) { p.b.dataset.status = s; p.v.textContent = pinText(id, e, state); }
    }
    for (const t of state.towers) fans[t.id].forEach((f, k) => f.userData.speed = t.run ? t.fan[k] : 0);
    for (const id in spinners) spinners[id].userData.speed = st[id]?.run ? (st[id].speed || 1) : 0;
    for (const f of flows) {
      if (f.ch) { const c = st[f.ch]; f.active = c.run; f.speed = c.run ? 5 : 0; }
      else if (f.pump) { const p = st[f.pump]; f.active = p.run; f.speed = p.run ? 3 + 4 * p.speed : 0; }
      else if (f.mk) { f.active = state.water.mkOn; f.speed = 4; }
      else { f.active = true; f.speed = 3 + 4 * state.hyd.secSpeed; }
      f.im.visible = f.active && flowState.on !== false;
    }
    LY.update(st, state);
    lyLegendHTML = [0, 1, 2, 3].map(k => legendRows(k, state));
    lyUI.querySelectorAll('.ly-legend').forEach((el, k) => el.querySelector('.ly-rows').innerHTML = lyLegendHTML[k]);
  }
  // ---- system-layer mode (exploded technical sheet ↔ rendered twin)
  const LYCAM = { pos: [-80, 14, 160], tgt: [2, -LAYER_SP * 1.5 + 1, 4] };
  function setLayers(on, { instant = false } = {}) {
    X.from = X.cur; X.t0 = performance.now() / 1000; X.to = on ? 1 : 0; if (instant) X.cur = X.from = X.to;
    host.classList.toggle('layers-on', on); onMode?.(on ? 'layers' : 'live');
    if (instant) { tween.on = false; camera.position.set(...(on ? LYCAM.pos : [-60, 50, 74])); controls.target.set(...(on ? LYCAM.tgt : [2, 0, 8])); }
    else if (on) flyTo(LYCAM.pos, LYCAM.tgt); else home();
  }
  function focusLayer(k) { const y = -k * LAYER_SP; flyTo([-62, y + 46, 70], [2, y, 6]); }
  lyUI.addEventListener('click', e => { const t = e.target.closest('.ly-title'); if (t) focusLayer(+t.dataset.ly); });
  function setFlows(on) { flowState.on = on; flows.forEach(f => f.im.visible = on && f.active); }

  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(host); resize(); home(); camera.position.set(-60, 50, 74); controls.target.set(2, 0, 8);

  const clock = new T.Clock(); let vis = true;
  function frame() {
    requestAnimationFrame(frame);
    if (!host.offsetParent) return; // tab hidden
    const dt = Math.min(clock.getDelta(), .1), now = performance.now() / 1000;
    if (tween.on) { tween.t = Math.min(1, (now - tween.s) / tween.d); const e = 1 - (1 - tween.t) ** 3; camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.q0, tween.q1, e); if (tween.t >= 1) tween.on = false; }
    if (X.cur !== X.to) { const k = Math.min(1, (now - X.t0) / X.dur); X.cur = k >= 1 ? X.to : X.from + (X.to - X.from) * k; }
    const xe = X.cur < .5 ? 4 * X.cur ** 3 : 1 - (-2 * X.cur + 2) ** 3 / 2;
    LY.setProgress(xe); flowGroup.position.y = -3 * LAYER_SP * xe;
    scene.fog.near = 120 + 400 * xe; scene.fog.far = 260 + 600 * xe;
    controls.update();
    for (const id in fans) for (const f of fans[id]) f.rotation.y += (f.userData.speed || 0) * dt * 14;
    for (const id in spinners) spinners[id].rotateY((spinners[id].userData.speed || 0) * dt * 22);
    for (const id in rings) { const r = rings[id]; const s = r.userData.status; r.material.opacity = (s === 'fault' || s === 'warn') ? .45 + .4 * Math.abs(Math.sin(now * 3)) : r.userData.run ? .45 + .2 * Math.sin(now * 2) : .35; }
    for (const f of flows) if (f.im.visible) { f.off = (f.off + f.speed * dt) % f.L; placeFlow(f); }
    root.updateMatrixWorld();
    const w = host.clientWidth, h = host.clientHeight;
    for (const { g, b } of pins) {
      const p = new T.Vector3(...(g.userData.labelPosition || [0, 4, 0])).applyMatrix4(g.matrixWorld).project(camera);
      const t = g.userData.type, sub = g.userData.sub;
      let show = labels && p.z < 1 && Math.abs(p.x) < 1.02 && Math.abs(p.y) < 1.02;
      if (filter === 'chiller') show &&= t === 'chiller'; else if (filter === 'tower') show &&= t === 'tower'; else if (filter === 'pump') show &&= t === 'pump'; else if (filter === 'water') show &&= (t === 'water' || t === 'tower' || sub === 'mkwp');
      b.style.display = show ? '' : 'none';
      b.classList.toggle('mini', (xe > .5 || (filter === 'all' && (t === 'water' || sub === 'chwp' || sub === 'cwp' || sub === 'mkwp'))) && g.name !== selected);
      if (show) b.style.transform = `translate(${((p.x * .5 + .5) * w).toFixed(1)}px,${((-p.y * .5 + .5) * h).toFixed(1)}px)`;
    }
    if (xe > .002) placeLayerUI(w, h, xe); lyUI.style.opacity = Math.max(0, xe * 1.4 - .4).toFixed(3); lyUI.style.display = xe > .002 ? 'block' : 'none';
    renderer.render(scene, camera);
  }
  const _v = new T.Vector3();
  const proj = (x, y, z, w, h) => { _v.set(x, y, z).project(camera); return [(_v.x * .5 + .5) * w, (-_v.y * .5 + .5) * h, _v.z < 1]; };
  function placeLayerUI(w, h, xe) {
    const near = camera.position.distanceTo(controls.target) < 120; lyUI.classList.toggle('near', near);
    const gap = Math.abs(proj(0, 0, 4, w, h)[1] - proj(0, -LAYER_SP * xe, 4, w, h)[1]); lyUI.classList.toggle('compact', gap < 150); lyUI.classList.toggle('tight', gap < 105);
    for (const el of lyEls) {
      const k = +el.dataset.ly; if (isNaN(k)) continue; const y = -k * LAYER_SP * xe, c = el.classList;
      let p;
      if (c.contains('ly-title')) { p = proj(0, y + 2, 4, w, h); el.style.transform = `translate(14px,${(p[1] - el.offsetHeight / 2).toFixed(1)}px)`; }
      else if (c.contains('ly-legend')) { p = proj(0, y + 2, 4, w, h); el.style.transform = `translate(${(w - el.offsetWidth - 14).toFixed(1)}px,${(p[1] - el.offsetHeight / 2).toFixed(1)}px)`; }
      else if (c.contains('ly-el')) { const j = +el.dataset.j; p = proj(-35, y + [8.3, 5.8, 0][j], -25, w, h); el.style.transform = `translate(${(p[0] - el.offsetWidth - 8).toFixed(1)}px,${(p[1] - 7).toFixed(1)}px)`; }
      else if (c.contains('ly-bub')) { p = proj(-21 + 14 * +el.dataset.j, y, -29.6, w, h); el.style.transform = `translate(${(p[0] - 9).toFixed(1)}px,${(p[1] - 9).toFixed(1)}px)`; }
      else if (c.contains('ly-dim')) { p = proj(-14 + 14 * +el.dataset.j, y, -27.9, w, h); el.style.transform = `translate(${(p[0] - 15).toFixed(1)}px,${(p[1] - 7).toFixed(1)}px)`; }
    }
  }
  frame();
  return {
    update, select, focus, setFilter, home, setFlows, setLayers, focusLayer,
    setTheme(t) { const light = t === 'light'; scene.fog.color.setHex(light ? 0xeceaf0 : 0x1b1c21); LY.setTheme(light); },
    get layers() { return X.to === 1; },
    top() { flyTo([0, 105, 4.1], [0, 0, 4]); },
    toggleLabels() { labels = !labels; return labels; },
    snapshot() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
    get selected() { return selected; }
  };
}
