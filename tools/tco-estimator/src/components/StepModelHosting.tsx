import { useState } from 'react';
import { CLOUD_PROVIDERS, LOCATIONS, REGIMES, SORTED_LOCATION_IDS } from '../data/locations';
import type {
  AdvancedAssumptions,
  CloudProviderId,
  LocationId,
  PricingModel,
  ScenarioInputs,
  TcoEvaluation,
} from '../engine/types';

interface StepModelHostingProps {
  scenario: ScenarioInputs;
  assumptions: AdvancedAssumptions;
  compatibleModels: PricingModel[];
  evaluation: TcoEvaluation;
  includeSovereignCloud: boolean;
  onToggleSovereignCloud: () => void;
  onChangeLocation: (loc: LocationId) => void;
  onChangeProvider: (prov: CloudProviderId) => void;
  onUpdateScenario: (patch: Partial<ScenarioInputs>) => void;
  onUpdateAssumptions: (updater: (prev: AdvancedAssumptions) => AdvancedAssumptions) => void;
  onBack: () => void;
  onNext: () => void;
  onSkipToResults: () => void;
  onHelp: (key: string) => void;
}

function parseBounded(raw: string, min: number, max: number): number | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

export function StepModelHosting({
  scenario,
  assumptions,
  compatibleModels,
  evaluation,
  includeSovereignCloud,
  onToggleSovereignCloud,
  onChangeLocation,
  onChangeProvider,
  onUpdateScenario,
  onUpdateAssumptions,
  onBack,
  onNext,
  onSkipToResults,
  onHelp,
}: StepModelHostingProps) {
  const [showDiscounts, setShowDiscounts] = useState(false);

  const loc = LOCATIONS[scenario.location];
  const prov = CLOUD_PROVIDERS[scenario.provider];
  const regime = REGIMES[loc.regimeId];
  const region = loc.regions[scenario.provider];

  const updateNum = <K extends keyof AdvancedAssumptions>(
    key: K,
    raw: string,
    min: number,
    max: number,
  ) => {
    const val = parseBounded(raw, min, max);
    if (val === null) return;
    onUpdateAssumptions((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <section className="tco-step-card" aria-labelledby="step2-heading">
      <div className="tco-step-card__head">
        <div>
          <span className="tco-kicker">Step 2 of 4</span>
          <h2 id="step2-heading">Model &amp; hosting</h2>
        </div>
        <span className="tco-step-card__stat">
          Blended: {evaluation.currency.symbol}
          {evaluation.options.cloud.blendedLocalPer1MTokens.toFixed(2)} / 1M tokens
        </span>
      </div>

      {/* Cloud Provider & Model Picker */}
      <div className="tco-core-grid">
        <div className="tco-field">
          <label htmlFor="sel-provider">Cloud provider</label>
          <select
            id="sel-provider"
            value={scenario.provider}
            onChange={(e) => onChangeProvider(e.target.value as CloudProviderId)}
          >
            {(Object.keys(CLOUD_PROVIDERS) as CloudProviderId[]).map((id) => (
              <option key={id} value={id}>
                {CLOUD_PROVIDERS[id].name} ({CLOUD_PROVIDERS[id].service})
              </option>
            ))}
          </select>
        </div>

        <div className="tco-field">
          <label htmlFor="sel-model">
            Main model{' '}
            <button
              type="button"
              className="tco-q tco-q--sm"
              onClick={() => onHelp('model')}
              aria-label="Explain model choice"
            >
              ?
            </button>
          </label>
          <select
            id="sel-model"
            value={evaluation.resolvedMainModel.id}
            onChange={(e) => onUpdateScenario({ modelId: e.target.value })}
          >
            {compatibleModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} (${m.inputPer1M}/${m.outputPer1M} per 1M)
              </option>
            ))}
          </select>
        </div>

        <div className="tco-field">
          <label htmlFor="sel-location">
            Region &amp; jurisdiction{' '}
            <button
              type="button"
              className="tco-q tco-q--sm"
              onClick={() => onHelp('where')}
              aria-label="Explain deployment region and compliance"
            >
              ?
            </button>
          </label>
          <select
            id="sel-location"
            value={scenario.location}
            onChange={(e) => onChangeLocation(e.target.value as LocationId)}
          >
            {SORTED_LOCATION_IDS.map((id) => (
              <option key={id} value={id}>
                {LOCATIONS[id].name} ({LOCATIONS[id].supervisor})
              </option>
            ))}
          </select>
        </div>

        <div className="tco-region-box">
          <div className="tco-region-box__top">
            <strong>{region.name}</strong>
            <span className={`tco-pill ${region.inCountry ? 'tco-pill--good' : 'tco-pill--warn'}`}>
              {region.inCountry ? 'In country' : 'Cross-border'}
            </span>
          </div>
          <div className="tco-region-box__sub">
            Regulator: {loc.supervisor} · Sovereign option: {loc.sovereign.name}
          </div>
        </div>
      </div>

      {/* Key compliance & routing toggles */}
      <div className="tco-toggles-grid">
        <div className="tco-toggle-row">
          <button
            type="button"
            className={`tco-toggle-btn${scenario.routeSimpleTasks ? ' is-on' : ''}`}
            aria-pressed={scenario.routeSimpleTasks}
            onClick={() => onUpdateScenario({ routeSimpleTasks: !scenario.routeSimpleTasks })}
          >
            <span>Route simple prompts to {evaluation.resolvedSmallModel.name}</span>
            <span className="tco-toggle-btn__state">
              {scenario.routeSimpleTasks ? 'On' : 'Off'}
            </span>
          </button>
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('route')}
            aria-label="Explain small-model routing"
          >
            ?
          </button>
        </div>

        <div className="tco-toggle-row">
          <button
            type="button"
            className={`tco-toggle-btn${scenario.highAvailability ? ' is-on' : ''}`}
            aria-pressed={scenario.highAvailability}
            onClick={() => onUpdateScenario({ highAvailability: !scenario.highAvailability })}
          >
            <span>{regime.haName}</span>
            <span className="tco-toggle-btn__state">
              {scenario.highAvailability ? 'On' : 'Off'}
            </span>
          </button>
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('dora')}
            aria-label="Explain high availability"
          >
            ?
          </button>
        </div>

        <div className="tco-toggle-row">
          <button
            type="button"
            className={`tco-toggle-btn${scenario.includeInitialBuild ? ' is-on' : ''}`}
            aria-pressed={scenario.includeInitialBuild}
            onClick={() => onUpdateScenario({ includeInitialBuild: !scenario.includeInitialBuild })}
          >
            <span>Include initial build &amp; integration</span>
            <span className="tco-toggle-btn__state">
              {scenario.includeInitialBuild ? 'On' : 'Off'}
            </span>
          </button>
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('buildToggle')}
            aria-label="Explain initial build and integration"
          >
            ?
          </button>
        </div>

        <div className="tco-toggle-row">
          <button
            type="button"
            className={`tco-toggle-btn${includeSovereignCloud ? ' is-on' : ''}`}
            aria-pressed={includeSovereignCloud}
            onClick={onToggleSovereignCloud}
          >
            <span>Add 4th card: {loc.sovereign.name}</span>
            <span className="tco-toggle-btn__state">{includeSovereignCloud ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('sovereign')}
            aria-label="Explain sovereign cloud option"
          >
            ?
          </button>
        </div>
      </div>

      {/* Collapsed-by-default Token mix & discounts disclosure */}
      <div className="tco-disclosure">
        <button
          type="button"
          className="tco-disclosure__trigger"
          aria-expanded={showDiscounts}
          onClick={() => setShowDiscounts((prev) => !prev)}
        >
          <span>
            Token mix &amp; discounts
            <small className="tco-disclosure__summary">
              {assumptions.inputSharePct}% input · {assumptions.cachedInputSharePct}% cached ·{' '}
              {assumptions.batchSharePct}% batch · {assumptions.enterpriseDiscountPct}% enterprise
              disc
            </small>
          </span>
          <span className="tco-disclosure__chev" aria-hidden="true">
            {showDiscounts ? '▴' : '▾'}
          </span>
        </button>

        {showDiscounts && (
          <div className="tco-disclosure__body">
            <div className="tco-adv-grid">
              <label className="tco-num-field">
                <span className="tco-num-field__meta">
                  <strong>Input share of tokens</strong>
                  <small>% input vs output (0 to 100)</small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  aria-label="Input share of tokens"
                  value={assumptions.inputSharePct}
                  onChange={(e) => updateNum('inputSharePct', e.target.value, 0, 100)}
                />
              </label>

              <label className="tco-num-field">
                <span className="tco-num-field__meta">
                  <strong>Prompt cache hit rate</strong>
                  <small>% of input served from cache</small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Prompt cache hit rate"
                  value={assumptions.cachedInputSharePct}
                  onChange={(e) => updateNum('cachedInputSharePct', e.target.value, 0, 100)}
                />
              </label>

              <label className="tco-num-field">
                <span className="tco-num-field__meta">
                  <strong>Batch API share</strong>
                  <small>% async batch eligible</small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Batch API share"
                  value={assumptions.batchSharePct}
                  onChange={(e) => updateNum('batchSharePct', e.target.value, 0, 100)}
                />
              </label>

              <label className="tco-num-field">
                <span className="tco-num-field__meta">
                  <strong>Enterprise / PTU discount</strong>
                  <small>% off list prices (0 to 90)</small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  step={1}
                  aria-label="Enterprise volume discount"
                  value={assumptions.enterpriseDiscountPct}
                  onChange={(e) => updateNum('enterpriseDiscountPct', e.target.value, 0, 90)}
                />
              </label>

              <label className="tco-num-field">
                <span className="tco-num-field__meta">
                  <strong>Regional premium</strong>
                  <small>% surcharge on {prov.short}</small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={1}
                  aria-label="Regional processing premium"
                  value={assumptions.regionalPremiumPct}
                  onChange={(e) => updateNum('regionalPremiumPct', e.target.value, 0, 50)}
                />
              </label>

              <label className="tco-num-field">
                <span className="tco-num-field__meta">
                  <strong>Sovereign premium</strong>
                  <small>% over open-weight list price</small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Sovereign cloud premium"
                  value={assumptions.sovereignPremiumPct}
                  onChange={(e) => updateNum('sovereignPremiumPct', e.target.value, 0, 100)}
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Step Footer */}
      <div className="tco-step-footer">
        <button type="button" className="tco-btn tco-btn--ghost" onClick={onBack}>
          ← Back
        </button>
        <div className="tco-step-footer__right">
          <button type="button" className="tco-link-btn" onClick={onSkipToResults}>
            Skip to Results
          </button>
          <button type="button" className="tco-btn tco-btn--primary" onClick={onNext}>
            Next: Assumptions (Optional) →
          </button>
        </div>
      </div>
    </section>
  );
}
