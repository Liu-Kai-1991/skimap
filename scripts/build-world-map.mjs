import fs from 'fs';
import path from 'path';

// Build compact Natural Earth I world map JSON from ne_110m_admin_0_countries.geojson
// Coordinates are pre-projected into a crisp 1200 x 620 SVG viewBox.
const INPUT = '/tmp/ne_110m_countries.geojson';
const OUTPUT = path.resolve('public/data/world-countries.json');

export function projectNaturalEarth(lonDeg, latDeg) {
  const lam = (lonDeg * Math.PI) / 180;
  const phi = (latDeg * Math.PI) / 180;
  const phi2 = phi * phi;
  const phi4 = phi2 * phi2;
  const phi6 = phi4 * phi2;
  const x =
    lam *
    (0.8707 -
      0.131979 * phi2 -
      0.013791 * phi4 +
      0.003971 * phi6 * phi4 -
      0.001529 * phi6 * phi6);
  const y =
    phi *
    (1.007226 +
      0.015085 * phi2 -
      0.044475 * phi6 +
      0.028874 * phi4 * phi4 -
      0.005916 * phi6 * phi4);
  return [x, y];
}

// Map Natural Earth [-2.7354..+2.7354, -1.4224..+1.4224] -> SVG 1200 x 620
// Crop slightly below -58 deg (no Antarctica) so inhabited ski continents fill the canvas richly!
const VIEW_W = 1200;
const VIEW_H = 620;
const X_SPAN = Math.PI * 0.8707 * 2; // 5.47077
const [, Y_TOP] = projectNaturalEarth(0, 82);
const [, Y_BOT] = projectNaturalEarth(0, -58);

function toSVG(lonDeg, latDeg) {
  const clampedLat = Math.max(-58, Math.min(82, latDeg));
  const [px, py] = projectNaturalEarth(lonDeg, clampedLat);
  const sx = ((px + X_SPAN * 0.5) / X_SPAN) * (VIEW_W - 60) + 30;
  const sy = ((Y_TOP - py) / (Y_TOP - Y_BOT)) * (VIEW_H - 44) + 22;
  return [Math.round(sx * 10) / 10, Math.round(sy * 10) / 10];
}

function ringToPath(ring) {
  if (!ring || ring.length < 3) return '';
  const pts = [];
  for (let i = 0; i < ring.length; i++) {
    const [lon, lat] = ring[i];
    const [x, y] = toSVG(lon, lat);
    if (pts.length > 0) {
      const [px, py] = pts[pts.length - 1];
      // Skip sub-pixel consecutive points and avoid dateline wraparound glitches
      if (Math.hypot(x - px, y - py) < 0.7) continue;
      if (Math.abs(x - px) > VIEW_W * 0.45) continue;
    }
    pts.push([x, y]);
  }
  if (pts.length < 3) return '';
  return (
    'M' +
    pts
      .map(([x, y]) => `${x},${y}`)
      .join('L') +
    'Z'
  );
}

const raw = JSON.parse(fs.readFileSync(INPUT, 'utf8'));
const countries = [];

for (const feat of raw.features) {
  const name = feat.properties.NAME || feat.properties.ADMIN || '';
  const iso = feat.properties.ISO_A2 || feat.properties.ADM0_A3 || '';
  const cont = feat.properties.CONTINENT || '';
  if (name === 'Antarctica' || cont === 'Antarctica') continue;

  const geom = feat.geometry;
  if (!geom) continue;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  const dParts = [];
  for (const poly of polys) {
    // Exterior ring (and skip tiny islands)
    const pStr = ringToPath(poly[0]);
    if (pStr) dParts.push(pStr);
  }
  if (dParts.length === 0) continue;

  countries.push({
    n: name,
    c: iso,
    r: cont,
    d: dParts.join(' '),
  });
}

// Also pre-compute curved Natural Earth graticule paths (every 30 deg lon, every 15 deg lat)
const graticule = [];
for (let lat = -45; lat <= 75; lat += 15) {
  const pts = [];
  for (let lon = -180; lon <= 180; lon += 6) {
    const [x, y] = toSVG(lon, lat);
    pts.push(`${x},${y}`);
  }
  graticule.push({ t: 'lat', v: lat, d: 'M' + pts.join('L') });
}
for (let lon = -180; lon <= 180; lon += 30) {
  const pts = [];
  for (let lat = -58; lat <= 82; lat += 4) {
    const [x, y] = toSVG(lon, lat);
    pts.push(`${x},${y}`);
  }
  graticule.push({ t: 'lon', v: lon, d: 'M' + pts.join('L') });
}

// Outer map globe outline (Natural Earth oval frame)
const outlinePts = [];
for (let lat = -58; lat <= 82; lat += 2) outlinePts.push(toSVG(-180, lat));
for (let lon = -180; lon <= 180; lon += 4) outlinePts.push(toSVG(lon, 82));
for (let lat = 82; lat >= -58; lat -= 2) outlinePts.push(toSVG(180, lat));
for (let lon = 180; lon >= -180; lon -= 4) outlinePts.push(toSVG(lon, -58));
const outline = 'M' + outlinePts.map(([x, y]) => `${x},${y}`).join('L') + 'Z';

const out = {
  viewW: VIEW_W,
  viewH: VIEW_H,
  yTop: Y_TOP,
  yBot: Y_BOT,
  xSpan: X_SPAN,
  outline,
  graticule,
  countries,
};

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(OUTPUT, JSON.stringify(out));
console.log(
  `Wrote ${OUTPUT}: ${countries.length} countries, ${(fs.statSync(OUTPUT).size / 1024).toFixed(1)} KB`
);
