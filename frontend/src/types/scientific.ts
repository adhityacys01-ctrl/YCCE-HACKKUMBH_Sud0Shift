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
