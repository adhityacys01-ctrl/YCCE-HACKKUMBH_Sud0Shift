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
  PredictedGeneShift,
  PredictionRequest,
  PredictionResponse,
  ProvenanceKind,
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
export type EvaluationExportResponseInput = z.infer<typeof EvaluationExportResponseSchema>;
