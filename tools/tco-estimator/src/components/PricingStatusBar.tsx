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
  const [showSources, setShowSources] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const inCooldown = cooldownSeconds > 0;
  const formattedTime = formatSnapshotTimestamp(snapshot.fetchedAt);
  const relativeAge = formatRelativeAge(snapshot.fetchedAt, nowMs);

  const badgeLabel =
    origin === 'refreshed'
      ? 'Live refreshed'
      : origin === 'cached'
        ? 'Live cached'
        : origin === 'stale'
          ? 'Cached (stale)'
          : 'Bundled baseline';

  const badgeClass =
    origin === 'refreshed' || origin === 'cached'
      ? 'tco-badge tco-badge--live'
      : origin === 'stale'
        ? 'tco-badge tco-badge--warn'
        : 'tco-badge tco-badge--base';

  const gbpRate = snapshot.fx.rates.GBP;
  const eurRate = snapshot.fx.rates.EUR;

  return (
    <section className="tco-freshness" aria-label="Pricing and exchange rate data status">
      <div className="tco-freshness__main">
        <div className="tco-freshness__info">
          <div className="tco-freshness__row">
            <span className={badgeClass}>
              <span className="tco-badge__dot" aria-hidden="true" />
              {badgeLabel}
            </span>
            <span className="tco-freshness__time">
              Prices &amp; FX taken <strong>{formattedTime}</strong>
              {relativeAge ? ` (${relativeAge})` : ''}
            </span>
            <button
              type="button"
              className="tco-q"
              onClick={() => onHelp('pricingFreshness')}
              aria-label="Explain live pricing and FX data"
            >
              ?
            </button>
          </div>
          <div className="tco-freshness__meta">
            <span>
              {snapshot.models.length} models · 1 USD = £{gbpRate?.toFixed(2) ?? '0.79'} · €
              {eurRate?.toFixed(2) ?? '0.92'} ({snapshot.fx.source})
            </span>
            {snapshot.sources.length > 0 && (
              <button
                type="button"
                className="tco-link-btn"
                onClick={() => setShowSources((s) => !s)}
                aria-expanded={showSources}
              >
                {showSources ? 'Hide sources' : `View ${snapshot.sources.length} sources`}
              </button>
            )}
          </div>
        </div>

        <div className="tco-freshness__actions">
          <button
            type="button"
            className="tco-btn tco-btn--primary"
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
                Checking latest prices...
              </>
            ) : inCooldown ? (
              `Next refresh in ${formatCooldownRemaining(cooldownSeconds)}`
            ) : (
              'Get latest data'
            )}
          </button>
        </div>
      </div>

      {inCooldown && nextRefreshAt && !notice && (
        <p className="tco-freshness__cooldown" role="status">
          Shared cache was updated {relativeAge || 'recently'} and holds for 24 hours. Next refresh
          available at {formatSnapshotTimestamp(nextRefreshAt)}.
        </p>
      )}

      {notice && (
        <p
          className={`tco-notice tco-notice--${notice.tone}`}
          role={notice.tone === 'warning' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}

      {showSources && snapshot.sources.length > 0 && (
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
    </section>
  );
}
