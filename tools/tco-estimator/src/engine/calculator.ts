import { CLOUD_PROVIDERS, CURRENCY_SYMBOLS, LOCATIONS, REGIMES } from '../data/locations';
import { TIERS } from './defaults';
import type {
  AdvancedAssumptions,
  BreakEvenResult,
  CloudProviderId,
  CostLayerId,
  CostLineItem,
  CurrencyContext,
  DeploymentOptionId,
  ModelComparisonRow,
  ModelQualityClass,
  OptionResult,
  PricingModel,
  PricingSnapshot,
  ScenarioInputs,
  SensitivityItem,
  TcoEvaluation,
  VolumeBreakdown,
} from './types';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampPct(value: number, max = 100): number {
  return clamp(value, 0, max);
}

export function safePositive(value: number, fallback: number, min = 0.0001): number {
  if (!Number.isFinite(value) || value < min) return fallback;
  return value;
}

export function getCurrencyContext(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
): CurrencyContext {
  const loc = LOCATIONS[scenario.location];
  const code = scenario.currencyOverride || loc.currency;
  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `;
  const snapshotRate = snapshot.fx.rates[code] ?? loc.defaultFxPerUsd;
  const isOverridden = assumptions.fxRateOverride !== null && assumptions.fxRateOverride > 0;
  const fxPerUsd = safePositive(
    isOverridden ? (assumptions.fxRateOverride as number) : snapshotRate,
    loc.defaultFxPerUsd,
    0.0001,
  );
  return { code, symbol, fxPerUsd, isOverridden };
}

export function getCompatibleModels(
  models: PricingModel[],
  provider: CloudProviderId,
): PricingModel[] {
  const tag = CLOUD_PROVIDERS[provider].hostingTag;
  const matches = models.filter((m) => m.hosting.includes(tag));
  return matches.length > 0 ? matches : models;
}

export function resolveModelForProvider(
  models: PricingModel[],
  provider: CloudProviderId,
  preferredId: string,
): PricingModel {
  const compatible = getCompatibleModels(models, provider);
  const exact = compatible.find((m) => m.id === preferredId);
  if (exact) return exact;
  const balanced = compatible.find((m) => m.tier === 'balanced');
  if (balanced) return balanced;
  const flagship = compatible.find((m) => m.tier === 'flagship');
  if (flagship) return flagship;
  return compatible[0] ?? models[0];
}

export function resolveSmallModelForProvider(
  models: PricingModel[],
  provider: CloudProviderId,
  fallback: PricingModel,
): PricingModel {
  const compatible = getCompatibleModels(models, provider);
  const economy = compatible
    .filter((m) => m.tier === 'economy')
    .sort((a, b) => a.inputPer1M + a.outputPer1M - (b.inputPer1M + b.outputPer1M));
  if (economy.length > 0) return economy[0];
  const cheapest = [...compatible].sort(
    (a, b) => a.inputPer1M + a.outputPer1M - (b.inputPer1M + b.outputPer1M),
  );
  return cheapest[0] ?? fallback;
}

export function resolveSovereignModels(
  models: PricingModel[],
  usesCommercial: boolean,
  mainCloudModel: PricingModel,
  smallCloudModel: PricingModel,
): { main: PricingModel; small: PricingModel } {
  if (usesCommercial) {
    return { main: mainCloudModel, small: smallCloudModel };
  }
  const selfHosted = models.filter((m) => m.hosting.includes('Self-hosted'));
  const pool = selfHosted.length > 0 ? selfHosted : models;

  const mainCandidates = pool
    .filter((m) => m.tier === 'balanced' || m.tier === 'flagship')
    .sort((a, b) => b.inputPer1M + b.outputPer1M - (a.inputPer1M + a.outputPer1M));
  const main = mainCandidates[0] ?? pool[0];

  const smallCandidates = pool
    .filter((m) => m.tier === 'economy')
    .sort((a, b) => a.inputPer1M + a.outputPer1M - (b.inputPer1M + b.outputPer1M));
  const small = smallCandidates[0] ?? main;

  return { main, small };
}

export function getEffectiveModelPricing(
  model: PricingModel,
  assumptions: AdvancedAssumptions,
): {
  inputPer1M: number;
  cachedInputPer1M: number;
  outputPer1M: number;
  batchDiscountPct: number;
} {
  const override = assumptions.modelPriceOverrides[model.id];
  const inputPer1M = clamp(override ? override.inputPer1M : model.inputPer1M, 0, 1000);
  const rawCached = override
    ? override.cachedInputPer1M
    : model.cachedInputPer1M ?? inputPer1M;
  const cachedInputPer1M = clamp(rawCached, 0, inputPer1M);
  const outputPer1M = clamp(override ? override.outputPer1M : model.outputPer1M, 0, 2000);
  const batchDiscountPct = clamp(
    override ? override.batchDiscountPct : model.batchDiscountPct ?? 0,
    0,
    90,
  );
  return { inputPer1M, cachedInputPer1M, outputPer1M, batchDiscountPct };
}

export function effectiveUsdPer1MTokens(
  model: PricingModel,
  assumptions: AdvancedAssumptions,
): number {
  const p = getEffectiveModelPricing(model, assumptions);
  const inputShare = clampPct(assumptions.inputSharePct) / 100;
  const outputShare = 1 - inputShare;
  const cachedShare = clampPct(assumptions.cachedInputSharePct) / 100;
  const batchShare = clampPct(assumptions.batchSharePct) / 100;

  const effectiveInput =
    p.inputPer1M * (1 - cachedShare) + p.cachedInputPer1M * cachedShare;
  const rawBlended = inputShare * effectiveInput + outputShare * p.outputPer1M;
  const batchFactor = 1 - batchShare * (p.batchDiscountPct / 100);
  return Math.max(0, rawBlended * batchFactor);
}

export function modelToQualityClass(
  model: PricingModel,
  isOpenWeightContext: boolean,
): ModelQualityClass {
  if (isOpenWeightContext) {
    return model.tier === 'economy' ? 'openSmall' : 'open';
  }
  if (model.tier === 'flagship' || model.tier === 'reasoning') return 'frontier';
  if (model.tier === 'economy') return 'small';
  return 'mid';
}

export function normalizeMix(
  mix: [number, number, number, number],
): [number, number, number, number] {
  const clean = mix.map((m) => Math.max(0, Number.isFinite(m) ? m : 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (sum <= 0) return [0.65, 0.25, 0.08, 0.02];
  return clean.map((m) => m / sum) as [number, number, number, number];
}

export function buildMonthlyVolumeMultipliers(
  horizonMonths: number,
  adoptionMode: ScenarioInputs['adoptionMode'],
  annualGrowthPct: number,
): number[] {
  const months = Math.max(1, Math.round(horizonMonths));
  const growth = clamp(annualGrowthPct, -50, 200) / 100;
  const out: number[] = [];

  for (let m = 0; m < months; m++) {
    let ramp = 1;
    if (adoptionMode === 'ramp') {
      // Realistic enterprise rollout: 25% M1 -> 60% M4 -> 85% M7 -> 100% by M10
      const rampSteps = [0.25, 0.35, 0.48, 0.6, 0.7, 0.78, 0.85, 0.91, 0.96, 1];
      ramp = m < rampSteps.length ? rampSteps[m] : 1;
    }
    const yearFraction = m / 12;
    const growthFactor = Math.pow(1 + growth, yearFraction);
    out.push(ramp * growthFactor);
  }
  return out;
}

export function computeVolume(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  usageMultiplier = 1,
): VolumeBreakdown {
  const users = Math.max(1, Number.isFinite(scenario.users) ? scenario.users : 1);
  const cpd = Math.max(0.1, Number.isFinite(scenario.conversationsPerDay) ? scenario.conversationsPerDay : 1);
  const days = clamp(assumptions.workingDaysPerYear, 1, 366);
  const k = Math.max(0.01, usageMultiplier);

  const steadyAnnualConversations = users * cpd * days * k;
  const shares = normalizeMix(scenario.mix);

  const tierAnnualConversations = shares.map(
    (s) => steadyAnnualConversations * s,
  ) as [number, number, number, number];

  const tierAnnualTokens = tierAnnualConversations.map((n, i) => {
    const calls = Math.max(0, Number.isFinite(assumptions.callsPerTier[i]) ? assumptions.callsPerTier[i] : 0);
    const tpc = Math.max(0, Number.isFinite(assumptions.tokensPerCall[i]) ? assumptions.tokensPerCall[i] : 0);
    return n * calls * tpc;
  }) as [number, number, number, number];

  const steadyAnnualTokens = tierAnnualTokens.reduce((a, b) => a + b, 0);
  const tokenShares = tierAnnualTokens.map((t) =>
    steadyAnnualTokens > 0 ? t / steadyAnnualTokens : shares[0],
  ) as [number, number, number, number];

  const monthlyMultipliers = buildMonthlyVolumeMultipliers(
    scenario.horizonMonths,
    scenario.adoptionMode,
    scenario.annualGrowthPct,
  );
  // Each month represents 1/12th of an annual steady-state volume scaled by its multiplier
  const effectiveYears = monthlyMultipliers.reduce((acc, m) => acc + m / 12, 0);

  const totalHorizonConversations = steadyAnnualConversations * effectiveYears;
  const totalHorizonTokens = steadyAnnualTokens * effectiveYears;
  const tierHorizonConversations = tierAnnualConversations.map(
    (n) => n * effectiveYears,
  ) as [number, number, number, number];
  const tierHorizonTokens = tierAnnualTokens.map(
    (t) => t * effectiveYears,
  ) as [number, number, number, number];

  return {
    steadyAnnualConversations,
    steadyAnnualTokens,
    totalHorizonConversations,
    totalHorizonTokens,
    tierAnnualConversations,
    tierAnnualTokens,
    tierHorizonConversations,
    tierHorizonTokens,
    conversationShares: shares,
    tokenShares,
    effectiveYears,
  };
}

function getOptionMeta(
  optionId: DeploymentOptionId,
  provider: CloudProviderId,
): { name: string; shortName: string } {
  const prov = CLOUD_PROVIDERS[provider];
  switch (optionId) {
    case 'cloud':
      return { name: `Public cloud (${prov.short})`, shortName: prov.short };
    case 'sovereign':
      return { name: 'Sovereign cloud', shortName: 'Sovereign' };
    case 'hybrid':
      return { name: 'Hybrid', shortName: 'Hybrid' };
    case 'onprem':
      return { name: 'On-premise', shortName: 'On-prem' };
  }
}

export function calculateOption(
  optionId: DeploymentOptionId,
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
  usageMultiplier = 1,
): OptionResult {
  const loc = LOCATIONS[scenario.location];
  const regime = REGIMES[loc.regimeId];
  const currency = getCurrencyContext(scenario, assumptions, snapshot);
  const usdToLocal = (usd: number) => usd * currency.fxPerUsd;

  const years = scenario.horizonMonths / 12;
  const months = scenario.horizonMonths;
  const ha = scenario.highAvailability;
  const vol = computeVolume(scenario, assumptions, usageMultiplier);
  const monthlyMultipliers = buildMonthlyVolumeMultipliers(
    months,
    scenario.adoptionMode,
    scenario.annualGrowthPct,
  );
  // Peak monthly annualised token volume drives GPU capacity sizing
  const peakMultiplier = Math.max(1, ...monthlyMultipliers);
  const peakAnnualTokens = vol.steadyAnnualTokens * peakMultiplier;

  const mainCloudModel = resolveModelForProvider(
    snapshot.models,
    scenario.provider,
    scenario.modelId,
  );
  const smallCloudModel = resolveSmallModelForProvider(
    snapshot.models,
    scenario.provider,
    mainCloudModel,
  );
  const sovModels = resolveSovereignModels(
    snapshot.models,
    loc.sovereign.usesCommercialModels,
    mainCloudModel,
    smallCloudModel,
  );
  const onPremModels = resolveSovereignModels(
    snapshot.models,
    false,
    mainCloudModel,
    smallCloudModel,
  );

  const compatibleCloudModels = getCompatibleModels(snapshot.models, scenario.provider);

  const resolveTierModel = (tierIdx: number, opt: DeploymentOptionId): PricingModel => {
    if (opt === 'cloud' || opt === 'hybrid') {
      const overrideId = scenario.tierModelOverrides[tierIdx];
      if (overrideId) {
        const found = compatibleCloudModels.find((m) => m.id === overrideId);
        if (found) return found;
      }
      if (scenario.routeSimpleTasks && tierIdx < 2) return smallCloudModel;
      return mainCloudModel;
    }
    if (opt === 'sovereign') {
      if (scenario.routeSimpleTasks && tierIdx < 2) return sovModels.small;
      return sovModels.main;
    }
    // onprem
    if (scenario.routeSimpleTasks && tierIdx < 2) return onPremModels.small;
    return onPremModels.main;
  };

  const items: CostLineItem[] = [];
  const addFixed = (
    layer: CostLayerId,
    key: string,
    name: string,
    oneOff: number,
    annual: number,
    refreshCapex = 0,
  ) => {
    items.push({
      layer,
      key,
      name,
      oneOff,
      refreshCapex,
      annualSteady: annual,
      total: oneOff + refreshCapex + annual * years,
    });
  };
  const addVariable = (
    layer: CostLayerId,
    key: string,
    name: string,
    steadyAnnual: number,
  ) => {
    items.push({
      layer,
      key,
      name,
      oneOff: 0,
      refreshCapex: 0,
      annualSteady: steadyAnnual,
      total: steadyAnnual * vol.effectiveYears,
    });
  };

  // 1. Build & integration (one-off)
  if (scenario.includeInitialBuild) {
    const buildUsd = Math.max(0, assumptions.buildCostUsd[optionId]);
    addFixed('build', 'build', 'Initial app build, connectors & evals', usdToLocal(buildUsd), 0);
  }

  // 2. Network & perimeter
  const region = loc.regions[scenario.provider];
  const crossBorderFactor = region.inCountry ? 1 : 1.5;
  addFixed('net', 'sse', 'Zero-trust access', 0, assumptions.zeroTrustPerUserLocal * scenario.users);

  if (optionId === 'cloud' || optionId === 'hybrid') {
    if (scenario.existingCloudLine || scenario.provider === 'api') {
      addFixed(
        'net',
        'netInc',
        scenario.provider === 'api' ? 'Private API gateway & egress controls' : 'Extra on existing cloud line',
        0,
        assumptions.existingLineIncLocal,
      );
    } else {
      addFixed(
        'net',
        'er',
        'Private circuit(s) to cloud region',
        assumptions.circuitSetupLocal * (ha ? 2 : 1) * crossBorderFactor,
        assumptions.circuitYrLocal * (ha ? 2 : 1) * crossBorderFactor,
      );
    }
  }
  if (optionId === 'sovereign') {
    const sovXb = loc.sovereign.inCountry ? 1 : 1.5;
    addFixed(
      'net',
      'lux',
      'Private link(s) to sovereign cloud',
      assumptions.sovLinkSetupLocal * (ha ? 2 : 1) * sovXb,
      assumptions.sovLinkYrLocal * (ha ? 2 : 1) * sovXb,
    );
  }
  if (optionId === 'hybrid' || optionId === 'onprem') {
    addFixed('net', 'lan', 'Local network & firewalls', 0, assumptions.lanFirewallsLocal);
    // Fixed prototype bug: Hybrid also requires second-site fibre when HA is enabled so its on-prem half has no SPOF
    if (ha) {
      addFixed('net', 'site2', 'Second-site fibre (HA)', 0, assumptions.secondSiteFibreLocal);
    }
  }

  // 3. Data, security & evals/observability
  if (optionId === 'cloud') {
    addFixed('data', 'vec', 'Document index (managed RAG)', 0, usdToLocal(44000));
  } else if (optionId === 'sovereign') {
    addFixed('data', 'vec', 'Document index (sovereign RAG)', 0, usdToLocal(55000));
  } else {
    // Both Hybrid and On-prem run local RAG; HA doubles local cluster capex
    addFixed(
      'data',
      'vec',
      'Document index (on-prem RAG)',
      usdToLocal(88000) * (ha ? 2 : 1),
      usdToLocal(22000) * (ha ? 1.5 : 1),
    );
  }

  if (optionId !== 'onprem') {
    addFixed('data', 'keys', 'Cloud encryption keys (CMK / KMS)', 0, usdToLocal(27500));
  }
  if (optionId === 'hybrid') {
    // Fixed prototype bug: Hybrid HSMs scale for HA redundancy
    addFixed(
      'data',
      'hsm',
      'On-prem key safes (HSM)',
      usdToLocal(49500) * (ha ? 2 : 1),
      usdToLocal(8800) * (ha ? 2 : 1),
    );
    addFixed('data', 'red', 'Redaction gateway licence', 0, usdToLocal(88000));
  }
  if (optionId === 'onprem') {
    addFixed(
      'data',
      'hsm',
      'On-prem key safes (HSM)',
      usdToLocal(99000) * (ha ? 2 : 1),
      usdToLocal(16500) * (ha ? 2 : 1),
    );
  }

  addFixed(
    'data',
    'log',
    'Logging, SIEM & audit trail',
    0,
    usdToLocal(33000 + (ha ? 16500 : 0)),
  );
  addFixed(
    'data',
    'evals',
    'Evals, observability & guardrails',
    0,
    usdToLocal(Math.max(0, assumptions.evalsGuardrailsUsdYr)),
  );

  // 4. Compute & model fees
  let gpuNodes = 0;
  const regionalMultiplier = 1 + clampPct(assumptions.regionalPremiumPct) / 100;
  const enterpriseDiscountFactor = 1 - clampPct(assumptions.enterpriseDiscountPct, 90) / 100;
  const sovereignMultiplier = 1 + clampPct(assumptions.sovereignPremiumPct) / 100;

  let blendedUsdPer1MTokens = 0;

  if (optionId === 'cloud' || optionId === 'hybrid') {
    const tierSteadyUsd = vol.tierAnnualTokens.map((tokens, i) => {
      const m = resolveTierModel(i, optionId);
      const price = effectiveUsdPer1MTokens(m, assumptions) * regionalMultiplier * enterpriseDiscountFactor;
      return (tokens / 1e6) * price;
    });
    const steadyAnnualUsd = tierSteadyUsd.reduce((a, b) => a + b, 0);
    blendedUsdPer1MTokens =
      vol.steadyAnnualTokens > 0 ? (steadyAnnualUsd / vol.steadyAnnualTokens) * 1e6 : 0;

    addVariable('comp', 'api', 'Model token fees (pay per use)', usdToLocal(steadyAnnualUsd));

    if (optionId === 'hybrid') {
      // Fixed prototype bug: HA doubles on-prem redaction server nodes
      addFixed(
        'comp',
        'redsrv',
        'Redaction gateway servers',
        usdToLocal(66000) * (ha ? 2 : 1),
        usdToLocal(11000) * (ha ? 2 : 1),
      );
    }
  } else if (optionId === 'sovereign') {
    const tierSteadyUsd = vol.tierAnnualTokens.map((tokens, i) => {
      const m = resolveTierModel(i, 'sovereign');
      const price = effectiveUsdPer1MTokens(m, assumptions) * sovereignMultiplier * enterpriseDiscountFactor;
      return (tokens / 1e6) * price;
    });
    const steadyAnnualUsd = tierSteadyUsd.reduce((a, b) => a + b, 0);
    blendedUsdPer1MTokens =
      vol.steadyAnnualTokens > 0 ? (steadyAnnualUsd / vol.steadyAnnualTokens) * 1e6 : 0;

    addVariable('comp', 'sov', 'Sovereign model token fees', usdToLocal(steadyAnnualUsd));
  } else {
    // On-premise GPU sizing with safe clamping (fixes divide-by-zero crash!)
    const safeTput = safePositive(assumptions.nodeThroughputTps, 30000, 100);
    const safeUtil = clamp(assumptions.gpuUtilisationPct, 1, 100) / 100;
    const annualNodeTokenCapacity = safeTput * 31_536_000 * safeUtil;
    const activeNodes = Math.max(Math.ceil(peakAnnualTokens / annualNodeTokenCapacity), ha ? 4 : 2);
    gpuNodes = activeNodes + 1; // +1 test / staging node

    const nodeLocal = usdToLocal(Math.max(1000, assumptions.nodePriceUsd));
    const life = clamp(assumptions.hardwareLifeYears, 1, 15);
    const dayOneHardware = gpuNodes * nodeLocal;
    // Fixed prototype bug: pro-rate mid-horizon hardware refresh net of residual value instead of a 200% cliff
    const refreshNetLocal = years > life ? dayOneHardware * ((years - life) / life) : 0;

    addFixed('comp', 'gpu', `GPU servers (${gpuNodes} nodes)`, dayOneHardware, 0, refreshNetLocal);

    const loadFactor = clamp(assumptions.powerLoadFactor, 0.25, 1);
    const pue = clamp(assumptions.pue, 1, 3);
    const annualPower =
      gpuNodes * Math.max(0, assumptions.nodePowerKw) * loadFactor * pue * 8760 * Math.max(0, assumptions.kwhLocal);
    addFixed('comp', 'power', 'Power & cooling', 0, annualPower);
    addFixed('comp', 'colo', 'Data-centre rack space', 0, gpuNodes * Math.max(0, assumptions.coloLocal));
    addFixed(
      'comp',
      'maint',
      'Hardware support & spares',
      0,
      dayOneHardware * (clampPct(assumptions.hardwareMaintPct) / 100),
    );
    if (scenario.includeOnPremLicense) {
      const gpus = Math.max(1, assumptions.gpusPerNode);
      const swAnnual = usdToLocal(gpuNodes * gpus * Math.max(0, assumptions.onPremSoftwareUsdPerGpuYr));
      addFixed('comp', 'gpusw', 'AI platform software licences', 0, swAnnual);
    }
  }

  // 5. People & governance
  const baseFteMap: Record<DeploymentOptionId, number> = {
    cloud: assumptions.fteCloud,
    sovereign: assumptions.fteSovereign,
    hybrid: assumptions.fteHybrid,
    onprem: assumptions.fteOnPrem,
  };
  const haFteAdd: Record<DeploymentOptionId, number> = {
    cloud: 0.5,
    sovereign: 0.5,
    hybrid: 1,
    onprem: 2,
  };
  // Realistic cluster ops FTE scaling when on-prem grows beyond 8 nodes
  const extraClusterFte = optionId === 'onprem' && gpuNodes > 8 ? Math.floor((gpuNodes - 8) / 8) : 0;
  const fte = Math.max(0, baseFteMap[optionId]) + (ha ? haFteAdd[optionId] : 0) + extraClusterFte;

  addFixed('gov', 'staff', 'Platform & MLOps team', 0, fte * Math.max(0, assumptions.fteSalaryLocal));

  const oversightWeights: Record<DeploymentOptionId, number> = {
    cloud: 1,
    sovereign: 0.65,
    hybrid: 0.9,
    onprem: 0.3,
  };
  addFixed(
    'gov',
    'reg',
    'Outsourcing oversight & audits',
    0,
    Math.max(0, assumptions.oversightCloudLocal) * oversightWeights[optionId] * (ha ? 1.5 : 1),
  );
  addFixed('gov', 'pen', 'Security testing & AI red-teaming', 0, usdToLocal(55000));
  addFixed(
    'gov',
    'churn',
    'Re-approving model upgrades',
    0,
    usdToLocal(optionId === 'onprem' ? 27500 : 66000),
  );
  if (optionId === 'onprem') {
    addFixed('gov', 'ft', 'Open-model tuning & evals', 0, usdToLocal(44000));
  } else {
    addFixed('gov', 'exit', regime.exitPlanName, usdToLocal(55000), 0);
  }
  addFixed('gov', 'aiact', regime.aiLawName, 0, usdToLocal(regime.aiComplianceUsd));

  // 6. Rework from failed tasks
  const isOpenContext =
    optionId === 'onprem' || (optionId === 'sovereign' && !loc.sovereign.usesCommercialModels);

  const tierSuccessRates = [0, 1, 2, 3].map((i) => {
    const model = resolveTierModel(i, optionId);
    const cls = modelToQualityClass(model, isOpenContext);
    const baseRate = clampPct(assumptions.successRates[cls][i]);
    const penalty = optionId === 'hybrid' ? clampPct(assumptions.redactionPenaltyPts[i]) : 0;
    return clamp(baseRate - penalty, 1, 100) / 100;
  }) as [number, number, number, number];

  if (scenario.countReworkCost) {
    const steadyAnnualRework = vol.tierAnnualConversations.reduce((acc, n, i) => {
      const rw = Math.max(0, Number.isFinite(assumptions.reworkCostLocal[i]) ? assumptions.reworkCostLocal[i] : 0);
      return acc + n * (1 - tierSuccessRates[i]) * rw;
    }, 0);
    addVariable('q', 'rework', 'Rework from failed tasks', steadyAnnualRework);
  }

  // Layer totals
  const layerTotals: Record<CostLayerId, number> = {
    build: 0,
    net: 0,
    data: 0,
    comp: 0,
    gov: 0,
    q: 0,
  };
  for (const item of items) {
    layerTotals[item.layer] += item.total;
  }

  const dayOneUpfront = items.reduce((s, i) => s + i.oneOff, 0);
  const refreshCapex = items.reduce((s, i) => s + i.refreshCapex, 0);
  const total = items.reduce((s, i) => s + i.total, 0);
  const totalRecurring = total - dayOneUpfront - refreshCapex;
  const annualizedRunRate = years > 0 ? totalRecurring / years : 0;

  // Compute on-prem effective blended $/1M tokens for reference
  if (optionId === 'onprem' && vol.totalHorizonTokens > 0) {
    const computeLocal = layerTotals.comp;
    blendedUsdPer1MTokens =
      (computeLocal / currency.fxPerUsd / vol.totalHorizonTokens) * 1e6;
  }

  // Build monthly cashflow series
  const fixedAnnualSum = items
    .filter((i) => i.key !== 'api' && i.key !== 'sov' && i.key !== 'rework')
    .reduce((s, i) => s + i.annualSteady, 0);
  const variableSteadyAnnualSum = items
    .filter((i) => i.key === 'api' || i.key === 'sov' || i.key === 'rework')
    .reduce((s, i) => s + i.annualSteady, 0);

  const refreshMonthIndex =
    refreshCapex > 0
      ? Math.min(months - 1, Math.floor(clamp(assumptions.hardwareLifeYears, 1, 15) * 12))
      : -1;

  const monthlySpend: number[] = [];
  const cumulativeSpend: number[] = [];
  let running = 0;

  for (let m = 0; m < months; m++) {
    let spend = fixedAnnualSum / 12 + (variableSteadyAnnualSum / 12) * monthlyMultipliers[m];
    if (m === 0) spend += dayOneUpfront;
    if (m === refreshMonthIndex) spend += refreshCapex;
    running += spend;
    monthlySpend.push(spend);
    cumulativeSpend.push(running);
  }

  // Unit economics
  const totalFirstPassSuccesses = vol.tierHorizonConversations.reduce(
    (sum, n, i) => sum + n * tierSuccessRates[i],
    0,
  );
  const firstPassSuccessRate =
    vol.totalHorizonConversations > 0
      ? totalFirstPassSuccesses / vol.totalHorizonConversations
      : 0;

  const costPerActiveUserPerMonth = total / Math.max(1, scenario.users) / Math.max(1, months);
  const costPer1kConversations =
    vol.totalHorizonConversations > 0 ? (total / vol.totalHorizonConversations) * 1000 : 0;
  const costPer1kFirstPassSuccesses =
    totalFirstPassSuccesses > 0 ? (total / totalFirstPassSuccesses) * 1000 : 0;

  const meta = getOptionMeta(optionId, scenario.provider);

  return {
    id: optionId,
    name: meta.name,
    shortName: meta.shortName,
    items,
    layerTotals,
    total,
    dayOneUpfront,
    refreshCapex,
    totalRecurring,
    annualizedRunRate,
    gpuNodes,
    fte,
    costPerActiveUserPerMonth,
    costPer1kConversations,
    costPer1kFirstPassSuccesses,
    blendedUsdPer1MTokens,
    blendedLocalPer1MTokens: blendedUsdPer1MTokens * currency.fxPerUsd,
    firstPassSuccessRate,
    tierSuccessRates,
    monthlySpend,
    cumulativeSpend,
    volume: vol,
  };
}

function findBreakEvenMultipliers(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
): { first: number | null; sustained: number | null } {
  const ks: number[] = [];
  for (let k = 0.05; k <= 300; k *= 1.04) {
    ks.push(k);
  }
  const wins: boolean[] = ks.map((k) => {
    const onprem = calculateOption('onprem', scenario, assumptions, snapshot, k).total;
    const bestOther = Math.min(
      calculateOption('cloud', scenario, assumptions, snapshot, k).total,
      calculateOption('sovereign', scenario, assumptions, snapshot, k).total,
      calculateOption('hybrid', scenario, assumptions, snapshot, k).total,
    );
    return onprem <= bestOther;
  });

  const firstIdx = wins.findIndex(Boolean);
  const first = firstIdx >= 0 ? ks[firstIdx] : null;

  // Sustained crossing: stays winning from idx onward (at least 5 consecutive points or to the end)
  let sustained: number | null = null;
  for (let i = 0; i < wins.length; i++) {
    if (!wins[i]) continue;
    const windowEnd = Math.min(wins.length, i + 6);
    const allWin = wins.slice(i, windowEnd).every(Boolean);
    if (allWin) {
      sustained = ks[i];
      break;
    }
  }
  return { first, sustained: sustained ?? first };
}

export function evaluateBreakEven(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
  todayOnPremWins: boolean,
): BreakEvenResult {
  const { first, sustained } = findBreakEvenMultipliers(scenario, assumptions, snapshot);
  let withoutReworkMultiplier: number | null = null;

  if (sustained === null && scenario.countReworkCost) {
    const noRework = findBreakEvenMultipliers(
      { ...scenario, countReworkCost: false },
      assumptions,
      snapshot,
    );
    withoutReworkMultiplier = noRework.sustained;
  }

  return {
    sustainedMultiplier: sustained,
    firstCrossingMultiplier: first,
    withoutReworkMultiplier,
    onPremWinsToday: todayOnPremWins,
  };
}

export function evaluateModelComparison(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
): ModelComparisonRow[] {
  const compatible = getCompatibleModels(snapshot.models, scenario.provider);
  const rows: ModelComparisonRow[] = compatible.map((model) => {
    const testScenario: ScenarioInputs = {
      ...scenario,
      modelId: model.id,
      tierModelOverrides: ['', '', '', ''],
    };
    const res = calculateOption('cloud', testScenario, assumptions, snapshot, 1);
    const apiItem = res.items.find((i) => i.key === 'api');
    const reworkItem = res.items.find((i) => i.key === 'rework');
    return {
      model,
      cloudTotal: res.total,
      apiFeeTotal: apiItem ? apiItem.total : 0,
      reworkTotal: reworkItem ? reworkItem.total : 0,
      costPer1kConversations: res.costPer1kConversations,
      blendedLocalPer1MTokens: res.blendedLocalPer1MTokens,
      isSelected: model.id === scenario.modelId,
    };
  });

  return rows.sort((a, b) => a.cloudTotal - b.cloudTotal);
}

export function evaluateSensitivity(
  targetOption: DeploymentOptionId,
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
  baseTotal: number,
): SensitivityItem[] {
  const run = (s: ScenarioInputs, a: AdvancedAssumptions) =>
    calculateOption(targetOption, s, a, snapshot, 1).total;

  const drivers: Array<{
    id: string;
    label: string;
    lowLabel: string;
    highLabel: string;
    low: () => number;
    high: () => number;
  }> = [
    {
      id: 'users',
      label: 'Active users',
      lowLabel: '-30% users',
      highLabel: '+30% users',
      low: () => run({ ...scenario, users: Math.max(50, Math.round(scenario.users * 0.7)) }, assumptions),
      high: () => run({ ...scenario, users: Math.round(scenario.users * 1.3) }, assumptions),
    },
    {
      id: 'cpd',
      label: 'Conversations per day',
      lowLabel: '-30% daily volume',
      highLabel: '+30% daily volume',
      low: () =>
        run({ ...scenario, conversationsPerDay: Math.max(1, scenario.conversationsPerDay * 0.7) }, assumptions),
      high: () => run({ ...scenario, conversationsPerDay: scenario.conversationsPerDay * 1.3 }, assumptions),
    },
    {
      id: 'agentShare',
      label: 'Hard & agentic share',
      lowLabel: 'Mostly Q&A mix',
      highLabel: 'Agent-heavy mix',
      low: () => run({ ...scenario, mix: [80, 15, 4, 1], preset: 'qa' }, assumptions),
      high: () => run({ ...scenario, mix: [35, 30, 25, 10], preset: 'agent' }, assumptions),
    },
    {
      id: 'cache',
      label: 'Prompt cache hit rate',
      lowLabel: '15% cached',
      highLabel: '80% cached',
      low: () => run(scenario, { ...assumptions, cachedInputSharePct: 15 }),
      high: () => run(scenario, { ...assumptions, cachedInputSharePct: 80 }),
    },
    {
      id: 'salary',
      label: 'Specialist FTE cost',
      lowLabel: '-25% salary',
      highLabel: '+25% salary',
      low: () => run(scenario, { ...assumptions, fteSalaryLocal: assumptions.fteSalaryLocal * 0.75 }),
      high: () => run(scenario, { ...assumptions, fteSalaryLocal: assumptions.fteSalaryLocal * 1.25 }),
    },
    {
      id: 'rework',
      label: 'Rework cost per failure',
      lowLabel: '-30% rework',
      highLabel: '+30% rework',
      low: () =>
        run(scenario, {
          ...assumptions,
          reworkCostLocal: assumptions.reworkCostLocal.map((r) => r * 0.7) as [number, number, number, number],
        }),
      high: () =>
        run(scenario, {
          ...assumptions,
          reworkCostLocal: assumptions.reworkCostLocal.map((r) => r * 1.3) as [number, number, number, number],
        }),
    },
    {
      id: 'gpuUtil',
      label: 'GPU utilisation (on-prem)',
      lowLabel: '10% utilisation',
      highLabel: '35% utilisation',
      low: () => run(scenario, { ...assumptions, gpuUtilisationPct: 10 }),
      high: () => run(scenario, { ...assumptions, gpuUtilisationPct: 35 }),
    },
  ];

  return drivers
    .map((d) => {
      const lowTotal = d.low();
      const highTotal = d.high();
      const lowDelta = lowTotal - baseTotal;
      const highDelta = highTotal - baseTotal;
      return {
        id: d.id,
        label: d.label,
        lowLabel: d.lowLabel,
        highLabel: d.highLabel,
        baseTotal,
        lowTotal,
        highTotal,
        lowDelta,
        highDelta,
        maxAbsDelta: Math.max(Math.abs(lowDelta), Math.abs(highDelta)),
      };
    })
    .filter((item) => item.maxAbsDelta > 1)
    .sort((a, b) => b.maxAbsDelta - a.maxAbsDelta);
}

export function evaluateTco(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
  snapshot: PricingSnapshot,
): TcoEvaluation {
  const orderedOptionIds: DeploymentOptionId[] = ['cloud', 'sovereign', 'hybrid', 'onprem'];
  const currency = getCurrencyContext(scenario, assumptions, snapshot);
  const loc = LOCATIONS[scenario.location];

  const options = {
    cloud: calculateOption('cloud', scenario, assumptions, snapshot, 1),
    sovereign: calculateOption('sovereign', scenario, assumptions, snapshot, 1),
    hybrid: calculateOption('hybrid', scenario, assumptions, snapshot, 1),
    onprem: calculateOption('onprem', scenario, assumptions, snapshot, 1),
  };

  const cheapestOptionId = orderedOptionIds.reduce((best, id) =>
    options[id].total < options[best].total ? id : best,
  );

  const breakEven = evaluateBreakEven(
    scenario,
    assumptions,
    snapshot,
    cheapestOptionId === 'onprem',
  );

  const modelComparison = evaluateModelComparison(scenario, assumptions, snapshot);
  const sensitivity = evaluateSensitivity(
    cheapestOptionId,
    scenario,
    assumptions,
    snapshot,
    options[cheapestOptionId].total,
  );

  const resolvedMainModel = resolveModelForProvider(
    snapshot.models,
    scenario.provider,
    scenario.modelId,
  );
  const resolvedSmallModel = resolveSmallModelForProvider(
    snapshot.models,
    scenario.provider,
    resolvedMainModel,
  );
  const sovModels = resolveSovereignModels(
    snapshot.models,
    loc.sovereign.usesCommercialModels,
    resolvedMainModel,
    resolvedSmallModel,
  );

  return {
    currency,
    options,
    orderedOptionIds,
    cheapestOptionId,
    volume: options.cloud.volume,
    breakEven,
    modelComparison,
    sensitivity,
    resolvedMainModel,
    resolvedSmallModel,
    resolvedSovModel: sovModels.main,
    resolvedSovSmallModel: sovModels.small,
  };
}

export function formatMoney(value: number, symbol: string): string {
  if (!Number.isFinite(value)) return `${symbol}0`;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${sign}${symbol}${(abs / 1e9).toFixed(2)}bn`;
  if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
  if (abs >= 1e3) return `${sign}${symbol}${Math.round(abs / 1e3)}k`;
  return `${sign}${symbol}${abs < 10 ? abs.toFixed(2) : Math.round(abs)}`;
}

export function formatMoneyExact(value: number, symbol: string): string {
  if (!Number.isFinite(value)) return `${symbol}0`;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs < 100) return `${sign}${symbol}${abs.toFixed(2)}`;
  return `${sign}${symbol}${Math.round(abs).toLocaleString('en-GB')}`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(1)} tn`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(abs >= 1e10 ? 0 : 1)} bn`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)} M`;
  return Math.round(value).toLocaleString('en-GB');
}

export function formatPercent(fraction: number): string {
  const val = fraction * 100;
  return `${val < 10 && val > 0 ? val.toFixed(1) : Math.round(val)}%`;
}

export function buildVerdictText(
  evaluation: TcoEvaluation,
  scenario: ScenarioInputs,
): { headline: string; detail: string } {
  const best = evaluation.options[evaluation.cheapestOptionId];
  const yearsLabel =
    scenario.horizonMonths === 12
      ? '1 year'
      : `${scenario.horizonMonths / 12} years`;
  const sym = evaluation.currency.symbol;
  const be = evaluation.breakEven;

  let onPremNote = 'On-prem does not pay off at realistic usage multiples.';
  if (best.id === 'onprem') {
    onPremNote = 'Owning your own GPUs already beats renting at this scale.';
  } else if (be.sustainedMultiplier !== null && be.sustainedMultiplier > 1) {
    onPremNote = `On-prem pays off at around ${be.sustainedMultiplier.toFixed(1)}x this usage.`;
  } else if (be.sustainedMultiplier !== null && be.sustainedMultiplier <= 1) {
    onPremNote = 'On-prem sits close to break-even around this volume.';
  }

  const headline = `${best.name} comes out cheapest at ${formatMoney(best.total, sym)} over ${yearsLabel}. ${onPremNote}`;

  const hardShareConv =
    evaluation.volume.conversationShares[2] + evaluation.volume.conversationShares[3];
  const hardShareTok =
    evaluation.volume.tokenShares[2] + evaluation.volume.tokenShares[3];

  let detail = `With ${scenario.users.toLocaleString('en-GB')} active users, this workload generates about ${formatCompactNumber(
    evaluation.volume.steadyAnnualConversations,
  )} conversations and ${formatCompactNumber(
    evaluation.volume.steadyAnnualTokens,
  )} tokens per year at steady state. ${best.name} is lowest at ${formatMoney(
    best.total,
    sym,
  )} over ${yearsLabel} (${formatMoneyExact(
    best.costPerActiveUserPerMonth,
    sym,
  )} per user per month). `;

  if (best.id === 'onprem') {
    detail += 'At this volume, dedicated GPU servers amortise below cloud token fees. ';
  } else if (be.sustainedMultiplier !== null && be.sustainedMultiplier > 1) {
    detail += `On-premise only catches up sustainably at roughly ${be.sustainedMultiplier.toFixed(
      1,
    )}x current usage. `;
  } else if (be.withoutReworkMultiplier !== null) {
    detail += `On-premise never catches up once failed-task rework is included. Leaving rework out, hardware breaks even around ${be.withoutReworkMultiplier.toFixed(
      1,
    )}x usage. `;
  } else {
    detail += 'On-premise does not break even within 300x this usage. ';
  }

  detail += `Hard and very hard tasks make up ${formatPercent(
    hardShareConv,
  )} of conversations but ${formatPercent(hardShareTok)} of tokens.`;

  return { headline, detail };
}

export function buildTextSummary(
  evaluation: TcoEvaluation,
  scenario: ScenarioInputs,
  snapshot: PricingSnapshot,
): string {
  const loc = LOCATIONS[scenario.location];
  const prov = CLOUD_PROVIDERS[scenario.provider];
  const regime = REGIMES[loc.regimeId];
  const sym = evaluation.currency.symbol;
  const { headline } = buildVerdictText(evaluation, scenario);
  const shares = evaluation.volume.conversationShares;

  const lines = [
    `GenAI TCO Estimate (${scenario.horizonMonths / 12}-year horizon, ${loc.name}, ${evaluation.currency.code})`,
    headline,
    '',
    ...evaluation.orderedOptionIds.map((id) => {
      const o = evaluation.options[id];
      return `${o.name}: ${formatMoney(o.total, sym)} total | ${formatMoneyExact(
        o.costPerActiveUserPerMonth,
        sym,
      )}/user/mo | ${formatMoneyExact(o.costPer1kConversations, sym)} per 1k conversations`;
    }),
    '',
    `Inputs: ${loc.name}, ${prov.short}, ${evaluation.resolvedMainModel.name}; ${scenario.users.toLocaleString(
      'en-GB',
    )} users, ${scenario.conversationsPerDay} conversations/day, mix ${TIERS.map(
      (t, i) => `${t.name} ${formatPercent(shares[i])}`,
    ).join(', ')}.`,
    `Settings: ${regime.haName} ${scenario.highAvailability ? 'on' : 'off'}; small-model routing ${
      scenario.routeSimpleTasks ? 'on' : 'off'
    }; initial build ${scenario.includeInitialBuild ? 'included' : 'excluded'}; adoption ${
      scenario.adoptionMode
    } (+${scenario.annualGrowthPct}%/yr).`,
    `Pricing snapshot: ${snapshot.fetchedAt} (${snapshot.fx.source}).`,
  ];

  return lines.join('\n');
}

export function buildCsvExport(
  evaluation: TcoEvaluation,
  scenario: ScenarioInputs,
): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const headers = [
    'Layer',
    'Cost line',
    ...evaluation.orderedOptionIds.map((id) => `${evaluation.options[id].name} (${evaluation.currency.code})`),
  ];

  const rows: string[][] = [headers.map(esc)];
  const seenKeys: Array<{ layer: CostLayerId; key: string; name: string }> = [];

  for (const id of evaluation.orderedOptionIds) {
    for (const item of evaluation.options[id].items) {
      if (!seenKeys.some((s) => s.key === item.key)) {
        seenKeys.push({ layer: item.layer, key: item.key, name: item.name });
      }
    }
  }

  for (const entry of seenKeys) {
    rows.push([
      esc(entry.layer),
      esc(entry.name),
      ...evaluation.orderedOptionIds.map((id) => {
        const found = evaluation.options[id].items.find((i) => i.key === entry.key);
        return esc(found ? Math.round(found.total) : 0);
      }),
    ]);
  }

  rows.push([
    esc('summary'),
    esc(`Total ${scenario.horizonMonths / 12}-year TCO`),
    ...evaluation.orderedOptionIds.map((id) => esc(Math.round(evaluation.options[id].total))),
  ]);
  rows.push([
    esc('summary'),
    esc('Day-1 upfront (build & hardware)'),
    ...evaluation.orderedOptionIds.map((id) =>
      esc(Math.round(evaluation.options[id].dayOneUpfront)),
    ),
  ]);
  rows.push([
    esc('summary'),
    esc('Cost per active user per month'),
    ...evaluation.orderedOptionIds.map((id) =>
      esc(evaluation.options[id].costPerActiveUserPerMonth.toFixed(2)),
    ),
  ]);
  rows.push([
    esc('summary'),
    esc('Cost per 1,000 conversations'),
    ...evaluation.orderedOptionIds.map((id) =>
      esc(evaluation.options[id].costPer1kConversations.toFixed(2)),
    ),
  ]);
  rows.push([
    esc('summary'),
    esc('Cost per 1,000 first-pass AI successes'),
    ...evaluation.orderedOptionIds.map((id) =>
      esc(evaluation.options[id].costPer1kFirstPassSuccesses.toFixed(2)),
    ),
  ]);

  return rows.map((r) => r.join(',')).join('\n');
}
