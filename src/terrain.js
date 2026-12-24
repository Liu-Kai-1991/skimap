import * as THREE from 'three';
import {
  BLOCK_D,
  BLOCK_W,
  getChuteInfo,
  getElevation,
  getPisteFactor,
  getRealElevMeters,
  getRoadFactor,
  getWorldData,
  isInsideBlock,
  metersToWorldXZ,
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
// High-Resolution Data-Mask + Fallback Albedo Texture Baker (1536x1184)
// Encodes exact OSM features into a crisp GPU data texture:
//   R = groomed ski run / piste mask
//   G = alpine skiable chute floor mask (holds deep bright snow!)
//   B = dark asphalt resort road mask
//   A = couloir wall / forest understory hint
// Plus a clean fallback albedo map for external .GLB exports.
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
      const ci = elevM > 1860 ? getChuteInfo(wx, wz) : { insideChute: 0, nearWall: 0 };

      // Pack exact semantic data into RGBA mask for infinite-resolution GPU fragment shader!
      mData[idx] = clamp(Math.round(piste * 255), 0, 255);
      mData[idx + 1] = clamp(Math.round(ci.insideChute * 255), 0, 255);
      mData[idx + 2] = clamp(Math.round(road * 255), 0, 255);
      mData[idx + 3] = clamp(Math.round(ci.nearWall * 255), 0, 255);

      // Clean baked fallback albedo for .GLB export (snow covering steep dark rock!)
      const hL = getElevation(wx - eps, wz);
      const hR = getElevation(wx + eps, wz);
      const hD = getElevation(wx, wz - eps);
      const hU = getElevation(wx, wz + eps);
      const ny = (2 * eps) / (Math.hypot(hL - hR, 2 * eps, hD - hU) || 1);
      const slopeDeg = Math.acos(clamp(ny, -1, 1)) * (180 / Math.PI);

      let r = 243, g = 247, b = 252;
      const rockStart = elevM > 1940 ? 33 : 42;
      const rockMix = smoothstep((slopeDeg - rockStart) / 9) * (1 - ci.insideChute * 0.95);
      r = lerp(r, 64, rockMix);
      g = lerp(g, 72, rockMix);
      b = lerp(b, 84, rockMix);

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
  fCtx.putImageData(fImg, 0, 0);

  const maskTex = new THREE.CanvasTexture(maskCanvas);
  maskTex.minFilter = THREE.LinearFilter;
  maskTex.magFilter = THREE.LinearFilter;
  maskTex.anisotropy = 4;

  const fallbackTex = new THREE.CanvasTexture(fallbackCanvas);
  fallbackTex.colorSpace = THREE.SRGBColorSpace;
  fallbackTex.anisotropy = 8;

  return { maskTex, fallbackTex };
}

// ============================================================================
// Per-Pixel GPU "Snow-Covering-Bedrock" PBR Material (Infinite Resolution!)
// Physically models thick white alpine snow draped OVER stratified dark Selkirk
// granite bedrock: snow blankets flat/moderate slopes, horizontal rock ledges,
// crevices, and couloir chute floors, while shearing off crisp windswept cliff
// faces to expose sharp, striated, dark alpine rock underneath!
// ============================================================================
function createSnowOverRockMaterial(maskTex, fallbackTex) {
  const mat = new THREE.MeshStandardMaterial({
    map: fallbackTex,
    roughness: 0.84,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMaskTex = { value: maskTex };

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
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        varying vec2 vMaskUv;

        // Fast continuous 3D hash & value noise for razor-sharp world-space bedrock strata & snow drifts
        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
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

        float ridged3(vec3 p) {
          float v = 0.0;
          float a = 0.55;
          for (int i = 0; i < 3; i++) {
            float n = 1.0 - abs(vnoise3(p) * 2.0 - 1.0);
            v += n * n * a;
            p = p * 2.15 + vec3(4.1, 9.7, 2.3);
            a *= 0.48;
          }
          return v;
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

        // True per-pixel geometric slope & face normal
        vec3 geoNorm = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
        vec3 smoothNorm = normalize(vWorldNorm);
        // Ensure upward geometric orientation
        if (geoNorm.y < 0.0) geoNorm = -geoNorm;

        float slopeY = smoothNorm.y; // 1.0 = flat, 0.707 = 45 deg, 0.80 = 37 deg
        float elevM = 465.0 + vWorldPos.y * 10.0;

        // 1. MULTI-SCALE ORGANIC SELKIRK GRANITE BEDROCK (zero periodic zebra stripes!)
        vec3 rockWarp = vec3(
          fbm3(vWorldPos * 0.075 + vec3(3.1, 1.7, 8.4)),
          fbm3(vWorldPos * 0.075 + vec3(11.3, 6.2, 2.9)),
          fbm3(vWorldPos * 0.075 + vec3(5.8, 9.4, 14.1))
        );
        vec3 rockCoord = vWorldPos * 0.14 + rockWarp * 1.65;
        float rockMacro = fbm3(rockCoord);
        float crackNoise = ridged3(vWorldPos * 0.28 + rockWarp * 1.8);
        float fineFracture = ridged3(vWorldPos * 0.72 + rockWarp * 0.9);
        float rockMicroHeight = rockMacro * 0.45 + crackNoise * 0.35 + fineFracture * 0.2;

        // Authentic Canadian Selkirk granite/quartzite palette (deep fracture crevices -> cool slate -> light granite)
        vec3 rockDark  = vec3(0.14, 0.17, 0.21);
        vec3 rockMid   = vec3(0.28, 0.32, 0.38);
        vec3 rockLight = vec3(0.45, 0.50, 0.56);
        vec3 bedrockCol = mix(rockDark, rockMid, smoothstep(0.22, 0.78, rockMacro));
        bedrockCol = mix(bedrockCol, rockLight, smoothstep(0.52, 0.88, fineFracture) * 0.48);
        bedrockCol *= mix(0.58, 1.12, smoothstep(0.18, 0.82, crackNoise));

        // 2. ORGANIC PHYSICAL SNOW-COVERING-ROCK ACCUMULATION MODEL!
        // Snow blankets moderate slopes, natural wind-drifted pockets, horizontal rock crevices & chute floors,
        // and breaks crisply along organic windswept edges over steep fractured bedrock faces!
        float windDrift = (fbm3(vWorldPos * 0.055 + vec3(2.4, 0.0, 5.1)) - 0.5) * 0.15;
        float fineDrift = (fbm3(vWorldPos * 0.22) - 0.5) * 0.06;
        float highAlpineFactor = smoothstep(1860.0, 2120.0, elevM);

        // Critical slope angle where snow slides off steep bedrock (~36 deg alpine, ~44 deg lower)
        float snowThreshold = mix(0.69, 0.785, highAlpineFactor) + wallMask * 0.048;
        float effectiveFlatness = slopeY + windDrift + fineDrift + chuteMask * 0.28 + pisteMask * 0.18;

        // Crisp organic snow-break line where thick snow covers dark fractured rock!
        float snowCover = smoothstep(snowThreshold - 0.045, snowThreshold + 0.028, effectiveFlatness);

        // Subtle organic snow trapped in jagged bedrock crevices & pockets on steep faces (NO periodic stripes!)
        float pocketSnow = smoothstep(0.62, 0.86, rockMacro + windDrift * 1.4) * smoothstep(0.48, 0.78, slopeY) * 0.58;
        snowCover = clamp(max(snowCover, pocketSnow), 0.0, 1.0);

        // 3. SILKY ALABASTER SNOW PALETTE (with subtle cool periwinkle alpine depth & forest floor tint)
        float snowMicro = fbm3(vWorldPos * 0.26) - 0.5;
        vec3 snowCol = vec3(0.945, 0.962, 0.985) + vec3(snowMicro * 0.022);

        float belowTree = smoothstep(1900.0, 1740.0, elevM);
        float forestFloor = belowTree * (1.0 - pisteMask) * (1.0 - chuteMask) * snowCover;
        vec3 forestSnowCol = vec3(0.75, 0.80, 0.86);
        snowCol = mix(snowCol, forestSnowCol, forestFloor * 0.36);

        float skiClean = clamp(max(pisteMask, chuteMask), 0.0, 1.0);
        snowCol = mix(snowCol, vec3(0.975, 0.986, 1.0), skiClean * 0.65);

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
        roughnessFactor = mix(0.95, 0.76, snowCover);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // True screen-space derivative rock fracture micro-normals on EXPOSED BEDROCK!
        // Gives crisp high-frequency jagged alpine rock relief even up close in 07 Ski Explore,
        // while keeping snow-covered slopes smooth and silky!
        vec3 dPosX = dFdx(vWorldPos);
        vec3 dPosY = dFdy(vWorldPos);
        float dHdx = dFdx(rockMicroHeight);
        float dHdy = dFdy(rockMicroHeight);
        vec3 surfGrad = normalize(dPosX) * dHdx + normalize(dPosY) * dHdy;
        vec3 rockDetailN = normalize(smoothNorm - surfGrad * 14.0);
        vec3 snowDetailN = normalize(smoothNorm + vec3(snowMicro * 0.05, 0.0, snowMicro * 0.05));
        vec3 worldShadedN = normalize(mix(rockDetailN, snowDetailN, snowCover));
        normal = normalize((viewMatrix * vec4(worldShadedN, 0.0)).xyz);`
      );
  };

  mat.customProgramCacheKey = () => 'revelstoke-snow-over-bedrock-v1';
  return mat;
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

  // High-resolution continuous 440x340 mesh (~300k tris) so carved bedrock cliffs,
  // stepped ledges, and concave skiable couloir chutes are sculpted monolithically!
  const segX = 440;
  const segZ = 340;
  const geo = new THREE.PlaneGeometry(BLOCK_W, BLOCK_D, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getElevation(x, z));
  }
  geo.computeVertexNormals();

  const { maskTex, fallbackTex } = buildFeatureAndFallbackTextures();
  const terrainMat = createSnowOverRockMaterial(maskTex, fallbackTex);

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.name = 'MountMackenzieRealDEM';
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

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

  return { group, terrainMesh, shadowFloor };
}
