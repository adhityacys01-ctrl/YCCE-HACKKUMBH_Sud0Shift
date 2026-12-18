"use client";
import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDatasets } from "./useBtwinHealth";
import * as api from "@/lib/api/endpoints";
import { running, useWorkspace } from "@/stores/workspace";
import {
  candidates,
  demoCalibration,
  demoMetrics,
  demoPrediction,
  demoRounds,
} from "@/mocks/workspace";
import type { ExperimentStatusResponse } from "@/types/scientific";

export function useScience() {
  const {
    isDemoMock: demo,
    activeDatasetId: datasetId,
    activeDataset,
  } = useDatasets();
  const { round, options, live, phase } = useWorkspace();
  const enabled = !demo && activeDataset?.status === "ready";
  const params = { datasetId, experimentId: live?.experimentId };
  const history = useQuery({
    queryKey: ["science", "rounds", params, round],
    queryFn: ({ signal }) => api.getExperimentHistory(params, { signal }),
    enabled,
  });
  const scores = useQuery({
    queryKey: ["science", "metrics", params, round],
    queryFn: ({ signal }) => api.getMetrics(params, { signal }),
    enabled,
  });
  const calibration = useQuery({
    queryKey: ["science", "uncertainty", params, round],
    queryFn: ({ signal }) => api.getUncertainty(params, { signal }),
    enabled,
  });
  const rounds = useMemo(
    () =>
      demo
        ? demoRounds(round, options.seed, datasetId, options.weight)
        : (history.data?.rounds ?? []),
    [demo, round, options, datasetId, history.data],
  );
  const last = rounds.at(-1);
  const metrics = useMemo(
    () => (demo ? demoMetrics(datasetId, rounds) : scores.data),
    [demo, datasetId, rounds, scores.data],
  );
  const uncertainty = useMemo(
    () =>
      demo
        ? last
          ? demoCalibration(datasetId, last)
          : undefined
        : calibration.data,
    [demo, datasetId, last, calibration.data],
  );
  const next = useMemo(
    () =>
      demo
        ? candidates(round + 1, options.seed, datasetId, options.weight)
        : (live?.latestRound?.selectedGenes ?? last?.selectedGenes ?? []),
    [demo, round, options, datasetId, live, last],
  );
  const queries = [history, scores, calibration];
  return {
    demo,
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
  const {
    activeDatasetId: datasetId,
    isDemoMock: demo,
    activeDataset,
  } = useDatasets();
  const { options } = useWorkspace();
  const query = useQuery({
    queryKey: ["science", "prediction", datasetId, target, options.seed],
    enabled: !demo && !!target && activeDataset?.status === "ready",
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
  const data = useMemo(
    () =>
      demo && target
        ? demoPrediction(target, datasetId, options.seed)
        : query.data,
    [demo, target, datasetId, options.seed, query.data],
  );
  return { ...query, data };
}

export function useExperimentController() {
  const { isDemoMock: demo, activeDatasetId: datasetId } = useDatasets();
  const { phase, round, live, continuous, options, change, tick } =
    useWorkspace();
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
      result.seed !== options.seed ||
      result.provenance === "illustrative_mock"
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
        ? api.runNextRound({ datasetId, experimentId: id })
        : api.startExperiment({
            datasetId,
            seed: options.seed,
            roundsTotal: 10,
            batchSize: 20,
            randomSeedsCount: 5,
          }),
    onSuccess: accept,
    onError: (error) => change({ phase: "Failed", error: error.message }),
  });
  const status = useQuery({
    queryKey: ["status", datasetId, live?.experimentId],
    enabled: !demo && !!live && running(phase) && !command.isPending,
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
    if (!running(phase) || !demo) return;

    const timer = setTimeout(tick, continuous ? 310 : 530);
    return () => clearTimeout(timer);
  }, [demo, phase, continuous, tick]);
  useEffect(() => {
    if (demo || !running(phase) || command.isPending) return;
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
    if (!demo && continuous && phase === "Idle" && live && round < 10) {
      const timer = setTimeout(() => change({ phase: "Selecting" }), 500);
      return () => clearTimeout(timer);
    }
  }, [demo, continuous, phase, live, round, change]);
}
