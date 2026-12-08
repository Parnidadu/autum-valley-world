import * as THREE from 'three';
import {
  WATER_LEVEL,
  BRIDGE_Z,
  BRIDGE_HALF_LEN,
  getRiverCenterX,
  getRiverHalfWidth,
  getTerrainHeight,
  getTerrainSlope,
  getTrailInfluence,
  fbm2D,
  mulberry32
} from './noise.js';
import { patchMaterialWithMatrix } from './matrix.js';

// Helper to merge multiple BufferGeometries cleanly (positions, normals, uvs)
function mergeGeometries(geoms) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geoms) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of geoms) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const count = pos.count;

    positions.set(pos.array, vOffset * 3);
    normals.set(norm.array, vOffset * 3);
    if (uv) {
      uvs.set(uv.array, vOffset * 2);
    }

    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) {
        indices[iOffset + i] = idx[i] + vOffset;
      }
      iOffset += idx.length;
    } else {
      for (let i = 0; i < count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += count;
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

// Create a curved, tapered branch segment from start -> end
function makeBranchSegment(p0, p1, rBottom, rTop, radialSegs = 6, bend = 0.08) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  mid.x += bend * len;

  const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
  const tubularSegs = 4;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);

  // Taper radius smoothly from rBottom to rTop along tube
  const pos = geo.attributes.position;
  const ringStride = radialSegs + 1;
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const center = curve.getPoint(t);
    const radius = rBottom * (1 - t) + rTop * t;
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * ringStride + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(idx, center.x + vx * radius, center.y + vy * radius, center.z + vz * radius);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// Build organic branching tree skeleton & anchor points for foliage clusters
function buildTreeArchitecture(species) {
  const parts = [];
  const crownAnchors = [];
  const rng = mulberry32(
    species === 'maple' ? 501 : species === 'birch' ? 602 : species === 'oak' ? 703 : 804
  );

  if (species === 'pine') {
    const h = 11.5;
    parts.push(
      makeBranchSegment(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, h, 0), 0.34, 0.04, 6, 0.015)
    );
    // Tiered alpine conifer boughs & foliage tiers
    const tiers = 7;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1);
      const y = 2.6 + frac * (h - 2.9);
      const tierRadius = (1.0 - frac * 0.78) * 2.55;
      const count = t === tiers - 1 ? 1 : 4 + (t % 2);
      for (let b = 0; b < count; b++) {
        const a = (b / count) * Math.PI * 2 + t * 0.85 + (rng() - 0.5) * 0.35;
        const r = t === tiers - 1 ? 0.0 : tierRadius * (0.72 + rng() * 0.28);
        const end = new THREE.Vector3(Math.cos(a) * r, y - r * 0.22, Math.sin(a) * r);
        if (r > 0.4) {
          parts.push(
            makeBranchSegment(new THREE.Vector3(0, y, 0), end, 0.09 * (1 - frac * 0.5), 0.025, 4, 0)
          );
        }
        crownAnchors.push({
          pos: new THREE.Vector3(Math.cos(a) * r * 0.78, y - r * 0.08, Math.sin(a) * r * 0.78),
          scale: (1.55 - frac * 0.72) * (0.9 + rng() * 0.25),
          ao: 0.62 + frac * 0.38
        });
      }
    }
    crownAnchors.push({ pos: new THREE.Vector3(0, h + 0.35, 0), scale: 0.95, ao: 1.0 });
  } else if (species === 'birch') {
    // Graceful slender silver birch trunk with gentle natural curve
    const h = 9.2;
    const top = new THREE.Vector3(0.35, h * 0.78, 0.15);
    parts.push(makeBranchSegment(new THREE.Vector3(0, -0.35, 0), top, 0.22, 0.055, 7, 0.06));
    // Root flare
    parts.push(makeBranchSegment(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(0, 0.7, 0), 0.3, 0.2, 7, 0));

    const limbs = 6;
    for (let i = 0; i < limbs; i++) {
      const frac = 0.42 + (i / limbs) * 0.52;
      const startY = h * 0.78 * frac;
      const start = new THREE.Vector3(0.35 * frac, startY, 0.15 * frac);
      const a = i * 2.28 + (rng() - 0.5) * 0.4;
      const len = (2.1 - frac * 0.7) * (0.85 + rng() * 0.35);
      const end = new THREE.Vector3(
        start.x + Math.cos(a) * len,
        start.y + len * (0.72 + rng() * 0.25),
        start.z + Math.sin(a) * len
      );
      parts.push(makeBranchSegment(start, end, 0.075, 0.02, 5, 0.05));
      crownAnchors.push({
        pos: end.clone(),
        scale: 1.55 + rng() * 0.55,
        ao: 0.78 + frac * 0.22
      });
      crownAnchors.push({
        pos: end.clone().lerp(start, 0.38).add(new THREE.Vector3(0, 0.45, 0)),
        scale: 1.35 + rng() * 0.4,
        ao: 0.7 + frac * 0.22
      });
    }
    crownAnchors.push({ pos: new THREE.Vector3(0.38, h * 0.94, 0.14), scale: 1.9, ao: 1.0 });
    crownAnchors.push({ pos: new THREE.Vector3(0.1, h * 0.82, -0.2), scale: 1.65, ao: 0.9 });
  } else {
    // Broad Sugar Maple or sturdy Red Oak
    const isOak = species === 'oak';
    const trunkH = isOak ? 4.2 : 4.7;
    const baseR = isOak ? 0.42 : 0.35;
    const topR = isOak ? 0.24 : 0.19;

    // Lower root flare + sinuous trunk
    parts.push(
      makeBranchSegment(new THREE.Vector3(0, -0.45, 0), new THREE.Vector3(0, 0.9, 0), baseR * 1.38, baseR, 7, 0)
    );
    const forkPt = new THREE.Vector3(0.18, trunkH, -0.1);
    parts.push(makeBranchSegment(new THREE.Vector3(0, 0.8, 0), forkPt, baseR, topR, 7, 0.05));

    // Primary radiating limbs + secondary forks
    const primaryCount = isOak ? 6 : 5;
    for (let i = 0; i < primaryCount; i++) {
      const a = (i / primaryCount) * Math.PI * 2 + (rng() - 0.5) * 0.42;
      const spread = (isOak ? 3.5 : 3.0) * (0.82 + rng() * 0.36);
      const lift = (isOak ? 2.4 : 2.9) * (0.82 + rng() * 0.35);
      const startY = trunkH * (0.72 + (i % 3) * 0.12);
      const start = new THREE.Vector3(0.12, startY, -0.06);
      const end = new THREE.Vector3(
        start.x + Math.cos(a) * spread,
        start.y + lift,
        start.z + Math.sin(a) * spread
      );

      parts.push(makeBranchSegment(start, end, topR * 0.78, 0.065, 5, 0.07));

      // Two secondary twigs per primary limb
      for (let s = -1; s <= 1; s += 2) {
        const sa = a + s * (0.45 + rng() * 0.25);
        const sLen = 1.45 + rng() * 0.75;
        const midPt = start.clone().lerp(end, 0.58);
        const subEnd = new THREE.Vector3(
          midPt.x + Math.cos(sa) * sLen,
          midPt.y + 0.85 + rng() * 0.65,
          midPt.z + Math.sin(sa) * sLen
        );
        parts.push(makeBranchSegment(midPt, subEnd, 0.09, 0.03, 4, 0.05));
        crownAnchors.push({
          pos: subEnd,
          scale: (isOak ? 2.05 : 1.9) * (0.85 + rng() * 0.32),
          ao: 0.76 + rng() * 0.2
        });
      }

      crownAnchors.push({
        pos: end.clone(),
        scale: (isOak ? 2.25 : 2.15) * (0.88 + rng() * 0.28),
        ao: 0.84 + rng() * 0.16
      });
    }

    // Upper central crown boughs & summit foliage
    const summit = new THREE.Vector3(0.08, trunkH + (isOak ? 3.9 : 4.6), 0.05);
    parts.push(makeBranchSegment(forkPt, summit, topR * 0.72, 0.05, 5, -0.06));
    crownAnchors.push({ pos: summit.clone(), scale: 2.35, ao: 1.0 });
    crownAnchors.push({ pos: summit.clone().add(new THREE.Vector3(1.1, -0.65, 0.7)), scale: 2.0, ao: 0.94 });
    crownAnchors.push({ pos: summit.clone().add(new THREE.Vector3(-1.1, -0.55, -0.8)), scale: 2.05, ao: 0.94 });
    crownAnchors.push({ pos: summit.clone().add(new THREE.Vector3(0.2, -1.25, -1.0)), scale: 1.9, ao: 0.72 });
  }

  return {
    trunkGeo: mergeGeometries(parts),
    crownAnchors
  };
}

// 3-plane crossed organic foliage rosette so leaves look lush and volumetric from any angle
function createFoliageRosetteGeometry() {
  const planes = [];
  const angles = [
    [0, 0, 0],
    [0.28, Math.PI / 3, 0.14],
    [-0.24, (Math.PI * 2) / 3, -0.18],
    [Math.PI * 0.42, 0.3, 0.15] // horizontal-ish top catcher for sunlit canopy fullness
  ];

  for (const [rx, ry, rz] of angles) {
    const p = new THREE.PlaneGeometry(1.75, 1.75, 1, 1);
    p.rotateX(rx);
    p.rotateY(ry);
    p.rotateZ(rz);
    // Point vertex normals softly outward/upward like a real leaf crown so shading is smooth and natural (no harsh flat card seams!)
    const pos = p.attributes.position;
    const norm = p.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i) + 0.55;
      const vz = pos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      norm.setXYZ(i, vx / len, vy / len, vz / len);
    }
    planes.push(p);
  }

  return mergeGeometries(planes);
}

// Create Foliage Material with vertex wind sway + golden sun backlit translucency
function createFoliageMaterial(texture, windUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.76,
    metalness: 0.0
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.uniforms.uSunDir = windUniforms.uSunDir;
    shader.uniforms.uSunColor = windUniforms.uSunColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWind;
        varying vec3 vLeafWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 instWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        // Gentle traveling wind gusts across the valley canopies
        float gust = sin(uTime * 1.45 + instWorld.x * 0.09 + instWorld.z * 0.07) * 0.65
                   + cos(uTime * 2.75 + instWorld.x * 0.24 - instWorld.z * 0.19) * 0.35;
        float flutter = sin(uTime * 4.4 + instWorld.x * 1.3 + instWorld.y * 1.1) * 0.055;
        float amp = (0.08 + uWind * 0.34) * smoothstep(1.5, 9.5, instWorld.y);
        transformed.x += (gust * amp + flutter * uWind);
        transformed.z += (gust * amp * 0.55 - flutter * uWind * 0.5);
        transformed.y += sin(uTime * 2.1 + instWorld.z * 0.3) * amp * 0.22;
        vLeafWorldPos = instWorld.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vLeafWorldPos;`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Warm autumn foliage subsurface translucency when backlit by the low sun!
        vec3 viewDir = normalize(cameraPosition - vLeafWorldPos);
        float backLight = pow(clamp(dot(viewDir, -uSunDir), 0.0, 1.0), 3.2);
        float rimSun = clamp(dot(normal, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 sss = diffuseColor.rgb * uSunColor * (backLight * 0.72 + rimSun * 0.14);
        gl_FragColor.rgb += sss;
        #include <dithering_fragment>`
      );
  };

  return mat;
}

// ============================================================
// MAIN FOREST, ROCKS & GRASS BUILDER
// ============================================================

export function createValleyFoliage(textures, matrixUniforms) {
  const group = new THREE.Group();
  const rng = mulberry32(202611);

  const windUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.55 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.35, -0.8).normalize() },
    uSunColor: { value: new THREE.Color(0xffd292) }
  };

  // Bark materials
  const darkBarkMat = new THREE.MeshStandardMaterial({
    map: textures.barkDark.map,
    bumpMap: textures.barkDark.bumpMap,
    bumpScale: 0.07,
    roughness: 0.92,
    metalness: 0.0
  });

  const birchBarkMat = new THREE.MeshStandardMaterial({
    map: textures.barkBirch.map,
    bumpMap: textures.barkBirch.bumpMap,
    bumpScale: 0.05,
    roughness: 0.84,
    metalness: 0.0
  });

  if (matrixUniforms) {
    patchMaterialWithMatrix(darkBarkMat, matrixUniforms, { mode: 'bark', codeScale: 1.85 });
    patchMaterialWithMatrix(birchBarkMat, matrixUniforms, { mode: 'bark', codeScale: 1.95 });
  }

  // Build architectures per species
  const arch = {
    maple: buildTreeArchitecture('maple'),
    birch: buildTreeArchitecture('birch'),
    oak: buildTreeArchitecture('oak'),
    pine: buildTreeArchitecture('pine')
  };

  // Authentic seasonal autumn color palettes per species
  const palettes = {
    maple: [0xd9301e, 0xe84d1c, 0xf27321, 0xf59929, 0xc2231a, 0xe05d22, 0xd43b1e],
    birch: [0xf7c93b, 0xebc034, 0xfadd5c, 0xe2a829, 0xdfc147],
    oak: [0xb34920, 0x993d1d, 0xc76024, 0x85371c, 0xbf752b, 0xa85224],
    pine: [0x2c4a32, 0x243e2a, 0x345238, 0x1f3624, 0x3b593c]
  };

  // Scatter ~480 realistic trees across the valley with ecological zonation:
  // - Silver birches favor sunlit eastern riverside groves & clearings
  // - Sugar maples & red oaks blanket the lower/mid valley slopes in rich crimson-gold mosaics
  // - Alpine pines climb the higher rocky ridges and mountain flanks
  const treePlacements = { maple: [], birch: [], oak: [], pine: [] };

  const targetAttempts = 2200;
  const placedPositions = [];

  for (let i = 0; i < targetAttempts; i++) {
    if (placedPositions.length >= 470) break;

    const x = (rng() - 0.5) * 310;
    const z = (rng() - 0.5) * 310;

    const rx = getRiverCenterX(z);
    const halfW = getRiverHalfWidth(z);
    const distRiver = Math.abs(x - rx);

    // Stay clear of river channel and wet pebble beaches
    if (distRiver < halfW + 3.2) continue;

    // Keep clear of bridge, footpath, and the hero southwest overlook vista!
    if (Math.abs(x) < BRIDGE_HALF_LEN + 5.0 && Math.abs(z - BRIDGE_Z) < 6.2) continue;
    if (getTrailInfluence(x, z) > 0.25) continue;
    if (Math.hypot(x + 22, z - 28) < 11.5) continue; // Overlook camera clearing
    // Keep hero sightline from overlook (-21, 27) toward bridge (0, 0) open!
    if (x > -24 && x < -4 && z > 5 && z < 28) {
      const lineDist = Math.abs((z - 27) * 21 - (x + 21) * -27) / Math.hypot(21, 27);
      if (lineDist < 5.5) continue;
    }

    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.65 || y > 43.0) continue;

    const slope = getTerrainSlope(x, z);
    if (slope > 0.34) continue;

    // Maintain organic minimum spacing so trunks don't clip into each other
    const minSpacing = y > 22 ? 6.2 : 4.6;
    let tooClose = false;
    for (let j = 0; j < placedPositions.length; j++) {
      const p = placedPositions[j];
      const dx = p[0] - x;
      const dz = p[1] - z;
      if (dx * dx + dz * dz < minSpacing * minSpacing) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // Natural ecological clustering using smooth fBm noise
    const groveNoise = fbm2D(x * 0.025 + 1.3, z * 0.025 - 2.1, 3) * 0.5 + 0.5;
    let species;
    if (y > 24.0) {
      species = rng() < 0.72 ? 'pine' : rng() < 0.5 ? 'maple' : 'oak';
    } else if (x > rx + halfW && z > -28 && z < 44 && distRiver < 34 && rng() < 0.68) {
      // Dedicated luminous Silver Birch Grove on the sunlit eastern terrace!
      species = 'birch';
    } else if (groveNoise > 0.62 && y < 18.0) {
      species = rng() < 0.55 ? 'birch' : 'maple';
    } else if (groveNoise < 0.36) {
      species = rng() < 0.52 ? 'oak' : rng() < 0.78 ? 'maple' : 'pine';
    } else {
      const r = rng();
      species = r < 0.48 ? 'maple' : r < 0.72 ? 'oak' : r < 0.86 ? 'birch' : 'pine';
    }

    const scale =
      species === 'pine'
        ? 0.95 + rng() * 0.72
        : species === 'birch'
        ? 0.85 + rng() * 0.45
        : 0.88 + rng() * 0.58;

    placedPositions.push([x, z]);
    treePlacements[species].push({
      x,
      y: y - 0.18,
      z,
      scale,
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.08,
      tiltZ: (rng() - 0.5) * 0.08,
      colorHex: palettes[species][Math.floor(rng() * palettes[species].length)]
    });
  }

  // Instantiate Trunks & Volumetric Botanical Foliage Clusters per species
  const rosetteGeo = createFoliageRosetteGeometry();
  const dummy = new THREE.Object3D();
  const clusterDummy = new THREE.Object3D();
  const baseColor = new THREE.Color();
  const clusterColor = new THREE.Color();
  const worldPos = new THREE.Vector3();
  const treeQuat = new THREE.Quaternion();
  const treeEuler = new THREE.Euler();

  for (const species of ['maple', 'birch', 'oak', 'pine']) {
    const list = treePlacements[species];
    if (list.length === 0) continue;

    const { trunkGeo, crownAnchors } = arch[species];
    const barkMat = species === 'birch' ? birchBarkMat : darkBarkMat;
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, barkMat, list.length);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;

    const totalClusters = list.length * crownAnchors.length;
    const foliageTex = textures.foliage[species];
    const foliageMat = createFoliageMaterial(foliageTex, windUniforms);
    if (matrixUniforms) {
      patchMaterialWithMatrix(foliageMat, matrixUniforms, {
        mode: 'foliage',
        codeScale: species === 'pine' ? 1.35 : 1.55,
        speed: species === 'birch' ? 1.35 : 1.15
      });
    }
    const foliageMesh = new THREE.InstancedMesh(rosetteGeo, foliageMat, totalClusters);
    foliageMesh.castShadow = true;
    foliageMesh.receiveShadow = true;

    let cIdx = 0;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      treeEuler.set(t.tiltX, t.rotY, t.tiltZ);
      treeQuat.setFromEuler(treeEuler);
      baseColor.setHex(t.colorHex);

      for (let a = 0; a < crownAnchors.length; a++) {
        const anchor = crownAnchors[a];
        worldPos.copy(anchor.pos).multiplyScalar(t.scale).applyQuaternion(treeQuat);
        worldPos.x += t.x;
        worldPos.y += t.y;
        worldPos.z += t.z;

        clusterDummy.position.copy(worldPos);
        clusterDummy.rotation.set(
          (rng() - 0.5) * 0.65,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.65
        );
        clusterDummy.scale.setScalar(anchor.scale * t.scale);
        clusterDummy.updateMatrix();
        foliageMesh.setMatrixAt(cIdx, clusterDummy.matrix);

        // Subtle organic color & crown-depth luminance variation per cluster
        clusterColor.copy(baseColor);
        const hsl = { h: 0, s: 0, l: 0 };
        clusterColor.getHSL(hsl);
        const hueShift = (rng() - 0.5) * 0.032;
        const aoLum = anchor.ao * (0.9 + rng() * 0.22);
        clusterColor.setHSL(
          (hsl.h + hueShift + 1) % 1,
          Math.min(1, hsl.s * (0.92 + rng() * 0.16)),
          Math.min(0.82, hsl.l * aoLum)
        );
        foliageMesh.setColorAt(cIdx, clusterColor);
        cIdx++;
      }
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;

    group.add(trunkMesh);
    group.add(foliageMesh);
  }

  // ============================================================
  // RIVER BOULDERS & MOSSY VALLEY ROCKS
  // ============================================================
  const rockGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const rPos = rockGeo.attributes.position;
  const rColors = new Float32Array(rPos.count * 3);
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const n = fbm2D(vx * 1.8 + vz * 1.2, vy * 1.8 - vx * 0.9, 3);
    const disp = 0.78 + n * 0.42;
    const flatBottom = vy < -0.25 ? 0.68 : 1.0;
    rPos.setXYZ(i, vx * disp * 1.15, vy * disp * 0.78 * flatBottom, vz * disp);

    // Subtle natural green-olive moss tint on upper rock facets
    const moss = Math.max(0, Math.min(1, (vy - 0.28) * 1.9));
    rColors[i * 3 + 0] = 0.62 * (1 - moss * 0.32) + 0.34 * (moss * 0.32);
    rColors[i * 3 + 1] = 0.6 * (1 - moss * 0.32) + 0.46 * (moss * 0.32);
    rColors[i * 3 + 2] = 0.56 * (1 - moss * 0.32) + 0.24 * (moss * 0.32);
  }
  rockGeo.setAttribute('color', new THREE.BufferAttribute(rColors, 3));
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.terrain.rock,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04
  });

  if (matrixUniforms) {
    patchMaterialWithMatrix(rockMat, matrixUniforms, { mode: 'rock', codeScale: 1.35, gridScale: 1.15 });
  }

  const rockTransforms = [];
  for (let i = 0; i < 240; i++) {
    let x, z;
    if (i < 165) {
      // Hugging the riverbanks and protruding naturally from shallow water
      z = (rng() - 0.5) * 230;
      const rx = getRiverCenterX(z);
      const halfW = getRiverHalfWidth(z);
      const side = rng() < 0.5 ? -1 : 1;
      const edgeOffset = halfW + (rng() - 0.55) * 4.5;
      x = rx + side * edgeOffset;
    } else {
      // Scattered across rocky hillside clearings
      x = (rng() - 0.5) * 220;
      z = (rng() - 0.5) * 220;
    }

    if (Math.abs(x) < BRIDGE_HALF_LEN + 2.5 && Math.abs(z - BRIDGE_Z) < 4.5) continue;
    if (getTrailInfluence(x, z) > 0.35) continue;

    const y = getTerrainHeight(x, z);
    if (y < -1.1) continue;

    const sx = 0.45 + rng() * 1.45;
    const sy = 0.35 + rng() * 0.95;
    const sz = 0.45 + rng() * 1.35;
    rockTransforms.push({
      x,
      y: y - sy * 0.25,
      z,
      sx,
      sy,
      sz,
      rx: (rng() - 0.5) * 0.4,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.4,
      shade: 0.72 + rng() * 0.38
    });
  }

  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  const rockCol = new THREE.Color();
  for (let i = 0; i < rockTransforms.length; i++) {
    const r = rockTransforms[i];
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(r.rx, r.ry, r.rz);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
    rockCol.setRGB(r.shade, r.shade * 0.98, r.shade * 0.94);
    rockMesh.setColorAt(i, rockCol);
  }
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  group.add(rockMesh);

  // ============================================================
  // WIND-SWAYING AUTUMN MEADOW GRASS & RIVERSIDE REEDS
  // ============================================================
  function createGrassTuftGeometry(bladeCount, heightMin, heightMax, width) {
    const positions = [];
    const normals = [];
    const heights = [];
    const indices = [];
    let vOff = 0;
    const grng = mulberry32(bladeCount * 97);

    for (let b = 0; b < bladeCount; b++) {
      const a = (b / bladeCount) * Math.PI * 2 + (grng() - 0.5) * 0.5;
      const dist = grng() * 0.14;
      const ox = Math.cos(a) * dist;
      const oz = Math.sin(a) * dist;
      const h = heightMin + grng() * (heightMax - heightMin);
      const lean = 0.15 + grng() * 0.28;
      const lx = Math.cos(a) * lean;
      const lz = Math.sin(a) * lean;
      const px = -Math.sin(a) * width * 0.5;
      const pz = Math.cos(a) * width * 0.5;

      // 3-tier tapered curved blade (5 vertices -> 3 triangles)
      positions.push(
        ox - px, 0, oz - pz,
        ox + px, 0, oz + pz,
        ox + lx * 0.4 - px * 0.6, h * 0.52, oz + lz * 0.4 - pz * 0.6,
        ox + lx * 0.4 + px * 0.6, h * 0.52, oz + lz * 0.4 + pz * 0.6,
        ox + lx, h, oz + lz
      );
      for (let k = 0; k < 5; k++) {
        normals.push(0, 1, 0);
      }
      heights.push(0, 0, 0.52, 0.52, 1.0);
      indices.push(
        vOff + 0, vOff + 1, vOff + 2,
        vOff + 1, vOff + 3, vOff + 2,
        vOff + 2, vOff + 3, vOff + 4
      );
      vOff += 5;
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('aTip', new THREE.Float32BufferAttribute(heights, 1));
    g.setIndex(indices);
    return g;
  }

  function createGrassMaterial() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWind = windUniforms.uWind;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aTip;
          uniform float uTime;
          uniform float uWind;
          varying float vTip;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTip = aTip;
          vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          float wave = sin(uTime * 1.9 + wp.x * 0.16 + wp.z * 0.12) * 0.65
                     + cos(uTime * 3.1 + wp.x * 0.35 - wp.z * 0.25) * 0.35;
          float bend = aTip * aTip * (0.08 + uWind * 0.38);
          transformed.x += wave * bend;
          transformed.z += wave * bend * 0.45;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vTip;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Darker grounded roots -> sunlit golden-amber tips!
          diffuseColor.rgb *= mix(vec3(0.45, 0.42, 0.32), vec3(1.22, 1.08, 0.85), vTip);`
        );
    };
    return mat;
  }

  const grassMat = createGrassMaterial();
  if (matrixUniforms) {
    patchMaterialWithMatrix(grassMat, matrixUniforms, { mode: 'grass' });
  }

  // A. Autumn Meadow Grass & Ferns (~7,500 tufts concentrated in the viewable central valley)
  const grassGeo = createGrassTuftGeometry(5, 0.34, 0.72, 0.085);
  const grassList = [];
  for (let i = 0; i < 12000; i++) {
    if (grassList.length >= 7500) break;
    // Concentrate densely within 95m of the bridge/overlook for lush foreground detail
    const r = Math.pow(rng(), 0.72) * 95;
    const theta = rng() * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;

    const rx = getRiverCenterX(z);
    const halfW = getRiverHalfWidth(z);
    const dist = Math.abs(x - rx);
    if (dist < halfW + 0.6) continue;
    if (getTrailInfluence(x, z) > 0.38) continue;

    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.22 || y > 22.0) continue;
    if (getTerrainSlope(x, z) > 0.28) continue;

    grassList.push({
      x,
      y: y - 0.03,
      z,
      s: 0.75 + rng() * 0.75,
      ry: rng() * Math.PI * 2,
      warm: rng()
    });
  }

  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassList.length);
  grassMesh.receiveShadow = true;
  const gCol = new THREE.Color();
  const grassPalette = [0x8b7e3c, 0x9c823b, 0x737638, 0xb07c36, 0x9c652e, 0x6c7238];
  for (let i = 0; i < grassList.length; i++) {
    const g = grassList[i];
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.ry, 0);
    dummy.scale.setScalar(g.s);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    gCol.setHex(grassPalette[Math.floor(g.warm * grassPalette.length)]);
    grassMesh.setColorAt(i, gCol);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  // B. Tall Golden-Tan Riverside Reeds hugging the river water's edge
  const reedGeo = createGrassTuftGeometry(7, 0.85, 1.55, 0.065);
  const reedList = [];
  for (let i = 0; i < 1600; i++) {
    if (reedList.length >= 950) break;
    const z = (rng() - 0.5) * 195;
    const rx = getRiverCenterX(z);
    const halfW = getRiverHalfWidth(z);
    const side = rng() < 0.5 ? -1 : 1;
    const x = rx + side * (halfW + (rng() - 0.35) * 2.2);
    if (Math.abs(z - BRIDGE_Z) < 3.4) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL - 0.15 || y > WATER_LEVEL + 0.95) continue;

    reedList.push({ x, y: y - 0.06, z, s: 0.8 + rng() * 0.65, ry: rng() * Math.PI * 2, tone: rng() });
  }
  const reedMesh = new THREE.InstancedMesh(reedGeo, grassMat, reedList.length);
  reedMesh.receiveShadow = true;
  const reedPalette = [0xb39452, 0xc29e56, 0x968246, 0xa87c41];
  for (let i = 0; i < reedList.length; i++) {
    const rd = reedList[i];
    dummy.position.set(rd.x, rd.y, rd.z);
    dummy.rotation.set(0, rd.ry, 0);
    dummy.scale.setScalar(rd.s);
    dummy.updateMatrix();
    reedMesh.setMatrixAt(i, dummy.matrix);
    gCol.setHex(reedPalette[Math.floor(rd.tone * reedPalette.length)]);
    reedMesh.setColorAt(i, gCol);
  }
  reedMesh.instanceMatrix.needsUpdate = true;
  if (reedMesh.instanceColor) reedMesh.instanceColor.needsUpdate = true;
  group.add(reedMesh);

  return {
    group,
    update(time, wind, sunDir, sunColor) {
      windUniforms.uTime.value = time;
      windUniforms.uWind.value = wind;
      windUniforms.uSunDir.value.copy(sunDir);
      windUniforms.uSunColor.value.copy(sunColor);
    }
  };
}
