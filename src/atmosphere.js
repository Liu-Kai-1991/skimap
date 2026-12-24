import * as THREE from 'three';

// Curated PLAYGOD / WINTER STUDIES Studio & Alpine Lighting Presets
const PRESETS = {
  daylight: {
    label: 'Daylight',
    bg: new THREE.Color(0xf6f8fb),
    fogColor: new THREE.Color(0xf1f5fa),
    fogNear: 460,
    fogFar: 1750,
    sunColor: new THREE.Color(0xfffaf0),
    sunIntensity: 2.55,
    // Crisp lower-angle winter afternoon sunlight casting long cool periwinkle shadows (PLAYGOD 02/03!)
    sunPos: new THREE.Vector3(-340, 175, 230),
    hemiSky: new THREE.Color(0xdeebfa),
    hemiGround: new THREE.Color(0x6b82a6),
    hemiIntensity: 0.88,
    fillColor: new THREE.Color(0xb8cfe8),
    fillIntensity: 0.36,
    nightGlow: 0.0,
    snowOpacity: 0.0,
    exposure: 1.05,
    darkUi: false,
  },
  alpenglow: {
    label: 'Alpenglow',
    bg: new THREE.Color(0xf6ede8),
    fogColor: new THREE.Color(0xf2e3dc),
    fogNear: 420,
    fogFar: 1600,
    sunColor: new THREE.Color(0xffb47d),
    sunIntensity: 2.35,
    sunPos: new THREE.Vector3(-380, 145, 210),
    hemiSky: new THREE.Color(0xffdfd1),
    hemiGround: new THREE.Color(0x6d7599),
    hemiIntensity: 1.0,
    fillColor: new THREE.Color(0xb4c2e0),
    fillIntensity: 0.42,
    nightGlow: 0.65,
    snowOpacity: 0.14,
    exposure: 1.04,
    darkUi: false,
  },
  bluehour: {
    label: 'Blue Hour',
    bg: new THREE.Color(0x162235),
    fogColor: new THREE.Color(0x1a2940),
    fogNear: 380,
    fogFar: 1450,
    sunColor: new THREE.Color(0xaecbff),
    sunIntensity: 1.35,
    sunPos: new THREE.Vector3(-240, 220, 210),
    hemiSky: new THREE.Color(0x6282b0),
    hemiGround: new THREE.Color(0x213047),
    hemiIntensity: 0.92,
    fillColor: new THREE.Color(0x88acd8),
    fillIntensity: 0.35,
    nightGlow: 1.0,
    snowOpacity: 0.36,
    exposure: 1.08,
    darkUi: true,
  },
};

export const LIGHT_ORDER = ['daylight', 'alpenglow', 'bluehour'];

export function createAtmosphere(scene, renderer, onModeExtra) {
  scene.background = PRESETS.daylight.bg.clone();
  scene.fog = new THREE.Fog(PRESETS.daylight.fogColor, PRESETS.daylight.fogNear, PRESETS.daylight.fogFar);

  // High-resolution 4096×4096 directional shadow map for razor-sharp miniature tree & rider shadows!
  const sunLight = new THREE.DirectionalLight(0xfffaf2, 2.25);
  sunLight.position.copy(PRESETS.daylight.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 4096;
  sunLight.shadow.mapSize.height = 4096;
  sunLight.shadow.camera.near = 60;
  sunLight.shadow.camera.far = 1250;
  sunLight.shadow.camera.left = -410;
  sunLight.shadow.camera.right = 410;
  sunLight.shadow.camera.top = 360;
  sunLight.shadow.camera.bottom = -360;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(0xe6effa, 0x7c90ad, 1.15);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(0xc2d5ec, 0.45);
  fillLight.position.set(280, 180, -240);
  scene.add(fillLight);

  // Subtle falling snowflakes for Alpenglow / Blue Hour
  const snowCount = 1600;
  const sPos = new Float32Array(snowCount * 3);
  const sSpd = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    sPos[i * 3] = (Math.random() - 0.5) * 740;
    sPos[i * 3 + 1] = Math.random() * 240;
    sPos[i * 3 + 2] = (Math.random() - 0.5) * 600;
    sSpd[i] = 5 + Math.random() * 7;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.1,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(sGeo, sMat);
  snowPoints.visible = false;
  scene.add(snowPoints);

  let activePreset = PRESETS.daylight;
  let overviewFraming = false;

  function applyFogForFraming() {
    scene.fog.near = overviewFraming ? 950 : activePreset.fogNear * 0.65;
    scene.fog.far = overviewFraming ? 2650 : activePreset.fogFar * 0.78;
  }

  function applyMode(key) {
    const p = PRESETS[key] || PRESETS.daylight;
    activePreset = p;

    scene.background.copy(p.bg);
    scene.fog.color.copy(p.fogColor);
    applyFogForFraming();

    sunLight.color.copy(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    sunLight.position.copy(p.sunPos);

    hemiLight.color.copy(p.hemiSky);
    hemiLight.groundColor.copy(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;

    fillLight.color.copy(p.fillColor);
    fillLight.intensity = p.fillIntensity;

    sMat.opacity = p.snowOpacity;
    snowPoints.visible = p.snowOpacity > 0.01;

    renderer.toneMappingExposure = p.exposure;
    document.body.classList.toggle('dark-theme', p.darkUi);

    if (onModeExtra) onModeExtra(p.nightGlow);
    return p.label;
  }

  // Toggle distance fog lighter in full diorama overview so pure gallery white shines crisply!
  function setOverviewFraming(isOverview) {
    overviewFraming = Boolean(isOverview);
    applyFogForFraming();
  }

  applyMode('daylight');

  let t = 0;
  function update(dt) {
    if (!snowPoints.visible) return;
    t += dt;
    const pos = snowPoints.geometry.attributes.position;
    for (let i = 0; i < snowCount; i++) {
      let y = pos.getY(i) - sSpd[i] * dt;
      let x = pos.getX(i) + Math.sin(t + i) * 1.4 * dt;
      if (y < -4) {
        y = 235;
        x = (Math.random() - 0.5) * 740;
      }
      pos.setXYZ(i, x, y, pos.getZ(i));
    }
    pos.needsUpdate = true;
  }

  return { applyMode, setOverviewFraming, update };
}
