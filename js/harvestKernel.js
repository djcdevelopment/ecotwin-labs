/**
 * EcoTwin — Phase 4 Distilled Harvest Kernel & Bit-Exact ETW2 Hasher (ESM).
 *
 * Zero external dependencies, zero DOM dependencies, zero Node-only imports.
 * Runs identically in Chromium / WebGL2 browsers and Node 24 with bit-exact
 * .NET 10 EcoTwin.Core.Harvest parity and 120-byte canonical ETW2 digests.
 *
 * Canonical contract: docs/PHASE-4-SILICON-CHARTER.md (Section 2).
 */

// ---------------------------------------------------------------------------
// Domain Constants & Ordinals (Charter Section 2.1 & 2.5)
// ---------------------------------------------------------------------------

export const ARCHETYPES = Object.freeze([
  'NordicFjord',
  'RiverBreadbasket',
  'HighlandTimberOre',
  'WartimeSiege',
  'MercantileCrossroads',
]);

export const MONETARY_REGIMES = Object.freeze([
  'Barter',
  'SilverCoinage',
  'CreditDebasement',
]);

export const TRANSPORT_MODES = Object.freeze([
  'Wagon',
  'PackTrain',
  'RiverBarge',
]);

export const WEATHER_REGIMES = Object.freeze([
  'Dry',
  'RainMud',
  'Snowpack',
  'StormFlood',
]);

export const COMMODITIES = Object.freeze([
  'Timber',
  'Stone',
  'Grain',
  'Flour',
  'Rations',
  'Iron',
  'Ammo',
]);

export const HUBS = Object.freeze([
  'Sawmill',
  'Quarry',
  'Granary',
  'BakeryHearth',
  'Armory',
]);

export const CLIFF_BANDS = Object.freeze([
  'Resilient',
  'Stress',
  'HoardingSpiral',
  'Collapse',
]);

export const SHOCK_CHANNELS = Object.freeze([
  'drought',
  'burnFrac',
  'craterLoad',
  'breachLoad',
  'winterSev',
  'debasement',
  'popPressure',
  'yieldShock',
]);

export const CRISIS_SLICE_MAP = Object.freeze({
  dust_bowl_1930_1936: Object.freeze([1, 1]),
  oil_grain_shock_1972_1975: Object.freeze([4, 2]),
  second_inflation_wave_1979_1982: Object.freeze([4, 1]),
  global_food_crisis_2007_2009: Object.freeze([1, 2]),
  supply_chain_timber_shock_2020_2023: Object.freeze([3, 1]),
  bolivia_debasement_spiral_1980_1988: Object.freeze([2, 2]),
  preindustrial_great_frost_1709_france: Object.freeze([0, 1]),
});

export const ETLG_BYTE_LENGTH = 27632;
export const ETSC_BYTE_LENGTH = 85504;
export const ETW2_BYTE_LENGTH = 120;

export const LOG_PRICE_MIN = -1.0498221244986778; // exact ln(0.35)
export const LOG_PRICE_MAX = 1.791759469228055;   // exact ln(6.0)

const XORSHIFT_FALLBACK_SEED = 0x9e3779b9;

// ---------------------------------------------------------------------------
// Internal Math & Binary Helpers
// ---------------------------------------------------------------------------

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

function normalizeZero(value) {
  const f = Math.fround(value);
  return f === 0.0 ? 0.0 : f;
}

function toDataViewAndBytes(arrayBufferOrBytes, label) {
  if (arrayBufferOrBytes instanceof ArrayBuffer) {
    return {
      view: new DataView(arrayBufferOrBytes),
      bytes: new Uint8Array(arrayBufferOrBytes),
    };
  }
  if (ArrayBuffer.isView(arrayBufferOrBytes)) {
    return {
      view: new DataView(
        arrayBufferOrBytes.buffer,
        arrayBufferOrBytes.byteOffset,
        arrayBufferOrBytes.byteLength
      ),
      bytes: new Uint8Array(
        arrayBufferOrBytes.buffer,
        arrayBufferOrBytes.byteOffset,
        arrayBufferOrBytes.byteLength
      ),
    };
  }
  throw new TypeError(`${label}: expected ArrayBuffer or TypedArray/DataView`);
}

function readAscii(bytes, offset, length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function readFloat32TensorAsFloat64(view, byteOffset, count, label) {
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const v = view.getFloat32(byteOffset + i * 4, true);
    if (!Number.isFinite(v)) {
      throw new RangeError(`${label}: non-finite float32 element at index ${i} (offset ${byteOffset + i * 4})`);
    }
    out[i] = v === 0.0 ? 0.0 : v;
  }
  return out;
}

function resolveIndex(value, table, label) {
  if (typeof value === 'string') {
    const idx = table.indexOf(value);
    if (idx === -1) {
      throw new RangeError(`Invalid ${label}: '${value}'`);
    }
    return idx;
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < table.length) {
    return value;
  }
  throw new RangeError(`Invalid ${label}: ${String(value)} (expected 0..${table.length - 1})`);
}

function resolveSliceIndex(slice) {
  if (typeof slice === 'number' && Number.isInteger(slice) && slice >= 0 && slice < 15) {
    return slice;
  }
  throw new RangeError(`Invalid slice index: ${String(slice)} (expected 0..14)`);
}

/**
 * Canonical 2D bilinear grid sampler (Charter Section 2.3).
 * Uses strict ordered IEEE-754 double interpolation and rounds via Math.fround at exit.
 */
function sampleGrid2D(grid, baseOffset, rows, cols, yNorm, xNorm) {
  const yn = Number.isFinite(yNorm) ? clamp(yNorm, 0.0, 1.0) : 0.0;
  const xn = Number.isFinite(xNorm) ? clamp(xNorm, 0.0, 1.0) : 0.0;

  const fx = xn * (cols - 1);
  const fy = yn * (rows - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, cols - 1);
  const y1 = Math.min(y0 + 1, rows - 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const row0 = baseOffset + y0 * cols;
  const row1 = baseOffset + y1 * cols;
  const v00 = grid[row0 + x0];
  const v01 = grid[row0 + x1];
  const v10 = grid[row1 + x0];
  const v11 = grid[row1 + x1];

  const v0 = v00 + (v01 - v00) * tx;
  const v1 = v10 + (v11 - v10) * tx;
  return normalizeZero(v0 + (v1 - v0) * ty);
}

// ---------------------------------------------------------------------------
// Binary Decoders: ETLG0001 (27,632 B) & ETSC0001 (85,504 B)
// ---------------------------------------------------------------------------

/**
 * Decodes an ETLG0001 Terrain-Logistics & Trade-Gravity .etbuf binary (27,632 bytes).
 * Validates exact length, 8-byte ASCII magic, header version/dimensions, and finiteness.
 */
export function decodeEtlg0001(arrayBufferOrBytes) {
  const { view, bytes } = toDataViewAndBytes(arrayBufferOrBytes, 'decodeEtlg0001');
  if (bytes.byteLength !== ETLG_BYTE_LENGTH) {
    throw new RangeError(
      `ETLG0001: invalid byteLength ${bytes.byteLength} (expected ${ETLG_BYTE_LENGTH})`
    );
  }

  const magic = readAscii(bytes, 0, 8);
  if (magic !== 'ETLG0001') {
    throw new RangeError(`ETLG0001: invalid magic '${magic}'`);
  }

  const version = view.getUint32(8, true);
  const modes = view.getUint32(12, true);
  const weathers = view.getUint32(16, true);
  const slopeBins = view.getUint32(20, true);
  const elevBins = view.getUint32(24, true);
  const craterBins = view.getUint32(28, true);
  const podRank = view.getUint32(32, true);
  const corridorCount = view.getUint32(36, true);
  const archetypes = view.getUint32(40, true);
  const reserved = view.getUint32(44, true);

  const minSlope = view.getFloat32(48, true);
  const maxSlope = view.getFloat32(52, true);
  const minElev = view.getFloat32(56, true);
  const maxElev = view.getFloat32(60, true);

  if (version !== 1) {
    throw new RangeError(`ETLG0001: unsupported version ${version} (expected 1)`);
  }
  if (
    modes !== 3 ||
    weathers !== 4 ||
    slopeBins !== 32 ||
    elevBins !== 16 ||
    craterBins !== 8 ||
    podRank !== 6 ||
    corridorCount !== 73728 ||
    archetypes !== 5 ||
    reserved !== 0
  ) {
    throw new RangeError(
      `ETLG0001: unexpected header dims (modes=${modes}, weathers=${weathers}, slopeBins=${slopeBins}, elevBins=${elevBins}, craterBins=${craterBins}, podRank=${podRank}, corridorCount=${corridorCount}, archetypes=${archetypes}, reserved=${reserved})`
    );
  }
  if (
    !Number.isFinite(minSlope) ||
    !Number.isFinite(maxSlope) ||
    !Number.isFinite(minElev) ||
    !Number.isFinite(maxElev) ||
    maxSlope <= minSlope ||
    maxElev <= minElev
  ) {
    throw new RangeError(
      `ETLG0001: invalid axis ranges slope=[${minSlope},${maxSlope}] elev=[${minElev},${maxElev}]`
    );
  }

  const frictionTable = readFloat32TensorAsFloat64(view, 64, 3 * 4 * 32 * 16, 'ETLG0001.frictionTable');
  const craterDetourTensor = readFloat32TensorAsFloat64(view, 24640, 3 * 4 * 8 * 2, 'ETLG0001.craterDetourTensor');
  const gravityBasisU = readFloat32TensorAsFloat64(view, 25408, 5 * 5 * 6, 'ETLG0001.gravityBasisU');
  const gravityBasisV = readFloat32TensorAsFloat64(view, 26008, 5 * 6 * 5, 'ETLG0001.gravityBasisV');
  const chokepointCliffGrid = readFloat32TensorAsFloat64(view, 26608, 32 * 8, 'ETLG0001.chokepointCliffGrid');

  return Object.freeze({
    magic,
    version,
    byteLength: ETLG_BYTE_LENGTH,
    modes,
    weathers,
    slopeBins,
    elevBins,
    craterBins,
    podRank,
    corridorCount,
    archetypes,
    reserved,
    minSlope,
    maxSlope,
    minElev,
    maxElev,
    frictionTable,
    craterDetourTensor,
    gravityBasisU,
    gravityBasisV,
    chokepointCliffGrid,
  });
}

/**
 * Decodes an ETSC0001 Shock-Cascade Surrogate .etbuf binary (85,504 bytes).
 * Validates exact length, 8-byte ASCII magic, header version/dimensions, and finiteness.
 */
export function decodeEtsc0001(arrayBufferOrBytes) {
  const { view, bytes } = toDataViewAndBytes(arrayBufferOrBytes, 'decodeEtsc0001');
  if (bytes.byteLength !== ETSC_BYTE_LENGTH) {
    throw new RangeError(
      `ETSC0001: invalid byteLength ${bytes.byteLength} (expected ${ETSC_BYTE_LENGTH})`
    );
  }

  const magic = readAscii(bytes, 0, 8);
  if (magic !== 'ETSC0001') {
    throw new RangeError(`ETSC0001: invalid magic '${magic}'`);
  }

  const version = view.getUint32(8, true);
  const archetypes = view.getUint32(12, true);
  const monetaries = view.getUint32(16, true);
  const stateDim = view.getUint32(20, true);
  const shockDim = view.getUint32(24, true);
  const podRank = view.getUint32(28, true);
  const cliffX = view.getUint32(32, true);
  const cliffY = view.getUint32(36, true);
  const horizon = view.getUint32(40, true);
  const reserved = view.getUint32(44, true);

  const dtScale = view.getFloat32(48, true);
  const clipMinPrice = view.getFloat32(52, true);
  const clipMaxPrice = view.getFloat32(56, true);
  const conservationTol = view.getFloat32(60, true);

  if (version !== 1) {
    throw new RangeError(`ETSC0001: unsupported version ${version} (expected 1)`);
  }
  if (
    archetypes !== 5 ||
    monetaries !== 3 ||
    stateDim !== 16 ||
    shockDim !== 8 ||
    podRank !== 8 ||
    cliffX !== 32 ||
    cliffY !== 32 ||
    horizon !== 30 ||
    reserved !== 0
  ) {
    throw new RangeError(
      `ETSC0001: unexpected header dims (archetypes=${archetypes}, monetaries=${monetaries}, stateDim=${stateDim}, shockDim=${shockDim}, podRank=${podRank}, cliff=${cliffX}x${cliffY}, horizon=${horizon}, reserved=${reserved})`
    );
  }
  if (
    !Number.isFinite(dtScale) ||
    !Number.isFinite(clipMinPrice) ||
    !Number.isFinite(clipMaxPrice) ||
    !Number.isFinite(conservationTol) ||
    dtScale <= 0.0 ||
    clipMinPrice <= 0.0 ||
    clipMaxPrice <= clipMinPrice ||
    conservationTol <= 0.0
  ) {
    throw new RangeError(
      `ETSC0001: invalid header floats dtScale=${dtScale} clip=[${clipMinPrice},${clipMaxPrice}] tol=${conservationTol}`
    );
  }

  const stateMean = readFloat32TensorAsFloat64(view, 64, 15 * 16, 'ETSC0001.stateMean');
  const podBasis = readFloat32TensorAsFloat64(view, 1024, 15 * 16 * 8, 'ETSC0001.podBasis');
  const latentA = readFloat32TensorAsFloat64(view, 8704, 15 * 8 * 8, 'ETSC0001.latentA');
  const shockB = readFloat32TensorAsFloat64(view, 12544, 15 * 8 * 8, 'ETSC0001.shockB');
  const nonlinearQuadC = readFloat32TensorAsFloat64(view, 16384, 15 * 8 * 8, 'ETSC0001.nonlinearQuadC');
  const cliffPhaseMap = readFloat32TensorAsFloat64(view, 20224, 15 * 32 * 32, 'ETSC0001.cliffPhaseMap');
  const outlierTailQuantiles = readFloat32TensorAsFloat64(view, 81664, 15 * 4 * 16, 'ETSC0001.outlierTailQuantiles');

  return Object.freeze({
    magic,
    version,
    byteLength: ETSC_BYTE_LENGTH,
    archetypes,
    monetaries,
    sliceCount: archetypes * monetaries,
    stateDim,
    shockDim,
    podRank,
    cliffX,
    cliffY,
    horizon,
    reserved,
    dtScale,
    clipMinPrice,
    clipMaxPrice,
    conservationTol,
    stateMean,
    podBasis,
    latentA,
    shockB,
    nonlinearQuadC,
    cliffPhaseMap,
    outlierTailQuantiles,
  });
}

// ---------------------------------------------------------------------------
// Deterministic Evaluators (Charter Section 2.3)
// ---------------------------------------------------------------------------

/**
 * Samples terrain logistics speed multiplier v_eff / v_nom from ETLG0001.frictionTable.
 */
export function sampleFriction(etlg, mode, weather, slopeDeg, elevM) {
  const m = resolveIndex(mode, TRANSPORT_MODES, 'mode');
  const w = resolveIndex(weather, WEATHER_REGIMES, 'weather');
  const slopeSpan = etlg.maxSlope - etlg.minSlope;
  const elevSpan = etlg.maxElev - etlg.minElev;
  const yNorm = Number.isFinite(slopeDeg) ? (slopeDeg - etlg.minSlope) / slopeSpan : 0.0;
  const xNorm = Number.isFinite(elevM) ? (elevM - etlg.minElev) / elevSpan : 0.0;
  const baseOffset = (m * etlg.weathers + w) * etlg.slopeBins * etlg.elevBins;
  return sampleGrid2D(etlg.frictionTable, baseOffset, etlg.slopeBins, etlg.elevBins, yNorm, xNorm);
}

/**
 * Samples crater detour speed multiplier & cargo attrition from ETLG0001.craterDetourTensor.
 */
export function sampleCraterDetour(etlg, mode, weather, craterSev) {
  const m = resolveIndex(mode, TRANSPORT_MODES, 'mode');
  const w = resolveIndex(weather, WEATHER_REGIMES, 'weather');
  const cNorm = Number.isFinite(craterSev) ? clamp(craterSev, 0.0, 1.0) : 0.0;
  const f = cNorm * (etlg.craterBins - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(i0 + 1, etlg.craterBins - 1);
  const t = f - i0;

  const base = (m * etlg.weathers + w) * etlg.craterBins * 2;
  const tbl = etlg.craterDetourTensor;
  const s0 = tbl[base + i0 * 2];
  const s1 = tbl[base + i1 * 2];
  const a0 = tbl[base + i0 * 2 + 1];
  const a1 = tbl[base + i1 * 2 + 1];

  const speedMult = normalizeZero(s0 + (s1 - s0) * t);
  const attrition = normalizeZero(a0 + (a1 - a0) * t);

  return {
    speedMult,
    attrition,
    detourSpeedMult: speedMult,
    cargoAttrition: attrition,
    cargoAttritionRate: attrition,
  };
}

/**
 * Samples chokepoint logistics collapse probability from ETLG0001.chokepointCliffGrid.
 */
export function sampleChokepointCollapse(etlg, slopeDeg, craterSev) {
  const slopeSpan = etlg.maxSlope - etlg.minSlope;
  const yNorm = Number.isFinite(slopeDeg) ? (slopeDeg - etlg.minSlope) / slopeSpan : 0.0;
  const xNorm = Number.isFinite(craterSev) ? craterSev : 0.0;
  return sampleGrid2D(etlg.chokepointCliffGrid, 0, etlg.slopeBins, etlg.craterBins, yNorm, xNorm);
}

/**
 * Computes low-rank SVD gravity trade flow between originHub and destHub for an archetype.
 */
export function computeGravityFlow(etlg, archetype, originHub, destHub) {
  const a = resolveIndex(archetype, ARCHETYPES, 'archetype');
  const o = resolveIndex(originHub, HUBS, 'originHub');
  const d = resolveIndex(destHub, HUBS, 'destHub');

  const rank = etlg.podRank;
  const uOff = (a * 5 + o) * rank;
  const vBase = a * rank * 5;
  const U = etlg.gravityBasisU;
  const V = etlg.gravityBasisV;

  let acc = 0.0;
  for (let k = 0; k < rank; k++) {
    acc = acc + U[uOff + k] * V[vBase + k * 5 + d];
  }
  return normalizeZero(acc);
}

/**
 * Computes the full 5x5 inter-hub trade gravity flow matrix for an archetype.
 */
export function computeGravityMatrix(etlg, archetype) {
  const a = resolveIndex(archetype, ARCHETYPES, 'archetype');
  const matrix = new Array(5);
  for (let o = 0; o < 5; o++) {
    const row = new Array(5);
    for (let d = 0; d < 5; d++) {
      row[d] = computeGravityFlow(etlg, a, o, d);
    }
    matrix[o] = row;
  }
  return matrix;
}

/**
 * Samples continuous stability cliff severity [0..3] from ETSC0001.cliffPhaseMap.
 */
export function sampleCliffSeverity(etsc, slice, shockIntensity, compoundStress) {
  const s = resolveSliceIndex(slice);
  const yNorm = Number.isFinite(compoundStress) ? compoundStress : 0.0;
  const xNorm = Number.isFinite(shockIntensity) ? shockIntensity : 0.0;
  const baseOffset = s * 32 * 32;
  return sampleGrid2D(etsc.cliffPhaseMap, baseOffset, 32, 32, yNorm, xNorm);
}

/**
 * Classifies continuous cliffSeverity into regime band ordinal 0..3:
 * 0 = Resilient (<0.75), 1 = Stress (<1.50), 2 = HoardingSpiral (<2.25), 3 = Collapse (>=2.25).
 */
export function classifyCliffBand(severity) {
  const s = Number.isFinite(severity) ? severity : 0.0;
  if (s < 0.75) return 0;
  if (s < 1.50) return 1;
  if (s < 2.25) return 2;
  return 3;
}

// ---------------------------------------------------------------------------
// Pure-JS Synchronous IEEE 802.3 CRC32, FIPS 180-4 SHA-256 & Canonical ETW2
// ---------------------------------------------------------------------------

/**
 * Quantizes a double to signed fixed-point 1e-4 units (x10000) for ETW2 hashing.
 * Normalizes -0.0 -> 0.0 and maps non-finite values to 0.
 */
export function quantize10000(v) {
  if (!Number.isFinite(v)) {
    return 0;
  }
  const clean = v === 0.0 ? 0.0 : v;
  const scaled = Math.floor(clean * 10000.0 + 0.5);
  if (scaled <= -2147483648) {
    return -2147483648;
  }
  if (scaled >= 2147483647) {
    return 2147483647;
  }
  return scaled | 0;
}

export function computeIeeeCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = (crc ^ bytes[i]) >>> 0;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 1) !== 0) {
        crc = ((crc >>> 1) ^ 0xedb88320) >>> 0;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

export function computeSha256Hex(bytes) {
  const len = bytes.length;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;

  const dv = new DataView(padded.buffer);
  const bitLen = len * 8;
  const hi = Math.floor(bitLen / 0x100000000) >>> 0;
  const lo = bitLen >>> 0;
  dv.setUint32(paddedLen - 8, hi, false);
  dv.setUint32(paddedLen - 4, lo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const s0 = (rotr32(w15, 7) ^ rotr32(w15, 18) ^ (w15 >>> 3)) >>> 0;
      const s1 = (rotr32(w2, 17) ^ rotr32(w2, 19) ^ (w2 >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0;
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return (
    h0.toString(16).padStart(8, '0') +
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0') +
    h5.toString(16).padStart(8, '0') +
    h6.toString(16).padStart(8, '0') +
    h7.toString(16).padStart(8, '0')
  );
}

/**
 * Encodes canonical 120-byte little-endian ETW2 binary payload (Charter Section 2.4).
 */
export function encodeEtw2Payload(stateObj) {
  const buffer = new ArrayBuffer(ETW2_BYTE_LENGTH);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // [0..4): ASCII "ETW2"
  bytes[0] = 0x45; // 'E'
  bytes[1] = 0x54; // 'T'
  bytes[2] = 0x57; // 'W'
  bytes[3] = 0x32; // '2'

  // [4..8): int32 tick
  view.setInt32(4, (stateObj.tick ?? 0) | 0, true);
  // [8..12): int32 sliceIndex
  view.setInt32(8, (stateObj.sliceIndex ?? 0) | 0, true);
  // [12..16): uint32 rngState
  view.setUint32(12, (stateObj.rngState ?? 0) >>> 0, true);

  // [16..80): 16 x int32 Quantize10000(state16[0..15])
  const state16 = stateObj.state16;
  for (let d = 0; d < 16; d++) {
    view.setInt32(16 + d * 4, quantize10000(state16 ? state16[d] : 0.0), true);
  }

  // [80..112): 8 x int32 Quantize10000(latentZ[0..7])
  const latentZ = stateObj.latentZ;
  for (let i = 0; i < 8; i++) {
    view.setInt32(80 + i * 4, quantize10000(latentZ ? latentZ[i] : 0.0), true);
  }

  // [112..116): int32 Quantize10000(cliffSeverity)
  view.setInt32(112, quantize10000(stateObj.cliffSeverity ?? 0.0), true);

  // [116..120): int32 Quantize10000(logisticsSpeedMult)
  view.setInt32(116, quantize10000(stateObj.logisticsSpeedMult ?? 0.0), true);

  return bytes;
}

/**
 * Computes canonical ETW2 digest (IEEE 802.3 CRC32 + lowercase SHA-256 hex)
 * synchronously in both browser and Node 24.
 */
export function computeEtw2Digest(stateObj) {
  const bytes = encodeEtw2Payload(stateObj);
  const crc32 = computeIeeeCrc32(bytes);
  const crc32Hex = crc32.toString(16).padStart(8, '0');
  const sha256Hex = computeSha256Hex(bytes);
  return {
    crc32,
    crc32Hex,
    sha256Hex,
    byteLength: ETW2_BYTE_LENGTH,
    magic: 'ETW2',
  };
}

// ---------------------------------------------------------------------------
// Pillar 5 Crisis Pulse Schedule & Empirical Fit Metrics
// ---------------------------------------------------------------------------

function sanitizeShock8(rawShock8) {
  const out = new Float64Array(8);
  if (!rawShock8) return out;
  const isSeq = Array.isArray(rawShock8) || ArrayBuffer.isView(rawShock8);
  for (let k = 0; k < 8; k++) {
    const v = isSeq ? rawShock8[k] : rawShock8[SHOCK_CHANNELS[k]];
    out[k] = Number.isFinite(v) ? clamp(v, 0.0, 1.0) : 0.0;
  }
  return out;
}

/**
 * Builds the exact Pillar 5 deterministic crisis shock schedule (horizon x 8)
 * matching foundry/harvest/cascade_surrogate_distill.py::build_crisis_shock_schedule.
 */
export function buildCrisisShockSchedule(crisisObj, horizon = 30, opts = {}) {
  const steps = Math.max(1, Math.trunc(horizon));
  const summary = crisisObj?.summaryMetrics ?? {};
  const peakRaw = Number.isFinite(summary.peakStepIndex) ? summary.peakStepIndex : 12;
  const tp = Math.max(4, Math.trunc(peakRaw) - 2);
  const stickyRaw = Number.isFinite(summary.stickyResidualFrac) ? summary.stickyResidualFrac : 0.0;
  const fl = clamp(stickyRaw, 0.0, 0.72);
  const shockScale = Number.isFinite(opts.shockScale) ? Math.max(0.0, opts.shockScale) : 1.0;

  const baseShock = sanitizeShock8(opts.shockOverride ?? crisisObj?.shock8);

  const ymArr = crisisObj?.canonical30Step?.yieldMultiplier;
  let minYm = Infinity;
  if (Array.isArray(ymArr) && ymArr.length >= steps) {
    for (let t = 0; t < steps; t++) {
      const v = ymArr[t];
      if (Number.isFinite(v) && v < minYm) {
        minYm = v;
      }
    }
  }
  const useYieldShortfall = Number.isFinite(minYm) && minYm < 0.85;
  const ymDenom = useYieldShortfall ? Math.max(1.0 - minYm, 0.10) : 1.0;

  const schedule = new Array(steps);
  for (let t = 0; t < steps; t++) {
    let env;
    if (t <= tp) {
      const s = Math.sin(0.5 * Math.PI * clamp(t / tp, 0.0, 1.0));
      env = s * s;
    } else {
      const z = (t - tp) / 4.2;
      env = fl + (1.0 - fl) * Math.exp(-0.5 * z * z);
    }

    const row = new Float64Array(8);
    const ymVal = useYieldShortfall && Number.isFinite(ymArr[t]) ? ymArr[t] : 1.0;
    const sf = useYieldShortfall ? clamp((1.0 - ymVal) / ymDenom, 0.0, 1.0) : 0.0;

    for (let k = 0; k < 8; k++) {
      let val = env * baseShock[k];
      if (useYieldShortfall && (k === 0 || k === 4 || k === 7)) {
        val = baseShock[k] * (0.20 * env + 0.80 * sf);
      }
      row[k] = normalizeZero(clamp(val * shockScale, 0.0, 1.0));
    }
    schedule[t] = row;
  }

  return schedule;
}

function pearsonAndNrmse(emp, pred) {
  const n = Math.min(emp.length, pred.length);
  if (n === 0) return { r: 0.0, nrmse: 0.0 };

  let meanE = 0.0;
  let meanP = 0.0;
  let minE = emp[0];
  let maxE = emp[0];
  for (let i = 0; i < n; i++) {
    meanE += emp[i];
    meanP += pred[i];
    if (emp[i] < minE) minE = emp[i];
    if (emp[i] > maxE) maxE = emp[i];
  }
  meanE /= n;
  meanP /= n;

  let cov = 0.0;
  let varE = 0.0;
  let varP = 0.0;
  let sqErr = 0.0;
  for (let i = 0; i < n; i++) {
    const de = emp[i] - meanE;
    const dp = pred[i] - meanP;
    cov += de * dp;
    varE += de * de;
    varP += dp * dp;
    const diff = emp[i] - pred[i];
    sqErr += diff * diff;
  }

  const r = cov / (Math.sqrt(varE * varP) + 1e-12);
  const nrmse = Math.sqrt(sqErr / n) / Math.max(maxE - minE, 0.25);
  return { r, nrmse };
}

// ---------------------------------------------------------------------------
// Stateful DistilledEconomyKernel Class (Charter Section 2.3 & 2.5)
// ---------------------------------------------------------------------------

export class DistilledEconomyKernel {
  /**
   * @param {ReturnType<typeof decodeEtsc0001>} etsc Decoded ETSC0001 surrogate tensors.
   * @param {ReturnType<typeof decodeEtlg0001> | null} [etlg] Decoded ETLG0001 logistics tensors.
   * @param {object} [options] Optional default configuration.
   */
  constructor(etsc, etlg = null, options = {}) {
    if (!etsc || etsc.magic !== 'ETSC0001') {
      throw new TypeError('DistilledEconomyKernel: valid decoded ETSC0001 required');
    }
    if (etlg !== null && etlg !== undefined && etlg.magic !== 'ETLG0001') {
      throw new TypeError('DistilledEconomyKernel: etlg must be a valid decoded ETLG0001 or null');
    }

    this.etsc = etsc;
    this.etlg = etlg ?? null;
    this.enableOutlierTail = Boolean(options.enableOutlierTail ?? false);
    this.defaultMode = resolveIndex(options.mode ?? 0, TRANSPORT_MODES, 'mode');
    this.defaultWeather = resolveIndex(options.weather ?? 0, WEATHER_REGIMES, 'weather');
    this.defaultSlopeDeg = Number.isFinite(options.slopeDeg) ? options.slopeDeg : 4.0;
    this.defaultElevM = Number.isFinite(options.elevM) ? options.elevM : 200.0;

    this.archetype = 0;
    this.monetary = 0;
    this.sliceIndex = 0;
    this.tick = 0;
    this.seed = 42;
    this.rngState = 42;
    this.latentZ = new Float64Array(8);
    this.state16 = new Float64Array(16);
    this.lastShock8 = new Float64Array(8);
    this.inflationIndex = 1.0;
    this.cliffSeverity = 0.0;
    this.cliffBand = 0;
    this.logisticsSpeedMult = 1.0;
    this.cargoAttritionRate = 0.0;
    this.chokepointCollapseProb = 0.0;
    this.conservationResidual = 0.0;
    this.negInventoryViolation = 0.0;
    this.outlierTriggered = false;
    this.outlierQuantileRow = 0;

    this.reset(options.archetype ?? 0, options.monetary ?? 0, options.seed ?? 42);
  }

  /**
   * Resets the kernel to equilibrium mean state for the chosen archetype and monetary regime.
   */
  reset(archetype = 0, monetary = 0, seed = 42) {
    const a = resolveIndex(archetype, ARCHETYPES, 'archetype');
    const m = resolveIndex(monetary, MONETARY_REGIMES, 'monetary');
    const rawSeed = (Number.isFinite(seed) ? Math.trunc(seed) : 42) >>> 0;

    this.archetype = a;
    this.monetary = m;
    this.sliceIndex = a * 3 + m;
    this.tick = 0;
    this.seed = rawSeed;
    this.rngState = rawSeed === 0 ? XORSHIFT_FALLBACK_SEED : rawSeed;

    this.latentZ = new Float64Array(8);
    this.state16 = new Float64Array(16);
    this.lastShock8 = new Float64Array(8);

    const meanOff = this.sliceIndex * 16;
    const stateMean = this.etsc.stateMean;
    for (let d = 0; d < 7; d++) {
      this.state16[d] = normalizeZero(clamp(stateMean[meanOff + d], LOG_PRICE_MIN, LOG_PRICE_MAX));
    }
    for (let d = 7; d < 14; d++) {
      this.state16[d] = normalizeZero(clamp(stateMean[meanOff + d], 0.0, 4.0));
    }
    this.state16[14] = normalizeZero(clamp(stateMean[meanOff + 14], 0.0, 1.5));
    this.state16[15] = normalizeZero(clamp(stateMean[meanOff + 15], 0.0, 1.0));

    let sumPrices = 0.0;
    for (let d = 0; d < 7; d++) {
      sumPrices = sumPrices + Math.exp(this.state16[d]);
    }
    this.inflationIndex = normalizeZero(sumPrices / 7.0);
    this.cliffSeverity = 0.0;
    this.cliffBand = 0;
    this.logisticsSpeedMult = 1.0;
    this.cargoAttritionRate = 0.0;
    this.chokepointCollapseProb = 0.0;
    this.conservationResidual = 0.0;
    this.negInventoryViolation = 0.0;
    this.outlierTriggered = false;
    this.outlierQuantileRow = 0;

    return this.getState();
  }

  /**
   * Executes one deterministic macro step matching Charter Section 2.3 bit-for-bit.
   */
  step(shock8, opts = {}) {
    this.tick += 1;

    const u = sanitizeShock8(shock8);
    this.lastShock8 = u;

    // Exact shock norm & compound stress formulas
    let sumSq = 0.0;
    for (let k = 0; k < 8; k++) {
      sumSq = sumSq + u[k] * u[k];
    }
    const shockNorm = Math.sqrt(sumSq / 8.0);
    const shockIntensity = clamp(shockNorm, 0.0, 1.0);
    const compoundStress = clamp(
      Math.min(1.0, this.tick / 30.0) * 0.5 + ((u[0] + u[2] + u[3] + u[5]) * 0.25) * 0.5,
      0.0,
      1.0
    );

    // 1. Latent matmul Update (i = 0..7), strict ordered double accumulation (NO FMA)
    const s = this.sliceIndex;
    const matBase = s * 64;
    const A = this.etsc.latentA;
    const B = this.etsc.shockB;
    const C = this.etsc.nonlinearQuadC;
    const zPrev = this.latentZ;
    const zNext = new Float64Array(8);

    for (let i = 0; i < 8; i++) {
      const rowOff = matBase + i * 8;
      let acc = 0.0;
      for (let j = 0; j < 8; j++) {
        acc = acc + A[rowOff + j] * zPrev[j];
      }
      for (let k = 0; k < 8; k++) {
        acc = acc + B[rowOff + k] * u[k];
      }
      for (let k = 0; k < 8; k++) {
        acc = acc + C[rowOff + k] * (u[k] * u[k]);
      }
      zNext[i] = normalizeZero(clamp(acc, -25.0, 25.0));
    }
    this.latentZ = zNext;

    // Optional deterministic 10% black-swan outlier impulse
    const useOutlier = opts.enableOutlierTail !== undefined
      ? Boolean(opts.enableOutlierTail)
      : this.enableOutlierTail;
    let applyTail = false;
    let qRow = 0;
    if (useOutlier) {
      let x = this.rngState >>> 0;
      if (x === 0) x = XORSHIFT_FALLBACK_SEED;
      x = (x ^ ((x << 13) >>> 0)) >>> 0;
      x = (x ^ (x >>> 17)) >>> 0;
      x = (x ^ ((x << 5) >>> 0)) >>> 0;
      this.rngState = x;
      const uRand = (x >>> 8) / 16777216.0;
      if (uRand >= 0.90 && shockNorm > 0.05) {
        applyTail = true;
        qRow = uRand >= 0.99 ? 3 : (uRand >= 0.95 ? 2 : 1);
      }
    }
    this.outlierTriggered = applyTail;
    this.outlierQuantileRow = qRow;

    // 2. State Reconstruction (d = 0..15)
    const meanOff = s * 16;
    const podOff = s * 128;
    const tailOff = s * 64;
    const stateMean = this.etsc.stateMean;
    const podBasis = this.etsc.podBasis;
    const tailQ = this.etsc.outlierTailQuantiles;
    const state16 = this.state16;

    let negViol = 0.0;
    for (let d = 0; d < 16; d++) {
      let acc = stateMean[meanOff + d];
      const pRow = podOff + d * 8;
      for (let i = 0; i < 8; i++) {
        acc = acc + podBasis[pRow + i] * zNext[i];
      }
      if (applyTail) {
        const sign = d < 7 ? 1.0 : -1.0;
        const tailTerm = ((sign * 0.25) * tailQ[tailOff + qRow * 16 + d]) * shockNorm;
        acc = acc + tailTerm;
      }

      if (d < 7) {
        state16[d] = normalizeZero(clamp(acc, LOG_PRICE_MIN, LOG_PRICE_MAX));
      } else if (d < 14) {
        const rawInv = acc;
        const clamped = clamp(rawInv, 0.0, 4.0);
        if (rawInv < 0.0) {
          const v = -rawInv;
          if (v > negViol) negViol = v;
        }
        state16[d] = normalizeZero(clamped);
      } else if (d === 14) {
        state16[14] = normalizeZero(clamp(acc, 0.0, 1.5));
      } else {
        state16[15] = normalizeZero(clamp(acc, 0.0, 1.0));
      }
    }

    // Inflation index (double exp sum -> fround)
    let sumPrices = 0.0;
    for (let d = 0; d < 7; d++) {
      sumPrices = sumPrices + Math.exp(state16[d]);
    }
    this.inflationIndex = normalizeZero(sumPrices / 7.0);

    // 3. Stability Cliff & Terrain-Logistics Coupling
    this.cliffSeverity = sampleCliffSeverity(this.etsc, s, shockIntensity, compoundStress);
    this.cliffBand = classifyCliffBand(this.cliffSeverity);

    if (this.etlg) {
      const mode = opts.mode !== undefined
        ? resolveIndex(opts.mode, TRANSPORT_MODES, 'mode')
        : this.defaultMode;
      const weather = opts.weather !== undefined
        ? resolveIndex(opts.weather, WEATHER_REGIMES, 'weather')
        : this.defaultWeather;
      const rawSlope = opts.slopeDeg !== undefined ? opts.slopeDeg : this.defaultSlopeDeg;
      const rawElev = opts.elevM !== undefined ? opts.elevM : this.defaultElevM;
      const cleanSlope = Number.isFinite(rawSlope) ? clamp(rawSlope, this.etlg.minSlope, this.etlg.maxSlope) : 4.0;
      const cleanElev = Number.isFinite(rawElev) ? clamp(rawElev, this.etlg.minElev, this.etlg.maxElev) : 200.0;

      const fric = sampleFriction(this.etlg, mode, weather, cleanSlope, cleanElev);
      const detour = sampleCraterDetour(this.etlg, mode, weather, u[2]);
      this.logisticsSpeedMult = normalizeZero(fric * detour.speedMult);
      this.cargoAttritionRate = detour.attrition;
      this.chokepointCollapseProb = sampleChokepointCollapse(this.etlg, cleanSlope, u[2]);
    } else {
      this.logisticsSpeedMult = 1.0;
      this.cargoAttritionRate = 0.0;
      this.chokepointCollapseProb = 0.0;
    }

    this.negInventoryViolation = normalizeZero(negViol);
    if (this.negInventoryViolation > this.conservationResidual) {
      this.conservationResidual = this.negInventoryViolation;
    }

    return this.getState();
  }

  /**
   * Returns a clean snapshot of current kernel state.
   */
  getState() {
    const prices = new Array(7);
    const inventories = new Array(7);
    for (let d = 0; d < 7; d++) {
      prices[d] = normalizeZero(Math.exp(this.state16[d]));
      inventories[d] = this.state16[7 + d];
    }

    return {
      tick: this.tick,
      archetype: this.archetype,
      archetypeName: ARCHETYPES[this.archetype],
      monetary: this.monetary,
      monetaryName: MONETARY_REGIMES[this.monetary],
      sliceIndex: this.sliceIndex,
      seed: this.seed,
      rngState: this.rngState,
      state16: Array.from(this.state16),
      latentZ: Array.from(this.latentZ),
      prices,
      inventories,
      grainPriceRatio: prices[2],
      rationsPriceRatio: prices[4],
      caloricReserve: this.state16[14],
      settlementMorale: this.state16[15],
      inflationIndex: this.inflationIndex,
      cliffSeverity: this.cliffSeverity,
      cliffBand: this.cliffBand,
      cliffBandName: CLIFF_BANDS[this.cliffBand],
      logisticsSpeedMult: this.logisticsSpeedMult,
      cargoAttritionRate: this.cargoAttritionRate,
      chokepointCollapseProb: this.chokepointCollapseProb,
      conservationResidual: this.conservationResidual,
      negInventoryViolation: this.negInventoryViolation,
      maxNegInventoryViolation: this.conservationResidual,
      outlierTriggered: this.outlierTriggered,
      outlierQuantileRow: this.outlierQuantileRow,
      lastShock8: Array.from(this.lastShock8),
    };
  }

  /**
   * Computes canonical 120-byte ETW2 digest for the current kernel state.
   */
  computeEtw2Digest() {
    return computeEtw2Digest(this);
  }

  /**
   * Runs a full Pillar 5 historical crisis rollout using the exact pulse envelope
   * protocol from shock-cascade-surrogate.v1.json, returning 30-step trajectories
   * and empirical fit metrics (Pearson r & NRMSE).
   */
  runCrisisEpisode(crisisObj, opts = {}) {
    if (!crisisObj || typeof crisisObj !== 'object') {
      throw new TypeError('runCrisisEpisode: crisisObj must be a historical crisis episode object');
    }

    const mapped = crisisObj.id && CRISIS_SLICE_MAP[crisisObj.id]
      ? CRISIS_SLICE_MAP[crisisObj.id]
      : null;

    const archetype = opts.archetype !== undefined
      ? resolveIndex(opts.archetype, ARCHETYPES, 'archetype')
      : (crisisObj.archetypeIndex !== undefined
        ? resolveIndex(crisisObj.archetypeIndex, ARCHETYPES, 'archetype')
        : (mapped ? mapped[0] : this.archetype));

    const monetary = opts.monetary !== undefined
      ? resolveIndex(opts.monetary, MONETARY_REGIMES, 'monetary')
      : (crisisObj.monetaryIndex !== undefined
        ? resolveIndex(crisisObj.monetaryIndex, MONETARY_REGIMES, 'monetary')
        : (mapped ? mapped[1] : this.monetary));

    const seed = opts.seed !== undefined ? opts.seed : 42;
    const horizon = opts.horizon !== undefined ? Math.max(1, Math.trunc(opts.horizon)) : 30;
    const schedule = buildCrisisShockSchedule(crisisObj, horizon, opts);

    this.reset(archetype, monetary, seed);

    const stepOpts = {
      enableOutlierTail: opts.enableOutlierTail !== undefined ? Boolean(opts.enableOutlierTail) : false,
      mode: opts.mode,
      weather: opts.weather,
      slopeDeg: opts.slopeDeg,
      elevM: opts.elevM,
    };

    const steps = new Array(horizon);
    const grainPrice30 = new Array(horizon);
    const timberPrice30 = new Array(horizon);
    const ironPrice30 = new Array(horizon);
    const rationsPrice30 = new Array(horizon);
    const inflation30 = new Array(horizon);
    const caloricReserve30 = new Array(horizon);
    const morale30 = new Array(horizon);
    const cliffSeverity30 = new Array(horizon);
    const logisticsSpeed30 = new Array(horizon);

    let surrogatePeakGrain = 0.0;
    let surrogateMinMorale = 1.0;

    for (let t = 0; t < horizon; t++) {
      const st = this.step(schedule[t], stepOpts);
      steps[t] = st;
      const g = Math.exp(clamp(st.state16[2], LOG_PRICE_MIN, LOG_PRICE_MAX));
      const m = clamp(st.state16[15], 0.02, 0.99);
      grainPrice30[t] = g;
      timberPrice30[t] = st.prices[0];
      ironPrice30[t] = st.prices[5];
      rationsPrice30[t] = st.prices[4];
      inflation30[t] = st.inflationIndex;
      caloricReserve30[t] = st.caloricReserve;
      morale30[t] = m;
      cliffSeverity30[t] = st.cliffSeverity;
      logisticsSpeed30[t] = st.logisticsSpeedMult;
      if (g > surrogatePeakGrain) surrogatePeakGrain = g;
      if (m < surrogateMinMorale) surrogateMinMorale = m;
    }

    let fit = null;
    const empGrain = crisisObj?.canonical30Step?.grainPriceRatio;
    const empMorale = crisisObj?.canonical30Step?.moraleProxy;
    if (Array.isArray(empGrain) && Array.isArray(empMorale) && empGrain.length >= horizon && empMorale.length >= horizon) {
      const eg = empGrain.slice(0, horizon);
      const em = empMorale.slice(0, horizon);
      const { r: grainPearsonR, nrmse: grainNrmse } = pearsonAndNrmse(eg, grainPrice30);
      const { r: moralePearsonR, nrmse: moraleNrmse } = pearsonAndNrmse(em, morale30);

      let empPeakG = eg[0];
      let empMinM = em[0];
      for (let i = 1; i < horizon; i++) {
        if (eg[i] > empPeakG) empPeakG = eg[i];
        if (em[i] < empMinM) empMinM = em[i];
      }
      const gs = Math.max(empPeakG - 1.0, 0.25);
      const ms = Math.max(1.0 - empMinM, 0.15);
      const jointEmp = new Array(horizon * 2);
      const jointPred = new Array(horizon * 2);
      for (let i = 0; i < horizon; i++) {
        jointEmp[i] = (eg[i] - 1.0) / gs;
        jointPred[i] = (grainPrice30[i] - 1.0) / gs;
        jointEmp[horizon + i] = (1.0 - em[i]) / ms;
        jointPred[horizon + i] = (1.0 - morale30[i]) / ms;
      }
      const { r: jointPearsonR, nrmse: jointNrmse } = pearsonAndNrmse(jointEmp, jointPred);

      fit = {
        pearsonR: 0.5 * (grainPearsonR + moralePearsonR),
        nrmse: 0.5 * (grainNrmse + moraleNrmse),
        jointPearsonR,
        jointNrmse,
        grainPearsonR,
        grainNrmse,
        moralePearsonR,
        moraleNrmse,
        empiricalPeakGrain: empPeakG,
        surrogatePeakGrain,
        empiricalMinMorale: empMinM,
        surrogateMinMorale,
      };
    }

    return {
      id: crisisObj.id ?? 'custom_crisis',
      title: crisisObj.title ?? 'Crisis Episode',
      archetype,
      archetypeName: ARCHETYPES[archetype],
      monetary,
      monetaryName: MONETARY_REGIMES[monetary],
      sliceIndex: this.sliceIndex,
      horizon,
      shockSchedule: schedule.map((r) => Array.from(r)),
      steps,
      grainPrice30,
      timberPrice30,
      ironPrice30,
      rationsPrice30,
      inflation30,
      caloricReserve30,
      morale30,
      cliffSeverity30,
      logisticsSpeed30,
      fit,
      finalState: steps[horizon - 1],
      finalDigest: this.computeEtw2Digest(),
    };
  }
}

// ---------------------------------------------------------------------------
// Async Static Browser/HTTP Asset Loader (Charter Section 2.5)
// ---------------------------------------------------------------------------

/**
 * Fetches and decodes all 4 Phase 4 harvest assets from a static base URL.
 * Works with zero backend (GitHub Pages / local static HTTP server).
 */
export async function loadHarvestAssets(basePath = './assets/harvest') {
  const base = String(basePath).replace(/\/+$/, '');
  const urls = {
    etlg: `${base}/terrain-logistics-gravity.v1.etbuf`,
    etsc: `${base}/shock-cascade-surrogate.v1.etbuf`,
    archetypes: `${base}/economic-archetypes.v1.json`,
    crises: `${base}/historical-crisis-benchmarks.v1.json`,
  };

  async function fetchChecked(url, asBinary) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`loadHarvestAssets: HTTP ${resp.status} fetching ${url}`);
    }
    return asBinary ? resp.arrayBuffer() : resp.json();
  }

  const [etlgBuf, etscBuf, archetypes, crises] = await Promise.all([
    fetchChecked(urls.etlg, true),
    fetchChecked(urls.etsc, true),
    fetchChecked(urls.archetypes, false),
    fetchChecked(urls.crises, false),
  ]);

  const etlg = decodeEtlg0001(etlgBuf);
  const etsc = decodeEtsc0001(etscBuf);

  return { etlg, etsc, archetypes, crises };
}
