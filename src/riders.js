import * as THREE from 'three';
import {
  BLOCK_D,
  BLOCK_W,
  getElevation,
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

export function createMiniatureRider(palette, isSnowboarder = false, scale = 1.0) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: palette.jacket, roughness: 0.58 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: palette.pants, roughness: 0.72 });
  const boardMat = new THREE.MeshStandardMaterial({ color: palette.board, roughness: 0.35, metalness: 0.15 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.38 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 });

  if (isSnowboarder) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 1.28), boardMat);
    board.position.y = 0.04;
    board.castShadow = true;
    body.add(board);

    const stance = new THREE.Group();
    stance.rotation.y = Math.PI * 0.42;
    body.add(stance);

    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 5), pantsMat);
    legL.position.set(-0.14, 0.28, 0);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 5), pantsMat);
    legR.position.set(0.14, 0.28, 0);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.48, 6), jacketMat);
    torso.position.set(0, 0.68, 0);
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), helmetMat);
    head.position.set(0, 1.04, 0);
    head.castShadow = true;

    const armGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.38, 5);
    const armL = new THREE.Mesh(armGeo, jacketMat);
    armL.position.set(-0.28, 0.72, 0);
    armL.rotation.z = 0.9;
    const armR = new THREE.Mesh(armGeo, jacketMat);
    armR.position.set(0.28, 0.72, 0);
    armR.rotation.z = -0.9;

    stance.add(legL, legR, torso, head, armL, armR);
  } else {
    const skiGeo = new THREE.BoxGeometry(0.12, 0.04, 1.35);
    const skiL = new THREE.Mesh(skiGeo, boardMat);
    skiL.position.set(-0.14, 0.03, 0.04);
    skiL.castShadow = true;
    const skiR = new THREE.Mesh(skiGeo, boardMat);
    skiR.position.set(0.14, 0.03, 0.04);
    skiR.castShadow = true;

    const legGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.48, 5);
    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.13, 0.28, -0.02);
    legL.rotation.x = 0.18;
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(0.13, 0.28, -0.02);
    legR.rotation.x = 0.18;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.5, 6), jacketMat);
    torso.position.set(0, 0.68, 0.04);
    torso.rotation.x = 0.22;
    torso.castShadow = true;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), helmetMat);
    head.position.set(0, 1.04, 0.08);
    head.castShadow = true;

    const poleGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.82, 4);
    const poleL = new THREE.Mesh(poleGeo, poleMat);
    poleL.position.set(-0.32, 0.42, -0.04);
    poleL.rotation.x = 0.55;
    const poleR = new THREE.Mesh(poleGeo, poleMat);
    poleR.position.set(0.32, 0.42, -0.04);
    poleR.rotation.x = 0.55;

    body.add(skiL, skiR, legL, legR, torso, head, poleL, poleR);
  }

  root.scale.setScalar(scale);
  return { root, body };
}

// ============================================================================
// Extract STRICTLY MONOTONIC DOWNHILL Sub-Paths from OSM Pistes
// - Rejects closed OSM area polygons (which loop 50% uphill!)
// - Splits trails at any saddle/knoll and keeps ONLY segments where every single
//   step descends cleanly downhill (elev(next) < elev(curr))!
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

    // Keep points inside our relief block
    const rawPts = [];
    for (const [x, z] of wc) {
      if (isInsideBlock(x, z, 10)) rawPts.push(new THREE.Vector2(x, z));
    }
    if (rawPts.length < 3) continue;

    // Orient overall trail downhill (highest endpoint -> lowest endpoint)
    const eStart = getElevation(rawPts[0].x, rawPts[0].y);
    const eEnd = getElevation(rawPts[rawPts.length - 1].x, rawPts[rawPts.length - 1].y);
    if (eEnd > eStart) rawPts.reverse();

    // Densely resample along the spline and split into strictly monotonic downhill runs!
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
      // Must drop at least 35 real meters (3.5 units) continuously downhill!
      if (drop < 3.5) return;

      // Double-check every step along the final smoothed SplineCurve is strictly downhill (zero uphill!)
      const finalCurve = new THREE.SplineCurve(ptsList);
      const len = finalCurve.getLength();
      if (len < 14) return;

      const checkN = Math.max(32, Math.round(len / 0.6));
      let prevH = getElevation(finalCurve.getPoint(0).x, finalCurve.getPoint(0).y);
      for (let k = 1; k <= checkN; k++) {
        const pt = finalCurve.getPoint(k / checkN);
        const h = getElevation(pt.x, pt.y);
        if (h > prevH - 0.002) return; // Strictly monotonic downhill — ZERO uphill tolerance!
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
      // Strictly downhill: every sampled step must descend cleanly!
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

// Pre-bake a smooth, natural S-turn carving path for one rider where EVERY step
// (including midpoint sub-samples!) is strictly downhill with ZERO uphill climb.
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

    // Taper carve smoothly at top & bottom ends of run
    const endTaper = Math.min(1, Math.min(u, 1 - u) * 14);
    const safeAmp =
      crossSlope > 0.03
        ? Math.min(slalomAmp, (downDrop * 0.85) / (crossSlope + 0.25))
        : slalomAmp;

    const dist = u * len;
    let targetS = Math.sin(dist * slalomCyclesPerUnit + phaseOffset) * safeAmp * endTaper;
    // Limit per-step lateral swing so carving stays fluid and never snaps around hairpins
    targetS = prevS + THREE.MathUtils.clamp(targetS - prevS, -0.22, 0.22);

    // Verify strictly downhill along the ENTIRE sub-segment from (prevX, prevZ) to candidate!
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

      // Must descend monotonically through midpoint -> endpoint AND stay flush with centerline height
      // (so the rider never drops below centerline onto a side-cliff and gets trapped uphill!)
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

    // Fallback: if even centerline is slightly above prevY (impossible unless prior point dipped),
    // keep sliding strictly along centerline once terrain catches up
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
// ============================================================================
export function createAutonomousRiders(scene) {
  const group = new THREE.Group();
  group.name = 'LivingMiniatureRiders';
  scene.add(group);

  const { osm } = getWorldData();
  const { mainCurves, chuteCurves } = extractStrictlyDownhillCurves(osm.pistes);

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
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      // Strictly advance downhill from t=0 (top) -> t=1 (bottom), then wrap cleanly back to top!
      r.justWrapped = false;
      r.t += (safeDt * r.speedUnits) / Math.max(14, r.len);
      if (r.t >= 0.985) {
        r.t = 0.015;
        r.justWrapped = true;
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

      // Gentle scale ease-in at run top and ease-out at run bottom so loop transitions stay invisible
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
    }
  }

  update(0.01);
  return { group, riders, update };
}

// ============================================================================
// Playable 1:1 Skier Explorer (Realistic Downhill Gravity — No Steep Uphill Skiing!)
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

  const maxP = 180;
  const pPos = new Float32Array(maxP * 3);
  const pVel = new Float32Array(maxP * 3);
  const pLife = new Float32Array(maxP);
  pPos.fill(-999);
  let pCursor = 0;

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.78,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const sprayPoints = new THREE.Points(pGeo, pMat);
  sprayPoints.frustumCulled = false;
  scene.add(sprayPoints);

  function emitSpray(x, y, z, vx, vy, vz, count = 2) {
    for (let k = 0; k < count; k++) {
      const i = pCursor;
      pCursor = (pCursor + 1) % maxP;
      pPos[i * 3] = x + (Math.random() - 0.5) * 0.25;
      pPos[i * 3 + 1] = y + Math.random() * 0.18;
      pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      pVel[i * 3] = vx + (Math.random() - 0.5) * 2.0;
      pVel[i * 3 + 1] = vy + 0.8 + Math.random() * 1.8;
      pVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 2.0;
      pLife[i] = 0.45 + Math.random() * 0.3;
    }
  }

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
    lean: 0,
    grounded: true,
    airTime: 0,
    speedKmh: 0,
    ridingLift: null,
  };

  const keys = { fwd: false, back: false, left: false, right: false, jump: false };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.fwd = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.back = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
    if (e.code === 'Space' && !e.repeat) keys.jump = true;
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.fwd = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.back = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
  });

  function spawnAt(x, z, heading = -1.6) {
    state.ridingLift = null;
    state.x = x;
    state.z = z;
    state.y = getElevation(x, z);
    state.heading = heading;
    state.vx = Math.sin(heading) * 1.5;
    state.vz = Math.cos(heading) * 1.5;
    state.vy = 0;
    state.grounded = true;
    state.airTime = 0;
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
    if (onEvent) onEvent({ type: 'liftStart', lift: liftEntry });
  }

  const liftPos = new THREE.Vector3();
  const liftTan = new THREE.Vector3();

  function update(dt, active) {
    const safeDt = Math.max(0, dt);
    playerMesh.root.visible = active;

    for (let i = 0; i < maxP; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= safeDt;
      if (pLife[i] <= 0) {
        pPos[i * 3 + 1] = -999;
      } else {
        pVel[i * 3 + 1] -= 8 * safeDt;
        pPos[i * 3] += pVel[i * 3] * safeDt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * safeDt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * safeDt;
      }
    }
    pGeo.attributes.position.needsUpdate = true;

    if (!active) {
      keys.jump = false;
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
      playerMesh.root.position.set(state.x, state.y, state.z);
      playerMesh.root.rotation.set(0, state.heading, 0);
      keys.jump = false;
      return;
    }

    const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    const normal = getTerrainNormal(state.x, state.z, 1.2);
    const horizSpeed = Math.hypot(state.vx, state.vz);

    if (state.grounded) {
      state.heading += steer * (keys.back ? 2.75 : 2.2) * safeDt;
      const fwdX = Math.sin(state.heading);
      const fwdZ = Math.cos(state.heading);
      const rightX = Math.cos(state.heading);
      const rightZ = -Math.sin(state.heading);

      // Pure natural downhill gravity pull along terrain slope normal
      const gravity = 18.0;
      state.vx += normal.x * gravity * safeDt;
      state.vz += normal.z * gravity * safeDt;

      // Forward tuck ONLY boosts when pointing downhill or on flat ground (NEVER skis uphill!)
      const slopeAlongHeading = normal.x * fwdX + normal.z * fwdZ; // >0 = downhill, <0 = uphill
      if (keys.fwd && slopeAlongHeading >= 0.0) {
        const push = slopeAlongHeading > 0.05 ? 6.5 : 3.2;
        state.vx += fwdX * push * safeDt;
        state.vz += fwdZ * push * safeDt;
      }

      let vFwd = state.vx * fwdX + state.vz * fwdZ;
      let vLat = state.vx * rightX + state.vz * rightZ;
      vLat *= Math.exp(-(keys.back ? 7.8 : 5.8) * safeDt);
      // Strong uphill deceleration whenever pointing up a slope — prevents skiing uphill
      const uphillBrake = slopeAlongHeading < -0.02 ? 4.8 : 0.25;
      vFwd *= Math.exp(-(keys.back ? 3.4 : uphillBrake + Math.abs(steer) * 0.14) * safeDt);
      if (slopeAlongHeading < -0.04 && vFwd > 0.35) {
        vFwd = Math.max(0, vFwd - 9.0 * safeDt);
      }
      vFwd = THREE.MathUtils.clamp(vFwd, -1.5, 22);

      state.vx = fwdX * vFwd + rightX * vLat;
      state.vz = fwdZ * vFwd + rightZ * vLat;

      if ((Math.abs(steer) > 0 || keys.back) && horizSpeed > 3.5) {
        emitSpray(state.x, state.y + 0.15, state.z, -rightX * steer * 2.5, 0.9, -rightZ * steer * 2.5, 2);
      }

      if (keys.jump && state.grounded) {
        state.vy = 6.2 + Math.min(2.2, horizSpeed * 0.12);
        state.grounded = false;
        state.airTime = 0;
        emitSpray(state.x, state.y + 0.15, state.z, 0, 1.8, 0, 6);
      }
    } else {
      state.airTime += safeDt;
      state.vy -= 14.5 * safeDt;
      if (steer !== 0) state.heading += steer * 4.5 * safeDt;
    }
    keys.jump = false;

    state.x += state.vx * safeDt;
    state.z += state.vz * safeDt;
    state.y += state.vy * safeDt;

    const maxX = BLOCK_W * 0.5 - 10;
    const maxZ = BLOCK_D * 0.5 - 10;
    if (state.x < -maxX) { state.x = -maxX; state.vx = Math.abs(state.vx) * 0.4; }
    if (state.x > maxX) { state.x = maxX; state.vx = -Math.abs(state.vx) * 0.4; }
    if (state.z < -maxZ) { state.z = -maxZ; state.vz = Math.abs(state.vz) * 0.4; }
    if (state.z > maxZ) { state.z = maxZ; state.vz = -Math.abs(state.vz) * 0.4; }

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
          }
        }
      }
    }

    const groundY = getElevation(state.x, state.z);
    if (state.y <= groundY + 0.05) {
      if (!state.grounded && state.airTime > 0.5) {
        emitSpray(state.x, groundY + 0.15, state.z, 0, 2.0, 0, 10);
      }
      state.y = groundY;
      state.vy = 0;
      state.grounded = true;
      state.airTime = 0;
    } else if (state.grounded && state.y > groundY + 0.65) {
      state.grounded = false;
      state.airTime = 0;
    } else if (state.grounded) {
      state.y = groundY;
    }

    const targetLean = -steer * 0.42 * THREE.MathUtils.clamp(horizSpeed / 9, 0.2, 1.0);
    state.lean = THREE.MathUtils.lerp(state.lean, targetLean, Math.min(1, safeDt * 10));
    playerMesh.root.position.set(state.x, state.y, state.z);
    playerMesh.root.rotation.set(0, state.heading, 0);
    playerMesh.body.rotation.z = state.lean;

    state.speedKmh = Math.round(horizSpeed * 3.6);
  }

  return { state, spawnAt, startLiftRide, update };
}
