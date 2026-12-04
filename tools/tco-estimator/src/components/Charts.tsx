import { useMemo } from 'react';
import {
  calculateOption,
  formatCompactNumber,
  formatMoney,
} from '../engine/calculator';
import type {
  AdvancedAssumptions,
  DeploymentOptionId,
  PricingSnapshot,
  ScenarioInputs,
  SensitivityItem,
  TcoEvaluation,
} from '../engine/types';

export const OPTION_COLOR: Record<DeploymentOptionId, string> = {
  cloud: 'var(--opt-cloud)',
  sovereign: 'var(--opt-sovereign)',
  hybrid: 'var(--opt-hybrid)',
  onprem: 'var(--opt-onprem)',
};

export const OPTION_DISPLAY_LABEL: Record<DeploymentOptionId, { title: string; short: string }> = {
  cloud: { title: 'Cloud API', short: 'Cloud API' },
  hybrid: { title: 'Hybrid Cloud', short: 'Hybrid' },
  onprem: { title: 'Sovereign On-Premises', short: 'On-Prem' },
  sovereign: { title: 'Sovereign Cloud', short: 'Sovereign' },
};

function computeNiceStep(ymax: number): number {
  if (ymax <= 0 || !Number.isFinite(ymax)) return 1000;
  const exp = Math.floor(Math.log10(ymax / 4));
  const base = 10 ** exp;
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (ymax / (m * base) <= 6) return m * base;
  }
  return ymax / 5;
}

interface BreakEvenChartProps {
  scenario: ScenarioInputs;
  assumptions: AdvancedAssumptions;
  snapshot: PricingSnapshot;
  evaluation: TcoEvaluation;
  optionIds: DeploymentOptionId[];
}

export function BreakEvenChart({
  scenario,
  assumptions,
  snapshot,
  evaluation,
  optionIds,
}: BreakEvenChartProps) {
  const chartData = useMemo(() => {
    const be = evaluation.breakEven.sustainedMultiplier;
    const kMin = Math.min(0.25, be ? be / 3 : 0.25);
    const kMax = Math.min(300, Math.max(10, be ? be * 2.5 : 10));
    const steps = 80;

    const series: Record<DeploymentOptionId, Array<[number, number]>> = {
      cloud: [],
      sovereign: [],
      hybrid: [],
      onprem: [],
    };
    let yMax = 0;

    for (let i = 0; i <= steps; i++) {
      const k = kMin * Math.pow(kMax / kMin, i / steps);
      for (const id of optionIds) {
        const tot = calculateOption(id, scenario, assumptions, snapshot, k).total;
        series[id].push([k, tot]);
        if (tot > yMax) yMax = tot;
      }
    }

    // Add headroom so top curve never crowds top labels
    const paddedMax = yMax * 1.12;
    const step = computeNiceStep(paddedMax);
    const yCeil = Math.ceil(paddedMax / step) * step;

    const baseTok = Math.max(1, evaluation.volume.steadyAnnualTokens);
    const xTicks: Array<{ k: number; tokens: number }> = [];
    for (let e = 6; e <= 15; e++) {
      for (const mult of [1, 2, 5]) {
        const tok = mult * 10 ** e;
        const k = tok / baseTok;
        if (k >= kMin && k <= kMax) {
          xTicks.push({ k, tokens: tok });
        }
      }
    }

    const beVal =
      be && be >= kMin && be <= kMax
        ? calculateOption('onprem', scenario, assumptions, snapshot, be).total
        : null;

    return { kMin, kMax, series, step, yCeil, xTicks, be, beVal };
  }, [scenario, assumptions, snapshot, evaluation, optionIds]);

  const W = 760;
  const H = 330;
  const ml = 82;
  const mr = 98;
  const mt = 28;
  const mb = 46;

  const xPos = (k: number) =>
    ml + (Math.log(k / chartData.kMin) / Math.log(chartData.kMax / chartData.kMin)) * (W - ml - mr);
  const yPos = (val: number) => mt + (1 - val / Math.max(1, chartData.yCeil)) * (H - mt - mb);
  const sym = evaluation.currency.symbol;

  const yTicks: number[] = [];
  for (let v = 0; v <= chartData.yCeil + 1; v += chartData.step) {
    yTicks.push(v);
  }

  const endLabels = optionIds
    .map((id) => {
      const pts = chartData.series[id];
      const last = pts[pts.length - 1];
      return { id, label: OPTION_DISPLAY_LABEL[id].short, y: yPos(last[1]) };
    })
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 18) {
      endLabels[i].y = endLabels[i - 1].y + 18;
    }
  }

  return (
    <div className="tco-chart-wrap">
      <div className="tco-legend">
        {optionIds.map((id) => (
          <span key={id} className="tco-legend__item">
            <i style={{ background: OPTION_COLOR[id] }} />
            {OPTION_DISPLAY_LABEL[id].title}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="tco-svg-chart"
        role="img"
        aria-label="Total cost of ownership across deployment options as annual token volume grows"
      >
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={ml} x2={W - mr} y1={yPos(v)} y2={yPos(v)} className="tco-gridline" />
            <text x={ml - 10} y={yPos(v) + 4} textAnchor="end" className="tco-axis-text">
              {formatMoney(v, sym)}
            </text>
          </g>
        ))}

        {chartData.xTicks
          .filter((_, idx, arr) => arr.length <= 7 || idx % 2 === 0)
          .map(({ k, tokens }) => (
            <g key={tokens}>
              <line
                x1={xPos(k)}
                x2={xPos(k)}
                y1={H - mb}
                y2={H - mb + 5}
                className="tco-axis-tick"
              />
              <text
                x={xPos(k)}
                y={H - mb + 20}
                textAnchor="middle"
                className="tco-axis-text"
              >
                {formatCompactNumber(tokens).replace(/\s+/g, '')}
              </text>
            </g>
          ))}

        <text x={W - mr} y={H - 6} textAnchor="end" className="tco-axis-caption">
          Steady-state tokens per year (log scale)
        </text>

        <line x1={xPos(1)} x2={xPos(1)} y1={mt} y2={H - mb} className="tco-today-line" />
        <text x={xPos(1) + 6} y={mt - 8} className="tco-today-label">
          Today (1x)
        </text>

        {optionIds.map((id) => {
          const d = chartData.series[id]
            .map(([k, v], i) => `${i === 0 ? 'M' : 'L'}${xPos(k).toFixed(1)},${yPos(v).toFixed(1)}`)
            .join(' ');
          return (
            <g key={id}>
              <path
                d={d}
                fill="none"
                stroke={OPTION_COLOR[id]}
                strokeWidth={id === 'onprem' ? 3.2 : 2.5}
                strokeLinejoin="round"
              />
              <circle
                cx={xPos(1)}
                cy={yPos(evaluation.options[id].total)}
                r={4.2}
                fill={OPTION_COLOR[id]}
                className="tco-point-ring"
              />
            </g>
          );
        })}

        {endLabels.map((lbl) => (
          <text
            key={lbl.id}
            x={W - mr + 10}
            y={lbl.y + 4}
            fill={OPTION_COLOR[lbl.id]}
            className="tco-series-label"
          >
            {lbl.label}
          </text>
        ))}

        {chartData.be !== null && chartData.beVal !== null && (
          <g>
            <circle
              cx={xPos(chartData.be)}
              cy={yPos(chartData.beVal)}
              r={7}
              fill="none"
              stroke="var(--opt-onprem)"
              strokeWidth={2.5}
            />
            <text
              x={xPos(chartData.be) > W * 0.55 ? xPos(chartData.be) - 12 : xPos(chartData.be) + 12}
              y={Math.max(mt + 14, yPos(chartData.beVal) - 12)}
              textAnchor={xPos(chartData.be) > W * 0.55 ? 'end' : 'start'}
              className="tco-today-label"
            >
              Break-even ~{chartData.be.toFixed(1)}x
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

interface CumulativeCashflowChartProps {
  evaluation: TcoEvaluation;
  horizonMonths: number;
  optionIds: DeploymentOptionId[];
}

export function CumulativeCashflowChart({
  evaluation,
  horizonMonths,
  optionIds,
}: CumulativeCashflowChartProps) {
  const W = 760;
  const H = 330;
  const ml = 82;
  const mr = 98;
  const mt = 28;
  const mb = 46;

  const yMaxRaw = Math.max(...optionIds.map((id) => evaluation.options[id].total), 1);
  // Generous top headroom so curves sit well clear of top bounds
  const paddedMax = yMaxRaw * 1.12;
  const step = computeNiceStep(paddedMax);
  const yCeil = Math.ceil(paddedMax / step) * step;

  const xPos = (monthIdx: number) =>
    ml + (monthIdx / Math.max(1, horizonMonths - 1)) * (W - ml - mr);
  const yPos = (val: number) => mt + (1 - val / Math.max(1, yCeil)) * (H - mt - mb);
  const sym = evaluation.currency.symbol;

  const yTicks: number[] = [];
  for (let v = 0; v <= yCeil + 1; v += step) yTicks.push(v);

  const monthStep = horizonMonths <= 12 ? 3 : horizonMonths <= 36 ? 6 : 12;
  const xTicks: number[] = [1];
  for (let m = monthStep; m <= horizonMonths; m += monthStep) {
    if (!xTicks.includes(m)) xTicks.push(m);
  }

  const endLabels = optionIds
    .map((id) => ({
      id,
      label: OPTION_DISPLAY_LABEL[id].short,
      y: yPos(evaluation.options[id].total),
    }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 18) {
      endLabels[i].y = endLabels[i - 1].y + 18;
    }
  }

  return (
    <div className="tco-chart-wrap">
      <div className="tco-legend">
        {optionIds.map((id) => (
          <span key={id} className="tco-legend__item">
            <i style={{ background: OPTION_COLOR[id] }} />
            {OPTION_DISPLAY_LABEL[id].title}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="tco-svg-chart"
        role="img"
        aria-label="Cumulative spend over time for each deployment option"
      >
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={ml} x2={W - mr} y1={yPos(v)} y2={yPos(v)} className="tco-gridline" />
            <text x={ml - 10} y={yPos(v) + 4} textAnchor="end" className="tco-axis-text">
              {formatMoney(v, sym)}
            </text>
          </g>
        ))}

        {xTicks.map((m) => (
          <g key={m}>
            <line
              x1={xPos(m - 1)}
              x2={xPos(m - 1)}
              y1={H - mb}
              y2={H - mb + 5}
              className="tco-axis-tick"
            />
            <text
              x={xPos(m - 1)}
              y={H - mb + 20}
              textAnchor="middle"
              className="tco-axis-text"
            >
              M{m}
            </text>
          </g>
        ))}

        <text x={W - mr} y={H - 6} textAnchor="end" className="tco-axis-caption">
          Cumulative cash outflow (Month 1 to Month {horizonMonths})
        </text>

        {optionIds.map((id) => {
          const pts = evaluation.options[id].cumulativeSpend;
          const d = pts
            .map((v, idx) => `${idx === 0 ? 'M' : 'L'}${xPos(idx).toFixed(1)},${yPos(v).toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={id}
              d={d}
              fill="none"
              stroke={OPTION_COLOR[id]}
              strokeWidth={id === 'onprem' ? 3.2 : 2.5}
              strokeLinejoin="round"
            />
          );
        })}

        {endLabels.map((lbl) => (
          <text
            key={lbl.id}
            x={W - mr + 10}
            y={lbl.y + 4}
            fill={OPTION_COLOR[lbl.id]}
            className="tco-series-label"
          >
            {lbl.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

interface SensitivityChartProps {
  items: SensitivityItem[];
  symbol: string;
  targetName: string;
}

export function SensitivityChart({ items, symbol, targetName }: SensitivityChartProps) {
  const maxSwing = Math.max(...items.map((i) => i.maxAbsDelta), 1);

  return (
    <div className="tco-tornado" aria-label={`Sensitivity analysis for ${targetName}`}>
      <p className="tco-muted tco-tornado__sub">
        Impact on <strong>{targetName}</strong> total TCO when shifting each assumption independently.
      </p>
      <div className="tco-tornado__list">
        {items.slice(0, 6).map((item) => {
          const minDelta = Math.min(item.lowDelta, item.highDelta);
          const maxDelta = Math.max(item.lowDelta, item.highDelta);
          const leftPct = minDelta < 0 ? (Math.abs(minDelta) / maxSwing) * 50 : 0;
          const rightPct = maxDelta > 0 ? (maxDelta / maxSwing) * 50 : 0;

          return (
            <div key={item.id} className="tco-tornado__row">
              <div className="tco-tornado__meta">
                <span className="tco-tornado__label">{item.label}</span>
                <span className="tco-tornado__range">
                  {minDelta < 0 ? formatMoney(minDelta, symbol) : '+0'} /{' '}
                  {maxDelta > 0 ? `+${formatMoney(maxDelta, symbol)}` : '0'}
                </span>
              </div>
              <div className="tco-tornado__track">
                <div className="tco-tornado__half tco-tornado__half--left">
                  <div
                    className="tco-tornado__bar tco-tornado__bar--save"
                    style={{ width: `${Math.min(100, leftPct * 2)}%` }}
                    title={`${item.lowLabel}: ${formatMoney(item.lowDelta, symbol)}`}
                  />
                </div>
                <div className="tco-tornado__axis" />
                <div className="tco-tornado__half tco-tornado__half--right">
                  <div
                    className="tco-tornado__bar tco-tornado__bar--add"
                    style={{ width: `${Math.min(100, rightPct * 2)}%` }}
                    title={`${item.highLabel}: +${formatMoney(item.highDelta, symbol)}`}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
