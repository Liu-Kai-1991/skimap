import * as THREE from 'three';
import {
  getChuteInfo,
  getElevation,
  getPisteFactor,
  getRealElevMeters,
  getWorldData,
  isInsideBlock,
  isNearBuilding,
} from './worldData.js';

function createSafetyMeshTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);

  ctx.fillStyle = 'rgba(208, 72, 68, 0.34)';
  ctx.fillRect(0, 5, 64, 54);

  ctx.strokeStyle = 'rgba(204, 54, 50, 0.88)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 64; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 5);
    ctx.lineTo(i, 59);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(64, i);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(196, 48, 44, 0.96)';
  ctx.fillRect(0, 3, 64, 4);
  ctx.fillRect(0, 57, 64, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createArchitecturalMats() {
  return {
    cedar: new THREE.MeshStandardMaterial({ color: 0x825736, roughness: 0.74 }),
    charcoalSteel: new THREE.MeshStandardMaterial({ color: 0x262c35, roughness: 0.48, metalness: 0.35 }),
    brushedMetal: new THREE.MeshStandardMaterial({ color: 0xc8cfd9, roughness: 0.3, metalness: 0.52 }),
    concreteBase: new THREE.MeshStandardMaterial({ color: 0x626b77, roughness: 0.9 }),
    snowRoof: new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.76 }),
    glassCurtain: new THREE.MeshStandardMaterial({
      color: 0xaec8e0,
      roughness: 0.1,
      metalness: 0.35,
      transparent: true,
      opacity: 0.22,
    }),
    warmInterior: new THREE.MeshStandardMaterial({
      color: 0xffc66e,
      emissive: 0xffa630,
      emissiveIntensity: 1.55,
      roughness: 0.32,
    }),
    redAccent: new THREE.MeshStandardMaterial({ color: 0xc93f3b, roughness: 0.36, metalness: 0.18 }),
    cabinGlass: new THREE.MeshStandardMaterial({
      color: 0x242c37,
      roughness: 0.14,
      metalness: 0.55,
      transparent: true,
      opacity: 0.84,
    }),
    white: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 }),
    carpetBelt: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 }),
  };
}

function buildTimberGlassChalet(mats, w, h, d, isHero = false) {
  const g = new THREE.Group();

  const pier = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 4.2, d + 0.12), mats.concreteBase);
  pier.position.y = -2.05;
  pier.receiveShadow = true;
  g.add(pier);

  const inner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.88, d * 0.92), mats.warmInterior);
  inner.position.y = h * 0.46;
  g.add(inner);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, h * 0.9, d * 0.98), mats.glassCurtain);
  glass.position.y = h * 0.48;
  g.add(glass);

  const mullionGeo = new THREE.BoxGeometry(0.09, h * 0.96, 0.09);
  const colsX = Math.max(4, Math.min(12, Math.round(w / 0.65)));
  const colsZ = Math.max(3, Math.min(9, Math.round(d / 0.65)));

  for (let i = 0; i <= colsX; i++) {
    const x = -w * 0.49 + (i / colsX) * w * 0.98;
    const mF = new THREE.Mesh(mullionGeo, mats.cedar);
    mF.position.set(x, h * 0.48, d * 0.49);
    const mB = new THREE.Mesh(mullionGeo, mats.cedar);
    mB.position.set(x, h * 0.48, -d * 0.49);
    g.add(mF, mB);
  }
  for (let j = 1; j < colsZ; j++) {
    const z = -d * 0.49 + (j / colsZ) * d * 0.98;
    const mL = new THREE.Mesh(mullionGeo, mats.cedar);
    mL.position.set(-w * 0.49, h * 0.48, z);
    const mR = new THREE.Mesh(mullionGeo, mats.cedar);
    mR.position.set(w * 0.49, h * 0.48, z);
    g.add(mL, mR);
  }

  const midBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.13, d + 0.08), mats.cedar);
  midBand.position.y = h * 0.5;
  const baseBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.16, d + 0.1), mats.cedar);
  baseBand.position.y = 0.08;
  g.add(midBand, baseBand);

  const roofH = Math.min(1.35, Math.max(0.55, Math.min(w, d) * 0.26));
  const overhang = 0.48;

  const fasciaShape = new THREE.Shape();
  fasciaShape.moveTo(-(w / 2 + overhang), 0);
  fasciaShape.lineTo(w / 2 + overhang, 0);
  fasciaShape.lineTo(0, roofH);
  fasciaShape.closePath();

  const fasciaGeo = new THREE.ExtrudeGeometry(fasciaShape, { depth: d + overhang * 2, bevelEnabled: false });
  fasciaGeo.translate(0, h - 0.02, -(d / 2 + overhang));
  const fascia = new THREE.Mesh(fasciaGeo, mats.charcoalSteel);
  fascia.castShadow = true;
  fascia.receiveShadow = true;
  g.add(fascia);

  const snowGeo = fasciaGeo.clone();
  snowGeo.scale(0.98, 0.9, 0.98);
  snowGeo.translate(0, 0.13, 0);
  const snowRoof = new THREE.Mesh(snowGeo, mats.snowRoof);
  snowRoof.castShadow = true;
  snowRoof.receiveShadow = true;
  g.add(snowRoof);

  if (isHero) {
    const deckW = w + 1.4;
    const deckD = d + 1.8;
    const deckBase = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.24, deckD), mats.cedar);
    deckBase.position.y = 0.08;
    deckBase.receiveShadow = true;
    const deckPier = new THREE.Mesh(new THREE.BoxGeometry(deckW - 0.1, 3.0, deckD - 0.1), mats.concreteBase);
    deckPier.position.y = -1.5;
    g.add(deckBase, deckPier);

    const mech = new THREE.Mesh(new THREE.BoxGeometry(w * 0.2, 0.36, d * 0.2), mats.charcoalSteel);
    mech.position.set(-w * 0.22, h + roofH * 0.62, -d * 0.15);
    g.add(mech);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 2.3, 5), mats.brushedMetal);
    mast.position.set(-w * 0.48, h + 1.0, -d * 0.42);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.07), mats.redAccent);
    crossH.position.set(-w * 0.48, h + 1.9, -d * 0.42);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.07), mats.redAccent);
    crossV.position.set(-w * 0.48, h + 1.9, -d * 0.42);
    g.add(mast, crossH, crossV);

    const visitorColors = [0x2d68b8, 0xc93b3b, 0x6e9f36, 0xd9a436, 0x1e2530];
    for (let k = 0; k < 8; k++) {
      const vx = -w * 0.38 + (k / 7) * w * 0.76;
      const vz = d * 0.5 + 0.45 + (k % 2 ? 0.14 : -0.04);
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.032, 0.12, 5),
        new THREE.MeshStandardMaterial({ color: visitorColors[k % visitorColors.length], roughness: 0.6 })
      );
      body.position.set(vx, 0.24, vz);
      body.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), mats.charcoalSteel);
      head.position.set(vx, 0.32, vz);
      g.add(body, head);
    }
  }

  return g;
}

function buildModernTerminal(mats, isGondola) {
  const g = new THREE.Group();
  const w = isGondola ? 2.5 : 1.95;
  const d = isGondola ? 3.5 : 2.7;
  const h = isGondola ? 1.65 : 1.35;

  const pier = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 3.6, d + 0.35), mats.concreteBase);
  pier.position.y = -1.76;
  pier.receiveShadow = true;
  g.add(pier);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.16, d + 0.55), mats.brushedMetal);
  deck.position.y = 0.06;
  deck.receiveShadow = true;
  g.add(deck);

  const pillarGeo = new THREE.CylinderGeometry(0.06, 0.06, h, 6);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, mats.charcoalSteel);
      p.position.set(sx * (w * 0.44), h * 0.5, sz * (d * 0.42));
      p.castShadow = true;
      g.add(p);
    }
  }

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.72, d * 0.82), mats.glassCurtain);
  sideGlass.position.y = h * 0.5;
  g.add(sideGlass);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.2, d + 0.6), mats.brushedMetal);
  canopy.position.y = h + 0.06;
  canopy.castShadow = true;
  const snowTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.12, d + 0.5), mats.snowRoof);
  snowTop.position.y = h + 0.2;
  g.add(canopy, snowTop);

  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.32, w * 0.32, 0.12, 14), mats.redAccent);
  wheel.position.set(0, h * 0.76, -d * 0.08);
  g.add(wheel);

  return g;
}

function buildGondolaCabin(mats) {
  const cabin = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.76, 5), mats.charcoalSteel);
  arm.position.y = -0.38;
  const glassBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.56, 0.9), mats.cabinGlass);
  glassBox.position.y = -0.96;
  glassBox.castShadow = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.73, 0.2, 0.93), mats.redAccent);
  trim.position.y = -1.16;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.86), mats.brushedMetal);
  roof.position.y = -0.66;
  cabin.add(arm, glassBox, trim, roof);
  return cabin;
}

function buildQuadChair(mats) {
  const chair = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.68, 5), mats.charcoalSteel);
  arm.position.y = -0.34;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 0.32), mats.charcoalSteel);
  seat.position.set(0, -0.72, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.28, 0.07), mats.redAccent);
  back.position.set(0, -0.58, -0.13);
  chair.add(arm, seat, back);
  return chair;
}

function buildLiftTower(mats, height) {
  const t = new THREE.Group();
  const pier = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.8, 0.55), mats.concreteBase);
  pier.position.y = -1.3;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, height, 6), mats.brushedMetal);
  mast.position.y = height * 0.5;
  mast.castShadow = true;
  const cross = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.13, 0.16), mats.charcoalSteel);
  cross.position.y = height - 0.07;
  const barGeo = new THREE.BoxGeometry(0.13, 0.13, 0.78);
  const lb = new THREE.Mesh(barGeo, mats.redAccent);
  lb.position.set(-0.92, height - 0.14, 0);
  const rb = new THREE.Mesh(barGeo, mats.redAccent);
  rb.position.set(0.92, height - 0.14, 0);
  t.add(pier, mast, cross, lb, rb);
  return t;
}

// ============================================================================
// Main Builder: Real Lifts + Real Chalets + Clean Safety Netting + OSM Overlay
// (Zero made-up jumps or artificial park blocks!)
// ============================================================================
export function createResortInfrastructure(keyCoords, buildingFootprints) {
  const root = new THREE.Group();
  root.name = 'RevelstokeInfrastructure';

  const mats = createArchitecturalMats();
  const { osm } = getWorldData();
  const warmLights = [];

  const terminalPositions = [];
  for (const lift of osm.lifts) {
    if (lift.kind === 'magic_carpet' || !lift.worldCoords || lift.worldCoords.length < 2) continue;
    terminalPositions.push(lift.worldCoords[0], lift.worldCoords[lift.worldCoords.length - 1]);
  }
  function isNearTerminal(x, z, pad = 4.6) {
    for (const [tx, tz] of terminalPositions) {
      if (Math.hypot(x - tx, z - tz) < pad) return true;
    }
    return false;
  }

  // 1. ALL REAL OSM RESORT BUILDINGS
  const buildingsGroup = new THREE.Group();
  buildingsGroup.name = 'RealOsmBuildings';
  root.add(buildingsGroup);

  for (const fp of buildingFootprints) {
    const b = fp.b;
    if (/Midstation|Mid-Mountain/i.test(b.name || '')) continue;
    const isNamedHero = /Sutton Place|Revelation Lodge|Mackenzie Outpost|Warming Hut/i.test(b.name || '');
    if (!isNamedHero && (b.ww < 0.7 || b.wd < 0.7 || isNearTerminal(b.wx, b.wz, 4.2))) continue;

    let rotY = 0;
    if (b.worldCoords && b.worldCoords.length >= 2) {
      let bestLen = 0;
      for (let i = 0; i < b.worldCoords.length - 1; i++) {
        const dx = b.worldCoords[i + 1][0] - b.worldCoords[i][0];
        const dz = b.worldCoords[i + 1][1] - b.worldCoords[i][1];
        const len = Math.hypot(dx, dz);
        if (len > bestLen) {
          bestLen = len;
          rotY = Math.atan2(dx, dz);
        }
      }
    }

    const w = THREE.MathUtils.clamp(b.ww, 1.3, 5.8);
    const d = THREE.MathUtils.clamp(b.wd, 1.3, 7.2);
    const floors = b.levels || (/Sutton Place/i.test(b.name) ? 3.5 : isNamedHero ? 2 : 1.5);
    const h = THREE.MathUtils.clamp(floors * 0.42 + 0.55, 0.9, 2.2);

    let bx = b.wx;
    let bz = b.wz;
    if (/Mackenzie Outpost/i.test(b.name || '')) {
      bx -= 2.4;
      bz += 2.2;
      rotY = -0.35;
    }

    const chalet = buildTimberGlassChalet(mats, w, h, d, isNamedHero);
    chalet.position.set(bx, getElevation(bx, bz), bz);
    chalet.rotation.y = rotY;
    chalet.name = b.name || `Building_${b.id}`;
    buildingsGroup.add(chalet);

    if (isNamedHero) {
      const pl = new THREE.PointLight(0xffb85c, 5.5, 30, 1.5);
      pl.position.set(bx, getElevation(bx, bz) + h + 1.4, bz);
      buildingsGroup.add(pl);
      warmLights.push(pl);
    }
  }

  // Hero glass-and-timber patrol lookout at Top of Stoke
  const [stx, stz] = keyCoords.stokeTop;
  const stLodge = buildTimberGlassChalet(mats, 2.9, 1.35, 2.0, true);
  stLodge.position.set(stx + 4.2, getElevation(stx + 4.2, stz + 3.2), stz + 3.2);
  stLodge.rotation.y = -0.35;
  stLodge.name = 'StokeSummitLookout';
  buildingsGroup.add(stLodge);

  // 2. ALL 7 REAL OSM LIFTS
  const liftsGroup = new THREE.Group();
  liftsGroup.name = 'RealOsmLifts';
  root.add(liftsGroup);

  const animatedCarriers = [];
  const rideableLifts = [];
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x333c47, roughness: 0.42, metalness: 0.55 });

  const placedTerminals = [];
  function placeUniqueTerminal(x, z, angleY, isGondola, parent) {
    for (const [px, pz] of placedTerminals) {
      if (Math.hypot(x - px, z - pz) < 3.5) return;
    }
    placedTerminals.push([x, z]);
    const term = buildModernTerminal(mats, isGondola);
    term.position.set(x, getElevation(x, z), z);
    term.rotation.y = angleY;
    parent.add(term);
  }

  for (const lift of osm.lifts) {
    const wc = lift.worldCoords;
    if (!wc || wc.length < 2) continue;

    let startPt = wc[0];
    let endPt = wc[wc.length - 1];
    if (getRealElevMeters(startPt[0], startPt[1]) > getRealElevMeters(endPt[0], endPt[1])) {
      [startPt, endPt] = [endPt, startPt];
    }

    const [sx, sz] = startPt;
    const [ex, ez] = endPt;
    const sy = getElevation(sx, sz);
    const ey = getElevation(ex, ez);
    const startElevM = Math.round(getRealElevMeters(sx, sz));
    const endElevM = Math.round(getRealElevMeters(ex, ez));

    const liftGroup = new THREE.Group();
    liftGroup.name = `Lift_${lift.name}`;
    liftsGroup.add(liftGroup);

    if (lift.kind === 'magic_carpet') {
      const steps = 16;
      const positions = [];
      const indices = [];
      const dx = ex - sx;
      const dz = ez - sz;
      const len = Math.hypot(dx, dz) || 1;
      const px = (-dz / len) * 0.22;
      const pz = (dx / len) * 0.22;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const x = THREE.MathUtils.lerp(sx, ex, f);
        const z = THREE.MathUtils.lerp(sz, ez, f);
        const y = getElevation(x, z) + 0.06;
        positions.push(x - px, y, z - pz, x + px, y, z + pz);
      }
      for (let i = 0; i < steps; i++) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      cGeo.setIndex(indices);
      cGeo.computeVertexNormals();
      liftGroup.add(new THREE.Mesh(cGeo, mats.carpetBelt));
      continue;
    }

    const isGondola = lift.kind === 'gondola';
    const dir = new THREE.Vector3(ex - sx, 0, ez - sz);
    const horizLen = dir.length();
    const angleY = Math.atan2(dir.x, dir.z);
    const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

    placeUniqueTerminal(sx, sz, angleY, isGondola, liftGroup);
    placeUniqueTerminal(ex, ez, angleY, isGondola, liftGroup);

    const towerCount = Math.max(4, Math.min(14, Math.round(horizLen / 18)));
    const nodePoints = [new THREE.Vector3(sx, sy + (isGondola ? 1.4 : 1.2), sz)];

    for (let i = 1; i <= towerCount; i++) {
      const f = i / (towerCount + 1);
      const tx = THREE.MathUtils.lerp(sx, ex, f);
      const tz = THREE.MathUtils.lerp(sz, ez, f);
      const ty = getElevation(tx, tz);
      const tHeight = isGondola ? 3.1 : 2.5;

      const tower = buildLiftTower(mats, tHeight);
      tower.position.set(tx, ty, tz);
      tower.rotation.y = angleY;
      liftGroup.add(tower);

      nodePoints.push(new THREE.Vector3(tx, ty + tHeight - 0.14, tz));
    }
    nodePoints.push(new THREE.Vector3(ex, ey + (isGondola ? 1.4 : 1.2), ez));

    const halfGauge = 0.92;
    const upPts = [];
    const downPts = [];
    for (let i = 0; i < nodePoints.length - 1; i++) {
      const a = nodePoints[i];
      const b = nodePoints[i + 1];
      const span = a.distanceTo(b);
      const sag = Math.min(0.8, span * 0.03);
      const subSegs = 5;
      for (let s = 0; s < (i === nodePoints.length - 2 ? subSegs + 1 : subSegs); s++) {
        const f = s / subSegs;
        const p = new THREE.Vector3().lerpVectors(a, b, f);
        p.y -= Math.sin(f * Math.PI) * sag;
        // Guarantee cabins & chairs always clear convex snow knolls between towers & terminals!
        const isTerminalEnd = (i === 0 && s === 0) || (i === nodePoints.length - 2 && s === subSegs);
        if (!isTerminalEnd) {
          const minClear = getElevation(p.x, p.z) + (isGondola ? 2.15 : 1.75);
          if (p.y < minClear) p.y = minClear;
        }
        upPts.push(p.clone().addScaledVector(perp, halfGauge));
        downPts.push(p.clone().addScaledVector(perp, -halfGauge));
      }
    }

    const upCurve = new THREE.CatmullRomCurve3(upPts);
    const downCurve = new THREE.CatmullRomCurve3(downPts.slice().reverse());
    const tubeSegs = Math.max(40, Math.round(horizLen * 0.7));

    liftGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(upCurve, tubeSegs, 0.036, 4, false), cableMat),
      new THREE.Mesh(new THREE.TubeGeometry(downCurve, tubeSegs, 0.036, 4, false), cableMat)
    );

    const carrierCount = Math.max(8, Math.min(26, Math.round(horizLen / 9.5)));
    const speed = isGondola ? 0.028 : 0.032;

    for (let c = 0; c < carrierCount; c++) {
      const phase = c / carrierCount;
      const upCar = isGondola ? buildGondolaCabin(mats) : buildQuadChair(mats);
      upCar.rotation.y = angleY;
      liftGroup.add(upCar);
      animatedCarriers.push({ mesh: upCar, curve: upCurve, t: phase, speed });

      const dnCar = isGondola ? buildGondolaCabin(mats) : buildQuadChair(mats);
      dnCar.rotation.y = angleY + Math.PI;
      liftGroup.add(dnCar);
      animatedCarriers.push({
        mesh: dnCar,
        curve: downCurve,
        t: (phase + 0.5 / carrierCount) % 1,
        speed,
      });
    }

    rideableLifts.push({
      name: lift.name,
      kind: lift.kind,
      startElevM,
      endElevM,
      boardX: sx,
      boardZ: sz,
      endX: ex,
      endZ: ez,
      upCurve,
      rideDuration: Math.max(8, Math.round(horizLen / 12)),
    });
  }

  // 3. NON-CROSSING CORAL-RED SAFETY NETTING FENCES
  const fenceGroup = new THREE.Group();
  fenceGroup.name = 'AlpineSafetyFences';
  root.add(fenceGroup);

  const meshTex = createSafetyMeshTexture();
  const fenceHeight = 0.52;
  const postMatrices = [];

  function addCleanFenceRuns(pts2D, sideOffset) {
    if (pts2D.length < 4) return;
    const runs = [];
    let current = [];

    for (let i = 0; i < pts2D.length; i++) {
      const p = pts2D[i];
      const prev = pts2D[Math.max(0, i - 2)];
      const next = pts2D[Math.min(pts2D.length - 1, i + 2)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const l = Math.hypot(dx, dz) || 1;
      const fx = p[0] + (-dz / l) * sideOffset;
      const fz = p[1] + (dx / l) * sideOffset;

      const inBlock = isInsideBlock(fx, fz, 12);
      const pisteVal = getPisteFactor(fx, fz);
      const chuteVal = getChuteInfo(fx, fz).insideChute;
      const clearOfHub = !isNearTerminal(fx, fz, 7.5) && !isNearBuilding(fx, fz, 4.5);

      let smoothBend = true;
      if (current.length >= 2) {
        const a = current[current.length - 2];
        const b = current[current.length - 1];
        const v1x = b[0] - a[0], v1z = b[1] - a[1];
        const v2x = fx - b[0], v2z = fz - b[1];
        const dot = (v1x * v2x + v1z * v2z) / ((Math.hypot(v1x, v1z) * Math.hypot(v2x, v2z)) || 1);
        if (dot < 0.35) smoothBend = false;
      }

      if (inBlock && clearOfHub && pisteVal < 0.56 && chuteVal < 0.1 && smoothBend) {
        current.push([fx, fz]);
      } else {
        if (current.length >= 4) runs.push(current);
        current = [];
      }
    }
    if (current.length >= 4) runs.push(current);

    for (const run of runs) {
      const positions = [];
      const uvs = [];
      const indices = [];
      let accLen = 0;

      for (let i = 0; i < run.length; i++) {
        const [fx, fz] = run[i];
        const fy = getElevation(fx, fz);
        if (i > 0) accLen += Math.hypot(fx - run[i - 1][0], fz - run[i - 1][1]);
        positions.push(fx, fy + 0.03, fz, fx, fy + fenceHeight, fz);
        uvs.push(accLen * 0.5, 0, accLen * 0.5, 1);
        if (i % 2 === 0 || i === run.length - 1) {
          postMatrices.push({ x: fx, y: fy + fenceHeight * 0.5, z: fz });
        }
      }
      for (let i = 0; i < run.length - 1; i++) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        map: meshTex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        roughness: 0.65,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      fenceGroup.add(mesh);
    }
  }

  const fencePistes = osm.pistes.filter((p) =>
    /^(Snow Rodeo|Critical Path|Pitch Black|The Last Spike)$/i.test(p.name) && p.worldCoords.length >= 6
  );
  for (const piste of fencePistes.slice(0, 6)) {
    const vec2s = piste.worldCoords.map(([x, z]) => new THREE.Vector2(x, z));
    const curve = new THREE.SplineCurve(vec2s);
    const len = curve.getLength();
    const stepCount = Math.max(16, Math.min(72, Math.round(len / 2.2)));
    const dense = curve.getPoints(stepCount).map((p) => [p.x, p.y]);
    addCleanFenceRuns(dense, 2.75);
    addCleanFenceRuns(dense, -2.75);
  }

  if (postMatrices.length > 0) {
    const postGeo = new THREE.CylinderGeometry(0.03, 0.03, fenceHeight + 0.12, 4);
    const postInst = new THREE.InstancedMesh(postGeo, mats.charcoalSteel, postMatrices.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < postMatrices.length; i++) {
      const p = postMatrices[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    fenceGroup.add(postInst);
  }

  // 4. OPTIONAL REAL 117-PISTE + ALPINE CHUTES OVERLAY
  const overlayGroup = new THREE.Group();
  overlayGroup.name = 'RealOsmTrailOverlay';
  overlayGroup.visible = false;
  root.add(overlayGroup);

  const diffColors = {
    novice: 0x16a34a,
    easy: 0x16a34a,
    intermediate: 0x2563eb,
    advanced: 0x1e293b,
    expert: 0xbe123c,
    freeride: 0xbe123c,
  };

  for (const piste of osm.pistes) {
    if (!piste.worldCoords || piste.worldCoords.length < 2) continue;
    const pts3D = [];
    for (const [x, z] of piste.worldCoords) {
      if (!isInsideBlock(x, z, 4)) continue;
      pts3D.push(new THREE.Vector3(x, getElevation(x, z) + 0.28, z));
    }
    if (pts3D.length < 2) continue;

    const curve = new THREE.CatmullRomCurve3(pts3D);
    const segs = Math.max(12, Math.min(80, Math.round(curve.getLength() * 0.55)));
    const hex = piste.isChute ? 0xdc2626 : diffColors[piste.difficulty] || 0x2563eb;
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, segs, piste.isChute ? 0.32 : 0.26, 4, false),
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.3,
        roughness: 0.55,
      })
    );
    overlayGroup.add(tube);
  }

  const tmpPos = new THREE.Vector3();
  function update(dt) {
    const safeDt = Math.max(0, dt);
    for (let i = 0; i < animatedCarriers.length; i++) {
      const c = animatedCarriers[i];
      c.t = (((c.t + safeDt * c.speed) % 1) + 1) % 1;
      c.curve.getPointAt(c.t, tmpPos);
      c.mesh.position.copy(tmpPos);
    }
  }
  update(0);

  function findNearbyLift(x, z, maxDist = 11) {
    let best = null;
    let bestD = maxDist;
    for (const r of rideableLifts) {
      const d = Math.hypot(x - r.boardX, z - r.boardZ);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  function setNightGlow(intensity) {
    mats.warmInterior.emissiveIntensity = 1.45 + intensity * 1.8;
    for (const l of warmLights) {
      l.intensity = 5.5 + intensity * 18;
    }
  }

  function setTrailOverlayVisible(visible) {
    overlayGroup.visible = visible;
  }

  return {
    group: root,
    rideableLifts,
    findNearbyLift,
    setNightGlow,
    setTrailOverlayVisible,
    update,
  };
}
