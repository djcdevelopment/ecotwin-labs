/**
 * EcoTwin — Phase 6b Strategic Trade Workbench Chart Renderers (ESM).
 * Pure Canvas 2D rendering for:
 *   - Counterfactual Ghost Timeline Sparkline (#canvas-ghost-timeline)
 *   - Selection-Driven Command Inspector (Regional / Edge / Node dynamic 2-chart views)
 *   - Atlas Read-Only 6-Panel Analytical Dashboard
 *
 * ZERO DOM mutation, ZERO unsafe HTML string injection, ZERO external dependencies.
 */

import {
  TRANSPORT_MODES_10_SHORT,
  sampleModalCostSpeed,
  sampleTransshipment,
  sampleScaleCliffSeverity,
} from './tradeNetworkKernel.js';

import {
  CLIMATE_ZONES,
  MONTH_NAMES,
  sampleInfluenceSpread,
  sampleEnvoyRecovery,
  sampleSeasonalTopology,
  sampleTollMonopolyLeverage,
} from './strategicNetworkKernel.js';

// ---------------------------------------------------------------------------
// Shared Constants & Helpers
// ---------------------------------------------------------------------------

export const MIN_DIST_KM = 5.0;
export const MAX_DIST_KM = 1200.0;
export const SMUGGLING_CLIFF = 1.85;
export const CREDIT_FREEZE_CLIFF = 0.42;
export const HORIZON = 30;

export const MODE_COLORS = Object.freeze([
  '#94a3b8', // 0 FootPorter
  '#2dd4bf', // 1 CanoePortage
  '#d97706', // 2 PackCaravan
  '#f59e0b', // 3 WagonRoad
  '#38bdf8', // 4 RiverBarge
  '#3b82f6', // 5 CoastalShip
  '#a78bfa', // 6 RailSpur
  '#fb7185', // 7 RailTrunk
  '#34d399', // 8 MotorHighway
  '#f472b6', // 9 BulkOceanicAir
]);

export const MONETARY_COLORS = Object.freeze([
  '#f59e0b', // 0 Barter (amber)
  '#38bdf8', // 1 SilverCoinage (cyan)
  '#facc15', // 2 CreditDebasement (gold)
]);

export const MONETARY_SHORT = Object.freeze(['Barter', 'Silver', 'Credit']);

const INFRA_PARETO_SPEC = Object.freeze([
  { key: 'RiverWharfCanal', label: 'Canal', color: '#38bdf8', modeIdx: 4 },
  { key: 'RailSpur', label: 'RailSpur', color: '#a78bfa', modeIdx: 6 },
  { key: 'RailTrunk', label: 'RailTrunk', color: '#fb7185', modeIdx: 7 },
  { key: 'MotorHighway', label: 'MotorHwy', color: '#34d399', modeIdx: 8 },
  { key: 'BulkPortTerminal', label: 'DeepPort', color: '#60a5fa', modeIdx: 5 },
]);

export function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export function distKmToNorm(km) {
  const safe = Math.max(Number(km) || MIN_DIST_KM, 1e-6);
  return clamp(
    (Math.log(safe) - Math.log(MIN_DIST_KM)) / Math.log(MAX_DIST_KM / MIN_DIST_KM),
    0.0,
    1.0
  );
}

export function slopeDegToNorm(deg) {
  return clamp((Number(deg) || 0.0) / 35.0, 0.0, 1.0);
}

export function prepCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(10, Math.floor(rect.width));
  const h = Math.max(10, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h, dpr };
}

function getModeShort(m) {
  return TRANSPORT_MODES_10_SHORT[m] || `M${m}`;
}

function drawPolyline(ctx, len, xFn, yFn, color, lw, dashed = false, alpha = 1.0) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.globalAlpha = alpha;
  if (dashed) ctx.setLineDash([4, 3]);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < len; i++) {
    const x = xFn(i);
    const y = yFn(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1. Counterfactual Ghost Timeline Sparkline (#canvas-ghost-timeline)
// ---------------------------------------------------------------------------

export function drawGhostTimelineSparkline(canvas, model) {
  if (!canvas || !model) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { liveRollout, ghostBranch, tick } = model;
  if (!liveRollout) return;

  const pad = { l: 10, r: 10, t: 14, b: 17 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(12, h - pad.t - pad.b);
  const count = liveRollout.spread.length; // 31 (t=0..30)

  let yMaxSpread = 2.5;
  for (let i = 0; i < count; i++) {
    yMaxSpread = Math.max(yMaxSpread, liveRollout.spread[i]);
    if (ghostBranch) yMaxSpread = Math.max(yMaxSpread, ghostBranch.spread[i]);
  }
  yMaxSpread = Math.min(6.0, Math.ceil(yMaxSpread * 2) / 2);

  const xOf = (t) => pad.l + (t / Math.max(1, count - 1)) * pw;
  const ySpr = (v) => pad.t + (1 - clamp((v - 0.8) / Math.max(0.4, yMaxSpread - 0.8), 0, 1)) * ph;
  const yTr = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;

  // Subtle horizontal reference lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, pad.t + ph * 0.5);
  ctx.lineTo(pad.l + pw, pad.t + ph * 0.5);
  ctx.stroke();

  // 1.85x Smuggling Cliff dashed mark
  const ySmug = ySpr(SMUGGLING_CLIFF);
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.34)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(pad.l, ySmug);
  ctx.lineTo(pad.l + pw, ySmug);
  ctx.stroke();
  ctx.restore();

  // Ghost divergence ribbon + translucent cyan ghost curves
  if (ghostBranch && ghostBranch.trust && ghostBranch.spread) {
    // Shaded divergence band between live & ghost trust
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = xOf(i);
      const y = yTr(liveRollout.effTrust[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = count - 1; i >= 0; i--) {
      ctx.lineTo(xOf(i), yTr(ghostBranch.effTrust[i]));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    drawPolyline(ctx, count, xOf, (i) => ySpr(ghostBranch.spread[i]), '#38bdf8', 1.6, true, 0.72);
    drawPolyline(ctx, count, xOf, (i) => yTr(ghostBranch.effTrust[i]), '#7dd3fc', 1.5, true, 0.80);
  }

  // Live solid trajectories: amber Spread + emerald Effective Trust
  drawPolyline(ctx, count, xOf, (i) => ySpr(liveRollout.spread[i]), '#f59e0b', 2.0, false, 0.96);
  drawPolyline(ctx, count, xOf, (i) => yTr(liveRollout.effTrust[i]), '#34d399', 1.8, false, 0.94);

  // Current tick cursor hairline + glow dot
  const tCur = clamp(tick, 0, count - 1);
  const xc = xOf(tCur);
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(xc, pad.t - 2);
  ctx.lineTo(xc, pad.t + ph + 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(xc, yTr(liveRollout.effTrust[tCur]), 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(xc, ySpr(liveRollout.spread[tCur]), 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Compact top legend overlay
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('Live Sprd', pad.l, 2);
  ctx.fillStyle = '#34d399';
  ctx.fillText('EffTrust', pad.l + 54, 2);
  if (ghostBranch) {
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('-- Ghost Fork', pad.l + 104, 2);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.fillText('t=0..30', pad.l + pw, 2);
}

// ---------------------------------------------------------------------------
// 2. Shared Analytical Chart Primitives (Used by Both Command Inspector & Atlas)
// ---------------------------------------------------------------------------

/**
 * Chart A: Live 30-Step Contagion + Ghost Divergence + Pillar 11 Empirical Overlay
 */
export function drawContagionGhostChart(canvas, model) {
  if (!canvas || !model || !model.liveRollout) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { liveRollout, ghostBranch, tick, presetEmpSpread } = model;
  const count = liveRollout.spread.length;

  const pad = { l: 38, r: 34, t: 12, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  let yMax = 2.6;
  for (let i = 0; i < count; i++) {
    yMax = Math.max(yMax, liveRollout.spread[i]);
    if (ghostBranch) yMax = Math.max(yMax, ghostBranch.spread[i]);
    if (Array.isArray(presetEmpSpread) && Number.isFinite(presetEmpSpread[i])) {
      yMax = Math.max(yMax, presetEmpSpread[i]);
    }
  }
  yMax = Math.min(6.2, Math.ceil(yMax * 2) / 2);
  const yMin = 0.8;

  const xOf = (t) => pad.l + (t / Math.max(1, count - 1)) * pw;
  const ySpr = (v) => pad.t + (1 - (clamp(v, yMin, yMax) - yMin) / (yMax - yMin)) * ph;
  const yPct = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;

  ctx.font = '9.5px ui-monospace, monospace';
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const pVal = yMin + (yMax - yMin) * frac;
    const y = ySpr(pVal);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${pVal.toFixed(1)}×`, pad.l - 4, y);

    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(frac * 100)}%`, pad.l + pw + 4, y);
  }

  // 1.85x Smuggling cliff line
  const yCliff = ySpr(SMUGGLING_CLIFF);
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
  ctx.lineWidth = 1.15;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(pad.l, yCliff);
  ctx.lineTo(pad.l + pw, yCliff);
  ctx.stroke();
  ctx.restore();

  ctx.font = '700 8.8px ui-monospace, monospace';
  ctx.fillStyle = '#fda4af';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('1.85× smug', pad.l + pw - 2, yCliff - 2);

  // Shaded smuggling bypass area
  ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
  ctx.beginPath();
  ctx.moveTo(xOf(0), yPct(0));
  for (let i = 0; i < count; i++) ctx.lineTo(xOf(i), yPct(liveRollout.smug[i]));
  ctx.lineTo(xOf(count - 1), yPct(0));
  ctx.closePath();
  ctx.fill();

  // Ghost counterfactual overlay (translucent cyan)
  if (ghostBranch) {
    drawPolyline(ctx, count, xOf, (i) => ySpr(ghostBranch.spread[i]), '#38bdf8', 1.6, true, 0.78);
    drawPolyline(ctx, count, xOf, (i) => yPct(ghostBranch.effTrust[i]), '#7dd3fc', 1.4, true, 0.72);
  }

  // Empirical Pillar 11 overlay
  if (Array.isArray(presetEmpSpread) && presetEmpSpread.length >= 2) {
    const empLen = Math.min(count, presetEmpSpread.length);
    drawPolyline(ctx, empLen, xOf, (i) => ySpr(presetEmpSpread[i]), '#fef08a', 1.6, true, 0.9);
  }

  drawPolyline(ctx, count, xOf, (i) => yPct(liveRollout.smug[i]), '#f43f5e', 1.5, false, 0.92);
  drawPolyline(ctx, count, xOf, (i) => yPct(liveRollout.effTrust[i]), '#34d399', 1.85, false, 0.96);
  drawPolyline(ctx, count, xOf, (i) => ySpr(liveRollout.spread[i]), '#f59e0b', 2.2, false, 0.98);

  // Tick cursor
  const xc = xOf(clamp(tick, 0, count - 1));
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.56)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(xc, pad.t);
  ctx.lineTo(xc, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  // X ticks
  ctx.font = '9.5px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textBaseline = 'top';
  for (const ts of [0, 10, 20, 30]) {
    ctx.textAlign = ts === 30 ? 'right' : (ts === 0 ? 'left' : 'center');
    ctx.fillText(`t=${ts}`, xOf(ts), pad.t + ph + 4);
  }
}

/**
 * Chart B: 12-Month Seasonal Mode Rewiring Curve (seasonalTopologyMatrix)
 */
export function drawSeasonalRewiringChart(canvas, model, opts = {}) {
  if (!canvas || !model || !model.assets?.etsn) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { etsn } = model.assets;
  const { climateZone, monthIndex } = model;

  const pad = { l: 36, r: 12, t: 16, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const xOf = (m) => pad.l + (m / 11) * pw;
  const yOf = (v) => pad.t + (1 - clamp(v / 1.45, 0, 1)) * ph;

  // Ice-road boost zone (>= 1.12x) & river freeze zone (<= 0.30x)
  const yIce = yOf(1.12);
  const yFreeze = yOf(0.30);
  ctx.fillStyle = 'rgba(125, 211, 252, 0.09)';
  ctx.fillRect(pad.l, pad.t, pw, Math.max(0, yIce - pad.t));
  ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
  ctx.fillRect(pad.l, yFreeze, pw, Math.max(0, pad.t + ph - yFreeze));

  // Horizontal grid lines
  ctx.font = '9.5px ui-monospace, monospace';
  for (const v of [0.2, 0.6, 1.0, 1.4]) {
    const y = yOf(v);
    ctx.strokeStyle = v === 1.0 ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${v.toFixed(1)}×`, pad.l - 4, y);
  }

  // Highlight active month column
  const xm = xOf(clamp(monthIndex, 0, 11));
  ctx.save();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.fillRect(xm - pw / 24, pad.t, pw / 12, ph);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(xm, pad.t);
  ctx.lineTo(xm, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  const seriesSpecs = opts.expanded
    ? [
        { mode: 4, label: 'Barge', color: '#38bdf8', lw: 2.2 },
        { mode: 3, label: 'Wagon/Ice', color: '#f59e0b', lw: 2.2 },
        { mode: 7, label: 'Rail', color: '#fb7185', lw: 1.7 },
        { mode: 5, label: 'Ship', color: '#60a5fa', lw: 1.5 },
        { mode: 8, label: 'Hwy', color: '#34d399', lw: 1.4 },
      ]
    : [
        { mode: 4, label: 'Barge', color: '#38bdf8', lw: 2.1 },
        { mode: 3, label: 'Wagon', color: '#f59e0b', lw: 2.1 },
        { mode: 7, label: 'Rail', color: '#fb7185', lw: 1.6 },
        { mode: 5, label: 'Ship', color: '#60a5fa', lw: 1.4 },
      ];

  for (const s of seriesSpecs) {
    const vals = new Float64Array(12);
    for (let mo = 0; mo < 12; mo++) {
      vals[mo] = sampleSeasonalTopology(etsn, climateZone, mo, s.mode).seasonalSpeedMult;
    }
    drawPolyline(ctx, 12, xOf, (mo) => yOf(vals[mo]), s.color, s.lw, false, 0.95);
    // Dot at active month
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(xm, yOf(vals[monthIndex]), 3.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inline compact legend along top edge
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  let lx = pad.l + 2;
  for (const s of seriesSpecs) {
    ctx.fillStyle = s.color;
    ctx.fillRect(lx, 4, 8, 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(s.label, lx + 11, 2);
    lx += 16 + ctx.measureText(s.label).width;
    if (lx > w - 40) break;
  }

  // X month ticks
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textBaseline = 'top';
  const monthTicks = w > 280 ? [0, 2, 4, 6, 8, 10, 11] : [0, 3, 6, 9, 11];
  for (const mo of monthTicks) {
    ctx.textAlign = mo === 11 ? 'right' : (mo === 0 ? 'left' : 'center');
    ctx.fillStyle = mo === monthIndex ? '#e0f2fe' : '#94a3b8';
    ctx.fillText(MONTH_NAMES[mo], xOf(mo), pad.t + ph + 4);
  }
}

/**
 * Chart C: 10-Mode Cost x Distance Frontier (5..1200 km log-log)
 */
export function drawCostFrontierChart(canvas, model, focusOpts = {}) {
  if (!canvas || !model || !model.assets?.etmc) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { etmc, multimodalMeta } = model.assets;
  const { era, weather, slopeDeg, eraMax } = model;
  const focusDistKm = Number.isFinite(focusOpts.focusDistKm) ? focusOpts.focusDistKm : model.distKm;
  const focusMode = Number.isFinite(focusOpts.focusMode) ? focusOpts.focusMode : model.activeMode;

  const pad = { l: 40, r: 10, t: 22, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const sampleN = 26;
  const curves = [];
  let minC = 1e9;
  let maxC = 1;

  for (let m = 0; m < eraMax; m++) {
    const pts = [];
    for (let i = 0; i <= sampleN; i++) {
      const f = i / sampleN;
      const km = MIN_DIST_KM * Math.pow(MAX_DIST_KM / MIN_DIST_KM, f);
      const res = sampleModalCostSpeed(etmc, m, weather, km, slopeDeg);
      const cost = clamp(res.deliveredCostPerTonne || 50, 1.5, 4000);
      pts.push({ f, km, cost });
      if (cost < minC) minC = cost;
      if (cost > maxC) maxC = cost;
    }
    curves.push({ m, pts });
  }

  const logMinC = Math.log(Math.max(2, minC * 0.78));
  const logMaxC = Math.log(Math.min(4800, maxC * 1.25));
  const xKm = (km) => pad.l + distKmToNorm(km) * pw;
  const yCost = (c) => {
    const lc = Math.log(clamp(c, 1.5, 4000));
    return pad.t + (1 - clamp((lc - logMinC) / Math.max(0.2, logMaxC - logMinC), 0, 1)) * ph;
  };

  // Grid & Y cost ticks
  ctx.font = '9.5px ui-monospace, monospace';
  const yTicks = [5, 15, 50, 150, 500, 1500].filter(
    (v) => Math.log(v) >= logMinC - 0.1 && Math.log(v) <= logMaxC + 0.1
  );
  for (const v of yTicks) {
    const y = yCost(v);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`$${v}`, pad.l - 4, y);
  }

  // X distance ticks
  for (const km of [5, 25, 100, 400, 1200]) {
    const x = xKm(km);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + ph);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = km === 1200 ? 'right' : (km === 5 ? 'left' : 'center');
    ctx.textBaseline = 'top';
    ctx.fillText(km >= 1000 ? '1.2k' : `${km}`, x, pad.t + ph + 4);
  }

  // Crossover callouts
  const cross = multimodalMeta?.discoveredCrossoversAndCliffs?.flatDryCrossoversKm || {};
  const callouts = [
    { km: cross.railSpurBeatsWagon ?? 20.8, lbl: 'RSpur 21', minEra: 2, color: '#a78bfa' },
    { km: cross.bargeBeatsWagon ?? 36.6, lbl: 'Barge 37', minEra: 1, color: '#38bdf8' },
    { km: cross.railTrunkBeatsRailSpur ?? 115.9, lbl: 'RTrk 116', minEra: 2, color: '#fb7185' },
  ].filter((c) => era >= c.minEra);

  ctx.font = '600 8.8px ui-monospace, monospace';
  let lastX = -100;
  let stag = 0;
  for (const c of callouts) {
    const x = xKm(c.km);
    ctx.save();
    ctx.strokeStyle = c.color;
    ctx.globalAlpha = 0.34;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + ph);
    ctx.stroke();
    ctx.restore();
    if (x - lastX < 52) stag = (stag + 1) % 2;
    else stag = 0;
    lastX = x;
    ctx.fillStyle = c.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(c.lbl, clamp(x, pad.l + 24, pad.l + pw - 24), 2 + stag * 9);
  }

  // Curves
  for (const { m, pts } of curves) {
    const isAct = m === focusMode;
    ctx.strokeStyle = MODE_COLORS[m];
    ctx.lineWidth = isAct ? 2.6 : 1.3;
    ctx.globalAlpha = isAct ? 1.0 : 0.65;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = pad.l + pts[i].f * pw;
      const y = yCost(pts[i].cost);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  // Focus corridor hairline & dot
  const xd = xKm(focusDistKm);
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(xd, pad.t);
  ctx.lineTo(xd, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  const focusRes = sampleModalCostSpeed(etmc, clamp(focusMode, 0, 9), weather, focusDistKm, slopeDeg);
  const yd = yCost(focusRes.deliveredCostPerTonne || 30);
  ctx.fillStyle = MODE_COLORS[clamp(focusMode, 0, 9)];
  ctx.beginPath();
  ctx.arc(xd, yd, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09111b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Compact active mode callout pill
  const tag = `${getModeShort(focusMode)} $${(focusRes.deliveredCostPerTonne || 0).toFixed(0)}/t`;
  ctx.font = '700 9px ui-monospace, monospace';
  const tw = ctx.measureText(tag).width + 8;
  const bx = clamp(xd + 6 > pad.l + pw - tw ? xd - tw - 6 : xd + 6, pad.l + 2, pad.l + pw - tw - 2);
  const by = clamp(yd - 14, pad.t + 2, pad.t + ph - 14);
  ctx.fillStyle = 'rgba(6, 11, 21, 0.90)';
  ctx.fillRect(bx, by, tw, 13);
  ctx.fillStyle = MODE_COLORS[clamp(focusMode, 0, 9)];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, bx + 4, by + 6.5);
}

/**
 * Chart D: Break-of-Bulk Toll Baron Capture vs Bypass Curve (Edge Selected)
 */
export function drawTollBaronChart(canvas, model, edge) {
  if (!canvas || !model || !model.assets?.etsn) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { etsn } = model.assets;
  const modeIdx = clamp(edge?.mode ?? model.activeMode ?? 7, 0, 9);
  const liveCtrl = clamp(model.monopolyControl ?? 0.55, 0, 1);

  const pad = { l: 38, r: 12, t: 16, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const xOf = (i) => pad.l + (i / 15) * pw;
  const yOf = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;

  // Grid
  ctx.font = '9.5px ui-monospace, monospace';
  for (const v of [0.0, 0.25, 0.5, 0.75, 1.0]) {
    const y = yOf(v);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(v * 100)}%`, pad.l - 4, y);
  }

  const capArr = new Float64Array(16);
  const bypArr = new Float64Array(16);
  for (let i = 0; i < 16; i++) {
    const res = sampleTollMonopolyLeverage(etsn, modeIdx, i / 15);
    capArr[i] = res.capturedTollShare;
    bypArr[i] = res.bypassReRouteRate;
  }

  // Shaded toll extraction area
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(0));
  for (let i = 0; i < 16; i++) ctx.lineTo(xOf(i), yOf(capArr[i]));
  ctx.lineTo(xOf(15), yOf(0));
  ctx.closePath();
  ctx.fill();

  drawPolyline(ctx, 16, xOf, (i) => yOf(capArr[i]), '#f59e0b', 2.2, false, 0.98);
  drawPolyline(ctx, 16, xOf, (i) => yOf(bypArr[i]), '#f43f5e', 1.9, true, 0.92);

  // Live monopoly marker
  const liveSample = sampleTollMonopolyLeverage(etsn, modeIdx, liveCtrl);
  const lx = pad.l + liveCtrl * pw;
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(lx, pad.t);
  ctx.lineTo(lx, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(lx, yOf(liveSample.capturedTollShare), 4.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(lx, yOf(liveSample.bypassReRouteRate), 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Legend
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f59e0b';
  ctx.fillText(`Toll (${getModeShort(modeIdx)})`, pad.l + 2, 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fda4af';
  ctx.fillText('-- Bypass', pad.l + pw, 2);

  // X ticks
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textBaseline = 'top';
  for (const frac of [0, 0.5, 1.0]) {
    ctx.textAlign = frac === 1 ? 'right' : (frac === 0 ? 'left' : 'center');
    ctx.fillText(`Ctrl ${Math.round(frac * 100)}%`, pad.l + frac * pw, pad.t + ph + 4);
  }
}

/**
 * Chart E: Bilateral Trust Hysteresis (0.42 Cliff + Break/Rebuild + Envoy Speedup Overlay)
 */
export function drawTrustHysteresisChart(canvas, model, opts = {}) {
  if (!canvas || !model || !model.breakCurve16) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { breakCurve16, rebuildCurve16, liveTrustCurve16, state, tick, envoyActive, monetary } = model;
  const etsn = model.assets?.etsn;

  const pad = { l: 36, r: 10, t: 16, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const xOf = (p) => pad.l + (p / 15) * pw;
  const yOf = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;

  // Shaded credit-freeze danger zone below 0.42
  const yCliff = yOf(CREDIT_FREEZE_CLIFF);
  ctx.fillStyle = 'rgba(244, 63, 94, 0.11)';
  ctx.fillRect(pad.l, yCliff, pw, pad.t + ph - yCliff);

  // Grid lines
  ctx.font = '9.5px ui-monospace, monospace';
  for (const v of [0.0, 0.25, 0.5, 0.75, 1.0]) {
    const y = yOf(v);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(v.toFixed(2), pad.l - 4, y);
  }

  // 0.42 Credit-Freeze Cliff line
  ctx.save();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.35;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(pad.l, yCliff);
  ctx.lineTo(pad.l + pw, yCliff);
  ctx.stroke();
  ctx.restore();

  ctx.font = '700 8.8px ui-monospace, monospace';
  ctx.fillStyle = '#fcd34d';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('0.42 CREDIT FREEZE', pad.l + pw - 2, yCliff - 2);

  // Envoy-accelerated rebuild curve (from ETSN0001 envoyRecoveryTensor)
  const envoyCurve16 = new Float64Array(16);
  const envSample = etsn
    ? sampleEnvoyRecovery(etsn, monetary, 0.85, clamp(model.conflictHazard || 0.2, 0, 1))
    : { trustRebuildGain: 0.22, interceptionRisk: 0.12 };
  const surviving = 1.0 - 0.65 * envSample.interceptionRisk;
  const perStepBoost = envSample.trustRebuildGain * surviving * 0.28;
  let bonus = 0;
  for (let p = 0; p < 16; p++) {
    if (p > 0) bonus = clamp(bonus + perStepBoost, 0, 0.65);
    envoyCurve16[p] = clamp(rebuildCurve16[p] + bonus * 0.75, 0, 1);
  }

  drawPolyline(ctx, 16, xOf, (p) => yOf(breakCurve16[p]), '#f43f5e', 1.8, false, 0.92);
  drawPolyline(ctx, 16, xOf, (p) => yOf(rebuildCurve16[p]), '#34d399', 1.6, true, 0.85);
  drawPolyline(ctx, 16, xOf, (p) => yOf(envoyCurve16[p]), '#2dd4bf', envoyActive ? 2.4 : 1.5, false, envoyActive ? 1.0 : 0.72);
  drawPolyline(ctx, 16, xOf, (p) => yOf(liveTrustCurve16[p]), '#38bdf8', 1.7, false, 0.88);

  // Live marker (base vs effective trust with envoy)
  const pCur = clamp((tick / 30.0) * 15.0, 0, 15);
  const mx = xOf(pCur);
  const baseT = opts.focusNode ? opts.focusNode.localTrust : state.baseTrustLevel;
  const effT = opts.focusNode
    ? clamp(opts.focusNode.localTrust + (state.envoyBonusTrust || 0) * 0.85, 0, 1)
    : state.effectiveTrust;

  if (Math.abs(effT - baseT) > 0.015) {
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(mx, yOf(baseT));
    ctx.lineTo(mx, yOf(effT));
    ctx.stroke();
  }

  const my = yOf(effT);
  ctx.fillStyle = '#09111b';
  ctx.beginPath();
  ctx.arc(mx, my, 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = effT < CREDIT_FREEZE_CLIFF ? '#f43f5e' : (envoyActive ? '#2dd4bf' : '#38bdf8');
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Legend
  ctx.font = '600 8.8px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f43f5e';
  ctx.fillText('Brk', pad.l + 2, 2);
  ctx.fillStyle = '#34d399';
  ctx.fillText('Reb', pad.l + 28, 2);
  ctx.fillStyle = '#2dd4bf';
  ctx.fillText('+Envoy', pad.l + 54, 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`T=${effT.toFixed(2)} Cr=${state.effectiveCreditLineMult.toFixed(2)}×`, pad.l + pw, 2);

  // X ticks
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const p of [0, 5, 10, 15]) {
    ctx.fillText(`p=${p}`, xOf(p), pad.t + ph + 4);
  }
}

/**
 * Chart F: Monetary Culture Influence & Currency-Flip Pressure (Node Selected)
 */
export function drawMonetaryInfluenceChart(canvas, model, node) {
  if (!canvas || !model || !model.assets?.etsn) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { etsn } = model.assets;
  const { monetary, state } = model;

  const pad = { l: 36, r: 10, t: 16, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);

  const trustVal = node ? node.localTrust : state.effectiveTrust;
  const trustDiffNorm = clamp(clamp(trustVal - 0.30, 0, 1) / 0.70, 0, 1);
  const liveVolNorm = clamp((state.effectiveTradeVolume || 0.8) / 1.5, 0, 1);

  const xOf = (i) => pad.l + (i / 15) * pw;
  const yOf = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;

  ctx.font = '9.5px ui-monospace, monospace';
  for (const v of [0.0, 0.25, 0.5, 0.75, 1.0]) {
    const y = yOf(v);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(v * 100)}%`, pad.l - 4, y);
  }

  for (let m = 0; m < 3; m++) {
    const infArr = new Float64Array(16);
    const flipArr = new Float64Array(16);
    for (let i = 0; i < 16; i++) {
      const s = sampleInfluenceSpread(etsn, m, trustDiffNorm, i / 15);
      infArr[i] = s.influenceStrength;
      flipArr[i] = s.currencyFlipProb;
    }
    const isAct = m === monetary;
    drawPolyline(ctx, 16, xOf, (i) => yOf(infArr[i]), MONETARY_COLORS[m], isAct ? 2.4 : 1.3, false, isAct ? 1.0 : 0.45);
    if (isAct) {
      drawPolyline(ctx, 16, xOf, (i) => yOf(flipArr[i]), '#e879f9', 1.7, true, 0.90);
    }
  }

  // Live marker
  const liveInf = sampleInfluenceSpread(etsn, monetary, trustDiffNorm, liveVolNorm);
  const lx = pad.l + liveVolNorm * pw;
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(lx, pad.t);
  ctx.lineTo(lx, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = MONETARY_COLORS[monetary];
  ctx.beginPath();
  ctx.arc(lx, yOf(liveInf.influenceStrength), 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e879f9';
  ctx.beginPath();
  ctx.arc(lx, yOf(liveInf.currencyFlipProb), 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Legend
  ctx.font = '600 8.8px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = MONETARY_COLORS[monetary];
  ctx.fillText(`${MONETARY_SHORT[monetary]} Inf`, pad.l + 2, 2);
  ctx.fillStyle = '#e879f9';
  ctx.fillText('-- Flip Prob', pad.l + 64, 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`T=${trustVal.toFixed(2)}`, pad.l + pw, 2);

  // X ticks
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textBaseline = 'top';
  for (const frac of [0, 0.5, 1.0]) {
    ctx.textAlign = frac === 1 ? 'right' : (frac === 0 ? 'left' : 'center');
    ctx.fillText(`Vol ${Math.round(frac * 100)}%`, pad.l + frac * pw, pad.t + ph + 4);
  }
}

// ---------------------------------------------------------------------------
// 3. Selection-Driven Command Inspector Dispatcher (ONLY 2 Charts)
// ---------------------------------------------------------------------------

export function renderInspectorCharts(canvas1, canvas2, model) {
  if (!model) return;
  if (model.selectedKind === 'edge' && model.selectedEdge) {
    drawCostFrontierChart(canvas1, model, {
      focusDistKm: model.selectedEdge.distanceKm,
      focusMode: model.selectedEdge.mode,
    });
    drawTollBaronChart(canvas2, model, model.selectedEdge);
  } else if (model.selectedKind === 'node' && model.selectedNode) {
    drawTrustHysteresisChart(canvas1, model, { focusNode: model.selectedNode });
    drawMonetaryInfluenceChart(canvas2, model, model.selectedNode);
  } else {
    drawContagionGhostChart(canvas1, model);
    drawSeasonalRewiringChart(canvas2, model, { expanded: false });
  }
}

// ---------------------------------------------------------------------------
// 4. Atlas Read-Only Dashboard Panels (Panels 2, 3, 4, 6 specialized)
// ---------------------------------------------------------------------------

/**
 * Atlas Panel 2: 10x10 Break-of-Bulk Transshipment Penalty Heatmap
 */
export function drawTransshipmentHeatmap(canvas, model) {
  if (!canvas || !model || !model.assets?.etmc) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { etmc } = model.assets;
  const { feederMode, transModeTo } = model;

  const pad = { l: 42, r: 10, t: 18, b: 18 };
  const pw = Math.max(40, w - pad.l - pad.r);
  const ph = Math.max(40, h - pad.t - pad.b);
  const cw = pw / 10;
  const ch = ph / 10;

  let maxPen = 1.0;
  const grid = new Float64Array(100);
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      const s = sampleTransshipment(etmc, i, j);
      const val = s.costPenaltyPerTonne || 0;
      grid[i * 10 + j] = val;
      if (val > maxPen) maxPen = val;
    }
  }

  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      const val = grid[i * 10 + j];
      const norm = clamp(val / maxPen, 0, 1);
      // Dark navy -> teal -> amber -> rose heatmap
      let fill = 'rgba(15, 23, 42, 0.90)';
      if (i !== j) {
        if (norm < 0.35) {
          const t = norm / 0.35;
          fill = `rgba(${Math.round(14 + t * 32)}, ${Math.round(70 + t * 90)}, ${Math.round(115 + t * 75)}, 0.88)`;
        } else if (norm < 0.70) {
          const t = (norm - 0.35) / 0.35;
          fill = `rgba(${Math.round(46 + t * 199)}, ${Math.round(160 - t * 12)}, ${Math.round(190 - t * 179)}, 0.90)`;
        } else {
          const t = (norm - 0.70) / 0.30;
          fill = `rgba(${Math.round(245 - t * 5)}, ${Math.round(148 - t * 90)}, ${Math.round(11 + t * 75)}, 0.92)`;
        }
      }
      const x = pad.l + j * cw;
      const y = pad.t + i * ch;
      ctx.fillStyle = fill;
      ctx.fillRect(x + 0.5, y + 0.5, Math.max(1, cw - 1), Math.max(1, ch - 1));

      if (cw >= 24 && ch >= 15 && i !== j) {
        ctx.font = '600 8px ui-monospace, monospace';
        ctx.fillStyle = norm > 0.55 ? '#09111b' : '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(val)}`, x + cw * 0.5, y + ch * 0.5);
      }
    }
  }

  // Highlight active transshipment cell
  if (Number.isFinite(feederMode) && Number.isFinite(transModeTo)) {
    const hx = pad.l + clamp(transModeTo, 0, 9) * cw;
    const hy = pad.t + clamp(feederMode, 0, 9) * ch;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(hx + 1, hy + 1, cw - 2, ch - 2);
  }

  // Row & column mode short labels
  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  for (let i = 0; i < 10; i++) {
    const lbl = getModeShort(i).slice(0, 5);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, pad.l - 4, pad.t + (i + 0.5) * ch);
    if (i % 2 === 0 || cw >= 28) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(lbl.slice(0, 4), pad.l + (i + 0.5) * cw, pad.t + ph + 4);
    }
  }

  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('From ↓  To →  ($/t penalty)', pad.l, 3);
}

/**
 * Atlas Panel 3: 32x32 Multi-Scale Collapse Cliff Map (ETTN0001)
 */
export function drawCollapseCliffMap(canvas, model) {
  if (!canvas || !model || !model.assets?.ettn) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { ettn } = model.assets;
  const { scaleIndex, uBase } = model;

  const pad = { l: 36, r: 10, t: 18, b: 20 };
  const pw = Math.max(40, w - pad.l - pad.r);
  const ph = Math.max(40, h - pad.t - pad.b);
  const N = 32;
  const cw = pw / N;
  const ch = ph / N;

  for (let row = 0; row < N; row++) {
    const yNorm = 1.0 - row / (N - 1); // corridorCutNorm (top = 1.0)
    for (let col = 0; col < N; col++) {
      const xNorm = col / (N - 1); // partnerShockNorm
      const sev = sampleScaleCliffSeverity(ettn, scaleIndex, yNorm, xNorm);
      let fill = '#0f3d32';
      if (sev < 0.75) {
        const t = clamp(sev / 0.75, 0, 1);
        fill = `rgb(${Math.round(12 + t * 22)}, ${Math.round(58 + t * 72)}, ${Math.round(52 + t * 48)})`;
      } else if (sev < 1.50) {
        const t = clamp((sev - 0.75) / 0.75, 0, 1);
        fill = `rgb(${Math.round(145 + t * 95)}, ${Math.round(115 + t * 40)}, ${Math.round(18 + t * 8)})`;
      } else if (sev < 2.25) {
        const t = clamp((sev - 1.50) / 0.75, 0, 1);
        fill = `rgb(${Math.round(235 + t * 14)}, ${Math.round(118 - t * 48)}, ${Math.round(22 + t * 28)})`;
      } else {
        const t = clamp((sev - 2.25) / 1.5, 0, 1);
        fill = `rgb(${Math.round(225 - t * 45)}, ${Math.round(42 - t * 24)}, ${Math.round(78 - t * 28)})`;
      }
      ctx.fillStyle = fill;
      ctx.fillRect(pad.l + col * cw, pad.t + row * ch, Math.ceil(cw) + 0.3, Math.ceil(ch) + 0.3);
    }
  }

  // Live operating point crosshair
  const cutNorm = clamp(((uBase?.[3] || 0) + (uBase?.[4] || 0) + (uBase?.[5] || 0)) / 2.2, 0, 1);
  const partnerNorm = clamp(((uBase?.[0] || 0) + (uBase?.[2] || 0) + (uBase?.[7] || 0)) / 2.4, 0, 1);
  const px = pad.l + partnerNorm * pw;
  const py = pad.t + (1 - cutNorm) * ph;

  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(px, pad.t);
  ctx.lineTo(px, pad.t + ph);
  ctx.moveTo(pad.l, py);
  ctx.lineTo(pad.l + pw, py);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09111b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Axes & band legend
  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.fillText('Resil', pad.l, 3);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('Stress', pad.l + 36, 3);
  ctx.fillStyle = '#f97316';
  ctx.fillText('Spiral', pad.l + 78, 3);
  ctx.fillStyle = '#f43f5e';
  ctx.fillText('Collapse', pad.l + 118, 3);

  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('1.0', pad.l - 4, pad.t + 4);
  ctx.fillText('0.5', pad.l - 4, pad.t + ph * 0.5);
  ctx.fillText('0.0', pad.l - 4, pad.t + ph - 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Partner / Trust Shock →', pad.l + pw * 0.5, pad.t + ph + 4);
}

/**
 * Atlas Panel 4: Wave 2C Infrastructure Build-ROI vs Wartime Fragility Pareto
 */
export function drawInfraRoiParetoChart(canvas, model) {
  if (!canvas || !model || !model.assets?.infraRoiSweep) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const roi = model.assets.infraRoiSweep;
  const regimeKey = model.monetaryName || 'SilverCoinage';
  const paretoList = roi.wealthVsSabotageParetoSurface?.paretoFrontierByClass || [];
  const paybackMap = roi.paybackCliffsAndBankruptcyFloors?.perClassByRegime || {};

  const pad = { l: 38, r: 16, t: 18, b: 22 };
  const pw = Math.max(40, w - pad.l - pad.r);
  const ph = Math.max(40, h - pad.t - pad.b);

  const pts = INFRA_PARETO_SPEC.map((spec) => {
    const pObj = paretoList.find((x) => x.class === spec.key) || {};
    const regObj = paybackMap[spec.key]?.[regimeKey] || paybackMap[spec.key]?.SilverCoinage || {};
    return {
      ...spec,
      gain: Number.isFinite(pObj.peacetimeWealthGainRatio) ? pObj.peacetimeWealthGainRatio : 1.5,
      risk: Number.isFinite(pObj.wartimeTailCollapseRatio) ? pObj.wartimeTailCollapseRatio : 1.5,
      paybackYr: Number.isFinite(regObj.medianPaybackYrAt100k) ? regObj.medianPaybackYrAt100k : 8.0,
    };
  });

  const maxRisk = 4.6;
  const minGain = Math.max(1.0, Math.floor((Math.min(...pts.map((p) => p.gain)) - 0.6) * 2) / 2);
  const maxGain = Math.ceil((Math.max(3.6, ...pts.map((p) => p.gain)) + 0.65) * 2) / 2;
  const xRisk = (r) => pad.l + clamp(r / maxRisk, 0, 1) * pw;
  const yGain = (g) => pad.t + (1 - clamp((g - minGain) / (maxGain - minGain), 0, 1)) * ph;

  // Grid
  ctx.font = '9px ui-monospace, monospace';
  for (let i = 0; i <= 4; i++) {
    const g = minGain + ((maxGain - minGain) * i) / 4;
    const y = yGain(g);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${g.toFixed(1)}×`, pad.l - 4, y);
  }
  for (const r of [1, 2, 3, 4]) {
    const x = xRisk(r);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + ph);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${r}×`, x, pad.t + ph + 4);
  }

  // Danger fragility shading (> 2.5x wartime collapse)
  const xDanger = xRisk(2.5);
  ctx.fillStyle = 'rgba(244, 63, 94, 0.09)';
  ctx.fillRect(xDanger, pad.t, pad.l + pw - xDanger, ph);

  // Pareto frontier connector sorted by risk
  const sorted = [...pts].sort((a, b) => a.risk - b.risk);
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  for (let i = 0; i < sorted.length; i++) {
    const x = xRisk(sorted[i].risk);
    const y = yGain(sorted[i].gain);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Plot infra tier bubbles with non-overlapping staggered callouts
  const labelOffsets = {
    MotorHighway: { dx: 0, dy: 16, align: 'center' },
    RailSpur: { dx: -8, dy: -15, align: 'center' },
    RiverWharfCanal: { dx: 0, dy: 18, align: 'center' },
    RailTrunk: { dx: 4, dy: -16, align: 'center' },
    BulkPortTerminal: { dx: -10, dy: 0, align: 'right' },
  };
  for (const p of pts) {
    const x = xRisk(p.risk);
    const y = yGain(p.gain);
    const isAct = p.modeIdx === model.activeMode;
    const rad = isAct ? 7.2 : 5.6;

    ctx.fillStyle = p.color;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(x, y, rad + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isAct ? '#ffffff' : '#09111b';
    ctx.lineWidth = isAct ? 2.0 : 1.4;
    ctx.stroke();

    const off = labelOffsets[p.key] || { dx: 9, dy: -2, align: 'left' };
    const lbl = `${p.label} ${p.paybackYr.toFixed(1)}y`;
    ctx.font = '600 8.8px ui-monospace, monospace';
    const tw = ctx.measureText(lbl).width;
    let lx = x + off.dx;
    if (off.align === 'center') lx = clamp(lx, pad.l + tw * 0.5 + 2, pad.l + pw - tw * 0.5 - 2);
    else if (off.align === 'right') lx = clamp(lx, pad.l + tw + 2, pad.l + pw - 2);
    else lx = clamp(lx, pad.l + 2, pad.l + pw - tw - 2);
    const ly = clamp(y + off.dy, pad.t + 14, pad.t + ph - 8);

    // Subtle leader tick
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y + (off.dy > 0 ? rad : (off.dy < 0 ? -rad : 0)));
    ctx.lineTo(lx, ly + (off.dy > 0 ? -5 : (off.dy < 0 ? 5 : 0)));
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = off.align;
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, lx, ly);
  }

  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Peace Gain ↑  vs  War Tail Collapse →', pad.l, 3);
}

/**
 * Atlas Panel 6: Split Trust Hysteresis (0.42 Cliff + Envoy) & Contagion + Pillar 11
 */
export function drawAtlasHysteresisContagionChart(canvas, model) {
  if (!canvas || !model || !model.liveRollout) return;
  const { ctx, w, h } = prepCanvas(canvas);
  const { breakCurve16, rebuildCurve16, liveRollout, ghostBranch, presetEmpSpread, tick, state, envoyActive, monetary } = model;
  const etsn = model.assets?.etsn;

  const pad = { l: 36, r: 34, t: 16, b: 20 };
  const pw = Math.max(20, w - pad.l - pad.r);
  const ph = Math.max(20, h - pad.t - pad.b);
  const count = liveRollout.spread.length;

  let yMaxSpr = 2.6;
  for (let i = 0; i < count; i++) {
    yMaxSpr = Math.max(yMaxSpr, liveRollout.spread[i]);
    if (Array.isArray(presetEmpSpread) && Number.isFinite(presetEmpSpread[i])) {
      yMaxSpr = Math.max(yMaxSpr, presetEmpSpread[i]);
    }
  }
  yMaxSpr = Math.min(6.2, Math.ceil(yMaxSpr * 2) / 2);

  const xOfT = (t) => pad.l + (t / Math.max(1, count - 1)) * pw;
  const xOfP = (p) => pad.l + (p / 15) * pw;
  const yTr = (v) => pad.t + (1 - clamp(v, 0, 1)) * ph;
  const ySpr = (v) => pad.t + (1 - clamp((v - 0.8) / (yMaxSpr - 0.8), 0, 1)) * ph;

  // 0.42 Credit-freeze zone
  const yCliff = yTr(CREDIT_FREEZE_CLIFF);
  ctx.fillStyle = 'rgba(244, 63, 94, 0.10)';
  ctx.fillRect(pad.l, yCliff, pw, pad.t + ph - yCliff);

  // Horizontal grid
  ctx.font = '9px ui-monospace, monospace';
  for (let i = 0; i <= 4; i++) {
    const f = i / 4;
    const y = yTr(f);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(f.toFixed(2), pad.l - 4, y);

    const spVal = 0.8 + (yMaxSpr - 0.8) * f;
    ctx.fillStyle = '#f59e0b';
    ctx.textAlign = 'left';
    ctx.fillText(`${spVal.toFixed(1)}×`, pad.l + pw + 4, y);
  }

  // 0.42 cliff line
  ctx.save();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(pad.l, yCliff);
  ctx.lineTo(pad.l + pw, yCliff);
  ctx.stroke();
  ctx.restore();

  // Envoy rebuild curve
  const envoyCurve16 = new Float64Array(16);
  const envSample = etsn
    ? sampleEnvoyRecovery(etsn, monetary, 0.85, clamp(model.conflictHazard || 0.2, 0, 1))
    : { trustRebuildGain: 0.22, interceptionRisk: 0.12 };
  const perStepBoost = envSample.trustRebuildGain * (1.0 - 0.65 * envSample.interceptionRisk) * 0.28;
  let bonus = 0;
  for (let p = 0; p < 16; p++) {
    if (p > 0) bonus = clamp(bonus + perStepBoost, 0, 0.65);
    envoyCurve16[p] = clamp(rebuildCurve16[p] + bonus * 0.75, 0, 1);
  }

  // Hysteresis curves (break, rebuild, envoy speedup)
  drawPolyline(ctx, 16, xOfP, (p) => yTr(breakCurve16[p]), '#f43f5e', 1.4, true, 0.65);
  drawPolyline(ctx, 16, xOfP, (p) => yTr(rebuildCurve16[p]), '#34d399', 1.4, true, 0.65);
  drawPolyline(ctx, 16, xOfP, (p) => yTr(envoyCurve16[p]), '#2dd4bf', envoyActive ? 2.1 : 1.4, false, 0.88);

  // Contagion & Ghost + Pillar 11 curves
  if (ghostBranch) {
    drawPolyline(ctx, count, xOfT, (t) => ySpr(ghostBranch.spread[t]), '#38bdf8', 1.5, true, 0.75);
  }
  if (Array.isArray(presetEmpSpread) && presetEmpSpread.length >= 2) {
    drawPolyline(ctx, Math.min(count, presetEmpSpread.length), xOfT, (t) => ySpr(presetEmpSpread[t]), '#fef08a', 1.7, true, 0.92);
  }
  drawPolyline(ctx, count, xOfT, (t) => yTr(liveRollout.effTrust[t]), '#34d399', 2.0, false, 0.96);
  drawPolyline(ctx, count, xOfT, (t) => ySpr(liveRollout.spread[t]), '#f59e0b', 2.1, false, 0.96);

  // Tick cursor
  const xc = xOfT(clamp(tick, 0, count - 1));
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(xc, pad.t);
  ctx.lineTo(xc, pad.t + ph);
  ctx.stroke();
  ctx.restore();

  // Top inline legend
  ctx.font = '600 8.5px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.fillText('EffTrust', pad.l, 3);
  ctx.fillStyle = '#2dd4bf';
  ctx.fillText('+Envoy', pad.l + 50, 3);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('Spread', pad.l + 94, 3);
  if (Array.isArray(presetEmpSpread)) {
    ctx.fillStyle = '#fef08a';
    ctx.fillText('-- P11 Emp', pad.l + 136, 3);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`0.42 Cliff · T=${state.effectiveTrust.toFixed(2)}`, pad.l + pw, 3);

  // X ticks
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textBaseline = 'top';
  for (const ts of [0, 10, 20, 30]) {
    ctx.textAlign = ts === 30 ? 'right' : (ts === 0 ? 'left' : 'center');
    ctx.fillText(`t=${ts}`, xOfT(ts), pad.t + ph + 4);
  }
}

/**
 * Renders all 6 Atlas read-only analytical panels cleanly.
 */
export function renderAtlasDashboard(canvases, model) {
  if (!canvases || !model) return;
  drawCostFrontierChart(canvases.frontier, model);
  drawTransshipmentHeatmap(canvases.transship, model);
  drawCollapseCliffMap(canvases.cliff, model);
  drawInfraRoiParetoChart(canvases.roi, model);
  drawSeasonalRewiringChart(canvases.seasonal, model, { expanded: true });
  drawAtlasHysteresisContagionChart(canvases.hysteresis, model);
}
