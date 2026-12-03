import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdvancedTab } from './components/AdvancedTab';
import { HelpDialog } from './components/HelpDialog';
import { PricingStatusBar, type SnapshotOrigin } from './components/PricingStatusBar';
import { ResultsSection } from './components/ResultsSection';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { TokenFlowCanvas } from './components/TokenFlowCanvas';
import { getExplanation } from './data/explanations';
import { BUNDLED_FALLBACK_SNAPSHOT } from './data/fallbackSnapshot';
import {
  CLOUD_PROVIDERS,
  LOCATIONS,
  REGIMES,
  SORTED_LOCATION_IDS,
} from './data/locations';
import {
  evaluateTco,
  formatMoney,
  formatPercent,
  getCompatibleModels,
  resolveModelForProvider,
} from './engine/calculator';
import {
  buildLocationAssumptions,
  COMPLEXITY_PRESETS,
  DEFAULT_SCENARIO,
  TIERS,
} from './engine/defaults';
import type {
  AdvancedAssumptions,
  CloudProviderId,
  LocationId,
  PricingSnapshot,
  ScenarioInputs,
} from './engine/types';
import {
  fetchCachedPricing,
  formatCooldownRemaining,
  formatSnapshotTimestamp,
  refreshLivePricing,
} from './services/pricingApi';
import {
  clearPersistedState,
  loadPersistedState,
  mergeInitialScenario,
  savePersistedState,
} from './services/urlState';

const DISPLAY_CURRENCIES = ['USD', 'GBP', 'EUR'];

function getInitialTheme(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<'calc' | 'adv'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#advanced' ? 'adv' : 'calc',
  );

  // Live pricing snapshot state (kept strictly separate from hardware/labour/infra assumptions)
  const [snapshot, setSnapshot] = useState<PricingSnapshot>(BUNDLED_FALLBACK_SNAPSHOT);
  const [snapshotOrigin, setSnapshotOrigin] = useState<SnapshotOrigin>('bundled');
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);
  const [nextRefreshAt, setNextRefreshAt] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [pricingNotice, setPricingNotice] = useState<{
    tone: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const [scenario, setScenario] = useState<ScenarioInputs>(() => mergeInitialScenario());
  const [assumptions, setAssumptions] = useState<AdvancedAssumptions>(() => {
    const initialScenario = mergeInitialScenario();
    const base = buildLocationAssumptions(
      initialScenario.location,
      initialScenario.provider,
      BUNDLED_FALLBACK_SNAPSHOT.fx.rates,
      initialScenario.currencyOverride,
    );
    const persisted = loadPersistedState();
    if (persisted?.assumptions) {
      return {
        ...base,
        ...persisted.assumptions,
        buildCostUsd: {
          ...base.buildCostUsd,
          ...(persisted.assumptions.buildCostUsd ?? {}),
        },
        successRates: {
          ...base.successRates,
          ...(persisted.assumptions.successRates ?? {}),
        },
        modelPriceOverrides: persisted.assumptions.modelPriceOverrides ?? {},
      };
    }
    return base;
  });

  const [helpKey, setHelpKey] = useState<string | null>(null);
  const calcTabRef = useRef<HTMLButtonElement | null>(null);
  const advTabRef = useRef<HTMLButtonElement | null>(null);

  // Sync theme to documentElement & localStorage (matching site-shell.js)
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('theme', next);
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  // Silent GET /tco-pricing on initial load
  useEffect(() => {
    let cancelled = false;
    fetchCachedPricing()
      .then((res) => {
        if (cancelled) return;
        if (res.data && (res.status === 'cached' || res.status === 'refreshed')) {
          setSnapshot(res.data);
          setSnapshotOrigin('cached');
          setCooldownSeconds(Math.max(0, Math.floor(res.cooldownSecondsRemaining ?? 0)));
          setNextRefreshAt(res.nextRefreshAt ?? null);
          setScenario((prev) => {
            const validMain = resolveModelForProvider(res.data!.models, prev.provider, prev.modelId);
            const compat = getCompatibleModels(res.data!.models, prev.provider);
            const cleanedOverrides = prev.tierModelOverrides.map((id) =>
              compat.some((m) => m.id === id) ? id : '',
            ) as [string, string, string, string];
            return { ...prev, modelId: validMain.id, tierModelOverrides: cleanedOverrides };
          });
        }
      })
      .catch(() => {
        // Stay silently on bundled fallback snapshot when offline or Worker unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Tick cooldown timer down once per second while active
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSeconds > 0]);

  // Persist user scenario + assumptions cleanly with schema version
  useEffect(() => {
    savePersistedState(scenario, assumptions);
  }, [scenario, assumptions]);

  const handleRefreshLivePricing = useCallback(async () => {
    if (isRefreshing || cooldownSeconds > 0) return;
    setIsRefreshing(true);
    setPricingNotice(null);

    try {
      const res = await refreshLivePricing();

      if (res.status === 'refreshed' && res.data) {
        setSnapshot(res.data);
        setSnapshotOrigin('refreshed');
        setCooldownSeconds(Math.max(0, Math.floor(res.cooldownSecondsRemaining ?? 86400)));
        setNextRefreshAt(res.nextRefreshAt ?? null);

        // Keep hardware, labour and infrastructure untouched; clear manual model price & FX overrides so fresh data takes effect
        setAssumptions((prev) => ({
          ...prev,
          fxRateOverride: null,
          modelPriceOverrides: {},
        }));
        setScenario((prev) => {
          const validMain = resolveModelForProvider(res.data!.models, prev.provider, prev.modelId);
          const compat = getCompatibleModels(res.data!.models, prev.provider);
          const cleanedOverrides = prev.tierModelOverrides.map((id) =>
            compat.some((m) => m.id === id) ? id : '',
          ) as [string, string, string, string];
          return { ...prev, modelId: validMain.id, tierModelOverrides: cleanedOverrides };
        });

        setPricingNotice({
          tone: 'success',
          text: `Updated ${res.data.models.length} models and live FX rates from official sources. Your hardware, team and infrastructure assumptions were kept unchanged.`,
        });
      } else if (res.status === 'cached' && res.data) {
        const rem = Math.max(0, Math.floor(res.cooldownSecondsRemaining ?? 0));
        setSnapshot(res.data);
        setSnapshotOrigin('cached');
        setCooldownSeconds(rem);
        setNextRefreshAt(res.nextRefreshAt ?? null);

        const nextAtLabel = res.nextRefreshAt
          ? formatSnapshotTimestamp(res.nextRefreshAt)
          : `in ${formatCooldownRemaining(rem)}`;

        setPricingNotice({
          tone: 'info',
          text: `Prices were already refreshed at ${formatSnapshotTimestamp(
            res.data.fetchedAt,
          )}. The shared 24-hour cooldown prevents duplicate searches; next live refresh is available at ${nextAtLabel}.`,
        });
      } else if (res.status === 'stale' && res.data) {
        setSnapshot(res.data);
        setSnapshotOrigin('stale');
        setCooldownSeconds(0);
        setNextRefreshAt(null);
        setPricingNotice({
          tone: 'warning',
          text: res.warning
            ? `Could not pull a brand-new snapshot (${res.warning}), so I kept the latest cached prices.`
            : 'Could not pull a brand-new snapshot right now, so I kept the latest cached prices.',
        });
      } else {
        setPricingNotice({
          tone: 'warning',
          text:
            res.error ||
            'I could not reach the live pricing service right now, so I kept your current baseline prices.',
        });
      }
    } catch {
      setPricingNotice({
        tone: 'warning',
        text: 'I could not reach the live pricing service right now, so I kept your current baseline prices.',
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, cooldownSeconds]);

  const updateScenario = useCallback((patch: Partial<ScenarioInputs>) => {
    setScenario((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleLocationChange = useCallback(
    (nextLoc: LocationId) => {
      setScenario((prev) => ({
        ...prev,
        location: nextLoc,
        currencyOverride: '',
      }));
      setAssumptions((prev) => {
        const freshLoc = buildLocationAssumptions(nextLoc, scenario.provider, snapshot.fx.rates, '');
        return {
          ...freshLoc,
          // Preserve any custom model price overrides & build costs the user edited
          modelPriceOverrides: prev.modelPriceOverrides,
          buildCostUsd: prev.buildCostUsd,
        };
      });
    },
    [scenario.provider, snapshot.fx.rates],
  );

  const handleCurrencyChange = useCallback(
    (nextCurrency: string) => {
      const targetCurrency = nextCurrency === LOCATIONS[scenario.location].currency ? '' : nextCurrency;
      setScenario((prev) => ({ ...prev, currencyOverride: targetCurrency }));
      setAssumptions((prev) => {
        const fresh = buildLocationAssumptions(
          scenario.location,
          scenario.provider,
          snapshot.fx.rates,
          targetCurrency,
        );
        return {
          ...prev,
          fxRateOverride: null,
          reworkCostLocal: fresh.reworkCostLocal,
          kwhLocal: fresh.kwhLocal,
          coloLocal: fresh.coloLocal,
          fteSalaryLocal: fresh.fteSalaryLocal,
          zeroTrustPerUserLocal: fresh.zeroTrustPerUserLocal,
          existingLineIncLocal: fresh.existingLineIncLocal,
          circuitYrLocal: fresh.circuitYrLocal,
          circuitSetupLocal: fresh.circuitSetupLocal,
          sovLinkYrLocal: fresh.sovLinkYrLocal,
          sovLinkSetupLocal: fresh.sovLinkSetupLocal,
          lanFirewallsLocal: fresh.lanFirewallsLocal,
          secondSiteFibreLocal: fresh.secondSiteFibreLocal,
          oversightCloudLocal: fresh.oversightCloudLocal,
        };
      });
    },
    [scenario.location, scenario.provider, snapshot.fx.rates],
  );

  const handleProviderChange = useCallback(
    (nextProvider: CloudProviderId) => {
      const nextMain = resolveModelForProvider(snapshot.models, nextProvider, scenario.modelId);
      // Fixed prototype bug: clear incompatible per-tier model overrides when switching providers
      const compatible = getCompatibleModels(snapshot.models, nextProvider);
      setScenario((prev) => ({
        ...prev,
        provider: nextProvider,
        modelId: nextMain.id,
        tierModelOverrides: prev.tierModelOverrides.map((id) =>
          compatible.some((m) => m.id === id) ? id : '',
        ) as [string, string, string, string],
      }));
      setAssumptions((prev) => ({
        ...prev,
        regionalPremiumPct: LOCATIONS[scenario.location].regions[nextProvider].defaultPremiumPct,
      }));
    },
    [scenario.location, scenario.modelId, snapshot.models],
  );

  const handleReset = useCallback(() => {
    clearPersistedState();
    const freshScenario: ScenarioInputs = { ...DEFAULT_SCENARIO };
    const validModel = resolveModelForProvider(
      snapshot.models,
      freshScenario.provider,
      freshScenario.modelId,
    );
    freshScenario.modelId = validModel.id;
    setScenario(freshScenario);
    setAssumptions(
      buildLocationAssumptions(
        freshScenario.location,
        freshScenario.provider,
        snapshot.fx.rates,
        '',
      ),
    );
  }, [snapshot]);

  const evaluation = useMemo(
    () => evaluateTco(scenario, assumptions, snapshot),
    [scenario, assumptions, snapshot],
  );

  const compatibleModels = useMemo(
    () => getCompatibleModels(snapshot.models, scenario.provider),
    [snapshot.models, scenario.provider],
  );

  const loc = LOCATIONS[scenario.location];
  const regime = REGIMES[loc.regimeId];
  const region = loc.regions[scenario.provider];
  const sym = evaluation.currency.symbol;

  const currencyChoices = useMemo(() => {
    const list = new Set<string>([loc.currency, ...DISPLAY_CURRENCIES]);
    return Array.from(list);
  }, [loc.currency]);

  const scrollToStep = (id: string) => {
    if (activeTab !== 'calc') {
      setActiveTab('calc');
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const next =
        e.key === 'Home'
          ? 'calc'
          : e.key === 'End'
            ? 'adv'
            : activeTab === 'calc'
              ? 'adv'
              : 'calc';
      setActiveTab(next);
      (next === 'calc' ? calcTabRef : advTabRef).current?.focus();
    }
  };

  const helpContent = helpKey ? getExplanation(helpKey, scenario, evaluation) : null;

  return (
    <div className="tco-shell">
      <SiteHeader theme={theme} onToggleTheme={toggleTheme} />

      <div className="tco-breadcrumb-bar">
        <a href="/fde-toolkit.html" className="tco-back-link">
          ← Back to FDE Toolkit
        </a>
        <span className="tco-breadcrumb-sep" aria-hidden="true">
          /
        </span>
        <span>GenAI TCO Estimator</span>
      </div>

      <main className="tco-main">
        {/* Hero */}
        <section className="tco-hero">
          <div className="tco-hero__copy">
            <div className="tco-kicker">FDE Toolkit · Interactive Tool</div>
            <h1>GenAI TCO Estimator</h1>
            <p className="tco-hero__lead">
              Work out what it really takes to build and run a GenAI system over 1 to 5 years and
              which deployment model makes sense for your organisation.{' '}
              <button
                type="button"
                className="tco-q"
                onClick={() => setHelpKey('about')}
                aria-label="About this estimator"
              >
                ?
              </button>
            </p>
            <nav className="tco-step-pills" aria-label="Jump to step">
              {[
                ['step-1', '1', 'People'],
                ['step-2', '2', 'Usage'],
                ['step-3', '3', 'Complexity'],
                ['step-4', '4', 'Cloud & model'],
                ['step-5', '5', 'Horizon & rules'],
                ['step-results', '6', 'Results'],
              ].map(([id, num, label]) => (
                <button
                  key={id}
                  type="button"
                  className="tco-step-pill"
                  onClick={() => scrollToStep(id)}
                >
                  <b>{num}</b>
                  {label}
                </button>
              ))}
            </nav>
          </div>

          <div className="tco-hero__options" aria-label="Deployment options compared">
            <div className="tco-mini-opt" style={{ '--opt-accent': 'var(--opt-cloud)' } as React.CSSProperties}>
              <strong>Public cloud</strong>
              <span>Pay per token in nearest region</span>
            </div>
            <div className="tco-mini-opt" style={{ '--opt-accent': 'var(--opt-sovereign)' } as React.CSSProperties}>
              <strong>Sovereign cloud</strong>
              <span>Locally operated under local law</span>
            </div>
            <div className="tco-mini-opt" style={{ '--opt-accent': 'var(--opt-hybrid)' } as React.CSSProperties}>
              <strong>Hybrid</strong>
              <span>Sensitive RAG &amp; redaction on-prem</span>
            </div>
            <div className="tco-mini-opt" style={{ '--opt-accent': 'var(--opt-onprem)' } as React.CSSProperties}>
              <strong>On-premise</strong>
              <span>Owned GPU servers &amp; open weights</span>
            </div>
          </div>
        </section>

        {/* Live Pricing & FX Status Bar */}
        <PricingStatusBar
          snapshot={snapshot}
          origin={snapshotOrigin}
          cooldownSeconds={cooldownSeconds}
          nextRefreshAt={nextRefreshAt}
          isRefreshing={isRefreshing}
          notice={pricingNotice}
          onRefresh={handleRefreshLivePricing}
          onHelp={setHelpKey}
        />

        {/* Sticky Tabs + High-Contrast Pinned Totals Bar */}
        <div className="tco-sticky-dock">
          <div className="tco-tabs" role="tablist" aria-label="Estimator views" onKeyDown={handleTabKeyDown}>
            <button
              ref={calcTabRef}
              type="button"
              role="tab"
              id="tab-calc"
              aria-selected={activeTab === 'calc'}
              aria-controls="panel-calc"
              tabIndex={activeTab === 'calc' ? 0 : -1}
              className={`tco-tab${activeTab === 'calc' ? ' is-active' : ''}`}
              onClick={() => {
                setActiveTab('calc');
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }}
            >
              Calculator
            </button>
            <button
              ref={advTabRef}
              type="button"
              role="tab"
              id="tab-adv"
              aria-selected={activeTab === 'adv'}
              aria-controls="panel-adv"
              tabIndex={activeTab === 'adv' ? 0 : -1}
              className={`tco-tab${activeTab === 'adv' ? ' is-active' : ''}`}
              onClick={() => {
                setActiveTab('adv');
                window.history.replaceState(
                  null,
                  '',
                  `${window.location.pathname}${window.location.search}#advanced`,
                );
              }}
            >
              Advanced inputs
            </button>
          </div>

          <div className="tco-pinned-totals" aria-label="Live total cost summary">
            {evaluation.orderedOptionIds.map((id) => {
              const opt = evaluation.options[id];
              const isBest = id === evaluation.cheapestOptionId;
              return (
                <div key={id} className={`tco-pinned-item${isBest ? ' is-best' : ''}`}>
                  <span className="tco-pinned-item__label">{opt.shortName}</span>
                  <strong className="tco-pinned-item__val">{formatMoney(opt.total, sym)}</strong>
                </div>
              );
            })}
          </div>
        </div>

        {/* Calculator Tab */}
        <div
          id="panel-calc"
          role="tabpanel"
          aria-labelledby="tab-calc"
          hidden={activeTab !== 'calc'}
        >
          <section className="tco-panel tco-flow">
            {/* Step 1: People */}
            <div className="tco-step" id="step-1">
              <div className="tco-step__say">
                <div className="tco-step__num">1</div>
                <div>
                  <h2>
                    How many people will use it?{' '}
                    <button
                      type="button"
                      className="tco-q"
                      onClick={() => setHelpKey('users')}
                      aria-label="Explain active users"
                    >
                      ?
                    </button>
                  </h2>
                  <p>Count everyone who will have access, not only early adopters.</p>
                </div>
              </div>
              <div className="tco-step__control">
                <label className="tco-range-label" htmlFor="input-users">
                  <span>Staff with access</span>
                  <output className="tco-big-num">{scenario.users.toLocaleString('en-GB')}</output>
                </label>
                <input
                  id="input-users"
                  type="range"
                  min={50}
                  max={10000}
                  step={50}
                  value={scenario.users}
                  onChange={(e) => updateScenario({ users: Number(e.target.value) })}
                />
                <div className="tco-range-scale">
                  <span>50</span>
                  <span>2,500</span>
                  <span>5,000</span>
                  <span>10,000</span>
                </div>
                <button
                  type="button"
                  className="tco-next-link"
                  onClick={() => scrollToStep('step-2')}
                >
                  Next: daily usage ↓
                </button>
              </div>
            </div>

            {/* Step 2: Usage */}
            <div className="tco-step" id="step-2">
              <div className="tco-step__say">
                <div className="tco-step__num">2</div>
                <div>
                  <h2>
                    How many conversations per person per day?{' '}
                    <button
                      type="button"
                      className="tco-q"
                      onClick={() => setHelpKey('cpd')}
                      aria-label="Explain daily conversations"
                    >
                      ?
                    </button>
                  </h2>
                  <p>One conversation is one complete task, however many turns it takes.</p>
                </div>
              </div>
              <div className="tco-step__control">
                <label className="tco-range-label" htmlFor="input-cpd">
                  <span>Conversations per person per day</span>
                  <output className="tco-big-num">{scenario.conversationsPerDay}</output>
                </label>
                <input
                  id="input-cpd"
                  type="range"
                  min={1}
                  max={40}
                  step={1}
                  value={scenario.conversationsPerDay}
                  onChange={(e) => updateScenario({ conversationsPerDay: Number(e.target.value) })}
                />
                <div className="tco-range-scale">
                  <span>1 (light)</span>
                  <span>6 (typical)</span>
                  <span>20 (heavy)</span>
                  <span>40 (power)</span>
                </div>
                <button
                  type="button"
                  className="tco-next-link"
                  onClick={() => scrollToStep('step-3')}
                >
                  Next: task complexity ↓
                </button>
              </div>
            </div>

            {/* Step 3: Complexity */}
            <div className="tco-step" id="step-3">
              <div className="tco-step__say">
                <div className="tco-step__num">3</div>
                <div>
                  <h2>
                    How complex are the tasks?{' '}
                    <button
                      type="button"
                      className="tco-q"
                      onClick={() => setHelpKey('complexity')}
                      aria-label="Explain task complexity"
                    >
                      ?
                    </button>
                  </h2>
                  <p>Agentic multi-step work drives the majority of your token volume.</p>
                </div>
              </div>
              <div className="tco-step__control">
                <div className="tco-seg-grid" role="group" aria-label="Task complexity profile">
                  {COMPLEXITY_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`tco-seg-btn${scenario.preset === p.id ? ' is-active' : ''}`}
                      aria-pressed={scenario.preset === p.id}
                      onClick={() => {
                        if (p.mix) {
                          updateScenario({ preset: p.id, mix: [...p.mix] as [number, number, number, number] });
                        } else {
                          updateScenario({ preset: 'custom' });
                          setActiveTab('adv');
                        }
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="tco-mix-block">
                  <div className="tco-mix-label">Share of conversations</div>
                  <div className="tco-mix-bar">
                    {evaluation.volume.conversationShares.map((s, idx) => (
                      <span
                        key={TIERS[idx].name}
                        style={{
                          width: `${s * 100}%`,
                          backgroundColor: `var(${TIERS[idx].colorVar})`,
                        }}
                      />
                    ))}
                  </div>

                  <div className="tco-mix-label">Share of tokens</div>
                  <div className="tco-mix-bar">
                    {evaluation.volume.tokenShares.map((s, idx) => (
                      <span
                        key={TIERS[idx].name}
                        style={{
                          width: `${s * 100}%`,
                          backgroundColor: `var(${TIERS[idx].colorVar})`,
                        }}
                      />
                    ))}
                  </div>

                  <div className="tco-mix-label">Live token flow by tier</div>
                  <TokenFlowCanvas tokenShares={evaluation.volume.tokenShares} theme={theme} />

                  <div className="tco-mix-key">
                    {TIERS.map((tier, idx) => (
                      <span key={tier.name}>
                        <i style={{ backgroundColor: `var(${tier.colorVar})` }} />
                        {tier.name} {formatPercent(evaluation.volume.conversationShares[idx])} →{' '}
                        {formatPercent(evaluation.volume.tokenShares[idx])}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="tco-next-link"
                  onClick={() => scrollToStep('step-4')}
                >
                  Next: cloud and model ↓
                </button>
              </div>
            </div>

            {/* Step 4: Location, Currency, Cloud & Model */}
            <div className="tco-step" id="step-4">
              <div className="tco-step__say">
                <div className="tco-step__num">4</div>
                <div>
                  <h2>
                    Where and on what?{' '}
                    <button
                      type="button"
                      className="tco-q"
                      onClick={() => setHelpKey('where')}
                      aria-label="Explain location and cloud"
                    >
                      ?
                    </button>
                  </h2>
                  <p>
                    Sets local salaries, energy costs, regulatory regime, cloud region and model
                    pricing.
                  </p>
                </div>
              </div>
              <div className="tco-step__control">
                <div className="tco-form-row">
                  <div className="tco-field">
                    <label htmlFor="sel-location">Location</label>
                    <select
                      id="sel-location"
                      value={scenario.location}
                      onChange={(e) => handleLocationChange(e.target.value as LocationId)}
                    >
                      {SORTED_LOCATION_IDS.map((id) => (
                        <option key={id} value={id}>
                          {LOCATIONS[id].name} ({LOCATIONS[id].currency})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="tco-field">
                    <label htmlFor="sel-currency">Display currency</label>
                    <select
                      id="sel-currency"
                      value={evaluation.currency.code}
                      onChange={(e) => handleCurrencyChange(e.target.value)}
                    >
                      {currencyChoices.map((code) => (
                        <option key={code} value={code}>
                          {code}
                          {code === loc.currency ? ' (local)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="tco-field">
                  <label htmlFor="sel-provider">Cloud provider</label>
                  <select
                    id="sel-provider"
                    value={scenario.provider}
                    onChange={(e) => handleProviderChange(e.target.value as CloudProviderId)}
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
                      onClick={() => setHelpKey('model')}
                      aria-label="Explain model selection"
                    >
                      ?
                    </button>
                  </label>
                  <select
                    id="sel-model"
                    value={evaluation.resolvedMainModel.id}
                    onChange={(e) => updateScenario({ modelId: e.target.value })}
                  >
                    {compatibleModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.provider} · ${m.inputPer1M}/${m.outputPer1M} per 1M)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="tco-region-pill-row">
                  <span>
                    <strong>{region.name}</strong>
                  </span>
                  <span className={`tco-pill ${region.inCountry ? 'tco-pill--good' : 'tco-pill--warn'}`}>
                    {region.inCountry ? 'In country' : 'Cross-border'}
                  </span>
                  <span className="tco-muted-sm">Regulator: {loc.supervisor}</span>
                  <button
                    type="button"
                    className="tco-q tco-q--sm"
                    onClick={() => setHelpKey('region')}
                    aria-label="Explain cloud region"
                  >
                    ?
                  </button>
                </div>

                <div className="tco-toggle-row">
                  <button
                    type="button"
                    className={`tco-toggle-btn${scenario.routeSimpleTasks ? ' is-on' : ''}`}
                    aria-pressed={scenario.routeSimpleTasks}
                    onClick={() => updateScenario({ routeSimpleTasks: !scenario.routeSimpleTasks })}
                  >
                    <span>Route simple tasks to {evaluation.resolvedSmallModel.name}</span>
                    <span className="tco-toggle-btn__state">
                      {scenario.routeSimpleTasks ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tco-q"
                    onClick={() => setHelpKey('route')}
                    aria-label="Explain small-model routing"
                  >
                    ?
                  </button>
                </div>

                <button
                  type="button"
                  className="tco-next-link"
                  onClick={() => scrollToStep('step-5')}
                >
                  Next: horizon and rules ↓
                </button>
              </div>
            </div>

            {/* Step 5: Horizon, Adoption & Rules */}
            <div className="tco-step" id="step-5">
              <div className="tco-step__say">
                <div className="tco-step__num">5</div>
                <div>
                  <h2>
                    Time horizon, ramp and rules{' '}
                    <button
                      type="button"
                      className="tco-q"
                      onClick={() => setHelpKey('horizon')}
                      aria-label="Explain horizon and adoption ramp"
                    >
                      ?
                    </button>
                  </h2>
                  <p>
                    Model realistic Year-1 adoption, annual growth, operational resilience and
                    upfront build costs.
                  </p>
                </div>
              </div>
              <div className="tco-step__control">
                <div className="tco-seg-grid tco-seg-grid--four" role="group" aria-label="Time horizon">
                  {([12, 24, 36, 60] as const).map((mo) => (
                    <button
                      key={mo}
                      type="button"
                      className={`tco-seg-btn${scenario.horizonMonths === mo ? ' is-active' : ''}`}
                      aria-pressed={scenario.horizonMonths === mo}
                      onClick={() => updateScenario({ horizonMonths: mo })}
                    >
                      {mo === 12 ? '1 year' : `${mo / 12} years`}
                    </button>
                  ))}
                </div>

                <div className="tco-form-row" style={{ marginTop: '0.85rem' }}>
                  <div className="tco-field">
                    <label htmlFor="sel-adoption">Adoption ramp</label>
                    <select
                      id="sel-adoption"
                      value={scenario.adoptionMode}
                      onChange={(e) =>
                        updateScenario({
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
                      onChange={(e) => updateScenario({ annualGrowthPct: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="tco-toggle-row">
                  <button
                    type="button"
                    className={`tco-toggle-btn${scenario.highAvailability ? ' is-on' : ''}`}
                    aria-pressed={scenario.highAvailability}
                    onClick={() => updateScenario({ highAvailability: !scenario.highAvailability })}
                  >
                    <span>{regime.haName}</span>
                    <span className="tco-toggle-btn__state">
                      {scenario.highAvailability ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tco-q"
                    onClick={() => setHelpKey('dora')}
                    aria-label="Explain high availability rules"
                  >
                    ?
                  </button>
                </div>

                <div className="tco-toggle-row">
                  <button
                    type="button"
                    className={`tco-toggle-btn${scenario.includeInitialBuild ? ' is-on' : ''}`}
                    aria-pressed={scenario.includeInitialBuild}
                    onClick={() =>
                      updateScenario({ includeInitialBuild: !scenario.includeInitialBuild })
                    }
                  >
                    <span>Include initial build &amp; integration</span>
                    <span className="tco-toggle-btn__state">
                      {scenario.includeInitialBuild ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tco-q"
                    onClick={() => setHelpKey('buildToggle')}
                    aria-label="Explain initial build and integration"
                  >
                    ?
                  </button>
                </div>

                <button
                  type="button"
                  className="tco-next-link"
                  onClick={() => scrollToStep('step-results')}
                >
                  Jump to results ↓
                </button>
              </div>
            </div>
          </section>

          <ResultsSection
            scenario={scenario}
            assumptions={assumptions}
            snapshot={snapshot}
            evaluation={evaluation}
            onSelectModel={(modelId) => updateScenario({ modelId })}
            onReset={handleReset}
            onHelp={setHelpKey}
          />
        </div>

        {/* Advanced Inputs Tab */}
        <div
          id="panel-adv"
          role="tabpanel"
          aria-labelledby="tab-adv"
          hidden={activeTab !== 'adv'}
        >
          <AdvancedTab
            scenario={scenario}
            assumptions={assumptions}
            snapshot={snapshot}
            evaluation={evaluation}
            onUpdateScenario={updateScenario}
            onUpdateAssumptions={setAssumptions}
            onHelp={setHelpKey}
          />
        </div>

        <SiteFooter />
      </main>

      <HelpDialog content={helpContent} onClose={() => setHelpKey(null)} />
    </div>
  );
}
