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
