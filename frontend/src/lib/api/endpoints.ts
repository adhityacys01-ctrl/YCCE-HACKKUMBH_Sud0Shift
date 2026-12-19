import { z } from "zod";
import {
  apiClient,
  type ApiClient,
  type RequestOptions,
} from "@/lib/api/client";
import {
  DatasetDetailSchema,
  DatasetListResponseSchema,
  EvaluationExportResponseSchema,
  ExperimentHistoryResponseSchema,
  ExperimentStatusResponseSchema,
  GeneDirectoryResponseSchema,
  HealthResponseSchema,
  MetricsResponseSchema,
  NeuronAnalyzeRequestSchema,
  NeuronAnalyzeResponseSchema,
  NeuronExperimentsResponseSchema,
  NeuronGeneDetailResponseSchema,
  NeuronMetadataResponseSchema,
  NeuronStatusResponseSchema,
  PredictionRequestSchema,
  PredictionResponseSchema,
  TissueAnalyzeRequestSchema,
  TissueAnalyzeResponseSchema,
  TissueCompareRequestSchema,
  TissueCompareResponseSchema,
  TissueContextMetadataResponseSchema,
  TissueContextStatusResponseSchema,
  TissueDirectoryResponseSchema,
  UncertaintyResponseSchema,
} from "@/lib/validation/schemas";
import type {
  DatasetDetail,
  DatasetSummary,
  EvaluationExportResponse,
  ExperimentHistoryResponse,
  ExperimentStatusResponse,
  GeneDirectoryResponse,
  HealthResponse,
  MetricsResponse,
  NeuronAnalyzeRequest,
  NeuronAnalyzeResponse,
  NeuronExperimentsResponse,
  NeuronGeneDetailResponse,
  NeuronMetadataResponse,
  NeuronStatusResponse,
  PredictionRequest,
  PredictionResponse,
  TissueAnalyzeRequest,
  TissueAnalyzeResponse,
  TissueCompareRequest,
  TissueCompareResponse,
  TissueContextMetadataResponse,
  TissueContextStatusResponse,
  TissueDirectoryResponse,
  UncertaintyResponse,
} from "@/types/scientific";

export interface ProposedEndpointMetadata {
  readonly key: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly status: "proposed_unconfirmed";
  readonly idempotent: boolean;
  readonly description: string;
}

export const PROPOSED_API_ENDPOINTS: readonly ProposedEndpointMetadata[] = [
  {
    key: "getHealth",
    method: "GET",
    path: "/health",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Check backend readiness, GPU/VRAM telemetry, and offline cache status.",
  },
  {
    key: "getDatasets",
    method: "GET",
    path: "/datasets",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "List registered .h5ad perturbation datasets and split hygiene summaries.",
  },
  {
    key: "uploadDataset",
    method: "POST",
    path: "/datasets/upload",
    status: "proposed_unconfirmed",
    idempotent: false,
    description:
      "Upload and register a local .h5ad split for live oracle swap testing.",
  },
  {
    key: "getDatasetById",
    method: "GET",
    path: "/datasets/{id}",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Inspect detailed metadata, HVG preview, and prior sources for a dataset.",
  },
  {
    key: "getGenes",
    method: "GET",
    path: "/genes",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Query paginated gene directory, split membership, and epistemic uncertainty.",
  },
  {
    key: "runPrediction",
    method: "POST",
    path: "/predict",
    status: "proposed_unconfirmed",
    idempotent: false,
    description:
      "Predict pseudobulk delta-y and calibrated epistemic uncertainty for a target gene.",
  },
  {
    key: "startExperiment",
    method: "POST",
    path: "/experiments/start",
    status: "proposed_unconfirmed",
    idempotent: false,
    description:
      "Initialize a 10-round x 20-gene active-learning oracle experiment.",
  },
  {
    key: "runNextRound",
    method: "POST",
    path: "/experiments/next",
    status: "proposed_unconfirmed",
    idempotent: false,
    description:
      "Execute the next 20-gene active-learning selection, reveal, train, and eval round.",
  },
  {
    key: "getExperimentStatus",
    method: "GET",
    path: "/experiments/status",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Poll current state machine stage, budget usage, and latest round metrics.",
  },
  {
    key: "getExperimentHistory",
    method: "GET",
    path: "/experiments/history",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Retrieve round-by-round acquisition history and ALC-AUC progression.",
  },
  {
    key: "getMetrics",
    method: "GET",
    path: "/metrics",
    status: "proposed_unconfirmed",
    idempotent: true,
    description: "Fetch cell-eval2 metrics and mandatory baseline comparisons.",
  },
  {
    key: "getUncertainty",
    method: "GET",
    path: "/uncertainty",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Fetch epistemic uncertainty calibration scatter points and Spearman rho.",
  },
  {
    key: "exportEvaluation",
    method: "GET",
    path: "/evaluation/export",
    status: "proposed_unconfirmed",
    idempotent: true,
    description:
      "Generate traceable EVAL_REPORT.md payload with dataset hash and commit SHA.",
  },
] as const;

export interface EndpointCallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  client?: ApiClient;
}

export interface UploadDatasetParams {
  file: File;
  name?: string;
  cellLine?: string;
  splitSeed?: number;
  activate?: boolean;
}

export interface GetGenesParams {
  datasetId: string;
  search?: string;
  split?: "train" | "dev" | "blind" | "control" | "unassigned";
  hvgOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface StartExperimentParams {
  datasetId: string;
  seed?: number;
  roundsTotal?: number;
  batchSize?: number;
  randomSeedsCount?: number;
}

export interface RunNextRoundParams {
  experimentId: string;
  datasetId?: string;
}

export interface ExperimentQueryParams {
  datasetId: string;
  experimentId?: string;
}

const identifier = z.string().trim().min(1);
const experimentScope = z.object({
  datasetId: identifier,
  experimentId: identifier.optional(),
});
const seedSchema = z.number().int().min(0).max(2147483647);
const livePayload = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.every(livePayload);
  if (value === null || typeof value !== "object") return true;
  if (
    "provenance" in value &&
    value.provenance !== "observed" &&
    value.provenance !== "predicted"
  )
    return false;
  return Object.values(value).every(livePayload);
};
function verifyLive(raw: unknown, scope?: Partial<ExperimentQueryParams>) {
  if (!livePayload(raw))
    throw new Error("Unexpected non-live provenance in service response.");
  if (scope && raw && typeof raw === "object") {
    if (
      scope.datasetId &&
      "datasetId" in raw &&
      raw.datasetId !== scope.datasetId
    )
      throw new Error("Unexpected dataset in response.");
    if (
      scope.experimentId &&
      "experimentId" in raw &&
      raw.experimentId !== scope.experimentId
    )
      throw new Error("Unexpected experiment in response.");
  }
  return raw;
}

function buildOptions(options?: EndpointCallOptions): RequestOptions {
  return {
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  };
}

export async function getHealth(
  options?: EndpointCallOptions,
): Promise<HealthResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>("/health", buildOptions(options));
  return HealthResponseSchema.parse(raw);
}

export async function getDatasets(
  options?: EndpointCallOptions,
): Promise<DatasetSummary[]> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>("/datasets", buildOptions(options));
  return DatasetListResponseSchema.parse(verifyLive(raw));
}

export async function uploadDataset(
  params: UploadDatasetParams,
  options?: EndpointCallOptions,
): Promise<DatasetDetail> {
  const client = options?.client ?? apiClient;
  z.object({
    file: z.file().min(8),
    cellLine: identifier.optional(),
    name: identifier.optional(),
    activate: z.boolean().optional(),
    splitSeed: seedSchema.optional(),
  }).parse(params);
  const formData = new FormData();
  formData.append("file", params.file);
  if (params.name !== undefined) {
    formData.append("name", params.name);
  }
  if (params.cellLine !== undefined) {
    formData.append("cellLine", params.cellLine);
  }
  if (params.splitSeed !== undefined) {
    formData.append("splitSeed", String(params.splitSeed));
  }
  if (params.activate !== undefined) {
    formData.append("activate", String(params.activate));
  }

  const raw = await client.post<unknown, FormData>(
    "/datasets/upload",
    formData,
    buildOptions(options),
  );
  return DatasetDetailSchema.parse(verifyLive(raw));
}

export async function getDatasetById(
  datasetId: string,
  options?: EndpointCallOptions,
): Promise<DatasetDetail> {
  const client = options?.client ?? apiClient;
  const encodedId = encodeURIComponent(identifier.parse(datasetId));
  const raw = await client.get<unknown>(
    `/datasets/${encodedId}`,
    buildOptions(options),
  );
  return DatasetDetailSchema.refine(
    (data) => data.id === datasetId,
    "Unexpected dataset in response.",
  ).parse(verifyLive(raw));
}

export async function getGenes(
  params: GetGenesParams,
  options?: EndpointCallOptions,
): Promise<GeneDirectoryResponse> {
  const client = options?.client ?? apiClient;
  z.object({
    datasetId: identifier,
    search: z.string().optional(),
    limit: z.number().int().positive().optional(),
    offset: z.number().int().nonnegative().optional(),
    hvgOnly: z.boolean().optional(),
    split: z
      .enum(["train", "dev", "blind", "control", "unassigned"])
      .optional(),
  }).parse(params);
  const raw = await client.get<unknown>("/genes", {
    ...buildOptions(options),
    query: {
      datasetId: params.datasetId,
      search: params.search,
      split: params.split,
      hvgOnly: params.hvgOnly,
      limit: params.limit,
      offset: params.offset,
    },
  });
  return GeneDirectoryResponseSchema.parse(verifyLive(raw, params));
}

export async function runPrediction(
  request: PredictionRequest,
  options?: EndpointCallOptions,
): Promise<PredictionResponse> {
  const client = options?.client ?? apiClient;
  const validatedBody = PredictionRequestSchema.parse(request);
  const raw = await client.post<unknown, PredictionRequest>(
    "/predict",
    validatedBody,
    buildOptions(options),
  );
  return PredictionResponseSchema.refine(
    (data) =>
      data.targetGene === request.targetGene &&
      (request.seed === undefined || data.seed === request.seed),
    "Prediction target or seed mismatch.",
  ).parse(verifyLive(raw, request));
}

export async function startExperiment(
  params: StartExperimentParams,
  options?: EndpointCallOptions,
): Promise<ExperimentStatusResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.post<unknown, StartExperimentParams>(
    "/experiments/start",
    z
      .object({
        datasetId: identifier,
        seed: seedSchema.optional(),
        batchSize: z.literal(20).optional(),
        roundsTotal: z.literal(10).optional(),
        randomSeedsCount: z.literal(5).optional(),
      })
      .parse(params),
    buildOptions(options),
  );
  return ExperimentStatusResponseSchema.parse(verifyLive(raw, params));
}

export async function runNextRound(
  params: RunNextRoundParams,
  options?: EndpointCallOptions,
): Promise<ExperimentStatusResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.post<unknown, RunNextRoundParams>(
    "/experiments/next",
    z
      .object({ datasetId: identifier.optional(), experimentId: identifier })
      .parse(params),
    buildOptions(options),
  );
  return ExperimentStatusResponseSchema.parse(verifyLive(raw, params));
}

export async function getExperimentStatus(
  params: ExperimentQueryParams,
  options?: EndpointCallOptions,
): Promise<ExperimentStatusResponse> {
  const client = options?.client ?? apiClient;
  experimentScope.parse(params);
  const raw = await client.get<unknown>("/experiments/status", {
    ...buildOptions(options),
    query: {
      datasetId: params.datasetId,
      experimentId: params.experimentId,
    },
  });
  return ExperimentStatusResponseSchema.parse(verifyLive(raw, params));
}

export async function getExperimentHistory(
  params: ExperimentQueryParams,
  options?: EndpointCallOptions,
): Promise<ExperimentHistoryResponse> {
  const client = options?.client ?? apiClient;
  experimentScope.parse(params);
  const raw = await client.get<unknown>("/experiments/history", {
    ...buildOptions(options),
    query: {
      datasetId: params.datasetId,
      experimentId: params.experimentId,
    },
  });
  return ExperimentHistoryResponseSchema.parse(verifyLive(raw, params));
}

export async function getMetrics(
  params: ExperimentQueryParams,
  options?: EndpointCallOptions,
): Promise<MetricsResponse> {
  const client = options?.client ?? apiClient;
  experimentScope.parse(params);
  const raw = await client.get<unknown>("/metrics", {
    ...buildOptions(options),
    query: {
      datasetId: params.datasetId,
      experimentId: params.experimentId,
    },
  });
  return MetricsResponseSchema.parse(verifyLive(raw, params));
}

export async function getUncertainty(
  params: ExperimentQueryParams,
  options?: EndpointCallOptions,
): Promise<UncertaintyResponse> {
  const client = options?.client ?? apiClient;
  experimentScope.parse(params);
  const raw = await client.get<unknown>("/uncertainty", {
    ...buildOptions(options),
    query: {
      datasetId: params.datasetId,
      experimentId: params.experimentId,
    },
  });
  return UncertaintyResponseSchema.parse(verifyLive(raw, params));
}

export async function exportEvaluation(
  params: ExperimentQueryParams,
  options?: EndpointCallOptions,
): Promise<EvaluationExportResponse> {
  const client = options?.client ?? apiClient;
  experimentScope.parse(params);
  const raw = await client.get<unknown>("/evaluation/export", {
    ...buildOptions(options),
    query: {
      datasetId: params.datasetId,
      experimentId: params.experimentId,
    },
  });
  return EvaluationExportResponseSchema.parse(verifyLive(raw, params));
}

export async function getTissueContextStatus(
  options?: EndpointCallOptions,
): Promise<TissueContextStatusResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>(
    "/api/tissue-context/status",
    buildOptions(options),
  );
  return TissueContextStatusResponseSchema.parse(verifyLive(raw));
}

export async function getTissueDirectory(
  search?: string,
  options?: EndpointCallOptions,
): Promise<TissueDirectoryResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>("/api/tissue-context/tissues", {
    ...buildOptions(options),
    query: search ? { search } : undefined,
  });
  return TissueDirectoryResponseSchema.parse(verifyLive(raw));
}

export async function getTissueContextMetadata(
  options?: EndpointCallOptions,
): Promise<TissueContextMetadataResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>(
    "/api/tissue-context/metadata",
    buildOptions(options),
  );
  return TissueContextMetadataResponseSchema.parse(verifyLive(raw));
}

export async function analyzeTissueContext(
  request: TissueAnalyzeRequest,
  options?: EndpointCallOptions,
): Promise<TissueAnalyzeResponse> {
  const client = options?.client ?? apiClient;
  const body = TissueAnalyzeRequestSchema.parse(request);
  const raw = await client.post<unknown, TissueAnalyzeRequest>(
    "/api/tissue-context/analyze",
    body,
    buildOptions(options),
  );
  return TissueAnalyzeResponseSchema.parse(verifyLive(raw));
}

export async function compareTissueContext(
  request: TissueCompareRequest,
  options?: EndpointCallOptions,
): Promise<TissueCompareResponse> {
  const client = options?.client ?? apiClient;
  const body = TissueCompareRequestSchema.parse(request);
  const raw = await client.post<unknown, TissueCompareRequest>(
    "/api/tissue-context/compare",
    body,
    buildOptions(options),
  );
  return TissueCompareResponseSchema.parse(verifyLive(raw));
}

export async function getNeuronStatus(
  options?: EndpointCallOptions,
): Promise<NeuronStatusResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>(
    "/api/neurons/status",
    buildOptions(options),
  );
  return NeuronStatusResponseSchema.parse(verifyLive(raw));
}

export async function getNeuronExperiments(
  options?: EndpointCallOptions,
): Promise<NeuronExperimentsResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>(
    "/api/neurons/experiments",
    buildOptions(options),
  );
  return NeuronExperimentsResponseSchema.parse(verifyLive(raw));
}

export async function getNeuronMetadata(
  options?: EndpointCallOptions,
): Promise<NeuronMetadataResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>(
    "/api/neurons/metadata",
    buildOptions(options),
  );
  return NeuronMetadataResponseSchema.parse(verifyLive(raw));
}

export async function analyzeNeurons(
  request: NeuronAnalyzeRequest,
  options?: EndpointCallOptions,
): Promise<NeuronAnalyzeResponse> {
  const client = options?.client ?? apiClient;
  const body = NeuronAnalyzeRequestSchema.parse(request);
  const raw = await client.post<unknown, NeuronAnalyzeRequest>(
    "/api/neurons/analyze",
    body,
    buildOptions(options),
  );
  return NeuronAnalyzeResponseSchema.parse(verifyLive(raw));
}

export async function getNeuronGeneDetail(
  geneId: string,
  options?: EndpointCallOptions,
): Promise<NeuronGeneDetailResponse> {
  const client = options?.client ?? apiClient;
  const raw = await client.get<unknown>(
    `/api/neurons/genes/${encodeURIComponent(identifier.parse(geneId))}`,
    buildOptions(options),
  );
  return NeuronGeneDetailResponseSchema.parse(verifyLive(raw));
}

export function getNeuronExportUrl(params: {
  experiment?: string;
  max_adjusted_pvalue?: number;
  min_absolute_log2fc?: number;
  classification?: string;
  search?: string;
}): string {
  const base = apiClient.baseUrl;
  const qs = new URLSearchParams();
  if (params.experiment) qs.set("experiment", params.experiment);
  if (params.max_adjusted_pvalue !== undefined)
    qs.set("max_adjusted_pvalue", String(params.max_adjusted_pvalue));
  if (params.min_absolute_log2fc !== undefined)
    qs.set("min_absolute_log2fc", String(params.min_absolute_log2fc));
  if (params.classification) qs.set("classification", params.classification);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  return `${base}/api/neurons/export?${qs.toString()}`;
}
