import {
  BATCH_SIZE,
  DEFAULT_TOP_HVG_COUNT,
  MAX_BUDGET,
  RANDOM_SEEDS_COUNT,
  ROUNDS_TOTAL,
} from "@/lib/constants/navigation";
import type {
  DatasetDetail,
  DatasetSummary,
  EvaluationExportResponse,
  ExperimentStatusResponse,
  HealthResponse,
  MetricsResponse,
  UncertaintyResponse,
} from "@/types/scientific";

export interface DemoMockEnvelope<T> {
  readonly isDemoMock: true;
  readonly badgeLabel: "Demonstration Data (Not Live Backend Output)";
  readonly provenance: "illustrative_mock";
  readonly data: T;
}

export const DEMO_BADGE_LABEL =
  "Demonstration Data (Not Live Backend Output)" as const;

export const DEMO_HEALTH_RESPONSE: HealthResponse & {
  readonly isDemoMock: true;
} = {
  isDemoMock: true,
  status: "ok",
  service: "btwin-mock-demo",
  version: "0.0.0-mock",
  offlineReady: true,
  gpuAvailable: false,
  gpuName: null,
  vramTotalMb: null,
  vramAllocatedMb: null,
  activeDatasetId: "k562",
  timestamp: "2026-01-01T00:00:00.000Z",
  provenance: "illustrative_mock",
};

export const DEMO_DATASETS: ReadonlyArray<
  DatasetSummary & { readonly isDemoMock: true }
> = [
  {
    isDemoMock: true,
    id: "k562",
    name: "K562 Essential CRISPRi (Replogle et al., 2022)",
    cellLine: "K562",
    filename: "K562_essential_normalized_bulk_01.h5ad",
    fileSizeBytes: 79_765_012,
    fileSizeLabel: "76.07 MB",
    citation: "Replogle et al., Cell 2022",
    hvgCount: DEFAULT_TOP_HVG_COUNT,
    splits: {
      trainCount: 0,
      devCount: 0,
      blindCount: 0,
      controlCount: 0,
      totalPerturbations: 0,
      leakageVerified: false,
      splitSeed: 42,
    },
    sha256: null,
    status: "ready",
    isActive: true,
    provenance: "illustrative_mock",
  },
  {
    isDemoMock: true,
    id: "rpe1",
    name: "RPE1 CRISPRi (Replogle et al., 2022)",
    cellLine: "RPE1",
    filename: "rpe1_normalized_bulk_01.h5ad",
    fileSizeBytes: 95_347_015,
    fileSizeLabel: "90.93 MB",
    citation: "Replogle et al., Cell 2022",
    hvgCount: DEFAULT_TOP_HVG_COUNT,
    splits: {
      trainCount: 0,
      devCount: 0,
      blindCount: 0,
      controlCount: 0,
      totalPerturbations: 0,
      leakageVerified: false,
      splitSeed: 42,
    },
    sha256: null,
    status: "ready",
    isActive: false,
    provenance: "illustrative_mock",
  },
];

export const DEMO_DATASET_DETAILS: Record<
  string,
  DatasetDetail & { readonly isDemoMock: true }
> = {
  k562: {
    ...DEMO_DATASETS[0],
    geneSymbolColumn: "gene_symbol",
    perturbationColumn: "perturbation",
    controlLabel: "non-targeting",
    topHvgPreview: ["HSP90AA1", "NPM1", "MYC", "RPL11", "EEF2"],
    priorSources: ["GO", "STRING", "Harmonizome", "ESM2 (frozen)"],
    createdAt: "2026-01-01T00:00:00.000Z",
    notes:
      "Illustrative metadata stub for K562_essential_normalized_bulk_01.h5ad (76.07 MB). Connect live backend to inspect actual split counts.",
  },
  rpe1: {
    ...DEMO_DATASETS[1],
    geneSymbolColumn: "gene_symbol",
    perturbationColumn: "perturbation",
    controlLabel: "non-targeting",
    topHvgPreview: ["ACTB", "GAPDH", "TP53", "CDK1", "RPS6"],
    priorSources: ["GO", "STRING", "Harmonizome", "ESM2 (frozen)"],
    createdAt: "2026-01-01T00:00:00.000Z",
    notes:
      "Illustrative metadata stub for rpe1_normalized_bulk_01.h5ad (90.93 MB). Connect live backend to inspect actual split counts.",
  },
};

export function createDemoExperimentStatus(
  datasetId: string,
): ExperimentStatusResponse & { readonly isDemoMock: true } {
  return {
    isDemoMock: true,
    experimentId: `mock-exp-${datasetId}`,
    datasetId,
    state: "Idle",
    currentRound: 0,
    roundsTotal: ROUNDS_TOTAL,
    batchSize: BATCH_SIZE,
    budgetUsed: 0,
    maxBudget: MAX_BUDGET,
    seed: 42,
    randomSeedsCount: RANDOM_SEEDS_COUNT,
    startedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    elapsedMs: 0,
    vramPeakMb: null,
    latestRound: null,
    errorMessage: null,
    provenance: "illustrative_mock",
  };
}

export function createDemoMetricsResponse(
  datasetId: string,
): MetricsResponse & { readonly isDemoMock: true } {
  return {
    isDemoMock: true,
    datasetId,
    experimentId: null,
    evaluatedAt: "2026-01-01T00:00:00.000Z",
    pds: null,
    des: null,
    deltaPearsonDegs: null,
    mae: null,
    alcAuc: null,
    spearmanRho: null,
    leakageVerified: false,
    evaluator: "ArcInstitute/cell-eval2 (mock placeholder — not executed)",
    provenance: "illustrative_mock",
    baselines: [
      {
        modelName: "Btwin (Active Learning)",
        isMandatoryBaseline: false,
        pds: null,
        des: null,
        deltaPearsonDegs: null,
        mae: null,
        alcAuc: null,
        spearmanRho: null,
        seedsEvaluated: 0,
        beatsPerturbationMean: null,
        beatsRandomAcquisition: null,
        notes: "Illustrative placeholder only; requires live backend evaluation.",
        provenance: "illustrative_mock",
      },
      {
        modelName: "Control",
        isMandatoryBaseline: true,
        pds: null,
        des: null,
        deltaPearsonDegs: null,
        mae: null,
        alcAuc: null,
        spearmanRho: null,
        seedsEvaluated: 0,
        beatsPerturbationMean: null,
        beatsRandomAcquisition: null,
        notes: "Zero expression shift baseline (delta-y = 0).",
        provenance: "illustrative_mock",
      },
      {
        modelName: "Perturbation-Mean",
        isMandatoryBaseline: true,
        pds: null,
        des: null,
        deltaPearsonDegs: null,
        mae: null,
        alcAuc: null,
        spearmanRho: null,
        seedsEvaluated: 0,
        beatsPerturbationMean: null,
        beatsRandomAcquisition: null,
        notes: "Mean shift over training perturbations (mandatory PDS floor).",
        provenance: "illustrative_mock",
      },
      {
        modelName: "Ridge-Linear",
        isMandatoryBaseline: true,
        pds: null,
        des: null,
        deltaPearsonDegs: null,
        mae: null,
        alcAuc: null,
        spearmanRho: null,
        seedsEvaluated: 0,
        beatsPerturbationMean: null,
        beatsRandomAcquisition: null,
        notes: "L2-regularized linear baseline on frozen priors.",
        provenance: "illustrative_mock",
      },
      {
        modelName: "Uniform Random Acquisition",
        isMandatoryBaseline: true,
        pds: null,
        des: null,
        deltaPearsonDegs: null,
        mae: null,
        alcAuc: null,
        spearmanRho: null,
        seedsEvaluated: RANDOM_SEEDS_COUNT,
        beatsPerturbationMean: null,
        beatsRandomAcquisition: null,
        notes: "20 genes/round x 10 rounds averaged across 5 fixed seeds.",
        provenance: "illustrative_mock",
      },
    ],
  };
}

export function createDemoUncertaintyResponse(
  datasetId: string,
): UncertaintyResponse & { readonly isDemoMock: true } {
  return {
    isDemoMock: true,
    datasetId,
    estimator: "illustrative_mock_placeholder",
    spearmanRho: null,
    pValue: null,
    ece: null,
    points: [],
    summaryByQuantile: [],
    provenance: "illustrative_mock",
  };
}

export function createDemoEvaluationExport(
  datasetId: string,
): EvaluationExportResponse & { readonly isDemoMock: true } {
  return {
    isDemoMock: true,
    datasetId,
    experimentId: null,
    commitSha: null,
    datasetHash: null,
    splitSeed: 42,
    reproducibilityCommand: "# Connect live backend to generate verified command",
    offlineVerified: false,
    vramPeakMb: null,
    totalRuntimeMs: null,
    markdownReport:
      "# Demonstration Placeholder\n\nNo live backend evaluation has been executed. Switch to live mode to export verified `cell-eval2` results.",
    generatedAt: "2026-01-01T00:00:00.000Z",
    provenance: "illustrative_mock",
  };
}

export const DEMO_MOCK_ENVELOPE_HEALTH: DemoMockEnvelope<HealthResponse> = {
  isDemoMock: true,
  badgeLabel: DEMO_BADGE_LABEL,
  provenance: "illustrative_mock",
  data: DEMO_HEALTH_RESPONSE,
};
