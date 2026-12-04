import { useState } from 'react';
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

type AssumptionTabId = 'prices' | 'platform' | 'hardware';

interface StepAssumptionsProps {
  scenario: ScenarioInputs;
  assumptions: AdvancedAssumptions;
  snapshot: PricingSnapshot;
  evaluation: TcoEvaluation;
  onUpdateScenario: (patch: Partial<ScenarioInputs>) => void;
  onUpdateAssumptions: (updater: (prev: AdvancedAssumptions) => AdvancedAssumptions) => void;
  onReset: () => void;
  onBack: () => void;
  onNext: () => void;
  onHelp: (key: string) => void;
}

function parseBounded(raw: string, min: number, max: number): number | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

export function StepAssumptions({
  scenario,
  assumptions,
  snapshot,
  evaluation,
  onUpdateScenario,
  onUpdateAssumptions,
  onReset,
  onBack,
  onNext,
  onHelp,
}: StepAssumptionsProps) {
  const [subTab, setSubTab] = useState<AssumptionTabId>('prices');
  const [showTierDetail, setShowTierDetail] = useState(false);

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
      const next: ModelPriceOverride = { ...current, [field]: val };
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
    <section className="tco-step-card" aria-labelledby="step3-heading">
      <div className="tco-step-card__head">
        <div>
          <span className="tco-kicker">Step 3 of 4 · Optional</span>
          <h2 id="step3-heading">Assumptions</h2>
        </div>
        <div className="tco-step-card__actions">
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('advnote')}
            aria-label="About assumptions"
          >
            ?
          </button>
          <button type="button" className="tco-btn tco-btn--sm tco-btn--ghost" onClick={onReset}>
            Reset defaults
          </button>
        </div>
      </div>

      <p className="tco-step-note">
        Defaults are ready. Edit only if you want to customise model prices, build costs or
        hardware.
      </p>

      {/* Sub-tabs showing ONE assumption category at a time */}
      <div className="tco-subtabs" role="tablist" aria-label="Assumption categories">
        {(
          [
            ['prices', 'Model Prices & FX'],
            ['platform', 'Build & Platform'],
            ['hardware', 'Hardware & Ops'],
          ] as Array<[AssumptionTabId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            className={`tco-subtab${subTab === id ? ' is-active' : ''}`}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Category 1: Model Prices & FX */}
      {subTab === 'prices' && (
        <div className="tco-subtab-panel" role="tabpanel" aria-label="Model Prices and FX">
          <div className="tco-adv-group__head">
            <h3>Exchange rate ({cur} per 1 USD)</h3>
            {assumptions.fxRateOverride !== null && (
              <button
                type="button"
                className="tco-link-btn"
                onClick={() => onUpdateAssumptions((prev) => ({ ...prev, fxRateOverride: null }))}
              >
                Reset to snapshot FX
              </button>
            )}
          </div>
          <div className="tco-adv-grid">
            <NumberField
              label={`FX rate (${cur} / 1 USD)`}
              unit={
                assumptions.fxRateOverride !== null
                  ? 'Custom override active'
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
              label="Working days per year"
              unit="Active staff days / yr"
              value={assumptions.workingDaysPerYear}
              min={1}
              max={366}
              step={5}
              onChange={(v) => updateNumberField('workingDaysPerYear', v, 1, 366)}
            />
          </div>

          <div className="tco-adv-group">
            <div className="tco-adv-group__head">
              <h3>Model price list (USD per 1M tokens)</h3>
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
                  className="tco-q tco-q--sm"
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
                    <th>Tier</th>
                    <th>Input ($/1M)</th>
                    <th>Cached ($/1M)</th>
                    <th>Output ($/1M)</th>
                    <th>Batch (%)</th>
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
                          <span className="tco-sub-cell">{model.provider}</span>
                        </td>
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
                            onChange={(e) =>
                              updateModelPrice(model, 'inputPer1M', e.target.value, 150)
                            }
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
                              updateModelPrice(
                                model,
                                'cachedInputPer1M',
                                e.target.value,
                                eff.inputPer1M,
                              )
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
        </div>
      )}

      {/* Category 2: Build & Platform */}
      {subTab === 'platform' && (
        <div className="tco-subtab-panel" role="tabpanel" aria-label="Build and Platform">
          <div className="tco-adv-group__head">
            <h3>Initial build &amp; integration (one-off, USD baseline)</h3>
            <button
              type="button"
              className="tco-q tco-q--sm"
              onClick={() => onHelp('build')}
              aria-label="Explain initial build costs"
            >
              ?
            </button>
          </div>
          <div className="tco-adv-grid">
            <NumberField
              label="Cloud API build"
              unit="USD one-off (UX, SSO, RAG, evals)"
              value={assumptions.buildCostUsd.cloud}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('cloud', v)}
            />
            <NumberField
              label="Hybrid Cloud build"
              unit="USD one-off (incl. redaction pipeline)"
              value={assumptions.buildCostUsd.hybrid}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('hybrid', v)}
            />
            <NumberField
              label="Sovereign On-Premises build"
              unit="USD one-off (incl. GPU stack)"
              value={assumptions.buildCostUsd.onprem}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('onprem', v)}
            />
            <NumberField
              label="Sovereign Cloud build"
              unit="USD one-off"
              value={assumptions.buildCostUsd.sovereign}
              min={0}
              max={50_000_000}
              step={10000}
              onChange={(v) => updateBuildCost('sovereign', v)}
            />
          </div>

          <div className="tco-adv-group">
            <h3>Evals, guardrails &amp; platform software</h3>
            <div className="tco-adv-grid">
              <NumberField
                label="Evals, observability & guardrails"
                unit="USD per year (tracing, LLM judge, policy)"
                value={assumptions.evalsGuardrailsUsdYr}
                min={0}
                max={2_000_000}
                step={2000}
                onChange={(v) => updateNumberField('evalsGuardrailsUsdYr', v, 0, 2_000_000)}
              />
              <NumberField
                label="On-prem AI platform software"
                unit="USD per GPU per year (e.g. NVIDIA AI Ent.)"
                value={assumptions.onPremSoftwareUsdPerGpuYr}
                min={0}
                max={20000}
                step={250}
                onChange={(v) => updateNumberField('onPremSoftwareUsdPerGpuYr', v, 0, 20000)}
              />
            </div>

            <div className="tco-toggles-grid">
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

          {/* Collapsible complexity & quality tuning inside Build & Platform */}
          <div className="tco-disclosure" style={{ marginTop: '1.25rem' }}>
            <button
              type="button"
              className="tco-disclosure__trigger"
              aria-expanded={showTierDetail}
              onClick={() => setShowTierDetail((prev) => !prev)}
            >
              <span>
                Custom task mix, tokens per tier &amp; accuracy rates
                <small className="tco-disclosure__summary">
                  Mix total {mixSum.toFixed(0)}% · rework{' '}
                  {scenario.countReworkCost ? 'included' : 'off'}
                </small>
              </span>
              <span className="tco-disclosure__chev" aria-hidden="true">
                {showTierDetail ? '▴' : '▾'}
              </span>
            </button>

            {showTierDetail && (
              <div className="tco-disclosure__body">
                <div className="tco-table-scroll">
                  <table className="tco-table tco-table--inputs">
                    <thead>
                      <tr>
                        <th>Tier</th>
                        <th>Share (%)</th>
                        <th>Calls</th>
                        <th>Tokens / call</th>
                        <th>Tokens / conv</th>
                        <th>Rework ({cur})</th>
                        <th>Override ({prov.short})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TIERS.map((tier, idx) => (
                        <tr key={tier.name}>
                          <td>{tier.name}</td>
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
                                  const next = [...prev.callsPerTier] as [
                                    number,
                                    number,
                                    number,
                                    number,
                                  ];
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
                                  const next = [...prev.tokensPerCall] as [
                                    number,
                                    number,
                                    number,
                                    number,
                                  ];
                                  next[idx] = v;
                                  return { ...prev, tokensPerCall: next };
                                });
                              }}
                            />
                          </td>
                          <td>
                            {formatCompactNumber(
                              assumptions.callsPerTier[idx] * assumptions.tokensPerCall[idx],
                            )}
                          </td>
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
                                  const next = [...prev.reworkCostLocal] as [
                                    number,
                                    number,
                                    number,
                                    number,
                                  ];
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
                              <option value="">Default</option>
                              {compatibleModels.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="tco-table-scroll" style={{ marginTop: '1rem' }}>
                  <table className="tco-table tco-table--inputs">
                    <thead>
                      <tr>
                        <th>First-pass accuracy (%)</th>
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
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Category 3: Hardware & Ops */}
      {subTab === 'hardware' && (
        <div className="tco-subtab-panel" role="tabpanel" aria-label="Hardware and Operations">
          <div className="tco-adv-group__head">
            <h3>GPU hardware &amp; lifecycle ({loc.name})</h3>
            <div className="tco-preset-pills">
              {[
                [15, 'Office hours (15%)'],
                [18, 'Balanced (18%)'],
                [30, 'Global + batch (30%)'],
              ].map(([pct, label]) => (
                <button
                  key={pct}
                  type="button"
                  className={`tco-chip-btn${assumptions.gpuUtilisationPct === pct ? ' is-active' : ''}`}
                  onClick={() =>
                    onUpdateAssumptions((prev) => ({
                      ...prev,
                      gpuUtilisationPct: pct as number,
                    }))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="tco-adv-grid">
            <NumberField
              label="GPU server price"
              unit="USD per 8-GPU node"
              value={assumptions.nodePriceUsd}
              min={10000}
              max={5_000_000}
              step={5000}
              onChange={(v) => updateNumberField('nodePriceUsd', v, 10000, 5_000_000)}
            />
            <NumberField
              label="Server throughput"
              unit="Tokens per second"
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
              label="Peak power draw & PUE"
              unit={`kW TDP (${assumptions.pue}x PUE)`}
              value={assumptions.nodePowerKw}
              min={1}
              max={40}
              step={0.5}
              onChange={(v) => updateNumberField('nodePowerKw', v, 1, 40)}
            />
            <NumberField
              label="Business electricity"
              unit={`${cur} per kWh`}
              value={assumptions.kwhLocal}
              min={0}
              max={100}
              step={0.01}
              onChange={(v) => updateNumberField('kwhLocal', v, 0, 100)}
            />
            <NumberField
              label="Colocation rack space"
              unit={`${cur} per server / yr`}
              value={assumptions.coloLocal}
              min={0}
              max={50_000_000}
              step={1000}
              onChange={(v) => updateNumberField('coloLocal', v, 0, 50_000_000)}
            />
            <NumberField
              label="Hardware support & spares"
              unit="% of server price / yr"
              value={assumptions.hardwareMaintPct}
              min={0}
              max={30}
              step={1}
              onChange={(v) => updateNumberField('hardwareMaintPct', v, 0, 30)}
            />
          </div>

          <div className="tco-adv-group">
            <h3>Staffing, networking &amp; compliance</h3>
            <div className="tco-adv-grid">
              <NumberField
                label="Loaded specialist salary"
                unit={`${cur} per FTE / yr`}
                value={assumptions.fteSalaryLocal}
                min={0}
                max={50_000_000}
                step={5000}
                onChange={(v) => updateNumberField('fteSalaryLocal', v, 0, 50_000_000)}
              />
              <NumberField
                label="Cloud API team (FTE)"
                unit="Base FTE before HA cover"
                value={assumptions.fteCloud}
                min={0}
                max={50}
                step={0.5}
                onChange={(v) => updateNumberField('fteCloud', v, 0, 50)}
              />
              <NumberField
                label="Hybrid Cloud team (FTE)"
                unit="Base FTE before HA cover"
                value={assumptions.fteHybrid}
                min={0}
                max={50}
                step={0.5}
                onChange={(v) => updateNumberField('fteHybrid', v, 0, 50)}
              />
              <NumberField
                label="On-premise team (FTE)"
                unit="Base FTE before HA cover"
                value={assumptions.fteOnPrem}
                min={0}
                max={50}
                step={0.5}
                onChange={(v) => updateNumberField('fteOnPrem', v, 0, 50)}
              />
              <NumberField
                label="Zero-trust access"
                unit={`${cur} per user / yr`}
                value={assumptions.zeroTrustPerUserLocal}
                min={0}
                max={50000}
                step={5}
                onChange={(v) => updateNumberField('zeroTrustPerUserLocal', v, 0, 50000)}
              />
              <NumberField
                label="Second-site HA fibre"
                unit={`${cur} / yr (Hybrid & On-prem HA)`}
                value={assumptions.secondSiteFibreLocal}
                min={0}
                max={20_000_000}
                step={2000}
                onChange={(v) => updateNumberField('secondSiteFibreLocal', v, 0, 20_000_000)}
              />
              <NumberField
                label="Outsourcing oversight"
                unit={`${cur} / yr (cloud baseline)`}
                value={assumptions.oversightCloudLocal}
                min={0}
                max={20_000_000}
                step={2000}
                onChange={(v) => updateNumberField('oversightCloudLocal', v, 0, 20_000_000)}
              />
              <NumberField
                label="Private cloud circuit"
                unit={`${cur} per circuit / yr`}
                value={assumptions.circuitYrLocal}
                min={0}
                max={20_000_000}
                step={1000}
                onChange={(v) => updateNumberField('circuitYrLocal', v, 0, 20_000_000)}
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
            </div>
          </div>
        </div>
      )}

      {/* Step Footer */}
      <div className="tco-step-footer">
        <button type="button" className="tco-btn tco-btn--ghost" onClick={onBack}>
          ← Back
        </button>
        <button type="button" className="tco-btn tco-btn--primary" onClick={onNext}>
          View results →
        </button>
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
