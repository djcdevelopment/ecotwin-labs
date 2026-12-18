/**
 * EcoTwin — Phase 6b Strategic Trade-Network Silicon Kernel & Bit-Exact ETW4 Hasher (ESM).
 *
 * Zero external dependencies, zero DOM dependencies, zero Node-only imports.
 * Runs identically in modern Chromium / WebGL2 browsers and Node.js with bit-exact
 * .NET 10 EcoTwin.Core.Harvest parity and 128-byte canonical ETW4 digests.
 *
 * Canonical contract: docs/PHASE-6B-SILICON-CHARTER.md (Sections 2 & 3).
 */

import {
  MONETARY_REGIMES,
  NETWORK_SCALES,
  NETWORK_SCALE_COUNTS,
  TRADE_CLIFF_BANDS,
  TRADE_ERAS,
  TRANSPORT_MODES_10,
  WEATHER_REGIMES,
  TradeNetworkKernel,
  classifyTradeCliffBand,
  computeIeeeCrc32,
  computeSha256Hex,
  loadTradeAssets,
  quantize10000,
} from './tradeNetworkKernel.js';

export { computeIeeeCrc32, computeSha256Hex, quantize10000 };

// ---------------------------------------------------------------------------
// Domain Constants & Ordinals (Charter Sections 2.1 & 3)
// ---------------------------------------------------------------------------

export const CLIMATE_ZONES = Object.freeze([
  'TemperateRiver',
  'BorealIce',
  'AlpineHighland',
  'CoastalMaritime',
]);

export const MONTH_NAMES = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]);

export const ETSN_EXACT_BYTES = 28736;
export const ETW4_BYTE_LENGTH = 128;

const ETSN_MIN_ROLLOUTS = 1000000;
const RAIL_TRUNK_MODE = 7;

// ---------------------------------------------------------------------------
// Internal Math & Binary Helpers (ZERO Math.exp / Math.log / FMA)
// ---------------------------------------------------------------------------

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

function sanitizeUnit(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    return 0.0;
  }
  if (v < 0.0) return 0.0;
  if (v > 1.0) return 1.0;
  return v === 0.0 ? 0.0 : v;
}

function sanitizeUnitOrDefault(v, defaultVal) {
  if (v === undefined || v === null) {
    return defaultVal;
  }
  return sanitizeUnit(v);
}

function froundZero(v) {
  const f = Math.fround(v);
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
      throw new RangeError(
        `${label}: non-finite float32 element at index ${i} (offset ${byteOffset + i * 4})`
      );
    }
    out[i] = v === 0.0 ? 0.0 : v;
  }
  return out;
}

function resolveClampedIndex(value, table, label) {
  if (typeof value === 'string') {
    const idx = table.indexOf(value);
    if (idx === -1) {
      throw new RangeError(`Invalid ${label}: '${value}'`);
    }
    return idx;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clamp(Math.trunc(value), 0, table.length - 1);
  }
  return 0;
}

function resolveMonthIndex(value) {
  if (typeof value === 'string') {
    const idx = MONTH_NAMES.indexOf(value);
    if (idx === -1) {
      throw new RangeError(`Invalid monthIndex: '${value}'`);
    }
    return idx;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const m = Math.trunc(value);
    return ((m % 12) + 12) % 12;
  }
  return 0;
}

function resolveMonthOverride(value) {
  if (value === undefined || value === null) {
    return -1;
  }
  if (typeof value === 'string') {
    const idx = MONTH_NAMES.indexOf(value);
    return idx !== -1 ? idx : -1;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const m = Math.trunc(value);
    return m >= 0 && m < 12 ? m : -1;
  }
  return -1;
}

function pickOpt(opts, ...keys) {
  if (!opts || typeof opts !== 'object') {
    return undefined;
  }
  for (let i = 0; i < keys.length; i++) {
    const v = opts[keys[i]];
    if (v !== undefined) {
      return v;
    }
  }
  return undefined;
}

/**
 * Canonical 16x16 bilinear tensor sampler (Charter Section 2.2).
 * Strict ordered IEEE-754 double arithmetic (no FMA), Math.fround() at exit only.
 */
function bilinear16(arr, baseOffset, strideRow, strideCol, yNorm, xNorm) {
  const y = sanitizeUnit(yNorm);
  const x = sanitizeUnit(xNorm);
  const fy = y * 15.0;
  const fx = x * 15.0;
  let y0 = Math.floor(fy);
  if (y0 > 14) y0 = 14;
  if (y0 < 0) y0 = 0;
  let x0 = Math.floor(fx);
  if (x0 > 14) x0 = 14;
  if (x0 < 0) x0 = 0;
  const ty = fy - y0;
  const tx = fx - x0;

  const v00 = arr[baseOffset + y0 * strideRow + x0 * strideCol];
  const v01 = arr[baseOffset + y0 * strideRow + (x0 + 1) * strideCol];
  const v10 = arr[baseOffset + (y0 + 1) * strideRow + x0 * strideCol];
  const v11 = arr[baseOffset + (y0 + 1) * strideRow + (x0 + 1) * strideCol];

  const v0 = v00 + (v01 - v00) * tx;
  const v1 = v10 + (v11 - v10) * tx;
  return froundZero(v0 + (v1 - v0) * ty);
}

/**
 * Canonical 16-bin 1D linear tensor sampler (Charter Section 2.2).
 * Strict ordered IEEE-754 double arithmetic (no FMA), Math.fround() at exit only.
 */
function linear16(arr, baseOffset, stride, xNorm) {
  const x = sanitizeUnit(xNorm);
  const fx = x * 15.0;
  let x0 = Math.floor(fx);
  if (x0 > 14) x0 = 14;
  if (x0 < 0) x0 = 0;
  const tx = fx - x0;

  const v0 = arr[baseOffset + x0 * stride];
  const v1 = arr[baseOffset + (x0 + 1) * stride];
  return froundZero(v0 + (v1 - v0) * tx);
}

function assertValidEtsn(etsn, caller) {
  if (!etsn || etsn.magic !== 'ETSN0001') {
    throw new TypeError(`${caller}: valid decoded ETSN0001 required`);
  }
}

// ---------------------------------------------------------------------------
// Binary Decoder: ETSN0001 (Exact 28,736 Bytes, Charter Section 2.1)
// ---------------------------------------------------------------------------

/**
 * Decodes an ETSN0001 Strategic Network Dynamics .etbuf binary (exact 28,736 bytes).
 * Fail-closed: rejects wrong length, bad magic, bad version/dims, < 1,000,000 rollouts,
 * non-zero reserved fields, or any non-finite float32 in header or tensor bodies.
 */
export function decodeEtsn0001(arrayBuffer) {
  const { view, bytes } = toDataViewAndBytes(arrayBuffer, 'decodeEtsn0001');
  if (bytes.byteLength !== ETSN_EXACT_BYTES) {
    throw new RangeError(
      `ETSN0001: invalid byteLength ${bytes.byteLength} (expected ${ETSN_EXACT_BYTES})`
    );
  }

  const magic = readAscii(bytes, 0, 8);
  if (magic !== 'ETSN0001') {
    throw new RangeError(`ETSN0001: invalid magic '${magic}'`);
  }

  const version = view.getUint32(8, true);
  const monetaryCount = view.getUint32(12, true);
  const eraCount = view.getUint32(16, true);
  const climateZoneCount = view.getUint32(20, true);
  const monthCount = view.getUint32(24, true);
  const modeCount = view.getUint32(28, true);
  const gridBins = view.getUint32(32, true);
  const rolloutCount = view.getUint32(36, true);
  const reserved0 = view.getUint32(40, true);
  const reserved1 = view.getUint32(44, true);

  const minNormalized = view.getFloat32(48, true);
  const maxNormalized = view.getFloat32(52, true);
  const baseRebuildYears = view.getFloat32(56, true);
  const conservationTol = view.getFloat32(60, true);

  if (version !== 1) {
    throw new RangeError(`ETSN0001: unsupported version ${version} (expected 1)`);
  }
  if (
    monetaryCount !== 3 ||
    eraCount !== 4 ||
    climateZoneCount !== 4 ||
    monthCount !== 12 ||
    modeCount !== 10 ||
    gridBins !== 16
  ) {
    throw new RangeError(
      `ETSN0001: unexpected header dims (monetary=${monetaryCount}, era=${eraCount}, climate=${climateZoneCount}, month=${monthCount}, mode=${modeCount}, gridBins=${gridBins})`
    );
  }
  if (rolloutCount < ETSN_MIN_ROLLOUTS) {
    throw new RangeError(
      `ETSN0001: rolloutCount ${rolloutCount} < minimum ${ETSN_MIN_ROLLOUTS}`
    );
  }
  if (reserved0 !== 0 || reserved1 !== 0) {
    throw new RangeError(
      `ETSN0001: non-zero reserved header slots (reserved0=${reserved0}, reserved1=${reserved1})`
    );
  }
  if (
    !Number.isFinite(minNormalized) ||
    !Number.isFinite(maxNormalized) ||
    !Number.isFinite(baseRebuildYears) ||
    !Number.isFinite(conservationTol) ||
    maxNormalized <= minNormalized ||
    baseRebuildYears <= 0.0 ||
    conservationTol <= 0.0
  ) {
    throw new RangeError(
      `ETSN0001: invalid header floats [${minNormalized}, ${maxNormalized}, ${baseRebuildYears}, ${conservationTol}]`
    );
  }

  const influenceSpreadTensor = readFloat32TensorAsFloat64(
    view,
    64,
    3 * 16 * 16 * 2,
    'ETSN0001.influenceSpreadTensor'
  );
  const envoyRecoveryTensor = readFloat32TensorAsFloat64(
    view,
    6208,
    3 * 16 * 16 * 2,
    'ETSN0001.envoyRecoveryTensor'
  );
  const rumorLagArbitrageTensor = readFloat32TensorAsFloat64(
    view,
    12352,
    4 * 16 * 16 * 2,
    'ETSN0001.rumorLagArbitrageTensor'
  );
  const seasonalTopologyMatrix = readFloat32TensorAsFloat64(
    view,
    20544,
    4 * 12 * 10 * 2,
    'ETSN0001.seasonalTopologyMatrix'
  );
  const tollMonopolyLeverageTensor = readFloat32TensorAsFloat64(
    view,
    24384,
    10 * 16 * 2,
    'ETSN0001.tollMonopolyLeverageTensor'
  );
  const debtTrapVulnerabilityGrid = readFloat32TensorAsFloat64(
    view,
    25664,
    3 * 16 * 16,
    'ETSN0001.debtTrapVulnerabilityGrid'
  );

  return Object.freeze({
    magic,
    version,
    byteLength: ETSN_EXACT_BYTES,
    monetaryCount,
    eraCount,
    climateZoneCount,
    monthCount,
    modeCount,
    gridBins,
    rolloutCount,
    reserved0,
    reserved1,
    minNormalized,
    maxNormalized,
    baseRebuildYears,
    conservationTol,
    influenceSpreadTensor,
    envoyRecoveryTensor,
    rumorLagArbitrageTensor,
    seasonalTopologyMatrix,
    tollMonopolyLeverageTensor,
    debtTrapVulnerabilityGrid,
  });
}

// ---------------------------------------------------------------------------
// Deterministic Pure Evaluators (Charter Section 2.2)
// ---------------------------------------------------------------------------

/**
 * 1. Monetary Culture & Influence Waves (Idea #1):
 * Samples ETSN0001.influenceSpreadTensor[3, 16, 16, 2] via Bilinear16.
 */
export function sampleInfluenceSpread(etsn, monetary, trustDiffNorm, tradeVolNorm) {
  assertValidEtsn(etsn, 'sampleInfluenceSpread');
  const m = resolveClampedIndex(monetary, MONETARY_REGIMES, 'monetary');
  const base = m * 512;
  const influenceStrength = bilinear16(
    etsn.influenceSpreadTensor,
    base,
    32,
    2,
    trustDiffNorm,
    tradeVolNorm
  );
  const currencyFlipProb = bilinear16(
    etsn.influenceSpreadTensor,
    base + 1,
    32,
    2,
    trustDiffNorm,
    tradeVolNorm
  );
  return { influenceStrength, currencyFlipProb };
}

/**
 * 2. Diplomatic Envoy Trust Repair & Interception Risk (Idea #3):
 * Samples ETSN0001.envoyRecoveryTensor[3, 16, 16, 2] via Bilinear16.
 */
export function sampleEnvoyRecovery(etsn, monetary, envoyEffortNorm, conflictHazardNorm) {
  assertValidEtsn(etsn, 'sampleEnvoyRecovery');
  const m = resolveClampedIndex(monetary, MONETARY_REGIMES, 'monetary');
  const base = m * 512;
  const trustRebuildGain = bilinear16(
    etsn.envoyRecoveryTensor,
    base,
    32,
    2,
    envoyEffortNorm,
    conflictHazardNorm
  );
  const interceptionRisk = bilinear16(
    etsn.envoyRecoveryTensor,
    base + 1,
    32,
    2,
    envoyEffortNorm,
    conflictHazardNorm
  );
  return { trustRebuildGain, interceptionRisk };
}

/**
 * 3. Rumor Lag & Signal Tower Arbitrage (Idea #5):
 * Samples ETSN0001.rumorLagArbitrageTensor[4, 16, 16, 2] via Bilinear16.
 */
export function sampleRumorLagArbitrage(etsn, era, hopDistNorm, signalTowerCoverage) {
  assertValidEtsn(etsn, 'sampleRumorLagArbitrage');
  const e = resolveClampedIndex(era, TRADE_ERAS, 'era');
  const base = e * 512;
  const priceLagTicks = bilinear16(
    etsn.rumorLagArbitrageTensor,
    base,
    32,
    2,
    hopDistNorm,
    signalTowerCoverage
  );
  const arbitrageSpreadBonus = bilinear16(
    etsn.rumorLagArbitrageTensor,
    base + 1,
    32,
    2,
    hopDistNorm,
    signalTowerCoverage
  );
  return { priceLagTicks, arbitrageSpreadBonus };
}

/**
 * 4. Seasonal Corridor Topology & Winter Freeze/Ice-Road Inversion (Idea #7):
 * Direct lookup in ETSN0001.seasonalTopologyMatrix[4, 12, 10, 2].
 */
export function sampleSeasonalTopology(etsn, climateZone, monthIndex, mode) {
  assertValidEtsn(etsn, 'sampleSeasonalTopology');
  const z = resolveClampedIndex(climateZone, CLIMATE_ZONES, 'climateZone');
  const mo = resolveMonthIndex(monthIndex);
  const md = resolveClampedIndex(mode, TRANSPORT_MODES_10, 'mode');
  const idx = ((z * 12 + mo) * 10 + md) * 2;
  const seasonalSpeedMult = froundZero(etsn.seasonalTopologyMatrix[idx]);
  const seasonalCapacityMult = froundZero(etsn.seasonalTopologyMatrix[idx + 1]);
  return { seasonalSpeedMult, seasonalCapacityMult };
}

/**
 * 5. Toll Baron Monopoly Leverage & Re-Routing Bypass (Idea #6):
 * Samples ETSN0001.tollMonopolyLeverageTensor[10, 16, 2] via Linear16.
 */
export function sampleTollMonopolyLeverage(etsn, mode, monopolyControlNorm) {
  assertValidEtsn(etsn, 'sampleTollMonopolyLeverage');
  const md = resolveClampedIndex(mode, TRANSPORT_MODES_10, 'mode');
  const base = md * 32;
  const capturedTollShare = linear16(
    etsn.tollMonopolyLeverageTensor,
    base,
    2,
    monopolyControlNorm
  );
  const bypassReRouteRate = linear16(
    etsn.tollMonopolyLeverageTensor,
    base + 1,
    2,
    monopolyControlNorm
  );
  return { capturedTollShare, bypassReRouteRate };
}

/**
 * 6. Weaponized Rail / Debt-Trap Collapse Multiplier (Idea #8):
 * Samples ETSN0001.debtTrapVulnerabilityGrid[3, 16, 16] via Bilinear16.
 */
export function sampleDebtTrapVulnerability(etsn, monetary, rivalDependencyNorm, bridgeCutSeverity) {
  assertValidEtsn(etsn, 'sampleDebtTrapVulnerability');
  const m = resolveClampedIndex(monetary, MONETARY_REGIMES, 'monetary');
  const base = m * 256;
  return bilinear16(
    etsn.debtTrapVulnerabilityGrid,
    base,
    16,
    1,
    rivalDependencyNorm,
    bridgeCutSeverity
  );
}

// ---------------------------------------------------------------------------
// Canonical 128-Byte Little-Endian ETW4 Digest (Charter Section 2.4)
// ---------------------------------------------------------------------------

/**
 * Encodes canonical 128-byte little-endian ETW4 binary payload (Charter Section 2.4).
 * Layout (32 x 4 B = 128 B):
 *   [0..4):   ASCII "ETW4" (0x45, 0x54, 0x57, 0x34)
 *   [4..24):  5 x int32 (tick, sliceIndex, scaleIndex, climateZone, monthIndex)
 *   [24..48): 6 x int32 Quantize10000(effectiveTrust, effectiveCreditLineMult,
 *             effectiveTradeVolume, approxPriceSpread, smugglingBypass, effectiveCliffSeverity)
 *   [48..96): 12 x int32 Quantize10000(influenceStrength, currencyFlipProb,
 *             envoyTrustGain, envoyInterceptionRisk, rumorPriceLagTicks, arbitrageSpreadBonus,
 *             seasonalSpeedMult, seasonalCapacityMult, effectiveCorridorSpeedKmh,
 *             capturedTollShare, bypassReRouteRate, debtTrapCollapseMult)
 *   [96..128): 8 x int32 Quantize10000(latentZ[0..7])
 * ZERO Math.exp / Math.log.
 */
export function encodeEtw4Payload(stateObj) {
  if (!stateObj || typeof stateObj !== 'object') {
    throw new TypeError('encodeEtw4Payload: state object required');
  }

  const buffer = new ArrayBuffer(ETW4_BYTE_LENGTH);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // [0..4): ASCII "ETW4"
  bytes[0] = 0x45; // 'E'
  bytes[1] = 0x54; // 'T'
  bytes[2] = 0x57; // 'W'
  bytes[3] = 0x34; // '4'

  // [4..24): 5 x int32 header ordinals
  view.setInt32(4, (stateObj.tick ?? 0) | 0, true);
  view.setInt32(8, (stateObj.sliceIndex ?? stateObj.slice_index ?? 0) | 0, true);
  view.setInt32(12, (stateObj.scaleIndex ?? stateObj.scale_index ?? 0) | 0, true);
  view.setInt32(16, (stateObj.climateZone ?? stateObj.climate_zone ?? 0) | 0, true);
  view.setInt32(20, (stateObj.monthIndex ?? stateObj.month_index ?? 0) | 0, true);

  // [24..48): 6 x int32 core trade metrics
  view.setInt32(24, quantize10000(stateObj.effectiveTrust ?? stateObj.effective_trust ?? 0.0), true);
  view.setInt32(28, quantize10000(stateObj.effectiveCreditLineMult ?? stateObj.effective_credit_line_mult ?? 0.0), true);
  view.setInt32(32, quantize10000(stateObj.effectiveTradeVolume ?? stateObj.effective_trade_volume ?? 0.0), true);
  view.setInt32(36, quantize10000(stateObj.approxPriceSpread ?? stateObj.approx_price_spread ?? 0.0), true);
  view.setInt32(40, quantize10000(stateObj.smugglingBypass ?? stateObj.smuggling_bypass ?? 0.0), true);
  view.setInt32(44, quantize10000(stateObj.effectiveCliffSeverity ?? stateObj.effective_cliff_severity ?? 0.0), true);

  // [48..96): 12 x int32 strategic network metrics
  view.setInt32(48, quantize10000(stateObj.influenceStrength ?? stateObj.influence_strength ?? 0.0), true);
  view.setInt32(52, quantize10000(stateObj.currencyFlipProb ?? stateObj.currency_flip_prob ?? 0.0), true);
  view.setInt32(56, quantize10000(stateObj.envoyTrustGain ?? stateObj.envoy_trust_gain ?? 0.0), true);
  view.setInt32(60, quantize10000(stateObj.envoyInterceptionRisk ?? stateObj.envoy_interception_risk ?? 0.0), true);
  view.setInt32(64, quantize10000(stateObj.rumorPriceLagTicks ?? stateObj.rumor_price_lag_ticks ?? 0.0), true);
  view.setInt32(68, quantize10000(stateObj.arbitrageSpreadBonus ?? stateObj.arbitrage_spread_bonus ?? 0.0), true);
  view.setInt32(72, quantize10000(stateObj.seasonalSpeedMult ?? stateObj.seasonal_speed_mult ?? 0.0), true);
  view.setInt32(76, quantize10000(stateObj.seasonalCapacityMult ?? stateObj.seasonal_capacity_mult ?? 0.0), true);
  view.setInt32(80, quantize10000(stateObj.effectiveCorridorSpeedKmh ?? stateObj.effective_corridor_speed_kmh ?? 0.0), true);
  view.setInt32(84, quantize10000(stateObj.capturedTollShare ?? stateObj.captured_toll_share ?? 0.0), true);
  view.setInt32(88, quantize10000(stateObj.bypassReRouteRate ?? stateObj.bypass_re_route_rate ?? stateObj.bypass_reroute_rate ?? 0.0), true);
  view.setInt32(92, quantize10000(stateObj.debtTrapCollapseMult ?? stateObj.debt_trap_collapse_mult ?? 0.0), true);

  // [96..128): 8 x int32 latentZ[0..7]
  const latentZ = stateObj.latentZ ?? stateObj.latent_z;
  for (let i = 0; i < 8; i++) {
    view.setInt32(96 + i * 4, quantize10000(latentZ ? latentZ[i] : 0.0), true);
  }

  return bytes;
}

/**
 * Computes canonical 128-byte ETW4 digest (IEEE 802.3 CRC32 + lowercase SHA-256 hex)
 * synchronously in both browser and Node.js. ZERO Math.exp / Math.log.
 */
export function computeEtw4Digest(stateObj) {
  const bytes = encodeEtw4Payload(stateObj);
  const crc32 = computeIeeeCrc32(bytes);
  const crc32Hex = crc32.toString(16).padStart(8, '0');
  const sha256Hex = computeSha256Hex(bytes);
  return {
    crc32,
    crc32Hex,
    sha256Hex,
    payloadByteLength: ETW4_BYTE_LENGTH,
    byteLength: ETW4_BYTE_LENGTH,
    magic: 'ETW4',
  };
}

// ---------------------------------------------------------------------------
// Stateful StrategicNetworkKernel Class (Charter Sections 2.3 & 3)
// ---------------------------------------------------------------------------

function cloneSnapshot(src) {
  return {
    tick: src.tick,
    era: src.era,
    eraName: src.eraName,
    monetary: src.monetary,
    monetaryName: src.monetaryName,
    scaleIndex: src.scaleIndex,
    scaleName: src.scaleName,
    scaleNodeCount: src.scaleNodeCount,
    sliceIndex: src.sliceIndex,
    climateZone: src.climateZone,
    climateZoneName: src.climateZoneName,
    startMonth: src.startMonth,
    monthIndex: src.monthIndex,
    monthName: src.monthName,
    envoyBonusTrust: src.envoyBonusTrust,
    effectiveTrust: src.effectiveTrust,
    effectiveCreditLineMult: src.effectiveCreditLineMult,
    effectiveTradeVolume: src.effectiveTradeVolume,
    approxPriceSpread: src.approxPriceSpread,
    smugglingBypass: src.smugglingBypass,
    smugglingAttrition: src.smugglingAttrition,
    effectiveCliffSeverity: src.effectiveCliffSeverity,
    effectiveCliffBand: src.effectiveCliffBand,
    effectiveCliffBandName: src.effectiveCliffBandName,
    influenceStrength: src.influenceStrength,
    currencyFlipProb: src.currencyFlipProb,
    envoyTrustGain: src.envoyTrustGain,
    envoyInterceptionRisk: src.envoyInterceptionRisk,
    rumorPriceLagTicks: src.rumorPriceLagTicks,
    arbitrageSpreadBonus: src.arbitrageSpreadBonus,
    seasonalSpeedMult: src.seasonalSpeedMult,
    seasonalCapacityMult: src.seasonalCapacityMult,
    effectiveCorridorSpeedKmh: src.effectiveCorridorSpeedKmh,
    capturedTollShare: src.capturedTollShare,
    bypassReRouteRate: src.bypassReRouteRate,
    debtTrapCollapseMult: src.debtTrapCollapseMult,
    baseTrustLevel: src.baseTrustLevel,
    baseCreditLineMult: src.baseCreditLineMult,
    baseTradeVolume: src.baseTradeVolume,
    baseCliffSeverity: src.baseCliffSeverity,
    baseCorridorSpeedKmh: src.baseCorridorSpeedKmh,
    corridorCostPerTonne: src.corridorCostPerTonne,
    cliffBand: src.cliffBand,
    cliffBandName: src.cliffBandName,
    negViolation: src.negViolation,
    maxNegViolation: src.maxNegViolation,
    state14: src.state14.slice(),
    latentZ: src.latentZ.slice(),
    lastShock8: src.lastShock8.slice(),
  };
}

export class StrategicNetworkKernel {
  /**
   * @param {ReturnType<typeof import('./tradeNetworkKernel.js').decodeEttn0001>} ettn
   * @param {ReturnType<typeof import('./tradeNetworkKernel.js').decodeEtmc0001> | null} etmc
   * @param {ReturnType<typeof decodeEtsn0001>} etsn
   */
  constructor(ettn, etmc, etsn) {
    if (!ettn || ettn.magic !== 'ETTN0001') {
      throw new TypeError('StrategicNetworkKernel: valid decoded ETTN0001 required');
    }
    if (etmc !== null && etmc !== undefined && etmc.magic !== 'ETMC0001') {
      throw new TypeError('StrategicNetworkKernel: etmc must be a valid decoded ETMC0001 or null');
    }
    assertValidEtsn(etsn, 'StrategicNetworkKernel');

    this.ettn = ettn;
    this.etmc = etmc ?? null;
    this.etsn = etsn;
    this._trade = new TradeNetworkKernel(ettn, this.etmc);

    this.climateZone = 0;
    this.startMonth = 0;
    this.monthIndex = 0;
    this.envoyBonusTrust = 0.0;
    this._lastState = null;

    this.reset(0, 0, 0, 0, 0);
  }

  /**
   * Resets the strategic kernel and inner trade kernel to initial equilibrium state.
   * ZERO Math.exp / Math.log.
   */
  reset(era = 0, monetary = 0, scaleIndex = 0, climateZone = 0, startMonth = 0) {
    const trade = this._trade.reset(era, monetary, scaleIndex);

    this.climateZone = resolveClampedIndex(climateZone, CLIMATE_ZONES, 'climateZone');
    this.startMonth = resolveMonthIndex(startMonth);
    this.monthIndex = this.startMonth;
    this.envoyBonusTrust = 0.0;

    const seasonal = sampleSeasonalTopology(
      this.etsn,
      this.climateZone,
      this.monthIndex,
      RAIL_TRUNK_MODE
    );

    const effCliffBand = classifyTradeCliffBand(trade.cliffSeverity);

    this._lastState = {
      tick: 0,
      era: trade.era,
      eraName: TRADE_ERAS[trade.era],
      monetary: trade.monetary,
      monetaryName: MONETARY_REGIMES[trade.monetary],
      scaleIndex: trade.scaleIndex,
      scaleName: NETWORK_SCALES[trade.scaleIndex],
      scaleNodeCount: NETWORK_SCALE_COUNTS[trade.scaleIndex],
      sliceIndex: trade.sliceIndex,
      climateZone: this.climateZone,
      climateZoneName: CLIMATE_ZONES[this.climateZone],
      startMonth: this.startMonth,
      monthIndex: this.monthIndex,
      monthName: MONTH_NAMES[this.monthIndex],
      envoyBonusTrust: 0.0,
      effectiveTrust: trade.trustLevel,
      effectiveCreditLineMult: trade.creditLineMult,
      effectiveTradeVolume: trade.activeTradeVol,
      approxPriceSpread: trade.approxPriceSpread,
      smugglingBypass: trade.smugglingBypass,
      smugglingAttrition: trade.smugglingAttrition,
      effectiveCliffSeverity: trade.cliffSeverity,
      effectiveCliffBand: effCliffBand,
      effectiveCliffBandName: TRADE_CLIFF_BANDS[effCliffBand],
      influenceStrength: 0.0,
      currencyFlipProb: 0.0,
      envoyTrustGain: 0.0,
      envoyInterceptionRisk: 0.0,
      rumorPriceLagTicks: 0.0,
      arbitrageSpreadBonus: 0.0,
      seasonalSpeedMult: seasonal.seasonalSpeedMult,
      seasonalCapacityMult: seasonal.seasonalCapacityMult,
      effectiveCorridorSpeedKmh: 0.0,
      capturedTollShare: 0.0,
      bypassReRouteRate: 0.0,
      debtTrapCollapseMult: 1.0,
      baseTrustLevel: trade.trustLevel,
      baseCreditLineMult: trade.creditLineMult,
      baseTradeVolume: trade.activeTradeVol,
      baseCliffSeverity: trade.cliffSeverity,
      baseCorridorSpeedKmh: trade.corridorSpeedKmh,
      corridorCostPerTonne: trade.corridorCostPerTonne,
      cliffBand: trade.cliffBand,
      cliffBandName: TRADE_CLIFF_BANDS[trade.cliffBand],
      negViolation: trade.negViolation,
      maxNegViolation: trade.maxNegViolation,
      state14: trade.state14.slice(),
      latentZ: trade.latentZ.slice(),
      lastShock8: trade.lastShock8.slice(),
    };

    return this.getState();
  }

  /**
   * Returns a deep-copied StrategicNetworkKernel sharing immutable binary data
   * (ettn, etmc, etsn) with completely isolated TradeNetworkKernel and strategic state.
   */
  clone() {
    const copy = Object.create(StrategicNetworkKernel.prototype);
    copy.ettn = this.ettn;
    copy.etmc = this.etmc;
    copy.etsn = this.etsn;
    copy._trade = this._trade.clone();
    copy.climateZone = this.climateZone;
    copy.startMonth = this.startMonth;
    copy.monthIndex = this.monthIndex;
    copy.envoyBonusTrust = this.envoyBonusTrust;
    copy._lastState = this._lastState ? cloneSnapshot(this._lastState) : null;
    return copy;
  }

  /**
   * Executes one deterministic strategic trade-network step matching Charter Section 2.3 bit-for-bit.
   * ZERO Math.exp / Math.log! Supports both camelCase and snake_case option keys.
   */
  step(shock8, opts = {}) {
    const rawMode = pickOpt(opts, 'mode', 'transportMode', 'transport_mode');
    const rawWeather = pickOpt(opts, 'weather', 'weatherRegime', 'weather_regime');
    const rawDistNorm = pickOpt(opts, 'distNorm', 'dist_norm');
    const rawSlopeNorm = pickOpt(opts, 'slopeNorm', 'slope_norm');
    const rawEnforcementNorm = pickOpt(opts, 'enforcementNorm', 'enforcement_norm');

    const rawEnvoyEffort = pickOpt(opts, 'envoyEffort', 'envoy_effort', 'envoyEffortNorm', 'envoy_effort_norm');
    const rawConflictHazard = pickOpt(opts, 'conflictHazard', 'conflict_hazard', 'conflictHazardNorm', 'conflict_hazard_norm');
    const rawHopDistNorm = pickOpt(opts, 'hopDistNorm', 'hop_dist_norm');
    const rawSignalTowerCoverage = pickOpt(opts, 'signalTowerCoverage', 'signal_tower_coverage');
    const rawMonopolyControl = pickOpt(opts, 'monopolyControl', 'monopoly_control', 'monopolyControlNorm', 'monopoly_control_norm');
    const rawRivalDependency = pickOpt(opts, 'rivalDependency', 'rival_dependency', 'rivalDependencyNorm', 'rival_dependency_norm');
    const rawBridgeCutSeverity = pickOpt(opts, 'bridgeCutSeverity', 'bridge_cut_severity');
    const rawMonthOverride = pickOpt(opts, 'monthOverride', 'month_override');

    const mode = rawMode !== undefined ? resolveClampedIndex(rawMode, TRANSPORT_MODES_10, 'mode') : 3;
    const weather = rawWeather !== undefined ? resolveClampedIndex(rawWeather, WEATHER_REGIMES, 'weather') : 0;
    const distNorm = sanitizeUnitOrDefault(rawDistNorm, 0.5);
    const slopeNorm = sanitizeUnitOrDefault(rawSlopeNorm, 0.1);
    const enforcementNorm = sanitizeUnitOrDefault(rawEnforcementNorm, 0.5);

    const envoyEffort = sanitizeUnitOrDefault(rawEnvoyEffort, 0.0);
    const conflictHazard = sanitizeUnitOrDefault(rawConflictHazard, 0.0);
    const hopDistNorm = sanitizeUnitOrDefault(rawHopDistNorm, 0.5);
    const signalTowerCoverage = sanitizeUnitOrDefault(rawSignalTowerCoverage, 0.0);
    const monopolyControl = sanitizeUnitOrDefault(rawMonopolyControl, 0.0);
    const rivalDependency = sanitizeUnitOrDefault(rawRivalDependency, 0.0);
    const bridgeCutSeverity = sanitizeUnitOrDefault(rawBridgeCutSeverity, 0.0);
    const monthOverride = resolveMonthOverride(rawMonthOverride);

    // 1. Advance underlying TradeNetworkKernel
    const trade = this._trade.step(shock8, {
      mode,
      weather,
      distNorm,
      slopeNorm,
      enforcementNorm,
    });
    const tick = trade.tick;
    const era = trade.era;
    const monetary = trade.monetary;
    const monthIndex =
      monthOverride >= 0 && monthOverride < 12
        ? monthOverride
        : (((this.startMonth + tick) % 12) + 12) % 12;
    this.monthIndex = monthIndex;

    // 2. Seasonal Topology (Idea #7)
    const seasonal = sampleSeasonalTopology(this.etsn, this.climateZone, monthIndex, mode);
    const seasonalSpeedMult = seasonal.seasonalSpeedMult;
    const seasonalCapacityMult = seasonal.seasonalCapacityMult;
    const effectiveCorridorSpeedKmh = froundZero(trade.corridorSpeedKmh * seasonalSpeedMult);

    // 3. Envoy Trust Repair (Idea #3)
    const envoy = sampleEnvoyRecovery(this.etsn, monetary, envoyEffort, conflictHazard);
    const envoyTrustGain = envoy.trustRebuildGain;
    const envoyInterceptionRisk = envoy.interceptionRisk;

    const survivingFrac = 1.0 - 0.65 * envoyInterceptionRisk;
    const repairStep = envoyTrustGain * survivingFrac * 0.28;
    const decayStep = envoyEffort <= 0.0 ? this.envoyBonusTrust * 0.08 : 0.0;
    let nextBonus = this.envoyBonusTrust + repairStep - decayStep;
    if (nextBonus < 0.0) nextBonus = 0.0;
    if (nextBonus > 0.65) nextBonus = 0.65;
    this.envoyBonusTrust = froundZero(nextBonus);

    let effTrustD = trade.trustLevel + this.envoyBonusTrust;
    if (effTrustD > 1.0) effTrustD = 1.0;
    if (effTrustD < 0.0) effTrustD = 0.0;
    const effectiveTrust = froundZero(effTrustD);

    const creditBoost =
      this.envoyBonusTrust * (monetary === 2 ? 0.95 : (monetary === 1 ? 0.45 : 0.15));
    let effCreditD = trade.creditLineMult + creditBoost;
    if (effCreditD > 2.5) effCreditD = 2.5;
    if (effCreditD < 0.05) effCreditD = 0.05;
    const effectiveCreditLineMult = froundZero(effCreditD);

    // 4. Monetary Culture & Influence Waves (Idea #1)
    const trustDiffNorm = clamp(clamp(effectiveTrust - 0.30, 0.0, 1.0) / 0.70, 0.0, 1.0);
    const baseVol = trade.state14[9];
    const effVolD = clamp(baseVol * (0.45 + 0.55 * seasonalCapacityMult), 0.0, 2.5);
    const effectiveTradeVolume = froundZero(effVolD);
    const tradeVolNorm = clamp(effVolD / 1.5, 0.0, 1.0);
    const influence = sampleInfluenceSpread(this.etsn, monetary, trustDiffNorm, tradeVolNorm);
    const influenceStrength = influence.influenceStrength;
    const currencyFlipProb = influence.currencyFlipProb;

    // 5. Rumor Lag & Signal Towers (Idea #5)
    const rumor = sampleRumorLagArbitrage(this.etsn, era, hopDistNorm, signalTowerCoverage);
    const rumorPriceLagTicks = rumor.priceLagTicks;
    const arbitrageSpreadBonus = rumor.arbitrageSpreadBonus;

    // 6. Toll Baron Capture (Idea #6)
    const toll = sampleTollMonopolyLeverage(this.etsn, mode, monopolyControl);
    const capturedTollShare = toll.capturedTollShare;
    const bypassReRouteRate = toll.bypassReRouteRate;

    // 7. Weaponized Rail / Debt-Trap Surge (Idea #8)
    const debtTrapCollapseMult = sampleDebtTrapVulnerability(
      this.etsn,
      monetary,
      rivalDependency,
      bridgeCutSeverity
    );
    const effCliffD = clamp(trade.cliffSeverity * debtTrapCollapseMult, 0.0, 4.5);
    const effectiveCliffSeverity = froundZero(effCliffD);
    const effectiveCliffBand = classifyTradeCliffBand(effectiveCliffSeverity);

    this._lastState = {
      tick,
      era,
      eraName: TRADE_ERAS[era],
      monetary,
      monetaryName: MONETARY_REGIMES[monetary],
      scaleIndex: trade.scaleIndex,
      scaleName: NETWORK_SCALES[trade.scaleIndex],
      scaleNodeCount: NETWORK_SCALE_COUNTS[trade.scaleIndex],
      sliceIndex: trade.sliceIndex,
      climateZone: this.climateZone,
      climateZoneName: CLIMATE_ZONES[this.climateZone],
      startMonth: this.startMonth,
      monthIndex,
      monthName: MONTH_NAMES[monthIndex],
      envoyBonusTrust: this.envoyBonusTrust,
      effectiveTrust,
      effectiveCreditLineMult,
      effectiveTradeVolume,
      approxPriceSpread: trade.approxPriceSpread,
      smugglingBypass: trade.smugglingBypass,
      smugglingAttrition: trade.smugglingAttrition,
      effectiveCliffSeverity,
      effectiveCliffBand,
      effectiveCliffBandName: TRADE_CLIFF_BANDS[effectiveCliffBand],
      influenceStrength,
      currencyFlipProb,
      envoyTrustGain,
      envoyInterceptionRisk,
      rumorPriceLagTicks,
      arbitrageSpreadBonus,
      seasonalSpeedMult,
      seasonalCapacityMult,
      effectiveCorridorSpeedKmh,
      capturedTollShare,
      bypassReRouteRate,
      debtTrapCollapseMult,
      baseTrustLevel: trade.trustLevel,
      baseCreditLineMult: trade.creditLineMult,
      baseTradeVolume: baseVol,
      baseCliffSeverity: trade.cliffSeverity,
      baseCorridorSpeedKmh: trade.corridorSpeedKmh,
      corridorCostPerTonne: trade.corridorCostPerTonne,
      cliffBand: trade.cliffBand,
      cliffBandName: TRADE_CLIFF_BANDS[trade.cliffBand],
      negViolation: trade.negViolation,
      maxNegViolation: trade.maxNegViolation,
      state14: trade.state14.slice(),
      latentZ: trade.latentZ.slice(),
      lastShock8: trade.lastShock8.slice(),
    };

    return this.getState();
  }

  /**
   * Returns a defensive snapshot of the current strategic network kernel state.
   * ZERO Math.exp / Math.log.
   */
  getState() {
    return cloneSnapshot(this._lastState);
  }

  /**
   * Computes canonical 128-byte ETW4 digest for the current strategic kernel state.
   */
  computeEtw4Digest() {
    return computeEtw4Digest(this._lastState);
  }
}

// ---------------------------------------------------------------------------
// Async Static Browser/HTTP Asset Loader (Charter Section 3)
// ---------------------------------------------------------------------------

/**
 * Fetches and decodes all Phase 5b + Phase 6a strategic trade-network assets
 * from a static base URL (zero backend required).
 */
export async function loadStrategicAssets(basePath = './assets/harvest') {
  const base = String(basePath).replace(/\/+$/, '');

  async function fetchChecked(url, asBinary) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`loadStrategicAssets: HTTP ${resp.status} fetching ${url}`);
    }
    return asBinary ? resp.arrayBuffer() : resp.json();
  }

  const [tradeAssets, etsnBuf, strategicMeta, rumorMeta, seasonalMeta] = await Promise.all([
    loadTradeAssets(base),
    fetchChecked(`${base}/strategic-network-dynamics.v1.etbuf`, true),
    fetchChecked(`${base}/strategic-network-dynamics.v1.json`, false),
    fetchChecked(`${base}/info-rumor-lag-eras.v1.json`, false),
    fetchChecked(`${base}/seasonal-envoy-chokepoints.v1.json`, false),
  ]);

  const etsn = decodeEtsn0001(etsnBuf);

  return {
    etmc: tradeAssets.etmc,
    ettn: tradeAssets.ettn,
    etsn,
    multimodalMeta: tradeAssets.multimodalMeta,
    networkMeta: tradeAssets.networkMeta,
    strategicMeta,
    infraRoiSweep: tradeAssets.infraRoiSweep,
    historicalCorridors: tradeAssets.historicalCorridors,
    rumorMeta,
    seasonalMeta,
  };
}
