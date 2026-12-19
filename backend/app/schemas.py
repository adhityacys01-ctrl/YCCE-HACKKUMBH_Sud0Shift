"""Pydantic v2 response/request models aligned 1:1 with frontend Zod schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ProvenanceKind = Literal["observed", "predicted", "illustrative_mock"]
ExperimentExecutionState = Literal[
    "Idle",
    "Initializing",
    "Selecting",
    "Revealing",
    "Training",
    "Evaluating",
    "Completed",
    "Failed",
    "Cancelled",
]


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded", "error"]
    service: str
    version: str
    offlineReady: bool
    gpuAvailable: bool
    gpuName: str | None = None
    vramTotalMb: float | None = None
    vramAllocatedMb: float | None = None
    activeDatasetId: str | None = None
    timestamp: str
    provenance: ProvenanceKind


class DatasetSplitSummary(BaseModel):
    trainCount: int
    devCount: int
    blindCount: int
    controlCount: int
    totalPerturbations: int
    leakageVerified: bool
    splitSeed: int


class DatasetSummary(BaseModel):
    id: str
    name: str
    cellLine: str
    filename: str
    fileSizeBytes: int
    fileSizeLabel: str
    citation: str
    hvgCount: int
    splits: DatasetSplitSummary
    sha256: str | None = None
    status: Literal["ready", "loading", "missing", "error"]
    isActive: bool
    provenance: ProvenanceKind


class DatasetDetail(DatasetSummary):
    geneSymbolColumn: str
    perturbationColumn: str
    controlLabel: str
    topHvgPreview: list[str]
    priorSources: list[str]
    createdAt: str
    notes: str | None = None


class GeneEntry(BaseModel):
    geneId: str
    symbol: str
    ensemblId: str | None = None
    split: Literal["train", "dev", "blind", "control", "unassigned"]
    isHvg: bool
    isPerturbable: bool
    priorSources: list[str]
    goTerms: list[str]
    pathway: str | None = None
    meanControlExpression: float | None = None
    uncertaintyScore: float | None = None


class GeneDirectoryResponse(BaseModel):
    datasetId: str
    total: int
    limit: int
    offset: int
    genes: list[GeneEntry]
    provenance: ProvenanceKind


class PredictionRequest(BaseModel):
    datasetId: str
    targetGene: str
    topKDegs: int = Field(default=50, ge=1, le=2000)
    includePriors: bool = True
    seed: int = 42


class PredictedGeneShift(BaseModel):
    geneSymbol: str
    ensemblId: str | None = None
    deltaY: float
    observedDeltaY: float | None = None
    epistemicSigma: float
    zScore: float
    fdr: float | None = None
    isDeg: bool


class BiologicalPriorContext(BaseModel):
    source: str
    identifier: str
    label: str
    score: float | None = None


class PredictionResponse(BaseModel):
    datasetId: str
    targetGene: str
    split: Literal["train", "dev", "blind", "unseen"]
    hvgCount: int
    observedAvailable: bool = False
    predictedDeltaYNorm: float
    meanEpistemicSigma: float
    maxEpistemicSigma: float
    topDegs: list[PredictedGeneShift]
    deltaYDistribution: list[float]
    priorContext: list[BiologicalPriorContext]
    latencyMs: float
    modelVersion: str
    seed: int
    provenance: ProvenanceKind


class AcquisitionCandidate(BaseModel):
    geneSymbol: str
    ensemblId: str | None = None
    acquisitionScore: float
    epistemicSigma: float
    diversityBonus: float
    predictedImpactNorm: float
    priorSummary: str
    selectedInRound: int
    revealedObservedDeltaNorm: float | None = None
    provenance: ProvenanceKind


class ExperimentRound(BaseModel):
    round: int
    state: ExperimentExecutionState
    genesSelectedCount: int
    cumulativeRevealedCount: int
    remainingBudget: int
    pds: float | None = None
    des: float | None = None
    deltaPearsonDegs: float | None = None
    mae: float | None = None
    alcAucSoFar: float | None = None
    randomBaselineMeanPds: float | None = None
    randomBaselineStdPds: float | None = None
    spearmanRho: float | None = None
    durationMs: float | None = None
    selectedGenes: list[AcquisitionCandidate]
    completedAt: str | None = None
    provenance: ProvenanceKind


class ExperimentStatusResponse(BaseModel):
    experimentId: str
    datasetId: str
    state: ExperimentExecutionState
    currentRound: int
    roundsTotal: int
    batchSize: int
    budgetUsed: int
    maxBudget: int
    seed: int
    randomSeedsCount: int
    startedAt: str | None = None
    updatedAt: str
    elapsedMs: float
    vramPeakMb: float | None = None
    latestRound: ExperimentRound | None = None
    errorMessage: str | None = None
    provenance: ProvenanceKind


class ExperimentHistoryResponse(BaseModel):
    experimentId: str
    datasetId: str
    state: ExperimentExecutionState
    rounds: list[ExperimentRound]
    totalBudgetUsed: int
    maxBudget: int
    provenance: ProvenanceKind


class StartExperimentRequest(BaseModel):
    datasetId: str
    seed: int = 42
    roundsTotal: int = 10
    batchSize: int = 20
    randomSeedsCount: int = 5


class RunNextRoundRequest(BaseModel):
    experimentId: str
    datasetId: str | None = None


class BaselineComparisonRow(BaseModel):
    modelName: str
    isMandatoryBaseline: bool
    pds: float | None = None
    des: float | None = None
    deltaPearsonDegs: float | None = None
    mae: float | None = None
    alcAuc: float | None = None
    spearmanRho: float | None = None
    seedsEvaluated: int
    beatsPerturbationMean: bool | None = None
    beatsRandomAcquisition: bool | None = None
    notes: str | None = None
    provenance: ProvenanceKind


class MetricsResponse(BaseModel):
    datasetId: str
    experimentId: str | None = None
    evaluatedAt: str
    pds: float | None = None
    des: float | None = None
    deltaPearsonDegs: float | None = None
    mae: float | None = None
    alcAuc: float | None = None
    spearmanRho: float | None = None
    baselines: list[BaselineComparisonRow]
    leakageVerified: bool
    evaluator: str
    provenance: ProvenanceKind


class UncertaintyCalibrationPoint(BaseModel):
    geneSymbol: str
    predictedSigma: float
    observedError: float | None = None
    uncertaintyBin: str
    split: Literal["train", "dev", "blind"]


class UncertaintyQuantileSummary(BaseModel):
    quantileLabel: str
    meanSigma: float
    meanObservedError: float | None = None
    count: int


class UncertaintyResponse(BaseModel):
    datasetId: str
    estimator: str
    spearmanRho: float | None = None
    pValue: float | None = None
    ece: float | None = None
    points: list[UncertaintyCalibrationPoint]
    summaryByQuantile: list[UncertaintyQuantileSummary]
    provenance: ProvenanceKind


class EvaluationExportResponse(BaseModel):
    datasetId: str
    experimentId: str | None = None
    commitSha: str | None = None
    datasetHash: str | None = None
    splitSeed: int
    reproducibilityCommand: str
    offlineVerified: bool
    vramPeakMb: float | None = None
    totalRuntimeMs: float | None = None
    markdownReport: str
    generatedAt: str
    provenance: ProvenanceKind


TissueMappingStatus = Literal["matched", "ambiguous", "unmatched", "missing_measurement"]
TissueDirection = Literal["increase", "decrease", "neutral"]
TissueComparisonCategory = Literal["both", "only_a", "only_b", "below_both", "unmatched_or_missing"]


class TissueContextStatusResponse(BaseModel):
    status: Literal["ready", "initializing", "error"]
    dataset_ready: bool
    hpa_version: str
    unique_genes: int
    unique_tissues: int
    valid_measurements: int
    cached_predictions: int
    available_cell_lines: list[str]
    safeguard_notice: str
    provenance: ProvenanceKind


class TissueDirectoryItem(BaseModel):
    tissue_id: str
    tissue_name: str
    tissue_raw: str
    gene_count: int
    expressed_ge_1_count: int
    median_ntpm: float
    max_ntpm: float


class TissueDirectoryResponse(BaseModel):
    hpa_version: str
    total: int
    tissues: list[TissueDirectoryItem]
    provenance: ProvenanceKind


class TissueContextMetadataResponse(BaseModel):
    module: str
    hpa_version: str
    source_url: str
    download_page_url: str
    licence_page_url: str
    license: str
    attribution: str
    downloaded_at: str
    processed_at: str
    zip_sha256: str | None = None
    tsv_sha256: str | None = None
    parquet_sha256: str | None = None
    detected_columns: dict[str, str]
    raw_row_count: int
    processed_row_count: int
    unique_ensembl_genes: int
    unique_gene_symbols: int
    unique_tissues: int
    exact_duplicates_removed: int
    duplicate_gene_tissue_pairs_resolved: int
    duplicate_resolution_rule: str
    missing_or_invalid_ntpm_rows: int
    implicit_missing_gene_tissue_pairs: int
    safeguard_notice: str
    provenance: ProvenanceKind


class TissueAnalyzeRequest(BaseModel):
    cell_line: str = Field(..., min_length=1)
    target_gene: str = Field(..., min_length=1)
    tissue: str = Field(..., min_length=1)
    min_ntpm: float = Field(default=1.0, ge=0.0)
    top_k: int = Field(default=50, ge=1, le=2000)
    seed: int = 42


class TissueGeneResult(BaseModel):
    gene: str
    ensembl_id: str | None = None
    predicted_delta: float
    predicted_uncertainty: float
    ntpm: float | None = None
    direction: TissueDirection
    mapping_status: TissueMappingStatus
    tissue_relevant: bool
    ranking_score: float


class TissueHeatmapColumn(BaseModel):
    tissue_id: str
    tissue_name: str


class TissueHeatmapRow(BaseModel):
    gene: str
    ensembl_id: str | None = None
    predicted_delta: float
    ntpm_by_tissue: list[float | None]


class TissueAnalyzeResponse(BaseModel):
    cell_line: str
    dataset_id: str
    target_gene: str
    split: Literal["train", "dev", "blind", "unseen"]
    tissue: str
    tissue_id: str
    min_ntpm: float
    top_k: int
    model_version: str
    prediction_cache_hit: bool
    total_predicted_genes: int
    matched_genes: int
    tissue_relevant_genes: int
    below_threshold_genes: int
    missing_measurement_genes: int
    ambiguous_genes: int
    unmatched_genes: int
    mapping_coverage: float
    results: list[TissueGeneResult]
    all_genes: list[TissueGeneResult]
    heatmap_tissues: list[TissueHeatmapColumn]
    heatmap_rows: list[TissueHeatmapRow]
    interpretation_summary: str
    safeguard_notice: str
    provenance: ProvenanceKind


class TissueCompareRequest(BaseModel):
    cell_line: str = Field(..., min_length=1)
    target_gene: str = Field(..., min_length=1)
    tissue_a: str = Field(..., min_length=1)
    tissue_b: str = Field(..., min_length=1)
    min_ntpm: float = Field(default=1.0, ge=0.0)
    top_k: int = Field(default=50, ge=1, le=2000)
    seed: int = 42


class TissueComparisonGeneRow(BaseModel):
    gene: str
    ensembl_id: str | None = None
    predicted_delta: float
    predicted_uncertainty: float
    direction: TissueDirection
    mapping_status_a: TissueMappingStatus
    mapping_status_b: TissueMappingStatus
    ntpm_a: float | None = None
    ntpm_b: float | None = None
    category: TissueComparisonCategory
    ranking_score: float


class TissueCompareResponse(BaseModel):
    cell_line: str
    dataset_id: str
    target_gene: str
    split: Literal["train", "dev", "blind", "unseen"]
    tissue_a: str
    tissue_a_id: str
    tissue_b: str
    tissue_b_id: str
    min_ntpm: float
    model_version: str
    prediction_cache_hit: bool
    total_predicted_genes: int
    matched_genes: int
    mapping_coverage: float
    expressed_both_count: int
    only_tissue_a_count: int
    only_tissue_b_count: int
    below_threshold_both_count: int
    unmatched_or_missing_count: int
    tissue_a_relevant_count: int
    tissue_b_relevant_count: int
    comparison_rows: list[TissueComparisonGeneRow]
    interpretation_summary: str
    safeguard_notice: str
    provenance: ProvenanceKind


NeuronClassification = Literal["Upregulated", "Downregulated", "Not significant", "Unknown"]
NeuronPValueScale = Literal["padj", "pvalue"]
NeuronSortField = Literal["padj", "pvalue", "abs_log2fc", "log2fc", "base_mean", "lfc_se", "gene_symbol"]


class NeuronStatusResponse(BaseModel):
    status: Literal["ready", "initializing", "error"]
    dataset_ready: bool
    accession: str
    pubmed_id: str
    study: str
    cell_type: str
    target_gene: str
    experiment_id: str
    contrast_verified: bool
    total_measured_genes: int
    valid_padj_genes: int
    valid_pvalue_genes: int
    missing_padj_genes: int
    safeguard_notice: str
    provenance: ProvenanceKind


class NeuronExperimentInfo(BaseModel):
    experiment_id: str
    label: str
    cell_type: str
    target_gene: str
    raw_contrast_label: str
    normalized_contrast_label: str
    contrast_verified: bool
    verification_detail: str
    default_max_adjusted_pvalue: float
    default_min_absolute_log2fc: float


class NeuronExperimentsResponse(BaseModel):
    experiments: list[NeuronExperimentInfo]
    provenance: ProvenanceKind


class NeuronMetadataResponse(BaseModel):
    module: str
    experiment_id: str
    accession: str
    geo_page_url: str
    source_url: str
    original_filename: str
    study: str
    title: str
    pubmed_id: str
    cell_type: str
    target_gene: str
    geo_summary: str
    downloaded_at: str
    processed_at: str
    gz_sha256: str | None = None
    csv_sha256: str | None = None
    parquet_sha256: str | None = None
    detected_columns: dict[str, str]
    raw_row_count: int
    total_measured_genes: int
    unique_ensembl_genes: int
    unique_gene_symbols: int
    duplicate_symbol_rows: int
    duplicate_ensembl_removed: int
    valid_pvalue_count: int
    missing_pvalue_count: int
    valid_padj_count: int
    missing_padj_count: int
    contrast_verified: bool
    inverted_to_ko_vs_wt: bool
    raw_contrast_label: str
    normalized_contrast_label: str
    verification_detail: str
    safeguard_notice: str
    provenance: ProvenanceKind


class NeuronAnalyzeRequest(BaseModel):
    experiment: str = "PSAP_KO_vs_WT"
    max_adjusted_pvalue: float = Field(default=0.05, gt=0.0, le=1.0)
    min_absolute_log2fc: float = Field(default=1.0, ge=0.0)
    top_k: int = Field(default=20, ge=1, le=500)
    pvalue_scale: NeuronPValueScale = "padj"
    sort_top_by: Literal["abs_log2fc", "padj"] = "abs_log2fc"
    search: str | None = None
    classification: Literal["all", "Upregulated", "Downregulated", "Not significant", "Unknown"] = "all"
    sort_by: NeuronSortField = "padj"
    sort_asc: bool = True
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=15, ge=5, le=200)


class NeuronGeneRecord(BaseModel):
    ensembl_id: str
    gene_symbol: str
    base_mean: float | None = None
    log2fc: float
    raw_log2fc: float
    lfc_se: float
    stat: float
    pvalue: float | None = None
    padj: float | None = None
    classification: NeuronClassification


class NeuronVolcanoData(BaseModel):
    pvalue_scale: NeuronPValueScale
    ensembl_ids: list[str]
    genes: list[str]
    log2fc: list[float]
    neg_log10_p: list[float]
    pvalue_values: list[float]
    padj_values: list[float | None]
    classifications: list[NeuronClassification]
    plotted_count: int
    excluded_missing_count: int
    clamped_zero_count: int


class NeuronSummaryStats(BaseModel):
    total_measured_genes: int
    valid_padj_genes: int
    valid_pvalue_genes: int
    upregulated_genes: int
    downregulated_genes: int
    significant_genes: int
    not_significant_genes: int
    missing_significance_genes: int


class NeuronAnalyzeResponse(BaseModel):
    experiment: str
    cell_type: str
    target_gene: str
    contrast_label: str
    contrast_verified: bool
    max_adjusted_pvalue: float
    min_absolute_log2fc: float
    top_k: int
    sort_top_by: Literal["abs_log2fc", "padj"]
    cache_hit: bool
    summary: NeuronSummaryStats
    top_changes: list[NeuronGeneRecord]
    volcano: NeuronVolcanoData
    table_total: int
    page: int
    page_size: int
    genes_page: list[NeuronGeneRecord]
    biological_context_summary: str
    safeguard_notice: str
    provenance: ProvenanceKind


class NeuronTissueRefItem(BaseModel):
    tissue_id: str
    tissue_name: str
    ntpm: float | None = None
    status: Literal["matched", "missing_measurement", "unmatched"]


class NeuronGeneDetailResponse(BaseModel):
    query: str
    matches: list[NeuronGeneRecord]
    go_biological_process: list[str]
    hpa_reference_expression: list[NeuronTissueRefItem]
    source_separation_notice: str
    safeguard_notice: str
    provenance: ProvenanceKind
