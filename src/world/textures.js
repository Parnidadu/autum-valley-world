import * as THREE from 'three';
import { mulberry32 } from './noise.js';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, isColor = true, mipmaps = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.generateMipmaps = mipmaps;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Fast tileable value noise for seamless procedural textures
function tileNoise2D(x, y, period, seed = 13) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const hash = (ix, iy) => {
    const px = ((ix % period) + period) % period;
    const py = ((iy % period) + period) % period;
    let n = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };

  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function tileFbm(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise2D(u * p, v * p, p, seed + i * 31) * amp;
    norm += amp;
    p *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

// ============================================================
// 1. BOTANICAL LEAF CLUSTER TEXTURES (Maple, Birch, Oak, Pine)
// ============================================================

function drawMapleLeaf(ctx, x, y, size, angle, fillStyle, veinColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Stem
  ctx.strokeStyle = '#3b2416';
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.52);
  ctx.lineTo(0, size * 0.14);
  ctx.stroke();

  // 5-lobed sugar maple silhouette
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.18);
  ctx.lineTo(-size * 0.34, size * 0.24);
  ctx.lineTo(-size * 0.25, size * 0.08);
  ctx.lineTo(-size * 0.54, -size * 0.06);
  ctx.lineTo(-size * 0.34, -size * 0.14);
  ctx.lineTo(-size * 0.42, -size * 0.36);
  ctx.lineTo(-size * 0.17, -size * 0.27);
  ctx.lineTo(0, -size * 0.62);
  ctx.lineTo(size * 0.17, -size * 0.27);
  ctx.lineTo(size * 0.42, -size * 0.36);
  ctx.lineTo(size * 0.34, -size * 0.14);
  ctx.lineTo(size * 0.54, -size * 0.06);
  ctx.lineTo(size * 0.25, size * 0.08);
  ctx.lineTo(size * 0.34, size * 0.24);
  ctx.closePath();
  ctx.fill();

  // Delicate veins
  ctx.strokeStyle = veinColor;
  ctx.lineWidth = Math.max(0.7, size * 0.025);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.14);
  ctx.lineTo(0, -size * 0.48);
  ctx.moveTo(0, size * 0.02);
  ctx.lineTo(-size * 0.35, -size * 0.22);
  ctx.moveTo(0, size * 0.02);
  ctx.lineTo(size * 0.35, -size * 0.22);
  ctx.moveTo(0, size * 0.08);
  ctx.lineTo(-size * 0.32, size * 0.06);
  ctx.moveTo(0, size * 0.08);
  ctx.lineTo(size * 0.32, size * 0.06);
  ctx.stroke();

  ctx.restore();
}

function drawBirchLeaf(ctx, x, y, size, angle, fillStyle, veinColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.42);
  ctx.bezierCurveTo(-size * 0.38, size * 0.25, -size * 0.32, -size * 0.18, 0, -size * 0.55);
  ctx.bezierCurveTo(size * 0.32, -size * 0.18, size * 0.38, size * 0.25, 0, size * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = veinColor;
  ctx.lineWidth = Math.max(0.7, size * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.38);
  ctx.lineTo(0, -size * 0.45);
  ctx.stroke();

  ctx.restore();
}

function drawOakLeaf(ctx, x, y, size, angle, fillStyle, veinColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.46);
  ctx.quadraticCurveTo(-size * 0.22, size * 0.34, -size * 0.14, size * 0.22);
  ctx.quadraticCurveTo(-size * 0.38, size * 0.14, -size * 0.22, -0.02 * size);
  ctx.quadraticCurveTo(-size * 0.42, -size * 0.18, -size * 0.18, -size * 0.34);
  ctx.quadraticCurveTo(-size * 0.24, -size * 0.48, 0, -size * 0.58);
  ctx.quadraticCurveTo(size * 0.24, -size * 0.48, size * 0.18, -size * 0.34);
  ctx.quadraticCurveTo(size * 0.42, -size * 0.18, size * 0.22, -0.02 * size);
  ctx.quadraticCurveTo(size * 0.38, size * 0.14, size * 0.14, size * 0.22);
  ctx.quadraticCurveTo(size * 0.22, size * 0.34, 0, size * 0.46);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = veinColor;
  ctx.lineWidth = Math.max(0.7, size * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.42);
  ctx.lineTo(0, -size * 0.46);
  ctx.stroke();

  ctx.restore();
}

export function createFoliageClusterTexture(species = 'maple') {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = mulberry32(
    species === 'maple' ? 101 : species === 'birch' ? 202 : species === 'oak' ? 303 : 404
  );

  ctx.clearRect(0, 0, size, size);

  // Subtle dark woody twigs radiating from center
  ctx.strokeStyle = species === 'birch' ? '#3d342c' : '#2d1c13';
  ctx.lineCap = 'round';
  const branches = species === 'pine' ? 7 : 6;
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const len = size * (0.28 + rng() * 0.14);
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    ctx.quadraticCurveTo(
      size * 0.5 + Math.cos(a + 0.2) * len * 0.5,
      size * 0.5 + Math.sin(a + 0.2) * len * 0.5,
      size * 0.5 + Math.cos(a) * len,
      size * 0.5 + Math.sin(a) * len
    );
    ctx.stroke();
  }

  if (species === 'pine') {
    // Rich conifer spruce/fir needle sprays
    const sprays = 140;
    for (let i = 0; i < sprays; i++) {
      const r = Math.pow(rng(), 0.65) * size * 0.38;
      const theta = rng() * Math.PI * 2;
      const cx = size * 0.5 + Math.cos(theta) * r;
      const cy = size * 0.5 + Math.sin(theta) * r;
      const shade = Math.floor(175 + rng() * 80); // Tinted via instance color
      const green = Math.floor(190 + rng() * 65);
      const blue = Math.floor(165 + rng() * 55);
      ctx.strokeStyle = `rgb(${shade}, ${green}, ${blue})`;
      ctx.lineWidth = 2.6;
      const needles = 9;
      const baseAngle = theta + (rng() - 0.5) * 1.1;
      for (let n = 0; n < needles; n++) {
        const na = baseAngle + (n - needles * 0.5) * 0.22;
        const nLen = 22 + rng() * 24;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(na) * nLen, cy + Math.sin(na) * nLen);
        ctx.stroke();
      }
    }
  } else {
    // Neutral-warm white-ish luminance leaves so Three.js instanceColor tints each tree richly
    // while keeping authentic leaf-to-leaf variation within the same cluster!
    const leafCount = species === 'birch' ? 78 : species === 'oak' ? 58 : 54;
    for (let i = 0; i < leafCount; i++) {
      const t = i / leafCount;
      const r = Math.pow(rng(), 0.62) * size * 0.36;
      const theta = rng() * Math.PI * 2;
      const cx = size * 0.5 + Math.cos(theta) * r;
      const cy = size * 0.5 + Math.sin(theta) * r;
      // Inner leaves slightly darker for natural crown depth/AO
      const depthLum = 0.62 + 0.38 * (r / (size * 0.36));
      const vary = 0.86 + rng() * 0.22;
      const lum = Math.min(255, Math.floor(235 * depthLum * vary));
      const warmR = Math.min(255, Math.floor(lum * (1.03 + rng() * 0.05)));
      const warmG = Math.min(255, Math.floor(lum * (0.94 + rng() * 0.09)));
      const warmB = Math.min(255, Math.floor(lum * (0.84 + rng() * 0.08)));
      const fill = `rgb(${warmR},${warmG},${warmB})`;
      const vein = `rgba(${Math.floor(warmR * 0.58)},${Math.floor(warmG * 0.52)},${Math.floor(warmB * 0.45)},0.65)`;
      const leafSize =
        species === 'birch'
          ? 42 + rng() * 34
          : species === 'oak'
          ? 58 + rng() * 42
          : 64 + rng() * 44;
      const angle = theta + (rng() - 0.5) * 1.4;

      if (species === 'maple') {
        drawMapleLeaf(ctx, cx, cy, leafSize, angle, fill, vein);
      } else if (species === 'birch') {
        drawBirchLeaf(ctx, cx, cy, leafSize, angle, fill, vein);
      } else {
        drawOakLeaf(ctx, cx, cy, leafSize, angle, fill, vein);
      }
      // Keep unused variable quiet
      void t;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createSingleLeafTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  drawMapleLeaf(ctx, 64, 68, 92, 0, '#ffffff', 'rgba(130, 75, 45, 0.55)');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================
// 2. BARK TEXTURES (Furrowed Dark Bark & Silver Birch)
// ============================================================

export function createBarkTextures(type = 'dark') {
  const w = 256;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bumpCanvas, ctx: bumpCtx } = makeCanvas(w, h);

  const img = ctx.createImageData(w, h);
  const bImg = bumpCtx.createImageData(w, h);
  const data = img.data;
  const bData = bImg.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;

      if (type === 'birch') {
        // Creamy papery white birch bark with dark horizontal lenticels and peeling shadows
        const base = tileFbm(u * 1.5, v * 0.5, 4, 4, 51);
        const horizontal = tileFbm(u * 0.6, v * 8.0, 8, 3, 73);
        const lenticel = horizontal > 0.72 ? (horizontal - 0.72) / 0.28 : 0;
        const darkPatch = tileFbm(u * 2.0, v * 2.0, 4, 4, 91);
        const knot = darkPatch > 0.78 ? (darkPatch - 0.78) * 3.8 : 0;
        const dark = Math.min(1, lenticel * 0.9 + knot);

        const r = Math.floor((226 - base * 28) * (1 - dark * 0.78));
        const g = Math.floor((218 - base * 30) * (1 - dark * 0.8));
        const b = Math.floor((204 - base * 32) * (1 - dark * 0.82));

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;

        const bump = Math.floor((1 - dark * 0.7) * 200 + base * 55);
        bData[idx] = bump;
        bData[idx + 1] = bump;
        bData[idx + 2] = bump;
        bData[idx + 3] = 255;
      } else {
        // Deeply furrowed oak/maple bark with warm umber & hints of olive lichen
        const ridge = tileFbm(u * 5.0, v * 1.2, 8, 5, 19);
        const fine = tileFbm(u * 12.0, v * 4.0, 16, 3, 47);
        const furrow = Math.pow(ridge, 1.35);
        const moss = tileFbm(u * 2.5, v * 2.5, 4, 3, 117) > 0.7 ? 1 : 0;

        let r = 56 + furrow * 52 + fine * 14;
        let g = 43 + furrow * 40 + fine * 10;
        let b = 33 + furrow * 28 + fine * 8;

        if (moss) {
          r = r * 0.75 + 58 * 0.25;
          g = g * 0.75 + 78 * 0.25;
          b = b * 0.75 + 42 * 0.25;
        }

        data[idx] = Math.min(255, Math.floor(r));
        data[idx + 1] = Math.min(255, Math.floor(g));
        data[idx + 2] = Math.min(255, Math.floor(b));
        data[idx + 3] = 255;

        const bump = Math.floor(furrow * 220 + fine * 35);
        bData[idx] = bump;
        bData[idx + 1] = bump;
        bData[idx + 2] = bump;
        bData[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  bumpCtx.putImageData(bImg, 0, 0);

  return {
    map: finalizeTexture(canvas, { repeatX: 1, repeatY: 2.5, isColor: true }),
    bumpMap: finalizeTexture(bumpCanvas, { repeatX: 1, repeatY: 2.5, isColor: false })
  };
}

// ============================================================
// 3. TERRAIN PBR SPLAT TEXTURES (Leaf Litter, Grass, Rock, Pebbles)
// ============================================================

export function createTerrainTextures() {
  const size = 256;

  // A. Fallen Autumn Leaf-Litter Forest Floor
  const leafFloor = makeCanvas(size, size);
  const lfCtx = leafFloor.ctx;
  const rng = mulberry32(8821);
  // Rich dark woodland humus base
  const lfImg = lfCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileFbm(x / size, y / size, 8, 4, 301);
      const idx = (y * size + x) * 4;
      lfImg.data[idx] = Math.floor(62 + n * 48);
      lfImg.data[idx + 1] = Math.floor(42 + n * 30);
      lfImg.data[idx + 2] = Math.floor(24 + n * 18);
      lfImg.data[idx + 3] = 255;
    }
  }
  lfCtx.putImageData(lfImg, 0, 0);
  // Scatter hundreds of crisp fallen autumn leaves across tileable canvas
  const litterColors = [
    '#a63f1d', '#c45b22', '#d4822a', '#8c3119',
    '#b86d28', '#6e3c1e', '#d99a36', '#91461d'
  ];
  for (let i = 0; i < 650; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const col = litterColors[Math.floor(rng() * litterColors.length)];
    const r = 3.2 + rng() * 5.2;
    const a = rng() * Math.PI * 2;
    // Wrap around edges for seamless tiling
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -12 || px > size + 12 || py < -12 || py > size + 12) continue;
        lfCtx.save();
        lfCtx.translate(px, py);
        lfCtx.rotate(a);
        lfCtx.fillStyle = col;
        lfCtx.beginPath();
        lfCtx.ellipse(0, 0, r, r * 0.58, 0, 0, Math.PI * 2);
        lfCtx.fill();
        lfCtx.restore();
      }
    }
  }

  // B. Golden-Olive Autumn Meadow Grass
  const grass = makeCanvas(size, size);
  const gImg = grass.ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n1 = tileFbm(u, v, 8, 5, 411);
      const blade = tileFbm(u * 2.0, v * 2.0, 16, 3, 421);
      const idx = (y * size + x) * 4;
      // Muted golden-olive natural autumn grass (not neon green!)
      gImg.data[idx] = Math.floor(82 + n1 * 56 + blade * 18);
      gImg.data[idx + 1] = Math.floor(86 + n1 * 48 + blade * 14);
      gImg.data[idx + 2] = Math.floor(38 + n1 * 24);
      gImg.data[idx + 3] = 255;
    }
  }
  grass.ctx.putImageData(gImg, 0, 0);

  // C. Stratified Mountain Granite Cliff Rock
  const rock = makeCanvas(size, size);
  const rImg = rock.ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const strata = tileFbm(u * 0.7, v * 3.5, 8, 5, 511);
      const crack = Math.abs(tileFbm(u * 2.0, v * 2.0, 8, 4, 521) - 0.5) * 2.0;
      const grain = tileFbm(u * 4.0, v * 4.0, 16, 3, 533);
      const shade = 0.5 + 0.5 * strata * (0.65 + 0.35 * crack);
      const idx = (y * size + x) * 4;
      rImg.data[idx] = Math.floor(74 + shade * 68 + grain * 16);
      rImg.data[idx + 1] = Math.floor(71 + shade * 64 + grain * 14);
      rImg.data[idx + 2] = Math.floor(67 + shade * 58 + grain * 14);
      rImg.data[idx + 3] = 255;
    }
  }
  rock.ctx.putImageData(rImg, 0, 0);

  // D. River Pebbles & Damp Shoreline Stones
  const pebbles = makeCanvas(size, size);
  const pCtx = pebbles.ctx;
  pCtx.fillStyle = '#4c463d';
  pCtx.fillRect(0, 0, size, size);
  const prng = mulberry32(9912);
  for (let i = 0; i < 420; i++) {
    const cx = prng() * size;
    const cy = prng() * size;
    const rx = 4 + prng() * 8;
    const ry = 3 + prng() * 6;
    const rot = prng() * Math.PI;
    const tone = Math.floor(68 + prng() * 72);
    const warm = Math.floor(prng() * 16);
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -14 || px > size + 14 || py < -14 || py > size + 14) continue;
        pCtx.save();
        pCtx.translate(px, py);
        pCtx.rotate(rot);
        pCtx.fillStyle = `rgb(${tone + warm},${tone + Math.floor(warm * 0.6)},${tone - 4})`;
        pCtx.beginPath();
        pCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        pCtx.fill();
        pCtx.strokeStyle = 'rgba(26,22,18,0.45)';
        pCtx.lineWidth = 1;
        pCtx.stroke();
        pCtx.restore();
      }
    }
  }

  return {
    leafLitter: finalizeTexture(leafFloor.canvas, { repeatX: 1, repeatY: 1, isColor: true }),
    grass: finalizeTexture(grass.canvas, { repeatX: 1, repeatY: 1, isColor: true }),
    rock: finalizeTexture(rock.canvas, { repeatX: 1, repeatY: 1, isColor: true }),
    pebbles: finalizeTexture(pebbles.canvas, { repeatX: 1, repeatY: 1, isColor: true })
  };
}

// ============================================================
// 4. WEATHERED WOOD PLANKS & STONE MASONRY (Bridge)
// ============================================================

export function createWoodPlankTextures() {
  const w = 512;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bumpCanvas, ctx: bumpCtx } = makeCanvas(w, h);

  const img = ctx.createImageData(w, h);
  const bImg = bumpCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const grain = tileFbm(u * 1.2, v * 10.0, 8, 5, 613);
      const streak = Math.sin((v * 26.0 + grain * 4.5) * Math.PI) * 0.5 + 0.5;
      const weather = tileFbm(u * 2.5, v * 2.5, 4, 3, 641);

      // Rich weathered cedar & oak timber tone
      const r = Math.floor(88 + grain * 42 + streak * 16 - weather * 18);
      const g = Math.floor(62 + grain * 30 + streak * 12 - weather * 12);
      const b = Math.floor(42 + grain * 20 + streak * 8 - weather * 6);

      img.data[idx] = Math.max(20, Math.min(255, r));
      img.data[idx + 1] = Math.max(16, Math.min(255, g));
      img.data[idx + 2] = Math.max(12, Math.min(255, b));
      img.data[idx + 3] = 255;

      const bump = Math.floor(110 + grain * 90 + streak * 55);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bumpCtx.putImageData(bImg, 0, 0);

  return {
    map: finalizeTexture(canvas, { repeatX: 1, repeatY: 1, isColor: true }),
    bumpMap: finalizeTexture(bumpCanvas, { repeatX: 1, repeatY: 1, isColor: false })
  };
}

export function createStoneMasonryTextures() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bumpCtx } = makeCanvas(size, size);
  const rng = mulberry32(7711);

  ctx.fillStyle = '#38342e';
  ctx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#252525';
  bumpCtx.fillRect(0, 0, size, size);

  const rows = 6;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const offset = (r % 2) * (size / (cols * 2));
    for (let c = -1; c <= cols; c++) {
      const bx = c * (size / cols) + offset + 3;
      const by = r * rowH + 3;
      const bw = size / cols - 6;
      const bh = rowH - 6;
      const lum = Math.floor(92 + rng() * 46);
      const mossHint = rng() > 0.65 ? 12 : 0;

      ctx.fillStyle = `rgb(${lum + 4 - mossHint},${lum + 2 + mossHint},${lum - 4 - mossHint})`;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 6);
      ctx.fill();

      bumpCtx.fillStyle = `rgb(${175 + Math.floor(rng() * 60)},${175 + Math.floor(rng() * 60)},${175 + Math.floor(rng() * 60)})`;
      bumpCtx.beginPath();
      bumpCtx.roundRect(bx, by, bw, bh, 6);
      bumpCtx.fill();
    }
  }

  return {
    map: finalizeTexture(canvas, { repeatX: 2, repeatY: 2, isColor: true }),
    bumpMap: finalizeTexture(bumpCanvas, { repeatX: 2, repeatY: 2, isColor: false })
  };
}

// ============================================================
// 5. SEAMLESS WATER NORMAL MAP & VALLEY MIST SPRITE
// ============================================================

export function createWaterNormalMap() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);

  // Heightfield from periodic multi-octave fBm
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const h =
        tileFbm(u, v, 6, 4, 809) * 0.65 +
        tileFbm(u * 2.0, v * 2.0, 12, 3, 829) * 0.35;
      heights[y * size + x] = h;
    }
  }

  const strength = 3.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dY = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.floor((nx * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.floor((ny * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.floor((nz * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, isColor: false });
}

export function createMistTexture() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 244, 232, 0.52)');
  grad.addColorStop(0.35, 'rgba(255, 236, 218, 0.28)');
  grad.addColorStop(0.7, 'rgba(235, 224, 216, 0.08)');
  grad.addColorStop(1.0, 'rgba(220, 220, 220, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
