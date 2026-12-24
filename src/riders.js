import * as THREE from 'three';
import {
  BLOCK_D,
  BLOCK_W,
  getElevation,
  getSnowCondition,
  getTerrainNormal,
  getWorldData,
  isInsideBlock,
} from './worldData.js';

const RIDER_PALETTES = [
  { jacket: 0x2d68b8, pants: 0x1c2530, board: 0xc93b3b },
  { jacket: 0xc93b3b, pants: 0x1e2530, board: 0x222933 },
  { jacket: 0x6e9f36, pants: 0x242e38, board: 0x2d68b8 },
  { jacket: 0xd9a436, pants: 0x1d2530, board: 0xc93b3b },
  { jacket: 0x1e2632, pants: 0x3b4858, board: 0xe2e8f0 },
  { jacket: 0x2b8a8e, pants: 0x1c242e, board: 0xd9a436 },
];

// ============================================================================
// Articulated Miniature Skier / Snowboarder Rig
// Supports Cold Smoke body language: independent ski edge roll, sideways skid (beta),
// knee-flex crouch/charge/landing squat, deep downhill tuck, and upper-body counter-rotation!
// ============================================================================
export function createMiniatureRider(palette, isSnowboarder = false, scale = 1.0) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skisGroup = new THREE.Group();
  const legsGroup = new THREE.Group();
  const upperBody = new THREE.Group();
  body.add(skisGroup);
  body.add(legsGroup);
  body.add(upperBody);

  const jacketMat = new THREE.MeshStandardMaterial({ color: palette.jacket, roughness: 0.56 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: palette.pants, roughness: 0.72 });
  const boardMat = new THREE.MeshStandardMaterial({ color: palette.board, roughness: 0.32, metalness: 0.18 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.36 });
  const goggleMat = new THREE.MeshStandardMaterial({ color: 0xff9f43, roughness: 0.15, metalness: 0.65 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 });

  let skiL = null;
  let skiR = null;
  let poleL = null;
  let poleR = null;

  if (isSnowboarder) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 1.28), boardMat);
    board.position.y = 0.04;
    board.castShadow = true;
    skisGroup.add(board);

    const stance = new THREE.Group();
    stance.rotation.y = Math.PI * 0.42;
    legsGroup.add(stance);

    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 5), pantsMat);
    legL.position.set(-0.14, 0.28, 0);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 5), pantsMat);
    legR.position.set(0.14, 0.28, 0);
    stance.add(legL, legR);

    const uStance = new THREE.Group();
    uStance.rotation.y = Math.PI * 0.42;
    upperBody.position.set(0, 0.50, 0);
    upperBody.add(uStance);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.48, 6), jacketMat);
    torso.position.set(0, 0.20, 0);
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), helmetMat);
    head.position.set(0, 0.54, 0);
    head.castShadow = true;

    const armGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.38, 5);
    const armL = new THREE.Mesh(armGeo, jacketMat);
    armL.position.set(-0.28, 0.24, 0);
    armL.rotation.z = 0.9;
    const armR = new THREE.Mesh(armGeo, jacketMat);
    armR.position.set(0.28, 0.24, 0);
    armR.rotation.z = -0.9;

    uStance.add(torso, head, armL, armR);
  } else {
    const skiGeo = new THREE.BoxGeometry(0.12, 0.04, 1.38);
    skiL = new THREE.Mesh(skiGeo, boardMat);
    skiL.position.set(-0.15, 0.03, 0.05);
    skiL.castShadow = true;
    skiR = new THREE.Mesh(skiGeo, boardMat);
    skiR.position.set(0.15, 0.03, 0.05);
    skiR.castShadow = true;
    skisGroup.add(skiL, skiR);

    const legGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.48, 5);
    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.14, 0.27, -0.02);
    legL.rotation.x = 0.18;
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(0.14, 0.27, -0.02);
    legR.rotation.x = 0.18;
    legsGroup.add(legL, legR);

    upperBody.position.set(0, 0.48, 0.02);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.5, 6), jacketMat);
    torso.position.set(0, 0.22, 0.03);
    torso.rotation.x = 0.22;
    torso.castShadow = true;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), helmetMat);
    head.position.set(0, 0.56, 0.07);
    head.castShadow = true;

    const goggle = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.07, 0.08), goggleMat);
    goggle.position.set(0, 0.56, 0.18);

    const armGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.36, 5);
    const armL = new THREE.Mesh(armGeo, jacketMat);
    armL.position.set(-0.24, 0.20, 0.08);
    armL.rotation.set(0.55, 0, 0.45);
    const armR = new THREE.Mesh(armGeo, jacketMat);
    armR.position.set(0.24, 0.20, 0.08);
    armR.rotation.set(0.55, 0, -0.45);

    const poleGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.84, 4);
    poleL = new THREE.Mesh(poleGeo, poleMat);
    poleL.position.set(-0.32, -0.04, -0.06);
    poleL.rotation.x = 0.58;
    poleR = new THREE.Mesh(poleGeo, poleMat);
    poleR.position.set(0.32, -0.04, -0.06);
    poleR.rotation.x = 0.58;

    upperBody.add(torso, head, goggle, armL, armR, poleL, poleR);
  }

  root.scale.setScalar(scale);
  return { root, body, skisGroup, legsGroup, upperBody, skiL, skiR, poleL, poleR };
}

// ============================================================================
// Persistent Dual Carved Ski Tracks Ribbon System (Cold Smoke "雪迹" inspired!)
// Renders crisp dual parallel rail grooves when carving, widening into a scraped
// snow swath with raised sunlit berms when throwing a sideways skid/hockey stop!
// Single pre-allocated BufferGeometry ring buffer (1 draw call, zero GC per frame).
// ============================================================================
function createSkiTrackRibbon(scene, maxSegments = 460, baseWidth = 0.22) {
  const vertsPerSeg = 6; // 2 triangles per quad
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

  // Stamp one carved ski-track quad from previous contact point to current (x, y, z)
  // skidAmt [0..1]: 0 = crisp narrow parallel rail carve, 1 = wide scraped skid/hockey-stop swath!
  function stamp(x, y, z, perpX, perpZ, skidAmt = 0, powderAmt = 0.3) {
    const hover = 0.14;
    const liftY = y + hover;
    if (!prev) {
      prev = { x, y: liftY, z, px: perpX, pz: perpZ, hw: baseWidth * 0.55 };
      return;
    }
    const dist = Math.hypot(x - prev.x, z - prev.z);
    if (dist < 0.20) return;
    if (dist > 4.5) {
      prev = { x, y: liftY, z, px: perpX, pz: perpZ, hw: baseWidth * 0.55 };
      return;
    }

    const hw = baseWidth * (0.55 + skidAmt * 1.55 + powderAmt * 0.32);
    const pHW = prev.hw;

    const axL = prev.x - prev.px * pHW;
    const azL = prev.z - prev.pz * pHW;
    const axR = prev.x + prev.px * pHW;
    const azR = prev.z + prev.pz * pHW;

    const bxL = x - perpX * hw;
    const bzL = z - perpZ * hw;
    const bxR = x + perpX * hw;
    const bzR = z + perpZ * hw;

    const ayL = getElevation(axL, azL) + hover;
    const ayR = getElevation(axR, azR) + hover;
    const byL = getElevation(bxL, bzL) + hover;
    const byR = getElevation(bxR, bzR) + hover;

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

    // Crisp alpine-blue carved groove shadow (clearly legible against sunlit white snow!)
    const r = THREE.MathUtils.lerp(0.54, 0.68, skidAmt);
    const g = THREE.MathUtils.lerp(0.65, 0.76, skidAmt);
    const b = THREE.MathUtils.lerp(0.80, 0.88, skidAmt);
    const a = THREE.MathUtils.clamp(0.62 + skidAmt * 0.18 + powderAmt * 0.14, 0.52, 0.86);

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

  // Gently age & fade the oldest track segments so trails dissolve organically over ~28 seconds
  function age(dt, maxLife = 28) {
    let dirty = false;
    for (let i = 0; i < maxSegments; i++) {
      if (segAges[i] >= maxLife) continue;
      segAges[i] += dt;
      if (segAges[i] > maxLife * 0.65) {
        const fade = Math.max(0, 1 - (segAges[i] - maxLife * 0.65) / (maxLife * 0.35));
        const v0 = i * vertsPerSeg;
        for (let k = 0; k < vertsPerSeg; k++) {
          colors[(v0 + k) * 4 + 3] = Math.min(colors[(v0 + k) * 4 + 3], fade * 0.55);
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
// 1. Soft billowing cold-smoke plumes (quadratic air drag + slow billowing hang)
// 2. Fast-arcing sunlit snow crumbs & sparkling ice crystals off ski edges
// ============================================================================
function createSoftPuffTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.38, 'rgba(242, 248, 255, 0.62)');
  g.addColorStop(0.72, 'rgba(220, 234, 248, 0.20)');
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
  g.addColorStop(0.45, 'rgba(245, 250, 255, 0.85)');
  g.addColorStop(0.78, 'rgba(225, 238, 252, 0.25)');
  g.addColorStop(1.0, 'rgba(220, 235, 250, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createColdSmokeSpray(scene) {
  const maxPuffs = 420;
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
    size: 2.55,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
    vertexColors: true,
    depthWrite: false,
  });
  const puffPoints = new THREE.Points(puffGeo, puffMat);
  puffPoints.name = 'ColdSmokePowderPlumes';
  puffPoints.frustumCulled = false;
  scene.add(puffPoints);

  const maxGrains = 260;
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
    size: 0.52,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const grainPoints = new THREE.Points(grainGeo, grainMat);
  grainPoints.name = 'ColdSmokeSparkleGrains';
  grainPoints.frustumCulled = false;
  scene.add(grainPoints);

  function emitPlume(x, y, z, vx, vy, vz, count = 2, powder = 0.5) {
    for (let k = 0; k < count; k++) {
      const i = pCur;
      pCur = (pCur + 1) % maxPuffs;
      pPos[i * 3] = x + (Math.random() - 0.5) * 0.35;
      pPos[i * 3 + 1] = y + 0.1 + Math.random() * 0.25;
      pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      pVel[i * 3] = vx + (Math.random() - 0.5) * 1.9;
      pVel[i * 3 + 1] = vy + 0.9 + Math.random() * (1.4 + powder * 1.6);
      pVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 1.9;
      const life = (0.55 + Math.random() * 0.65) * (0.75 + powder * 0.75);
      pLife[i] = life;
      pMaxLife[i] = life;
      // Sunlit bright alabaster crest with subtle cool alpine tint
      const shade = 0.88 + Math.random() * 0.12;
      pCol[i * 3] = shade * 0.96;
      pCol[i * 3 + 1] = shade * 0.98;
      pCol[i * 3 + 2] = shade;
    }
  }

  function emitGrains(x, y, z, vx, vy, vz, count = 3) {
    for (let k = 0; k < count; k++) {
      const i = gCur;
      gCur = (gCur + 1) % maxGrains;
      gPos[i * 3] = x + (Math.random() - 0.5) * 0.25;
      gPos[i * 3 + 1] = y + 0.08 + Math.random() * 0.2;
      gPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      gVel[i * 3] = vx + (Math.random() - 0.5) * 3.2;
      gVel[i * 3 + 1] = vy + 1.4 + Math.random() * 2.8;
      gVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 3.2;
      gLife[i] = 0.35 + Math.random() * 0.35;
    }
  }

  function update(dt) {
    // Cold Smoke quadratic air braking for hanging powder smoke puffs!
    for (let i = 0; i < maxPuffs; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) {
        pPos[i * 3 + 1] = -9999;
      } else {
        const drag = Math.exp(-dt * 2.8);
        pVel[i * 3] *= drag;
        pVel[i * 3 + 2] *= drag;
        // Slow hanging settle velocity (cold smoke drifts before settling!)
        pVel[i * 3 + 1] = THREE.MathUtils.lerp(pVel[i * 3 + 1], -0.65, Math.min(1, dt * 3.4));
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;

        const lifeRatio = pLife[i] / Math.max(0.01, pMaxLife[i]);
        const dim = 0.55 + 0.45 * lifeRatio;
        pCol[i * 3] = dim * 0.94;
        pCol[i * 3 + 1] = dim * 0.97;
        pCol[i * 3 + 2] = dim;
      }
    }
    puffGeo.attributes.position.needsUpdate = true;
    puffGeo.attributes.color.needsUpdate = true;

    // Fast ballistic arc for snow crumbs & sunlit ice grains!
    for (let i = 0; i < maxGrains; i++) {
      if (gLife[i] <= 0) continue;
      gLife[i] -= dt;
      if (gLife[i] <= 0) {
        gPos[i * 3 + 1] = -9999;
      } else {
        gVel[i * 3 + 1] -= 13.5 * dt;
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
// 64 Living Autonomous Skiers & Snowboarders — 100% STRICTLY DOWNHILL ONLY!
// Includes subtle carved snow tracks behind hero tracked rider (03 The Riders)!
// ============================================================================
export function createAutonomousRiders(scene) {
  const group = new THREE.Group();
  group.name = 'LivingMiniatureRiders';
  scene.add(group);

  const { osm } = getWorldData();
  const { mainCurves, chuteCurves } = extractStrictlyDownhillCurves(osm.pistes);

  // Crisp carved track ribbon for hero tracked rider (03 The Riders)!
  const heroTrack = createSkiTrackRibbon(scene, 260, 0.30);

  const riders = [];

  function spawnRiderOn(cEntry, idx, tightChute = false) {
    const isSnowboarder = idx % 3 === 0;
    const palette = RIDER_PALETTES[idx % RIDER_PALETTES.length];
    const baseScale = 0.85;
    const rider = createMiniatureRider(palette, isSnowboarder, baseScale);
    group.add(rider.root);

    const straightBomber = idx % 5 === 0;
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
      t: 0.08 + ((idx * 0.173) % 0.80),
      speedUnits: tightChute ? 3.8 + (idx % 3) * 0.55 : straightBomber ? 5.6 : 3.4 + (idx % 4) * 0.65,
      pos: new THREE.Vector3(),
      heading: 0,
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

  function update(dt) {
    const safeDt = Math.max(0, dt);
    heroTrack.age(safeDt, 20);

    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      r.justWrapped = false;
      r.t += (safeDt * r.speedUnits) / Math.max(14, r.len);
      if (r.t >= 0.985) {
        r.t = 0.015;
        r.justWrapped = true;
        if (i === 0) heroTrack.resetTrail();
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

      r.pos.set(cur.x, cur.y, cur.z);
      r.initialized = true;
      r.rider.root.position.copy(r.pos);
      r.rider.root.rotation.set(0, r.heading, 0);
      r.rider.root.scale.setScalar(r.baseScale * Math.max(0.01, edgeFade));
      r.rider.body.rotation.z = THREE.MathUtils.clamp(-cur.ds * 1.8, -0.35, 0.35);

      if (i === 0 && edgeFade > 0.6) {
        const px = Math.cos(r.heading);
        const pz = -Math.sin(r.heading);
        heroTrack.stamp(cur.x, cur.y, cur.z, px, pz, Math.min(1, Math.abs(cur.ds) * 3.5), 0.25);
      }
    }
  }

  update(0.01);
  return { group, riders, update };
}

// ============================================================================
// Playable 1:1 Skier Explorer — Cold Smoke Inspired Physics & Feel!
// - Critically damped carving steering -> body lean -> snow-dependent edge bite
// - True sidecut carving force + sideways skid/hockey-stop braking (beta slip angle)
// - Hold Space to crouch & charge jump -> release for normal-aligned pop & landing squat
// - Hold W / Shift to aerodynamic downhill tuck (never skis uphill!)
// - Dual persistent carved snow ski tracks + volumetric Cold Smoke rooster-tail spray
// ============================================================================
export function createPlayableExplorer(scene, treePositions, cliffColliders, onEvent) {
  const playerMesh = createMiniatureRider(
    { jacket: 0xc93b3b, pants: 0x1b232e, board: 0x2d68b8 },
    false,
    0.95
  );
  playerMesh.root.name = 'PlayableExplorerSkier';
  playerMesh.root.visible = false;
  scene.add(playerMesh.root);

  const trackL = createSkiTrackRibbon(scene, 480, 0.19);
  const trackR = createSkiTrackRibbon(scene, 480, 0.19);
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

  const state = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: -Math.PI * 0.55,
    // Cold Smoke physical carving state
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
    crouch: 0.15,
    grounded: true,
    airTime: 0,
    speedKmh: 0,
    surface: 'Chute Powder',
    powder: 0.7,
    carveG: 0,
    ridingLift: null,
  };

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
    state.y = getElevation(x, z);
    state.heading = heading;
    state.vx = Math.sin(heading) * 2.2;
    state.vz = Math.cos(heading) * 2.2;
    state.vy = 0;
    state.steerSmooth = state.steerVel = 0;
    state.lean = state.leanVel = state.edge = 0;
    state.beta = state.betaVel = 0;
    state.tuck = state.charge = 0;
    state.charging = false;
    state.landSquat = state.landSquatVel = 0;
    state.grounded = true;
    state.airTime = 0;
    trackL.clearAll();
    trackR.clearAll();
    playerMesh.root.position.set(state.x, state.y, state.z);
    playerMesh.root.rotation.set(0, state.heading, 0);
  }

  function startLiftRide(liftEntry) {
    state.ridingLift = {
      lift: liftEntry,
      t: 0.02,
      duration: liftEntry.rideDuration || 14,
    };
    state.vx = state.vy = state.vz = 0;
    state.grounded = false;
    trackL.resetTrail();
    trackR.resetTrail();
    if (onEvent) onEvent({ type: 'liftStart', lift: liftEntry });
  }

  const liftPos = new THREE.Vector3();
  const liftTan = new THREE.Vector3();
  let sprayAccum = 0;
  let wasJumpHeld = false;

  // Critically damped spring helper (Cold Smoke `feel b` input & body feel!)
  function stepSpring(val, vel, target, w, dt) {
    const x = val - target;
    const e = Math.exp(-w * dt);
    const b = (vel + w * x) * dt;
    return [target + (x + b) * e, (vel - w * b) * e];
  }

  function update(dt, active) {
    const safeDt = Math.max(0, dt);
    playerMesh.root.visible = active;
    trackL.mesh.visible = active;
    trackR.mesh.visible = active;

    spray.update(safeDt);
    trackL.age(safeDt, 32);
    trackR.age(safeDt, 32);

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
        spawnAt(r.lift.endX + Math.sin(h) * 3.5, r.lift.endZ + Math.cos(h) * 3.5, h);
        if (onEvent) onEvent({ type: 'liftFinish', lift: r.lift });
        return;
      }
      r.lift.upCurve.getPointAt(r.t, liftPos);
      r.lift.upCurve.getTangentAt(r.t, liftTan);
      state.x = liftPos.x;
      state.y = liftPos.y - 1.0;
      state.z = liftPos.z;
      state.heading = Math.atan2(liftTan.x, liftTan.z);
      state.speedKmh = 22;
      state.surface = 'Chairlift / Gondola';
      playerMesh.root.position.set(state.x, state.y, state.z);
      playerMesh.root.rotation.set(0, state.heading, 0);
      return;
    }

    // 1. Critically damped steering input (A/Left = +1 left carve, D/Right = -1 right carve)
    const rawSteer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    const steerW = Math.abs(rawSteer) >= Math.abs(state.steerSmooth) ? 11.5 : 18.5;
    [state.steerSmooth, state.steerVel] = stepSpring(state.steerSmooth, state.steerVel, rawSteer, steerW, safeDt);

    const normal = getTerrainNormal(state.x, state.z, 1.15);
    const snow = getSnowCondition(state.x, state.z);
    state.surface = snow.surface;
    state.powder = snow.powder;

    // Velocity & tangent axes
    const horizSpeed = Math.hypot(state.vx, state.vz);
    if (horizSpeed > 0.6) {
      const travelHeading = Math.atan2(state.vx, state.vz);
      state.heading = lerpAngle(state.heading, travelHeading, Math.min(1, safeDt * 14));
    }

    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);
    // Right perpendicular vector in XZ (left-handed check: fwd=(0,1) -> right=(-1,0), left=(+1,0))
    const leftX = Math.cos(state.heading);
    const leftZ = -Math.sin(state.heading);

    // Slope along heading: > 0 means pointing downhill, < 0 means pointing uphill
    const slopeAlongHeading = normal.x * fwdX + normal.z * fwdZ;
    // Downhill fall-line direction in XZ
    const fallLen = Math.hypot(normal.x, normal.z);
    const fallHeading = fallLen > 0.02 ? Math.atan2(normal.x, normal.z) : state.heading;
    let hdOff = ((state.heading - fallHeading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (hdOff < -Math.PI) hdOff += Math.PI * 2;

    const wantTuck = (keys.fwd || keys.tuck) && !keys.back && !state.charging;
    state.tuck = THREE.MathUtils.lerp(state.tuck, wantTuck ? 1 : 0, Math.min(1, safeDt * 6.5));

    // 2. Cold Smoke Jump Charge & Release (hold Space -> crouch windup, release -> pop off normal!)
    if (state.grounded) {
      if (keys.jumpHeld) {
        state.charging = true;
        state.charge = Math.min(1, state.charge + safeDt / 0.52);
      } else if (wasJumpHeld && state.charging) {
        // Explosive normal-aligned ski pop scaled by wind-up charge!
        const popPower = THREE.MathUtils.lerp(4.6, 9.0, 1 - Math.pow(1 - state.charge, 2));
        const speedBonus = Math.min(2.2, horizSpeed * 0.11);
        state.vy = popPower + speedBonus;
        state.vx += normal.x * popPower * 0.18;
        state.vz += normal.z * popPower * 0.18;
        state.grounded = false;
        state.airTime = 0;
        state.charging = false;
        state.charge = 0;
        trackL.resetTrail();
        trackR.resetTrail();
        spray.emitPlume(state.x, state.y + 0.15, state.z, -fwdX * 1.4, 2.2, -fwdZ * 1.4, 6, snow.powder);
        spray.emitGrains(state.x, state.y + 0.15, state.z, -fwdX * 2.0, 3.0, -fwdZ * 2.0, 8);
      } else {
        state.charging = false;
        state.charge = Math.max(0, state.charge - safeDt * 8.0);
      }
    } else {
      state.charging = false;
      state.charge = Math.max(0, state.charge - safeDt * 6.0);
    }
    wasJumpHeld = keys.jumpHeld;

    // 3. Cold Smoke Carving Lean -> Edge Bite -> Sidecut Arc & Hockey-Stop Skid Physics!
    if (state.grounded) {
      // Fade turning lean smoothly if trying to carve straight back uphill (Cold Smoke `tb b` natural brake!)
      let uEff = state.steerSmooth;
      if (fallLen > 0.08 && uEff * hdOff > 0) {
        const upFade = 1.0 - THREE.MathUtils.smoothstep(Math.abs(hdOff), 1.35, 1.95);
        uEff *= upFade;
      }

      // Max carving lean increases with speed & slightly reduced when tucked
      const maxLean = THREE.MathUtils.clamp(0.55 + horizSpeed * 0.035, 0.55, 1.02) * (1 - 0.32 * state.tuck);
      const targetLean = Math.sign(uEff) * Math.pow(Math.abs(uEff), 1.15) * maxLean;

      // Body leans FIRST via critically damped spring
      const leanWn = THREE.MathUtils.lerp(9.5, 7.6, THREE.MathUtils.clamp((horizSpeed - 10) / 14, 0, 1));
      [state.lean, state.leanVel] = stepSpring(state.lean, state.leanVel, targetLean, leanWn, safeDt);

      // Ski edges follow body lean with snow-dependent edge-bite lag (`ebite b`: crisp on corduroy, surfy in powder!)
      const engaging = state.lean * state.edge >= 0 && Math.abs(state.lean) > Math.abs(state.edge);
      const biteTau = THREE.MathUtils.lerp(0.075, 0.23, snow.powder) * (engaging ? 1.0 : 0.5);
      state.edge = state.lean + (state.edge - state.lean) * Math.exp(-safeDt / biteTau);

      // Sideways skid angle `beta`: asked for by S/Down while turning (hockey stop / speed scrub!)
      // OR natural wash-out when carving harder than snow grip holds at high speed!
      const grip = THREE.MathUtils.lerp(1.22, 0.86, snow.powder) * (1 - snow.mogul * 0.14);
      const wantCarveLat = Math.tan(state.edge) * 14.5 * grip;
      const maxCarveLat = 17.5 * grip;
      const washOut = Math.max(0, (Math.abs(wantCarveLat) - maxCarveLat) / Math.max(1, maxCarveLat));

      const brakeSkid = keys.back ? (Math.abs(state.steerSmooth) > 0.12 ? Math.sign(state.steerSmooth) * 1.08 : 0.45 * Math.sign(state.edge || 1)) : 0;
      const targetBeta = THREE.MathUtils.clamp(
        brakeSkid + Math.sign(state.edge) * washOut * 0.65,
        -1.18,
        1.18
      ) * THREE.MathUtils.smoothstep(horizSpeed, 1.2, 4.5);

      [state.beta, state.betaVel] = stepSpring(state.beta, state.betaVel, targetBeta, 14.0, safeDt);

      // Pure downhill mountain gravity along slope
      const gravity = 20.5;
      state.vx += normal.x * gravity * safeDt;
      state.vz += normal.z * gravity * safeDt;

      // Aerodynamic tuck / flat poling (NEVER pushes uphill!)
      if (wantTuck && slopeAlongHeading >= 0.0) {
        const gentlePush = slopeAlongHeading > 0.04 ? 4.8 : horizSpeed < 4.2 ? 3.5 : 0.0;
        state.vx += fwdX * gentlePush * safeDt;
        state.vz += fwdZ * gentlePush * safeDt;
      }

      // True sidecut carving lateral acceleration (turns velocity cleanly in an arc!)
      const clampedCarve = THREE.MathUtils.clamp(wantCarveLat, -maxCarveLat, maxCarveLat);
      const speedTurnGate = THREE.MathUtils.smoothstep(horizSpeed, 0.5, 3.8);
      const aLat = clampedCarve * speedTurnGate;
      state.carveG = Math.abs(aLat) / 14.0;

      // Apply carving turn perpendicular to travel + subtle low-speed pivot so turning from near-rest works smoothly
      state.vx += leftX * aLat * safeDt;
      state.vz += leftZ * aLat * safeDt;
      if (horizSpeed < 3.5 && Math.abs(state.steerSmooth) > 0.1) {
        state.heading += state.steerSmooth * 1.85 * safeDt;
      }

      // Decompose into forward & lateral velocity along heading
      let vFwd = state.vx * fwdX + state.vz * fwdZ;
      let vLat = state.vx * leftX + state.vz * leftZ;

      // Snow-condition friction: fast corduroy, deeper powder plow, realistic mogul absorption, heavy skid braking!
      const sinBeta = Math.abs(Math.sin(state.beta));
      const baseDrag = THREE.MathUtils.lerp(0.11, 0.28, snow.powder);
      const mogulDrag = snow.mogul * (0.28 + 0.16 * (1 - Math.min(1, Math.abs(state.edge) * 1.4)));
      const skidBrake = sinBeta * (keys.back ? 2.65 : 1.45) + (keys.back ? 1.15 : 0);
      const aeroDrag = THREE.MathUtils.lerp(0.011, 0.0055, state.tuck) * Math.abs(vFwd);
      const uphillBrake = slopeAlongHeading < -0.02 ? 4.8 : 0.0;

      vFwd *= Math.exp(-(baseDrag + mogulDrag + skidBrake + aeroDrag + uphillBrake) * safeDt);
      if (slopeAlongHeading < -0.04 && vFwd > 0.3) {
        vFwd = Math.max(0, vFwd - 9.5 * safeDt);
      }
      // Lateral edge bite eliminates drift except during intentional skid!
      vLat *= Math.exp(-(THREE.MathUtils.lerp(8.5, 4.8, sinBeta)) * safeDt);
      vFwd = THREE.MathUtils.clamp(vFwd, -0.8, 28.5);

      state.vx = fwdX * vFwd + leftX * vLat;
      state.vz = fwdZ * vFwd + leftZ * vLat;

      // Stamp persistent dual carved ski tracks in the snow behind left & right skis!
      if (horizSpeed > 0.9) {
        const stanceHalf = 0.22;
        const skidFrac = THREE.MathUtils.clamp(sinBeta * 1.15, 0, 1);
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

      // Cold Smoke rooster-tail powder spray emitted off the outside carving/skidding edge!
      const sprayIntensity =
        (Math.abs(state.edge) * 1.35 + sinBeta * 2.4 + snow.powder * 0.45) *
        THREE.MathUtils.smoothstep(horizSpeed, 2.5, 11.0);
      sprayAccum += sprayIntensity * safeDt * 34;
      if (sprayAccum >= 1.0) {
        const emitN = Math.min(4, Math.floor(sprayAccum));
        sprayAccum -= emitN;
        // Throw snow outward toward the outside of the turn + backward
        const outSign = -(Math.sign(state.edge + state.beta) || 1);
        const throwSpeed = 1.6 + horizSpeed * 0.24 + sinBeta * 3.0;
        const svx = leftX * outSign * throwSpeed - fwdX * (horizSpeed * 0.14);
        const svz = leftZ * outSign * throwSpeed - fwdZ * (horizSpeed * 0.14);
        const svy = 0.7 + snow.powder * 1.5 + sinBeta * 1.2;
        spray.emitPlume(
          state.x + leftX * outSign * 0.22,
          state.y + 0.1,
          state.z + leftZ * outSign * 0.22,
          svx,
          svy,
          svz,
          emitN,
          snow.powder
        );
        if (Math.random() < 0.75) {
          spray.emitGrains(
            state.x + leftX * outSign * 0.2,
            state.y + 0.12,
            state.z + leftZ * outSign * 0.2,
            svx * 1.35,
            svy * 1.25,
            svz * 1.35,
            Math.max(1, emitN)
          );
        }
      }
    } else {
      // Airborne flight physics
      state.airTime += safeDt;
      state.vy -= 15.2 * safeDt;
      state.carveG = 0;
      if (Math.abs(state.steerSmooth) > 0.05) {
        state.heading += state.steerSmooth * 2.4 * safeDt;
      }
      [state.lean, state.leanVel] = stepSpring(state.lean, state.leanVel, state.steerSmooth * 0.22, 6.0, safeDt);
      [state.beta, state.betaVel] = stepSpring(state.beta, state.betaVel, 0, 8.0, safeDt);
      state.edge = state.lean;
    }

    // 4. Integrate world position & block boundaries
    state.x += state.vx * safeDt;
    state.z += state.vz * safeDt;
    state.y += state.vy * safeDt;

    const maxX = BLOCK_W * 0.5 - 10;
    const maxZ = BLOCK_D * 0.5 - 10;
    if (state.x < -maxX) { state.x = -maxX; state.vx = Math.abs(state.vx) * 0.4; }
    if (state.x > maxX) { state.x = maxX; state.vx = -Math.abs(state.vx) * 0.4; }
    if (state.z < -maxZ) { state.z = -maxZ; state.vz = Math.abs(state.vz) * 0.4; }
    if (state.z > maxZ) { state.z = maxZ; state.vz = -Math.abs(state.vz) * 0.4; }

    // Tree collision deflection
    const gx = Math.floor(state.x / cell);
    const gz = Math.floor(state.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(`${gx + dx},${gz + dz}`);
        if (!bucket) continue;
        for (const obs of bucket) {
          const tx = state.x - obs.x;
          const tz = state.z - obs.z;
          const minD = obs.r + 0.38;
          const d2 = tx * tx + tz * tz;
          if (d2 < minD * minD && d2 > 1e-4) {
            const d = Math.sqrt(d2);
            state.x = obs.x + (tx / d) * minD;
            state.z = obs.z + (tz / d) * minD;
            state.vx = state.vx * 0.55 + (tx / d) * 2.5;
            state.vz = state.vz * 0.55 + (tz / d) * 2.5;
            spray.emitPlume(state.x, state.y + 0.4, state.z, (tx / d) * 2.5, 1.5, (tz / d) * 2.5, 5, 0.7);
          }
        }
      }
    }

    // 5. Ground contact, touchdown squat absorption & landing cold-smoke burst!
    const groundY = getElevation(state.x, state.z);
    if (state.y <= groundY + 0.06) {
      if (!state.grounded && state.airTime > 0.22) {
        const impact = Math.min(1, Math.abs(state.vy) / 10.5);
        state.landSquatVel += impact * 4.5;
        spray.emitPlume(state.x, groundY + 0.15, state.z, 0, 1.8 + impact * 2.4, 0, 10 + Math.round(impact * 10), snow.powder);
        spray.emitGrains(state.x, groundY + 0.15, state.z, 0, 2.6 + impact * 2.6, 0, 14);
        trackL.resetTrail();
        trackR.resetTrail();
      }
      state.y = groundY;
      state.vy = 0;
      state.grounded = true;
      state.airTime = 0;
    } else if (state.grounded && state.y > groundY + 0.65) {
      state.grounded = false;
      state.airTime = 0;
      trackL.resetTrail();
      trackR.resetTrail();
    } else if (state.grounded) {
      state.y = groundY;
    }

    // Spring-damped landing squat recovery (Cold Smoke `land b` quick compress -> smooth rise!)
    const lAcc = -42 * state.landSquat - 10 * state.landSquatVel;
    state.landSquatVel += lAcc * safeDt;
    state.landSquat = THREE.MathUtils.clamp(state.landSquat + state.landSquatVel * safeDt, -0.05, 0.65);

    // 6. Articulated Cold Smoke Body Language!
    const mogulBob = state.grounded && snow.mogul > 0.2 ? Math.sin(state.x * 1.4 + state.z * 1.4) * 0.08 * snow.mogul : 0;
    const targetCrouch = THREE.MathUtils.clamp(
      0.12 + state.charge * 0.48 + state.tuck * 0.28 + Math.abs(state.edge) * 0.18 + Math.max(0, state.landSquat) * 0.55 + mogulBob,
      0.0,
      0.85
    );
    state.crouch = THREE.MathUtils.lerp(state.crouch, targetCrouch, Math.min(1, safeDt * 16));

    playerMesh.root.position.set(state.x, state.y, state.z);
    playerMesh.root.rotation.set(0, state.heading, 0);

    // Body leans INTO turn (right-hand rule: +Z fwd, +X left -> negative rotZ leans head left!),
    // skis roll onto carving edge & pivot tips into skid while upper body angulates upright!
    playerMesh.body.rotation.z = THREE.MathUtils.clamp(-state.lean * 0.62, -0.68, 0.68);
    playerMesh.skisGroup.rotation.y = THREE.MathUtils.clamp(state.beta * 0.65, -0.82, 0.82);
    playerMesh.skisGroup.rotation.z = THREE.MathUtils.clamp(-state.edge * 0.45, -0.5, 0.5);

    // Dynamic knee bend & torso tuck/counter-rotation!
    const legCompress = 1.0 - state.crouch * 0.42;
    playerMesh.legsGroup.scale.y = legCompress;
    playerMesh.upperBody.position.y = 0.48 * legCompress;
    playerMesh.upperBody.rotation.x = 0.18 + state.tuck * 0.58 + state.charge * 0.34;
    // Slight upper-body counter-rotation & angulation keeping chest quiet toward the fall line!
    playerMesh.upperBody.rotation.y = THREE.MathUtils.clamp(-state.beta * 0.42 - state.lean * 0.18, -0.45, 0.45);
    playerMesh.upperBody.rotation.z = THREE.MathUtils.clamp(state.lean * 0.20, -0.22, 0.22);

    state.speedKmh = Math.round(Math.hypot(state.vx, state.vz) * 3.6);
  }

  return { state, spawnAt, startLiftRide, update };
}
