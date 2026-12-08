import * as THREE from 'three';
import { mulberry32, getRiverCenterX } from './noise.js';

// ============================================================
// 1. PROCEDURAL CRISP MATRIX KATAKANA + HEX GLYPH ATLAS
// ============================================================

export function createMatrixGlyphTexture() {
  const size = 512;
  const cells = 16;
  const cellSize = size / cells;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Authentic Matrix character set: half-width Katakana + Hex + simulation symbols
  const chars =
    'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789ABCDEFZ:・."=*+-<>¦|∆∑λΩΨ01';

  const rng = mulberry32(19990331);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const ch = chars[Math.floor(rng() * chars.length)];
      const cx = (col + 0.5) * cellSize;
      const cy = (row + 0.54) * cellSize;

      // Subtle phosphor bloom halo baked into glyph alpha/luminance
      ctx.save();
      ctx.font = `700 ${Math.floor(cellSize * 0.76)}px "Consolas", "Courier New", monospace`;
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 4;
      ctx.fillStyle = '#ffffff';
      // Mirror half of Katakana glyphs just like the iconic Matrix film rain
      if (rng() > 0.52) {
        ctx.translate(cx, cy);
        ctx.scale(-1, 1);
        ctx.fillText(ch, 0, 0);
      } else {
        ctx.fillText(ch, cx, cy);
      }
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================
// 2. SHARED WORLD-SPACE MATRIX GLSL FUNCTIONS
// ============================================================

export const MATRIX_FRAGMENT_COMMON = /* glsl */ `
uniform float uMatrixTime;
uniform float uMatrixMix;
uniform float uWaveRadius;
uniform float uWaveWidth;
uniform vec3 uWaveOrigin;
uniform sampler2D uMatrixGlyphTex;

float matHash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// Sample crisp cascading Matrix code columns in 2D projected world coordinates
// Returns vec2(glyphIntensity, brightHeadGlow)
vec2 sampleMatrixCodePlane(vec2 coord, float scale, float speedMul) {
  vec2 scaled = coord * scale;
  vec2 cellId = floor(scaled);
  vec2 cellUv = fract(scaled);

  // Per-column randomized fall speed & offset
  float colRand = matHash21(vec2(cellId.x, 17.31));
  float colSpeed = (1.6 + colRand * 3.4) * speedMul;
  float colOffset = colRand * 41.7;

  // Vertical rain stream wave per column
  float streamPos = scaled.y * 0.14 + uMatrixTime * colSpeed * 0.42 + colOffset;
  float trail = fract(streamPos);
  // Leading drop is near trail -> 0.0 (falling downwards as y decreases)
  float dropBrightness = pow(1.0 - trail, 2.8);
  float headFlash = smoothstep(0.08, 0.0, trail) * 1.35;

  // Rapidly cycling glyph index per cell
  float tick = floor(uMatrixTime * (3.5 + colRand * 7.0) + matHash21(cellId) * 24.0);
  float glyphPick = floor(matHash21(cellId + vec2(tick * 0.13, tick * 0.07)) * 256.0);
  float gCol = mod(glyphPick, 16.0);
  float gRow = floor(glyphPick / 16.0);

  // Flip Y so characters stand upright in world space
  vec2 atlasUv = (vec2(gCol, gRow) + vec2(cellUv.x, 1.0 - cellUv.y)) / 16.0;
  float glyphMask = texture2D(uMatrixGlyphTex, atlasUv).r;

  // Occasional inactive columns so the code breathes cleanly
  float activeCol = step(0.16, matHash21(vec2(cellId.x, floor(streamPos))));
  float val = glyphMask * (0.14 + dropBrightness * 0.95) * (0.35 + 0.65 * activeCol);
  return vec2(val, glyphMask * headFlash * activeCol);
}

// Compute local reality-peel mask (0 = Reality, 1 = Matrix) and scan-wave plasma rim
vec2 getMatrixWaveMask(vec3 worldPos) {
  if (uMatrixMix <= 0.001) return vec2(0.0, 0.0);
  float d = length(worldPos - uWaveOrigin);
  // Subtle organic digital noise along the wave front so matter dissolves into code fragments
  float jitter = (matHash21(floor(worldPos.xz * 1.4)) - 0.5) * 2.2
               + sin(worldPos.y * 1.8 + uMatrixTime * 5.0) * 0.45;
  float wavePos = d + jitter;
  float inside = 1.0 - smoothstep(uWaveRadius - uWaveWidth * 0.45, uWaveRadius + uWaveWidth * 0.55, wavePos);
  float mask = clamp(inside * smoothstep(0.0, 0.08, uMatrixMix), 0.0, 1.0);

  // Blazing plasma shockfront ring right along the reality boundary
  float rimDist = abs(wavePos - uWaveRadius);
  float rim = exp(-pow(rimDist / max(0.85, uWaveWidth * 0.32), 2.0));
  // Fade out shockfront rim when transition is 0% or fully settled past 100%
  float rimActive = smoothstep(0.0, 0.04, uMatrixMix) * (1.0 - smoothstep(215.0, 248.0, uWaveRadius));
  return vec2(mask, rim * rimActive);
}
`;

// ============================================================
// 3. UNIVERSAL MATERIAL MATRIX INJECTOR (Works on Standard + Custom Shaders!)
// ============================================================

export function patchMaterialWithMatrix(
  material,
  matrixUniforms,
  {
    mode = 'generic', // 'terrain' | 'foliage' | 'bark' | 'rock' | 'bridge' | 'grass' | 'leaf'
    codeScale = 1.35,
    gridScale = 1.0,
    speed = 1.0
  } = {}
) {
  const prevCompile = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }

    shader.uniforms.uMatrixTime = matrixUniforms.uTime;
    shader.uniforms.uMatrixMix = matrixUniforms.uMatrix;
    shader.uniforms.uWaveRadius = matrixUniforms.uWaveRadius;
    shader.uniforms.uWaveWidth = matrixUniforms.uWaveWidth;
    shader.uniforms.uWaveOrigin = matrixUniforms.uWaveOrigin;
    shader.uniforms.uMatrixGlyphTex = matrixUniforms.uGlyphTex;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMatWorldPos;
        varying vec3 vMatWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 matWp = vec4(transformed, 1.0);
        vec3 matWn = objectNormal;
        #ifdef USE_INSTANCING
          matWp = instanceMatrix * matWp;
          matWn = mat3(instanceMatrix) * matWn;
        #endif
        matWp = modelMatrix * matWp;
        vMatWorldPos = matWp.xyz;
        vMatWorldNormal = normalize(mat3(modelMatrix) * matWn);`
      );

    // Build mode-specific Matrix surface shader body
    let modeBody = '';

    if (mode === 'terrain') {
      modeBody = /* glsl */ `
        // Topographic elevation contour lines + 1m / 5m coordinate wire-grid + cascading slope code!
        vec2 g1 = abs(fract(vMatWorldPos.xz * 0.5 - 0.5) - 0.5) / max(fwidth(vMatWorldPos.xz * 0.5), vec2(0.0001));
        float gridFine = 1.0 - min(min(g1.x, g1.y), 1.0);
        vec2 g5 = abs(fract(vMatWorldPos.xz * 0.1 - 0.5) - 0.5) / max(fwidth(vMatWorldPos.xz * 0.1), vec2(0.0001));
        float gridMajor = 1.0 - min(min(g5.x, g5.y), 1.0);

        // Elevation contour lines hugging the sculpted mountain ridges
        float cVal = vMatWorldPos.y * 0.55;
        float contour = 1.0 - clamp(abs(fract(cVal - 0.5) - 0.5) / max(fwidth(cVal), 0.0001), 0.0, 1.0);

        // Cascading vertical code mapped onto slopes & ground
        vec2 codeXY = sampleMatrixCodePlane(vec2(vMatWorldPos.x + vMatWorldPos.z * 0.65, vMatWorldPos.y), 0.72, 1.0);
        vec2 codeXZ = sampleMatrixCodePlane(vMatWorldPos.xz, 0.55, 0.85);
        float slopeBlend = clamp(1.0 - abs(vMatWorldNormal.y), 0.0, 1.0);
        vec2 code = mix(codeXZ, codeXY, smoothstep(0.12, 0.55, slopeBlend));

        // Distance-aware grid attenuation so distant peaks look crisp, never noisy
        float camDist = length(cameraPosition - vMatWorldPos);
        float fineFade = 1.0 - smoothstep(25.0, 115.0, camDist);

        // Traveling radial telemetry pulse sweeping across the valley wireframe
        float pulse = smoothstep(0.94, 1.0, sin(length(vMatWorldPos.xz) * 0.14 - uMatrixTime * 2.2));

        vec3 simCol = vec3(0.004, 0.022, 0.010);
        simCol += vec3(0.04, 0.55, 0.22) * gridFine * 0.42 * fineFade;
        simCol += vec3(0.08, 1.05, 0.42) * gridMajor * 0.72;
        simCol += vec3(0.14, 1.25, 0.55) * contour * (0.45 + slopeBlend * 0.65);
        simCol += vec3(0.06, 0.95, 0.36) * code.x * 0.95;
        simCol += vec3(0.75, 1.55, 0.95) * code.y * 1.15;
        simCol += vec3(0.15, 1.15, 0.55) * pulse * (gridMajor + contour) * 0.6;
      `;
    } else if (mode === 'foliage') {
      modeBody = /* glsl */ `
        // Preserve the exact organic autumn leaf cluster silhouette, revealed as pure running emerald code!
        vec2 leafCoord = vec2(vMatWorldPos.x + vMatWorldPos.z * 0.72, vMatWorldPos.y);
        vec2 code = sampleMatrixCodePlane(leafCoord, ${codeScale.toFixed(2)}, ${speed.toFixed(2)});
        float lum = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
        vec3 viewD = normalize(cameraPosition - vMatWorldPos);
        float edgeGlow = pow(1.0 - abs(dot(normalize(vMatWorldNormal), viewD)), 2.0);

        vec3 simCol = vec3(0.005, 0.045, 0.018) * (0.5 + lum);
        simCol += vec3(0.06, 1.15, 0.42) * code.x * (1.15 + lum * 0.75);
        simCol += vec3(0.85, 1.75, 1.05) * code.y * 1.35;
        simCol += vec3(0.12, 0.95, 0.45) * edgeGlow * 0.55;
      `;
    } else if (mode === 'bark') {
      modeBody = /* glsl */ `
        // Tree trunks become vertical data conduits with rising/falling code streams & circuit rings
        vec2 trunkCoord = vec2(atan(vMatWorldNormal.z, vMatWorldNormal.x) * 1.6 + vMatWorldPos.x * 0.25, vMatWorldPos.y);
        vec2 code = sampleMatrixCodePlane(trunkCoord, ${codeScale.toFixed(2)}, 1.25);
        float ring = 1.0 - clamp(abs(fract(vMatWorldPos.y * 1.4 - 0.5) - 0.5) / max(fwidth(vMatWorldPos.y * 1.4), 0.0001), 0.0, 1.0);
        vec3 viewD = normalize(cameraPosition - vMatWorldPos);
        float rim = pow(1.0 - abs(dot(normalize(vMatWorldNormal), viewD)), 2.2);

        vec3 simCol = vec3(0.004, 0.025, 0.011);
        simCol += vec3(0.05, 0.92, 0.35) * code.x * 1.05;
        simCol += vec3(0.8, 1.6, 0.98) * code.y * 1.2;
        simCol += vec3(0.08, 0.85, 0.38) * (rim * 0.85 + ring * 0.38);
      `;
    } else if (mode === 'bridge') {
      modeBody = /* glsl */ `
        // Wooden bridge planks & stone piers dissolve into crisp structural CAD wireframe + glowing code
        vec3 gCoord = vMatWorldPos * 1.8;
        vec3 gLine = abs(fract(gCoord - 0.5) - 0.5) / max(fwidth(gCoord), vec3(0.0001));
        float wire = 1.0 - min(min(gLine.x, gLine.y), min(gLine.z, 1.0));

        vec2 code = sampleMatrixCodePlane(vec2(vMatWorldPos.x + vMatWorldPos.z, vMatWorldPos.y), 1.65, 1.15);
        vec3 viewD = normalize(cameraPosition - vMatWorldPos);
        float rim = pow(1.0 - abs(dot(normalize(vMatWorldNormal), viewD)), 2.5);

        vec3 simCol = vec3(0.005, 0.032, 0.015);
        simCol += vec3(0.10, 1.25, 0.55) * wire * 0.88;
        simCol += vec3(0.06, 0.95, 0.40) * code.x * 0.95;
        simCol += vec3(0.82, 1.7, 1.08) * code.y * 1.25;
        simCol += vec3(0.14, 1.0, 0.55) * rim * 0.45;
      `;
    } else if (mode === 'grass') {
      modeBody = /* glsl */ `
        // Meadow grass & reeds turn into pulsing emerald vector filaments
        float pulse = 0.55 + 0.45 * sin(uMatrixTime * 3.4 - vMatWorldPos.x * 0.35 - vMatWorldPos.z * 0.35);
        vec3 simCol = mix(vec3(0.006, 0.08, 0.03), vec3(0.18, 1.35, 0.55), pulse * 0.72);
      `;
    } else if (mode === 'leaf') {
      modeBody = /* glsl */ `
        // Falling 3D maple leaves turn into bright glowing emerald code shards!
        vec2 code = sampleMatrixCodePlane(vMatWorldPos.xy * 1.5, 2.2, 1.8);
        vec3 simCol = vec3(0.12, 1.45, 0.58) * (0.68 + code.x * 0.85) + vec3(0.85, 1.85, 1.1) * code.y;
      `;
    } else {
      // Mossy boulders & generic solid props -> obsidian polyhedra with bright wireframe edges & code
      modeBody = /* glsl */ `
        vec3 gCoord = vMatWorldPos * ${(1.2 * gridScale).toFixed(2)};
        vec3 gLine = abs(fract(gCoord - 0.5) - 0.5) / max(fwidth(gCoord), vec3(0.0001));
        float wire = 1.0 - min(min(gLine.x, gLine.y), min(gLine.z, 1.0));
        vec2 code = sampleMatrixCodePlane(vec2(vMatWorldPos.x + vMatWorldPos.z, vMatWorldPos.y), ${codeScale.toFixed(2)}, 1.0);
        vec3 viewD = normalize(cameraPosition - vMatWorldPos);
        float rim = pow(1.0 - abs(dot(normalize(vMatWorldNormal), viewD)), 2.2);

        vec3 simCol = vec3(0.004, 0.025, 0.012);
        simCol += vec3(0.08, 1.1, 0.45) * wire * 0.65;
        simCol += vec3(0.05, 0.9, 0.35) * code.x * 0.85;
        simCol += vec3(0.75, 1.6, 1.0) * code.y * 1.1;
        simCol += vec3(0.12, 1.05, 0.5) * rim * 0.65;
      `;
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMatWorldPos;
        varying vec3 vMatWorldNormal;
        ${MATRIX_FRAGMENT_COMMON}`
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uMatrixMix > 0.001) {
          vec2 mWave = getMatrixWaveMask(vMatWorldPos);
          float mMask = mWave.x;
          float mRim = mWave.y;
          if (mMask > 0.001 || mRim > 0.001) {
            ${modeBody}
            gl_FragColor.rgb = mix(gl_FragColor.rgb, simCol, mMask);
            // Blazing emerald-white reality-breach plasma edge
            vec3 breachEdge = vec3(0.55, 2.35, 1.15) * mRim * 1.45;
            gl_FragColor.rgb += breachEdge;
          }
        }`
      );
  };

  material.customProgramCacheKey = () => `matrix_${mode}_${codeScale}_${gridScale}`;
  material.needsUpdate = true;
}

// ============================================================
// 4. 3D VOLUMETRIC DIGITAL RAIN CURTAINS + CONSTRUCT SKY DOME + SCAN WAVE
// ============================================================

export function createMatrixSystem(scene) {
  const glyphTex = createMatrixGlyphTexture();

  const uniforms = {
    uTime: { value: 0 },
    uMatrix: { value: 0 },
    uWaveRadius: { value: 0 },
    uWaveWidth: { value: 7.5 },
    uWaveOrigin: { value: new THREE.Vector3(0, 2.8, 0) },
    uGlyphTex: { value: glyphTex }
  };

  const group = new THREE.Group();
  scene.add(group);

  // A. 3D Volumetric Falling Matrix Digital Rain Curtains suspended across the valley
  // You can walk straight through them with genuine 3D parallax & depth!
  const rainRng = mulberry32(19992026);
  const rainCurtains = [];
  const curtainCount = 92;

  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uMatrix: uniforms.uMatrix,
      uWaveRadius: uniforms.uWaveRadius,
      uWaveWidth: uniforms.uWaveWidth,
      uWaveOrigin: uniforms.uWaveOrigin,
      uGlyphTex: uniforms.uGlyphTex
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMatrix;
      uniform float uWaveRadius;
      uniform float uWaveWidth;
      uniform vec3 uWaveOrigin;
      uniform sampler2D uGlyphTex;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      void main() {
        if (uMatrix <= 0.01) discard;

        // Only appear inside the expanding reality-breach sphere
        float dist = length(vWorldPos - uWaveOrigin);
        float reveal = (1.0 - smoothstep(uWaveRadius - 4.0, uWaveRadius + 1.5, dist)) * smoothstep(0.02, 0.25, uMatrix);
        if (reveal <= 0.005) discard;

        // Column grid of sharp falling Matrix code
        vec2 grid = vec2(18.0, 42.0);
        vec2 cellId = floor(vUv * grid);
        vec2 cellUv = fract(vUv * grid);

        float colSeed = hash21(vec2(cellId.x + floor(vWorldPos.x * 0.5), floor(vWorldPos.z * 0.5) + 9.1));
        float speed = 0.22 + colSeed * 0.42;
        float stream = fract(vUv.y * 1.45 + uTime * speed + colSeed * 19.3);

        // Sharp bright head + long trailing green cascade
        float head = smoothstep(0.055, 0.0, stream);
        float trail = pow(1.0 - stream, 3.6);
        float colMask = step(0.32, hash21(vec2(cellId.x, floor(vUv.y * 1.45 + uTime * speed + colSeed * 19.3))));

        // Cycle characters dynamically
        float tick = floor(uTime * (4.0 + colSeed * 8.0) + hash21(cellId) * 32.0);
        float gIdx = floor(hash21(cellId + vec2(tick * 0.17, tick * 0.09)) * 256.0);
        vec2 atlasUv = (vec2(mod(gIdx, 16.0), floor(gIdx / 16.0)) + vec2(cellUv.x, 1.0 - cellUv.y)) / 16.0;
        float glyph = texture2D(uGlyphTex, atlasUv).r;

        // Soft edge vignette so curtain borders are completely invisible in 3D space
        float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x)
                       * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        // Gentle proximity fade so rain doesn't obscure right in front of lens
        float camDist = length(cameraPosition - vWorldPos);
        float camFade = smoothstep(2.2, 7.5, camDist) * (1.0 - smoothstep(65.0, 145.0, camDist));

        float intensity = glyph * (trail * 0.85 + head * 1.65) * (0.28 + 0.72 * colMask) * edgeFade * camFade * reveal;
        if (intensity < 0.015) discard;

        vec3 col = mix(vec3(0.04, 1.15, 0.38), vec3(0.85, 2.0, 1.15), head);
        gl_FragColor = vec4(col * intensity, intensity * 0.78);
      }
    `
  });

  const rainPlaneGeo = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < curtainCount; i++) {
    let x, z;
    if (i < 34) {
      // Hanging dramatically over the river canyon & bridge corridor
      z = (rainRng() - 0.5) * 120;
      x = getRiverCenterX(z) + (rainRng() - 0.5) * 34;
    } else {
      // Spread throughout the surrounding autumn forest & hillsides
      const r = 10 + rainRng() * 78;
      const a = rainRng() * Math.PI * 2;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    }

    const w = 8 + rainRng() * 11;
    const h = 24 + rainRng() * 24;
    const mesh = new THREE.Mesh(rainPlaneGeo, rainMat);
    mesh.position.set(x, h * 0.45 + 1.0, z);
    mesh.scale.set(w, h, 1);
    mesh.rotation.y = rainRng() * Math.PI;
    mesh.frustumCulled = false;
    group.add(mesh);
    rainCurtains.push(mesh);
  }

  // B. Overhead Simulation Construct Celestial Wireframe Dome
  // Fades into the dark Matrix sky showing the valley is inside a computed virtual sphere
  const domeGeo = new THREE.SphereGeometry(280, 48, 24);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uMatrix: uniforms.uMatrix,
      uGlyphTex: uniforms.uGlyphTex
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMatrix;
      varying vec3 vDir;

      void main() {
        if (uMatrix <= 0.02) discard;
        if (vDir.y < -0.05) discard;

        float az = atan(vDir.z, vDir.x) / 3.14159265; // -1..1
        float el = asin(clamp(vDir.y, 0.0, 1.0)) / 1.5707963; // 0..1

        // Crisp spherical coordinate wireframe lines
        vec2 gCoord = vec2(az * 24.0, el * 14.0);
        vec2 g = abs(fract(gCoord - 0.5) - 0.5) / max(fwidth(gCoord), vec2(0.002));
        float grid = 1.0 - min(min(g.x, g.y), 1.0);

        // Sweeping latitude radar scanline rising through the construct sky
        float sweep = exp(-pow(abs(fract(el * 1.2 - uTime * 0.08) - 0.5) * 28.0, 2.0));
        // Horizon emerald atmospheric glow
        float horizonGlow = pow(1.0 - clamp(el, 0.0, 1.0), 3.6) * 0.32;

        float skyFade = smoothstep(0.05, 0.85, uMatrix) * smoothstep(-0.02, 0.14, vDir.y);
        vec3 col = vec3(0.02, 0.72, 0.28) * (grid * 0.34 + horizonGlow)
                 + vec3(0.28, 1.55, 0.72) * sweep * (0.28 + grid * 0.85);
        gl_FragColor = vec4(col * skyFade, skyFade);
      }
    `
  });
  const skyDome = new THREE.Mesh(domeGeo, domeMat);
  skyDome.renderOrder = 1;
  group.add(skyDome);

  // C. Expanding 3D Reality-Breach Energy Shockwave Ring
  const waveRingGeo = new THREE.TorusGeometry(1.0, 0.018, 12, 128);
  waveRingGeo.rotateX(Math.PI / 2);
  const waveRingMat = new THREE.MeshBasicMaterial({
    color: 0x6bff9c,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const waveRing = new THREE.Mesh(waveRingGeo, waveRingMat);
  waveRing.position.set(0, 2.2, 0);
  group.add(waveRing);

  return {
    uniforms,
    group,
    update(time, matrixMix, waveRadius) {
      uniforms.uTime.value = time;
      uniforms.uMatrix.value = matrixMix;
      uniforms.uWaveRadius.value = waveRadius;

      // Update glowing shockfront ring while transitioning between 2m and 210m
      const ringVisible = matrixMix > 0.01 && waveRadius > 1.5 && waveRadius < 215;
      waveRing.visible = ringVisible;
      if (ringVisible) {
        waveRing.scale.set(waveRadius, 1.0 + waveRadius * 0.08, waveRadius);
        const fade = Math.min(1, waveRadius / 12) * (1 - THREE.MathUtils.smoothstep(waveRadius, 165, 215));
        waveRingMat.opacity = fade * 0.65;
      }
    }
  };
}

// ============================================================
// 5. POST-PROCESSING REALITY-GLITCH & PHOSPHOR CRT SHADER PASS
// ============================================================

export const MatrixPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uMatrix: { value: 0 },
    uGlitch: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uMatrix;
    uniform float uGlitch;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // Horizontal digital tear slices during reality breach / déjà vu glitch bursts
      if (uGlitch > 0.005) {
        float sliceY = floor(uv.y * 28.0);
        float sliceRnd = rand(vec2(sliceY, floor(uTime * 22.0)));
        if (sliceRnd > 0.74) {
          float shift = (rand(vec2(sliceY + 4.1, floor(uTime * 26.0))) - 0.5) * 0.075 * uGlitch;
          uv.x = clamp(uv.x + shift, 0.0, 1.0);
        }
      }

      // Chromatic RGB channel split during transition burst + whisper-subtle phosphor dispersion in Matrix mode
      float chroma = uGlitch * 0.011 + uMatrix * 0.0009;
      vec3 col;
      if (chroma > 0.0002) {
        col.r = texture2D(tDiffuse, vec2(clamp(uv.x + chroma, 0.0, 1.0), uv.y)).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, vec2(clamp(uv.x - chroma, 0.0, 1.0), uv.y)).b;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }

      // Subtle green signal burst during active glitch
      if (uGlitch > 0.005) {
        float flashNoise = rand(vec2(floor(uv.y * 180.0), floor(uTime * 35.0)));
        col += vec3(0.02, 0.28, 0.11) * flashNoise * uGlitch * 0.45;
      }

      // Subtle authentic CRT phosphor scanlines + sleek cyber vignette in Simulation mode
      if (uMatrix > 0.01) {
        float scan = 0.96 + 0.04 * sin(uv.y * 780.0 + uTime * 3.0);
        vec2 centered = uv - 0.5;
        float vig = 1.0 - dot(centered, centered) * 0.42 * uMatrix;
        col *= mix(1.0, scan, uMatrix * 0.72) * vig;
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `
};
