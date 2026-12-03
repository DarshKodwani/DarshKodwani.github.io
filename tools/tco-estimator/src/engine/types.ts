export type ModelTier = 'economy' | 'balanced' | 'flagship' | 'reasoning';

export type HostingOption =
  | 'API'
  | 'AWS Bedrock'
  | 'Azure OpenAI'
  | 'Google Vertex AI'
  | 'Self-hosted';

export interface PricingModel {
  id: string;
  name: string;
  provider: string;
  hosting: HostingOption[];
  tier: ModelTier;
  inputPer1M: number;
  outputPer1M: number;
  cachedInputPer1M: number | null;
  batchDiscountPct: number | null;
  contextWindow: number | null;
  notes?: string;
  sourceUrl?: string;
}

export interface FxSnapshot {
  base: 'USD';
  source: string;
  asOf: string;
  rates: Record<string, number>;
}

export interface PricingSource {
  title: string;
  url: string;
}

export interface PricingSnapshot {
  schemaVersion: 1;
  fetchedAt: string;
  fx: FxSnapshot;
  models: PricingModel[];
  sources: PricingSource[];
}

export type PricingApiStatus = 'cached' | 'empty' | 'refreshed' | 'stale' | 'error';

export interface PricingApiResponse {
  status: PricingApiStatus;
  refreshed?: boolean;
  cooldownSecondsRemaining?: number;
  nextRefreshAt?: string | null;
  warning?: string;
  error?: string;
  data?: PricingSnapshot | null;
}

export type LocationId =
  | 'uk'
  | 'de'
  | 'fr'
  | 'lu'
  | 'nl'
  | 'ch'
  | 'us'
  | 'sg'
  | 'in'
  | 'ae';

export type CloudProviderId = 'api' | 'az' | 'aws' | 'gcp';

export type DeploymentOptionId = 'cloud' | 'sovereign' | 'hybrid' | 'onprem';

export type CostLayerId = 'build' | 'net' | 'data' | 'comp' | 'gov' | 'q';

export type ComplexityPresetId = 'qa' | 'bal' | 'agent' | 'custom';

export type AdoptionMode = 'immediate' | 'ramp';

export type ModelQualityClass = 'frontier' | 'mid' | 'small' | 'open' | 'openSmall';

export interface RegionInfo {
  name: string;
  inCountry: boolean;
  defaultPremiumPct: number;
}

export interface SovereignInfo {
  name: string;
  inCountry: boolean;
  usesCommercialModels: boolean;
  description: string;
}

export interface RegimeConfig {
  id: string;
  haName: string;
  haDetail: string;
  aiLawName: string;
  aiLawDetail: string;
  aiComplianceUsd: number;
  exitPlanName: string;
}

export interface LocationConfig {
  id: LocationId;
  name: string;
  currency: string;
  symbol: string;
  defaultFxPerUsd: number;
  regimeId: string;
  supervisor: string;
  fteSalaryLocal: number;
  kwhLocal: number;
  coloLocal: number;
  circuitYrLocal: number;
  circuitSetupLocal: number;
  regions: Record<CloudProviderId, RegionInfo>;
  sovereign: SovereignInfo;
}

export interface ScenarioInputs {
  users: number;
  conversationsPerDay: number;
  preset: ComplexityPresetId;
  mix: [number, number, number, number];
  horizonMonths: 12 | 24 | 36 | 60;
  adoptionMode: AdoptionMode;
  annualGrowthPct: number;
  location: LocationId;
  currencyOverride: string; // '' means use location currency
  provider: CloudProviderId;
  modelId: string;
  routeSimpleTasks: boolean;
  tierModelOverrides: [string, string, string, string];
  highAvailability: boolean;
  existingCloudLine: boolean;
  countReworkCost: boolean;
  includeInitialBuild: boolean;
  includeOnPremLicense: boolean;
}

export interface ModelPriceOverride {
  inputPer1M: number;
  cachedInputPer1M: number;
  outputPer1M: number;
  batchDiscountPct: number;
}

export interface AdvancedAssumptions {
  callsPerTier: [number, number, number, number];
  tokensPerCall: [number, number, number, number];
  reworkCostLocal: [number, number, number, number];
  successRates: Record<ModelQualityClass, [number, number, number, number]>;
  redactionPenaltyPts: [number, number, number, number];
  inputSharePct: number;
  cachedInputSharePct: number;
  batchSharePct: number;
  enterpriseDiscountPct: number;
  regionalPremiumPct: number;
  sovereignPremiumPct: number;
  workingDaysPerYear: number;
  fxRateOverride: number | null; // units of display currency per 1 USD
  kwhLocal: number;
  coloLocal: number;
  nodePriceUsd: number;
  nodeThroughputTps: number;
  gpuUtilisationPct: number;
  hardwareLifeYears: number;
  nodePowerKw: number;
  powerLoadFactor: number;
  pue: number;
  hardwareMaintPct: number;
  onPremSoftwareUsdPerGpuYr: number;
  gpusPerNode: number;
  fteSalaryLocal: number;
  fteCloud: number;
  fteSovereign: number;
  fteHybrid: number;
  fteOnPrem: number;
  zeroTrustPerUserLocal: number;
  existingLineIncLocal: number;
  circuitYrLocal: number;
  circuitSetupLocal: number;
  sovLinkYrLocal: number;
  sovLinkSetupLocal: number;
  lanFirewallsLocal: number;
  secondSiteFibreLocal: number;
  oversightCloudLocal: number;
  evalsGuardrailsUsdYr: number;
  buildCostUsd: Record<DeploymentOptionId, number>;
  modelPriceOverrides: Record<string, ModelPriceOverride>;
}

export interface CostLineItem {
  layer: CostLayerId;
  key: string;
  name: string;
  oneOff: number;
  refreshCapex: number;
  annualSteady: number;
  total: number;
}

export interface VolumeBreakdown {
  steadyAnnualConversations: number;
  steadyAnnualTokens: number;
  totalHorizonConversations: number;
  totalHorizonTokens: number;
  tierAnnualConversations: [number, number, number, number];
  tierAnnualTokens: [number, number, number, number];
  tierHorizonConversations: [number, number, number, number];
  tierHorizonTokens: [number, number, number, number];
  conversationShares: [number, number, number, number];
  tokenShares: [number, number, number, number];
  effectiveYears: number;
}

export interface OptionResult {
  id: DeploymentOptionId;
  name: string;
  shortName: string;
  items: CostLineItem[];
  layerTotals: Record<CostLayerId, number>;
  total: number;
  dayOneUpfront: number;
  refreshCapex: number;
  totalRecurring: number;
  annualizedRunRate: number;
  gpuNodes: number;
  fte: number;
  costPerActiveUserPerMonth: number;
  costPer1kConversations: number;
  costPer1kFirstPassSuccesses: number;
  blendedUsdPer1MTokens: number;
  blendedLocalPer1MTokens: number;
  firstPassSuccessRate: number;
  tierSuccessRates: [number, number, number, number];
  monthlySpend: number[];
  cumulativeSpend: number[];
  volume: VolumeBreakdown;
}

export interface BreakEvenResult {
  sustainedMultiplier: number | null;
  firstCrossingMultiplier: number | null;
  withoutReworkMultiplier: number | null;
  onPremWinsToday: boolean;
}

export interface SensitivityItem {
  id: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  baseTotal: number;
  lowTotal: number;
  highTotal: number;
  lowDelta: number;
  highDelta: number;
  maxAbsDelta: number;
}

export interface ModelComparisonRow {
  model: PricingModel;
  cloudTotal: number;
  apiFeeTotal: number;
  reworkTotal: number;
  costPer1kConversations: number;
  blendedLocalPer1MTokens: number;
  isSelected: boolean;
}

export interface CurrencyContext {
  code: string;
  symbol: string;
  fxPerUsd: number;
  isOverridden: boolean;
}

export interface TcoEvaluation {
  currency: CurrencyContext;
  options: Record<DeploymentOptionId, OptionResult>;
  orderedOptionIds: DeploymentOptionId[];
  cheapestOptionId: DeploymentOptionId;
  volume: VolumeBreakdown;
  breakEven: BreakEvenResult;
  modelComparison: ModelComparisonRow[];
  sensitivity: SensitivityItem[];
  resolvedMainModel: PricingModel;
  resolvedSmallModel: PricingModel;
  resolvedSovModel: PricingModel;
  resolvedSovSmallModel: PricingModel;
}
