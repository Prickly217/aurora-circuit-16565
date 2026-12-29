import { PERIMETER, course } from './track.mjs';
import * as pc from '/node_modules/playcanvas/build/playcanvas.mjs';
import { groundMap, horizon, board, markerMap, islandMap } from './paint.mjs';
const { cos, sin, PI } = Math,
  turn = PI * 2;
const polar = (a, r, y, d = 0) => [cos(a) * r - sin(a) * d, y, sin(a) * r + cos(a) * d];
const ink = '#101b34',
  ice = '#79f6fd',
  mint = '#60ffd4',
  white = '#efffff',
  lava = '#ff6655';
// Indexed, batched geometry. Colours are specified in sRGB and converted by PlayCanvas.
class Batch {
  constructor() {
    this.pos = [];
    this.indices = [];
    this.uv = [];
    this.col = [];
  }
  quad(a, b, c, d, hex = white, shade = 1, u = 0, v = 1) {
    const n = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    this.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    this.uv.push(u, 0, v, 0, v, 1, u, 1);
    const h = parseInt(hex.slice(1), 16);
    for (let i = 0; i < 4; i++)
      this.col.push(
        ((h >> 16) * shade) / 255,
        (((h >> 8) & 255) * shade) / 255,
        ((h & 255) * shade) / 255,
        1
      );
  }
  box(x, y, z, w, h, d, c, a = 0) {
    const p = (i, j, k) => [
      x + (i * w * cos(a) - k * d * sin(a)) * 0.5,
      y + j * h * 0.5,
      z + (i * w * sin(a) + k * d * cos(a)) * 0.5,
    ];
    const A = p(-1, 1, -1),
      B = p(1, 1, -1),
      C = p(1, 1, 1),
      D = p(-1, 1, 1);
    const E = p(-1, -1, -1),
      F = p(1, -1, -1),
      G = p(1, -1, 1),
      H = p(-1, -1, 1);
    this.quad(A, B, C, D, c);
    this.quad(E, F, G, H, c, 0.36);
    this.quad(A, B, F, E, c, 0.82);
    this.quad(B, C, G, F, c, 0.88);
    this.quad(C, D, H, G, c, 0.7);
    this.quad(D, A, E, H, c, 0.61);
  }
  at(a, r, y, t, w, h, d, c) {
    this.box(...polar(a, r, y, t), w, h, d, c, a);
  }
  make(app, name, material, parent = app.root) {
    const m = new pc.Mesh(app.graphicsDevice);
    m.setPositions(this.pos);
    m.setUvs(0, this.uv);
    m.setColors(this.col);
    m.setIndices(this.indices);
    m.update(pc.PRIMITIVE_TRIANGLES);
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(m, material)] });
    parent.addChild(e);
    return e;
  }
}
function makePaint(app, map, alpha = 1) {
  const m = new pc.StandardMaterial();
  m.useLighting = false;
  m.cull = pc.CULLFACE_NONE;
  m.diffuse = new pc.Color(0, 0, 0);
  m.emissive = new pc.Color(1, 1, 1);
  if (map) {
    const tex = new pc.Texture(app.graphicsDevice, {
      width: map.width,
      height: map.height,
      format: pc.PIXELFORMAT_RGBA8,
      flipY: false,
      addressU: pc.ADDRESS_CLAMP_TO_EDGE,
      addressV: pc.ADDRESS_CLAMP_TO_EDGE,
      mipmaps: true,
      anisotropy: 4,
    });
    tex.setSource(map);
    m.emissiveMap = tex;
  } else {
    m.emissiveVertexColor = true;
    m.vertexColorGamma = true;
  }
  if (alpha !== 1) {
    m.opacity = alpha;
    m.blendType = pc.BLEND_NORMAL;
    m.depthWrite = false;
  }
  m.update();
  return m;
}
// Three recorded pace levels, each with distinctive paint; no collision physics.
const rivalPaints = [
  {name:'STANDARD / 02',shell:'#c7abff',mid:'#8b66eb',tag:'#b392ff',tagDark:'#6b4ac2'},
  {name:'ROOKIE / 03',shell:'#ffcb71',mid:'#d88b37',tag:'#ffc574',tagDark:'#96551f'},
  {name:'EXPERT / 04',shell:'#76c5ff',mid:'#337ec8',tag:'#6dbdff',tagDark:'#24568d'}
];
function racer(app, ghost, paint = rivalPaints[0], preview = false) {
  const root = new pc.Entity(ghost ? 'Recorded rival ' + paint.name : 'Aurora GT');
  app.root.addChild(root);
  const b = new Batch(),
    shell = ghost ? paint.shell : mint,
    mid = ghost ? paint.mid : '#20bbaa',
    dark = '#081425',
    window = '#11233e';
  // Longitudinal profiles define a wide-bodied GT, nose towards local +X.
  const sections = [
    [-1.53, 0.64, 0.6],
    [-1.35, 0.8, 0.71],
    [-0.85, 0.82, 0.72],
    [-0.48, 0.76, 0.68],
    [0.42, 0.76, 0.65],
    [1, 0.83, 0.62],
    [1.5, 0.69, 0.49],
  ];
  for (let i = 1; i < sections.length; i++) {
    const [x, w, y] = sections[i - 1],
      [u, v, h] = sections[i];
    b.quad([x, y, -w * 0.8], [u, h, -v * 0.8], [u, h, v * 0.8], [x, y, w * 0.8], shell);
    for (const s of [-1, 1]) {
      b.quad([x, y, s * w * 0.8], [u, h, s * v * 0.8], [u, h - 0.09, s * v], [x, y - 0.09, s * w], mid);
      b.quad([x, y - 0.09, s * w], [u, h - 0.09, s * v], [u, 0.18, s * v], [x, 0.18, s * w], shell, 0.76);
      b.quad(
        [x, y + 0.009, s * 0.045],
        [u, h + 0.009, s * 0.045],
        [u, h + 0.009, s * 0.135],
        [x, y + 0.009, s * 0.135],
        dark
      );
    }
  }
  b.box(0, 0.145, 0, 3.14, 0.12, 1.58, dark);
  b.box(-1.48, 0.394, 0, 0.103, 0.42, 1.28, ink);
  b.box(1.47, 0.337, 0, 0.08, 0.3, 1.36, mid);
  b.box(1.525, 0.25, 0, 0.04, 0.165, 0.89, dark);
  b.box(1.56, 0.147, 0, 0.05, 0.025, 1.51, mid);
  for (let s of [-1, 1]) b.box(1.53, 0.256, s * 0.583, 0.035, 0.106, 0.16, ink);
  b.box(-1.539, 0.52, 0, 0.03, 0.049, 1.28, '#fd524a');
  b.box(-1.55, 0.339, 0, 0.025, 0.067, 0.35, white);
  b.box(-0.24, 0.988, 0, 0.79, 0.077, 1.04, shell);
  b.box(-0.24, 1.033, 0, 0.8, 0.012, 0.31, dark);
  // Racing roof number 01 built from crisp small geometry, plus white contrast bands.
  b.box(-.24, 1.046, 0, .55, .009, .44, '#f4ffff');
  for (const z of [-.157,.018]) b.box(-.29,1.055,z,.29,.009,.024,ink);
  for (const x of [-.432,-.148]) b.box(x,1.055,-.07,.024,.009,.18,ink);
  b.box(-.29,1.055,.115,.29,.009,.036,ink);
  b.box(-.40,1.055,.08,.055,.009,.08,ink);
  b.quad([0.14, 1.02, -0.51], [0.14, 1.02, 0.51], [0.72, 0.64, 0.64], [0.72, 0.64, -0.64], window);
  b.quad([0.16, 1.012, -0.5], [0.16, 1.012, 0.5], [0.24, 0.961, 0.51], [0.24, 0.961, -0.51], '#6989be');
  b.quad([-0.63, 0.99, -0.51], [-0.63, 0.99, 0.51], [-1.11, 0.7, 0.62], [-1.11, 0.7, -0.62], window);
  for (const s of [-1, 1]) {
    b.quad(
      [-0.63, 1.02, s * 0.51],
      [0.14, 1.02, s * 0.51],
      [0.72, 0.64, s * 0.64],
      [-1.11, 0.7, s * 0.62],
      dark
    );
    b.quad(
      [-0.64, 1, s * 0.52],
      [-0.57, 1, s * 0.52],
      [-0.96, 0.71, s * 0.63],
      [-1.11, 0.71, s * 0.63],
      mid
    );
    b.box(0.34, 0.72, s * 0.823, 0.15, 0.094, 0.152, mid);
    b.box(0.34, 0.694, s * 0.868, 0.16, 0.036, 0.146, ink);
    // Door sill, racing number field, twin side slashes and vented bonnet.
    b.box(0, 0.22, s * 0.798, 1.31, 0.085, 0.05, ink);
    b.quad(
      [-0.63, 0.28, s * 0.82],
      [-0.48, 0.57, s * 0.82],
      [-0.14, 0.57, s * 0.82],
      [-0.29, 0.28, s * 0.82],
      ink
    );
    for (let j = 0; j < 3; j++) {
      const offset = j * 0.14;
      b.quad(
        [-0.15 + offset, 0.28, s * 0.817],
        [-0.01 + offset, 0.56, s * 0.817],
        [0.086 + offset, 0.56, s * 0.817],
        [-0.055 + offset, 0.28, s * 0.817],
        j === 2 ? lava : ink
      );
      const x = 0.8 + j * 0.095;
      b.box(x, 0.65 - (x - 0.8) * 0.09, s * 0.36, 0.052, 0.022, 0.235, ink);
    }
    b.quad(
      [-0.39, 0.92, s * 0.583],
      [-0.07, 0.96, s * 0.56],
      [0.34, 0.734, s * 0.63],
      [-0.24, 0.749, s * 0.63],
      '#253c66'
    );
    b.box(0.53, 0.37, s * 0.817, 0.18, 0.127, 0.03, ink);
    b.box(-1.53, 0.56, s * 0.405, 0.05, 0.029, 0.55, '#ff9788');
    b.box(1.495, 0.433, s * 0.48, 0.069, 0.092, 0.35, white);
    b.box(1.38, 0.534, s * 0.48, 0.18, 0.02, 0.284, '#aafaff');
    b.box(-1.537, 0.56, s * 0.477, 0.046, 0.094, 0.36, '#ff3843');
    b.box(-1.32, 0.827, s * 0.47, 0.075, 0.31, 0.062, dark);
    b.box(-1.34, 1.009, s * 0.81, 0.265, 0.147, 0.047, shell);
    b.box(-1.557, 0.216, s * 0.478, 0.078, 0.084, 0.185, '#6f9cb2');
    for (const x of [-0.98, 0.98]) {
      for (let j = 0; j < 16; j++) {
        const wheel = (n, r, z) => [
          x + r * Math.cos((n * PI) / 8),
          0.309 + r * Math.sin((n * PI) / 8),
          s * z,
        ];
        b.quad(
          wheel(j, 0.303, 0.884),
          wheel(j + 1, 0.303, 0.884),
          wheel(j + 1, 0.303, 0.69),
          wheel(j, 0.303, 0.69),
          dark
        );
        b.quad(
          wheel(j, 0.303, 0.884),
          wheel(j + 1, 0.303, 0.884),
          wheel(j + 1, 0.199, 0.887),
          wheel(j, 0.199, 0.887),
          '#0b1225'
        );
        b.quad(
          wheel(j, 0.197, 0.89),
          wheel(j + 1, 0.197, 0.89),
          wheel(j + 1, 0.035, 0.897),
          wheel(j, 0.035, 0.897),
          j % 2 ? '#537196' : '#1c2e4b'
        );
      }
      b.box(x, 0.319, s * 0.899, 0.094, 0.081, 0.01, lava);
    }
  }
  b.box(-1.34, 0.99, 0, 0.234, 0.066, 1.66, dark);
  b.box(-1.439, 1.024, 0, 0.05, 0.016, 1.54, shell);
  b.make(app, 'Body, glazing, wheels and aero', makePaint(app, null, ghost && !preview ? 0.73 : 1), root);
  if (!ghost || preview) {
    const s = new Batch();
    for (let i = 0; i < 24; i++) {
      let a = (i * turn) / 24,
        c = a + turn / 24;
      s.quad(
        [1.88 * cos(a), 0.022, sin(a) * 1.06],
        [1.88 * cos(c), 0.022, sin(c) * 1.06],
        [0, 0.022, 0],
        [0, 0.022, 0],
        '#02071a'
      );
    }
    s.make(app, 'Contact shadow', makePaint(app, null, 0.62), root);
  }
  return root;
}
// Exact race meshes for optional offline garage/leaderboard previews.
export function buildRacerPreview(app,index=0){
  const key=Math.min(3,Math.max(0,Math.floor(index)||0));
  return key===0?racer(app,false):racer(app,true,rivalPaints[key-1],true);
}
export function buildArena(app) {
  const flat = makePaint(app, null);
  // Dark apron continues beyond the detailed stadium atlas in the wider slow view.
  const apron = new Batch();
  apron.quad([-160,-.035,-160],[160,-.035,-160],[160,-.035,160],[-160,-.035,160],'#111c30');
  apron.make(app,'Outer stadium apron',flat);
  const ground = new Batch();
  ground.quad([-72, 0, -45], [72, 0, -45], [72, 0, 45], [-72, 0, 45]);
  ground.make(app, 'Asphalt and circuit markings', makePaint(app, groundMap(Math.min(6048, app.graphicsDevice.maxTextureSize))));
  const labels = [];
  function label(name, x, z, w, d, mat) {
    const item = new Batch();
    item.quad(
      [-w / 2, 0.017, -d / 2],
      [w / 2, 0.017, -d / 2],
      [w / 2, 0.017, d / 2],
      [-w / 2, 0.017, d / 2]
    );
    const tile = item.make(app, name, mat);
    tile.setPosition(x, 0, z);
    labels.push(tile);
  }
  label('Infield logo', 0, 0, 24, 13.3, makePaint(app, islandMap()));
  for (let i = 1; i <= 4; i++) {
    const mat = makePaint(app, markerMap(i));
    for (const d of [18.72, 33.57]) {
      const p = course((i * PERIMETER) / 4, d);
      label('Marker ' + i, p.x, p.z, 4.18, 2.74, mat);
    }
  }
  let rotated = false;
  const sky = new Batch();
  for (let i = 0; i < 112; i++) {
    let a = (i * turn) / 112,
      b = ((i + 1) * turn) / 112;
    sky.quad(
      polar(a, 85, 81),
      polar(b, 85, 81),
      polar(b, 85, -7),
      polar(a, 85, -7),
      white,
      1,
      i / 112,
      (i + 1) / 112
    );
  }
  sky.make(app, 'Polar night skyline', makePaint(app, horizon()));
  // Sharp, actual mesh strips preserve clear road edges under a close camera.
  const lanePaint = new Batch();
  const segs = 320;
  function strip(a, b, radius, width, y, color) {
    const q = (s, r) => { const p = course(s,r); return [p.x,y,p.z]; };
    lanePaint.quad(q(a,radius-width/2),q(b,radius-width/2),q(b,radius+width/2),q(a,radius+width/2),color);
  }
  for(let i=0;i<segs;i++){
    const a=i*PERIMETER/segs,b=(i+1)*PERIMETER/segs;
    const x=course((a+b)*0.5).x;
    const bend=Math.abs(x)>26.01;
    for (const r of [21.12,30.88])
      strip(a,b,r,.63,.012,Math.floor(i/2)%2 ? '#edf3f5' : bend ? '#de5049' : '#3273b8');
    for(const r of [21.94,30.06]) strip(a,b,r,.09,.013,'#f1f5f5');
    for(const r of [21.54,30.46]) strip(a,b,r,.10,.013,'#35cce3');
  }
  lanePaint.make(app,'Crisp geometric kerbs and track boundaries',flat);
  const staticBatch = new Batch(),
    ads = new Batch(),
    crowd = new Batch(),
    trees = new Batch();
  const at = (s, r, y, t = 0) => {
    const { x, z, normal } = course(s, r);
    return [x - sin(normal) * t, y, z + cos(normal) * t];
  };
  const post = (batch, s, r, y, t, w, h, d, c) =>
    batch.box(...at(s, r, y, t), w, h, d, c, course(s).normal);
  // Road-edge guardrails are closed beams, not apron scenery. The physical
  // collision model uses these exact asphalt-edge faces (R21.6 / R30.4).
  const railBatch=new Batch();
  const railFaces={inner:21.6,outer:30.4};
  for(let i=0;i<320;i++){
    const a=i*PERIMETER/320,b=(i+1)*PERIMETER/320;
    for(const key of ['inner','outer']){
      const r=railFaces[key],side=key==='inner'?-1:1,back=r+side*.31,h=key==='inner'?.64:.85;
      const stripe=i%12<6?'#e3f5fc':key==='outer'?'#2abbd5':'#f0a24e';
      railBatch.quad(at(a,r,0),at(b,r,0),at(b,r,h),at(a,r,h),'#344b68');
      railBatch.quad(at(a,back,0),at(b,back,0),at(b,back,h),at(a,back,h),'#172940');
      railBatch.quad(at(a,r,h),at(b,r,h),at(b,back,h),at(a,back,h),stripe);
      railBatch.quad(at(a,r-side*.003,h-.09),at(b,r-side*.003,h-.09),at(b,r-side*.003,h),at(a,r-side*.003,h),stripe);
      railBatch.quad(at(a,r-side*.003,.12),at(b,r-side*.003,.12),at(b,r-side*.003,.19),at(a,r-side*.003,.19),'#8396ab');
      if(i%8===0)post(staticBatch,a,back+side*.05,h*.55,0,.22,h*1.10,.28,'#26394f');
    }
  }
  railBatch.make(app,'Continuous asphalt-edge guardrails',flat);
  for (let i = 0; i < 96; i++) {
    const a = (i * PERIMETER) / 96,
      b = ((i + 1) * PERIMETER) / 96;
    ads.quad(
      at(a, 30.394, .70),
      at(b, 30.394, .70),
      at(b, 30.394, .20),
      at(a, 30.394, .20),
      white,
      1,
      (i % 4) / 4,
      ((i % 4) + 1) / 4
    );
    if (i % 8 === 0) {
      const q = ((i + 4) * PERIMETER) / 96;
      crowd.quad(
        at(q, 42, 4.35, 7.28),
        at(q, 42, 4.35, -7.28),
        at(q, 37.1, 1.2, -7.28),
        at(q, 37.1, 1.2, 7.28)
      );
      post(staticBatch, q, 42, 2.06, 0, 0.38, 4.18, 14.8, '#2c3b61');
      post(staticBatch, q, 41.97, 4.37, 0, 0.46, 0.12, 14.8, i % 16 ? ice : lava);
      for (const j of [-7.5, 7.5]) {
        post(staticBatch, q, 42, 2.72, j, 0.21, 5.44, 0.18, ink);
        post(staticBatch, q, 42, 5.47, j, 0.25, 0.12, 0.22, '#ff715d');
      }
    }
    if (i % 4 === 0) {
      post(staticBatch, a, 37.25, 3.37, 0, 0.18, 6.74, 0.16, '#3b5069');
      post(staticBatch, a, 37.25, 6.67, 0, 0.4, 0.9, 2.95, ink);
      for (let j = -2; j <= 2; j++) post(staticBatch, a, 36.99, 6.68, j * 0.568, 0.11, 0.62, 0.48, white);
      post(staticBatch, a, 37.25, 7.14, 0, 0.34, 0.08, 2.91, ice);
    }
  }
  // Two low paddocks, each with a service row. The track is clear of scenery.
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const x = (15 + 2 * j) * side;
      staticBatch.box(x, 1.04, 0, 1.94, 2.08, 5.64, '#243c5e');
      staticBatch.box(x, 2.13, 0, 1.88, 0.16, 5.7, j % 4 === 0 ? ice : '#536e95');
      staticBatch.box(x, 2.25, 0, 1.36, 0.11, 4.72, '#20344c');
      staticBatch.box(x, 2.34, 0, 0.92, 0.13, 1.62, '#47617a');
      for (const k of [-1, 1]) {
        staticBatch.box(x, 0.88, k * 2.86, 1.55, 1.48, 0.1, '#09152e');
        staticBatch.box(x, 1.81, k * 2.95, 1.67, 0.14, 0.14, j % 4 === 0 ? lava : mint);
        if ((j + k + side) % 3 === 0) {
          staticBatch.box(x, 0.31, k * 5.12, 1.29, 0.6, 2.4, j % 2 ? lava : '#73aaee');
          staticBatch.box(x, 0.69, k * 5.12, 1.1, 0.23, 1.12, ink);
        }
      }
    }
  }
  for (let i = 0; i < 84; i++) {
    const t = ((i + 0.5) * PERIMETER) / 84,
      r = 10.7 + ((i * 17) % 5) * 1.23,
      h = 1.35 + ((i * 5) % 7) * 0.31;
    const [x, , z] = at(t, r, 0);
    if (Math.abs(x) < 7 || (Math.abs(x) < 31 && Math.abs(z) < 8.3)) continue;

    trees.box(x, 0.4, z, 0.21, 0.8, 0.21, '#46374a');
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 7; k++) {
        const point = (q, R, y) => [x + R * cos((q * turn) / 7), y, z + R * sin((q * turn) / 7)];
        const d = h * (0.36 - j * 0.065),
          u = h * (0.14 + j * 0.225);
        const top = point(k, 0, u + h * 0.52);
        trees.quad(
          point(k, d, u),
          point(k + 1, d, u),
          top,
          top,
          ['#1a474c', '#206764', '#46a195'][j],
          0.58 + 0.06 * k
        );
      }
  }
  trees.make(app, 'Infield pines', flat);
  staticBatch.make(app, 'Kerbs, seating, boundary and stadium lights', flat);
  ads.make(app, 'Racing perimeter', makePaint(app, board('ad')));
  crowd.make(app, 'Grandstands', makePaint(app, board('stand')));
  const gates = [];
  for (let g = 0; g < 4; g++) {
    const a = ((g + 1) * PERIMETER) / 4;
    const group = [];
    for (let active of [false, true]) {
      const b = new Batch(),
        sign = new Batch(),
        glow = active ? mint : '#6894cb';
      for (let r of [20.75, 31.25]) {
        post(b, a, r, 1.89, 0, 0.37, 3.78, 0.44, ink);
        post(b, a, r, 1.98, -0.264, 0.22, 3.45, 0.084, glow);
        post(b, a, r, 0.23, 0, 0.86, 0.46, 0.87, glow);
        post(b, a, r, 3.97, 0, 0.83, 0.24, 0.84, glow);
      }
      post(b, a, 26, 0.027, 0, 8.78, 0.018, active ? 0.22 : 0.08, glow);
      const side = b.make(app, 'Sector ' + (g + 1) + ' posts', flat);
      sign.quad(
        at(a, 31.36, 4.63, -0.26),
        at(a, 20.64, 4.63, -0.26),
        at(a, 20.64, 3.3, -0.26),
        at(a, 31.36, 3.3, -0.26)
      );
      const arch = sign.make(
        app,
        'Sector ' + (g + 1) + ' gantry',
        makePaint(app, board('gate', g + 1, active))
      );
      group.push({ side, arch });
    }
    gates.push(group);
  }
  const player = racer(app, false);
  const phantoms = rivalPaints.map(paint => racer(app, true, paint));

  // All visual feedback uses a bounded reusable mesh pool. No transforms
  // write back to physics, no per-frame mesh construction or external assets.
  const bounded = n=>Math.max(0,Math.min(1,Number(n)||0));
  const additive = alpha=>{
    const m=makePaint(app,null,alpha);
    m.blendType=pc.BLEND_NORMAL;
    m.depthWrite=false;
    m.update();
    return m;
  };
  const blueFlame=additive(.66),warmFlame=additive(.82),hotFlame=additive(.91);
  const smokePaint=makePaint(app,null,.19);
  // 3D tapered flames: actual radial rings rather than cross-ribbons, with
  // a nested warm center, blue outer edge, and bright ignition core.
  function plume(length,width,colour,bend=0){
    const mesh=new Batch(),profile=[[0,.42],[.11,1],[.27,.91],[.48,.63],[.70,.39],[.9,.13],[1,.015]];
    const radial=10;
    function point(i,j){
      const [u,v]=profile[i],angle=j*turn/radial;
      return [-u*length,cos(angle)*width*v*.78,sin(angle)*width*v+bend*u*u];
    }
    for(let i=0;i<profile.length-1;i++)
      for(let j=0;j<radial;j++)
        mesh.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),colour,1);
    return mesh;
  }
  function makeSmokePuff(parent,i){
    const b=new Batch(),rings=[[-.39,.12],[-.22,.65],[0,.84],[.23,.62],[.4,.11]],n=9;
    const point=(k,j)=>[cos(j*turn/n)*rings[k][1],rings[k][0],sin(j*turn/n)*rings[k][1]];
    for(let k=0;k<rings.length-1;k++)
      for(let j=0;j<n;j++)b.quad(point(k,j),point(k+1,j),point(k+1,j+1),point(k,j+1),'#9ba9ba',.8+.12*(j%2));
    const p=b.make(app,'Drift smoke '+i,smokePaint,parent);p.enabled=false;return p;
  }
  function makeFx(parent,palette=null){
    const exhaust=[];
    for(const side of [-1,1]){
      const pivot=new pc.Entity('Exhaust plume '+side);parent.addChild(pivot);
      pivot.setLocalPosition(-1.64,.24,side*.478);pivot.enabled=false;
      plume(1.08,.18,palette?palette.edge:'#566fff',.026*side).make(app,'Blue exhaust envelope',blueFlame,pivot);
      plume(.83,.114,palette?palette.core:'#ff954d',.018*side).make(app,'Warm combustion core',warmFlame,pivot);
      plume(.34,.052,'#fbf5c7',0).make(app,'Ignition hotspot',hotFlame,pivot);
      exhaust.push(pivot);
    }
    const sparks=[];
    for(let i=0;i<12;i++){
      const b=new Batch();
      b.box(0,0,0,palette?.25:.16,palette?.043:.028,palette?.045:.034,i%3===0?'#fffbe0':palette?palette.spark:'#ffb75d');
      b.box(-.12,0,0,palette?.18:.10,.020,.023,palette?palette.edge:'#ee6a28');
      const e=b.make(app,'Contact and exhaust spark '+i,flat,parent);e.enabled=false;sparks.push(e);
    }
    const smoke=palette?[]:Array.from({length:8},(_,i)=>makeSmokePuff(parent,i));
    return {exhaust,sparks,smoke,palette};
  }
  const carFx=makeFx(player);
  const rivalEffects=[{edge:'#9657ff',core:'#e3baff',spark:'#d89cff'},{edge:'#ef7b35',core:'#ffce79',spark:'#ffbd5e'},{edge:'#4286f9',core:'#9bdefa',spark:'#7bd9ff'}];
  const ghostFx=phantoms.map((car,i)=>makeFx(car,rivalEffects[i]));
  function applyFx(fx,state,simTime,input,enabled){
    const speed=Math.max(0,Number(state.speed)||0),throttle=enabled?bounded(input.throttle):0;
    const boost=enabled?bounded(input.intensity):0;
    const collision=enabled?bounded(input.collision):0;
    const acceleration=Number(input.acceleration)||0;
    const drift=enabled&&!!input.drift&&speed>2;
    const brake=enabled&&!!input.brake&&speed>3;
    const firing=throttle>.15 && speed>.3 && !brake && (!fx.palette||acceleration>.2);
    let length=0;
    for(const [i,e] of fx.exhaust.entries()){
      e.enabled=boost>.015 || firing;
      if(!e.enabled)continue;
      const flicker=.95+.05*sin(simTime*34+i*1.9);
      const peak=boost>.015?(.34+2.65*boost):fx.palette?(.16+.56*bounded(acceleration/9)):(.10+.22*throttle*(.78+.22*sin(simTime*17+i)));
      const breadth=boost>.015?(.55+1.10*boost):fx.palette?(.45+.37*bounded(acceleration/9)):(.39+.18*throttle);
      e.setLocalScale(peak*flicker,breadth,breadth);
      length=Math.max(length,1.08*peak*flicker);
    }
    fx.sparks.forEach((e,i)=>{
      // Wall contact emits a wider fan, and ordinary throttle has only an
      // intermittent small exhaust pop. Drift/brake remain wheel-local.
      const t=(simTime*(collision>.01?5.2:boost>.015?6.5:4.1)+i*.239)%1;
      const side=i%2?1:-1;
      const contact=collision>.025 && i<Math.max(4,Math.ceil(collision*12));
      const slip=(brake||drift) && i<(drift?12:7);
      const burst=boost>.015 && i<Math.ceil(6*boost);
      const pop=firing && i<2 && t<.23;
      e.enabled=(contact||slip||burst||pop) && t<(contact?.88:.74);
      if(!e.enabled)return;
      const x=contact?(.65-t*(1.7+collision*1.8)):slip?(-.92-t*1.3):-1.65-t*(.32+2.6*boost);
      const z=side*(contact?.92+t*(.55+collision*.5):slip?.88+t*(drift?.69:.30):.48+.2*t);
      e.setLocalPosition(x,.08+.15*sin(t*PI)*(contact?1.8:1),z);
      e.setLocalEulerAngles(0,side*(contact?50+26*t:8+20*t),0);
      const scale=(contact?.75+.65*collision:.42+.62*boost)+.28*(1-t);
      e.setLocalScale(scale,scale,scale);
    });
    fx.smoke.forEach((e,i)=>{
      const t=(simTime*1.85+i*.153)%1;
      e.enabled=drift && t<.94;
      if(!e.enabled)return;
      const side=i%2?1:-1,spread=.15+.68*t;
      e.setLocalPosition(-.95-2.4*t,.10+.21*t,side*(.82+spread*.62));
      const size=.16+.72*sin(t*PI*.76);
      e.setLocalScale(size,size*.72,size);
    });
    return {exhaust:fx.exhaust.filter(e=>e.enabled).length,sparks:fx.sparks.filter(e=>e.enabled).length,smoke:fx.smoke.filter(e=>e.enabled).length,flameLength:length,collision,acceleration,throttle,boost,drift,brake,contactKind:input.contactKind||''};
  }
  // World-space contact flash: unlike wheel-local motes, it stays on the
  // actual barrier hit point after the rebounding car has moved away.
  function makeWallImpact(label){
  const wallSparks=[];
  for(let i=0;i<24;i++){
    const b=new Batch();
    // A hot white head and longer amber trail, with a visible cross side.
    b.box(.24,0,0,.55,.17,.17,'#fff8da');
    b.box(-.36,0,0,.92,.12,.12,'#ffab36');
    b.box(-.94,0,0,.48,.067,.067,'#df6c1c');
    const e=b.make(app,label+' wall impact streak '+i,flat);e.enabled=false;wallSparks.push(e);
  }
  const glowMaterial=makePaint(app,null,.44);
  const flashMesh=new Batch();
  // Radial cross planes read clearly from both overhead and low chase views.
  for(let k=0;k<16;k++){
    const a=k*turn/16,b=(k+1)*turn/16;
    const x0=cos(a),z0=sin(a),x1=cos(b),z1=sin(b);
    flashMesh.quad([0,.025,0],[x0,.025,z0],[x1,.025,z1],[0,.025,0],'#ffb43e');
    flashMesh.quad([0,0,0],[0,x0,z0],[0,x1,z1],[0,0,0],'#ffd47b');
  }
  const wallGlowEntity=flashMesh.make(app,label+' wall hit flash envelope',glowMaterial);
  wallGlowEntity.enabled=false;
  const hotMesh=new Batch();
  hotMesh.box(0,.06,0,.34,.20,.34,'#fffbdf');
  const wallCore=hotMesh.make(app,label+' wall hit white-hot core',flat);
  wallCore.enabled=false;
  let frozenWallHit=null,wallTime=0,wallKind='',wallSparkCount=0,wallEnvelope=0;
  function wallImpact(r,extras,active){
    const kind=extras.contactKind||'';
    const remaining=active?Math.max(0,Math.min(.45,Number(extras.contactTime)||0)):0;
    const onWall=remaining>0&&(kind==='inner'||kind==='outer');
    if(!onWall){
      frozenWallHit=null;wallTime=0;wallKind='';wallEnvelope=0;wallSparkCount=0;
      for(const e of wallSparks)e.enabled=false;
      wallGlowEntity.enabled=wallCore.enabled=false;
      return;
    }
    if(!frozenWallHit||remaining>wallTime+.015||kind!==wallKind){
      const provided=extras.hitPoint;
      const hx=provided&&Number.isFinite(provided.x)?provided.x:r.x;
      const hz=provided&&Number.isFinite(provided.z)?provided.z:r.z;
      const foot=Math.min(26,Math.max(-26,hx)),dx=hx-foot,dz=hz;
      const d=Math.hypot(dx,dz);
      const radialX=d>1e-6?dx/d:0,radialZ=d>1e-6?dz/d:-1;
      const wallRadius=railFaces[kind],roadSide=kind==='outer'?-1:1;
      frozenWallHit={
        x:foot+radialX*wallRadius,z:radialZ*wallRadius,
        nx:radialX*roadSide,nz:radialZ*roadSide,
        strength:Math.max(.28,bounded(extras.collision)/(Math.max(.15,remaining/.45)))
      };
      frozenWallHit.strength=bounded(frozenWallHit.strength);
    }
    wallTime=remaining;wallKind=kind;
    const hit=frozenWallHit,age=1-remaining/.45,life=1-age;
    const intensity=hit.strength;
    wallEnvelope=intensity*Math.pow(life,.65);
    const radius=.54+2.05*Math.pow(life,.7)*intensity;
    wallGlowEntity.enabled=wallEnvelope>.035;
    wallCore.enabled=wallEnvelope>.12;
    const gx=hit.x+hit.nx*.16,gz=hit.z+hit.nz*.16;
    wallGlowEntity.setPosition(gx,.24,gz);
    wallGlowEntity.setEulerAngles(0,-Math.atan2(hit.nz,hit.nx)*180/PI,0);
    wallGlowEntity.setLocalScale(radius,.55*radius,radius);
    wallCore.setPosition(gx,.31,gz);
    wallCore.setLocalScale(.65+1.4*wallEnvelope,.65+wallEnvelope,.65+1.4*wallEnvelope);
    wallSparkCount=0;
    wallSparks.forEach((e,i)=>{
      const delay=(i%5)*.027,localAge=Math.max(0,age-delay),particleLife=Math.max(0,1-localAge);
      e.enabled=age+.10>=delay&&particleLife>.08&&i<Math.ceil(12+12*intensity);
      if(!e.enabled)return;
      wallSparkCount++;
      // Tangential fans alternate sides, but all point away from the wall.
      const spread=((i*7)%23-11)/11*1.21;
      const dirX=hit.nx*cos(spread)-hit.nz*sin(spread),dirZ=hit.nx*sin(spread)+hit.nz*cos(spread);
      const travel=(.45+(.62+4.1*localAge)*(1+.65*intensity))*(.67+.33*((i*13)%19)/18);
      const rise=.13+Math.sin(localAge*PI)*(.50+.65*intensity)*(.62+.38*((i*3)%11)/10);
      e.setPosition(hit.x+dirX*travel,rise,hit.z+dirZ*travel);
      e.setEulerAngles(0,-Math.atan2(dirZ,dirX)*180/PI,0);
      const streak=(.44+.56*intensity)*(.45+.60*particleLife);
      e.setLocalScale(streak,.8+.45*particleLife,.8+.45*particleLife);
    });
  }
  return {update:wallImpact,state:()=>({wallSparkCount,wallGlow:wallGlowEntity.enabled,wallHit:frozenWallHit?{x:frozenWallHit.x,z:frozenWallHit.z,nx:frozenWallHit.nx,nz:frozenWallHit.nz}:null,wallEnvelope})};
  }
  const playerWall=makeWallImpact('Player');
  const ghostWalls=phantoms.map((_,i)=>makeWallImpact('Rival '+(i+1)));
  // Flat high-contrast silhouettes and a heading marker stay visible in plan view.
  const tags = [];
  for (const [index, parent] of [player, ...phantoms].entries()) {
    const tag = new Batch(),
      c = index ? rivalPaints[index-1].tag : '#72ffdb';
    tag.box(0, 1.12, 0, 2.98, 0.01, 1.62, c);
    tag.box(0.01, 1.15, 0, 1.25, 0.013, 1.29, index ? rivalPaints[index-1].tagDark : ink);
    tag.box(-1.28, 1.15, 0, 0.21, 0.015, 1.63, ink);
    tag.box(1.39, 1.15, 0, 0.16, 0.015, 1.58, white);
    if (!index) {
      tag.quad([1.93, 1.2, -0.73], [2.82, 1.2, 0], [1.93, 1.2, 0.73], [2.2, 1.2, 0], mint);
      for (let k of [-1, 1]) tag.box(-1.62, 1.16, k * 0.57, 0.19, 0.015, 0.42, lava);
    }
    tags.push(tag.make(app, 'Overhead livery', flat, parent));
  }
  const camera = new pc.Entity('Race camera');
  camera.addComponent('camera', {
    clearColor: new pc.Color(0.025, 0.05, 0.15),
    nearClip: 0.055,
    farClip: 225,
  });
  app.root.addChild(camera);
  const cam = camera.camera;
  function position(e, s) {
    e.setPosition(s.x, 0, s.z);
    e.setEulerAngles(0, (-s.heading * 180) / PI, 0);
  }
  let zoomFactor = 1, previousTime = -1, previousMode = -1, activeLead = 0, visualIntensity = 0, flameLength = 0, actualShake = 0, collisionFX=0, flashTime=0, playerVisible=true;
  let fxState={exhaust:0,sparks:0,smoke:0,flameLength:0,collision:0}, rivalFxState=[];
  let boostOn=false,boostBegan=0,boostCameraEnvelope=0,cameraShake=0;
  function frame(r, ghost, mode, phase, layout, extras = {}) {
    position(player, r);
    const rivals = [ghost, ...(extras.ghosts || [])];
    const elapsed = Math.max(0, r.elapsed || 0);
    const boostFX = phase === 'racing' && !!extras.boost;
    const rawIntensity=extras.intensity == null ? 1 : Number(extras.intensity);
    visualIntensity=boostFX ? Math.min(1,Math.max(0,Number.isFinite(rawIntensity)?rawIntensity:0)) : 0;
    // Slightly stronger initial camera impulse, tapering with the burn.
    // Timings derive exclusively from simulation seconds, never wall clock.
    if(boostFX&&(!boostOn||elapsed<boostBegan))boostBegan=elapsed;
    boostOn=boostFX;
    const boostAge=boostFX?Math.max(0,elapsed-boostBegan):0;
    boostCameraEnvelope=boostFX?visualIntensity*(.68+.32*Math.exp(-boostAge*5.5)):0;
    const tremor=boostCameraEnvelope*.044*Math.sin(elapsed*36);
    actualShake=Math.abs(tremor);
    if(boostFX && mode!==3){
      const heading=r.heading || 0;
      player.setPosition(r.x-Math.sin(heading)*tremor,0,r.z+Math.cos(heading)*tremor);
      player.setEulerAngles(0,-heading*180/PI+visualIntensity*.20*Math.sin(elapsed*31),0);
    }
    collisionFX=phase==='racing'?bounded(extras.collision):0;
    playerWall.update(r,extras,phase==='racing'||phase==='paused');
    const {wallEnvelope}=playerWall.state();
    const contactAge=Math.max(0,.45-Math.max(0,Number(extras.contactTime)||0));
    const contactImpulse=collisionFX*.12*Math.exp(-contactAge*9)*Math.cos(contactAge*36);
    cameraShake=0;
    flashTime=Math.max(0,Number(extras.flash)||0);
    // Invulnerability flash lasts about one simulation second and affects the
    // player mesh only. No blink for ghosts, no phase-induced invisibility.
    playerVisible=flashTime<=0 || phase==='ready' || phase==='finish' || Math.floor(flashTime*10)%2===0;
    player.enabled=playerVisible;
    fxState=applyFx(carFx,r,elapsed,{throttle:extras.throttle,intensity:visualIntensity,brake:extras.brake,drift:extras.drift,collision:collisionFX},phase==='racing'&&playerVisible);
    flameLength=fxState.flameLength;
    rivalFxState=ghostFx.map((fx,i)=>{
      const racerState=rivals[i];
      const telemetry=(extras.rivalFX||[])[i]||{};
      const active=!!racerState&&!racerState.finished;
      ghostWalls[i].update(racerState||{},telemetry,active&&(phase==='racing'||phase==='paused'));
      return {...applyFx(fx,racerState||{},elapsed,telemetry,phase==='racing'&&active),
        ...ghostWalls[i].state()};
    });
    const intro = phase === 'ready',
      top = !intro && (mode === 0 || mode === 3),
      overview = top && mode === 3;
    if (rotated !== (overview && layout.portrait)) {
      rotated = overview && layout.portrait;
      for (const tile of labels) tile.setEulerAngles(0, rotated ? 90 : 0, 0);
    }
    for (const t of tags) t.enabled = overview;
    if (overview) {
      player.setPosition(r.x, 4, r.z);
    }
    // The three ghosts remain visible for the whole race, even after being
    // passed or finishing. Only their *display* position is parted near an
    // overlapping vehicle; simulation and reference times are untouched.
    const shown = [{x:r.x,z:r.z}];
    phantoms.forEach((e,i)=>{
      const g = rivals[i];
      e.enabled = !intro && !!g;
      if (!e.enabled) return;
      position(e,g);
      const h=g.heading || 0, sx=-sin(h), sz=cos(h);
      let x=g.x,z=g.z;
      const near=shown.reduce((d,v)=>Math.min(d,Math.hypot(v.x-x,v.z-z)),Infinity);
      if(near<2.1 && !(g.contactTime>0)){
        const direction=i===1?1:-1;
        const initial=(2.1-near)*direction;
        const options=[initial,-initial,initial+direction*1.78,-initial-direction*1.78];
        let best=-1;
        for(const d of options){
          let xx=g.x+sx*d,zz=g.z+sz*d;
          const foot=Math.min(26,Math.max(-26,xx)),dx=xx-foot,rad=Math.hypot(dx,zz)||1,clamped=Math.max(22.5,Math.min(29.5,rad));
          xx=foot+dx/rad*clamped;zz=zz/rad*clamped;
          const distance=shown.reduce((n,v)=>Math.min(n,Math.hypot(v.x-xx,v.z-zz)),Infinity);
          if(distance>best){best=distance;x=xx;z=zz;}
          if(distance>1.65)break;
        }
      }
      shown.push({x,z});
      e.setPosition(x,overview?4:0,z);
    });
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        const { side, arch } = gates[i][j];
        side.enabled = !!j === (r.nextGate === i && !r.finished);
        arch.enabled = side.enabled && !top && !intro;
      }
    if (top && !overview) {
      // Close, heading-up, genuine overhead tracking. The racing GT remains on the
      // ground; forward look-ahead leaves room for the approaching bend.
      cam.projection = pc.PROJECTION_ORTHOGRAPHIC;
      // Stopped/slow => broad half-course context; accelerating => readable
      // close car framing. Mobile limits the broadest magnification so the
      // player is never tiny during normal movement. Smoothstep eliminates
      // hard zoom thresholds. Race seconds, not wall-clock or frames.
      const speedNorm=Math.min(1,Math.max(0,r.speed/(layout.portrait?15:21)));
      const ease=speedNorm*speedNorm*(3-2*speedNorm);
      const slowFactor=layout.portrait?1.72:2.72;
      const normal=slowFactor+(1.00-slowFactor)*ease;
      const target=boostFX ? .89-.12*boostCameraEnvelope : wallEnvelope>.04 ? Math.min(normal,1.12+.35*(1-wallEnvelope)) : normal;
      const dt=Math.min(.55,Math.max(0,elapsed-previousTime));
      if(previousMode!==mode || previousTime<0 || elapsed<previousTime)zoomFactor=target;
      else zoomFactor+=(target-zoomFactor)*(1-Math.exp(-(boostFX||wallEnvelope>.04?12:5.5)*dt));
      previousTime=elapsed; previousMode=mode;
      cam.orthoHeight=layout.followScale*zoomFactor;
      const c = cos(r.heading), s = sin(r.heading);
      activeLead=layout.lead*zoomFactor;
      const shake=(boostFX ? .088*boostCameraEnvelope*sin(elapsed*28) : 0)+contactImpulse;
      cameraShake=Math.abs(shake);
      // At walking pace, bring the infield into the wide frame via a modest
      // side shift. It fades continuously before racing speeds.
      const foot=Math.min(26,Math.max(-26,r.x)), inwardX=foot-r.x,inwardZ=-r.z;
      const inwardLength=Math.hypot(inwardX,inwardZ)||1;
      const inwardSide=(-s*inwardX+c*inwardZ)/inwardLength;
      const sideContext=layout.portrait?0:6*Math.min(1,Math.max(0,(zoomFactor-1)/1.72))*inwardSide;
      camera.setPosition(r.x + c*activeLead - s*(shake+sideContext),54,r.z+s*activeLead+c*(shake+sideContext));
      camera.setEulerAngles(-90, -90-r.heading*180/PI, 0);
      return;
    }
    previousMode=intro?-1:mode; previousTime=elapsed;
    if (overview) {
      cam.projection = pc.PROJECTION_ORTHOGRAPHIC;
      cam.orthoHeight = layout.scale;
      camera.setPosition(layout.portrait ? layout.z : 0, 74, layout.portrait ? 0 : layout.z);
      camera.setEulerAngles(-90, layout.portrait ? 90 : 0, 0);
      return;
    }
    cam.projection = pc.PROJECTION_PERSPECTIVE;
    const thin = layout.width / layout.height < 0.85;
    if (intro) {
      const aspect = layout.width / layout.height;
      cam.fov = thin ? Math.min(82, Math.max(51, 32 / aspect)) : Math.max(41, 60 / aspect);
      camera.setPosition(4.6, 1.58, -22.25);
      camera.lookAt(thin ? 0 : -1, thin ? 0.23 : 0.88, thin ? -26 : -25.16);
      return;
    }
    const chase = mode === 1;
    const back = chase ? 5.6 : -0.38,
      h = chase ? 3.08 : 1.155;
    const c = cos(r.heading),
      s = sin(r.heading);
    cam.fov = (thin ? 80 : chase ? 55 : 63) + r.speed * 0.18;
    const chaseShake=(boostFX?.043*boostCameraEnvelope*sin(elapsed*29):0)+contactImpulse*.52;
    cameraShake=Math.abs(chaseShake);
    camera.setPosition(r.x-c*back-s*chaseShake,h,r.z-s*back+c*chaseShake);
    camera.lookAt(r.x + c * (chase ? 4 : 7), chase ? 0.46 : 0.29, r.z + s * (chase ? 4 : 7));
  }
  return { frame, camera, cameraLead: () => activeLead, visualState:()=>({rivals:phantoms.map(e=>e.enabled), exhaust:fxState.exhaust,sparks:fxState.sparks,smoke:fxState.smoke,zoomFactor,intensity:visualIntensity,flameLength,carShake:actualShake,collision:collisionFX,flash:flashTime,playerVisible,ghostFX:rivalFxState,...playerWall.state(),railFaces:{...railFaces},cameraShake,boostCameraEnvelope}) };
}
