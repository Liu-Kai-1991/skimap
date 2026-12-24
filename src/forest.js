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

function buildMiniatureSpruceGeometry() {
  const parts = [];

  function addLayer(rawGeo, yOff, rotY, baseHex, snowHex, snowCapStart = 0.62) {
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
      if (cSnow) {
        const yNorm = (pos.getY(i) - minY) / Math.max(0.001, maxY - minY);
        const mixAmt = THREE.MathUtils.smoothstep(yNorm, snowCapStart, 0.94);
        tmp.lerp(cSnow, mixAmt * 0.95);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
  }

  addLayer(new THREE.CylinderGeometry(0.07, 0.13, 0.65, 5), 0.3, 0, 0x2e231d, null);
  addLayer(new THREE.ConeGeometry(0.82, 0.98, 7), 0.85, 0.0, 0x15251f, 0xecf2f8, 0.68);
  addLayer(new THREE.ConeGeometry(0.68, 0.92, 7), 1.32, 0.45, 0x182b24, 0xedf3f9, 0.64);
  addLayer(new THREE.ConeGeometry(0.54, 0.86, 7), 1.76, 0.92, 0x1c3129, 0xf0f5fb, 0.60);
  addLayer(new THREE.ConeGeometry(0.39, 0.76, 6), 2.18, 1.38, 0x20382f, 0xf3f7fc, 0.56);
  addLayer(new THREE.ConeGeometry(0.24, 0.62, 6), 2.55, 1.85, 0x243e34, 0xf7fafe, 0.48);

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
  const transforms = [];
  const tints = [];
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
      const treeline = 1860 + Math.sin(jx * 0.04) * 55 + Math.cos(jz * 0.045) * 45;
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
      const altScale = THREE.MathUtils.lerp(1.22, 0.62, THREE.MathUtils.clamp((elevM - 520) / 1350, 0, 1));
      const scaleH = (0.8 + rng() * 0.65) * altScale;
      const scaleR = (0.84 + rng() * 0.42) * altScale;
      const rotY = rng() * Math.PI * 2;

      transforms.push({ x: jx, y: y - 0.2, z: jz, scaleR, scaleH, rotY });
      treePositions.push({ x: jx, z: jz, r: 0.68 * scaleR });

      const tone = 0.88 + rng() * 0.14;
      tints.push(new THREE.Color(tone * 0.95, tone, tone * 0.98));
    }
  }

  const treeGeo = buildMiniatureSpruceGeometry();
  const treeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    flatShading: true,
  });

  const instanced = new THREE.InstancedMesh(treeGeo, treeMat, transforms.length);
  instanced.name = 'RevelstokeSnowSpruceForest';
  instanced.castShadow = true;
  instanced.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.scaleR, t.scaleH, t.scaleR);
    dummy.updateMatrix();
    instanced.setMatrixAt(i, dummy.matrix);
    instanced.setColorAt(i, tints[i]);
  }
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;

  return { mesh: instanced, count: transforms.length, treePositions };
}
