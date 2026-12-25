import * as THREE from 'three';

// 1:1 Real-to-Scale Metric Projection (1 Three.js unit = 10.0 real meters in X, Y, and Z!)
// Continuous geological bedrock-under-snow terrain built on unblurred 513x417 NRCan CDEM + OSM.
export const METERS_PER_UNIT = 10.0;
export const SCALE = 1.0 / METERS_PER_UNIT; // 0.1
export const BASE_ELEV_METERS = 465.0;

export const BLOCK_W = 730; // 7,300 m East-West
export const BLOCK_D = 560; // 5,600 m North-South
export const ORIGIN_OFFSET_M = { x: 880, z: -20 };

let _meta = null;
let _dem = null;
let _osm = null;
let _pisteSegments = [];
let _chuteSegments = [];
let _liftLineSegments = [];
let _mogulSegments = [];
let _groomedSegments = [];
let _roadSegments = [];
let _buildingFootprints = [];
let _meshGrid = null;

// Register the exact rendered PlaneGeometry vertex height grid so 1:1 skiers,
// tracks, and cameras hug the exact rasterized snow triangles with 0 mm error!
export function registerTerrainMeshGrid(heights, segX, segZ) {
  _meshGrid = { heights, segX, segZ, stride: segX + 1 };
}

export function getSurfaceElevation(wx, wz) {
  if (!_meshGrid) return getElevation(wx, wz);
  const { heights, segX, segZ, stride } = _meshGrid;
  const gx = clamp(((wx + BLOCK_W * 0.5) / BLOCK_W) * segX, 0, segX - 1e-5);
  const gz = clamp(((wz + BLOCK_D * 0.5) / BLOCK_D) * segZ, 0, segZ - 1e-5);
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;

  const row0 = iz * stride;
  const row1 = (iz + 1) * stride;
  const h00 = heights[row0 + ix];
  const h10 = heights[row0 + ix + 1];
  const h01 = heights[row1 + ix];
  const h11 = heights[row1 + ix + 1];

  // Exact Three.js PlaneGeometry diagonal split: (0,0)-(0,1)-(1,0) and (0,1)-(1,1)-(1,0)
  if (fx + fz <= 1.0) {
    return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
  }
  return h11 + (h01 - h11) * (1.0 - fx) + (h10 - h11) * (1.0 - fz);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

// Fast deterministic 2D noise + ridged geological strata for alpine bedrock sculpting
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function vNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}

// Fast piecewise-linear triangle noise (produces sharp knife-edge rock creases instead of rounded hills!)
function sharpNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

// Sharp angular ridged bedrock relief (knife-edged arêtes, fracture ribs & faceted crag spines!)
function ridgedBedrock(x, z) {
  let sum = 0;
  let amp = 0.62;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < 3; i++) {
    // Use piecewise-linear sharpNoise for crisp angular rock ridges rather than smooth rounded waves
    const n = 1.0 - Math.abs(sharpNoise(x * freq, z * freq) * 2.0 - 1.0);
    const s = Math.pow(n, 2.8) * weight;
    weight = clamp(s * 2.25, 0.16, 1.0);
    sum += s * amp;
    freq *= 2.28;
    amp *= 0.46;
  }
  return sum;
}

export function metersToWorldXZ(mx, mz) {
  return [(mx - ORIGIN_OFFSET_M.x) * SCALE, (mz - ORIGIN_OFFSET_M.z) * SCALE];
}

export function worldXZToMeters(wx, wz) {
  return [wx * METERS_PER_UNIT + ORIGIN_OFFSET_M.x, wz * METERS_PER_UNIT + ORIGIN_OFFSET_M.z];
}

export function elevMetersToY(elevM) {
  return (elevM - BASE_ELEV_METERS) * SCALE;
}

export function yToElevMeters(y) {
  return Math.round(BASE_ELEV_METERS + y * METERS_PER_UNIT);
}

export function isInsideBlock(wx, wz, margin = 0) {
  return (
    Math.abs(wx) <= BLOCK_W * 0.5 - margin &&
    Math.abs(wz) <= BLOCK_D * 0.5 - margin
  );
}

// Raw unblurred REAL NRCan CDEM elevation in meters
export function getRealElevMeters(wx, wz) {
  if (!_dem || !_meta) return BASE_ELEV_METERS;
  const [mx, mz] = worldXZToMeters(wx, wz);

  const u = (mx / _meta.widthMeters + 0.5) * (_meta.gridW - 1);
  const v = (mz / _meta.depthMeters + 0.5) * (_meta.gridH - 1);

  const c0 = clamp(Math.floor(u), 0, _meta.gridW - 2);
  const r0 = clamp(Math.floor(v), 0, _meta.gridH - 2);
  const fu = clamp(u - c0, 0, 1);
  const fv = clamp(v - r0, 0, 1);

  const w = _meta.gridW;
  const e00 = _dem[r0 * w + c0];
  const e10 = _dem[r0 * w + c0 + 1];
  const e01 = _dem[(r0 + 1) * w + c0];
  const e11 = _dem[(r0 + 1) * w + c0 + 1];

  return (e00 * (1 - fu) + e10 * fu) * (1 - fv) + (e01 * (1 - fu) + e11 * fu) * fv;
}

function distToSegmentSq(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 1e-6 ? clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1) : 0;
  const dx = px - (ax + abx * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dz * dz;
}

// Query proximity to Revelstoke's real high-alpine skiable chutes & couloirs
export function getChuteInfo(wx, wz) {
  let minD2 = Infinity;
  let bestSeg = null;
  for (let i = 0; i < _chuteSegments.length; i++) {
    const s = _chuteSegments[i];
    if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
    const d2 = distToSegmentSq(wx, wz, s.ax, s.az, s.bx, s.bz);
    if (d2 < minD2) {
      minD2 = d2;
      bestSeg = s;
    }
  }
  if (!bestSeg) return { insideChute: 0, nearWall: 0, dist: 999, chute: null };

  const d = Math.sqrt(minD2);
  const halfW = bestSeg.r;
  // Wide clean concave snow couloir floor [0 .. halfW]
  const insideChute = 1.0 - smoothstep((d - halfW * 0.45) / (halfW * 0.72));
  // Steep continuous bedrock couloir walls flanking left & right [halfW .. halfW + 3.2]
  const wallCenter = halfW + 1.85;
  const nearWall = Math.exp(-Math.pow((d - wallCenter) / 1.35, 2));
  return { insideChute, nearWall, dist: d, chute: bestSeg.piste };
}

export function getLiftLineFactor(wx, wz) {
  let best = 0;
  for (let i = 0; i < _liftLineSegments.length; i++) {
    const s = _liftLineSegments[i];
    if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
    const d2 = distToSegmentSq(wx, wz, s.ax, s.az, s.bx, s.bz);
    const outer = s.r + 1.5;
    if (d2 < outer * outer) {
      const d = Math.sqrt(d2);
      const f = 1.0 - smoothstep((d - s.r * 0.55) / (outer - s.r * 0.55));
      if (f > best) {
        best = f;
        if (best >= 0.99) return 1.0;
      }
    }
  }
  return best;
}

export function getMogulFactor(wx, wz) {
  let best = 0;
  for (let i = 0; i < _mogulSegments.length; i++) {
    const s = _mogulSegments[i];
    if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
    const d2 = distToSegmentSq(wx, wz, s.ax, s.az, s.bx, s.bz);
    const outer = s.r + 1.4;
    if (d2 < outer * outer) {
      const d = Math.sqrt(d2);
      const f = (1.0 - smoothstep((d - s.r * 0.6) / (outer - s.r * 0.6))) * s.intensity;
      if (f > best) best = f;
    }
  }
  return best;
}

export function getGroomedInfo(wx, wz) {
  let best = 0;
  let bestCross = 0;
  for (let i = 0; i < _groomedSegments.length; i++) {
    const s = _groomedSegments[i];
    if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
    const abx = s.bx - s.ax;
    const abz = s.bz - s.az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? clamp(((wx - s.ax) * abx + (wz - s.az) * abz) / lenSq, 0, 1) : 0;
    const dx = wx - (s.ax + abx * t);
    const dz = wz - (s.az + abz * t);
    const d2 = dx * dx + dz * dz;
    const outer = s.r + 1.25;
    if (d2 < outer * outer) {
      const d = Math.sqrt(d2);
      const f = 1.0 - smoothstep((d - s.r * 0.65) / (outer - s.r * 0.65));
      if (f > best) {
        best = f;
        const invL = lenSq > 1e-6 ? 1 / Math.sqrt(lenSq) : 0;
        // Signed perpendicular distance across the ski run centerline (in world units, 1u = 10m)
        bestCross = (dx * -abz + dz * abx) * invL;
      }
    }
  }
  return { factor: best, crossDist: bestCross };
}

export function getGroomedFactor(wx, wz) {
  return getGroomedInfo(wx, wz).factor;
}

// Query live snowpack condition under skis for Cold Smoke carving/powder/mogul physics!
export function getSnowCondition(wx, wz) {
  const elevM = getRealElevMeters(wx, wz);
  const ci = elevM > 1840 ? getChuteInfo(wx, wz) : { insideChute: 0 };
  const groomed = getGroomedFactor(wx, wz);
  const lift = getLiftLineFactor(wx, wz);
  const mogul = getMogulFactor(wx, wz);
  const piste = getPisteFactor(wx, wz);

  // Powder depth 0 (firm packed corduroy) -> 1 (deep high-alpine powder / off-piste)
  const altPowder = smoothstep((elevM - 1050) / 950);
  let powder = clamp(0.18 + altPowder * 0.55 - groomed * 0.62 + ci.insideChute * 0.35 + (1 - piste) * 0.35, 0.06, 1.0);
  if (lift > 0.35) powder = Math.min(powder, 0.42); // Lift lines are skied-out firmer moguls

  let surface = 'Alpine Powder';
  if (lift > 0.42 && groomed < 0.4) surface = 'Lift-Line Moguls';
  else if (ci.insideChute > 0.35) surface = 'Chute Powder';
  else if (groomed > 0.42) surface = 'Groomed Corduroy';
  else if (mogul > 0.42) surface = 'Ungroomed Moguls';
  else if (piste < 0.15 && elevM < 1850) surface = 'Forest Powder';

  return {
    surface,
    powder,
    groomed,
    mogul: groomed > 0.5 ? 0 : mogul,
    lift,
    chute: ci.insideChute,
  };
}

// Continuous Monolithic Mountain Elevation:
// Real 1:1 NRCan CDEM + sharp sculpted alpine bedrock ribs, carved skiable chutes,
// and rugged lift-line rock outcrops (snow draping continuously over sharp mountain bedrock).
export function getElevation(wx, wz) {
  const realM = getRealElevMeters(wx, wz);
  let y = elevMetersToY(realM);

  // 1. High-alpine sharp geological bedrock sculpting above ~1,860 m (Mt. Mackenzie, Sub Peak, Bowls)
  if (realM > 1860) {
    const alpineT = smoothstep((realM - 1860) / 260);
    const ci = _chuteSegments.length > 0 ? getChuteInfo(wx, wz) : { insideChute: 0, nearWall: 0 };

    // Sharp continuous rocky arêtes, jagged fracture ribs & angular cirque crags
    // Attenuated completely to 0 inside skiable chute floors so couloirs stay smooth & skiable!
    const rockAllowance = (1.0 - ci.insideChute) * alpineT;
    if (rockAllowance > 0.01) {
      const eR = getRealElevMeters(wx + 2.0, wz);
      const eL = getRealElevMeters(wx - 2.0, wz);
      const eU = getRealElevMeters(wx, wz + 2.0);
      const eD = getRealElevMeters(wx, wz - 2.0);
      const rawGrad = Math.hypot(eR - eL, eU - eD) / 40.0;
      const steepnessMask = smoothstep((rawGrad - 0.31) / 0.36);

      const warpX = sharpNoise(wx * 0.038 + 5.1, wz * 0.038 - 2.4) * 1.4;
      const warpZ = sharpNoise(wx * 0.038 - 3.7, wz * 0.038 + 6.2) * 1.4;
      const u = wx * 0.064 + wz * 0.026 + warpX;
      const v = wz * 0.064 - wx * 0.026 + warpZ;
      const ridge = ridgedBedrock(u + 3.7, v - 1.9);
      const sharpCrest = Math.pow(clamp((ridge - 0.20) / 0.80, 0, 1), 1.45);
      // Angular jagged crag lift along steep alpine ridges & cirque headwalls
      const cragLift = (sharpCrest * 5.2 - 0.65) * steepnessMask * rockAllowance;

      y += cragLift;
    }

    // Continuous carved skiable snow couloirs flanked by razor-sharp monolithic bedrock chute walls
    if (ci.insideChute > 0.01) {
      y -= 0.75 * ci.insideChute * smoothstep((realM - 1880) / 140);
    } else if (ci.nearWall > 0.02) {
      const wallCrag = 0.82 + Math.pow(ridgedBedrock(wx * 0.13, wz * 0.13), 1.25) * 1.9;
      y += ci.nearWall * wallCrag * 2.15 * smoothstep((realM - 1920) / 160);
    }
  }

  // 2. Rugged sharp bedrock ribs poking up along steep aerial lift-line corridors (Stoke, Ripper, Stellar, Gondola)
  if (realM > 680 && _liftLineSegments.length > 0) {
    const liftF = getLiftLineFactor(wx, wz);
    if (liftF > 0.12) {
      const eR = getRealElevMeters(wx + 1.8, wz);
      const eL = getRealElevMeters(wx - 1.8, wz);
      const eU = getRealElevMeters(wx, wz + 1.8);
      const eD = getRealElevMeters(wx, wz - 1.8);
      const rawGrad = Math.hypot(eR - eL, eU - eD) / 36.0;
      const steepLift = smoothstep((rawGrad - 0.16) / 0.20);
      if (steepLift > 0.04) {
        const rib = ridgedBedrock(wx * 0.22 + 4.3, wz * 0.22 - 2.7);
        const outcrop = Math.pow(clamp((rib - 0.30) / 0.70, 0, 1), 1.45);
        y += outcrop * 1.35 * liftF * steepLift;
      }
    }
  }

  return y;
}

export function getTerrainNormal(wx, wz, eps = 0.9) {
  const hL = getElevation(wx - eps, wz);
  const hR = getElevation(wx + eps, wz);
  const hD = getElevation(wx, wz - eps);
  const hU = getElevation(wx, wz + eps);
  return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
}

export function getSlopeDegrees(wx, wz) {
  const n = getTerrainNormal(wx, wz, 1.1);
  return Math.acos(clamp(n.y, -1, 1)) * (180 / Math.PI);
}

export function getPisteFactor(wx, wz) {
  let best = 0;
  for (let i = 0; i < _pisteSegments.length; i++) {
    const s = _pisteSegments[i];
    if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
    const d2 = distToSegmentSq(wx, wz, s.ax, s.az, s.bx, s.bz);
    const outer = s.r + 1.6;
    if (d2 < outer * outer) {
      const d = Math.sqrt(d2);
      const f = 1.0 - smoothstep((d - s.r * 0.65) / (outer - s.r * 0.65));
      if (f > best) {
        best = f;
        if (best >= 0.99) return 1.0;
      }
    }
  }
  return best;
}

export function getRoadFactor(wx, wz) {
  let best = 0;
  for (let i = 0; i < _roadSegments.length; i++) {
    const s = _roadSegments[i];
    if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
    const d2 = distToSegmentSq(wx, wz, s.ax, s.az, s.bx, s.bz);
    const outer = s.r + 0.5;
    if (d2 < outer * outer) {
      const d = Math.sqrt(d2);
      const f = 1.0 - smoothstep((d - s.r * 0.55) / (outer - s.r * 0.55));
      if (f > best) best = f;
    }
  }
  return best;
}

export function isNearBuilding(wx, wz, pad = 2.4) {
  for (let i = 0; i < _buildingFootprints.length; i++) {
    const b = _buildingFootprints[i];
    if (Math.abs(wx - b.cx) < b.hw + pad && Math.abs(wz - b.cz) < b.hd + pad) return true;
  }
  return false;
}

export function getNearestPiste(wx, wz) {
  let best = null;
  let bestD2 = 10 * 10;
  for (let i = 0; i < _pisteSegments.length; i++) {
    const s = _pisteSegments[i];
    if (!s.piste) continue;
    if (wx < s.minX - 6 || wx > s.maxX + 6 || wz < s.minZ - 6 || wz > s.maxZ + 6) continue;
    const d2 = distToSegmentSq(wx, wz, s.ax, s.az, s.bx, s.bz);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = s.piste;
    }
  }
  return best;
}

export function getWorldData() {
  return { meta: _meta, osm: _osm, chutePistes: _osm ? _osm.chutePistes : [] };
}

export async function loadRevelstokeWorldData() {
  const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
  const dataPrefix = `${baseUrl.replace(/\/$/, '')}/data`;
  const [metaRes, demRes, osmRes] = await Promise.all([
    fetch(`${dataPrefix}/revelstoke-meta.json`),
    fetch(`${dataPrefix}/revelstoke-dem.bin`),
    fetch(`${dataPrefix}/revelstoke-osm.json`),
  ]);
  if (!metaRes.ok || !demRes.ok || !osmRes.ok) {
    throw new Error('Failed to load Revelstoke real DEM / OSM datasets');
  }

  _meta = await metaRes.json();
  const demBuf = await demRes.arrayBuffer();
  _dem = new Float32Array(demBuf);
  _osm = await osmRes.json();

  _pisteSegments = [];
  _chuteSegments = [];
  _liftLineSegments = [];
  _mogulSegments = [];
  _groomedSegments = [];
  const chutePistes = [];

  const chuteNamePattern =
    /Powder Assault|Discipline|Mania|Drop In|Sweet Spot|Meet the Neighbours|Unlimited Assets|Separate Reality|Brake Check|Parachute|Metal Health|Hot Sauce|Jalapeno|Gracias Ridge|Greely Bowl|Upper South Side|Vertigo Ridge/i;

  // Popular groomed Revelstoke highways (kept silky smooth corduroy without moguls)
  const popularGroomedPattern =
    /The Last Spike|Big Bend|Snow Rodeo|Critical Path|Pitch Black|Denver Dollars|Feller Buncher|Devil's Club|Hollywood|Wooley Bully|Sunshine|Greenhorn|Over Easy|Bacon & Eggs|Sally Alley|Ripper Connector|Follow Me|Home Run|Downtowner|Fast Fred/i;

  // Famous mogul lift-line & less-popular ungroomed secondary bump routes
  const heavyMogulPattern =
    /Kill The Banker|Cannonball|Short Shot|SWF|Big Woody|Monkey Bars|Greely Trail|Lightning Rod|Chopper|Tickle Trunk|Burn Down|Hickory Run|Short Final|007|Tumbelina|Locomotion|Ninja/i;

  for (const piste of _osm.pistes) {
    const wCoords = piste.coords.map(([mx, mz]) => metersToWorldXZ(mx, mz));
    piste.worldCoords = wCoords;
    const isGlade = /glade/i.test(piste.name);
    piste.isGlade = isGlade;

    let maxE = 0;
    for (const [wx, wz] of wCoords) {
      const e = getRealElevMeters(wx, wz);
      if (e > maxE) maxE = e;
    }
    piste.maxElevM = Math.round(maxE);

    const isChute =
      (chuteNamePattern.test(piste.name) || (piste.difficulty === 'expert' || piste.type === 'freeride')) &&
      maxE >= 1900 &&
      !isGlade;
    piste.isChute = isChute;
    if (isChute) chutePistes.push(piste);

    const isPopularGroomer =
      !isGlade &&
      !isChute &&
      (piste.difficulty === 'easy' || popularGroomedPattern.test(piste.name)) &&
      !heavyMogulPattern.test(piste.name);

    const isLessPopularMogul =
      !isPopularGroomer &&
      (heavyMogulPattern.test(piste.name) ||
        piste.difficulty === 'advanced' ||
        piste.difficulty === 'expert' ||
        piste.type === 'freeride' ||
        isGlade);

    const mogulIntensity = heavyMogulPattern.test(piste.name)
      ? 0.92
      : isChute
      ? 0.45
      : isGlade
      ? 0.65
      : isLessPopularMogul
      ? 0.8
      : 0.0;

    const halfW = isChute
      ? 2.25
      : isGlade
      ? 1.4
      : piste.difficulty === 'easy'
      ? 2.7
      : piste.difficulty === 'intermediate'
      ? 2.5
      : 2.1;

    for (let i = 0; i < wCoords.length - 1; i++) {
      const [ax, az] = wCoords[i];
      const [bx, bz] = wCoords[i + 1];
      const seg = {
        ax, az, bx, bz, r: halfW, piste,
        minX: Math.min(ax, bx) - halfW - 3.5,
        maxX: Math.max(ax, bx) + halfW + 3.5,
        minZ: Math.min(az, bz) - halfW - 3.5,
        maxZ: Math.max(az, bz) + halfW + 3.5,
      };
      _pisteSegments.push(seg);
      if (isChute) {
        _chuteSegments.push({
          ...seg,
          minX: Math.min(ax, bx) - halfW - 6.0,
          maxX: Math.max(ax, bx) + halfW + 6.0,
          minZ: Math.min(az, bz) - halfW - 6.0,
          maxZ: Math.max(az, bz) + halfW + 6.0,
        });
      }
      if (mogulIntensity > 0.05) {
        _mogulSegments.push({ ...seg, intensity: mogulIntensity });
      }
      if (isPopularGroomer) {
        _groomedSegments.push(seg);
      }
    }
  }
  _osm.chutePistes = chutePistes;

  for (const lift of _osm.lifts) {
    const wCoords = lift.coords.map(([mx, mz]) => metersToWorldXZ(mx, mz));
    lift.worldCoords = wCoords;
    const isAerial = lift.kind === 'gondola' || lift.kind === 'chair_lift';
    const halfW = lift.kind === 'gondola' ? 2.8 : 2.3;
    for (let i = 0; i < wCoords.length - 1; i++) {
      const [ax, az] = wCoords[i];
      const [bx, bz] = wCoords[i + 1];
      const seg = {
        ax, az, bx, bz, r: halfW, piste: null,
        minX: Math.min(ax, bx) - halfW - 2.8,
        maxX: Math.max(ax, bx) + halfW + 2.8,
        minZ: Math.min(az, bz) - halfW - 2.8,
        maxZ: Math.max(az, bz) + halfW + 2.8,
      };
      _pisteSegments.push(seg);
      if (isAerial) {
        // Aerial lift lines accumulate dense chewed-up moguls & sharp wind-scoured rocks!
        _liftLineSegments.push({ ...seg, r: halfW + 0.55 });
        _mogulSegments.push({ ...seg, r: halfW + 0.4, intensity: 1.0 });
      }
    }
  }

  _roadSegments = [];
  for (const road of _osm.roads) {
    const wCoords = road.coords.map(([mx, mz]) => metersToWorldXZ(mx, mz));
    road.worldCoords = wCoords;
    const halfW = road.kind === 'service' ? 0.42 : 0.72;
    for (let i = 0; i < wCoords.length - 1; i++) {
      const [ax, az] = wCoords[i];
      const [bx, bz] = wCoords[i + 1];
      if (!isInsideBlock(ax, az, 4) && !isInsideBlock(bx, bz, 4)) continue;
      _roadSegments.push({
        ax, az, bx, bz, r: halfW,
        minX: Math.min(ax, bx) - halfW - 1.5,
        maxX: Math.max(ax, bx) + halfW + 1.5,
        minZ: Math.min(az, bz) - halfW - 1.5,
        maxZ: Math.max(az, bz) + halfW + 1.5,
      });
    }
  }

  _buildingFootprints = [];
  for (const b of _osm.buildings) {
    const [cx, cz] = metersToWorldXZ(b.cx, b.cz);
    if (!isInsideBlock(cx, cz, 8)) continue;
    b.wx = cx;
    b.wz = cz;
    b.ww = b.w * SCALE;
    b.wd = b.d * SCALE;
    b.worldCoords = b.coords.map(([mx, mz]) => metersToWorldXZ(mx, mz));
    _buildingFootprints.push({ cx, cz, hw: b.ww * 0.55, hd: b.wd * 0.55, b });
  }

  const keyCoords = {
    mtMackenzie: metersToWorldXZ(3057, 240),
    subPeak: metersToWorldXZ(2358, 245),
    stokeTop: metersToWorldXZ(2154.2, 340),
    stokeBase: metersToWorldXZ(368.7, 187.8),
    ripperTop: metersToWorldXZ(2105.7, -806.6),
    ripperBase: metersToWorldXZ(1479, -2495.7),
    mackenzieOutpost: metersToWorldXZ(420.9, -348.8),
    stellarTop: metersToWorldXZ(785.5, -659.6),
    revelationLodge: metersToWorldXZ(-1220.2, 1271.6),
    midStation: metersToWorldXZ(-1186.6, 1110.3),
    villageBase: metersToWorldXZ(-2137, 880),
    southBowl: metersToWorldXZ(2450, 760),
    northBowlChutes: metersToWorldXZ(2360, -140),
    montanaBowl: metersToWorldXZ(3650, 1260),
    separateReality: metersToWorldXZ(1920, 160),
    snowRodeoMid: metersToWorldXZ(580, 720),
  };

  return { meta: _meta, osm: _osm, keyCoords, buildingFootprints: _buildingFootprints };
}
