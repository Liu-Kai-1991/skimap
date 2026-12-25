import * as THREE from 'three';
import {
  BLOCK_D,
  BLOCK_W,
  getChuteInfo,
  getElevation,
  getGroomedFactor,
  getGroomedInfo,
  getLiftLineFactor,
  getMogulFactor,
  getPisteFactor,
  getRealElevMeters,
  getRoadFactor,
  getSlopeDegrees,
  getTerrainNormal,
  getWorldData,
  isInsideBlock,
  isNearBuilding,
  metersToWorldXZ,
  registerTerrainMeshGrid,
} from './worldData.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

// ============================================================================
// High-Resolution Semantic Data-Mask + Fallback Albedo Texture Baker (1536x1184)
// maskTex:   R = ski run/piste | G = chute floor | B = road | A = couloir wall
// detailTex: R = mogul intensity (lift lines + less-popular runs)
//            G = aerial lift-line rocky corridor
//            B = popular groomed corduroy highway
// ============================================================================
function buildFeatureAndFallbackTextures() {
  const texW = 1536;
  const texH = 1184;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = texW;
  maskCanvas.height = texH;
  const mCtx = maskCanvas.getContext('2d');
  const mImg = mCtx.createImageData(texW, texH);
  const mData = mImg.data;

  const detailCanvas = document.createElement('canvas');
  detailCanvas.width = texW;
  detailCanvas.height = texH;
  const dCtx = detailCanvas.getContext('2d');
  const dImg = dCtx.createImageData(texW, texH);
  const dData = dImg.data;

  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = texW;
  fallbackCanvas.height = texH;
  const fCtx = fallbackCanvas.getContext('2d');
  const fImg = fCtx.createImageData(texW, texH);
  const fData = fImg.data;

  const halfW = BLOCK_W / 2;
  const halfD = BLOCK_D / 2;
  const eps = 1.0;

  for (let py = 0; py < texH; py++) {
    const wz = (py / (texH - 1)) * BLOCK_D - halfD;
    for (let px = 0; px < texW; px++) {
      const wx = (px / (texW - 1)) * BLOCK_W - halfW;
      const idx = (py * texW + px) * 4;

      const elevM = getRealElevMeters(wx, wz);
      const piste = getPisteFactor(wx, wz);
      const road = getRoadFactor(wx, wz);
      const ci = elevM > 1840 ? getChuteInfo(wx, wz) : { insideChute: 0, nearWall: 0 };
      const liftF = piste > 0.01 ? getLiftLineFactor(wx, wz) : 0;
      const mogulF = piste > 0.01 ? getMogulFactor(wx, wz) : 0;
      const gInfo = piste > 0.01 ? getGroomedInfo(wx, wz) : { factor: 0, crossDist: 0 };
      const groomedF = gInfo.factor;

      // Pack exact semantic masks for infinite-resolution GPU fragment shader!
      mData[idx] = clamp(Math.round(piste * 255), 0, 255);
      mData[idx + 1] = clamp(Math.round(ci.insideChute * 255), 0, 255);
      mData[idx + 2] = clamp(Math.round(road * 255), 0, 255);
      mData[idx + 3] = clamp(Math.round(ci.nearWall * 255), 0, 255);

      dData[idx] = clamp(Math.round(mogulF * 255), 0, 255);
      dData[idx + 1] = clamp(Math.round(liftF * 255), 0, 255);
      dData[idx + 2] = clamp(Math.round(groomedF * 255), 0, 255);
      // Pack signed cross-trail distance (±3.5 world units = ±35 real meters) into A for snowcat corduroy lanes!
      dData[idx + 3] = clamp(Math.round((gInfo.crossDist / 7.0 + 0.5) * 255), 0, 255);

      // Clean baked fallback albedo for .GLB export (snow covering sharp dark rock!)
      const hL = getElevation(wx - eps, wz);
      const hR = getElevation(wx + eps, wz);
      const hD = getElevation(wx, wz - eps);
      const hU = getElevation(wx, wz + eps);
      const ny = (2 * eps) / (Math.hypot(hL - hR, 2 * eps, hD - hU) || 1);
      const slopeDeg = Math.acos(clamp(ny, -1, 1)) * (180 / Math.PI);

      let r = 243, g = 247, b = 252;
      const rockStart = elevM > 1920 ? 32 : 41;
      const rockMix = smoothstep((slopeDeg - rockStart) / 8) * (1 - ci.insideChute * 0.95);
      r = lerp(r, 58, rockMix);
      g = lerp(g, 66, rockMix);
      b = lerp(b, 78, rockMix);

      if (road > 0.05) {
        r = lerp(r, 38, road * 0.92);
        g = lerp(g, 44, road * 0.92);
        b = lerp(b, 53, road * 0.92);
      }

      fData[idx] = clamp(Math.round(r), 0, 255);
      fData[idx + 1] = clamp(Math.round(g), 0, 255);
      fData[idx + 2] = clamp(Math.round(b), 0, 255);
      fData[idx + 3] = 255;
    }
  }

  mCtx.putImageData(mImg, 0, 0);
  dCtx.putImageData(dImg, 0, 0);
  fCtx.putImageData(fImg, 0, 0);

  const maskTex = new THREE.CanvasTexture(maskCanvas);
  maskTex.minFilter = THREE.LinearFilter;
  maskTex.magFilter = THREE.LinearFilter;
  maskTex.anisotropy = 4;

  const detailTex = new THREE.CanvasTexture(detailCanvas);
  detailTex.minFilter = THREE.LinearFilter;
  detailTex.magFilter = THREE.LinearFilter;
  detailTex.anisotropy = 4;

  const fallbackTex = new THREE.CanvasTexture(fallbackCanvas);
  fallbackTex.colorSpace = THREE.SRGBColorSpace;
  fallbackTex.anisotropy = 8;

  return { maskTex, detailTex, fallbackTex };
}

// ============================================================================
// Per-Pixel GPU Snow-Over-Sharp-Bedrock + Realistic Mogul Field PBR Material
// - Crisp, faceted, sharply fractured Selkirk granite bedrock under snow
// - Lift-line sharp protruding rock outcrops & wind-scoured scree ribs
// - Domain-warped 3D cellular mogul bump fields on lift lines & ungroomed runs
// - Silky smooth corduroy on popular groomed cruisers
// ============================================================================
function createSnowOverRockMaterial(maskTex, detailTex, fallbackTex) {
  const mat = new THREE.MeshStandardMaterial({
    map: fallbackTex,
    roughness: 0.82,
    metalness: 0.02,
  });

  const sunDirUniform = { value: new THREE.Vector3(-360, 158, 225).normalize() };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMaskTex = { value: maskTex };
    shader.uniforms.uDetailTex = { value: detailTex };
    shader.uniforms.uSunDir = sunDirUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        varying vec2 vMaskUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        vMaskUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMaskTex;
        uniform sampler2D uDetailTex;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        varying vec2 vMaskUv;

        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        vec2 hash22(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.xx + p3.yz) * p3.zy);
        }

        float vnoise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          vec3 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(
              mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), u.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x),
              u.y
            ),
            mix(
              mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x),
              u.y
            ),
            u.z
          );
        }

        float fbm3(vec3 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise3(p);
            p = p * 2.08 + vec3(7.3, 13.1, 5.7);
            a *= 0.48;
          }
          return v;
        }

        // Sharp knife-edged rock ridge & angular fracture noise (higher exponent -> sharper crags!)
        float sharpRidged3(vec3 p) {
          float v = 0.0;
          float a = 0.58;
          for (int i = 0; i < 3; i++) {
            float n = 1.0 - abs(vnoise3(p) * 2.0 - 1.0);
            v += n * n * n * a;
            p = p * 2.24 + vec3(4.1, 9.7, 2.3);
            a *= 0.46;
          }
          return v;
        }

        // Sharp directional fracture crevices (anisotropic granite jointing — ZERO cobblestone/mud web!)
        float graniteJoint3(vec3 p) {
          float n1 = 1.0 - abs(vnoise3(p) * 2.0 - 1.0);
          float n2 = 1.0 - abs(vnoise3(p * 2.18 + vec3(6.3, 2.7, 11.4)) * 2.0 - 1.0);
          return pow(n1, 2.6) * 0.65 + pow(n2, 3.0) * 0.35;
        }

        // Soft world-space multi-scale snow trough undulation (constant world axes — ZERO striation!)
        // Complements our real 3D instanced snow moguls seamlessly on lift lines & ungroomed runs.
        vec2 softMogulUnderlay(vec2 xz) {
          vec2 warp = vec2(
            vnoise3(vec3(xz * 0.18, 1.7)) - 0.5,
            vnoise3(vec3(xz * 0.18, 6.3)) - 0.5
          ) * 0.85;
          vec2 p = xz * 0.85 + warp;
          float n1 = vnoise3(vec3(p, 2.4));
          float n2 = vnoise3(vec3(p * 1.65 + vec2(3.1, -4.7), 8.2));
          float h = n1 * 0.65 + n2 * 0.35;
          float dome = smoothstep(0.32, 0.76, h);
          float trough = 1.0 - smoothstep(0.22, 0.55, h);
          return vec2(dome, trough);
        }

        // Cold Smoke inspired multi-scale wind-sculpted snow drifts & sastrugi micro-ripples!
        // Evaluated in constant world XZ axes (ZERO striation bugs) and planed off on groomed corduroy runs.
        float snowWindRelief(vec2 xz) {
          // Broad wind-worked snow pillows (~14 u scale)
          vec2 driftP = vec2(xz.x * 0.14 + xz.y * 0.06, xz.y * 0.22 - xz.x * 0.09);
          float drift = vnoise3(vec3(driftP, 4.1)) * 0.65 + vnoise3(vec3(driftP * 2.1 + vec2(3.7, -2.1), 9.4)) * 0.35;
          // Finer wandering wind ripples (~1.8 u scale, softly masked in natural patches)
          vec2 ripWarp = vec2(
            vnoise3(vec3(xz * 0.22, 1.9)) - 0.5,
            vnoise3(vec3(xz * 0.22, 7.5)) - 0.5
          ) * 1.4;
          float ph = (xz.x * 0.42 + xz.y * 0.78) + ripWarp.x * 1.8;
          float rip = sin(ph * 2.6) * 0.5 + 0.5;
          float ripPatch = smoothstep(0.32, 0.72, vnoise3(vec3(xz * 0.11 + ripWarp * 0.3, 12.3)));
          return drift * 0.68 + rip * ripPatch * 0.32;
        }

        // Cold Smoke inspired soft pinpoint ice-crystal snow sparkle (Wang & Bowles 2016)
        // Gives sunlit winter snow crisp micro-glints up close without flickering or harsh pixel flashes!
        float snowSparkle(vec3 wp, vec3 N, vec3 V, vec3 sunL, float dist) {
          float nearFade = 1.0 - smoothstep(16.0, 96.0, dist);
          if (nearFade <= 0.001) return 0.0;
          vec3 cell = floor(wp * 4.8);
          vec3 rnd = vec3(
            hash31(cell + vec3(1.7, 3.1, 7.3)),
            hash31(cell + vec3(9.2, 5.4, 2.1)),
            hash31(cell + vec3(4.8, 11.3, 6.7))
          );
          vec3 flakeN = normalize(N + (rnd - 0.5) * 1.35);
          vec3 H = normalize(V + sunL);
          float flash = pow(max(dot(flakeN, H), 0.0), 88.0);
          return flash * nearFade * smoothstep(0.56, 0.96, rnd.x);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        vec4 mData = texture2D(uMaskTex, vMaskUv);
        float pisteMask = mData.r;
        float chuteMask = mData.g;
        float roadMask  = mData.b;
        float wallMask  = mData.a;

        vec4 dData = texture2D(uDetailTex, vMaskUv);
        float mogulMask   = dData.r;
        float liftMask    = dData.g;
        float groomedMask = dData.b;
        // Signed cross-trail distance in real meters (-35 m .. +35 m across each groomed OSM ski run!)
        float crossMeters = (dData.a - 0.5) * 70.0;
        float camDist = length(cameraPosition - vWorldPos);
        vec3 viewDirW = normalize(cameraPosition - vWorldPos);

        vec3 geoNorm = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
        vec3 smoothNorm = normalize(vWorldNorm);
        if (geoNorm.y < 0.0) geoNorm = -geoNorm;

        float slopeY = smoothNorm.y;
        float elevM = 465.0 + vWorldPos.y * 10.0;

        // 1. SHARP DIRECTIONAL SELKIRK GRANITE BEDROCK (tectonic jointing, crisp angular cleavage — ZERO cobblestone rings!)
        vec3 rockWarp = vec3(
          fbm3(vWorldPos * 0.065 + vec3(3.1, 1.7, 8.4)),
          fbm3(vWorldPos * 0.065 + vec3(11.3, 6.2, 2.9)),
          fbm3(vWorldPos * 0.065 + vec3(5.8, 9.4, 14.1))
        );
        // Two non-orthogonal geological cleavage directions (tilted granite bedding + steep dihedral cross-joints!)
        vec3 jointCoordA = vec3(
          vWorldPos.x * 0.19 + vWorldPos.y * 0.14,
          vWorldPos.y * 0.34 - vWorldPos.x * 0.11,
          vWorldPos.z * 0.19
        ) + rockWarp * 1.15;
        vec3 jointCoordB = vec3(
          vWorldPos.x * 0.34 - vWorldPos.z * 0.24,
          vWorldPos.y * 0.22 + vWorldPos.z * 0.16,
          vWorldPos.z * 0.34 + vWorldPos.x * 0.24
        ) + rockWarp * 0.85;

        float rockMacro = fbm3(vWorldPos * 0.13 + rockWarp * 1.35);
        float jointA = graniteJoint3(jointCoordA);
        float jointB = graniteJoint3(jointCoordB);
        float fineShard = sharpRidged3(vWorldPos * 0.88 + rockWarp * 0.72);

        // Chiseled angular planar heightfield: sharp rock ridges & stepped tectonic blocks
        float rockMicroHeight = jointA * 0.42 + jointB * 0.34 + fineShard * 0.24;

        vec3 rockCrevice = vec3(0.11, 0.135, 0.175);
        vec3 rockDark    = vec3(0.20, 0.235, 0.285);
        vec3 rockMid     = vec3(0.34, 0.385, 0.445);
        vec3 rockLight   = vec3(0.55, 0.60, 0.66);

        // Natural weathered Canadian Selkirk granite tonal variation across broad rock slabs
        vec3 bedrockCol = mix(rockDark, rockMid, smoothstep(0.22, 0.78, rockMacro));
        // Sharp bright quartz/granite facets catching winter sun along angular fracture ridges
        bedrockCol = mix(bedrockCol, rockLight, smoothstep(0.45, 0.86, jointA * 0.55 + fineShard * 0.45) * 0.52);
        // Deep dark shadowed tectonic cracks & vertical dihedral crevices
        float creviceShadow = smoothstep(0.06, 0.58, jointB * 0.6 + jointA * 0.4);
        bedrockCol = mix(rockCrevice, bedrockCol, mix(0.48, 1.0, creviceShadow));

        // 2. CRISP SNOW-COVERING-SHARP-BEDROCK!
        float windDrift = (fbm3(vWorldPos * 0.055 + vec3(2.4, 0.0, 5.1)) - 0.5) * 0.13;
        float fineDrift = (fbm3(vWorldPos * 0.24) - 0.5) * 0.045;
        float highAlpineFactor = smoothstep(1820.0, 2100.0, elevM);

        float snowThreshold = mix(0.70, 0.79, highAlpineFactor) + wallMask * 0.058;
        float liftSteep = smoothstep(0.90, 0.78, slopeY) * smoothstep(900.0, 1450.0, elevM);
        float liftJagged = sharpRidged3(vWorldPos * 0.42 + rockWarp * 0.8);
        float liftRockBreak = liftMask * liftSteep * smoothstep(0.45, 0.72, liftJagged) * 0.28;

        float effectiveFlatness =
          slopeY + windDrift + fineDrift + chuteMask * 0.28 + groomedMask * 0.22 + pisteMask * 0.10
          - liftRockBreak;

        // Crisp organic snow-break line where thick white snow meets sharp angular granite!
        float snowCover = smoothstep(snowThreshold - 0.018, snowThreshold + 0.014, effectiveFlatness);

        // Natural snow caught cleanly on flatter stepped granite ledges (ZERO mud-crack bleed!)
        float pocketSnow = smoothstep(0.64, 0.85, rockMacro + windDrift * 1.1) * smoothstep(0.55, 0.79, slopeY) * 0.48;
        snowCover = clamp(max(snowCover, pocketSnow), 0.0, 1.0);

        // 3. SOFT WORLD-SPACE MOGUL TROUGH UNDERLAY (pairs with real 3D instanced snow moguls!)
        float mogulSlopeMask = smoothstep(0.985, 0.945, slopeY) * smoothstep(0.60, 0.78, slopeY);
        float baseMogul = clamp(mogulMask * (1.0 - groomedMask * 0.98), 0.0, 1.0);
        float activeMogul = baseMogul * mogulSlopeMask * snowCover * (1.0 - roadMask);

        vec2 mf = activeMogul > 0.005 ? softMogulUnderlay(vWorldPos.xz) : vec2(0.0);
        float mogulDome = mf.x * activeMogul;
        float mogulTrough = mf.y * activeMogul;

        // 4. ALABASTER SNOW + COLD-SMOKE GROOMED CORDUROY LANES + WIND DRIFT RELIEF + SOFT MOGUL TROUGH SHADING
        vec3 sunDirW = normalize(uSunDir);
        float snowMicro = fbm3(vWorldPos * 0.26) - 0.5;
        float windH = snowWindRelief(vWorldPos.xz);
        // Subtle sunlit snow crest warmth vs cool glacial shadow hollows
        vec3 snowCol = vec3(0.942, 0.962, 0.988) + vec3(snowMicro * 0.022) + vec3((windH - 0.5) * 0.028);

        // Cold Smoke Groomed Trail Realism:
        // - Smooth 4.2 m snowcat grooming pass sheen running cleanly along every real OSM ski run
        //   (ZERO 8-bit quantization contour stepping!)
        // - Soft world-space micro-corduroy luster & defined pushed-snow trail edges!
        float crossFootprint = fwidth(crossMeters);
        float jumpGuard = 1.0 - smoothstep(1.2, 3.2, crossFootprint);
        float groomWeight = smoothstep(0.18, 0.72, groomedMask) * snowCover * (1.0 - roadMask) * jumpGuard;
        float groomHeight = 0.0;
        if (groomWeight > 0.01) {
          // Smooth periodic snowcat grooming pass variation (zero discontinuous floor/fract stairsteps!)
          float laneWave = sin(crossMeters * (6.283185 / 8.4));
          float laneFade = 1.0 - smoothstep(95.0, 260.0, camDist);
          snowCol *= 1.0 + laneWave * 0.022 * groomWeight * laneFade;

          // Gentle subtle groomer pass seam wave (wide & smooth so dFdx never draws harsh dark contour lines!)
          float seamAA = 1.0 - smoothstep(0.35, 1.25, crossFootprint);
          groomHeight = sin(crossMeters * (6.283185 / 4.2)) * 0.018 * seamAA * groomWeight;

          // Crisp cool-white packed corduroy tint along groomed highways + subtle pushed-snow shoulder rim
          float edgeBerm = smoothstep(0.12, 0.42, groomedMask) * (1.0 - smoothstep(0.55, 0.85, groomedMask));
          snowCol = mix(snowCol, vec3(0.895, 0.93, 0.975), edgeBerm * 0.22);
        }

        // Subtle pre-skied powder S-turn track hints inside high-alpine skiable chutes!
        if (chuteMask > 0.25 && snowCover > 0.5) {
          float chuteTrack = sin(vWorldPos.x * 1.45 + sin(vWorldPos.z * 0.65) * 2.2);
          float trackGroove = smoothstep(0.82, 0.98, abs(chuteTrack)) * smoothstep(0.25, 0.85, chuteMask);
          snowCol = mix(snowCol, vec3(0.875, 0.915, 0.965), trackGroove * 0.14);
        }

        // Soft cool-blue alpine trough depth under our real 3D snow moguls
        vec3 troughCol = vec3(0.865, 0.905, 0.955);
        vec3 crestCol  = vec3(0.985, 0.992, 1.0);
        snowCol = mix(snowCol, troughCol, mogulTrough * 0.22);
        snowCol = mix(snowCol, crestCol, mogulDome * 0.18);

        float belowTree = smoothstep(1900.0, 1740.0, elevM);
        float forestFloor = belowTree * (1.0 - pisteMask) * (1.0 - chuteMask) * snowCover;
        vec3 lowForestCol = vec3(0.63, 0.75, 0.67);
        vec3 highForestCol = vec3(0.82, 0.87, 0.93);
        vec3 forestSnowCol = mix(lowForestCol, highForestCol, smoothstep(680.0, 1580.0, elevM));
        snowCol = mix(snowCol, forestSnowCol, forestFloor * 0.40);

        float skiClean = clamp(max(groomedMask, chuteMask), 0.0, 1.0);
        snowCol = mix(snowCol, vec3(0.978, 0.988, 1.0), skiClean * 0.58);

        // Cold Smoke snow-crystal pinpoint sparkle, forward-scattered crust sheen & warm terminator rim!
        float sparkle = snowSparkle(vWorldPos, smoothNorm, viewDirW, sunDirW, camDist) * snowCover * (1.0 - roadMask);
        float nvSnow = max(dot(smoothNorm, viewDirW), 0.0);
        float ndlSnow = dot(smoothNorm, sunDirW);
        float fresSnow = pow(1.0 - nvSnow, 4.0);
        // Subtle forward-scattered golden-white grazing sheen along the sun path across winter crust!
        float sunForward = pow(clamp(dot(-viewDirW, sunDirW) * 0.5 + 0.5, 0.0, 1.0), 5.0);
        float crustSheen = fresSnow * (0.045 + 0.11 * sunForward) * snowCover * (1.0 + groomWeight * 0.45);
        // Subtle warm subsurface bleed right along snow shadow terminators (Cold Smoke optical touch!)
        float termBand = clamp(1.0 - abs(ndlSnow - 0.08) * 5.2, 0.0, 1.0) * snowCover * (1.0 - roadMask);
        snowCol += vec3(sparkle * 0.44 + crustSheen) + vec3(0.042, 0.024, 0.012) * termBand;

        vec3 finalCol = mix(bedrockCol, snowCol, snowCover);

        if (roadMask > 0.02) {
          vec3 roadCol = vec3(0.14, 0.165, 0.20);
          finalCol = mix(finalCol, roadCol, smoothstep(0.12, 0.72, roadMask) * 0.92);
        }

        diffuseColor.rgb = finalCol;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Packed groomed corduroy is smoother/glossier than deep matte off-piste powder!
        roughnessFactor = mix(0.92, mix(0.80, 0.62, groomWeight), snowCover);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Scale-invariant Mikkelsen surface-gradient bump mapping (works identically from 1,400u overview to 1u close-up!)
        vec3 dPosX = dFdx(vWorldPos);
        vec3 dPosY = dFdy(vWorldPos);
        vec3 r1 = cross(dPosY, smoothNorm);
        vec3 r2 = cross(smoothNorm, dPosX);
        float det = dot(dPosX, r1);
        float invDet = sign(det) / max(abs(det), 1e-6);

        // 1. Razor-sharp directional granite cleavage normals on EXPOSED BEDROCK!
        float dHdx = dFdx(rockMicroHeight);
        float dHdy = dFdy(rockMicroHeight);
        vec3 rockSurfGrad = (dHdx * r1 + dHdy * r2) * invDet;
        vec3 sharpRockBase = normalize(mix(smoothNorm, geoNorm, 0.62));
        vec3 rockDetailN = normalize(sharpRockBase - rockSurfGrad * 1.25);

        // 2. Crisp mogul underlay + Cold-Smoke wind-worked snow drifts + snowcat pass seams & corduroy micro-ribs!
        float dMdx = dFdx(mogulDome);
        float dMdy = dFdy(mogulDome);
        vec3 mogulSurfGrad = (dMdx * r1 + dMdy * r2) * invDet;
        float dGdx = dFdx(groomHeight);
        float dGdy = dFdy(groomHeight);
        vec3 groomSurfGrad = (dGdx * r1 + dGdy * r2) * invDet;
        float dWdx = dFdx(windH);
        float dWdy = dFdy(windH);
        vec3 windSurfGrad = (dWdx * r1 + dWdy * r2) * invDet;

        float pxWorld = length(dPosX);
        float mogulAA = 1.0 - smoothstep(0.32, 0.95, pxWorld);
        float windAA = (1.0 - smoothstep(0.28, 1.15, pxWorld)) * (1.0 - groomWeight * 0.88) * (1.0 - roadMask);
        float mogulBumpWeight = smoothstep(0.02, 0.16, activeMogul) * mogulAA * 0.075;
        vec3 snowDetailN = normalize(
          smoothNorm
          + vec3(snowMicro * 0.032, 0.0, snowMicro * 0.032) * (1.0 - groomWeight * 0.72)
          - windSurfGrad * (0.085 * windAA)
          - mogulSurfGrad * mogulBumpWeight
          - groomSurfGrad * 0.16
        );

        vec3 worldShadedN = normalize(mix(rockDetailN, snowDetailN, snowCover));
        normal = normalize((viewMatrix * vec4(worldShadedN, 0.0)).xyz);`
      );
  };

  mat.customProgramCacheKey = () => 'revelstoke-coldsmoke-trails-granite-v9';
  return { mat, sunDirUniform };
}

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

// ============================================================================
// Real 3D Sculpted Asymmetric Snow Moguls (InstancedMesh along Lift Lines & Less-Popular Routes)
// Casts genuine directional winter sun shadows & smooth periwinkle troughs — ZERO grid/striation!
// ============================================================================
function buildAsymmetricMogulGeometry() {
  const geo = new THREE.SphereGeometry(0.55, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0xf9fcff);
  const cSkirt = new THREE.Color(0xdce6f4);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const rHoriz = Math.hypot(x, z);
    const yNorm = clamp(y / 0.55, 0, 1);

    // Real ski mogul profile: broader across skier turns (X), steeper carved downhill face (+Z),
    // gentler wind-drifted snow shoulder uphill (-Z), and flared skirt blending flush into snow!
    x *= 1.18 + Math.sin(z * 5.0) * 0.08;
    z *= z > 0 ? 0.78 : 1.16;
    // Slight organic crest offset
    const crest = Math.pow(yNorm, 0.85) * 0.25;
    const skirtDrop = rHoriz > 0.42 ? -0.09 : -0.02;
    y = crest + skirtDrop;

    pos.setXYZ(i, x, y, z);

    tmp.copy(cSkirt).lerp(cTop, smoothstep((yNorm - 0.12) / 0.72));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// Real 3D Jagged Multi-Slab Fractured Selkirk Granite Crag Geometry
// Built from 3 intersecting, tilted, knife-edged tectonic granite slabs (NEVER a round blob
// or simple symmetrical cone!): sharp vertical downhill cleavage faces + crisp flat
// snow-draped top shelves & uphill snow-drift ramps that bury monolithically into the slope.
// ============================================================================
function buildSharpLiftOutcropGeometry() {
  const parts = [];

  // Helper: create one razor-edged fractured tectonic granite slab/fin
  function makeGraniteSlab({ w, h, d, tx, ty, tz, rx, ry, rz, shearZ, peakSkewX, seed }) {
    // 5-sided angular sheared prism -> crisp chiseled dihedral rock planes!
    const raw = new THREE.CylinderGeometry(0.18, 1.0, 1.0, 5, 2, false);
    const geo = raw.toNonIndexed();
    raw.dispose();

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i); // [-0.5 .. +0.5]
      let z = pos.getZ(i);

      const hNorm = clamp(y + 0.5, 0, 1);

      // Asymmetric jagged knife-edge crest: razor-thin along Z at top, flared & buried at base
      const topPinchZ = lerp(1.0, 0.28, Math.pow(hNorm, 1.2));
      const topPinchX = lerp(1.0, 0.42, Math.pow(hNorm, 0.9));

      // Sharp angular fracture cleavage offsets (deterministic per vertex!)
      const ang = Math.atan2(z, x);
      const cleave = Math.sin(ang * 3.0 + seed) * 0.22 + Math.cos(ang * 2.0 - seed * 1.7) * 0.16;

      x = x * w * topPinchX * (1.0 + cleave) + hNorm * peakSkewX;
      // Uphill side (-Z) elongates cleanly into snow ramp; downhill side (+Z) shears off sharply!
      const zSignScale = z < 0 ? 1.38 : 0.62;
      z = z * d * zSignScale * topPinchZ * (1.0 - cleave * 0.5) + hNorm * shearZ;

      // Stepped tectonic fracture shelf mid-height + uneven jagged ridge height across X
      const ridgeProfile = (Math.sin(x * 3.2 + seed) * 0.14 + (x > 0 ? 0.08 : -0.06)) * hNorm;
      const stepLedge = hNorm > 0.44 && hNorm < 0.68 ? 0.06 : 0.0;
      y = (hNorm - 0.36) * h + ridgeProfile + stepLedge;

      pos.setXYZ(i, x, y, z);
    }

    geo.rotateX(rx);
    geo.rotateY(ry);
    geo.rotateZ(rz);
    geo.translate(tx, ty, tz);
    geo.computeVertexNormals();
    parts.push(geo);
  }

  // Primary low, broad stepped granite bedrock block leaning downhill (+Z) — NOT a tall black thorn!
  makeGraniteSlab({
    w: 1.05, h: 0.92, d: 0.95,
    tx: 0.0, ty: 0.0, tz: 0.0,
    rx: 0.14, ry: 0.12, rz: -0.08,
    shearZ: 0.24, peakSkewX: 0.14, seed: 1.3,
  });

  // Secondary lower jagged flanking granite ledge angled sharply to the left
  makeGraniteSlab({
    w: 0.84, h: 0.72, d: 0.82,
    tx: -0.58, ty: -0.06, tz: 0.10,
    rx: 0.18, ry: -0.52, rz: 0.12,
    shearZ: 0.20, peakSkewX: -0.12, seed: 4.1,
  });

  // Tertiary fractured granite shoulder slab wedged uphill-right
  makeGraniteSlab({
    w: 0.78, h: 0.64, d: 0.76,
    tx: 0.56, ty: -0.08, tz: -0.14,
    rx: 0.10, ry: 0.64, rz: -0.12,
    shearZ: 0.16, peakSkewX: 0.10, seed: 7.4,
  });

  // Merge slabs into a single crisp flat-shaded fractured crag BufferGeometry
  let totalVerts = 0;
  for (const p of parts) totalVerts += p.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  // Match exact weathered Selkirk granite palette of the monolithic mountain bedrock!
  const cRockCrevice = new THREE.Color(0x28313d);
  const cRockDark = new THREE.Color(0x3a4554);
  const cRockMid = new THREE.Color(0x525f70);
  const cRockEdge = new THREE.Color(0x707e90);
  const cSnow = new THREE.Color(0xf4f7fc);
  const tmp = new THREE.Color();

  let offset = 0;
  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi];
    const pPos = p.attributes.position;
    const pNorm = p.attributes.normal;
    const count = pPos.count;

    positions.set(pPos.array, offset * 3);
    normals.set(pNorm.array, offset * 3);

    for (let i = 0; i < count; i++) {
      const x = pPos.getX(i);
      const y = pPos.getY(i);
      const z = pPos.getZ(i);
      const nx = pNorm.getX(i);
      const ny = pNorm.getY(i);
      const nz = pNorm.getZ(i);

      // High-contrast Selkirk granite cleavage plane shading per face normal!
      const lit = clamp((y + 0.42) * 0.78 + Math.abs(nx) * 0.22, 0, 1);
      tmp.copy(cRockCrevice).lerp(cRockDark, smoothstep(lit * 1.1));
      tmp.lerp(cRockMid, smoothstep((lit - 0.35) / 0.55));
      if (ny > 0.22 && nz < 0.3) tmp.lerp(cRockEdge, 0.42);

      // Thick white alpine snow covers flatter top ledges (ny > 0.58) and uphill snow-drift tails (-Z),
      // shearing sharply off vertical dark downhill granite fracture faces (+Z)!
      const snowLedge = smoothstep((ny - 0.54) / 0.16) * (1.0 - smoothstep((nz - 0.16) / 0.24));
      const uphillDrift = smoothstep((-z - 0.18) / 0.58) * smoothstep((ny - 0.22) / 0.30);
      const snowMask = clamp(Math.max(snowLedge, uphillDrift), 0, 1);
      tmp.lerp(cSnow, snowMask * 0.96);

      const ci = (offset + i) * 3;
      colors[ci] = tmp.r;
      colors[ci + 1] = tmp.g;
      colors[ci + 2] = tmp.b;
    }

    offset += count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

function buildLiftLineAndOffPisteFeatures() {
  const group = new THREE.Group();
  group.name = 'LiftLineRocksAndMoguls';

  const rng = mulberry32(884219);
  const { osm } = getWorldData();

  // Collect lift terminal locations so moguls/rocks never clutter boarding & unloading plazas
  const terminalPts = [];
  for (const lift of osm.lifts) {
    if (!lift.worldCoords || lift.worldCoords.length < 2) continue;
    terminalPts.push(lift.worldCoords[0], lift.worldCoords[lift.worldCoords.length - 1]);
  }
  function nearTerminal(wx, wz, pad = 10.5) {
    for (let i = 0; i < terminalPts.length; i++) {
      const dx = wx - terminalPts[i][0];
      const dz = wz - terminalPts[i][1];
      if (dx * dx + dz * dz < pad * pad) return true;
    }
    return false;
  }

  const mogulTransforms = [];
  const outcropTransforms = [];

  // 1. Place real 3D snow moguls + sharp snow-draped bedrock outcrops directly along aerial lift lines!
  for (const lift of osm.lifts) {
    if (lift.kind !== 'gondola' && lift.kind !== 'chair_lift') continue;
    const wc = lift.worldCoords;
    if (!wc || wc.length < 2) continue;

    for (let s = 0; s < wc.length - 1; s++) {
      const [ax, az] = wc[s];
      const [bx, bz] = wc[s + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;
      const dirX = (bx - ax) / segLen;
      const dirZ = (bz - az) / segLen;
      const perpX = -dirZ;
      const perpZ = dirX;

      // Dense, authentic irregular ski mogul rows marching down the lift line
      const stepAlong = 1.05;
      const steps = Math.floor(segLen / stepAlong);
      for (let k = 1; k < steps; k++) {
        const baseX = ax + dirX * (k * stepAlong);
        const baseZ = az + dirZ * (k * stepAlong);
        if (!isInsideBlock(baseX, baseZ, 8)) continue;
        if (nearTerminal(baseX, baseZ, 9.5)) continue;

        const elevM = getRealElevMeters(baseX, baseZ);
        if (elevM < 560) continue;

        // 2-3 staggered mogul columns across the lift corridor width
        const cols = [-1.45, 0.0, 1.45];
        for (let ci = 0; ci < cols.length; ci++) {
          const lat = cols[ci] + (rng() - 0.5) * 0.72;
          const alongJit = (rng() - 0.5) * 0.65;
          const mx = baseX + perpX * lat + dirX * alongJit;
          const mz = baseZ + perpZ * lat + dirZ * alongJit;

          if (getRoadFactor(mx, mz) > 0.1 || isNearBuilding(mx, mz, 3.8)) continue;
          if (getGroomedFactor(mx, mz) > 0.48) continue;

          const slope = getSlopeDegrees(mx, mz);
          if (slope < 8 || slope > 40) continue;
          if (rng() > 0.78) continue;

          const my = getElevation(mx, mz);
          const n = getTerrainNormal(mx, mz, 0.9);
          const yaw = Math.atan2(n.x, n.z) + (rng() - 0.5) * 0.45;
          // True 1:1 alpine ski mogul size (~2.5-3.8 m wide, ~0.6-1.0 m tall!)
          const sr = (0.72 + rng() * 0.58) * 0.54;
          const sh = (0.78 + rng() * 0.68) * 0.54;
          mogulTransforms.push({ x: mx, y: my, z: mz, nx: n.x, ny: n.y, nz: n.z, yaw, sr, sh });
        }

        // Sharp, angular snow-draped granite rock outcrops poking out of steep lift-line pitches!
        if (k % 3 === 0 && elevM > 660) {
          const sideSign = rng() > 0.5 ? 1 : -1;
          const latR = sideSign * (0.65 + rng() * 1.95);
          const rx = baseX + perpX * latR + dirX * (rng() - 0.5) * 1.1;
          const rz = baseZ + perpZ * latR + dirZ * (rng() - 0.5) * 1.1;

          if (getRoadFactor(rx, rz) > 0.08 || isNearBuilding(rx, rz, 5.0)) continue;
          const slope = getSlopeDegrees(rx, rz);
          if (slope < 13 || slope > 46) continue;
          if (rng() > (elevM > 1200 ? 0.52 : 0.36)) continue;

          const ry = getElevation(rx, rz);
          const n = getTerrainNormal(rx, rz, 1.0);
          // Point sharp granite cliff face downhill, snow-draped tail uphill!
          const yaw = Math.atan2(n.x, n.z) + (rng() - 0.5) * 0.5;
          const sx = 0.65 + rng() * 0.95;
          const sy = 0.55 + rng() * 0.85;
          const sz = 0.75 + rng() * 0.9;
          outcropTransforms.push({ x: rx, y: ry - 0.14, z: rz, yaw, sx, sy, sz });

          // Optional smaller companion rock shard right beside larger outcrop (natural bedrock cluster!)
          if (rng() > 0.45) {
            const ox = rx + (rng() - 0.5) * 1.4;
            const oz = rz + (rng() - 0.5) * 1.4;
            const oy = getElevation(ox, oz);
            outcropTransforms.push({
              x: ox,
              y: oy - 0.16,
              z: oz,
              yaw: yaw + (rng() - 0.5) * 0.7,
              sx: sx * (0.45 + rng() * 0.3),
              sy: sy * (0.42 + rng() * 0.32),
              sz: sz * (0.5 + rng() * 0.3),
            });
          }
        }
      }
    }
  }

  // 2. Place organic 3D snow mogul fields along less-popular ungroomed secondary routes!
  const halfW = BLOCK_W * 0.5 - 10;
  const halfD = BLOCK_D * 0.5 - 10;
  const gridStep = 1.65;
  for (let wz = -halfD; wz <= halfD; wz += gridStep) {
    for (let wx = -halfW; wx <= halfW; wx += gridStep) {
      const mx = wx + (rng() - 0.5) * gridStep * 0.85;
      const mz = wz + (rng() - 0.5) * gridStep * 0.85;

      const mogF = getMogulFactor(mx, mz);
      if (mogF < 0.38) continue;
      // Skip lift lines (already populated densely above) and popular groomed highways
      if (getLiftLineFactor(mx, mz) > 0.25) continue;
      if (getGroomedFactor(mx, mz) > 0.22) continue;
      if (getRoadFactor(mx, mz) > 0.08 || isNearBuilding(mx, mz, 4.0)) continue;
      if (nearTerminal(mx, mz, 9.5)) continue;

      const elevM = getRealElevMeters(mx, mz);
      if (elevM < 620 || elevM > 2180) continue;
      const slope = getSlopeDegrees(mx, mz);
      if (slope < 10 || slope > 38) continue;

      // Natural organic mogul clustering so off-piste bump fields breathe realistically
      const cluster = 0.5 + 0.5 * Math.sin(mx * 0.14 + Math.cos(mz * 0.12) * 1.8);
      if (rng() > mogF * cluster * 0.58) continue;

      const my = getElevation(mx, mz);
      const n = getTerrainNormal(mx, mz, 0.9);
      const yaw = Math.atan2(n.x, n.z) + (rng() - 0.5) * 0.5;
      const sr = (0.68 + rng() * 0.55) * 0.54;
      const sh = (0.65 + rng() * 0.62) * 0.54;
      mogulTransforms.push({ x: mx, y: my, z: mz, nx: n.x, ny: n.y, nz: n.z, yaw, sr, sh });
    }
  }

  // (High-alpine cliffs & chute buttresses remain 100% monolithic terrain bedrock sculpted via sharpNoise +
  //  ridgedBedrock + planar granite cleavage shader — ZERO stuck-on alpine spike meshes!)

  // Instantiate 3D Snow Moguls (1 draw call!)
  if (mogulTransforms.length > 0) {
    const mogulGeo = buildAsymmetricMogulGeometry();
    const mogulMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.01,
    });
    const mogulMesh = new THREE.InstancedMesh(mogulGeo, mogulMat, mogulTransforms.length);
    mogulMesh.name = 'SculptedSnowMoguls';
    mogulMesh.castShadow = true;
    mogulMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const nVec = new THREE.Vector3();
    const qSlope = new THREE.Quaternion();
    const qYaw = new THREE.Quaternion();

    for (let i = 0; i < mogulTransforms.length; i++) {
      const m = mogulTransforms[i];
      nVec.set(m.nx, m.ny, m.nz).normalize();
      qSlope.setFromUnitVectors(up, nVec);
      qYaw.setFromAxisAngle(up, m.yaw);
      dummy.position.set(m.x, m.y - 0.04, m.z);
      dummy.quaternion.copy(qSlope).multiply(qYaw);
      dummy.scale.set(m.sr, m.sh, m.sr);
      dummy.updateMatrix();
      mogulMesh.setMatrixAt(i, dummy.matrix);
    }
    mogulMesh.instanceMatrix.needsUpdate = true;
    group.add(mogulMesh);
  }

  // Instantiate 3D Sharp Snow-Draped Lift-Line Bedrock Outcrops (1 draw call!)
  if (outcropTransforms.length > 0) {
    const rockGeo = buildSharpLiftOutcropGeometry();
    const rockMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, outcropTransforms.length);
    rockMesh.name = 'LiftLineSharpBedrockOutcrops';
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < outcropTransforms.length; i++) {
      const r = outcropTransforms[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.yaw, 0);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
    }
    rockMesh.instanceMatrix.needsUpdate = true;
    group.add(rockMesh);
  }

  return group;
}

// ============================================================================
// Crisp Architectural Topographic Relief Cutaway Sides
// ============================================================================
function buildArchitecturalCutawaySides(segX, segZ, baseY = -8) {
  const halfW = BLOCK_W / 2;
  const halfD = BLOCK_D / 2;
  const positions = [];
  const indices = [];

  function addSideWall(sampleFn, count) {
    const start = positions.length / 3;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const [x, z] = sampleFn(t);
      const y = getElevation(x, z);
      positions.push(x, y, z, x, baseY, z);
    }
    for (let i = 0; i < count; i++) {
      const a = start + i * 2;
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }

  addSideWall((t) => [lerp(-halfW, halfW, t), halfD], segX);
  addSideWall((t) => [halfW, lerp(halfD, -halfD, t)], segZ);
  addSideWall((t) => [lerp(halfW, -halfW, t), -halfD], segX);
  addSideWall((t) => [-halfW, lerp(-halfD, halfD, t)], segZ);

  const bot = positions.length / 3;
  positions.push(
    -halfW, baseY, -halfD,
     halfW, baseY, -halfD,
     halfW, baseY,  halfD,
    -halfW, baseY,  halfD
  );
  indices.push(bot, bot + 1, bot + 2, bot, bot + 2, bot + 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x2a323e,
    roughness: 0.9,
    metalness: 0.06,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ArchitecturalReliefCutaway';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createTerrain() {
  const group = new THREE.Group();
  group.name = 'RevelstokeRealScaleTerrain';

  // High-resolution continuous 500x386 mesh (~386k tris) for sharp angular bedrock crags,
  // stepped ledges, lift-line rock ribs, and concave skiable couloir chutes!
  const segX = 500;
  const segZ = 386;
  const geo = new THREE.PlaneGeometry(BLOCK_W, BLOCK_D, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const meshHeights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getElevation(x, z);
    pos.setY(i, y);
    meshHeights[i] = y;
  }
  registerTerrainMeshGrid(meshHeights, segX, segZ);
  geo.computeVertexNormals();

  const { maskTex, detailTex, fallbackTex } = buildFeatureAndFallbackTextures();
  const { mat: terrainMat, sunDirUniform } = createSnowOverRockMaterial(maskTex, detailTex, fallbackTex);

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.name = 'MountMackenzieRealDEM';
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Add real 3D asymmetric snow mogul fields & sharp snow-draped bedrock outcrops along lift lines!
  group.add(buildLiftLineAndOffPisteFeatures());

  group.add(buildArchitecturalCutawaySides(segX, segZ, -8));

  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 2200).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ color: 0x5c718f, opacity: 0.14 })
  );
  shadowFloor.position.y = -8.15;
  shadowFloor.receiveShadow = true;
  shadowFloor.name = 'GalleryShadowCatcher';
  group.add(shadowFloor);

  // Frozen lakes strictly inside block bounds (Williamson Lake & alpine tarns)
  const { osm } = getWorldData();
  const lakeMat = new THREE.MeshStandardMaterial({
    color: 0xa6c4d9,
    roughness: 0.22,
    metalness: 0.12,
  });
  for (const r of osm.rivers) {
    if (!r.isArea || r.coords.length < 5) continue;
    const pts = [];
    let allInside = true;
    let avgY = 0;
    for (const [mx, mz] of r.coords) {
      const [wx, wz] = metersToWorldXZ(mx, mz);
      if (!isInsideBlock(wx, wz, 4)) {
        allInside = false;
        break;
      }
      pts.push(new THREE.Vector2(wx, -wz));
      avgY += getElevation(wx, wz);
    }
    if (!allInside || pts.length < 4) continue;
    avgY /= r.coords.length;
    try {
      const lakeGeo = new THREE.ShapeGeometry(new THREE.Shape(pts));
      lakeGeo.rotateX(-Math.PI / 2);
      const lake = new THREE.Mesh(lakeGeo, lakeMat);
      lake.position.y = avgY + 0.08;
      lake.receiveShadow = true;
      group.add(lake);
    } catch {
      // Skip degenerate rings
    }
  }

  function setSunDirection(dir) {
    if (dir && sunDirUniform) sunDirUniform.value.copy(dir).normalize();
  }

  return { group, terrainMesh, shadowFloor, setSunDirection };
}
