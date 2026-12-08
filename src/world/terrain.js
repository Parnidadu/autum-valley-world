import * as THREE from 'three';
import {
  WORLD_SIZE,
  WATER_LEVEL,
  getRiverCenterX,
  getRiverHalfWidth,
  getTerrainHeight,
  getTerrainSlope,
  getTrailInfluence,
  fbm2D,
  smoothstep,
  clamp
} from './noise.js';
import { patchMaterialWithMatrix, MATRIX_FRAGMENT_COMMON } from './matrix.js';

export function createTerrain(textures, matrixUniforms) {
  const segments = 256;
  const geom = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const count = pos.count;

  // aSplat: x = pebbles/shore, y = leafLitter, z = rockCliff, w = trail
  const splat = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const rx = getRiverCenterX(z);
    const halfW = getRiverHalfWidth(z);
    const dist = Math.abs(x - rx);
    const slope = getTerrainSlope(x, z);
    const trail = getTrailInfluence(x, z);

    // Riverbank pebbles & wet stones
    const pebbleW = 1.0 - smoothstep(halfW - 0.5, halfW + 4.4, dist);

    // Rocky mountain cliffs on steep slopes or high peaks
    const rockW = clamp(
      smoothstep(0.18, 0.42, slope) + smoothstep(26.0, 52.0, y) * 0.72,
      0,
      1
    );

    // Forest floor fallen autumn leaves (richly patched across wooded hillsides)
    const leafPatch = fbm2D(x * 0.032 + 5.1, z * 0.032 - 3.7, 4) * 0.5 + 0.5;
    const forestBand =
      smoothstep(halfW + 2.5, halfW + 10.0, dist) * (1.0 - smoothstep(32.0, 48.0, y));
    const leafW = clamp(forestBand * smoothstep(0.26, 0.68, leafPatch) * (1.0 - rockW * 0.85), 0, 1);

    splat[i * 4 + 0] = pebbleW;
    splat[i * 4 + 1] = leafW;
    splat[i * 4 + 2] = rockW;
    splat[i * 4 + 3] = trail;
  }

  geom.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4));
  geom.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTexLeaf = { value: textures.leafLitter };
    shader.uniforms.uTexGrass = { value: textures.grass };
    shader.uniforms.uTexRock = { value: textures.rock };
    shader.uniforms.uTexPebbles = { value: textures.pebbles };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSplat;
        varying vec4 vSplat;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSplat = aSplat;
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTexLeaf;
        uniform sampler2D uTexGrass;
        uniform sampler2D uTexRock;
        uniform sampler2D uTexPebbles;
        varying vec4 vSplat;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        // Dual-scale sampling eliminates any visible UV tiling across wide landscapes
        vec3 sampleMultiScale(sampler2D tex, vec2 worldXZ, float scaleNear, float scaleFar) {
          vec3 c1 = texture2D(tex, worldXZ * scaleNear).rgb;
          vec3 c2 = texture2D(tex, worldXZ * scaleFar + vec2(0.37, 0.61)).rgb;
          return mix(c1, c2, 0.42);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        vec2 wxz = vWorldPos.xz;
        vec3 colGrass = sampleMultiScale(uTexGrass, wxz, 0.095, 0.026);
        vec3 colLeaf = sampleMultiScale(uTexLeaf, wxz, 0.13, 0.038);
        vec3 colRock = sampleMultiScale(uTexRock, wxz, 0.06, 0.018);
        vec3 colPebble = sampleMultiScale(uTexPebbles, wxz, 0.19, 0.065);

        // Subtle macro autumn hillside variation (warm ochre/amber meadow patches)
        float macroTone = sin(wxz.x * 0.028 + sin(wxz.y * 0.021)) * 0.5 + 0.5;
        colGrass = mix(colGrass, colGrass * vec3(1.16, 0.96, 0.72), macroTone * 0.48);

        // Blend grass -> fallen autumn leaf carpet
        vec3 ground = mix(colGrass, colLeaf, vSplat.y);

        // Blend worn woodland earth footpath
        vec3 trailCol = mix(colPebble * vec3(0.86, 0.74, 0.60), colLeaf * 0.78, 0.35);
        ground = mix(ground, trailCol, vSplat.w * 0.85);

        // Blend shoreline river pebbles
        ground = mix(ground, colPebble, vSplat.x);

        // Blend steep mountain granite cliffs with mossy crevices
        float cliffSlope = smoothstep(0.68, 0.92, 1.0 - vWorldNormal.y);
        float rockMask = clamp(max(vSplat.z, cliffSlope), 0.0, 1.0);
        ground = mix(ground, colRock, rockMask);

        // High alpine ridge scree & soft early autumn frost dusting on highest distant peaks
        float frostBand = smoothstep(43.0, 62.0, vWorldPos.y) * smoothstep(0.42, 0.78, vWorldNormal.y);
        vec3 alpineFrost = vec3(0.86, 0.88, 0.92);
        ground = mix(ground, alpineFrost, frostBand * 0.62);

        // Darken wet shoreline stones right near water level
        float wetMask = 1.0 - smoothstep(-0.2, 0.65, vWorldPos.y);
        ground *= mix(1.0, 0.56, wetMask);

        diffuseColor.rgb *= ground;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wetGloss = 1.0 - smoothstep(-0.1, 0.52, vWorldPos.y);
        roughnessFactor = mix(roughnessFactor, 0.24, wetGloss * 0.85);
        `
      );
  };

  if (matrixUniforms) {
    patchMaterialWithMatrix(mat, matrixUniforms, { mode: 'terrain' });
  }

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export function createRiver(waterNormalMap, matrixUniforms) {
  // Build a custom flowing river ribbon following the exact valley channel
  const zSteps = 220;
  const xSteps = 22;
  const zMin = -188;
  const zMax = 188;

  const positions = [];
  const uvs = [];
  const depths = [];
  const indices = [];

  for (let iz = 0; iz <= zSteps; iz++) {
    const vz = iz / zSteps;
    const z = zMin + vz * (zMax - zMin);
    const centerX = getRiverCenterX(z);
    const halfW = getRiverHalfWidth(z) + 3.4; // tuck neatly under banks

    for (let ix = 0; ix <= xSteps; ix++) {
      const ux = ix / xSteps;
      const x = centerX + (ux * 2.0 - 1.0) * halfW;
      positions.push(x, WATER_LEVEL, z);
      uvs.push(ux * 3.0, vz * 48.0);

      const bedY = getTerrainHeight(x, z);
      const depth = Math.max(0.0, WATER_LEVEL - bedY);
      depths.push(depth);
    }
  }

  const rowStride = xSteps + 1;
  for (let iz = 0; iz < zSteps; iz++) {
    for (let ix = 0; ix < xSteps; ix++) {
      const a = iz * rowStride + ix;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uNormalMap: { value: waterNormalMap },
      uSunDir: { value: new THREE.Vector3(0.4, 0.35, -0.8).normalize() },
      uSunColor: { value: new THREE.Color(0xffdca8) },
      uSkyColor: { value: new THREE.Color(0x9ab8d9) },
      uHorizonColor: { value: new THREE.Color(0xf0be86) },
      uFoliageReflect: { value: new THREE.Color(0x8e421c) },
      uWind: { value: 0.55 }
    }
  ]);

  // Share live uniform references with the global Matrix system (not cloned)
  if (matrixUniforms) {
    uniforms.uMatrixTime = matrixUniforms.uTime;
    uniforms.uMatrixMix = matrixUniforms.uMatrix;
    uniforms.uWaveRadius = matrixUniforms.uWaveRadius;
    uniforms.uWaveWidth = matrixUniforms.uWaveWidth;
    uniforms.uWaveOrigin = matrixUniforms.uWaveOrigin;
    uniforms.uMatrixGlyphTex = matrixUniforms.uGlyphTex;
  }

  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute float aDepth;
      uniform float uTime;
      uniform float uWind;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vDepth;

      void main() {
        vUv = uv;
        vDepth = aDepth;
        vec3 pos = position;
        // Subtle natural surface swell
        float wave = sin(pos.z * 0.55 - uTime * 1.9 + pos.x * 0.35) * 0.025
                   + cos(pos.x * 0.9 + pos.z * 0.3 - uTime * 1.35) * 0.016;
        pos.y += wave * (0.4 + uWind * 0.9) * smoothstep(0.0, 0.45, aDepth);

        vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform sampler2D uNormalMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFoliageReflect;
      uniform float uWind;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vDepth;
      ${MATRIX_FRAGMENT_COMMON}

      void main() {
        // Dual scrolling normal maps flowing smoothly downstream (+Z)
        float flowSpeed = 0.24 + uWind * 0.12;
        vec2 uv1 = vUv * vec2(1.4, 1.1) + vec2(0.02 * sin(uTime * 0.3), -uTime * flowSpeed);
        vec2 uv2 = vUv * vec2(2.6, 2.2) + vec2(-0.03 * cos(uTime * 0.25), -uTime * flowSpeed * 1.48);

        vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
        vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
        // Convert tangent-space normal map (Z up) to world Y-up river normal
        vec3 combined = normalize(vec3(
          (n1.x + n2.x * 0.72) * (0.28 + uWind * 0.22),
          1.0,
          (n1.y + n2.y * 0.72) * (0.28 + uWind * 0.22)
        ));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float NdotV = max(dot(combined, viewDir), 0.001);

        // Schlick Fresnel reflection for lifelike water
        float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

        // Water body color: clear amber-olive in shallows -> deep emerald-slate in channel center
        float depthT = smoothstep(0.05, 1.85, vDepth);
        vec3 shallowCol = vec3(0.24, 0.27, 0.19);
        vec3 deepCol = vec3(0.05, 0.11, 0.13);
        vec3 waterBody = mix(shallowCol, deepCol, depthT);

        // Reflected environment: sky zenith, warm autumn horizon, and crimson-gold canyon banks!
        vec3 reflDir = reflect(-viewDir, combined);
        float skyGrad = smoothstep(-0.05, 0.55, reflDir.y);
        vec3 envReflect = mix(uHorizonColor, uSkyColor, skyGrad);

        // Subtle warm autumn tree reflections near the riverbanks
        float bankProximity = 1.0 - smoothstep(0.25, 1.55, vDepth);
        float shimmer = 0.5 + 0.5 * sin(vWorldPos.z * 0.18 + combined.x * 5.0);
        envReflect = mix(envReflect, uFoliageReflect * (0.75 + 0.45 * shimmer), bankProximity * 0.48);

        // Crisp sparkling sun specular highlights
        vec3 halfVec = normalize(uSunDir + viewDir);
        float specTight = pow(max(dot(combined, halfVec), 0.0), 320.0) * 3.4;
        float specBroad = pow(max(dot(combined, halfVec), 0.0), 38.0) * 0.26;
        vec3 specular = uSunColor * (specTight + specBroad);

        // Delicate shoreline & shallow rapid foam ribbons
        float foamNoise = (n1.x * 0.5 + 0.5) * (n2.y * 0.5 + 0.5);
        float shoreFoam = (1.0 - smoothstep(0.02, 0.34, vDepth)) * smoothstep(0.22, 0.62, foamNoise);
        // Subtle foam around bridge piers at z ~ 0, x ~ +-5.4
        float pierDistL = length(vWorldPos.xz - vec2(-5.4, 0.0));
        float pierDistR = length(vWorldPos.xz - vec2(5.4, 0.0));
        float pierFoam = (1.0 - smoothstep(0.95, 2.3, min(pierDistL, pierDistR))) * smoothstep(0.18, 0.55, foamNoise);
        float foam = clamp(shoreFoam * 0.62 + pierFoam * 0.72, 0.0, 0.85);

        vec3 color = mix(waterBody, envReflect, clamp(fresnel * 0.92 + 0.12, 0.0, 0.96)) + specular;
        color = mix(color, mix(vec3(0.95, 0.93, 0.9), uHorizonColor, 0.22), foam);

        // Soft transparent fade right at the water edge so shoreline pebbles peek through naturally
        float alpha = clamp(smoothstep(0.0, 0.38, vDepth) * 0.88 + fresnel * 0.28 + foam * 0.35, 0.0, 0.97);

        // Matrix Simulation transformation: river becomes a surging luminous emerald data stream!
        if (uMatrixMix > 0.001) {
          vec2 mWave = getMatrixWaveMask(vWorldPos);
          float mMask = mWave.x;
          float mRim = mWave.y;
          if (mMask > 0.001 || mRim > 0.001) {
            // Fast flowing Matrix data packets racing downstream along river UVs
            vec2 streamCoord = vec2(vUv.x * 4.5, -vUv.y * 2.2);
            vec2 dataCode = sampleMatrixCodePlane(streamCoord, 1.35, 2.6);

            // Glowing channel grid & flowing neon wave lines
            vec2 flowGrid = abs(fract(vec2(vUv.x * 3.0, vUv.y * 1.4 - uTime * 0.55) - 0.5) - 0.5)
                          / max(fwidth(vec2(vUv.x * 3.0, vUv.y * 1.4)), vec2(0.002));
            float wire = 1.0 - min(min(flowGrid.x, flowGrid.y), 1.0);
            float pulseWave = smoothstep(0.65, 1.0, sin(vWorldPos.z * 0.45 - uTime * 3.6 + combined.x * 4.0));

            vec3 simRiver = vec3(0.004, 0.038, 0.020);
            simRiver += vec3(0.04, 0.92, 0.42) * wire * 0.52;
            simRiver += vec3(0.06, 1.25, 0.48) * dataCode.x * 1.15;
            simRiver += vec3(0.82, 1.9, 1.15) * dataCode.y * 1.4;
            simRiver += vec3(0.14, 1.15, 0.58) * (foam * 0.95 + fresnel * 0.45 + pulseWave * 0.32);

            color = mix(color, simRiver, mMask);
            color += vec3(0.55, 2.4, 1.2) * mRim * 1.4;
            alpha = mix(alpha, max(alpha, 0.88), mMask);
          }
        }

        gl_FragColor = vec4(color, alpha);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 2;

  return {
    mesh,
    uniforms,
    update(time, wind, sunDir, sunColor, skyColor, horizonColor) {
      uniforms.uTime.value = time;
      uniforms.uWind.value = wind;
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uHorizonColor.value.copy(horizonColor);
    }
  };
}
