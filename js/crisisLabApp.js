/**
 * EcoTwin — Historical Crisis Replay & A/B Elasticity Lab (web/crisis-lab.html).
 * Imports ONLY the locked Section 2.5 API from ./harvestKernel.js plus M0 Legacy
 * ./ecoEngine.js to compare Empirical Ground Truth vs. Harvest Matmul
 * (ETSC0001) vs. M0 Legacy on the exact same crisis shock in real time.
 */

import {
  ARCHETYPES,
  MONETARY_REGIMES,
  COMMODITIES,
  CLIFF_BANDS,
  DistilledEconomyKernel,
  sampleCliffSeverity,
  classifyCliffBand,
  loadHarvestAssets,
} from './harvestKernel.js';

import {
  ALL_COMMODITIES,
  CommodityKind,
  HubKind,
  createDefaultRegion,
  enqueueDisruption,
  getBasePrice,
  getMarketPrice,
  getMarketScarcity,
  sanitizeSignal,
  stepRegion,
} from './ecoEngine.js';

// ---------------------------------------------------------------------------
// Crisis Metadata (Canonical Pillar 5 Pairings from shock-cascade-surrogate.v1)
// ---------------------------------------------------------------------------

const CRISIS_META = Object.freeze({
  dust_bowl_1930_1936: {
    shortLabel: 'Dust Bowl 1930–36',
    defaultArch: 1,
    defaultMon: 1,
  },
  oil_grain_shock_1972_1975: {
    shortLabel: 'Oil & Grain 1972–75',
    defaultArch: 4,
    defaultMon: 2,
  },
  second_inflation_wave_1979_1982: {
    shortLabel: 'Stagflation 1979–82',
    defaultArch: 4,
    defaultMon: 1,
  },
  global_food_crisis_2007_2009: {
    shortLabel: 'Food Crisis 2007–09',
    defaultArch: 1,
    defaultMon: 2,
  },
  supply_chain_timber_shock_2020_2023: {
    shortLabel: 'Supply Chain 2020–23',
    defaultArch: 3,
    defaultMon: 1,
  },
  bolivia_debasement_spiral_1980_1988: {
    shortLabel: 'Bolivia Debase 1980–88',
    defaultArch: 2,
    defaultMon: 2,
  },
  preindustrial_great_frost_1709_france: {
    shortLabel: 'France Great Frost 1709',
    defaultArch: 0,
    defaultMon: 1,
  },
});

const SHOCK_SHORT_NAMES = Object.freeze([
  'DRT',
  'BRN',
  'CRT',
  'BRC',
  'WNT',
  'DBS',
  'POP',
  'YLD',
]);

const BAND_LABELS = Object.freeze(['RESILIENT', 'STRESS', 'HOARDING SPIRAL', 'COLLAPSE']);
const COMMODITY_FALLBACK = Object.freeze(['Timber', 'Stone', 'Grain', 'Flour', 'Rations', 'Iron', 'Ammo']);
const HORIZON = 30;
const DEFAULT_SEED = 20261216;

// ---------------------------------------------------------------------------
// Defensive Adapters for Locked Charter 2.5 Return Shapes
// ---------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function getCommodityName(idx) {
  if (Array.isArray(COMMODITIES) && COMMODITIES[idx]) {
    const c = COMMODITIES[idx];
    return typeof c === 'string' ? c : (c.name || c.id || COMMODITY_FALLBACK[idx]);
  }
  return COMMODITY_FALLBACK[idx] || `C${idx}`;
}

function getArchetypeLabel(idx) {
  if (Array.isArray(ARCHETYPES) && ARCHETYPES[idx]) {
    const a = ARCHETYPES[idx];
    return typeof a === 'string' ? a : (a.label || a.name || a.id || `Archetype ${idx}`);
  }
  return `Archetype ${idx}`;
}

function getMonetaryLabel(idx) {
  if (Array.isArray(MONETARY_REGIMES) && MONETARY_REGIMES[idx]) {
    const m = MONETARY_REGIMES[idx];
    return typeof m === 'string' ? m : (m.label || m.name || m.id || `Regime ${idx}`);
  }
  return ['Barter', 'SilverCoinage', 'CreditDebasement'][idx] || `Regime ${idx}`;
}

function extractBandIndex(bandRes, severity) {
  if (typeof bandRes === 'number' && Number.isFinite(bandRes)) {
    return clamp(Math.round(bandRes), 0, 3);
  }
  if (bandRes && typeof bandRes === 'object') {
    if (Number.isFinite(bandRes.index)) return clamp(Math.round(bandRes.index), 0, 3);
    if (Number.isFinite(bandRes.band)) return clamp(Math.round(bandRes.band), 0, 3);
  }
  if (typeof bandRes === 'string') {
    const s = bandRes.toLowerCase();
    if (s.includes('collapse')) return 3;
    if (s.includes('hoard')) return 2;
    if (s.includes('stress')) return 1;
    if (s.includes('resil')) return 0;
  }
  return severity < 0.75 ? 0 : (severity < 1.50 ? 1 : (severity < 2.25 ? 2 : 3));
}

function extractBandLabel(bandIdx) {
  if (Array.isArray(CLIFF_BANDS) && CLIFF_BANDS[bandIdx]) {
    const b = CLIFF_BANDS[bandIdx];
    const lbl = typeof b === 'string' ? b : (b.label || b.name || b.id);
    if (lbl) return String(lbl).replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
  }
  return BAND_LABELS[bandIdx] || 'RESILIENT';
}

function extractState16(st) {
  if (!st) return new Float32Array(16);
  if (st.state16 && st.state16.length >= 16) return st.state16;
  if (st.state && st.state.length >= 16) return st.state;
  const out = new Float32Array(16);
  if (st.logPrices && st.logPrices.length >= 7) {
    for (let i = 0; i < 7; i++) out[i] = st.logPrices[i];
  } else if (st.priceRatios && st.priceRatios.length >= 7) {
    for (let i = 0; i < 7; i++) out[i] = Math.log(Math.max(0.35, st.priceRatios[i]));
  }
  if (st.inventories && st.inventories.length >= 7) {
    for (let i = 0; i < 7; i++) out[7 + i] = st.inventories[i];
  } else {
    for (let i = 0; i < 7; i++) out[7 + i] = 1.0;
  }
  out[14] = Number.isFinite(st.caloricReserve) ? st.caloricReserve : 1.0;
  out[15] = Number.isFinite(st.settlementMorale) ? st.settlementMorale : 0.85;
  return out;
}

function extractDigest(d) {
  if (!d) return { crc32Hex: '00000000', sha256Hex: '' };
  const crc32Hex = typeof d.crc32Hex === 'string'
    ? d.crc32Hex.toLowerCase()
    : (Number.isFinite(d.crc32) ? (d.crc32 >>> 0).toString(16).padStart(8, '0') : '00000000');
  const sha256Hex = typeof d.sha256Hex === 'string'
    ? d.sha256Hex.toLowerCase()
    : (typeof d.sha256 === 'string' ? d.sha256.toLowerCase() : '');
  return { crc32Hex, sha256Hex };
}

function extractTailQuantile(etsc, sliceIdx, qRow, d) {
  const arr = etsc?.outlierTailQuantiles || etsc?.tensors?.outlierTailQuantiles;
  if (!arr) return 0.18;
  if (ArrayBuffer.isView(arr) || (Array.isArray(arr) && typeof arr[0] === 'number')) {
    const idx = ((sliceIdx * 4 + qRow) * 16) + d;
    return Number.isFinite(arr[idx]) ? Math.abs(arr[idx]) : 0.18;
  }
  const v = arr?.[sliceIdx]?.[qRow]?.[d];
  return Number.isFinite(v) ? Math.abs(v) : 0.18;
}

// ---------------------------------------------------------------------------
// Fit Metrics (Pearson r & NRMSE)
// ---------------------------------------------------------------------------

function computePearsonR(pred, ref) {
  const n = Math.min(pred.length, ref.length);
  if (n < 2) return 0;
  let mp = 0;
  let mr = 0;
  for (let i = 0; i < n; i++) {
    mp += pred[i];
    mr += ref[i];
  }
  mp /= n;
  mr /= n;
  let num = 0;
  let dp = 0;
  let dr = 0;
  for (let i = 0; i < n; i++) {
    const a = pred[i] - mp;
    const b = ref[i] - mr;
    num += a * b;
    dp += a * a;
    dr += b * b;
  }
  const denom = Math.sqrt(dp * dr);
  return denom > 1e-9 ? num / denom : 0;
}

function computeNrmse(pred, ref) {
  const n = Math.min(pred.length, ref.length);
  if (n < 1) return 0;
  let mse = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const diff = pred[i] - ref[i];
    mse += diff * diff;
    if (ref[i] < lo) lo = ref[i];
    if (ref[i] > hi) hi = ref[i];
  }
  const range = Math.max(hi - lo, 0.25);
  return Math.sqrt(mse / n) / range;
}

// ---------------------------------------------------------------------------
// Crisis Pulse Envelope + Real M0 Legacy Simulation Rollout
// ---------------------------------------------------------------------------

function buildCrisisShockSchedule(episode, shockScale, debasementBoost) {
  const empGrain = episode.canonical30Step?.grainPriceRatio || new Array(HORIZON).fill(1.0);
  const empYield = episode.canonical30Step?.yieldMultiplier || new Array(HORIZON).fill(1.0);
  const baseShock = episode.shock8 || [0.3, 0.05, 0.1, 0.1, 0.2, 0.1, 0.25, 0.3];

  let peakIdx = 12;
  let peakVal = -Infinity;
  let minYield = Infinity;
  for (let t = 0; t < HORIZON; t++) {
    if (empGrain[t] > peakVal) {
      peakVal = empGrain[t];
      peakIdx = t;
    }
    if (empYield[t] < minYield) minYield = empYield[t];
  }

  const tPeak = Math.max(3, peakIdx - 2);
  const endRatio = (empGrain[HORIZON - 1] - 1.0) / Math.max(0.15, peakVal - 1.0);
  const stickyFloor = clamp(endRatio * 0.72, 0.08, 0.75);
  const sigmaRise = Math.max(3.2, tPeak * 0.36);

  const schedule = [];
  for (let t = 0; t < HORIZON; t++) {
    let env;
    if (t === 0) {
      env = 0.0;
    } else if (t <= tPeak) {
      const z = (t - tPeak) / sigmaRise;
      env = Math.exp(-0.5 * z * z);
    } else {
      const decay = Math.exp(-(t - tPeak) / 6.5);
      env = stickyFloor + (1.0 - stickyFloor) * decay;
    }

    const u = new Array(8);
    for (let k = 0; k < 8; k++) {
      u[k] = baseShock[k] * env;
    }
    if (minYield < 0.85) {
      const shortfall = clamp((1.0 - empYield[t]) / Math.max(0.15, 1.0 - minYield), 0, 1);
      u[0] = Math.max(u[0], baseShock[0] * shortfall);
      u[7] = Math.max(u[7], baseShock[7] * shortfall);
    }

    for (let k = 0; k < 8; k++) {
      u[k] = clamp(u[k] * shockScale, 0, 1);
    }
    u[5] = clamp(u[5] + debasementBoost * (0.25 + 0.75 * env), 0, 1);
    schedule.push(u);
  }
  return { schedule, peakIdx };
}

function runM0LegacyRollout(schedule) {
  const m0 = createDefaultRegion(42);
  const grainPriceRatio = [];
  const moraleSeries = [];
  const priceMatrix = [];
  const scarcityMatrix = [];
  const inflationSeries = [];

  for (let t = 0; t < HORIZON; t++) {
    const u = schedule[t];
    const sig = sanitizeSignal({
      rainfallMmHr: clamp(4.0 * (1.0 - u[0]) + 18.0 * u[4], 0.0, 60.0),
      droughtIndex: clamp(u[0], 0.0, 1.0),
      windSpeedMps: clamp(4.0 + 14.0 * u[4], 0.0, 30.0),
      resourceYieldMult: clamp(1.0 - 0.75 * u[7], 0.15, 1.5),
      moraleDelta: clamp(0.45 * u[6] + 0.35 * u[5], 0.0, 1.0),
    });

    // Inject authentic M0 disruptions when crisis shock triggers physical cascades
    if (t === 5 || t === 12) {
      if (u[1] >= 0.10) {
        enqueueDisruption(m0, {
          tick: m0.tick + 1,
          kind: 'wildfire',
          x: m0.plots[0]?.x ?? 40,
          z: m0.plots[0]?.z ?? 40,
          radiusM: 42,
          severity: clamp(0.5 + u[1] * 0.5, 0.3, 1.0),
        });
      }
      if (u[2] >= 0.14) {
        const gran = m0.hubs.find((h) => h.kind === HubKind.Granary) || m0.hubs[0];
        const bak = m0.hubs.find((h) => h.kind === HubKind.BakeryHearth) || m0.hubs[1] || gran;
        enqueueDisruption(m0, {
          tick: m0.tick + 1,
          kind: 'crater',
          x: (gran.x + bak.x) * 0.5,
          z: (gran.z + bak.z) * 0.5,
          radiusM: 25,
          severity: clamp(0.45 + u[2] * 0.55, 0.3, 1.0),
        });
      }
      if (u[3] >= 0.18) {
        const gran = m0.hubs.find((h) => h.kind === HubKind.Granary) || m0.hubs[0];
        enqueueDisruption(m0, {
          tick: m0.tick + 1,
          kind: 'breach',
          x: gran.x,
          z: gran.z,
          radiusM: 25,
          severity: clamp(0.45 + u[3] * 0.55, 0.3, 1.0),
        });
      }
    }

    // 3 fixed 30 Hz ticks per crisis step -> smooth, genuine M0 trajectory
    for (let s = 0; s < 3; s++) {
      stepRegion(m0, sig);
    }

    const pRow = new Array(7);
    const sRow = new Array(7);
    for (let k = 0; k < ALL_COMMODITIES.length; k++) {
      const cid = ALL_COMMODITIES[k];
      pRow[k] = getMarketPrice(m0.market, cid) / getBasePrice(cid);
      sRow[k] = getMarketScarcity(m0.market, cid);
    }
    priceMatrix.push(pRow);
    scarcityMatrix.push(sRow);
    grainPriceRatio.push(pRow[CommodityKind.Grain]);
    moraleSeries.push(m0.morale);
    inflationSeries.push(m0.inflationIndex);
  }

  return { grainPriceRatio, moraleSeries, priceMatrix, scarcityMatrix, inflationSeries };
}

// ---------------------------------------------------------------------------
// DOM References & App State
// ---------------------------------------------------------------------------

const byId = (id) => document.getElementById(id);

const els = {
  topPearson: byId('top-pearson'),
  topNrmse: byId('top-nrmse'),
  topRegimePill: byId('top-regime-pill'),
  topEtw2: byId('top-etw2'),

  ctrlCrisisPeriod: byId('ctrl-crisis-period'),
  crisisList: byId('crisis-list'),
  ctrlModeTag: byId('ctrl-mode-tag'),
  modeBtns: Array.from(document.querySelectorAll('#mode-group [data-mode]')),

  btnSliceDefault: byId('btn-slice-default'),
  selectArchetype: byId('select-archetype'),
  ctrlSliceIdx: byId('ctrl-slice-idx'),
  monetaryBtns: Array.from(document.querySelectorAll('#monetary-group [data-monetary]')),
  toggleBlackswan: byId('toggle-blackswan'),
  valBlackswan: byId('val-blackswan'),

  ctrlShockNorm: byId('ctrl-shock-norm'),
  sliderShockScale: byId('slider-shock-scale'),
  valShockScale: byId('val-shock-scale'),
  sliderDebaseBoost: byId('slider-debase-boost'),
  valDebaseBoost: byId('val-debase-boost'),

  ctrlStepReadout: byId('ctrl-step-readout'),
  btnPlay: byId('btn-play'),
  btnStep: byId('btn-step'),
  btnReset: byId('btn-reset'),
  sliderStep: byId('slider-step'),
  valStep: byId('val-step'),

  ctrlEtw2Short: byId('ctrl-etw2-short'),
  readoutGrainAb: byId('readout-grain-ab'),
  readoutEmpGrain: byId('readout-emp-grain'),
  readoutMoraleCal: byId('readout-morale-cal'),
  btnExport: byId('btn-export-crisis'),
  exportStatus: byId('export-status'),

  chart1Title: byId('chart1-title'),
  chart1Provenance: byId('chart1-provenance'),
  chart2aSub: byId('chart2a-sub'),
  chart2bTitle: byId('chart2b-title'),
  shockStrip: byId('shock-strip'),

  canvasPrice: byId('chart-price'),
  canvasMorale: byId('chart-morale'),
  canvasCommodities: byId('chart-commodities'),
};

const app = {
  ready: false,
  assets: null,
  kernel: null,
  episodes: [],
  activeCrisisId: 'oil_grain_shock_1972_1975',
  mode: 'ab', // 'ab' | 'harvest' | 'm0'
  archetype: 4,
  monetary: 2,
  enableOutlierTail: false,
  shockScale: 1.0,
  debasementBoost: 0.0,
  stepIndex: 16,
  playing: false,
  playTimerMs: 0,
  rollout: null,
  lastExport: null,
};

// ---------------------------------------------------------------------------
// Rollout Computation (Harvest ETSC0001 + Black-Swan ±p95 Band + M0 Legacy)
// ---------------------------------------------------------------------------

function getActiveEpisode() {
  return app.episodes.find((e) => e.id === app.activeCrisisId) || app.episodes[0];
}

function recomputeRollout() {
  if (!app.ready || !app.kernel) return;
  const ep = getActiveEpisode();
  if (!ep) return;

  const sliceIdx = app.archetype * 3 + app.monetary;
  const baseShock = (ep.shock8 || [0.3, 0.05, 0.1, 0.1, 0.2, 0.1, 0.25, 0.3]).slice(0, 8);
  const shockOverride = baseShock.map((v, idx) => (idx === 5 ? clamp(v + app.debasementBoost, 0, 1) : v));

  // Execute canonical Pillar 5 crisis pulse via locked DistilledEconomyKernel.runCrisisEpisode
  const runRes = app.kernel.runCrisisEpisode(ep, {
    archetype: app.archetype,
    monetary: app.monetary,
    seed: DEFAULT_SEED,
    horizon: HORIZON,
    enableOutlierTail: app.enableOutlierTail,
    shockScale: app.shockScale,
    shockOverride,
  });

  const schedule = runRes.shockSchedule || buildCrisisShockSchedule(ep, app.shockScale, app.debasementBoost).schedule;
  const empGrain = ep.canonical30Step?.grainPriceRatio || new Array(HORIZON).fill(1.0);
  const empMorale = ep.canonical30Step?.moraleProxy || new Array(HORIZON).fill(0.85);
  let peakIdx = 12;
  let peakVal = -Infinity;
  for (let i = 0; i < HORIZON; i++) {
    if (empGrain[i] > peakVal) {
      peakVal = empGrain[i];
      peakIdx = i;
    }
  }

  // Re-step exact schedule once to capture per-step bit-exact ETW2 digests for scrubbing t=0..29
  app.kernel.reset(app.archetype, app.monetary, DEFAULT_SEED);

  const harvGrain = [];
  const harvGrainHi = [];
  const harvGrainLo = [];
  const harvMorale = [];
  const harvCaloric = [];
  const harvInflation = [];
  const harvPrices = [];
  const harvInv = [];
  const harvDigests = [];
  const harvCliffSev = [];

  const q99Grain = extractTailQuantile(app.assets.etsc, sliceIdx, 3, 2);
  const q95Grain = extractTailQuantile(app.assets.etsc, sliceIdx, 2, 2);
  const q50Grain = extractTailQuantile(app.assets.etsc, sliceIdx, 1, 2);

  for (let t = 0; t < HORIZON; t++) {
    const u = schedule[t];
    let normSq = 0;
    for (let k = 0; k < 8; k++) normSq += u[k] * u[k];
    const shockNorm = Math.sqrt(normSq / 8.0);

    const stObj = app.kernel.step(u, { enableOutlierTail: app.enableOutlierTail });
    const st16 = extractState16(stObj);
    const digest = extractDigest(app.kernel.computeEtw2Digest());

    const prices = new Array(7);
    const inv = new Array(7);
    let inflSum = 0;
    for (let d = 0; d < 7; d++) {
      prices[d] = Math.exp(st16[d]);
      inv[d] = st16[7 + d];
      inflSum += prices[d];
    }

    const gLog = st16[2];
    const gRatio = prices[2];
    const bandScale = shockNorm > 0.04 ? Math.max(0.42, shockNorm * 1.45) : 0.0;
    const tailHi = Math.max(q95Grain, q99Grain * 0.72, 0.16);
    const tailLo = Math.max(q50Grain, 0.08);
    const hiRatio = clamp(Math.exp(gLog + tailHi * bandScale), 0.35, 6.0);
    const loRatio = clamp(Math.exp(gLog - 0.55 * tailLo * bandScale), 0.35, 6.0);

    harvPrices.push(prices);
    harvInv.push(inv);
    harvGrain.push(gRatio);
    harvGrainHi.push(Math.max(gRatio, hiRatio));
    harvGrainLo.push(Math.min(gRatio, loRatio));
    harvCaloric.push(st16[14]);
    harvMorale.push(st16[15]);
    harvInflation.push(inflSum / 7.0);
    harvDigests.push(digest);
    harvCliffSev.push(Number.isFinite(stObj.cliffSeverity) ? stObj.cliffSeverity : sampleCliffSeverity(app.assets.etsc, sliceIdx, shockNorm, clamp(t / 30, 0, 1)));
  }

  // Real M0 Legacy rollout on exact same crisis shock schedule
  const m0 = runM0LegacyRollout(schedule);

  const pearsonGrain = runRes.fit?.grainPearsonR ?? computePearsonR(harvGrain, empGrain);
  const nrmseGrain = runRes.fit?.grainNrmse ?? computeNrmse(harvGrain, empGrain);
  const m0Pearson = computePearsonR(m0.grainPriceRatio, empGrain);
  const m0Nrmse = computeNrmse(m0.grainPriceRatio, empGrain);

  app.rollout = {
    episode: ep,
    sliceIdx,
    peakIdx,
    schedule,
    empGrain,
    empMorale,
    harvGrain,
    harvGrainHi,
    harvGrainLo,
    harvMorale,
    harvCaloric,
    harvInflation,
    harvPrices,
    harvInv,
    harvDigests,
    harvCliffSev,
    m0,
    metrics: {
      pearsonR: pearsonGrain,
      nrmse: nrmseGrain,
      jointPearsonR: runRes.fit?.pearsonR ?? pearsonGrain,
      m0PearsonR: m0Pearson,
      m0Nrmse,
    },
  };
}

// ---------------------------------------------------------------------------
// High-DPI Canvas Helpers
// ---------------------------------------------------------------------------

function prepCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(10, Math.floor(rect.width));
  const h = Math.max(10, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function getDateLabel(ep, t) {
  const dates = ep?.empiricalDates;
  if (!Array.isArray(dates) || dates.length === 0) return `step ${t}`;
  const idx = Math.round((t / (HORIZON - 1)) * (dates.length - 1));
  return dates[clamp(idx, 0, dates.length - 1)] || `step ${t}`;
}

// ---------------------------------------------------------------------------
// Chart 1: Grain / Scarcity Price Ratio P/P0 (Empirical vs Harvest vs M0)
// ---------------------------------------------------------------------------

function drawPriceChart() {
  if (!app.rollout || !els.canvasPrice) return;
  const { ctx, w, h } = prepCanvas(els.canvasPrice);
  const r = app.rollout;
  const tCur = app.stepIndex;

  const pad = { l: 46, r: 18, t: 18, b: 26 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const showHarv = app.mode === 'ab' || app.mode === 'harvest';
  const showM0 = app.mode === 'ab' || app.mode === 'm0';

  let yMax = 2.0;
  for (let i = 0; i < HORIZON; i++) {
    yMax = Math.max(yMax, r.empGrain[i]);
    if (showHarv) yMax = Math.max(yMax, r.harvGrainHi[i], r.harvGrain[i]);
    if (showM0) yMax = Math.max(yMax, r.m0.grainPriceRatio[i]);
  }
  yMax = Math.min(6.2, Math.ceil((yMax * 1.12) * 2) / 2);
  const yMin = 0.5;

  const xOf = (t) => pad.l + (t / (HORIZON - 1)) * pw;
  const yOf = (v) => pad.t + (1 - (clamp(v, yMin, yMax) - yMin) / (yMax - yMin)) * ph;

  // Gridlines
  ctx.lineWidth = 1;
  ctx.font = '10px ui-monospace, monospace';
  const yTicks = 5;
  for (let i = 0; i <= yTicks; i++) {
    const val = yMin + ((yMax - yMin) * i) / yTicks;
    const y = yOf(val);
    ctx.strokeStyle = Math.abs(val - 1.0) < 0.08
      ? 'rgba(148, 163, 184, 0.34)'
      : 'rgba(148, 163, 184, 0.11)';
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${val.toFixed(1)}×`, pad.l - 6, y);
  }

  // Baseline 1.0× reference line
  const yBase = yOf(1.0);
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.beginPath();
  ctx.moveTo(pad.l, yBase);
  ctx.lineTo(pad.l + pw, yBase);
  ctx.stroke();
  ctx.restore();

  // X ticks + empirical dates (edge-aligned so t=0 and t=29 never clip)
  const xStops = [0, 7, 14, 21, 29];
  ctx.textBaseline = 'top';
  for (const ts of xStops) {
    const x = xOf(ts);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + ph);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.textAlign = ts === 0 ? 'left' : (ts === 29 ? 'right' : 'center');
    ctx.fillText(`t=${ts} (${getDateLabel(r.episode, ts)})`, x, pad.t + ph + 7);
  }

  // Shaded ±p95 Black-Swan Envelope around Harvest curve
  if (showHarv) {
    ctx.fillStyle = app.enableOutlierTail
      ? 'rgba(244, 63, 94, 0.24)'
      : 'rgba(245, 158, 11, 0.20)';
    ctx.beginPath();
    for (let t = 0; t < HORIZON; t++) {
      const x = xOf(t);
      const y = yOf(r.harvGrainHi[t]);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let t = HORIZON - 1; t >= 0; t--) {
      ctx.lineTo(xOf(t), yOf(r.harvGrainLo[t]));
    }
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = app.enableOutlierTail ? 'rgba(244, 63, 94, 0.55)' : 'rgba(245, 158, 11, 0.48)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let t = 0; t < HORIZON; t++) {
      const x = xOf(t);
      const y = yOf(r.harvGrainHi[t]);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // M0 Legacy Curve (cool slate-blue)
  if (showM0) {
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let t = 0; t < HORIZON; t++) {
      const x = xOf(t);
      const y = yOf(r.m0.grainPriceRatio[t]);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Empirical Ground Truth (crisp gold/white dashed)
  ctx.save();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  for (let t = 0; t < HORIZON; t++) {
    const x = xOf(t);
    const y = yOf(r.empGrain[t]);
    if (t === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Harvest Matmul ETSC0001 Curve (colored segment-by-segment by scarcity severity)
  if (showHarv) {
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let t = 0; t < HORIZON - 1; t++) {
      const v0 = r.harvGrain[t];
      const v1 = r.harvGrain[t + 1];
      const mid = (v0 + v1) * 0.5;
      ctx.strokeStyle = mid >= 2.5 ? '#f43f5e' : (mid >= 1.55 ? '#f59e0b' : '#34d399');
      ctx.beginPath();
      ctx.moveTo(xOf(t), yOf(v0));
      ctx.lineTo(xOf(t + 1), yOf(v1));
      ctx.stroke();
    }
  }

  // Playhead Cursor at tCur
  const xCur = xOf(tCur);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(xCur, pad.t);
  ctx.lineTo(xCur, pad.t + ph);
  ctx.stroke();

  const drawDot = (val, color) => {
    const y = yOf(val);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(xCur, y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#09111b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };

  drawDot(r.empGrain[tCur], '#fef08a');
  if (showM0) drawDot(r.m0.grainPriceRatio[tCur], '#60a5fa');
  if (showHarv) drawDot(r.harvGrain[tCur], '#34d399');

  // Inline Playhead Pill (no overlap with cursor)
  const pillText = `t=${tCur} (${getDateLabel(r.episode, tCur)})  Emp ${r.empGrain[tCur].toFixed(2)}×`
    + (showHarv ? `  Harv ${r.harvGrain[tCur].toFixed(2)}×` : '')
    + (showM0 ? `  M0 ${r.m0.grainPriceRatio[tCur].toFixed(2)}×` : '');
  ctx.font = '600 10px ui-monospace, monospace';
  const tw = ctx.measureText(pillText).width + 14;
  const px = clamp(xCur - tw * 0.5, pad.l + 4, pad.l + pw - tw - 4);
  const py = pad.t + 3;
  ctx.fillStyle = 'rgba(7, 12, 22, 0.90)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(px, py, tw, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f1f5f9';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, px + 7, py + 9.5);
}

// ---------------------------------------------------------------------------
// Chart 2A: Settlement Morale (0..1) & Caloric Reserve (0..1.5)
// ---------------------------------------------------------------------------

function drawMoraleChart() {
  if (!app.rollout || !els.canvasMorale) return;
  const { ctx, w, h } = prepCanvas(els.canvasMorale);
  const r = app.rollout;
  const tCur = app.stepIndex;

  const pad = { l: 38, r: 36, t: 14, b: 22 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const xOf = (t) => pad.l + (t / (HORIZON - 1)) * pw;
  const yMor = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;
  const yCal = (v) => pad.t + (1 - clamp(v, 0, 1.5) / 1.5) * ph;

  // Threshold bands (Stress 0.45, Unrest 0.25)
  ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
  ctx.fillRect(pad.l, yMor(0.25), pw, yMor(0) - yMor(0.25));
  ctx.fillStyle = 'rgba(245, 158, 11, 0.06)';
  ctx.fillRect(pad.l, yMor(0.45), pw, yMor(0.25) - yMor(0.45));

  ctx.font = '9.5px ui-monospace, monospace';
  const yStops = [0, 0.25, 0.5, 0.75, 1.0];
  for (const v of yStops) {
    const y = yMor(v);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(v * 100)}%`, pad.l - 5, y);

    ctx.fillStyle = '#a78bfa';
    ctx.textAlign = 'left';
    ctx.fillText((v * 1.5).toFixed(2), pad.l + pw + 5, y);
  }

  // Stress / Unrest dashed labels
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.40)';
  ctx.beginPath();
  ctx.moveTo(pad.l, yMor(0.45));
  ctx.lineTo(pad.l + pw, yMor(0.45));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
  ctx.beginPath();
  ctx.moveTo(pad.l, yMor(0.25));
  ctx.lineTo(pad.l + pw, yMor(0.25));
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(253, 164, 175, 0.72)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Unrest <25%', pad.l + 4, yMor(0.25) - 2);

  const showHarv = app.mode === 'ab' || app.mode === 'harvest';
  const showM0 = app.mode === 'ab' || app.mode === 'm0';

  // M0 Morale
  if (showM0) {
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let t = 0; t < HORIZON; t++) {
      const x = xOf(t);
      const y = yMor(r.m0.moraleSeries[t]);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Empirical Morale Proxy
  ctx.save();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.7;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  for (let t = 0; t < HORIZON; t++) {
    const x = xOf(t);
    const y = yMor(r.empMorale[t]);
    if (t === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Harvest Caloric Reserve (violet) + Settlement Morale (emerald/rose)
  if (showHarv) {
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let t = 0; t < HORIZON; t++) {
      const x = xOf(t);
      const y = yCal(r.harvCaloric[t]);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.lineWidth = 2.4;
    for (let t = 0; t < HORIZON - 1; t++) {
      const m = (r.harvMorale[t] + r.harvMorale[t + 1]) * 0.5;
      ctx.strokeStyle = m < 0.30 ? '#f43f5e' : (m < 0.55 ? '#f59e0b' : '#34d399');
      ctx.beginPath();
      ctx.moveTo(xOf(t), yMor(r.harvMorale[t]));
      ctx.lineTo(xOf(t + 1), yMor(r.harvMorale[t + 1]));
      ctx.stroke();
    }
  }

  // X ticks
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const ts of [0, 10, 20, 29]) {
    ctx.fillText(`t=${ts}`, xOf(ts), pad.t + ph + 5);
  }

  // Synchronized Playhead
  const xCur = xOf(tCur);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.60)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(xCur, pad.t);
  ctx.lineTo(xCur, pad.t + ph);
  ctx.stroke();

  if (showHarv) {
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(xCur, yMor(r.harvMorale[tCur]), 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a78bfa';
    ctx.beginPath();
    ctx.arc(xCur, yCal(r.harvCaloric[tCur]), 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// Chart 2B: 7-Commodity Cross-Spillover Bars at Playhead t
// ---------------------------------------------------------------------------

function drawCommoditiesChart() {
  if (!app.rollout || !els.canvasCommodities) return;
  const { ctx, w, h } = prepCanvas(els.canvasCommodities);
  const r = app.rollout;
  const tCur = app.stepIndex;

  const hPrices = r.harvPrices[tCur];
  const hInv = r.harvInv[tCur];
  const mPrices = r.m0.priceMatrix[tCur];

  const pad = { l: 64, r: 58, t: 10, b: 14 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);
  const rowH = ph / 7;

  let maxRatio = 2.4;
  for (let i = 0; i < 7; i++) {
    maxRatio = Math.max(maxRatio, hPrices[i], mPrices[i]);
  }
  maxRatio = Math.min(6.0, Math.ceil(maxRatio * 2) / 2);

  const xOf = (val) => pad.l + (clamp(val, 0, maxRatio) / maxRatio) * pw;

  // 1.0x equilibrium reference line
  const xEq = xOf(1.0);
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.beginPath();
  ctx.moveTo(xEq, pad.t);
  ctx.lineTo(xEq, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  const showHarv = app.mode === 'ab' || app.mode === 'harvest';
  const showM0 = app.mode === 'ab' || app.mode === 'm0';

  // Spillover bracket annotations (Grain->Flour->Rations, Iron->Ammo)
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
  ctx.lineWidth = 1.3;
  const yGrain = pad.t + 2.5 * rowH;
  const yRations = pad.t + 4.5 * rowH;
  ctx.beginPath();
  ctx.moveTo(6, yGrain);
  ctx.lineTo(3, yGrain);
  ctx.lineTo(3, yRations);
  ctx.lineTo(6, yRations);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
  const yIron = pad.t + 5.5 * rowH;
  const yAmmo = pad.t + 6.5 * rowH;
  ctx.beginPath();
  ctx.moveTo(6, yIron);
  ctx.lineTo(3, yIron);
  ctx.lineTo(3, yAmmo);
  ctx.lineTo(6, yAmmo);
  ctx.stroke();

  ctx.font = '600 10px ui-monospace, monospace';
  for (let i = 0; i < 7; i++) {
    const yMid = pad.t + (i + 0.5) * rowH;
    const barH = Math.max(5, Math.min(9, rowH * 0.34));

    // Row label
    ctx.fillStyle = (i === 2 || i === 4) ? '#fef3c7' : '#cbd5e1';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(getCommodityName(i), pad.l - 7, yMid);

    // Track
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(pad.l, yMid - barH, pw, barH * 2);

    // Harvest bar (top half or full)
    if (showHarv) {
      const hp = hPrices[i];
      const hw = Math.max(2, xOf(hp) - pad.l);
      ctx.fillStyle = hp >= 2.2 ? '#f43f5e' : (hp >= 1.4 ? '#f59e0b' : '#34d399');
      ctx.fillRect(pad.l, showM0 ? (yMid - barH) : (yMid - barH * 0.7), hw, showM0 ? barH - 1 : barH * 1.4);
    }

    // M0 Legacy bar (bottom half)
    if (showM0) {
      const mp = mPrices[i];
      const mw = Math.max(2, xOf(mp) - pad.l);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(pad.l, showHarv ? (yMid + 1) : (yMid - barH * 0.7), mw, showHarv ? barH - 1 : barH * 1.4);
    }

    // Right value readout: Harvest P/P0 + Inv%
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    const shownP = showHarv ? hPrices[i] : mPrices[i];
    const invPct = Math.round(clamp(hInv[i], 0, 2) * 100);
    ctx.fillText(`${shownP.toFixed(2)}×`, pad.l + pw + 5, yMid - (rowH > 22 ? 4 : 0));
    if (rowH > 22) {
      ctx.fillStyle = invPct < 65 ? '#fda4af' : '#64748b';
      ctx.font = '9px ui-monospace, monospace';
      ctx.fillText(`inv ${invPct}%`, pad.l + pw + 5, yMid + 7);
      ctx.font = '600 10px ui-monospace, monospace';
    }
  }
}

// ---------------------------------------------------------------------------
// DOM Synchronization & Rendering
// ---------------------------------------------------------------------------

function buildCrisisListDom() {
  if (!els.crisisList) return;
  els.crisisList.textContent = '';
  for (const ep of app.episodes) {
    const meta = CRISIS_META[ep.id] || { shortLabel: ep.title.slice(0, 26) };
    const empG = ep.canonical30Step?.grainPriceRatio || [1];
    const peak = Math.max(...empG);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'crisis-item';
    btn.dataset.crisisId = ep.id;
    btn.setAttribute('role', 'option');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'crisis-name';
    nameSpan.textContent = meta.shortLabel;

    const peakSpan = document.createElement('span');
    peakSpan.className = 'crisis-peak';
    peakSpan.textContent = `${peak.toFixed(2)}×`;

    btn.appendChild(nameSpan);
    btn.appendChild(peakSpan);
    btn.addEventListener('click', () => selectCrisis(ep.id, true));
    els.crisisList.appendChild(btn);
  }
}

function renderShockStrip() {
  if (!els.shockStrip || !app.rollout) return;
  const u = app.rollout.schedule[app.stepIndex];
  els.shockStrip.textContent = '';
  for (let k = 0; k < 8; k++) {
    const val = u[k];
    const chip = document.createElement('span');
    chip.className = 'shock-chip' + (val >= 0.55 ? ' crit' : (val >= 0.25 ? ' hot' : ''));
    chip.appendChild(document.createTextNode(`${SHOCK_SHORT_NAMES[k]} `));
    const strong = document.createElement('strong');
    strong.textContent = `${Math.round(val * 100)}%`;
    chip.appendChild(strong);
    els.shockStrip.appendChild(chip);
  }
}

function syncUi() {
  if (!app.rollout) return;
  const r = app.rollout;
  const t = app.stepIndex;
  const ep = r.episode;
  const digest = r.harvDigests[t];
  const cliffSev = r.harvCliffSev[t];
  const bandIdx = extractBandIndex(classifyCliffBand(cliffSev), cliffSev);
  const bandLabel = extractBandLabel(bandIdx);

  // Top bar telemetry
  if (els.topPearson) els.topPearson.textContent = r.metrics.pearsonR.toFixed(3);
  if (els.topNrmse) els.topNrmse.textContent = r.metrics.nrmse.toFixed(3);
  if (els.topRegimePill) {
    els.topRegimePill.textContent = bandLabel;
    els.topRegimePill.className = `regime-pill band-${bandIdx}`;
  }
  if (els.topEtw2) els.topEtw2.textContent = digest.crc32Hex.toUpperCase();

  // Crisis list active highlight
  if (els.crisisList) {
    for (const btn of els.crisisList.children) {
      const active = btn.dataset.crisisId === app.activeCrisisId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }
  if (els.ctrlCrisisPeriod) els.ctrlCrisisPeriod.textContent = ep.period || '';

  // Mode pills
  for (const btn of els.modeBtns) {
    const active = btn.dataset.mode === app.mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  if (els.ctrlModeTag) {
    els.ctrlModeTag.textContent = app.mode === 'ab' ? 'COMPARE A/B' : (app.mode === 'harvest' ? 'HARVEST' : 'M0 LEGACY');
  }

  // Slice controls
  if (els.selectArchetype) els.selectArchetype.value = String(app.archetype);
  if (els.ctrlSliceIdx) els.ctrlSliceIdx.textContent = `s=${r.sliceIdx}`;
  for (const btn of els.monetaryBtns) {
    const active = Number(btn.dataset.monetary) === app.monetary;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  if (els.toggleBlackswan) els.toggleBlackswan.checked = app.enableOutlierTail;
  if (els.valBlackswan) {
    els.valBlackswan.textContent = app.enableOutlierTail ? 'ON · 10% tail' : 'OFF · p95 band';
  }

  // Sliders
  if (els.sliderShockScale) els.sliderShockScale.value = String(app.shockScale);
  if (els.valShockScale) els.valShockScale.textContent = `${app.shockScale.toFixed(2)}×`;
  if (els.sliderDebaseBoost) els.sliderDebaseBoost.value = String(app.debasementBoost);
  if (els.valDebaseBoost) els.valDebaseBoost.textContent = `+${app.debasementBoost.toFixed(2)}`;

  const uCur = r.schedule[t];
  const uNorm = Math.sqrt(uCur.reduce((s, v) => s + v * v, 0) / 8.0);
  if (els.ctrlShockNorm) els.ctrlShockNorm.textContent = `‖u‖ ${uNorm.toFixed(2)}`;

  // Step & Playback
  if (els.btnPlay) els.btnPlay.textContent = app.playing ? 'Pause' : 'Play';
  if (els.sliderStep) els.sliderStep.value = String(t);
  if (els.valStep) els.valStep.textContent = `${t} / ${HORIZON - 1}`;
  if (els.ctrlStepReadout) els.ctrlStepReadout.textContent = `t=${t} · ${getDateLabel(ep, t)}`;

  // Inline telemetry strip right beside Export button
  if (els.ctrlEtw2Short) els.ctrlEtw2Short.textContent = `ETW2 ${digest.crc32Hex.toUpperCase()}`;
  if (els.readoutGrainAb) {
    els.readoutGrainAb.textContent = `${r.harvGrain[t].toFixed(2)}× / ${r.m0.grainPriceRatio[t].toFixed(2)}×`;
  }
  if (els.readoutEmpGrain) {
    els.readoutEmpGrain.textContent = `${r.empGrain[t].toFixed(2)}× (${r.metrics.pearsonR.toFixed(2)} / ${r.metrics.m0PearsonR.toFixed(2)})`;
  }
  if (els.readoutMoraleCal) {
    els.readoutMoraleCal.textContent = `${Math.round(r.harvMorale[t] * 100)}% / ${r.harvCaloric[t].toFixed(2)}`;
  }

  // Chart headers
  if (els.chart1Title) els.chart1Title.textContent = (CRISIS_META[ep.id]?.shortLabel || ep.title).toUpperCase();
  if (els.chart1Provenance) {
    const src = (ep.sourceDatasets || []).slice(0, 2).join(' · ');
    els.chart1Provenance.textContent = `${getArchetypeLabel(app.archetype)} · ${getMonetaryLabel(app.monetary)} · ${src}`;
  }
  if (els.chart2aSub) {
    els.chart2aSub.textContent = `t=${t} · ${Math.round(r.harvMorale[t] * 100)}% · Cal ${r.harvCaloric[t].toFixed(2)}`;
  }
  if (els.chart2bTitle) els.chart2bTitle.textContent = `7-COMMODITY @ t=${t}`;

  renderShockStrip();
  drawPriceChart();
  drawMoraleChart();
  drawCommoditiesChart();
}

// ---------------------------------------------------------------------------
// Actions & Snapshot Export
// ---------------------------------------------------------------------------

function selectCrisis(id, useDefaultSlice = true) {
  const found = app.episodes.find((e) => e.id === id);
  if (!found) return getPublicState();
  app.activeCrisisId = found.id;
  if (useDefaultSlice) {
    const meta = CRISIS_META[found.id];
    if (meta) {
      app.archetype = meta.defaultArch;
      app.monetary = meta.defaultMon;
    }
  }
  recomputeRollout();
  if (app.rollout) {
    app.stepIndex = clamp(app.rollout.peakIdx, 0, HORIZON - 1);
  }
  syncUi();
  return getPublicState();
}

function setMode(mode) {
  const m = String(mode || '').toLowerCase();
  if (m === 'ab' || m === 'harvest' || m === 'm0') {
    app.mode = m;
    syncUi();
  }
  return getPublicState();
}

function stepPlayhead(n = 1) {
  const delta = Number.isFinite(Number(n)) ? Math.trunc(Number(n)) : 1;
  app.stepIndex = (app.stepIndex + delta) % HORIZON;
  if (app.stepIndex < 0) app.stepIndex += HORIZON;
  syncUi();
  return getPublicState();
}

function resetLab() {
  app.playing = false;
  app.shockScale = 1.0;
  app.debasementBoost = 0.0;
  app.enableOutlierTail = false;
  const meta = CRISIS_META[app.activeCrisisId];
  if (meta) {
    app.archetype = meta.defaultArch;
    app.monetary = meta.defaultMon;
  }
  recomputeRollout();
  app.stepIndex = app.rollout ? clamp(app.rollout.peakIdx, 0, HORIZON - 1) : 0;
  if (els.exportStatus) {
    els.exportStatus.classList.remove('confirmed');
    els.exportStatus.textContent = 'Ready · Offline CrisisSnapshot.v1 JSON';
  }
  syncUi();
  return getPublicState();
}

function buildCrisisSnapshot() {
  const r = app.rollout;
  const t = app.stepIndex;
  const digest = r.harvDigests[t];
  return {
    schema: 'CrisisSnapshot.v1',
    crisis_id: r.episode.id,
    crisis_title: r.episode.title,
    period: r.episode.period,
    mode: app.mode,
    step_index: t,
    archetype_index: app.archetype,
    archetype: getArchetypeLabel(app.archetype),
    monetary_index: app.monetary,
    monetary_regime: getMonetaryLabel(app.monetary),
    slice_index: r.sliceIdx,
    enable_outlier_tail: app.enableOutlierTail,
    shock_scale: app.shockScale,
    debasement_boost: app.debasementBoost,
    etw2_crc32_hex: digest.crc32Hex,
    etw2_sha256_hex: digest.sha256Hex,
    fit_metrics: r.metrics,
    current_step: {
      shock8: r.schedule[t],
      empirical_grain_ratio: r.empGrain[t],
      harvest_grain_ratio: r.harvGrain[t],
      m0_grain_ratio: r.m0.grainPriceRatio[t],
      harvest_morale: r.harvMorale[t],
      harvest_caloric_reserve: r.harvCaloric[t],
      m0_morale: r.m0.moraleSeries[t],
      harvest_commodity_ratios: r.harvPrices[t],
      m0_commodity_ratios: r.m0.priceMatrix[t],
    },
    series_30: {
      empirical_grain: r.empGrain,
      harvest_grain: r.harvGrain,
      m0_grain: r.m0.grainPriceRatio,
      harvest_morale: r.harvMorale,
      harvest_caloric: r.harvCaloric,
    },
  };
}

function exportSnapshot() {
  if (!app.rollout) return null;
  const snap = buildCrisisSnapshot();
  app.lastExport = snap;
  const json = `${JSON.stringify(snap, null, 2)}\n`;
  const filename = `ecotwin-crisis-${snap.crisis_id}-t${snap.step_index}-${snap.etw2_crc32_hex}.json`;

  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Non-fatal in headless environments
  }

  if (els.exportStatus) {
    els.exportStatus.classList.add('confirmed');
    els.exportStatus.textContent = `Exported ${filename} (${json.length} B)`;
  }
  return snap;
}

function getPublicState() {
  const r = app.rollout;
  const t = app.stepIndex;
  return {
    ready: app.ready,
    crisisId: app.activeCrisisId,
    crisisCount: app.episodes.length,
    mode: app.mode,
    archetype: app.archetype,
    monetary: app.monetary,
    sliceIndex: app.archetype * 3 + app.monetary,
    enableOutlierTail: app.enableOutlierTail,
    shockScale: app.shockScale,
    debasementBoost: app.debasementBoost,
    stepIndex: t,
    playing: app.playing,
    etw2: r ? r.harvDigests[t] : null,
    metrics: r ? r.metrics : null,
    currentGrain: r ? {
      empirical: r.empGrain[t],
      harvest: r.harvGrain[t],
      m0: r.m0.grainPriceRatio[t],
    } : null,
    lastExport: app.lastExport,
  };
}

// ---------------------------------------------------------------------------
// Canvas Interactive Scrubbing
// ---------------------------------------------------------------------------

function attachCanvasScrubber(canvas, padL, padR) {
  if (!canvas) return;
  let dragging = false;
  const scrubFromClientX = (clientX) => {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const pw = Math.max(10, rect.width - padL - padR);
    const norm = clamp((x - padL) / pw, 0, 1);
    const nextStep = Math.round(norm * (HORIZON - 1));
    if (nextStep !== app.stepIndex) {
      app.stepIndex = nextStep;
      syncUi();
    }
  };
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    app.playing = false;
    canvas.setPointerCapture?.(e.pointerId);
    scrubFromClientX(e.clientX);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging) scrubFromClientX(e.clientX);
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointercancel', () => { dragging = false; });
}

// ---------------------------------------------------------------------------
// Event Wiring & Boot
// ---------------------------------------------------------------------------

function wireEvents() {
  for (const btn of els.modeBtns) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  }

  if (els.selectArchetype) {
    els.selectArchetype.addEventListener('change', () => {
      app.archetype = clamp(Number(els.selectArchetype.value) || 0, 0, 4);
      recomputeRollout();
      syncUi();
    });
  }

  for (const btn of els.monetaryBtns) {
    btn.addEventListener('click', () => {
      app.monetary = clamp(Number(btn.dataset.monetary) || 0, 0, 2);
      recomputeRollout();
      syncUi();
    });
  }

  if (els.btnSliceDefault) {
    els.btnSliceDefault.addEventListener('click', () => {
      const meta = CRISIS_META[app.activeCrisisId];
      if (meta) {
        app.archetype = meta.defaultArch;
        app.monetary = meta.defaultMon;
        recomputeRollout();
        syncUi();
      }
    });
  }

  if (els.toggleBlackswan) {
    els.toggleBlackswan.addEventListener('change', () => {
      app.enableOutlierTail = Boolean(els.toggleBlackswan.checked);
      recomputeRollout();
      syncUi();
    });
  }

  if (els.sliderShockScale) {
    els.sliderShockScale.addEventListener('input', () => {
      app.shockScale = clamp(Number(els.sliderShockScale.value) || 1.0, 0.25, 2.0);
      recomputeRollout();
      syncUi();
    });
  }

  if (els.sliderDebaseBoost) {
    els.sliderDebaseBoost.addEventListener('input', () => {
      app.debasementBoost = clamp(Number(els.sliderDebaseBoost.value) || 0.0, 0.0, 1.0);
      recomputeRollout();
      syncUi();
    });
  }

  if (els.btnPlay) {
    els.btnPlay.addEventListener('click', () => {
      app.playing = !app.playing;
      syncUi();
    });
  }

  if (els.btnStep) {
    els.btnStep.addEventListener('click', () => {
      app.playing = false;
      stepPlayhead(1);
    });
  }

  if (els.btnReset) {
    els.btnReset.addEventListener('click', () => resetLab());
  }

  if (els.sliderStep) {
    els.sliderStep.addEventListener('input', () => {
      app.playing = false;
      app.stepIndex = clamp(Math.round(Number(els.sliderStep.value) || 0), 0, HORIZON - 1);
      syncUi();
    });
  }

  if (els.btnExport) {
    els.btnExport.addEventListener('click', () => exportSnapshot());
  }

  attachCanvasScrubber(els.canvasPrice, 46, 18);
  attachCanvasScrubber(els.canvasMorale, 38, 36);

  window.addEventListener('resize', () => {
    if (app.ready) syncUi();
  });
}

let lastRafMs = performance.now();
function loop(nowMs) {
  const dt = Math.min(100, Math.max(0, nowMs - lastRafMs));
  lastRafMs = nowMs;
  if (app.ready && app.playing) {
    app.playTimerMs += dt;
    if (app.playTimerMs >= 160) {
      app.playTimerMs = 0;
      app.stepIndex = (app.stepIndex + 1) % HORIZON;
      syncUi();
    }
  }
  requestAnimationFrame(loop);
}

// Expose Playwright Verification Hook
window.__ecotwinCrisisLab = Object.freeze({
  getState: () => getPublicState(),
  selectCrisis: (id) => selectCrisis(id, true),
  setMode: (mode) => setMode(mode),
  step: (n = 1) => stepPlayhead(n),
  reset: () => resetLab(),
  exportSnapshot: () => exportSnapshot(),
});

async function boot() {
  wireEvents();
  const assets = await loadHarvestAssets('./assets/harvest');
  app.assets = assets;
  app.episodes = assets.crises?.episodes || [];
  app.kernel = new DistilledEconomyKernel(assets.etsc, assets.etlg);
  app.ready = true;

  buildCrisisListDom();
  const firstId = app.episodes.find((e) => e.id === 'oil_grain_shock_1972_1975')?.id
    || app.episodes[0]?.id
    || 'dust_bowl_1930_1936';
  selectCrisis(firstId, true);
  requestAnimationFrame(loop);
}

boot().catch((err) => {
  if (els.chart1Provenance) {
    els.chart1Provenance.textContent = `Load error: ${err?.message || err}`;
  }
  console.error('CrisisLab boot error:', err);
});
