import { describe, expect, test } from "bun:test";
import {
  BATCH_SIZE,
  EXPERIMENT_EXECUTION_STATES,
  MAX_BUDGET,
  NAVIGATION_ITEMS,
  RANDOM_SEEDS_COUNT,
  ROUNDS_TOTAL,
} from "../src/lib/constants/navigation";
import {
  DatasetSummarySchema,
  EvaluationExportResponseSchema,
  ExperimentStatusResponseSchema,
  HealthResponseSchema,
  MetricsResponseSchema,
  PredictionResponseSchema,
  ProvenanceKindSchema,
  UncertaintyResponseSchema,
} from "../src/lib/validation/schemas";
import { ApiClient, ApiError } from "../src/lib/api/client";
import { useAppStore } from "../src/stores/appStore";

describe("Btwin Foundation", () => {
  test("navigation is strictly locked to the 5 approved routes", () => {
    expect(NAVIGATION_ITEMS.map((item) => item.href)).toEqual([
      "/",
      "/datasets",
      "/simulator",
      "/lab",
      "/evaluation",
    ]);
    expect(ROUNDS_TOTAL).toBe(10);
    expect(BATCH_SIZE).toBe(20);
    expect(MAX_BUDGET).toBe(200);
    expect(RANDOM_SEEDS_COUNT).toBe(5);
    expect(EXPERIMENT_EXECUTION_STATES).toEqual([
      "Idle",
      "Initializing",
      "Selecting",
      "Revealing",
      "Training",
      "Evaluating",
      "Completed",
      "Failed",
      "Cancelled",
    ]);
  });

  test("Zod schemas validate live backend payloads and reject malformed or mock provenance", () => {
    expect(
      HealthResponseSchema.parse({
        status: "ok",
        service: "btwin-med01-api",
        version: "1.0.0",
        offlineReady: true,
        gpuAvailable: true,
        gpuName: "NVIDIA GeForce RTX 3050",
        vramTotalMb: 5825,
        vramAllocatedMb: 44,
        activeDatasetId: "k562",
        timestamp: "2026-12-18T00:00:00Z",
        provenance: "observed",
      }).provenance,
    ).toBe("observed");

    expect(
      DatasetSummarySchema.parse({
        id: "k562",
        name: "K562 Essential CRISPRi",
        cellLine: "K562",
        filename: "K562_essential_normalized_bulk_01.h5ad",
        fileSizeBytes: 79766954,
        fileSizeLabel: "76.07 MB",
        citation: "Replogle et al., Cell 2022",
        hvgCount: 2000,
        splits: {
          trainCount: 1399,
          devCount: 247,
          blindCount: 411,
          controlCount: 109,
          totalPerturbations: 2057,
          leakageVerified: true,
          splitSeed: 42,
        },
        sha256: "abc123",
        status: "ready",
        isActive: true,
        provenance: "observed",
      }).provenance,
    ).toBe("observed");

    expect(
      ExperimentStatusResponseSchema.parse({
        experimentId: "exp-k562-42",
        datasetId: "k562",
        state: "Idle",
        currentRound: 0,
        roundsTotal: 10,
        batchSize: 20,
        budgetUsed: 0,
        maxBudget: 200,
        seed: 42,
        randomSeedsCount: 5,
        startedAt: null,
        updatedAt: "2026-12-18T00:00:00Z",
        elapsedMs: 0,
        vramPeakMb: null,
        latestRound: null,
        errorMessage: null,
        provenance: "observed",
      }).state,
    ).toBe("Idle");

    expect(
      MetricsResponseSchema.parse({
        datasetId: "k562",
        experimentId: null,
        evaluatedAt: "2026-12-18T00:00:00Z",
        pds: 0.7296,
        des: 0.1383,
        deltaPearsonDegs: 0.562,
        mae: 0.1524,
        alcAuc: 0.6905,
        spearmanRho: 0.1968,
        leakageVerified: true,
        evaluator: "ArcInstitute/cell-eval2==0.22.0",
        provenance: "observed",
        baselines: [
          {
            modelName: "Btwin Residual MLP Ensemble",
            isMandatoryBaseline: false,
            pds: 0.7296,
            des: 0.1383,
            deltaPearsonDegs: 0.562,
            mae: 0.1524,
            alcAuc: 0.6905,
            spearmanRho: 0.1968,
            seedsEvaluated: 5,
            beatsPerturbationMean: true,
            beatsRandomAcquisition: true,
            notes: null,
            provenance: "observed",
          },
        ],
      }).baselines.length,
    ).toBe(1);

    expect(
      UncertaintyResponseSchema.parse({
        datasetId: "k562",
        estimator: "5-Member Residual MLP Deep Ensemble",
        spearmanRho: 0.1968,
        pValue: 0.000059,
        ece: null,
        points: [],
        summaryByQuantile: [],
        provenance: "observed",
      }).provenance,
    ).toBe("observed");

    expect(
      EvaluationExportResponseSchema.parse({
        datasetId: "k562",
        experimentId: null,
        commitSha: "09eed02",
        datasetHash: "abc123",
        splitSeed: 42,
        reproducibilityCommand: "python -m backend.ml.train_dataset --dataset k562",
        offlineVerified: true,
        vramPeakMb: 133.75,
        totalRuntimeMs: 472430,
        markdownReport: "# EVAL_REPORT.md",
        generatedAt: "2026-12-18T00:00:00Z",
        provenance: "observed",
      }).offlineVerified,
    ).toBe(true);

    expect(
      PredictionResponseSchema.parse({
        datasetId: "k562",
        targetGene: "AATF",
        split: "blind",
        hvgCount: 2000,
        predictedDeltaYNorm: 5.34,
        observedAvailable: false,
        meanEpistemicSigma: 0.08,
        maxEpistemicSigma: 0.51,
        topDegs: [
          {
            geneSymbol: "FTL",
            ensemblId: null,
            deltaY: 1.09,
            observedDeltaY: null,
            epistemicSigma: 0.24,
            zScore: 8.4,
            fdr: 0.0,
            isDeg: true,
          },
        ],
        deltaYDistribution: [0.1, 0.5],
        priorContext: [
          {
            source: "GO Pathway Enrichment",
            identifier: "GO:0042254",
            label: "Ribosome Biogenesis (5/20 DEGs, p=0.0002)",
            score: 3.7,
          },
        ],
        latencyMs: 12.5,
        modelVersion: "HybridRidge-ResidualMLP-v2.0",
        seed: 42,
        provenance: "predicted",
      }).observedAvailable,
    ).toBe(false);

    expect(() => ProvenanceKindSchema.parse("illustrative_mock")).toThrow();
    expect(() =>
      HealthResponseSchema.parse({ status: "ok", version: 123 }),
    ).toThrow();
  });

  test("ApiClient surfaces network errors without silent fallback", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    try {
      const client = new ApiClient({
        baseUrl: "http://127.0.0.1:1",
        defaultTimeoutMs: 500,
        maxGetRetries: 0,
      });

      await expect(client.get("/health")).rejects.toBeInstanceOf(ApiError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("dataset switch guard requires explicit confirmation", () => {
    useAppStore.setState({
      activeDatasetId: "k562",
      pendingDatasetSwitchId: null,
    });

    useAppStore.getState().requestDatasetSwitch("rpe1");
    expect(useAppStore.getState().activeDatasetId).toBe("k562");
    expect(useAppStore.getState().pendingDatasetSwitchId).toBe("rpe1");

    useAppStore.getState().cancelDatasetSwitch();
    expect(useAppStore.getState().activeDatasetId).toBe("k562");
    expect(useAppStore.getState().pendingDatasetSwitchId).toBeNull();

    useAppStore.getState().requestDatasetSwitch("rpe1");
    useAppStore.getState().confirmDatasetSwitch();
    expect(useAppStore.getState().activeDatasetId).toBe("rpe1");
    expect(useAppStore.getState().pendingDatasetSwitchId).toBeNull();
  });
});
