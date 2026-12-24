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

// Build an architectural 5-tier conifer geometry tailored to one elevation snow zone:
// - Valley Green (bottom): lush BC cedar/Douglas fir green with only delicate crown frosting
// - Mid-Mountain Spruce: deep boreal spruce green with balanced winter snow caps
// - Alpine Snow Ghost (top): heavily snow-encrusted subalpine firs blanketed in bright white snow
function buildElevationConiferGeometry({ trunkHex, tierColors, snowHexes, snowStarts, snowStrengths, radiiScale = 1.0 }) {
  const parts = [];

  function addLayer(rawGeo, yOff, rotY, baseHex, snowHex, snowCapStart = 0.62, snowStrength = 0.9) {
    const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    geo.rotateY(rotY);
    geo.translate(0, yOff, 0);
    geo.computeVertexNormals();

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(baseHex);
    const cSnow = snowHex ? new THREE.Color(snowHex) : null;
    const tmp = new THREE.Color();

    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    for (let i = 0; i < pos.count; i++) {
      tmp.copy(cBase);
      if (cSnow && snowStrength > 0.01) {
        const yNorm = (pos.getY(i) - minY) / Math.max(0.001, maxY - minY);
        const mixAmt = THREE.MathUtils.smoothstep(yNorm, snowCapStart, Math.min(0.98, snowCapStart + 0.34));
        tmp.lerp(cSnow, mixAmt * snowStrength);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
  }

  addLayer(new THREE.CylinderGeometry(0.07, 0.13, 0.65, 5), 0.3, 0, trunkHex, null, 1.0, 0.0);

  const tierSpecs = [
    { r: 0.84 * radiiScale, h: 1.00, seg: 7, y: 0.85, rot: 0.0 },
    { r: 0.70 * radiiScale, h: 0.94, seg: 7, y: 1.32, rot: 0.45 },
    { r: 0.56 * radiiScale, h: 0.88, seg: 7, y: 1.76, rot: 0.92 },
    { r: 0.41 * radiiScale, h: 0.78, seg: 6, y: 2.18, rot: 1.38 },
    { r: 0.26 * radiiScale, h: 0.64, seg: 6, y: 2.55, rot: 1.85 },
  ];

  for (let i = 0; i < tierSpecs.length; i++) {
    const s = tierSpecs[i];
    addLayer(
      new THREE.ConeGeometry(s.r, s.h, s.seg),
      s.y,
      s.rot,
      tierColors[i],
      snowHexes[i],
      snowStarts[i],
      snowStrengths[i]
    );
  }

  let totalVerts = 0;
  for (const p of parts) totalVerts += p.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const p of parts) {
    const count = p.attributes.position.count;
    positions.set(p.attributes.position.array, offset * 3);
    normals.set(p.attributes.normal.array, offset * 3);
    colors.set(p.attributes.color.array, offset * 3);
    offset += count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

export function createForest() {
  const rng = mulberry32(20261224);

  // 3 elevation-graded conifer zones with organic overlap:
  // 0 = Lower Valley lush green cedars/firs (512 m - 1,100 m)
  // 1 = Mid-mountain snow-frosted BC spruce (950 m - 1,560 m)
  // 2 = Upper alpine heavily snow-covered "snow ghosts" (1,400 m - treeline ~1,940 m)
  const buckets = [
    { transforms: [], tints: [] },
    { transforms: [], tints: [] },
    { transforms: [], tints: [] },
  ];
  const treePositions = [];

  const halfW = BLOCK_W * 0.5 - 5;
  const halfD = BLOCK_D * 0.5 - 5;
  const step = 3.2;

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
      const density = 0.86 * treelineFade * cliffFade;
      if (rng() > density) continue;

      const y = getElevation(jx, jz);
      const altNorm = THREE.MathUtils.clamp((elevM - 520) / 1360, 0, 1);
      const altScale = THREE.MathUtils.lerp(1.25, 0.64, altNorm);
      const scaleH = (0.8 + rng() * 0.65) * altScale;
      const scaleR = (0.84 + rng() * 0.42) * altScale;
      const rotY = rng() * Math.PI * 2;

      // Smooth organic elevation banding with natural noise jitter (no artificial hard line!)
      const jitterElev = elevM + (rng() - 0.5) * 210 + Math.sin(jx * 0.05 + jz * 0.04) * 55;
      let zone = 1;
      if (jitterElev < 1040) zone = 0; // Lush green valley bottom
      else if (jitterElev > 1470) zone = 2; // Heavily snow-laden alpine snow ghosts

      const zoneScaleR = zone === 0 ? scaleR * 1.08 : zone === 2 ? scaleR * 0.92 : scaleR;
      buckets[zone].transforms.push({ x: jx, y: y - 0.2, z: jz, scaleR: zoneScaleR, scaleH, rotY });
      treePositions.push({ x: jx, z: jz, r: 0.68 * zoneScaleR });

      const tone = 0.9 + rng() * 0.14;
      if (zone === 0) {
        // Richer natural evergreen hue variation down in the valley
        buckets[zone].tints.push(new THREE.Color(tone * 0.90, tone * 1.05, tone * 0.92));
      } else if (zone === 2) {
        // Crisp bright alpine snow-ghost tint near summit treeline
        buckets[zone].tints.push(new THREE.Color(tone * 0.98, tone * 1.0, tone * 1.03));
      } else {
        buckets[zone].tints.push(new THREE.Color(tone * 0.95, tone * 1.01, tone * 0.97));
      }
    }
  }

  // 1. Valley / Bottom Forest: Lush green BC cedar & Douglas fir (minimal light dusting only at crown tips)
  const valleyGreenGeo = buildElevationConiferGeometry({
    trunkHex: 0x3b2a1e,
    tierColors: [0x1c4b2a, 0x215731, 0x276438, 0x2e7140, 0x367d48],
    snowHexes: [null, null, 0xe4edf5, 0xecf3f9, 0xf2f7fc],
    snowStarts: [1.0, 1.0, 0.86, 0.80, 0.72],
    snowStrengths: [0.0, 0.0, 0.28, 0.42, 0.58],
    radiiScale: 1.05,
  });

  // 2. Mid-Mountain Spruce: Deep alpine spruce green with crisp winter snow caps
  const midSpruceGeo = buildElevationConiferGeometry({
    trunkHex: 0x2e231d,
    tierColors: [0x163827, 0x1a422e, 0x1f4c35, 0x25563c, 0x2b6144],
    snowHexes: [0xeaf1f8, 0xedf3fa, 0xf1f6fc, 0xf5f9fe, 0xf8fbff],
    snowStarts: [0.64, 0.58, 0.52, 0.46, 0.38],
    snowStrengths: [0.85, 0.88, 0.92, 0.95, 0.97],
    radiiScale: 1.0,
  });

  // 3. Upper Mountain / Top "Snow Ghosts": Heavily blanketed in thick white snow & hoarfrost!
  const alpineSnowGhostGeo = buildElevationConiferGeometry({
    trunkHex: 0x2a2729,
    tierColors: [0x1d342d, 0x233d35, 0x29463d, 0x305046, 0x38594f],
    snowHexes: [0xedf3fa, 0xf1f6fc, 0xf5f9fe, 0xf8fbff, 0xfcfeff],
    snowStarts: [0.24, 0.18, 0.14, 0.10, 0.06],
    snowStrengths: [0.94, 0.96, 0.98, 0.99, 1.0],
    radiiScale: 0.96,
  });

  const geos = [valleyGreenGeo, midSpruceGeo, alpineSnowGhostGeo];
  const names = ['ValleyGreenEvergreens', 'MidMountainSpruce', 'AlpineSnowGhostTrees'];

  const treeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
    flatShading: true,
  });

  const forestGroup = new THREE.Group();
  forestGroup.name = 'RevelstokeElevationGradedForest';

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
      dummy.rotation.set(0, t.rotY, 0);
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
