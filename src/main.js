import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  getRiverCenterX,
  getWalkableHeight,
  clamp
} from './world/noise.js';
import {
  createBarkTextures,
  createFoliageClusterTexture,
  createSingleLeafTexture,
  createTerrainTextures,
  createWoodPlankTextures,
  createStoneMasonryTextures,
  createWaterNormalMap,
  createMistTexture
} from './world/textures.js';
import { createTerrain, createRiver } from './world/terrain.js';
import { createWoodenBridge } from './world/bridge.js';
import { createValleyFoliage } from './world/foliage.js';
import { createAtmosphere, TIME_PRESETS } from './world/atmosphere.js';
import { createNatureAudio } from './world/audio.js';
import { createMatrixSystem, MatrixPostShader } from './world/matrix.js';

// ============================================================
// CURATED SCENIC VIEWPOINTS
// ============================================================
const VIEWPOINTS = {
  overlook: {
    pos: new THREE.Vector3(-21.5, 9.4, 27.0),
    target: new THREE.Vector3(0.0, 3.6, -14.0)
  },
  bridge: {
    pos: new THREE.Vector3(-12.4, 4.15, 1.35),
    target: new THREE.Vector3(8.5, 3.55, -3.5)
  },
  riverbank: {
    pos: new THREE.Vector3(9.4, 2.05, 18.2),
    target: new THREE.Vector3(-1.2, 2.9, -4.5)
  },
  birch: {
    pos: new THREE.Vector3(24.0, 6.2, -18.5),
    target: new THREE.Vector3(-2.0, 3.2, 1.5)
  },
  ridge: {
    pos: new THREE.Vector3(-56.0, 29.5, 42.0),
    target: new THREE.Vector3(2.0, 4.5, -24.0)
  }
};

// Cinematic scenic glide spline curving through the autumn valley
const CINEMATIC_CAM_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-22, 10.5, 30),
    new THREE.Vector3(-8, 6.2, 14),
    new THREE.Vector3(6, 5.2, -8),
    new THREE.Vector3(19, 8.8, -30),
    new THREE.Vector3(-6, 13.5, -52),
    new THREE.Vector3(-34, 17.0, -24),
    new THREE.Vector3(-38, 15.5, 12)
  ],
  true,
  'catmullrom',
  0.5
);

const CINEMATIC_LOOK_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(0, 3.2, -4),
    new THREE.Vector3(0, 3.0, -14),
    new THREE.Vector3(-4, 3.4, -30),
    new THREE.Vector3(-6, 4.0, -14),
    new THREE.Vector3(0, 3.4, 0),
    new THREE.Vector3(2, 3.2, -6),
    new THREE.Vector3(-2, 3.5, -4)
  ],
  true,
  'catmullrom',
  0.5
);

// Loading progress helper
const progressEl = document.getElementById('progress-fill');
const statusEl = document.getElementById('loading-status');
function setProgress(pct, msg) {
  if (progressEl) progressEl.style.width = `${pct}%`;
  if (statusEl && msg) statusEl.textContent = msg;
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

async function initWorld() {
  const container = document.getElementById('canvas-container');

  // 1. Renderer setup with ACES Filmic Tone Mapping & crisp soft shadows
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true // enables crisp Photo Snapshot button
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    52,
    window.innerWidth / window.innerHeight,
    0.25,
    1400
  );
  camera.position.copy(VIEWPOINTS.overlook.pos);

  // OrbitControls
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.maxPolarAngle = Math.PI * 0.488;
  controls.minDistance = 4.0;
  controls.maxDistance = 135.0;
  controls.target.copy(VIEWPOINTS.overlook.target);
  controls.update();

  // Post-processing: RenderPass + delicate high-threshold UnrealBloom + ACES OutputPass
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.26, // subtle atmospheric bloom strength
    0.58, // soft radius
    0.88  // high threshold so only sun, water glints, and bridge lanterns glow
  );
  composer.addPass(bloomPass);
  const matrixPostPass = new ShaderPass(MatrixPostShader);
  composer.addPass(matrixPostPass);
  composer.addPass(new OutputPass());

  // 1b. Matrix Simulation Construct System (shared shader uniforms + 3D digital rain + construct sky dome)
  const matrix = createMatrixSystem(scene);

  // 2. Generate high-res procedural PBR botanical & landscape textures
  setProgress(18, 'Painting botanical maple, birch & oak foliage…');
  await nextFrame();

  const assets = {
    barkDark: createBarkTextures('dark'),
    barkBirch: createBarkTextures('birch'),
    foliage: {
      maple: createFoliageClusterTexture('maple'),
      birch: createFoliageClusterTexture('birch'),
      oak: createFoliageClusterTexture('oak'),
      pine: createFoliageClusterTexture('pine')
    },
    singleLeaf: createSingleLeafTexture(),
    terrain: createTerrainTextures(),
    wood: createWoodPlankTextures(),
    stone: createStoneMasonryTextures(),
    waterNormal: createWaterNormalMap(),
    mist: createMistTexture()
  };

  setProgress(44, 'Sculpting mountain valley & carving river channel…');
  await nextFrame();

  // 3. Terrain & Animated Mountain River
  const terrainMesh = createTerrain(assets.terrain, matrix.uniforms);
  scene.add(terrainMesh);

  const river = createRiver(assets.waterNormal, matrix.uniforms);
  scene.add(river.mesh);

  setProgress(62, 'Crafting arched timber footbridge & oil lanterns…');
  await nextFrame();

  // 4. Handcrafted Arched Wooden Footbridge
  const bridge = createWoodenBridge(assets.wood, assets.stone, matrix.uniforms);
  scene.add(bridge.group);

  setProgress(78, 'Planting crimson maples, golden birches & meadow grass…');
  await nextFrame();

  // 5. Multi-species Autumn Forest, Grass, Reeds, Mossy Boulders
  const foliage = createValleyFoliage(assets, matrix.uniforms);
  scene.add(foliage.group);

  setProgress(92, 'Generating golden-hour sky, falling leaves & valley mist…');
  await nextFrame();

  // 6. Physical Sky, PMREM Environment, Falling Leaves, Mist & Birds
  const atmosphere = createAtmosphere(scene, renderer, assets.singleLeaf, assets.mist, matrix.uniforms);
  const audio = createNatureAudio();

  setProgress(100, 'Welcome to Autumn Valley');
  await nextFrame();

  // Fade out loading screen & reveal HUD
  const loader = document.getElementById('loading-screen');
  const hud = document.getElementById('hud');
  loader.classList.add('fade-out');
  hud.classList.remove('hidden');

  // ============================================================
  // INTERACTION STATE: CAMERA MODES, WALK CONTROLS, SMOOTH TRANSITIONS
  // ============================================================
  let mode = 'orbit'; // 'orbit' | 'walk' | 'cinematic'
  let wind01 = 0.55;
  let leafDensity01 = 0.75;
  let cinematicT = 0.0;

  // Smooth camera transition tween for viewpoint buttons
  let transition = null;
  function flyToViewpoint(vpKey) {
    const vp = VIEWPOINTS[vpKey];
    if (!vp) return;
    if (mode !== 'orbit') setCameraMode('orbit');
    transition = {
      startPos: camera.position.clone(),
      endPos: vp.pos.clone(),
      startTarget: controls.target.clone(),
      endTarget: vp.target.clone(),
      t: 0,
      duration: 1.55
    };
  }

  // First-person Walk Mode state
  const walkKeys = new Set();
  const walkEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let isPointerLocked = false;
  let walkBobPhase = 0;

  const walkHint = document.getElementById('walk-hint');

  function setCameraMode(nextMode) {
    mode = nextMode;
    transition = null;

    document.querySelectorAll('.pill[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    if (mode === 'orbit') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      controls.enabled = true;
      walkHint.classList.add('hidden');
    } else if (mode === 'walk') {
      controls.enabled = false;
      walkHint.classList.remove('hidden');
      // Place walker gently on the west bridge approach if currently high in the sky
      if (camera.position.y > getWalkableHeight(camera.position.x, camera.position.z) + 6) {
        camera.position.set(-14.5, getWalkableHeight(-14.5, 2.2) + 1.72, 2.2);
        camera.lookAt(0, 3.6, 0);
      } else {
        camera.position.y = getWalkableHeight(camera.position.x, camera.position.z) + 1.72;
      }
      walkEuler.setFromQuaternion(camera.quaternion, 'YXZ');
      walkEuler.x = clamp(walkEuler.x, -1.1, 1.1);
    } else if (mode === 'cinematic') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      controls.enabled = false;
      walkHint.classList.add('hidden');
    }
  }

  // Pointer lock & mouse-look for Walk mode
  renderer.domElement.addEventListener('click', () => {
    if (mode === 'walk' && document.pointerLockElement !== renderer.domElement) {
      renderer.domElement.requestPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    isPointerLocked = document.pointerLockElement === renderer.domElement;
  });

  document.addEventListener('mousemove', (e) => {
    if (mode !== 'walk' || !isPointerLocked) return;
    walkEuler.y -= e.movementX * 0.0022;
    walkEuler.x = clamp(walkEuler.x - e.movementY * 0.0022, -1.25, 1.25);
    camera.quaternion.setFromEuler(walkEuler);
  });

  // ============================================================
  // SIMULATION THEORY — MATRIX REALITY TRANSITION STATE
  // ============================================================
  let matrixProgress = 0.0; // 0 = Pure Autumn Reality, 1 = Full Matrix Simulation
  let matrixTarget = 0.0;
  let matrixAutoAnimating = false;
  let glitchIntensity = 0.0;

  const btnMatrix = document.getElementById('btn-matrix');
  const btnMatrixLabel = btnMatrix.querySelector('span');
  const sliderMatrix = document.getElementById('slider-matrix');
  const valMatrix = document.getElementById('val-matrix');
  const simBanner = document.getElementById('sim-banner');
  const simStatusText = document.getElementById('sim-status-text');
  const brandKicker = document.getElementById('brand-kicker');
  const brandTitle = document.getElementById('brand-title');

  function updateMatrixUI(p) {
    const pct = Math.round(p * 100);
    sliderMatrix.value = (p * 100).toFixed(1);
    valMatrix.textContent = `${pct}%`;

    const inSim = p > 0.28;
    document.body.classList.toggle('matrix-mode', inSim);
    btnMatrix.classList.toggle('active', matrixTarget > 0.5 || p > 0.5);
    btnMatrixLabel.textContent = (matrixTarget > 0.5 || (!matrixAutoAnimating && p > 0.5))
      ? 'Restore Reality'
      : 'Break Reality';

    if (p > 0.02) {
      simBanner.classList.remove('hidden');
      if (p < 0.96) {
        const radiusMeters = Math.round(Math.pow(p, 1.35) * 255);
        simStatusText.textContent = `REALITY VEIL BREACHING // SCAN RADIUS: ${radiusMeters}m // REALITY: ${100 - pct}%`;
      } else {
        simStatusText.textContent = 'SIMULATION CONSTRUCT ACTIVE // AUTUMN_VALLEY_04 // PRESS M TO RESTORE REALITY';
      }
    } else {
      simBanner.classList.add('hidden');
    }

    if (inSim) {
      brandKicker.textContent = 'CONSTRUCT // SEED 0xA7F4';
      brandTitle.textContent = 'Autumn_Valley.sim';
    } else {
      brandKicker.textContent = 'SCENIC 3D WORLD';
      brandTitle.textContent = 'Autumn Valley';
    }
  }

  function triggerMatrixTransition(enterMatrix) {
    matrixTarget = enterMatrix ? 1.0 : 0.0;
    matrixAutoAnimating = true;
    glitchIntensity = 1.0; // Sharp cinematic reality-breach glitch burst!
    audio.playRealityGlitch(enterMatrix);
    updateMatrixUI(matrixProgress);
  }

  btnMatrix.addEventListener('click', () => {
    const shouldEnter = matrixTarget < 0.5 && matrixProgress < 0.5;
    triggerMatrixTransition(shouldEnter);
  });

  sliderMatrix.addEventListener('input', () => {
    matrixAutoAnimating = false;
    matrixProgress = parseFloat(sliderMatrix.value) / 100;
    matrixTarget = matrixProgress;
    glitchIntensity = Math.max(glitchIntensity, 0.22);
    updateMatrixUI(matrixProgress);
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') {
      hud.classList.toggle('ui-hidden');
      return;
    }
    if (e.code === 'KeyM') {
      const shouldEnter = matrixTarget < 0.5 && matrixProgress < 0.5;
      triggerMatrixTransition(shouldEnter);
      return;
    }
    walkKeys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    walkKeys.delete(e.code);
  });

  // Cancel viewpoint tween if user manually drags orbit camera
  controls.addEventListener('start', () => {
    transition = null;
  });

  // ============================================================
  // HUD CONTROLS WIRING
  // ============================================================
  document.querySelectorAll('.pill[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setCameraMode(btn.dataset.mode));
  });

  document.querySelectorAll('.vp-btn[data-vp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.vp-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      flyToViewpoint(btn.dataset.vp);
    });
  });

  // Atmosphere panel toggle
  const panel = document.getElementById('control-panel');
  const btnTogglePanel = document.getElementById('btn-toggle-panel');
  btnTogglePanel.addEventListener('click', () => {
    const isCollapsed = panel.classList.toggle('collapsed');
    btnTogglePanel.classList.toggle('active', !isCollapsed);
  });

  // Time of Day presets
  const sliderSun = document.getElementById('slider-sun');
  const valSun = document.getElementById('val-sun');
  document.querySelectorAll('.preset-btn[data-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.time;
      document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      atmosphere.setPreset(preset);
      const deg = TIME_PRESETS[preset].elevation;
      sliderSun.value = deg;
      valSun.textContent = `${deg}°`;
    });
  });

  sliderSun.addEventListener('input', () => {
    const deg = parseFloat(sliderSun.value);
    valSun.textContent = `${deg.toFixed(1).replace(/\.0$/, '')}°`;
    atmosphere.setElevation(deg);
  });

  const sliderWind = document.getElementById('slider-wind');
  const valWind = document.getElementById('val-wind');
  sliderWind.addEventListener('input', () => {
    const pct = parseInt(sliderWind.value, 10);
    valWind.textContent = `${pct}%`;
    wind01 = pct / 100;
    audio.setWind(wind01);
  });

  const sliderMist = document.getElementById('slider-mist');
  const valMist = document.getElementById('val-mist');
  sliderMist.addEventListener('input', () => {
    const pct = parseInt(sliderMist.value, 10);
    valMist.textContent = `${pct}%`;
    atmosphere.setMist(pct / 100);
  });

  const sliderLeaves = document.getElementById('slider-leaves');
  const valLeaves = document.getElementById('val-leaves');
  sliderLeaves.addEventListener('input', () => {
    const pct = parseInt(sliderLeaves.value, 10);
    valLeaves.textContent = `${pct}%`;
    leafDensity01 = pct / 100;
  });

  // Nature Audio toggle
  const btnAudio = document.getElementById('btn-audio');
  const mute1 = document.getElementById('audio-mute-1');
  const mute2 = document.getElementById('audio-mute-2');
  const wave1 = document.getElementById('audio-wave-1');
  const wave2 = document.getElementById('audio-wave-2');

  btnAudio.addEventListener('click', () => {
    const on = audio.toggle();
    audio.setWind(wind01);
    btnAudio.classList.toggle('active', on);
    btnAudio.querySelector('span').textContent = on ? 'Sound On' : 'Sound Off';
    mute1.classList.toggle('hidden', on);
    mute2.classList.toggle('hidden', on);
    wave1.classList.toggle('hidden', !on);
    wave2.classList.toggle('hidden', !on);
  });

  // Photo Snapshot button
  document.getElementById('btn-snapshot').addEventListener('click', () => {
    composer.render();
    const link = document.createElement('a');
    link.download = `autumn-valley-${Date.now()}.png`;
    link.href = renderer.domElement.toDataURL('image/png');
    link.click();
  });

  // Responsive resize
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  // ============================================================
  // MAIN ANIMATION LOOP
  // ============================================================
  const clock = new THREE.Clock();
  const fwdVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const lookTargetTmp = new THREE.Vector3();
  const foliageSunCol = new THREE.Color();

  function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    // 1. Camera Mode Updates
    if (mode === 'orbit') {
      if (transition) {
        transition.t += dt / transition.duration;
        const u = clamp(transition.t, 0, 1);
        // Smooth quintic ease-in-out
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        camera.position.lerpVectors(transition.startPos, transition.endPos, ease);
        controls.target.lerpVectors(transition.startTarget, transition.endTarget, ease);
        if (u >= 1) transition = null;
      }
      controls.update();

      // Keep orbit camera softly above ground so it never clips under hillsides
      const minCamY = getWalkableHeight(camera.position.x, camera.position.z) + 1.1;
      if (camera.position.y < minCamY) {
        camera.position.y = minCamY;
      }
    } else if (mode === 'walk') {
      const speed = (walkKeys.has('ShiftLeft') || walkKeys.has('ShiftRight')) ? 10.5 : 5.4;
      fwdVec.set(0, 0, -1).applyQuaternion(camera.quaternion);
      fwdVec.y = 0;
      if (fwdVec.lengthSq() > 0.0001) fwdVec.normalize();
      rightVec.crossVectors(fwdVec, camera.up).normalize();

      let moveX = 0;
      let moveZ = 0;
      if (walkKeys.has('KeyW') || walkKeys.has('ArrowUp')) { moveX += fwdVec.x; moveZ += fwdVec.z; }
      if (walkKeys.has('KeyS') || walkKeys.has('ArrowDown')) { moveX -= fwdVec.x; moveZ -= fwdVec.z; }
      if (walkKeys.has('KeyD') || walkKeys.has('ArrowRight')) { moveX += rightVec.x; moveZ += rightVec.z; }
      if (walkKeys.has('KeyA') || walkKeys.has('ArrowLeft')) { moveX -= rightVec.x; moveZ -= rightVec.z; }

      const moveLen = Math.hypot(moveX, moveZ);
      if (moveLen > 0.001) {
        moveX = (moveX / moveLen) * speed * dt;
        moveZ = (moveZ / moveLen) * speed * dt;
        const nextX = clamp(camera.position.x + moveX, -135, 135);
        const nextZ = clamp(camera.position.z + moveZ, -135, 135);
        camera.position.x = nextX;
        camera.position.z = nextZ;
        walkBobPhase += dt * (speed > 7 ? 11.5 : 7.8);
      }

      const groundY = getWalkableHeight(camera.position.x, camera.position.z);
      const bob = moveLen > 0.001 ? Math.sin(walkBobPhase) * 0.055 : Math.sin(elapsed * 1.4) * 0.012;
      const targetY = groundY + 1.72 + bob;
      camera.position.y += (targetY - camera.position.y) * Math.min(1, dt * 10);
    } else if (mode === 'cinematic') {
      cinematicT = (cinematicT + dt * 0.0145) % 1.0;
      CINEMATIC_CAM_CURVE.getPointAt(cinematicT, camera.position);
      CINEMATIC_LOOK_CURVE.getPointAt(cinematicT, lookTargetTmp);
      camera.lookAt(lookTargetTmp);
    }

    // 2. Matrix Simulation Transition Choreography
    if (matrixAutoAnimating) {
      const dir = matrixTarget > matrixProgress ? 1 : -1;
      // ~4.3s dramatic outward reality-peel sweep, ~3.2s smooth reality restoration
      const rate = dir > 0 ? 0.235 : 0.31;
      matrixProgress = clamp(matrixProgress + dir * rate * dt, 0, 1);
      if ((dir > 0 && matrixProgress >= matrixTarget) || (dir < 0 && matrixProgress <= matrixTarget)) {
        matrixProgress = matrixTarget;
        matrixAutoAnimating = false;
      }
      updateMatrixUI(matrixProgress);
    }

    // Decay reality-breach glitch shock cleanly
    glitchIntensity = Math.max(0, glitchIntensity - dt * 1.45);
    // Subtle occasional déjà-vu micro-flicker while fully inside the simulation
    const microGlitch =
      matrixProgress > 0.85 && Math.sin(elapsed * 1.7) * Math.sin(elapsed * 4.3) > 0.982
        ? 0.14
        : 0.0;

    // Non-linear radius curve: starts mesmerizingly slow across the bridge & nearby maples, then sweeps the mountains!
    const waveRadius = matrixProgress <= 0.001 ? 0.0 : Math.pow(matrixProgress, 1.38) * 255.0;
    const matrixMix = clamp(matrixProgress * 1.12, 0, 1);

    // Boost emerald phosphor bloom dynamically as Matrix reveals itself
    bloomPass.strength = THREE.MathUtils.lerp(0.26, 0.56, matrixMix);
    bloomPass.threshold = THREE.MathUtils.lerp(0.88, 0.50, matrixMix);

    matrix.update(elapsed, matrixMix, waveRadius);
    atmosphere.setMatrixMix(matrixMix);
    audio.setMatrixMix(matrixMix);

    matrixPostPass.uniforms.uTime.value = elapsed;
    matrixPostPass.uniforms.uMatrix.value = matrixMix;
    matrixPostPass.uniforms.uGlitch.value = Math.min(1, glitchIntensity + microGlitch);

    // 3. Dynamic World Systems Updates
    const sunDir = atmosphere.sunDir;

    river.update(elapsed, wind01, sunDir, atmosphere.sunColor, atmosphere.skyColor, atmosphere.horizonColor);
    foliageSunCol.copy(atmosphere.sunColor).multiplyScalar(1.0 - matrixMix * 0.92);
    foliage.update(elapsed, wind01, sunDir, foliageSunCol);
    bridge.update(elapsed, atmosphere.duskFactor, matrixMix);
    atmosphere.update(elapsed, dt, wind01, leafDensity01, camera.position);

    // Modulate river audio volume based on how close the camera is to the river
    const riverDist = Math.abs(camera.position.x - getRiverCenterX(camera.position.z));
    audio.setRiverProximity(riverDist);

    // 4. Render with Post-Processing
    composer.render();
  }

  animate();
}

initWorld();
