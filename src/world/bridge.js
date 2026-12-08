import * as THREE from 'three';
import {
  BRIDGE_Z,
  BRIDGE_HALF_LEN,
  BRIDGE_HALF_WIDTH,
  getBridgeDeckHeight,
  getTerrainHeight,
  mulberry32
} from './noise.js';
import { patchMaterialWithMatrix } from './matrix.js';

export function createWoodenBridge(woodTex, stoneTex, matrixUniforms) {
  const group = new THREE.Group();
  const rng = mulberry32(31415);

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.86,
    metalness: 0.03
  });

  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.05,
    color: 0x7a5c44,
    roughness: 0.9,
    metalness: 0.03
  });

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.02
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x262422,
    roughness: 0.55,
    metalness: 0.78
  });

  if (matrixUniforms) {
    patchMaterialWithMatrix(woodMat, matrixUniforms, { mode: 'bridge' });
    patchMaterialWithMatrix(darkTimberMat, matrixUniforms, { mode: 'bridge' });
    patchMaterialWithMatrix(stoneMat, matrixUniforms, { mode: 'bridge' });
    patchMaterialWithMatrix(ironMat, matrixUniforms, { mode: 'bridge' });
  }

  // 1. Stone Masonry Bank Abutments (left & right ends)
  for (const side of [-1, 1]) {
    const abutX = side * (BRIDGE_HALF_LEN + 0.55);
    const groundY = getTerrainHeight(abutX, BRIDGE_Z);
    const topY = getBridgeDeckHeight(side * BRIDGE_HALF_LEN) - 0.12;
    const abutH = Math.max(2.6, topY - groundY + 1.8);

    const abutGeo = new THREE.BoxGeometry(2.6, abutH, BRIDGE_HALF_WIDTH * 2.45);
    const abut = new THREE.Mesh(abutGeo, stoneMat);
    abut.position.set(abutX, topY - abutH * 0.5, BRIDGE_Z);
    abut.castShadow = true;
    abut.receiveShadow = true;
    group.add(abut);

    // Subtle stone wing-walls flanking the footpath entrance
    for (const zSide of [-1, 1]) {
      const wingGeo = new THREE.BoxGeometry(1.4, 0.85, 0.52);
      const wing = new THREE.Mesh(wingGeo, stoneMat);
      wing.position.set(abutX + side * 1.15, topY + 0.25, BRIDGE_Z + zSide * (BRIDGE_HALF_WIDTH + 0.35));
      wing.rotation.y = side * zSide * 0.28;
      wing.castShadow = true;
      wing.receiveShadow = true;
      group.add(wing);
    }
  }

  // 2. Two River-Stone Masonry Piers rising cleanly from the riverbed
  for (const pierX of [-5.4, 5.4]) {
    const deckY = getBridgeDeckHeight(pierX);
    const pierH = deckY + 2.8;
    const pierGeo = new THREE.CylinderGeometry(0.75, 1.05, pierH, 8);
    pierGeo.scale(0.85, 1.0, 2.35);
    const pier = new THREE.Mesh(pierGeo, stoneMat);
    pier.position.set(pierX, deckY - 0.55 - pierH * 0.5, BRIDGE_Z);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
  }

  // 3. Curved Structural Timber Arch Beams (stringers beneath planks)
  const archPointsCount = 28;
  for (const zOffset of [-BRIDGE_HALF_WIDTH + 0.32, 0, BRIDGE_HALF_WIDTH - 0.32]) {
    const pts = [];
    for (let i = 0; i <= archPointsCount; i++) {
      const t = i / archPointsCount;
      const x = -BRIDGE_HALF_LEN + t * BRIDGE_HALF_LEN * 2.0;
      const y = getBridgeDeckHeight(x) - 0.24;
      pts.push(new THREE.Vector3(x, y, BRIDGE_Z + zOffset));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const beamGeo = new THREE.TubeGeometry(curve, 36, 0.16, 6, false);
    const beam = new THREE.Mesh(beamGeo, darkTimberMat);
    beam.castShadow = true;
    beam.receiveShadow = true;
    group.add(beam);
  }

  // Decorative lower timber arch ribs spanning between piers & abutments
  for (const zSide of [-1, 1]) {
    const zPos = BRIDGE_Z + zSide * (BRIDGE_HALF_WIDTH - 0.22);
    const archPts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = -5.3 + t * 10.6;
      const u = (t - 0.5) * 2.0;
      const y = getBridgeDeckHeight(x) - 0.32 - (u * u) * 1.45;
      archPts.push(new THREE.Vector3(x, y, zPos));
    }
    const lowerCurve = new THREE.CatmullRomCurve3(archPts);
    const lowerRib = new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 28, 0.14, 6, false), darkTimberMat);
    lowerRib.castShadow = true;
    group.add(lowerRib);
  }

  // 4. Individual Hand-Laid Weathered Cedar Planks (54 planks with organic imperfections)
  const plankCount = 54;
  const plankLen = BRIDGE_HALF_WIDTH * 2.06;
  const plankW = (BRIDGE_HALF_LEN * 2.0) / plankCount - 0.045;
  const plankGeo = new THREE.BoxGeometry(plankW, 0.11, plankLen);

  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const x = -BRIDGE_HALF_LEN + t * BRIDGE_HALF_LEN * 2.0;
    const y = getBridgeDeckHeight(x);
    const yNext = getBridgeDeckHeight(x + 0.15);
    const yPrev = getBridgeDeckHeight(x - 0.15);
    const slopeAngle = Math.atan2(yNext - yPrev, 0.3);

    const plank = new THREE.Mesh(plankGeo, woodMat);
    plank.position.set(
      x,
      y - 0.04 + (rng() - 0.5) * 0.015,
      BRIDGE_Z + (rng() - 0.5) * 0.04
    );
    plank.rotation.z = slopeAngle + (rng() - 0.5) * 0.012;
    plank.rotation.y = (rng() - 0.5) * 0.014;
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }

  // 5. Timber Railings, Posts, Diagonal Cross-Braces & Forged Iron Lanterns
  const postXs = [-10.8, -8.1, -5.4, -2.7, 0.0, 2.7, 5.4, 8.1, 10.8];
  const postGeo = new THREE.BoxGeometry(0.18, 1.32, 0.18);
  const postCapGeo = new THREE.BoxGeometry(0.24, 0.07, 0.24);

  const lanterns = [];

  for (const zSide of [-1, 1]) {
    const zRail = BRIDGE_Z + zSide * (BRIDGE_HALF_WIDTH - 0.08);

    // Top & mid curved handrails
    const topPts = [];
    const midPts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = -10.85 + t * 21.7;
      const y = getBridgeDeckHeight(x);
      topPts.push(new THREE.Vector3(x, y + 1.15, zRail));
      midPts.push(new THREE.Vector3(x, y + 0.58, zRail));
    }
    const topRail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 32, 0.068, 6, false),
      woodMat
    );
    topRail.castShadow = true;
    group.add(topRail);

    const midRail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 32, 0.046, 6, false),
      darkTimberMat
    );
    midRail.castShadow = true;
    group.add(midRail);

    // Vertical posts + diagonal rustic X braces between posts
    for (let i = 0; i < postXs.length; i++) {
      const px = postXs[i];
      const py = getBridgeDeckHeight(px);
      const isLanternPost = Math.abs(px) === 10.8 || px === 0.0;
      const extraH = isLanternPost ? 0.52 : 0.0;

      const post = new THREE.Mesh(postGeo, darkTimberMat);
      post.scale.y = (1.32 + extraH) / 1.32;
      post.position.set(px, py + 0.52 + extraH * 0.5, zRail);
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);

      const cap = new THREE.Mesh(postCapGeo, darkTimberMat);
      cap.position.set(px, py + 1.2 + extraH, zRail);
      group.add(cap);

      // Diagonal timber X-bracing between adjacent posts
      if (i < postXs.length - 1) {
        const x1 = px;
        const x2 = postXs[i + 1];
        const y1 = getBridgeDeckHeight(x1);
        const y2 = getBridgeDeckHeight(x2);

        const addBrace = (ax, ay, bx, by) => {
          const dx = bx - ax;
          const dy = by - ay;
          const len = Math.hypot(dx, dy);
          const brace = new THREE.Mesh(
            new THREE.BoxGeometry(len, 0.055, 0.055),
            darkTimberMat
          );
          brace.position.set((ax + bx) * 0.5, (ay + by) * 0.5, zRail);
          brace.rotation.z = Math.atan2(dy, dx);
          brace.castShadow = true;
          group.add(brace);
        };

        addBrace(x1 + 0.1, y1 + 0.12, x2 - 0.1, y2 + 1.08);
        addBrace(x1 + 0.1, y1 + 1.08, x2 - 0.1, y2 + 0.12);
      }

      // Warm oil lanterns on the 4 corner entrance posts (plus 2 subtle center-arch lanterns)
      if ((Math.abs(px) === 10.8 && zSide === 1) || (Math.abs(px) === 10.8 && zSide === -1) || (px === 0.0 && zSide === -1)) {
        const lanternGroup = new THREE.Group();
        const lx = px;
        const ly = py + 1.2 + extraH + 0.06;
        lanternGroup.position.set(lx, ly, zRail);

        // Iron lantern base & roof
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.07, 6), ironMat);
        lanternGroup.add(base);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 6), ironMat);
        roof.position.y = 0.34;
        lanternGroup.add(roof);

        // Glowing warm amber lantern glass core
        const glassMat = new THREE.MeshStandardMaterial({
          color: 0xffd28a,
          emissive: new THREE.Color(0xff9230),
          emissiveIntensity: 1.6,
          roughness: 0.2,
          transparent: true,
          opacity: 0.92
        });
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.24, 6), glassMat);
        glass.position.y = 0.16;
        lanternGroup.add(glass);

        // Warm flickering point light (keep count modest for top FPS: 3 lights across the bridge)
        let light = null;
        if ((px === -10.8 && zSide === 1) || (px === 10.8 && zSide === -1) || (px === 0.0 && zSide === -1)) {
          light = new THREE.PointLight(0xff9a3c, 1.4, 15, 1.7);
          light.position.set(0, 0.22, 0);
          lanternGroup.add(light);
        }

        group.add(lanternGroup);
        lanterns.push({
          glassMat,
          light,
          phase: rng() * Math.PI * 2
        });
      }
    }
  }

  const warmEmissive = new THREE.Color(0xff9230);
  const warmGlass = new THREE.Color(0xffd28a);
  const warmLight = new THREE.Color(0xff9a3c);
  const matrixEmissive = new THREE.Color(0x28ff7a);
  const matrixGlass = new THREE.Color(0xa6ffcb);
  const matrixLight = new THREE.Color(0x30ff82);

  return {
    group,
    update(time, duskFactor, matrixMix = 0) {
      // duskFactor: 0 in bright afternoon -> 1 in twilight/sunset; lanterns glow brightly as energy beacons in Matrix mode!
      const effectiveGlow = Math.max(duskFactor, matrixMix * 0.95);
      const baseGlow = 0.75 + effectiveGlow * 3.8;
      const baseLight = 0.35 + effectiveGlow * 5.6;
      for (const l of lanterns) {
        const flicker = 0.92 + 0.08 * Math.sin(time * 7.3 + l.phase) * Math.cos(time * 11.1 + l.phase * 1.7);
        l.glassMat.color.copy(warmGlass).lerp(matrixGlass, matrixMix);
        l.glassMat.emissive.copy(warmEmissive).lerp(matrixEmissive, matrixMix);
        l.glassMat.emissiveIntensity = baseGlow * flicker;
        if (l.light) {
          l.light.color.copy(warmLight).lerp(matrixLight, matrixMix);
          l.light.intensity = baseLight * flicker;
        }
      }
    }
  };
}
