import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OPTION_DISPLAY_LABEL } from './components/Charts';
import { HelpDialog } from './components/HelpDialog';
import { PricingStatusBar, type SnapshotOrigin } from './components/PricingStatusBar';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { StepAssumptions } from './components/StepAssumptions';
import { StepModelHosting } from './components/StepModelHosting';
import { StepResults } from './components/StepResults';
import { StepWorkload } from './components/StepWorkload';
import { getExplanation } from './data/explanations';
import { BUNDLED_FALLBACK_SNAPSHOT } from './data/fallbackSnapshot';
import { LOCATIONS } from './data/locations';
import {
  evaluateTco,
  formatMoney,
  formatMoneyExact,
  getCompatibleModels,
  resolveModelForProvider,
} from './engine/calculator';
import { buildLocationAssumptions, DEFAULT_SCENARIO } from './engine/defaults';
import type {
  AdvancedAssumptions,
  CloudProviderId,
  DeploymentOptionId,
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
  decodeScenarioFromUrl,
  loadPersistedState,
  mergeInitialScenario,
  savePersistedState,
} from './services/urlState';

type StepNumber = 1 | 2 | 3 | 4;

const STEPS: Array<{ num: StepNumber; label: string }> = [
  { num: 1, label: 'Workload' },
  { num: 2, label: 'Model & hosting' },
  { num: 3, label: 'Assumptions' },
  { num: 4, label: 'Results' },
];

const DISPLAY_CURRENCIES = ['USD', 'GBP', 'EUR'];

function getInitialTheme(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function getInitialStep(): StepNumber {
  if (typeof window === 'undefined') return 1;
  // Shared URL containing saved scenario state lands straight on Step 4 (Results)
  if (decodeScenarioFromUrl(window.location.search)) return 4;
  if (window.location.hash === '#advanced' || window.location.hash === '#assumptions') return 3;
  if (window.location.hash === '#results') return 4;
  return 1;
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [step, setStep] = useState<StepNumber>(getInitialStep);
  const [includeSovereignCloud, setIncludeSovereignCloud] = useState(false);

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
  const stepButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const goToStep = useCallback((next: StepNumber) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('theme', next);
      } catch {
        // Ignore storage restrictions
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
        // Stay quietly on bundled baseline snapshot
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Tick cooldown timer once per second while active
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSeconds > 0]);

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

        // Preserve hardware, labour and infrastructure; update live model prices and FX only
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
          text: `Updated ${res.data.models.length} models and live FX rates. Hardware, team and infrastructure assumptions stayed untouched.`,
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
          text: `Prices were already updated at ${formatSnapshotTimestamp(
            res.data.fetchedAt,
          )}. The shared 24-hour cooldown holds until ${nextAtLabel}.`,
        });
      } else if (res.status === 'stale' && res.data) {
        setSnapshot(res.data);
        setSnapshotOrigin('stale');
        setCooldownSeconds(0);
        setNextRefreshAt(null);
        setPricingNotice({
          tone: 'warning',
          text: res.warning
            ? `Could not fetch fresh prices (${res.warning}), so I kept the latest cached snapshot.`
            : 'Could not fetch fresh prices right now, so I kept the latest cached snapshot.',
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
          modelPriceOverrides: prev.modelPriceOverrides,
          buildCostUsd: prev.buildCostUsd,
        };
      });
    },
    [scenario.provider, snapshot.fx.rates],
  );

  const handleCurrencyChange = useCallback(
    (nextCurrency: string) => {
      const targetCurrency =
        nextCurrency === LOCATIONS[scenario.location].currency ? '' : nextCurrency;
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

  const visibleOptionIds: DeploymentOptionId[] = useMemo(
    () =>
      includeSovereignCloud
        ? ['cloud', 'sovereign', 'hybrid', 'onprem']
        : ['cloud', 'hybrid', 'onprem'],
    [includeSovereignCloud],
  );

  const winnerId: DeploymentOptionId = useMemo(
    () =>
      visibleOptionIds.reduce((best, id) =>
        evaluation.options[id].total < evaluation.options[best].total ? id : best,
      ),
    [visibleOptionIds, evaluation],
  );

  const loc = LOCATIONS[scenario.location];
  const sym = evaluation.currency.symbol;
  const winnerOpt = evaluation.options[winnerId];
  const years = scenario.horizonMonths / 12;

  const currencyChoices = useMemo(() => {
    const list = new Set<string>([loc.currency, ...DISPLAY_CURRENCIES]);
    return Array.from(list);
  }, [loc.currency]);

  const handleStepperKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      let next: StepNumber = step;
      if (e.key === 'Home') next = 1;
      else if (e.key === 'End') next = 4;
      else if (e.key === 'ArrowRight') next = (step === 4 ? 1 : step + 1) as StepNumber;
      else next = (step === 1 ? 4 : step - 1) as StepNumber;
      setStep(next);
      stepButtonRefs.current[next - 1]?.focus();
    }
  };

  const helpContent = helpKey ? getExplanation(helpKey, scenario, evaluation) : null;

  return (
    <div className="tco-shell">
      <SiteHeader theme={theme} onToggleTheme={toggleTheme} />

      <div className="tco-breadcrumb-bar">
        <a href="/fde-toolkit.html" className="tco-back-link">
          ← FDE Toolkit
        </a>
        <span className="tco-breadcrumb-sep" aria-hidden="true">
          /
        </span>
        <span>GenAI TCO Estimator</span>
      </div>

      <main className="tco-main">
        {/* Clean compact header */}
        <header className="tco-page-head">
          <h1>GenAI TCO Estimator</h1>
          <p className="tco-page-head__lead">
            I use this to estimate what building and running a GenAI system really costs across
            cloud, hybrid and on-premise deployments.{' '}
            <button
              type="button"
              className="tco-q tco-q--sm"
              onClick={() => setHelpKey('about')}
              aria-label="About this estimator"
            >
              ?
            </button>
          </p>
        </header>

        {/* Slim single-row Live Pricing & FX status strip */}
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

        {/* Sticky 4-step stepper + compact live summary bar */}
        <div className="tco-dock" role="region" aria-label="Walkthrough progress and live estimate">
          <nav
            className="tco-stepper"
            aria-label="Estimator steps"
            onKeyDown={handleStepperKeyDown}
          >
            {STEPS.map((s, idx) => {
              const isCurrent = step === s.num;
              const isDone = step > s.num;
              return (
                <button
                  key={s.num}
                  ref={(el) => {
                    stepButtonRefs.current[idx] = el;
                  }}
                  type="button"
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`tco-stepper__btn${isCurrent ? ' is-current' : ''}${
                    isDone ? ' is-done' : ''
                  }`}
                  onClick={() => goToStep(s.num)}
                >
                  <span className="tco-stepper__num">{s.num}</span>
                  <span className="tco-stepper__label">{s.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            className="tco-live-summary"
            onClick={() => goToStep(4)}
            title="Jump to full Results breakdown"
          >
            <span className="tco-live-summary__kicker">
              Lowest ({years}y) · {OPTION_DISPLAY_LABEL[winnerId].short}
            </span>
            <span className="tco-live-summary__nums">
              <strong>{formatMoney(winnerOpt.total, sym)}</strong>
              <small>{formatMoneyExact(winnerOpt.costPerActiveUserPerMonth, sym)}/user/mo</small>
            </span>
          </button>
        </div>

        {/* Focused single active step stage */}
        <div className={`tco-stage${step === 4 ? ' tco-stage--wide' : ''}`}>
          {step === 1 && (
            <StepWorkload
              scenario={scenario}
              evaluation={evaluation}
              currencyChoices={currencyChoices}
              localCurrency={loc.currency}
              onUpdateScenario={updateScenario}
              onChangeCurrency={handleCurrencyChange}
              onNext={() => goToStep(2)}
              onSkipToResults={() => goToStep(4)}
              onJumpToAssumptions={() => goToStep(3)}
              onHelp={setHelpKey}
            />
          )}

          {step === 2 && (
            <StepModelHosting
              scenario={scenario}
              assumptions={assumptions}
              compatibleModels={compatibleModels}
              evaluation={evaluation}
              includeSovereignCloud={includeSovereignCloud}
              onToggleSovereignCloud={() => setIncludeSovereignCloud((prev) => !prev)}
              onChangeLocation={handleLocationChange}
              onChangeProvider={handleProviderChange}
              onUpdateScenario={updateScenario}
              onUpdateAssumptions={setAssumptions}
              onBack={() => goToStep(1)}
              onNext={() => goToStep(3)}
              onSkipToResults={() => goToStep(4)}
              onHelp={setHelpKey}
            />
          )}

          {step === 3 && (
            <StepAssumptions
              scenario={scenario}
              assumptions={assumptions}
              snapshot={snapshot}
              evaluation={evaluation}
              onUpdateScenario={updateScenario}
              onUpdateAssumptions={setAssumptions}
              onReset={handleReset}
              onBack={() => goToStep(2)}
              onNext={() => goToStep(4)}
              onHelp={setHelpKey}
            />
          )}

          {step === 4 && (
            <StepResults
              scenario={scenario}
              assumptions={assumptions}
              snapshot={snapshot}
              evaluation={evaluation}
              visibleOptionIds={visibleOptionIds}
              winnerId={winnerId}
              onSelectModel={(modelId) => updateScenario({ modelId })}
              onBack={() => goToStep(3)}
              onReset={handleReset}
              onHelp={setHelpKey}
            />
          )}
        </div>

        <SiteFooter />
      </main>

      <HelpDialog content={helpContent} onClose={() => setHelpKey(null)} />
    </div>
  );
}
