import { useState } from 'react';
import { CLOUD_PROVIDERS, LOCATIONS } from '../data/locations';
import {
  buildCsvExport,
  buildTextSummary,
  buildVerdictText,
  formatCompactNumber,
  formatMoney,
  formatMoneyExact,
  formatPercent,
} from '../engine/calculator';
import { COST_LAYERS } from '../engine/defaults';
import type {
  AdvancedAssumptions,
  DeploymentOptionId,
  PricingSnapshot,
  ScenarioInputs,
  TcoEvaluation,
} from '../engine/types';
import { buildShareableUrl } from '../services/urlState';
import {
  BreakEvenChart,
  CumulativeCashflowChart,
  SensitivityChart,
} from './Charts';

const OPTION_COLOR_VAR: Record<DeploymentOptionId, string> = {
  cloud: 'var(--opt-cloud)',
  sovereign: 'var(--opt-sovereign)',
  hybrid: 'var(--opt-hybrid)',
  onprem: 'var(--opt-onprem)',
};

interface ResultsSectionProps {
  scenario: ScenarioInputs;
  assumptions: AdvancedAssumptions;
  snapshot: PricingSnapshot;
  evaluation: TcoEvaluation;
  onSelectModel: (modelId: string) => void;
  onReset: () => void;
  onHelp: (key: string) => void;
}

export function ResultsSection({
  scenario,
  assumptions,
  snapshot,
  evaluation,
  onSelectModel,
  onReset,
  onHelp,
}: ResultsSectionProps) {
  const [chartTab, setChartTab] = useState<'breakeven' | 'cashflow'>('breakeven');
  const [feedback, setFeedback] = useState<string | null>(null);

  const sym = evaluation.currency.symbol;
  const loc = LOCATIONS[scenario.location];
  const prov = CLOUD_PROVIDERS[scenario.provider];
  const verdict = buildVerdictText(evaluation, scenario);
  const years = scenario.horizonMonths / 12;

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2200);
  };

  const handleCopySummary = async () => {
    const text = buildTextSummary(evaluation, scenario, snapshot);
    try {
      await navigator.clipboard.writeText(text);
      flash('Summary copied');
    } catch {
      flash('Clipboard blocked');
    }
  };

  const handleCopyLink = async () => {
    const url = buildShareableUrl(scenario);
    try {
      await navigator.clipboard.writeText(url);
      flash('Shareable link copied');
    } catch {
      flash('Clipboard blocked');
    }
  };

  const downloadFile = (filename: string, mime: string, contents: string) => {
    const blob = new Blob([contents], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = buildCsvExport(evaluation, scenario);
    downloadFile(`genai-tco-${scenario.location}-${years}yr.csv`, 'text/csv;charset=utf-8', csv);
    flash('CSV downloaded');
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      scenario,
      currency: evaluation.currency,
      snapshotMeta: {
        fetchedAt: snapshot.fetchedAt,
        fxSource: snapshot.fx.source,
      },
      results: evaluation.orderedOptionIds.map((id) => {
        const o = evaluation.options[id];
        return {
          id: o.id,
          name: o.name,
          total: Math.round(o.total),
          dayOneUpfront: Math.round(o.dayOneUpfront),
          refreshCapex: Math.round(o.refreshCapex),
          annualizedRunRate: Math.round(o.annualizedRunRate),
          costPerActiveUserPerMonth: Number(o.costPerActiveUserPerMonth.toFixed(2)),
          costPer1kConversations: Number(o.costPer1kConversations.toFixed(2)),
          costPer1kFirstPassSuccesses: Number(o.costPer1kFirstPassSuccesses.toFixed(2)),
          gpuNodes: o.gpuNodes,
          fte: o.fte,
          layerTotals: o.layerTotals,
        };
      }),
    };
    downloadFile(
      `genai-tco-${scenario.location}-${years}yr.json`,
      'application/json;charset=utf-8',
      JSON.stringify(payload, null, 2),
    );
    flash('JSON downloaded');
  };

  const maxOptionTotal = Math.max(
    ...evaluation.orderedOptionIds.map((id) => evaluation.options[id].total),
    1,
  );

  // Build sovereignty comparison rows
  const region = loc.regions[scenario.provider];
  const isUs = scenario.location === 'us';
  const mainTier = evaluation.resolvedMainModel.tier;
  const sovereigntyRows: Array<{
    question: string;
    cells: Array<{ level: 'g' | 'm' | 'r'; text: string }>;
  }> = [
    {
      question: 'Where data is processed',
      cells: [
        { level: region.inCountry ? 'g' : 'm', text: region.name },
        {
          level: loc.sovereign.inCountry ? 'g' : 'm',
          text: `${loc.sovereign.name}${loc.sovereign.inCountry ? `, in ${loc.name}` : ''}`,
        },
        {
          level: 'g',
          text: `Sensitive data in ${loc.name}; pseudonymised prompts to ${region.name.split(' (')[0]}`,
        },
        { level: 'g', text: `${loc.name}, your own data centres` },
      ],
    },
    {
      question: 'Reach of foreign law',
      cells: [
        isUs
          ? { level: 'g', text: 'US provider under US law' }
          : { level: 'r', text: 'Partly exposed via US parent company' },
        { level: 'g', text: 'Strong: locally operated infrastructure' },
        { level: 'm', text: 'Partial: only redacted prompts leave' },
        { level: 'g', text: 'Full local legal control' },
      ],
    },
    {
      question: 'Who operates it and holds keys',
      cells: [
        { level: 'm', text: 'Hyperscaler operates, you hold CMK' },
        { level: 'g', text: 'Local operator, you hold keys' },
        { level: 'm', text: 'Split operations across on-prem and cloud' },
        { level: 'g', text: 'Fully operated and controlled by you' },
      ],
    },
    {
      question: 'Quality on hard agent tasks',
      cells: [
        {
          level: mainTier === 'flagship' || mainTier === 'reasoning' || mainTier === 'balanced' ? 'g' : 'm',
          text: evaluation.resolvedMainModel.name,
        },
        {
          level: loc.sovereign.usesCommercialModels ? 'g' : 'm',
          text: loc.sovereign.usesCommercialModels
            ? `${evaluation.resolvedSovModel.name} (GovCloud)`
            : `${evaluation.resolvedSovModel.name} (narrower catalogue)`,
        },
        { level: 'm', text: `${evaluation.resolvedMainModel.name}, with redaction context loss` },
        { level: 'r', text: 'Open-weight models lag frontier on hardest work' },
      ],
    },
    {
      question: 'Time to first production use case',
      cells: [
        { level: 'g', text: '4 to 8 weeks' },
        { level: 'm', text: '2 to 4 months' },
        { level: 'm', text: '3 to 6 months' },
        { level: 'r', text: '6 to 12 months (GPU procurement & buildout)' },
      ],
    },
    {
      question: 'Concentration risk',
      cells: [
        { level: 'r', text: 'High: single hyperscaler dependency' },
        { level: 'm', text: 'Medium: smaller local operator capacity' },
        { level: 'm', text: 'Medium: cloud model plus local gateway' },
        { level: 'g', text: 'Low cloud lock-in, GPU supply risk instead' },
      ],
    },
  ];

  const levelLabel = { g: 'Strong', m: 'Partial', r: 'Weak' };

  return (
    <section className="tco-results" id="step-results">
      <div className="tco-panel">
        <div className="tco-results__head">
          <div>
            <div className="tco-kicker">Step 6 · Executive Summary</div>
            <h2>
              {years}-year TCO for {loc.name} ({evaluation.currency.code})
            </h2>
          </div>
          <div className="tco-export-bar">
            <button type="button" className="tco-btn" onClick={handleCopySummary}>
              Copy summary
            </button>
            <button type="button" className="tco-btn" onClick={handleCopyLink}>
              Copy link
            </button>
            <button type="button" className="tco-btn" onClick={handleExportCsv}>
              Export CSV
            </button>
            <button type="button" className="tco-btn" onClick={handleExportJson}>
              Export JSON
            </button>
            <button type="button" className="tco-btn" onClick={() => window.print()}>
              Print / PDF
            </button>
            <button type="button" className="tco-btn tco-btn--ghost" onClick={onReset}>
              Reset
            </button>
            {feedback && (
              <span className="tco-toast" role="status">
                {feedback}
              </span>
            )}
          </div>
        </div>

        <div className="tco-verdict">
          <p>{verdict.headline}</p>
          <button
            type="button"
            className="tco-q"
            onClick={() => onHelp('result')}
            aria-label="Explain this verdict"
          >
            ?
          </button>
        </div>

        {/* 4 Option Summary Cards */}
        <div className="tco-cards-grid">
          {evaluation.orderedOptionIds.map((id) => {
            const opt = evaluation.options[id];
            const isBest = id === evaluation.cheapestOptionId;
            return (
              <article
                key={id}
                className={`tco-opt-card${isBest ? ' is-best' : ''}`}
                style={{ '--opt-accent': OPTION_COLOR_VAR[id] } as React.CSSProperties}
              >
                <div className="tco-opt-card__top">
                  <h3>{opt.name}</h3>
                  <div className="tco-opt-card__badges">
                    {isBest && <span className="tco-pill tco-pill--best">Lowest TCO</span>}
                    <button
                      type="button"
                      className="tco-q"
                      onClick={() => onHelp(id)}
                      aria-label={`Explain ${opt.name}`}
                    >
                      ?
                    </button>
                  </div>
                </div>
                <div className="tco-opt-card__total">{formatMoney(opt.total, sym)}</div>
                <div className="tco-opt-card__metrics">
                  <div>
                    <span>Per user / month</span>
                    <strong>{formatMoneyExact(opt.costPerActiveUserPerMonth, sym)}</strong>
                  </div>
                  <div>
                    <span>Per 1k conversations</span>
                    <strong>{formatMoneyExact(opt.costPer1kConversations, sym)}</strong>
                  </div>
                  <div>
                    <span>Day-1 upfront</span>
                    <strong>{formatMoney(opt.dayOneUpfront, sym)}</strong>
                  </div>
                  <div>
                    <span>Annual run rate</span>
                    <strong>{formatMoney(opt.annualizedRunRate, sym)}/yr</strong>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Unit Economics & Workload Strip */}
        <div className="tco-unit-strip">
          <div className="tco-unit-item">
            <span>Steady annual volume</span>
            <strong>{formatCompactNumber(evaluation.volume.steadyAnnualConversations)} convs</strong>
            <small>{formatCompactNumber(evaluation.volume.steadyAnnualTokens)} tokens / yr</small>
          </div>
          <div className="tco-unit-item">
            <span>Blended cloud rate</span>
            <strong>{formatMoneyExact(evaluation.options.cloud.blendedLocalPer1MTokens, sym)} / 1M</strong>
            <small>${evaluation.options.cloud.blendedUsdPer1MTokens.toFixed(2)} USD after caching &amp; routing</small>
          </div>
          <div className="tco-unit-item">
            <span>On-prem hardware</span>
            <strong>{evaluation.options.onprem.gpuNodes} GPU servers</strong>
            <small>{evaluation.options.onprem.fte.toFixed(1)} FTE incl. HA cover</small>
          </div>
          <div className="tco-unit-item">
            <span>First-pass success</span>
            <strong>{formatPercent(evaluation.options.cloud.firstPassSuccessRate)} cloud</strong>
            <small>{formatPercent(evaluation.options.onprem.firstPassSuccessRate)} on-prem open-weight</small>
          </div>
          <button
            type="button"
            className="tco-q tco-unit-strip__q"
            onClick={() => onHelp('vol')}
            aria-label="Explain workload volume and blended token price"
          >
            ?
          </button>
        </div>

        {/* Charts Grid */}
        <div className="tco-charts-grid">
          <div className="tco-subpanel">
            <div className="tco-subpanel__head">
              <div className="tco-seg-inline" role="tablist" aria-label="Chart view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={chartTab === 'breakeven'}
                  className={chartTab === 'breakeven' ? 'is-active' : ''}
                  onClick={() => setChartTab('breakeven')}
                >
                  Volume break-even
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={chartTab === 'cashflow'}
                  className={chartTab === 'cashflow' ? 'is-active' : ''}
                  onClick={() => setChartTab('cashflow')}
                >
                  Cumulative cashflow
                </button>
              </div>
              <button
                type="button"
                className="tco-q"
                onClick={() => onHelp(chartTab === 'breakeven' ? 'breakeven' : 'cashflow')}
                aria-label="Explain chart"
              >
                ?
              </button>
            </div>

            {chartTab === 'breakeven' ? (
              <BreakEvenChart
                scenario={scenario}
                assumptions={assumptions}
                snapshot={snapshot}
                evaluation={evaluation}
              />
            ) : (
              <CumulativeCashflowChart
                evaluation={evaluation}
                horizonMonths={scenario.horizonMonths}
              />
            )}
          </div>

          <div className="tco-subpanel">
            <div className="tco-subpanel__head">
              <h3>Cost breakdown by layer</h3>
              <button
                type="button"
                className="tco-q"
                onClick={() => onHelp('tco')}
                aria-label="Explain cost layers"
              >
                ?
              </button>
            </div>
            <div className="tco-bars">
              {evaluation.orderedOptionIds.map((id) => {
                const opt = evaluation.options[id];
                return (
                  <div key={id} className="tco-bar-row">
                    <span className="tco-bar-row__name">{opt.shortName}</span>
                    <div
                      className="tco-bar-track"
                      role="img"
                      aria-label={`${opt.name} cost breakdown totalling ${formatMoney(opt.total, sym)}`}
                    >
                      {COST_LAYERS.map((layer) => {
                        const val = opt.layerTotals[layer.id];
                        if (val <= 0) return null;
                        const widthPct = (val / maxOptionTotal) * 100;
                        return (
                          <span
                            key={layer.id}
                            className={`tco-bar-seg${layer.id === 'q' ? ' is-hatch' : ''}`}
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor:
                                layer.id === 'q' ? undefined : `var(${layer.colorVar})`,
                            }}
                            title={`${layer.label}: ${formatMoney(val, sym)}`}
                          />
                        );
                      })}
                    </div>
                    <span className="tco-bar-row__val">{formatMoney(opt.total, sym)}</span>
                  </div>
                );
              })}
            </div>
            <div className="tco-layer-key">
              {COST_LAYERS.filter(
                (l) =>
                  (l.id !== 'q' || scenario.countReworkCost) &&
                  (l.id !== 'build' || scenario.includeInitialBuild),
              ).map((layer) => (
                <span key={layer.id}>
                  <i
                    className={layer.id === 'q' ? 'is-hatch' : ''}
                    style={{
                      backgroundColor: layer.id === 'q' ? undefined : `var(${layer.colorVar})`,
                    }}
                  />
                  {layer.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Model Comparison & Sensitivity Analysis */}
      <div className="tco-two-col">
        <div className="tco-panel">
          <div className="tco-subpanel__head">
            <div>
              <div className="tco-kicker">Scenario comparison</div>
              <h3>Models on {prov.name}</h3>
            </div>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('modelCompare')}
              aria-label="Explain model comparison"
            >
              ?
            </button>
          </div>
          <p className="tco-muted">
            Click any model to switch your active scenario. Totals include API fees, platform run
            costs and rework.
          </p>
          <div className="tco-table-scroll">
            <table className="tco-table tco-table--compact">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Tier</th>
                  <th>Blended / 1M</th>
                  <th>API fees</th>
                  <th>Rework</th>
                  <th>Cloud TCO</th>
                </tr>
              </thead>
              <tbody>
                {evaluation.modelComparison.map((row) => (
                  <tr
                    key={row.model.id}
                    className={row.isSelected ? 'is-selected' : 'is-clickable'}
                    onClick={() => onSelectModel(row.model.id)}
                  >
                    <td>
                      <button
                        type="button"
                        className="tco-row-select"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectModel(row.model.id);
                        }}
                      >
                        {row.model.name}
                        {row.isSelected && <span className="tco-mini-tag">Active</span>}
                      </button>
                    </td>
                    <td>
                      <span className="tco-tier-pill">{row.model.tier}</span>
                    </td>
                    <td>{formatMoneyExact(row.blendedLocalPer1MTokens, sym)}</td>
                    <td>{formatMoney(row.apiFeeTotal, sym)}</td>
                    <td>{formatMoney(row.reworkTotal, sym)}</td>
                    <td>
                      <strong>{formatMoney(row.cloudTotal, sym)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tco-panel">
          <div className="tco-subpanel__head">
            <div>
              <div className="tco-kicker">What moves the needle</div>
              <h3>Sensitivity analysis</h3>
            </div>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('sensitivity')}
              aria-label="Explain sensitivity analysis"
            >
              ?
            </button>
          </div>
          <SensitivityChart
            items={evaluation.sensitivity}
            symbol={sym}
            targetName={evaluation.options[evaluation.cheapestOptionId].name}
          />
        </div>
      </div>

      {/* Detailed Line-Item Table */}
      <div className="tco-panel">
        <div className="tco-subpanel__head">
          <div>
            <div className="tco-kicker">Full breakdown</div>
            <h3>Every cost line in {evaluation.currency.code}</h3>
          </div>
          <button
            type="button"
            className="tco-q"
            onClick={() => onHelp('upfront')}
            aria-label="Explain upfront vs recurring costs"
          >
            ?
          </button>
        </div>

        <div className="tco-table-scroll">
          <table className="tco-table tco-table--detail">
            <thead>
              <tr>
                <th>Cost line</th>
                {evaluation.orderedOptionIds.map((id) => (
                  <th key={id}>{evaluation.options[id].shortName}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COST_LAYERS.map((layer) => {
                if (layer.id === 'q' && !scenario.countReworkCost) return null;
                if (layer.id === 'build' && !scenario.includeInitialBuild) return null;

                const keys: Array<{ key: string; name: string }> = [];
                for (const id of evaluation.orderedOptionIds) {
                  for (const item of evaluation.options[id].items) {
                    if (item.layer === layer.id && !keys.some((k) => k.key === item.key)) {
                      keys.push({ key: item.key, name: item.name });
                    }
                  }
                }
                if (keys.length === 0) return null;

                return (
                  <FragmentGroup
                    key={layer.id}
                    layerLabel={layer.label}
                    keys={keys}
                    layerId={layer.id}
                    evaluation={evaluation}
                    sym={sym}
                    onHelp={onHelp}
                  />
                );
              })}

              <tr className="tco-row-total">
                <td>
                  <button
                    type="button"
                    className="tco-line-help"
                    onClick={() => onHelp('tco')}
                  >
                    <span>Total {years}-year TCO</span>
                    <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
                  </button>
                </td>
                {evaluation.orderedOptionIds.map((id) => (
                  <td key={id}>{formatMoney(evaluation.options[id].total, sym)}</td>
                ))}
              </tr>
              <tr>
                <td>
                  <button
                    type="button"
                    className="tco-line-help"
                    onClick={() => onHelp('upfront')}
                  >
                    <span>Day-1 upfront (build &amp; hardware)</span>
                    <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
                  </button>
                </td>
                {evaluation.orderedOptionIds.map((id) => (
                  <td key={id}>{formatMoney(evaluation.options[id].dayOneUpfront, sym)}</td>
                ))}
              </tr>
              {evaluation.orderedOptionIds.some((id) => evaluation.options[id].refreshCapex > 0) && (
                <tr>
                  <td>
                    <button
                      type="button"
                      className="tco-line-help"
                      onClick={() => onHelp('upfront')}
                    >
                      <span>Mid-horizon hardware refresh (net of residual)</span>
                      <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
                    </button>
                  </td>
                  {evaluation.orderedOptionIds.map((id) => (
                    <td key={id}>
                      {evaluation.options[id].refreshCapex > 0
                        ? formatMoney(evaluation.options[id].refreshCapex, sym)
                        : '–'}
                    </td>
                  ))}
                </tr>
              )}
              <tr>
                <td>
                  <button
                    type="button"
                    className="tco-line-help"
                    onClick={() => onHelp('per1k')}
                  >
                    <span>Cost per active user / month</span>
                    <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
                  </button>
                </td>
                {evaluation.orderedOptionIds.map((id) => (
                  <td key={id}>
                    {formatMoneyExact(evaluation.options[id].costPerActiveUserPerMonth, sym)}
                  </td>
                ))}
              </tr>
              <tr>
                <td>
                  <button
                    type="button"
                    className="tco-line-help"
                    onClick={() => onHelp('per1k')}
                  >
                    <span>Per 1,000 conversations</span>
                    <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
                  </button>
                </td>
                {evaluation.orderedOptionIds.map((id) => (
                  <td key={id}>
                    {formatMoneyExact(evaluation.options[id].costPer1kConversations, sym)}
                  </td>
                ))}
              </tr>
              <tr>
                <td>
                  <button
                    type="button"
                    className="tco-line-help"
                    onClick={() => onHelp('per1k')}
                  >
                    <span>Per 1,000 first-pass AI successes (incl. rework)</span>
                    <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
                  </button>
                </td>
                {evaluation.orderedOptionIds.map((id) => (
                  <td key={id}>
                    {formatMoneyExact(evaluation.options[id].costPer1kFirstPassSuccesses, sym)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Sovereignty & Governance Matrix */}
      <div className="tco-panel">
        <div className="tco-kicker">Architecture trade-offs</div>
        <h3>What you are paying for</h3>
        <div className="tco-table-scroll">
          <table className="tco-table tco-table--sov">
            <thead>
              <tr>
                <th>Question</th>
                {evaluation.orderedOptionIds.map((id) => (
                  <th key={id}>{evaluation.options[id].name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sovereigntyRows.map((row) => (
                <tr key={row.question}>
                  <td className="tco-sov-q">{row.question}</td>
                  {row.cells.map((cell, idx) => (
                    <td key={idx} data-label={evaluation.options[evaluation.orderedOptionIds[idx]].name}>
                      <span className={`tco-rating tco-rating--${cell.level}`}>
                        {levelLabel[cell.level]}
                      </span>
                      <div className="tco-sov-text">{cell.text}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function FragmentGroup({
  layerLabel,
  keys,
  layerId,
  evaluation,
  sym,
  onHelp,
}: {
  layerLabel: string;
  keys: Array<{ key: string; name: string }>;
  layerId: keyof TcoEvaluation['options']['cloud']['layerTotals'];
  evaluation: TcoEvaluation;
  sym: string;
  onHelp: (key: string) => void;
}) {
  return (
    <>
      <tr className="tco-row-layer">
        <td>{layerLabel}</td>
        {evaluation.orderedOptionIds.map((id) => (
          <td key={id}>{formatMoney(evaluation.options[id].layerTotals[layerId], sym)}</td>
        ))}
      </tr>
      {keys.map(({ key, name }) => {
        const displayName =
          key === 'staff'
            ? `Platform & MLOps team (${evaluation.orderedOptionIds
                .map((id) => evaluation.options[id].fte.toFixed(1))
                .join(' / ')} FTE)`
            : name;
        return (
          <tr key={key}>
            <td>
              <button
                type="button"
                className="tco-line-help"
                onClick={() => onHelp(key)}
              >
                <span>{displayName}</span>
                <span className="tco-q tco-q--inline" aria-hidden="true">?</span>
              </button>
            </td>
            {evaluation.orderedOptionIds.map((id) => {
              const found = evaluation.options[id].items.find((i) => i.key === key);
              return (
                <td key={id} className={found ? '' : 'tco-dash'}>
                  {found ? formatMoney(found.total, sym) : '–'}
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}
