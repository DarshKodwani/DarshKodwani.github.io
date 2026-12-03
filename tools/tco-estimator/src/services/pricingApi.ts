import type {
  HostingOption,
  ModelTier,
  PricingApiResponse,
  PricingModel,
  PricingSnapshot,
} from '../engine/types';

export const DEFAULT_TCO_API_URL = 'https://darsh-ai-proxy.darshkodwani13.workers.dev';

const VALID_TIERS = new Set<ModelTier>(['economy', 'balanced', 'flagship', 'reasoning']);
const VALID_HOSTINGS = new Set<HostingOption>([
  'API',
  'AWS Bedrock',
  'Azure OpenAI',
  'Google Vertex AI',
  'Self-hosted',
]);

export function getPricingApiBase(): string {
  const fromEnv =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_TCO_API_URL === 'string'
      ? import.meta.env.VITE_TCO_API_URL.trim()
      : '';
  const base = fromEnv || DEFAULT_TCO_API_URL;
  return base.replace(/\/+$/, '');
}

function isValidModel(raw: unknown): raw is PricingModel {
  if (!raw || typeof raw !== 'object') return false;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || !m.id.trim()) return false;
  if (typeof m.name !== 'string' || !m.name.trim()) return false;
  if (typeof m.provider !== 'string' || !m.provider.trim()) return false;
  if (!VALID_TIERS.has(m.tier as ModelTier)) return false;
  if (!Array.isArray(m.hosting) || m.hosting.length === 0) return false;
  if (!m.hosting.every((h) => VALID_HOSTINGS.has(h as HostingOption))) return false;
  if (typeof m.inputPer1M !== 'number' || !Number.isFinite(m.inputPer1M)) return false;
  if (m.inputPer1M < 0.01 || m.inputPer1M > 150) return false;
  if (typeof m.outputPer1M !== 'number' || !Number.isFinite(m.outputPer1M)) return false;
  if (m.outputPer1M < 0.02 || m.outputPer1M > 300) return false;
  if (
    m.cachedInputPer1M !== null &&
    m.cachedInputPer1M !== undefined &&
    (typeof m.cachedInputPer1M !== 'number' ||
      !Number.isFinite(m.cachedInputPer1M) ||
      m.cachedInputPer1M < 0 ||
      m.cachedInputPer1M > m.inputPer1M)
  ) {
    return false;
  }
  if (
    m.batchDiscountPct !== null &&
    m.batchDiscountPct !== undefined &&
    (typeof m.batchDiscountPct !== 'number' ||
      !Number.isFinite(m.batchDiscountPct) ||
      m.batchDiscountPct < 0 ||
      m.batchDiscountPct > 90)
  ) {
    return false;
  }
  return true;
}

export function validatePricingSnapshot(raw: unknown): PricingSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) return null;
  if (typeof obj.fetchedAt !== 'string' || Number.isNaN(Date.parse(obj.fetchedAt))) return null;

  const fx = obj.fx as Record<string, unknown> | undefined;
  if (!fx || fx.base !== 'USD' || !fx.rates || typeof fx.rates !== 'object') return null;
  const rates = fx.rates as Record<string, unknown>;
  if (
    typeof rates.USD !== 'number' ||
    typeof rates.GBP !== 'number' ||
    typeof rates.EUR !== 'number'
  ) {
    return null;
  }
  if (rates.GBP < 0.5 || rates.GBP > 1.2 || rates.EUR < 0.6 || rates.EUR > 1.3) {
    return null;
  }

  if (!Array.isArray(obj.models)) return null;
  const validModels = obj.models.filter(isValidModel);
  if (validModels.length < 4) return null;

  const cleanRates: Record<string, number> = { USD: 1 };
  for (const [k, v] of Object.entries(rates)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      cleanRates[k.toUpperCase()] = v;
    }
  }

  const sources = Array.isArray(obj.sources)
    ? obj.sources
        .filter(
          (s): s is { title: string; url: string } =>
            Boolean(s) &&
            typeof (s as { title?: unknown }).title === 'string' &&
            typeof (s as { url?: unknown }).url === 'string',
        )
        .map((s) => ({ title: s.title, url: s.url }))
    : [];

  return {
    schemaVersion: 1,
    fetchedAt: obj.fetchedAt,
    fx: {
      base: 'USD',
      source: typeof fx.source === 'string' ? fx.source : 'ECB via Frankfurter',
      asOf: typeof fx.asOf === 'string' ? fx.asOf : obj.fetchedAt.slice(0, 10),
      rates: cleanRates,
    },
    models: validModels,
    sources,
  };
}

export async function fetchCachedPricing(
  fetchImpl: typeof fetch = fetch,
): Promise<PricingApiResponse> {
  const res = await fetchImpl(`${getPricingApiBase()}/tco-pricing`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const payload = (await res.json()) as PricingApiResponse;
  const validData = payload.data ? validatePricingSnapshot(payload.data) : null;
  return {
    ...payload,
    data: validData,
  };
}

export async function refreshLivePricing(
  fetchImpl: typeof fetch = fetch,
): Promise<PricingApiResponse> {
  const res = await fetchImpl(`${getPricingApiBase()}/tco-pricing/refresh`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
  });
  const payload = (await res.json().catch(() => ({}))) as PricingApiResponse;
  if (!res.ok) {
    const errMsg =
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Live refresh returned HTTP ${res.status}`;
    return {
      status: 'error',
      refreshed: false,
      error: errMsg,
      data: null,
    };
  }
  const validData = payload.data ? validatePricingSnapshot(payload.data) : null;
  return {
    ...payload,
    data: validData,
  };
}

export function formatSnapshotTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}

export function formatRelativeAge(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatCooldownRemaining(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs >= 1) return `${hrs}h ${mins}m`;
  if (mins >= 1) return `${mins}m`;
  return `${safe}s`;
}
