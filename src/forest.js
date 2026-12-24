import * as THREE from 'three';
import {
  BLOCK_D,
  BLOCK_W,
  getChuteInfo,
  getElevation,
  getPisteFactor,
  getRealElevMeters,
  getRoadFactor,
  getSlopeDegrees,
  isInsideBlock,
  isNearBuilding,
} from './worldData.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// Cold Smoke Inspired Branching, Drooping, Snow-Pillowed Alpine Spruce Geometry
// Replaces simple stacked cones with real radiating whorls of sagging boughs:
//   - Tapered bark trunk with subtle natural lean
//   - Irregular tiers of drooping evergreen boughs (dark needle underside + ragged fringe tips)
//   - Sculpted pillowy snow cushions resting atop each bough (light flecks down low ->
//     thick drooping white snow-ghost pillows up near treeline!)
//   - Per-vertex crown ambient occlusion (deep dark interior near trunk -> sunlit outer tips)
// ============================================================================
function buildBranchingSpruceGeometry({
  seed = 101,
  trunkHex = 0x3b2a1e,
  needleDarkHex = 0x102819,
  needleLightHex = 0x2a6639,
  snowHex = 0xf4f8fd,
  snowShadeHex = 0xd2e0f0,
  snowLoad = 0.65, // 0.15 = lush green valley cedar, 0.65 = mid spruce, 0.98 = heavy alpine snow ghost
  tiers = 6,
  crownWidth = 1.0,
  droopStrength = 0.55,
}) {
  const rng = mulberry32(seed);
  const positions = [];
  const normals = [];
  const colors = [];

  const cTrunk = new THREE.Color(trunkHex);
  const cNeedleDark = new THREE.Color(needleDarkHex);
  const cNeedleLight = new THREE.Color(needleLightHex);
  const cSnow = new THREE.Color(snowHex);
  const cSnowShade = new THREE.Color(snowShadeHex);
  const tmpC = new THREE.Color();
  const _e1 = new THREE.Vector3();
  const _e2 = new THREE.Vector3();
  const _fn = new THREE.Vector3();
  const _sn = new THREE.Vector3();

  // Push triangle with optional smooth upward-blended normals (makes snow pillows plump & soft!)
  // Automatically enforces +Y front-face winding whenever softUp > 0 so DoubleSide never flips snow normals dark!
  function pushTri(ax, ay, az, ca, bx, by, bz, cb, cx, cy, cz, cc, softUp = 0.0) {
    _e1.set(bx - ax, by - ay, bz - az);
    _e2.set(cx - ax, cy - ay, cz - az);
    _fn.crossVectors(_e1, _e2);
    if (_fn.lengthSq() < 1e-10) _fn.set(0, 1, 0);
    else _fn.normalize();

    if (softUp > 0.001 && _fn.y < 0) {
      // Flip triangle winding (swap B and C) so geometric front-face points UP toward the sun!
      const tx = bx, ty = by, tz = bz, tc = cb;
      bx = cx; by = cy; bz = cz; cb = cc;
      cx = tx; cy = ty; cz = tz; cc = tc;
      _fn.negate();
    }

    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);

    if (softUp > 0.001) {
      // Blend face normal softly upward + slightly radial for creamy bright rounded snow pillows!
      const pushVertN = (vx, vz) => {
        const rLen = Math.hypot(vx, vz) || 1;
        _sn.set((vx / rLen) * 0.32, 1.0, (vz / rLen) * 0.32).normalize();
        _sn.lerp(_fn, 1.0 - softUp).normalize();
        normals.push(_sn.x, _sn.y, _sn.z);
      };
      pushVertN(ax, az);
      pushVertN(bx, bz);
      pushVertN(cx, cz);
    } else {
      normals.push(_fn.x, _fn.y, _fn.z, _fn.x, _fn.y, _fn.z, _fn.x, _fn.y, _fn.z);
    }
  }

  // Subtle natural trunk lean
  const leanX = (rng() - 0.5) * 0.09;
  const leanZ = (rng() - 0.5) * 0.09;
  const H = 3.15;
  const axisAt = (y) => {
    const q = THREE.MathUtils.clamp(y / H, 0, 1);
    return [leanX * q * q, leanZ * q * q];
  };

  // 1. Tapered bark trunk (5-sided prism from y = -0.15 to y = H * 0.94)
  const sides = 5;
  const trunkTop = H * 0.93;
  const rBot = 0.135;
  const rTop = 0.025;
  const [txTop, tzTop] = axisAt(trunkTop);
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const cBotDark = cTrunk.clone().multiplyScalar(0.75);
    const cTopLit = cTrunk.clone().multiplyScalar(1.05);

    pushTri(
      c0 * rBot, -0.12, s0 * rBot, cBotDark,
      c1 * rBot, -0.12, s1 * rBot, cBotDark,
      txTop + c0 * rTop, trunkTop, tzTop + s0 * rTop, cTopLit
    );
    pushTri(
      c1 * rBot, -0.12, s1 * rBot, cBotDark,
      txTop + c1 * rTop, trunkTop, tzTop + s1 * rTop, cTopLit,
      txTop + c0 * rTop, trunkTop, tzTop + s0 * rTop, cTopLit
    );
  }

  // Helper: add one feathery, 3-finger drooping spruce bough + plump rounded snow pillow!
  function addBough(y0, ang, len, wid, droop, hasSnowAmt, heightFrac) {
    const [ox, oz] = axisAt(y0);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pt = (r, s, dy) => [
      ox + r * ca - s * sa,
      y0 + dy,
      oz + r * sa + s * ca,
    ];

    // Parabolic Cold Smoke bough arch: gentle lift near trunk, graceful snow-heavy droop at tips!
    const sag = (t) => 0.10 * len * t - droop * len * t * t;
    const midY = sag(0.48);
    const outerY = sag(0.82);
    const tipY = sag(1.0);
    const fringeDrop = 0.16 * len + 0.05;

    // Crown interior AO: deep forest shadow near trunk -> sunlit outer feathery tips
    const aoInner = THREE.MathUtils.lerp(0.42, 0.70, heightFrac);
    const cIn = cNeedleDark.clone().multiplyScalar(aoInner);
    const cMid = tmpC.copy(cNeedleDark).lerp(cNeedleLight, 0.56 + heightFrac * 0.24).clone();
    const cTip = tmpC.copy(cNeedleLight).lerp(cSnowShade, hasSnowAmt * 0.22).clone();
    const cUnder = cNeedleDark.clone().multiplyScalar(0.55);

    // Feathery 3-fingered bough silhouette (left sub-branchlet + drooping center leader + right sub-branchlet!)
    const pBase = pt(0.03, 0, 0.02);
    const pMidC = pt(len * 0.48, 0, midY);
    const pL1 = pt(len * 0.44, -wid * 0.72, midY - fringeDrop * 0.45);
    const pR1 = pt(len * 0.44, wid * 0.72, midY - fringeDrop * 0.45);
    // Forked outer feathery tips (breaks up geometric diamond silhouette!)
    const pTipL = pt(len * 0.86, -wid * 0.96, outerY - fringeDrop * 0.88);
    const pTipR = pt(len * 0.86, wid * 0.96, outerY - fringeDrop * 0.88);
    const pTipC = pt(len * 1.08, 0, tipY - fringeDrop * 0.68);
    const pDropMid = pt(len * 0.56, 0, midY - fringeDrop * 1.15);

    // Inner & forked outer needle sprays
    pushTri(...pBase, cIn, ...pL1, cMid, ...pMidC, cMid, 0.15);
    pushTri(...pBase, cIn, ...pMidC, cMid, ...pR1, cMid, 0.15);
    pushTri(...pMidC, cMid, ...pL1, cMid, ...pTipL, cTip, 0.18);
    pushTri(...pMidC, cMid, ...pTipR, cTip, ...pR1, cMid, 0.18);
    pushTri(...pMidC, cMid, ...pTipL, cTip, ...pTipC, cTip, 0.18);
    pushTri(...pMidC, cMid, ...pTipC, cTip, ...pTipR, cTip, 0.18);

    // Hanging dark spruce needle curtain underneath (iconic Cold Smoke silhouetted fringe!)
    pushTri(...pTipL, cUnder, ...pDropMid, cUnder, ...pTipC, cMid, 0.0);
    pushTri(...pDropMid, cUnder, ...pTipR, cUnder, ...pTipC, cMid, 0.0);

    // Plump, softly rounded curved Snow Pillow draped atop the drooping bough!
    if (hasSnowAmt > 0.14) {
      const snowThick = (0.09 + 0.22 * hasSnowAmt) * (0.65 + 0.45 * Math.min(1, len));
      const sw = wid * THREE.MathUtils.lerp(0.48, 0.88, hasSnowAmt);
      const sl0 = len * THREE.MathUtils.lerp(0.20, 0.04, hasSnowAmt);
      const sm1 = len * 0.44;
      const sm2 = len * 0.74;
      const sl1 = len * THREE.MathUtils.lerp(0.86, 0.98, hasSnowAmt);

      const sBase = pt(sl0, 0, sag(sl0 / len) + snowThick * 0.38);
      const sCrest1 = pt(sm1, 0, sag(sm1 / len) + snowThick * 1.12);
      const sCrest2 = pt(sm2, 0, sag(sm2 / len) + snowThick * 0.84);
      const sL1 = pt(sm1 + len * 0.04, -sw * 0.86, sag(sm1 / len) + snowThick * 0.26);
      const sR1 = pt(sm1 + len * 0.04, sw * 0.86, sag(sm1 / len) + snowThick * 0.26);
      const sL2 = pt(sm2 + len * 0.02, -sw * 0.66, sag(sm2 / len) - fringeDrop * 0.12 + snowThick * 0.16);
      const sR2 = pt(sm2 + len * 0.02, sw * 0.66, sag(sm2 / len) - fringeDrop * 0.12 + snowThick * 0.16);
      const sTip = pt(sl1, 0, sag(sl1 / len) - fringeDrop * 0.16 + snowThick * 0.14);

      const cSnTop = cSnow.clone().multiplyScalar(THREE.MathUtils.lerp(0.95, 1.03, heightFrac));
      const cSnEdge = cSnowShade.clone().lerp(cSnow, 0.45 + heightFrac * 0.22);

      // Multi-segment curved dome pillow with 65% upward-blended normals -> creamy soft snow cushions!
      pushTri(...sBase, cSnEdge, ...sL1, cSnEdge, ...sCrest1, cSnTop, 0.65);
      pushTri(...sBase, cSnEdge, ...sCrest1, cSnTop, ...sR1, cSnEdge, 0.65);
      pushTri(...sCrest1, cSnTop, ...sL1, cSnEdge, ...sL2, cSnEdge, 0.65);
      pushTri(...sCrest1, cSnTop, ...sL2, cSnEdge, ...sCrest2, cSnTop, 0.65);
      pushTri(...sCrest1, cSnTop, ...sCrest2, cSnTop, ...sR2, cSnEdge, 0.65);
      pushTri(...sCrest1, cSnTop, ...sR2, cSnEdge, ...sR1, cSnEdge, 0.65);
      pushTri(...sCrest2, cSnTop, ...sL2, cSnEdge, ...sTip, cSnEdge, 0.65);
      pushTri(...sCrest2, cSnTop, ...sTip, cSnEdge, ...sR2, cSnEdge, 0.65);
    }
  }

  // 2. Build irregular radiating tiers of drooping boughs from base skirt to alpine leader spire!
  for (let t = 0; t < tiers; t++) {
    const u = t / Math.max(1, tiers - 1); // 0 = bottom tier .. 1 = near top
    const yTier = 0.44 + (H - 0.80) * Math.pow(u, 0.93);
    // Natural tapered alpine spruce crown envelope (full skirt near base, slender spire top)
    const envR = (1.06 * Math.pow(1.0 - u * 0.82, 0.85) + 0.14) * crownWidth;
    const boughsInTier = Math.max(3, Math.round(THREE.MathUtils.lerp(5.4, 3.2, u)));
    const phase = t * 2.39996 + rng() * 0.5; // Golden-angle stagger so boughs never align vertically!

    for (let j = 0; j < boughsInTier; j++) {
      // Occasional missing/shed bough for authentic natural asymmetry
      if (t > 0 && t < tiers - 1 && rng() < 0.08) continue;

      const ang = phase + (j / boughsInTier) * Math.PI * 2 + (rng() - 0.5) * 0.38;
      const len = envR * (0.78 + rng() * 0.36);
      const wid = len * (0.40 + rng() * 0.13);
      const yBough = yTier + (rng() - 0.5) * 0.14;
      const droop = THREE.MathUtils.lerp(droopStrength, droopStrength * 0.42, u) * (0.82 + rng() * 0.36);

      // Upper tiers catch more snow than sheltered lowest boughs (Cold Smoke realistic snow loading!)
      const tierSnowBias = THREE.MathUtils.lerp(-0.22, 0.25, u);
      const boughSnow = THREE.MathUtils.clamp(snowLoad + tierSnowBias + (rng() - 0.5) * 0.16, 0, 1);

      addBough(yBough, ang, len, wid, droop, boughSnow, u);
    }
  }

  // 3. Crown leader tuft & snow-capped spire tip!
  const [lx, lz] = axisAt(H * 0.95);
  const spireBaseY = H * 0.85;
  const spireTipY = H * 1.06;
  const spireR = 0.18 * crownWidth * (0.85 + snowLoad * 0.35);
  const cSpireBase = snowLoad > 0.72 ? cSnowShade : cNeedleLight;
  const cSpireTop = snowLoad > 0.35 ? cSnow : cNeedleLight.clone().lerp(cSnow, 0.45);
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * Math.PI * 2 + 0.3;
    const a1 = ((i + 1) / 4) * Math.PI * 2 + 0.3;
    pushTri(
      lx + Math.cos(a0) * spireR, spireBaseY, lz + Math.sin(a0) * spireR, cSpireBase,
      lx + Math.cos(a1) * spireR, spireBaseY, lz + Math.sin(a1) * spireR, cSpireBase,
      lx, spireTipY, lz, cSpireTop
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

export function createForest() {
  const rng = mulberry32(20261224);

  // 3 elevation-graded branching conifer zones with seamless organic overlap:
  // 0 = Lower Valley lush green BC cedars/firs (512 m - 1,080 m)
  // 1 = Mid-mountain drooping snow-pillowed spruce (940 m - 1,560 m)
  // 2 = Upper alpine heavily snow-laden "snow ghosts" (1,420 m - treeline ~1,920 m)
  const buckets = [
    { transforms: [], tints: [] },
    { transforms: [], tints: [] },
    { transforms: [], tints: [] },
  ];
  const treePositions = [];

  const halfW = BLOCK_W * 0.5 - 5;
  const halfD = BLOCK_D * 0.5 - 5;
  const step = 3.25;

  for (let wz = -halfD; wz <= halfD; wz += step) {
    for (let wx = -halfW; wx <= halfW; wx += step) {
      const jx = wx + (rng() - 0.5) * step * 0.9;
      const jz = wz + (rng() - 0.5) * step * 0.9;

      if (!isInsideBlock(jx, jz, 4)) continue;

      const elevM = getRealElevMeters(jx, jz);
      const treeline = 1880 + Math.sin(jx * 0.04) * 55 + Math.cos(jz * 0.045) * 45;
      if (elevM > treeline || elevM < 460) continue;

      const slope = getSlopeDegrees(jx, jz);
      if (slope > 38) continue;

      if (getPisteFactor(jx, jz) > 0.12) continue;
      if (getChuteInfo(jx, jz).insideChute > 0.05) continue;
      if (getRoadFactor(jx, jz) > 0.1) continue;
      if (isNearBuilding(jx, jz, 2.8)) continue;

      const treelineFade = THREE.MathUtils.clamp((treeline - elevM) / 180, 0, 1);
      const cliffFade = slope > 31 ? 0.45 : 1.0;
      const density = 0.85 * treelineFade * cliffFade;
      if (rng() > density) continue;

      const y = getElevation(jx, jz);
      const altNorm = THREE.MathUtils.clamp((elevM - 520) / 1360, 0, 1);
      const altScale = THREE.MathUtils.lerp(1.26, 0.68, altNorm);
      const scaleH = (0.78 + rng() * 0.66) * altScale;
      const scaleR = (0.82 + rng() * 0.44) * altScale;
      const rotY = rng() * Math.PI * 2;
      // Subtle organic tree tilt so no two stand rigidly vertical
      const tiltX = (rng() - 0.5) * 0.08;
      const tiltZ = (rng() - 0.5) * 0.08;

      const jitterElev = elevM + (rng() - 0.5) * 210 + Math.sin(jx * 0.05 + jz * 0.04) * 55;
      let zone = 1;
      if (jitterElev < 1040) zone = 0;
      else if (jitterElev > 1470) zone = 2;

      const zoneScaleR = zone === 0 ? scaleR * 1.06 : zone === 2 ? scaleR * 0.90 : scaleR;
      buckets[zone].transforms.push({ x: jx, y: y - 0.2, z: jz, scaleR: zoneScaleR, scaleH, rotY, tiltX, tiltZ });
      treePositions.push({ x: jx, z: jz, r: 0.68 * zoneScaleR });

      const tone = 0.9 + rng() * 0.14;
      if (zone === 0) {
        buckets[zone].tints.push(new THREE.Color(tone * 0.92, tone * 1.05, tone * 0.92));
      } else if (zone === 2) {
        buckets[zone].tints.push(new THREE.Color(tone * 0.98, tone * 1.0, tone * 1.03));
      } else {
        buckets[zone].tints.push(new THREE.Color(tone * 0.95, tone * 1.01, tone * 0.98));
      }
    }
  }

  // 1. Valley / Bottom Forest: Lush green drooping BC cedar & Douglas fir (minimal crown snow flecks)
  const valleyGreenGeo = buildBranchingSpruceGeometry({
    seed: 101,
    trunkHex: 0x3f2d20,
    needleDarkHex: 0x11361e,
    needleLightHex: 0x2f7842,
    snowHex: 0xf1f6fc,
    snowShadeHex: 0xc8d8ea,
    snowLoad: 0.14,
    tiers: 5,
    crownWidth: 1.08,
    droopStrength: 0.48,
  });

  // 2. Mid-Mountain Spruce: Rich boreal drooping boughs carrying sculpted white snow pillows!
  const midSpruceGeo = buildBranchingSpruceGeometry({
    seed: 202,
    trunkHex: 0x33261d,
    needleDarkHex: 0x0e241b,
    needleLightHex: 0x21543a,
    snowHex: 0xf5f9fe,
    snowShadeHex: 0xcad8eb,
    snowLoad: 0.64,
    tiers: 5,
    crownWidth: 1.0,
    droopStrength: 0.60,
  });

  // 3. Upper Mountain / Top "Snow Ghosts": Heavy drooping white snow pillows over dark needle fringes!
  const alpineSnowGhostGeo = buildBranchingSpruceGeometry({
    seed: 303,
    trunkHex: 0x2d2829,
    needleDarkHex: 0x122522,
    needleLightHex: 0x233f38,
    snowHex: 0xf9fcff,
    snowShadeHex: 0xd5e3f3,
    snowLoad: 0.98,
    tiers: 5,
    crownWidth: 0.92,
    droopStrength: 0.72,
  });

  const geos = [valleyGreenGeo, midSpruceGeo, alpineSnowGhostGeo];
  const names = ['ValleyGreenBranchingCedars', 'MidMountainSnowPillowSpruce', 'AlpineSnowGhostSpruce'];

  const treeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const forestGroup = new THREE.Group();
  forestGroup.name = 'RevelstokeBranchingSpruceForest';

  const dummy = new THREE.Object3D();
  let totalCount = 0;

  for (let z = 0; z < 3; z++) {
    const { transforms, tints } = buckets[z];
    totalCount += transforms.length;
    if (transforms.length === 0) continue;

    const inst = new THREE.InstancedMesh(geos[z], treeMat, transforms.length);
    inst.name = names[z];
    inst.castShadow = true;
    inst.receiveShadow = true;

    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ);
      dummy.scale.set(t.scaleR, t.scaleH, t.scaleR);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, tints[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    forestGroup.add(inst);
  }

  return { mesh: forestGroup, count: totalCount, treePositions };
}
