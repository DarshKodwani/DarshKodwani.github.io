import { CLOUD_PROVIDERS, LOCATIONS } from '../data/locations';
import {
  formatCompactNumber,
  getCompatibleModels,
  getEffectiveModelPricing,
} from '../engine/calculator';
import { MODEL_QUALITY_CLASSES, TIERS } from '../engine/defaults';
import type {
  AdvancedAssumptions,
  DeploymentOptionId,
  ModelPriceOverride,
  ModelQualityClass,
  PricingModel,
  PricingSnapshot,
  ScenarioInputs,
  TcoEvaluation,
} from '../engine/types';

interface AdvancedTabProps {
  scenario: ScenarioInputs;
  assumptions: AdvancedAssumptions;
  snapshot: PricingSnapshot;
  evaluation: TcoEvaluation;
  onUpdateScenario: (patch: Partial<ScenarioInputs>) => void;
  onUpdateAssumptions: (updater: (prev: AdvancedAssumptions) => AdvancedAssumptions) => void;
  onHelp: (key: string) => void;
}

function parseBounded(raw: string, min: number, max: number): number | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

export function AdvancedTab({
  scenario,
  assumptions,
  snapshot,
  evaluation,
  onUpdateScenario,
  onUpdateAssumptions,
  onHelp,
}: AdvancedTabProps) {
  const loc = LOCATIONS[scenario.location];
  const prov = CLOUD_PROVIDERS[scenario.provider];
  const cur = evaluation.currency.code;
  const compatibleModels = getCompatibleModels(snapshot.models, scenario.provider);
  const mixSum = scenario.mix.reduce((a, b) => a + b, 0);
  const hasModelPriceOverrides = Object.keys(assumptions.modelPriceOverrides).length > 0;

  const updateModelPrice = (
    model: PricingModel,
    field: keyof ModelPriceOverride,
    raw: string,
    max: number,
  ) => {
    const val = parseBounded(raw, 0, max);
    if (val === null) return;
    onUpdateAssumptions((prev) => {
      const current = getEffectiveModelPricing(model, prev);
      const next: ModelPriceOverride = {
        ...current,
        [field]: val,
      };
      if (next.cachedInputPer1M > next.inputPer1M) {
        next.cachedInputPer1M = next.inputPer1M;
      }
      return {
        ...prev,
        modelPriceOverrides: {
          ...prev.modelPriceOverrides,
          [model.id]: next,
        },
      };
    });
  };

  const updateNumberField = <K extends keyof AdvancedAssumptions>(
    key: K,
    raw: string,
    min: number,
    max: number,
  ) => {
    const val = parseBounded(raw, min, max);
    if (val === null) return;
    onUpdateAssumptions((prev) => ({ ...prev, [key]: val }));
  };

  const updateBuildCost = (optId: DeploymentOptionId, raw: string) => {
    const val = parseBounded(raw, 0, 50_000_000);
    if (val === null) return;
    onUpdateAssumptions((prev) => ({
      ...prev,
      buildCostUsd: {
        ...prev.buildCostUsd,
        [optId]: val,
      },
    }));
  };

  return (
    <section className="tco-advanced" aria-label="Advanced assumptions">
      <div className="tco-panel">
        <div className="tco-subpanel__head">
          <div>
            <div className="tco-kicker">Live model controls</div>
            <h2>Advanced inputs</h2>
          </div>
          <button
            type="button"
            className="tco-q"
            onClick={() => onHelp('advnote')}
            aria-label="About advanced inputs"
          >
            ?
          </button>
        </div>
        <p className="tco-muted">
          Every number below updates your totals immediately. Hardware, salary, build and
          infrastructure edits are preserved whenever you pull live model prices or FX rates.
        </p>

        {/* 1. Complexity mix */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>Complexity mix (% of conversations)</h3>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('complexity')}
              aria-label="Explain complexity mix"
            >
              ?
            </button>
          </div>
          <div className="tco-table-scroll">
            <table className="tco-table tco-table--inputs">
              <thead>
                <tr>
                  <th>Tier</th>
                  <th>Example task</th>
                  <th>Share (%)</th>
                </tr>
              </thead>
              <tbody>
                {TIERS.map((tier, idx) => (
                  <tr key={tier.name}>
                    <td>{tier.name}</td>
                    <td className="tco-td-wrap">{tier.example}</td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        aria-label={`${tier.name} share percentage`}
                        value={scenario.mix[idx]}
                        onChange={(e) => {
                          const v = parseBounded(e.target.value, 0, 100);
                          if (v === null) return;
                          const next = [...scenario.mix] as [number, number, number, number];
                          next[idx] = v;
                          onUpdateScenario({ mix: next, preset: 'custom' });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tco-hint">
            Entered total: {mixSum.toFixed(1)}%
            {Math.abs(mixSum - 100) > 0.05 ? ' (automatically normalised to 100%)' : ''}.
          </p>
        </div>

        {/* 2. Tier workload & per-tier routing */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>Tier workload, rework cost and per-tier model</h3>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('tiers')}
              aria-label="Explain tier workload"
            >
              ?
            </button>
          </div>
          <div className="tco-table-scroll">
            <table className="tco-table tco-table--inputs">
              <thead>
                <tr>
                  <th>Tier</th>
                  <th>Model calls</th>
                  <th>Tokens / call</th>
                  <th>Tokens / conv</th>
                  <th>Rework ({cur})</th>
                  <th>Model override ({prov.short})</th>
                </tr>
              </thead>
              <tbody>
                {TIERS.map((tier, idx) => {
                  const tokensPerConv = assumptions.callsPerTier[idx] * assumptions.tokensPerCall[idx];
                  return (
                    <tr key={tier.name}>
                      <td>{tier.name}</td>
                      <td>
                        <input
                          type="number"
                          min={1}
                          max={200}
                          step={1}
                          aria-label={`${tier.name} model calls`}
                          value={assumptions.callsPerTier[idx]}
                          onChange={(e) => {
                            const v = parseBounded(e.target.value, 1, 200);
                            if (v === null) return;
                            onUpdateAssumptions((prev) => {
                              const next = [...prev.callsPerTier] as [number, number, number, number];
                              next[idx] = v;
                              return { ...prev, callsPerTier: next };
                            });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={100}
                          max={500000}
                          step={500}
                          aria-label={`${tier.name} tokens per call`}
                          value={assumptions.tokensPerCall[idx]}
                          onChange={(e) => {
                            const v = parseBounded(e.target.value, 100, 500000);
                            if (v === null) return;
                            onUpdateAssumptions((prev) => {
                              const next = [...prev.tokensPerCall] as [number, number, number, number];
                              next[idx] = v;
                              return { ...prev, tokensPerCall: next };
                            });
                          }}
                        />
                      </td>
                      <td>{formatCompactNumber(tokensPerConv)}</td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          step={0.5}
                          aria-label={`${tier.name} rework cost in ${cur}`}
                          value={assumptions.reworkCostLocal[idx]}
                          onChange={(e) => {
                            const v = parseBounded(e.target.value, 0, 10000);
                            if (v === null) return;
                            onUpdateAssumptions((prev) => {
                              const next = [...prev.reworkCostLocal] as [number, number, number, number];
                              next[idx] = v;
                              return { ...prev, reworkCostLocal: next };
                            });
                          }}
                        />
                      </td>
                      <td>
                        <select
                          aria-label={`${tier.name} model override`}
                          value={scenario.tierModelOverrides[idx]}
                          onChange={(e) => {
                            const next = [...scenario.tierModelOverrides] as [
                              string,
                              string,
                              string,
                              string,
                            ];
                            next[idx] = e.target.value;
                            onUpdateScenario({ tierModelOverrides: next });
                          }}
                        >
                          <option value="">Default ({scenario.routeSimpleTasks && idx < 2 ? 'Economy' : 'Main'})</option>
                          {compatibleModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Editable Model Price List */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>Model price list (USD per 1M tokens, live editable)</h3>
            <div className="tco-adv-group__actions">
              {hasModelPriceOverrides && (
                <button
                  type="button"
                  className="tco-link-btn"
                  onClick={() =>
                    onUpdateAssumptions((prev) => ({ ...prev, modelPriceOverrides: {} }))
                  }
                >
                  Reset to snapshot prices
                </button>
              )}
              <button
                type="button"
                className="tco-q"
                onClick={() => onHelp('prices')}
                aria-label="Explain model price list"
              >
                ?
              </button>
            </div>
          </div>
          <div className="tco-table-scroll">
            <table className="tco-table tco-table--inputs">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Provider</th>
                  <th>Tier</th>
                  <th>Input ($/1M)</th>
                  <th>Cached ($/1M)</th>
                  <th>Output ($/1M)</th>
                  <th>Batch disc (%)</th>
                  <th>Hosting</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.models.map((model) => {
                  const eff = getEffectiveModelPricing(model, assumptions);
                  const isEdited = Boolean(assumptions.modelPriceOverrides[model.id]);
                  return (
                    <tr key={model.id} className={isEdited ? 'is-edited' : ''}>
                      <td className="tco-td-wrap">
                        <strong>{model.name}</strong>
                      </td>
                      <td>{model.provider}</td>
                      <td>
                        <span className="tco-tier-pill">{model.tier}</span>
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={150}
                          step={0.05}
                          aria-label={`${model.name} input price USD per 1M`}
                          value={eff.inputPer1M}
                          onChange={(e) => updateModelPrice(model, 'inputPer1M', e.target.value, 150)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={eff.inputPer1M}
                          step={0.01}
                          aria-label={`${model.name} cached input price USD per 1M`}
                          value={eff.cachedInputPer1M}
                          onChange={(e) =>
                            updateModelPrice(model, 'cachedInputPer1M', e.target.value, eff.inputPer1M)
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={300}
                          step={0.1}
                          aria-label={`${model.name} output price USD per 1M`}
                          value={eff.outputPer1M}
                          onChange={(e) =>
                            updateModelPrice(model, 'outputPer1M', e.target.value, 300)
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={90}
                          step={5}
                          aria-label={`${model.name} batch discount percentage`}
                          value={eff.batchDiscountPct}
                          onChange={(e) =>
                            updateModelPrice(model, 'batchDiscountPct', e.target.value, 90)
                          }
                        />
                      </td>
                      <td className="tco-td-wrap tco-hosting-cell">
                        {model.hosting.join(', ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Task success rates */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>First-pass task success rate by model class (%)</h3>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('succ')}
              aria-label="Explain task success rates"
            >
              ?
            </button>
          </div>
          <div className="tco-table-scroll">
            <table className="tco-table tco-table--inputs">
              <thead>
                <tr>
                  <th>Model class</th>
                  {TIERS.map((t) => (
                    <th key={t.name}>{t.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MODEL_QUALITY_CLASSES.map(({ id, label }) => (
                  <tr key={id}>
                    <td className="tco-td-wrap">{label}</td>
                    {[0, 1, 2, 3].map((i) => (
                      <td key={i}>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          step={1}
                          aria-label={`${label} ${TIERS[i].name} success rate`}
                          value={assumptions.successRates[id][i]}
                          onChange={(e) => {
                            const v = parseBounded(e.target.value, 1, 100);
                            if (v === null) return;
                            onUpdateAssumptions((prev) => {
                              const arr = [...prev.successRates[id]] as [
                                number,
                                number,
                                number,
                                number,
                              ];
                              arr[i] = v;
                              return {
                                ...prev,
                                successRates: {
                                  ...prev.successRates,
                                  [id as ModelQualityClass]: arr,
                                },
                              };
                            });
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="tco-td-wrap">Hybrid redaction penalty (percentage points lost)</td>
                  {[0, 1, 2, 3].map((i) => (
                    <td key={i}>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={1}
                        aria-label={`Hybrid redaction penalty ${TIERS[i].name}`}
                        value={assumptions.redactionPenaltyPts[i]}
                        onChange={(e) => {
                          const v = parseBounded(e.target.value, 0, 30);
                          if (v === null) return;
                          onUpdateAssumptions((prev) => {
                            const arr = [...prev.redactionPenaltyPts] as [
                              number,
                              number,
                              number,
                              number,
                            ];
                            arr[i] = v;
                            return { ...prev, redactionPenaltyPts: arr };
                          });
                        }}
                      />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 5. Pricing, caching, batch & discounts */}
        <div className="tco-adv-group">
          <h3>Token mix, caching, batch and commercial discounts</h3>
          <div className="tco-adv-grid">
            <NumberField
              label="Input share of tokens"
              unit="% of total tokens (0 to 100)"
              value={assumptions.inputSharePct}
              min={0}
              max={100}
              step={1}
              onChange={(v) => updateNumberField('inputSharePct', v, 0, 100)}
            />
            <NumberField
              label="Prompt cache hit rate"
              unit="% of input tokens served from cache"
              value={assumptions.cachedInputSharePct}
              min={0}
              max={100}
              step={5}
              onChange={(v) => updateNumberField('cachedInputSharePct', v, 0, 100)}
            />
            <NumberField
              label="Batch API workload share"
              unit="% eligible for async batch discount"
              value={assumptions.batchSharePct}
              min={0}
              max={100}
              step={5}
              onChange={(v) => updateNumberField('batchSharePct', v, 0, 100)}
            />
            <NumberField
              label="Enterprise volume / PTU discount"
              unit="% negotiated off list prices (0 to 90)"
              value={assumptions.enterpriseDiscountPct}
              min={0}
              max={90}
              step={1}
              onChange={(v) => updateNumberField('enterpriseDiscountPct', v, 0, 90)}
            />
            <NumberField
              label="Regional processing premium"
              unit={`% surcharge on ${prov.short} region`}
              value={assumptions.regionalPremiumPct}
              min={0}
              max={50}
              step={1}
              onChange={(v) => updateNumberField('regionalPremiumPct', v, 0, 50)}
            />
            <NumberField
              label="Sovereign cloud premium"
              unit="% above open-weight API list price"
              value={assumptions.sovereignPremiumPct}
              min={0}
              max={100}
              step={5}
              onChange={(v) => updateNumberField('sovereignPremiumPct', v, 0, 100)}
            />
            <NumberField
              label="Working days per year"
              unit="Active staff days / yr"
              value={assumptions.workingDaysPerYear}
              min={1}
              max={366}
              step={5}
              onChange={(v) => updateNumberField('workingDaysPerYear', v, 1, 366)}
            />
          </div>
        </div>

        {/* 6. Location & FX */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>Location and FX ({loc.name}, displaying in {cur})</h3>
            {assumptions.fxRateOverride !== null && (
              <button
                type="button"
                className="tco-link-btn"
                onClick={() =>
                  onUpdateAssumptions((prev) => ({ ...prev, fxRateOverride: null }))
                }
              >
                Reset to snapshot FX
              </button>
            )}
          </div>
          <div className="tco-adv-grid">
            <NumberField
              label={`Exchange rate (${cur} per 1 USD)`}
              unit={
                assumptions.fxRateOverride !== null
                  ? 'Custom override active (moves all USD cost lines)'
                  : `From ${snapshot.fx.source}`
              }
              value={Number(evaluation.currency.fxPerUsd.toFixed(4))}
              min={0.01}
              max={500}
              step={0.01}
              onChange={(v) => {
                const parsed = parseBounded(v, 0.01, 500);
                if (parsed !== null) {
                  onUpdateAssumptions((prev) => ({ ...prev, fxRateOverride: parsed }));
                }
              }}
            />
            <NumberField
              label="Business electricity rate"
              unit={`${cur} per kWh`}
              value={assumptions.kwhLocal}
              min={0}
              max={100}
              step={0.01}
              onChange={(v) => updateNumberField('kwhLocal', v, 0, 100)}
            />
            <NumberField
              label="Colocation rack space"
              unit={`${cur} per server per year`}
              value={assumptions.coloLocal}
              min={0}
              max={50_000_000}
              step={1000}
              onChange={(v) => updateNumberField('coloLocal', v, 0, 50_000_000)}
            />
          </div>
        </div>

        {/* 7. On-premise hardware */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>On-premise GPU hardware</h3>
            <div className="tco-preset-pills">
              <button
                type="button"
                className={`tco-chip-btn${assumptions.gpuUtilisationPct === 15 ? ' is-active' : ''}`}
                onClick={() =>
                  onUpdateAssumptions((prev) => ({ ...prev, gpuUtilisationPct: 15 }))
                }
              >
                Office hours (15%)
              </button>
              <button
                type="button"
                className={`tco-chip-btn${assumptions.gpuUtilisationPct === 18 ? ' is-active' : ''}`}
                onClick={() =>
                  onUpdateAssumptions((prev) => ({ ...prev, gpuUtilisationPct: 18 }))
                }
              >
                Balanced (18%)
              </button>
              <button
                type="button"
                className={`tco-chip-btn${assumptions.gpuUtilisationPct === 30 ? ' is-active' : ''}`}
                onClick={() =>
                  onUpdateAssumptions((prev) => ({ ...prev, gpuUtilisationPct: 30 }))
                }
              >
                Global + batch (30%)
              </button>
            </div>
          </div>
          <div className="tco-adv-grid">
            <NumberField
              label="GPU server price"
              unit="USD per 8-GPU node"
              value={assumptions.nodePriceUsd}
              min={10000}
              max={5000000}
              step={5000}
              onChange={(v) => updateNumberField('nodePriceUsd', v, 10000, 5000000)}
            />
            <NumberField
              label="Server throughput"
              unit="Tokens per second (min 100)"
              value={assumptions.nodeThroughputTps}
              min={100}
              max={500000}
              step={1000}
              onChange={(v) => updateNumberField('nodeThroughputTps', v, 100, 500000)}
            />
            <NumberField
              label="Average GPU utilisation"
              unit="% of 8,760 hrs/yr (1 to 100)"
              value={assumptions.gpuUtilisationPct}
              min={1}
              max={100}
              step={1}
              onChange={(v) => updateNumberField('gpuUtilisationPct', v, 1, 100)}
            />
            <NumberField
              label="Hardware useful life"
              unit="Years before pro-rated refresh"
              value={assumptions.hardwareLifeYears}
              min={1}
              max={10}
              step={1}
              onChange={(v) => updateNumberField('hardwareLifeYears', v, 1, 10)}
            />
            <NumberField
              label="Server peak power draw"
              unit="kW TDP per node"
              value={assumptions.nodePowerKw}
              min={1}
              max={40}
              step={0.5}
              onChange={(v) => updateNumberField('nodePowerKw', v, 1, 40)}
            />
            <NumberField
              label="Average power load factor"
              unit="0.25 to 1.0 (1.0 = committed peak kW)"
              value={assumptions.powerLoadFactor}
              min={0.25}
              max={1}
              step={0.05}
              onChange={(v) => updateNumberField('powerLoadFactor', v, 0.25, 1)}
            />
            <NumberField
              label="Data-centre PUE"
              unit="Power usage effectiveness multiplier"
              value={assumptions.pue}
              min={1}
              max={2.5}
              step={0.05}
              onChange={(v) => updateNumberField('pue', v, 1, 2.5)}
            />
            <NumberField
              label="Hardware support & spares"
              unit="% of purchase price per year"
              value={assumptions.hardwareMaintPct}
              min={0}
              max={30}
              step={1}
              onChange={(v) => updateNumberField('hardwareMaintPct', v, 0, 30)}
            />
            <NumberField
              label="AI platform software licence"
              unit="USD per GPU per year (e.g. NVIDIA AI Ent.)"
              value={assumptions.onPremSoftwareUsdPerGpuYr}
              min={0}
              max={20000}
              step={250}
              onChange={(v) => updateNumberField('onPremSoftwareUsdPerGpuYr', v, 0, 20000)}
            />
          </div>
        </div>

        {/* 8. Initial build & integration */}
        <div className="tco-adv-group">
          <div className="tco-adv-group__head">
            <h3>Initial build and integration (one-off, USD baseline)</h3>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('build')}
              aria-label="Explain initial build costs"
            >
              ?
            </button>
          </div>
          <div className="tco-adv-grid">
            <NumberField
              label="Public cloud build"
              unit="USD one-off (UX, SSO, RAG connectors, evals)"
              value={assumptions.buildCostUsd.cloud}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('cloud', v)}
            />
            <NumberField
              label="Sovereign cloud build"
              unit="USD one-off"
              value={assumptions.buildCostUsd.sovereign}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('sovereign', v)}
            />
            <NumberField
              label="Hybrid build"
              unit="USD one-off (incl. redaction pipeline)"
              value={assumptions.buildCostUsd.hybrid}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('hybrid', v)}
            />
            <NumberField
              label="On-premise build"
              unit="USD one-off (incl. GPU platform setup)"
              value={assumptions.buildCostUsd.onprem}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('onprem', v)}
            />
          </div>
        </div>

        {/* 9. People & team */}
        <div className="tco-adv-group">
          <h3>People and MLOps team</h3>
          <div className="tco-adv-grid">
            <NumberField
              label="Loaded specialist salary"
              unit={`${cur} per FTE per year`}
              value={assumptions.fteSalaryLocal}
              min={0}
              max={50_000_000}
              step={5000}
              onChange={(v) => updateNumberField('fteSalaryLocal', v, 0, 50_000_000)}
            />
            <NumberField
              label="Team size: Public cloud"
              unit="Base FTE before HA cover"
              value={assumptions.fteCloud}
              min={0}
              max={50}
              step={0.5}
              onChange={(v) => updateNumberField('fteCloud', v, 0, 50)}
            />
            <NumberField
              label="Team size: Sovereign"
              unit="Base FTE before HA cover"
              value={assumptions.fteSovereign}
              min={0}
              max={50}
              step={0.5}
              onChange={(v) => updateNumberField('fteSovereign', v, 0, 50)}
            />
            <NumberField
              label="Team size: Hybrid"
              unit="Base FTE before HA cover"
              value={assumptions.fteHybrid}
              min={0}
              max={50}
              step={0.5}
              onChange={(v) => updateNumberField('fteHybrid', v, 0, 50)}
            />
            <NumberField
              label="Team size: On-premise"
              unit="Base FTE before HA cover"
              value={assumptions.fteOnPrem}
              min={0}
              max={50}
              step={0.5}
              onChange={(v) => updateNumberField('fteOnPrem', v, 0, 50)}
            />
          </div>
        </div>

        {/* 10. Network, evals & compliance */}
        <div className="tco-adv-group">
          <h3>Network, observability and compliance</h3>
          <div className="tco-adv-grid">
            <NumberField
              label="Zero-trust access"
              unit={`${cur} per user per year`}
              value={assumptions.zeroTrustPerUserLocal}
              min={0}
              max={50000}
              step={5}
              onChange={(v) => updateNumberField('zeroTrustPerUserLocal', v, 0, 50000)}
            />
            <NumberField
              label="Existing cloud line increment"
              unit={`${cur} per year`}
              value={assumptions.existingLineIncLocal}
              min={0}
              max={10_000_000}
              step={1000}
              onChange={(v) => updateNumberField('existingLineIncLocal', v, 0, 10_000_000)}
            />
            <NumberField
              label="Private circuit to region"
              unit={`${cur} per circuit per year`}
              value={assumptions.circuitYrLocal}
              min={0}
              max={20_000_000}
              step={1000}
              onChange={(v) => updateNumberField('circuitYrLocal', v, 0, 20_000_000)}
            />
            <NumberField
              label="Evals, observability & guardrails"
              unit="USD per year (tracing, judge & guardrails)"
              value={assumptions.evalsGuardrailsUsdYr}
              min={0}
              max={2_000_000}
              step={2000}
              onChange={(v) => updateNumberField('evalsGuardrailsUsdYr', v, 0, 2_000_000)}
            />
            <NumberField
              label="Outsourcing oversight (cloud)"
              unit={`${cur} per year before HA`}
              value={assumptions.oversightCloudLocal}
              min={0}
              max={20_000_000}
              step={2000}
              onChange={(v) => updateNumberField('oversightCloudLocal', v, 0, 20_000_000)}
            />
            <NumberField
              label="Second-site HA fibre"
              unit={`${cur} per year (Hybrid & On-prem HA)`}
              value={assumptions.secondSiteFibreLocal}
              min={0}
              max={20_000_000}
              step={2000}
              onChange={(v) => updateNumberField('secondSiteFibreLocal', v, 0, 20_000_000)}
            />
          </div>

          <div className="tco-toggles-grid">
            <ToggleControl
              label="Already have a private cloud line"
              checked={scenario.existingCloudLine}
              onToggle={() =>
                onUpdateScenario({ existingCloudLine: !scenario.existingCloudLine })
              }
            />
            <ToggleControl
              label="Count cost of failed tasks (rework)"
              checked={scenario.countReworkCost}
              onToggle={() =>
                onUpdateScenario({ countReworkCost: !scenario.countReworkCost })
              }
            />
            <ToggleControl
              label="Include initial build and integration"
              checked={scenario.includeInitialBuild}
              onToggle={() =>
                onUpdateScenario({ includeInitialBuild: !scenario.includeInitialBuild })
              }
            />
            <ToggleControl
              label="Include on-prem AI platform software licences"
              checked={scenario.includeOnPremLicense}
              onToggle={() =>
                onUpdateScenario({ includeOnPremLicense: !scenario.includeOnPremLicense })
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (raw: string) => void;
}) {
  return (
    <label className="tco-num-field">
      <span className="tco-num-field__meta">
        <strong>{label}</strong>
        <small>{unit}</small>
      </span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function ToggleControl({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`tco-toggle-btn${checked ? ' is-on' : ''}`}
      aria-pressed={checked}
      onClick={onToggle}
    >
      <span>{label}</span>
      <span className="tco-toggle-btn__state">{checked ? 'On' : 'Off'}</span>
    </button>
  );
}
