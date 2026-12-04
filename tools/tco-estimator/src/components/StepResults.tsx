import { useState } from 'react';
import { CLOUD_PROVIDERS, LOCATIONS } from '../data/locations';
import {
  buildCsvExport,
  buildTextSummary,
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
  OPTION_COLOR,
  OPTION_DISPLAY_LABEL,
  SensitivityChart,
} from './Charts';

type AnalysisTabId = 'cashflow' | 'breakdown' | 'models' | 'sensitivity';

interface StepResultsProps {
  scenario: ScenarioInputs;
  assumptions: AdvancedAssumptions;
  snapshot: PricingSnapshot;
  evaluation: TcoEvaluation;
  visibleOptionIds: DeploymentOptionId[];
  winnerId: DeploymentOptionId;
  onSelectModel: (modelId: string) => void;
  onBack: () => void;
  onReset: () => void;
  onHelp: (key: string) => void;
}

export function StepResults({
  scenario,
  assumptions,
  snapshot,
  evaluation,
  visibleOptionIds,
  winnerId,
  onSelectModel,
  onBack,
  onReset,
  onHelp,
}: StepResultsProps) {
  const [analysisTab, setAnalysisTab] = useState<AnalysisTabId>('cashflow');
  const [chartMode, setChartMode] = useState<'cashflow' | 'breakeven'>('cashflow');
  const [breakdownView, setBreakdownView] = useState<'layers' | 'lines' | 'tradeoffs'>('layers');
  const [feedback, setFeedback] = useState<string | null>(null);

  const sym = evaluation.currency.symbol;
  const loc = LOCATIONS[scenario.location];
  const prov = CLOUD_PROVIDERS[scenario.provider];
  const years = scenario.horizonMonths / 12;
  const winnerOpt = evaluation.options[winnerId];
  const winnerLabel = OPTION_DISPLAY_LABEL[winnerId].title;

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
      results: visibleOptionIds.map((id) => {
        const o = evaluation.options[id];
        return {
          id: o.id,
          name: OPTION_DISPLAY_LABEL[id].title,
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
    ...visibleOptionIds.map((id) => evaluation.options[id].total),
    1,
  );

  const be = evaluation.breakEven;
  const verdictSuffix =
    winnerId === 'onprem'
      ? 'Owning GPUs beats cloud at this volume.'
      : be.sustainedMultiplier !== null && be.sustainedMultiplier > 1
        ? `On-prem breaks even around ${be.sustainedMultiplier.toFixed(1)}x this volume.`
        : 'On-prem does not pay off at realistic usage multiples.';

  const region = loc.regions[scenario.provider];
  const isUs = scenario.location === 'us';
  const mainTier = evaluation.resolvedMainModel.tier;
  const levelLabel = { g: 'Strong', m: 'Partial', r: 'Weak' };

  const sovereigntyRows: Array<{
    question: string;
    cells: Record<DeploymentOptionId, { level: 'g' | 'm' | 'r'; text: string }>;
  }> = [
    {
      question: 'Where data is processed',
      cells: {
        cloud: { level: region.inCountry ? 'g' : 'm', text: region.name },
        sovereign: {
          level: loc.sovereign.inCountry ? 'g' : 'm',
          text: `${loc.sovereign.name}${loc.sovereign.inCountry ? `, in ${loc.name}` : ''}`,
        },
        hybrid: {
          level: 'g',
          text: `Sensitive data in ${loc.name}; redacted prompts to ${region.name.split(' (')[0]}`,
        },
        onprem: { level: 'g', text: `${loc.name}, your own data centres` },
      },
    },
    {
      question: 'Reach of foreign law',
      cells: {
        cloud: isUs
          ? { level: 'g', text: 'US provider under US law' }
          : { level: 'r', text: 'Partly exposed via US parent company' },
        sovereign: { level: 'g', text: 'Strong: locally operated' },
        hybrid: { level: 'm', text: 'Partial: only redacted prompts leave' },
        onprem: { level: 'g', text: 'Full local legal control' },
      },
    },
    {
      question: 'Quality on hard tasks',
      cells: {
        cloud: {
          level:
            mainTier === 'flagship' || mainTier === 'reasoning' || mainTier === 'balanced'
              ? 'g'
              : 'm',
          text: evaluation.resolvedMainModel.name,
        },
        sovereign: {
          level: loc.sovereign.usesCommercialModels ? 'g' : 'm',
          text: loc.sovereign.usesCommercialModels
            ? `${evaluation.resolvedSovModel.name} (GovCloud)`
            : `${evaluation.resolvedSovModel.name} (narrower catalogue)`,
        },
        hybrid: { level: 'm', text: `${evaluation.resolvedMainModel.name} with redaction loss` },
        onprem: { level: 'r', text: 'Open-weight lags frontier on hard work' },
      },
    },
    {
      question: 'Time to first production use case',
      cells: {
        cloud: { level: 'g', text: '4 to 8 weeks' },
        sovereign: { level: 'm', text: '2 to 4 months' },
        hybrid: { level: 'm', text: '3 to 6 months' },
        onprem: { level: 'r', text: '6 to 12 months' },
      },
    },
  ];

  return (
    <section className="tco-results-stage" aria-labelledby="step4-heading">
      {/* Compact Results Header + Verdict */}
      <div className="tco-results-head">
        <div>
          <span className="tco-kicker">
            Step 4 of 4 · {years}-year estimate ({loc.name}, {evaluation.currency.code})
          </span>
          <h2 id="step4-heading">
            {winnerLabel} is lowest at {formatMoney(winnerOpt.total, sym)}
          </h2>
          <p className="tco-results-sub">
            {verdictSuffix}{' '}
            <button
              type="button"
              className="tco-q tco-q--sm"
              onClick={() => onHelp('result')}
              aria-label="Explain this result"
            >
              ?
            </button>
          </p>
        </div>
      </div>

      {/* Top Row: 3 Option Comparison Cards (or 4 when Sovereign Cloud is toggled on) */}
      <div
        className={`tco-cards-grid${visibleOptionIds.length === 3 ? ' tco-cards-grid--three' : ''}`}
      >
        {visibleOptionIds.map((id) => {
          const opt = evaluation.options[id];
          const isBest = id === winnerId;
          const display = OPTION_DISPLAY_LABEL[id];
          const subtitle =
            id === 'cloud'
              ? `${prov.short} · ${evaluation.resolvedMainModel.name}`
              : id === 'hybrid'
                ? `Local RAG & redaction + ${prov.short}`
                : id === 'onprem'
                  ? `${opt.gpuNodes} GPU servers · ${opt.fte.toFixed(1)} FTE`
                  : loc.sovereign.name;

          return (
            <article
              key={id}
              className={`tco-opt-card${isBest ? ' is-best' : ''}`}
              style={{ '--opt-accent': OPTION_COLOR[id] } as React.CSSProperties}
            >
              <div className="tco-opt-card__top">
                <div>
                  <h3>{display.title}</h3>
                  <span className="tco-opt-card__sub">{subtitle}</span>
                </div>
                <div className="tco-opt-card__badges">
                  {isBest && <span className="tco-pill tco-pill--best">Lowest TCO</span>}
                  <button
                    type="button"
                    className="tco-q tco-q--sm"
                    onClick={() => onHelp(id)}
                    aria-label={`Explain ${display.title}`}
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
                  <span>Per 1k prompts</span>
                  <strong>{formatMoneyExact(opt.costPer1kConversations, sym)}</strong>
                </div>
                <div>
                  <span>Day-1 upfront</span>
                  <strong>{formatMoney(opt.dayOneUpfront, sym)}</strong>
                </div>
                <div>
                  <span>Annual run</span>
                  <strong>{formatMoney(opt.annualizedRunRate, sym)}/yr</strong>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Single Tabbed Analysis Panel (ONE view shown at a time) */}
      <div className="tco-analysis-card">
        <div className="tco-analysis-tabs" role="tablist" aria-label="Analysis views">
          {(
            [
              ['cashflow', 'Cashflow & Break-Even'],
              ['breakdown', 'Cost Breakdown'],
              ['models', 'Model Comparison'],
              ['sensitivity', 'Sensitivity'],
            ] as Array<[AnalysisTabId, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={analysisTab === id}
              className={`tco-subtab${analysisTab === id ? ' is-active' : ''}`}
              onClick={() => setAnalysisTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab 1: Cashflow & Break-Even */}
        {analysisTab === 'cashflow' && (
          <div className="tco-analysis-body" role="tabpanel" aria-label="Cashflow and Break-Even">
            <div className="tco-analysis-bar">
              <div className="tco-seg-inline" role="group" aria-label="Chart type">
                <button
                  type="button"
                  className={chartMode === 'cashflow' ? 'is-active' : ''}
                  aria-pressed={chartMode === 'cashflow'}
                  onClick={() => setChartMode('cashflow')}
                >
                  Cumulative Cashflow
                </button>
                <button
                  type="button"
                  className={chartMode === 'breakeven' ? 'is-active' : ''}
                  aria-pressed={chartMode === 'breakeven'}
                  onClick={() => setChartMode('breakeven')}
                >
                  Volume Break-Even
                </button>
              </div>
              <button
                type="button"
                className="tco-q tco-q--sm"
                onClick={() => onHelp(chartMode === 'cashflow' ? 'cashflow' : 'breakeven')}
                aria-label="Explain chart"
              >
                ?
              </button>
            </div>

            {chartMode === 'cashflow' ? (
              <CumulativeCashflowChart
                evaluation={evaluation}
                horizonMonths={scenario.horizonMonths}
                optionIds={visibleOptionIds}
              />
            ) : (
              <BreakEvenChart
                scenario={scenario}
                assumptions={assumptions}
                snapshot={snapshot}
                evaluation={evaluation}
                optionIds={visibleOptionIds}
              />
            )}

            <div className="tco-chart-footnote">
              <span>
                Steady volume: <strong>{formatCompactNumber(evaluation.volume.steadyAnnualConversations)}</strong> prompts/yr ({formatCompactNumber(evaluation.volume.steadyAnnualTokens)} tokens)
              </span>
              <span>
                Blended cloud rate:{' '}
                <strong>{formatMoneyExact(evaluation.options.cloud.blendedLocalPer1MTokens, sym)}/1M</strong>
              </span>
              <span>
                First-pass accuracy: <strong>{formatPercent(evaluation.options.cloud.firstPassSuccessRate)}</strong> cloud vs{' '}
                <strong>{formatPercent(evaluation.options.onprem.firstPassSuccessRate)}</strong> on-prem
              </span>
            </div>
          </div>
        )}

        {/* Tab 2: Cost Breakdown */}
        {analysisTab === 'breakdown' && (
          <div className="tco-analysis-body" role="tabpanel" aria-label="Cost Breakdown">
            <div className="tco-analysis-bar">
              <div className="tco-seg-inline" role="group" aria-label="Breakdown detail">
                <button
                  type="button"
                  className={breakdownView === 'layers' ? 'is-active' : ''}
                  onClick={() => setBreakdownView('layers')}
                >
                  Cost Layers &amp; Build vs Run
                </button>
                <button
                  type="button"
                  className={breakdownView === 'lines' ? 'is-active' : ''}
                  onClick={() => setBreakdownView('lines')}
                >
                  Line-Item Table
                </button>
                <button
                  type="button"
                  className={breakdownView === 'tradeoffs' ? 'is-active' : ''}
                  onClick={() => setBreakdownView('tradeoffs')}
                >
                  Sovereignty Trade-Offs
                </button>
              </div>
              <button
                type="button"
                className="tco-q tco-q--sm"
                onClick={() => onHelp('upfront')}
                aria-label="Explain cost breakdown"
              >
                ?
              </button>
            </div>

            {breakdownView === 'layers' && (
              <div className="tco-breakdown-split">
                <div>
                  <h3 className="tco-mini-heading">Spend by cost layer ({years}-yr total)</h3>
                  <div className="tco-bars">
                    {visibleOptionIds.map((id) => {
                      const opt = evaluation.options[id];
                      return (
                        <div key={id} className="tco-bar-row">
                          <span className="tco-bar-row__name">{OPTION_DISPLAY_LABEL[id].short}</span>
                          <div
                            className="tco-bar-track"
                            role="img"
                            aria-label={`${OPTION_DISPLAY_LABEL[id].title} cost breakdown totalling ${formatMoney(opt.total, sym)}`}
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
                            backgroundColor:
                              layer.id === 'q' ? undefined : `var(${layer.colorVar})`,
                          }}
                        />
                        {layer.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="tco-build-run-box">
                  <h3 className="tco-mini-heading">Build &amp; Capex vs Recurring Run</h3>
                  <table className="tco-table tco-table--compact">
                    <thead>
                      <tr>
                        <th>Option</th>
                        <th>Day-1 upfront</th>
                        <th>Refresh</th>
                        <th>Recurring ({years}y)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleOptionIds.map((id) => {
                        const opt = evaluation.options[id];
                        return (
                          <tr key={id}>
                            <td>
                              <strong>{OPTION_DISPLAY_LABEL[id].short}</strong>
                            </td>
                            <td>{formatMoney(opt.dayOneUpfront, sym)}</td>
                            <td>{opt.refreshCapex > 0 ? formatMoney(opt.refreshCapex, sym) : '–'}</td>
                            <td>{formatMoney(opt.totalRecurring, sym)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {breakdownView === 'lines' && (
              <div className="tco-table-scroll">
                <table className="tco-table tco-table--detail">
                  <thead>
                    <tr>
                      <th>Cost line ({evaluation.currency.code})</th>
                      {visibleOptionIds.map((id) => (
                        <th key={id}>{OPTION_DISPLAY_LABEL[id].short}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {COST_LAYERS.map((layer) => {
                      if (layer.id === 'q' && !scenario.countReworkCost) return null;
                      if (layer.id === 'build' && !scenario.includeInitialBuild) return null;

                      const keys: Array<{ key: string; name: string }> = [];
                      for (const id of visibleOptionIds) {
                        for (const item of evaluation.options[id].items) {
                          if (item.layer === layer.id && !keys.some((k) => k.key === item.key)) {
                            keys.push({ key: item.key, name: item.name });
                          }
                        }
                      }
                      if (keys.length === 0) return null;

                      return (
                        <LayerGroup
                          key={layer.id}
                          layerLabel={layer.label}
                          layerId={layer.id}
                          keys={keys}
                          optionIds={visibleOptionIds}
                          evaluation={evaluation}
                          sym={sym}
                          onHelp={onHelp}
                        />
                      );
                    })}

                    <tr className="tco-row-total">
                      <td>Total {years}-year TCO</td>
                      {visibleOptionIds.map((id) => (
                        <td key={id}>{formatMoney(evaluation.options[id].total, sym)}</td>
                      ))}
                    </tr>
                    <tr>
                      <td>Per 1,000 first-pass AI successes</td>
                      {visibleOptionIds.map((id) => (
                        <td key={id}>
                          {formatMoneyExact(evaluation.options[id].costPer1kFirstPassSuccesses, sym)}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {breakdownView === 'tradeoffs' && (
              <div className="tco-table-scroll">
                <table className="tco-table tco-table--sov">
                  <thead>
                    <tr>
                      <th>Trade-off</th>
                      {visibleOptionIds.map((id) => (
                        <th key={id}>{OPTION_DISPLAY_LABEL[id].title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sovereigntyRows.map((row) => (
                      <tr key={row.question}>
                        <td className="tco-sov-q">{row.question}</td>
                        {visibleOptionIds.map((id) => {
                          const cell = row.cells[id];
                          return (
                            <td key={id}>
                              <span className={`tco-rating tco-rating--${cell.level}`}>
                                {levelLabel[cell.level]}
                              </span>
                              <div className="tco-sov-text">{cell.text}</div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Model Comparison */}
        {analysisTab === 'models' && (
          <div className="tco-analysis-body" role="tabpanel" aria-label="Model Comparison">
            <div className="tco-analysis-bar">
              <p className="tco-muted" style={{ margin: 0 }}>
                Models hosted on <strong>{prov.name}</strong>. Click any row to switch your active
                model.
              </p>
              <button
                type="button"
                className="tco-q tco-q--sm"
                onClick={() => onHelp('modelCompare')}
                aria-label="Explain model comparison"
              >
                ?
              </button>
            </div>
            <div className="tco-table-scroll">
              <table className="tco-table tco-table--compact">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Tier</th>
                    <th>Blended / 1M</th>
                    <th>API fees</th>
                    <th>Rework</th>
                    <th>Cloud API TCO</th>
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
        )}

        {/* Tab 4: Sensitivity */}
        {analysisTab === 'sensitivity' && (
          <div className="tco-analysis-body" role="tabpanel" aria-label="Sensitivity Analysis">
            <div className="tco-analysis-bar">
              <span className="tco-mini-heading" style={{ margin: 0 }}>
                Top cost drivers
              </span>
              <button
                type="button"
                className="tco-q tco-q--sm"
                onClick={() => onHelp('sensitivity')}
                aria-label="Explain sensitivity analysis"
              >
                ?
              </button>
            </div>
            <SensitivityChart
              items={evaluation.sensitivity}
              symbol={sym}
              targetName={winnerLabel}
            />
          </div>
        )}
      </div>

      {/* Compact Export Toolbar + Back */}
      <div className="tco-export-footer">
        <button type="button" className="tco-btn tco-btn--ghost" onClick={onBack}>
          ← Edit assumptions
        </button>

        <div className="tco-export-bar">
          <button type="button" className="tco-btn tco-btn--sm" onClick={handleCopySummary}>
            Copy summary
          </button>
          <button type="button" className="tco-btn tco-btn--sm" onClick={handleCopyLink}>
            Copy link
          </button>
          <button type="button" className="tco-btn tco-btn--sm" onClick={handleExportCsv}>
            CSV
          </button>
          <button type="button" className="tco-btn tco-btn--sm" onClick={handleExportJson}>
            JSON
          </button>
          <button type="button" className="tco-btn tco-btn--sm" onClick={() => window.print()}>
            Print / PDF
          </button>
          <button type="button" className="tco-btn tco-btn--sm tco-btn--ghost" onClick={onReset}>
            Reset
          </button>
          {feedback && (
            <span className="tco-toast" role="status">
              {feedback}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function LayerGroup({
  layerLabel,
  layerId,
  keys,
  optionIds,
  evaluation,
  sym,
  onHelp,
}: {
  layerLabel: string;
  layerId: keyof TcoEvaluation['options']['cloud']['layerTotals'];
  keys: Array<{ key: string; name: string }>;
  optionIds: DeploymentOptionId[];
  evaluation: TcoEvaluation;
  sym: string;
  onHelp: (key: string) => void;
}) {
  return (
    <>
      <tr className="tco-row-layer">
        <td>{layerLabel}</td>
        {optionIds.map((id) => (
          <td key={id}>{formatMoney(evaluation.options[id].layerTotals[layerId], sym)}</td>
        ))}
      </tr>
      {keys.map(({ key, name }) => (
        <tr key={key}>
          <td>
            <button type="button" className="tco-line-help" onClick={() => onHelp(key)}>
              <span>{name}</span>
              <span className="tco-q tco-q--inline" aria-hidden="true">
                ?
              </span>
            </button>
          </td>
          {optionIds.map((id) => {
            const found = evaluation.options[id].items.find((i) => i.key === key);
            return (
              <td key={id} className={found ? '' : 'tco-dash'}>
                {found ? formatMoney(found.total, sym) : '–'}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
