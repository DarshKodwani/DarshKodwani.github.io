import { useState } from 'react';
import { formatCompactNumber, formatPercent } from '../engine/calculator';
import { COMPLEXITY_PRESETS, TIERS } from '../engine/defaults';
import type { ScenarioInputs, TcoEvaluation } from '../engine/types';

interface StepWorkloadProps {
  scenario: ScenarioInputs;
  evaluation: TcoEvaluation;
  currencyChoices: string[];
  localCurrency: string;
  onUpdateScenario: (patch: Partial<ScenarioInputs>) => void;
  onChangeCurrency: (currency: string) => void;
  onNext: () => void;
  onSkipToResults: () => void;
  onJumpToAssumptions: () => void;
  onHelp: (key: string) => void;
}

export function StepWorkload({
  scenario,
  evaluation,
  currencyChoices,
  localCurrency,
  onUpdateScenario,
  onChangeCurrency,
  onNext,
  onSkipToResults,
  onJumpToAssumptions,
  onHelp,
}: StepWorkloadProps) {
  const [showGrowth, setShowGrowth] = useState(false);

  const hardPromptPct = formatPercent(
    evaluation.volume.conversationShares[2] + evaluation.volume.conversationShares[3],
  );
  const hardTokenPct = formatPercent(
    evaluation.volume.tokenShares[2] + evaluation.volume.tokenShares[3],
  );

  return (
    <section className="tco-step-card" aria-labelledby="step1-heading">
      <div className="tco-step-card__head">
        <div>
          <span className="tco-kicker">Step 1 of 4</span>
          <h2 id="step1-heading">Workload</h2>
        </div>
        <span className="tco-step-card__stat">
          {formatCompactNumber(evaluation.volume.steadyAnnualTokens)} tokens / yr
        </span>
      </div>

      {/* Scenario presets */}
      <div className="tco-block">
        <div className="tco-field-label-row">
          <span className="tco-field-label">Task complexity profile</span>
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('complexity')}
            aria-label="Explain task complexity profile"
          >
            ?
          </button>
        </div>

        <div className="tco-preset-row" role="group" aria-label="Workload complexity preset">
          {COMPLEXITY_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`tco-seg-btn${scenario.preset === p.id ? ' is-active' : ''}`}
              aria-pressed={scenario.preset === p.id}
              onClick={() => {
                if (p.mix) {
                  onUpdateScenario({
                    preset: p.id,
                    mix: [...p.mix] as [number, number, number, number],
                  });
                } else {
                  onUpdateScenario({ preset: 'custom' });
                  onJumpToAssumptions();
                }
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="tco-mix-compact">
          <div className="tco-mix-bar" aria-label="Token share by complexity tier">
            {evaluation.volume.tokenShares.map((share, idx) => (
              <span
                key={TIERS[idx].name}
                style={{
                  width: `${share * 100}%`,
                  backgroundColor: `var(${TIERS[idx].colorVar})`,
                }}
              />
            ))}
          </div>
          <span className="tco-mix-compact__note">
            Hard &amp; agentic tasks: <strong>{hardPromptPct}</strong> of prompts →{' '}
            <strong>{hardTokenPct}</strong> of tokens
          </span>
        </div>
      </div>

      {/* Core 4 controls */}
      <div className="tco-core-grid">
        <div className="tco-field">
          <label htmlFor="sel-currency">Currency</label>
          <select
            id="sel-currency"
            value={evaluation.currency.code}
            onChange={(e) => onChangeCurrency(e.target.value)}
          >
            {currencyChoices.map((code) => (
              <option key={code} value={code}>
                {code}
                {code === localCurrency ? ' (local)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="tco-field">
          <label>
            Time horizon{' '}
            <button
              type="button"
              className="tco-q tco-q--sm"
              onClick={() => onHelp('horizon')}
              aria-label="Explain time horizon"
            >
              ?
            </button>
          </label>
          <div className="tco-seg-grid tco-seg-grid--four" role="group" aria-label="Time horizon">
            {([12, 24, 36, 60] as const).map((mo) => (
              <button
                key={mo}
                type="button"
                className={`tco-seg-btn${scenario.horizonMonths === mo ? ' is-active' : ''}`}
                aria-pressed={scenario.horizonMonths === mo}
                onClick={() => onUpdateScenario({ horizonMonths: mo })}
              >
                {mo === 12 ? '1 yr' : `${mo / 12} yrs`}
              </button>
            ))}
          </div>
        </div>

        <div className="tco-slider-card">
          <label className="tco-range-label" htmlFor="input-users">
            <span className="tco-inline-label">
              Active users
              <button
                type="button"
                className="tco-q tco-q--sm"
                onClick={() => onHelp('users')}
                aria-label="Explain active users"
              >
                ?
              </button>
            </span>
            <output className="tco-big-num">{scenario.users.toLocaleString('en-GB')}</output>
          </label>
          <input
            id="input-users"
            type="range"
            min={50}
            max={10000}
            step={50}
            value={scenario.users}
            onChange={(e) => onUpdateScenario({ users: Number(e.target.value) })}
          />
          <div className="tco-range-scale">
            <span>50</span>
            <span>2,500</span>
            <span>5,000</span>
            <span>10,000</span>
          </div>
        </div>

        <div className="tco-slider-card">
          <label className="tco-range-label" htmlFor="input-cpd">
            <span className="tco-inline-label">
              Prompts per user / day
              <button
                type="button"
                className="tco-q tco-q--sm"
                onClick={() => onHelp('cpd')}
                aria-label="Explain prompts per user per day"
              >
                ?
              </button>
            </span>
            <output className="tco-big-num">{scenario.conversationsPerDay}</output>
          </label>
          <input
            id="input-cpd"
            type="range"
            min={1}
            max={40}
            step={1}
            value={scenario.conversationsPerDay}
            onChange={(e) => onUpdateScenario({ conversationsPerDay: Number(e.target.value) })}
          />
          <div className="tco-range-scale">
            <span>1</span>
            <span>6 typical</span>
            <span>20 heavy</span>
            <span>40</span>
          </div>
        </div>
      </div>

      {/* Collapsed-by-default Growth & adoption ramp disclosure */}
      <div className="tco-disclosure">
        <button
          type="button"
          className="tco-disclosure__trigger"
          aria-expanded={showGrowth}
          onClick={() => setShowGrowth((prev) => !prev)}
        >
          <span>
            Growth &amp; adoption ramp
            <small className="tco-disclosure__summary">
              {scenario.adoptionMode === 'ramp' ? 'Year-1 ramp' : '100% Day 1'} · +
              {scenario.annualGrowthPct}%/yr
            </small>
          </span>
          <span className="tco-disclosure__chev" aria-hidden="true">
            {showGrowth ? '▴' : '▾'}
          </span>
        </button>

        {showGrowth && (
          <div className="tco-disclosure__body">
            <div className="tco-core-grid">
              <div className="tco-field">
                <label htmlFor="sel-adoption">Year-1 adoption ramp</label>
                <select
                  id="sel-adoption"
                  value={scenario.adoptionMode}
                  onChange={(e) =>
                    onUpdateScenario({
                      adoptionMode: e.target.value as ScenarioInputs['adoptionMode'],
                    })
                  }
                >
                  <option value="ramp">Realistic Year-1 ramp (25% → 100%)</option>
                  <option value="immediate">Immediate full volume (100% Day 1)</option>
                </select>
              </div>

              <div className="tco-field">
                <label htmlFor="input-growth">
                  Annual usage growth: <strong>+{scenario.annualGrowthPct}% / yr</strong>
                </label>
                <input
                  id="input-growth"
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={scenario.annualGrowthPct}
                  onChange={(e) => onUpdateScenario({ annualGrowthPct: Number(e.target.value) })}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Step Footer */}
      <div className="tco-step-footer">
        <button type="button" className="tco-link-btn" onClick={onSkipToResults}>
          Skip straight to Results
        </button>
        <button type="button" className="tco-btn tco-btn--primary" onClick={onNext}>
          Next: Model &amp; hosting →
        </button>
      </div>
    </section>
  );
}
