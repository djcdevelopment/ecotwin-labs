// EcoTwin Blind Cold-Test Engine (Zero-Backend ES Module)
// Composes live public .etbuf kernels (ETTN0001, ETMC0001, ETSN0001) with compact
// build-time sampled empirical lookup slices (cold-test-slices.v1.json) for 60 FPS
// counterfactual exploration and live domain-twin plug/unplug ablation.

import {
  decodeEtmc0001,
  decodeEttn0001,
  sampleTrustHysteresis,
} from './tradeNetworkKernel.js';
import {
  decodeEtsn0001,
  sampleRumorLagArbitrage,
  sampleDebtTrapVulnerability,
  StrategicNetworkKernel,
} from './strategicNetworkKernel.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function interp1D16(knots, xNorm) {
  const x = clamp(xNorm, 0, 1) * 15;
  const i0 = Math.min(Math.floor(x), 14);
  const t = x - i0;
  return knots[i0] + (knots[i0 + 1] - knots[i0]) * t;
}

function interp2D16(gridFlat, yNorm, xNorm) {
  const y = clamp(yNorm, 0, 1) * 15;
  const x = clamp(xNorm, 0, 1) * 15;
  const y0 = Math.min(Math.floor(y), 14);
  const x0 = Math.min(Math.floor(x), 14);
  const ty = y - y0;
  const tx = x - x0;
  const v00 = gridFlat[y0 * 16 + x0];
  const v01 = gridFlat[y0 * 16 + (x0 + 1)];
  const v10 = gridFlat[(y0 + 1) * 16 + x0];
  const v11 = gridFlat[(y0 + 1) * 16 + (x0 + 1)];
  const v0 = v00 + (v01 - v00) * tx;
  const v1 = v10 + (v11 - v10) * tx;
  return v0 + (v1 - v0) * ty;
}

// ============================================================================
// Exact Blind Visible Inputs (Strictly as supplied before unsealing)
// ============================================================================
export const CASE_DEFS = {
  B: {
    id: 'B',
    shortLabel: 'Case B · Bulk Commodity',
    title: 'Case B · Bulk Mined Commodity Quarterly Spot Price',
    subtitle: '12 of 36 quarters visible. Dominant buyer ending credit stimulus while irreversible 2–4 yr low-cost mine expansions come online.',
    domainFit: 'core',
    domainBadge: 'CORE PHYSICAL HIT',
    totalSteps: 36,
    cutoffStep: 12,
    peakRef: 252.7,
    deepLinkHref: './crisis-lab.html',
    deepLinkLabel: 'Crisis Lab ↗',
    reveal: {
      seriesLabel: 'Actual · Iron Ore (2009Q1–2017Q4)',
      shortScore: 'r 0.939 · End 64/93 · Low 58/67',
      postMortem: 'Hit: Q24–28 crash (65.7 vs 66.8, r=0.939) · Misses: Q17 154 vs 210, Low 58.1 vs 66.8, End 64.2 vs 92.5 — missing Reaction-Function brick.',
      actuals: [
        [13, 200.5], [14, 197.27], [15, 157.99], [16, 171.17], [17, 209.74], [18, 177.32],
        [19, 187.79], [20, 190.74], [21, 170.3], [22, 145.16], [23, 129.58], [24, 105.76],
        [25, 90.04], [26, 82.19], [27, 78.47], [28, 66.8], [29, 68.45], [30, 79.74],
        [31, 82.88], [32, 100.16], [33, 121.11], [34, 89.5], [35, 99.24], [36, 92.47],
      ],
    },
    analog: {
      episodeId: 'global_food_crisis_2007_2009',
      channel: 'ironPriceRatio',
      mode: 'normStep1',
      label: '2007–09 Metals Boom-Bust (World Bank, norm. Q1=100)',
      shortLabel: '2007–09 Metals Analog',
    },
    cues: [
      'One dominant buyer country ending a credit-fueled construction stimulus.',
      'Biggest low-cost producers committed to large expansions online 2–4 yrs later.',
      'Inventories visibly building at the buyer’s ports (spot already down 252.7 → 199.1).',
    ],
    observed: [
      [1, 100.0], [2, 91.5], [3, 123.64], [4, 137.29], [5, 185.37], [6, 225.03],
      [7, 194.34], [8, 225.08], [9, 252.7], [10, 248.49], [11, 248.69], [12, 199.1],
    ],
    twins: [
      { id: 'resources_capex', name: 'Resources & Capex', color: '#f59e0b', role: '2–4 yr low-cost mine wave & cost floor' },
      { id: 'credit_trade', name: 'Credit & Trade', color: '#38bdf8', role: 'Single-buyer credit cliff & demand cut' },
      { id: 'logistics_ports', name: 'Logistics & Ports', color: '#34d399', role: 'Port inventory overhang & queue drag' },
      { id: 'market_speculation', name: 'Speculation', color: '#f43f5e', role: '2.5× hoarding overshoot & margin unwind' },
    ],
    sliders: [
      { key: 'expansionWave', label: '2–4 Yr Expansion Capex Commitment', min: 0.0, max: 1.0, step: 0.05, def: 0.90, lo: 'Cancelled', hi: 'Full Mega-Mine Wave', fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'stimulusCut', label: 'Buyer Credit Stimulus Cut', min: 0.15, max: 1.0, step: 0.05, def: 0.85, lo: 'Sustained Boom', hi: 'Hard Credit Stop', fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'portInventoryBuild', label: 'Port Inventory Overhang', min: 0.10, max: 1.0, step: 0.05, def: 0.78, lo: 'Tight Ports', hi: 'Congested Docks', fmt: (v) => `${Math.round(v * 100)}%` },
    ],
    presets: [
      { id: 'cancel_capex', label: 'Cancel 2–4 Yr Capex', values: { expansionWave: 0.15, stimulusCut: 0.85, portInventoryBuild: 0.78 } },
      { id: 'restart_stim', label: 'Buyer Restarts Stimulus', values: { expansionWave: 0.90, stimulusCut: 0.40, portInventoryBuild: 0.78 }, extra: { creditReStimulus: 0.85 } },
      { id: 'tight_ports', label: 'Clear Port Overhang', values: { expansionWave: 0.90, stimulusCut: 0.85, portInventoryBuild: 0.20 } },
    ],
    phases: [
      { start: 1, end: 12, label: 'Observed Surge', twinId: 'market_speculation', thesis: 'Credit-fueled construction boom drives 2.53× hoarding overshoot before rolling over at Q12 (199.1) as port inventories build.' },
      { start: 13, end: 16, label: 'Margin Unwind', twinId: 'market_speculation', thesis: 'Speculative bubble burst (p=0.67) + single-buyer credit cliff flush spot down to ~147 before physical restocking pauses the drop.' },
      { start: 17, end: 19, label: 'Restock Bounce', twinId: 'logistics_ports', thesis: 'Brief cyclical destocking/restocking bounce (~161) traps bulls before committed mega-mine tonnage physically arrives at docks.' },
      { start: 20, end: 32, label: 'Low-Cost Capex Floor', twinId: 'resources_capex', thesis: 'Irreversible 2–4 yr low-cost producer expansions stay online permanently, resetting equilibrium down toward the low-cost floor (~58, −77%).' },
      { start: 33, end: 36, label: 'Attrition Base', twinId: 'credit_trade', thesis: 'High-cost marginal mines gradually shut in while cyclical restocking stabilizes spot near ~64 — still deeply below the old peak.' },
    ],
    defaultThesis: 'Why we project 58 (−77%) instead of a normal pullback: unplug "Resources & Capex" above to see why permanent low-cost supply resets the floor by −86 pts.',
  },

  C: {
    id: 'C',
    shortLabel: 'Case C · Home Prices',
    title: 'Case C · Nominal Home Price Index (Large Economy)',
    subtitle: '14 of 40 quarters visible. +400 bps rate hike hitting loose ARM/high-leverage underwriting with multi-decade unsold inventory.',
    domainFit: 'core',
    domainBadge: 'CORE PHYSICAL HIT',
    totalSteps: 40,
    cutoffStep: 14,
    peakRef: 130.79,
    deepLinkHref: './index.html',
    deepLinkLabel: 'Trade Lab ↗',
    reveal: {
      seriesLabel: 'Actual · US Housing (2006–16)',
      shortScore: 'MAPE 3.8% · r 0.922 · 0% overlap',
      postMortem: 'Hit: 3.8% MAPE across 26 quarters blind (r=0.922, 0% data overlap) · Miss: 2009–12 Fed + tax-credit plateau (~94.5) — missing Policy-Reaction brick.',
      actuals: [
        [15, 120.39], [16, 116.55], [17, 112.0], [18, 106.93], [19, 102.18], [20, 96.93],
        [21, 94.11], [22, 94.11], [23, 94.38], [24, 94.93], [25, 94.05], [26, 94.35],
        [27, 92.34], [28, 91.56], [29, 89.98], [30, 90.48], [31, 90.83], [32, 90.73],
        [33, 91.55], [34, 93.89], [35, 95.76], [36, 97.87], [37, 100.34], [38, 102.94],
        [39, 105.52], [40, 107.55],
      ],
    },
    analog: {
      episodeId: 'second_inflation_wave_1979_1982',
      channel: 'moraleProxy',
      mode: 'anchorPeak',
      label: '1979–82 Rate-Squeeze Stress Curve (Empirical, peak-aligned)',
      shortLabel: '1979–82 Rate Squeeze Analog',
    },
    cues: [
      'Mortgage standards loosened heavily; high-leverage & adjustable-rate resets ahead.',
      'Policy rate rose ~4 percentage points (+400 bps) over the prior two years.',
      'Unsold new-home inventory & investor buying sit at multi-decade highs (peak 130.8 → 123.8).',
    ],
    observed: [
      [1, 100.0], [2, 103.96], [3, 107.5], [4, 111.55], [5, 116.15], [6, 120.75],
      [7, 124.92], [8, 128.39], [9, 130.79], [10, 129.85], [11, 129.85],
      [12, 128.87], [13, 127.62], [14, 123.82],
    ],
    twins: [
      { id: 'credit_trust', name: 'Credit & Trust Cliffs', color: '#f43f5e', role: '0.42 freeze cliff & 4.67× slow rebuild' },
      { id: 'leverage_banking', name: 'Leverage & Banking', color: '#f59e0b', role: 'ARM reset contagion & liquidity freeze' },
      { id: 'urban_affordability', name: 'Urban Affordability', color: '#38bdf8', role: '>45% rent-burden cliff & unsold stock' },
      { id: 'policy_rescue', name: 'Policy & Rescue', color: '#34d399', role: 'Rate cuts & bank recapitalization speed' },
    ],
    sliders: [
      { key: 'leverageArmShare', label: 'High-Leverage / ARM Share', min: 0.15, max: 1.0, step: 0.05, def: 0.88, lo: 'Strict Fixed-Rate', hi: 'Loose ARM Wave', fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'rateHikeSev', label: 'Policy Rate Hike Severity', min: 0.20, max: 1.0, step: 0.05, def: 0.82, lo: '+100 bps', hi: '+500 bps', fmt: (v) => `+${Math.round(v * 488)} bps` },
      { key: 'policyRescueSpeed', label: 'Central Bank Rescue / Recap Speed', min: 0.10, max: 1.0, step: 0.05, def: 0.55, lo: 'Delayed / Laissez-Faire', hi: 'Rapid Recap + Cuts', fmt: (v) => `${Math.round(v * 100)}%` },
    ],
    presets: [
      { id: 'strict_underwrite', label: 'Strict Underwriting', values: { leverageArmShare: 0.25, rateHikeSev: 0.82, policyRescueSpeed: 0.55 }, extra: { unsoldInventory: 0.45 } },
      { id: 'early_recap', label: 'Earlier Cuts + Recap', values: { leverageArmShare: 0.88, rateHikeSev: 0.45, policyRescueSpeed: 0.90 } },
      { id: 'no_rescue', label: 'Delayed Policy Rescue', values: { leverageArmShare: 0.88, rateHikeSev: 0.82, policyRescueSpeed: 0.15 } },
    ],
    phases: [
      { start: 1, end: 14, label: 'Run-Up & Crack', twinId: 'urban_affordability', thesis: 'Rent-to-wage burden crosses the 45% affordability cliff (0.544) while +400 bps rate hikes tip nominal HPI into −3.0% QoQ momentum at Q14.' },
      { start: 15, end: 22, label: '<0.42 Credit Freeze', twinId: 'credit_trust', thesis: 'ARM resets & bank liquidity stress punch credit health below the 0.42 Credit-Freeze Cliff, triggering multi-year forced-sale grind.' },
      { start: 23, end: 29, label: 'Sticky Foreclosure Trough', twinId: 'leverage_banking', thesis: 'Nominal housing stickiness drags the trough out to Q27 (~84.7, −35.2% from peak) as unsold inventory slowly clears.' },
      { start: 30, end: 40, label: '4.67× Slow Rebuild', twinId: 'policy_rescue', thesis: 'Even after recapitalization and rate cuts, credit trust rebuilds 4.67× slower than it broke — recovering only to ~110.3 (−15.6% below peak) by Q40.' },
    ],
    defaultThesis: 'Why it grinds for 13 quarters instead of V-bouncing: unplug "Credit & Trust Cliffs" or pull ARM Share down to watch the 0.42 freeze vanish.',
  },

  A: {
    id: 'A',
    shortLabel: 'Case A · Social Ads (Transfer)',
    title: 'Case A · Combined Ad-Funded Social Platforms (Out-of-Domain Transfer)',
    subtitle: '11 of 28 quarters visible. Honest cross-domain test mapping digital ad-tech cues onto Signal Loss, Rate Drag, and Tech S-Curve twins.',
    domainFit: 'transfer',
    domainBadge: 'STRUCTURAL TRANSFER',
    totalSteps: 28,
    cutoffStep: 11,
    peakRef: 195.34,
    deepLinkHref: './index.html',
    deepLinkLabel: 'Trade Lab ↗',
    reveal: {
      seriesLabel: 'Actual · Meta + Snap (2019–25)',
      shortScore: '17/17 (100%) dir · r 0.950',
      postMortem: 'Hit: 17/17 (100%) exact direction out-of-domain (r=0.950) · Miss: 2023 AI targeting & efficiency snapback (400 vs 305) — missing Firm-Adaptation brick.',
      actuals: [
        [12, 227.11, 20.7], [13, 188.15, 7.5], [14, 194.4, -0.4], [15, 187.32, -4.1],
        [16, 217.34, -4.3], [17, 192.46, 2.3], [18, 214.75, 10.5], [19, 229.48, 22.5],
        [20, 269.35, 23.9], [21, 244.52, 27.1], [22, 261.78, 21.9], [23, 272.52, 18.8],
        [24, 324.36, 20.4], [25, 283.67, 16.0], [26, 317.33, 21.2], [27, 342.58, 25.7],
        [28, 400.13, 23.4],
      ],
    },
    analog: {
      episodeId: 'supply_chain_timber_shock_2020_2023',
      channel: 'grainPriceRatio',
      mode: 'normStep1',
      label: '2020–23 Post-Lockdown Demand Surge-Unwind (norm. Q1=100)',
      shortLabel: '2020–23 Demand Unwind Analog',
    },
    cues: [
      'Platform rule change cutting user-tracking data advertisers price on (signal shock).',
      'Prior lockdown demand surge creates steep YoY base comps alongside rising rates.',
      'Fast-growing rival format taking attention share — tests incumbent retooling speed.',
    ],
    observed: [
      [1, 100.0, 26.2], [2, 112.19, 28.0], [3, 117.54, 29.0], [4, 140.56, 25.1],
      [5, 118.2, 18.2], [6, 124.31, 10.8], [7, 143.85, 22.4], [8, 188.23, 33.9],
      [9, 174.97, 48.0], [10, 195.22, 57.0], [11, 195.34, 35.8],
    ],
    twins: [
      { id: 'signals_visibility', name: 'Signals & Visibility', color: '#f43f5e', role: 'Tracking cut & pricing lag friction' },
      { id: 'tech_retooling', name: 'Tech Diffusion', color: '#34d399', role: 'Ad-stack S-curve retooling speed' },
      { id: 'credit_macro', name: 'Credit & Macro Rates', color: '#f59e0b', role: 'Rate tightening ad-spend velocity drag' },
      { id: 'platform_rivalry', name: 'Platform Rivalry', color: '#38bdf8', role: 'Rival format attention & rent erosion' },
    ],
    sliders: [
      { key: 'signalShock', label: 'Tracking / Signal Cut Severity', min: 0.05, max: 1.0, step: 0.05, def: 0.65, lo: 'Full Tracking', hi: 'Severe Signal Blackout', fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'retoolSpeed', label: 'Incumbent Retooling Speed (Large vs Small)', min: 0.10, max: 1.0, step: 0.04, def: 0.72, lo: 'Small-Platform Stall', hi: 'Fast AI/1P Retool', fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'rateShock', label: 'Macro Inflation & Rate Drag', min: 0.10, max: 1.0, step: 0.05, def: 0.62, lo: 'Easy Money', hi: 'Tight Ad Budgets', fmt: (v) => `${Math.round(v * 100)}%` },
    ],
    presets: [
      { id: 'no_tracking_cut', label: 'No Tracking Cut', values: { signalShock: 0.10, retoolSpeed: 0.72, rateShock: 0.62 } },
      { id: 'small_trap', label: 'Small-Platform Trap', values: { signalShock: 0.65, retoolSpeed: 0.12, rateShock: 0.62 }, extra: { rivalPressure: 0.80 } },
      { id: 'mild_macro', label: 'Soft Macro Landing', values: { signalShock: 0.65, retoolSpeed: 0.72, rateShock: 0.20 } },
    ],
    phases: [
      { start: 1, end: 11, label: 'Observed + Lockdown Peak', twinId: 'credit_macro', thesis: 'Visible Q4 seasonal cycle plus lockdown pull-forward drives +57% YoY peak at Q10, setting up brutal YoY base comparisons.' },
      { start: 12, end: 13, label: 'Q4 Lag', twinId: 'signals_visibility', thesis: 'Q4 seasonality pushes step 12 to ~220.9 (+17.3% YoY), masking the tracking signal cut & rate tightening biting underneath.' },
      { start: 14, end: 18, label: 'YoY Contraction Trough', twinId: 'signals_visibility', thesis: 'Signal loss + rate tightening + rival format drive 5 quarters of negative YoY growth (worst −9.5% at Q15; index trough ~171.5 at Q17).' },
      { start: 19, end: 28, label: 'S-Curve Retool Rebound', twinId: 'tech_retooling', thesis: 'Large-platform first-party/AI ad retooling clears the S-curve inflection at Q19 (+3.5% YoY) to ~304.9; unplug "Tech Diffusion" to see the small-platform trap (~264).' },
    ],
    defaultThesis: 'Out-of-domain transfer: composes Signal Loss + Rate Drag + Tech S-Curve to split giants (305) from stalled small rivals (264).',
  },
};

export class ColdTestRuntime {
  constructor(etmc, ettn, etsn, slices, crises) {
    this.etmc = etmc;
    this.ettn = ettn;
    this.etsn = etsn;
    this.slices = slices;
    this.crises = crises;
    this._qFactorA = this._computeCaseAQFactors();
    this.sealed = {
      B: this.simulate('B', this.getDefaultState('B')),
      C: this.simulate('C', this.getDefaultState('C')),
      A: this.simulate('A', this.getDefaultState('A')),
    };
  }

  static async load() {
    const [etmcBuf, ettnBuf, etsnBuf, slices, crises] = await Promise.all([
      fetch('./assets/harvest/multimodal-corridors.v1.etbuf').then((r) => r.arrayBuffer()),
      fetch('./assets/harvest/trade-network-partners.v1.etbuf').then((r) => r.arrayBuffer()),
      fetch('./assets/harvest/strategic-network-dynamics.v1.etbuf').then((r) => r.arrayBuffer()),
      fetch('./assets/harvest/cold-test-slices.v1.json').then((r) => r.json()),
      fetch('./assets/harvest/historical-crisis-benchmarks.v1.json').then((r) => r.json()),
    ]);
    return new ColdTestRuntime(
      decodeEtmc0001(etmcBuf),
      decodeEttn0001(ettnBuf),
      decodeEtsn0001(etsnBuf),
      slices,
      crises,
    );
  }

  getDefaultState(caseId) {
    const def = CASE_DEFS[caseId];
    const sliders = {};
    for (const s of def.sliders) sliders[s.key] = s.def;
    const twins = {};
    for (const t of def.twins) twins[t.id] = true;
    return { sliders, twins, extra: {} };
  }

  getHistoricalAnalog(caseId) {
    const def = CASE_DEFS[caseId];
    const cfg = def.analog;
    const ep = this.crises.episodes.find((e) => e.id === cfg.episodeId);
    if (!ep || !ep.canonical30Step || !ep.canonical30Step[cfg.channel]) return null;
    const raw = ep.canonical30Step[cfg.channel];
    const n = raw.length;
    const pts = [];
    if (cfg.mode === 'anchorPeak') {
      // Align empirical stress trajectory to the observed peak step (step 9 for Case C)
      const peakStep = 9;
      const base0 = raw[0] || 1.0;
      const spanSteps = def.totalSteps - peakStep;
      for (let i = 0; i < n; i++) {
        const step = peakStep + (i / (n - 1)) * spanSteps;
        const val = def.peakRef * (raw[i] / base0);
        pts.push({ step, index: Number(val.toFixed(2)) });
      }
    } else {
      const base0 = raw[0] || 1.0;
      for (let i = 0; i < n; i++) {
        const step = 1 + (i / (n - 1)) * (def.totalSteps - 1);
        const val = 100.0 * (raw[i] / base0);
        pts.push({ step, index: Number(val.toFixed(2)) });
      }
    }
    return {
      label: cfg.label,
      shortLabel: cfg.shortLabel,
      period: ep.period,
      points: pts,
    };
  }

  _computeCaseAQFactors() {
    const vis = CASE_DEFS.A.observed;
    const xs = vis.map(([s]) => s);
    const ys = vis.map(([, v]) => Math.log(v));
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0)
      / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const intercept = my - slope * mx;
    const qBuckets = { 1: [], 2: [], 3: [], 0: [] };
    for (const [s, v] of vis) {
      qBuckets[s % 4].push(v / Math.exp(intercept + slope * s));
    }
    const qFactor = {};
    for (const k of [0, 1, 2, 3]) {
      qFactor[k] = qBuckets[k].reduce((a, b) => a + b, 0) / qBuckets[k].length;
    }
    const gm = Math.pow(qFactor[0] * qFactor[1] * qFactor[2] * qFactor[3], 0.25);
    for (const k of [0, 1, 2, 3]) qFactor[k] /= gm;
    return qFactor;
  }

  simulate(caseId, state) {
    if (caseId === 'B') return this._simCaseB(state);
    if (caseId === 'C') return this._simCaseC(state);
    return this._simCaseA(state);
  }

  _simCaseB(state) {
    const { sliders, twins, extra = {} } = state;
    const expansionWave = twins.resources_capex ? sliders.expansionWave : 0.0;
    const stimulusCut = twins.credit_trade ? sliders.stimulusCut : 0.10;
    const portInventoryBuild = twins.logistics_ports ? sliders.portInventoryBuild : 0.08;
    const specActive = twins.market_speculation ? 1.0 : 0.0;
    const creditReStimulus = extra.creditReStimulus ?? 0.55;

    const sB = this.slices.caseB;
    const bubBurstProb = sB.bubBurstProb * specActive;
    const bubMargin = sB.bubMargin;
    const lowCostFloor = sB.lowCostFloor;
    const highCostFloor = sB.highCostFloor;
    // Live public ETSN0001 & ETTN0001 kernel evaluations
    const debtCliff = sampleDebtTrapVulnerability(this.etsn, 2, 0.80, stimulusCut);
    const trustMid = sampleTrustHysteresis(this.ettn, 2, stimulusCut, 0.35);

    let price = CASE_DEFS.B.observed[CASE_DEFS.B.observed.length - 1][1];
    let inventoryOverhang = portInventoryBuild;
    let supplyWaveActive = 0.0;
    let peakSupplyWave = 0.0;
    const forecast = [];

    for (let s = 13; s <= 36; s++) {
      const dt = s - 12;
      const burstDrag = dt <= 5
        ? bubBurstProb * bubMargin * stimulusCut * 0.24 * Math.exp(-0.32 * (dt - 1))
        : 0;
      const restockBounce = (dt >= 4 && dt <= 8)
        ? (1.0 - portInventoryBuild * 0.55) * 0.075 * Math.sin(((dt - 3) / 5) * Math.PI)
        : 0;
      const capRamp = clamp((dt - 5) / 11, 0, 1);
      const permanentExpansion = expansionWave * (capRamp * capRamp * (3 - 2 * capRamp));
      const highCostAttrition = dt > 13 ? clamp((dt - 13) / 14, 0, 1) * 0.38 : 0;
      supplyWaveActive = Math.max(0, permanentExpansion - highCostAttrition);
      if (supplyWaveActive > peakSupplyWave) peakSupplyWave = supplyWaveActive;

      const demandLevel = 1.0 + 0.55 * (1.0 - stimulusCut)
        + 0.24 * creditReStimulus * clamp((dt - 14) / 10, 0, 1);
      const supplyLevel = 1.0 + 0.78 * supplyWaveActive + 0.24 * inventoryOverhang;
      const costAnchor = 0.70 * lowCostFloor + 0.30 * highCostFloor * (1.0 - 0.65 * permanentExpansion);
      const eqIndex = 95.75 * costAnchor * Math.pow(demandLevel / supplyLevel, 1.45);

      inventoryOverhang = clamp(
        inventoryOverhang * 0.84 + supplyWaveActive * 0.32 - (price < eqIndex * 1.05 ? 0.14 : 0.04),
        0.08,
        1.0,
      );
      const reversion = (eqIndex - price) * (dt <= 6 ? 0.24 : 0.30);
      price = Math.max(42.0, price * (1.0 - burstDrag + restockBounce) + reversion);

      forecast.push({
        step: s,
        index: Number(price.toFixed(2)),
        eqIndex: Number(eqIndex.toFixed(1)),
        supplyWave: Number(supplyWaveActive.toFixed(2)),
        invOverhang: Number(inventoryOverhang.toFixed(2)),
      });
    }

    const summary = this._summarize(forecast, CASE_DEFS.B.peakRef);
    // Nonlinear cliff indicator: Capex Flood × Demand Cliff ratio (trips above 0.55)
    const floodScore = clamp(expansionWave * 0.65 + stimulusCut * 0.35, 0, 1);
    const cliffState = floodScore >= 0.62 ? 'tripped' : (floodScore >= 0.38 ? 'stressed' : 'stable');
    return {
      caseId: 'B',
      forecast,
      summary,
      metrics: { debtCliff, trustMid, peakSupplyWave },
      cliff: {
        label: 'Cost-Curve Reset vs Demand Cliff',
        valueText: `${Math.round(floodScore * 100)}% (threshold 62%)`,
        fillPct: Math.round(floodScore * 100),
        thresholdPct: 62,
        status: cliffState,
        note: cliffState === 'tripped'
          ? `Low-cost supply wave + credit cliff reset equilibrium below old marginal floor (debt multiplier ${debtCliff.toFixed(2)}×).`
          : cliffState === 'stressed'
            ? 'Cyclical pullback without permanent cost-curve collapse — floor holds above 105.'
            : 'Demand or capex discipline protects spot near historical baseline.',
      },
    };
  }

  _simCaseC(state) {
    const { sliders, twins, extra = {} } = state;
    const rateHikeSev = sliders.rateHikeSev;
    const leverageArmShare = twins.leverage_banking ? sliders.leverageArmShare : 0.15;
    const unsoldInventory = twins.urban_affordability ? (extra.unsoldInventory ?? 0.85) : 0.15;
    const policyRescueSpeed = twins.policy_rescue ? sliders.policyRescueSpeed : 0.08;
    const creditCliffEnabled = twins.credit_trust;

    const sC = this.slices.caseC;
    const stress = leverageArmShare * rateHikeSev;
    const bankRunProb = interp1D16(sC.bankRunProb16, stress);
    const liqFreeze = interp1D16(sC.liqFreeze16, stress);
    const bubBurst = interp2D16(sC.bubBurst16x16, unsoldInventory, leverageArmShare);
    const marginContagion = interp2D16(sC.marginContagion16x16, unsoldInventory, leverageArmShare);
    const rentShare = twins.urban_affordability ? sC.rentShare : 0.34;
    // Live public ETTN0001 trust hysteresis evaluation
    const trustDrop = sampleTrustHysteresis(this.ettn, 2, stress, 0.20);

    let hpi = CASE_DEFS.C.observed[CASE_DEFS.C.observed.length - 1][1];
    let creditHealth = 0.48;
    let minCreditHealth = 0.48;
    let invOverhang = unsoldInventory;
    let momentum = (123.82 - 127.62) / 127.62;
    const forecast = [];

    for (let s = 15; s <= 40; s++) {
      const dt = s - 14;
      const armResetPulse = dt <= 16
        ? leverageArmShare * Math.sin(clamp((dt + 1) / 17, 0, 1) * Math.PI)
        : 0;

      const creditDrop = bankRunProb * liqFreeze * armResetPulse * 0.13;
      const healRate = creditCliffEnabled ? 0.042 : 0.125;
      const creditHeal = (dt >= 9 ? policyRescueSpeed : policyRescueSpeed * 0.20) * healRate * (1.0 - creditHealth);
      creditHealth = clamp(creditHealth - creditDrop + creditHeal, 0.14, 0.92);
      if (creditHealth < minCreditHealth) minCreditHealth = creditHealth;

      const freezeActive = (creditCliffEnabled && creditHealth < 0.42)
        ? (0.42 - creditHealth) / 0.42
        : 0.0;

      invOverhang = clamp(
        invOverhang * 0.92 + armResetPulse * 0.10 * (1.0 + 0.35 * freezeActive) - (dt > 12 ? 0.060 : 0.020),
        0.05,
        1.0,
      );

      const forcedSaleDrag = (bubBurst * marginContagion * armResetPulse * 0.013)
        + (freezeActive * 0.017)
        + (invOverhang * rateHikeSev * (dt <= 10 ? 0.010 : 0.003));
      const fundamentalPull = (dt >= 14 ? (1.0 - invOverhang) * policyRescueSpeed * 0.025 : 0.0)
        + (hpi < 98 ? (98 - hpi) * 0.0014 : 0.0);
      const qRet = clamp(0.62 * momentum - forcedSaleDrag + fundamentalPull, -0.036, 0.024);

      hpi = hpi * (1.0 + qRet);
      momentum = qRet;

      forecast.push({
        step: s,
        index: Number(hpi.toFixed(2)),
        creditHealth: Number(creditHealth.toFixed(3)),
        invOverhang: Number(invOverhang.toFixed(2)),
      });
    }

    const summary = this._summarize(forecast, CASE_DEFS.C.peakRef);
    // Cliff indicator: credit freeze severity (trips when minCreditHealth < 0.42 and creditCliffEnabled)
    const stressFill = clamp(1.0 - minCreditHealth, 0, 1);
    const tripped = creditCliffEnabled && minCreditHealth < 0.42;
    const cliffState = tripped ? 'tripped' : (minCreditHealth < 0.47 ? 'stressed' : 'stable');
    return {
      caseId: 'C',
      forecast,
      summary,
      metrics: { bankRunProb, liqFreeze, rentShare, minCreditHealth, trustDrop },
      cliff: {
        label: 'Min Credit Health vs 0.42 Freeze Cliff',
        valueText: `${minCreditHealth.toFixed(2)} (cliff < 0.42)`,
        fillPct: Math.round(stressFill * 100),
        thresholdPct: 58, // 1 - 0.42 = 0.58 stress threshold
        status: cliffState,
        note: tripped
          ? `Credit breached 0.42 cliff (min ${minCreditHealth.toFixed(2)}); rent burden ${(rentShare * 100).toFixed(0)}% (>45%) locks in 4.67× slower rebuild.`
          : 'Credit stays above the 0.42 freeze threshold — shallow cyclical dip instead of a multi-year grind.',
      },
    };
  }

  _simCaseA(state) {
    const { sliders, twins, extra = {} } = state;
    const signalShock = twins.signals_visibility ? sliders.signalShock : 0.05;
    const retoolSpeed = twins.tech_retooling ? sliders.retoolSpeed : 0.04;
    const rateShock = twins.credit_macro ? sliders.rateShock : 0.05;
    const rivalPressure = twins.platform_rivalry ? (extra.rivalPressure ?? 0.58) : 0.08;

    const sA = this.slices.caseA;
    const sigLag = sampleRumorLagArbitrage(this.etsn, 3, 0.75, 1.0 - signalShock);
    const techRate = twins.tech_retooling ? interp1D16(sA.techRate16, retoolSpeed) : 0.0;
    const rentDrag = interp1D16(sA.rentDrag16, 1.0 - rivalPressure);
    const velRatio = interp1D16(sA.velTight16, rateShock) / Math.max(sA.velCalm, 0.5);

    const kern = new StrategicNetworkKernel(this.ettn, this.etmc, this.etsn);
    kern.reset(3, 2, 2, 0, 0);

    const qFactor = this._qFactorA;
    const vis = CASE_DEFS.A.observed;
    let deseasonLevel = vis[vis.length - 1][1] / qFactor[11 % 4];
    let techRetool = 0.08;
    const baseSlopeQ = 0.044;
    const forecast = [];
    let worstYoY = 999;
    let worstYoYStep = 12;

    for (let s = 12; s <= 28; s++) {
      const dt = s - 11;
      const shockDecay = Math.max(0, 1.0 - (dt - 1) / 8.5);
      const ratePulse = dt <= 6
        ? rateShock * Math.min(1.0, dt / 2.5)
        : rateShock * Math.max(0.15, 1.0 - (dt - 6) / 10.0);
      const shock8 = [
        signalShock * 0.45 * shockDecay,
        rivalPressure * 0.40 * shockDecay,
        signalShock * 0.30 * shockDecay,
        0, 0, 0,
        ratePulse * 0.35,
        ratePulse * 0.50,
      ];
      const st = kern.step(shock8, {
        mode: 8, weather: 0, distNorm: 0.4, slopeNorm: 0.1, enforcementNorm: 0.4,
        envoyEffort: retoolSpeed * Math.min(1.0, dt / 6.0),
        conflictHazard: rivalPressure * 0.35,
        hopDistNorm: 0.6,
        signalTowerCoverage: clamp(1.0 - signalShock * shockDecay + 0.55 * techRetool, 0, 1),
        monopolyControl: clamp(0.65 - rivalPressure * 0.25, 0, 1),
        rivalDependency: 0.2,
        bridgeCutSeverity: signalShock * 0.35 * shockDecay,
      });

      techRetool = clamp(techRetool + techRate * 0.14 * (0.25 + techRetool) * (1.0 - techRetool), 0, 1);

      const tradeVolFactor = clamp(st.effectiveTradeVolume, 0.55, 1.35);
      const trackingDrag = signalShock * (1.0 - techRetool) * 0.058 * (dt <= 7 ? 1.0 : 0.45);
      const macroDrag = (1.0 - velRatio) * (dt <= 6 ? 0.12 : 0.03);
      const rivalDrag = rivalPressure * rentDrag * 0.045 * (1.0 - 0.65 * techRetool);
      const retoolTailwind = techRetool * 0.022;
      const basePullback = dt <= 4 ? -0.018 * (5 - dt) / 4 : 0.0;

      const qGrowth = baseSlopeQ * (0.65 + 0.35 * tradeVolFactor)
        + retoolTailwind - trackingDrag - macroDrag - rivalDrag + basePullback;
      deseasonLevel = deseasonLevel * (1.0 + qGrowth);
      const predIndex = deseasonLevel * qFactor[s % 4];
      const prev4 = s - 4 <= 11 ? vis[s - 5][1] : forecast[s - 4 - 12].index;
      const yoyPct = ((predIndex / prev4) - 1.0) * 100.0;
      if (yoyPct < worstYoY) { worstYoY = yoyPct; worstYoYStep = s; }

      forecast.push({
        step: s,
        index: Number(predIndex.toFixed(2)),
        yoyPct: Number(yoyPct.toFixed(1)),
        techRetool: Number(techRetool.toFixed(3)),
      });
    }

    const summary = this._summarize(forecast, CASE_DEFS.A.peakRef);
    summary.worstYoY = Number(worstYoY.toFixed(1));
    summary.worstYoYStep = worstYoYStep;
    summary.finalRetool = Number(techRetool.toFixed(2));

    const squeezeScore = clamp(signalShock * 0.50 + rateShock * 0.30 + (1.0 - techRetool) * 0.35, 0, 1);
    const cliffState = worstYoY < -5 ? 'tripped' : (worstYoY < 2 ? 'stressed' : 'stable');
    return {
      caseId: 'A',
      forecast,
      summary,
      metrics: { sigLag, techRate, velRatio, finalRetool: techRetool },
      cliff: {
        label: 'Signal Loss × Retooling Inflection',
        valueText: `Worst YoY ${worstYoY >= 0 ? '+' : ''}${worstYoY.toFixed(1)}% (Q${worstYoYStep})`,
        fillPct: Math.round(squeezeScore * 100),
        thresholdPct: 52,
        status: cliffState,
        note: techRetool > 0.65
          ? `Retooling S-curve reaches ${Math.round(techRetool * 100)}% — recovers to ${summary.endVal.toFixed(1)} after Q${worstYoYStep} YoY trough.`
          : `Retooling stalled (${Math.round(techRetool * 100)}%) — small-platform trap permanently caps recovery at ${summary.endVal.toFixed(1)}.`,
      },
    };
  }

  _summarize(forecast, peakRef) {
    let minPt = forecast[0];
    let maxPt = forecast[0];
    for (const pt of forecast) {
      if (pt.index < minPt.index) minPt = pt;
      if (pt.index > maxPt.index) maxPt = pt;
    }
    const endPt = forecast[forecast.length - 1];
    return {
      troughStep: minPt.step,
      troughVal: minPt.index,
      drawdownPct: Number((((minPt.index / peakRef) - 1) * 100).toFixed(1)),
      endStep: endPt.step,
      endVal: endPt.index,
      postMaxStep: maxPt.step,
      postMaxVal: maxPt.index,
    };
  }
}
