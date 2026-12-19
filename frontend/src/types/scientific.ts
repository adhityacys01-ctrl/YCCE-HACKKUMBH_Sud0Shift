import type { EXPERIMENT_EXECUTION_STATES } from "@/lib/constants/navigation";

export type ProvenanceKind = "observed" | "predicted";

export type BackendConnectionState =
  | "connected"
  | "disconnected"
  | "checking";

export type ExperimentExecutionState =
  (typeof EXPERIMENT_EXECUTION_STATES)[number];

export type DatasetSplitName = "train" | "dev" | "blind" | "control";

export interface HealthResponse {
  status: "ok" | "degraded" | "error";
  service: string;
  version: string;
  offlineReady: boolean;
  gpuAvailable: boolean;
  gpuName: string | null;
  vramTotalMb: number | null;
  vramAllocatedMb: number | null;
  activeDatasetId: string | null;
  timestamp: string;
  provenance: ProvenanceKind;
}

export interface DatasetSplitSummary {
  trainCount: number;
  devCount: number;
  blindCount: number;
  controlCount: number;
  totalPerturbations: number;
  leakageVerified: boolean;
  splitSeed: number;
}

export interface DatasetSummary {
  id: string;
  name: string;
  cellLine: string;
  filename: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  citation: string;
  hvgCount: number;
  splits: DatasetSplitSummary;
  sha256: string | null;
  status: "ready" | "loading" | "missing" | "error";
  isActive: boolean;
  provenance: ProvenanceKind;
}

export interface DatasetDetail extends DatasetSummary {
  geneSymbolColumn: string;
  perturbationColumn: string;
  controlLabel: string;
  topHvgPreview: string[];
  priorSources: string[];
  createdAt: string;
  notes: string | null;
}

export interface GeneEntry {
  geneId: string;
  symbol: string;
  ensemblId: string | null;
  split: DatasetSplitName | "unassigned";
  isHvg: boolean;
  isPerturbable: boolean;
  priorSources: string[];
  goTerms: string[];
  pathway: string | null;
  meanControlExpression: number | null;
  uncertaintyScore: number | null;
}

export interface GeneDirectoryResponse {
  datasetId: string;
  total: number;
  limit: number;
  offset: number;
  genes: GeneEntry[];
  provenance: ProvenanceKind;
}

export interface PredictionRequest {
  datasetId: string;
  targetGene: string;
  topKDegs?: number;
  includePriors?: boolean;
  seed?: number;
}

export interface PredictedGeneShift {
  geneSymbol: string;
  ensemblId: string | null;
  deltaY: number;
  observedDeltaY?: number | null;
  epistemicSigma: number;
  zScore: number;
  fdr: number | null;
  isDeg: boolean;
}

export interface BiologicalPriorContext {
  source: string;
  identifier: string;
  label: string;
  score: number | null;
}

export interface PredictionResponse {
  datasetId: string;
  targetGene: string;
  split: "train" | "dev" | "blind" | "unseen";
  hvgCount: number;
  predictedDeltaYNorm: number;
  observedAvailable?: boolean;
  meanEpistemicSigma: number;
  maxEpistemicSigma: number;
  topDegs: PredictedGeneShift[];
  deltaYDistribution: number[];
  priorContext: BiologicalPriorContext[];
  latencyMs: number;
  modelVersion: string;
  seed: number;
  provenance: ProvenanceKind;
}

export interface AcquisitionCandidate {
  geneSymbol: string;
  ensemblId: string | null;
  acquisitionScore: number;
  epistemicSigma: number;
  diversityBonus: number;
  predictedImpactNorm: number;
  priorSummary: string;
  selectedInRound: number;
  revealedObservedDeltaNorm: number | null;
  provenance: ProvenanceKind;
}

export interface ExperimentRound {
  round: number;
  state: ExperimentExecutionState;
  genesSelectedCount: number;
  cumulativeRevealedCount: number;
  remainingBudget: number;
  pds: number | null;
  des: number | null;
  deltaPearsonDegs: number | null;
  mae: number | null;
  alcAucSoFar: number | null;
  randomBaselineMeanPds: number | null;
  randomBaselineStdPds: number | null;
  spearmanRho: number | null;
  durationMs: number | null;
  selectedGenes: AcquisitionCandidate[];
  completedAt: string | null;
  provenance: ProvenanceKind;
}

export interface ExperimentStatusResponse {
  experimentId: string;
  datasetId: string;
  state: ExperimentExecutionState;
  currentRound: number;
  roundsTotal: number;
  batchSize: number;
  budgetUsed: number;
  maxBudget: number;
  seed: number;
  randomSeedsCount: number;
  startedAt: string | null;
  updatedAt: string;
  elapsedMs: number;
  vramPeakMb: number | null;
  latestRound: ExperimentRound | null;
  errorMessage: string | null;
  provenance: ProvenanceKind;
}

export interface ExperimentHistoryResponse {
  experimentId: string;
  datasetId: string;
  state: ExperimentExecutionState;
  rounds: ExperimentRound[];
  totalBudgetUsed: number;
  maxBudget: number;
  provenance: ProvenanceKind;
}

export interface BaselineComparisonRow {
  modelName: string;
  isMandatoryBaseline: boolean;
  pds: number | null;
  des: number | null;
  deltaPearsonDegs: number | null;
  mae: number | null;
  alcAuc: number | null;
  spearmanRho: number | null;
  seedsEvaluated: number;
  beatsPerturbationMean: boolean | null;
  beatsRandomAcquisition: boolean | null;
  notes: string | null;
  provenance: ProvenanceKind;
}

export interface MetricsResponse {
  datasetId: string;
  experimentId: string | null;
  evaluatedAt: string;
  pds: number | null;
  des: number | null;
  deltaPearsonDegs: number | null;
  mae: number | null;
  alcAuc: number | null;
  spearmanRho: number | null;
  baselines: BaselineComparisonRow[];
  leakageVerified: boolean;
  evaluator: string;
  provenance: ProvenanceKind;
}

export interface UncertaintyCalibrationPoint {
  geneSymbol: string;
  predictedSigma: number;
  observedError: number | null;
  uncertaintyBin: string;
  split: "train" | "dev" | "blind";
}

export interface UncertaintyQuantileSummary {
  quantileLabel: string;
  meanSigma: number;
  meanObservedError: number | null;
  count: number;
}

export interface UncertaintyResponse {
  datasetId: string;
  estimator: string;
  spearmanRho: number | null;
  pValue: number | null;
  ece: number | null;
  points: UncertaintyCalibrationPoint[];
  summaryByQuantile: UncertaintyQuantileSummary[];
  provenance: ProvenanceKind;
}

export interface EvaluationExportResponse {
  datasetId: string;
  experimentId: string | null;
  commitSha: string | null;
  datasetHash: string | null;
  splitSeed: number;
  reproducibilityCommand: string;
  offlineVerified: boolean;
  vramPeakMb: number | null;
  totalRuntimeMs: number | null;
  markdownReport: string;
  generatedAt: string;
  provenance: ProvenanceKind;
}

export type TissueMappingStatus =
  | "matched"
  | "ambiguous"
  | "unmatched"
  | "missing_measurement";

export type TissueDirection = "increase" | "decrease" | "neutral";

export type TissueComparisonCategory =
  | "both"
  | "only_a"
  | "only_b"
  | "below_both"
  | "unmatched_or_missing";

export interface TissueContextStatusResponse {
  status: "ready" | "initializing" | "error";
  dataset_ready: boolean;
  hpa_version: string;
  unique_genes: number;
  unique_tissues: number;
  valid_measurements: number;
  cached_predictions: number;
  available_cell_lines: string[];
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export interface TissueDirectoryItem {
  tissue_id: string;
  tissue_name: string;
  tissue_raw: string;
  gene_count: number;
  expressed_ge_1_count: number;
  median_ntpm: number;
  max_ntpm: number;
}

export interface TissueDirectoryResponse {
  hpa_version: string;
  total: number;
  tissues: TissueDirectoryItem[];
  provenance: ProvenanceKind;
}

export interface TissueContextMetadataResponse {
  module: string;
  hpa_version: string;
  source_url: string;
  download_page_url: string;
  licence_page_url: string;
  license: string;
  attribution: string;
  downloaded_at: string;
  processed_at: string;
  zip_sha256: string | null;
  tsv_sha256: string | null;
  parquet_sha256: string | null;
  detected_columns: Record<string, string>;
  raw_row_count: number;
  processed_row_count: number;
  unique_ensembl_genes: number;
  unique_gene_symbols: number;
  unique_tissues: number;
  exact_duplicates_removed: number;
  duplicate_gene_tissue_pairs_resolved: number;
  duplicate_resolution_rule: string;
  missing_or_invalid_ntpm_rows: number;
  implicit_missing_gene_tissue_pairs: number;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export interface TissueAnalyzeRequest {
  cell_line: string;
  target_gene: string;
  tissue: string;
  min_ntpm?: number;
  top_k?: number;
  seed?: number;
}

export interface TissueGeneResult {
  gene: string;
  ensembl_id: string | null;
  predicted_delta: number;
  predicted_uncertainty: number;
  ntpm: number | null;
  direction: TissueDirection;
  mapping_status: TissueMappingStatus;
  tissue_relevant: boolean;
  ranking_score: number;
}

export interface TissueHeatmapColumn {
  tissue_id: string;
  tissue_name: string;
}

export interface TissueHeatmapRow {
  gene: string;
  ensembl_id: string | null;
  predicted_delta: number;
  ntpm_by_tissue: Array<number | null>;
}

export interface TissueAnalyzeResponse {
  cell_line: string;
  dataset_id: string;
  target_gene: string;
  split: "train" | "dev" | "blind" | "unseen";
  tissue: string;
  tissue_id: string;
  min_ntpm: number;
  top_k: number;
  model_version: string;
  prediction_cache_hit: boolean;
  total_predicted_genes: number;
  matched_genes: number;
  tissue_relevant_genes: number;
  below_threshold_genes: number;
  missing_measurement_genes: number;
  ambiguous_genes: number;
  unmatched_genes: number;
  mapping_coverage: number;
  results: TissueGeneResult[];
  all_genes: TissueGeneResult[];
  heatmap_tissues: TissueHeatmapColumn[];
  heatmap_rows: TissueHeatmapRow[];
  interpretation_summary: string;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export interface TissueCompareRequest {
  cell_line: string;
  target_gene: string;
  tissue_a: string;
  tissue_b: string;
  min_ntpm?: number;
  top_k?: number;
  seed?: number;
}

export interface TissueComparisonGeneRow {
  gene: string;
  ensembl_id: string | null;
  predicted_delta: number;
  predicted_uncertainty: number;
  direction: TissueDirection;
  mapping_status_a: TissueMappingStatus;
  mapping_status_b: TissueMappingStatus;
  ntpm_a: number | null;
  ntpm_b: number | null;
  category: TissueComparisonCategory;
  ranking_score: number;
}

export interface TissueCompareResponse {
  cell_line: string;
  dataset_id: string;
  target_gene: string;
  split: "train" | "dev" | "blind" | "unseen";
  tissue_a: string;
  tissue_a_id: string;
  tissue_b: string;
  tissue_b_id: string;
  min_ntpm: number;
  model_version: string;
  prediction_cache_hit: boolean;
  total_predicted_genes: number;
  matched_genes: number;
  mapping_coverage: number;
  expressed_both_count: number;
  only_tissue_a_count: number;
  only_tissue_b_count: number;
  below_threshold_both_count: number;
  unmatched_or_missing_count: number;
  tissue_a_relevant_count: number;
  tissue_b_relevant_count: number;
  comparison_rows: TissueComparisonGeneRow[];
  interpretation_summary: string;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export type NeuronClassification =
  | "Upregulated"
  | "Downregulated"
  | "Not significant"
  | "Unknown";

export type NeuronPValueScale = "padj" | "pvalue";
export type NeuronSortField =
  | "padj"
  | "pvalue"
  | "abs_log2fc"
  | "log2fc"
  | "base_mean"
  | "lfc_se"
  | "gene_symbol";

export interface NeuronStatusResponse {
  status: "ready" | "initializing" | "error";
  dataset_ready: boolean;
  accession: string;
  pubmed_id: string;
  study: string;
  cell_type: string;
  target_gene: string;
  experiment_id: string;
  contrast_verified: boolean;
  total_measured_genes: number;
  valid_padj_genes: number;
  valid_pvalue_genes: number;
  missing_padj_genes: number;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export interface NeuronExperimentInfo {
  experiment_id: string;
  label: string;
  cell_type: string;
  target_gene: string;
  raw_contrast_label: string;
  normalized_contrast_label: string;
  contrast_verified: boolean;
  verification_detail: string;
  default_max_adjusted_pvalue: number;
  default_min_absolute_log2fc: number;
}

export interface NeuronExperimentsResponse {
  experiments: NeuronExperimentInfo[];
  provenance: ProvenanceKind;
}

export interface NeuronMetadataResponse {
  module: string;
  experiment_id: string;
  accession: string;
  geo_page_url: string;
  source_url: string;
  original_filename: string;
  study: string;
  title: string;
  pubmed_id: string;
  cell_type: string;
  target_gene: string;
  geo_summary: string;
  downloaded_at: string;
  processed_at: string;
  gz_sha256: string | null;
  csv_sha256: string | null;
  parquet_sha256: string | null;
  detected_columns: Record<string, string>;
  raw_row_count: number;
  total_measured_genes: number;
  unique_ensembl_genes: number;
  unique_gene_symbols: number;
  duplicate_symbol_rows: number;
  duplicate_ensembl_removed: number;
  valid_pvalue_count: number;
  missing_pvalue_count: number;
  valid_padj_count: number;
  missing_padj_count: number;
  contrast_verified: boolean;
  inverted_to_ko_vs_wt: boolean;
  raw_contrast_label: string;
  normalized_contrast_label: string;
  verification_detail: string;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export interface NeuronAnalyzeRequest {
  experiment?: string;
  max_adjusted_pvalue?: number;
  min_absolute_log2fc?: number;
  top_k?: number;
  pvalue_scale?: NeuronPValueScale;
  sort_top_by?: "abs_log2fc" | "padj";
  search?: string;
  classification?: "all" | NeuronClassification;
  sort_by?: NeuronSortField;
  sort_asc?: boolean;
  page?: number;
  page_size?: number;
}

export interface NeuronGeneRecord {
  ensembl_id: string;
  gene_symbol: string;
  base_mean: number | null;
  log2fc: number;
  raw_log2fc: number;
  lfc_se: number;
  stat: number;
  pvalue: number | null;
  padj: number | null;
  classification: NeuronClassification;
}

export interface NeuronVolcanoData {
  pvalue_scale: NeuronPValueScale;
  ensembl_ids: string[];
  genes: string[];
  log2fc: number[];
  neg_log10_p: number[];
  pvalue_values: number[];
  padj_values: Array<number | null>;
  classifications: NeuronClassification[];
  plotted_count: number;
  excluded_missing_count: number;
  clamped_zero_count: number;
}

export interface NeuronSummaryStats {
  total_measured_genes: number;
  valid_padj_genes: number;
  valid_pvalue_genes: number;
  upregulated_genes: number;
  downregulated_genes: number;
  significant_genes: number;
  not_significant_genes: number;
  missing_significance_genes: number;
}

export interface NeuronAnalyzeResponse {
  experiment: string;
  cell_type: string;
  target_gene: string;
  contrast_label: string;
  contrast_verified: boolean;
  max_adjusted_pvalue: number;
  min_absolute_log2fc: number;
  top_k: number;
  sort_top_by: "abs_log2fc" | "padj";
  cache_hit: boolean;
  summary: NeuronSummaryStats;
  top_changes: NeuronGeneRecord[];
  volcano: NeuronVolcanoData;
  table_total: number;
  page: number;
  page_size: number;
  genes_page: NeuronGeneRecord[];
  biological_context_summary: string;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}

export interface NeuronTissueRefItem {
  tissue_id: string;
  tissue_name: string;
  ntpm: number | null;
  status: "matched" | "missing_measurement" | "unmatched";
}

export interface NeuronGeneDetailResponse {
  query: string;
  matches: NeuronGeneRecord[];
  go_biological_process: string[];
  hpa_reference_expression: NeuronTissueRefItem[];
  source_separation_notice: string;
  safeguard_notice: string;
  provenance: ProvenanceKind;
}
