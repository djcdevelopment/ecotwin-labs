/**
 * EcoTwin — Pure Deterministic 30 Hz Regional Economy Simulation Engine (ESM).
 * Zero DOM dependencies, zero Node-only dependencies — runs identically in
 * Chromium WebGL2 and Node 24 with bit-exact C# EcoTwin.Core parity and ETW1 hashing.
 */

// ---------------------------------------------------------------------------
// Domain Enums & Shared Constants (EcoContracts.cs)
// ---------------------------------------------------------------------------

export const CommodityKind = Object.freeze({
  Timber: 0,
  Stone: 1,
  Grain: 2,
  Flour: 3,
  Rations: 4,
  Iron: 5,
  Ammo: 6,
});

export const COMMODITY_NAMES = Object.freeze([
  'Timber',
  'Stone',
  'Grain',
  'Flour',
  'Rations',
  'Iron',
  'Ammo',
]);

export const CropStage = Object.freeze({
  Fallow: 0,
  Planted: 1,
  Growing: 2,
  Ripe: 3,
  Burned: 4,
});

export const CROP_STAGE_NAMES = Object.freeze([
  'Fallow',
  'Planted',
  'Growing',
  'Ripe',
  'Burned',
]);

export const HubKind = Object.freeze({
  Sawmill: 0,
  Quarry: 1,
  Granary: 2,
  BakeryHearth: 3,
  Armory: 4,
});

export const HUB_KIND_NAMES = Object.freeze([
  'Sawmill',
  'Quarry',
  'Granary',
  'BakeryHearth',
  'Armory',
]);

export const ALL_COMMODITIES = Object.freeze([
  CommodityKind.Timber,
  CommodityKind.Stone,
  CommodityKind.Grain,
  CommodityKind.Flour,
  CommodityKind.Rations,
  CommodityKind.Iron,
  CommodityKind.Ammo,
]);

export function getBasePrice(kind) {
  switch (kind) {
    case CommodityKind.Timber: return 10.0;
    case CommodityKind.Stone: return 12.0;
    case CommodityKind.Grain: return 8.0;
    case CommodityKind.Flour: return 14.0;
    case CommodityKind.Rations: return 18.0;
    case CommodityKind.Iron: return 25.0;
    case CommodityKind.Ammo: return 35.0;
    default: return 10.0;
  }
}

export function getNominalSupply(kind) {
  switch (kind) {
    case CommodityKind.Timber: return 80.0;
    case CommodityKind.Stone: return 70.0;
    case CommodityKind.Grain: return 100.0;
    case CommodityKind.Flour: return 50.0;
    case CommodityKind.Rations: return 60.0;
    case CommodityKind.Iron: return 45.0;
    case CommodityKind.Ammo: return 35.0;
    default: return 50.0;
  }
}

export function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

/**
 * Quantizes a double to signed fixed-point milli-units (x1000) for ETW1 binary hashing.
 * Matches EcoConstants.Quantize1000 bit-for-bit.
 */
export function quantize1000(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const scaled = Math.floor(value * 1000.0 + 0.5);
  if (scaled <= -2147483648) {
    return -2147483648;
  }
  if (scaled >= 2147483647) {
    return 2147483647;
  }
  return scaled | 0;
}

export const EcoConstants = Object.freeze({
  TickRateHz: 30,
  DtSeconds: 1.0 / 30,

  HubMinOperatingIntegrity: 0.1,
  BakeryRationsPerGrain: 1.2,
  GranaryMillingReserveGrain: 10.0,

  CraterDetourSpeedMult: 0.55,
  WildfireMoistureIgnitionThreshold: 0.65,

  MinPriceMultiplier: 0.4,
  MaxPriceMultiplier: 5.0,
  MaxPriceSlewFractionPerTick: 0.08,

  BaseHarvestGrainPerPlot: 10.0,

  AllCommodities: ALL_COMMODITIES,
  getBasePrice,
  getNominalSupply,
  quantize1000,
});

export const DEFAULT_SIGNAL = Object.freeze({
  rainfallMmHr: 4.0,
  droughtIndex: 0.15,
  windSpeedMps: 4.0,
  resourceYieldMult: 1.0,
  moraleDelta: 0.0,
});

export function sanitizeSignal(signal) {
  const src = signal ?? DEFAULT_SIGNAL;
  const rawRain = src.rainfallMmHr ?? src.RainfallMmHr ?? src.rainfall_mm_hr;
  const rawDrought = src.droughtIndex ?? src.DroughtIndex ?? src.drought_index;
  const rawWind = src.windSpeedMps ?? src.WindSpeedMps ?? src.wind_speed_mps;
  const rawYield = src.resourceYieldMult ?? src.ResourceYieldMult ?? src.resource_yield_mult;
  const rawMorale = src.moraleDelta ?? src.MoraleDelta ?? src.morale_delta;

  return {
    rainfallMmHr: Number.isFinite(rawRain) ? clamp(rawRain, 0.0, 60.0) : 4.0,
    droughtIndex: Number.isFinite(rawDrought) ? clamp(rawDrought, 0.0, 1.0) : 0.15,
    windSpeedMps: Number.isFinite(rawWind) ? clamp(rawWind, 0.0, 40.0) : 4.0,
    resourceYieldMult: Number.isFinite(rawYield) ? clamp(rawYield, 0.0, 4.0) : 1.0,
    moraleDelta: Number.isFinite(rawMorale) ? clamp(rawMorale, -0.5, 0.5) : 0.0,
  };
}

// ---------------------------------------------------------------------------
// State Accessor Helpers (ProductionHubState & MarketPriceState)
// ---------------------------------------------------------------------------

export function getHubInventory(hub, kind) {
  if (!hub || !hub.inventory) return 0.0;
  const value = hub.inventory[kind];
  return Number.isFinite(value) && value > 0.0 ? value : 0.0;
}

export function setHubInventory(hub, kind, amount) {
  if (!hub || !hub.inventory) return;
  hub.inventory[kind] = Number.isFinite(amount) && amount > 0.0 ? amount : 0.0;
}

export function addHubInventory(hub, kind, delta) {
  if (!hub || !hub.inventory || !Number.isFinite(delta)) return;
  const next = getHubInventory(hub, kind) + delta;
  hub.inventory[kind] = next > 0.0 ? next : 0.0;
}

export function getMarketPrice(market, kind) {
  if (market && market.prices) {
    const value = market.prices[kind];
    if (Number.isFinite(value) && value > 0.0) {
      return value;
    }
  }
  return getBasePrice(kind);
}

export function getMarketScarcity(market, kind) {
  if (market && market.scarcityIndex) {
    const value = market.scarcityIndex[kind];
    if (Number.isFinite(value)) {
      return clamp(value, 0.0, 1.0);
    }
  }
  return 0.0;
}

function compareOrdinal(a, b) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  return sa < sb ? -1 : (sa > sb ? 1 : 0);
}

// ---------------------------------------------------------------------------
// 1. SoilCropEngine.cs (Exact Parity Port)
// ---------------------------------------------------------------------------

/**
 * Deterministic agricultural soil moisture, slope/fertility growth, drought stunting,
 * burned-plot recovery, and grain harvesting engine.
 * Exact bit-for-bit port of src/EcoTwin.Core/Simulation/SoilCropEngine.cs.
 */
export function stepCrops(plots, signal, dt, tick) {
  void tick;
  if (!plots || plots.length === 0) {
    return 0.0;
  }

  if (!Number.isFinite(dt) || dt <= 0.0) {
    return 0.0;
  }

  dt = Math.min(dt, 10.0);

  const clean = sanitizeSignal(signal);
  const rain = clean.rainfallMmHr;
  const drought = clean.droughtIndex;
  const yieldMult = clean.resourceYieldMult;

  let totalHarvested = 0.0;

  for (let i = 0; i < plots.length; i++) {
    const plot = plots[i];
    if (!plot) {
      continue;
    }

    plot.fertility = Number.isFinite(plot.fertility) ? clamp(plot.fertility, 0.0, 1.5) : 0.5;
    plot.moisture = Number.isFinite(plot.moisture) ? clamp(plot.moisture, 0.0, 1.0) : 0.5;
    plot.slopeDeg = Number.isFinite(plot.slopeDeg) ? clamp(plot.slopeDeg, 0.0, 80.0) : 0.0;
    plot.growthProgress = Number.isFinite(plot.growthProgress) ? Math.max(0.0, plot.growthProgress) : 0.0;
    plot.yieldGrain = Number.isFinite(plot.yieldGrain) ? Math.max(0.0, plot.yieldGrain) : 0.0;

    const targetMoist = clamp(0.15 + rain * 0.12 - drought * 0.70, 0.02, 1.0);
    plot.moisture = clamp(
      plot.moisture + (targetMoist - plot.moisture) * clamp(dt * 1.4, 0.0, 1.0),
      0.0,
      1.0
    );

    switch (plot.stage) {
      case CropStage.Burned:
        plot.growthProgress += dt * 1.2 * (0.4 + plot.moisture);
        if (plot.growthProgress >= 1.0) {
          plot.growthProgress = 0.0;
          plot.stage = CropStage.Fallow;
        }
        break;

      case CropStage.Fallow:
        if (plot.moisture >= 0.18) {
          plot.stage = CropStage.Planted;
          plot.growthProgress = 0.01;
        }
        break;

      case CropStage.Planted:
      case CropStage.Growing:
      case CropStage.Ripe: {
        const slopeDeg = plot.slopeDeg;
        const fert = plot.fertility;

        const slopeFactor = clamp(1.0 - Math.max(0.0, slopeDeg - 5.0) / 48.0, 0.25, 1.0);
        const moistFactor = clamp((plot.moisture - 0.10) / 0.45, 0.05, 1.2);
        const fertFactor = clamp(fert, 0.10, 1.2);
        const droughtFactor = clamp(1.0 - drought * 0.78, 0.12, 1.0);

        plot.growthProgress += 0.65 * fertFactor * moistFactor * slopeFactor * droughtFactor * yieldMult * dt;

        if (plot.growthProgress < 0.25) {
          plot.stage = CropStage.Planted;
        } else if (plot.growthProgress < 0.85) {
          plot.stage = CropStage.Growing;
        } else if (plot.growthProgress < 1.0) {
          plot.stage = CropStage.Ripe;
        }

        if (plot.growthProgress >= 1.0) {
          const harvest = EcoConstants.BaseHarvestGrainPerPlot
            * clamp(fert, 0.2, 1.2)
            * clamp(0.5 + 0.5 * plot.moisture, 0.3, 1.2)
            * yieldMult;

          if (harvest > 0.0 && Number.isFinite(harvest)) {
            plot.yieldGrain += harvest;
            totalHarvested += harvest;
          }

          plot.growthProgress = 0.0;
          plot.stage = CropStage.Fallow;
        }
        break;
      }
    }
  }

  return totalHarvested;
}

// ---------------------------------------------------------------------------
// 2. ProductionHubEngine.cs (Exact Parity Port)
// ---------------------------------------------------------------------------

export function stepHubs(hubs, signal, dt, tick) {
  void tick;
  if (!hubs || hubs.length === 0 || !Number.isFinite(dt) || dt <= 0.0) {
    return 0.0;
  }

  const clean = sanitizeSignal(signal);
  let totalProduced = 0.0;

  for (let i = 0; i < hubs.length; i++) {
    const hub = hubs[i];
    if (!hub || !hub.inventory) {
      continue;
    }

    const integrity = clamp(hub.integrity, 0.0, 1.0);
    if (
      !Number.isFinite(integrity) ||
      integrity <= EcoConstants.HubMinOperatingIntegrity ||
      hub.workers <= 0 ||
      clean.resourceYieldMult <= 0.0
    ) {
      continue;
    }

    const cap = integrity * hub.workers * clean.resourceYieldMult * dt;

    switch (hub.kind) {
      case HubKind.Sawmill: {
        const timber = 1.5 * cap;
        addHubInventory(hub, CommodityKind.Timber, timber);
        totalProduced += timber;
        break;
      }

      case HubKind.Quarry: {
        const stone = 1.2 * cap;
        const iron = 0.6 * cap;
        addHubInventory(hub, CommodityKind.Stone, stone);
        addHubInventory(hub, CommodityKind.Iron, iron);
        totalProduced += stone + iron;
        break;
      }

      case HubKind.Granary: {
        const availGrain = getHubInventory(hub, CommodityKind.Grain);
        const surplus = Math.max(0.0, availGrain - EcoConstants.GranaryMillingReserveGrain);
        const milled = Math.min(surplus, 0.8 * cap);

        if (milled > 0.0) {
          setHubInventory(hub, CommodityKind.Grain, availGrain - milled);
          addHubInventory(hub, CommodityKind.Flour, milled);
          totalProduced += milled;
        }
        break;
      }

      case HubKind.BakeryHearth: {
        const availGrain = getHubInventory(hub, CommodityKind.Grain);
        const consumedGrain = Math.min(availGrain, 1.0 * cap);

        if (consumedGrain > 0.0) {
          setHubInventory(hub, CommodityKind.Grain, availGrain - consumedGrain);
          const rations = consumedGrain * EcoConstants.BakeryRationsPerGrain;
          addHubInventory(hub, CommodityKind.Rations, rations);
          totalProduced += rations;
        }
        break;
      }

      case HubKind.Armory: {
        const availIron = getHubInventory(hub, CommodityKind.Iron);
        const availTimber = getHubInventory(hub, CommodityKind.Timber);
        const batches = Math.min(Math.min(availIron, availTimber), 1.0 * cap);

        if (batches > 0.0) {
          setHubInventory(hub, CommodityKind.Iron, availIron - batches);
          setHubInventory(hub, CommodityKind.Timber, availTimber - batches);
          addHubInventory(hub, CommodityKind.Ammo, batches);
          totalProduced += batches;
        }
        break;
      }
    }
  }

  return totalProduced;
}

// ---------------------------------------------------------------------------
// 3. TradeConvoyEngine.cs (Exact Parity Port)
// ---------------------------------------------------------------------------

const CONVOY_SUPPLY_PAIRS = Object.freeze([
  [HubKind.Granary, HubKind.BakeryHearth, CommodityKind.Grain],
  [HubKind.Sawmill, HubKind.Armory, CommodityKind.Timber],
  [HubKind.Quarry, HubKind.Armory, CommodityKind.Iron],
]);

export function stepConvoys(convoys, hubs, disruptions, dt, tick) {
  if (!convoys || !hubs || hubs.length === 0) {
    return 0.0;
  }

  if (!Number.isFinite(dt) || dt <= 0.0) {
    return 0.0;
  }

  const safeDisruptions = disruptions || [];

  const hubMap = new Map();
  for (let i = 0; i < hubs.length; i++) {
    const hub = hubs[i];
    if (hub && hub.hubId) {
      hubMap.set(hub.hubId, hub);
    }
  }

  const sortedHubIds = Array.from(hubMap.keys()).sort(compareOrdinal);

  // Auto-dispatch from surplus hubs
  for (let oi = 0; oi < sortedHubIds.length; oi++) {
    const originId = sortedHubIds[oi];
    const origin = hubMap.get(originId);
    if (!origin) continue;

    for (let pi = 0; pi < CONVOY_SUPPLY_PAIRS.length; pi++) {
      const [originKind, destKind, cargoKind] = CONVOY_SUPPLY_PAIRS[pi];
      if (origin.kind !== originKind) {
        continue;
      }

      let destId = null;
      for (let di = 0; di < sortedHubIds.length; di++) {
        const otherId = sortedHubIds[di];
        if (otherId === originId) continue;
        const candidate = hubMap.get(otherId);
        if (candidate && candidate.kind === destKind) {
          destId = otherId;
          break;
        }
      }

      if (destId === null) continue;
      const dest = hubMap.get(destId);
      if (!dest) continue;

      const originStock = getHubInventory(origin, cargoKind);
      if (originStock < 20.0) {
        continue;
      }

      let hasActiveConvoy = false;
      for (let ci = 0; ci < convoys.length; ci++) {
        const existing = convoys[ci];
        if (!existing) continue;
        if (
          existing.originHubId === originId &&
          existing.destHubId === destId &&
          existing.cargoKind === cargoKind &&
          existing.cargoAmount > 0.0 &&
          existing.progress < 1.0
        ) {
          hasActiveConvoy = true;
          break;
        }
      }

      if (hasActiveConvoy) {
        continue;
      }

      if (convoys.length >= 16) {
        break;
      }

      if (getHubInventory(dest, cargoKind) >= 30.0) {
        continue;
      }

      const load = Math.min(25.0, originStock - 10.0);
      if (load <= 0.0 || !Number.isFinite(load)) {
        continue;
      }

      addHubInventory(origin, cargoKind, -load);

      convoys.push({
        convoyId: `auto-${originId}-${destId}-${tick}`,
        originHubId: originId,
        destHubId: destId,
        cargoKind,
        cargoAmount: load,
        lostCargo: 0.0,
        x: origin.x,
        z: origin.z,
        progress: 0.0,
        speedMps: 14.0,
        detoured: false,
        disrupted: false,
      });
    }
  }

  // Step each active convoy
  let deliveredVolume = 0.0;

  for (let i = 0; i < convoys.length; i++) {
    const convoy = convoys[i];
    if (!convoy) continue;
    if (convoy.cargoAmount <= 0.0 || convoy.progress >= 1.0) continue;

    const origin = hubMap.get(convoy.originHubId);
    if (!origin) continue;
    const dest = hubMap.get(convoy.destHubId);
    if (!dest) continue;

    if (!Number.isFinite(convoy.speedMps) || convoy.speedMps <= 0.0) {
      continue;
    }

    convoy.progress = Number.isFinite(convoy.progress) ? clamp(convoy.progress, 0.0, 1.0) : 0.0;
    convoy.lostCargo = Number.isFinite(convoy.lostCargo) && convoy.lostCargo > 0.0 ? convoy.lostCargo : 0.0;

    const dx = dest.x - origin.x;
    const dz = dest.z - origin.z;
    const dist = Math.max(1.0, Math.sqrt(dx * dx + dz * dz));

    const curX = origin.x + dx * convoy.progress;
    const curZ = origin.z + dz * convoy.progress;

    let detoured = false;
    let disrupted = false;
    let speedMult = 1.0;

    for (let ei = 0; ei < safeDisruptions.length; ei++) {
      const ev = safeDisruptions[ei];
      if (!ev) continue;
      if (!Number.isFinite(ev.x) || !Number.isFinite(ev.z)) continue;
      if (!Number.isFinite(ev.radiusM) || ev.radiusM <= 0.0) continue;

      const ddx = curX - ev.x;
      const ddz = curZ - ev.z;
      const distToEv = Math.sqrt(ddx * ddx + ddz * ddz);
      if (distToEv > ev.radiusM) continue;

      const kind = (ev.kind ?? '').toLowerCase();
      if (kind === 'crater') {
        detoured = true;
        speedMult = Math.min(speedMult, EcoConstants.CraterDetourSpeedMult);
      } else if (kind === 'wildfire') {
        disrupted = true;
        const sev = Number.isFinite(ev.severity) ? clamp(ev.severity, 0.0, 1.0) : 0.0;
        speedMult = Math.min(speedMult, Math.max(0.0, 0.25 * (1.0 - 0.5 * sev)));

        if (convoy.cargoAmount > 0.0) {
          const loss = Math.min(convoy.cargoAmount, convoy.cargoAmount * (0.20 + 0.25 * sev) * dt);
          if (Number.isFinite(loss) && loss > 0.0) {
            convoy.cargoAmount -= loss;
            convoy.lostCargo += loss;
          }
        }
      } else if (kind === 'breach') {
        disrupted = true;
        speedMult = Math.min(speedMult, 0.70);
      }
    }

    convoy.detoured = detoured;
    convoy.disrupted = disrupted;

    convoy.progress = Math.min(1.0, convoy.progress + (convoy.speedMps * speedMult * dt) / dist);
    convoy.x = origin.x + dx * convoy.progress;
    convoy.z = origin.z + dz * convoy.progress;

    if (convoy.progress >= 1.0 && convoy.cargoAmount > 0.0) {
      const amt = convoy.cargoAmount;
      addHubInventory(dest, convoy.cargoKind, amt);
      deliveredVolume += amt;
      convoy.cargoAmount = 0.0;
    }
  }

  return deliveredVolume;
}

// ---------------------------------------------------------------------------
// 4. ScarcityMarketEngine.cs (Exact Parity Port)
// ---------------------------------------------------------------------------

export function updateMarket(market, hubs, plots, signal, tick) {
  void tick;
  if (!market) {
    return 1.0;
  }

  if (!market.prices) {
    market.prices = {};
  }
  if (!market.scarcityIndex) {
    market.scarcityIndex = {};
  }

  const clean = sanitizeSignal(signal);

  let burnedRatio = 0.0;
  if (plots && plots.length > 0) {
    let burnedCount = 0;
    for (let i = 0; i < plots.length; i++) {
      if (plots[i].stage === CropStage.Burned) {
        burnedCount++;
      }
    }
    burnedRatio = burnedCount / plots.length;
  }

  let granaryIntegrity = 1.0;
  if (hubs) {
    let totalGranaryIntegrity = 0.0;
    let granaryCount = 0;
    for (let i = 0; i < hubs.length; i++) {
      const hub = hubs[i];
      if (hub.kind === HubKind.Granary) {
        totalGranaryIntegrity += clamp(hub.integrity, 0.0, 1.0);
        granaryCount++;
      }
    }
    if (granaryCount > 0) {
      granaryIntegrity = totalGranaryIntegrity / granaryCount;
    }
  }

  let avgHubIntegrity = 1.0;
  if (hubs && hubs.length > 0) {
    let totalHubIntegrity = 0.0;
    for (let i = 0; i < hubs.length; i++) {
      totalHubIntegrity += clamp(hubs[i].integrity, 0.0, 1.0);
    }
    avgHubIntegrity = totalHubIntegrity / hubs.length;
  }

  const granaryBreachStress = 1.0 - granaryIntegrity;
  const infraStress = 1.0 - avgHubIntegrity;

  for (let ki = 0; ki < ALL_COMMODITIES.length; ki++) {
    const k = ALL_COMMODITIES[ki];
    const basePrice = getBasePrice(k);
    const nominal = getNominalSupply(k);

    let rawSupply = 0.0;
    if (hubs) {
      for (let hi = 0; hi < hubs.length; hi++) {
        rawSupply += getHubInventory(hubs[hi], k);
      }
    }

    const isFood = k === CommodityKind.Grain || k === CommodityKind.Flour || k === CommodityKind.Rations;
    const reliability = isFood
      ? 0.45 + 0.55 * granaryIntegrity
      : 0.65 + 0.35 * avgHubIntegrity;

    const effectiveSupply = rawSupply * reliability;
    const supplyRatio = effectiveSupply / Math.max(1.0, nominal);

    let scarcity = 1.0 / (1.0 + supplyRatio);
    if (isFood) {
      const stress = 0.25 * burnedRatio + 0.20 * granaryBreachStress + 0.08 * clean.droughtIndex;
      scarcity += stress;
    } else {
      const stress = 0.10 * infraStress;
      scarcity += stress;
    }
    scarcity = clamp(scarcity, 0.0, 1.0);

    const rawMult = (nominal * 1.15) / (effectiveSupply + nominal * 0.22);
    let targetMult = rawMult * (1.0 + 0.40 * scarcity);
    targetMult = clamp(targetMult, EcoConstants.MinPriceMultiplier, EcoConstants.MaxPriceMultiplier);

    const targetPrice = basePrice * targetMult;
    const prevPrice = Object.prototype.hasOwnProperty.call(market.prices, k) ? market.prices[k] : 0.0;

    const maxStep = EcoConstants.MaxPriceSlewFractionPerTick * basePrice;
    let newPrice = clamp(targetPrice, prevPrice - maxStep, prevPrice + maxStep);
    newPrice = clamp(newPrice, 0.4 * basePrice, 5.0 * basePrice);

    market.prices[k] = newPrice;
    market.scarcityIndex[k] = scarcity;
  }

  let inflationIndex = 0.0;
  let totalInflation = 0.0;
  let count = 0.0;
  for (let ki = 0; ki < ALL_COMMODITIES.length; ki++) {
    const k = ALL_COMMODITIES[ki];
    const price = market.prices[k];
    const basePrice = getBasePrice(k);
    if (Number.isFinite(price) && Number.isFinite(basePrice)) {
      totalInflation += price / basePrice;
      count++;
    }
  }

  if (count > 0) {
    inflationIndex = totalInflation / count;
    inflationIndex = clamp(inflationIndex, 0.4, 5.0);
  }

  return inflationIndex;
}

export const stepMarket = updateMarket;

// ---------------------------------------------------------------------------
// 5. DisruptionCascadeEngine.cs (Exact Parity Port)
// ---------------------------------------------------------------------------

export function applyDisruptions(events, plots, hubs, convoys) {
  if (!events || events.length === 0) {
    return { burnedPlots: 0, damagedHubs: 0, disruptedConvoys: 0, moraleShock: 0.0 };
  }

  const burnedPlotIdx = new Set();
  const damagedHubIdx = new Set();
  const disruptedConvoyIdx = new Set();
  let moraleShock = 0.0;

  for (let ei = 0; ei < events.length; ei++) {
    const ev = events[ei];
    if (
      !ev ||
      !ev.kind ||
      !String(ev.kind).trim() ||
      !Number.isFinite(ev.x) ||
      !Number.isFinite(ev.z) ||
      !Number.isFinite(ev.radiusM) ||
      !Number.isFinite(ev.severity) ||
      ev.radiusM <= 0.0 ||
      ev.severity <= 0.0
    ) {
      continue;
    }

    const sev = clamp(ev.severity, 0.0, 1.0);
    const kind = String(ev.kind).trim().toLowerCase();

    switch (kind) {
      case 'wildfire': {
        for (let pi = 0; pi < plots.length; pi++) {
          const p = plots[pi];
          if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
          const dx = p.x - ev.x;
          const dz = p.z - ev.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > ev.radiusM) continue;

          const moisture = Number.isFinite(p.moisture) ? clamp(p.moisture, 0.0, 1.0) : 0.5;
          if (p.stage !== CropStage.Burned && moisture < EcoConstants.WildfireMoistureIgnitionThreshold) {
            p.stage = CropStage.Burned;
            p.growthProgress = 0.0;
            p.moisture = Math.max(0.0, moisture - 0.35 * sev);
            burnedPlotIdx.add(pi);
            moraleShock += 0.08 * sev;
          } else if (p.stage !== CropStage.Burned) {
            p.moisture = Math.max(0.0, moisture - 0.15 * sev);
          }
        }

        for (let ci = 0; ci < convoys.length; ci++) {
          const c = convoys[ci];
          if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
          const dx = c.x - ev.x;
          const dz = c.z - ev.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > ev.radiusM) continue;

          c.disrupted = true;
          disruptedConvoyIdx.add(ci);
          moraleShock += 0.05 * sev;
        }

        for (let hi = 0; hi < hubs.length; hi++) {
          const h = hubs[hi];
          if (!Number.isFinite(h.x) || !Number.isFinite(h.z)) continue;
          const dx = h.x - ev.x;
          const dz = h.z - ev.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > ev.radiusM * 0.5) continue;

          const damage = 0.20 * sev;
          const cur = Number.isFinite(h.integrity) ? clamp(h.integrity, 0.0, 1.0) : 0.0;
          const next = Math.max(0.0, cur - damage);
          if (next < cur) {
            h.integrity = next;
            damagedHubIdx.add(hi);
            moraleShock += 0.06 * sev;
          }
        }
        break;
      }

      case 'breach': {
        for (let hi = 0; hi < hubs.length; hi++) {
          const h = hubs[hi];
          if (!Number.isFinite(h.x) || !Number.isFinite(h.z)) continue;
          const dx = h.x - ev.x;
          const dz = h.z - ev.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > ev.radiusM) continue;

          const falloff = 1.0 - 0.5 * (dist / ev.radiusM);
          const damage = clamp(0.65 * sev * falloff, 0.0, 1.0);
          const cur = Number.isFinite(h.integrity) ? clamp(h.integrity, 0.0, 1.0) : 0.0;
          const next = Math.max(0.0, cur - damage);
          if (next < cur) {
            h.integrity = next;
            damagedHubIdx.add(hi);
            moraleShock += 0.18 * sev;
          }
        }
        break;
      }

      case 'crater': {
        for (let ci = 0; ci < convoys.length; ci++) {
          const c = convoys[ci];
          if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
          const dx = c.x - ev.x;
          const dz = c.z - ev.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > ev.radiusM) continue;

          c.disrupted = true;
          c.detoured = true;
          disruptedConvoyIdx.add(ci);
          moraleShock += 0.08 * sev;
        }

        for (let hi = 0; hi < hubs.length; hi++) {
          const h = hubs[hi];
          if (!Number.isFinite(h.x) || !Number.isFinite(h.z)) continue;
          const dx = h.x - ev.x;
          const dz = h.z - ev.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > ev.radiusM * 0.5) continue;

          const damage = 0.25 * sev;
          const cur = Number.isFinite(h.integrity) ? clamp(h.integrity, 0.0, 1.0) : 0.0;
          const next = Math.max(0.0, cur - damage);
          if (next < cur) {
            h.integrity = next;
            damagedHubIdx.add(hi);
            moraleShock += 0.07 * sev;
          }
        }
        break;
      }
    }
  }

  moraleShock = clamp(moraleShock, 0.0, 1.0);
  return {
    burnedPlots: burnedPlotIdx.size,
    damagedHubs: damagedHubIdx.size,
    disruptedConvoys: disruptedConvoyIdx.size,
    moraleShock,
  };
}

// ---------------------------------------------------------------------------
// 6. EcoWorldOrchestrator.cs (Exact Parity Port)
// ---------------------------------------------------------------------------

export function createDefaultRegion(seed = 1337) {
  const uintSeed = seed >>> 0;
  let prngState = (uintSeed === 0 ? 0x9e3779b9 : uintSeed) >>> 0;

  function nextDouble() {
    prngState = (prngState ^ ((prngState << 13) >>> 0)) >>> 0;
    prngState = (prngState ^ (prngState >>> 17)) >>> 0;
    prngState = (prngState ^ ((prngState << 5) >>> 0)) >>> 0;
    return (prngState & 0x00ffffff) / 0x01000000;
  }

  function nextInt(min, max) {
    return min + Math.trunc(nextDouble() * (max - min + 1));
  }

  const state = {
    seed: uintSeed,
    tick: 0,
    dtSeconds: EcoConstants.DtSeconds,
    morale: 0.75,
    totalHarvestedGrain: 0.0,
    totalProduced: 0.0,
    totalDeliveredVolume: 0.0,
    inflationIndex: 1.0,
    plots: [],
    hubs: [],
    convoys: [],
    market: {
      prices: {},
      scarcityIndex: {},
      totalTradeVolume: 0.0,
    },
    activeDisruptions: [],
  };

  // Create 8 farm plots
  for (let i = 1; i <= 8; i++) {
    state.plots.push({
      plotId: `plot-${String(i).padStart(2, '0')}`,
      x: nextDouble() * 100.0,
      z: nextDouble() * 100.0,
      fertility: 0.45 + nextDouble() * 0.50,
      moisture: 0.40 + nextDouble() * 0.35,
      slopeDeg: 2.0 + nextDouble() * 20.0,
      stage: CropStage.Fallow,
      growthProgress: 0.0,
      yieldGrain: 0.0,
    });
  }

  // Create 5 production hubs covering all HubKind values
  const sawmill = {
    hubId: 'hub-sawmill',
    kind: HubKind.Sawmill,
    archRole: 'timber_mill',
    x: 10.0,
    z: 20.0,
    integrity: 1.0,
    workers: nextInt(3, 5),
    inventory: {},
  };
  setHubInventory(sawmill, CommodityKind.Timber, 40.0);
  state.hubs.push(sawmill);

  const quarry = {
    hubId: 'hub-quarry',
    kind: HubKind.Quarry,
    archRole: 'stone_quarry',
    x: 30.0,
    z: 40.0,
    integrity: 1.0,
    workers: nextInt(3, 5),
    inventory: {},
  };
  setHubInventory(quarry, CommodityKind.Stone, 35.0);
  setHubInventory(quarry, CommodityKind.Iron, 25.0);
  state.hubs.push(quarry);

  const granary = {
    hubId: 'hub-granary',
    kind: HubKind.Granary,
    archRole: 'grain_silo',
    x: 50.0,
    z: 10.0,
    integrity: 1.0,
    workers: nextInt(3, 5),
    inventory: {},
  };
  setHubInventory(granary, CommodityKind.Grain, 60.0);
  state.hubs.push(granary);

  const bakery = {
    hubId: 'hub-bakery',
    kind: HubKind.BakeryHearth,
    archRole: 'hearth_bakery',
    x: 55.0,
    z: 15.0,
    integrity: 1.0,
    workers: nextInt(3, 5),
    inventory: {},
  };
  setHubInventory(bakery, CommodityKind.Grain, 15.0);
  setHubInventory(bakery, CommodityKind.Rations, 15.0);
  state.hubs.push(bakery);

  const armory = {
    hubId: 'hub-armory',
    kind: HubKind.Armory,
    archRole: 'iron_armory',
    x: 70.0,
    z: 60.0,
    integrity: 1.0,
    workers: nextInt(3, 5),
    inventory: {},
  };
  setHubInventory(armory, CommodityKind.Iron, 10.0);
  setHubInventory(armory, CommodityKind.Timber, 10.0);
  setHubInventory(armory, CommodityKind.Ammo, 10.0);
  state.hubs.push(armory);

  // Create 3 convoys linking valid distinct hubs
  state.convoys.push({
    convoyId: 'convoy-01',
    originHubId: 'hub-granary',
    destHubId: 'hub-bakery',
    cargoKind: CommodityKind.Grain,
    cargoAmount: 15.0,
    lostCargo: 0.0,
    x: 50.0,
    z: 10.0,
    progress: 0.0,
    speedMps: 14.0,
    detoured: false,
    disrupted: false,
  });

  state.convoys.push({
    convoyId: 'convoy-02',
    originHubId: 'hub-sawmill',
    destHubId: 'hub-armory',
    cargoKind: CommodityKind.Timber,
    cargoAmount: 12.0,
    lostCargo: 0.0,
    x: 10.0,
    z: 20.0,
    progress: 0.0,
    speedMps: 14.0,
    detoured: false,
    disrupted: false,
  });

  state.convoys.push({
    convoyId: 'convoy-03',
    originHubId: 'hub-quarry',
    destHubId: 'hub-armory',
    cargoKind: CommodityKind.Iron,
    cargoAmount: 10.0,
    lostCargo: 0.0,
    x: 30.0,
    z: 40.0,
    progress: 0.0,
    speedMps: 14.0,
    detoured: false,
    disrupted: false,
  });

  // Initialize market prices and scarcity for all commodities
  for (let ki = 0; ki < ALL_COMMODITIES.length; ki++) {
    const k = ALL_COMMODITIES[ki];
    state.market.prices[k] = getBasePrice(k);
    state.market.scarcityIndex[k] = 0.25;
  }

  return state;
}

export function enqueueDisruption(state, disruption) {
  if (!state || !disruption) return;
  state.activeDisruptions.push({
    tick: disruption.tick ?? disruption.Tick ?? state.tick + 1,
    kind: disruption.kind ?? disruption.Kind ?? 'crater',
    x: disruption.x ?? disruption.X ?? 0.0,
    z: disruption.z ?? disruption.Z ?? 0.0,
    radiusM: disruption.radiusM ?? disruption.RadiusM ?? disruption.radius_m ?? 20.0,
    severity: disruption.severity ?? disruption.Severity ?? 0.75,
  });
}

export function stepRegion(state, signal = DEFAULT_SIGNAL) {
  state.tick += 1;

  const clean = sanitizeSignal(signal);
  const dt = Number.isFinite(state.dtSeconds) && state.dtSeconds > 0.0
    ? state.dtSeconds
    : EcoConstants.DtSeconds;

  // Collect due events for this tick
  const dueEvents = [];
  for (let i = 0; i < state.activeDisruptions.length; i++) {
    const ev = state.activeDisruptions[i];
    if (ev && ev.tick === state.tick) {
      dueEvents.push(ev);
    }
  }

  const cascade = applyDisruptions(dueEvents, state.plots, state.hubs, state.convoys);

  // Collect active route disruptions (ev.tick <= state.tick <= ev.tick + 90)
  const activeDisruptions = [];
  for (let i = 0; i < state.activeDisruptions.length; i++) {
    const ev = state.activeDisruptions[i];
    if (ev && ev.tick <= state.tick && state.tick <= ev.tick + 90) {
      activeDisruptions.push(ev);
    }
  }

  // Step crops
  const harvested = stepCrops(state.plots, clean, dt, state.tick);
  if (Number.isFinite(harvested) && harvested > 0.0) {
    state.totalHarvestedGrain += harvested;
    let targetGranary = null;
    let bestIntegrity = -1.0;
    for (let i = 0; i < state.hubs.length; i++) {
      const hub = state.hubs[i];
      if (hub.kind === HubKind.Granary && hub.integrity > bestIntegrity) {
        bestIntegrity = hub.integrity;
        targetGranary = hub;
      }
    }
    if (targetGranary === null && state.hubs.length > 0) {
      targetGranary = state.hubs[0];
    }
    if (targetGranary !== null) {
      addHubInventory(targetGranary, CommodityKind.Grain, harvested);
    }
  }

  // Step production hubs
  const produced = stepHubs(state.hubs, clean, dt, state.tick);
  if (Number.isFinite(produced) && produced > 0.0) {
    state.totalProduced += produced;
  }

  // Step convoys
  const delivered = stepConvoys(state.convoys, state.hubs, activeDisruptions, dt, state.tick);
  if (Number.isFinite(delivered) && delivered > 0.0) {
    state.totalDeliveredVolume += delivered;
    state.market.totalTradeVolume += delivered;
  }

  // Update market
  const inflation = updateMarket(state.market, state.hubs, state.plots, clean, state.tick);
  state.inflationIndex = Number.isFinite(inflation)
    ? clamp(inflation, EcoConstants.MinPriceMultiplier, EcoConstants.MaxPriceMultiplier)
    : 1.0;

  // Update morale
  const baseMorale = Number.isFinite(state.morale) ? state.morale : 0.75;
  const shock = Number.isFinite(cascade.moraleShock) ? Math.max(0.0, cascade.moraleShock) : 0.0;
  state.morale = clamp(baseMorale + clean.moraleDelta * dt - shock, 0.0, 1.0);

  return {
    tick: state.tick,
    cascade,
    harvested,
    produced,
    delivered,
    inflationIndex: state.inflationIndex,
    morale: state.morale,
  };
}

// ---------------------------------------------------------------------------
// Pure-JS IEEE 802.3 CRC32 & FIPS 180-4 SHA-256 + Canonical ETW1 Digest
// ---------------------------------------------------------------------------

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
 * Computes canonical ETW1 little-endian binary state digest matching
 * EcoWorldOrchestrator.ComputeDigest bit-for-bit.
 */
export function computeStateDigest(state) {
  const sortedPlots = [...state.plots].sort((a, b) => compareOrdinal(a.plotId, b.plotId));
  const sortedHubs = [...state.hubs].sort((a, b) => compareOrdinal(a.hubId, b.hubId));
  const sortedConvoys = [...state.convoys].sort((a, b) => compareOrdinal(a.convoyId, b.convoyId));

  const size =
    16 +
    4 + sortedPlots.length * 16 +
    4 + sortedHubs.length * 36 +
    7 * 8 +
    4 + sortedConvoys.length * 16;

  const buffer = new ArrayBuffer(size);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let offset = 0;

  // 1. Magic header: 'E', 'T', 'W', '1'
  bytes[offset++] = 0x45;
  bytes[offset++] = 0x54;
  bytes[offset++] = 0x57;
  bytes[offset++] = 0x31;

  // 2. Tick (int32 LE)
  view.setInt32(offset, state.tick | 0, true);
  offset += 4;

  // 3. Seed (uint32 LE)
  view.setUint32(offset, state.seed >>> 0, true);
  offset += 4;

  // 4. Morale quantized (int32 LE)
  view.setInt32(offset, quantize1000(state.morale), true);
  offset += 4;

  // 5. Plots
  view.setInt32(offset, sortedPlots.length | 0, true);
  offset += 4;
  for (let i = 0; i < sortedPlots.length; i++) {
    const p = sortedPlots[i];
    view.setInt32(offset, p.stage | 0, true);
    offset += 4;
    view.setInt32(offset, quantize1000(p.growthProgress), true);
    offset += 4;
    view.setInt32(offset, quantize1000(p.moisture), true);
    offset += 4;
    view.setInt32(offset, quantize1000(p.yieldGrain), true);
    offset += 4;
  }

  // 6. Hubs
  view.setInt32(offset, sortedHubs.length | 0, true);
  offset += 4;
  for (let i = 0; i < sortedHubs.length; i++) {
    const h = sortedHubs[i];
    view.setInt32(offset, h.kind | 0, true);
    offset += 4;
    view.setInt32(offset, quantize1000(h.integrity), true);
    offset += 4;
    for (let ki = 0; ki < ALL_COMMODITIES.length; ki++) {
      view.setInt32(offset, quantize1000(getHubInventory(h, ALL_COMMODITIES[ki])), true);
      offset += 4;
    }
  }

  // 7. Market prices and scarcity
  for (let ki = 0; ki < ALL_COMMODITIES.length; ki++) {
    const k = ALL_COMMODITIES[ki];
    view.setInt32(offset, quantize1000(getMarketPrice(state.market, k)), true);
    offset += 4;
    view.setInt32(offset, quantize1000(getMarketScarcity(state.market, k)), true);
    offset += 4;
  }

  // 8. Convoys
  view.setInt32(offset, sortedConvoys.length | 0, true);
  offset += 4;
  for (let i = 0; i < sortedConvoys.length; i++) {
    const c = sortedConvoys[i];
    view.setInt32(offset, quantize1000(c.progress), true);
    offset += 4;
    view.setInt32(offset, quantize1000(c.cargoAmount), true);
    offset += 4;
    view.setInt32(offset, quantize1000(c.lostCargo), true);
    offset += 4;
    const flags = (c.detoured ? 1 : 0) | (c.disrupted ? 2 : 0);
    view.setInt32(offset, flags, true);
    offset += 4;
  }

  const crc32 = computeIeeeCrc32(bytes);
  const crc32Hex = crc32.toString(16).padStart(8, '0');
  const sha256Hex = computeSha256Hex(bytes);

  return { crc32, crc32Hex, sha256Hex };
}
