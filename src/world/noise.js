// Deterministic seeded PRNG + 2D Perlin/fBm/Ridged Noise + Valley Topography Math

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build permutation table once for fast deterministic gradient noise
const PERM = new Uint8Array(512);
const GRAD2 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]
];

(function initPerm() {
  const rng = mulberry32(42197);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function noise2D(x, y) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[X] + Y] % 12;
  const ab = PERM[PERM[X] + Y + 1] % 12;
  const ba = PERM[PERM[X + 1] + Y] % 12;
  const bb = PERM[PERM[X + 1] + Y + 1] % 12;

  const gAA = GRAD2[aa];
  const gBA = GRAD2[ba];
  const gAB = GRAD2[ab];
  const gBB = GRAD2[bb];

  const x1 = lerp(gAA[0] * xf + gAA[1] * yf, gBA[0] * (xf - 1) + gBA[1] * yf, u);
  const x2 = lerp(gAB[0] * xf + gAB[1] * (yf - 1), gBB[0] * (xf - 1) + gBB[1] * (yf - 1), u);
  return lerp(x1, x2, v);
}

export function fbm2D(x, y, octaves = 5, lacunarity = 2.02, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, y * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

export function ridged2D(x, y, octaves = 5, lacunarity = 2.1, gain = 0.52) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2D(x * freq, y * freq));
    n = n * n * weight;
    weight = clamp(n * 1.8, 0.2, 1.0);
    sum += n * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

// ============================================================
// VALLEY GEOMETRY CONSTANTS & SHARED HEIGHT QUERIES
// ============================================================

export const WORLD_SIZE = 380;
export const WATER_LEVEL = 0.0;

// Bridge spans across X at z = 0
export const BRIDGE_Z = 0.0;
export const BRIDGE_HALF_LEN = 11.2; // x from -11.2 to +11.2
export const BRIDGE_HALF_WIDTH = 2.05; // z from -2.05 to +2.05
export const BRIDGE_END_Y = 1.55;
export const BRIDGE_ARCH_RISE = 1.95;

export function getRiverCenterX(z) {
  // Runs straight north-south through x=0 at z=0, then sweeps gracefully in an S-curve
  return Math.sin(z * 0.024) * 20.0 - Math.sin(z * 0.048) * 9.5;
}

export function getRiverTangentX(z) {
  return Math.cos(z * 0.024) * 20.0 * 0.024 - Math.cos(z * 0.048) * 9.5 * 0.048;
}

export function getRiverHalfWidth(z) {
  // Slightly tighter at the bridge crossing, widening naturally into pools upstream & downstream
  const bridgePinch = 1.0 - 0.14 * Math.exp(-(z * z) / 260.0);
  const organic = 7.8 + Math.sin(z * 0.036 + 0.8) * 1.45 + Math.cos(z * 0.071) * 0.55;
  return organic * bridgePinch;
}

export function getTrailInfluence(x, z) {
  // Winding woodland footpath that approaches the bridge from southwest, crosses it, and climbs northeast
  let trailZ;
  if (x < -BRIDGE_HALF_LEN) {
    const dx = -BRIDGE_HALF_LEN - x;
    trailZ = BRIDGE_Z + Math.sin(dx * 0.065) * 6.5 + dx * 0.36;
  } else if (x > BRIDGE_HALF_LEN) {
    const dx = x - BRIDGE_HALF_LEN;
    trailZ = BRIDGE_Z - Math.sin(dx * 0.055) * 7.5 - dx * 0.28;
  } else {
    return 0; // On the bridge itself
  }
  const dist = Math.abs(z - trailZ);
  const fadeOut = 1.0 - smoothstep(42, 78, Math.abs(x));
  return (1.0 - smoothstep(1.2, 3.2, dist)) * fadeOut;
}

export function getTerrainHeight(x, z) {
  const rx = getRiverCenterX(z);
  const distToRiver = Math.abs(x - rx);
  const halfW = getRiverHalfWidth(z);

  // 1. Valley floor & flanking mountain walls
  const bankFactor = smoothstep(halfW - 1.5, halfW + 14.0, distToRiver);
  const foothills = smoothstep(halfW + 8.0, 82.0, distToRiver);
  const mountainWall = smoothstep(46.0, 155.0, distToRiver);

  // Rolling organic hills
  const macroHills = (fbm2D(x * 0.0085 + 3.1, z * 0.0085 - 1.7, 5) * 0.5 + 0.5) * 24.0;
  const mediumUndulation = fbm2D(x * 0.028 - 4.2, z * 0.028 + 2.3, 4) * 3.8;
  const microDetail = fbm2D(x * 0.095, z * 0.095, 3) * 0.55;

  // Dramatic alpine mountain ridges flanking the valley and towering in the far north
  const ridgeVal = ridged2D(x * 0.0095 + 1.4, z * 0.0095 - 2.2, 5);
  const sideMountains = Math.pow(mountainWall, 1.45) * (26.0 + ridgeVal * 58.0);

  // Distant northern mountain amphitheater framing the scenic horizon (z < -75)
  const northBackdrop = smoothstep(-70.0, -172.0, z);
  // Keep a subtle mountain pass right along the river corridor so sunlight & sky still peek through
  const passNotch = 0.52 + 0.48 * smoothstep(8.0, 52.0, distToRiver);
  const northPeaks = Math.pow(northBackdrop, 1.35) * (22.0 + ridgeVal * 72.0) * passNotch;

  // Gentle southern backdrop hills so 360° orbit feels enclosed in a real mountain basin
  const southBackdrop = smoothstep(95.0, 178.0, z);
  const southHills = Math.pow(southBackdrop, 1.4) * (14.0 + ridgeVal * 34.0) * passNotch;

  // Base land elevation above riverbanks
  let landY =
    1.15 +
    foothills * (6.5 + macroHills * 0.72) +
    mediumUndulation * (0.35 + 0.65 * foothills) +
    microDetail +
    sideMountains +
    northPeaks +
    southHills;

  // Riverbed depression
  const riverBedFactor = 1.0 - smoothstep(0.0, halfW + 1.6, distToRiver);
  const bedNoise = fbm2D(x * 0.08, z * 0.08, 3) * 0.35;
  const riverBedY = -2.35 + (1.0 - riverBedFactor) * 1.15 + bedNoise;

  // Smoothly blend riverbed into banks & hills
  const channelBlend = smoothstep(halfW - 2.2, halfW + 4.8, distToRiver);
  let y = lerp(riverBedY, landY, channelBlend);

  // Subtle bridge abutment terraces so both ends of the wooden bridge sit naturally on solid ground
  const leftAbutDist = Math.hypot(x + BRIDGE_HALF_LEN + 1.0, z - BRIDGE_Z);
  const rightAbutDist = Math.hypot(x - (BRIDGE_HALF_LEN + 1.0), z - BRIDGE_Z);
  const leftTerrace = 1.0 - smoothstep(2.6, 8.5, leftAbutDist);
  const rightTerrace = 1.0 - smoothstep(2.6, 8.5, rightAbutDist);
  const abutmentBlend = Math.max(leftTerrace, rightTerrace);
  if (abutmentBlend > 0.001) {
    y = lerp(y, BRIDGE_END_Y - 0.12, abutmentBlend * 0.92);
  }

  // Gently flatten micro-bumps along the woodland footpath
  const trail = getTrailInfluence(x, z);
  if (trail > 0.01 && distToRiver > halfW + 2.2) {
    y -= trail * 0.14;
  }

  // Keep a small scenic meadow clearing at the southwest overlook so the hero camera has an unobstructed vista
  const overlookDist = Math.hypot(x + 22, z - 28);
  const overlookSmooth = 1.0 - smoothstep(5.0, 14.0, overlookDist);
  if (overlookSmooth > 0.001) {
    y = lerp(y, 5.4, overlookSmooth * 0.45);
  }

  return y;
}

export function getBridgeDeckHeight(x) {
  const t = clamp(x / BRIDGE_HALF_LEN, -1, 1);
  // Graceful parabolic timber arch
  return BRIDGE_END_Y + BRIDGE_ARCH_RISE * (1.0 - t * t);
}

export function getWalkableHeight(x, z) {
  const terrainY = getTerrainHeight(x, z);
  // If walking over the wooden bridge deck, elevate onto the arched planks
  if (Math.abs(x) <= BRIDGE_HALF_LEN + 0.8 && Math.abs(z - BRIDGE_Z) <= BRIDGE_HALF_WIDTH + 0.35) {
    const deckY = getBridgeDeckHeight(x);
    return Math.max(terrainY, deckY);
  }
  return Math.max(terrainY, WATER_LEVEL + 0.15);
}

export function getTerrainSlope(x, z) {
  const eps = 0.75;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const ny = 1.0 / Math.sqrt(dx * dx + 1.0 + dz * dz);
  return 1.0 - ny; // 0 = perfectly flat, 1 = vertical cliff
}
