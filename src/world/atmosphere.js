import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import {
  WATER_LEVEL,
  getRiverCenterX,
  getTerrainHeight,
  mulberry32
} from './noise.js';
import { patchMaterialWithMatrix } from './matrix.js';

export const TIME_PRESETS = {
  dawn: {
    elevation: 7.5,
    azimuth: -135,
    turbidity: 6.5,
    rayleigh: 2.3,
    mieCoefficient: 0.008,
    mieDirectionalG: 0.86,
    fogColor: 0xd9b9a6,
    fogDensity: 0.0052,
    sunColor: 0xffb980,
    sunIntensity: 2.3,
    hemiSky: 0x9eb8d6,
    hemiGround: 0x5c3e2b,
    hemiIntensity: 0.72,
    exposure: 0.96,
    duskFactor: 0.45
  },
  golden: {
    elevation: 16.0,
    azimuth: -152,
    turbidity: 4.8,
    rayleigh: 1.85,
    mieCoefficient: 0.006,
    mieDirectionalG: 0.84,
    fogColor: 0xdcc2a6,
    fogDensity: 0.0036,
    sunColor: 0xffd196,
    sunIntensity: 3.1,
    hemiSky: 0xa7c5e8,
    hemiGround: 0x6e472b,
    hemiIntensity: 0.82,
    exposure: 1.04,
    duskFactor: 0.18
  },
  sunset: {
    elevation: 5.0,
    azimuth: -164,
    turbidity: 9.2,
    rayleigh: 3.1,
    mieCoefficient: 0.011,
    mieDirectionalG: 0.9,
    fogColor: 0xc9896b,
    fogDensity: 0.0044,
    sunColor: 0xff8b4a,
    sunIntensity: 2.4,
    hemiSky: 0xd9927a,
    hemiGround: 0x4a291a,
    hemiIntensity: 0.64,
    exposure: 0.98,
    duskFactor: 0.78
  },
  twilight: {
    elevation: 1.5,
    azimuth: -172,
    turbidity: 10.5,
    rayleigh: 3.4,
    mieCoefficient: 0.009,
    mieDirectionalG: 0.88,
    fogColor: 0x565a73,
    fogDensity: 0.0048,
    sunColor: 0xd97c5b,
    sunIntensity: 0.95,
    hemiSky: 0x6678a3,
    hemiGround: 0x261c1a,
    hemiIntensity: 0.55,
    exposure: 0.88,
    duskFactor: 1.0
  }
};

export function createAtmosphere(scene, renderer, leafTexture, mistTexture, matrixUniforms) {
  // 1. Physical Sky Dome + Matrix Abyss Eclipse Dome + PMREM Environment Lighting
  const sky = new Sky();
  sky.scale.setScalar(1200);
  scene.add(sky);

  // Smoothly eclipses the golden sky into obsidian Matrix void as simulation reveals itself
  const abyssMat = new THREE.MeshBasicMaterial({
    color: 0x010904,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false
  });
  const abyssDome = new THREE.Mesh(new THREE.SphereGeometry(460, 24, 16), abyssMat);
  abyssDome.visible = false;
  scene.add(abyssDome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  const sunDir = new THREE.Vector3();
  const sunLight = new THREE.DirectionalLight(0xffd196, 3.1);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  const d = 78;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(0xa7c5e8, 0x6e472b, 0.82);
  scene.add(hemiLight);

  const fog = new THREE.FogExp2(0xdcc2a6, 0.0036);
  scene.fog = fog;

  const currentSkyColor = new THREE.Color(0x8fb4db);
  const currentHorizonColor = new THREE.Color(0xe8be8c);
  const currentSunColor = new THREE.Color(0xffd196);
  let currentDuskFactor = 0.18;
  let baseFogDensity = 0.0036;
  let mistSlider = 0.45;

  function applyAtmosphere({
    elevation = 16,
    azimuth = -152,
    turbidity = 4.8,
    rayleigh = 1.85,
    mieCoefficient = 0.006,
    mieDirectionalG = 0.84,
    fogColor = 0xdcc2a6,
    fogDensity = 0.0036,
    sunColor = 0xffd196,
    sunIntensity = 3.1,
    hemiSky = 0xa7c5e8,
    hemiGround = 0x6e472b,
    hemiIntensity = 0.82,
    exposure = 1.04,
    duskFactor = 0.18
  }) {
    const u = sky.material.uniforms;
    u.turbidity.value = turbidity;
    u.rayleigh.value = rayleigh;
    u.mieCoefficient.value = mieCoefficient;
    u.mieDirectionalG.value = mieDirectionalG;

    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    sunDir.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(sunDir);

    sunLight.position.copy(sunDir).multiplyScalar(115);
    sunLight.color.setHex(sunColor);
    sunLight.intensity = sunIntensity;

    hemiLight.color.setHex(hemiSky);
    hemiLight.groundColor.setHex(hemiGround);
    hemiLight.intensity = hemiIntensity;

    fog.color.setHex(fogColor);
    baseFogDensity = fogDensity;
    fog.density = baseFogDensity * (0.55 + mistSlider * 1.15);

    renderer.toneMappingExposure = exposure;

    currentSunColor.setHex(sunColor);
    currentSkyColor.setHex(hemiSky);
    currentHorizonColor.setHex(fogColor);
    currentDuskFactor = duskFactor;

    // Refresh real-time IBL reflection map from the physical sky
    if (envRT) envRT.dispose();
    const skyEnvScene = new THREE.Scene();
    const skyClone = new Sky();
    skyClone.scale.setScalar(100);
    skyClone.material.uniforms.turbidity.value = turbidity;
    skyClone.material.uniforms.rayleigh.value = rayleigh;
    skyClone.material.uniforms.mieCoefficient.value = mieCoefficient;
    skyClone.material.uniforms.mieDirectionalG.value = mieDirectionalG;
    skyClone.material.uniforms.sunPosition.value.copy(sunDir);
    skyEnvScene.add(skyClone);
    envRT = pmrem.fromScene(skyEnvScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55 + (1 - duskFactor) * 0.25;
    skyClone.geometry.dispose();
    skyClone.material.dispose();
  }

  function applyElevationOnly(elevation) {
    // Interpolate smoothly from twilight (1.5°) -> sunset (5°) -> golden (16°) -> bright afternoon (45°)
    const tLow = THREE.MathUtils.clamp((elevation - 1.5) / 14.5, 0, 1);
    const tHigh = THREE.MathUtils.clamp((elevation - 16.0) / 34.0, 0, 1);

    const sunCol = new THREE.Color(0xff7f44)
      .lerp(new THREE.Color(0xffd296), tLow)
      .lerp(new THREE.Color(0xfff1d6), tHigh);
    const fogCol = new THREE.Color(0x5d5a72)
      .lerp(new THREE.Color(0xdcc0a2), Math.pow(tLow, 0.72))
      .lerp(new THREE.Color(0xc9d7e3), tHigh * 0.7);
    const skyCol = new THREE.Color(0x6376a3)
      .lerp(new THREE.Color(0xa6c4e6), tLow)
      .lerp(new THREE.Color(0xb6d6f5), tHigh);

    applyAtmosphere({
      elevation,
      azimuth: -170 + tLow * 18 + tHigh * 28,
      turbidity: 10.0 - tLow * 5.2 - tHigh * 1.6,
      rayleigh: 3.2 - tLow * 1.35 - tHigh * 0.55,
      mieCoefficient: 0.01 - tLow * 0.004,
      mieDirectionalG: 0.89 - tLow * 0.05,
      fogColor: fogCol.getHex(),
      fogDensity: 0.0046 - tLow * 0.001 - tHigh * 0.0008,
      sunColor: sunCol.getHex(),
      sunIntensity: 0.95 + tLow * 2.15 + tHigh * 0.55,
      hemiSky: skyCol.getHex(),
      hemiGround: new THREE.Color(0x2d1f1b).lerp(new THREE.Color(0x754c2e), tLow).getHex(),
      hemiIntensity: 0.55 + tLow * 0.28 + tHigh * 0.14,
      exposure: 0.88 + tLow * 0.16,
      duskFactor: 1.0 - THREE.MathUtils.clamp((elevation - 2.0) / 14.0, 0, 1)
    });
  }

  // ============================================================
  // 2. FALLING SPIRALING 3D AUTUMN LEAVES (1,200 instanced leaves)
  // ============================================================
  const MAX_LEAVES = 1200;
  const leafRng = mulberry32(90909);
  const leafGeo = new THREE.PlaneGeometry(0.24, 0.24);
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTexture,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.65,
    metalness: 0.0
  });
  if (matrixUniforms) {
    patchMaterialWithMatrix(leafMat, matrixUniforms, { mode: 'leaf' });
  }
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, MAX_LEAVES);
  leafMesh.castShadow = false;
  leafMesh.frustumCulled = false;

  const leafColors = [0xd9301e, 0xe85a20, 0xf28d27, 0xf7c538, 0xb8351c, 0xde6e24];
  const leaves = [];
  const lCol = new THREE.Color();

  for (let i = 0; i < MAX_LEAVES; i++) {
    const x = (leafRng() - 0.5) * 90;
    const z = (leafRng() - 0.5) * 90;
    const groundY = Math.max(WATER_LEVEL + 0.04, getTerrainHeight(x, z) + 0.05);
    const y = groundY + leafRng() * 17.5;
    leaves.push({
      x,
      y,
      z,
      fallSpeed: 0.52 + leafRng() * 0.68,
      swayFreq: 1.1 + leafRng() * 1.8,
      swayAmp: 0.6 + leafRng() * 1.1,
      phase: leafRng() * Math.PI * 2,
      rx: leafRng() * Math.PI * 2,
      ry: leafRng() * Math.PI * 2,
      rz: leafRng() * Math.PI * 2,
      spinX: (leafRng() - 0.5) * 2.4,
      spinY: (leafRng() - 0.5) * 2.2,
      spinZ: (leafRng() - 0.5) * 2.0,
      scale: 0.72 + leafRng() * 0.75,
      floatingOnWater: false
    });
    lCol.setHex(leafColors[Math.floor(leafRng() * leafColors.length)]);
    leafMesh.setColorAt(i, lCol);
  }
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  scene.add(leafMesh);

  // ============================================================
  // 3. SOFT DRIFTING RIVER VALLEY MIST RIBBONS
  // ============================================================
  const mistGroup = new THREE.Group();
  const mistMat = new THREE.SpriteMaterial({
    map: mistTexture,
    color: 0xf7e3cf,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    fog: true
  });

  const mistSprites = [];
  const mistRng = mulberry32(44112);
  for (let i = 0; i < 42; i++) {
    const z = -155 + (i / 42) * 290 + (mistRng() - 0.5) * 14;
    const rx = getRiverCenterX(z);
    const x = rx + (mistRng() - 0.5) * 28;
    const y = WATER_LEVEL + 2.2 + mistRng() * 6.5;

    const sprite = new THREE.Sprite(mistMat);
    const s = 26 + mistRng() * 34;
    sprite.scale.set(s * 1.7, s * 0.55, 1);
    sprite.position.set(x, y, z);
    mistGroup.add(sprite);
    mistSprites.push({
      sprite,
      baseX: x,
      baseY: y,
      speed: 0.35 + mistRng() * 0.45,
      phase: mistRng() * Math.PI * 2
    });
  }
  scene.add(mistGroup);

  // ============================================================
  // 4. WARM GOLDEN SUN-DAPPLED DUST MOTES
  // ============================================================
  const moteCount = 320;
  const motePos = new Float32Array(moteCount * 3);
  const moteRng = mulberry32(55221);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3 + 0] = (moteRng() - 0.5) * 65;
    motePos[i * 3 + 1] = 1.5 + moteRng() * 14.0;
    motePos[i * 3 + 2] = (moteRng() - 0.5) * 65;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xffe0a8,
    size: 0.14,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  // ============================================================
  // 5. DISTANT SOARING MIGRATING AUTUMN BIRDS
  // ============================================================
  const birds = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x241a15, side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(0.55, 0.22);
  wingGeo.translate(0.275, 0, 0);

  for (let i = 0; i < 9; i++) {
    const bird = new THREE.Group();
    const leftWing = new THREE.Mesh(wingGeo, birdMat);
    const rightWing = new THREE.Mesh(wingGeo, birdMat);
    rightWing.scale.x = -1;
    bird.add(leftWing, rightWing);
    scene.add(bird);
    birds.push({
      group: bird,
      leftWing,
      rightWing,
      radius: 46 + (i % 4) * 14,
      altitude: 26 + (i % 3) * 6 + Math.sin(i) * 3,
      speed: 0.08 + (i % 3) * 0.015,
      angle: (i / 9) * Math.PI * 2,
      flapPhase: i * 1.3
    });
  }

  // Apply default Golden Hour atmosphere
  applyAtmosphere(TIME_PRESETS.golden);

  const dummy = new THREE.Object3D();
  const matrixFogCol = new THREE.Color(0x021208);
  const matrixSunCol = new THREE.Color(0x4dff92);
  const matrixMoteCol = new THREE.Color(0x4eff96);
  const warmMoteCol = new THREE.Color(0xffe0a8);
  const matrixMistCol = new THREE.Color(0x093d1e);
  const warmBirdCol = new THREE.Color(0x241a15);
  const matrixBirdCol = new THREE.Color(0x4aff94);
  let matrixMix = 0;

  return {
    sunDir,
    sunColor: currentSunColor,
    skyColor: currentSkyColor,
    horizonColor: currentHorizonColor,
    get duskFactor() {
      return currentDuskFactor;
    },
    setPreset(name) {
      const p = TIME_PRESETS[name];
      if (p) applyAtmosphere(p);
      return p;
    },
    setElevation(deg) {
      applyElevationOnly(deg);
    },
    setMist(val01) {
      mistSlider = val01;
      fog.density = baseFogDensity * (0.55 + mistSlider * 1.15);
      mistMat.opacity = 0.04 + mistSlider * 0.34;
    },
    setMatrixMix(m) {
      matrixMix = THREE.MathUtils.clamp(m, 0, 1);
      const skyFade = THREE.MathUtils.smoothstep(matrixMix, 0.06, 0.86);
      abyssDome.visible = skyFade > 0.002;
      abyssMat.opacity = skyFade;

      fog.color.copy(currentHorizonColor).lerp(matrixFogCol, matrixMix);
      fog.density = baseFogDensity * (0.55 + mistSlider * 1.15) * (1.0 + matrixMix * 0.45);

      sunLight.color.copy(currentSunColor).lerp(matrixSunCol, matrixMix);
      moteMat.color.copy(warmMoteCol).lerp(matrixMoteCol, matrixMix);
      birdMat.color.copy(warmBirdCol).lerp(matrixBirdCol, matrixMix);
    },
    update(time, dt, wind01, leafDensity01, focusPos) {
      const activeLeaves = Math.floor(MAX_LEAVES * leafDensity01);
      leafMesh.count = activeLeaves;

      // Update falling & river-drifting autumn leaves around the camera focus area
      const windX = 0.65 + wind01 * 2.8;
      const windZ = 0.28 + wind01 * 1.1;

      for (let i = 0; i < activeLeaves; i++) {
        const lf = leaves[i];

        if (lf.floatingOnWater) {
          // Gently drift downstream on the river surface
          lf.z += (1.1 + wind01 * 0.5) * dt;
          lf.x += Math.sin(time * 0.8 + lf.phase) * 0.15 * dt;
          lf.y = WATER_LEVEL + 0.035;
          lf.ry += 0.3 * dt;
          // Respawn into the canopy once drifted far away
          if (Math.abs(lf.z - focusPos.z) > 52) {
            lf.floatingOnWater = false;
            lf.x = focusPos.x + (Math.random() - 0.5) * 78;
            lf.z = focusPos.z + (Math.random() - 0.5) * 78;
            lf.y = Math.max(WATER_LEVEL + 8, getTerrainHeight(lf.x, lf.z) + 10 + Math.random() * 10);
          }
        } else {
          lf.y -= lf.fallSpeed * (0.75 + wind01 * 0.45) * dt;
          lf.x += (windX + Math.sin(time * lf.swayFreq + lf.phase) * lf.swayAmp) * dt;
          lf.z += (windZ + Math.cos(time * lf.swayFreq * 0.85 + lf.phase) * lf.swayAmp * 0.7) * dt;
          lf.rx += lf.spinX * dt;
          lf.ry += lf.spinY * dt;
          lf.rz += lf.spinZ * dt;

          const groundY = getTerrainHeight(lf.x, lf.z);
          if (groundY < WATER_LEVEL - 0.05 && lf.y <= WATER_LEVEL + 0.04) {
            lf.floatingOnWater = true;
            lf.rx = -Math.PI * 0.5;
            lf.rz = 0;
          } else if (lf.y <= groundY + 0.06) {
            // Recycle leaf back into the autumn canopy near the viewer
            lf.x = focusPos.x + (Math.random() - 0.5) * 82 - windX * 2.5;
            lf.z = focusPos.z + (Math.random() - 0.5) * 82;
            lf.y = Math.max(WATER_LEVEL + 7.5, getTerrainHeight(lf.x, lf.z) + 9 + Math.random() * 11);
          }
        }

        // Keep leaves centered around viewer if they walk far away
        if (Math.abs(lf.x - focusPos.x) > 56) lf.x = focusPos.x + (Math.random() - 0.5) * 82;
        if (Math.abs(lf.z - focusPos.z) > 56) lf.z = focusPos.z + (Math.random() - 0.5) * 82;

        dummy.position.set(lf.x, lf.y, lf.z);
        dummy.rotation.set(lf.rx, lf.ry, lf.rz);
        dummy.scale.setScalar(lf.scale);
        dummy.updateMatrix();
        leafMesh.setMatrixAt(i, dummy.matrix);
      }
      if (activeLeaves > 0) {
        leafMesh.instanceMatrix.needsUpdate = true;
      }

      // Gently drift valley mist along the river canyon
      mistMat.color
        .copy(currentHorizonColor)
        .lerp(new THREE.Color(0xffffff), 0.35)
        .lerp(matrixMistCol, matrixMix);
      for (const m of mistSprites) {
        m.sprite.position.x = m.baseX + Math.sin(time * 0.14 * m.speed + m.phase) * (5 + wind01 * 7);
        m.sprite.position.y = m.baseY + Math.cos(time * 0.11 * m.speed + m.phase) * 0.8;
      }

      // Gently float golden sun motes / green digital data particles
      motes.rotation.y = time * 0.012;
      moteMat.opacity = Math.max(0.15 + (1 - currentDuskFactor) * 0.42, matrixMix * 0.72);

      // Glide migrating birds in wide peaceful arcs over the valley
      for (const b of birds) {
        b.angle += b.speed * dt;
        const bx = Math.cos(b.angle) * b.radius;
        const bz = -35 + Math.sin(b.angle) * b.radius * 0.85;
        const by = b.altitude + Math.sin(time * 0.6 + b.flapPhase) * 1.4;
        b.group.position.set(bx, by, bz);
        b.group.rotation.y = -b.angle;

        const flap = Math.sin(time * 5.2 + b.flapPhase) * 0.48;
        b.leftWing.rotation.z = flap;
        b.rightWing.rotation.z = -flap;
      }
    }
  };
}
