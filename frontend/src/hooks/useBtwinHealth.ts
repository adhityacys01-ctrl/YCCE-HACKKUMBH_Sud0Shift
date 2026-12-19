"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { getDatasets, getHealth } from "@/lib/api/endpoints";
import { useAppStore } from "@/stores/appStore";
import type {
  BackendConnectionState,
  DatasetSummary,
  HealthResponse,
  ProvenanceKind,
} from "@/types/scientific";

export const btwinQueryKeys = {
  all: ["btwin"] as const,
  health: () => ["btwin", "health"] as const,
  datasets: () => ["btwin", "datasets"] as const,
  datasetDetail: (datasetId: string) =>
    ["btwin", "datasets", "detail", datasetId] as const,
  genesRoot: () => ["btwin", "genes"] as const,
  genes: (datasetId: string) => ["btwin", "genes", datasetId] as const,
  predictionsRoot: () => ["btwin", "predictions"] as const,
  prediction: (datasetId: string, targetGene: string) =>
    ["btwin", "predictions", datasetId, targetGene] as const,
  experimentsRoot: () => ["btwin", "experiments"] as const,
  experimentStatus: (datasetId: string, experimentId?: string) =>
    ["btwin", "experiments", "status", datasetId, experimentId ?? "latest"] as const,
  experimentHistory: (datasetId: string, experimentId?: string) =>
    ["btwin", "experiments", "history", datasetId, experimentId ?? "latest"] as const,
  metricsRoot: () => ["btwin", "metrics"] as const,
  metrics: (datasetId: string, experimentId?: string) =>
    ["btwin", "metrics", datasetId, experimentId ?? "latest"] as const,
  uncertaintyRoot: () => ["btwin", "uncertainty"] as const,
  uncertainty: (datasetId: string, experimentId?: string) =>
    ["btwin", "uncertainty", datasetId, experimentId ?? "latest"] as const,
  evaluationRoot: () => ["btwin", "evaluation"] as const,
  evaluationExport: (datasetId: string, experimentId?: string) =>
    ["btwin", "evaluation", "export", datasetId, experimentId ?? "latest"] as const,
} as const;

export interface UseBtwinHealthResult {
  connectionState: BackendConnectionState;
  health: HealthResponse | null;
  error: Error | null;
  isFetching: boolean;
  provenance: ProvenanceKind | null;
  refetch: () => Promise<unknown>;
}

export function useBtwinHealth(): UseBtwinHealthResult {
  const query = useQuery<HealthResponse, Error>({
    queryKey: btwinQueryKeys.health(),
    queryFn: ({ signal }) => getHealth({ signal }),
    retry: false,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  });

  let connectionState: BackendConnectionState = "checking";
  if (query.isPending || query.isLoading) {
    connectionState = "checking";
  } else if (query.isError) {
    connectionState = "disconnected";
  } else if (query.data) {
    connectionState =
      query.data.status === "error" ? "disconnected" : "connected";
  }

  return {
    connectionState,
    health: query.data ?? null,
    error: query.error ?? null,
    isFetching: query.isFetching,
    provenance: query.data ? query.data.provenance : null,
    refetch: query.refetch,
  };
}

export interface UseDatasetsResult {
  datasets: readonly DatasetSummary[];
  activeDataset: DatasetSummary | null;
  activeDatasetId: string;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: Error | null;
  provenance: ProvenanceKind | null;
  refetch: () => Promise<unknown>;
}

export function useDatasets(): UseDatasetsResult {
  const queryClient = useQueryClient();
  const activeDatasetId = useAppStore((state) => state.activeDatasetId);
  const previousDatasetIdRef = useRef<string>(activeDatasetId);

  useEffect(() => {
    if (previousDatasetIdRef.current === activeDatasetId) {
      return;
    }
    previousDatasetIdRef.current = activeDatasetId;

    const scopedRoots = [
      btwinQueryKeys.experimentsRoot(),
      btwinQueryKeys.predictionsRoot(),
      btwinQueryKeys.metricsRoot(),
      btwinQueryKeys.uncertaintyRoot(),
      btwinQueryKeys.genesRoot(),
      btwinQueryKeys.evaluationRoot(),
    ];

    for (const queryKey of scopedRoots) {
      void queryClient.cancelQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey });
    }
  }, [activeDatasetId, queryClient]);

  const query = useQuery<DatasetSummary[], Error>({
    queryKey: btwinQueryKeys.datasets(),
    queryFn: ({ signal }) => getDatasets({ signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });

  const datasets = query.data ?? [];
  const activeDataset =
    datasets.find((dataset) => dataset.id === activeDatasetId) ?? null;

  return {
    datasets,
    activeDataset,
    activeDatasetId,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ?? null,
    provenance: activeDataset?.provenance ?? datasets[0]?.provenance ?? null,
    refetch: query.refetch,
  };
}
