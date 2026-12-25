import * as THREE from 'three';
import {
  BLOCK_D,
  BLOCK_W,
  METERS_PER_UNIT,
  getElevation,
  getSnowCondition,
  getSurfaceElevation,
  getTerrainNormal,
  getWorldData,
  isInsideBlock,
} from './worldData.js';

// True 1:1 scale factor in our 1 unit = 10 m world:
// Canonical rig height is ~1.45 -> 0.145 * 1.45 = 0.21 units (~2.1 m incl. spiky cartoon hair,
// eyes at ~1.68 m, skis ~2.25 m) — properly proportioned beside 25-35 m trees & 25 m lift stations!
const REAL_SKIER_SCALE = 0.145;

// Vibrant stylized cartoon ski suit palettes (hero = iconic cartoon crimson red!)
const RIDER_PALETTES = [
  { jacket: 0xe3362e, pants: 0xd92f28, ski: 0xe83b32, goggleFrame: 0xe3362e, hair: 0x6e4020, headStyle: 'spiky' },
  { jacket: 0x2d74d6, pants: 0x1e2c42, ski: 0xf2b729, goggleFrame: 0xf2b729, hair: 0x3b2518, headStyle: 'spiky' },
  { jacket: 0xf29f24, pants: 0x222c38, ski: 0x2890d8, goggleFrame: 0x222c38, hair: 0x8f592c, headStyle: 'beanie' },
  { jacket: 0x28a378, pants: 0x1d2b34, ski: 0xe64539, goggleFrame: 0xe64539, hair: 0x2c221e, headStyle: 'spiky' },
  { jacket: 0x8b4fd9, pants: 0x212438, ski: 0x35c2a8, goggleFrame: 0xf4f7fb, hair: 0x6b3f22, headStyle: 'beanie' },
  { jacket: 0xec5b78, pants: 0x24283a, ski: 0x3895e0, goggleFrame: 0x24283a, hair: 0x52311b, headStyle: 'helmet' },
];

// ============================================================================
// Shared Procedural Cartoon Textures & Geometries (created once, zero GC!)
// ============================================================================
let SHARED_ASSETS = null;

function createCartoonFaceTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Warm stylized cartoon peach skin base
  ctx.fillStyle = '#f8cea6';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle warm shading under chin & around crown
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(220, 155, 110, 0.14)');
  grad.addColorStop(0.45, 'rgba(255, 232, 205, 0.0)');
  grad.addColorStop(1.0, 'rgba(205, 130, 88, 0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // On Three.js SphereGeometry, +Z front face sits at u = 0.25 (x = 128 on 512px canvas)!
  // Let's verify: SphereGeometry sets x = -r*cos(phi)*sin(theta), z = r*sin(phi)*sin(theta).
  // At u = 0.25 (phi = pi/2), x = 0 and z = +r! That's exact +Z forward!
  const cx = 128;
  const cy = 136;

  // Rosy cartoon cheeks
  ctx.fillStyle = 'rgba(238, 128, 112, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx - 38, cy - 6, 16, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 38, cy - 6, 16, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive joyful wide white cartoon grin (prominently visible right below goggles & nose!)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 38, cy - 3);
  ctx.quadraticCurveTo(cx, cy + 10, cx + 38, cy - 3);
  ctx.quadraticCurveTo(cx + 32, cy + 38, cx, cy + 40);
  ctx.quadraticCurveTo(cx - 32, cy + 38, cx - 38, cy - 3);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4.6;
  ctx.strokeStyle = '#241812';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle cartoon tooth divider lines inside the grin
  ctx.clip();
  ctx.strokeStyle = 'rgba(36, 24, 18, 0.36)';
  ctx.lineWidth = 2.6;
  for (const dx of [-19, 0, 19]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx, cy - 5);
    ctx.lineTo(cx + dx * 0.85, cy + 42);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCartoonGoggleLensTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');

  // Glossy sky-blue alpine visor gradient (matching uploaded cartoon reference!)
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, '#44b5f5');
  g.addColorStop(0.45, '#7ad6ff');
  g.addColorStop(1.0, '#bcebff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  // Crisp diagonal glossy white cartoon reflection stripes!
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.lineTo(74, 0);
  ctx.lineTo(44, 128);
  ctx.lineTo(12, 128);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.beginPath();
  ctx.moveTo(86, 0);
  ctx.lineTo(100, 0);
  ctx.lineTo(70, 128);
  ctx.lineTo(58, 128);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
  ctx.beginPath();
  ctx.moveTo(166, 0);
  ctx.lineTo(192, 0);
  ctx.lineTo(162, 128);
  ctx.lineTo(138, 128);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(32, 54, 86, 0.42)');
  g.addColorStop(0.55, 'rgba(42, 68, 104, 0.18)');
  g.addColorStop(1.0, 'rgba(42, 68, 104, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Curved upturned-tip carving ski geometry (real shovel curl + tapered waist & tail!)
function createCurvedSkiGeometry() {
  const segs = 12;
  const len = 1.56;
  const zBack = -0.66;
  const positions = [];
  const indices = [];

  function skiProfile(t) {
    const z = zBack + t * len;
    // Slight twin/carving sidecut: wider tip & tail, narrower waist, smooth rounded nose
    let halfW = 0.066 - Math.sin(t * Math.PI) * 0.011;
    if (t > 0.86) halfW *= Math.cos(((t - 0.86) / 0.14) * Math.PI * 0.46);
    if (t < 0.06) halfW *= 0.72 + (t / 0.06) * 0.28;
    // Upturned cartoon ski shovel curve at front (+Z)!
    let y = 0.015;
    if (t > 0.74) {
      const u = (t - 0.74) / 0.26;
      y += u * u * 0.175;
    } else if (t < 0.08) {
      const u = (0.08 - t) / 0.08;
      y += u * u * 0.03;
    }
    const thick = t > 0.84 ? 0.018 : 0.028;
    return { z, halfW: Math.max(0.014, halfW), y, thick };
  }

  for (let i = 0; i <= segs; i++) {
    const p = skiProfile(i / segs);
    // 4 verts per cross-section: topL, topR, botL, botR
    positions.push(
      p.halfW, p.y + p.thick, p.z,
      -p.halfW, p.y + p.thick, p.z,
      p.halfW, p.y, p.z,
      -p.halfW, p.y, p.z
    );
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Top face
    indices.push(a + 0, b + 0, a + 1, a + 1, b + 0, b + 1);
    // Bottom face
    indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    // Left sidewall (+X)
    indices.push(a + 0, a + 2, b + 0, a + 2, b + 2, b + 0);
    // Right sidewall (-X)
    indices.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
  }
  // End caps
  indices.push(0, 1, 2, 1, 3, 2);
  const e = segs * 4;
  indices.push(e + 0, e + 2, e + 1, e + 1, e + 2, e + 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Curved upturned twin-tip snowboard geometry
function createCurvedSnowboardGeometry() {
  const segs = 12;
  const len = 1.44;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = (t - 0.5) * len;
    const endDist = Math.abs(t - 0.5) * 2;
    let halfW = 0.165 - (1 - endDist * endDist) * 0.022;
    if (endDist > 0.78) halfW *= Math.cos(((endDist - 0.78) / 0.22) * Math.PI * 0.45);
    let y = 0.016;
    if (endDist > 0.70) {
      const u = (endDist - 0.70) / 0.30;
      y += u * u * 0.125;
    }
    const thick = 0.026;
    positions.push(
      Math.max(0.03, halfW), y + thick, z,
      -Math.max(0.03, halfW), y + thick, z,
      Math.max(0.03, halfW), y, z,
      -Math.max(0.03, halfW), y, z
    );
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    indices.push(a + 0, b + 0, a + 1, a + 1, b + 0, b + 1);
    indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    indices.push(a + 0, a + 2, b + 0, a + 2, b + 2, b + 0);
    indices.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getSharedRiderAssets() {
  if (SHARED_ASSETS) return SHARED_ASSETS;
  SHARED_ASSETS = {
    faceTex: createCartoonFaceTexture(),
    goggleLensTex: createCartoonGoggleLensTexture(),
    shadowTex: createContactShadowTexture(),
    skiGeo: createCurvedSkiGeometry(),
    boardGeo: createCurvedSnowboardGeometry(),
    headGeo: new THREE.SphereGeometry(0.205, 16, 12),
    earGeo: new THREE.SphereGeometry(0.052, 8, 6),
    noseGeo: new THREE.SphereGeometry(0.036, 8, 6),
    hairSpikeGeo: new THREE.ConeGeometry(0.068, 0.21, 5),
    hairCapGeo: new THREE.SphereGeometry(0.212, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.60),
    beanieCapGeo: new THREE.SphereGeometry(0.215, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    beanieCuffGeo: new THREE.TorusGeometry(0.195, 0.036, 6, 14),
    pomGeo: new THREE.SphereGeometry(0.065, 8, 6),
    helmetGeo: new THREE.SphereGeometry(0.222, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    goggleFrameGeo: new THREE.BoxGeometry(0.27, 0.132, 0.08),
    goggleRimGeo: new THREE.CylinderGeometry(0.178, 0.178, 0.138, 16, 1, true, -0.88, 1.76),
    goggleLensGeo: new THREE.CylinderGeometry(0.184, 0.184, 0.102, 16, 1, true, -0.72, 1.44),
    goggleStrapGeo: new THREE.TorusGeometry(0.206, 0.026, 6, 16),
    puffTorsoBot: new THREE.SphereGeometry(0.195, 12, 8),
    puffTorsoMid: new THREE.SphereGeometry(0.208, 12, 8),
    puffTorsoTop: new THREE.SphereGeometry(0.195, 12, 8),
    hoodCollarGeo: new THREE.TorusGeometry(0.135, 0.055, 8, 12),
    hoodBackGeo: new THREE.SphereGeometry(0.125, 10, 8),
    pelvisGeo: new THREE.SphereGeometry(0.175, 10, 8),
    thighGeo: new THREE.CylinderGeometry(0.088, 0.076, 1.0, 9),
    shinGeo: new THREE.CylinderGeometry(0.078, 0.070, 1.0, 9),
    kneeGeo: new THREE.SphereGeometry(0.084, 8, 8),
    upperArmGeo: new THREE.CylinderGeometry(0.066, 0.058, 1.0, 8),
    foreArmGeo: new THREE.CylinderGeometry(0.058, 0.050, 1.0, 8),
    elbowGeo: new THREE.SphereGeometry(0.062, 8, 6),
    mittenGeo: new THREE.SphereGeometry(0.072, 8, 8),
    thumbGeo: new THREE.SphereGeometry(0.034, 6, 6),
    bootFootGeo: new THREE.BoxGeometry(0.135, 0.105, 0.28),
    bootCuffGeo: new THREE.CylinderGeometry(0.072, 0.076, 0.15, 8),
    bootToeGeo: new THREE.SphereGeometry(0.066, 8, 6),
    bindingGeo: new THREE.BoxGeometry(0.115, 0.036, 0.24),
    poleShaftGeo: new THREE.CylinderGeometry(0.013, 0.010, 0.98, 6),
    poleGripGeo: new THREE.CylinderGeometry(0.022, 0.020, 0.14, 6),
    poleBasketGeo: new THREE.CylinderGeometry(0.068, 0.068, 0.014, 10),
    zipperGeo: new THREE.BoxGeometry(0.022, 0.34, 0.02),
    pocketGeo: new THREE.BoxGeometry(0.095, 0.048, 0.025),
    shadowPlaneGeo: new THREE.PlaneGeometry(1.45, 1.85),

    // Shared materials
    skinMat: new THREE.MeshStandardMaterial({ color: 0xf8cea6, roughness: 0.72 }),
    bootDarkMat: new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.45, metalness: 0.12 }),
    bootToeMat: new THREE.MeshStandardMaterial({ color: 0xd6dfe8, roughness: 0.42 }),
    mittenMat: new THREE.MeshStandardMaterial({ color: 0x2b323c, roughness: 0.58 }),
    poleShaftMat: new THREE.MeshStandardMaterial({ color: 0x8ea0b5, roughness: 0.28, metalness: 0.65 }),
    poleDarkMat: new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.55 }),
    zipperMat: new THREE.MeshStandardMaterial({ color: 0x241d1c, roughness: 0.65 }),
    pomMat: new THREE.MeshStandardMaterial({ color: 0xf6f9fc, roughness: 0.9 }),
  };
  SHARED_ASSETS.faceMat = new THREE.MeshStandardMaterial({
    map: SHARED_ASSETS.faceTex,
    roughness: 0.68,
    metalness: 0.0,
  });
  SHARED_ASSETS.goggleLensMat = new THREE.MeshStandardMaterial({
    map: SHARED_ASSETS.goggleLensTex,
    roughness: 0.10,
    metalness: 0.26,
    side: THREE.DoubleSide,
  });
  SHARED_ASSETS.shadowMat = new THREE.MeshBasicMaterial({
    map: SHARED_ASSETS.shadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  return SHARED_ASSETS;
}

// ============================================================================
// Analytical 2-Bone IK Solver (Cold Smoke `08_skier.js` ik2 adapted to Three.js)
// Solves exact knee / elbow joint position between root (pA) and target (pB)
// bending cleanly toward poleDir (zero backwards knees, zero GC allocations!).
// ============================================================================
const _ikD = new THREE.Vector3();
const _ikDn = new THREE.Vector3();
const _ikP = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _limbDir = new THREE.Vector3();

function solveIK2(pA, pB, l1, l2, poleDir, outMid) {
  _ikD.subVectors(pB, pA);
  const rawLen = _ikD.length() || 1e-5;
  const maxLen = (l1 + l2) * 0.992;
  const minLen = Math.abs(l1 - l2) + 0.02;
  const L = THREE.MathUtils.clamp(rawLen, minLen, maxLen);
  _ikDn.copy(_ikD).multiplyScalar(1 / rawLen);

  const along = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const hSq = Math.max(0, l1 * l1 - along * along);
  const h = Math.sqrt(hSq);

  // Project poleDir orthogonal to bone chord dn
  const dot = poleDir.dot(_ikDn);
  _ikP.copy(poleDir).addScaledVector(_ikDn, -dot);
  if (_ikP.lengthSq() < 1e-6) _ikP.set(0, 0, 1);
  else _ikP.normalize();

  outMid.copy(pA).addScaledVector(_ikDn, along).addScaledVector(_ikP, h);
  return outMid;
}

function placeSegment(mesh, pA, pB) {
  mesh.position.lerpVectors(pA, pB, 0.5);
  _limbDir.subVectors(pB, pA);
  const len = _limbDir.length();
  if (len > 1e-4) {
    _limbDir.multiplyScalar(1 / len);
    mesh.quaternion.setFromUnitVectors(_upY, _limbDir);
    mesh.scale.set(1, len, 1);
  }
}

// ============================================================================
// Stylized Cartoon Skier / Snowboarder Rig with Full 2-Bone IK Anatomy!
// Local frame: +Z = Forward (ski tips), +Y = Up, +X = Skier's Left.
// ============================================================================
const RIG_LEN = {
  thigh: 0.34,
  shin: 0.33,
  uArm: 0.25,
  fArm: 0.23,
  hipHalfW: 0.115,
  stanceHalfW: 0.165,
  ankleH: 0.17,
};

function buildCartoonHead(assets, palette) {
  const headGroup = new THREE.Group();

  // Oversized joyful smiling cartoon head (front grin mapped directly onto +Z!)
  const skull = new THREE.Mesh(assets.headGeo, assets.faceMat);
  skull.scale.set(0.98, 1.03, 0.98);
  skull.castShadow = true;
  headGroup.add(skull);

  // Cute cartoon nose & ears
  const nose = new THREE.Mesh(assets.noseGeo, assets.skinMat);
  nose.position.set(0, -0.015, 0.205);
  nose.scale.set(1.0, 0.88, 1.12);
  headGroup.add(nose);

  const earL = new THREE.Mesh(assets.earGeo, assets.skinMat);
  earL.position.set(0.195, -0.02, -0.01);
  earL.scale.set(0.65, 1.05, 0.85);
  const earR = new THREE.Mesh(assets.earGeo, assets.skinMat);
  earR.position.set(-0.195, -0.02, -0.01);
  earR.scale.set(0.65, 1.05, 0.85);
  headGroup.add(earL, earR);

  // Chunky oversized cartoon ski goggles with glossy sky-blue curved visor!
  const goggleFrameMat = new THREE.MeshStandardMaterial({
    color: palette.goggleFrame ?? palette.jacket,
    roughness: 0.38,
    metalness: 0.08,
  });

  const goggleWrap = new THREE.Group();
  goggleWrap.position.set(0, 0.052, 0.0);
  headGroup.add(goggleWrap);

  // Elastic goggle strap wrapping around head
  const strap = new THREE.Mesh(assets.goggleStrapGeo, goggleFrameMat);
  strap.rotation.x = Math.PI * 0.5;
  strap.scale.set(0.99, 0.99, 1.35);
  goggleWrap.add(strap);

  // Chunky goggle housing & curved outer red bezel rim
  const gFrame = new THREE.Mesh(assets.goggleFrameGeo, goggleFrameMat);
  gFrame.position.set(0, 0, 0.140);
  gFrame.castShadow = true;
  goggleWrap.add(gFrame);

  const gRim = new THREE.Mesh(assets.goggleRimGeo, goggleFrameMat);
  gRim.position.set(0, 0, 0.055);
  goggleWrap.add(gRim);

  // Curved reflective sky-blue visor lens framed cleanly inside the chunky red rim!
  const gLens = new THREE.Mesh(assets.goggleLensGeo, assets.goggleLensMat);
  gLens.position.set(0, 0, 0.055);
  goggleWrap.add(gLens);

  // Expressive Cartoon Hair / Beanie / Helmet
  const style = palette.headStyle || 'spiky';
  if (style === 'spiky') {
    const hairMat = new THREE.MeshStandardMaterial({ color: palette.hair || 0x6e4020, roughness: 0.78 });
    const hairHiMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.hair || 0x6e4020).offsetHSL(0.01, 0.05, 0.08),
      roughness: 0.72,
    });

    // Base hair crown cap covering top & back of skull
    const hairCap = new THREE.Mesh(assets.hairCapGeo, hairMat);
    hairCap.position.set(0, 0.022, -0.028);
    hairCap.rotation.x = -0.22;
    hairCap.castShadow = true;
    headGroup.add(hairCap);

    // 7 iconic swept-back spiky cartoon hair tufts (just like uploaded reference!)
    const spikes = [
      { pos: [0.0, 0.25, 0.03], rot: [-0.48, 0, 0.05], s: [1.15, 1.15, 1.0], hi: true },
      { pos: [0.08, 0.24, -0.02], rot: [-0.62, 0, -0.35], s: [1.05, 1.18, 0.95], hi: false },
      { pos: [-0.08, 0.24, -0.02], rot: [-0.62, 0, 0.35], s: [1.05, 1.18, 0.95], hi: false },
      { pos: [0.02, 0.21, -0.11], rot: [-0.95, 0, -0.08], s: [1.12, 1.24, 1.0], hi: true },
      { pos: [0.13, 0.18, -0.09], rot: [-0.88, 0.25, -0.68], s: [0.92, 1.05, 0.88], hi: false },
      { pos: [-0.13, 0.18, -0.09], rot: [-0.88, -0.25, 0.68], s: [0.92, 1.05, 0.88], hi: false },
      { pos: [0.0, 0.14, -0.19], rot: [-1.32, 0, 0.0], s: [1.0, 1.02, 0.95], hi: false },
    ];
    for (const sp of spikes) {
      const m = new THREE.Mesh(assets.hairSpikeGeo, sp.hi ? hairHiMat : hairMat);
      m.position.set(...sp.pos);
      m.rotation.set(...sp.rot);
      m.scale.set(...sp.s);
      m.castShadow = true;
      headGroup.add(m);
    }
  } else if (style === 'beanie') {
    const beanieMat = new THREE.MeshStandardMaterial({ color: palette.jacket, roughness: 0.88 });
    const cap = new THREE.Mesh(assets.beanieCapGeo, beanieMat);
    cap.position.set(0, 0.04, -0.02);
    cap.rotation.x = -0.18;
    cap.castShadow = true;
    const cuff = new THREE.Mesh(assets.beanieCuffGeo, beanieMat);
    cuff.position.set(0, 0.10, -0.01);
    cuff.rotation.x = Math.PI * 0.45;
    const pom = new THREE.Mesh(assets.pomGeo, assets.pomMat);
    pom.position.set(0, 0.26, -0.09);
    pom.castShadow = true;
    headGroup.add(cap, cuff, pom);
  } else {
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x222934, roughness: 0.36, metalness: 0.12 });
    const helmet = new THREE.Mesh(assets.helmetGeo, helmetMat);
    helmet.position.set(0, 0.025, -0.018);
    helmet.rotation.x = -0.15;
    helmet.castShadow = true;
    headGroup.add(helmet);
  }

  return headGroup;
}

function buildSkiBootMesh(assets) {
  const boot = new THREE.Group();
  const foot = new THREE.Mesh(assets.bootFootGeo, assets.bootDarkMat);
  foot.position.set(0, 0.085, 0.02);
  foot.castShadow = true;
  const toe = new THREE.Mesh(assets.bootToeGeo, assets.bootToeMat);
  toe.position.set(0, 0.072, 0.148);
  toe.scale.set(0.98, 0.72, 0.92);
  const cuff = new THREE.Mesh(assets.bootCuffGeo, assets.bootDarkMat);
  cuff.position.set(0, 0.17, -0.025);
  cuff.rotation.x = 0.22;
  cuff.castShadow = true;
  const binding = new THREE.Mesh(assets.bindingGeo, assets.poleDarkMat);
  binding.position.set(0, 0.045, 0.0);
  boot.add(foot, toe, cuff, binding);
  return boot;
}

function buildPoleAssembly(assets) {
  const pole = new THREE.Group();
  // Origin is at hand grip; pole extends along local -Y!
  const grip = new THREE.Mesh(assets.poleGripGeo, assets.poleDarkMat);
  grip.position.set(0, -0.02, 0);
  const shaft = new THREE.Mesh(assets.poleShaftGeo, assets.poleShaftMat);
  shaft.position.set(0, -0.49, 0);
  shaft.castShadow = true;
  const basket = new THREE.Mesh(assets.poleBasketGeo, assets.poleDarkMat);
  basket.position.set(0, -0.89, 0);
  pole.add(grip, shaft, basket);
  return pole;
}

export function createMiniatureRider(palette, isSnowboarder = false, scale = 1.0) {
  const assets = getSharedRiderAssets();

  const root = new THREE.Group();
  // Grounded contact shadow disc right under the skis (scaled/faded during jumps!)
  const contactShadow = new THREE.Mesh(assets.shadowPlaneGeo, assets.shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.05;
  contactShadow.renderOrder = 2;
  root.add(contactShadow);

  // Main yaw-skid rig container (rotates with sideways hockey-stop beta!)
  const skierRig = new THREE.Group();
  root.add(skierRig);

  const jacketMat = new THREE.MeshStandardMaterial({ color: palette.jacket, roughness: 0.56 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: palette.pants, roughness: 0.64 });
  const skiMat = new THREE.MeshStandardMaterial({
    color: palette.ski ?? palette.board ?? 0xe83b32,
    roughness: 0.28,
    metalness: 0.18,
  });

  // 1. Skis / Snowboard + Chunky Boots (locked cleanly together so boots never detach during carves or hops!)
  const skiGroupL = new THREE.Group();
  const skiGroupR = new THREE.Group();
  let boardGroup = null;
  let boardMesh = null;

  if (isSnowboarder) {
    boardGroup = new THREE.Group();
    boardMesh = new THREE.Mesh(assets.boardGeo, skiMat);
    boardMesh.castShadow = true;
    boardGroup.add(boardMesh);

    // Expressive snowboard duck-stance bindings locked directly onto the board!
    const bootL = buildSkiBootMesh(assets);
    bootL.position.set(0, 0, 0.25);
    bootL.rotation.y = 1.18; // Front foot angled slightly toward nose (+Z)
    const bootR = buildSkiBootMesh(assets);
    bootR.position.set(0, 0, -0.25);
    bootR.rotation.y = 1.48; // Back foot angled slightly outward
    boardGroup.add(bootL, bootR);
    skierRig.add(boardGroup);
  } else {
    const skiMeshL = new THREE.Mesh(assets.skiGeo, skiMat);
    skiMeshL.castShadow = true;
    const bootL = buildSkiBootMesh(assets);
    skiGroupL.add(skiMeshL, bootL);
    skiGroupL.position.set(RIG_LEN.stanceHalfW, 0, 0);

    const skiMeshR = new THREE.Mesh(assets.skiGeo, skiMat);
    skiMeshR.castShadow = true;
    const bootR = buildSkiBootMesh(assets);
    skiGroupR.add(skiMeshR, bootR);
    skiGroupR.position.set(-RIG_LEN.stanceHalfW, 0, 0);

    skierRig.add(skiGroupL, skiGroupR);
  }

  // 2. Pelvis + 2-Bone IK Articulated Legs (Thigh -> Sculpted Knee -> Shin!)
  const pelvis = new THREE.Mesh(assets.pelvisGeo, pantsMat);
  pelvis.scale.set(1.12, 0.78, 0.96);
  pelvis.castShadow = true;
  skierRig.add(pelvis);

  const thighL = new THREE.Mesh(assets.thighGeo, pantsMat);
  const thighR = new THREE.Mesh(assets.thighGeo, pantsMat);
  const shinL = new THREE.Mesh(assets.shinGeo, pantsMat);
  const shinR = new THREE.Mesh(assets.shinGeo, pantsMat);
  const kneeL = new THREE.Mesh(assets.kneeGeo, pantsMat);
  const kneeR = new THREE.Mesh(assets.kneeGeo, pantsMat);
  for (const m of [thighL, thighR, shinL, shinR, kneeL, kneeR]) {
    m.castShadow = true;
    skierRig.add(m);
  }

  // 3. Puffy Quilted Cartoon Ski Jacket Upper Body + Hood + Expressive Head!
  const upperBody = new THREE.Group();
  skierRig.add(upperBody);

  const puffBot = new THREE.Mesh(assets.puffTorsoBot, jacketMat);
  puffBot.position.set(0, 0.09, 0);
  puffBot.scale.set(1.06, 0.68, 0.92);
  puffBot.castShadow = true;

  const puffMid = new THREE.Mesh(assets.puffTorsoMid, jacketMat);
  puffMid.position.set(0, 0.21, 0.01);
  puffMid.scale.set(1.08, 0.66, 0.94);
  puffMid.castShadow = true;

  const puffTop = new THREE.Mesh(assets.puffTorsoTop, jacketMat);
  puffTop.position.set(0, 0.33, 0.01);
  puffTop.scale.set(1.04, 0.62, 0.88);
  puffTop.castShadow = true;

  // Subtle front zipper seam & matching darker quilted jacket pocket patch (clean cartoon trim!)
  const pocketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(palette.jacket).multiplyScalar(0.74),
    roughness: 0.62,
  });
  const zipper = new THREE.Mesh(assets.zipperGeo, pocketMat);
  zipper.position.set(0, 0.21, 0.194);
  zipper.scale.set(0.65, 1.0, 0.65);
  const pocket = new THREE.Mesh(assets.pocketGeo, pocketMat);
  pocket.position.set(0.088, 0.125, 0.184);
  pocket.rotation.y = 0.35;

  // Cozy puffy hood + collar behind neck (just like cartoon reference!)
  const collar = new THREE.Mesh(assets.hoodCollarGeo, jacketMat);
  collar.position.set(0, 0.41, 0.0);
  collar.rotation.x = Math.PI * 0.48;
  const hoodBack = new THREE.Mesh(assets.hoodBackGeo, jacketMat);
  hoodBack.position.set(0, 0.40, -0.11);
  hoodBack.scale.set(1.18, 0.85, 1.05);
  hoodBack.castShadow = true;

  upperBody.add(puffBot, puffMid, puffTop, zipper, pocket, collar, hoodBack);

  const headGroup = buildCartoonHead(assets, palette);
  headGroup.position.set(0, 0.62, 0.025);
  upperBody.add(headGroup);

  // 4. Articulated 2-Bone Cartoon Arms + Chunky Mittens + Ski Poles with Baskets!
  const uArmL = new THREE.Mesh(assets.upperArmGeo, jacketMat);
  const fArmL = new THREE.Mesh(assets.foreArmGeo, jacketMat);
  const elbowL = new THREE.Mesh(assets.elbowGeo, jacketMat);
  const uArmR = new THREE.Mesh(assets.upperArmGeo, jacketMat);
  const fArmR = new THREE.Mesh(assets.foreArmGeo, jacketMat);
  const elbowR = new THREE.Mesh(assets.elbowGeo, jacketMat);
  for (const m of [uArmL, fArmL, elbowL, uArmR, fArmR, elbowR]) {
    m.castShadow = true;
    upperBody.add(m);
  }

  function buildMittenGroup(side) {
    const g = new THREE.Group();
    const palm = new THREE.Mesh(assets.mittenGeo, assets.mittenMat);
    palm.scale.set(0.95, 0.92, 1.12);
    palm.castShadow = true;
    const thumb = new THREE.Mesh(assets.thumbGeo, assets.mittenMat);
    thumb.position.set(-side * 0.055, 0.015, 0.02);
    g.add(palm, thumb);
    return g;
  }

  const handL = buildMittenGroup(1);
  const handR = buildMittenGroup(-1);
  upperBody.add(handL, handR);

  let poleL = null;
  let poleR = null;
  if (!isSnowboarder) {
    poleL = buildPoleAssembly(assets);
    poleR = buildPoleAssembly(assets);
    handL.add(poleL);
    handR.add(poleR);
  }

  root.scale.setScalar(scale);

  const rig = {
    root,
    contactShadow,
    skierRig,
    isSnowboarder,
    skiGroupL,
    skiGroupR,
    boardGroup,
    boardMesh,
    pelvis,
    thighL,
    thighR,
    shinL,
    shinR,
    kneeL,
    kneeR,
    upperBody,
    headGroup,
    uArmL,
    fArmL,
    elbowL,
    uArmR,
    fArmR,
    elbowR,
    handL,
    handR,
    poleL,
    poleR,
  };

  // Initialize into a clean athletic skiing stance
  poseCartoonRider(rig, { lean: 0, edge: 0, beta: 0, crouch: 0.24, tuck: 0, charge: 0, air: 0, swing: 0 });
  return rig;
}

// Scratch vectors for zero-GC per-frame 2-bone IK posing
const _hipL = new THREE.Vector3();
const _hipR = new THREE.Vector3();
const _ankL = new THREE.Vector3();
const _ankR = new THREE.Vector3();
const _kPosL = new THREE.Vector3();
const _kPosR = new THREE.Vector3();
const _kPoleL = new THREE.Vector3();
const _kPoleR = new THREE.Vector3();
const _shL = new THREE.Vector3();
const _shR = new THREE.Vector3();
const _hPosL = new THREE.Vector3();
const _hPosR = new THREE.Vector3();
const _elPosL = new THREE.Vector3();
const _elPosR = new THREE.Vector3();
const _elPoleL = new THREE.Vector3();
const _elPoleR = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _downY = new THREE.Vector3(0, -1, 0);

// ============================================================================
// Cold Smoke Inspired Real-Time 2-Bone IK Posing for Cartoon Skier & Snowboarder
// Supports downhill carving/skidding/tuck/ollie AND authentic Uphill Walk Modes:
// - Skier: Reverse-Pizza Herringbone (\ / splayed V-stance + alternating ski steps & pole pushes!)
// - Snowboarder: Rhythmic Uphill Bunny-Hop / Penguin-Jump climb (crouch -> hop -> land!)
// ============================================================================
export function poseCartoonRider(rig, p) {
  const lean = p.lean || 0;
  const edge = p.edge || 0;
  const beta = p.beta || 0;
  const crouch = THREE.MathUtils.clamp(p.crouch ?? 0.24, 0, 1);
  const tuck = THREE.MathUtils.clamp(p.tuck || 0, 0, 1);
  const charge = THREE.MathUtils.clamp(p.charge || 0, 0, 1);
  const air = THREE.MathUtils.clamp(p.air || 0, 0, 1);
  const swing = p.swing || 0;
  const climbBlend = THREE.MathUtils.clamp(p.climbBlend || 0, 0, 1);
  const climbPhase = p.climbPhase || 0;
  const hopArc = THREE.MathUtils.clamp(p.hopArc || 0, 0, 1);
  const hopSquat = THREE.MathUtils.clamp(p.hopSquat || 0, 0, 1);
  const uphillPitch = THREE.MathUtils.clamp(p.uphillPitch || 0, -0.5, 0.35);

  // Pivot entire lower/skid stance:
  // - Skier: hockey-stop slip angle (suppressed during straight-ahead reverse-pizza herringbone)
  // - Snowboarder: hockey-stop slash downhill, OR swings board HORIZONTAL across the slope (-83 deg)
  //   so toes & chest face uphill for authentic toe-edge uphill bunny-hops!
  rig.skierRig.rotation.y = rig.isSnowboarder
    ? THREE.MathUtils.lerp(THREE.MathUtils.clamp(beta * 0.68, -0.88, 0.88), -Math.PI * 0.46, climbBlend)
    : THREE.MathUtils.clamp(beta * 0.68 * (1 - climbBlend), -0.88, 0.88);

  if (rig.isSnowboarder) {
    // Stylized Cartoon Snowboarder:
    // - Downhill: heel/toe carving edges, bent 2-bone IK knees, outstretched arms, ollie pop!
    // - Uphill Walk Mode: board horizontal across slope, authentic toe-edge bunny-hop climb!
    const hopY = hopArc * 0.28;
    const edgeRoll = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(-edge * 0.62, -0.34 * (1 - hopArc * 0.55) + uphillPitch * 0.5, climbBlend),
      -0.72,
      0.72
    );
    const boardPitch = -air * 0.22 * (1 - climbBlend) - hopArc * 0.08 * climbBlend;
    const edgeLift = Math.abs(Math.sin(edgeRoll)) * 0.032 + 0.095 * climbBlend;

    rig.boardGroup.position.set(0, edgeLift + hopY, 0);
    rig.boardGroup.rotation.set(boardPitch, 0, edgeRoll);

    const totalSquat = THREE.MathUtils.clamp(
      crouch + charge * 0.34 + hopSquat * 0.46 - hopArc * 0.10 - air * 0.12,
      0.06,
      0.95
    );
    const pelH = THREE.MathUtils.lerp(0.74, 0.48, totalSquat);
    const pelX = lean * 0.38 * (1 - climbBlend) + hopSquat * 0.03;
    const pelY = pelH * Math.cos(lean * 0.50 * (1 - climbBlend)) + edgeLift + hopY * 0.92;
    const pelZ = -0.02 + hopArc * 0.04;

    rig.pelvis.position.set(pelX, pelY, pelZ);
    rig.pelvis.rotation.set(
      0.08 + hopSquat * 0.14,
      Math.PI * 0.42 - lean * 0.12,
      THREE.MathUtils.clamp(-lean * 0.46 * (1 - climbBlend), -0.55, 0.55)
    );

    // Exact ankle positions locked to the rolled & pitched snowboard bindings!
    const sinE = Math.sin(-edgeRoll);
    const cosE = Math.cos(edgeRoll);
    const sinB = Math.sin(boardPitch);
    const cosB = Math.cos(boardPitch);
    const ankBaseY = edgeLift + hopY;
    _ankL.set(
      sinE * RIG_LEN.ankleH,
      ankBaseY - 0.25 * sinB + cosE * RIG_LEN.ankleH,
      0.25 * cosB
    );
    _ankR.set(
      sinE * RIG_LEN.ankleH,
      ankBaseY + 0.25 * sinB + cosE * RIG_LEN.ankleH,
      -0.25 * cosB
    );

    _hipL.set(pelX, pelY - 0.045, pelZ + 0.13);
    _hipR.set(pelX, pelY - 0.045, pelZ - 0.13);

    // Knees bend out toward toes (+X) and slightly apart in authentic duck-stance snowboard geometry!
    _kPoleL.set(0.88, 0.14, 0.34).normalize();
    _kPoleR.set(0.88, 0.14, -0.34).normalize();
    solveIK2(_hipL, _ankL, RIG_LEN.thigh, RIG_LEN.shin, _kPoleL, _kPosL);
    solveIK2(_hipR, _ankR, RIG_LEN.thigh, RIG_LEN.shin, _kPoleR, _kPosR);

    placeSegment(rig.thighL, _hipL, _kPosL);
    placeSegment(rig.shinL, _kPosL, _ankL);
    rig.kneeL.position.copy(_kPosL);
    placeSegment(rig.thighR, _hipR, _kPosR);
    placeSegment(rig.shinR, _kPosR, _ankR);
    rig.kneeR.position.copy(_kPosR);

    // Expressive snowboarder upper body & head looking downhill along nose (or straight uphill during toe-edge hops!)
    rig.upperBody.position.set(pelX, pelY + 0.035, pelZ);
    const torsoPitch = 0.10 + totalSquat * 0.14 + charge * 0.24 + hopSquat * 0.20;
    const torsoYaw = THREE.MathUtils.lerp(Math.PI * 0.36 - lean * 0.22, Math.PI * 0.46, climbBlend);
    const torsoRoll = THREE.MathUtils.clamp(-lean * 0.30 * (1 - climbBlend) + hopArc * 0.08, -0.42, 0.42);
    rig.upperBody.rotation.set(torsoPitch, torsoYaw, torsoRoll);

    // Head looks over front shoulder when riding downhill, or straight uphill over toes during bunny-hops!
    rig.headGroup.rotation.set(
      -torsoPitch * 0.55 + 0.04,
      THREE.MathUtils.lerp(-torsoYaw * 0.72 + lean * 0.15, 0.0, climbBlend),
      -torsoRoll * 0.65
    );

    // Outstretched surfing-balance arms (swinging enthusiastically up during every uphill bunny hop!)
    _shL.set(0.21, 0.35, 0.0);
    _shR.set(-0.21, 0.35, 0.0);
    const armLift = air * 0.22 + hopArc * 0.26 - hopSquat * 0.12;
    const carveDipL = Math.max(0, lean) * 0.10 * (1 - climbBlend);
    const carveDipR = Math.max(0, -lean) * 0.10 * (1 - climbBlend);
    _hPosL.set(0.48 + air * 0.08, 0.27 + armLift - carveDipL + Math.sin(swing) * 0.03, 0.14);
    _hPosR.set(-(0.48 + air * 0.08), 0.27 + armLift - carveDipR - Math.sin(swing) * 0.03, 0.14);
    _elPoleL.set(0.55, -0.55, -0.55).normalize();
    _elPoleR.set(-0.55, -0.55, -0.55).normalize();

    solveIK2(_shL, _hPosL, RIG_LEN.uArm, RIG_LEN.fArm, _elPoleL, _elPosL);
    solveIK2(_shR, _hPosR, RIG_LEN.uArm, RIG_LEN.fArm, _elPoleR, _elPosR);
    placeSegment(rig.uArmL, _shL, _elPosL);
    placeSegment(rig.fArmL, _elPosL, _hPosL);
    rig.elbowL.position.copy(_elPosL);
    rig.handL.position.copy(_hPosL);
    placeSegment(rig.uArmR, _shR, _elPosR);
    placeSegment(rig.fArmR, _elPosR, _hPosR);
    rig.elbowR.position.copy(_elPosR);
    rig.handR.position.copy(_hPosR);
    return;
  }

  // --- SKIER 2-BONE IK CARVING + REVERSE-PIZZA ("HERRINGBONE") UPHILL WALK ---
  // Reverse-pizza herringbone (\ /): ski tips splayed WIDE OUTWARD, tails inward, inside edges dug in,
  // stepping left-right up the slope with alternating pole plants!
  const stepL = Math.sin(climbPhase);
  const stepR = -stepL;
  const liftStepL = Math.max(0, Math.cos(climbPhase)) * 0.16 * climbBlend;
  const liftStepR = Math.max(0, -Math.cos(climbPhase)) * 0.16 * climbBlend;

  const leadCarve = THREE.MathUtils.clamp(lean * 0.13, -0.12, 0.12);
  const zSkiL = THREE.MathUtils.lerp(leadCarve, stepL * 0.24, climbBlend);
  const zSkiR = THREE.MathUtils.lerp(-leadCarve, stepR * 0.24, climbBlend);

  const edgeRollCarve = THREE.MathUtils.clamp(-edge * 0.62, -0.72, 0.72);
  // Herringbone inside-edge bite: left ski tilts inward (+rotZ), right ski tilts inward (-rotZ)!
  const edgeRollL = THREE.MathUtils.lerp(edgeRollCarve, 0.22, climbBlend);
  const edgeRollR = THREE.MathUtils.lerp(edgeRollCarve, -0.22, climbBlend);

  // Reverse-pizza V-splay: left ski tip turns outward LEFT (+rotY), right ski tip turns outward RIGHT (-rotY)!
  const vYawL = 0.44 * climbBlend;
  const vYawR = -0.44 * climbBlend;

  const edgeLift = Math.abs(Math.sin(edgeRollCarve)) * 0.032 * (1 - climbBlend) + 0.075 * climbBlend;
  const airSpread = air * 0.055;
  const skiPitch = THREE.MathUtils.lerp(-air * 0.22, uphillPitch, climbBlend);

  const stanceW = RIG_LEN.stanceHalfW + airSpread + 0.095 * climbBlend;
  const sxL = stanceW;
  const sxR = -stanceW;
  rig.skiGroupL.position.set(sxL, edgeLift + liftStepL, zSkiL);
  rig.skiGroupR.position.set(sxR, edgeLift + liftStepR, zSkiR);
  rig.skiGroupL.rotation.set(skiPitch, vYawL, edgeRollL);
  rig.skiGroupR.rotation.set(skiPitch, vYawR, edgeRollR);

  // Ankle positions sit directly above each boot cuff along its rolled & lifted ski frame
  _ankL.set(
    sxL + Math.sin(-edgeRollL) * RIG_LEN.ankleH,
    edgeLift + liftStepL + Math.cos(edgeRollL) * RIG_LEN.ankleH,
    zSkiL - 0.015
  );
  _ankR.set(
    sxR + Math.sin(-edgeRollR) * RIG_LEN.ankleH,
    edgeLift + liftStepR + Math.cos(edgeRollR) * RIG_LEN.ankleH,
    zSkiR - 0.015
  );

  // 2. Pelvis height, carving angulation OR herringbone waddle shift!
  const totalSquat = THREE.MathUtils.clamp(
    crouch + charge * 0.34 + tuck * 0.22 - air * 0.14 + climbBlend * 0.08,
    0.04,
    0.96
  );
  const pelH = THREE.MathUtils.lerp(0.75, 0.47, totalSquat);
  const pelX = lean * 0.42 * (1 - climbBlend) - stepL * 0.075 * climbBlend;
  const pelY = pelH * Math.cos(lean * 0.58 * (1 - climbBlend)) + edgeLift + Math.abs(stepL) * 0.035 * climbBlend;
  const pelZ = -0.045 - totalSquat * 0.09 + climbBlend * 0.05;

  rig.pelvis.position.set(pelX, pelY, pelZ);
  const pelRoll = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(-lean * 0.56, stepL * 0.14, climbBlend),
    -0.62,
    0.62
  );
  rig.pelvis.rotation.set(0.14 + totalSquat * 0.18, -lean * 0.10 * (1 - climbBlend) + stepL * 0.10 * climbBlend, pelRoll);

  const cosP = Math.cos(pelRoll);
  const sinP = Math.sin(pelRoll);
  _hipL.set(pelX + RIG_LEN.hipHalfW * cosP, pelY + RIG_LEN.hipHalfW * sinP - 0.045, pelZ);
  _hipR.set(pelX - RIG_LEN.hipHalfW * cosP, pelY - RIG_LEN.hipHalfW * sinP - 0.045, pelZ);

  // 3. Solve 2-Bone Analytical Leg IK: knees bend over ski toes (flaring gently outward with reverse-pizza V!)
  _kPoleL.set(lean * 0.55 * (1 - climbBlend) + 0.08 + 0.36 * climbBlend, 0.14, 1.0).normalize();
  _kPoleR.set(lean * 0.55 * (1 - climbBlend) - 0.08 - 0.36 * climbBlend, 0.14, 1.0).normalize();
  solveIK2(_hipL, _ankL, RIG_LEN.thigh, RIG_LEN.shin, _kPoleL, _kPosL);
  solveIK2(_hipR, _ankR, RIG_LEN.thigh, RIG_LEN.shin, _kPoleR, _kPosR);

  placeSegment(rig.thighL, _hipL, _kPosL);
  placeSegment(rig.shinL, _kPosL, _ankL);
  rig.kneeL.position.copy(_kPosL);

  placeSegment(rig.thighR, _hipR, _kPosR);
  placeSegment(rig.shinR, _kPosR, _ankR);
  rig.kneeR.position.copy(_kPosR);

  // 4. Upper Body Angulation & Counter-Rotation (leans forward purposefully during uphill herringbone!)
  rig.upperBody.position.set(pelX, pelY + 0.035, pelZ + 0.01);
  const torsoPitch = 0.22 + totalSquat * 0.20 + tuck * 0.62 + charge * 0.30 - air * 0.16 + climbBlend * 0.24;
  const torsoYaw = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(-beta * 0.44 - lean * 0.24, -stepL * 0.18, climbBlend),
    -0.52,
    0.52
  );
  const torsoRoll = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(-lean * 0.26, -stepL * 0.08, climbBlend),
    -0.34,
    0.34
  );
  rig.upperBody.rotation.set(torsoPitch, torsoYaw, torsoRoll);

  rig.headGroup.rotation.set(
    THREE.MathUtils.clamp(-torsoPitch * 0.68 + 0.06, -0.78, 0.18),
    THREE.MathUtils.clamp(lean * 0.22 * (1 - climbBlend), -0.32, 0.32),
    THREE.MathUtils.clamp(-torsoRoll * 0.68, -0.26, 0.26)
  );

  // 5. Articulated 2-Bone Cartoon Arms + Ski Poles (alternating pole plant push during herringbone climb!)
  _shL.set(0.21, 0.35, 0.02);
  _shR.set(-0.21, 0.35, 0.02);

  const inL = Math.max(0, lean) * (1 - climbBlend);
  const inR = Math.max(0, -lean) * (1 - climbBlend);

  let lx = 0.44 + inL * 0.05 + air * 0.09 - climbBlend * 0.06;
  let ly = 0.24 - inL * 0.09 + inR * 0.08 + air * 0.20 + Math.sin(swing) * 0.03 * (1 - climbBlend) + stepR * 0.08 * climbBlend;
  let lz = 0.24 + inR * 0.06 - air * 0.08 + stepR * 0.16 * climbBlend;

  let rx = -(0.44 + inR * 0.05 + air * 0.09 - climbBlend * 0.06);
  let ry = 0.24 - inR * 0.09 + inL * 0.08 + air * 0.20 - Math.sin(swing) * 0.03 * (1 - climbBlend) + stepL * 0.08 * climbBlend;
  let rz = 0.24 + inL * 0.06 - air * 0.08 + stepL * 0.16 * climbBlend;

  if (tuck > 0.01 && climbBlend < 0.5) {
    const tk = tuck * (1 - climbBlend);
    lx = THREE.MathUtils.lerp(lx, 0.13, tk);
    ly = THREE.MathUtils.lerp(ly, 0.29, tk);
    lz = THREE.MathUtils.lerp(lz, 0.34, tk);
    rx = THREE.MathUtils.lerp(rx, -0.13, tk);
    ry = THREE.MathUtils.lerp(ry, 0.29, tk);
    rz = THREE.MathUtils.lerp(rz, 0.34, tk);
  }

  _hPosL.set(lx, ly, lz);
  _hPosR.set(rx, ry, rz);

  _elPoleL.set(0.75, -0.45, -0.45).normalize();
  _elPoleR.set(-0.75, -0.45, -0.45).normalize();

  solveIK2(_shL, _hPosL, RIG_LEN.uArm, RIG_LEN.fArm, _elPoleL, _elPosL);
  solveIK2(_shR, _hPosR, RIG_LEN.uArm, RIG_LEN.fArm, _elPoleR, _elPosR);

  placeSegment(rig.uArmL, _shL, _elPosL);
  placeSegment(rig.fArmL, _elPosL, _hPosL);
  rig.elbowL.position.copy(_elPosL);
  rig.handL.position.copy(_hPosL);

  placeSegment(rig.uArmR, _shR, _elPosR);
  placeSegment(rig.fArmR, _elPosR, _hPosR);
  rig.elbowR.position.copy(_elPosR);
  rig.handR.position.copy(_hPosR);

  if (rig.poleL && rig.poleR) {
    // During uphill herringbone, poles plant slightly backward-downward to push up the slope!
    const polePushL = -0.26 - stepL * 0.22;
    const polePushR = -0.26 - stepR * 0.22;

    _poleDir.set(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.56 + inL * 0.12, 0.32, climbBlend), 0.10, tuck * (1 - climbBlend)),
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.82 + air * 0.24, -0.90, climbBlend), 0.08, tuck * (1 - climbBlend)),
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.06, polePushL, climbBlend), -0.98, tuck * (1 - climbBlend))
    ).normalize();
    rig.poleL.quaternion.setFromUnitVectors(_downY, _poleDir);

    _poleDir.set(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-(0.56 + inR * 0.12), -0.32, climbBlend), -0.10, tuck * (1 - climbBlend)),
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.82 + air * 0.24, -0.90, climbBlend), 0.08, tuck * (1 - climbBlend)),
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.06, polePushR, climbBlend), -0.98, tuck * (1 - climbBlend))
    ).normalize();
    rig.poleR.quaternion.setFromUnitVectors(_downY, _poleDir);
  }
}

// ============================================================================
// Persistent Dual Carved Ski Tracks Ribbon System (Cold Smoke "雪迹" inspired!)
// Renders crisp dark alpine-blue carved rail grooves when carving, widening into
// a scraped snow swath when throwing a sideways skid / hockey stop!
// ============================================================================
function createSkiTrackRibbon(scene, maxSegments = 520, baseWidth = 0.24) {
  const vertsPerSeg = 6;
  const totalVerts = maxSegments * vertsPerSeg;
  const positions = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 4);
  positions.fill(-9999);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CarvedSkiTrackRibbon';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  let cursor = 0;
  let prev = null;
  const segAges = new Float32Array(maxSegments);
  segAges.fill(999);

  function resetTrail() {
    prev = null;
  }

  function clearAll() {
    prev = null;
    positions.fill(-9999);
    colors.fill(0);
    segAges.fill(999);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  function stamp(x, y, z, perpX, perpZ, skidAmt = 0, powderAmt = 0.3) {
    const hover = 0.008;
    const liftY = getSurfaceElevation(x, z) + hover;
    if (!prev) {
      prev = { x, y: liftY, z, px: perpX, pz: perpZ, hw: baseWidth * 0.48 };
      return;
    }
    const dist = Math.hypot(x - prev.x, z - prev.z);
    if (dist < 0.038) return;
    if (dist > 1.2) {
      prev = { x, y: liftY, z, px: perpX, pz: perpZ, hw: baseWidth * 0.48 };
      return;
    }

    // Crisp narrow parallel ski rail during carves; widens gently only when skidding sideways!
    const hw = baseWidth * (0.48 + skidAmt * 1.25 + powderAmt * 0.18);
    const pHW = prev.hw;

    const axL = prev.x - prev.px * pHW;
    const azL = prev.z - prev.pz * pHW;
    const axR = prev.x + prev.px * pHW;
    const azR = prev.z + prev.pz * pHW;

    const bxL = x - perpX * hw;
    const bzL = z - perpZ * hw;
    const bxR = x + perpX * hw;
    const bzR = z + perpZ * hw;

    // Exact rendered triangle elevation so tracks sit cleanly 8 cm flush on every triangle!
    const ayL = THREE.MathUtils.clamp(getSurfaceElevation(axL, azL) + hover, prev.y - 0.04, prev.y + 0.04);
    const ayR = THREE.MathUtils.clamp(getSurfaceElevation(axR, azR) + hover, prev.y - 0.04, prev.y + 0.04);
    const byL = THREE.MathUtils.clamp(getSurfaceElevation(bxL, bzL) + hover, liftY - 0.04, liftY + 0.04);
    const byR = THREE.MathUtils.clamp(getSurfaceElevation(bxR, bzR) + hover, liftY - 0.04, liftY + 0.04);

    const i = cursor;
    cursor = (cursor + 1) % maxSegments;
    segAges[i] = 0;

    const v0 = i * vertsPerSeg;
    const setV = (idx, vx, vy, vz, r, g, b, a) => {
      positions[idx * 3] = vx;
      positions[idx * 3 + 1] = vy;
      positions[idx * 3 + 2] = vz;
      colors[idx * 4] = r;
      colors[idx * 4 + 1] = g;
      colors[idx * 4 + 2] = b;
      colors[idx * 4 + 3] = a;
    };

    // Cold Smoke crisp shadowed blue-slate carved rail grooves (clearly separated dual parallel tracks!)
    const r = THREE.MathUtils.lerp(0.36, 0.56, skidAmt);
    const g = THREE.MathUtils.lerp(0.50, 0.68, skidAmt);
    const b = THREE.MathUtils.lerp(0.70, 0.84, skidAmt);
    const a = THREE.MathUtils.clamp(0.78 + skidAmt * 0.12 + powderAmt * 0.08, 0.68, 0.90);

    setV(v0 + 0, axL, ayL, azL, r, g, b, a);
    setV(v0 + 1, axR, ayR, azR, r, g, b, a);
    setV(v0 + 2, bxL, byL, bzL, r, g, b, a);

    setV(v0 + 3, bxL, byL, bzL, r, g, b, a);
    setV(v0 + 4, axR, ayR, azR, r, g, b, a);
    setV(v0 + 5, bxR, byR, bzR, r, g, b, a);

    prev = { x, y: liftY, z, px: perpX, pz: perpZ, hw };
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  function age(dt, maxLife = 30) {
    let dirty = false;
    for (let i = 0; i < maxSegments; i++) {
      if (segAges[i] >= maxLife) continue;
      segAges[i] += dt;
      if (segAges[i] > maxLife * 0.65) {
        const fade = Math.max(0, 1 - (segAges[i] - maxLife * 0.65) / (maxLife * 0.35));
        const v0 = i * vertsPerSeg;
        for (let k = 0; k < vertsPerSeg; k++) {
          colors[(v0 + k) * 4 + 3] = Math.min(colors[(v0 + k) * 4 + 3], fade * 0.65);
        }
        dirty = true;
      }
    }
    if (dirty) geo.attributes.color.needsUpdate = true;
  }

  return { mesh, stamp, resetTrail, clearAll, age };
}

// ============================================================================
// Cold Smoke Two-Population Volumetric Powder Spray + Glinting Snow Crystals
// ============================================================================
function createSoftPuffTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
  g.addColorStop(0.38, 'rgba(244, 249, 255, 0.64)');
  g.addColorStop(0.72, 'rgba(220, 234, 248, 0.22)');
  g.addColorStop(1.0, 'rgba(210, 226, 245, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkleDotTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 14);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.45, 'rgba(246, 250, 255, 0.85)');
  g.addColorStop(0.78, 'rgba(225, 238, 252, 0.25)');
  g.addColorStop(1.0, 'rgba(220, 235, 250, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createColdSmokeSpray(scene) {
  const maxPuffs = 460;
  const pPos = new Float32Array(maxPuffs * 3);
  const pVel = new Float32Array(maxPuffs * 3);
  const pLife = new Float32Array(maxPuffs);
  const pMaxLife = new Float32Array(maxPuffs);
  const pCol = new Float32Array(maxPuffs * 3);
  pPos.fill(-9999);
  let pCur = 0;

  const puffGeo = new THREE.BufferGeometry();
  puffGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  puffGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));

  const puffMat = new THREE.PointsMaterial({
    map: createSoftPuffTexture(),
    size: 0.46,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    vertexColors: true,
    depthWrite: false,
  });
  const puffPoints = new THREE.Points(puffGeo, puffMat);
  puffPoints.name = 'ColdSmokePowderPlumes';
  puffPoints.frustumCulled = false;
  scene.add(puffPoints);

  const maxGrains = 280;
  const gPos = new Float32Array(maxGrains * 3);
  const gVel = new Float32Array(maxGrains * 3);
  const gLife = new Float32Array(maxGrains);
  gPos.fill(-9999);
  let gCur = 0;

  const grainGeo = new THREE.BufferGeometry();
  grainGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  const grainMat = new THREE.PointsMaterial({
    map: createSparkleDotTexture(),
    color: 0xffffff,
    size: 0.075,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const grainPoints = new THREE.Points(grainGeo, grainMat);
  grainPoints.name = 'ColdSmokeSparkleGrains';
  grainPoints.frustumCulled = false;
  scene.add(grainPoints);

  function emitPlume(x, y, z, vx, vy, vz, count = 2, powder = 0.5, spread = 0.08) {
    for (let k = 0; k < count; k++) {
      const i = pCur;
      pCur = (pCur + 1) % maxPuffs;
      pPos[i * 3] = x + (Math.random() - 0.5) * spread;
      pPos[i * 3 + 1] = y + 0.02 + Math.random() * (spread * 0.8);
      pPos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
      pVel[i * 3] = vx + (Math.random() - 0.5) * 0.24;
      pVel[i * 3 + 1] = vy + 0.12 + Math.random() * (0.18 + powder * 0.22);
      pVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 0.24;
      const life = (0.55 + Math.random() * 0.72) * (0.75 + powder * 0.75);
      pLife[i] = life;
      pMaxLife[i] = life;
      const shade = 0.90 + Math.random() * 0.10;
      pCol[i * 3] = shade * 0.97;
      pCol[i * 3 + 1] = shade * 0.99;
      pCol[i * 3 + 2] = shade;
    }
  }

  function emitGrains(x, y, z, vx, vy, vz, count = 3, spread = 0.06) {
    for (let k = 0; k < count; k++) {
      const i = gCur;
      gCur = (gCur + 1) % maxGrains;
      gPos[i * 3] = x + (Math.random() - 0.5) * spread;
      gPos[i * 3 + 1] = y + 0.02 + Math.random() * spread;
      gPos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
      gVel[i * 3] = vx + (Math.random() - 0.5) * 0.36;
      gVel[i * 3 + 1] = vy + 0.18 + Math.random() * 0.32;
      gVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 0.36;
      gLife[i] = 0.38 + Math.random() * 0.38;
    }
  }

  function update(dt) {
    for (let i = 0; i < maxPuffs; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) {
        pPos[i * 3 + 1] = -9999;
      } else {
        const drag = Math.exp(-dt * 2.6);
        pVel[i * 3] *= drag;
        pVel[i * 3 + 2] *= drag;
        pVel[i * 3 + 1] = THREE.MathUtils.lerp(pVel[i * 3 + 1], -0.09, Math.min(1, dt * 3.2));
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;

        const lifeRatio = pLife[i] / Math.max(0.01, pMaxLife[i]);
        const dim = 0.58 + 0.42 * lifeRatio;
        pCol[i * 3] = dim * 0.95;
        pCol[i * 3 + 1] = dim * 0.98;
        pCol[i * 3 + 2] = dim;
      }
    }
    puffGeo.attributes.position.needsUpdate = true;
    puffGeo.attributes.color.needsUpdate = true;

    for (let i = 0; i < maxGrains; i++) {
      if (gLife[i] <= 0) continue;
      gLife[i] -= dt;
      if (gLife[i] <= 0) {
        gPos[i * 3 + 1] = -9999;
      } else {
        gVel[i * 3 + 1] -= 1.25 * dt;
        gPos[i * 3] += gVel[i * 3] * dt;
        gPos[i * 3 + 1] += gVel[i * 3 + 1] * dt;
        gPos[i * 3 + 2] += gVel[i * 3 + 2] * dt;
      }
    }
    grainGeo.attributes.position.needsUpdate = true;
  }

  return { emitPlume, emitGrains, update };
}

// ============================================================================
// Extract STRICTLY MONOTONIC DOWNHILL Sub-Paths from OSM Pistes
// ============================================================================
function extractStrictlyDownhillCurves(pistes) {
  const mainCurves = [];
  const chuteCurves = [];

  for (const piste of pistes) {
    const wc = piste.worldCoords;
    if (!wc || wc.length < 3) continue;

    // 1. Skip closed area polygons (OSM glade/bowl boundary loops go half uphill!)
    const first = wc[0];
    const last = wc[wc.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 4.5) continue;

    const rawPts = [];
    for (const [x, z] of wc) {
      if (isInsideBlock(x, z, 10)) rawPts.push(new THREE.Vector2(x, z));
    }
    if (rawPts.length < 3) continue;

    const eStart = getElevation(rawPts[0].x, rawPts[0].y);
    const eEnd = getElevation(rawPts[rawPts.length - 1].x, rawPts[rawPts.length - 1].y);
    if (eEnd > eStart) rawPts.reverse();

    const rawCurve = new THREE.SplineCurve(rawPts);
    const rawLen = rawCurve.getLength();
    if (rawLen < 12) continue;

    const steps = Math.max(20, Math.round(rawLen / 1.6));
    const sampled = rawCurve.getPoints(steps);

    let currentRun = [sampled[0]];
    let currentElev = getElevation(sampled[0].x, sampled[0].y);

    function flushRun(ptsList) {
      if (ptsList.length < 6) return;
      const topY = getElevation(ptsList[0].x, ptsList[0].y);
      const botY = getElevation(ptsList[ptsList.length - 1].x, ptsList[ptsList.length - 1].y);
      const drop = topY - botY;
      if (drop < 3.5) return;

      const finalCurve = new THREE.SplineCurve(ptsList);
      const len = finalCurve.getLength();
      if (len < 14) return;

      const checkN = Math.max(32, Math.round(len / 0.6));
      let prevH = getElevation(finalCurve.getPoint(0).x, finalCurve.getPoint(0).y);
      for (let k = 1; k <= checkN; k++) {
        const pt = finalCurve.getPoint(k / checkN);
        const h = getElevation(pt.x, pt.y);
        if (h > prevH - 0.002) return;
        prevH = h;
      }

      const entry = {
        curve: finalCurve,
        len,
        drop,
        name: piste.name,
        isHero: /The Last Spike|Snow Rodeo|Critical Path|Pitch Black|Kill The Banker/i.test(piste.name),
      };
      if (piste.isChute) chuteCurves.push(entry);
      else mainCurves.push(entry);
    }

    for (let i = 1; i < sampled.length; i++) {
      const pt = sampled[i];
      const nextElev = getElevation(pt.x, pt.y);
      if (nextElev <= currentElev - 0.03) {
        currentRun.push(pt);
        currentElev = nextElev;
      } else {
        flushRun(currentRun);
        currentRun = [pt];
        currentElev = nextElev;
      }
    }
    flushRun(currentRun);
  }

  mainCurves.sort((a, b) => (b.isHero ? 1 : 0) - (a.isHero ? 1 : 0) || b.drop - a.drop);
  chuteCurves.sort((a, b) => b.drop - a.drop);
  return { mainCurves, chuteCurves };
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function buildStrictlyDownhillSlalomPath(curve, len, slalomAmp, slalomCyclesPerUnit, phaseOffset) {
  const stepDist = 0.55;
  const numSteps = Math.max(24, Math.round(len / stepDist));
  const xs = new Float32Array(numSteps + 1);
  const ys = new Float32Array(numSteps + 1);
  const zs = new Float32Array(numSteps + 1);
  const carveS = new Float32Array(numSteps + 1);

  const p0 = curve.getPoint(0);
  xs[0] = p0.x;
  zs[0] = p0.y;
  ys[0] = getElevation(p0.x, p0.y);
  carveS[0] = 0;

  let prevX = xs[0];
  let prevZ = zs[0];
  let prevY = ys[0];
  let prevS = 0;

  for (let k = 1; k <= numSteps; k++) {
    const u = k / numSteps;
    const p = curve.getPoint(u);
    const pNext = curve.getPoint(Math.min(1, u + 0.5 / numSteps));
    const pPrev = curve.getPoint(Math.max(0, u - 0.5 / numSteps));
    const dx = pNext.x - pPrev.x;
    const dz = pNext.y - pPrev.y;
    const dLen = Math.hypot(dx, dz) || 1;
    const perpX = -dz / dLen;
    const perpZ = dx / dLen;

    const centerY = getElevation(p.x, p.y);
    const hPlus = getElevation(p.x + perpX * 0.9, p.y + perpZ * 0.9);
    const hMinus = getElevation(p.x - perpX * 0.9, p.y - perpZ * 0.9);
    const crossSlope = Math.abs(hPlus - hMinus) / 1.8;
    const downDrop = Math.max(0.005, prevY - centerY);

    const endTaper = Math.min(1, Math.min(u, 1 - u) * 14);
    const safeAmp =
      crossSlope > 0.03
        ? Math.min(slalomAmp, (downDrop * 0.85) / (crossSlope + 0.25))
        : slalomAmp;

    const dist = u * len;
    let targetS = Math.sin(dist * slalomCyclesPerUnit + phaseOffset) * safeAmp * endTaper;
    targetS = prevS + THREE.MathUtils.clamp(targetS - prevS, -0.22, 0.22);

    let chosenS = 0;
    let chosenX = p.x;
    let chosenZ = p.y;
    let chosenY = centerY;

    const scales = [1.0, 0.72, 0.45, 0.22, 0.0];
    for (let si = 0; si < scales.length; si++) {
      const candS = targetS * scales[si];
      const cx = p.x + perpX * candS;
      const cz = p.y + perpZ * candS;
      const cy = getElevation(cx, cz);
      const midY = getElevation((prevX + cx) * 0.5, (prevZ + cz) * 0.5);

      const monotonic = midY <= prevY - 0.0005 && cy <= midY - 0.0005;
      const staysOnTrack = cy >= centerY - 0.006 && cy <= centerY + 0.02;
      if (monotonic && (staysOnTrack || si === scales.length - 1)) {
        chosenS = candS;
        chosenX = cx;
        chosenZ = cz;
        chosenY = cy;
        break;
      }
    }

    if (chosenY > prevY) {
      chosenS = 0;
      chosenX = p.x;
      chosenZ = p.y;
      chosenY = Math.min(prevY - 0.0005, centerY);
    }

    xs[k] = chosenX;
    ys[k] = chosenY;
    zs[k] = chosenZ;
    carveS[k] = chosenS;
    prevX = chosenX;
    prevZ = chosenZ;
    prevY = chosenY;
    prevS = chosenS;
  }

  return { xs, ys, zs, carveS, numSteps };
}

// ============================================================================
// 64 Living Autonomous Cartoon Skiers & Snowboarders — 100% STRICTLY DOWNHILL!
// Includes dynamic 2-bone IK carving turns + crisp dual tracks behind hero rider!
// ============================================================================
export function createAutonomousRiders(scene) {
  const group = new THREE.Group();
  group.name = 'LivingMiniatureRiders';
  scene.add(group);

  const { osm } = getWorldData();
  const { mainCurves, chuteCurves } = extractStrictlyDownhillCurves(osm.pistes);

  // Dual crisp narrow 1:1 carved ski track ribbons behind hero tracked rider (03 The Riders)!
  const heroTrackL = createSkiTrackRibbon(scene, 560, 0.014);
  const heroTrackR = createSkiTrackRibbon(scene, 560, 0.014);

  const riders = [];

  function spawnRiderOn(cEntry, idx, tightChute = false) {
    // Keep hero rider (idx === 0) as the iconic spiky-haired red cartoon skier at true 1:1 human scale!
    const isSnowboarder = idx > 0 && idx % 3 === 0;
    const palette = RIDER_PALETTES[idx % RIDER_PALETTES.length];
    const baseScale = idx === 0 ? REAL_SKIER_SCALE : REAL_SKIER_SCALE * 0.96;
    const rider = createMiniatureRider(palette, isSnowboarder, baseScale);
    group.add(rider.root);

    const straightBomber = idx > 0 && idx % 5 === 0;
    const slalomAmp = tightChute ? 0.34 : straightBomber ? 0.22 : 0.72 + (idx % 3) * 0.26;
    const cyclesPerUnit = tightChute ? 0.65 : straightBomber ? 0.2 : 0.48 + (idx % 3) * 0.1;
    const path = buildStrictlyDownhillSlalomPath(
      cEntry.curve,
      cEntry.len,
      slalomAmp,
      cyclesPerUnit,
      idx * 1.9
    );

    riders.push({
      rider,
      baseScale,
      curve: cEntry.curve,
      path,
      len: cEntry.len,
      runName: cEntry.name,
      t: idx === 0 ? 0.22 : 0.08 + ((idx * 0.173) % 0.80),
      // True 1:1 downhill skiing speeds: 0.95..1.85 world units/s = 34..67 km/h real!
      speedUnits: tightChute ? 1.05 + (idx % 3) * 0.16 : straightBomber ? 1.75 : 1.0 + (idx % 4) * 0.18,
      pos: new THREE.Vector3(),
      heading: 0,
      leanSmooth: 0,
      phase: idx * 1.7,
      initialized: false,
      justWrapped: false,
    });
  }

  if (mainCurves.length > 0) {
    for (let i = 0; i < 46; i++) {
      spawnRiderOn(mainCurves[i % Math.min(mainCurves.length, 32)], i, false);
    }
  }
  if (chuteCurves.length > 0) {
    for (let i = 0; i < 18; i++) {
      spawnRiderOn(chuteCurves[i % chuteCurves.length], 46 + i, true);
    }
  }

  function samplePath(path, t) {
    const f = THREE.MathUtils.clamp(t, 0, 0.9999) * path.numSteps;
    const i0 = Math.floor(f);
    const i1 = Math.min(path.numSteps, i0 + 1);
    const a = f - i0;
    const x = path.xs[i0] + (path.xs[i1] - path.xs[i0]) * a;
    const z = path.zs[i0] + (path.zs[i1] - path.zs[i0]) * a;
    const y = path.ys[i0] + (path.ys[i1] - path.ys[i0]) * a;
    const ds = path.carveS[i1] - path.carveS[i0];
    return { x, y, z, ds };
  }

  const autoPose = { lean: 0, edge: 0, beta: 0, crouch: 0.30, tuck: 0, charge: 0, air: 0, swing: 0 };

  function update(dt) {
    const safeDt = Math.max(0, dt);
    heroTrackL.age(safeDt, 22);
    heroTrackR.age(safeDt, 22);

    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      r.justWrapped = false;
      r.t += (safeDt * r.speedUnits) / Math.max(14, r.len);
      if (r.t >= 0.985) {
        r.t = 0.015;
        r.justWrapped = true;
        if (i === 0) {
          heroTrackL.resetTrail();
          heroTrackR.resetTrail();
        }
      }

      const cur = samplePath(r.path, r.t);
      const ahead = samplePath(r.path, Math.min(0.998, r.t + 1.2 / Math.max(14, r.len)));
      const dx = ahead.x - cur.x;
      const dz = ahead.z - cur.z;
      const targetHeading = Math.atan2(dx, dz);

      if (r.initialized && !r.justWrapped) {
        r.heading = lerpAngle(r.heading, targetHeading, Math.min(1, safeDt * 12));
      } else {
        r.heading = targetHeading;
      }

      const edgeFade = Math.min(
        THREE.MathUtils.smoothstep(r.t, 0.015, 0.06),
        1.0 - THREE.MathUtils.smoothstep(r.t, 0.93, 0.985)
      );

      const surfY = getSurfaceElevation(cur.x, cur.z);
      r.pos.set(cur.x, surfY, cur.z);
      r.initialized = true;
      r.rider.root.position.copy(r.pos);
      r.rider.root.rotation.set(0, r.heading, 0);
      r.rider.root.scale.setScalar(r.baseScale * Math.max(0.01, edgeFade));

      // Smooth dynamic 2-bone IK carving pose for every autonomous cartoon rider!
      const targetLean = THREE.MathUtils.clamp(cur.ds * 3.4, -0.78, 0.78);
      r.leanSmooth = THREE.MathUtils.lerp(r.leanSmooth, targetLean, Math.min(1, safeDt * 8));
      r.phase += safeDt * 4.5;

      autoPose.lean = r.leanSmooth;
      autoPose.edge = r.leanSmooth * 0.92;
      autoPose.beta = r.leanSmooth * 0.16;
      autoPose.crouch = 0.28 + Math.abs(r.leanSmooth) * 0.22;
      autoPose.tuck = Math.abs(r.leanSmooth) < 0.12 && r.speedUnits > 5.0 ? 0.55 : 0.0;
      autoPose.swing = r.phase;
      poseCartoonRider(r.rider, autoPose);

      if (i === 0 && edgeFade > 0.6) {
        const lx = Math.cos(r.heading);
        const lz = -Math.sin(r.heading);
        const halfStance = RIG_LEN.stanceHalfW * r.baseScale * 1.12;
        const skidAmt = Math.min(0.65, Math.abs(r.leanSmooth) * 0.55);
        heroTrackL.stamp(cur.x + lx * halfStance, cur.y, cur.z + lz * halfStance, lx, lz, skidAmt, 0.28);
        heroTrackR.stamp(cur.x - lx * halfStance, cur.y, cur.z - lz * halfStance, lx, lz, skidAmt, 0.28);
      }
    }
  }

  update(0.01);
  return { group, riders, update };
}

// ============================================================================
// Playable 1:1 Stylized Cartoon Skier & Snowboarder Explorer
// - Switchable Skier (twin skis + poles) <-> Snowboarder (curved twin-tip board)
// - True slope-degree physics: acceleration & uphill deceleration scale with sin(slope)
//   so high speed carries realistically uphill while slowing sharply by grade!
// - Realistic jump height (nimble hop on tap -> athletic alpine pop on charged Space)
// - Authentic Uphill Walk Mode when slow & holding W/Up on flat/uphill:
//     * Skier: Reverse-Pizza Herringbone (\ / splayed V-stance walk + pole pushes!)
//     * Snowboarder: Rhythmic Uphill Bunny-Hop / Duck-Jump climb!
// ============================================================================
export function createPlayableExplorer(scene, treePositions, cliffColliders, onEvent) {
  const skierMesh = createMiniatureRider(
    {
      jacket: 0xe3362e,
      pants: 0xd92f28,
      ski: 0xe83b32,
      goggleFrame: 0xe3362e,
      hair: 0x6e4020,
      headStyle: 'spiky',
    },
    false,
    REAL_SKIER_SCALE
  );
  skierMesh.root.name = 'PlayableExplorerSkier';
  skierMesh.root.visible = false;
  scene.add(skierMesh.root);

  const boarderMesh = createMiniatureRider(
    {
      jacket: 0x1692a6,
      pants: 0x1e293b,
      ski: 0xf48c25,
      goggleFrame: 0xf48c25,
      hair: 0x59341a,
      headStyle: 'spiky',
    },
    true,
    REAL_SKIER_SCALE
  );
  boarderMesh.root.name = 'PlayableExplorerSnowboarder';
  boarderMesh.root.visible = false;
  scene.add(boarderMesh.root);

  const trackL = createSkiTrackRibbon(scene, 1200, 0.015);
  const trackR = createSkiTrackRibbon(scene, 1200, 0.015);
  const trackBoard = createSkiTrackRibbon(scene, 1200, 0.026);
  const spray = createColdSmokeSpray(scene);

  const cell = 8;
  const grid = new Map();
  function insertObs(arr) {
    for (const o of arr) {
      const k = `${Math.floor(o.x / cell)},${Math.floor(o.z / cell)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(o);
    }
  }
  insertObs(treePositions);
  insertObs(cliffColliders);
  const treeHitCooldown = new Map();
  let simTime = 0;

  const state = {
    rideMode: 'skier', // 'skier' | 'snowboarder'
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: -Math.PI * 0.55,
    steerSmooth: 0,
    steerVel: 0,
    lean: 0,
    leanVel: 0,
    edge: 0,
    beta: 0,
    betaVel: 0,
    tuck: 0,
    charge: 0,
    charging: false,
    landSquat: 0,
    landSquatVel: 0,
    crouch: 0.24,
    airBlend: 0,
    swingPhase: 0,
    climbing: false,
    climbBlend: 0,
    climbPhase: 0,
    hopArc: 0,
    hopSquat: 0,
    grounded: true,
    airTime: 0,
    speedKmh: 0,
    surface: 'Chute Powder',
    powder: 0.7,
    carveG: 0,
    ridingLift: null,
  };

  function getActiveMesh() {
    return state.rideMode === 'snowboarder' ? boarderMesh : skierMesh;
  }

  function resetAllTrails() {
    trackL.resetTrail();
    trackR.resetTrail();
    trackBoard.resetTrail();
  }

  function clearAllTrails() {
    trackL.clearAll();
    trackR.clearAll();
    trackBoard.clearAll();
  }

  function setRideMode(mode) {
    const next = mode === 'snowboarder' ? 'snowboarder' : 'skier';
    if (next === state.rideMode) return state.rideMode;
    state.rideMode = next;
    resetAllTrails();
    state.climbPhase = 0;
    state.hopArc = 0;
    state.hopSquat = 0;
    const activeMesh = getActiveMesh();
    activeMesh.root.position.set(state.x, state.y, state.z);
    activeMesh.root.rotation.set(0, state.heading, 0);
    spray.emitPlume(state.x, state.y + 0.08, state.z, 0, 0.25, 0, 6, 0.7, 0.14);
    if (onEvent) onEvent({ type: 'rideMode', mode: next });
    return next;
  }

  const keys = { fwd: false, back: false, left: false, right: false, tuck: false, jumpHeld: false };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.fwd = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.back = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.tuck = true;
    if (e.code === 'Space') keys.jumpHeld = true;
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.fwd = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.back = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.tuck = false;
    if (e.code === 'Space') keys.jumpHeld = false;
  });

  function spawnAt(x, z, heading = -1.6) {
    state.ridingLift = null;
    state.x = x;
    state.z = z;
    state.y = getSurfaceElevation(x, z);
    state.heading = heading;
    // Gentle real-scale starting glide (~14 km/h = 0.40 world units/s!)
    state.vx = Math.sin(heading) * 0.40;
    state.vz = Math.cos(heading) * 0.40;
    state.vy = 0;
    state.steerSmooth = state.steerVel = 0;
    state.lean = state.leanVel = state.edge = 0;
    state.beta = state.betaVel = 0;
    state.tuck = state.charge = 0;
    state.charging = false;
    state.landSquat = state.landSquatVel = 0;
    state.crouch = 0.24;
    state.airBlend = 0;
    state.climbing = false;
    state.climbBlend = 0;
    state.climbPhase = 0;
    state.hopArc = 0;
    state.hopSquat = 0;
    state.grounded = true;
    state.airTime = 0;
    clearAllTrails();
    const activeMesh = getActiveMesh();
    activeMesh.root.position.set(state.x, state.y, state.z);
    activeMesh.root.rotation.set(0, state.heading, 0);
    poseCartoonRider(activeMesh, {
      lean: 0,
      edge: 0,
      beta: 0,
      crouch: 0.24,
      tuck: 0,
      charge: 0,
      air: 0,
      swing: 0,
      climbBlend: 0,
      climbPhase: 0,
      hopArc: 0,
      hopSquat: 0,
      uphillPitch: 0,
    });
  }

  function startLiftRide(liftEntry) {
    state.ridingLift = {
      lift: liftEntry,
      t: 0.02,
      duration: liftEntry.rideDuration || 14,
    };
    state.vx = state.vy = state.vz = 0;
    state.climbing = false;
    state.grounded = false;
    resetAllTrails();
    if (onEvent) onEvent({ type: 'liftStart', lift: liftEntry });
  }

  const liftPos = new THREE.Vector3();
  const liftTan = new THREE.Vector3();
  const playerPose = {
    lean: 0,
    edge: 0,
    beta: 0,
    crouch: 0.24,
    tuck: 0,
    charge: 0,
    air: 0,
    swing: 0,
    climbBlend: 0,
    climbPhase: 0,
    hopArc: 0,
    hopSquat: 0,
    uphillPitch: 0,
  };
  let sprayAccum = 0;
  let wasJumpHeld = false;
  let prevStepSign = 1;
  let prevHopWasAir = false;

  function stepSpring(val, vel, target, w, dt) {
    const x = val - target;
    const e = Math.exp(-w * dt);
    const b = (vel + w * x) * dt;
    return [target + (x + b) * e, (vel - w * b) * e];
  }

  function update(dt, active) {
    const safeDt = Math.max(0, dt);
    simTime += safeDt;
    const isBoard = state.rideMode === 'snowboarder';
    const activeMesh = getActiveMesh();

    skierMesh.root.visible = active && !isBoard;
    boarderMesh.root.visible = active && isBoard;
    trackL.mesh.visible = active;
    trackR.mesh.visible = active;
    trackBoard.mesh.visible = active;

    spray.update(safeDt);
    trackL.age(safeDt, 45);
    trackR.age(safeDt, 45);
    trackBoard.age(safeDt, 45);

    if (!active) {
      wasJumpHeld = false;
      return;
    }

    if (state.ridingLift) {
      const r = state.ridingLift;
      r.t += safeDt / r.duration;
      if (r.t >= 0.99) {
        const dx = r.lift.boardX - r.lift.endX;
        const dz = r.lift.boardZ - r.lift.endZ;
        const h = Math.atan2(dx, dz) + 0.3;
        spawnAt(r.lift.endX + Math.sin(h) * 2.4, r.lift.endZ + Math.cos(h) * 2.4, h);
        if (onEvent) onEvent({ type: 'liftFinish', lift: r.lift });
        return;
      }
      r.lift.upCurve.getPointAt(r.t, liftPos);
      r.lift.upCurve.getTangentAt(r.t, liftTan);
      state.x = liftPos.x;
      state.y = liftPos.y - 0.85;
      state.z = liftPos.z;
      state.heading = Math.atan2(liftTan.x, liftTan.z);
      state.speedKmh = 20;
      state.surface = 'Chairlift / Gondola';
      state.climbing = false;
      activeMesh.root.position.set(state.x, state.y, state.z);
      activeMesh.root.rotation.set(0, state.heading, 0);
      activeMesh.contactShadow.visible = false;
      return;
    }

    // 1. Critically damped steering input (A/Left = +1 left carve, D/Right = -1 right carve)
    const rawSteer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    const steerW = Math.abs(rawSteer) >= Math.abs(state.steerSmooth) ? 11.5 : 18.5;
    [state.steerSmooth, state.steerVel] = stepSpring(state.steerSmooth, state.steerVel, rawSteer, steerW, safeDt);

    // Sample terrain normal over 4 m local footprint around our real-scale skier
    const normal = getTerrainNormal(state.x, state.z, 0.42);
    const snow = getSnowCondition(state.x, state.z);
    state.powder = snow.powder;

    const horizSpeed = Math.hypot(state.vx, state.vz);
    const fwdX0 = Math.sin(state.heading);
    const fwdZ0 = Math.cos(state.heading);
    const vAlong0 = state.vx * fwdX0 + state.vz * fwdZ0;

    // Follow travel velocity direction when gliding forward (never flip heading backwards if slowing to a stop uphill!)
    if (!state.climbing && horizSpeed > 0.16 && vAlong0 > 0.06) {
      const travelHeading = Math.atan2(state.vx, state.vz);
      state.heading = lerpAngle(state.heading, travelHeading, Math.min(1, safeDt * 12));
    }

    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);
    const leftX = Math.cos(state.heading);
    const leftZ = -Math.sin(state.heading);

    // Exact inclined-plane slope sine along heading:
    //   slopeSin > 0 -> downhill (+sin(theta))
    //   slopeSin < 0 -> uphill   (-sin(theta))
    //   normal.y     -> cos(theta)
    const slopeSin = normal.x * fwdX + normal.z * fwdZ;
    const slopeCos = normal.y;

    // Detect Uphill / Flat Walk Mode when player holds W/Up at low speed (< ~16 km/h = 0.45 u/s) on uphill/flat!
    const climbEnter =
      state.grounded &&
      keys.fwd &&
      !keys.back &&
      !state.charging &&
      ((slopeSin < 0.045 && horizSpeed < 0.45) || (slopeSin < 0.08 && horizSpeed < 0.22));
    const climbStay =
      state.climbing &&
      state.grounded &&
      keys.fwd &&
      !keys.back &&
      !state.charging &&
      slopeSin < 0.085 &&
      horizSpeed < 0.55;
    state.climbing = climbEnter || climbStay;
    state.climbBlend = THREE.MathUtils.lerp(state.climbBlend, state.climbing ? 1 : 0, Math.min(1, safeDt * 10));

    state.surface = state.climbing
      ? isBoard
        ? 'Uphill Hop'
        : 'Herringbone Climb'
      : snow.surface;

    const wantTuck = !state.climbing && (keys.fwd || keys.tuck) && !keys.back && !state.charging && slopeSin >= -0.02;
    state.tuck = THREE.MathUtils.lerp(state.tuck, wantTuck ? 1 : 0, Math.min(1, safeDt * 6.5));

    // 2. Realistic 1:1 Alpine Jump / Ollie Charge & Release (Space)
    // Real-scale vertical pop: quick tap ~0.35 m hop .. full charge ~1.1 m athletic alpine pop!
    if (state.grounded) {
      if (keys.jumpHeld) {
        state.charging = true;
        state.climbing = false;
        state.charge = Math.min(1, state.charge + safeDt / 0.48);
      } else if (wasJumpHeld && state.charging) {
        const popPower = THREE.MathUtils.lerp(0.30, 0.52, 1 - Math.pow(1 - state.charge, 2));
        const speedBonus = Math.min(0.08, horizSpeed * 0.035);
        state.vy = popPower + speedBonus;
        state.vx += normal.x * popPower * 0.14;
        state.vz += normal.z * popPower * 0.14;
        state.grounded = false;
        state.airTime = 0;
        state.charging = false;
        state.charge = 0;
        resetAllTrails();
        spray.emitPlume(state.x, state.y + 0.02, state.z, -fwdX * 0.16, 0.22, -fwdZ * 0.16, 5, snow.powder);
        spray.emitGrains(state.x, state.y + 0.02, state.z, -fwdX * 0.22, 0.30, -fwdZ * 0.22, 6);
      } else {
        state.charging = false;
        state.charge = Math.max(0, state.charge - safeDt * 8.0);
      }
    } else {
      state.charging = false;
      state.charge = Math.max(0, state.charge - safeDt * 6.0);
    }
    wasJumpHeld = keys.jumpHeld;

    // 3. True 1:1 Ground Physics (1 unit = 10 m, real descent ~10+ minutes from summit to village!)
    if (state.grounded && state.climbing) {
      if (Math.abs(state.steerSmooth) > 0.04) {
        state.heading += state.steerSmooth * 2.35 * safeDt;
      }
      const cFwdX = Math.sin(state.heading);
      const cFwdZ = Math.cos(state.heading);
      const cLeftX = Math.cos(state.heading);
      const cLeftZ = -Math.sin(state.heading);

      // Realistic uphill walking speed (~5-9 km/h = 0.14..0.25 world units/s, slower on steep pitches!)
      const uphillSteep = THREE.MathUtils.clamp(-slopeSin, 0, 0.75);
      const baseClimbSpeed = THREE.MathUtils.lerp(0.25, 0.12, THREE.MathUtils.clamp(uphillSteep * 1.5, 0, 1));

      [state.lean, state.leanVel] = stepSpring(state.lean, state.leanVel, state.steerSmooth * 0.18, 10.0, safeDt);
      [state.beta, state.betaVel] = stepSpring(state.beta, state.betaVel, 0, 12.0, safeDt);
      state.edge = state.lean;
      state.carveG = 0;

      if (isBoard) {
        // SNOWBOARDER UPHILL WALK: Rhythmic sideways toe-edge Bunny-Hop climb!
        state.climbPhase += safeDt * 6.6;
        const cyc = (((state.climbPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
        let hopAdvanceSpeed = 0;
        if (cyc < 0.34) {
          state.hopArc = 0;
          state.hopSquat = Math.sin((cyc / 0.34) * Math.PI);
          hopAdvanceSpeed = baseClimbSpeed * 0.10;
          prevHopWasAir = false;
        } else if (cyc < 0.80) {
          const u = (cyc - 0.34) / 0.46;
          state.hopArc = Math.sin(u * Math.PI);
          state.hopSquat = 0;
          hopAdvanceSpeed = baseClimbSpeed * 2.05;
          prevHopWasAir = true;
        } else {
          const u = (cyc - 0.80) / 0.20;
          state.hopArc = 0;
          state.hopSquat = Math.sin(u * Math.PI) * 0.72;
          hopAdvanceSpeed = baseClimbSpeed * 0.24;
          if (prevHopWasAir) {
            prevHopWasAir = false;
            spray.emitPlume(state.x, state.y + 0.015, state.z, -cFwdX * 0.10, 0.12, -cFwdZ * 0.10, 3, snow.powder);
            spray.emitGrains(state.x, state.y + 0.015, state.z, -cFwdX * 0.14, 0.16, -cFwdZ * 0.14, 3);
            trackBoard.stamp(state.x, state.y, state.z, cLeftX, cLeftZ, 0.55, snow.powder);
            trackBoard.resetTrail();
          }
        }
        state.vx = cFwdX * hopAdvanceSpeed;
        state.vz = cFwdZ * hopAdvanceSpeed;
      } else {
        // SKIER UPHILL WALK: Reverse-Pizza Herringbone (\ / splayed V-steps + alternating pole pushes!)
        state.hopArc = 0;
        state.hopSquat = 0;
        state.climbPhase += safeDt * 7.6;
        const stepWave = Math.sin(state.climbPhase);
        const stepSign = stepWave >= 0 ? 1 : -1;
        if (stepSign !== prevStepSign) {
          prevStepSign = stepSign;
          const footSide = stepSign * 0.035;
          spray.emitPlume(
            state.x + cLeftX * footSide,
            state.y + 0.015,
            state.z + cLeftZ * footSide,
            -cFwdX * 0.09,
            0.09,
            -cFwdZ * 0.09,
            2,
            snow.powder
          );
        }
        const strideMod = 0.78 + 0.40 * Math.abs(stepWave);
        const walkSpd = baseClimbSpeed * strideMod;
        state.vx = cFwdX * walkSpd;
        state.vz = cFwdZ * walkSpd;
        trackL.resetTrail();
        trackR.resetTrail();
      }
    } else if (state.grounded) {
      state.hopArc = THREE.MathUtils.lerp(state.hopArc, 0, Math.min(1, safeDt * 14));
      state.hopSquat = THREE.MathUtils.lerp(state.hopSquat, 0, Math.min(1, safeDt * 14));

      // Real 1:1 Carving Lean -> Edge Bite -> Realistic Sidecut Arc (14-20 m carving radius!)
      const maxLean = THREE.MathUtils.clamp(0.55 + horizSpeed * 0.28, 0.55, 1.04) * (1 - 0.30 * state.tuck);
      const targetLean = Math.sign(state.steerSmooth) * Math.pow(Math.abs(state.steerSmooth), 1.15) * maxLean;

      const leanWn = THREE.MathUtils.lerp(9.5, 7.6, THREE.MathUtils.clamp((horizSpeed - 1.0) / 1.5, 0, 1));
      [state.lean, state.leanVel] = stepSpring(state.lean, state.leanVel, targetLean, leanWn, safeDt);

      const boardLag = isBoard ? 1.25 : 1.0;
      const engaging = state.lean * state.edge >= 0 && Math.abs(state.lean) > Math.abs(state.edge);
      const biteTau = THREE.MathUtils.lerp(0.075, 0.23, snow.powder) * boardLag * (engaging ? 1.0 : 0.5);
      state.edge = state.lean + (state.edge - state.lean) * Math.exp(-safeDt / biteTau);

      const grip = THREE.MathUtils.lerp(1.22, 0.86, snow.powder) * (1 - snow.mogul * 0.14) * (isBoard ? 0.94 : 1.0);
      const wantCarveLat = Math.tan(state.edge) * 1.38 * grip;
      const maxCarveLat = 1.75 * grip;
      const washOut = Math.max(0, (Math.abs(wantCarveLat) - maxCarveLat) / Math.max(0.1, maxCarveLat));

      const brakeSkid = keys.back
        ? Math.abs(state.steerSmooth) > 0.12
          ? Math.sign(state.steerSmooth) * 1.08
          : 0.48 * Math.sign(state.edge || 1)
        : 0;
      const targetBeta =
        THREE.MathUtils.clamp(brakeSkid + Math.sign(state.edge) * washOut * 0.65, -1.18, 1.18) *
        THREE.MathUtils.smoothstep(horizSpeed, 0.15, 0.55);

      [state.beta, state.betaVel] = stepSpring(state.beta, state.betaVel, targetBeta, 14.0, safeDt);

      // REAL 1:1 NEWTONIAN SLOPE-DEGREE GRAVITY (g = 10.5 m/s^2 = 1.05 world units/s^2!)
      // Accelerates downhill proportional to sin(slope); decelerates sharply uphill by uphill grade!
      const gSlope = 1.05;
      state.vx += normal.x * gSlope * safeDt;
      state.vz += normal.z * gSlope * safeDt;

      // Subtle aerodynamic downhill tuck advantage (scaled by downhill grade)
      if (wantTuck && slopeSin > 0.01) {
        const tuckBoost = 0.14 * Math.min(1, slopeSin * 3.0);
        state.vx += fwdX * tuckBoost * safeDt;
        state.vz += fwdZ * tuckBoost * safeDt;
      }

      // True sidecut carving lateral acceleration (real 0.8-1.7 G turns!)
      const clampedCarve = THREE.MathUtils.clamp(wantCarveLat, -maxCarveLat, maxCarveLat);
      const speedTurnGate = THREE.MathUtils.smoothstep(horizSpeed, 0.08, 0.45);
      const aLat = clampedCarve * speedTurnGate;
      state.carveG = Math.abs(aLat) / 1.05;

      state.vx += leftX * aLat * safeDt;
      state.vz += leftZ * aLat * safeDt;

      // Responsive slow-speed turning so you can aim effortlessly out of any bowl
      if (horizSpeed < 0.45 && Math.abs(state.steerSmooth) > 0.08) {
        state.heading += state.steerSmooth * 2.15 * safeDt;
      }

      let vFwd = state.vx * fwdX + state.vz * fwdZ;
      let vLat = state.vx * leftX + state.vz * leftZ;

      const sinBeta = Math.abs(Math.sin(state.beta));

      // Real snow Coulomb friction (mu * g * cos(theta)) + deeper forest powder drag + significant uphill resistance!
      // Terminal speeds: ~35 km/h green, ~45-62 km/h forest glades & carving, ~80-95 km/h steep groomed tuck!
      const muSnow = THREE.MathUtils.lerp(0.055, 0.175, snow.powder) + snow.mogul * 0.060;
      const coulombDecel = muSnow * gSlope * slopeCos;
      const uphillGradeDecel = slopeSin < 0 && vFwd > 0 ? (-slopeSin) * 0.62 : 0.0;

      if (vFwd > 0) {
        vFwd = Math.max(0, vFwd - (coulombDecel + uphillGradeDecel) * safeDt);
      } else if (vFwd < 0) {
        vFwd = Math.min(0, vFwd + coulombDecel * safeDt);
      }

      const skidBrake = sinBeta * (keys.back ? 2.6 : 1.35) + (keys.back ? 1.15 : 0);
      const powderAero = snow.powder > 0.6 ? 0.08 * (snow.powder - 0.6) : 0;
      const aeroDrag = (THREE.MathUtils.lerp(0.115, 0.055, state.tuck) + powderAero) * Math.abs(vFwd);
      vFwd *= Math.exp(-(skidBrake + aeroDrag) * safeDt);

      vLat *= Math.exp(-THREE.MathUtils.lerp(8.5, 4.6, sinBeta) * safeDt);
      vFwd = THREE.MathUtils.clamp(vFwd, -0.45, 3.4); // max ~122 km/h real!

      state.vx = fwdX * vFwd + leftX * vLat;
      state.vz = fwdZ * vFwd + leftZ * vLat;

      // Stamp crisp 1:1 carved snow tracks (dual 15 cm rails for Skier; single 26 cm rail for Snowboarder!)
      if (horizSpeed > 0.12) {
        const skidFrac = THREE.MathUtils.clamp(sinBeta * 1.15, 0, 1);
        if (isBoard) {
          trackBoard.stamp(state.x, state.y, state.z, leftX, leftZ, skidFrac, snow.powder);
        } else {
          const stanceHalf = RIG_LEN.stanceHalfW * REAL_SKIER_SCALE * 1.12;
          trackL.stamp(
            state.x + leftX * stanceHalf,
            state.y,
            state.z + leftZ * stanceHalf,
            leftX,
            leftZ,
            skidFrac,
            snow.powder
          );
          trackR.stamp(
            state.x - leftX * stanceHalf,
            state.y,
            state.z - leftZ * stanceHalf,
            leftX,
            leftZ,
            skidFrac,
            snow.powder
          );
        }
      }

      // Cold Smoke 1:1 rooster-tail powder spray off outside carving/skidding edge!
      const sprayIntensity =
        (Math.abs(state.edge) * (isBoard ? 1.65 : 1.45) + sinBeta * 2.6 + snow.powder * 0.48) *
        THREE.MathUtils.smoothstep(horizSpeed, 0.28, 1.35);
      sprayAccum += sprayIntensity * safeDt * 34;
      if (sprayAccum >= 1.0) {
        const emitN = Math.min(4, Math.floor(sprayAccum));
        sprayAccum -= emitN;
        const outSign = -(Math.sign(state.edge + state.beta) || 1);
        const throwSpeed = 0.22 + horizSpeed * 0.26 + sinBeta * 0.38;
        const svx = leftX * outSign * throwSpeed - fwdX * (horizSpeed * 0.15);
        const svz = leftZ * outSign * throwSpeed - fwdZ * (horizSpeed * 0.15);
        const svy = 0.11 + snow.powder * 0.18 + sinBeta * 0.16;
        spray.emitPlume(
          state.x + leftX * outSign * 0.04,
          state.y + 0.02,
          state.z + leftZ * outSign * 0.04,
          svx,
          svy,
          svz,
          emitN,
          snow.powder
        );
        if (Math.random() < 0.78) {
          spray.emitGrains(
            state.x + leftX * outSign * 0.04,
            state.y + 0.02,
            state.z + leftZ * outSign * 0.04,
            svx * 1.35,
            svy * 1.25,
            svz * 1.35,
            Math.max(1, emitN)
          );
        }
      }
    } else {
      // Airborne 1:1 flight physics (real gravity ~11.5 m/s^2 = 1.15 u/s^2!)
      state.airTime += safeDt;
      state.vy -= 1.15 * safeDt;
      state.carveG = 0;
      state.hopArc = 0;
      state.hopSquat = 0;
      if (Math.abs(state.steerSmooth) > 0.05) {
        state.heading += state.steerSmooth * 2.5 * safeDt;
      }
      [state.lean, state.leanVel] = stepSpring(state.lean, state.leanVel, state.steerSmooth * 0.24, 6.0, safeDt);
      [state.beta, state.betaVel] = stepSpring(state.beta, state.betaVel, 0, 8.0, safeDt);
      state.edge = state.lean;
    }

    // 4. Integrate world position & boundaries
    state.x += state.vx * safeDt;
    state.z += state.vz * safeDt;
    state.y += state.vy * safeDt;

    const maxX = BLOCK_W * 0.5 - 10;
    const maxZ = BLOCK_D * 0.5 - 10;
    if (state.x < -maxX) { state.x = -maxX; state.vx = Math.abs(state.vx) * 0.4; }
    if (state.x > maxX) { state.x = maxX; state.vx = -Math.abs(state.vx) * 0.4; }
    if (state.z < -maxZ) { state.z = -maxZ; state.vz = Math.abs(state.vz) * 0.4; }
    if (state.z > maxZ) { state.z = maxZ; state.vz = -Math.abs(state.vz) * 0.4; }

    // NON-STUCKABLE TREE INTERACTION:
    // Brushing under or past a snow-laden spruce shakes loose a vivid cascade of falling white snow
    // from the boughs + soft speed brush & gentle lateral glance — NEVER traps or blocks the skier!
    const gx = Math.floor(state.x / cell);
    const gz = Math.floor(state.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(`${gx + dx},${gz + dz}`);
        if (!bucket) continue;
        for (const obs of bucket) {
          const tx = state.x - obs.x;
          const tz = state.z - obs.z;
          const brushR = Math.max(0.42, obs.r * 0.92);
          const d2 = tx * tx + tz * tz;
          if (d2 < brushR * brushR) {
            const lastHit = treeHitCooldown.get(obs) || -99;
            if (simTime - lastHit > 0.55) {
              treeHitCooldown.set(obs, simTime);
              // Vivid shower of alpine snow shaken off the overhead spruce branches right into view!
              spray.emitPlume(
                state.x,
                state.y + 0.24,
                state.z,
                state.vx * 0.35,
                0.30,
                state.vz * 0.35,
                16,
                1.0,
                0.34
              );
              spray.emitGrains(
                state.x,
                state.y + 0.28,
                state.z,
                state.vx * 0.42,
                0.38,
                state.vz * 0.42,
                20,
                0.32
              );
              if (!state.climbing) {
                state.vx *= 0.80;
                state.vz *= 0.80;
              }
            }
            // Soft sideways-only glancing steer away from trunk center (never blocks or bounces backward!)
            const d = Math.sqrt(d2) || 0.01;
            if (d < 0.18) {
              const sideDot = tx * leftX + tz * leftZ >= 0 ? 1 : -1;
              const glance = 0.24 * safeDt;
              state.x += leftX * sideDot * glance;
              state.z += leftZ * sideDot * glance;
            }
          }
        }
      }
    }

    // 5. Exact Barycentric Surface Contact (ZERO sinking into concave terrain triangles!)
    const groundY = getSurfaceElevation(state.x, state.z);
    if (state.y <= groundY + 0.015) {
      if (!state.grounded && state.airTime > 0.16) {
        const impact = Math.min(1, Math.abs(state.vy) / 0.72);
        state.landSquatVel += impact * 4.5;
        spray.emitPlume(state.x, groundY + 0.02, state.z, 0, 0.22 + impact * 0.22, 0, 7 + Math.round(impact * 7), snow.powder);
        spray.emitGrains(state.x, groundY + 0.02, state.z, 0, 0.28 + impact * 0.25, 0, 9);
        resetAllTrails();
      }
      state.y = groundY;
      state.vy = 0;
      state.grounded = true;
      state.airTime = 0;
    } else if (state.grounded && state.y > groundY + 0.12) {
      state.grounded = false;
      state.airTime = 0;
      resetAllTrails();
    } else if (state.grounded) {
      state.y = groundY;
    }

    const lAcc = -42 * state.landSquat - 10 * state.landSquatVel;
    state.landSquatVel += lAcc * safeDt;
    state.landSquat = THREE.MathUtils.clamp(state.landSquat + state.landSquatVel * safeDt, -0.05, 0.65);

    // 6. Real-Time Cold Smoke 2-Bone IK Pose (Skier or Snowboarder, Carving or Uphill Walk!)
    const mogulBob =
      state.grounded && !state.climbing && snow.mogul > 0.2
        ? Math.sin(state.x * 2.2 + state.z * 2.2) * 0.10 * snow.mogul
        : 0;
    const targetCrouch = THREE.MathUtils.clamp(
      0.24 + Math.abs(state.edge) * 0.22 + Math.max(0, state.landSquat) * 0.58 + mogulBob,
      0.06,
      0.88
    );
    state.crouch = THREE.MathUtils.lerp(state.crouch, targetCrouch, Math.min(1, safeDt * 15));
    state.airBlend = THREE.MathUtils.lerp(state.airBlend, state.grounded ? 0 : 1, Math.min(1, safeDt * 12));
    state.swingPhase += safeDt * (3.0 + horizSpeed * 2.4);

    const rawSlopePitch = Math.asin(THREE.MathUtils.clamp(slopeSin, -0.7, 0.7));
    const rootPitch = state.grounded
      ? THREE.MathUtils.lerp(
          THREE.MathUtils.clamp(rawSlopePitch * 0.85, -0.22, 0.55),
          0.0,
          state.climbBlend
        )
      : -0.06;

    activeMesh.root.position.set(state.x, state.y, state.z);
    activeMesh.root.rotation.order = 'YXZ';
    activeMesh.root.rotation.set(rootPitch, state.heading, 0);

    // Grounded contact shadow tracks terrain beneath skier/snowboarder in local scale space!
    const airHeightWorld = Math.max(0, state.y - groundY);
    activeMesh.contactShadow.visible = airHeightWorld < 1.5;
    activeMesh.contactShadow.position.y = -(airHeightWorld / REAL_SKIER_SCALE) + 0.05;
    const shScale = Math.max(0.45, 1.0 - (airHeightWorld / REAL_SKIER_SCALE + state.hopArc * 0.28) * 0.24);
    activeMesh.contactShadow.scale.setScalar(shScale);

    playerPose.lean = state.lean;
    playerPose.edge = state.edge;
    playerPose.beta = state.beta;
    playerPose.crouch = state.crouch;
    playerPose.tuck = state.tuck;
    playerPose.charge = state.charge;
    playerPose.air = state.airBlend;
    playerPose.swing = state.swingPhase;
    playerPose.climbBlend = state.climbBlend;
    playerPose.climbPhase = state.climbPhase;
    playerPose.hopArc = state.hopArc;
    playerPose.hopSquat = state.hopSquat;
    playerPose.uphillPitch = THREE.MathUtils.clamp(rawSlopePitch * 0.72, -0.42, 0.25);
    poseCartoonRider(activeMesh, playerPose);

    // True 1:1 metric speed (world units/sec * 10 m/unit * 3.6 = real KM/H!)
    state.speedKmh = Math.round(Math.hypot(state.vx, state.vz) * METERS_PER_UNIT * 3.6);
  }

  return { state, spawnAt, startLiftRide, setRideMode, getRideMode: () => state.rideMode, update };
}
