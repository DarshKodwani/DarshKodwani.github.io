import { describe, expect, it, vi } from 'vitest';
import { BUNDLED_FALLBACK_SNAPSHOT } from '../data/fallbackSnapshot';
import { DEFAULT_SCENARIO } from '../engine/defaults';
import {
  fetchCachedPricing,
  formatCooldownRemaining,
  formatRelativeAge,
  refreshLivePricing,
} from './pricingApi';
import { buildShareableUrl, decodeScenarioFromUrl } from './urlState';

describe('Pricing API client (tco-pricing-contract)', () => {
  it('parses GET /tco-pricing cached snapshot', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'cached',
        refreshed: false,
        cooldownSecondsRemaining: 43200,
        nextRefreshAt: '2026-12-04T12:00:00.000Z',
        data: BUNDLED_FALLBACK_SNAPSHOT,
      }),
    });

    const res = await fetchCachedPricing(mockFetch as unknown as typeof fetch);
    expect(res.status).toBe('cached');
    expect(res.cooldownSecondsRemaining).toBe(43200);
    expect(res.data?.models.length).toBe(BUNDLED_FALLBACK_SNAPSHOT.models.length);
  });

  it('handles GET /tco-pricing empty response cleanly', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'empty',
        refreshed: false,
        cooldownSecondsRemaining: 0,
        nextRefreshAt: null,
        data: null,
      }),
    });

    const res = await fetchCachedPricing(mockFetch as unknown as typeof fetch);
    expect(res.status).toBe('empty');
    expect(res.data).toBeNull();
  });

  it('parses POST /tco-pricing/refresh refreshed and cooldown cached responses', async () => {
    const refreshedFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'refreshed',
        refreshed: true,
        cooldownSecondsRemaining: 86400,
        nextRefreshAt: '2026-12-04T23:00:00.000Z',
        data: BUNDLED_FALLBACK_SNAPSHOT,
      }),
    });

    const refreshed = await refreshLivePricing(refreshedFetch as unknown as typeof fetch);
    expect(refreshed.status).toBe('refreshed');
    expect(refreshed.refreshed).toBe(true);
    expect(refreshed.data).not.toBeNull();

    const errorFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({
        status: 'error',
        error: 'Upstream pricing search timed out',
      }),
    });
    const errRes = await refreshLivePricing(errorFetch as unknown as typeof fetch);
    expect(errRes.status).toBe('error');
    expect(errRes.error).toContain('timed out');
    expect(errRes.data).toBeNull();
  });

  it('formats relative ages and cooldown durations accurately', () => {
    const base = Date.parse('2026-12-03T12:00:00.000Z');
    expect(formatRelativeAge('2026-12-03T11:59:40.000Z', base)).toBe('just now');
    expect(formatRelativeAge('2026-12-03T11:30:00.000Z', base)).toBe('30m ago');
    expect(formatRelativeAge('2026-12-03T06:00:00.000Z', base)).toBe('6h ago');
    expect(formatRelativeAge('2026-11-30T12:00:00.000Z', base)).toBe('3d ago');

    expect(formatCooldownRemaining(3660)).toBe('1h 1m');
    expect(formatCooldownRemaining(900)).toBe('15m');
    expect(formatCooldownRemaining(45)).toBe('45s');
  });
});

describe('URL state serialization', () => {
  it('round-trips key scenario inputs through shareable query parameters', () => {
    const custom = {
      ...DEFAULT_SCENARIO,
      users: 4500,
      conversationsPerDay: 12,
      location: 'de' as const,
      provider: 'gcp' as const,
      currencyOverride: 'USD',
      horizonMonths: 60 as const,
      annualGrowthPct: 25,
      highAvailability: false,
    };

    const url = buildShareableUrl(custom);
    const search = url.slice(url.indexOf('?'));
    const decoded = decodeScenarioFromUrl(search);

    expect(decoded).not.toBeNull();
    expect(decoded?.users).toBe(4500);
    expect(decoded?.conversationsPerDay).toBe(12);
    expect(decoded?.location).toBe('de');
    expect(decoded?.provider).toBe('gcp');
    expect(decoded?.currencyOverride).toBe('USD');
    expect(decoded?.horizonMonths).toBe(60);
    expect(decoded?.annualGrowthPct).toBe(25);
    expect(decoded?.highAvailability).toBe(false);
  });
});
