import { LOCATIONS } from '../data/locations';
import type {
  AdvancedAssumptions,
  CloudProviderId,
  ComplexityPresetId,
  CostLayerId,
  LocationId,
  ModelQualityClass,
  ScenarioInputs,
} from './types';

export interface TierMeta {
  name: string;
  example: string;
  colorVar: string;
}

export const TIERS: [TierMeta, TierMeta, TierMeta, TierMeta] = [
  { name: 'Basic', example: 'Answer a policy question or summarise an email', colorVar: '--tier-1' },
  { name: 'Medium', example: 'Draft a memo from several internal documents', colorVar: '--tier-2' },
  { name: 'Hard', example: 'Check an invoice against contract and ledger', colorVar: '--tier-3' },
  { name: 'Very hard', example: 'Validate a regulatory report or deep research', colorVar: '--tier-4' },
];

export const COMPLEXITY_PRESETS: Array<{
  id: ComplexityPresetId;
  label: string;
  mix: [number, number, number, number] | null;
}> = [
  { id: 'qa', label: 'Mostly Q&A', mix: [80, 15, 4, 1] },
  { id: 'bal', label: 'Balanced', mix: [65, 25, 8, 2] },
  { id: 'agent', label: 'Agent-heavy', mix: [35, 30, 25, 10] },
  { id: 'custom', label: 'Custom', mix: null },
];

export const COST_LAYERS: Array<{ id: CostLayerId; label: string; colorVar: string }> = [
  { id: 'build', label: 'Initial build & integration', colorVar: '--layer-build' },
  { id: 'net', label: 'Network & perimeter', colorVar: '--layer-net' },
  { id: 'data', label: 'Data, security & evals', colorVar: '--layer-data' },
  { id: 'comp', label: 'Compute & model fees', colorVar: '--layer-comp' },
  { id: 'gov', label: 'People & governance', colorVar: '--layer-gov' },
  { id: 'q', label: 'Rework from failures', colorVar: '--layer-q' },
];

export const MODEL_QUALITY_CLASSES: Array<{ id: ModelQualityClass; label: string }> = [
  { id: 'frontier', label: 'Flagship / reasoning' },
  { id: 'mid', label: 'Balanced commercial' },
  { id: 'small', label: 'Economy commercial' },
  { id: 'open', label: 'Open-weight large (sovereign / on-prem)' },
  { id: 'openSmall', label: 'Open-weight small (routed)' },
];

export const DEFAULT_SUCCESS_RATES: Record<ModelQualityClass, [number, number, number, number]> = {
  frontier: [98, 97, 94, 90],
  mid: [98, 96, 91, 85],
  small: [97, 92, 82, 70],
  open: [97, 93, 84, 74],
  openSmall: [95, 88, 74, 58],
};

export const DEFAULT_SCENARIO: ScenarioInputs = {
  users: 2000,
  conversationsPerDay: 6,
  preset: 'bal',
  mix: [65, 25, 8, 2],
  horizonMonths: 36,
  adoptionMode: 'ramp',
  annualGrowthPct: 15,
  location: 'uk',
  currencyOverride: '',
  provider: 'aws',
  modelId: 'claude-sonnet-4-5',
  routeSimpleTasks: true,
  tierModelOverrides: ['', '', '', ''],
  highAvailability: true,
  existingCloudLine: true,
  countReworkCost: true,
  includeInitialBuild: true,
  includeOnPremLicense: true,
};

function roundNice(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(val)) - 1);
  return Math.round(val / magnitude) * magnitude;
}

export function buildLocationAssumptions(
  locationId: LocationId,
  provider: CloudProviderId,
  fxRates: Record<string, number>,
  currencyOverride = '',
): AdvancedAssumptions {
  const loc = LOCATIONS[locationId];
  const displayCurrency = currencyOverride || loc.currency;
  const locFxPerUsd = fxRates[loc.currency] ?? loc.defaultFxPerUsd;
  const displayFxPerUsd = fxRates[displayCurrency] ?? locFxPerUsd;

  // Ratio converts from location's native currency into display currency if overridden
  const localToDisplay = displayFxPerUsd / Math.max(0.0001, locFxPerUsd);

  const fromUsd = (usd: number) => roundNice(usd * displayFxPerUsd);
  const scaleLocal = (val: number) => roundNice(val * localToDisplay);

  const salaryDisplay = scaleLocal(loc.fteSalaryLocal);
  const salaryUsd = loc.fteSalaryLocal / Math.max(0.0001, locFxPerUsd);
  const reworkScale = salaryUsd / 150000;

  return {
    callsPerTier: [1, 4, 15, 40],
    tokensPerCall: [3000, 5000, 8000, 12000],
    reworkCostLocal: [0.6, 2.4, 7.2, 18].map(
      (usdBase) => Number((usdBase * reworkScale * displayFxPerUsd).toPrecision(2)),
    ) as [number, number, number, number],
    successRates: {
      frontier: [...DEFAULT_SUCCESS_RATES.frontier],
      mid: [...DEFAULT_SUCCESS_RATES.mid],
      small: [...DEFAULT_SUCCESS_RATES.small],
      open: [...DEFAULT_SUCCESS_RATES.open],
      openSmall: [...DEFAULT_SUCCESS_RATES.openSmall],
    },
    redactionPenaltyPts: [1, 2, 3, 4],
    inputSharePct: 85,
    cachedInputSharePct: 50,
    batchSharePct: 10,
    enterpriseDiscountPct: 0,
    regionalPremiumPct: loc.regions[provider].defaultPremiumPct,
    sovereignPremiumPct: 25,
    workingDaysPerYear: 250,
    fxRateOverride: null,
    kwhLocal: Number((loc.kwhLocal * localToDisplay).toPrecision(3)),
    coloLocal: scaleLocal(loc.coloLocal),
    nodePriceUsd: 425000,
    nodeThroughputTps: 30000,
    gpuUtilisationPct: 18,
    hardwareLifeYears: 4,
    nodePowerKw: 14,
    powerLoadFactor: 0.75,
    pue: 1.4,
    hardwareMaintPct: 10,
    onPremSoftwareUsdPerGpuYr: 4500,
    gpusPerNode: 8,
    fteSalaryLocal: salaryDisplay,
    fteCloud: 2,
    fteSovereign: 2.5,
    fteHybrid: 3.5,
    fteOnPrem: 6,
    zeroTrustPerUserLocal: fromUsd(55),
    existingLineIncLocal: fromUsd(22000),
    circuitYrLocal: scaleLocal(loc.circuitYrLocal),
    circuitSetupLocal: scaleLocal(loc.circuitSetupLocal),
    sovLinkYrLocal: Math.round(scaleLocal(loc.circuitYrLocal) * 0.6),
    sovLinkSetupLocal: scaleLocal(loc.circuitSetupLocal),
    lanFirewallsLocal: fromUsd(16500),
    secondSiteFibreLocal: fromUsd(66000),
    oversightCloudLocal: fromUsd(88000),
    evalsGuardrailsUsdYr: 48000,
    buildCostUsd: {
      cloud: 180000,
      sovereign: 240000,
      hybrid: 320000,
      onprem: 460000,
    },
    modelPriceOverrides: {},
  };
}
