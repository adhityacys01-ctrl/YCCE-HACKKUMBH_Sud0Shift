import { create } from "zustand";
import type {
  ExperimentExecutionState as Phase,
  ExperimentStatusResponse,
} from "@/types/scientific";
import { sampleRound, sampleRuns } from "@/mocks/workspace";

export type Tab = "Planner" | "Run History" | "Settings";
export type Options = {
  seed: number;
  weight: number;
  priors: string[];
  log: boolean;
};
export const defaults: Options = {
  seed: 42,
  weight: 0.7,
  priors: ["GO", "STRING", "ESM2"],
  log: true,
};
export type Run = {
  id: string;
  datasetId: string;
  seed: number;
  round: number;
  phase: Phase;
  weight: number;
  pds?: number | null;
  mae?: number | null;
};
interface Workspace {
  options: Options;
  target: string;
  prediction: string;
  tab: Tab;
  round: number;
  phase: Phase;
  continuous: boolean;
  live?: ExperimentStatusResponse;
  archive: Run[];
  serial: number;
  error: string;
  change: (
    fields: Partial<Omit<Workspace, "change" | "tick" | "reset" | "start">>,
  ) => void;
  tick: () => void;
  reset: (demo: boolean, datasetId: string, preview?: boolean) => void;
  start: (continuous: boolean) => void;
}
const transitions: Partial<Record<Phase, Phase>> = {
  Initializing: "Selecting",
  Selecting: "Revealing",
  Revealing: "Training",
  Training: "Evaluating",
};
export const running = (phase: Phase) =>
  Boolean(transitions[phase]) || phase === "Evaluating";
export const useWorkspace = create<Workspace>((set, get) => ({
  options: defaults,
  target: "",
  prediction: "",
  tab: "Planner",
  round: 0,
  phase: "Idle",
  continuous: false,
  archive: [],
  serial: 249,
  error: "",
  change: set,
  reset: (demo, datasetId, preview = false) => {
    const { archive, serial, round, phase, options, live } = get();
    const previous: Run = {
      id: live?.experimentId ?? "EXP-" + String(serial).padStart(4, "0"),
      datasetId,
      pds: live?.latestRound?.pds,
      mae: live?.latestRound?.mae,
      seed: options.seed,
      weight: options.weight,
      round,
      phase: running(phase) || phase === "Idle" ? "Cancelled" : phase,
    };
    const history = preview
      ? sampleRuns.map((r) => ({
          ...r,
          round: 10,
          phase: "Completed" as const,
          weight: 0.7,
        }))
      : options.log && (round || phase !== "Idle")
        ? [previous, ...archive]
        : archive;
    set({
      archive: history,
      serial: preview ? 249 : serial + 1,
      round: preview ? sampleRound : 0,
      phase: "Idle",
      continuous: false,
      live: undefined,
      error: "",
      target: demo ? "RPL5" : "",
      prediction: demo ? "RPL5" : "",
    });
  },
  start: (continuous) => {
    const { round, phase } = get();
    if (phase === "Idle" && round < 10)
      set({
        phase: round ? "Selecting" : "Initializing",
        continuous,
        error: "",
      });
  },
  tick: () =>
    set(({ phase, continuous, round }) => {
      if (phase === "Evaluating")
        return {
          round: round + 1,
          phase: round === 9 ? "Completed" : continuous ? "Selecting" : "Idle",
        };
      return { phase: transitions[phase] ?? phase };
    }),
}));
