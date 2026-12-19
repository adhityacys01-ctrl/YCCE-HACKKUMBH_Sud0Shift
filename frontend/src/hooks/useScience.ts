"use client";
import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDatasets } from "./useBtwinHealth";
import * as api from "@/lib/api/endpoints";
import { running, useWorkspace } from "@/stores/workspace";
import type { ExperimentStatusResponse } from "@/types/scientific";

export function useScience() {
  const { activeDatasetId: datasetId, activeDataset } = useDatasets();
  const { round, live, phase } = useWorkspace();
  const enabled = activeDataset?.status === "ready";
  const params = useMemo(
    () => ({ datasetId, experimentId: live?.experimentId }),
    [datasetId, live?.experimentId],
  );
  const expKey = live?.experimentId ?? "baseline";
  const history = useQuery({
    queryKey: ["science", "rounds", datasetId, expKey, round],
    queryFn: ({ signal }) => api.getExperimentHistory(params, { signal }),
    enabled,
  });
  const scores = useQuery({
    queryKey: ["science", "metrics", datasetId, expKey, round],
    queryFn: ({ signal }) => api.getMetrics(params, { signal }),
    enabled,
  });
  const calibration = useQuery({
    queryKey: ["science", "uncertainty", datasetId, expKey, round],
    queryFn: ({ signal }) => api.getUncertainty(params, { signal }),
    enabled,
  });
  const rounds = useMemo(
    () => history.data?.rounds ?? [],
    [history.data],
  );
  const last = rounds.at(-1);
  const metrics = scores.data;
  const uncertainty = calibration.data;
  const next = useMemo(
    () => live?.latestRound?.selectedGenes ?? last?.selectedGenes ?? [],
    [live, last],
  );
  const queries = [history, scores, calibration];
  return {
    rounds,
    metrics,
    uncertainty,
    next,
    phase,
    round,
    datasetId,
    enabled,
    params,
    loading: queries.some((q) => q.isLoading),
    error: queries.find((q) => q.error)?.error,
    retry: () => queries.forEach((q) => void q.refetch()),
  };
}
export function usePrediction(target: string) {
  const { activeDatasetId: datasetId, activeDataset } = useDatasets();
  const { options } = useWorkspace();
  return useQuery({
    queryKey: ["science", "prediction", datasetId, target, options.seed],
    enabled: !!target && activeDataset?.status === "ready",
    retry: false,
    queryFn: ({ signal }) =>
      api.runPrediction(
        {
          datasetId,
          targetGene: target,
          seed: options.seed,
          topKDegs: 2000,
          includePriors: true,
        },
        { signal },
      ),
  });
}

export function useExperimentController() {
  const { activeDatasetId: datasetId } = useDatasets();
  const { phase, round, live, continuous, options, change } = useWorkspace();
  const client = useQueryClient();
  const accept = (result: ExperimentStatusResponse) => {
    if (
      result.datasetId !== datasetId ||
      result.roundsTotal !== 10 ||
      result.batchSize !== 20 ||
      result.maxBudget !== 200 ||
      result.budgetUsed > 200 ||
      result.budgetUsed % 20 !== 0 ||
      result.randomSeedsCount !== 5 ||
      (result.state === "Completed" && result.budgetUsed !== 200) ||
      (live && result.experimentId !== live.experimentId) ||
      result.currentRound > 10 ||
      result.seed !== options.seed
    )
      throw new Error(
        "Experiment response does not match the requested dataset, seed or budget.",
      );
    change({
      live: result,
      phase: result.state,
      round: result.budgetUsed / 20,
      error: result.errorMessage ?? "",
    });
    if (
      result.budgetUsed !== live?.budgetUsed ||
      result.state === "Completed"
    ) {
      void client.invalidateQueries({ queryKey: ["science"] });
    }
  };
  const command = useMutation({
    mutationFn: async (id?: string) =>
      id
        ? api.runNextRound(
            { datasetId, experimentId: id },
            { timeoutMs: 120_000 },
          )
        : api.startExperiment(
            {
              datasetId,
              seed: options.seed,
              roundsTotal: 10,
              batchSize: 20,
              randomSeedsCount: 5,
            },
            { timeoutMs: 120_000 },
          ),
    onSuccess: accept,
    onError: (error) => change({ phase: "Failed", error: error.message }),
  });
  const status = useQuery({
    queryKey: ["status", datasetId, live?.experimentId],
    enabled: !!live && running(phase) && !command.isPending,
    retry: false,
    staleTime: 0,
    queryFn: ({ signal }) =>
      api.getExperimentStatus(
        { datasetId, experimentId: live?.experimentId },
        { signal },
      ),
    refetchInterval: 1000,
  });
  useEffect(() => {
    if (!running(phase) || command.isPending) return;
    if (!live || live.state === "Idle") {
      command.mutate(live?.experimentId);
      return;
    }
    if (status.error) {
      change({ phase: "Failed", error: status.error.message });
      return;
    }
    if (
      status.data &&
      status.data !== live &&
      status.data.experimentId === live.experimentId &&
      status.data.updatedAt > live.updatedAt
    ) {
      try {
        accept(status.data);
      } catch (e) {
        change({ phase: "Failed", error: String(e) });
      }
    }
  });
  useEffect(() => {
    if (continuous && phase === "Idle" && live && round < 10) {
      const timer = setTimeout(() => change({ phase: "Selecting" }), 500);
      return () => clearTimeout(timer);
    }
  }, [continuous, phase, live, round, change]);
}
