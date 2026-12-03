import { LOCATIONS } from '../data/locations';
import { DEFAULT_SCENARIO } from '../engine/defaults';
import type {
  AdoptionMode,
  AdvancedAssumptions,
  CloudProviderId,
  ComplexityPresetId,
  LocationId,
  ScenarioInputs,
} from '../engine/types';

const STORAGE_KEY = 'darsh.tco.v2';
const STORAGE_VERSION = 2;

interface PersistedState {
  version: number;
  scenario: Partial<ScenarioInputs>;
  assumptions?: Partial<AdvancedAssumptions>;
}

export function loadPersistedState(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || parsed.version !== STORAGE_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedState(
  scenario: ScenarioInputs,
  assumptions: AdvancedAssumptions,
): void {
  try {
    const payload: PersistedState = {
      version: STORAGE_VERSION,
      scenario,
      assumptions,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function clearPersistedState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function decodeScenarioFromUrl(search: string): Partial<ScenarioInputs> | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  if (!params.has('u') && !params.has('loc') && !params.has('prov')) return null;

  const patch: Partial<ScenarioInputs> = {};
  const users = Number(params.get('u'));
  if (Number.isFinite(users) && users >= 50 && users <= 25000) patch.users = Math.round(users);

  const cpd = Number(params.get('cpd'));
  if (Number.isFinite(cpd) && cpd >= 1 && cpd <= 50) patch.conversationsPerDay = Math.round(cpd);

  const loc = params.get('loc') as LocationId | null;
  if (loc && loc in LOCATIONS) patch.location = loc;

  const prov = params.get('prov') as CloudProviderId | null;
  if (prov && ['api', 'az', 'aws', 'gcp'].includes(prov)) patch.provider = prov;

  const cur = params.get('cur');
  if (cur !== null && /^[A-Z]{3}$/.test(cur)) patch.currencyOverride = cur;

  const model = params.get('m');
  if (model) patch.modelId = model;

  const months = Number(params.get('mo'));
  if (months === 12 || months === 24 || months === 36 || months === 60) {
    patch.horizonMonths = months;
  }

  const preset = params.get('p') as ComplexityPresetId | null;
  if (preset && ['qa', 'bal', 'agent', 'custom'].includes(preset)) patch.preset = preset;

  const mixRaw = params.get('mix');
  if (mixRaw) {
    const parts = mixRaw.split(',').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      patch.mix = parts as [number, number, number, number];
    }
  }

  const ramp = params.get('ramp') as AdoptionMode | null;
  if (ramp === 'immediate' || ramp === 'ramp') patch.adoptionMode = ramp;

  const growth = Number(params.get('g'));
  if (Number.isFinite(growth) && growth >= 0 && growth <= 100) patch.annualGrowthPct = growth;

  if (params.has('ha')) patch.highAvailability = params.get('ha') === '1';
  if (params.has('rt')) patch.routeSimpleTasks = params.get('rt') === '1';
  if (params.has('rw')) patch.countReworkCost = params.get('rw') === '1';
  if (params.has('bld')) patch.includeInitialBuild = params.get('bld') === '1';

  return Object.keys(patch).length > 0 ? patch : null;
}

export function buildShareableUrl(scenario: ScenarioInputs): string {
  const params = new URLSearchParams();
  params.set('u', String(scenario.users));
  params.set('cpd', String(scenario.conversationsPerDay));
  params.set('loc', scenario.location);
  params.set('prov', scenario.provider);
  if (scenario.currencyOverride) params.set('cur', scenario.currencyOverride);
  params.set('m', scenario.modelId);
  params.set('mo', String(scenario.horizonMonths));
  params.set('p', scenario.preset);
  params.set('mix', scenario.mix.join(','));
  params.set('ramp', scenario.adoptionMode);
  params.set('g', String(scenario.annualGrowthPct));
  params.set('ha', scenario.highAvailability ? '1' : '0');
  params.set('rt', scenario.routeSimpleTasks ? '1' : '0');
  params.set('rw', scenario.countReworkCost ? '1' : '0');
  params.set('bld', scenario.includeInitialBuild ? '1' : '0');

  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://www.darshkodwani.com/tco-estimator/';
  return `${base}?${params.toString()}`;
}

export function mergeInitialScenario(): ScenarioInputs {
  const fromUrl =
    typeof window !== 'undefined' ? decodeScenarioFromUrl(window.location.search) : null;
  if (fromUrl) {
    return { ...DEFAULT_SCENARIO, ...fromUrl };
  }
  const persisted = loadPersistedState();
  if (persisted?.scenario) {
    return { ...DEFAULT_SCENARIO, ...persisted.scenario };
  }
  return { ...DEFAULT_SCENARIO };
}
