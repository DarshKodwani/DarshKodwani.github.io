import { CLOUD_PROVIDERS, LOCATIONS, REGIMES } from '../data/locations';
import {
  buildVerdictText,
  formatCompactNumber,
  formatMoneyExact,
} from '../engine/calculator';
import type { ScenarioInputs, TcoEvaluation } from '../engine/types';

export interface HelpContent {
  title: string;
  paragraphs: string[];
}

export function getExplanation(
  key: string,
  scenario: ScenarioInputs,
  evaluation: TcoEvaluation,
): HelpContent {
  const loc = LOCATIONS[scenario.location];
  const prov = CLOUD_PROVIDERS[scenario.provider];
  const regime = REGIMES[loc.regimeId];
  const sym = evaluation.currency.symbol;
  const cur = evaluation.currency.code;
  const region = loc.regions[scenario.provider];

  const map: Record<string, () => HelpContent> = {
    about: () => ({
      title: 'About this estimator',
      paragraphs: [
        'I use this tool with customers to work out what building and running a GenAI system actually costs over 1 to 5 years. It puts four real architecture options side by side: public cloud, sovereign cloud, hybrid and on-premise.',
        'Every number covers initial build, network, data security, evals and guardrails, compute, team and compliance, plus the staff time lost to failed tasks. Click any question mark to inspect the exact logic behind a figure.',
      ],
    }),
    pricingFreshness: () => ({
      title: 'Live model prices and FX rates',
      paragraphs: [
        'When this page opens, it checks my Cloudflare Worker cache for the latest verified model token prices and ECB exchange rates. If nothing is cached yet or you are offline, it uses the bundled baseline snapshot.',
        'Clicking Get latest data asks the Worker to search official vendor pricing pages and refresh the shared cache. A 24-hour global cooldown protects against unnecessary searches. Live refresh only updates model prices and FX rates so any hardware, salary or infrastructure edits you make in Advanced inputs stay intact.',
      ],
    }),
    users: () => ({
      title: 'How many people will use it',
      paragraphs: [
        'Count everyone who will be given access, not only early adopters. Active headcount drives zero-trust access licences, overall conversation volume and cost per active user.',
      ],
    }),
    cpd: () => ({
      title: 'Conversations per person per day',
      paragraphs: [
        'By a conversation I mean one complete piece of work such as summarising a contract or checking three invoices, however many turns it takes. Light users average 2 to 3 a day while heavy analysts reach 15 or more. Across a whole organisation, 4 to 8 is a sensible starting point.',
      ],
    }),
    complexity: () => ({
      title: 'How complex the tasks are',
      paragraphs: [
        'Task complexity is where most of the token bill comes from. A basic policy question is one short model call. An agent checking an invoice against a contract and ledger makes around 15 calls and re-reads its growing context each step.',
        'Compare the conversation bar with the token bar: a small share of hard and very hard agent tasks usually consumes the majority of your tokens.',
      ],
    }),
    where: () => ({
      title: 'Location, currency and cloud',
      paragraphs: [
        'Location sets local specialist salaries, business electricity rates, rack colocation, dedicated network circuits, your regulator and which sovereign cloud options exist. You can also switch display currency at any time without changing the underlying local cost base.',
        'Cloud provider sets the regional processing premium and filters the catalogue to models actually hosted on that platform.',
      ],
    }),
    model: () => ({
      title: 'Main model',
      paragraphs: [
        'This is the model used for public cloud and hybrid workloads. Larger flagship and reasoning models cost more per million tokens but fail less often on hard multi-step work.',
        'Sovereign cloud and on-premise use open-weight models unless you are in the US, where GovCloud hosts commercial frontier models under screened US-person operations.',
      ],
    }),
    route: () => ({
      title: 'Route simple tasks to an economy model',
      paragraphs: [
        `In production I rarely send simple Q&A to a frontier model. Turning routing on sends Basic and Medium tasks to ${evaluation.resolvedSmallModel.name} on cloud and hybrid while sending them to ${evaluation.resolvedSovSmallModel.name} on sovereign and on-premise. That keeps the flagship model for Hard and Very hard tasks.`,
      ],
    }),
    horizon: () => ({
      title: 'Time horizon, adoption ramp and growth',
      paragraphs: [
        'Three years aligns with most enterprise cloud commitments and GPU hardware cycles. Switching adoption ramp on models a realistic Year-1 rollout (starting at 25% of steady volume in Month 1 and reaching 100% by Month 10) instead of assuming full usage on Day 1.',
        'Annual usage growth compounds conversation and token volume each year so you can see how cloud token spend scales against fixed infrastructure.',
      ],
    }),
    dora: () => ({
      title: regime.haName,
      paragraphs: [
        regime.haDetail,
        'When High Availability is on, the model doubles network circuits on diverse paths, adds second-site fibre and redundant on-prem clusters for both Hybrid and On-premise, increases audit oversight and adds round-the-clock on-call FTE cover.',
      ],
    }),
    buildToggle: () => ({
      title: 'Initial build and integration',
      paragraphs: [
        'Real enterprise projects carry a one-off build phase before Day-1 run costs start: UX and workflow integration, SSO and RBAC, enterprise data connectors, prompt engineering, evaluation harnesses and security sign-off.',
        'Public cloud is fastest and cheapest to integrate, while hybrid redaction gateways and on-premise GPU platforms require heavier engineering upfront. You can edit the exact build figure per option in Advanced inputs.',
      ],
    }),
    result: () => {
      const verdict = buildVerdictText(evaluation, scenario);
      return {
        title: 'What this result means',
        paragraphs: [verdict.detail],
      };
    },
    vol: () => ({
      title: 'Volume and blended token price',
      paragraphs: [
        `At steady state this scenario runs ${formatCompactNumber(
          evaluation.volume.steadyAnnualConversations,
        )} conversations and ${formatCompactNumber(
          evaluation.volume.steadyAnnualTokens,
        )} tokens per year (roughly ${formatCompactNumber(
          evaluation.volume.steadyAnnualConversations > 0
            ? evaluation.volume.steadyAnnualTokens / evaluation.volume.steadyAnnualConversations
            : 0,
        )} tokens per conversation).`,
        `After prompt caching, batch discounts, routing and regional premiums, your blended cloud price is ${formatMoneyExact(
          evaluation.options.cloud.blendedLocalPer1MTokens,
          sym,
        )} per 1M tokens ($${evaluation.options.cloud.blendedUsdPer1MTokens.toFixed(
          2,
        )} USD). On-premise needs ${evaluation.options.onprem.gpuNodes} GPU servers (including 1 staging node).`,
      ],
    }),
    region: () => ({
      title: 'Cloud region and jurisdiction',
      paragraphs: [
        `Cloud region: ${region.name}${region.inCountry ? ' (in country)' : ` (cross-border outside ${loc.name})`}.`,
        `Sovereign option: ${loc.sovereign.name}. ${loc.sovereign.description}`,
        `Primary financial regulator: ${loc.supervisor}.`,
      ],
    }),
    breakeven: () => ({
      title: 'Reading the break-even chart',
      paragraphs: [
        'The horizontal axis shows annual token volume on a log scale. Moving right represents more users, more conversations or heavier agentic workflows. The vertical dashed line marks your current scenario.',
        'Cloud spend rises smoothly with tokens while on-premise jumps in steps whenever you add another GPU server. The break-even marker shows where on-premise drops below the cheapest alternative and stays cheaper sustainably.',
      ],
    }),
    cashflow: () => ({
      title: 'Cumulative spend over time',
      paragraphs: [
        'This view shows how cash leaves the business month by month across your chosen horizon. On-premise starts high in Month 1 due to GPU capex and upfront build, while public cloud starts low and climbs with adoption and annual growth.',
      ],
    }),
    sensitivity: () => ({
      title: 'Sensitivity analysis',
      paragraphs: [
        'Each bar shifts one assumption up or down while holding everything else constant, ordered by total impact on the lowest-cost option. Use this in customer meetings to focus debate on the two or three assumptions that genuinely change the business case.',
      ],
    }),
    modelCompare: () => ({
      title: 'Comparing models on your chosen cloud',
      paragraphs: [
        `Every model hosted on ${prov.name} is evaluated under your exact workload, caching, batch share and rework settings. Cheaper economy models cut API bills sharply but can increase rework if accuracy drops on Hard and Very hard tasks.`,
      ],
    }),
    tco: () => ({
      title: 'Total cost of ownership',
      paragraphs: [
        `Total undiscounted spend over ${scenario.horizonMonths / 12} ${
          scenario.horizonMonths === 12 ? 'year' : 'years'
        } in ${cur}, covering Day-1 build and hardware, any pro-rated mid-horizon hardware refresh and all recurring run costs.`,
      ],
    }),
    per1k: () => ({
      title: 'Unit economics and first-pass accuracy',
      paragraphs: [
        'I report three unit metrics side by side: cost per active user per month, cost per 1,000 total conversations and cost per 1,000 first-pass AI successes (including the staff cost to rework failed attempts). Showing both prevents double-counting confusion while still surfacing the hidden cost of lower accuracy.',
      ],
    }),
    upfront: () => ({
      title: 'Day-1 upfront vs hardware refresh',
      paragraphs: [
        'Day-1 upfront covers initial app build, circuit installation, on-prem hardware purchase and regulatory exit planning. If your horizon exceeds hardware life (for example 5 years on a 4-year server cycle), mid-horizon refresh is pro-rated net of residual value rather than charging 200% upfront on Day 1.',
      ],
    }),
    build: () => ({
      title: 'Initial app build, connectors and evals',
      paragraphs: [
        'One-off engineering to ship the first production release: UI or workflow integration, SSO and role-based access, connectors to internal repositories, prompt design, initial golden evaluation set and security sign-off.',
      ],
    }),
    sse: () => ({
      title: 'Zero-trust access',
      paragraphs: [
        'Access governance and DLP (such as Zscaler or Netskope) to verify identity, block unmanaged shadow AI tools and log enterprise usage. Charged per user per year across every option.',
      ],
    }),
    netInc: () => ({
      title: 'Existing cloud connectivity increment',
      paragraphs: [
        'Private endpoints, VPC peering, extra bandwidth and egress fees added onto an existing enterprise cloud link.',
      ],
    }),
    er: () => ({
      title: 'Private circuits to cloud region',
      paragraphs: [
        'Dedicated private connectivity (ExpressRoute, Direct Connect or Cloud Interconnect). Cross-border links add 50% and High Availability doubles circuits across two independent carriers.',
      ],
    }),
    lux: () => ({
      title: 'Private links to sovereign cloud',
      paragraphs: [
        'A dedicated network link to the sovereign cloud provider, doubled across redundant paths in High Availability mode.',
      ],
    }),
    lan: () => ({
      title: 'Local network and firewalls',
      paragraphs: [
        'Enterprise switches, firewalls and east-west network security for on-premise RAG, redaction or GPU racks.',
      ],
    }),
    site2: () => ({
      title: 'Second-site fibre (HA)',
      paragraphs: [
        'Dedicated dark fibre and active-passive replication between two physical data centres so both Hybrid and On-premise deployments survive losing a site.',
      ],
    }),
    vec: () => ({
      title: 'Document index (RAG)',
      paragraphs: [
        'Searchable vector and hybrid retrieval store for company documents. Managed service on cloud and sovereign; dedicated redundant servers on-premise for Hybrid and On-premise.',
      ],
    }),
    keys: () => ({
      title: 'Cloud encryption keys',
      paragraphs: [
        'Customer-managed encryption keys held in cloud KMS or cloud HSM so you control revocation.',
      ],
    }),
    hsm: () => ({
      title: 'On-prem key safes (HSM)',
      paragraphs: [
        'Tamper-resistant physical hardware security modules owned and operated in your data centres, doubled for High Availability.',
      ],
    }),
    red: () => ({
      title: 'Redaction gateway licence',
      paragraphs: [
        'Software that detects PII, account numbers and sensitive entities, replaces them with reversible tokens before calling the cloud model and restores them locally.',
      ],
    }),
    log: () => ({
      title: 'Logging, SIEM and audit trail',
      paragraphs: [
        'Immutable prompt, response and tool-call audit storage streamed into your enterprise SIEM for compliance and incident investigation.',
      ],
    }),
    evals: () => ({
      title: 'Evals, observability and guardrails',
      paragraphs: [
        'Continuous tracing, hallucination and groundedness evaluations (including LLM-as-a-judge token spend) plus runtime prompt-injection and policy guardrails.',
      ],
    }),
    api: () => ({
      title: 'Model token fees (pay per use)',
      paragraphs: [
        `Pay-per-token fees on ${prov.service}, accounting for input/output mix, prompt caching, batch API discounts, enterprise discounts and regional processing premiums.`,
      ],
    }),
    sov: () => ({
      title: 'Sovereign model token fees',
      paragraphs: [
        `Token fees on ${loc.sovereign.name} using ${evaluation.resolvedSovModel.name}${
          scenario.routeSimpleTasks ? ` (routing simple work to ${evaluation.resolvedSovSmallModel.name})` : ''
        } plus the sovereign infrastructure premium.`,
      ],
    }),
    redsrv: () => ({
      title: 'Redaction gateway servers',
      paragraphs: [
        'Dedicated on-premise servers running the PII detection and redaction models, doubled across sites when High Availability is enabled.',
      ],
    }),
    gpu: () => ({
      title: 'GPU servers',
      paragraphs: [
        '8-GPU enterprise inference nodes sized for peak annualised token volume, with a minimum of 2 active nodes (4 across two sites in HA mode) plus 1 test and tuning node. Refresh beyond hardware life is pro-rated net of residual value.',
      ],
    }),
    gpusw: () => ({
      title: 'AI platform software licences',
      paragraphs: [
        'Annual enterprise inference stack licensing (such as NVIDIA AI Enterprise or OpenShift AI) charged per GPU across active and staging nodes.',
      ],
    }),
    power: () => ({
      title: 'Power and cooling',
      paragraphs: [
        'Server power draw multiplied by average load factor (accounting for idle periods versus peak TDP), data-centre PUE overhead and local business electricity rate.',
      ],
    }),
    colo: () => ({
      title: 'Data-centre rack space',
      paragraphs: [
        'Tier III or IV colocation cabinets, redundant power feeds and physical security per GPU server per year.',
      ],
    }),
    maint: () => ({
      title: 'Hardware support and spares',
      paragraphs: [
        'Annual vendor hardware maintenance contracts and next-business-day spare replacement as a percentage of purchase price.',
      ],
    }),
    staff: () => ({
      title: 'Platform and MLOps team',
      paragraphs: [
        'Loaded annual cost for cloud architects, MLOps, security and (for on-premise) GPU infrastructure engineers. High Availability adds on-call cover and large GPU clusters above 8 nodes add extra infra FTEs.',
      ],
    }),
    reg: () => ({
      title: 'Outsourcing oversight and audits',
      paragraphs: [
        `Third-party risk management, vendor audits and supervisory notifications to ${loc.supervisor}. Highest on public hyperscalers and lowest on-premise.`,
      ],
    }),
    pen: () => ({
      title: 'Security testing and AI red-teaming',
      paragraphs: [
        'Annual penetration testing plus adversarial AI red-teaming to probe for prompt injection, data leakage and guardrail bypasses.',
      ],
    }),
    churn: () => ({
      title: 'Re-approving model upgrades',
      paragraphs: [
        'Cloud providers retire older model snapshots every 12 to 18 months. Regulated firms must re-run eval suites and risk approvals on each upgrade. On-premise lets you control upgrade timing.',
      ],
    }),
    ft: () => ({
      title: 'Open-model tuning and evals',
      paragraphs: [
        'Ongoing prompt engineering, domain fine-tuning and evaluation runs to narrow the quality gap between open-weight and frontier commercial models.',
      ],
    }),
    exit: () => ({
      title: regime.exitPlanName,
      paragraphs: [
        `One-off design and periodic testing of a documented exit plan for leaving a critical cloud provider, expected by ${loc.supervisor}.`,
      ],
    }),
    aiact: () => ({
      title: regime.aiLawName,
      paragraphs: [regime.aiLawDetail],
    }),
    rework: () => ({
      title: 'Rework from failed tasks',
      paragraphs: [
        'Conversations where the model produces an incomplete or wrong answer that a staff member must spot and fix. Hard tasks fail more often and take longer to repair.',
      ],
    }),
    advnote: () => ({
      title: 'About Advanced inputs',
      paragraphs: [
        'Every assumption on this tab is editable and recalculates totals immediately. Hardware, team, network and build costs are typical enterprise estimates rather than binding quotes. They are never overwritten when you click Get latest data.',
      ],
    }),
    prices: () => ({
      title: 'Editable model price list',
      paragraphs: [
        'All token prices are in USD per 1M tokens and converted at your active FX rate. You can edit any model price here to test custom negotiated quotes or hypothetical price drops. Clicking Get latest data pulls fresh vendor list prices.',
      ],
    }),
    tiers: () => ({
      title: 'Model calls, tokens per call and rework',
      paragraphs: [
        'Agentic workflows loop through planning, tool calls and verification. Each step re-sends instructions and accumulated context so token volume grows much faster than conversation count.',
      ],
    }),
    succ: () => ({
      title: 'Task success rate by model class',
      paragraphs: [
        'Percentage of tasks completed right first time without human rework. Frontier models lead on hard multi-step work while small and open-weight models give up more accuracy as complexity rises. Hybrid loses extra points where redaction strips useful context.',
      ],
    }),
    cloud: () => ({
      title: `Public cloud (${prov.short})`,
      paragraphs: [
        `${prov.service} in ${region.name} with customer-managed keys, private connectivity and ${evaluation.resolvedMainModel.name}.`,
        scenario.location === 'us'
          ? 'Processing stays in the United States under US law. Fastest route to production with top frontier models.'
          : 'Fastest route to production with the strongest frontier models, though US parent-company jurisdiction (such as the CLOUD Act) remains a discussion point for regulated boards.',
      ],
    }),
    sovereign: () => ({
      title: `Sovereign cloud: ${loc.sovereign.name}`,
      paragraphs: [
        loc.sovereign.description,
        loc.sovereign.usesCommercialModels
          ? 'Because US GovCloud hosts commercial frontier models, this option keeps commercial-tier accuracy with a compliance surcharge.'
          : 'Locally operated infrastructure gives stronger legal sovereignty, usually with higher unit token prices and an open-weight model catalogue.',
      ],
    }),
    hybrid: () => ({
      title: 'Hybrid (local RAG and redaction)',
      paragraphs: [
        `Sensitive documents, vector search and a PII redaction gateway stay on-premise in ${loc.name}, sending only pseudonymised prompts to ${evaluation.resolvedMainModel.name} on ${prov.short}.`,
        'Two trade-offs to weigh: pseudonymised data can still count as personal data under privacy law and stripping context lowers accuracy on hard tasks. In HA mode, the on-premise half must also run redundantly across two sites.',
      ],
    }),
    onprem: () => ({
      title: 'On-premise (owned GPUs)',
      paragraphs: [
        `Open-weight models (${evaluation.resolvedSovModel.name}) running on GPU servers you own inside data centres in ${loc.name}.`,
        'Full control and zero per-token vendor bills, balanced against steep Day-1 GPU capex, power and cooling, a larger infrastructure team and lower accuracy on the hardest agentic work.',
      ],
    }),
  };

  const fn = map[key];
  if (fn) return fn();
  return {
    title: 'Assumption detail',
    paragraphs: [
      'Adjust this input in Advanced inputs to test how sensitive the total cost of ownership is to your organisation.',
    ],
  };
}
