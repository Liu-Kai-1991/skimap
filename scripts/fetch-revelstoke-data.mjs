import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

function curlBuffer(url) {
  return execFileSync('curl', ['-fsSL', url], { maxBuffer: 32 * 1024 * 1024 });
}

function curlPostJson(url, bodyStr) {
  const out = execFileSync(
    'curl',
    [
      '-fsSL',
      '-X', 'POST',
      '-H', 'User-Agent: Revelstoke3DViewer/1.0 (local-dev)',
      '-H', 'Accept: application/json',
      '-H', 'Content-Type: application/x-www-form-urlencoded',
      '--data-binary', '@-',
      url,
    ],
    {
      input: bodyStr,
      maxBuffer: 32 * 1024 * 1024,
    }
  );
  return JSON.parse(out.toString('utf8'));
}

const OUT_DIR = path.resolve(process.cwd(), 'public/data');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Exact Revelstoke Mountain Resort + Columbia River + Mt. Mackenzie real GPS bounding box
// Matches Google Maps view: Village (50.9584, -118.1631), Mt. Mackenzie (50.9675, -118.0885),
// North Bowl / Ripper (50.989, -118.111), Columbia River west flank (-118.198), Montana Bowl (-118.075)
const BBOX = {
  latMin: 50.936,
  latMax: 50.996,
  lonMin: -118.198,
  lonMax: -118.068,
};

const CENTER_LAT = (BBOX.latMin + BBOX.latMax) / 2;
const CENTER_LON = (BBOX.lonMin + BBOX.lonMax) / 2;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 111320 * Math.cos((CENTER_LAT * Math.PI) / 180);

function latLonToMeters(lat, lon) {
  return [
    (lon - CENTER_LON) * METERS_PER_DEG_LON,
    -(lat - CENTER_LAT) * METERS_PER_DEG_LAT, // -Z = North, +Z = South
  ];
}

// Slippy map tile helpers
function lonToTileX(lon, z) {
  return ((lon + 180) / 360) * Math.pow(2, z);
}
function latToTileY(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
}

// Minimal dependency-free PNG decoder (handles 8-bit RGB/RGBA standard PNGs from AWS Terrarium)
function decodePng(buf) {
  const sig = buf.subarray(0, 8);
  if (sig.toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG signature');

  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idatChunks = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format bitDepth=${bitDepth} colorType=${colorType}`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const out = new Uint8Array(width * height * bpp);

  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;

    for (let x = 0; x < stride; x++) {
      const val = raw[srcRow + x];
      const a = x >= bpp ? out[dstRow + x - bpp] : 0;
      const b = y > 0 ? out[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[dstRow - stride + x - bpp] : 0;

      let recon = val;
      if (filter === 1) recon = (val + a) & 255;
      else if (filter === 2) recon = (val + b) & 255;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 255;
      out[dstRow + x] = recon;
    }
  }

  return { width, height, bpp, data: out };
}

async function fetchDem() {
  const z = 13; // ~12 m/px real terrain resolution at 51°N!
  const txMin = Math.floor(lonToTileX(BBOX.lonMin, z));
  const txMax = Math.floor(lonToTileX(BBOX.lonMax, z));
  const tyMin = Math.floor(latToTileY(BBOX.latMax, z));
  const tyMax = Math.floor(latToTileY(BBOX.latMin, z));

  console.log(`Fetching AWS Terrarium DEM z=${z}: x=[${txMin}..${txMax}] y=[${tyMin}..${tyMax}]`);
  const tiles = new Map();

  for (let ty = tyMin; ty <= tyMax; ty++) {
    for (let tx = txMin; tx <= txMax; tx++) {
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`;
      const buf = curlBuffer(url);
      tiles.set(`${tx},${ty}`, decodePng(buf));
    }
  }
  console.log(`Downloaded & decoded ${tiles.size} real DEM tiles!`);

  function sampleElevMeters(lat, lon) {
    const fx = lonToTileX(lon, z);
    const fy = latToTileY(lat, z);
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    const tile = tiles.get(`${tx},${ty}`);
    if (!tile) return 500;
    const px = Math.min(255, Math.max(0, (fx - tx) * 256));
    const py = Math.min(255, Math.max(0, (fy - ty) * 256));

    // Bilinear interpolation for buttery smooth real-scale slopes
    const x0 = Math.floor(px), x1 = Math.min(255, x0 + 1);
    const y0 = Math.floor(py), y1 = Math.min(255, y0 + 1);
    const u = px - x0, v = py - y0;

    function getPx(ix, iy) {
      const idx = (iy * tile.width + ix) * tile.bpp;
      const r = tile.data[idx], g = tile.data[idx + 1], b = tile.data[idx + 2];
      return (r * 256 + g + b / 256) - 32768;
    }

    const e00 = getPx(x0, y0), e10 = getPx(x1, y0);
    const e01 = getPx(x0, y1), e11 = getPx(x1, y1);
    return (e00 * (1 - u) + e10 * u) * (1 - v) + (e01 * (1 - u) + e11 * u) * v;
  }

  // Resample into a crisp, UNBLURRED 513x417 real-metric grid preserving razor-sharp alpine ridges,
  // cliff headwalls, and couloirs of Mt. Mackenzie, Sub Peak, North Bowl, South Bowl & Montana Bowl!
  const gridW = 513;
  const gridH = 417;
  const sharpGrid = new Float32Array(gridW * gridH);
  let minElev = Infinity;
  let maxElev = -Infinity;

  for (let row = 0; row < gridH; row++) {
    const lat = BBOX.latMax - (row / (gridH - 1)) * (BBOX.latMax - BBOX.latMin);
    for (let col = 0; col < gridW; col++) {
      const lon = BBOX.lonMin + (col / (gridW - 1)) * (BBOX.lonMax - BBOX.lonMin);
      const e = sampleElevMeters(lat, lon);
      sharpGrid[row * gridW + col] = e;
      if (e < minElev) minElev = e;
      if (e > maxElev) maxElev = e;
    }
  }

  const widthMeters = (BBOX.lonMax - BBOX.lonMin) * METERS_PER_DEG_LON;
  const depthMeters = (BBOX.latMax - BBOX.latMin) * METERS_PER_DEG_LAT;

  fs.writeFileSync(path.join(OUT_DIR, 'revelstoke-dem.bin'), Buffer.from(sharpGrid.buffer));

  const meta = {
    gridW,
    gridH,
    bbox: BBOX,
    centerLat: CENTER_LAT,
    centerLon: CENTER_LON,
    metersPerDegLat: METERS_PER_DEG_LAT,
    metersPerDegLon: METERS_PER_DEG_LON,
    widthMeters: Math.round(widthMeters),
    depthMeters: Math.round(depthMeters),
    minElevMeters: Math.round(minElev * 10) / 10,
    maxElevMeters: Math.round(maxElev * 10) / 10,
    source: 'AWS Mapzen Terrarium Open Elevation Tiles (NRCan CDEM z=13, unblurred 513x417)',
  };
  fs.writeFileSync(path.join(OUT_DIR, 'revelstoke-meta.json'), JSON.stringify(meta, null, 2));
  console.log('Saved sharp unblurred DEM:', meta);
  return meta;
}

async function fetchOsm() {
  const s = BBOX.latMin, w = BBOX.lonMin, n = BBOX.latMax, e = BBOX.lonMax;
  const query = `
[out:json][timeout:45];
(
  way["piste:type"](${s},${w},${n},${e});
  way["aerialway"](${s},${w},${n},${e});
  node["aerialway"="station"](${s},${w},${n},${e});
  node["natural"="peak"](${s},${w},${n},${e});
  way["building"](${s},${w},${n},${e});
  way["waterway"="river"](${s},${w},${n},${e});
  way["natural"="water"](${s},${w},${n},${e});
  relation["natural"="water"](${s},${w},${n},${e});
  way["highway"~"primary|secondary|tertiary|residential|service|unclassified"](${s},${w},${n},${e});
);
out body;
>;
out skel qt;
`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  ];

  let osm = null;
  for (const ep of endpoints) {
    try {
      console.log(`Querying OpenStreetMap Overpass API: ${ep}`);
      osm = curlPostJson(ep, 'data=' + encodeURIComponent(query));
      break;
    } catch (err) {
      console.warn(`Overpass endpoint ${ep} failed:`, err.message);
    }
  }
  if (!osm) throw new Error('All Overpass endpoints failed');

  const nodeMap = new Map();
  for (const el of osm.elements) {
    if (el.type === 'node') nodeMap.set(el.id, el);
  }

  const pistes = [];
  const lifts = [];
  const buildings = [];
  const peaks = [];
  const roads = [];
  const rivers = [];

  for (const el of osm.elements) {
    if (el.type === 'node' && el.tags?.natural === 'peak') {
      const [x, z] = latLonToMeters(el.lat, el.lon);
      peaks.push({
        name: el.tags.name || 'Peak',
        ele: el.tags.ele ? parseFloat(el.tags.ele) : null,
        x: Math.round(x),
        z: Math.round(z),
        lat: el.lat,
        lon: el.lon,
      });
    }

    if (el.type !== 'way' || !el.nodes || el.nodes.length < 2) continue;
    const coords = [];
    for (const nid of el.nodes) {
      const nd = nodeMap.get(nid);
      if (!nd) continue;
      const [x, z] = latLonToMeters(nd.lat, nd.lon);
      coords.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
    }
    if (coords.length < 2) continue;
    const tags = el.tags || {};

    if (tags['piste:type'] === 'downhill' || tags['piste:type'] === 'freeride' || tags['piste:type'] === 'ski_tour') {
      pistes.push({
        id: el.id,
        name: tags.name || tags['piste:name'] || 'Ski Run',
        type: tags['piste:type'],
        difficulty: tags['piste:difficulty'] || 'intermediate',
        grooming: tags['piste:grooming'] || '',
        coords,
      });
    } else if (tags.aerialway && ['gondola', 'chair_lift', 'magic_carpet', 'platter', 't-bar', 'drag_lift'].includes(tags.aerialway)) {
      lifts.push({
        id: el.id,
        name: tags.name || tags.aerialway,
        kind: tags.aerialway,
        occupancy: tags['aerialway:occupancy'] ? parseInt(tags['aerialway:occupancy'], 10) : 4,
        coords,
      });
    } else if (tags.building) {
      // Compute building footprint center & bounding box in real meters
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of coords) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      const w = maxX - minX;
      const d = maxZ - minZ;
      // Keep resort village, mid-mountain & upper mountain buildings (skip distant Revelstoke town sprawl)
      if (cx > -2400 && w > 4 && d > 4) {
        buildings.push({
          id: el.id,
          name: tags.name || '',
          building: tags.building,
          cx: Math.round(cx * 10) / 10,
          cz: Math.round(cz * 10) / 10,
          w: Math.round(w * 10) / 10,
          d: Math.round(d * 10) / 10,
          levels: tags['building:levels'] ? parseInt(tags['building:levels'], 10) : null,
          coords,
        });
      }
    } else if (tags.waterway === 'river' || tags.natural === 'water') {
      rivers.push({
        id: el.id,
        name: tags.name || '',
        isArea: tags.natural === 'water',
        coords,
      });
    } else if (tags.highway) {
      // Keep roads near resort base & access corridor
      const nearResort = coords.some(([x, z]) => x > -3400 && z > -1800 && z < 2800);
      if (nearResort) {
        roads.push({
          id: el.id,
          name: tags.name || '',
          kind: tags.highway,
          coords,
        });
      }
    }
  }

  const out = { pistes, lifts, buildings, peaks, roads, rivers };
  fs.writeFileSync(path.join(OUT_DIR, 'revelstoke-osm.json'), JSON.stringify(out));
  console.log(
    `Saved OSM real vector data: ${pistes.length} pistes, ${lifts.length} lifts, ${buildings.length} buildings, ${peaks.length} peaks, ${roads.length} roads, ${rivers.length} water features!`
  );
  console.log('Lifts found:', lifts.map((l) => `${l.name} (${l.kind})`));
  console.log('Peaks found:', peaks.map((p) => `${p.name} (${p.ele}m)`));
}

await fetchDem();
if (!fs.existsSync(path.join(OUT_DIR, 'revelstoke-osm.json'))) {
  await fetchOsm();
}
