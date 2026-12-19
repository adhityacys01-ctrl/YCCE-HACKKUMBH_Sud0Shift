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
  NeuronAnalyzeResponseSchema,
  NeuronGeneDetailResponseSchema,
  NeuronStatusResponseSchema,
  PredictionResponseSchema,
  ProvenanceKindSchema,
  TissueAnalyzeResponseSchema,
  TissueCompareResponseSchema,
  TissueContextStatusResponseSchema,
  UncertaintyResponseSchema,
} from "../src/lib/validation/schemas";
import { ApiClient, ApiError } from "../src/lib/api/client";
import { useAppStore } from "../src/stores/appStore";

describe("Btwin Foundation", () => {
  test("navigation includes all 7 approved Btwin routes including /neuron-explorer", () => {
    expect(NAVIGATION_ITEMS.map((item) => item.href)).toEqual([
      "/",
      "/datasets",
      "/simulator",
      "/lab",
      "/evaluation",
      "/tissue-context",
      "/neuron-explorer",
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

  test("Tissue Context Zod schemas validate HPA status, analyze, and compare payloads", () => {
    expect(
      TissueContextStatusResponseSchema.parse({
        status: "ready",
        dataset_ready: true,
        hpa_version: "26.0",
        unique_genes: 20162,
        unique_tissues: 51,
        valid_measurements: 1026292,
        cached_predictions: 1,
        available_cell_lines: ["K562", "RPE1", "HEPG2"],
        safeguard_notice:
          "Tissue Context uses reference human tissue RNA expression to interpret cell-line perturbation predictions. It does not predict or validate the actual response of human tissues.",
        provenance: "observed",
      }).unique_tissues,
    ).toBe(51);

    expect(
      TissueAnalyzeResponseSchema.parse({
        cell_line: "K562",
        dataset_id: "k562",
        target_gene: "AATF",
        split: "blind",
        tissue: "Liver",
        tissue_id: "liver",
        min_ntpm: 1.0,
        top_k: 50,
        model_version: "Ridge+ResidualMLP-10xEnsemble-v3.0 (RTX3050)",
        prediction_cache_hit: false,
        total_predicted_genes: 2000,
        matched_genes: 1858,
        tissue_relevant_genes: 1782,
        below_threshold_genes: 75,
        missing_measurement_genes: 1,
        ambiguous_genes: 0,
        unmatched_genes: 142,
        mapping_coverage: 0.929,
        results: [
          {
            gene: "PRG2",
            ensembl_id: "ENSG00000186652",
            predicted_delta: 0.66159,
            predicted_uncertainty: 0.40126,
            ntpm: 2.4,
            direction: "increase",
            mapping_status: "matched",
            tissue_relevant: true,
            ranking_score: 0.66159,
          },
        ],
        all_genes: [],
        heatmap_tissues: [{ tissue_id: "liver", tissue_name: "Liver" }],
        heatmap_rows: [
          {
            gene: "PRG2",
            ensembl_id: "ENSG00000186652",
            predicted_delta: 0.66159,
            ntpm_by_tissue: [null],
          },
        ],
        interpretation_summary: "1782 genes qualify in Liver at >= 1 nTPM.",
        safeguard_notice:
          "Tissue Context uses reference human tissue RNA expression to interpret cell-line perturbation predictions. It does not predict or validate the actual response of human tissues.",
        provenance: "predicted",
      }).heatmap_rows[0].ntpm_by_tissue[0],
    ).toBeNull();

    expect(
      TissueCompareResponseSchema.parse({
        cell_line: "K562",
        dataset_id: "k562",
        target_gene: "AATF",
        split: "blind",
        tissue_a: "Liver",
        tissue_a_id: "liver",
        tissue_b: "Cerebral Cortex",
        tissue_b_id: "cerebral_cortex",
        min_ntpm: 1.0,
        model_version: "Ridge+ResidualMLP-10xEnsemble-v3.0 (RTX3050)",
        prediction_cache_hit: true,
        total_predicted_genes: 2000,
        matched_genes: 1858,
        mapping_coverage: 0.929,
        expressed_both_count: 1749,
        only_tissue_a_count: 33,
        only_tissue_b_count: 29,
        below_threshold_both_count: 47,
        unmatched_or_missing_count: 142,
        tissue_a_relevant_count: 1782,
        tissue_b_relevant_count: 1778,
        comparison_rows: [
          {
            gene: "CDKN1A",
            ensembl_id: "ENSG00000124762",
            predicted_delta: -0.45,
            predicted_uncertainty: 0.12,
            direction: "decrease",
            mapping_status_a: "matched",
            mapping_status_b: "matched",
            ntpm_a: 15.2,
            ntpm_b: 0.4,
            category: "only_a",
            ranking_score: 0.45,
          },
        ],
        interpretation_summary: "Side-by-side HPA comparison completed.",
        safeguard_notice:
          "Tissue Context uses reference human tissue RNA expression to interpret cell-line perturbation predictions. It does not predict or validate the actual response of human tissues.",
        provenance: "predicted",
      }).prediction_cache_hit,
    ).toBe(true);
  });

  test("Neuron Explorer Zod schemas validate GSE152988 status, analyze, and gene detail payloads", () => {
    expect(
      NeuronStatusResponseSchema.parse({
        status: "ready",
        dataset_ready: true,
        accession: "GSE152988",
        pubmed_id: "34031600",
        study: "Tian et al. (2021), Nature Neuroscience",
        cell_type: "Human iPSC-derived neurons",
        target_gene: "PSAP",
        experiment_id: "PSAP_KO_vs_WT",
        contrast_verified: true,
        total_measured_genes: 14254,
        valid_padj_genes: 9534,
        valid_pvalue_genes: 14223,
        missing_padj_genes: 4720,
        safeguard_notice:
          "Experimentally measured neuronal gene expression changes from Tian et al. are provided as a biological reference. These are not predictions produced by the Btwin model.",
        provenance: "observed",
      }).accession,
    ).toBe("GSE152988");

    expect(
      NeuronAnalyzeResponseSchema.parse({
        experiment: "PSAP_KO_vs_WT",
        cell_type: "Human iPSC-derived neurons",
        target_gene: "PSAP",
        contrast_label: "PSAP Knockout relative to Wild Type: log2(PSAPKO / WT)",
        contrast_verified: true,
        max_adjusted_pvalue: 0.05,
        min_absolute_log2fc: 1.0,
        top_k: 20,
        sort_top_by: "abs_log2fc",
        cache_hit: false,
        summary: {
          total_measured_genes: 14254,
          valid_padj_genes: 9534,
          valid_pvalue_genes: 14223,
          upregulated_genes: 25,
          downregulated_genes: 30,
          significant_genes: 55,
          not_significant_genes: 9479,
          missing_significance_genes: 4720,
        },
        top_changes: [
          {
            ensembl_id: "ENSG00000197746",
            gene_symbol: "PSAP",
            base_mean: 437.8977,
            log2fc: -1.643472,
            raw_log2fc: 1.643472,
            lfc_se: 0.088405,
            stat: -18.590195,
            pvalue: 3.85e-77,
            padj: 3.68e-73,
            classification: "Downregulated",
          },
        ],
        volcano: {
          pvalue_scale: "padj",
          ensembl_ids: ["ENSG00000197746"],
          genes: ["PSAP"],
          log2fc: [-1.64347],
          neg_log10_p: [72.434],
          pvalue_values: [3.68e-73],
          padj_values: [3.68e-73],
          classifications: ["Downregulated"],
          plotted_count: 1,
          excluded_missing_count: 4720,
          clamped_zero_count: 0,
        },
        table_total: 14254,
        page: 1,
        page_size: 12,
        genes_page: [],
        biological_context_summary: "Tian et al. (2021) GSE152988 PSAP KO vs WT summary.",
        safeguard_notice:
          "Experimentally measured neuronal gene expression changes from Tian et al. are provided as a biological reference. These are not predictions produced by the Btwin model.",
        provenance: "observed",
      }).summary.significant_genes,
    ).toBe(55);

    expect(
      NeuronGeneDetailResponseSchema.parse({
        query: "PSAP",
        matches: [
          {
            ensembl_id: "ENSG00000197746",
            gene_symbol: "PSAP",
            base_mean: 437.8977,
            log2fc: -1.643472,
            raw_log2fc: 1.643472,
            lfc_se: 0.088405,
            stat: -18.590195,
            pvalue: 3.85e-77,
            padj: 3.68e-73,
            classification: "Downregulated",
          },
        ],
        go_biological_process: ["Sphingolipid Metabolic Process (GO:0006665)"],
        hpa_reference_expression: [
          {
            tissue_id: "cerebral_cortex",
            tissue_name: "Cerebral Cortex",
            ntpm: 1084.2,
            status: "matched",
          },
        ],
        source_separation_notice: "Separate experimental vs annotation sources.",
        safeguard_notice:
          "Experimentally measured neuronal gene expression changes from Tian et al. are provided as a biological reference. These are not predictions produced by the Btwin model.",
        provenance: "observed",
      }).matches[0].classification,
    ).toBe("Downregulated");
  });
});
