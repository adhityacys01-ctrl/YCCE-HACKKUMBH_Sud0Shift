import { z } from "zod";
import { EXPERIMENT_EXECUTION_STATES } from "@/lib/constants/navigation";
import type {
  AcquisitionCandidate,
  BackendConnectionState,
  BaselineComparisonRow,
  BiologicalPriorContext,
  DatasetDetail,
  DatasetSplitName,
  DatasetSplitSummary,
  DatasetSummary,
  EvaluationExportResponse,
  ExperimentExecutionState,
  ExperimentHistoryResponse,
  ExperimentRound,
  ExperimentStatusResponse,
  GeneDirectoryResponse,
  GeneEntry,
  HealthResponse,
  MetricsResponse,
  NeuronAnalyzeRequest,
  NeuronAnalyzeResponse,
  NeuronExperimentInfo,
  NeuronExperimentsResponse,
  NeuronGeneDetailResponse,
  NeuronGeneRecord,
  NeuronMetadataResponse,
  NeuronStatusResponse,
  NeuronSummaryStats,
  NeuronTissueRefItem,
  NeuronVolcanoData,
  PredictedGeneShift,
  PredictionRequest,
  PredictionResponse,
  ProvenanceKind,
  TissueAnalyzeRequest,
  TissueAnalyzeResponse,
  TissueCompareRequest,
  TissueCompareResponse,
  TissueComparisonGeneRow,
  TissueContextMetadataResponse,
  TissueContextStatusResponse,
  TissueDirectoryItem,
  TissueDirectoryResponse,
  TissueGeneResult,
  TissueHeatmapColumn,
  TissueHeatmapRow,
  UncertaintyCalibrationPoint,
  UncertaintyQuantileSummary,
  UncertaintyResponse,
} from "@/types/scientific";

export const ProvenanceKindSchema = z.enum([
  "observed",
  "predicted",
]) satisfies z.ZodType<ProvenanceKind>;

export const BackendConnectionStateSchema = z.enum([
  "connected",
  "disconnected",
  "checking",
]) satisfies z.ZodType<BackendConnectionState>;

export const ExperimentExecutionStateSchema = z.enum(
  EXPERIMENT_EXECUTION_STATES,
) satisfies z.ZodType<ExperimentExecutionState>;

export const DatasetSplitNameSchema = z.enum([
  "train",
  "dev",
  "blind",
  "control",
]) satisfies z.ZodType<DatasetSplitName>;

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded", "error"]),
  service: z.string().min(1),
  version: z.string().min(1),
  offlineReady: z.boolean(),
  gpuAvailable: z.boolean(),
  gpuName: z.string().nullable(),
  vramTotalMb: z.number().nonnegative().nullable(),
  vramAllocatedMb: z.number().nonnegative().nullable(),
  activeDatasetId: z.string().min(1).nullable(),
  timestamp: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<HealthResponse>;

export const DatasetSplitSummarySchema = z.object({
  trainCount: z.number().int().nonnegative(),
  devCount: z.number().int().nonnegative(),
  blindCount: z.number().int().nonnegative(),
  controlCount: z.number().int().nonnegative(),
  totalPerturbations: z.number().int().nonnegative(),
  leakageVerified: z.boolean(),
  splitSeed: z.number().int(),
}) satisfies z.ZodType<DatasetSplitSummary>;

export const DatasetSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  cellLine: z.string().min(1),
  filename: z.string().min(1),
  fileSizeBytes: z.number().nonnegative(),
  fileSizeLabel: z.string().min(1),
  citation: z.string().min(1),
  hvgCount: z.number().int().positive(),
  splits: DatasetSplitSummarySchema,
  sha256: z.string().nullable(),
  status: z.enum(["ready", "loading", "missing", "error"]),
  isActive: z.boolean(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<DatasetSummary>;

export const DatasetListResponseSchema = z.array(DatasetSummarySchema);

export const DatasetDetailSchema = DatasetSummarySchema.extend({
  geneSymbolColumn: z.string().min(1),
  perturbationColumn: z.string().min(1),
  controlLabel: z.string().min(1),
  topHvgPreview: z.array(z.string()),
  priorSources: z.array(z.string()),
  createdAt: z.string().min(1),
  notes: z.string().nullable(),
}) satisfies z.ZodType<DatasetDetail>;

export const GeneEntrySchema = z.object({
  geneId: z.string().min(1),
  symbol: z.string().min(1),
  ensemblId: z.string().nullable(),
  split: z.enum(["train", "dev", "blind", "control", "unassigned"]),
  isHvg: z.boolean(),
  isPerturbable: z.boolean(),
  priorSources: z.array(z.string()),
  goTerms: z.array(z.string()),
  pathway: z.string().nullable(),
  meanControlExpression: z.number().nullable(),
  uncertaintyScore: z.number().nonnegative().nullable(),
}) satisfies z.ZodType<GeneEntry>;

export const GeneDirectoryResponseSchema = z.object({
  datasetId: z.string().min(1),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  genes: z.array(GeneEntrySchema),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<GeneDirectoryResponse>;

export const PredictionRequestSchema = z.object({
  datasetId: z.string().min(1),
  targetGene: z.string().min(1),
  topKDegs: z.number().int().positive().max(2000).optional(),
  includePriors: z.boolean().optional(),
  seed: z.number().int().optional(),
}) satisfies z.ZodType<PredictionRequest>;

export const PredictedGeneShiftSchema = z.object({
  geneSymbol: z.string().min(1),
  ensemblId: z.string().nullable(),
  deltaY: z.number(),
  observedDeltaY: z.number().nullable().optional(),
  epistemicSigma: z.number().nonnegative(),
  zScore: z.number(),
  fdr: z.number().min(0).max(1).nullable(),
  isDeg: z.boolean(),
}) satisfies z.ZodType<PredictedGeneShift>;

export const BiologicalPriorContextSchema = z.object({
  source: z.string().min(1),
  identifier: z.string().min(1),
  label: z.string().min(1),
  score: z.number().nullable(),
}) satisfies z.ZodType<BiologicalPriorContext>;

export const PredictionResponseSchema = z.object({
  datasetId: z.string().min(1),
  targetGene: z.string().min(1),
  split: z.enum(["train", "dev", "blind", "unseen"]),
  hvgCount: z.number().int().positive(),
  predictedDeltaYNorm: z.number().nonnegative(),
  observedAvailable: z.boolean().optional(),
  meanEpistemicSigma: z.number().nonnegative(),
  maxEpistemicSigma: z.number().nonnegative(),
  topDegs: z.array(PredictedGeneShiftSchema),
  deltaYDistribution: z.array(z.number()),
  priorContext: z.array(BiologicalPriorContextSchema),
  latencyMs: z.number().nonnegative(),
  modelVersion: z.string().min(1),
  seed: z.number().int(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<PredictionResponse>;

export const AcquisitionCandidateSchema = z.object({
  geneSymbol: z.string().min(1),
  ensemblId: z.string().nullable(),
  acquisitionScore: z.number(),
  epistemicSigma: z.number().nonnegative(),
  diversityBonus: z.number(),
  predictedImpactNorm: z.number().nonnegative(),
  priorSummary: z.string(),
  selectedInRound: z.number().int().positive(),
  revealedObservedDeltaNorm: z.number().nonnegative().nullable(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<AcquisitionCandidate>;

export const ExperimentRoundSchema = z.object({
  round: z.number().int().nonnegative(),
  state: ExperimentExecutionStateSchema,
  genesSelectedCount: z.number().int().nonnegative(),
  cumulativeRevealedCount: z.number().int().nonnegative(),
  remainingBudget: z.number().int().nonnegative(),
  pds: z.number().nullable(),
  des: z.number().nullable(),
  deltaPearsonDegs: z.number().nullable(),
  mae: z.number().nonnegative().nullable(),
  alcAucSoFar: z.number().nullable(),
  randomBaselineMeanPds: z.number().nullable(),
  randomBaselineStdPds: z.number().nonnegative().nullable(),
  spearmanRho: z.number().min(-1).max(1).nullable(),
  durationMs: z.number().nonnegative().nullable(),
  selectedGenes: z.array(AcquisitionCandidateSchema),
  completedAt: z.string().nullable(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<ExperimentRound>;

export const ExperimentStatusResponseSchema = z.object({
  experimentId: z.string().min(1),
  datasetId: z.string().min(1),
  state: ExperimentExecutionStateSchema,
  currentRound: z.number().int().nonnegative(),
  roundsTotal: z.number().int().positive(),
  batchSize: z.number().int().positive(),
  budgetUsed: z.number().int().nonnegative(),
  maxBudget: z.number().int().positive(),
  seed: z.number().int(),
  randomSeedsCount: z.number().int().positive(),
  startedAt: z.string().nullable(),
  updatedAt: z.string().min(1),
  elapsedMs: z.number().nonnegative(),
  vramPeakMb: z.number().nonnegative().nullable(),
  latestRound: ExperimentRoundSchema.nullable(),
  errorMessage: z.string().nullable(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<ExperimentStatusResponse>;

export const ExperimentHistoryResponseSchema = z.object({
  experimentId: z.string().min(1),
  datasetId: z.string().min(1),
  state: ExperimentExecutionStateSchema,
  rounds: z.array(ExperimentRoundSchema),
  totalBudgetUsed: z.number().int().nonnegative(),
  maxBudget: z.number().int().positive(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<ExperimentHistoryResponse>;

export const BaselineComparisonRowSchema = z.object({
  modelName: z.string().min(1),
  isMandatoryBaseline: z.boolean(),
  pds: z.number().nullable(),
  des: z.number().nullable(),
  deltaPearsonDegs: z.number().nullable(),
  mae: z.number().nonnegative().nullable(),
  alcAuc: z.number().nullable(),
  spearmanRho: z.number().min(-1).max(1).nullable(),
  seedsEvaluated: z.number().int().nonnegative(),
  beatsPerturbationMean: z.boolean().nullable(),
  beatsRandomAcquisition: z.boolean().nullable(),
  notes: z.string().nullable(),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<BaselineComparisonRow>;

export const MetricsResponseSchema = z.object({
  datasetId: z.string().min(1),
  experimentId: z.string().nullable(),
  evaluatedAt: z.string().min(1),
  pds: z.number().nullable(),
  des: z.number().nullable(),
  deltaPearsonDegs: z.number().nullable(),
  mae: z.number().nonnegative().nullable(),
  alcAuc: z.number().nullable(),
  spearmanRho: z.number().min(-1).max(1).nullable(),
  baselines: z.array(BaselineComparisonRowSchema),
  leakageVerified: z.boolean(),
  evaluator: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<MetricsResponse>;

export const UncertaintyCalibrationPointSchema = z.object({
  geneSymbol: z.string().min(1),
  predictedSigma: z.number().nonnegative(),
  observedError: z.number().nonnegative().nullable(),
  uncertaintyBin: z.string().min(1),
  split: z.enum(["train", "dev", "blind"]),
}) satisfies z.ZodType<UncertaintyCalibrationPoint>;

export const UncertaintyQuantileSummarySchema = z.object({
  quantileLabel: z.string().min(1),
  meanSigma: z.number().nonnegative(),
  meanObservedError: z.number().nonnegative().nullable(),
  count: z.number().int().nonnegative(),
}) satisfies z.ZodType<UncertaintyQuantileSummary>;

export const UncertaintyResponseSchema = z.object({
  datasetId: z.string().min(1),
  estimator: z.string().min(1),
  spearmanRho: z.number().min(-1).max(1).nullable(),
  pValue: z.number().min(0).max(1).nullable(),
  ece: z.number().nonnegative().nullable(),
  points: z.array(UncertaintyCalibrationPointSchema),
  summaryByQuantile: z.array(UncertaintyQuantileSummarySchema),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<UncertaintyResponse>;

export const EvaluationExportResponseSchema = z.object({
  datasetId: z.string().min(1),
  experimentId: z.string().nullable(),
  commitSha: z.string().nullable(),
  datasetHash: z.string().nullable(),
  splitSeed: z.number().int(),
  reproducibilityCommand: z.string().min(1),
  offlineVerified: z.boolean(),
  vramPeakMb: z.number().nonnegative().nullable(),
  totalRuntimeMs: z.number().nonnegative().nullable(),
  markdownReport: z.string(),
  generatedAt: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<EvaluationExportResponse>;

export type HealthResponseInput = z.infer<typeof HealthResponseSchema>;
export type DatasetSummaryInput = z.infer<typeof DatasetSummarySchema>;
export type DatasetDetailInput = z.infer<typeof DatasetDetailSchema>;
export type GeneEntryInput = z.infer<typeof GeneEntrySchema>;
export type GeneDirectoryResponseInput = z.infer<typeof GeneDirectoryResponseSchema>;
export type PredictionRequestInput = z.infer<typeof PredictionRequestSchema>;
export type PredictionResponseInput = z.infer<typeof PredictionResponseSchema>;
export type ExperimentRoundInput = z.infer<typeof ExperimentRoundSchema>;
export type AcquisitionCandidateInput = z.infer<typeof AcquisitionCandidateSchema>;
export type ExperimentStatusResponseInput = z.infer<typeof ExperimentStatusResponseSchema>;
export type ExperimentHistoryResponseInput = z.infer<typeof ExperimentHistoryResponseSchema>;
export type BaselineComparisonRowInput = z.infer<typeof BaselineComparisonRowSchema>;
export type MetricsResponseInput = z.infer<typeof MetricsResponseSchema>;
export type UncertaintyResponseInput = z.infer<typeof UncertaintyResponseSchema>;

export const TissueMappingStatusSchema = z.enum([
  "matched",
  "ambiguous",
  "unmatched",
  "missing_measurement",
]);

export const TissueDirectionSchema = z.enum(["increase", "decrease", "neutral"]);

export const TissueComparisonCategorySchema = z.enum([
  "both",
  "only_a",
  "only_b",
  "below_both",
  "unmatched_or_missing",
]);

export const TissueContextStatusResponseSchema = z.object({
  status: z.enum(["ready", "initializing", "error"]),
  dataset_ready: z.boolean(),
  hpa_version: z.string().min(1),
  unique_genes: z.number().int().nonnegative(),
  unique_tissues: z.number().int().nonnegative(),
  valid_measurements: z.number().int().nonnegative(),
  cached_predictions: z.number().int().nonnegative(),
  available_cell_lines: z.array(z.string()),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<TissueContextStatusResponse>;

export const TissueDirectoryItemSchema = z.object({
  tissue_id: z.string().min(1),
  tissue_name: z.string().min(1),
  tissue_raw: z.string().min(1),
  gene_count: z.number().int().nonnegative(),
  expressed_ge_1_count: z.number().int().nonnegative(),
  median_ntpm: z.number().nonnegative(),
  max_ntpm: z.number().nonnegative(),
}) satisfies z.ZodType<TissueDirectoryItem>;

export const TissueDirectoryResponseSchema = z.object({
  hpa_version: z.string().min(1),
  total: z.number().int().nonnegative(),
  tissues: z.array(TissueDirectoryItemSchema),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<TissueDirectoryResponse>;

export const TissueContextMetadataResponseSchema = z.object({
  module: z.string().min(1),
  hpa_version: z.string().min(1),
  source_url: z.string().min(1),
  download_page_url: z.string().min(1),
  licence_page_url: z.string().min(1),
  license: z.string().min(1),
  attribution: z.string().min(1),
  downloaded_at: z.string(),
  processed_at: z.string(),
  zip_sha256: z.string().nullable(),
  tsv_sha256: z.string().nullable(),
  parquet_sha256: z.string().nullable(),
  detected_columns: z.record(z.string(), z.string()),
  raw_row_count: z.number().int().nonnegative(),
  processed_row_count: z.number().int().nonnegative(),
  unique_ensembl_genes: z.number().int().nonnegative(),
  unique_gene_symbols: z.number().int().nonnegative(),
  unique_tissues: z.number().int().nonnegative(),
  exact_duplicates_removed: z.number().int().nonnegative(),
  duplicate_gene_tissue_pairs_resolved: z.number().int().nonnegative(),
  duplicate_resolution_rule: z.string(),
  missing_or_invalid_ntpm_rows: z.number().int().nonnegative(),
  implicit_missing_gene_tissue_pairs: z.number().int().nonnegative(),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<TissueContextMetadataResponse>;

export const TissueAnalyzeRequestSchema = z.object({
  cell_line: z.string().min(1),
  target_gene: z.string().min(1),
  tissue: z.string().min(1),
  min_ntpm: z.number().nonnegative().optional(),
  top_k: z.number().int().positive().max(2000).optional(),
  seed: z.number().int().optional(),
}) satisfies z.ZodType<TissueAnalyzeRequest>;

export const TissueGeneResultSchema = z.object({
  gene: z.string().min(1),
  ensembl_id: z.string().nullable(),
  predicted_delta: z.number(),
  predicted_uncertainty: z.number().nonnegative(),
  ntpm: z.number().nonnegative().nullable(),
  direction: TissueDirectionSchema,
  mapping_status: TissueMappingStatusSchema,
  tissue_relevant: z.boolean(),
  ranking_score: z.number().nonnegative(),
}) satisfies z.ZodType<TissueGeneResult>;

export const TissueHeatmapColumnSchema = z.object({
  tissue_id: z.string().min(1),
  tissue_name: z.string().min(1),
}) satisfies z.ZodType<TissueHeatmapColumn>;

export const TissueHeatmapRowSchema = z.object({
  gene: z.string().min(1),
  ensembl_id: z.string().nullable(),
  predicted_delta: z.number(),
  ntpm_by_tissue: z.array(z.number().nonnegative().nullable()),
}) satisfies z.ZodType<TissueHeatmapRow>;

export const TissueAnalyzeResponseSchema = z.object({
  cell_line: z.string().min(1),
  dataset_id: z.string().min(1),
  target_gene: z.string().min(1),
  split: z.enum(["train", "dev", "blind", "unseen"]),
  tissue: z.string().min(1),
  tissue_id: z.string().min(1),
  min_ntpm: z.number().nonnegative(),
  top_k: z.number().int().positive(),
  model_version: z.string().min(1),
  prediction_cache_hit: z.boolean(),
  total_predicted_genes: z.number().int().nonnegative(),
  matched_genes: z.number().int().nonnegative(),
  tissue_relevant_genes: z.number().int().nonnegative(),
  below_threshold_genes: z.number().int().nonnegative(),
  missing_measurement_genes: z.number().int().nonnegative(),
  ambiguous_genes: z.number().int().nonnegative(),
  unmatched_genes: z.number().int().nonnegative(),
  mapping_coverage: z.number().min(0).max(1),
  results: z.array(TissueGeneResultSchema),
  all_genes: z.array(TissueGeneResultSchema),
  heatmap_tissues: z.array(TissueHeatmapColumnSchema),
  heatmap_rows: z.array(TissueHeatmapRowSchema),
  interpretation_summary: z.string().min(1),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<TissueAnalyzeResponse>;

export const TissueCompareRequestSchema = z.object({
  cell_line: z.string().min(1),
  target_gene: z.string().min(1),
  tissue_a: z.string().min(1),
  tissue_b: z.string().min(1),
  min_ntpm: z.number().nonnegative().optional(),
  top_k: z.number().int().positive().max(2000).optional(),
  seed: z.number().int().optional(),
}) satisfies z.ZodType<TissueCompareRequest>;

export const TissueComparisonGeneRowSchema = z.object({
  gene: z.string().min(1),
  ensembl_id: z.string().nullable(),
  predicted_delta: z.number(),
  predicted_uncertainty: z.number().nonnegative(),
  direction: TissueDirectionSchema,
  mapping_status_a: TissueMappingStatusSchema,
  mapping_status_b: TissueMappingStatusSchema,
  ntpm_a: z.number().nonnegative().nullable(),
  ntpm_b: z.number().nonnegative().nullable(),
  category: TissueComparisonCategorySchema,
  ranking_score: z.number().nonnegative(),
}) satisfies z.ZodType<TissueComparisonGeneRow>;

export const TissueCompareResponseSchema = z.object({
  cell_line: z.string().min(1),
  dataset_id: z.string().min(1),
  target_gene: z.string().min(1),
  split: z.enum(["train", "dev", "blind", "unseen"]),
  tissue_a: z.string().min(1),
  tissue_a_id: z.string().min(1),
  tissue_b: z.string().min(1),
  tissue_b_id: z.string().min(1),
  min_ntpm: z.number().nonnegative(),
  model_version: z.string().min(1),
  prediction_cache_hit: z.boolean(),
  total_predicted_genes: z.number().int().nonnegative(),
  matched_genes: z.number().int().nonnegative(),
  mapping_coverage: z.number().min(0).max(1),
  expressed_both_count: z.number().int().nonnegative(),
  only_tissue_a_count: z.number().int().nonnegative(),
  only_tissue_b_count: z.number().int().nonnegative(),
  below_threshold_both_count: z.number().int().nonnegative(),
  unmatched_or_missing_count: z.number().int().nonnegative(),
  tissue_a_relevant_count: z.number().int().nonnegative(),
  tissue_b_relevant_count: z.number().int().nonnegative(),
  comparison_rows: z.array(TissueComparisonGeneRowSchema),
  interpretation_summary: z.string().min(1),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<TissueCompareResponse>;

export const NeuronClassificationSchema = z.enum([
  "Upregulated",
  "Downregulated",
  "Not significant",
  "Unknown",
]);

export const NeuronPValueScaleSchema = z.enum(["padj", "pvalue"]);

export const NeuronSortFieldSchema = z.enum([
  "padj",
  "pvalue",
  "abs_log2fc",
  "log2fc",
  "base_mean",
  "lfc_se",
  "gene_symbol",
]);

export const NeuronStatusResponseSchema = z.object({
  status: z.enum(["ready", "initializing", "error"]),
  dataset_ready: z.boolean(),
  accession: z.string().min(1),
  pubmed_id: z.string(),
  study: z.string().min(1),
  cell_type: z.string().min(1),
  target_gene: z.string().min(1),
  experiment_id: z.string().min(1),
  contrast_verified: z.boolean(),
  total_measured_genes: z.number().int().nonnegative(),
  valid_padj_genes: z.number().int().nonnegative(),
  valid_pvalue_genes: z.number().int().nonnegative(),
  missing_padj_genes: z.number().int().nonnegative(),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<NeuronStatusResponse>;

export const NeuronExperimentInfoSchema = z.object({
  experiment_id: z.string().min(1),
  label: z.string().min(1),
  cell_type: z.string().min(1),
  target_gene: z.string().min(1),
  raw_contrast_label: z.string(),
  normalized_contrast_label: z.string(),
  contrast_verified: z.boolean(),
  verification_detail: z.string(),
  default_max_adjusted_pvalue: z.number().positive().max(1),
  default_min_absolute_log2fc: z.number().nonnegative(),
}) satisfies z.ZodType<NeuronExperimentInfo>;

export const NeuronExperimentsResponseSchema = z.object({
  experiments: z.array(NeuronExperimentInfoSchema),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<NeuronExperimentsResponse>;

export const NeuronMetadataResponseSchema = z.object({
  module: z.string().min(1),
  experiment_id: z.string().min(1),
  accession: z.string().min(1),
  geo_page_url: z.string().min(1),
  source_url: z.string().min(1),
  original_filename: z.string().min(1),
  study: z.string().min(1),
  title: z.string().min(1),
  pubmed_id: z.string(),
  cell_type: z.string().min(1),
  target_gene: z.string().min(1),
  geo_summary: z.string(),
  downloaded_at: z.string(),
  processed_at: z.string(),
  gz_sha256: z.string().nullable(),
  csv_sha256: z.string().nullable(),
  parquet_sha256: z.string().nullable(),
  detected_columns: z.record(z.string(), z.string()),
  raw_row_count: z.number().int().nonnegative(),
  total_measured_genes: z.number().int().nonnegative(),
  unique_ensembl_genes: z.number().int().nonnegative(),
  unique_gene_symbols: z.number().int().nonnegative(),
  duplicate_symbol_rows: z.number().int().nonnegative(),
  duplicate_ensembl_removed: z.number().int().nonnegative(),
  valid_pvalue_count: z.number().int().nonnegative(),
  missing_pvalue_count: z.number().int().nonnegative(),
  valid_padj_count: z.number().int().nonnegative(),
  missing_padj_count: z.number().int().nonnegative(),
  contrast_verified: z.boolean(),
  inverted_to_ko_vs_wt: z.boolean(),
  raw_contrast_label: z.string(),
  normalized_contrast_label: z.string(),
  verification_detail: z.string(),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<NeuronMetadataResponse>;

export const NeuronAnalyzeRequestSchema = z.object({
  experiment: z.string().min(1).optional(),
  max_adjusted_pvalue: z.number().positive().max(1).optional(),
  min_absolute_log2fc: z.number().nonnegative().optional(),
  top_k: z.number().int().positive().max(500).optional(),
  pvalue_scale: NeuronPValueScaleSchema.optional(),
  sort_top_by: z.enum(["abs_log2fc", "padj"]).optional(),
  search: z.string().optional(),
  classification: z
    .enum(["all", "Upregulated", "Downregulated", "Not significant", "Unknown"])
    .optional(),
  sort_by: NeuronSortFieldSchema.optional(),
  sort_asc: z.boolean().optional(),
  page: z.number().int().positive().optional(),
  page_size: z.number().int().min(5).max(200).optional(),
}) satisfies z.ZodType<NeuronAnalyzeRequest>;

export const NeuronGeneRecordSchema = z.object({
  ensembl_id: z.string().min(1),
  gene_symbol: z.string().min(1),
  base_mean: z.number().nullable(),
  log2fc: z.number(),
  raw_log2fc: z.number(),
  lfc_se: z.number().nonnegative(),
  stat: z.number(),
  pvalue: z.number().min(0).max(1).nullable(),
  padj: z.number().min(0).max(1).nullable(),
  classification: NeuronClassificationSchema,
}) satisfies z.ZodType<NeuronGeneRecord>;

export const NeuronVolcanoDataSchema = z.object({
  pvalue_scale: NeuronPValueScaleSchema,
  ensembl_ids: z.array(z.string()),
  genes: z.array(z.string()),
  log2fc: z.array(z.number()),
  neg_log10_p: z.array(z.number()),
  pvalue_values: z.array(z.number()),
  padj_values: z.array(z.number().nullable()),
  classifications: z.array(NeuronClassificationSchema),
  plotted_count: z.number().int().nonnegative(),
  excluded_missing_count: z.number().int().nonnegative(),
  clamped_zero_count: z.number().int().nonnegative(),
}) satisfies z.ZodType<NeuronVolcanoData>;

export const NeuronSummaryStatsSchema = z.object({
  total_measured_genes: z.number().int().nonnegative(),
  valid_padj_genes: z.number().int().nonnegative(),
  valid_pvalue_genes: z.number().int().nonnegative(),
  upregulated_genes: z.number().int().nonnegative(),
  downregulated_genes: z.number().int().nonnegative(),
  significant_genes: z.number().int().nonnegative(),
  not_significant_genes: z.number().int().nonnegative(),
  missing_significance_genes: z.number().int().nonnegative(),
}) satisfies z.ZodType<NeuronSummaryStats>;

export const NeuronAnalyzeResponseSchema = z.object({
  experiment: z.string().min(1),
  cell_type: z.string().min(1),
  target_gene: z.string().min(1),
  contrast_label: z.string(),
  contrast_verified: z.boolean(),
  max_adjusted_pvalue: z.number().positive(),
  min_absolute_log2fc: z.number().nonnegative(),
  top_k: z.number().int().positive(),
  sort_top_by: z.enum(["abs_log2fc", "padj"]),
  cache_hit: z.boolean(),
  summary: NeuronSummaryStatsSchema,
  top_changes: z.array(NeuronGeneRecordSchema),
  volcano: NeuronVolcanoDataSchema,
  table_total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
  genes_page: z.array(NeuronGeneRecordSchema),
  biological_context_summary: z.string().min(1),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<NeuronAnalyzeResponse>;

export const NeuronTissueRefItemSchema = z.object({
  tissue_id: z.string().min(1),
  tissue_name: z.string().min(1),
  ntpm: z.number().nonnegative().nullable(),
  status: z.enum(["matched", "missing_measurement", "unmatched"]),
}) satisfies z.ZodType<NeuronTissueRefItem>;

export const NeuronGeneDetailResponseSchema = z.object({
  query: z.string().min(1),
  matches: z.array(NeuronGeneRecordSchema),
  go_biological_process: z.array(z.string()),
  hpa_reference_expression: z.array(NeuronTissueRefItemSchema),
  source_separation_notice: z.string().min(1),
  safeguard_notice: z.string().min(1),
  provenance: ProvenanceKindSchema,
}) satisfies z.ZodType<NeuronGeneDetailResponse>;
export type EvaluationExportResponseInput = z.infer<typeof EvaluationExportResponseSchema>;
