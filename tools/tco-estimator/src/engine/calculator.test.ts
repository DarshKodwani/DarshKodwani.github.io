import { describe, expect, it } from 'vitest';
import { BUNDLED_FALLBACK_SNAPSHOT } from '../data/fallbackSnapshot';
import { LOCATIONS } from '../data/locations';
import {
  buildCsvExport,
  buildTextSummary,
  calculateOption,
  computeVolume,
  effectiveUsdPer1MTokens,
  evaluateTco,
} from './calculator';
import { buildLocationAssumptions, DEFAULT_SCENARIO } from './defaults';
import { validatePricingSnapshot } from '../services/pricingApi';
import type { AdvancedAssumptions, ScenarioInputs } from './types';

function makeFixture(
  scenarioOverrides: Partial<ScenarioInputs> = {},
  assumptionOverrides: Partial<AdvancedAssumptions> = {},
) {
  const scenario: ScenarioInputs = { ...DEFAULT_SCENARIO, ...scenarioOverrides };
  const baseAssumptions = buildLocationAssumptions(
    scenario.location,
    scenario.provider,
    BUNDLED_FALLBACK_SNAPSHOT.fx.rates,
    scenario.currencyOverride,
  );
  const assumptions: AdvancedAssumptions = { ...baseAssumptions, ...assumptionOverrides };
  return { scenario, assumptions, snapshot: BUNDLED_FALLBACK_SNAPSHOT };
}

describe('GenAI TCO financial engine', () => {
  it('computes finite, ordered totals across all four deployment options', () => {
    const { scenario, assumptions, snapshot } = makeFixture();
    const res = evaluateTco(scenario, assumptions, snapshot);

    expect(res.orderedOptionIds).toEqual(['cloud', 'sovereign', 'hybrid', 'onprem']);
    for (const id of res.orderedOptionIds) {
      const opt = res.options[id];
      expect(Number.isFinite(opt.total)).toBe(true);
      expect(opt.total).toBeGreaterThan(0);
      expect(opt.costPerActiveUserPerMonth).toBeGreaterThan(0);
      expect(opt.costPer1kConversations).toBeGreaterThan(0);
      expect(opt.costPer1kFirstPassSuccesses).toBeGreaterThanOrEqual(opt.costPer1kConversations);
      expect(opt.monthlySpend).toHaveLength(scenario.horizonMonths);
      expect(opt.cumulativeSpend).toHaveLength(scenario.horizonMonths);
      expect(opt.cumulativeSpend[opt.cumulativeSpend.length - 1]).toBeCloseTo(opt.total, 2);
    }
  });

  it('prevents divide-by-zero Infinity when GPU utilisation or throughput is 0', () => {
    const { scenario, assumptions, snapshot } = makeFixture(
      {},
      { gpuUtilisationPct: 0, nodeThroughputTps: 0 },
    );
    const onprem = calculateOption('onprem', scenario, assumptions, snapshot);
    expect(Number.isFinite(onprem.total)).toBe(true);
    expect(Number.isFinite(onprem.gpuNodes)).toBe(true);
    expect(onprem.gpuNodes).toBeGreaterThanOrEqual(3);
  });

  it('clamps percentage inputs above 100 so cloud API fees never go negative', () => {
    const { scenario, assumptions, snapshot } = makeFixture(
      {},
      {
        inputSharePct: 160,
        cachedInputSharePct: 140,
        batchSharePct: 130,
        enterpriseDiscountPct: 120,
      },
    );
    const cloud = calculateOption('cloud', scenario, assumptions, snapshot);
    const apiLine = cloud.items.find((i) => i.key === 'api');
    expect(apiLine).toBeDefined();
    expect(apiLine!.total).toBeGreaterThanOrEqual(0);
    expect(cloud.total).toBeGreaterThan(0);
  });

  it('applies prompt caching and batch discounts accurately to blended USD per 1M tokens', () => {
    const model = BUNDLED_FALLBACK_SNAPSHOT.models.find((m) => m.id === 'claude-sonnet-4-5')!;
    const { assumptions } = makeFixture(
      {},
      { inputSharePct: 80, cachedInputSharePct: 0, batchSharePct: 0 },
    );
    // 0.8 * 3 + 0.2 * 15 = 2.4 + 3.0 = 5.40
    expect(effectiveUsdPer1MTokens(model, assumptions)).toBeCloseTo(5.4, 4);

    // With 50% cached input (cached = 0.30): effective input = 0.5*3 + 0.5*0.3 = 1.65
    // 0.8 * 1.65 + 0.2 * 15 = 1.32 + 3.0 = 4.32
    const withCache = { ...assumptions, cachedInputSharePct: 50 };
    expect(effectiveUsdPer1MTokens(model, withCache)).toBeCloseTo(4.32, 4);

    // With 50% batch share and 50% batch discount -> 25% overall reduction: 4.32 * 0.75 = 3.24
    const withBatch = { ...withCache, batchSharePct: 50 };
    expect(effectiveUsdPer1MTokens(model, withBatch)).toBeCloseTo(3.24, 4);
  });

  it('propagates editable fxRateOverride to every USD-denominated cost line including RAG, HSM and compliance', () => {
    const base = makeFixture({ location: 'uk', currencyOverride: 'GBP' }, { fxRateOverride: 0.8 });
    const higherFx = makeFixture(
      { location: 'uk', currencyOverride: 'GBP' },
      { fxRateOverride: 1.6 },
    );

    const cloudA = calculateOption('cloud', base.scenario, base.assumptions, base.snapshot);
    const cloudB = calculateOption('cloud', higherFx.scenario, higherFx.assumptions, higherFx.snapshot);

    for (const key of ['api', 'vec', 'keys', 'log', 'evals', 'pen', 'churn', 'aiact', 'build']) {
      const a = cloudA.items.find((i) => i.key === key)!.total;
      const b = cloudB.items.find((i) => i.key === key)!.total;
      expect(b).toBeCloseTo(a * 2, 1);
    }
  });

  it('enforces High Availability redundancy on Hybrid on-prem components (RAG, HSM, redaction servers and second-site fibre)', () => {
    const noHa = makeFixture({ highAvailability: false });
    const withHa = makeFixture({ highAvailability: true });

    const hybridNoHa = calculateOption('hybrid', noHa.scenario, noHa.assumptions, noHa.snapshot);
    const hybridHa = calculateOption('hybrid', withHa.scenario, withHa.assumptions, withHa.snapshot);

    expect(hybridNoHa.items.find((i) => i.key === 'site2')).toBeUndefined();
    expect(hybridHa.items.find((i) => i.key === 'site2')!.total).toBeGreaterThan(0);

    const hsmNoHa = hybridNoHa.items.find((i) => i.key === 'hsm')!.total;
    const hsmHa = hybridHa.items.find((i) => i.key === 'hsm')!.total;
    expect(hsmHa).toBeCloseTo(hsmNoHa * 2, 1);

    const redNoHa = hybridNoHa.items.find((i) => i.key === 'redsrv')!.total;
    const redHa = hybridHa.items.find((i) => i.key === 'redsrv')!.total;
    expect(redHa).toBeCloseTo(redNoHa * 2, 1);

    const vecNoHa = hybridNoHa.items.find((i) => i.key === 'vec')!.oneOff;
    const vecHa = hybridHa.items.find((i) => i.key === 'vec')!.oneOff;
    expect(vecHa).toBeCloseTo(vecNoHa * 2, 1);
  });

  it('separates Day-1 GPU capex from pro-rated Year-5 hardware refresh without a 200% cliff', () => {
    const threeYr = makeFixture({ horizonMonths: 36 }, { hardwareLifeYears: 4 });
    const fiveYr = makeFixture({ horizonMonths: 60 }, { hardwareLifeYears: 4 });

    const onPrem3 = calculateOption('onprem', threeYr.scenario, threeYr.assumptions, threeYr.snapshot);
    const onPrem5 = calculateOption('onprem', fiveYr.scenario, fiveYr.assumptions, fiveYr.snapshot);

    const gpu3 = onPrem3.items.find((i) => i.key === 'gpu')!;
    const gpu5 = onPrem5.items.find((i) => i.key === 'gpu')!;

    expect(gpu3.refreshCapex).toBe(0);
    // 5-year horizon with 4-year hardware life -> 1/4 of replacement cost attributed to Year 5
    expect(gpu5.refreshCapex).toBeCloseTo(gpu5.oneOff * 0.25, 1);
    expect(onPrem5.dayOneUpfront).toBeGreaterThan(0);
    expect(onPrem5.refreshCapex).toBeCloseTo(gpu5.refreshCapex, 1);
  });

  it('updates totals live when model prices are edited via modelPriceOverrides', () => {
    const base = makeFixture({ routeSimpleTasks: false, modelId: 'claude-sonnet-4-5' });
    const edited = makeFixture(
      { routeSimpleTasks: false, modelId: 'claude-sonnet-4-5' },
      {
        modelPriceOverrides: {
          'claude-sonnet-4-5': {
            inputPer1M: 6.0,
            cachedInputPer1M: 0.6,
            outputPer1M: 30.0,
            batchDiscountPct: 50,
          },
        },
      },
    );

    const apiBase = calculateOption('cloud', base.scenario, base.assumptions, base.snapshot)
      .items.find((i) => i.key === 'api')!.total;
    const apiEdited = calculateOption('cloud', edited.scenario, edited.assumptions, edited.snapshot)
      .items.find((i) => i.key === 'api')!.total;

    expect(apiEdited).toBeCloseTo(apiBase * 2, 1);
  });

  it('applies small-model routing to Sovereign cloud as well as Public cloud', () => {
    const off = makeFixture({ location: 'de', routeSimpleTasks: false, countReworkCost: false });
    const on = makeFixture({ location: 'de', routeSimpleTasks: true, countReworkCost: false });

    const sovOff = calculateOption('sovereign', off.scenario, off.assumptions, off.snapshot)
      .items.find((i) => i.key === 'sov')!.total;
    const sovOn = calculateOption('sovereign', on.scenario, on.assumptions, on.snapshot)
      .items.find((i) => i.key === 'sov')!.total;

    expect(sovOn).toBeLessThan(sovOff);
  });

  it('sets 0% US regional premium and commercial model accuracy for US GovCloud', () => {
    expect(LOCATIONS.us.regions.aws.defaultPremiumPct).toBe(0);
    expect(LOCATIONS.us.regions.az.defaultPremiumPct).toBe(0);
    expect(LOCATIONS.us.sovereign.usesCommercialModels).toBe(true);

    const us = makeFixture({ location: 'us', provider: 'aws', modelId: 'claude-opus-4-5', routeSimpleTasks: false });
    const sov = calculateOption('sovereign', us.scenario, us.assumptions, us.snapshot);
    // Frontier accuracy on Very hard is 90%, vs 74% for open-weight
    expect(sov.tierSuccessRates[3]).toBeCloseTo(0.9, 2);
  });

  it('models adoption ramp and annual growth cleanly over the horizon', () => {
    const immediateFlat = makeFixture({ horizonMonths: 12, adoptionMode: 'immediate', annualGrowthPct: 0 });
    const rampFlat = makeFixture({ horizonMonths: 12, adoptionMode: 'ramp', annualGrowthPct: 0 });
    const immediateGrow = makeFixture({ horizonMonths: 36, adoptionMode: 'immediate', annualGrowthPct: 25 });

    const vImm = computeVolume(immediateFlat.scenario, immediateFlat.assumptions);
    const vRamp = computeVolume(rampFlat.scenario, rampFlat.assumptions);
    const vGrow = computeVolume(immediateGrow.scenario, immediateGrow.assumptions);

    expect(vImm.effectiveYears).toBeCloseTo(1, 4);
    expect(vRamp.effectiveYears).toBeLessThan(1);
    expect(vRamp.effectiveYears).toBeGreaterThan(0.5);
    expect(vGrow.effectiveYears).toBeGreaterThan(3);
  });

  it('toggles initial build & integration costs cleanly', () => {
    const withBuild = makeFixture({ includeInitialBuild: true });
    const noBuild = makeFixture({ includeInitialBuild: false });

    const cWith = calculateOption('cloud', withBuild.scenario, withBuild.assumptions, withBuild.snapshot);
    const cNo = calculateOption('cloud', noBuild.scenario, noBuild.assumptions, noBuild.snapshot);

    expect(cWith.layerTotals.build).toBeGreaterThan(0);
    expect(cNo.layerTotals.build).toBe(0);
    expect(cWith.total - cNo.total).toBeCloseTo(cWith.layerTotals.build, 2);
  });

  it('generates clean text summary without stray question marks or em dashes, and valid CSV', () => {
    const { scenario, assumptions, snapshot } = makeFixture();
    const evaluation = evaluateTco(scenario, assumptions, snapshot);

    const text = buildTextSummary(evaluation, scenario, snapshot);
    expect(text).not.toContain('?');
    expect(text).not.toContain('—');
    expect(text).toContain('GenAI TCO Estimate');

    const csv = buildCsvExport(evaluation, scenario);
    expect(csv.split('\n').length).toBeGreaterThan(10);
    expect(csv).toContain('Cost per active user per month');
  });

  it('produces sorted model comparison and sensitivity analysis outputs', () => {
    const { scenario, assumptions, snapshot } = makeFixture();
    const evaluation = evaluateTco(scenario, assumptions, snapshot);

    expect(evaluation.modelComparison.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < evaluation.modelComparison.length; i++) {
      expect(evaluation.modelComparison[i].cloudTotal).toBeGreaterThanOrEqual(
        evaluation.modelComparison[i - 1].cloudTotal,
      );
    }

    expect(evaluation.sensitivity.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < evaluation.sensitivity.length; i++) {
      expect(evaluation.sensitivity[i - 1].maxAbsDelta).toBeGreaterThanOrEqual(
        evaluation.sensitivity[i].maxAbsDelta,
      );
    }
  });
});

describe('Pricing snapshot schema validation', () => {
  it('accepts the bundled fallback snapshot', () => {
    const validated = validatePricingSnapshot(BUNDLED_FALLBACK_SNAPSHOT);
    expect(validated).not.toBeNull();
    expect(validated!.models.length).toBe(BUNDLED_FALLBACK_SNAPSHOT.models.length);
  });

  it('rejects snapshots with out-of-bounds FX rates or fewer than 4 valid models', () => {
    const badFx = {
      ...BUNDLED_FALLBACK_SNAPSHOT,
      fx: {
        ...BUNDLED_FALLBACK_SNAPSHOT.fx,
        rates: { USD: 1, GBP: 9.5, EUR: 0.92 },
      },
    };
    expect(validatePricingSnapshot(badFx)).toBeNull();

    const tooFewModels = {
      ...BUNDLED_FALLBACK_SNAPSHOT,
      models: BUNDLED_FALLBACK_SNAPSHOT.models.slice(0, 2),
    };
    expect(validatePricingSnapshot(tooFewModels)).toBeNull();
  });
});
