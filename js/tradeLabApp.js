/**
 * EcoTwin — Phase 6b Sins-Grade Two-Lens Strategic Trade Workbench (web/trade-lab.html).
 *
 * Orchestrates:
 *   - StrategicNetworkKernel (ETW4 + wrapped ETW3 TradeNetworkKernel)
 *   - All 10 Emergent Strategic Mechanics (Monetary Culture Waves, Trade Spine Glow,
 *     Physical Envoys, Smuggler's X-Ray Lens, Rumor-Speed & Signal Towers, Break-of-Bulk
 *     Toll Barons, 12-Month Seasonal Ice-Road/Mud Rewiring, Debt-Trap Cascade,
 *     Counterfactual Ghost Timeline Fork & Scrubber, Semantic Zoom Hash Sync)
 *   - Unified Camera Transform (cursor-anchored zoom 0.65x..3.2x, 5px deadzone drag pan,
 *     double-click reset, exact screenToWorld/worldToScreen hit-testing)
 *   - Mutually Exclusive Lenses: Command (Hero Map + Ghost Bar + 2-Chart Inspector) vs
 *     Atlas (Read-Only 6-Panel Analytical Dashboard)
 *
 * Zero external CDNs, zero unsafe HTML string-injection sinks, 100% vanilla ESM.
 */

import {
  TRANSPORT_MODES_10,
  TRANSPORT_MODES_10_SHORT,
  TRADE_ERAS,
  NETWORK_SCALES,
  NETWORK_SCALE_COUNTS,
  TRADE_TOPOLOGIES,
  TRADE_CLIFF_BANDS,
  MONETARY_REGIMES,
  WEATHER_REGIMES,
  COMMODITIES,
  sampleModalCostSpeed,
  sampleTransshipment,
  sampleEraOptimalMode,
  sampleTrustHysteresis,
  classifyTradeCliffBand,
} from './tradeNetworkKernel.js';

import {
  CLIMATE_ZONES,
  MONTH_NAMES,
  StrategicNetworkKernel,
  sampleSeasonalTopology,
  sampleTollMonopolyLeverage,
  loadStrategicAssets,
} from './strategicNetworkKernel.js';

import {
  MIN_DIST_KM,
  MAX_DIST_KM,
  SMUGGLING_CLIFF,
  CREDIT_FREEZE_CLIFF,
  HORIZON,
  MODE_COLORS,
  MONETARY_COLORS,
  clamp,
  distKmToNorm,
  slopeDegToNorm,
  prepCanvas,
  drawGhostTimelineSparkline,
  renderInspectorCharts,
  renderAtlasDashboard,
} from './tradeLabLenses.js';

// ---------------------------------------------------------------------------
// Domain Display Tables & 64-Settlement Roster
// ---------------------------------------------------------------------------

const ERA_MAX_MODE_EXCL = Object.freeze([3, 6, 8, 10]);

const ERA_DISPLAY = Object.freeze(['Frontier', 'Road&Sail', 'Rail', 'Modern']);
const TOPOLOGY_DISPLAY = Object.freeze(['Fjord', 'River', 'Highland', 'Mesh']);
const CLIMATE_SHORT = Object.freeze(['Temp', 'Boreal', 'Alpine', 'Coast']);
const ROLE_DISPLAY = Object.freeze({
  hub: 'Trade Hub',
  port: 'Maritime Hub',
  border: 'Border Post',
  rural: 'Settlement',
});

const BAND_SHORT_LABELS = Object.freeze(['RESILIENT', 'STRESS', 'SPIRAL', 'COLLAPSE']);
const BAND_FULL_LABELS = Object.freeze(['RESILIENT', 'STRESS', 'CONTAGION SPIRAL', 'NETWORK COLLAPSE']);

const SETTLEMENT_NAMES = Object.freeze([
  'Nordhavn', 'Bergvik', 'Kornmark', 'Malmberg', 'Vesterport', 'Solvik',
  'Eikdal', 'Rivenford', 'Oakhaven', 'Ironpass', 'Alderford', 'Saltmere',
  'Frostgate', 'Millbrook', 'Tideholm', 'Cinderford', 'Highridge', 'Skagen',
  'Linden', 'Drakfjord', 'Kestrel', 'Redbridge', 'Ashford', 'Galeport',
  'Ostran', 'Tarnvik', 'Kaldor', 'Sundby', 'Thornwall', 'Cragmoor',
  'Dalvik', 'Halmstad', 'Ryeport', 'Mireholm', 'Norrby', 'Stavanger',
  'Visby', 'Lubeck', 'Bremen', 'Antwerp', 'Bruges', 'Danzig',
  'Riga', 'Novgorod', 'Krakow', 'Genoa', 'Venice', 'Marseille',
  'Lyon', 'Basel', 'Ulm', 'Prague', 'Calais', 'Hull',
  'Lisbon', 'Cadiz', 'Barrow', 'Fallow', 'Brink', 'Weymouth',
  'Valkyr', 'Stonybrook', 'Hearth', 'Bramble',
]);

const PRESET_SHORT_TITLES = Object.freeze({
  first_rail_steam_globalization_1870_1913: '1870–1913 · First Rail & Steam',
  wwi_maritime_blockade_1913_1924: '1913–1924 · WWI Maritime Blockade',
  smoot_hawley_tariff_spiral_1928_1938: '1928–1938 · Smoot-Hawley Spiral',
  wwii_corridor_collapse_1938_1952: '1938–1952 · WWII Corridor Collapse',
  oil_freight_volatility_1972_1985: '1972–1985 · OPEC Oil & Freight',
  great_trade_collapse_2007_2012: '2007–2012 · Great Trade Collapse',
  pandemic_intermodal_chokepoint_2019_2024: '2019–2024 · Pandemic Chokepoint',
  bts_commodity_distance_decay_profile: 'BTS CFS · Distance-Decay Profile',
});

// Overland road/caravan modes eligible for winter ice-road boost & spring mud thaw
const OVERLAND_MODES = new Set([0, 2, 3, 8]);
const WATER_MODES = new Set([1, 4, 5]);

// ---------------------------------------------------------------------------
// Helper Lookups & Deterministic PRNG
// ---------------------------------------------------------------------------

function getModeName(idx) { return TRANSPORT_MODES_10[clamp(idx, 0, 9)] || `Mode${idx}`; }
function getModeShort(idx) { return TRANSPORT_MODES_10_SHORT[clamp(idx, 0, 9)] || `M${idx}`; }
function getEraName(idx) { return TRADE_ERAS[clamp(idx, 0, 3)] || String(idx); }
function getMonetaryName(idx) { return MONETARY_REGIMES[clamp(idx, 0, 2)] || String(idx); }
function getScaleName(idx) { return NETWORK_SCALES[clamp(idx, 0, 2)] || String(idx); }
function getScaleCount(idx) { return NETWORK_SCALE_COUNTS[clamp(idx, 0, 2)] || 32; }
function getTopologyName(idx) { return TRADE_TOPOLOGIES[clamp(idx, 0, 3)] || String(idx); }
function getWeatherName(idx) { return WEATHER_REGIMES[clamp(idx, 0, 3)] || String(idx); }
function getClimateName(idx) { return CLIMATE_ZONES[clamp(idx, 0, 3)] || String(idx); }
function getMonthName(idx) { return MONTH_NAMES[((idx % 12) + 12) % 12] || 'Jan'; }
function fmtNodeCode(id) { return `N${String(id).padStart(2, '0')}`; }

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Deterministic Multi-Scale Trade Network Graph Generator (12 / 32 / 64)
// ---------------------------------------------------------------------------

function buildTradeNetworkGraph(scaleIndex, topoIndex) {
  const N = getScaleCount(scaleIndex);
  const rng = mulberry32((scaleIndex + 1) * 9733 + (topoIndex + 1) * 104729 + 20261217);
  const nodes = [];

  for (let i = 0; i < N; i++) {
    let u = 0.5;
    let v = 0.5;
    let role = 'rural';
    let tier = 0;

    if (topoIndex === 0) {
      const spineCount = Math.max(5, Math.round(N * 0.44));
      if (i < spineCount) {
        const frac = spineCount > 1 ? i / (spineCount - 1) : 0.5;
        u = 0.08 + frac * 0.84;
        v = 0.52 + Math.sin(frac * Math.PI * 2.15 - 0.4) * 0.16 + (rng() - 0.5) * 0.04;
        role = (i === 0 || i === spineCount - 1) ? 'border' : (i % 2 === 0 ? 'port' : 'hub');
        tier = (i % Math.max(2, Math.floor(spineCount / 5)) === 0) ? 2 : 1;
      } else {
        const idx = i - spineCount;
        const frac = (idx + 0.5) / Math.max(1, N - spineCount);
        const side = idx % 2 === 0 ? -1 : 1;
        const spineY = 0.52 + Math.sin(frac * Math.PI * 2.15 - 0.4) * 0.16;
        u = clamp(0.10 + frac * 0.80 + (rng() - 0.5) * 0.06, 0.06, 0.94);
        v = clamp(spineY + side * (0.16 + rng() * 0.21), 0.09, 0.91);
        role = (rng() < 0.22) ? 'border' : 'rural';
        tier = 0;
      }
    } else if (topoIndex === 1) {
      const mainCount = Math.max(4, Math.round(N * 0.30));
      if (i < mainCount) {
        const frac = mainCount > 1 ? i / (mainCount - 1) : 0.5;
        u = 0.10 + frac * 0.80;
        v = 0.24 + frac * 0.54 + Math.sin(frac * Math.PI * 2.0) * 0.07;
        role = i === mainCount - 1 ? 'port' : (i === 0 ? 'border' : 'hub');
        tier = (i === mainCount - 1 || i === Math.floor(mainCount / 2) || i === 0) ? 2 : 1;
      } else {
        const idx = i - mainCount;
        const branch = idx % 3;
        const depth = Math.floor(idx / 3) / Math.max(1, Math.ceil((N - mainCount) / 3));
        if (branch === 0) {
          u = clamp(0.28 + depth * 0.56 + (rng() - 0.5) * 0.08, 0.08, 0.93);
          v = clamp(0.11 + (1 - depth) * 0.26 + (rng() - 0.5) * 0.09, 0.08, 0.44);
          role = depth > 0.75 ? 'border' : 'rural';
        } else if (branch === 1) {
          u = clamp(0.10 + depth * 0.58 + (rng() - 0.5) * 0.08, 0.07, 0.88);
          v = clamp(0.56 + (1 - depth * 0.5) * 0.28 + (rng() - 0.5) * 0.08, 0.52, 0.92);
          role = depth > 0.78 ? 'port' : 'rural';
        } else {
          u = clamp(0.14 + depth * 0.72 + (rng() - 0.5) * 0.10, 0.08, 0.92);
          v = clamp(0.32 + depth * 0.36 + (rng() - 0.5) * 0.16, 0.12, 0.88);
          role = rng() < 0.28 ? 'hub' : (rng() < 0.35 ? 'border' : 'rural');
        }
        tier = role === 'hub' ? 1 : 0;
      }
    } else if (topoIndex === 2) {
      const passCount = scaleIndex === 0 ? 2 : 3;
      if (i < passCount) {
        const frac = passCount > 1 ? i / (passCount - 1) : 0.5;
        u = 0.48 + (rng() - 0.5) * 0.05;
        v = 0.22 + frac * 0.56;
        role = 'hub';
        tier = 2;
      } else {
        const idx = i - passCount;
        const west = idx % 2 === 0;
        const perSide = Math.ceil((N - passCount) / 2);
        const slot = Math.floor(idx / 2);
        const cols = Math.max(2, Math.ceil(Math.sqrt(perSide)));
        const rows = Math.max(2, Math.ceil(perSide / cols));
        const gx = slot % cols;
        const gy = Math.floor(slot / cols);
        const fx = cols > 1 ? gx / (cols - 1) : 0.5;
        const fy = rows > 1 ? gy / (rows - 1) : 0.5;
        u = west
          ? clamp(0.08 + fx * 0.29 + (rng() - 0.5) * 0.05, 0.06, 0.40)
          : clamp(0.60 + fx * 0.32 + (rng() - 0.5) * 0.05, 0.58, 0.94);
        v = clamp(0.11 + fy * 0.78 + (rng() - 0.5) * 0.07, 0.08, 0.92);
        if (slot === 0) {
          role = west ? 'hub' : 'port';
          tier = 2;
        } else if ((gx === 0 && west) || (gx === cols - 1 && !west)) {
          role = 'border';
          tier = slot < 3 ? 1 : 0;
        } else {
          role = rng() < 0.16 ? 'hub' : 'rural';
          tier = role === 'hub' ? 1 : 0;
        }
      }
    } else {
      if (i === 0) {
        u = 0.50;
        v = 0.50;
        role = 'hub';
        tier = 2;
      } else {
        const innerCount = Math.max(5, Math.round((N - 1) * 0.34));
        if (i <= innerCount) {
          const k = i - 1;
          const ang = (k / innerCount) * Math.PI * 2 - Math.PI / 2;
          const rx = 0.20 + (k % 2) * 0.04 + (rng() - 0.5) * 0.03;
          const ry = 0.21 + (k % 2) * 0.04 + (rng() - 0.5) * 0.03;
          u = clamp(0.50 + Math.cos(ang) * rx, 0.12, 0.88);
          v = clamp(0.50 + Math.sin(ang) * ry, 0.12, 0.88);
          role = k % 3 === 0 ? 'hub' : (k % 3 === 1 ? 'port' : 'rural');
          tier = role === 'hub' ? 2 : 1;
        } else {
          const outerCount = N - 1 - innerCount;
          const k = i - 1 - innerCount;
          const ring = outerCount > 24 && k >= Math.floor(outerCount * 0.5) ? 1 : 0;
          const half = Math.floor(outerCount * 0.5) || outerCount;
          const localN = ring === 0 ? Math.min(outerCount, half) : (outerCount - half);
          const localK = ring === 0 ? k : k - half;
          const ang = (localK / Math.max(1, localN)) * Math.PI * 2 + (ring * 0.25);
          const rx = ring === 0 ? 0.35 + (rng() - 0.5) * 0.04 : 0.43 + (rng() - 0.5) * 0.03;
          const ry = ring === 0 ? 0.34 + (rng() - 0.5) * 0.04 : 0.41 + (rng() - 0.5) * 0.03;
          u = clamp(0.50 + Math.cos(ang) * rx, 0.06, 0.94);
          v = clamp(0.50 + Math.sin(ang) * ry, 0.08, 0.92);
          role = localK % 3 === 0 ? 'border' : (localK % 5 === 0 ? 'port' : 'rural');
          tier = (role === 'port' && ring === 0) ? 1 : 0;
        }
      }
    }

    nodes.push({
      id: i,
      name: SETTLEMENT_NAMES[i % SETTLEMENT_NAMES.length],
      u,
      v,
      role,
      tier,
      baseWeight: 0.7 + rng() * 0.6,
      degree: 0,
      dominantMode: 3,
      isTollBaron: false,
      tollFeePerTonne: 0,
      tollCapturePct: 0,
    });
  }

  // Deterministic repulsion so nodes never overlap even at N=64
  const minSep = scaleIndex === 2 ? 0.068 : (scaleIndex === 1 ? 0.095 : 0.14);
  for (let iter = 0; iter < 18; iter++) {
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const dx = nodes[j].u - nodes[i].u;
        const dy = nodes[j].v - nodes[i].v;
        const dist = Math.hypot(dx, dy) || 0.001;
        if (dist < minSep) {
          const push = (minSep - dist) * 0.42;
          const nx = dx / dist;
          const ny = dy / dist;
          nodes[i].u = clamp(nodes[i].u - nx * push, 0.055, 0.945);
          nodes[i].v = clamp(nodes[i].v - ny * push, 0.085, 0.915);
          nodes[j].u = clamp(nodes[j].u + nx * push, 0.055, 0.945);
          nodes[j].v = clamp(nodes[j].v + ny * push, 0.085, 0.915);
        }
      }
    }
  }

  const edgeSet = new Set();
  const edges = [];

  const addEdge = (a, b) => {
    if (a === b) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}_${hi}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);

    const na = nodes[lo];
    const nb = nodes[hi];
    const dNorm = Math.hypot(na.u - nb.u, na.v - nb.v);
    const distanceKm = Math.round(clamp(18 + dNorm * 920, 15, 1100));

    let kind = 'spur';
    if (na.role === 'port' && nb.role === 'port') kind = 'coastal';
    else if (topoIndex === 1 && na.tier >= 1 && nb.tier >= 1) kind = 'river';
    else if (topoIndex === 0 && (na.role === 'port' || nb.role === 'port')) kind = 'coastal';
    else if (na.tier >= 1 && nb.tier >= 1) kind = 'trunk';
    else if (topoIndex === 2 && ((na.u < 0.50 && nb.u > 0.50) || (na.u > 0.50 && nb.u < 0.50))) kind = 'pass';

    edges.push({
      id: edges.length,
      a: lo,
      b: hi,
      kind,
      distanceKm,
      phase: rng(),
      mode: 3,
      speedKmh: 20,
      costPerTonne: 25,
      seasonalSpeedMult: 1.0,
      seasonalCapacityMult: 1.0,
      isSpine: false,
      isDebtKeystone: false,
    });
  };

  // Prim's MST guarantees 100% connected clean planar-ish network
  const inTree = new Uint8Array(N);
  inTree[0] = 1;
  for (let step = 1; step < N; step++) {
    let bestA = -1;
    let bestB = -1;
    let bestCost = 1e9;
    for (let i = 0; i < N; i++) {
      if (!inTree[i]) continue;
      for (let j = 0; j < N; j++) {
        if (inTree[j]) continue;
        let cost = Math.hypot(nodes[i].u - nodes[j].u, nodes[i].v - nodes[j].v);
        if (topoIndex === 2 && ((nodes[i].u < 0.42 && nodes[j].u > 0.56) || (nodes[j].u < 0.42 && nodes[i].u > 0.56))) {
          cost += 0.45;
        }
        if (cost < bestCost) {
          bestCost = cost;
          bestA = i;
          bestB = j;
        }
      }
    }
    if (bestA >= 0 && bestB >= 0) {
      inTree[bestB] = 1;
      addEdge(bestA, bestB);
    }
  }

  // Secondary corridors (~1.5x..1.85x MST)
  const targetEdges = Math.round(N * (topoIndex === 3 ? 1.85 : (topoIndex === 0 ? 1.45 : 1.62)));
  const candidates = [];
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      if (edgeSet.has(`${i}_${j}`)) continue;
      const dist = Math.hypot(nodes[i].u - nodes[j].u, nodes[i].v - nodes[j].v);
      const isHubPair = nodes[i].tier >= 1 && nodes[j].tier >= 1;
      const maxD = isHubPair ? 0.44 : (scaleIndex === 2 ? 0.19 : 0.28);
      if (dist > maxD) continue;
      if (topoIndex === 2 && ((nodes[i].u < 0.42 && nodes[j].u > 0.56) || (nodes[j].u < 0.42 && nodes[i].u > 0.56))) {
        continue;
      }
      candidates.push({ i, j, score: dist - (isHubPair ? 0.08 : 0.0) });
    }
  }
  candidates.sort((x, y) => x.score - y.score);
  const deg = new Uint8Array(N);
  for (const e of edges) { deg[e.a]++; deg[e.b]++; }
  for (const c of candidates) {
    if (edges.length >= targetEdges) break;
    if (deg[c.i] >= 6 || deg[c.j] >= 6) continue;
    addEdge(c.i, c.j);
    deg[c.i]++;
    deg[c.j]++;
  }

  // Precompute adjacency list for fast BFS hops, Trade Spine & Envoys
  const adj = Array.from({ length: N }, () => []);
  for (const e of edges) {
    adj[e.a].push({ to: e.b, edgeId: e.id });
    adj[e.b].push({ to: e.a, edgeId: e.id });
  }
  for (let i = 0; i < N; i++) nodes[i].degree = adj[i].length;

  return { scaleIndex, topoIndex, nodes, edges, adj };
}

function resolveEdgeMode(edge, nodes, era, etmc, slopeDeg, forcedRailSet) {
  if (forcedRailSet && forcedRailSet.has(edge.id)) return 7; // Promoted Debt-Trap RailTrunk
  const maxMode = ERA_MAX_MODE_EXCL[era] ?? 10;
  if (edge.kind === 'coastal') {
    if (era === 0) return 1;
    if (era <= 2) return 5;
    return edge.distanceKm > 380 ? 9 : 5;
  }
  if (edge.kind === 'river') {
    if (era === 0) return 1;
    return 4; // RiverBarge
  }
  if (edge.kind === 'pass') {
    if (era === 0) return 2;
    if (era === 1) return 3;
    if (era === 2) return 6;
    return 8;
  }
  if (edge.kind === 'trunk') {
    if (era === 0) return 2;
    if (era === 1) return edge.distanceKm > 150 ? 4 : 3;
    if (era === 2) return edge.distanceKm > 115 ? 7 : 6;
    return edge.distanceKm > 180 ? 7 : 8;
  }
  // Keep realistic rural feeder WagonRoads in eras 1..2 so winter ice-roads & Toll Barons shine
  const na = nodes[edge.a];
  const nb = nodes[edge.b];
  if (era >= 1 && era <= 2 && (na.tier === 0 || nb.tier === 0) && (edge.distanceKm < 145 || edge.id % 2 === 0)) {
    return 3; // WagonRoad feeder
  }
  if (etmc) {
    const distBin = clamp(Math.round(distKmToNorm(edge.distanceKm) * 15), 0, 15);
    const slopeBin = clamp(Math.round(slopeDegToNorm(slopeDeg) * 7), 0, 7);
    const opt = sampleEraOptimalMode(etmc, era, distBin, slopeBin);
    if (Number.isFinite(opt)) return clamp(Math.round(opt), 0, maxMode - 1);
  }
  return clamp(era === 0 ? 0 : (era === 1 ? 3 : (era === 2 ? 6 : 8)), 0, maxMode - 1);
}

// ---------------------------------------------------------------------------
// DOM References & App State
// ---------------------------------------------------------------------------

const byId = (id) => document.getElementById(id);

const els = {
  topTrust: byId('top-trust'),
  topSpread: byId('top-spread'),
  topRegimePill: byId('top-regime-pill'),
  topEtw3: byId('top-etw3'),
  topEtw4: byId('top-etw4'),
  btnLensCommand: byId('btn-lens-command'),
  btnLensAtlas: byId('btn-lens-atlas'),
  btnXrayTop: byId('btn-xray'),
  btnAltitudeMicro: byId('btn-altitude-micro'),
  btnExport: byId('btn-export-trade'),

  snapshotDrawer: byId('snapshot-drawer'),
  snapshotTitle: byId('snapshot-drawer-title'),
  snapshotJson: byId('snapshot-json'),
  snapshotStatus: byId('snapshot-status'),
  btnCopySnapshot: byId('btn-copy-snapshot'),
  btnDownloadSnapshot: byId('btn-download-snapshot'),
  btnCloseSnapshot: byId('btn-close-snapshot'),

  ctrlGraphMeta: byId('ctrl-graph-meta'),
  scaleBtns: Array.from(document.querySelectorAll('#scale-group [data-scale]')),
  topoBtns: Array.from(document.querySelectorAll('#topology-group [data-topo]')),

  ctrlSliceTag: byId('ctrl-slice-tag'),
  eraBtns: Array.from(document.querySelectorAll('#era-group [data-era]')),
  monetaryBtns: Array.from(document.querySelectorAll('#monetary-group [data-monetary]')),

  ctrlSeasonMeta: byId('ctrl-season-meta'),
  climateBtns: Array.from(document.querySelectorAll('#climate-group [data-climate]')),
  valMonth: byId('val-month'),
  sliderMonth: byId('slider-month'),
  btnSeasonCycle: byId('btn-season-cycle'),
  btnEnvoy: byId('btn-envoy'),
  btnTowers: byId('btn-towers'),
  btnDebtTrap: byId('btn-debt-trap'),
  btnXrayRail: byId('btn-xray-rail'),

  selectCorridor: byId('select-corridor'),
  btnClearPreset: byId('btn-clear-preset'),

  ctrlShockNorm: byId('ctrl-shock-norm'),
  shockBtns: Array.from(document.querySelectorAll('#shock-toggle-grid [data-shock]')),

  ctrlModeMeta: byId('ctrl-mode-meta'),
  sliderDist: byId('slider-dist'),
  valDist: byId('val-dist'),
  sliderSlope: byId('slider-slope'),
  valSlope: byId('val-slope'),
  sliderEnforce: byId('slider-enforce'),
  valEnforce: byId('val-enforce'),
  weatherBtns: Array.from(document.querySelectorAll('#weather-group [data-weather]')),

  ctrlTickMeta: byId('ctrl-tick-meta'),
  btnPlay: byId('btn-play'),
  btnStep: byId('btn-step'),
  btnReset: byId('btn-reset'),
  readoutSpread: byId('readout-spread'),
  readoutTrust: byId('readout-trust'),
  readoutCuts: byId('readout-cuts'),

  commandView: byId('command-view'),
  atlasView: byId('atlas-view'),

  panelASub: byId('panelA-sub'),
  panelAKpi: byId('panelA-kpi'),
  canvasNetwork: byId('canvas-network'),
  networkTooltip: byId('network-tooltip'),
  btnZoomIn: byId('btn-zoom-in'),
  btnZoomOut: byId('btn-zoom-out'),
  btnZoomReset: byId('btn-zoom-reset'),
  mapMechanicChips: byId('map-mechanic-chips'),

  btnForkGhost: byId('btn-fork-ghost'),
  btnClearGhost: byId('btn-clear-ghost'),
  ghostTickReadout: byId('ghost-tick-readout'),
  ghostDeltaChip: byId('ghost-delta-chip'),
  canvasGhostTimeline: byId('canvas-ghost-timeline'),
  sliderTimeline: byId('slider-timeline'),

  inspectorBadge: byId('inspector-badge'),
  btnClearSelection: byId('btn-clear-selection'),
  inspectorMetaChips: byId('inspector-meta-chips'),
  inspectorActions: byId('inspector-actions'),
  btnInspectorPrimary: byId('btn-inspector-primary'),
  btnInspectorFocus: byId('btn-inspector-focus'),
  insp1Title: byId('insp1-title'),
  insp1Sub: byId('insp1-sub'),
  insp1Kpi: byId('insp1-kpi'),
  insp1Foot: byId('insp1-foot'),
  canvasInspector1: byId('canvas-inspector-1'),
  insp2Title: byId('insp2-title'),
  insp2Sub: byId('insp2-sub'),
  insp2Kpi: byId('insp2-kpi'),
  insp2Foot: byId('insp2-foot'),
  canvasInspector2: byId('canvas-inspector-2'),

  atlasCanvases: {
    frontier: byId('atlas-canvas-frontier'),
    transship: byId('atlas-canvas-transship'),
    cliff: byId('atlas-canvas-cliff'),
    roi: byId('atlas-canvas-roi'),
    seasonal: byId('atlas-canvas-seasonal'),
    hysteresis: byId('atlas-canvas-hysteresis'),
  },
  atlasSubFrontier: byId('atlas-sub-frontier'),
  atlasKpiFrontier: byId('atlas-kpi-frontier'),
  atlasKpiTransship: byId('atlas-kpi-transship'),
  atlasSubCliff: byId('atlas-sub-cliff'),
  atlasKpiCliff: byId('atlas-kpi-cliff'),
  atlasSubRoi: byId('atlas-sub-roi'),
  atlasKpiRoi: byId('atlas-kpi-roi'),
  atlasSubSeasonal: byId('atlas-sub-seasonal'),
  atlasKpiSeasonal: byId('atlas-kpi-seasonal'),
  atlasSubHysteresis: byId('atlas-sub-hysteresis'),
  atlasKpiHysteresis: byId('atlas-kpi-hysteresis'),
};

const app = {
  ready: false,
  assets: null,
  kernel: null,
  scratchKernel: null,

  // Core trade controls
  scaleIndex: 1,    // 32 Provincial
  topoIndex: 1,     // River Basin
  era: 2,           // Early Rail
  monetary: 1,      // SilverCoinage
  weather: 0,       // Dry
  commodity: 2,     // Grain
  distKm: 220,
  slopeDeg: 2.0,
  enforcement: 0.45,
  activePresetId: '',

  // Phase 6b strategic state
  lens: 'command',  // 'command' | 'atlas'
  xrayMode: false,
  climateZone: 0,   // 0 TemperateRiver
  monthIndex: 6,    // 6 Jul (calm summer baseline)
  seasonCycle: false,
  seasonTimer: null,
  envoyActive: false,
  signalTowers: false,
  debtTrapActive: false,
  debtTrapKeystoneEdges: new Set(),
  rivalDependency: 0.0,
  bridgeCutSeverity: 0.0,

  // Counterfactual Ghost Branch
  ghostActive: false,
  ghostBranch: null,

  // Unified Camera Transform (world -> screen)
  camera: { x: 0, y: 0, scale: 1.0 },
  dragState: { active: false, dragged: false, startX: 0, startY: 0, camX: 0, camY: 0 },
  suppressNextClick: false,
  lastCanvasW: 640,
  lastCanvasH: 420,

  // Selection & Hover
  selectedKind: null, // null | 'node' | 'edge'
  selectedId: null,
  hoveredTarget: null,

  // Shocks & Map Disruptions
  manualShocks: new Float64Array(8),
  embargoedNodes: new Set(),
  cutEdges: new Set(),

  // Graph & Emergent Structures
  graph: null,
  worldNodes: [],
  worldEdges: [],
  spineEdgeIds: new Set(),
  tollBaronCount: 0,
  envoys: [],
  rumorRipples: [],

  tick: 10,
  playing: false,
  playTimer: null,
  animRaf: null,

  derived: null,
  lastExport: null,
};

// ---------------------------------------------------------------------------
// Unified Camera Coordinate Transforms
// ---------------------------------------------------------------------------

function worldToScreen(wx, wy) {
  return {
    x: wx * app.camera.scale + app.camera.x,
    y: wy * app.camera.scale + app.camera.y,
  };
}

function screenToWorld(sx, sy) {
  const s = Math.max(0.01, app.camera.scale);
  return {
    x: (sx - app.camera.x) / s,
    y: (sy - app.camera.y) / s,
  };
}

function setCamera(x, y, scale) {
  const nx = Number.isFinite(Number(x)) ? Number(x) : app.camera.x;
  const ny = Number.isFinite(Number(y)) ? Number(y) : app.camera.y;
  const ns = Number.isFinite(Number(scale)) ? clamp(Number(scale), 0.65, 3.2) : app.camera.scale;
  app.camera.x = nx;
  app.camera.y = ny;
  app.camera.scale = ns;
  if (els.btnZoomReset) els.btnZoomReset.textContent = `${ns.toFixed(1)}×`;
  if (app.ready && app.lens === 'command') drawNetworkCanvas();
  return { ...app.camera };
}

function resetCamera() {
  return setCamera(0, 0, 1.0);
}

function zoomCameraAroundCenter(factor) {
  const cx = app.lastCanvasW * 0.5;
  const cy = app.lastCanvasH * 0.5;
  const oldS = app.camera.scale;
  const newS = clamp(oldS * factor, 0.65, 3.2);
  const wx = (cx - app.camera.x) / oldS;
  const wy = (cy - app.camera.y) / oldS;
  return setCamera(cx - wx * newS, cy - wy * newS, newS);
}

function focusCameraOnSelection() {
  if (!app.selectedKind || app.selectedId === null) return resetCamera();
  let wx = app.lastCanvasW * 0.5;
  let wy = app.lastCanvasH * 0.5;
  if (app.selectedKind === 'node') {
    const n = app.worldNodes[app.selectedId];
    if (n) { wx = n.wx; wy = n.wy; }
  } else if (app.selectedKind === 'edge') {
    const e = app.worldEdges[app.selectedId];
    if (e) { wx = (e.ax + e.bx) * 0.5; wy = (e.ay + e.by) * 0.5; }
  }
  const targetScale = clamp(Math.max(app.camera.scale, 1.65), 0.65, 3.2);
  return setCamera(
    app.lastCanvasW * 0.5 - wx * targetScale,
    app.lastCanvasH * 0.5 - wy * targetScale,
    targetScale
  );
}

// ---------------------------------------------------------------------------
// Rumor-Speed Ripples (#5) & Physical Envoy Fleet (#3)
// ---------------------------------------------------------------------------

function computeBfsHopsFrom(startNodeId) {
  const N = app.graph?.nodes?.length || 0;
  const hops = new Int16Array(N).fill(-1);
  if (startNodeId < 0 || startNodeId >= N) return hops;
  const queue = [startNodeId];
  hops[startNodeId] = 0;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const nextH = hops[cur] + 1;
    for (const nb of app.graph.adj[cur]) {
      if (hops[nb.to] === -1) {
        hops[nb.to] = nextH;
        queue.push(nb.to);
      }
    }
  }
  return hops;
}

function emitRumorRipple(nodeId, color = '#f43f5e') {
  if (!app.graph || !app.graph.nodes.length) return;
  const safeId = clamp(nodeId, 0, app.graph.nodes.length - 1);
  const lagTicks = app.derived?.state?.rumorPriceLagTicks ?? 2.0;
  app.rumorRipples.push({
    nodeId: safeId,
    startedMs: performance.now(),
    color,
    lagTicks: Math.max(0.25, lagTicks),
    hops: computeBfsHopsFrom(safeId),
  });
  if (app.rumorRipples.length > 6) {
    app.rumorRipples.splice(0, app.rumorRipples.length - 6);
  }
}

function syncEnvoyFleet() {
  if (!app.graph) { app.envoys = []; return; }
  const { edges, nodes } = app.graph;
  const targetCount = app.scaleIndex === 0 ? 3 : (app.scaleIndex === 1 ? 5 : 6);
  const hubEdges = edges.filter((e) => {
    const na = nodes[e.a];
    const nb = nodes[e.b];
    return !app.cutEdges.has(e.id) && (na.tier >= 1 || nb.tier >= 1);
  });
  const pool = hubEdges.length > 0 ? hubEdges : edges;
  if (pool.length === 0) { app.envoys = []; return; }

  const list = [];
  for (let i = 0; i < targetCount; i++) {
    const edge = pool[(i * 3 + 1) % pool.length];
    list.push({
      id: i,
      edgeId: edge.id,
      dir: i % 2 === 0 ? 1 : -1,
      phase: (i * 0.23) % 1.0,
      speed: 0.26 + (i % 3) * 0.06,
    });
  }
  app.envoys = list;
}

// ---------------------------------------------------------------------------
// Trade Spine (#2) & Break-of-Bulk Toll Baron Computation (#6)
// ---------------------------------------------------------------------------

function computeTradeSpineAndTolls() {
  const graph = app.graph;
  if (!graph || !app.assets) return;
  const { nodes, edges, adj } = graph;
  const { etmc, etsn } = app.assets;
  const N = nodes.length;

  // 1) Update each edge's era mode, modal cost/speed, and 12-month seasonal multiplier (#7)
  for (const e of edges) {
    e.isDebtKeystone = app.debtTrapKeystoneEdges.has(e.id);
    e.mode = resolveEdgeMode(e, nodes, app.era, etmc, app.slopeDeg, app.debtTrapKeystoneEdges);
    const mc = sampleModalCostSpeed(etmc, e.mode, app.weather, e.distanceKm, app.slopeDeg);
    e.speedKmh = mc.effectiveSpeedKmh || 10.0;
    e.costPerTonne = mc.deliveredCostPerTonne || 30.0;
    const seas = sampleSeasonalTopology(etsn, app.climateZone, app.monthIndex, e.mode);
    e.seasonalSpeedMult = seas.seasonalSpeedMult;
    e.seasonalCapacityMult = seas.seasonalCapacityMult;
    e.isSpine = false;
  }

  // 2) Identify Break-of-Bulk Toll Baron interchange hubs (#6: incident edges span >= 2 distinct modes)
  let tollCount = 0;
  for (let i = 0; i < N; i++) {
    const modeCounts = new Map();
    for (const nb of adj[i]) {
      const m = edges[nb.edgeId].mode;
      modeCounts.set(m, (modeCounts.get(m) || 0) + 1);
    }
    let domMode = 3;
    let bestC = -1;
    const distinctModes = [];
    for (const [m, c] of modeCounts.entries()) {
      distinctModes.push(m);
      if (c > bestC) { bestC = c; domMode = m; }
    }
    nodes[i].dominantMode = domMode;
    if (distinctModes.length >= 2) {
      nodes[i].isTollBaron = true;
      tollCount++;
      const tr = sampleTransshipment(etmc, distinctModes[0], distinctModes[1]);
      const ctrl = clamp(0.35 + nodes[i].tier * 0.22 + (nodes[i].degree / 8) * 0.25, 0.2, 0.95);
      const tollLev = sampleTollMonopolyLeverage(etsn, domMode, ctrl);
      nodes[i].tollFeePerTonne = Math.max(4, Math.round(tr.costPenaltyPerTonne || 12));
      nodes[i].tollCapturePct = Math.round((tollLev.capturedTollShare || 0.22) * 100);
    } else {
      nodes[i].isTollBaron = false;
      nodes[i].tollFeePerTonne = 0;
      nodes[i].tollCapturePct = 0;
    }
  }
  app.tollBaronCount = tollCount;

  // 3) Compute Longest Unbroken High-Volume Trade Spine (#2)
  const edgeActive = (e) => {
    if (app.cutEdges.has(e.id)) return false;
    if (app.embargoedNodes.has(e.a) || app.embargoedNodes.has(e.b)) return false;
    if (WATER_MODES.has(e.mode) && e.seasonalSpeedMult <= 0.30) return false;
    return true;
  };
  const edgeThroughput = (e) => {
    const tierBoost = 1 + nodes[e.a].tier + nodes[e.b].tier;
    const iceBoost = (OVERLAND_MODES.has(e.mode) && e.seasonalSpeedMult >= 1.12) ? 1.5 : 1.0;
    return Math.max(1, e.speedKmh * e.seasonalSpeedMult * (0.4 + 0.6 * e.seasonalCapacityMult) * tierBoost * iceBoost);
  };

  // Weighted tree-diameter style greedy longest simple path across active hubs
  const farthestWeighted = (startId) => {
    const dist = new Float64Array(N).fill(-1);
    const parentNode = new Int32Array(N).fill(-1);
    const parentEdge = new Int32Array(N).fill(-1);
    const visited = new Uint8Array(N);
    // BFS over highest-throughput spanning path from startId
    const queue = [startId];
    visited[startId] = 1;
    dist[startId] = 0;
    let bestNode = startId;
    let bestScore = 0;
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      // Sort neighbors by edge throughput descending so high-volume corridors win
      const nbs = adj[u].filter((nb) => edgeActive(edges[nb.edgeId]));
      nbs.sort((x, y) => edgeThroughput(edges[y.edgeId]) - edgeThroughput(edges[x.edgeId]));
      for (const nb of nbs) {
        if (visited[nb.to]) continue;
        visited[nb.to] = 1;
        const w = edgeThroughput(edges[nb.edgeId]);
        dist[nb.to] = dist[u] + w;
        parentNode[nb.to] = u;
        parentEdge[nb.to] = nb.edgeId;
        if (dist[nb.to] > bestScore) {
          bestScore = dist[nb.to];
          bestNode = nb.to;
        }
        queue.push(nb.to);
      }
    }
    return { bestNode, bestScore, parentNode, parentEdge };
  };

  let bestSpineEdges = [];
  let bestSpineScore = 0;
  // Seed from top hubs & endpoints to capture the true continental trade spine
  const seeds = [];
  for (let i = 0; i < N; i++) {
    if (!app.embargoedNodes.has(i) && (nodes[i].tier === 2 || i === 0 || i === Math.floor(N / 2))) {
      seeds.push(i);
    }
    if (seeds.length >= 6) break;
  }
  for (const s of seeds) {
    const pass1 = farthestWeighted(s);
    const pass2 = farthestWeighted(pass1.bestNode);
    if (pass2.bestScore > bestSpineScore) {
      bestSpineScore = pass2.bestScore;
      const pathEdges = [];
      let cur = pass2.bestNode;
      while (cur !== -1 && pass2.parentEdge[cur] !== -1) {
        pathEdges.push(pass2.parentEdge[cur]);
        cur = pass2.parentNode[cur];
      }
      bestSpineEdges = pathEdges;
    }
  }

  app.spineEdgeIds = new Set(bestSpineEdges);
  for (const eid of app.spineEdgeIds) {
    if (edges[eid]) edges[eid].isSpine = true;
  }
}

// ---------------------------------------------------------------------------
// Core Simulation State, Strategic Step Opts & 30-Step Rollouts + Ghost Fork
// ---------------------------------------------------------------------------

function getActivePresetObj() {
  if (!app.activePresetId || !app.assets?.historicalCorridors?.episodes) return null;
  return app.assets.historicalCorridors.episodes.find((e) => e.id === app.activePresetId) || null;
}

function getPresetFitObj(id) {
  const list = app.assets?.networkMeta?.historicalTradeCorridorFit?.episodes;
  if (!id || !Array.isArray(list)) return null;
  return list.find((e) => e.id === id) || null;
}

function getEffectiveShock8() {
  const u = new Float64Array(8);
  for (let k = 0; k < 8; k++) u[k] = clamp(app.manualShocks[k], 0.0, 1.0);

  const N = Math.max(1, app.graph?.nodes?.length || 12);
  const E = Math.max(1, app.graph?.edges?.length || 18);

  if (app.embargoedNodes.size > 0) {
    const nodeFrac = clamp(app.embargoedNodes.size / Math.max(3, Math.sqrt(N)), 0, 1);
    u[0] = clamp(Math.max(u[0], 0.42 + 0.54 * nodeFrac), 0, 1);
    u[2] = clamp(Math.max(u[2], 0.35 + 0.55 * nodeFrac), 0, 1);
    u[6] = clamp(Math.max(u[6], 0.20 + 0.40 * nodeFrac), 0, 1);
  }

  if (app.cutEdges.size > 0) {
    let railCuts = 0;
    let riverCuts = 0;
    let portCuts = 0;
    for (const eid of app.cutEdges) {
      const edge = app.graph?.edges?.[eid];
      if (!edge) continue;
      if (edge.kind === 'river') riverCuts++;
      else if (edge.kind === 'coastal') portCuts++;
      else railCuts++;
    }
    const edgeScale = Math.max(2, Math.sqrt(E) * 0.5);
    if (railCuts > 0) u[3] = clamp(Math.max(u[3], 0.45 + 0.50 * clamp(railCuts / edgeScale, 0, 1)), 0, 1);
    if (riverCuts > 0) u[4] = clamp(Math.max(u[4], 0.45 + 0.50 * clamp(riverCuts / edgeScale, 0, 1)), 0, 1);
    if (portCuts > 0) u[5] = clamp(Math.max(u[5], 0.45 + 0.50 * clamp(portCuts / edgeScale, 0, 1)), 0, 1);
  }

  return u;
}

function getActiveCorridorMode() {
  if (app.debtTrapActive) return 7; // RailTrunk
  const maxMode = ERA_MAX_MODE_EXCL[app.era] ?? 10;
  if (!app.assets?.etmc) return Math.min(7, maxMode - 1);
  const distBin = clamp(Math.round(distKmToNorm(app.distKm) * 15), 0, 15);
  const slopeBin = clamp(Math.round(slopeDegToNorm(app.slopeDeg) * 7), 0, 7);
  const opt = sampleEraOptimalMode(app.assets.etmc, app.era, distBin, slopeBin);
  return Number.isFinite(opt) ? clamp(Math.round(opt), 0, maxMode - 1) : Math.min(3, maxMode - 1);
}

function buildStepShockAt(baseShock8, t) {
  const ramp = t === 0 ? 0.25 : (t < 5 ? 0.25 + 0.75 * (t / 4) : Math.max(0.55, Math.exp(-(t - 4) / 28)));
  const out = new Array(8);
  for (let k = 0; k < 8; k++) out[k] = clamp(baseShock8[k] * ramp, 0.0, 1.0);
  return out;
}

function makeStrategicStepOpts(activeMode, uBase) {
  let shockSq = 0;
  for (let k = 0; k < 8; k++) shockSq += uBase[k] * uBase[k];
  const shockNorm = Math.sqrt(shockSq);
  const N = Math.max(1, app.graph?.nodes?.length || 32);
  const conflictHazard = clamp(shockNorm * 0.52 + (app.embargoedNodes.size + app.cutEdges.size) * 0.06, 0, 1);
  const hopDistNorm = app.scaleIndex === 0 ? 0.36 : (app.scaleIndex === 1 ? 0.62 : 0.86);
  const monopolyControl = clamp(0.32 + (app.tollBaronCount / N) * 0.55 + app.cutEdges.size * 0.05, 0.15, 0.95);
  const rivalDependency = app.debtTrapActive ? app.rivalDependency : clamp(uBase[0] * 0.35 + uBase[3] * 0.25, 0, 0.55);
  const bridgeCutSeverity = app.debtTrapActive ? app.bridgeCutSeverity : clamp(uBase[3] * 0.75 + (app.cutEdges.size > 0 ? 0.28 : 0), 0, 0.95);

  return {
    mode: activeMode,
    weather: app.weather,
    distNorm: distKmToNorm(app.distKm),
    slopeNorm: slopeDegToNorm(app.slopeDeg),
    enforcementNorm: clamp(app.enforcement, 0.0, 1.0),
    envoyEffort: app.envoyActive ? 0.85 : 0.0,
    conflictHazard,
    hopDistNorm,
    signalTowerCoverage: app.signalTowers ? 0.92 : 0.0,
    monopolyControl,
    rivalDependency,
    bridgeCutSeverity,
    monthOverride: app.monthIndex,
  };
}

function rollout31(scratch, uBase, opts) {
  scratch.reset(app.era, app.monetary, app.scaleIndex, app.climateZone, app.monthIndex);
  const s0 = scratch.getState();
  const spread = new Array(HORIZON + 1);
  const trust = new Array(HORIZON + 1);
  const effTrust = new Array(HORIZON + 1);
  const vol = new Array(HORIZON + 1);
  const smug = new Array(HORIZON + 1);
  const lag = new Array(HORIZON + 1);
  const cliff = new Array(HORIZON + 1);

  spread[0] = s0.approxPriceSpread;
  trust[0] = s0.baseTrustLevel;
  effTrust[0] = s0.effectiveTrust;
  vol[0] = s0.effectiveTradeVolume;
  smug[0] = s0.smugglingBypass;
  lag[0] = s0.rumorPriceLagTicks;
  cliff[0] = s0.effectiveCliffSeverity;

  for (let t = 0; t < HORIZON; t++) {
    const st = scratch.step(buildStepShockAt(uBase, t), opts);
    spread[t + 1] = st.approxPriceSpread;
    trust[t + 1] = st.baseTrustLevel;
    effTrust[t + 1] = st.effectiveTrust;
    vol[t + 1] = st.effectiveTradeVolume;
    smug[t + 1] = st.smugglingBypass;
    lag[t + 1] = st.rumorPriceLagTicks;
    cliff[t + 1] = st.effectiveCliffSeverity;
  }
  return { spread, trust, effTrust, vol, smug, lag, cliff };
}

function replayKernelToCurrentTick() {
  if (!app.ready || !app.kernel) return;
  computeTradeSpineAndTolls();
  const uBase = getEffectiveShock8();
  const activeMode = getActiveCorridorMode();
  const opts = makeStrategicStepOpts(activeMode, uBase);

  app.kernel.reset(app.era, app.monetary, app.scaleIndex, app.climateZone, app.monthIndex);
  for (let t = 0; t < app.tick; t++) {
    app.kernel.step(buildStepShockAt(uBase, t), opts);
  }
  recomputeDerived(uBase, activeMode, opts);
}

function stepLiveKernel(n = 1) {
  if (!app.ready || !app.kernel) return getPublicState();
  const steps = clamp(Math.round(Number(n) || 1), 1, 60);
  computeTradeSpineAndTolls();
  const uBase = getEffectiveShock8();
  const activeMode = getActiveCorridorMode();
  const opts = makeStrategicStepOpts(activeMode, uBase);

  for (let i = 0; i < steps; i++) {
    app.kernel.step(buildStepShockAt(uBase, app.tick), opts);
    app.tick += 1;
  }
  recomputeDerived(uBase, activeMode, opts);
  syncUi();
  return getPublicState();
}

function recomputeDerived(uBaseArg, activeModeArg, optsArg) {
  if (!app.ready || !app.kernel || !app.scratchKernel) return;
  const { etmc, ettn } = app.assets;
  const uBase = uBaseArg || getEffectiveShock8();
  const activeMode = activeModeArg !== undefined ? activeModeArg : getActiveCorridorMode();
  const opts = optsArg || makeStrategicStepOpts(activeMode, uBase);

  const state = app.kernel.getState();
  const etw3 = app.kernel._trade.computeEtw3Digest();
  const etw4 = app.kernel.computeEtw4Digest();

  const bandIdx = classifyTradeCliffBand(state.effectiveCliffSeverity);
  const bandLabel = BAND_FULL_LABELS[bandIdx] || 'RESILIENT';
  const bandShort = BAND_SHORT_LABELS[bandIdx] || 'RESILIENT';

  // Instant 31-point live rollout (t=0..30) using scratchKernel (zero mutation of live kernel!)
  const liveRollout = rollout31(app.scratchKernel, uBase, opts);

  const activeModal = sampleModalCostSpeed(etmc, activeMode, app.weather, app.distKm, app.slopeDeg);
  const eraMax = ERA_MAX_MODE_EXCL[app.era] ?? 10;
  const feederMode = app.era === 0 ? 0 : (app.era === 1 ? 3 : (activeMode === 7 ? 6 : 3));
  const transModeTo = activeMode === feederMode ? clamp(activeMode + 1, 0, eraMax - 1) : activeMode;
  const transship = sampleTransshipment(etmc, feederMode, transModeTo);

  let shockNormSq = 0;
  for (let k = 0; k < 8; k++) shockNormSq += uBase[k] * uBase[k];
  const shockNorm = Math.sqrt(shockNormSq);

  // Trust hysteresis curves (16 bins)
  const lastStepShock = buildStepShockAt(uBase, Math.max(0, app.tick - 1));
  const trustShockNorm = clamp((lastStepShock[0] + lastStepShock[2] + lastStepShock[7]) / 3.0, 0.0, 1.0);
  const breakCurve16 = new Array(16);
  const liveTrustCurve16 = new Array(16);
  for (let p = 0; p < 16; p++) {
    const pNorm = p / 15.0;
    breakCurve16[p] = sampleTrustHysteresis(ettn, app.monetary, 0.92, pNorm).trustLevel;
    liveTrustCurve16[p] = sampleTrustHysteresis(ettn, app.monetary, trustShockNorm, pNorm).trustLevel;
  }
  const diagRebuild = app.assets?.networkMeta?.trustHysteresisDiagnostics?.pureRebuildCurve;
  const rebuildCurve16 = Array.isArray(diagRebuild) && diagRebuild.length >= 16
    ? diagRebuild.slice(0, 16)
    : Array.from({ length: 16 }, (_, p) => 0.10 + 0.80 * (1.0 - Math.exp(-p / 8.98)));

  app.derived = {
    uBase,
    shockNorm,
    conflictHazard: opts.conflictHazard,
    monopolyControl: opts.monopolyControl,
    activeMode,
    activeModal,
    state,
    etw3,
    etw4,
    bandIdx,
    bandLabel,
    bandShort,
    liveRollout,
    eraMax,
    feederMode,
    transModeTo,
    transship,
    breakCurve16,
    liveTrustCurve16,
    rebuildCurve16,
  };
}

// ---------------------------------------------------------------------------
// Counterfactual Ghost Timeline Fork & Scrubber (#9)
// ---------------------------------------------------------------------------

function forkGhost() {
  if (!app.ready || !app.kernel || !app.derived) return getPublicState();
  const cloned = app.kernel.clone();
  const r = app.derived.liveRollout;
  app.ghostActive = true;
  app.ghostBranch = {
    kernelSnapshot: cloned,
    forkTick: app.tick,
    etw4Hex: app.derived.etw4.crc32Hex,
    spread: r.spread.slice(),
    trust: r.trust.slice(),
    effTrust: r.effTrust.slice(),
    smug: r.smug.slice(),
    lag: r.lag.slice(),
    cliff: r.cliff.slice(),
    label: `${ERA_DISPLAY[app.era]}·${MONTH_NAMES[app.monthIndex]}`,
  };
  syncUi();
  return getPublicState();
}

function clearGhost() {
  app.ghostActive = false;
  app.ghostBranch = null;
  syncUi();
  return getPublicState();
}

function scrubTick(t) {
  stopPlay();
  app.tick = clamp(Math.round(Number(t) || 0), 0, HORIZON);
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

// ---------------------------------------------------------------------------
// Sins-Grade Hero Network Canvas Renderer (ALL 10 Emergent Mechanics!)
// ---------------------------------------------------------------------------

function drawTopologyBackdrop(ctx, w, h, topoIndex) {
  ctx.save();
  if (topoIndex === 0) {
    ctx.strokeStyle = 'rgba(14, 116, 144, 0.18)';
    ctx.lineWidth = Math.max(26, h * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const f = i / 24;
      const x = (0.04 + f * 0.92) * w;
      const y = (0.52 + Math.sin(f * Math.PI * 2.15 - 0.4) * 0.16) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (topoIndex === 1) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = Math.max(16, h * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const f = i / 20;
      const x = (0.08 + f * 0.84) * w;
      const y = (0.24 + f * 0.54 + Math.sin(f * Math.PI * 2.0) * 0.07) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.lineWidth = Math.max(8, h * 0.03);
    ctx.beginPath();
    ctx.moveTo(0.42 * w, 0.10 * h);
    ctx.quadraticCurveTo(0.46 * w, 0.34 * h, 0.52 * w, 0.50 * h);
    ctx.moveTo(0.24 * w, 0.86 * h);
    ctx.quadraticCurveTo(0.42 * w, 0.72 * h, 0.58 * w, 0.58 * h);
    ctx.stroke();
  } else if (topoIndex === 2) {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.12)';
    ctx.lineWidth = Math.max(24, w * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.48 * w, 0.06 * h);
    ctx.bezierCurveTo(0.53 * w, 0.35 * h, 0.44 * w, 0.65 * h, 0.49 * w, 0.94 * h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
    ctx.lineWidth = 1;
    for (const r of [0.21, 0.36, 0.44]) {
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.5, w * r, h * r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawNetworkCanvas(nowMs = performance.now()) {
  if (!app.derived || !app.graph || !els.canvasNetwork || app.lens !== 'command') return;
  const { ctx, w, h, dpr } = prepCanvas(els.canvasNetwork);
  app.lastCanvasW = w;
  app.lastCanvasH = h;

  const d = app.derived;
  const st = d.state;
  const { nodes, edges } = app.graph;
  const N = nodes.length;
  const cam = app.camera;
  const timeSec = nowMs * 0.001;
  const xray = app.xrayMode;

  // Apply unified world-to-screen camera transform
  ctx.save();
  ctx.setTransform(dpr * cam.scale, 0, 0, dpr * cam.scale, dpr * cam.x, dpr * cam.y);

  // Subtle background topology & tactical grid
  if (!xray) {
    drawTopologyBackdrop(ctx, w, h, app.topoIndex);
  }
  ctx.strokeStyle = xray ? 'rgba(244, 63, 94, 0.06)' : 'rgba(148, 163, 184, 0.055)';
  ctx.lineWidth = 1 / cam.scale;
  for (let i = 1; i < 6; i++) {
    const gx = (w * i) / 6;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let j = 1; j < 4; j++) {
    const gy = (h * j) / 4;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // World-space node positions (sleeker Sins medallions: N=12:10.5, N=32:7.2, N=64:5.0)
  const padX = 28;
  const padTop = 20;
  const padBot = 36;
  const mapW = Math.max(40, w - padX * 2);
  const mapH = Math.max(40, h - padTop - padBot);
  const baseRadius = N <= 12 ? 10.5 : (N <= 32 ? 7.2 : 5.0);

  const worldNodes = new Array(N);
  for (let i = 0; i < N; i++) {
    const n = nodes[i];
    const wx = padX + n.u * mapW;
    const wy = padTop + n.v * mapH;
    const r = baseRadius + (n.tier === 2 ? 2.2 : (n.tier === 1 ? 1.1 : 0));
    const embargoed = app.embargoedNodes.has(n.id);
    const localTrust = clamp(st.effectiveTrust * (embargoed ? 0.28 : (0.90 + 0.14 * n.baseWeight)), 0.04, 1.0);
    const localSpread = clamp(st.approxPriceSpread * (embargoed ? 1.32 : (0.90 + 0.18 * (1.2 - n.baseWeight))), 0.85, 6.0);
    worldNodes[i] = { ...n, wx, wy, r, embargoed, localTrust, localSpread };
  }
  app.worldNodes = worldNodes;

  const worldEdges = new Array(edges.length);
  const cutEdgeList = [];
  const usedModesMask = new Uint8Array(10);
  let hasIceRoad = false;
  let hasFrozenRiver = false;

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const a = worldNodes[e.a];
    const b = worldNodes[e.b];
    const cut = app.cutEdges.has(e.id);
    const frozen = WATER_MODES.has(e.mode) && e.seasonalSpeedMult <= 0.30;
    const iceRoad = OVERLAND_MODES.has(e.mode) && e.seasonalSpeedMult >= 1.12;
    const mudRoad = OVERLAND_MODES.has(e.mode) && e.seasonalSpeedMult <= 0.48;
    const blocked = cut || a.embargoed || b.embargoed || frozen;
    if (iceRoad && !cut) hasIceRoad = true;
    if (frozen && !cut) hasFrozenRiver = true;
    if (!cut) usedModesMask[clamp(e.mode, 0, 9)] = 1;
    const we = { ...e, ax: a.wx, ay: a.wy, bx: b.wx, by: b.wy, cut, frozen, iceRoad, mudRoad, blocked };
    worldEdges[i] = we;
    if (cut) cutEdgeList.push(we);
  }
  app.worldEdges = worldEdges;

  // -------------------------------------------------------------------------
  // MECHANIC #1: Monetary Culture Waves (Radial Halos + Retreating at < 0.42)
  // -------------------------------------------------------------------------
  if (!xray) {
    const infStr = clamp(st.influenceStrength || 0.25, 0.05, 1.0);
    const trustHealthy = st.effectiveTrust >= CREDIT_FREEZE_CLIFF;
    const cultColor = trustHealthy ? MONETARY_COLORS[app.monetary] : '#64748b';
    const haloScale = trustHealthy ? (0.65 + 0.85 * infStr) : 0.35;
    const maxHaloR = (N <= 12 ? 78 : (N <= 32 ? 56 : 38)) * haloScale;

    ctx.save();
    for (let i = 0; i < N; i++) {
      const n = worldNodes[i];
      if (n.tier === 0 || n.embargoed) continue;
      const rad = maxHaloR * (n.tier === 2 ? 1.18 : 0.78);
      const pulse = 1.0 + 0.06 * Math.sin(timeSec * 1.9 + i * 0.9);
      const grad = ctx.createRadialGradient(n.wx, n.wy, n.r * 0.5, n.wx, n.wy, rad * pulse);
      const alpha = trustHealthy ? (0.14 + 0.14 * infStr) : 0.07;
      grad.addColorStop(0, cultColor);
      grad.addColorStop(1, 'rgba(9, 17, 27, 0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.wx, n.wy, rad * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Animated directional influence wave arcs along high-trust corridors
    if (trustHealthy && infStr > 0.12) {
      ctx.save();
      ctx.strokeStyle = cultColor;
      ctx.lineWidth = 1.4 / Math.sqrt(cam.scale);
      for (let i = 0; i < worldEdges.length; i++) {
        const e = worldEdges[i];
        if (e.blocked) continue;
        const na = worldNodes[e.a];
        const nb = worldNodes[e.b];
        if (na.tier === 0 && nb.tier === 0) continue;
        const tWave = (timeSec * (0.28 + infStr * 0.22) + e.phase) % 1.0;
        const px = e.ax + (e.bx - e.ax) * tWave;
        const py = e.ay + (e.by - e.ay) * tWave;
        const ang = Math.atan2(e.by - e.ay, e.bx - e.ax);
        ctx.globalAlpha = Math.sin(tWave * Math.PI) * (0.22 + 0.35 * infStr);
        ctx.beginPath();
        ctx.arc(px, py, 6.5, ang - 0.75, ang + 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // MECHANIC #2: Longest Unbroken Trade Spine Glow (Warm Golden Aura)
  // -------------------------------------------------------------------------
  if (app.spineEdgeIds.size > 0 && !xray) {
    ctx.save();
    ctx.lineCap = 'round';
    // Outer soft golden aura
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.lineWidth = (N <= 12 ? 12 : (N <= 32 ? 9.5 : 7.0));
    ctx.beginPath();
    for (const e of worldEdges) {
      if (!e.isSpine || e.blocked) continue;
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
    }
    ctx.stroke();

    // Inner bright warm gold crest
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.36)';
    ctx.lineWidth = (N <= 12 ? 5.2 : (N <= 32 ? 4.2 : 3.2));
    ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // MECHANIC #7 & #8: Corridors (10-Mode + Frozen Ice + Ice-Road Shimmer + Mud + Debt-Trap)
  // -------------------------------------------------------------------------
  const baseEdgeW = N <= 12 ? 2.3 : (N <= 32 ? 1.75 : 1.3);

  for (let i = 0; i < worldEdges.length; i++) {
    const e = worldEdges[i];
    if (e.cut) continue;

    ctx.save();
    if (xray) {
      ctx.strokeStyle = MODE_COLORS[clamp(e.mode, 0, 9)];
      ctx.lineWidth = baseEdgeW * 0.85;
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    if (e.frozen) {
      // Frozen winter river/canal: frosted icy-blue dashed ice
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
      ctx.lineWidth = baseEdgeW * 1.05;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (e.iceRoad) {
      // Winter overland ice-road shimmer (seasonalSpeedMult >= 1.12)
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.40)';
      ctx.lineWidth = baseEdgeW * 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
      ctx.stroke();

      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = baseEdgeW * 1.15;
      ctx.stroke();
    } else if (e.mudRoad) {
      // Spring thaw mud road
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.78)';
      ctx.lineWidth = baseEdgeW * 1.05;
      ctx.beginPath();
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
      ctx.stroke();
    } else {
      // Standard 10-mode corridor
      if (e.isDebtKeystone && app.debtTrapActive) {
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.36)';
        ctx.lineWidth = baseEdgeW * 3.4;
        ctx.beginPath();
        ctx.moveTo(e.ax, e.ay);
        ctx.lineTo(e.bx, e.by);
        ctx.stroke();
      }
      ctx.strokeStyle = MODE_COLORS[clamp(e.mode, 0, 9)];
      ctx.lineWidth = e.isSpine ? baseEdgeW * 1.15 : baseEdgeW;
      ctx.globalAlpha = e.blocked ? 0.25 : 0.72;
      ctx.beginPath();
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Severed / Cut Corridors (Crimson dashed + X slash)
  if (cutEdgeList.length > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.88)';
    ctx.lineWidth = 1.9;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (const e of cutEdgeList) {
      ctx.moveTo(e.ax, e.ay);
      ctx.lineTo(e.bx, e.by);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    for (const e of cutEdgeList) {
      const mx = (e.ax + e.bx) * 0.5;
      const my = (e.ay + e.by) * 0.5;
      if (e.isDebtKeystone && app.debtTrapActive) {
        const pulse = 9 + 4 * Math.sin(timeSec * 5.0);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(mx, my, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(mx - 5, my - 5);
      ctx.lineTo(mx + 5, my + 5);
      ctx.moveTo(mx + 5, my - 5);
      ctx.lineTo(mx - 5, my + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Highlight selected or hovered edge
  const highlightEdges = [];
  if (app.selectedKind === 'edge' && app.selectedId !== null) {
    highlightEdges.push({ id: app.selectedId, color: '#facc15', lw: 3.4 });
  }
  if (app.hoveredTarget?.type === 'edge') {
    highlightEdges.push({ id: app.hoveredTarget.id, color: '#f8fafc', lw: 2.8 });
  }
  for (const hItem of highlightEdges) {
    const he = worldEdges[hItem.id];
    if (!he) continue;
    ctx.save();
    ctx.strokeStyle = hItem.color;
    ctx.lineWidth = hItem.lw;
    ctx.globalAlpha = 0.90;
    ctx.beginPath();
    ctx.moveTo(he.ax, he.ay);
    ctx.lineTo(he.bx, he.by);
    ctx.stroke();
    ctx.restore();
  }

  // Directional Flow Packets (Higher density on Winter Ice-Roads!)
  const volFactor = clamp(st.effectiveTradeVolume || 0.8, 0.15, 1.8);
  const pktR = N <= 12 ? 3.0 : (N <= 32 ? 2.3 : 1.8);
  ctx.save();
  ctx.globalAlpha = xray ? 0.16 : 0.92;
  for (let i = 0; i < worldEdges.length; i++) {
    const e = worldEdges[i];
    if (e.blocked) continue;
    const effSpd = Math.max(1.5, (e.speedKmh || 10) * e.seasonalSpeedMult);
    const rate = clamp(effSpd / 45.0, 0.10, 1.8) * (0.45 + 0.55 * volFactor);
    const pktCount = e.iceRoad ? 2 : 1;
    ctx.fillStyle = e.iceRoad ? '#e0f2fe' : (e.mudRoad ? '#d97706' : MODE_COLORS[clamp(e.mode, 0, 9)]);
    ctx.beginPath();
    for (let k = 0; k < pktCount; k++) {
      const t = (e.phase + k * 0.5 + timeSec * rate * 0.42) % 1.0;
      const px = e.ax + (e.bx - e.ax) * t;
      const py = e.ay + (e.by - e.ay) * t;
      ctx.moveTo(px + pktR, py);
      ctx.arc(px, py, pktR, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.restore();

  // -------------------------------------------------------------------------
  // MECHANIC #5: Signal Tower Instant Flash Filaments (When signalTowers === true)
  // -------------------------------------------------------------------------
  if (app.signalTowers) {
    const towerNodes = worldNodes.filter((n) => n.tier >= 1 && !n.embargoed);
    ctx.save();
    const recentPulse = app.rumorRipples.some((r) => (nowMs - r.startedMs) < 1600);
    ctx.strokeStyle = recentPulse ? 'rgba(56, 189, 248, 0.72)' : 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = recentPulse ? 1.5 : 0.9;
    ctx.setLineDash([2, 4]);
    ctx.lineDashOffset = -(timeSec * 36);
    ctx.beginPath();
    for (let i = 0; i < towerNodes.length; i++) {
      const a = towerNodes[i];
      const b = towerNodes[(i + 1) % towerNodes.length];
      if (!b || a.id === b.id) continue;
      ctx.moveTo(a.wx, a.wy - a.r - 4);
      ctx.lineTo(b.wx, b.wy - b.r - 4);
    }
    ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // MECHANIC #4: Smuggler's X-Ray Lens & >= 1.85x Crimson Bypass Arcs
  // -------------------------------------------------------------------------
  const smugglingActive = st.approxPriceSpread >= SMUGGLING_CLIFF && st.smugglingBypass > 0.001;
  if (smugglingActive || xray) {
    const smugTargets = [];
    for (const ce of cutEdgeList) {
      smugTargets.push([worldNodes[ce.a], worldNodes[ce.b]]);
    }
    const hubs = worldNodes.filter((n) => n.tier >= 1 || n.embargoed);
    const borders = worldNodes.filter((n) => n.role === 'border' || n.role === 'port');
    const desiredCount = smugglingActive
      ? clamp(Math.round(3 + st.smugglingBypass * 7), 3, 9)
      : clamp(Math.round(N / 8), 3, 6);
    for (let k = 0; smugTargets.length < desiredCount && k < Math.max(hubs.length, borders.length); k++) {
      const a = borders[k % Math.max(1, borders.length)] || worldNodes[0];
      const b = hubs[(k * 2 + 1) % Math.max(1, hubs.length)] || worldNodes[N - 1];
      if (a && b && a.id !== b.id) smugTargets.push([a, b]);
    }

    ctx.save();
    if (smugglingActive) {
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = xray ? 2.8 : 2.0;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -(timeSec * 30);
    } else {
      // Latent smuggler paths in faint magenta when X-Ray is on in <1.85x deadzone
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 5]);
      ctx.lineDashOffset = -(timeSec * 12);
    }

    for (let k = 0; k < smugTargets.length; k++) {
      const [a, b] = smugTargets[k];
      const mx = (a.wx + b.wx) * 0.5;
      const my = (a.wy + b.wy) * 0.5;
      const dx = b.wx - a.wx;
      const dy = b.wy - a.wy;
      const len = Math.hypot(dx, dy) || 1;
      const bend = (k % 2 === 0 ? 1 : -1) * clamp(len * 0.28, 22, 60);
      const cpx = mx + (-dy / len) * bend;
      const cpy = my + (dx / len) * bend;

      ctx.beginPath();
      ctx.moveTo(a.wx, a.wy);
      ctx.quadraticCurveTo(cpx, cpy, b.wx, b.wy);
      ctx.stroke();

      if (smugglingActive) {
        const pt = (timeSec * 0.58 + k * 0.19) % 1.0;
        const mt = 1 - pt;
        const sx = mt * mt * a.wx + 2 * mt * pt * cpx + pt * pt * b.wx;
        const sy = mt * mt * a.wy + 2 * mt * pt * cpy + pt * pt * b.wy;
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fda4af';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4.2);
        ctx.lineTo(sx + 4.2, sy);
        ctx.lineTo(sx, sy + 4.2);
        ctx.lineTo(sx - 4.2, sy);
        ctx.closePath();
        ctx.fill();

        // In X-Ray mode, draw seized-cargo attrition tick marks proportional to smugglingAttrition
        if (xray && st.smugglingAttrition > 0.02) {
          const at = 0.5;
          const ax = 0.25 * a.wx + 0.5 * cpx + 0.25 * b.wx;
          const ay = 0.25 * a.wy + 0.5 * cpy + 0.25 * b.wy;
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(ax - 3.5, ay - 3.5);
          ctx.lineTo(ax + 3.5, ay + 3.5);
          ctx.moveTo(ax + 3.5, ay - 3.5);
          ctx.lineTo(ax - 3.5, ay + 3.5);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Enforcement heat rings around hubs in X-Ray mode
    if (xray) {
      ctx.setLineDash([3, 3]);
      for (const n of worldNodes) {
        if (n.role !== 'border' && n.role !== 'port' && !n.embargoed) continue;
        const pulse = (timeSec * 0.8 + n.id * 0.27) % 1.0;
        const rad = n.r + 6 + pulse * (14 + app.enforcement * 22);
        ctx.strokeStyle = `rgba(244, 63, 94, ${(1 - pulse) * (0.35 + app.enforcement * 0.55)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(n.wx, n.wy, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // MECHANIC #5: Concentric Rumor-Speed Ripple Rings (Hop-by-Hop Lag)
  // -------------------------------------------------------------------------
  if (app.rumorRipples.length > 0) {
    ctx.save();
    for (let rIdx = app.rumorRipples.length - 1; rIdx >= 0; rIdx--) {
      const rip = app.rumorRipples[rIdx];
      const elapsedSec = (nowMs - rip.startedMs) * 0.001;
      const hopsPerSec = clamp(2.8 / Math.max(0.3, rip.lagTicks), 0.35, 9.0);
      const waveHop = elapsedSec * hopsPerSec;
      if (waveHop > 8.5) {
        app.rumorRipples.splice(rIdx, 1);
        continue;
      }
      const origin = worldNodes[rip.nodeId];
      if (origin) {
        const ringR = 10 + waveHop * 46;
        const alpha = clamp(1.0 - waveHop / 8.5, 0, 1) * 0.65;
        ctx.strokeStyle = rip.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(origin.wx, origin.wy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Hop-by-hop ring flashes on downstream settlements
      for (let i = 0; i < N; i++) {
        const hDist = rip.hops[i];
        if (hDist <= 0) continue;
        const delta = waveHop - hDist;
        if (delta >= 0 && delta < 1.1) {
          const n = worldNodes[i];
          ctx.strokeStyle = app.signalTowers ? '#38bdf8' : '#f59e0b';
          ctx.globalAlpha = (1.0 - delta / 1.1) * 0.85;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(n.wx, n.wy, n.r + 3 + delta * 10, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // MECHANIC #3: Physical Envoy Ships / Caravans (Luminous Teal Chevrons + Wake)
  // -------------------------------------------------------------------------
  if (app.envoyActive && app.envoys.length > 0) {
    const highIntercept = (st.envoyInterceptionRisk || 0) >= 0.34 || d.conflictHazard >= 0.48;
    ctx.save();
    for (const env of app.envoys) {
      let edge = worldEdges[env.edgeId];
      let rerouted = false;
      if (!edge || edge.blocked) {
        rerouted = true;
        const openEdge = worldEdges.find((we) => !we.blocked);
        if (openEdge) {
          edge = openEdge;
          env.edgeId = openEdge.id;
        }
      }
      if (!edge) continue;

      const rawT = (env.phase + timeSec * env.speed) % 1.0;
      const t = env.dir > 0 ? rawT : (1.0 - rawT);
      const ax = env.dir > 0 ? edge.ax : edge.bx;
      const ay = env.dir > 0 ? edge.ay : edge.by;
      const bx = env.dir > 0 ? edge.bx : edge.ax;
      const by = env.dir > 0 ? edge.by : edge.ay;
      const ex = ax + (bx - ax) * rawT;
      const ey = ay + (by - ay) * rawT;
      const ang = Math.atan2(by - ay, bx - ax);

      // Fading 4-segment teal wake
      for (let s = 1; s <= 4; s++) {
        const wt = clamp(rawT - s * 0.035, 0, 1);
        const wx = ax + (bx - ax) * wt;
        const wy = ay + (by - ay) * wt;
        ctx.fillStyle = `rgba(45, 212, 191, ${0.46 - s * 0.10})`;
        ctx.beginPath();
        ctx.arc(wx, wy, 2.8 - s * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pulsing amber intercept hazard ring if edge cut/rerouted or high conflictHazard
      if (highIntercept || rerouted) {
        const pr = 8 + 3.5 * Math.sin(timeSec * 6.5 + env.id);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, ey, pr, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Luminous teal chevron/diamond vessel
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = '#ccfbf1';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-4.0, -4.0);
      ctx.lineTo(-1.8, 0);
      ctx.lineTo(-4.0, 4.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // MECHANIC #6 & Sleeker Node Medallions + Signal Tower Beacons (#5)
  // -------------------------------------------------------------------------
  const monColor = MONETARY_COLORS[app.monetary] || '#38bdf8';

  for (let i = 0; i < N; i++) {
    const n = worldNodes[i];
    const isHovered = app.hoveredTarget?.type === 'node' && app.hoveredTarget.id === n.id;
    const isSelected = app.selectedKind === 'node' && app.selectedId === n.id;

    // #6 Break-of-Bulk Toll Baron rotated amber/gold diamond collar
    if (n.isTollBaron && !xray) {
      const cr = n.r + 4.4;
      ctx.save();
      ctx.strokeStyle = isSelected ? '#fde047' : 'rgba(245, 158, 11, 0.82)';
      ctx.lineWidth = isSelected ? 2.0 : 1.35;
      ctx.beginPath();
      ctx.moveTo(n.wx, n.wy - cr);
      ctx.lineTo(n.wx + cr, n.wy);
      ctx.lineTo(n.wx, n.wy + cr);
      ctx.lineTo(n.wx - cr, n.wy);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Selection or hover focus ring
    if (isSelected || isHovered || n.embargoed) {
      ctx.beginPath();
      ctx.arc(n.wx, n.wy, n.r + (isSelected ? 6.0 : 4.2), 0, Math.PI * 2);
      ctx.strokeStyle = isSelected
        ? '#facc15'
        : (n.embargoed ? 'rgba(244, 63, 94, 0.88)' : 'rgba(248, 250, 252, 0.88)');
      ctx.lineWidth = isSelected ? 2.2 : 1.6;
      ctx.stroke();
    }

    // Core dark-navy medallion fill + crisp monetary-colored rim
    let statusColor = '#34d399';
    if (n.embargoed) statusColor = '#ef4444';
    else if (n.localTrust < CREDIT_FREEZE_CLIFF || n.localSpread >= 2.3) statusColor = '#f43f5e';
    else if (n.localSpread >= SMUGGLING_CLIFF || n.localTrust < 0.58) statusColor = '#f59e0b';
    else if (n.role === 'port') statusColor = '#38bdf8';

    ctx.fillStyle = '#070d18';
    ctx.beginPath();
    ctx.arc(n.wx, n.wy, n.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = n.embargoed ? '#ef4444' : monColor;
    ctx.lineWidth = n.tier >= 1 ? 1.8 : 1.3;
    ctx.stroke();

    // Inner trust progress arc ring
    const arcR = Math.max(2.4, n.r - 2.3);
    ctx.strokeStyle = statusColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(n.wx, n.wy, arcR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(n.localTrust, 0.05, 1.0));
    ctx.stroke();

    // Crisp center dot
    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.arc(n.wx, n.wy, Math.max(1.5, n.r * 0.28), 0, Math.PI * 2);
    ctx.fill();

    // Embargo slash
    if (n.embargoed) {
      ctx.strokeStyle = '#ffe4e6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(n.wx - n.r * 0.65, n.wy - n.r * 0.65);
      ctx.lineTo(n.wx + n.r * 0.65, n.wy + n.r * 0.65);
      ctx.stroke();
    }

    // #5 Signal Tower triangular beacon icon perched atop tier >= 1 hubs
    if (app.signalTowers && n.tier >= 1 && !n.embargoed) {
      const bx = n.wx;
      const by = n.wy - n.r - 2;
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx, by - 7);
      ctx.lineTo(bx + 3.8, by);
      ctx.lineTo(bx - 3.8, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(bx, by - 7.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // Zoom-Aware Non-Overlapping Labels & Toll Baron Micro-Pills (Screen Space)
  // -------------------------------------------------------------------------
  ctx.restore(); // back to screen CSS pixels (dpr, 0, 0, dpr, 0, 0)

  const labelCandidates = [];
  for (const n of worldNodes) {
    const isSel = app.selectedKind === 'node' && app.selectedId === n.id;
    const isHov = app.hoveredTarget?.type === 'node' && app.hoveredTarget.id === n.id;
    if (isSel || isHov || n.embargoed) {
      labelCandidates.push({ n, prio: 20 });
    } else if (N <= 12) {
      labelCandidates.push({ n, prio: 8 + n.tier });
    } else if (N <= 32 && (n.tier >= 1 || cam.scale >= 1.45)) {
      labelCandidates.push({ n, prio: 4 + n.tier });
    } else if (n.tier === 2 || (n.tier === 1 && cam.scale >= 1.25) || cam.scale >= 1.95) {
      labelCandidates.push({ n, prio: 2 + n.tier });
    }
  }
  labelCandidates.sort((a, b) => b.prio - a.prio);

  const placedBoxes = [];
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  for (const { n } of labelCandidates) {
    const sp = worldToScreen(n.wx, n.wy);
    if (sp.x < -30 || sp.x > w + 30 || sp.y < -15 || sp.y > h - 26) continue;
    const isSel = app.selectedKind === 'node' && app.selectedId === n.id;
    const showToll = n.isTollBaron && !xray && (isSel || N <= 12 || cam.scale >= 1.30);
    const text = n.embargoed
      ? `${n.name} [EMB]`
      : (showToll ? `${n.name} $${n.tollFeePerTonne}/t` : n.name);
    const tw = ctx.measureText(text).width + 8;
    const th = 14;
    const sr = n.r * cam.scale;
    let lx = sp.x + sr + 5;
    if (lx + tw > w - 6) lx = sp.x - sr - 5 - tw;
    lx = clamp(lx, 6, w - tw - 6);
    const ly = clamp(sp.y - th * 0.5, 4, h - 28 - th);

    let collides = false;
    for (const b of placedBoxes) {
      if (lx < b.x + b.w + 3 && lx + tw + 3 > b.x && ly < b.y + b.h + 2 && ly + th + 2 > b.y) {
        collides = true;
        break;
      }
    }
    if (collides && !n.embargoed && !isSel) continue;
    placedBoxes.push({ x: lx, y: ly, w: tw, h: th });

    ctx.fillStyle = n.embargoed
      ? 'rgba(69, 10, 26, 0.90)'
      : (isSel ? 'rgba(30, 41, 59, 0.95)' : 'rgba(6, 11, 21, 0.84)');
    ctx.beginPath();
    ctx.roundRect(lx, ly, tw, th, 3);
    ctx.fill();
    if (isSel) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = n.embargoed ? '#fda4af' : (showToll ? '#fde68a' : '#e2e8f0');
    ctx.fillText(text, lx + 4, ly + th * 0.5 + 0.5);
  }

  // Screen-space X-Ray Deadzone / Active Banner (top-center when xrayMode === true)
  if (xray) {
    const msg = smugglingActive
      ? `SMUGGLER X-RAY · ACTIVE BYPASS ${(st.smugglingBypass * 100).toFixed(1)}% · ATTRITION ${(st.smugglingAttrition * 100).toFixed(1)}%`
      : `SMUGGLER X-RAY · DEADZONE < 1.85× (${st.approxPriceSpread.toFixed(2)}× · 0% BYPASS)`;
    ctx.font = '700 10px ui-monospace, monospace';
    const bw = ctx.measureText(msg).width + 16;
    const bx = clamp((w - bw) * 0.5, 8, w - bw - 110);
    ctx.fillStyle = smugglingActive ? 'rgba(88, 12, 32, 0.92)' : 'rgba(30, 14, 48, 0.90)';
    ctx.strokeStyle = smugglingActive ? '#f43f5e' : '#e879f9';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, 8, bw, 20, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = smugglingActive ? '#ffe4e6' : '#f5d0fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, bx + bw * 0.5, 18.5);
  }

  // Screen-Space Bottom 10-Mode Color Legend + Smuggling Status Bar
  const legendH = 22;
  const legendY = h - legendH * 0.5;
  ctx.fillStyle = 'rgba(6, 11, 21, 0.88)';
  ctx.fillRect(0, h - legendH, w, legendH);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h - legendH);
  ctx.lineTo(w, h - legendH);
  ctx.stroke();

  ctx.font = '600 9.8px ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let cx = 8;
  for (let m = 0; m < 10; m++) {
    if (!usedModesMask[m]) continue;
    const lbl = getModeShort(m);
    const need = 14 + ctx.measureText(lbl).width + 9;
    if (cx + need > w - 165) break;
    ctx.fillStyle = MODE_COLORS[m];
    ctx.fillRect(cx, legendY - 2.5, 9, 5);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(lbl, cx + 12, legendY + 0.5);
    cx += need;
  }

  ctx.textAlign = 'right';
  if (smugglingActive) {
    ctx.fillStyle = '#fda4af';
    ctx.fillText(`-- SMUGGLING ${(st.smugglingBypass * 100).toFixed(1)}%`, w - 8, legendY + 0.5);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`Smug <1.85× (0%)`, w - 8, legendY + 0.5);
  }

  // Update active mechanic chips only when summary changes
  syncMechanicLegendChips(hasIceRoad, hasFrozenRiver);
}

let lastChipsKey = '';
function syncMechanicLegendChips(hasIceRoad, hasFrozenRiver) {
  const wrap = els.mapMechanicChips;
  if (!wrap) return;
  const chips = [];
  if (app.spineEdgeIds.size > 0 && !app.xrayMode) {
    chips.push({ cls: 'gold', dot: '#facc15', text: `Spine ${app.spineEdgeIds.size}` });
  }
  if (app.tollBaronCount > 0 && !app.xrayMode) {
    chips.push({ cls: 'amber', dot: '#f59e0b', text: `Toll Barons ${app.tollBaronCount}` });
  }
  if (hasIceRoad && !app.xrayMode) {
    chips.push({ cls: 'ice', dot: '#bae6fd', text: 'Ice-Road' });
  } else if (hasFrozenRiver && !app.xrayMode) {
    chips.push({ cls: 'ice', dot: '#7dd3fc', text: 'River Ice' });
  }
  if (app.envoyActive) {
    chips.push({ cls: 'teal', dot: '#2dd4bf', text: 'Envoys' });
  }
  if (app.signalTowers) {
    chips.push({ cls: 'cyan', dot: '#38bdf8', text: 'Sig Towers' });
  }
  if (app.debtTrapActive) {
    chips.push({ cls: 'rose', dot: '#f43f5e', text: `Debt-Trap ${(app.derived?.state?.debtTrapCollapseMult || 1).toFixed(1)}×` });
  }
  if (app.xrayMode) {
    chips.push({ cls: 'rose', dot: '#e879f9', text: 'X-Ray' });
  }

  const key = chips.map((c) => c.text).join('|');
  if (key === lastChipsKey) return;
  lastChipsKey = key;

  const frag = document.createDocumentFragment();
  for (const c of chips) {
    const span = document.createElement('span');
    span.className = `mech-chip ${c.cls}`;
    const dot = document.createElement('span');
    dot.className = 'mech-dot';
    dot.style.background = c.dot;
    const txt = document.createElement('span');
    txt.textContent = c.text;
    span.appendChild(dot);
    span.appendChild(txt);
    frag.appendChild(span);
  }
  wrap.replaceChildren(frag);
}

// ---------------------------------------------------------------------------
// Strictly Neutral Spatial/Identity Hover Tooltip (Max 2 Lines, Zero Spoilers)
// ---------------------------------------------------------------------------

function updateNetworkTooltip() {
  const tip = els.networkTooltip;
  if (!tip) return;
  const t = app.hoveredTarget;
  if (!t || !app.derived || app.lens !== 'command') {
    tip.hidden = true;
    return;
  }

  const frag = document.createDocumentFragment();
  const addLine = (cls, text) => {
    const div = document.createElement('div');
    div.className = cls;
    div.textContent = text;
    frag.appendChild(div);
  };

  if (t.type === 'node') {
    const n = app.worldNodes[t.id];
    if (!n) { tip.hidden = true; return; }
    addLine('trade-tip-title', `${n.name} · ${ROLE_DISPLAY[n.role] || 'Settlement'} · ${fmtNodeCode(n.id)}`);
    addLine(
      'trade-tip-row',
      `${getClimateName(app.climateZone)} · ${getModeName(n.dominantMode)} · ${n.degree} ${n.degree === 1 ? 'link' : 'links'} · ${n.embargoed ? 'Embargoed' : 'Open'}`
    );
  } else if (t.type === 'edge') {
    const e = app.worldEdges[t.id];
    if (!e) { tip.hidden = true; return; }
    addLine(
      'trade-tip-title',
      `${fmtNodeCode(e.a)} ↔ ${fmtNodeCode(e.b)} · ${getModeName(e.mode)} · ${e.distanceKm} km · ${app.slopeDeg.toFixed(1)}°`
    );
    addLine(
      'trade-tip-row',
      `Status: ${e.cut ? 'Cut' : 'Open'} · Seasonal: ${e.seasonalSpeedMult.toFixed(2)}×`
    );
  }

  tip.replaceChildren(frag);
  tip.hidden = false;
}

// ---------------------------------------------------------------------------
// Selection-Driven Inspector DOM & Chart Model Sync
// ---------------------------------------------------------------------------

function buildChartModel() {
  const d = app.derived;
  const preset = getActivePresetObj();
  const selectedNode = (app.selectedKind === 'node' && app.selectedId !== null)
    ? (app.worldNodes[app.selectedId] || app.graph?.nodes?.[app.selectedId] || null)
    : null;
  const selectedEdge = (app.selectedKind === 'edge' && app.selectedId !== null)
    ? (app.worldEdges[app.selectedId] || app.graph?.edges?.[app.selectedId] || null)
    : null;

  return {
    assets: app.assets,
    scaleIndex: app.scaleIndex,
    era: app.era,
    eraMax: d.eraMax,
    monetary: app.monetary,
    monetaryName: getMonetaryName(app.monetary),
    weather: app.weather,
    climateZone: app.climateZone,
    monthIndex: app.monthIndex,
    distKm: app.distKm,
    slopeDeg: app.slopeDeg,
    tick: app.tick,
    envoyActive: app.envoyActive,
    signalTowers: app.signalTowers,
    activeMode: d.activeMode,
    feederMode: d.feederMode,
    transModeTo: d.transModeTo,
    uBase: d.uBase,
    conflictHazard: d.conflictHazard,
    monopolyControl: d.monopolyControl,
    state: d.state,
    liveRollout: d.liveRollout,
    ghostBranch: app.ghostActive ? app.ghostBranch : null,
    presetEmpSpread: preset?.canonical30Step?.effectiveFreightSpread || null,
    breakCurve16: d.breakCurve16,
    rebuildCurve16: d.rebuildCurve16,
    liveTrustCurve16: d.liveTrustCurve16,
    selectedKind: app.selectedKind,
    selectedNode,
    selectedEdge,
  };
}

function populateMetaChips(items) {
  if (!els.inspectorMetaChips) return;
  const frag = document.createDocumentFragment();
  for (const [k, v] of items) {
    const chip = document.createElement('span');
    chip.className = 'insp-chip';
    const keyNode = document.createTextNode(`${k} `);
    const strong = document.createElement('strong');
    strong.textContent = v;
    chip.appendChild(keyNode);
    chip.appendChild(strong);
    frag.appendChild(chip);
  }
  els.inspectorMetaChips.replaceChildren(frag);
}

function syncInspectorHeader(model) {
  const d = app.derived;
  const st = d.state;
  const summary = app.assets?.infraRoiSweep?.discoveredCliffsSummary || {};
  const pCutPct = ((summary.railTrunkSabotageCrossoverAt250kTonnesYr ?? 0.4226) * 100).toFixed(1);

  if (model.selectedKind === 'edge' && model.selectedEdge) {
    const e = model.selectedEdge;
    if (els.inspectorBadge) {
      els.inspectorBadge.textContent = `CORRIDOR · ${fmtNodeCode(e.a)}↔${fmtNodeCode(e.b)}`;
      els.inspectorBadge.className = 'inspector-badge edge';
    }
    if (els.btnClearSelection) els.btnClearSelection.hidden = false;
    populateMetaChips([
      ['Mode', getModeShort(e.mode)],
      ['Dist', `${e.distanceKm}km`],
      ['Seas', `${e.seasonalSpeedMult.toFixed(2)}×`],
      ['State', e.cut ? 'Cut' : 'Open'],
    ]);
    if (els.inspectorActions) els.inspectorActions.hidden = false;
    if (els.btnInspectorPrimary) {
      els.btnInspectorPrimary.textContent = e.cut ? 'Restore Cut' : 'Toggle Cut';
      els.btnInspectorPrimary.className = e.cut ? 'seg-btn emerald active' : 'seg-btn rose';
    }

    if (els.insp1Title) els.insp1Title.textContent = '10-MODE COST × DIST';
    if (els.insp1Sub) els.insp1Sub.textContent = `${e.distanceKm} km · ${getModeShort(e.mode)}`;
    if (els.insp1Kpi) els.insp1Kpi.textContent = `$${e.costPerTonne.toFixed(0)}/t`;
    if (els.insp1Foot) els.insp1Foot.textContent = `Eff Speed ${(e.speedKmh * e.seasonalSpeedMult).toFixed(1)} km/h · Cap ${(e.seasonalCapacityMult * 100).toFixed(0)}%`;

    if (els.insp2Title) els.insp2Title.textContent = 'TOLL BARON CAPTURE';
    if (els.insp2Sub) els.insp2Sub.textContent = getModeShort(e.mode);
    const tollS = sampleTollMonopolyLeverage(app.assets.etsn, e.mode, d.monopolyControl);
    if (els.insp2Kpi) els.insp2Kpi.textContent = `${(tollS.capturedTollShare * 100).toFixed(0)}% toll`;
    if (els.insp2Foot) {
      els.insp2Foot.textContent = `Bypass ${(tollS.bypassReRouteRate * 100).toFixed(0)}% · p_cut* ${pCutPct}% · Debt ${st.debtTrapCollapseMult.toFixed(2)}×`;
    }
  } else if (model.selectedKind === 'node' && model.selectedNode) {
    const n = model.selectedNode;
    if (els.inspectorBadge) {
      els.inspectorBadge.textContent = `HUB · ${n.name.toUpperCase()}`;
      els.inspectorBadge.className = 'inspector-badge node';
    }
    if (els.btnClearSelection) els.btnClearSelection.hidden = false;
    populateMetaChips([
      ['ID', fmtNodeCode(n.id)],
      ['Role', ROLE_DISPLAY[n.role] || 'Hub'],
      ['Links', String(n.degree)],
      ['State', n.embargoed ? 'Embargoed' : 'Open'],
    ]);
    if (els.inspectorActions) els.inspectorActions.hidden = false;
    if (els.btnInspectorPrimary) {
      els.btnInspectorPrimary.textContent = n.embargoed ? 'Lift Embargo' : 'Toggle Embargo';
      els.btnInspectorPrimary.className = n.embargoed ? 'seg-btn emerald active' : 'seg-btn rose';
    }

    if (els.insp1Title) els.insp1Title.textContent = 'TRUST HYSTERESIS';
    if (els.insp1Sub) els.insp1Sub.textContent = app.envoyActive ? '0.42 + Envoy' : '0.42 Cliff';
    if (els.insp1Kpi) els.insp1Kpi.textContent = `T=${st.effectiveTrust.toFixed(2)}`;
    if (els.insp1Foot) {
      els.insp1Foot.textContent = `Base ${st.baseTrustLevel.toFixed(2)} · Envoy +${st.envoyBonusTrust.toFixed(2)} · Risk ${(st.envoyInterceptionRisk * 100).toFixed(0)}%`;
    }

    if (els.insp2Title) els.insp2Title.textContent = 'MONETARY INFLUENCE';
    if (els.insp2Sub) els.insp2Sub.textContent = getMonetaryName(app.monetary).replace('Coinage', '').replace('Debasement', '');
    if (els.insp2Kpi) els.insp2Kpi.textContent = `Flip ${(st.currencyFlipProb * 100).toFixed(0)}%`;
    if (els.insp2Foot) {
      els.insp2Foot.textContent = `Rumor Lag ${st.rumorPriceLagTicks.toFixed(2)}t · Arb +${(st.arbitrageSpreadBonus * 100).toFixed(0)}% · ${app.signalTowers ? 'Towers ON' : 'No Towers'}`;
    }
  } else {
    if (els.inspectorBadge) {
      els.inspectorBadge.textContent = 'REGIONAL PULSE';
      els.inspectorBadge.className = 'inspector-badge';
    }
    if (els.btnClearSelection) els.btnClearSelection.hidden = true;
    if (els.inspectorActions) els.inspectorActions.hidden = true;
    populateMetaChips([
      ['Spine', `${app.spineEdgeIds.size} edges`],
      ['Tolls', `${app.tollBaronCount} hubs`],
      ['Lag', `${st.rumorPriceLagTicks.toFixed(1)}t`],
      ['Debt', `${st.debtTrapCollapseMult.toFixed(2)}×`],
    ]);

    const preset = getActivePresetObj();
    const fitObj = preset ? getPresetFitObj(preset.id) : null;
    if (els.insp1Title) els.insp1Title.textContent = 'CONTAGION & GHOST';
    if (els.insp1Sub) els.insp1Sub.textContent = fitObj ? `P11 r=${fitObj.pearsonR.toFixed(2)}` : (app.ghostActive ? 'Live vs Ghost' : 't=0..30');
    if (els.insp1Kpi) els.insp1Kpi.textContent = `${st.approxPriceSpread.toFixed(2)}×`;
    if (els.insp1Foot) {
      els.insp1Foot.textContent = `Smug ${(st.smugglingBypass * 100).toFixed(1)}% · Cliff ${st.effectiveCliffSeverity.toFixed(2)} · Inf ${(st.influenceStrength * 100).toFixed(0)}%`;
    }

    if (els.insp2Title) els.insp2Title.textContent = 'SEASONAL REWIRING';
    if (els.insp2Sub) els.insp2Sub.textContent = `${CLIMATE_SHORT[app.climateZone]} · ${getMonthName(app.monthIndex)}`;
    if (els.insp2Kpi) els.insp2Kpi.textContent = `${st.seasonalSpeedMult.toFixed(2)}×`;
    const bargeS = sampleSeasonalTopology(app.assets.etsn, app.climateZone, app.monthIndex, 4).seasonalSpeedMult;
    const wagonS = sampleSeasonalTopology(app.assets.etsn, app.climateZone, app.monthIndex, 3).seasonalSpeedMult;
    if (els.insp2Foot) {
      els.insp2Foot.textContent = `Barge ${bargeS.toFixed(2)}× · Wagon/Ice ${wagonS.toFixed(2)}× · Cap ${(st.seasonalCapacityMult * 100).toFixed(0)}%`;
    }
  }
}

// ---------------------------------------------------------------------------
// DOM Synchronization (Command Lens + Atlas Lens)
// ---------------------------------------------------------------------------

function syncUi() {
  if (!app.derived) return;
  const d = app.derived;
  const st = d.state;

  // Top Bar Telemetry
  if (els.topTrust) els.topTrust.textContent = st.effectiveTrust.toFixed(2);
  if (els.topSpread) els.topSpread.textContent = `${st.approxPriceSpread.toFixed(2)}×`;
  if (els.topRegimePill) {
    els.topRegimePill.textContent = d.bandShort;
    els.topRegimePill.className = `regime-pill band-${d.bandIdx}`;
  }
  if (els.topEtw3) els.topEtw3.textContent = d.etw3.crc32Hex.toUpperCase();
  if (els.topEtw4) els.topEtw4.textContent = d.etw4.crc32Hex.toUpperCase();

  // Lens & X-Ray Toggle States
  const isAtlas = app.lens === 'atlas';
  if (els.btnLensCommand) {
    els.btnLensCommand.classList.toggle('active', !isAtlas);
    els.btnLensCommand.setAttribute('aria-pressed', !isAtlas ? 'true' : 'false');
  }
  if (els.btnLensAtlas) {
    els.btnLensAtlas.classList.toggle('active', isAtlas);
    els.btnLensAtlas.setAttribute('aria-pressed', isAtlas ? 'true' : 'false');
  }
  if (els.commandView) els.commandView.hidden = isAtlas;
  if (els.atlasView) els.atlasView.hidden = !isAtlas;

  for (const xBtn of [els.btnXrayTop, els.btnXrayRail]) {
    if (!xBtn) continue;
    xBtn.classList.toggle('active', app.xrayMode);
    xBtn.setAttribute('aria-pressed', app.xrayMode ? 'true' : 'false');
  }

  // Scale & Topology
  if (els.ctrlGraphMeta && app.graph) {
    els.ctrlGraphMeta.textContent = `N=${app.graph.nodes.length} · E=${app.graph.edges.length}`;
  }
  for (const btn of els.scaleBtns) {
    const active = Number(btn.dataset.scale) === app.scaleIndex;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const btn of els.topoBtns) {
    const active = Number(btn.dataset.topo) === app.topoIndex;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Era & Monetary
  if (els.ctrlSliceTag) els.ctrlSliceTag.textContent = `s=${app.era * 3 + app.monetary}`;
  for (const btn of els.eraBtns) {
    const active = Number(btn.dataset.era) === app.era;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const btn of els.monetaryBtns) {
    const active = Number(btn.dataset.monetary) === app.monetary;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Strategic Levers (Climate, Season, Envoy, Signal Towers, Debt-Trap)
  if (els.ctrlSeasonMeta) {
    els.ctrlSeasonMeta.textContent = `${getMonthName(app.monthIndex)} · ${CLIMATE_SHORT[app.climateZone]}`;
  }
  for (const btn of els.climateBtns) {
    const active = Number(btn.dataset.climate) === app.climateZone;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  if (els.valMonth) els.valMonth.textContent = getMonthName(app.monthIndex);
  if (els.sliderMonth) els.sliderMonth.value = String(app.monthIndex);
  if (els.btnSeasonCycle) {
    els.btnSeasonCycle.classList.toggle('active', app.seasonCycle);
    els.btnSeasonCycle.setAttribute('aria-pressed', app.seasonCycle ? 'true' : 'false');
  }
  if (els.btnEnvoy) {
    els.btnEnvoy.classList.toggle('active', app.envoyActive);
    els.btnEnvoy.setAttribute('aria-pressed', app.envoyActive ? 'true' : 'false');
  }
  if (els.btnTowers) {
    els.btnTowers.classList.toggle('active', app.signalTowers);
    els.btnTowers.setAttribute('aria-pressed', app.signalTowers ? 'true' : 'false');
  }
  if (els.btnDebtTrap) {
    els.btnDebtTrap.classList.toggle('active', app.debtTrapActive);
    els.btnDebtTrap.setAttribute('aria-pressed', app.debtTrapActive ? 'true' : 'false');
  }

  // Corridor preset & Shock toggles
  if (els.selectCorridor && els.selectCorridor.value !== app.activePresetId) {
    els.selectCorridor.value = app.activePresetId;
  }
  if (els.ctrlShockNorm) els.ctrlShockNorm.textContent = `‖u‖ ${d.shockNorm.toFixed(2)}`;
  for (const btn of els.shockBtns) {
    const idx = Number(btn.dataset.shock);
    const val = d.uBase[idx] || 0;
    const isHot = val >= 0.15;
    btn.classList.toggle('active', isHot);
    btn.setAttribute('aria-pressed', isHot ? 'true' : 'false');
    const numEl = byId(`sval-${idx}`);
    if (numEl) numEl.textContent = val.toFixed(1);
  }

  // Corridor sliders & weather
  if (els.ctrlModeMeta) els.ctrlModeMeta.textContent = getModeShort(d.activeMode);
  if (els.sliderDist) els.sliderDist.value = String(app.distKm);
  if (els.valDist) els.valDist.textContent = `${Math.round(app.distKm)}km`;
  if (els.sliderSlope) els.sliderSlope.value = String(app.slopeDeg);
  if (els.valSlope) els.valSlope.textContent = `${app.slopeDeg.toFixed(1)}°`;
  if (els.sliderEnforce) els.sliderEnforce.value = String(app.enforcement);
  if (els.valEnforce) els.valEnforce.textContent = app.enforcement.toFixed(2);
  for (const btn of els.weatherBtns) {
    const active = Number(btn.dataset.weather) === app.weather;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Playback & Left Telemetry Strip
  if (els.ctrlTickMeta) els.ctrlTickMeta.textContent = `t=${app.tick}/${HORIZON}`;
  if (els.btnPlay) els.btnPlay.textContent = app.playing ? 'Pause' : 'Play';
  if (els.readoutSpread) {
    els.readoutSpread.textContent = `${st.approxPriceSpread.toFixed(2)}× · ${(st.smugglingBypass * 100).toFixed(0)}%`;
    els.readoutSpread.className = st.approxPriceSpread >= SMUGGLING_CLIFF ? 'rose' : 'amber';
  }
  if (els.readoutTrust) {
    els.readoutTrust.textContent = `${st.effectiveTrust.toFixed(2)} · ${st.effectiveCreditLineMult.toFixed(2)}×`;
    els.readoutTrust.className = st.effectiveTrust < CREDIT_FREEZE_CLIFF ? 'rose' : 'emerald';
  }
  if (els.readoutCuts) {
    els.readoutCuts.textContent = `${st.rumorPriceLagTicks.toFixed(1)}t · ${app.embargoedNodes.size}/${app.cutEdges.size}`;
    els.readoutCuts.className = (app.embargoedNodes.size + app.cutEdges.size) > 0 ? 'rose' : 'cyan';
  }

  // Hero Map Header & Ghost Bar
  if (els.panelASub) {
    els.panelASub.textContent = `${getScaleCount(app.scaleIndex)} ${TOPOLOGY_DISPLAY[app.topoIndex]} · ${ERA_DISPLAY[app.era]} · ${getMonthName(app.monthIndex)} · ${CLIMATE_SHORT[app.climateZone]}`;
  }
  if (els.panelAKpi) {
    els.panelAKpi.textContent = `Spine ${app.spineEdgeIds.size} · Tolls ${app.tollBaronCount} · Lag ${st.rumorPriceLagTicks.toFixed(1)}t`;
  }
  if (els.btnZoomReset) els.btnZoomReset.textContent = `${app.camera.scale.toFixed(1)}×`;

  if (els.ghostTickReadout) els.ghostTickReadout.textContent = `t=${app.tick}/${HORIZON}`;
  if (els.sliderTimeline) els.sliderTimeline.value = String(clamp(app.tick, 0, HORIZON));
  if (els.btnClearGhost) els.btnClearGhost.disabled = !app.ghostActive;
  if (els.ghostDeltaChip) {
    if (app.ghostActive && app.ghostBranch) {
      const idx = clamp(app.tick, 0, HORIZON);
      const dTrust = d.liveRollout.effTrust[idx] - app.ghostBranch.effTrust[idx];
      const dLag = d.liveRollout.lag[idx] - app.ghostBranch.lag[idx];
      const signT = dTrust >= 0 ? '+' : '';
      const signL = dLag >= 0 ? '+' : '';
      els.ghostDeltaChip.textContent = `ΔT ${signT}${dTrust.toFixed(2)} · ΔLag ${signL}${dLag.toFixed(1)}t`;
      els.ghostDeltaChip.classList.add('active');
    } else {
      els.ghostDeltaChip.textContent = `E4 ${d.etw4.crc32Hex.toUpperCase()} · Fork to branch`;
      els.ghostDeltaChip.classList.remove('active');
    }
  }

  // Render active lens ONLY (drawNetworkCanvas first so worldNodes/worldEdges are 100% fresh for inspector!)
  if (!isAtlas) {
    drawNetworkCanvas();
    const model = buildChartModel();
    drawGhostTimelineSparkline(els.canvasGhostTimeline, model);
    syncInspectorHeader(model);
    renderInspectorCharts(els.canvasInspector1, els.canvasInspector2, model);
  } else {
    const model = buildChartModel();
    // Update Atlas read-only headers & draw all 6 analytical panels
    if (els.atlasSubFrontier) els.atlasSubFrontier.textContent = `${getWeatherName(app.weather)} · ${app.slopeDeg.toFixed(1)}°`;
    if (els.atlasKpiFrontier) els.atlasKpiFrontier.textContent = `${Math.round(app.distKm)}km · ${getModeShort(d.activeMode)}`;
    if (els.atlasKpiTransship) els.atlasKpiTransship.textContent = `${getModeShort(d.feederMode)}→${getModeShort(d.transModeTo)} +$${d.transship.costPenaltyPerTonne.toFixed(0)}/t`;
    if (els.atlasSubCliff) els.atlasSubCliff.textContent = `${getScaleCount(app.scaleIndex)} Nodes`;
    if (els.atlasKpiCliff) els.atlasKpiCliff.textContent = `${d.bandShort} (${st.effectiveCliffSeverity.toFixed(2)})`;
    if (els.atlasSubRoi) els.atlasSubRoi.textContent = getMonetaryName(app.monetary).replace('Coinage', '').replace('Debasement', '');
    if (els.atlasSubSeasonal) els.atlasSubSeasonal.textContent = `${CLIMATE_SHORT[app.climateZone]} · ${getMonthName(app.monthIndex)}`;
    if (els.atlasKpiSeasonal) els.atlasKpiSeasonal.textContent = `Spd ${st.seasonalSpeedMult.toFixed(2)}×`;
    if (els.atlasKpiHysteresis) els.atlasKpiHysteresis.textContent = `T=${st.effectiveTrust.toFixed(2)} · ${st.approxPriceSpread.toFixed(2)}×`;
    renderAtlasDashboard(els.atlasCanvases, model);
  }

  if (els.snapshotDrawer && !els.snapshotDrawer.hidden) {
    populateSnapshotDrawer(false);
  }
  updateNetworkTooltip();
}

// ---------------------------------------------------------------------------
// Public API Actions, Semantic Zoom Hash Sync & Snapshot Export
// ---------------------------------------------------------------------------

function rebuildGraph() {
  app.graph = buildTradeNetworkGraph(app.scaleIndex, app.topoIndex);
  app.embargoedNodes.clear();
  app.cutEdges.clear();
  app.debtTrapKeystoneEdges.clear();
  app.hoveredTarget = null;
  app.selectedKind = null;
  app.selectedId = null;
  app.rumorRipples = [];
  syncEnvoyFleet();
  updateNetworkTooltip();
}

function setLens(mode) {
  const m = String(mode || '').toLowerCase() === 'atlas' ? 'atlas' : 'command';
  app.lens = m;
  if (m === 'atlas') {
    app.hoveredTarget = null;
    updateNetworkTooltip();
  }
  syncUi();
  return getPublicState();
}

function setXray(enabled) {
  app.xrayMode = Boolean(enabled);
  syncUi();
  return getPublicState();
}

function setMonth(monthIdx) {
  const m = Number(monthIdx);
  app.monthIndex = Number.isFinite(m) ? (((Math.trunc(m) % 12) + 12) % 12) : 0;
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setClimate(zoneIdx) {
  app.climateZone = clamp(Math.round(Number(zoneIdx) || 0), 0, 3);
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setEnvoy(enabled) {
  app.envoyActive = Boolean(enabled);
  syncEnvoyFleet();
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setSignalTowers(enabled) {
  app.signalTowers = Boolean(enabled);
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function selectNode(idx) {
  const id = Math.trunc(Number(idx));
  if (!app.graph || !Number.isFinite(id) || id < 0 || id >= app.graph.nodes.length) {
    return clearSelection();
  }
  app.selectedKind = 'node';
  app.selectedId = id;
  syncUi();
  return getPublicState();
}

function selectEdge(idx) {
  const id = Math.trunc(Number(idx));
  if (!app.graph || !Number.isFinite(id) || id < 0 || id >= app.graph.edges.length) {
    return clearSelection();
  }
  app.selectedKind = 'edge';
  app.selectedId = id;
  syncUi();
  return getPublicState();
}

function clearSelection() {
  app.selectedKind = null;
  app.selectedId = null;
  syncUi();
  return getPublicState();
}

function setScale(scaleIndex) {
  app.scaleIndex = clamp(Math.round(Number(scaleIndex) || 0), 0, 2);
  rebuildGraph();
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setTopology(topoIndex) {
  app.topoIndex = clamp(Math.round(Number(topoIndex) || 0), 0, 3);
  rebuildGraph();
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setEra(eraIndex) {
  app.era = clamp(Math.round(Number(eraIndex) || 0), 0, 3);
  app.debtTrapActive = false;
  app.debtTrapKeystoneEdges.clear();
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setMonetary(monIndex) {
  app.monetary = clamp(Math.round(Number(monIndex) || 0), 0, 2);
  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function setPreset(corridorId) {
  const id = String(corridorId || '');
  app.activePresetId = id;
  app.embargoedNodes.clear();
  app.cutEdges.clear();
  app.debtTrapActive = false;
  app.debtTrapKeystoneEdges.clear();

  const preset = getActivePresetObj();
  if (preset) {
    if (Number.isFinite(preset.eraOrdinal)) app.era = clamp(preset.eraOrdinal, 0, 3);
    if (Number.isFinite(preset.monetaryOrdinal)) app.monetary = clamp(preset.monetaryOrdinal, 0, 2);
    const s8 = Array.isArray(preset.shock8) ? preset.shock8 : [];
    for (let k = 0; k < 8; k++) app.manualShocks[k] = clamp(Number(s8[k]) || 0, 0, 1);
    app.tick = Math.max(app.tick, 14);
  } else {
    app.activePresetId = '';
  }

  replayKernelToCurrentTick();
  syncUi();
  return getPublicState();
}

function triggerAction(name) {
  app.hoveredTarget = null;
  const act = String(name || '').toLowerCase();
  if (act === 'reset') {
    stopPlay();
    stopSeasonCycle();
    app.activePresetId = '';
    app.manualShocks.fill(0);
    app.embargoedNodes.clear();
    app.cutEdges.clear();
    app.debtTrapActive = false;
    app.debtTrapKeystoneEdges.clear();
    app.rivalDependency = 0.0;
    app.bridgeCutSeverity = 0.0;
    app.envoyActive = false;
    app.signalTowers = false;
    app.rumorRipples = [];
    app.tick = 0;
    if (app.kernel) {
      computeTradeSpineAndTolls();
      app.kernel.reset(app.era, app.monetary, app.scaleIndex, app.climateZone, app.monthIndex);
      recomputeDerived();
    }
    syncUi();
    return getPublicState();
  }

  app.activePresetId = '';

  if (act === 'debt_trap') {
    // MECHANIC #8: Weaponized Rail / Debt-Trap Scenario (> 3.0x collapse multiplier!)
    stopPlay();
    stopSeasonCycle();
    app.era = 2;          // EarlyRailSteam
    app.monetary = 2;     // CreditDebasement
    app.climateZone = 1;  // BorealIce
    app.monthIndex = 0;   // Jan (frozen rivers + high rail reliance)
    app.envoyActive = false;
    app.manualShocks.fill(0);
    app.embargoedNodes.clear();
    app.cutEdges.clear();
    app.debtTrapActive = true;
    app.rivalDependency = 0.88;
    app.bridgeCutSeverity = 0.92;
    app.debtTrapKeystoneEdges.clear();

    let severedKeystoneId = null;
    if (app.graph) {
      // Promote keystone cluster edges touching tier-2 / high-degree hubs to RailTrunk
      const scored = app.graph.edges.map((e) => {
        const na = app.graph.nodes[e.a];
        const nb = app.graph.nodes[e.b];
        return { e, score: (na.tier + nb.tier) * 10 + na.degree + nb.degree };
      });
      scored.sort((a, b) => b.score - a.score);
      const promoCount = clamp(Math.round(app.graph.edges.length * 0.25), 3, 12);
      for (let i = 0; i < Math.min(promoCount, scored.length); i++) {
        app.debtTrapKeystoneEdges.add(scored[i].e.id);
      }
      if (scored.length > 0) {
        severedKeystoneId = scored[0].e.id;
        app.cutEdges.add(severedKeystoneId);
      }
    }

    app.manualShocks[0] = 0.82; // embargoSev (debt coercion)
    app.manualShocks[2] = 0.92; // trustBetrayal
    app.manualShocks[3] = 0.94; // railBridgeCut
    app.manualShocks[5] = 0.72; // portBlockade
    app.manualShocks[7] = 0.94; // currencyContagion
    app.tick = 10;
    replayKernelToCurrentTick();
    if (severedKeystoneId !== null) {
      const ce = app.graph.edges[severedKeystoneId];
      app.selectedKind = 'edge';
      app.selectedId = severedKeystoneId;
      emitRumorRipple(ce.a, '#f43f5e');
    }
    syncUi();
    return getPublicState();
  }

  app.debtTrapActive = false;
  app.debtTrapKeystoneEdges.clear();
  let rippleOrigin = 0;

  if (act === 'embargo') {
    app.manualShocks[0] = 0.92;
    app.manualShocks[2] = Math.max(app.manualShocks[2], 0.68);
    if (app.graph) {
      for (const n of app.graph.nodes) {
        if (n.role === 'border' || n.tier === 2) {
          app.embargoedNodes.add(n.id);
          rippleOrigin = n.id;
          if (app.embargoedNodes.size >= 2) break;
        }
      }
    }
  } else if (act === 'rail_cut') {
    app.manualShocks[3] = 0.94;
    if (app.graph) {
      for (const e of app.graph.edges) {
        if (e.kind === 'trunk' || e.kind === 'pass' || e.kind === 'spur') {
          app.cutEdges.add(e.id);
          rippleOrigin = e.a;
          if (app.cutEdges.size >= 3) break;
        }
      }
    }
  } else if (act === 'river_drought') {
    app.manualShocks[4] = 0.92;
    if (app.graph) {
      for (const e of app.graph.edges) {
        if (e.kind === 'river' || e.kind === 'coastal') {
          app.cutEdges.add(e.id);
          rippleOrigin = e.a;
          if (app.cutEdges.size >= 2) break;
        }
      }
    }
  } else if (act === 'trust_crash') {
    app.manualShocks[0] = 0.95;
    app.manualShocks[1] = 0.72;
    app.manualShocks[2] = 0.98;
    app.manualShocks[3] = 0.75;
    app.manualShocks[5] = 0.80;
    app.manualShocks[7] = 0.92;
    if (app.graph) {
      for (const n of app.graph.nodes) {
        if (n.tier >= 1) {
          app.embargoedNodes.add(n.id);
          rippleOrigin = n.id;
          if (app.embargoedNodes.size >= 3) break;
        }
      }
    }
    app.tick = 6;
    replayKernelToCurrentTick();
    emitRumorRipple(rippleOrigin, '#f43f5e');
    syncUi();
    return getPublicState();
  } else if (act === 'tariff_war') {
    app.manualShocks[1] = 0.92;
  } else if (act === 'port_blockade') {
    app.manualShocks[5] = 0.92;
  }

  app.tick = Math.max(app.tick, 6);
  replayKernelToCurrentTick();
  emitRumorRipple(rippleOrigin, '#f59e0b');
  syncUi();
  return getPublicState();
}

// MECHANIC #10: Semantic Zoom Hash Sync (index.html <-> trade-lab.html)
function buildMicroMapUrl() {
  const uBase = app.derived?.uBase || app.manualShocks;
  let crisis = 'none';
  if (app.debtTrapActive) crisis = 'debt_trap';
  else if (app.embargoedNodes.size > 0 || uBase[0] >= 0.45) crisis = 'embargo';
  else if (app.weather === 3) crisis = 'storm';
  else if (uBase[4] >= 0.45) crisis = 'drought';

  const params = new URLSearchParams();
  params.set('from', 'trade');
  params.set('weather', String(app.weather));
  params.set('month', String(app.monthIndex));
  params.set('crisis', crisis);
  params.set('climate', String(app.climateZone));
  return `./index.html#${params.toString()}`;
}

function applyIncomingHash(reSync = false) {
  const rawHash = typeof window !== 'undefined' && typeof window.location?.hash === 'string'
    ? window.location.hash.replace(/^#/, '')
    : '';
  if (!rawHash) return false;

  const params = new URLSearchParams(rawHash);
  const parseIntParam = (key, lo, hi) => {
    if (!params.has(key)) return null;
    const n = Number(params.get(key));
    return Number.isFinite(n) ? clamp(Math.trunc(n), lo, hi) : null;
  };

  let changed = false;
  const w = parseIntParam('weather', 0, 3);
  if (w !== null) { app.weather = w; changed = true; }
  const mo = parseIntParam('month', 0, 11);
  if (mo !== null) { app.monthIndex = mo; changed = true; }
  const cl = parseIntParam('climate', 0, 3);
  if (cl !== null) { app.climateZone = cl; changed = true; }

  const crisis = (params.get('crisis') || '').trim().toLowerCase();
  if (crisis === 'storm') {
    app.weather = 3;
    app.manualShocks[5] = Math.max(app.manualShocks[5], 0.55);
    changed = true;
  } else if (crisis === 'drought') {
    app.weather = 0;
    app.manualShocks[4] = Math.max(app.manualShocks[4], 0.65);
    changed = true;
  } else if (crisis === 'embargo') {
    if (reSync) { triggerAction('embargo'); return true; }
    app.manualShocks[0] = 0.85;
    changed = true;
  } else if (crisis === 'debt_trap') {
    if (reSync) { triggerAction('debt_trap'); return true; }
    app.debtTrapActive = true;
    app.era = 2;
    app.monetary = 2;
    app.climateZone = 1;
    app.monthIndex = 0;
    app.rivalDependency = 0.88;
    app.bridgeCutSeverity = 0.92;
    app.manualShocks[3] = 0.94;
    changed = true;
  }

  if (changed && reSync && app.ready) {
    replayKernelToCurrentTick();
    syncUi();
  }
  return changed;
}

function buildTradeSnapshot() {
  const d = app.derived;
  const st = d.state;
  return {
    schema: 'EcoTwin.TradeSnapshot.v1',
    etw3Crc32Hex: d.etw3.crc32Hex,
    etw3Sha256Hex: d.etw3.sha256Hex,
    etw4Crc32Hex: d.etw4.crc32Hex,
    etw4Sha256Hex: d.etw4.sha256Hex,
    tick: st.tick,
    scaleIndex: app.scaleIndex,
    scale: getScaleName(app.scaleIndex),
    nodeCount: getScaleCount(app.scaleIndex),
    topologyIndex: app.topoIndex,
    topology: getTopologyName(app.topoIndex),
    eraIndex: app.era,
    era: getEraName(app.era),
    monetaryIndex: app.monetary,
    monetary: getMonetaryName(app.monetary),
    sliceIndex: app.era * 3 + app.monetary,
    climateZone: app.climateZone,
    climateZoneName: getClimateName(app.climateZone),
    monthIndex: app.monthIndex,
    monthName: getMonthName(app.monthIndex),
    envoyActive: app.envoyActive,
    signalTowers: app.signalTowers,
    xrayMode: app.xrayMode,
    activePresetId: app.activePresetId || null,
    state14: st.state14,
    latentZ: st.latentZ,
    cliffSeverity: st.baseCliffSeverity,
    effectiveCliffSeverity: st.effectiveCliffSeverity,
    cliffBandIndex: d.bandIdx,
    cliffBand: d.bandLabel,
    smugglingBypass: st.smugglingBypass,
    smugglingAttrition: st.smugglingAttrition,
    trustLevel: st.baseTrustLevel,
    effectiveTrust: st.effectiveTrust,
    creditLineMult: st.baseCreditLineMult,
    effectiveCreditLineMult: st.effectiveCreditLineMult,
    approxPriceSpread: st.approxPriceSpread,
    strategic: {
      influenceStrength: st.influenceStrength,
      currencyFlipProb: st.currencyFlipProb,
      envoyBonusTrust: st.envoyBonusTrust,
      envoyTrustGain: st.envoyTrustGain,
      envoyInterceptionRisk: st.envoyInterceptionRisk,
      rumorPriceLagTicks: st.rumorPriceLagTicks,
      arbitrageSpreadBonus: st.arbitrageSpreadBonus,
      seasonalSpeedMult: st.seasonalSpeedMult,
      seasonalCapacityMult: st.seasonalCapacityMult,
      capturedTollShare: st.capturedTollShare,
      bypassReRouteRate: st.bypassReRouteRate,
      debtTrapCollapseMult: st.debtTrapCollapseMult,
      spineEdgeCount: app.spineEdgeIds.size,
      tollBaronCount: app.tollBaronCount,
    },
    corridor: {
      activeModeIndex: d.activeMode,
      activeMode: getModeName(d.activeMode),
      distanceKm: app.distKm,
      slopeDeg: app.slopeDeg,
      weather: getWeatherName(app.weather),
      enforcement: app.enforcement,
      speedKmh: d.activeModal.effectiveSpeedKmh,
      effectiveSpeedKmh: st.effectiveCorridorSpeedKmh,
      costPerTonne: d.activeModal.deliveredCostPerTonne,
    },
    shock8: Array.from(d.uBase),
    embargoedNodeCount: app.embargoedNodes.size,
    cutEdgeCount: app.cutEdges.size,
  };
}

function triggerJsonDownload(snap) {
  const json = `${JSON.stringify(snap, null, 2)}\n`;
  const filename = `ecotwin-trade-s${snap.sliceIndex}-${snap.etw4Crc32Hex}.json`;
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
    // Non-fatal in headless browser environments
  }
  return { filename, bytes: json.length };
}

function populateSnapshotDrawer(openDrawer = true) {
  if (!app.derived) return null;
  const snap = buildTradeSnapshot();
  app.lastExport = snap;
  const json = `${JSON.stringify(snap, null, 2)}\n`;
  if (els.snapshotTitle) {
    els.snapshotTitle.textContent = `EcoTwin.TradeSnapshot.v1 · E3 ${snap.etw3Crc32Hex.toUpperCase()} · E4 ${snap.etw4Crc32Hex.toUpperCase()}`;
  }
  if (els.snapshotJson) els.snapshotJson.textContent = json;
  if (els.snapshotStatus) {
    els.snapshotStatus.textContent = `Ready (${json.length} B) · Paste into rubric or download offline JSON`;
  }
  if (openDrawer && els.snapshotDrawer) els.snapshotDrawer.hidden = false;
  return snap;
}

function exportSnapshot() {
  if (!app.derived) return null;
  const snap = populateSnapshotDrawer(false);
  const { filename, bytes } = triggerJsonDownload(snap);
  if (els.snapshotStatus) {
    els.snapshotStatus.textContent = `Exported ${filename} (${bytes} B)`;
  }
  return snap;
}

function getPublicState() {
  const d = app.derived;
  const st = d ? d.state : null;
  return {
    ready: app.ready,
    tick: app.tick,
    scaleIndex: app.scaleIndex,
    scale: getScaleName(app.scaleIndex),
    nodeCount: getScaleCount(app.scaleIndex),
    topologyIndex: app.topoIndex,
    topology: getTopologyName(app.topoIndex),
    eraIndex: app.era,
    era: getEraName(app.era),
    monetaryIndex: app.monetary,
    monetary: getMonetaryName(app.monetary),
    sliceIndex: app.era * 3 + app.monetary,
    weather: app.weather,
    commodity: app.commodity,
    distKm: app.distKm,
    slopeDeg: app.slopeDeg,
    enforcement: app.enforcement,
    activePresetId: app.activePresetId || null,
    activeMode: d ? d.activeMode : null,
    state14: st ? st.state14 : null,
    cliffSeverity: st ? st.baseCliffSeverity : null,
    effectiveCliffSeverity: st ? st.effectiveCliffSeverity : null,
    cliffBand: d ? d.bandLabel : null,
    trustLevel: st ? st.baseTrustLevel : null,
    effectiveTrust: st ? st.effectiveTrust : null,
    creditLineMult: st ? st.baseCreditLineMult : null,
    effectiveCreditLineMult: st ? st.effectiveCreditLineMult : null,
    smugglingBypass: st ? st.smugglingBypass : null,
    smugglingAttrition: st ? st.smugglingAttrition : null,
    approxPriceSpread: st ? st.approxPriceSpread : null,
    corridorSpeedKmh: d ? d.activeModal.effectiveSpeedKmh : null,
    effectiveCorridorSpeedKmh: st ? st.effectiveCorridorSpeedKmh : null,
    corridorCostPerTonne: d ? d.activeModal.deliveredCostPerTonne : null,
    etw3Crc32Hex: d ? d.etw3.crc32Hex : null,
    etw3Sha256Hex: d ? d.etw3.sha256Hex : null,
    etw3: d ? d.etw3 : null,
    etw4Crc32Hex: d ? d.etw4.crc32Hex : null,
    etw4Sha256Hex: d ? d.etw4.sha256Hex : null,
    etw4: d ? d.etw4 : null,
    // Phase 6b Workbench & Emergent Mechanic State
    lens: app.lens,
    xrayMode: app.xrayMode,
    monthIndex: app.monthIndex,
    monthName: getMonthName(app.monthIndex),
    climateZone: app.climateZone,
    climateZoneName: getClimateName(app.climateZone),
    envoyActive: app.envoyActive,
    envoyBonusTrust: st ? st.envoyBonusTrust : 0,
    envoyInterceptionRisk: st ? st.envoyInterceptionRisk : 0,
    signalTowers: app.signalTowers,
    ghostActive: app.ghostActive,
    camera: { ...app.camera },
    selectedKind: app.selectedKind,
    selectedId: app.selectedId,
    spineEdgeCount: app.spineEdgeIds.size,
    tollBaronCount: app.tollBaronCount,
    rumorPriceLagTicks: st ? st.rumorPriceLagTicks : null,
    arbitrageSpreadBonus: st ? st.arbitrageSpreadBonus : null,
    seasonalSpeedMult: st ? st.seasonalSpeedMult : null,
    seasonalCapacityMult: st ? st.seasonalCapacityMult : null,
    influenceStrength: st ? st.influenceStrength : null,
    currencyFlipProb: st ? st.currencyFlipProb : null,
    capturedTollShare: st ? st.capturedTollShare : null,
    bypassReRouteRate: st ? st.bypassReRouteRate : null,
    debtTrapCollapseMult: st ? st.debtTrapCollapseMult : null,
    embargoedNodeCount: app.embargoedNodes.size,
    cutEdgeCount: app.cutEdges.size,
    lastExport: app.lastExport,
  };
}

// ---------------------------------------------------------------------------
// Playback, Season Cycle & Visual Animation Loop
// ---------------------------------------------------------------------------

function stopPlay() {
  app.playing = false;
  if (app.playTimer !== null) {
    clearInterval(app.playTimer);
    app.playTimer = null;
  }
  if (els.btnPlay) els.btnPlay.textContent = 'Play';
}

function togglePlay() {
  if (app.playing) { stopPlay(); return; }
  if (app.tick >= HORIZON) {
    app.tick = 0;
    replayKernelToCurrentTick();
  }
  app.playing = true;
  if (els.btnPlay) els.btnPlay.textContent = 'Pause';
  app.playTimer = setInterval(() => {
    if (!app.playing) return;
    if (app.tick >= HORIZON) { stopPlay(); return; }
    stepLiveKernel(1);
  }, 450);
}

function stopSeasonCycle() {
  app.seasonCycle = false;
  if (app.seasonTimer !== null) {
    clearInterval(app.seasonTimer);
    app.seasonTimer = null;
  }
  if (els.btnSeasonCycle) {
    els.btnSeasonCycle.classList.remove('active');
    els.btnSeasonCycle.setAttribute('aria-pressed', 'false');
  }
}

function toggleSeasonCycle() {
  if (app.seasonCycle) { stopSeasonCycle(); return; }
  app.seasonCycle = true;
  if (els.btnSeasonCycle) {
    els.btnSeasonCycle.classList.add('active');
    els.btnSeasonCycle.setAttribute('aria-pressed', 'true');
  }
  app.seasonTimer = setInterval(() => {
    if (!app.seasonCycle) return;
    setMonth((app.monthIndex + 1) % 12);
  }, 1150);
}

function startPacketAnimationLoop() {
  if (app.animRaf !== null) return;
  let lastPaint = 0;
  const loop = (now) => {
    app.animRaf = requestAnimationFrame(loop);
    if (!app.ready || app.lens !== 'command') return;
    if (now - lastPaint >= 33) {
      lastPaint = now;
      drawNetworkCanvas(now);
    }
  };
  app.animRaf = requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Unified Camera-Aware Hit-Testing (Exact screenToWorld Inverse!)
// ---------------------------------------------------------------------------

function pointToSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function hitTestNetwork(clientX, clientY) {
  if (!els.canvasNetwork) return null;
  const rect = els.canvasNetwork.getBoundingClientRect();
  const cssX = clientX - rect.left;
  const cssY = clientY - rect.top;
  const { x: wx, y: wy } = screenToWorld(cssX, cssY);
  const invScale = 1.0 / Math.max(0.25, app.camera.scale);

  let bestNode = null;
  let bestNodeDist = 1e9;
  for (const n of app.worldNodes) {
    const dist = Math.hypot(wx - n.wx, wy - n.wy);
    const hitR = Math.max(10 * invScale, n.r + 4.5 * invScale);
    if (dist <= hitR && dist < bestNodeDist) {
      bestNodeDist = dist;
      bestNode = n;
    }
  }
  if (bestNode) return { type: 'node', id: bestNode.id };

  let bestEdge = null;
  let bestEdgeDist = 1e9;
  const edgeThresh = 7.5 * invScale;
  for (const e of app.worldEdges) {
    const dist = pointToSegDist(wx, wy, e.ax, e.ay, e.bx, e.by);
    if (dist <= edgeThresh && dist < bestEdgeDist) {
      bestEdgeDist = dist;
      bestEdge = e;
    }
  }
  if (bestEdge) return { type: 'edge', id: bestEdge.id };
  return null;
}

// ---------------------------------------------------------------------------
// DOM & Interaction Event Wiring
// ---------------------------------------------------------------------------

function populateCorridorSelect() {
  if (!els.selectCorridor) return;
  const episodes = app.assets?.historicalCorridors?.episodes || [];
  const frag = document.createDocumentFragment();
  const customOpt = document.createElement('option');
  customOpt.value = '';
  customOpt.textContent = 'Live Custom Network';
  frag.appendChild(customOpt);

  for (const ep of episodes) {
    const opt = document.createElement('option');
    opt.value = ep.id;
    opt.textContent = PRESET_SHORT_TITLES[ep.id] || ep.title || ep.id;
    frag.appendChild(opt);
  }
  els.selectCorridor.replaceChildren(frag);
}

function toggleSelectedMutation() {
  if (!app.selectedKind || app.selectedId === null) return;
  app.activePresetId = '';
  if (app.selectedKind === 'node') {
    if (app.embargoedNodes.has(app.selectedId)) app.embargoedNodes.delete(app.selectedId);
    else {
      app.embargoedNodes.add(app.selectedId);
      emitRumorRipple(app.selectedId, '#f43f5e');
    }
  } else if (app.selectedKind === 'edge') {
    const e = app.graph?.edges?.[app.selectedId];
    if (app.cutEdges.has(app.selectedId)) app.cutEdges.delete(app.selectedId);
    else {
      app.cutEdges.add(app.selectedId);
      if (e) emitRumorRipple(e.a, '#f59e0b');
    }
  }
  app.tick = Math.max(app.tick, 10);
  replayKernelToCurrentTick();
  syncUi();
  updateNetworkTooltip();
}

function wireEvents() {
  // Top Bar Lens Switch, X-Ray, Altitude Micro, Snapshot Drawer
  if (els.btnLensCommand) els.btnLensCommand.addEventListener('click', () => setLens('command'));
  if (els.btnLensAtlas) els.btnLensAtlas.addEventListener('click', () => setLens('atlas'));
  if (els.btnXrayTop) els.btnXrayTop.addEventListener('click', () => setXray(!app.xrayMode));
  if (els.btnXrayRail) els.btnXrayRail.addEventListener('click', () => setXray(!app.xrayMode));
  if (els.btnAltitudeMicro) {
    els.btnAltitudeMicro.addEventListener('click', () => {
      window.location.href = buildMicroMapUrl();
    });
  }

  // Scale, Topology, Era, Monetary
  for (const btn of els.scaleBtns) btn.addEventListener('click', () => setScale(Number(btn.dataset.scale)));
  for (const btn of els.topoBtns) btn.addEventListener('click', () => setTopology(Number(btn.dataset.topo)));
  for (const btn of els.eraBtns) btn.addEventListener('click', () => setEra(Number(btn.dataset.era)));
  for (const btn of els.monetaryBtns) btn.addEventListener('click', () => setMonetary(Number(btn.dataset.monetary)));

  // Phase 6b Strategic Levers
  for (const btn of els.climateBtns) btn.addEventListener('click', () => setClimate(Number(btn.dataset.climate)));
  if (els.sliderMonth) {
    els.sliderMonth.addEventListener('input', () => {
      stopSeasonCycle();
      setMonth(Number(els.sliderMonth.value));
    });
  }
  if (els.btnSeasonCycle) els.btnSeasonCycle.addEventListener('click', () => toggleSeasonCycle());
  if (els.btnEnvoy) els.btnEnvoy.addEventListener('click', () => setEnvoy(!app.envoyActive));
  if (els.btnTowers) els.btnTowers.addEventListener('click', () => setSignalTowers(!app.signalTowers));
  if (els.btnDebtTrap) els.btnDebtTrap.addEventListener('click', () => triggerAction('debt_trap'));

  // Pillar 11 Corridor & Shocks
  if (els.selectCorridor) {
    els.selectCorridor.addEventListener('change', () => setPreset(els.selectCorridor.value));
  }
  if (els.btnClearPreset) {
    els.btnClearPreset.addEventListener('click', () => {
      app.activePresetId = '';
      app.manualShocks.fill(0);
      app.debtTrapActive = false;
      app.debtTrapKeystoneEdges.clear();
      replayKernelToCurrentTick();
      syncUi();
    });
  }
  for (const btn of els.shockBtns) {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.shock);
      app.activePresetId = '';
      const turningOn = app.manualShocks[idx] < 0.15;
      app.manualShocks[idx] = turningOn ? 0.85 : 0.0;
      app.tick = Math.max(app.tick, 10);
      replayKernelToCurrentTick();
      if (turningOn) emitRumorRipple(0, idx === 1 || idx === 4 ? '#f59e0b' : '#f43f5e');
      syncUi();
    });
  }

  // Corridor Sliders & Weather
  if (els.sliderDist) {
    els.sliderDist.addEventListener('input', () => {
      app.distKm = clamp(Number(els.sliderDist.value) || 220, MIN_DIST_KM, MAX_DIST_KM);
      replayKernelToCurrentTick();
      syncUi();
    });
  }
  if (els.sliderSlope) {
    els.sliderSlope.addEventListener('input', () => {
      app.slopeDeg = clamp(Number(els.sliderSlope.value) || 0, 0, 35);
      replayKernelToCurrentTick();
      syncUi();
    });
  }
  if (els.sliderEnforce) {
    els.sliderEnforce.addEventListener('input', () => {
      app.enforcement = clamp(Number(els.sliderEnforce.value) || 0, 0, 1);
      replayKernelToCurrentTick();
      syncUi();
    });
  }
  for (const btn of els.weatherBtns) {
    btn.addEventListener('click', () => {
      app.weather = clamp(Number(btn.dataset.weather) || 0, 0, 3);
      replayKernelToCurrentTick();
      syncUi();
    });
  }

  // Playback
  if (els.btnPlay) els.btnPlay.addEventListener('click', () => togglePlay());
  if (els.btnStep) els.btnStep.addEventListener('click', () => { stopPlay(); stepLiveKernel(1); });
  if (els.btnReset) els.btnReset.addEventListener('click', () => triggerAction('reset'));

  // Floating Zoom Controls
  if (els.btnZoomIn) els.btnZoomIn.addEventListener('click', () => zoomCameraAroundCenter(1.22));
  if (els.btnZoomOut) els.btnZoomOut.addEventListener('click', () => zoomCameraAroundCenter(1 / 1.22));
  if (els.btnZoomReset) els.btnZoomReset.addEventListener('click', () => resetCamera());

  // Ghost Timeline Bar Controls
  if (els.btnForkGhost) els.btnForkGhost.addEventListener('click', () => forkGhost());
  if (els.btnClearGhost) els.btnClearGhost.addEventListener('click', () => clearGhost());
  if (els.sliderTimeline) {
    els.sliderTimeline.addEventListener('input', () => scrubTick(Number(els.sliderTimeline.value)));
  }

  // Selection Inspector Context Actions
  if (els.btnClearSelection) els.btnClearSelection.addEventListener('click', () => clearSelection());
  if (els.btnInspectorPrimary) els.btnInspectorPrimary.addEventListener('click', () => toggleSelectedMutation());
  if (els.btnInspectorFocus) els.btnInspectorFocus.addEventListener('click', () => focusCameraOnSelection());

  // Snapshot Export Drawer
  if (els.btnExport) {
    els.btnExport.addEventListener('click', () => {
      if (els.snapshotDrawer && !els.snapshotDrawer.hidden) els.snapshotDrawer.hidden = true;
      else populateSnapshotDrawer(true);
    });
  }
  if (els.btnCloseSnapshot) {
    els.btnCloseSnapshot.addEventListener('click', () => {
      if (els.snapshotDrawer) els.snapshotDrawer.hidden = true;
    });
  }
  if (els.btnDownloadSnapshot) els.btnDownloadSnapshot.addEventListener('click', () => exportSnapshot());
  if (els.btnCopySnapshot) {
    els.btnCopySnapshot.addEventListener('click', async () => {
      const snap = populateSnapshotDrawer(true);
      if (!snap) return;
      const text = `${JSON.stringify(snap, null, 2)}\n`;
      try {
        await navigator.clipboard.writeText(text);
        if (els.snapshotStatus) {
          els.snapshotStatus.textContent = `Copied EcoTwin.TradeSnapshot.v1 (${text.length} B) to clipboard`;
        }
      } catch {
        if (els.snapshotStatus) {
          els.snapshotStatus.textContent = 'Select JSON above & Ctrl+C (clipboard unavailable)';
        }
      }
    });
  }

  // Hero Network Canvas: Unified Wheel Zoom, 5px Deadzone Drag Pan, Double-Click Reset, Click Select
  if (els.canvasNetwork) {
    els.canvasNetwork.addEventListener('wheel', (e) => {
      if (!app.ready || app.lens !== 'command') return;
      e.preventDefault();
      const rect = els.canvasNetwork.getBoundingClientRect();
      const cssX = e.clientX - rect.left;
      const cssY = e.clientY - rect.top;
      const oldS = app.camera.scale;
      const factor = e.deltaY < 0 ? 1.14 : (1 / 1.14);
      const newS = clamp(oldS * factor, 0.65, 3.2);
      const wx = (cssX - app.camera.x) / oldS;
      const wy = (cssY - app.camera.y) / oldS;
      setCamera(cssX - wx * newS, cssY - wy * newS, newS);
    }, { passive: false });

    els.canvasNetwork.addEventListener('pointerdown', (e) => {
      if (!app.ready || e.button !== 0) return;
      app.dragState = {
        active: true,
        dragged: false,
        startX: e.clientX,
        startY: e.clientY,
        camX: app.camera.x,
        camY: app.camera.y,
      };
      try { els.canvasNetwork.setPointerCapture(e.pointerId); } catch {}
    });

    els.canvasNetwork.addEventListener('pointermove', (e) => {
      if (!app.ready || app.lens !== 'command') return;
      if (app.dragState.active) {
        const dx = e.clientX - app.dragState.startX;
        const dy = e.clientY - app.dragState.startY;
        if (!app.dragState.dragged && Math.hypot(dx, dy) >= 5.0) {
          app.dragState.dragged = true;
          els.canvasNetwork.style.cursor = 'grabbing';
        }
        if (app.dragState.dragged) {
          app.camera.x = app.dragState.camX + dx;
          app.camera.y = app.dragState.camY + dy;
          drawNetworkCanvas();
          return;
        }
      }
      const hit = hitTestNetwork(e.clientX, e.clientY);
      const changed = hit?.type !== app.hoveredTarget?.type || hit?.id !== app.hoveredTarget?.id;
      if (changed) {
        app.hoveredTarget = hit;
        els.canvasNetwork.style.cursor = hit ? 'pointer' : 'grab';
        updateNetworkTooltip();
        drawNetworkCanvas();
      }
    });

    const endDrag = (e) => {
      if (!app.dragState.active) return;
      const wasDragged = app.dragState.dragged;
      app.dragState.active = false;
      app.dragState.dragged = false;
      if (wasDragged) {
        app.suppressNextClick = true;
        els.canvasNetwork.style.cursor = 'grab';
      }
      try { els.canvasNetwork.releasePointerCapture(e.pointerId); } catch {}
    };
    els.canvasNetwork.addEventListener('pointerup', endDrag);
    els.canvasNetwork.addEventListener('pointercancel', endDrag);

    els.canvasNetwork.addEventListener('pointerleave', () => {
      if (app.hoveredTarget && !app.dragState.active) {
        app.hoveredTarget = null;
        els.canvasNetwork.style.cursor = 'grab';
        updateNetworkTooltip();
        drawNetworkCanvas();
      }
    });

    els.canvasNetwork.addEventListener('click', (e) => {
      if (!app.ready || app.lens !== 'command') return;
      if (app.suppressNextClick) {
        app.suppressNextClick = false;
        return;
      }
      const hit = hitTestNetwork(e.clientX, e.clientY);
      if (!hit) {
        clearSelection();
        return;
      }
      if (hit.type === 'node') {
        selectNode(hit.id);
        if (e.shiftKey) toggleSelectedMutation();
      } else if (hit.type === 'edge') {
        selectEdge(hit.id);
        if (e.shiftKey) toggleSelectedMutation();
      }
    });

    els.canvasNetwork.addEventListener('dblclick', () => {
      if (!app.ready) return;
      resetCamera();
    });
  }

  // Hotkeys: X = Smuggler's X-Ray, Escape = Clear Selection / Close Drawer
  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if ((e.key === 'x' || e.key === 'X') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setXray(!app.xrayMode);
    } else if (e.key === 'Escape') {
      if (els.snapshotDrawer && !els.snapshotDrawer.hidden) els.snapshotDrawer.hidden = true;
      else if (app.selectedKind !== null) clearSelection();
    }
  });

  window.addEventListener('hashchange', () => applyIncomingHash(true));
  window.addEventListener('resize', () => { if (app.ready) syncUi(); });
}

// ---------------------------------------------------------------------------
// Playwright & External Automation API (window.__ecotwinTradeLab)
// ---------------------------------------------------------------------------

window.__ecotwinTradeLab = Object.freeze({
  get ready() { return app.ready; },
  getState: () => getPublicState(),
  setScale: (scaleIndex) => setScale(scaleIndex),
  setTopology: (topoIndex) => setTopology(topoIndex),
  setEra: (eraIndex) => setEra(eraIndex),
  setMonetary: (monIndex) => setMonetary(monIndex),
  setPreset: (corridorId) => setPreset(corridorId),
  triggerAction: (name) => triggerAction(name),
  stepTicks: (n) => stepLiveKernel(n),
  exportSnapshot: () => exportSnapshot(),
  // Phase 6b Strategic Workbench API
  setLens: (mode) => setLens(mode),
  setXray: (enabled) => setXray(enabled),
  setMonth: (monthIndex) => setMonth(monthIndex),
  setClimate: (climateZone) => setClimate(climateZone),
  setEnvoy: (enabled) => setEnvoy(enabled),
  setSignalTowers: (enabled) => setSignalTowers(enabled),
  forkGhost: () => forkGhost(),
  clearGhost: () => clearGhost(),
  scrubTick: (t) => scrubTick(t),
  selectNode: (idx) => selectNode(idx),
  selectEdge: (idx) => selectEdge(idx),
  clearSelection: () => clearSelection(),
  setCamera: (x, y, scale) => setCamera(x, y, scale),
  resetCamera: () => resetCamera(),
  buildMicroMapUrl: () => buildMicroMapUrl(),
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function boot() {
  wireEvents();
  const assets = await loadStrategicAssets('./assets/harvest');
  app.assets = assets;
  app.kernel = new StrategicNetworkKernel(assets.ettn, assets.etmc, assets.etsn);
  app.scratchKernel = new StrategicNetworkKernel(assets.ettn, assets.etmc, assets.etsn);
  populateCorridorSelect();
  rebuildGraph();
  applyIncomingHash(false);
  app.ready = true;
  replayKernelToCurrentTick();
  syncUi();
  startPacketAnimationLoop();
}

boot().catch((err) => {
  if (els.panelASub) els.panelASub.textContent = `Load error: ${err?.message || err}`;
  console.error('TradeLab boot error:', err);
});
