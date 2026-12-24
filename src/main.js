import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  getElevation,
  getNearestPiste,
  getRealElevMeters,
  loadRevelstokeWorldData,
  metersToWorldXZ,
} from './worldData.js';
import { createTerrain } from './terrain.js';
import { createForest } from './forest.js';
import { createResortInfrastructure } from './resortInfra.js';
import { createAutonomousRiders, createPlayableExplorer } from './riders.js';
import { createAtmosphere, LIGHT_ORDER } from './atmosphere.js';
import { createWorldMapHome } from './worldMapHome.js';

// ============================================================================
// Top-Level View Containers (World Ski Atlas Home <-> 3D Resort Experience)
// ============================================================================
const homeViewEl = document.getElementById('home-view');
const resortViewEl = document.getElementById('resort-view');
const btnBackHome = document.getElementById('btn-back-home');

const container = document.getElementById('canvas-container');
const loadingScreen = document.getElementById('loading-screen');
const loadingSub = document.getElementById('loading-sub');
const loadingFill = document.getElementById('loading-fill');

const chapterKickerEl = document.getElementById('chapter-kicker');
const chapterHeadlineEl = document.getElementById('chapter-headline');
const chapterMetaEl = document.getElementById('chapter-meta');
const footerCaptionEl = document.getElementById('footer-caption');
const skiTelemetryEl = document.getElementById('ski-telemetry');
const skiSpeedEl = document.getElementById('ski-speed');
const skiElevEl = document.getElementById('ski-elev');
const skiRunEl = document.getElementById('ski-run');
const skiSurfaceEl = document.getElementById('ski-surface');
const jumpChargeBarEl = document.getElementById('jump-charge-bar');
const jumpChargeFillEl = document.getElementById('jump-charge-fill');
const liftPromptEl = document.getElementById('lift-prompt');
const liftPromptText = document.getElementById('lift-prompt-text');
const dropWrapEl = document.getElementById('drop-wrap');
const dropMenuEl = document.getElementById('drop-menu');
const toastEl = document.getElementById('toast');

let toastTimeout = null;
function showToast(msg, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toastEl.classList.add('hidden'), ms);
}

// ============================================================================
// Lazy 3D Resort Engine State (initializes on first resort entry, pauses on Home)
// ============================================================================
let renderer = null;
let scene = null;
let camera = null;
let controls = null;
let resortRoot = null;

let terrain, forest, infra, autonomousRiders, explorer, atmosphere;
let chapters = [];
let dropPoints = [];
let activeChapter = 0;
let lightIdx = 0;
let trailsOverlayOn = false;
let camTween = null;
let nearbyLift = null;

let isResortActive = false;
let resortInitPromise = null;
let resortInitialized = false;
let resortRafId = null;
let prevTime = 0;
let hudAccum = 0;

const smoothCam = new THREE.Vector3();
const smoothLook = new THREE.Vector3();

function flyTo(pos, target, fov = 32, duration = 1150) {
  camTween = {
    startPos: camera.position.clone(),
    endPos: pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: target.clone(),
    startFov: camera.fov,
    endFov: fov,
    startTime: performance.now(),
    duration,
  };
}

function buildEditorialChapters(keyCoords) {
  const pt = (key, yOff = 0) => {
    const [x, z] = keyCoords[key];
    return new THREE.Vector3(x, getElevation(x, z) + yOff, z);
  };

  const outpost = pt('mackenzieOutpost', 1.5);
  const midStn = pt('midStation', 1.5);
  const stokeTop = pt('stokeTop', 1.5);
  const subPeak = pt('subPeak', 1.5);
  const northChutes = pt('northBowlChutes', 2.0);
  const southBowl = pt('southBowl', 1.5);
  const sepReal = pt('separateReality', 1.5);
  const montana = pt('montanaBowl', 1.5);
  const village = pt('villageBase', 1.5);

  const [paX, paZ] = metersToWorldXZ(2525, 290);
  const [diX, diZ] = metersToWorldXZ(2258, 10);
  const [hsX, hsZ] = metersToWorldXZ(2418, 550);

  dropPoints = [
    { name: 'Powder Assault Chute', elevM: 2326, x: paX, z: paZ, heading: 3.02 },
    { name: 'Drop In Chute (North Bowl)', elevM: 2231, x: diX, z: diZ, heading: 2.35 },
    { name: 'Hot Sauce Chute (South Bowl)', elevM: 2205, x: hsX, z: hsZ, heading: -0.21 },
    { name: 'Separate Reality Bowl', elevM: 2167, x: sepReal.x, z: sepReal.z, heading: -2.04 },
    { name: 'Top of Stoke', elevM: 2225, x: stokeTop.x - 16, z: stokeTop.z - 8, heading: -1.25 },
    { name: 'Montana Bowl Chutes', elevM: 2240, x: montana.x, z: montana.z, heading: -0.28 },
    { name: 'Mackenzie Outpost', elevM: 1690, x: outpost.x - 6, z: outpost.z + 4, heading: -1.35 },
    { name: 'Revelation Lodge', elevM: 790, x: midStn.x - 6, z: midStn.z + 3, heading: -1.45 },
    { name: 'Village Base', elevM: 512, x: village.x + 8, z: village.z + 2, heading: -1.47 },
  ];

  dropMenuEl.innerHTML = '';
  for (const dp of dropPoints) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drop-item';
    btn.innerHTML = `<span>${dp.name}</span><span class="drop-elev">${dp.elevM.toLocaleString()} m</span>`;
    btn.addEventListener('click', () => {
      explorer.spawnAt(dp.x, dp.z, dp.heading);
      dropMenuEl.classList.add('hidden');
      showToast(`Dropped in at ${dp.name} (${dp.elevM.toLocaleString()} m)`);
    });
    dropMenuEl.appendChild(btn);
  }

  return [
    {
      kicker: '01  /  THE MOUNTAIN',
      headline: 'Mount Mackenzie, 1:1 Real Scale',
      meta: '50.958°N 118.163°W  •  Unblurred NRCan CDEM + 117 OSM Runs  •  1,713 m Vert',
      caption: 'DRAG TO ORBIT  •  SCROLL TO ZOOM  •  1:1 ARCHITECTURAL TOPOGRAPHIC RELIEF',
      pos: new THREE.Vector3(-1010, 755, 645),
      target: new THREE.Vector3(6, 20, 8),
      fov: 30,
      overview: true,
    },
    {
      kicker: '02  /  THE CHUTES',
      headline: 'Sub Peak & North Bowl Couloirs',
      meta: 'Powder Assault · Discipline · Drop In · Sweet Spot · Fractured Granite Buttresses',
      caption: 'SKIABLE ALPINE CHUTES  •  CARVED THROUGH ANGULAR SELKIRK ROCK BANDS',
      pos: new THREE.Vector3(northChutes.x - 58, northChutes.y + 42, northChutes.z - 88),
      target: new THREE.Vector3(subPeak.x + 18, subPeak.y - 12, subPeak.z - 16),
      fov: 28,
      overview: false,
    },
    {
      kicker: '03  /  THE RIDERS',
      headline: 'Skiers & Snowboarders in Motion',
      meta: '64 Live Autonomous Riders  •  Corduroy Micro-Relief  •  18 Chute Lines',
      caption: 'OBLIQUE TELEPHOTO TRACKING SHOT  •  DRAG ANYTIME TO ORBIT',
      trackRiderIndex: 0,
      fov: 24,
      overview: false,
    },
    {
      kicker: '04  /  THE LODGE',
      headline: 'Mackenzie Outpost, 1,690 m',
      meta: 'Warm Cedar & Glass Curtain Wall  •  Alpine Sun Deck  •  Patrol Beacon',
      caption: 'ARCHITECTURAL CLOSE-UP  •  REAL OSM BUILDING FOOTPRINT',
      pos: new THREE.Vector3(outpost.x - 16, outpost.y + 5.8, outpost.z + 18),
      target: new THREE.Vector3(outpost.x - 2.2, outpost.y + 1.0, outpost.z + 2.2),
      fov: 28,
      overview: false,
    },
    {
      kicker: '05  /  THE LOOP',
      headline: 'Revelation Gondola Transfer',
      meta: 'Continuous Two-Stage Loop  •  Village 512 m → Midstation 790 m → Outpost 1,690 m',
      caption: 'GLASS STATION ARCHITECTURE  •  7 REAL OSM AERIALWAYS',
      pos: new THREE.Vector3(midStn.x - 24, midStn.y + 13, midStn.z + 22),
      target: new THREE.Vector3(midStn.x + 1, midStn.y + 1.0, midStn.z - 1),
      fov: 28,
      overview: false,
    },
    {
      kicker: '06  /  NORTH BOWL',
      headline: 'The Ripper & Alpine Cirques',
      meta: 'Sub Peak 2,340 m  •  Mount Mackenzie 2,456 m  •  Greely & South Bowls',
      caption: 'HIGH-ALPINE PERSPECTIVE  •  REAL NRCAN ELEVATION PROFILE',
      pos: new THREE.Vector3(southBowl.x + 130, southBowl.y + 110, southBowl.z + 185),
      target: new THREE.Vector3(subPeak.x + 28, subPeak.y - 16, subPeak.z + 22),
      fov: 30,
      overview: false,
    },
    {
      kicker: '07  /  SKI EXPLORE',
      headline: 'Ski the Real Chutes & Bowls',
      meta: 'Carve & Skid Physics  •  Carved Snow Tracks  •  Cold-Smoke Powder Spray',
      caption: 'A/D CARVE  •  W/SHIFT TUCK  •  S SKID/BRAKE  •  HOLD SPACE JUMP  •  R DROP-IN',
      skiMode: true,
      fov: 45,
      overview: false,
    },
  ];
}

function selectChapter(idx, instant = false) {
  activeChapter = idx;
  const ch = chapters[idx];
  if (!ch) return;

  chapterKickerEl.textContent = ch.kicker;
  chapterHeadlineEl.textContent = ch.headline;
  chapterMetaEl.textContent = ch.meta;
  footerCaptionEl.textContent = ch.caption;

  document.querySelectorAll('.chap-btn').forEach((b, i) => b.classList.toggle('active', i === idx));
  document.querySelectorAll('#progress-dashes i').forEach((d, i) => d.classList.toggle('active', i === idx));

  const isSki = Boolean(ch.skiMode);
  skiTelemetryEl.classList.toggle('hidden', !isSki);
  dropWrapEl.classList.toggle('hidden', !isSki);
  if (!isSki) {
    liftPromptEl.classList.add('hidden');
    dropMenuEl.classList.add('hidden');
    if (jumpChargeBarEl) jumpChargeBarEl.classList.add('hidden');
  }

  controls.enabled = !isSki;
  atmosphere.setOverviewFraming(Boolean(ch.overview));

  if (isSki) {
    camTween = null;
    camera.fov = ch.fov;
    camera.updateProjectionMatrix();
    const dp = dropPoints[0];
    explorer.spawnAt(dp.x, dp.z, dp.heading);
    showToast(`Dropped in: ${dp.name} (${dp.elevM.toLocaleString()} m) — Press R for more chutes!`);
  } else if (ch.trackRiderIndex !== undefined) {
    camTween = null;
    camera.fov = ch.fov;
    camera.updateProjectionMatrix();
    const r = autonomousRiders.riders[ch.trackRiderIndex];
    if (r) {
      const target = r.pos.clone();
      const pos = new THREE.Vector3(target.x - 13, target.y + 9.5, target.z + 13);
      if (instant) {
        camera.position.copy(pos);
        controls.target.copy(target);
      } else {
        flyTo(pos, target, ch.fov, 950);
      }
    }
  } else if (ch.pos && ch.target) {
    if (instant) {
      camera.position.copy(ch.pos);
      controls.target.copy(ch.target);
      camera.fov = ch.fov;
      camera.updateProjectionMatrix();
      controls.update();
    } else {
      flyTo(ch.pos, ch.target, ch.fov, 1150);
    }
  }
}

function bindResortUI() {
  document.querySelectorAll('.chap-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectChapter(parseInt(btn.dataset.chap, 10)));
  });

  renderer.domElement.addEventListener('pointerdown', () => {
    camTween = null;
  });

  const btnTrails = document.getElementById('btn-trails');
  btnTrails.addEventListener('click', () => {
    trailsOverlayOn = !trailsOverlayOn;
    infra.setTrailOverlayVisible(trailsOverlayOn);
    btnTrails.classList.toggle('active', trailsOverlayOn);
    showToast(trailsOverlayOn ? 'Showing all 117 Real OSM Runs & Chutes' : 'Pure Miniature Snow View');
  });

  document.getElementById('btn-light').addEventListener('click', () => {
    lightIdx = (lightIdx + 1) % LIGHT_ORDER.length;
    const label = atmosphere.applyMode(LIGHT_ORDER[lightIdx]);
    document.getElementById('light-label').textContent = label;
  });

  document.getElementById('btn-drop').addEventListener('click', (e) => {
    e.stopPropagation();
    dropMenuEl.classList.toggle('hidden');
  });
  window.addEventListener('click', () => dropMenuEl.classList.add('hidden'));

  document.getElementById('btn-export').addEventListener('click', () => {
    showToast('Packaging 1:1 revelstoke-diorama.glb...', 2600);
    const exporter = new GLTFExporter();
    exporter.parse(
      resortRoot,
      (res) => {
        const blob = new Blob([res], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'revelstoke-real-scale-diorama.glb';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`Exported revelstoke-real-scale-diorama.glb (${(blob.size / 1048576).toFixed(1)} MB)`);
      },
      (err) => console.error('GLB export failed:', err),
      { binary: true, onlyVisible: true }
    );
  });

  window.addEventListener('keydown', (e) => {
    if (!isResortActive) return;
    if (e.code === 'KeyE' && !e.repeat && activeChapter === 6) {
      if (nearbyLift && !explorer.state.ridingLift) {
        explorer.startLiftRide(nearbyLift);
        liftPromptEl.classList.add('hidden');
      }
    } else if (e.code === 'KeyR' && !e.repeat && activeChapter === 6) {
      dropMenuEl.classList.toggle('hidden');
    } else if (e.key >= '1' && e.key <= '7' && !e.repeat) {
      selectChapter(parseInt(e.key, 10) - 1);
    }
  });
}

function animateResort(now) {
  if (!isResortActive) {
    resortRafId = null;
    return;
  }
  resortRafId = requestAnimationFrame(animateResort);
  const dt = Math.max(0, Math.min(0.05, (now - prevTime) / 1000));
  prevTime = now;

  infra.update(dt);
  atmosphere.update(dt);
  autonomousRiders.update(dt);
  explorer.update(dt, activeChapter === 6);

  if (activeChapter === 6) {
    const s = explorer.state;
    const spdNorm = THREE.MathUtils.clamp(s.speedKmh / 95, 0, 1);

    // Cold Smoke dynamic chase camera: subtle speed FOV kick, banked carving roll, slope look-ahead!
    const targetFov = s.ridingLift ? 44 : THREE.MathUtils.lerp(44, 54, spdNorm * spdNorm);
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 4.5));
      camera.updateProjectionMatrix();
    }

    const followDist = s.ridingLift ? 18 : THREE.MathUtils.lerp(8.6, 7.6, spdNorm);
    const followH = s.ridingLift ? 8.5 : THREE.MathUtils.lerp(4.4, 3.8, spdNorm);
    const leftX = Math.cos(s.heading);
    const leftZ = -Math.sin(s.heading);
    // Swing subtly to the outside of a hard carve so your carved tracks & cold-smoke plume frame cinematically!
    const carveOffset = s.ridingLift ? 0 : -s.lean * 2.2;
    const cx = s.x - Math.sin(s.heading) * followDist + leftX * carveOffset;
    const cz = s.z - Math.cos(s.heading) * followDist + leftZ * carveOffset;
    const cy = Math.max(getElevation(cx, cz) + 2.2, s.y + followH);

    // Cold Smoke slope-aware framing: follow terrain pitch ahead so the skier sits cleanly at ~58% height
    // (well ABOVE the bottom HUD pills!) with skis, spray, and trailing dual carved tracks in full view!
    const lookAhead = s.ridingLift ? 10.0 : 5.2;
    const lx = s.x + Math.sin(s.heading) * lookAhead;
    const lz = s.z + Math.cos(s.heading) * lookAhead;
    const groundAhead = getElevation(lx, lz);
    const ly = s.ridingLift ? s.y + 0.8 : Math.min(s.y - 0.15, groundAhead + 0.55);

    smoothCam.set(cx, cy, cz);
    smoothLook.set(lx, ly, lz);
    camera.position.lerp(smoothCam, Math.min(1, dt * 7.0));
    controls.target.lerp(smoothLook, Math.min(1, dt * 9.5));
    camera.lookAt(controls.target);

    // Subtle banked camera roll INTO hard carves (Cold Smoke feel!)
    const targetRoll = s.ridingLift ? 0 : THREE.MathUtils.clamp(s.lean * 0.05, -0.05, 0.05);
    camera.rotateZ(targetRoll);

    // Responsive jump charge meter (updates every frame while holding Space!)
    if (jumpChargeBarEl && jumpChargeFillEl) {
      const showCharge = s.charge > 0.02;
      jumpChargeBarEl.classList.toggle('hidden', !showCharge);
      if (showCharge) jumpChargeFillEl.style.width = `${Math.round(s.charge * 100)}%`;
    }

    hudAccum += dt;
    if (hudAccum > 0.10) {
      hudAccum = 0;
      skiSpeedEl.textContent = s.speedKmh;
      skiElevEl.textContent = Math.max(480, Math.round(getRealElevMeters(s.x, s.z))).toLocaleString();
      const nearest = getNearestPiste(s.x, s.z);
      skiRunEl.textContent = s.ridingLift
        ? `Riding ${s.ridingLift.lift.name}`
        : nearest
        ? nearest.name
        : 'Alpine Powder';
      if (skiSurfaceEl) skiSurfaceEl.textContent = s.surface || 'Alpine Powder';

      nearbyLift = !s.ridingLift ? infra.findNearbyLift(s.x, s.z, 10) : null;
      if (nearbyLift) {
        liftPromptText.textContent = `Ride ${nearbyLift.name} → ${nearbyLift.endElevM.toLocaleString()} m`;
        liftPromptEl.classList.remove('hidden');
      } else {
        liftPromptEl.classList.add('hidden');
      }
    }
  } else {
    if (camTween) {
      const t = Math.min(1, (now - camTween.startTime) / camTween.duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(camTween.startPos, camTween.endPos, ease);
      controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, ease);
      camera.fov = THREE.MathUtils.lerp(camTween.startFov, camTween.endFov, ease);
      camera.updateProjectionMatrix();
      if (t >= 1) camTween = null;
    } else if (activeChapter === 2 && autonomousRiders.riders[0]) {
      const r = autonomousRiders.riders[0];
      const desiredT = r.pos;
      const desiredP = new THREE.Vector3(desiredT.x - 13, desiredT.y + 9.5, desiredT.z + 13);
      if (r.justWrapped) {
        camera.position.copy(desiredP);
        controls.target.copy(desiredT);
      } else {
        camera.position.lerp(desiredP, Math.min(1, dt * 3.5));
        controls.target.lerp(desiredT, Math.min(1, dt * 5.0));
      }
    }
    controls.update();
  }

  renderer.render(scene, camera);
}

function startResortLoop() {
  if (!resortInitialized || resortRafId) return;
  prevTime = performance.now();
  resortRafId = requestAnimationFrame(animateResort);
}

function stopResortLoop() {
  if (resortRafId) {
    cancelAnimationFrame(resortRafId);
    resortRafId = null;
  }
}

async function ensureRevelstokeInitialized() {
  if (resortInitialized) return;
  if (resortInitPromise) return resortInitPromise;

  resortInitPromise = (async () => {
    const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

    loadingScreen.classList.remove('hidden', 'fade-out');
    loadingFill.style.width = '18%';
    loadingSub.textContent = 'Loading unblurred 513×417 NRCan CDEM & 117 OSM runs...';

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.5, 4200);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 12;
    controls.maxDistance = 1650;
    controls.maxPolarAngle = Math.PI * 0.485;

    resortRoot = new THREE.Group();
    resortRoot.name = 'RevelstokeMountainResortRealScale';
    scene.add(resortRoot);

    const { keyCoords, buildingFootprints } = await loadRevelstokeWorldData();

    loadingFill.style.width = '48%';
    loadingSub.textContent = 'Sculpting continuous Mount Mackenzie bedrock, snow blanket & skiable chutes...';
    await nextFrame();
    terrain = createTerrain();
    resortRoot.add(terrain.group);

    loadingFill.style.width = '74%';
    loadingSub.textContent = 'Planting snow-laden spruce forest along real cut runs...';
    await nextFrame();
    forest = createForest();
    resortRoot.add(forest.mesh);

    loadingFill.style.width = '88%';
    loadingSub.textContent = 'Building 7 real lifts, timber-glass chalets & safety fences...';
    await nextFrame();
    infra = createResortInfrastructure(keyCoords, buildingFootprints);
    resortRoot.add(infra.group);

    atmosphere = createAtmosphere(scene, renderer, (glow) => infra.setNightGlow(glow));

    loadingFill.style.width = '98%';
    loadingSub.textContent = 'Launching 64 downhill skiers & chute riders...';
    await nextFrame();
    autonomousRiders = createAutonomousRiders(scene);
    explorer = createPlayableExplorer(scene, forest.treePositions, [], (ev) => {
      if (ev.type === 'liftStart') showToast(`Riding ${ev.lift.name} → ${ev.lift.endElevM.toLocaleString()} m`);
      if (ev.type === 'liftFinish') showToast(`Arrived at top of ${ev.lift.name}`);
    });

    chapters = buildEditorialChapters(keyCoords);
    bindResortUI();
    selectChapter(0, true);

    resortInitialized = true;

    Object.assign(window.__REVELSTOKE__, {
      scene,
      camera,
      controls,
      selectChapter,
      treeCount: forest.count,
      riderCount: autonomousRiders.riders.length,
      applyLight: (m) => atmosphere.applyMode(m),
    });

    loadingFill.style.width = '100%';
    loadingScreen.classList.add('fade-out');
    setTimeout(() => loadingScreen.classList.add('hidden'), 450);
  })();

  return resortInitPromise;
}

// ============================================================================
// App Router: World Ski Atlas Home <-> Revelstoke 3D Resort
// ============================================================================
const homeMap = createWorldMapHome(homeViewEl, {
  onEnterResort: (resort) => {
    enterResort(resort.id, true);
  },
});

async function enterResort(resortId = 'revelstoke', pushHash = true) {
  if (resortId !== 'revelstoke') return;

  if (pushHash && window.location.hash !== '#revelstoke') {
    window.location.hash = 'revelstoke';
  }

  document.title = 'Revelstoke — 1:1 3D Miniature Ski Resort | Winter Studies';
  homeViewEl.classList.add('hidden');
  resortViewEl.classList.remove('hidden');

  await ensureRevelstokeInitialized();

  // Restore user's chosen lighting theme (e.g. Blue Hour dark mode) when re-entering
  if (atmosphere) {
    atmosphere.applyMode(LIGHT_ORDER[lightIdx]);
  }
  if (renderer && camera) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  isResortActive = true;
  startResortLoop();
}

function exitToWorldMap(pushHash = true) {
  isResortActive = false;
  stopResortLoop();

  if (pushHash && window.location.hash) {
    history.pushState(null, '', window.location.pathname + window.location.search);
  }

  document.title = 'Winter Studies — 3D World Ski Atlas';
  document.body.classList.remove('dark-theme');
  resortViewEl.classList.add('hidden');
  homeMap.resetCameraImmediate();
  homeViewEl.classList.remove('hidden', 'entering-resort');
}

btnBackHome.addEventListener('click', () => exitToWorldMap(true));

window.addEventListener('hashchange', () => {
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hash === 'revelstoke') {
    if (!isResortActive) enterResort('revelstoke', false);
  } else if (isResortActive) {
    exitToWorldMap(false);
  }
});

window.addEventListener('resize', () => {
  if (!resortInitialized || !camera || !renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.__REVELSTOKE__ = {
  homeMap,
  enterResort,
  exitToWorldMap,
};

// Route initial load based on URL hash (default: World Map Home Page!)
if (window.location.hash.replace(/^#/, '').toLowerCase() === 'revelstoke') {
  enterResort('revelstoke', false);
} else {
  homeViewEl.classList.remove('hidden');
  resortViewEl.classList.add('hidden');
}
