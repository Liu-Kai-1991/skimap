// Curated World Ski Atlas catalog & exact Natural Earth I projection matching public/data/world-countries.json

export const MAP_VIEW_W = 1200;
export const MAP_VIEW_H = 620;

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

const X_SPAN = Math.PI * 0.8707 * 2;
const [, Y_TOP] = projectNaturalEarth(0, 82);
const [, Y_BOT] = projectNaturalEarth(0, -58);

export function lonLatToMapXY(lonDeg, latDeg) {
  const clampedLat = Math.max(-58, Math.min(82, latDeg));
  const [px, py] = projectNaturalEarth(lonDeg, clampedLat);
  const x = ((px + X_SPAN * 0.5) / X_SPAN) * (MAP_VIEW_W - 60) + 30;
  const y = ((Y_TOP - py) / (Y_TOP - Y_BOT)) * (MAP_VIEW_H - 44) + 22;
  return [x, y];
}

export const MAP_REGIONS = [
  { id: 'all', label: 'Global', lon: 5, lat: 24, zoom: 1.0 },
  { id: 'na', label: 'North America', lon: -112, lat: 46, zoom: 2.85 },
  { id: 'eu', label: 'European Alps', lon: 9.5, lat: 46.5, zoom: 4.5 },
  { id: 'jp', label: 'Japan', lon: 139, lat: 39.5, zoom: 4.2 },
  { id: 'sh', label: 'Southern Alps', lon: 48, lat: -36, zoom: 1.45 },
];

export const SKI_RESORTS = [
  {
    id: 'revelstoke',
    studyNo: '01',
    name: 'Revelstoke Mountain Resort',
    shortName: 'Revelstoke',
    country: 'Canada',
    regionName: 'British Columbia · Selkirk Mountains',
    regionId: 'na',
    lon: -118.1631,
    lat: 50.9584,
    summitM: 2456,
    baseM: 512,
    verticalM: 1713,
    runs: 117,
    lifts: 7,
    status: 'live',
    dataTag: '1:1 NRCan CDEM + OSM',
    blurb:
      "North America's longest lift-served vertical drop (1,713 m). Explore real 1:1 topography, skiable high-alpine chutes off Sub Peak, 7 animated lifts, and 64 downhill riders.",
  },
  {
    id: 'whistler',
    studyNo: '02',
    name: 'Whistler Blackcomb',
    shortName: 'Whistler',
    labelPos: 'left',
    country: 'Canada',
    regionName: 'British Columbia · Coast Mountains',
    regionId: 'na',
    lon: -122.9574,
    lat: 50.1163,
    summitM: 2284,
    baseM: 675,
    verticalM: 1609,
    runs: 200,
    lifts: 37,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Dual alpine massifs linked by the Peak 2 Peak Gondola across glacier bowls, coastal rainforest glades, and vast alpine cirques.',
  },
  {
    id: 'jackson-hole',
    studyNo: '03',
    name: 'Jackson Hole',
    shortName: 'Jackson Hole',
    country: 'United States',
    regionName: 'Wyoming · Teton Range',
    regionId: 'na',
    lon: -110.8279,
    lat: 43.5827,
    summitM: 3185,
    baseM: 1924,
    verticalM: 1261,
    runs: 133,
    lifts: 13,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      "Rendezvous Mountain's iconic red aerial tram, Corbet's Couloir, and continuous fall-line steeps above Jackson Valley.",
  },
  {
    id: 'aspen',
    studyNo: '04',
    name: 'Aspen Snowmass',
    shortName: 'Aspen',
    country: 'United States',
    regionName: 'Colorado · Elk Mountains',
    regionId: 'na',
    lon: -106.949,
    lat: 39.2084,
    summitM: 3813,
    baseM: 2470,
    verticalM: 1343,
    runs: 98,
    lifts: 20,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'High-altitude Rocky Mountain cirques, sweeping groomers, and classic alpine ridge lines above the Roaring Fork Valley.',
  },
  {
    id: 'chamonix',
    studyNo: '05',
    name: 'Chamonix–Mont-Blanc',
    shortName: 'Chamonix',
    labelPos: 'left',
    country: 'France',
    regionName: 'Haute-Savoie · Mont Blanc Massif',
    regionId: 'eu',
    lon: 6.8694,
    lat: 45.9237,
    summitM: 3842,
    baseM: 1035,
    verticalM: 2807,
    runs: 115,
    lifts: 47,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Granite aiguilles, the Aiguille du Midi cableway, and the glacial Vallée Blanche descent beneath Mont Blanc.',
  },
  {
    id: 'zermatt',
    studyNo: '06',
    name: 'Zermatt Matterhorn',
    shortName: 'Zermatt',
    labelPos: 'bottom',
    country: 'Switzerland',
    regionName: 'Valais · Pennine Alps',
    regionId: 'eu',
    lon: 7.7491,
    lat: 46.0207,
    summitM: 3883,
    baseM: 1604,
    verticalM: 2279,
    runs: 145,
    lifts: 52,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Car-free alpine timber village beneath the 4,478 m Matterhorn pyramid with cross-border glacial pistes into Cervinia.',
  },
  {
    id: 'st-anton',
    studyNo: '07',
    name: 'St. Anton am Arlberg',
    shortName: 'St. Anton',
    labelPos: 'top',
    country: 'Austria',
    regionName: 'Tyrol · Arlberg Alps',
    regionId: 'eu',
    lon: 10.2682,
    lat: 47.1296,
    summitM: 2811,
    baseM: 1304,
    verticalM: 1507,
    runs: 130,
    lifts: 85,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Cradle of alpine skiing linking Valluga couloirs, wide high-alpine bowls, and interconnected Tyrolean villages.',
  },
  {
    id: 'cortina',
    studyNo: '08',
    name: "Cortina d'Ampezzo",
    shortName: 'Cortina',
    country: 'Italy',
    regionName: 'Veneto · Dolomites',
    regionId: 'eu',
    lon: 12.1357,
    lat: 46.5405,
    summitM: 2930,
    baseM: 1224,
    verticalM: 1706,
    runs: 86,
    lifts: 36,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Pale limestone spires of the Tofane and Cristallo glowing in Dolomite alpenglow over sculpted Olympic downhill tracks.',
  },
  {
    id: 'niseko',
    studyNo: '09',
    name: 'Niseko United',
    shortName: 'Niseko',
    country: 'Japan',
    regionName: 'Hokkaido · Mount Annupuri',
    regionId: 'jp',
    lon: 140.6993,
    lat: 42.8622,
    summitM: 1308,
    baseM: 300,
    verticalM: 1008,
    runs: 70,
    lifts: 30,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Volcanic birch glades and relentless Siberian sea-effect powder gates facing the symmetrical cone of Mount Yotei.',
  },
  {
    id: 'hakuba',
    studyNo: '10',
    name: 'Hakuba Valley',
    shortName: 'Hakuba',
    country: 'Japan',
    regionName: 'Nagano · Northern Japan Alps',
    regionId: 'jp',
    lon: 137.832,
    lat: 36.6982,
    summitM: 1831,
    baseM: 760,
    verticalM: 1071,
    runs: 135,
    lifts: 75,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Ten alpine resorts lined beneath dramatic 3,000 m Northern Alps peaks along steep Japanese cedar ridges.',
  },
  {
    id: 'cerro-catedral',
    studyNo: '11',
    name: 'Cerro Catedral',
    shortName: 'Cerro Catedral',
    country: 'Argentina',
    regionName: 'Río Negro · Patagonian Andes',
    regionId: 'sh',
    lon: -71.4404,
    lat: -41.1653,
    summitM: 2180,
    baseM: 1030,
    verticalM: 1150,
    runs: 60,
    lifts: 28,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Granite cathedral spires overlooking glacial Lake Nahuel Huapi with southern-winter couloirs and Patagonian views.',
  },
  {
    id: 'treble-cone',
    studyNo: '12',
    name: 'Treble Cone',
    shortName: 'Treble Cone',
    country: 'New Zealand',
    regionName: 'Otago · Southern Alps',
    regionId: 'sh',
    lon: 168.8961,
    lat: -44.6345,
    summitM: 2088,
    baseM: 1260,
    verticalM: 828,
    runs: 45,
    lifts: 4,
    status: 'planned',
    dataTag: 'Study Planned',
    blurb:
      'Treeless natural halfpipes, steep alpine basins, and sweeping panoramas across Lake Wānaka and Mount Aspiring.',
  },
];

// Subtle alpine range accent labels positioned cleanly in open space away from pins & map edges
export const MOUNTAIN_BELTS = [
  { label: 'ROCKIES & SELKIRKS', lon: -104, lat: 59.5 },
  { label: 'EUROPEAN ALPS', lon: 11, lat: 53.5 },
  { label: 'JAPAN ALPS', lon: 151, lat: 37.5 },
  { label: 'PATAGONIAN ANDES', lon: -58, lat: -44.5 },
  { label: 'SOUTHERN ALPS', lon: 154, lat: -45.5 },
];
