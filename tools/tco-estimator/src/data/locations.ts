import type {
  CloudProviderId,
  HostingOption,
  LocationConfig,
  LocationId,
  RegimeConfig,
} from '../engine/types';

export const CLOUD_PROVIDERS: Record<
  CloudProviderId,
  {
    id: CloudProviderId;
    name: string;
    short: string;
    service: string;
    hostingTag: HostingOption;
  }
> = {
  az: {
    id: 'az',
    name: 'Microsoft Azure',
    short: 'Azure',
    service: 'Azure AI Foundry / OpenAI',
    hostingTag: 'Azure OpenAI',
  },
  aws: {
    id: 'aws',
    name: 'Amazon Web Services',
    short: 'AWS',
    service: 'Amazon Bedrock',
    hostingTag: 'AWS Bedrock',
  },
  gcp: {
    id: 'gcp',
    name: 'Google Cloud',
    short: 'Google Cloud',
    service: 'Google Vertex AI',
    hostingTag: 'Google Vertex AI',
  },
  api: {
    id: 'api',
    name: 'Direct Model API',
    short: 'Direct API',
    service: 'Direct vendor API',
    hostingTag: 'API',
  },
};

export const REGIMES: Record<string, RegimeConfig> = {
  eu: {
    id: 'eu',
    haName: 'DORA high availability',
    haDetail:
      'DORA (the EU Digital Operational Resilience Act) and national supervisors expect critical services to survive losing a site or network link and require a tested exit plan for critical ICT providers.',
    aiLawName: 'EU AI Act compliance',
    aiLawDetail:
      'Covers documentation, risk management, human oversight and conformity checks for high-risk AI use cases such as creditworthiness or regulated decisions.',
    aiComplianceUsd: 44000,
    exitPlanName: 'DORA exit plan',
  },
  uk: {
    id: 'uk',
    haName: 'Operational resilience (PRA/FCA)',
    haDetail:
      'PRA and FCA operational resilience rules require important business services to stay within impact tolerances. Outsourcing falls under PRA SS2/21 and major cloud providers sit under the critical third parties regime.',
    aiLawName: 'UK AI governance',
    aiLawDetail:
      'The UK applies sector rules rather than a single AI Act, including PRA model risk principles (SS1/23), the Consumer Duty and SM&CR accountability.',
    aiComplianceUsd: 34000,
    exitPlanName: 'Exit plan (SS2/21)',
  },
  ch: {
    id: 'ch',
    haName: 'FINMA operational resilience',
    haDetail:
      'FINMA Circular 2023/1 requires critical functions to survive severe disruption and FINMA outsourcing rules govern cloud providers.',
    aiLawName: 'FINMA AI governance',
    aiLawDetail:
      'FINMA Guidance 08/2024 expects banks to govern AI risks through inventories, risk classification, testing and explainability.',
    aiComplianceUsd: 34000,
    exitPlanName: 'Exit plan (FINMA)',
  },
  us: {
    id: 'us',
    haName: 'Operational resilience',
    haDetail:
      'Interagency guidance from the OCC, Federal Reserve and FDIC covers third-party risk management and operational resilience for critical cloud services.',
    aiLawName: 'Model risk management (SR 11-7)',
    aiLawDetail:
      'Supervisors apply SR 11-7 model risk management expectations to AI models alongside state-level privacy and AI rules.',
    aiComplianceUsd: 38000,
    exitPlanName: 'Exit plan',
  },
  sg: {
    id: 'sg',
    haName: 'MAS resilience',
    haDetail:
      'MAS Technology Risk Management, Outsourcing and Business Continuity guidelines set resilience bars for critical systems and cloud providers.',
    aiLawName: 'MAS AI risk management',
    aiLawDetail:
      'MAS expects financial institutions to maintain AI inventories, materiality ratings and lifecycle controls.',
    aiComplianceUsd: 33000,
    exitPlanName: 'Exit plan (MAS)',
  },
  in: {
    id: 'in',
    haName: 'RBI resilience',
    haDetail:
      'The RBI Master Direction on outsourcing of IT services sets business continuity and audit expectations for critical cloud workloads.',
    aiLawName: 'AI and data governance',
    aiLawDetail:
      'Combines responsible AI governance expectations with India Digital Personal Data Protection Act controls.',
    aiComplianceUsd: 26000,
    exitPlanName: 'Exit plan (RBI)',
  },
  ae: {
    id: 'ae',
    haName: 'CBUAE resilience',
    haDetail:
      'Central Bank of the UAE outsourcing and business continuity rules apply to critical services operated by third parties.',
    aiLawName: 'UAE AI and data rules',
    aiLawDetail:
      'Covers the UAE Personal Data Protection Law and sector-level AI governance requirements.',
    aiComplianceUsd: 28000,
    exitPlanName: 'Exit plan',
  },
};

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  GBP: '£',
  EUR: '€',
  CHF: 'CHF ',
  SGD: 'S$',
  INR: '₹',
  AED: 'AED ',
  AUD: 'A$',
  CAD: 'C$',
  JPY: '¥',
};

export const LOCATIONS: Record<LocationId, LocationConfig> = {
  uk: {
    id: 'uk',
    name: 'United Kingdom',
    currency: 'GBP',
    symbol: '£',
    defaultFxPerUsd: 0.79,
    regimeId: 'uk',
    supervisor: 'PRA/FCA',
    fteSalaryLocal: 115000,
    kwhLocal: 0.22,
    coloLocal: 20000,
    circuitYrLocal: 40000,
    circuitSetupLocal: 15000,
    regions: {
      az: { name: 'UK South (London)', inCountry: true, defaultPremiumPct: 10 },
      aws: { name: 'eu-west-2 (London)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'europe-west2 (London)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor global / UK-EU API endpoint', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'UK-owned AI cloud',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'A UK-operated GPU cloud such as BT Sovereign Cloud with Nscale or Civo. Capacity is growing but open-weight model choice is narrower than hyperscalers.',
    },
  },
  de: {
    id: 'de',
    name: 'Germany',
    currency: 'EUR',
    symbol: '€',
    defaultFxPerUsd: 0.92,
    regimeId: 'eu',
    supervisor: 'BaFin',
    fteSalaryLocal: 130000,
    kwhLocal: 0.2,
    coloLocal: 22000,
    circuitYrLocal: 45000,
    circuitSetupLocal: 20000,
    regions: {
      az: { name: 'Germany West Central (Frankfurt)', inCountry: true, defaultPremiumPct: 9 },
      aws: { name: 'eu-central-1 (Frankfurt)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'europe-west3 (Frankfurt)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor API (EU data residency where offered)', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'AWS European Sovereign Cloud or STACKIT',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'EU-operated infrastructure in Germany such as AWS European Sovereign Cloud or STACKIT (Schwarz Group), running open-weight models under EU operational control.',
    },
  },
  fr: {
    id: 'fr',
    name: 'France',
    currency: 'EUR',
    symbol: '€',
    defaultFxPerUsd: 0.92,
    regimeId: 'eu',
    supervisor: 'ACPR',
    fteSalaryLocal: 115000,
    kwhLocal: 0.14,
    coloLocal: 20000,
    circuitYrLocal: 42000,
    circuitSetupLocal: 18000,
    regions: {
      az: { name: 'France Central (Paris)', inCountry: true, defaultPremiumPct: 9 },
      aws: { name: 'eu-west-3 (Paris)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'europe-west9 (Paris)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor API (EU data residency where offered)', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'S3NS, Mistral or Scaleway',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'French-operated sovereign clouds including S3NS (Thales and Google Cloud), Mistral hosting or Scaleway/OVHcloud.',
    },
  },
  lu: {
    id: 'lu',
    name: 'Luxembourg',
    currency: 'EUR',
    symbol: '€',
    defaultFxPerUsd: 0.92,
    regimeId: 'eu',
    supervisor: 'CSSF',
    fteSalaryLocal: 140000,
    kwhLocal: 0.16,
    coloLocal: 24000,
    circuitYrLocal: 45000,
    circuitSetupLocal: 20000,
    regions: {
      az: { name: 'Germany West Central (Frankfurt), EU Data Zone', inCountry: false, defaultPremiumPct: 9 },
      aws: { name: 'eu-central-1 (Frankfurt)', inCountry: false, defaultPremiumPct: 10 },
      gcp: { name: 'europe-west3 (Frankfurt)', inCountry: false, defaultPremiumPct: 10 },
      api: { name: 'Vendor API (cross-border)', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'Clarence',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'Proximus Luxembourg and LuxConnect operate a disconnected sovereign cloud in Luxembourg data centres under EU and Luxembourg law.',
    },
  },
  nl: {
    id: 'nl',
    name: 'Netherlands',
    currency: 'EUR',
    symbol: '€',
    defaultFxPerUsd: 0.92,
    regimeId: 'eu',
    supervisor: 'DNB',
    fteSalaryLocal: 125000,
    kwhLocal: 0.17,
    coloLocal: 22000,
    circuitYrLocal: 45000,
    circuitSetupLocal: 20000,
    regions: {
      az: { name: 'West Europe (Amsterdam)', inCountry: true, defaultPremiumPct: 9 },
      aws: { name: 'eu-central-1 (Frankfurt, no Dutch region)', inCountry: false, defaultPremiumPct: 10 },
      gcp: { name: 'europe-west4 (Eemshaven)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor API (EU data residency where offered)', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'EU sovereign provider',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'EU-operated infrastructure such as Scaleway Amsterdam, STACKIT or AWS European Sovereign Cloud.',
    },
  },
  ch: {
    id: 'ch',
    name: 'Switzerland',
    currency: 'CHF',
    symbol: 'CHF ',
    defaultFxPerUsd: 0.88,
    regimeId: 'ch',
    supervisor: 'FINMA',
    fteSalaryLocal: 210000,
    kwhLocal: 0.19,
    coloLocal: 28000,
    circuitYrLocal: 55000,
    circuitSetupLocal: 22000,
    regions: {
      az: { name: 'Switzerland North (Zurich)', inCountry: true, defaultPremiumPct: 10 },
      aws: { name: 'eu-central-2 (Zurich)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'europe-west6 (Zurich)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor API (cross-border)', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'Swisscom Swiss AI Platform',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'Swiss-only processing in Swisscom data centres, used by regulated Swiss banks with open-weight models.',
    },
  },
  us: {
    id: 'us',
    name: 'United States',
    currency: 'USD',
    symbol: '$',
    defaultFxPerUsd: 1,
    regimeId: 'us',
    supervisor: 'OCC/Fed',
    fteSalaryLocal: 235000,
    kwhLocal: 0.1,
    coloLocal: 22000,
    circuitYrLocal: 45000,
    circuitSetupLocal: 18000,
    regions: {
      az: { name: 'US Data Zone (East US 2)', inCountry: true, defaultPremiumPct: 0 },
      aws: { name: 'us-east-1 (Virginia)', inCountry: true, defaultPremiumPct: 0 },
      gcp: { name: 'us-central1 (Iowa)', inCountry: true, defaultPremiumPct: 0 },
      api: { name: 'US vendor API endpoints', inCountry: true, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'US Government Cloud (GovCloud / Azure Gov)',
      inCountry: true,
      usesCommercialModels: true,
      description:
        'Isolated US government clouds operated by screened US persons. Unlike most non-US sovereign clouds, US GovCloud hosts commercial frontier models alongside open-weight models, at a compliance surcharge.',
    },
  },
  sg: {
    id: 'sg',
    name: 'Singapore',
    currency: 'SGD',
    symbol: 'S$',
    defaultFxPerUsd: 1.34,
    regimeId: 'sg',
    supervisor: 'MAS',
    fteSalaryLocal: 195000,
    kwhLocal: 0.26,
    coloLocal: 32000,
    circuitYrLocal: 55000,
    circuitSetupLocal: 22000,
    regions: {
      az: { name: 'Southeast Asia (Singapore)', inCountry: true, defaultPremiumPct: 12 },
      aws: { name: 'ap-southeast-1 (Singapore)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'asia-southeast1 (Singapore)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor global API endpoint', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'Dedicated local Singapore AI cloud',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'A dedicated or disconnected environment in Singapore run by a local operator hosting open-weight models.',
    },
  },
  in: {
    id: 'in',
    name: 'India',
    currency: 'INR',
    symbol: '₹',
    defaultFxPerUsd: 84.5,
    regimeId: 'in',
    supervisor: 'RBI',
    fteSalaryLocal: 4500000,
    kwhLocal: 8.5,
    coloLocal: 1400000,
    circuitYrLocal: 2500000,
    circuitSetupLocal: 900000,
    regions: {
      az: { name: 'Central India (Pune)', inCountry: true, defaultPremiumPct: 12 },
      aws: { name: 'ap-south-1 (Mumbai)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'asia-south1 (Mumbai)', inCountry: true, defaultPremiumPct: 10 },
      api: { name: 'Vendor global API endpoint', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'Indian AI cloud (Yotta / IndiaAI)',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'Indian-operated GPU clouds such as Yotta and sovereign capacity under the IndiaAI Mission.',
    },
  },
  ae: {
    id: 'ae',
    name: 'United Arab Emirates',
    currency: 'AED',
    symbol: 'AED ',
    defaultFxPerUsd: 3.67,
    regimeId: 'ae',
    supervisor: 'CBUAE',
    fteSalaryLocal: 480000,
    kwhLocal: 0.3,
    coloLocal: 85000,
    circuitYrLocal: 170000,
    circuitSetupLocal: 70000,
    regions: {
      az: { name: 'UAE North (Dubai)', inCountry: true, defaultPremiumPct: 12 },
      aws: { name: 'me-central-1 (UAE)', inCountry: true, defaultPremiumPct: 10 },
      gcp: { name: 'me-central1 (Doha, Qatar)', inCountry: false, defaultPremiumPct: 10 },
      api: { name: 'Vendor global API endpoint', inCountry: false, defaultPremiumPct: 0 },
    },
    sovereign: {
      name: 'Core42 Sovereign Public Cloud',
      inCountry: true,
      usesCommercialModels: false,
      description:
        'G42 sovereign cloud with locally enforced controls and in-country UAE data residency.',
    },
  },
};

export const SORTED_LOCATION_IDS: LocationId[] = (
  Object.keys(LOCATIONS) as LocationId[]
).sort((a, b) => LOCATIONS[a].name.localeCompare(LOCATIONS[b].name));
