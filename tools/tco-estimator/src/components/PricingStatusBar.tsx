import { useEffect, useState } from 'react';
import type { PricingSnapshot } from '../engine/types';
import {
  formatCooldownRemaining,
  formatRelativeAge,
  formatSnapshotTimestamp,
} from '../services/pricingApi';

export type SnapshotOrigin = 'bundled' | 'cached' | 'refreshed' | 'stale';

interface PricingStatusBarProps {
  snapshot: PricingSnapshot;
  origin: SnapshotOrigin;
  cooldownSeconds: number;
  nextRefreshAt: string | null;
  isRefreshing: boolean;
  notice: { tone: 'success' | 'info' | 'warning'; text: string } | null;
  onRefresh: () => void;
  onHelp: (key: string) => void;
}

export function PricingStatusBar({
  snapshot,
  origin,
  cooldownSeconds,
  nextRefreshAt,
  isRefreshing,
  notice,
  onRefresh,
  onHelp,
}: PricingStatusBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const inCooldown = cooldownSeconds > 0;
  const formattedTime = formatSnapshotTimestamp(snapshot.fetchedAt);
  const relativeAge = formatRelativeAge(snapshot.fetchedAt, nowMs);

  const statusLabel =
    origin === 'refreshed' || origin === 'cached'
      ? 'Live prices'
      : origin === 'stale'
        ? 'Cached prices'
        : 'Bundled prices';

  const pillClass =
    origin === 'refreshed' || origin === 'cached'
      ? 'tco-status-pill tco-status-pill--live'
      : origin === 'stale'
        ? 'tco-status-pill tco-status-pill--warn'
        : 'tco-status-pill tco-status-pill--base';

  const gbpRate = snapshot.fx.rates.GBP;
  const eurRate = snapshot.fx.rates.EUR;

  return (
    <section className="tco-strip" aria-label="Pricing and exchange rate status">
      <div className="tco-strip__row">
        <div className="tco-strip__left">
          <span className={pillClass}>
            <span className="tco-status-pill__dot" aria-hidden="true" />
            {statusLabel}
          </span>
          <span className="tco-strip__dot" aria-hidden="true">
            ·
          </span>
          <span className="tco-strip__age" title={`Taken ${formattedTime}`}>
            Updated {relativeAge || formattedTime}
          </span>
          <span className="tco-strip__dot" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="tco-strip__toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            FX &amp; sources {expanded ? '▴' : '▾'}
          </button>
          <button
            type="button"
            className="tco-q tco-q--sm"
            onClick={() => onHelp('pricingFreshness')}
            aria-label="Explain live pricing and FX data"
          >
            ?
          </button>
        </div>

        <div className="tco-strip__right">
          <button
            type="button"
            className="tco-btn tco-btn--sm tco-btn--primary"
            onClick={onRefresh}
            disabled={isRefreshing || inCooldown}
            title={
              inCooldown && nextRefreshAt
                ? `Next live refresh available at ${formatSnapshotTimestamp(nextRefreshAt)}`
                : 'Fetch the latest model token prices and ECB exchange rates'
            }
          >
            {isRefreshing ? (
              <>
                <span className="tco-spinner" aria-hidden="true" />
                Checking...
              </>
            ) : inCooldown ? (
              `Next refresh in ${formatCooldownRemaining(cooldownSeconds)}`
            ) : (
              'Get latest data'
            )}
          </button>
        </div>
      </div>

      {notice && (
        <p
          className={`tco-strip__notice tco-notice--${notice.tone}`}
          role={notice.tone === 'warning' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}

      {expanded && (
        <div className="tco-strip__details">
          <div className="tco-strip__details-meta">
            <span>
              Snapshot timestamp: <strong>{formattedTime}</strong>
            </span>
            <span>
              {snapshot.models.length} models · 1 USD = £{gbpRate?.toFixed(2) ?? '0.79'} · €
              {eurRate?.toFixed(2) ?? '0.92'} ({snapshot.fx.source})
            </span>
            {inCooldown && nextRefreshAt && (
              <span>
                24-hour shared cooldown active until {formatSnapshotTimestamp(nextRefreshAt)}.
              </span>
            )}
          </div>
          {snapshot.sources.length > 0 && (
            <div className="tco-sources-list">
              {snapshot.sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tco-source-chip"
                >
                  {src.title} ↗
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
