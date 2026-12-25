import * as THREE from 'three';

// Curated Winter Studies & Cold Smoke Inspired Studio + Alpine Lighting Presets
// - Overview (01 The Mountain): crisp gallery-white architectural studio backdrop
// - Immersive Chapters (02-07): rich procedural alpine sky dome, crisp raking sun,
//   luminous sky-blue snow shadows, and high-resolution focused shadow frustums!
const PRESETS = {
  daylight: {
    label: 'Daylight',
    bg: new THREE.Color(0xf6f8fb),
    fogColor: new THREE.Color(0xf1f5fa),
    skyFogColor: new THREE.Color(0xd2e6f8),
    skyZenith: new THREE.Color(0x3a7ec9),
    skyMid: new THREE.Color(0x74b5ec),
    skyHorizon: new THREE.Color(0xd9ecfb),
    skyGround: new THREE.Color(0xc5daf0),
    skySunGlow: 0.42,
    fogNear: 460,
    fogFar: 1750,
    // Crisp lower-angle golden-white winter sun casting sculptural alpine shadows!
    sunColor: new THREE.Color(0xfff1dc),
    sunIntensity: 2.95,
    sunPos: new THREE.Vector3(-360, 158, 225),
    hemiSky: new THREE.Color(0xb2d6fa),
    hemiGround: new THREE.Color(0x4e6c96),
    hemiIntensity: 0.96,
    fillColor: new THREE.Color(0xa6c9ef),
    fillIntensity: 0.34,
    nightGlow: 0.0,
    snowOpacity: 0.0,
    exposure: 1.06,
    darkUi: false,
  },
  alpenglow: {
    label: 'Alpenglow',
    bg: new THREE.Color(0xf6ede8),
    fogColor: new THREE.Color(0xf2e3dc),
    skyFogColor: new THREE.Color(0xebc6ae),
    skyZenith: new THREE.Color(0x354b7a),
    skyMid: new THREE.Color(0xba7870),
    skyHorizon: new THREE.Color(0xf8cba2),
    skyGround: new THREE.Color(0x9a7e8f),
    skySunGlow: 0.72,
    fogNear: 420,
    fogFar: 1600,
    // Rich Cold Smoke golden-hour carving sunlight!
    sunColor: new THREE.Color(0xffa769),
    sunIntensity: 2.85,
    sunPos: new THREE.Vector3(-400, 118, 215),
    hemiSky: new THREE.Color(0xe6b9bf),
    hemiGround: new THREE.Color(0x4a5d8a),
    hemiIntensity: 0.98,
    fillColor: new THREE.Color(0x9eb2dc),
    fillIntensity: 0.36,
    nightGlow: 0.68,
    snowOpacity: 0.14,
    exposure: 1.07,
    darkUi: false,
  },
  bluehour: {
    label: 'Blue Hour',
    bg: new THREE.Color(0x162235),
    fogColor: new THREE.Color(0x1a2940),
    skyFogColor: new THREE.Color(0x1e3250),
    skyZenith: new THREE.Color(0x0b1629),
    skyMid: new THREE.Color(0x192e50),
    skyHorizon: new THREE.Color(0x335078),
    skyGround: new THREE.Color(0x142238),
    skySunGlow: 0.28,
    fogNear: 380,
    fogFar: 1450,
    sunColor: new THREE.Color(0xaecbff),
    sunIntensity: 1.42,
    sunPos: new THREE.Vector3(-240, 210, 210),
    hemiSky: new THREE.Color(0x5d7fb0),
    hemiGround: new THREE.Color(0x1d2d44),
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

function createAlpineSkyDome() {
  const skyUniforms = {
    uZenith: { value: PRESETS.daylight.skyZenith.clone() },
    uMid: { value: PRESETS.daylight.skyMid.clone() },
    uHorizon: { value: PRESETS.daylight.skyHorizon.clone() },
    uGround: { value: PRESETS.daylight.skyGround.clone() },
    uSunDir: { value: PRESETS.daylight.sunPos.clone().normalize() },
    uSunCol: { value: PRESETS.daylight.sunColor.clone() },
    uSunGlow: { value: PRESETS.daylight.skySunGlow },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform float uSunGlow;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          float midT = smoothstep(0.0, 0.28, h);
          float zenT = smoothstep(0.18, 0.78, h);
          col = mix(uHorizon, uMid, midT);
          col = mix(col, uZenith, zenT);
        } else {
          col = mix(uHorizon, uGround, smoothstep(0.0, -0.22, h));
        }

        // Soft winter solar scattering halo & crisp sunlit alpine disc
        float mu = max(dot(d, normalize(uSunDir)), 0.0);
        float halo = pow(mu, 7.0) * 0.34 * uSunGlow;
        float core = pow(mu, 180.0) * 0.95 * uSunGlow;
        col += uSunCol * (halo + core) * smoothstep(-0.08, 0.08, h);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2800, 32, 20), skyMat);
  skyMesh.name = 'AlpineWinterSkyDome';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  return { skyMesh, skyUniforms };
}

export function createAtmosphere(scene, renderer, onModeExtra) {
  scene.background = PRESETS.daylight.bg.clone();
  scene.fog = new THREE.Fog(PRESETS.daylight.fogColor, PRESETS.daylight.fogNear, PRESETS.daylight.fogFar);

  const { skyMesh, skyUniforms } = createAlpineSkyDome();
  scene.add(skyMesh);

  // High-resolution 4096×4096 directional shadow map with dynamic per-chapter focus frustum!
  const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.95);
  sunLight.position.copy(PRESETS.daylight.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 4096;
  sunLight.shadow.mapSize.height = 4096;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 1400;
  sunLight.shadow.camera.left = -410;
  sunLight.shadow.camera.right = 410;
  sunLight.shadow.camera.top = 360;
  sunLight.shadow.camera.bottom = -360;
  sunLight.shadow.bias = -0.00032;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xb2d6fa, 0x4e6c96, 0.96);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(0xa6c9ef, 0.34);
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
  let overviewFraming = true;
  const sunDir = PRESETS.daylight.sunPos.clone().normalize();
  const shadowFocusCenter = new THREE.Vector3(0, 20, 0);
  let shadowHalfSize = 410;

  function syncSunPosition() {
    const dist = 540;
    sunLight.target.position.copy(shadowFocusCenter);
    sunLight.position.copy(shadowFocusCenter).addScaledVector(sunDir, dist);
    sunLight.target.updateMatrixWorld();
  }

  function focusShadowOn(targetVec3, halfSize = 410) {
    const sizeChanged = Math.abs(halfSize - shadowHalfSize) > 1;
    const moveThresh = halfSize < 30 ? 0.15 : 0.8;
    const moved =
      Math.abs(targetVec3.x - shadowFocusCenter.x) +
      Math.abs(targetVec3.y - shadowFocusCenter.y) +
      Math.abs(targetVec3.z - shadowFocusCenter.z);

    if (!sizeChanged && moved < moveThresh) return;

    shadowFocusCenter.copy(targetVec3);
    if (sizeChanged) {
      shadowHalfSize = halfSize;
      const cam = sunLight.shadow.camera;
      cam.left = -halfSize;
      cam.right = halfSize;
      cam.top = halfSize * 0.92;
      cam.bottom = -halfSize * 0.92;
      cam.near = 20;
      cam.far = Math.max(900, 540 + halfSize * 1.8);
      // Ultra-crisp bias tuned for true 1:1 human scale (0.21-unit skier!) vs overview diorama!
      sunLight.shadow.normalBias = halfSize < 30 ? 0.004 : halfSize < 120 ? 0.018 : 0.036;
      sunLight.shadow.bias = halfSize < 30 ? -0.00007 : halfSize < 120 ? -0.00018 : -0.00032;
      cam.updateProjectionMatrix();
    }
    syncSunPosition();
  }

  function applyFramingAtmosphere() {
    // 01 The Mountain keeps pure gallery-white architectural backdrop;
    // 02-07 reveal the crisp alpine winter sky dome!
    skyMesh.visible = !overviewFraming;
    scene.background.copy(overviewFraming ? activePreset.bg : activePreset.skyHorizon);
    scene.fog.color.copy(overviewFraming ? activePreset.fogColor : activePreset.skyFogColor);
    scene.fog.near = overviewFraming ? 980 : activePreset.fogNear * 0.68;
    scene.fog.far = overviewFraming ? 2750 : activePreset.fogFar * 0.85;
  }

  function applyMode(key) {
    const p = PRESETS[key] || PRESETS.daylight;
    activePreset = p;
    sunDir.copy(p.sunPos).normalize();

    skyUniforms.uZenith.value.copy(p.skyZenith);
    skyUniforms.uMid.value.copy(p.skyMid);
    skyUniforms.uHorizon.value.copy(p.skyHorizon);
    skyUniforms.uGround.value.copy(p.skyGround);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uSunCol.value.copy(p.sunColor);
    skyUniforms.uSunGlow.value = p.skySunGlow;

    applyFramingAtmosphere();

    sunLight.color.copy(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    syncSunPosition();

    hemiLight.color.copy(p.hemiSky);
    hemiLight.groundColor.copy(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;

    fillLight.color.copy(p.fillColor);
    fillLight.intensity = p.fillIntensity;

    sMat.opacity = p.snowOpacity;
    snowPoints.visible = p.snowOpacity > 0.01;

    renderer.toneMappingExposure = p.exposure;
    document.body.classList.toggle('dark-theme', p.darkUi);

    if (onModeExtra) onModeExtra(p.nightGlow, sunDir);
    return p.label;
  }

  function setOverviewFraming(isOverview) {
    overviewFraming = Boolean(isOverview);
    applyFramingAtmosphere();
  }

  function getSunDirection() {
    return sunDir;
  }

  applyMode('daylight');

  let t = 0;
  function update(dt, cameraPos) {
    if (cameraPos && skyMesh.visible) {
      skyMesh.position.copy(cameraPos);
    }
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

  return { applyMode, setOverviewFraming, focusShadowOn, getSunDirection, update };
}
