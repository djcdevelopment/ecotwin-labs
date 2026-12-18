/**
 * EcoTwin — Terrain-Friction, Trade-Gravity & Stability Phase-Cliff Lab (web/cliff-lab.html).
 * Imports ONLY the locked Section 2.5 API from ./harvestKernel.js.
 * Renders:
 *   Panel A: Interactive 32x32 Inferno stability phase-cliff heatmap + 0.75/1.50/2.25 contours
 *   Panel B: ETLG0001 anisotropic Speed vs Slope (Wagon/PackTrain/RiverBarge) + Crater Detour gauge
 *   Panel C: Live 30-step ETSC0001 probe rollout + 5-hub SVD trade-gravity flow network
 */

import {
  ARCHETYPES,
  MONETARY_REGIMES,
  TRANSPORT_MODES,
  WEATHER_REGIMES,
  HUBS,
  CLIFF_BANDS,
  DistilledEconomyKernel,
  sampleFriction,
  sampleCraterDetour,
  sampleChokepointCollapse,
  computeGravityMatrix,
  sampleCliffSeverity,
  classifyCliffBand,
  loadHarvestAssets,
} from './harvestKernel.js';

// ---------------------------------------------------------------------------
// Constants & Perceptual Inferno Colormap LUT
// ---------------------------------------------------------------------------

const BAND_LABELS = Object.freeze(['RESILIENT', 'STRESS', 'HOARDING SPIRAL', 'COLLAPSE']);
const HUB_FALLBACK = Object.freeze(['Sawmill', 'Quarry', 'Granary', 'BakeryHearth', 'Armory']);
const HUB_SHORT = Object.freeze(['SAW', 'QRY', 'GRN', 'BAK', 'ARM']);
const MODE_COLORS = Object.freeze(['#f59e0b', '#34d399', '#38bdf8']);
const MODE_NAMES = Object.freeze(['Wagon', 'PackTrain', 'RiverBarge']);
const WEATHER_NAMES = Object.freeze(['Dry', 'RainMud', 'Snowpack', 'StormFlood']);
const ARCH_TERRAIN_ANCHORS = Object.freeze([
  { slope: 16.0, elev: 263 },   // NordicFjord
  { slope: 3.0, elev: 165 },    // RiverBreadbasket
  { slope: 21.0, elev: 1520 },  // HighlandTimberOre
  { slope: 11.0, elev: 623 },   // WartimeSiege
  { slope: 2.0, elev: 12 },     // MercantileCrossroads
]);

const INFERNO_STOPS = [
  [0.00, [4, 5, 16]],
  [0.14, [31, 12, 72]],
  [0.28, [85, 15, 109]],
  [0.44, [136, 34, 106]],
  [0.58, [186, 54, 85]],
  [0.72, [227, 89, 51]],
  [0.86, [249, 142, 9]],
  [1.00, [252, 245, 164]],
];

const INFERNO_LUT = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const t = i / 255;
  let lo = INFERNO_STOPS[0];
  let hi = INFERNO_STOPS[INFERNO_STOPS.length - 1];
  for (let s = 0; s < INFERNO_STOPS.length - 1; s++) {
    if (t >= INFERNO_STOPS[s][0] && t <= INFERNO_STOPS[s + 1][0]) {
      lo = INFERNO_STOPS[s];
      hi = INFERNO_STOPS[s + 1];
      break;
    }
  }
  const f = (hi[0] - lo[0]) > 1e-6 ? (t - lo[0]) / (hi[0] - lo[0]) : 0;
  INFERNO_LUT[i * 3 + 0] = Math.round(lo[1][0] + (hi[1][0] - lo[1][0]) * f);
  INFERNO_LUT[i * 3 + 1] = Math.round(lo[1][1] + (hi[1][1] - lo[1][1]) * f);
  INFERNO_LUT[i * 3 + 2] = Math.round(lo[1][2] + (hi[1][2] - lo[1][2]) * f);
}

const DEFAULT_SEED = 20261216;
const HORIZON = 30;
const GRID_N = 32;

// ---------------------------------------------------------------------------
// Defensive Adapters for Locked Charter 2.5 Return Shapes
// ---------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function getArchetypeLabel(idx) {
  if (Array.isArray(ARCHETYPES) && ARCHETYPES[idx]) {
    const a = ARCHETYPES[idx];
    return typeof a === 'string' ? a : (a.label || a.name || a.id || `Arch ${idx}`);
  }
  return ['NordicFjord', 'RiverBreadbasket', 'HighlandTimberOre', 'WartimeSiege', 'MercantileCrossroads'][idx] || `Arch ${idx}`;
}

function getMonetaryLabel(idx) {
  if (Array.isArray(MONETARY_REGIMES) && MONETARY_REGIMES[idx]) {
    const m = MONETARY_REGIMES[idx];
    return typeof m === 'string' ? m : (m.label || m.name || m.id || `Mon ${idx}`);
  }
  return ['Barter', 'SilverCoinage', 'CreditDebasement'][idx] || `Mon ${idx}`;
}

function getTransportLabel(idx) {
  if (Array.isArray(TRANSPORT_MODES) && TRANSPORT_MODES[idx]) {
    const t = TRANSPORT_MODES[idx];
    return typeof t === 'string' ? t : (t.label || t.name || t.id || MODE_NAMES[idx]);
  }
  return MODE_NAMES[idx] || `Mode ${idx}`;
}

function getWeatherLabel(idx) {
  if (Array.isArray(WEATHER_REGIMES) && WEATHER_REGIMES[idx]) {
    const w = WEATHER_REGIMES[idx];
    return typeof w === 'string' ? w : (w.label || w.name || w.id || WEATHER_NAMES[idx]);
  }
  return WEATHER_NAMES[idx] || `Weather ${idx}`;
}

function getHubName(idx) {
  if (Array.isArray(HUBS) && HUBS[idx]) {
    const h = HUBS[idx];
    return typeof h === 'string' ? h : (h.name || h.id || HUB_FALLBACK[idx]);
  }
  return HUB_FALLBACK[idx] || `Hub ${idx}`;
}

function extractCraterPair(res) {
  if (Array.isArray(res) || ArrayBuffer.isView(res)) {
    return {
      speedMult: Number.isFinite(res[0]) ? res[0] : 1.0,
      attrition: Number.isFinite(res[1]) ? res[1] : 0.0,
    };
  }
  if (res && typeof res === 'object') {
    const speedMult = res.detourSpeedMult ?? res.speedMult ?? res.speed ?? 1.0;
    const attrition = res.cargoAttrition ?? res.attrition ?? res.loss ?? 0.0;
    return {
      speedMult: Number.isFinite(speedMult) ? speedMult : 1.0,
      attrition: Number.isFinite(attrition) ? attrition : 0.0,
    };
  }
  return { speedMult: 1.0, attrition: 0.0 };
}

function extractGravity5x5(raw) {
  const mat = Array.from({ length: 5 }, () => new Float32Array(5));
  if (!raw) return mat;
  if (raw.length === 5 && (Array.isArray(raw[0]) || ArrayBuffer.isView(raw[0]))) {
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        mat[i][j] = Number.isFinite(raw[i][j]) ? Math.max(0, raw[i][j]) : 0;
      }
    }
    return mat;
  }
  if (raw.length >= 25) {
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        const v = raw[i * 5 + j];
        mat[i][j] = Number.isFinite(v) ? Math.max(0, v) : 0;
      }
    }
  }
  return mat;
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
  }
  if (st.inventories && st.inventories.length >= 7) {
    for (let i = 0; i < 7; i++) out[7 + i] = st.inventories[i];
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

// ---------------------------------------------------------------------------
// DOM References & App State
// ---------------------------------------------------------------------------

const byId = (id) => document.getElementById(id);

const els = {
  topCollapsePct: byId('top-collapse-pct'),
  topRegimePill: byId('top-regime-pill'),
  topEtw2: byId('top-etw2'),

  ctrlSliceTag: byId('ctrl-slice-tag'),
  archBtns: Array.from(document.querySelectorAll('#arch-group [data-arch]')),
  monetaryBtns: Array.from(document.querySelectorAll('#monetary-group [data-monetary]')),
  btnArchTerrain: byId('btn-arch-terrain'),
  transportBtns: Array.from(document.querySelectorAll('#transport-group [data-mode]')),
  weatherBtns: Array.from(document.querySelectorAll('#weather-group [data-weather]')),

  ctrlProbeCoord: byId('ctrl-probe-coord'),
  sliderIntensity: byId('slider-intensity'),
  valIntensity: byId('val-intensity'),
  sliderCompound: byId('slider-compound'),
  valCompound: byId('val-compound'),
  sliderSlope: byId('slider-slope'),
  valSlope: byId('val-slope'),
  sliderElev: byId('slider-elev'),
  valElev: byId('val-elev'),
  sliderCrater: byId('slider-crater'),
  valCrater: byId('val-crater'),

  ctrlEtw2Short: byId('ctrl-etw2-short'),
  readoutSpeed: byId('readout-speed'),
  readoutCrater: byId('readout-crater'),
  readoutChokepoint: byId('readout-chokepoint'),
  readoutCliff: byId('readout-cliff'),

  btnExport: byId('btn-export-cliff'),
  exportStatus: byId('export-status'),

  panelASub: byId('panelA-sub'),
  panelAKpi: byId('panelA-kpi'),
  panelBSub: byId('panelB-sub'),
  panelC1Sub: byId('panelC1-sub'),
  panelC2Sub: byId('panelC2-sub'),
  panelC2Eff: byId('panelC2-eff'),

  canvasCliff: byId('canvas-cliff-map'),
  canvasLogistics: byId('canvas-logistics'),
  canvasRollout: byId('canvas-rollout'),
  canvasGravity: byId('canvas-gravity'),
};

const app = {
  ready: false,
  assets: null,
  kernel: null,
  archetype: 0,
  monetary: 1,
  transportMode: 0,
  weather: 0,
  shockIntensity: 0.52,
  compoundStress: 0.44,
  slopeDeg: 12.0,
  elevM: 350,
  craterSev: 0.55,
  cliffCache: new Map(), // sliceIndex -> { grid32, collapsePct, hoardPct, bitmapCanvas }
  derived: null,
  lastExport: null,
  heatmapPlotBox: { l: 44, r: 58, t: 14, b: 28 },
};

// ---------------------------------------------------------------------------
// 32x32 Stability Cliff Cache + Per-Slice Collapse KPI + Offscreen Bitmap
// ---------------------------------------------------------------------------

function getSliceCliffData(sliceIdx) {
  if (app.cliffCache.has(sliceIdx)) return app.cliffCache.get(sliceIdx);
  const grid = new Float32Array(GRID_N * GRID_N);
  let collapseCnt = 0;
  let hoardCnt = 0;

  for (let iy = 0; iy < GRID_N; iy++) {
    const yNorm = iy / (GRID_N - 1);
    for (let ix = 0; ix < GRID_N; ix++) {
      const xNorm = ix / (GRID_N - 1);
      const sev = sampleCliffSeverity(app.assets.etsc, sliceIdx, xNorm, yNorm);
      grid[iy * GRID_N + ix] = sev;
      if (sev >= 2.25) collapseCnt++;
      else if (sev >= 1.50) hoardCnt++;
    }
  }

  // Pre-render smooth 96x96 Inferno bitmap for ultra-fast 60 Hz interactive crosshair scrubbing
  const res = 96;
  const off = document.createElement('canvas');
  off.width = res;
  off.height = res;
  const octx = off.getContext('2d');
  const img = octx.createImageData(res, res);
  const data = img.data;

  for (let py = 0; py < res; py++) {
    // py=0 is top -> compoundStress=1.0, py=res-1 is bottom -> compoundStress=0.0
    const yNorm = 1 - py / (res - 1);
    for (let px = 0; px < res; px++) {
      const xNorm = px / (res - 1);
      const sev = sampleCliffSeverity(app.assets.etsc, sliceIdx, xNorm, yNorm);
      const lutIdx = clamp(Math.round((sev / 3.0) * 255), 0, 255) * 3;
      const idx = (py * res + px) * 4;
      data[idx + 0] = INFERNO_LUT[lutIdx + 0];
      data[idx + 1] = INFERNO_LUT[lutIdx + 1];
      data[idx + 2] = INFERNO_LUT[lutIdx + 2];
      data[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);

  const entry = {
    grid,
    collapsePct: (collapseCnt / (GRID_N * GRID_N)) * 100,
    hoardPct: (hoardCnt / (GRID_N * GRID_N)) * 100,
    bitmap: off,
  };
  app.cliffCache.set(sliceIdx, entry);
  return entry;
}

// ---------------------------------------------------------------------------
// Live Recompute (Logistics + Cliff + 30-Step Rollout + Gravity Matrix + ETW2)
// ---------------------------------------------------------------------------

function recomputeAll() {
  if (!app.ready || !app.kernel) return;
  const { etsc, etlg } = app.assets;
  const sliceIdx = app.archetype * 3 + app.monetary;
  const sliceData = getSliceCliffData(sliceIdx);

  const cliffSeverity = sampleCliffSeverity(etsc, sliceIdx, app.shockIntensity, app.compoundStress);
  const bandIdx = extractBandIndex(classifyCliffBand(cliffSeverity), cliffSeverity);
  const bandLabel = extractBandLabel(bandIdx);

  const frictionSpeed = sampleFriction(etlg, app.transportMode, app.weather, app.slopeDeg, app.elevM);
  const crater = extractCraterPair(sampleCraterDetour(etlg, app.transportMode, app.weather, app.craterSev));
  const dryCraterAnchor = extractCraterPair(sampleCraterDetour(etlg, 0, 0, 0.55));
  const combinedSpeed = clamp(frictionSpeed * crater.speedMult, 0.01, 1.0);
  const chokepointCollapse = clamp(sampleChokepointCollapse(etlg, app.slopeDeg, app.craterSev), 0, 1);

  const gravity5x5 = extractGravity5x5(computeGravityMatrix(etlg, app.archetype));
  let totalGravityFlow = 0;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      if (i !== j) totalGravityFlow += gravity5x5[i][j];
    }
  }

  // Live 30-step ETSC0001 rollout from probed (shockIntensity, compoundStress) + active terrain stress
  const I = app.shockIntensity;
  const C = app.compoundStress;
  const logisticsDrag = clamp(1.0 - combinedSpeed, 0, 1);
  const weatherWinter = app.weather === 2 ? 0.65 : (app.weather === 3 ? 0.45 : (app.weather === 1 ? 0.22 : 0.06));
  const debaseBase = app.monetary === 2 ? 0.62 * C + 0.22 * I : (app.monetary === 1 ? 0.18 * C : 0.04 * C);

  const probeShockBase = [
    clamp(I * 0.85 + C * 0.25, 0, 1),                          // drought
    clamp(I * 0.42 * C, 0, 1),                                 // burnFrac
    clamp(app.craterSev * 0.72 + logisticsDrag * 0.35, 0, 1),  // craterLoad
    clamp(C * 0.68 + chokepointCollapse * 0.25, 0, 1),         // breachLoad
    clamp(weatherWinter * (0.4 + 0.6 * C), 0, 1),              // winterSev
    clamp(debaseBase, 0, 1),                                   // debasement
    clamp(0.18 + C * 0.65, 0, 1),                              // popPressure
    clamp(I * 0.78 + C * 0.22, 0, 1),                          // yieldShock
  ];

  app.kernel.reset(app.archetype, app.monetary, DEFAULT_SEED);
  const grain30 = [];
  const rations30 = [];
  const morale30 = [];
  const inflation30 = [];

  for (let t = 0; t < HORIZON; t++) {
    // Sharp shock onset + sticky plateau rollout so tipping-point regime is unmistakable
    const ramp = t === 0 ? 0.15 : (t < 8 ? (0.15 + 0.85 * (t / 7)) : Math.max(0.32 + 0.48 * C, Math.exp(-(t - 7) / 14)));
    const u = probeShockBase.map((v) => clamp(v * ramp, 0, 1));
    const stepRes = app.kernel.step(u, {
      enableOutlierTail: false,
      mode: app.transportMode,
      weather: app.weather,
      slopeDeg: app.slopeDeg,
      elevM: app.elevM,
    });
    const stObj = stepRes && (stepRes.state16 || stepRes.state || stepRes.logPrices)
      ? stepRes
      : app.kernel.getState();
    const st16 = extractState16(stObj);

    grain30.push(Math.exp(st16[2]));
    rations30.push(Math.exp(st16[4]));
    morale30.push(st16[15]);
    let inf = 0;
    for (let d = 0; d < 7; d++) inf += Math.exp(st16[d]);
    inflation30.push(inf / 7.0);
  }

  const etw2 = extractDigest(app.kernel.computeEtw2Digest());

  app.derived = {
    sliceIdx,
    sliceData,
    cliffSeverity,
    bandIdx,
    bandLabel,
    frictionSpeed,
    crater,
    dryCraterAnchor,
    combinedSpeed,
    chokepointCollapse,
    gravity5x5,
    totalGravityFlow,
    probeShockBase,
    grain30,
    rations30,
    morale30,
    inflation30,
    etw2,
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

// Marching-Squares Contour Isolines for threshold level on 32x32 grid
function drawContourLevel(ctx, grid, level, plotL, plotT, plotW, plotH, strokeStyle, lineWidth, dashed = false) {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  if (dashed) ctx.setLineDash([4, 3]);
  ctx.beginPath();

  const dx = plotW / (GRID_N - 1);
  const dy = plotH / (GRID_N - 1);

  const interp = (v0, v1) => {
    const denom = v1 - v0;
    return Math.abs(denom) < 1e-6 ? 0.5 : clamp((level - v0) / denom, 0, 1);
  };

  for (let iy = 0; iy < GRID_N - 1; iy++) {
    for (let ix = 0; ix < GRID_N - 1; ix++) {
      // Corners: bl(ix,iy), br(ix+1,iy), tr(ix+1,iy+1), tl(ix,iy+1)
      const v0 = grid[iy * GRID_N + ix];
      const v1 = grid[iy * GRID_N + (ix + 1)];
      const v2 = grid[(iy + 1) * GRID_N + (ix + 1)];
      const v3 = grid[(iy + 1) * GRID_N + ix];

      const b0 = v0 >= level ? 1 : 0;
      const b1 = v1 >= level ? 2 : 0;
      const b2 = v2 >= level ? 4 : 0;
      const b3 = v3 >= level ? 8 : 0;
      const code = b0 | b1 | b2 | b3;
      if (code === 0 || code === 15) continue;

      const x0 = plotL + ix * dx;
      const x1 = plotL + (ix + 1) * dx;
      // iy=0 at bottom -> plotT + plotH
      const y0 = plotT + plotH - iy * dy;
      const y1 = plotT + plotH - (iy + 1) * dy;

      const pts = [];
      if (b0 !== (b1 >> 1)) pts.push([x0 + interp(v0, v1) * dx, y0]);
      if ((b1 >> 1) !== (b2 >> 2)) pts.push([x1, y0 + interp(v1, v2) * (y1 - y0)]);
      if ((b2 >> 2) !== (b3 >> 3)) pts.push([x1 + interp(v2, v3) * (x0 - x1), y1]);
      if ((b3 >> 3) !== b0) pts.push([x0, y1 + interp(v3, v0) * (y0 - y1)]);

      if (pts.length >= 2) {
        ctx.moveTo(pts[0][0], pts[0][1]);
        ctx.lineTo(pts[1][0], pts[1][1]);
        if (pts.length === 4) {
          ctx.moveTo(pts[2][0], pts[2][1]);
          ctx.lineTo(pts[3][0], pts[3][1]);
        }
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Panel A (Hero): Interactive 32x32 Inferno Stability Phase-Cliff Heatmap
// ---------------------------------------------------------------------------

function drawCliffHeatmap() {
  if (!app.derived || !els.canvasCliff) return;
  const { ctx, w, h } = prepCanvas(els.canvasCliff);
  const d = app.derived;

  const pad = { l: 44, r: 58, t: 12, b: 28 };
  app.heatmapPlotBox = pad;
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  // Draw pre-rendered smooth Inferno bitmap
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(d.sliceData.bitmap, pad.l, pad.t, pw, ph);

  // Crisp Marching-Squares Contour Isolines at 0.75 / 1.50 / 2.25
  drawContourLevel(ctx, d.sliceData.grid, 0.75, pad.l, pad.t, pw, ph, 'rgba(52, 211, 153, 0.90)', 1.35, true);
  drawContourLevel(ctx, d.sliceData.grid, 1.50, pad.l, pad.t, pw, ph, 'rgba(253, 224, 71, 0.92)', 1.6, false);
  drawContourLevel(ctx, d.sliceData.grid, 2.25, pad.l, pad.t, pw, ph, 'rgba(255, 255, 255, 0.96)', 2.1, false);

  // Frame border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.40)';
  ctx.lineWidth = 1;
  ctx.strokeRect(pad.l, pad.t, pw, ph);

  // Axis ticks & labels
  ctx.font = '9.5px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  const stops = [0, 0.25, 0.5, 0.75, 1.0];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const s of stops) {
    ctx.fillText(s.toFixed(2), pad.l + s * pw, pad.t + ph + 4);
  }
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('Shock Intensity →', pad.l + pw * 0.5, pad.t + ph + 16);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#94a3b8';
  for (const s of stops) {
    ctx.fillText(s.toFixed(2), pad.l - 5, pad.t + (1 - s) * ph);
  }
  ctx.save();
  ctx.translate(11, pad.t + ph * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('Compound Stress →', 0, 0);
  ctx.restore();

  // Right-side Inferno Colorbar (0.0 .. 3.0) with 0.75 / 1.50 / 2.25 band ticks
  const cbX = pad.l + pw + 10;
  const cbW = 11;
  for (let py = 0; py < ph; py++) {
    const t = 1 - py / Math.max(1, ph - 1);
    const idx = clamp(Math.round(t * 255), 0, 255) * 3;
    ctx.fillStyle = `rgb(${INFERNO_LUT[idx]},${INFERNO_LUT[idx + 1]},${INFERNO_LUT[idx + 2]})`;
    ctx.fillRect(cbX, pad.t + py, cbW, 1.5);
  }
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.strokeRect(cbX, pad.t, cbW, ph);

  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const [val, lbl, col] of [[2.25, '2.25', '#fecdd3'], [1.50, '1.50', '#fde68a'], [0.75, '0.75', '#a7f3d0']]) {
    const y = pad.t + (1 - val / 3.0) * ph;
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.moveTo(cbX, y);
    ctx.lineTo(cbX + cbW + 3, y);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.fillText(lbl, cbX + cbW + 5, y);
  }

  // Interactive Crosshair Probe
  const px = pad.l + app.shockIntensity * pw;
  const py = pad.t + (1 - app.compoundStress) * ph;

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(px, pad.t);
  ctx.lineTo(px, pad.t + ph);
  ctx.moveTo(pad.l, py);
  ctx.lineTo(pad.l + pw, py);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#09111b';
  ctx.beginPath();
  ctx.arc(px, py, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(px, py, 2.3, 0, Math.PI * 2);
  ctx.fill();

  // Floating Probe Pill
  const badge = `sev ${d.cliffSeverity.toFixed(2)} · ${d.bandLabel}`;
  ctx.font = '700 9.5px ui-monospace, monospace';
  const bw = ctx.measureText(badge).width + 12;
  const bx = clamp(px + 10 > pad.l + pw - bw ? px - bw - 10 : px + 10, pad.l + 4, pad.l + pw - bw - 4);
  const by = clamp(py - 22 < pad.t + 4 ? py + 10 : py - 24, pad.t + 4, pad.t + ph - 22);
  ctx.fillStyle = 'rgba(6, 11, 21, 0.90)';
  ctx.strokeStyle = d.bandIdx === 3 ? '#f43f5e' : (d.bandIdx === 2 ? '#f97316' : (d.bandIdx === 1 ? '#f59e0b' : '#34d399'));
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, bx + 6, by + 9.5);
}

// ---------------------------------------------------------------------------
// Panel B: ETLG0001 Anisotropic Speed vs Slope + Crater Detour & Attrition Gauge
// ---------------------------------------------------------------------------

function drawLogisticsPanel() {
  if (!app.derived || !els.canvasLogistics) return;
  const { ctx, w, h } = prepCanvas(els.canvasLogistics);
  const { etlg } = app.assets;
  const d = app.derived;

  // Split vertically: Top 62% = Speed vs Slope (0..35°), Bottom 38% = Crater Detour & Attrition
  const splitY = Math.round(h * 0.61);

  // --- Upper Chart: Speed vs Slope ---
  const pad = { l: 42, r: 16, t: 12, b: 22 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(24, splitY - pad.t - pad.b);

  const xSlope = (deg) => pad.l + (clamp(deg, 0, 35) / 35) * pw;
  const ySpd = (v) => pad.t + (1 - clamp(v, 0, 1.05) / 1.05) * ph;

  ctx.font = '9.5px ui-monospace, monospace';
  for (const v of [0, 0.25, 0.5, 0.75, 1.0]) {
    const y = ySpd(v);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${v.toFixed(2)}×`, pad.l - 5, y);
  }

  for (const deg of [0, 4, 12, 20, 28, 35]) {
    const x = xSlope(deg);
    ctx.strokeStyle = (deg === 4 || deg === 12) ? 'rgba(245, 158, 11, 0.18)' : 'rgba(148, 163, 184, 0.08)';
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + ph);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${deg}°`, x, pad.t + ph + 4);
  }

  // Subtle physical cliff callouts
  ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Rapids >4°', xSlope(4.4), pad.t + 2);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
  ctx.fillText('Herzog ~12°', xSlope(12.4), pad.t + 2);

  // Plot all 3 transport modes simultaneously
  for (let m = 0; m < 3; m++) {
    const isActive = m === app.transportMode;
    ctx.strokeStyle = MODE_COLORS[m];
    ctx.globalAlpha = isActive ? 1.0 : 0.42;
    ctx.lineWidth = isActive ? 2.6 : 1.4;
    ctx.beginPath();
    for (let i = 0; i <= 35; i++) {
      const spd = sampleFriction(etlg, m, app.weather, i, app.elevM);
      const x = xSlope(i);
      const y = ySpd(spd);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  // Vertical probe at active slopeDeg
  const xs = xSlope(app.slopeDeg);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.62)';
  ctx.lineWidth = 1.15;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(xs, pad.t);
  ctx.lineTo(xs, pad.t + ph);
  ctx.stroke();
  ctx.setLineDash([]);

  const ys = ySpd(d.frictionSpeed);
  ctx.fillStyle = MODE_COLORS[app.transportMode];
  ctx.beginPath();
  ctx.arc(xs, ys, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09111b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // --- Divider ---
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(10, splitY);
  ctx.lineTo(w - 10, splitY);
  ctx.stroke();

  // --- Lower Section: Crater Detour Curve (Dry 0.55x Anchor vs Active Weather) + Attrition Bar ---
  const gTop = splitY + 14;
  const gBot = h - 18;
  const gh = Math.max(18, gBot - gTop);
  const gLeft = 42;
  const gRight = Math.max(gLeft + 60, w - 134);
  const gw = gRight - gLeft;

  const xCr = (c) => gLeft + clamp(c, 0, 1) * gw;
  const yCr = (v) => gTop + (1 - clamp(v, 0, 1.02) / 1.02) * gh;

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 8.8px ui-sans-serif, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('CRATER DETOUR SPEED (DRY 0.55× ANCHOR VS WEATHER)', gLeft, splitY + 3);

  // Horizontal 0.55x dry anchor guide
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
  ctx.beginPath();
  ctx.moveTo(gLeft, yCr(0.55));
  ctx.lineTo(gLeft + gw, yCr(0.55));
  ctx.stroke();
  ctx.restore();

  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = '#a7f3d0';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('0.55×', gLeft - 4, yCr(0.55));
  ctx.fillStyle = '#64748b';
  ctx.fillText('1.0×', gLeft - 4, yCr(1.0));
  ctx.fillText('0.0×', gLeft - 4, yCr(0.0));

  // Dry reference curve (dashed emerald)
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const c = i / 20;
    const p = extractCraterPair(sampleCraterDetour(etlg, app.transportMode, 0, c));
    const x = xCr(c);
    const y = yCr(p.speedMult);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Active weather crater detour curve (bold amber/rose)
  ctx.strokeStyle = app.weather === 0 ? '#f59e0b' : '#f43f5e';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const c = i / 20;
    const p = extractCraterPair(sampleCraterDetour(etlg, app.transportMode, app.weather, c));
    const x = xCr(c);
    const y = yCr(p.speedMult);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Active crater marker
  const xc = xCr(app.craterSev);
  const yc = yCr(d.crater.speedMult);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(xc, yc, 4.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('Crater 0.0', gLeft, gBot + 4);
  ctx.textAlign = 'center';
  ctx.fillText(`sev=${app.craterSev.toFixed(2)}`, clamp(xc, gLeft + 56, gLeft + gw - 26), gBot + 4);
  ctx.textAlign = 'right';
  ctx.fillText('1.0', gLeft + gw, gBot + 4);

  // Right-side Compact Attrition + Chokepoint Gauges
  const gx = gRight + 14;
  const gaugeW = Math.max(70, w - gx - 10);
  const drawMiniBar = (yPos, label, pct, valStr, color) => {
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(label, gx, yPos);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'right';
    ctx.fillText(valStr, gx + gaugeW, yPos);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(gx, yPos + 12, gaugeW, 7);
    ctx.fillStyle = color;
    ctx.fillRect(gx, yPos + 12, gaugeW * clamp(pct, 0, 1), 7);
  };

  const halfG = Math.max(24, gh * 0.5);
  drawMiniBar(
    gTop,
    'ATTRITION',
    d.crater.attrition / 0.35,
    `${(d.crater.attrition * 100).toFixed(1)}%`,
    d.crater.attrition >= 0.15 ? '#f43f5e' : '#f59e0b'
  );
  drawMiniBar(
    gTop + halfG + 2,
    'CHOKE COLLAPSE',
    d.chokepointCollapse,
    `${Math.round(d.chokepointCollapse * 100)}%`,
    d.chokepointCollapse >= 0.65 ? '#f43f5e' : (d.chokepointCollapse >= 0.35 ? '#f59e0b' : '#34d399')
  );
}

// ---------------------------------------------------------------------------
// Panel C1: Live 30-Step ETSC0001 Probe Rollout (Grain, Rations, Morale)
// ---------------------------------------------------------------------------

function drawRolloutChart() {
  if (!app.derived || !els.canvasRollout) return;
  const { ctx, w, h } = prepCanvas(els.canvasRollout);
  const d = app.derived;

  const pad = { l: 42, r: 36, t: 12, b: 22 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  let yMax = 2.5;
  for (let t = 0; t < HORIZON; t++) {
    yMax = Math.max(yMax, d.grain30[t], d.rations30[t]);
  }
  yMax = Math.min(6.2, Math.ceil((yMax * 1.1) * 2) / 2);
  const yMin = 0.5;

  const xOf = (t) => pad.l + (t / (HORIZON - 1)) * pw;
  const yPrice = (v) => pad.t + (1 - (clamp(v, yMin, yMax) - yMin) / (yMax - yMin)) * ph;
  const yMor = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;

  ctx.font = '9.5px ui-monospace, monospace';
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const pVal = yMin + (yMax - yMin) * frac;
    const y = yPrice(pVal);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${pVal.toFixed(1)}×`, pad.l - 5, y);

    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(frac * 100)}%`, pad.l + pw + 5, y);
  }

  // 1.0x price baseline
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
  ctx.beginPath();
  ctx.moveTo(pad.l, yPrice(1.0));
  ctx.lineTo(pad.l + pw, yPrice(1.0));
  ctx.stroke();
  ctx.restore();

  const strokeSeries = (arr, yFn, color, lw) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let t = 0; t < HORIZON; t++) {
      const x = xOf(t);
      const y = yFn(arr[t]);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  strokeSeries(d.morale30, yMor, '#34d399', 2.0);
  strokeSeries(d.grain30, yPrice, '#f59e0b', 2.2);
  strokeSeries(d.rations30, yPrice, '#f43f5e', 2.2);

  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const ts of [0, 10, 20, 29]) {
    ctx.fillText(`t=${ts}`, xOf(ts), pad.t + ph + 5);
  }
}

// ---------------------------------------------------------------------------
// Panel C2: 5-Hub Trade-Gravity Flow Network (ETLG0001 SVD)
// ---------------------------------------------------------------------------

function drawGravityNetwork() {
  if (!app.derived || !els.canvasGravity) return;
  const { ctx, w, h } = prepCanvas(els.canvasGravity);
  const d = app.derived;
  const mat = d.gravity5x5;

  // Layout: Left ~60% = Pentagon Hub Flow Graph, Right ~40% = 5x5 Compact Gravity Matrix
  const graphW = Math.max(150, Math.floor(w * 0.59));
  const cx = graphW * 0.5;
  const cy = h * 0.52;
  const rad = Math.max(36, Math.min(graphW * 0.36, h * 0.36));

  const nodes = [];
  const hubColors = ['#c28546', '#94a3b8', '#eab308', '#f97316', '#f43f5e'];
  for (let i = 0; i < 5; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    nodes.push({
      x: cx + Math.cos(ang) * rad,
      y: cy + Math.sin(ang) * rad,
      name: getHubName(i),
      short: HUB_SHORT[i],
      color: hubColors[i],
    });
  }

  let maxEdge = 0.05;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      if (i !== j && mat[i][j] > maxEdge) maxEdge = mat[i][j];
    }
  }

  // Draw curved directed gravity flow edges modulated visually by combinedSpeed
  const speedScale = 0.35 + 0.65 * d.combinedSpeed;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      if (i === j) continue;
      const flow = mat[i][j];
      if (flow < maxEdge * 0.14) continue;

      const norm = clamp(flow / maxEdge, 0, 1);
      const a = nodes[i];
      const b = nodes[j];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const bend = 14 + norm * 8;
      const cpx = mx + nx * bend;
      const cpy = my + ny * bend;

      ctx.strokeStyle = d.combinedSpeed < 0.35
        ? `rgba(244, 63, 94, ${(0.22 + norm * 0.68).toFixed(2)})`
        : `rgba(52, 211, 153, ${(0.22 + norm * 0.72).toFixed(2)})`;
      ctx.lineWidth = (1.0 + norm * 3.8) * speedScale;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(cpx, cpy, b.x, b.y);
      ctx.stroke();

      // Arrowhead near 72% along curve
      const t = 0.72;
      const mt = 1 - t;
      const ax = mt * mt * a.x + 2 * mt * t * cpx + t * t * b.x;
      const ay = mt * mt * a.y + 2 * mt * t * cpy + t * t * b.y;
      const tx = 2 * mt * (cpx - a.x) + 2 * t * (b.x - cpx);
      const ty = 2 * mt * (cpy - a.y) + 2 * t * (b.y - cpy);
      const ang = Math.atan2(ty, tx);
      const sz = 4.2 + norm * 2.2;
      ctx.fillStyle = d.combinedSpeed < 0.35 ? '#fda4af' : '#6ee7b7';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - Math.cos(ang - 0.5) * sz, ay - Math.sin(ang - 0.5) * sz);
      ctx.lineTo(ax - Math.cos(ang + 0.5) * sz, ay - Math.sin(ang + 0.5) * sz);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Draw Hub Nodes
  for (let i = 0; i < 5; i++) {
    const n = nodes[i];
    ctx.fillStyle = '#09111b';
    ctx.beginPath();
    ctx.arc(n.x, n.y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = n.color;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n.short, n.x, n.y);
  }

  // Right-side Compact 5x5 Gravity Heat Matrix
  const mx0 = graphW + 24;
  const my0 = 24;
  const availW = Math.max(60, w - mx0 - 10);
  const availH = Math.max(60, h - my0 - 16);
  const cell = Math.max(12, Math.floor(Math.min(availW, availH) / 5));

  ctx.font = '700 8.5px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  for (let j = 0; j < 5; j++) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(HUB_SHORT[j], mx0 + j * cell + cell * 0.5, my0 - 3);
  }
  for (let i = 0; i < 5; i++) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(HUB_SHORT[i], mx0 - 4, my0 + i * cell + cell * 0.5);

    for (let j = 0; j < 5; j++) {
      const val = i === j ? 0 : mat[i][j];
      const norm = clamp(val / maxEdge, 0, 1);
      const cx0 = mx0 + j * cell;
      const cy0 = my0 + i * cell;
      ctx.fillStyle = i === j
        ? 'rgba(15, 23, 42, 0.55)'
        : `rgba(52, 211, 153, ${(0.08 + norm * 0.74).toFixed(2)})`;
      ctx.fillRect(cx0 + 1, cy0 + 1, cell - 2, cell - 2);

      if (i !== j && cell >= 18) {
        ctx.fillStyle = norm > 0.52 ? '#05101a' : '#cbd5e1';
        ctx.font = '600 8px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(val.toFixed(1), cx0 + cell * 0.5, cy0 + cell * 0.5);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// DOM Synchronization
// ---------------------------------------------------------------------------

function syncUi() {
  if (!app.derived) return;
  const d = app.derived;

  // Top bar
  if (els.topCollapsePct) els.topCollapsePct.textContent = `${d.sliceData.collapsePct.toFixed(1)}%`;
  if (els.topRegimePill) {
    els.topRegimePill.textContent = d.bandLabel;
    els.topRegimePill.className = `regime-pill band-${d.bandIdx}`;
  }
  if (els.topEtw2) els.topEtw2.textContent = d.etw2.crc32Hex.toUpperCase();

  // Slice pills
  if (els.ctrlSliceTag) els.ctrlSliceTag.textContent = `s=${d.sliceIdx}`;
  for (const btn of els.archBtns) {
    const active = Number(btn.dataset.arch) === app.archetype;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const btn of els.monetaryBtns) {
    const active = Number(btn.dataset.monetary) === app.monetary;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Logistics pills
  for (const btn of els.transportBtns) {
    const active = Number(btn.dataset.mode) === app.transportMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const btn of els.weatherBtns) {
    const active = Number(btn.dataset.weather) === app.weather;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Sliders
  if (els.ctrlProbeCoord) {
    els.ctrlProbeCoord.textContent = `${app.shockIntensity.toFixed(2)}, ${app.compoundStress.toFixed(2)}`;
  }
  if (els.sliderIntensity) els.sliderIntensity.value = String(app.shockIntensity);
  if (els.valIntensity) els.valIntensity.textContent = app.shockIntensity.toFixed(2);
  if (els.sliderCompound) els.sliderCompound.value = String(app.compoundStress);
  if (els.valCompound) els.valCompound.textContent = app.compoundStress.toFixed(2);
  if (els.sliderSlope) els.sliderSlope.value = String(app.slopeDeg);
  if (els.valSlope) els.valSlope.textContent = `${app.slopeDeg.toFixed(1)}°`;
  if (els.sliderElev) els.sliderElev.value = String(app.elevM);
  if (els.valElev) els.valElev.textContent = `${Math.round(app.elevM)} m`;
  if (els.sliderCrater) els.sliderCrater.value = String(app.craterSev);
  if (els.valCrater) els.valCrater.textContent = app.craterSev.toFixed(2);

  // Readout strip
  if (els.ctrlEtw2Short) els.ctrlEtw2Short.textContent = `ETW2 ${d.etw2.crc32Hex.toUpperCase()}`;
  if (els.readoutSpeed) {
    els.readoutSpeed.textContent = `${d.combinedSpeed.toFixed(2)}× (fric ${d.frictionSpeed.toFixed(2)}×)`;
    els.readoutSpeed.className = d.combinedSpeed < 0.30 ? 'rose' : (d.combinedSpeed < 0.58 ? 'amber' : 'emerald');
  }
  if (els.readoutCrater) {
    els.readoutCrater.textContent = `${d.crater.speedMult.toFixed(2)}× / ${(d.crater.attrition * 100).toFixed(1)}%`;
  }
  if (els.readoutChokepoint) {
    els.readoutChokepoint.textContent = `${(d.chokepointCollapse * 100).toFixed(1)}%`;
  }
  if (els.readoutCliff) {
    els.readoutCliff.textContent = `${d.cliffSeverity.toFixed(2)} · ${d.bandLabel}`;
  }

  // Panel headers
  if (els.panelASub) {
    els.panelASub.textContent = `${getArchetypeLabel(app.archetype)} · ${getMonetaryLabel(app.monetary)}`;
  }
  if (els.panelAKpi) {
    els.panelAKpi.textContent = `Collapse ${d.sliceData.collapsePct.toFixed(1)}% · Hoard ${d.sliceData.hoardPct.toFixed(1)}%`;
  }
  if (els.panelBSub) {
    const tag = app.weather === 0 ? `Dry ${d.dryCraterAnchor.speedMult.toFixed(2)}×` : getWeatherLabel(app.weather);
    els.panelBSub.textContent = `${getTransportLabel(app.transportMode)} · ${Math.round(app.elevM)}m · ${tag}`;
  }
  const peakGrain = Math.max(...d.grain30);
  const peakRat = Math.max(...d.rations30);
  const minMor = Math.min(...d.morale30);
  if (els.panelC1Sub) {
    els.panelC1Sub.textContent = `Grn ${peakGrain.toFixed(2)}× · Rat ${peakRat.toFixed(2)}× · Mor ${Math.round(minMor * 100)}%`;
  }
  if (els.panelC2Sub) {
    els.panelC2Sub.textContent = `${getArchetypeLabel(app.archetype)} · Base ${d.totalGravityFlow.toFixed(2)}`;
  }
  if (els.panelC2Eff) {
    els.panelC2Eff.textContent = `Eff ${(d.totalGravityFlow * d.combinedSpeed).toFixed(2)} (${Math.round(d.combinedSpeed * 100)}%)`;
  }

  drawCliffHeatmap();
  drawLogisticsPanel();
  drawRolloutChart();
  drawGravityNetwork();
}

// ---------------------------------------------------------------------------
// Public Controls & Snapshot Export
// ---------------------------------------------------------------------------

function setSlice(arch, mon) {
  app.archetype = clamp(Math.round(Number(arch) || 0), 0, 4);
  app.monetary = clamp(Math.round(Number(mon) || 0), 0, 2);
  recomputeAll();
  syncUi();
  return getPublicState();
}

function setLogistics(mode, weather, slope, elev, crater) {
  if (mode !== undefined) app.transportMode = clamp(Math.round(Number(mode) || 0), 0, 2);
  if (weather !== undefined) app.weather = clamp(Math.round(Number(weather) || 0), 0, 3);
  if (slope !== undefined) app.slopeDeg = clamp(Number(slope) || 0, 0, 35);
  if (elev !== undefined) app.elevM = clamp(Number(elev) || 0, 0, 3000);
  if (crater !== undefined) app.craterSev = clamp(Number(crater) || 0, 0, 1);
  recomputeAll();
  syncUi();
  return getPublicState();
}

function setProbe(intensity, compound) {
  app.shockIntensity = clamp(Number(intensity) || 0, 0, 1);
  app.compoundStress = clamp(Number(compound) || 0, 0, 1);
  recomputeAll();
  syncUi();
  return getPublicState();
}

function buildCliffSnapshot() {
  const d = app.derived;
  return {
    schema: 'CliffSnapshot.v1',
    archetype_index: app.archetype,
    archetype: getArchetypeLabel(app.archetype),
    monetary_index: app.monetary,
    monetary_regime: getMonetaryLabel(app.monetary),
    slice_index: d.sliceIdx,
    etw2_crc32_hex: d.etw2.crc32Hex,
    etw2_sha256_hex: d.etw2.sha256Hex,
    probe: {
      shock_intensity: app.shockIntensity,
      compound_stress: app.compoundStress,
      cliff_severity: d.cliffSeverity,
      stability_band_index: d.bandIdx,
      stability_band: d.bandLabel,
      slice_collapse_area_pct: Number(d.sliceData.collapsePct.toFixed(2)),
      slice_hoarding_area_pct: Number(d.sliceData.hoardPct.toFixed(2)),
    },
    logistics: {
      transport_mode: getTransportLabel(app.transportMode),
      weather_regime: getWeatherLabel(app.weather),
      slope_deg: app.slopeDeg,
      elevation_m: app.elevM,
      crater_severity: app.craterSev,
      friction_speed_mult: d.frictionSpeed,
      crater_detour_speed_mult: d.crater.speedMult,
      crater_cargo_attrition: d.crater.attrition,
      combined_speed_mult: d.combinedSpeed,
      chokepoint_collapse: d.chokepointCollapse,
      dry_crater_anchor_speed_mult: d.dryCraterAnchor.speedMult,
    },
    trade_gravity: {
      hubs: Array.from({ length: 5 }, (_, i) => getHubName(i)),
      total_flow: d.totalGravityFlow,
      effective_flow: d.totalGravityFlow * d.combinedSpeed,
      matrix_5x5: d.gravity5x5.map((row) => Array.from(row)),
    },
    rollout_30: {
      grain_price_ratio: d.grain30,
      rations_price_ratio: d.rations30,
      settlement_morale: d.morale30,
      inflation_index: d.inflation30,
    },
  };
}

function exportSnapshot() {
  if (!app.derived) return null;
  const snap = buildCliffSnapshot();
  app.lastExport = snap;
  const json = `${JSON.stringify(snap, null, 2)}\n`;
  const filename = `ecotwin-cliff-s${snap.slice_index}-${snap.etw2_crc32_hex}.json`;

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
  const d = app.derived;
  return {
    ready: app.ready,
    archetype: app.archetype,
    monetary: app.monetary,
    sliceIndex: app.archetype * 3 + app.monetary,
    transportMode: app.transportMode,
    weather: app.weather,
    slopeDeg: app.slopeDeg,
    elevM: app.elevM,
    craterSev: app.craterSev,
    shockIntensity: app.shockIntensity,
    compoundStress: app.compoundStress,
    cliffSeverity: d ? d.cliffSeverity : null,
    stabilityBand: d ? d.bandLabel : null,
    collapseAreaPct: d ? d.sliceData.collapsePct : null,
    combinedSpeedMult: d ? d.combinedSpeed : null,
    craterDetourSpeedMult: d ? d.crater.speedMult : null,
    cargoAttrition: d ? d.crater.attrition : null,
    chokepointCollapse: d ? d.chokepointCollapse : null,
    totalGravityFlow: d ? d.totalGravityFlow : null,
    etw2: d ? d.etw2 : null,
    lastExport: app.lastExport,
  };
}

// ---------------------------------------------------------------------------
// Interactive 32x32 Heatmap Probe Pointer Dragging & Event Wiring
// ---------------------------------------------------------------------------

function wireEvents() {
  for (const btn of els.archBtns) {
    btn.addEventListener('click', () => setSlice(Number(btn.dataset.arch), app.monetary));
  }
  for (const btn of els.monetaryBtns) {
    btn.addEventListener('click', () => setSlice(app.archetype, Number(btn.dataset.monetary)));
  }
  for (const btn of els.transportBtns) {
    btn.addEventListener('click', () => setLogistics(Number(btn.dataset.mode), app.weather, app.slopeDeg, app.elevM, app.craterSev));
  }
  for (const btn of els.weatherBtns) {
    btn.addEventListener('click', () => setLogistics(app.transportMode, Number(btn.dataset.weather), app.slopeDeg, app.elevM, app.craterSev));
  }

  if (els.btnArchTerrain) {
    els.btnArchTerrain.addEventListener('click', () => {
      const anchor = ARCH_TERRAIN_ANCHORS[app.archetype] || ARCH_TERRAIN_ANCHORS[0];
      setLogistics(app.transportMode, app.weather, anchor.slope, anchor.elev, app.craterSev);
    });
  }

  if (els.sliderIntensity) {
    els.sliderIntensity.addEventListener('input', () => setProbe(Number(els.sliderIntensity.value), app.compoundStress));
  }
  if (els.sliderCompound) {
    els.sliderCompound.addEventListener('input', () => setProbe(app.shockIntensity, Number(els.sliderCompound.value)));
  }
  if (els.sliderSlope) {
    els.sliderSlope.addEventListener('input', () => setLogistics(app.transportMode, app.weather, Number(els.sliderSlope.value), app.elevM, app.craterSev));
  }
  if (els.sliderElev) {
    els.sliderElev.addEventListener('input', () => setLogistics(app.transportMode, app.weather, app.slopeDeg, Number(els.sliderElev.value), app.craterSev));
  }
  if (els.sliderCrater) {
    els.sliderCrater.addEventListener('input', () => setLogistics(app.transportMode, app.weather, app.slopeDeg, app.elevM, Number(els.sliderCrater.value)));
  }

  if (els.btnExport) {
    els.btnExport.addEventListener('click', () => exportSnapshot());
  }

  // Click/drag probe directly on the 32x32 Inferno phase map
  if (els.canvasCliff) {
    let dragging = false;
    const updateFromPointer = (clientX, clientY) => {
      const rect = els.canvasCliff.getBoundingClientRect();
      const pad = app.heatmapPlotBox;
      const pw = Math.max(10, rect.width - pad.l - pad.r);
      const ph = Math.max(10, rect.height - pad.t - pad.b);
      const xNorm = clamp((clientX - rect.left - pad.l) / pw, 0, 1);
      const yNorm = clamp(1 - (clientY - rect.top - pad.t) / ph, 0, 1);
      setProbe(Number(xNorm.toFixed(2)), Number(yNorm.toFixed(2)));
    };
    els.canvasCliff.addEventListener('pointerdown', (e) => {
      dragging = true;
      els.canvasCliff.setPointerCapture?.(e.pointerId);
      updateFromPointer(e.clientX, e.clientY);
    });
    els.canvasCliff.addEventListener('pointermove', (e) => {
      if (dragging) updateFromPointer(e.clientX, e.clientY);
    });
    els.canvasCliff.addEventListener('pointerup', () => { dragging = false; });
    els.canvasCliff.addEventListener('pointercancel', () => { dragging = false; });
  }

  window.addEventListener('resize', () => {
    if (app.ready) syncUi();
  });
}

// Expose Playwright Verification Hook
window.__ecotwinCliffLab = Object.freeze({
  getState: () => getPublicState(),
  setSlice: (arch, mon) => setSlice(arch, mon),
  setLogistics: (mode, weather, slope, elev, crater) => setLogistics(mode, weather, slope, elev, crater),
  setProbe: (intensity, compound) => setProbe(intensity, compound),
  exportSnapshot: () => exportSnapshot(),
});

async function boot() {
  wireEvents();
  const assets = await loadHarvestAssets('./assets/harvest');
  app.assets = assets;
  app.kernel = new DistilledEconomyKernel(assets.etsc, assets.etlg);
  app.ready = true;
  recomputeAll();
  syncUi();
}

boot().catch((err) => {
  if (els.panelASub) {
    els.panelASub.textContent = `Load error: ${err?.message || err}`;
  }
  console.error('CliffLab boot error:', err);
});
