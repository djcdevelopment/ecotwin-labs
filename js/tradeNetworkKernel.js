/**
 * EcoTwin — Phase 5b Trade-Network Silicon Kernel & Bit-Exact ETW3 Hasher (ESM).
 *
 * Zero external dependencies, zero DOM dependencies, zero Node-only imports.
 * Runs identically in Chromium / WebGL2 browsers and Node 24 with bit-exact
 * .NET 10 EcoTwin.Core.Harvest parity and 128-byte canonical ETW3 digests.
 *
 * Canonical contract: docs/PHASE-5B-SILICON-CHARTER.md (Section 2).
 */

// ---------------------------------------------------------------------------
// Domain Constants & Ordinals (Charter Section 2.1 & 2.6)
// ---------------------------------------------------------------------------

export const TRANSPORT_MODES_10 = Object.freeze([
  'FootPorter',
  'CanoePortage',
  'PackCaravan',
  'WagonRoad',
  'RiverBarge',
  'CoastalShip',
  'RailSpur',
  'RailTrunk',
  'MotorHighway',
  'BulkOceanicAir',
]);

export const TRANSPORT_MODES_10_SHORT = Object.freeze([
  'Foot',
  'Canoe',
  'Pack',
  'Wagon',
  'Barge',
  'Ship',
  'RSpur',
  'RTrunk',
  'Hwy',
  'Air',
]);

export const TRADE_ERAS = Object.freeze([
  'FrontierPreIndustrial',
  'RoadCanalSail',
  'EarlyRailSteam',
  'ModernIntermodal',
]);

export const NETWORK_SCALES = Object.freeze([
  'Regional12',
  'Provincial32',
  'Continental64',
]);

export const NETWORK_SCALE_COUNTS = Object.freeze([12, 32, 64]);

export const TRADE_TOPOLOGIES = Object.freeze([
  'FjordChain',
  'RiverBasinTree',
  'HighlandHubSpoke',
  'CrossroadsMesh',
]);

export const TRADE_STATE_NAMES = Object.freeze([
  'logP_Timber',
  'logP_Stone',
  'logP_Grain',
  'logP_Flour',
  'logP_Rations',
  'logP_Iron',
  'logP_Ammo',
  'meanTrust',
  'creditLineMult',
  'activeTradeVol',
  'smugglingBypass',
  'intermodalCongestion',
  'switchingCostPrem',
  'settlementStability',
]);

export const TRADE_SHOCK_NAMES = Object.freeze([
  'embargoSev',
  'tariffShock',
  'trustBetrayal',
  'railBridgeCut',
  'riverDroughtIce',
  'portBlockade',
  'partnerFamine',
  'currencyContagion',
]);

export const TRADE_CLIFF_BANDS = Object.freeze([
  'Resilient',
  'Stress',
  'ContagionSpiral',
  'NetworkCollapse',
]);

export const MONETARY_REGIMES = Object.freeze([
  'Barter',
  'SilverCoinage',
  'CreditDebasement',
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

export const ETMC_BYTE_LENGTH = 45552;
export const ETTN_BYTE_LENGTH = 35808;
export const ETW3_BYTE_LENGTH = 128;

export const LOG_PRICE_MIN = -1.0498221244986778; // exact ln(0.35)
export const LOG_PRICE_MAX = 1.791759469228055;   // exact ln(6.0)
export const SMUGGLING_SPREAD_THRESHOLD = Math.fround(1.85);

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

function sanitizeUnitNorm(value, fallbackWhenUndefined) {
  if (value === undefined) {
    return fallbackWhenUndefined;
  }
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, 0.0, 1.0) : 0.0;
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

function resolveScaleIndex(scaleIndex) {
  if (typeof scaleIndex === 'string') {
    const idx = NETWORK_SCALES.indexOf(scaleIndex);
    if (idx !== -1) return idx;
    throw new RangeError(`Invalid scaleIndex: '${scaleIndex}'`);
  }
  if (typeof scaleIndex === 'number' && Number.isInteger(scaleIndex)) {
    if (scaleIndex >= 0 && scaleIndex < NETWORK_SCALES.length) {
      return scaleIndex;
    }
    const byCount = NETWORK_SCALE_COUNTS.indexOf(scaleIndex);
    if (byCount !== -1) {
      return byCount;
    }
  }
  throw new RangeError(`Invalid scaleIndex: ${String(scaleIndex)} (expected 0..2, 12|32|64, or scale name)`);
}

function sanitizeTradeShock8(rawShock8) {
  const out = new Float64Array(8);
  if (!rawShock8) return out;
  const isSeq = Array.isArray(rawShock8) || ArrayBuffer.isView(rawShock8);
  for (let k = 0; k < 8; k++) {
    const raw = isSeq ? rawShock8[k] : rawShock8[TRADE_SHOCK_NAMES[k]];
    const clean = typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 0.0, 1.0) : 0.0;
    out[k] = clean === 0.0 ? 0.0 : clean;
  }
  return out;
}

/**
 * Canonical 2D bilinear grid sampler (Charter Section 2.3).
 * Strict ordered IEEE-754 double arithmetic (no FMA), Math.fround() at exit only.
 */
function bilinearGrid(arr, baseOffset, strideRow, strideCol, rows, cols, yNorm, xNorm) {
  const yn = typeof yNorm === 'number' && Number.isFinite(yNorm) ? clamp(yNorm, 0.0, 1.0) : 0.0;
  const xn = typeof xNorm === 'number' && Number.isFinite(xNorm) ? clamp(xNorm, 0.0, 1.0) : 0.0;

  const fy = yn * (rows - 1);
  const fx = xn * (cols - 1);
  const y0 = Math.max(0, Math.min(Math.floor(fy), rows - 2));
  const x0 = Math.max(0, Math.min(Math.floor(fx), cols - 2));
  const ty = fy - y0;
  const tx = fx - x0;

  const r0 = baseOffset + y0 * strideRow;
  const r1 = baseOffset + (y0 + 1) * strideRow;
  const c0 = x0 * strideCol;
  const c1 = (x0 + 1) * strideCol;

  const v00 = arr[r0 + c0];
  const v01 = arr[r0 + c1];
  const v10 = arr[r1 + c0];
  const v11 = arr[r1 + c1];

  const v0 = v00 + (v01 - v00) * tx;
  const v1 = v10 + (v11 - v10) * tx;
  return normalizeZero(v0 + (v1 - v0) * ty);
}

// ---------------------------------------------------------------------------
// Binary Decoders: ETMC0001 (45,552 B) & ETTN0001 (35,808 B)
// ---------------------------------------------------------------------------

/**
 * Decodes an ETMC0001 10-Mode Intermodal Corridors & Break-of-Bulk .etbuf binary (45,552 bytes).
 * Validates exact length, 8-byte ASCII magic, version == 1, header dimensions, and finiteness.
 */
export function decodeEtmc0001(arrayBuffer) {
  const { view, bytes } = toDataViewAndBytes(arrayBuffer, 'decodeEtmc0001');
  if (bytes.byteLength !== ETMC_BYTE_LENGTH) {
    throw new RangeError(
      `ETMC0001: invalid byteLength ${bytes.byteLength} (expected ${ETMC_BYTE_LENGTH})`
    );
  }

  const magic = readAscii(bytes, 0, 8);
  if (magic !== 'ETMC0001') {
    throw new RangeError(`ETMC0001: invalid magic '${magic}'`);
  }

  const version = view.getUint32(8, true);
  const modes = view.getUint32(12, true);
  const weathers = view.getUint32(16, true);
  const distBins = view.getUint32(20, true);
  const slopeBins = view.getUint32(24, true);
  const eras = view.getUint32(28, true);
  const commodities = view.getUint32(32, true);
  const corridorCount = view.getUint32(36, true);
  const res0 = view.getUint32(40, true);
  const res1 = view.getUint32(44, true);

  const minDistKm = view.getFloat32(48, true);
  const maxDistKm = view.getFloat32(52, true);
  const minSlopeDeg = view.getFloat32(56, true);
  const maxSlopeDeg = view.getFloat32(60, true);

  if (version !== 1) {
    throw new RangeError(`ETMC0001: unsupported version ${version} (expected 1)`);
  }
  if (
    modes !== 10 ||
    weathers !== 4 ||
    distBins !== 16 ||
    slopeBins !== 8 ||
    eras !== 4 ||
    commodities !== 7 ||
    corridorCount === 0 ||
    res0 !== 0 ||
    res1 !== 0
  ) {
    throw new RangeError(
      `ETMC0001: unexpected header dims (modes=${modes}, weathers=${weathers}, distBins=${distBins}, slopeBins=${slopeBins}, eras=${eras}, commodities=${commodities}, corridorCount=${corridorCount}, res0=${res0}, res1=${res1})`
    );
  }
  if (
    !Number.isFinite(minDistKm) ||
    !Number.isFinite(maxDistKm) ||
    !Number.isFinite(minSlopeDeg) ||
    !Number.isFinite(maxSlopeDeg) ||
    minDistKm <= 0.0 ||
    maxDistKm <= minDistKm ||
    maxSlopeDeg <= minSlopeDeg
  ) {
    throw new RangeError(
      `ETMC0001: invalid header ranges distKm=[${minDistKm},${maxDistKm}] slopeDeg=[${minSlopeDeg},${maxSlopeDeg}]`
    );
  }

  const modalCostSpeedTensor = readFloat32TensorAsFloat64(
    view,
    64,
    10 * 4 * 16 * 8 * 2,
    'ETMC0001.modalCostSpeedTensor'
  );
  const transshipmentMatrix = readFloat32TensorAsFloat64(
    view,
    41024,
    10 * 10 * 2,
    'ETMC0001.transshipmentMatrix'
  );
  const modalShareLogitWeights = readFloat32TensorAsFloat64(
    view,
    41824,
    7 * 10 * 6,
    'ETMC0001.modalShareLogitWeights'
  );
  const eraOptimalModeGrid = readFloat32TensorAsFloat64(
    view,
    43504,
    4 * 16 * 8,
    'ETMC0001.eraOptimalModeGrid'
  );

  return Object.freeze({
    magic,
    version,
    byteLength: ETMC_BYTE_LENGTH,
    modes,
    weathers,
    distBins,
    slopeBins,
    eras,
    commodities,
    corridorCount,
    res0,
    res1,
    minDistKm,
    maxDistKm,
    minSlopeDeg,
    maxSlopeDeg,
    modalCostSpeedTensor,
    transshipmentMatrix,
    modalShareLogitWeights,
    eraOptimalModeGrid,
  });
}

/**
 * Decodes an ETTN0001 Multi-Scale Bilateral Trade-Network Surrogate .etbuf binary (35,808 bytes).
 * Validates exact length, 8-byte ASCII magic, version == 1, header dimensions, and finiteness.
 */
export function decodeEttn0001(arrayBuffer) {
  const { view, bytes } = toDataViewAndBytes(arrayBuffer, 'decodeEttn0001');
  if (bytes.byteLength !== ETTN_BYTE_LENGTH) {
    throw new RangeError(
      `ETTN0001: invalid byteLength ${bytes.byteLength} (expected ${ETTN_BYTE_LENGTH})`
    );
  }

  const magic = readAscii(bytes, 0, 8);
  if (magic !== 'ETTN0001') {
    throw new RangeError(`ETTN0001: invalid magic '${magic}'`);
  }

  const version = view.getUint32(8, true);
  const eras = view.getUint32(12, true);
  const monetaries = view.getUint32(16, true);
  const scales = view.getUint32(20, true);
  const stateDim = view.getUint32(24, true);
  const shockDim = view.getUint32(28, true);
  const podRank = view.getUint32(32, true);
  const gridBins = view.getUint32(36, true);
  const cliffGrid = view.getUint32(40, true);
  const headerSlot9 = view.getUint32(44, true);

  const f0 = view.getFloat32(48, true);
  const f1 = view.getFloat32(52, true);
  const f2 = view.getFloat32(56, true);
  const f3 = view.getFloat32(60, true);

  if (version !== 1) {
    throw new RangeError(`ETTN0001: unsupported version ${version} (expected 1)`);
  }
  if (
    eras !== 4 ||
    monetaries !== 3 ||
    scales !== 3 ||
    stateDim !== 14 ||
    shockDim !== 8 ||
    podRank !== 8 ||
    gridBins !== 16 ||
    cliffGrid !== 32 ||
    headerSlot9 === 0
  ) {
    throw new RangeError(
      `ETTN0001: unexpected header dims (eras=${eras}, monetaries=${monetaries}, scales=${scales}, stateDim=${stateDim}, shockDim=${shockDim}, podRank=${podRank}, gridBins=${gridBins}, cliffGrid=${cliffGrid}, slot9=${headerSlot9})`
    );
  }
  if (
    !Number.isFinite(f0) ||
    !Number.isFinite(f1) ||
    !Number.isFinite(f2) ||
    !Number.isFinite(f3) ||
    f3 <= 0.0
  ) {
    throw new RangeError(`ETTN0001: non-finite or invalid header floats [${f0}, ${f1}, ${f2}, ${f3}]`);
  }

  // Handle baked Wave 2B header [dtScale=1.0, minSpread=1.0, maxSpread=6.0, consTol=1e-4]
  // as well as Charter synthetic header [minSpread=1.0, maxSpread=6.0, smugThresh=1.85, consTol=1e-4].
  let dtScale;
  let minSpread;
  let maxSpread;
  let smugglingSpreadThreshold;
  const conservationTol = f3;

  if (f0 > 0.0 && f1 > 0.0 && f2 > f1 && Math.abs(f1 - f0) < 1e-6) {
    dtScale = f0;
    minSpread = f1;
    maxSpread = f2;
    smugglingSpreadThreshold = SMUGGLING_SPREAD_THRESHOLD;
  } else if (f0 > 0.0 && f1 > f0 && f2 >= f0 && f2 <= f1) {
    dtScale = 1.0;
    minSpread = f0;
    maxSpread = f1;
    smugglingSpreadThreshold = f2;
  } else {
    throw new RangeError(`ETTN0001: invalid header float ranges [${f0}, ${f1}, ${f2}, ${f3}]`);
  }

  const trustHysteresisGrid = readFloat32TensorAsFloat64(
    view,
    64,
    3 * 16 * 16 * 2,
    'ETTN0001.trustHysteresisGrid'
  );
  const smugglingLeakageGrid = readFloat32TensorAsFloat64(
    view,
    6208,
    16 * 16 * 2,
    'ETTN0001.smugglingLeakageGrid'
  );
  const contagionMean = readFloat32TensorAsFloat64(
    view,
    8256,
    12 * 14,
    'ETTN0001.contagionMean'
  );
  const contagionBasisU = readFloat32TensorAsFloat64(
    view,
    8928,
    12 * 14 * 8,
    'ETTN0001.contagionBasisU'
  );
  const contagionA = readFloat32TensorAsFloat64(
    view,
    14304,
    12 * 8 * 8,
    'ETTN0001.contagionA'
  );
  const contagionB = readFloat32TensorAsFloat64(
    view,
    17376,
    12 * 8 * 8,
    'ETTN0001.contagionB'
  );
  const contagionQuadC = readFloat32TensorAsFloat64(
    view,
    20448,
    12 * 8 * 8,
    'ETTN0001.contagionQuadC'
  );
  const scaleContagionCliffMap = readFloat32TensorAsFloat64(
    view,
    23520,
    3 * 32 * 32,
    'ETTN0001.scaleContagionCliffMap'
  );

  return Object.freeze({
    magic,
    version,
    byteLength: ETTN_BYTE_LENGTH,
    eras,
    monetaries,
    sliceCount: eras * monetaries,
    scales,
    stateDim,
    shockDim,
    podRank,
    gridBins,
    cliffGrid,
    horizon: 30,
    totalRollouts: headerSlot9,
    dtScale,
    minSpread,
    maxSpread,
    smugglingSpreadThreshold,
    conservationTol,
    trustHysteresisGrid,
    smugglingLeakageGrid,
    contagionMean,
    contagionBasisU,
    contagionA,
    contagionB,
    contagionQuadC,
    scaleContagionCliffMap,
  });
}

// ---------------------------------------------------------------------------
// Deterministic Evaluators (Charter Section 2.3)
// ---------------------------------------------------------------------------

/**
 * Pure algebraic bilinear sampler for ETMC0001.modalCostSpeedTensor (ZERO Math.log).
 */
export function sampleModalCostSpeedNorm(etmc, mode, weather, distNorm, slopeNorm) {
  const m = resolveIndex(mode, TRANSPORT_MODES_10, 'mode');
  const w = resolveIndex(weather, WEATHER_REGIMES, 'weather');
  const distBins = etmc.distBins;
  const slopeBins = etmc.slopeBins;
  const strideRow = slopeBins * 2;
  const base = (m * etmc.weathers + w) * distBins * strideRow;

  const effectiveSpeedKmh = bilinearGrid(
    etmc.modalCostSpeedTensor,
    base,
    strideRow,
    2,
    distBins,
    slopeBins,
    distNorm,
    slopeNorm
  );
  const deliveredCostPerTonne = bilinearGrid(
    etmc.modalCostSpeedTensor,
    base + 1,
    strideRow,
    2,
    distBins,
    slopeBins,
    distNorm,
    slopeNorm
  );

  return { effectiveSpeedKmh, deliveredCostPerTonne };
}

/**
 * Public physical query helper mapping (distKm, slopeDeg) -> normalized grid axes
 * and delegating to sampleModalCostSpeedNorm.
 */
export function sampleModalCostSpeed(etmc, mode, weather, distKm, slopeDeg) {
  const distNorm =
    typeof distKm === 'number' && Number.isFinite(distKm)
      ? clamp(
          (Math.log(Math.max(distKm, 1e-6)) - Math.log(etmc.minDistKm)) /
            Math.log(etmc.maxDistKm / etmc.minDistKm),
          0.0,
          1.0
        )
      : 0.0;
  const slopeNorm =
    typeof slopeDeg === 'number' && Number.isFinite(slopeDeg)
      ? clamp((slopeDeg - etmc.minSlopeDeg) / (etmc.maxSlopeDeg - etmc.minSlopeDeg), 0.0, 1.0)
      : 0.0;

  return sampleModalCostSpeedNorm(etmc, mode, weather, distNorm, slopeNorm);
}

/**
 * Direct lookup of asymmetric break-of-bulk transshipment penalties from ETMC0001.
 */
export function sampleTransshipment(etmc, fromMode, toMode) {
  const i = resolveIndex(fromMode, TRANSPORT_MODES_10, 'fromMode');
  const j = resolveIndex(toMode, TRANSPORT_MODES_10, 'toMode');
  const off = (i * etmc.modes + j) * 2;

  const costPenaltyPerTonne = normalizeZero(etmc.transshipmentMatrix[off]);
  const spoilageAttritionFrac = normalizeZero(etmc.transshipmentMatrix[off + 1]);

  return { costPenaltyPerTonne, spoilageAttritionFrac };
}

/**
 * Evaluates 10-mode multinomial logit modal choice weights from ETMC0001.
 */
export function evaluateModalShareLogits(etmc, commodity, features6) {
  const c = resolveIndex(commodity, COMMODITIES, 'commodity');
  const feat = new Float64Array(6);
  for (let f = 0; f < 6; f++) {
    const raw = features6 && features6.length > f ? features6[f] : 0.0;
    feat[f] = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0.0;
  }

  const W = etmc.modalShareLogitWeights;
  const cBase = c * 10 * 6;
  const logits = new Array(10);
  let maxL = -Infinity;
  let topMode = 0;

  for (let m = 0; m < 10; m++) {
    const rowBase = cBase + m * 6;
    let acc = 0.0;
    for (let f = 0; f < 6; f++) {
      acc = acc + W[rowBase + f] * feat[f];
    }
    const l = normalizeZero(acc);
    logits[m] = l;
    if (l > maxL) {
      maxL = l;
      topMode = m;
    }
  }

  const exps = new Float64Array(10);
  let sumE = 0.0;
  for (let m = 0; m < 10; m++) {
    const e = Math.exp(logits[m] - maxL);
    exps[m] = e;
    sumE = sumE + e;
  }

  const probs = new Array(10);
  const invSum = sumE > 0.0 ? 1.0 / sumE : 0.0;
  for (let m = 0; m < 10; m++) {
    probs[m] = normalizeZero(exps[m] * invSum);
  }

  return {
    logits,
    probs,
    topMode,
    topModeName: TRANSPORT_MODES_10[topMode],
  };
}

/**
 * Looks up optimal winning transport mode ordinal (0..9) from ETMC0001.eraOptimalModeGrid.
 */
export function sampleEraOptimalMode(etmc, era, distBin, slopeBin) {
  const e = resolveIndex(era, TRADE_ERAS, 'era');
  const db =
    typeof distBin === 'number' && Number.isFinite(distBin)
      ? clamp(Math.trunc(distBin), 0, etmc.distBins - 1)
      : 0;
  const sb =
    typeof slopeBin === 'number' && Number.isFinite(slopeBin)
      ? clamp(Math.trunc(slopeBin), 0, etmc.slopeBins - 1)
      : 0;

  const raw = etmc.eraOptimalModeGrid[(e * etmc.distBins + db) * etmc.slopeBins + sb];
  return clamp(Math.round(raw), 0, etmc.modes - 1);
}

/**
 * Pure algebraic bilinear sampler for ETTN0001.trustHysteresisGrid[3, 16, 16, 2].
 */
export function sampleTrustHysteresis(ettn, monetary, shockSevNorm, elapsedPeriodNorm) {
  const m = resolveIndex(monetary, MONETARY_REGIMES, 'monetary');
  const bins = ettn.gridBins;
  const strideRow = bins * 2;
  const base = m * bins * strideRow;

  const trustLevel = bilinearGrid(
    ettn.trustHysteresisGrid,
    base,
    strideRow,
    2,
    bins,
    bins,
    shockSevNorm,
    elapsedPeriodNorm
  );
  const creditLineMult = bilinearGrid(
    ettn.trustHysteresisGrid,
    base + 1,
    strideRow,
    2,
    bins,
    bins,
    shockSevNorm,
    elapsedPeriodNorm
  );

  return { trustLevel, creditLineMult };
}

/**
 * Pure algebraic bilinear sampler for ETTN0001.smugglingLeakageGrid[16, 16, 2]
 * with hard deadzone guard guaranteeing exact 0.0 below smugglingSpreadThreshold (1.85x).
 */
export function sampleSmugglingLeakage(ettn, priceSpread, enforcementNorm) {
  if (
    typeof priceSpread !== 'number' ||
    !Number.isFinite(priceSpread) ||
    priceSpread < ettn.smugglingSpreadThreshold
  ) {
    return { bypassShare: 0.0, smugglingAttrition: 0.0 };
  }

  const spreadSpan = ettn.maxSpread - ettn.minSpread;
  const spreadNorm = clamp((priceSpread - ettn.minSpread) / spreadSpan, 0.0, 1.0);
  const enfNorm =
    typeof enforcementNorm === 'number' && Number.isFinite(enforcementNorm)
      ? clamp(enforcementNorm, 0.0, 1.0)
      : 0.0;

  const bins = ettn.gridBins;
  const strideRow = bins * 2;

  const bypassShare = bilinearGrid(
    ettn.smugglingLeakageGrid,
    0,
    strideRow,
    2,
    bins,
    bins,
    spreadNorm,
    enfNorm
  );
  const smugglingAttrition = bilinearGrid(
    ettn.smugglingLeakageGrid,
    1,
    strideRow,
    2,
    bins,
    bins,
    spreadNorm,
    enfNorm
  );

  return { bypassShare, smugglingAttrition };
}

/**
 * Pure algebraic bilinear sampler for ETTN0001.scaleContagionCliffMap[3, 32, 32].
 * yNorm = corridorCutNorm, xNorm = partnerShockNorm.
 */
export function sampleScaleCliffSeverity(ettn, scaleIndex, corridorCutNorm, partnerShockNorm) {
  const sc = resolveScaleIndex(scaleIndex);
  const g = ettn.cliffGrid;
  const base = sc * g * g;

  return bilinearGrid(
    ettn.scaleContagionCliffMap,
    base,
    g,
    1,
    g,
    g,
    corridorCutNorm,
    partnerShockNorm
  );
}

/**
 * Classifies continuous trade-network cliff severity into band ordinal 0..3:
 * 0 = Resilient (<0.75), 1 = Stress (<1.50), 2 = ContagionSpiral (<2.25), 3 = NetworkCollapse (>=2.25).
 */
export function classifyTradeCliffBand(severity) {
  const s = typeof severity === 'number' && Number.isFinite(severity) ? severity : 0.0;
  if (s < 0.75) return 0;
  if (s < 1.50) return 1;
  if (s < 2.25) return 2;
  return 3;
}

// ---------------------------------------------------------------------------
// Pure-JS Synchronous IEEE 802.3 CRC32, FIPS 180-4 SHA-256 & Canonical ETW3
// ---------------------------------------------------------------------------

/**
 * Quantizes a double to signed fixed-point 1e-4 units (x10000) for ETW3 hashing.
 * Normalizes -0.0 -> 0.0 and maps non-finite values to 0.
 */
export function quantize10000(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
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
 * Encodes canonical 128-byte little-endian ETW3 binary payload (Charter Section 2.5).
 * ZERO Math.exp / Math.log.
 */
export function encodeEtw3Payload(stateObj) {
  const buffer = new ArrayBuffer(ETW3_BYTE_LENGTH);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // [0..4): ASCII "ETW3"
  bytes[0] = 0x45; // 'E'
  bytes[1] = 0x54; // 'T'
  bytes[2] = 0x57; // 'W'
  bytes[3] = 0x33; // '3'

  // [4..8): int32 tick
  view.setInt32(4, (stateObj.tick ?? 0) | 0, true);
  // [8..12): int32 sliceIndex (0..11)
  view.setInt32(8, (stateObj.sliceIndex ?? 0) | 0, true);
  // [12..16): int32 scaleIndex (0..2)
  view.setInt32(12, (stateObj.scaleIndex ?? 0) | 0, true);

  // [16..72): 14 x int32 Quantize10000(state14[0..13])
  const state14 = stateObj.state14;
  for (let d = 0; d < 14; d++) {
    view.setInt32(16 + d * 4, quantize10000(state14 ? state14[d] : 0.0), true);
  }

  // [72..104): 8 x int32 Quantize10000(latentZ[0..7])
  const latentZ = stateObj.latentZ;
  for (let i = 0; i < 8; i++) {
    view.setInt32(72 + i * 4, quantize10000(latentZ ? latentZ[i] : 0.0), true);
  }

  // [104..108): int32 Quantize10000(cliffSeverity)
  view.setInt32(104, quantize10000(stateObj.cliffSeverity ?? 0.0), true);
  // [108..112): int32 Quantize10000(trustLevel)
  view.setInt32(108, quantize10000(stateObj.trustLevel ?? 0.0), true);
  // [112..116): int32 Quantize10000(smugglingBypass)
  view.setInt32(112, quantize10000(stateObj.smugglingBypass ?? 0.0), true);
  // [116..120): int32 Quantize10000(creditLineMult)
  view.setInt32(116, quantize10000(stateObj.creditLineMult ?? 0.0), true);
  // [120..124): int32 Quantize10000(corridorSpeedKmh)
  view.setInt32(120, quantize10000(stateObj.corridorSpeedKmh ?? 0.0), true);
  // [124..128): int32 Quantize10000(corridorCostPerTonne)
  view.setInt32(124, quantize10000(stateObj.corridorCostPerTonne ?? 0.0), true);

  return bytes;
}

/**
 * Computes canonical 128-byte ETW3 digest (IEEE 802.3 CRC32 + lowercase SHA-256 hex)
 * synchronously in both browser and Node 24. ZERO Math.exp / Math.log.
 */
export function computeEtw3Digest(stateObj) {
  const bytes = encodeEtw3Payload(stateObj);
  const crc32 = computeIeeeCrc32(bytes);
  const crc32Hex = crc32.toString(16).padStart(8, '0');
  const sha256Hex = computeSha256Hex(bytes);
  return {
    crc32,
    crc32Hex,
    sha256Hex,
    byteLength: ETW3_BYTE_LENGTH,
    magic: 'ETW3',
  };
}

// ---------------------------------------------------------------------------
// Stateful TradeNetworkKernel Class (Charter Section 2.4 & 2.6)
// ---------------------------------------------------------------------------

export class TradeNetworkKernel {
  /**
   * @param {ReturnType<typeof decodeEttn0001>} ettn Decoded ETTN0001 trade-network surrogate.
   * @param {ReturnType<typeof decodeEtmc0001> | null} [etmc] Decoded ETMC0001 10-mode corridors.
   * @param {object} [options] Optional default step parameters.
   */
  constructor(ettn, etmc = null, options = {}) {
    if (!ettn || ettn.magic !== 'ETTN0001') {
      throw new TypeError('TradeNetworkKernel: valid decoded ETTN0001 required');
    }
    if (etmc !== null && etmc !== undefined && etmc.magic !== 'ETMC0001') {
      throw new TypeError('TradeNetworkKernel: etmc must be a valid decoded ETMC0001 or null');
    }

    this.ettn = ettn;
    this.etmc = etmc ?? null;
    this.defaultMode = resolveIndex(options.mode ?? 3, TRANSPORT_MODES_10, 'mode');
    this.defaultWeather = resolveIndex(options.weather ?? 0, WEATHER_REGIMES, 'weather');
    this.defaultDistNorm = sanitizeUnitNorm(options.distNorm, 0.5);
    this.defaultSlopeNorm = sanitizeUnitNorm(options.slopeNorm, 0.0);
    this.defaultEnforcementNorm = sanitizeUnitNorm(options.enforcementNorm, 0.5);

    this.era = 0;
    this.monetary = 0;
    this.scaleIndex = 0;
    this.sliceIndex = 0;
    this.tick = 0;
    this.latentZ = new Float64Array(8);
    this.state14 = new Float64Array(14);
    this.lastShock8 = new Float64Array(8);

    this.meanLogP = 0.0;
    this.approxPriceSpread = 1.0;
    this.cliffSeverity = 0.0;
    this.cliffBand = 0;
    this.trustLevel = 0.0;
    this.creditLineMult = 0.0;
    this.smugglingBypass = 0.0;
    this.smugglingAttrition = 0.0;
    this.corridorSpeedKmh = 0.0;
    this.corridorCostPerTonne = 0.0;
    this.negViolation = 0.0;
    this.maxNegViolation = 0.0;

    this.reset(options.era ?? 0, options.monetary ?? 0, options.scaleIndex ?? 0);
  }

  /**
   * Resets the kernel to equilibrium mean state for (era, monetary, scaleIndex).
   * ZERO Math.exp / Math.log.
   */
  reset(era = 0, monetary = 0, scaleIndex = 0) {
    const e = resolveIndex(era, TRADE_ERAS, 'era');
    const m = resolveIndex(monetary, MONETARY_REGIMES, 'monetary');
    const sc = resolveScaleIndex(scaleIndex);

    this.era = e;
    this.monetary = m;
    this.scaleIndex = sc;
    this.sliceIndex = e * 3 + m;
    this.tick = 0;

    this.latentZ = new Float64Array(8);
    this.state14 = new Float64Array(14);
    this.lastShock8 = new Float64Array(8);

    const meanOff = this.sliceIndex * 14;
    const mean = this.ettn.contagionMean;
    for (let d = 0; d < 7; d++) {
      this.state14[d] = normalizeZero(clamp(mean[meanOff + d], LOG_PRICE_MIN, LOG_PRICE_MAX));
    }
    this.state14[7] = normalizeZero(clamp(mean[meanOff + 7], 0.0, 1.0));
    this.state14[8] = normalizeZero(clamp(mean[meanOff + 8], 0.0, 2.5));
    this.state14[9] = normalizeZero(clamp(mean[meanOff + 9], 0.0, 2.5));
    this.state14[10] = normalizeZero(clamp(mean[meanOff + 10], 0.0, 1.0));
    this.state14[11] = normalizeZero(clamp(mean[meanOff + 11], 0.0, 1.0));
    this.state14[12] = normalizeZero(clamp(mean[meanOff + 12], 0.0, 4.0));
    this.state14[13] = normalizeZero(clamp(mean[meanOff + 13], 0.0, 1.0));

    let sumLogP = 0.0;
    for (let d = 0; d < 7; d++) {
      sumLogP = sumLogP + this.state14[d];
    }
    const meanLogP = sumLogP / 7.0;
    this.meanLogP = meanLogP;
    const approxSpread = clamp(
      1.0 +
        meanLogP +
        0.5 * meanLogP * meanLogP +
        (1.0 / 6.0) * meanLogP * meanLogP * meanLogP,
      0.5,
      6.0
    );
    this.approxPriceSpread = normalizeZero(approxSpread);

    this.cliffSeverity = 0.0;
    this.cliffBand = 0;
    this.trustLevel = this.state14[7];
    this.creditLineMult = this.state14[8];
    this.smugglingBypass = 0.0;
    this.smugglingAttrition = 0.0;
    this.corridorSpeedKmh = 0.0;
    this.corridorCostPerTonne = 0.0;
    this.negViolation = 0.0;
    this.maxNegViolation = 0.0;

    return this.getState();
  }

  /**
   * Executes one deterministic trade-network step matching Charter Section 2.4 bit-for-bit.
   * ZERO Math.exp / Math.log in the hot path!
   *
   * Supports both object options:
   *   step(shock8, { mode = 3, weather = 0, distNorm = 0.5, slopeNorm = 0.0, enforcementNorm = 0.5 })
   * and positional fallbacks:
   *   step(shock8, mode, weather, distNorm, slopeNorm, enforcementNorm)
   */
  step(shock8, optsOrMode, weatherArg, distNormArg, slopeNormArg, enforcementNormArg) {
    this.tick += 1;

    const u = sanitizeTradeShock8(shock8);
    this.lastShock8 = u;

    let rawMode;
    let rawWeather;
    let rawDistNorm;
    let rawSlopeNorm;
    let rawEnforcementNorm;

    if (optsOrMode !== null && typeof optsOrMode === 'object') {
      rawMode =
        optsOrMode.mode !== undefined
          ? optsOrMode.mode
          : optsOrMode.transportMode !== undefined
            ? optsOrMode.transportMode
            : this.defaultMode;
      rawWeather =
        optsOrMode.weather !== undefined
          ? optsOrMode.weather
          : optsOrMode.weatherRegime !== undefined
            ? optsOrMode.weatherRegime
            : this.defaultWeather;
      rawDistNorm =
        optsOrMode.distNorm !== undefined
          ? optsOrMode.distNorm
          : optsOrMode.dist_norm;
      rawSlopeNorm =
        optsOrMode.slopeNorm !== undefined
          ? optsOrMode.slopeNorm
          : optsOrMode.slope_norm;
      rawEnforcementNorm =
        optsOrMode.enforcementNorm !== undefined
          ? optsOrMode.enforcementNorm
          : optsOrMode.enforcement_norm;
    } else {
      rawMode = optsOrMode !== undefined ? optsOrMode : this.defaultMode;
      rawWeather = weatherArg !== undefined ? weatherArg : this.defaultWeather;
      rawDistNorm = distNormArg;
      rawSlopeNorm = slopeNormArg;
      rawEnforcementNorm = enforcementNormArg;
    }

    const cleanMode = resolveIndex(rawMode, TRANSPORT_MODES_10, 'mode');
    const cleanWeather = resolveIndex(rawWeather, WEATHER_REGIMES, 'weather');
    const cleanDistNorm = sanitizeUnitNorm(rawDistNorm, this.defaultDistNorm);
    const cleanSlopeNorm = sanitizeUnitNorm(rawSlopeNorm, this.defaultSlopeNorm);
    const cleanEnforcementNorm = sanitizeUnitNorm(rawEnforcementNorm, this.defaultEnforcementNorm);

    // 1. Latent matmul Update (i = 0..7), strict ordered IEEE-754 double accumulation (NO FMA)
    const s = this.sliceIndex;
    const matBase = s * 64;
    const A = this.ettn.contagionA;
    const B = this.ettn.contagionB;
    const C = this.ettn.contagionQuadC;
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

    // 2. State14 Reconstruction (d = 0..13)
    const meanOff = s * 14;
    const basisOff = s * 112;
    const mean = this.ettn.contagionMean;
    const basisU = this.ettn.contagionBasisU;
    const state14 = this.state14;

    let negViol = 0.0;
    for (let d = 0; d < 14; d++) {
      let acc = mean[meanOff + d];
      const uRow = basisOff + d * 8;
      for (let i = 0; i < 8; i++) {
        acc = acc + basisU[uRow + i] * zNext[i];
      }

      if (d < 7) {
        state14[d] = normalizeZero(clamp(acc, LOG_PRICE_MIN, LOG_PRICE_MAX));
      } else if (d === 7) {
        if (acc < 0.0 && -acc > negViol) negViol = -acc;
        state14[7] = normalizeZero(clamp(acc, 0.0, 1.0));
      } else if (d === 8) {
        if (acc < 0.0 && -acc > negViol) negViol = -acc;
        state14[8] = normalizeZero(clamp(acc, 0.0, 2.5));
      } else if (d === 9) {
        if (acc < 0.0 && -acc > negViol) negViol = -acc;
        state14[9] = normalizeZero(clamp(acc, 0.0, 2.5));
      } else if (d === 10) {
        state14[10] = normalizeZero(clamp(acc, 0.0, 1.0));
      } else if (d === 11) {
        state14[11] = normalizeZero(clamp(acc, 0.0, 1.0));
      } else if (d === 12) {
        state14[12] = normalizeZero(clamp(acc, 0.0, 4.0));
      } else {
        if (acc < 0.0 && -acc > negViol) negViol = -acc;
        state14[13] = normalizeZero(clamp(acc, 0.0, 1.0));
      }
    }

    this.negViolation = normalizeZero(negViol);
    if (this.negViolation > this.maxNegViolation) {
      this.maxNegViolation = this.negViolation;
    }

    // Algebraic 3rd-order Taylor proxy price spread (pure arithmetic, zero transcendentals)
    let sumLogP = 0.0;
    for (let d = 0; d < 7; d++) {
      sumLogP = sumLogP + state14[d];
    }
    const meanLogP = sumLogP / 7.0;
    this.meanLogP = meanLogP;
    const approxPriceSpread = clamp(
      1.0 +
        meanLogP +
        0.5 * meanLogP * meanLogP +
        (1.0 / 6.0) * meanLogP * meanLogP * meanLogP,
      0.5,
      6.0
    );
    this.approxPriceSpread = normalizeZero(approxPriceSpread);

    // 3. Coupled Grid Samples (All Pure Algebraic Bilinear)
    const corridorCutNorm = clamp((u[3] + u[4] + u[5]) / 3.0, 0.0, 1.0);
    const partnerShockNorm = clamp((u[0] + u[1] + u[2] + u[6] + u[7]) / 5.0, 0.0, 1.0);
    this.cliffSeverity = sampleScaleCliffSeverity(
      this.ettn,
      this.scaleIndex,
      corridorCutNorm,
      partnerShockNorm
    );
    this.cliffBand = classifyTradeCliffBand(this.cliffSeverity);

    const trustShockNorm = clamp((u[0] + u[2] + u[7]) / 3.0, 0.0, 1.0);
    const elapsedNorm = clamp(this.tick / 30.0, 0.0, 1.0);
    const trustRes = sampleTrustHysteresis(
      this.ettn,
      this.monetary,
      trustShockNorm,
      elapsedNorm
    );
    this.trustLevel = trustRes.trustLevel;
    this.creditLineMult = trustRes.creditLineMult;

    const smugRes = sampleSmugglingLeakage(
      this.ettn,
      approxPriceSpread,
      cleanEnforcementNorm
    );
    this.smugglingBypass = smugRes.bypassShare;
    this.smugglingAttrition = smugRes.smugglingAttrition;

    if (this.etmc) {
      const modalRes = sampleModalCostSpeedNorm(
        this.etmc,
        cleanMode,
        cleanWeather,
        cleanDistNorm,
        cleanSlopeNorm
      );
      this.corridorSpeedKmh = modalRes.effectiveSpeedKmh;
      this.corridorCostPerTonne = modalRes.deliveredCostPerTonne;
    } else {
      this.corridorSpeedKmh = 0.0;
      this.corridorCostPerTonne = 0.0;
    }

    return this.getState();
  }

  /**
   * Returns a clean snapshot of current kernel state.
   * Display-only meanPriceSpreadExp is exposed lazily as an enumerable getter
   * so step() never executes Math.exp.
   */
  getState() {
    const meanLogP = this.meanLogP;
    const state14 = Array.from(this.state14);
    const latentZ = Array.from(this.latentZ);
    const lastShock8 = Array.from(this.lastShock8);

    return {
      tick: this.tick,
      era: this.era,
      eraName: TRADE_ERAS[this.era],
      monetary: this.monetary,
      monetaryName: MONETARY_REGIMES[this.monetary],
      scaleIndex: this.scaleIndex,
      scaleName: NETWORK_SCALES[this.scaleIndex],
      scaleNodeCount: NETWORK_SCALE_COUNTS[this.scaleIndex],
      sliceIndex: this.sliceIndex,
      state14,
      latentZ,
      meanTrust: state14[7],
      surrogateCreditLineMult: state14[8],
      activeTradeVol: state14[9],
      surrogateSmugglingBypass: state14[10],
      intermodalCongestion: state14[11],
      switchingCostPrem: state14[12],
      settlementStability: state14[13],
      meanLogP: normalizeZero(meanLogP),
      approxPriceSpread: this.approxPriceSpread,
      get meanPriceSpreadExp() {
        return normalizeZero(Math.exp(meanLogP));
      },
      cliffSeverity: this.cliffSeverity,
      cliffBand: this.cliffBand,
      cliffBandName: TRADE_CLIFF_BANDS[this.cliffBand],
      trustLevel: this.trustLevel,
      creditLineMult: this.creditLineMult,
      smugglingBypass: this.smugglingBypass,
      smugglingAttrition: this.smugglingAttrition,
      corridorSpeedKmh: this.corridorSpeedKmh,
      corridorCostPerTonne: this.corridorCostPerTonne,
      negViolation: this.negViolation,
      maxNegViolation: this.maxNegViolation,
      lastShock8,
    };
  }

  /**
   * Returns a deep-copied TradeNetworkKernel sharing immutable binary tables
   * (ettn, etmc) with completely isolated mutable arrays and scalar state.
   */
  clone() {
    const copy = Object.create(TradeNetworkKernel.prototype);
    copy.ettn = this.ettn;
    copy.etmc = this.etmc;
    copy.defaultMode = this.defaultMode;
    copy.defaultWeather = this.defaultWeather;
    copy.defaultDistNorm = this.defaultDistNorm;
    copy.defaultSlopeNorm = this.defaultSlopeNorm;
    copy.defaultEnforcementNorm = this.defaultEnforcementNorm;

    copy.era = this.era;
    copy.monetary = this.monetary;
    copy.scaleIndex = this.scaleIndex;
    copy.sliceIndex = this.sliceIndex;
    copy.tick = this.tick;
    copy.latentZ = new Float64Array(this.latentZ);
    copy.state14 = new Float64Array(this.state14);
    copy.lastShock8 = new Float64Array(this.lastShock8);

    copy.meanLogP = this.meanLogP;
    copy.approxPriceSpread = this.approxPriceSpread;
    copy.cliffSeverity = this.cliffSeverity;
    copy.cliffBand = this.cliffBand;
    copy.trustLevel = this.trustLevel;
    copy.creditLineMult = this.creditLineMult;
    copy.smugglingBypass = this.smugglingBypass;
    copy.smugglingAttrition = this.smugglingAttrition;
    copy.corridorSpeedKmh = this.corridorSpeedKmh;
    copy.corridorCostPerTonne = this.corridorCostPerTonne;
    copy.negViolation = this.negViolation;
    copy.maxNegViolation = this.maxNegViolation;
    return copy;
  }

  /**
   * Computes canonical 128-byte ETW3 digest for the current kernel state.
   */
  computeEtw3Digest() {
    return computeEtw3Digest(this);
  }
}

// ---------------------------------------------------------------------------
// Async Static Browser/HTTP Asset Loader (Charter Section 2.6)
// ---------------------------------------------------------------------------

/**
 * Fetches and decodes all 6 Phase 5b trade-network assets from a static base URL.
 * Works with zero backend (GitHub Pages / local static HTTP server).
 */
export async function loadTradeAssets(basePath = './assets/harvest') {
  const base = String(basePath).replace(/\/+$/, '');
  const urls = {
    etmc: `${base}/multimodal-corridors.v1.etbuf`,
    ettn: `${base}/trade-network-partners.v1.etbuf`,
    multimodalMeta: `${base}/multimodal-corridors.v1.json`,
    networkMeta: `${base}/trade-network-partners.v1.json`,
    infraRoiSweep: `${base}/infrastructure-roi-sweep.v1.json`,
    historicalCorridors: `${base}/historical-trade-corridors.v1.json`,
  };

  async function fetchChecked(url, asBinary) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`loadTradeAssets: HTTP ${resp.status} fetching ${url}`);
    }
    return asBinary ? resp.arrayBuffer() : resp.json();
  }

  const [
    etmcBuf,
    ettnBuf,
    multimodalMeta,
    networkMeta,
    infraRoiSweep,
    historicalCorridors,
  ] = await Promise.all([
    fetchChecked(urls.etmc, true),
    fetchChecked(urls.ettn, true),
    fetchChecked(urls.multimodalMeta, false),
    fetchChecked(urls.networkMeta, false),
    fetchChecked(urls.infraRoiSweep, false),
    fetchChecked(urls.historicalCorridors, false),
  ]);

  const etmc = decodeEtmc0001(etmcBuf);
  const ettn = decodeEttn0001(ettnBuf);

  return {
    etmc,
    ettn,
    multimodalMeta,
    networkMeta,
    infraRoiSweep,
    historicalCorridors,
  };
}
