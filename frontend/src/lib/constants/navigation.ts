export const BTWIN_ROUTES = {
  DASHBOARD: "/",
  DATASETS: "/datasets",
  SIMULATOR: "/simulator",
  LAB: "/lab",
  EVALUATION: "/evaluation",
  TISSUE_CONTEXT: "/tissue-context",
  NEURON_EXPLORER: "/neuron-explorer",
} as const;

export type BtwinRoutePath = (typeof BTWIN_ROUTES)[keyof typeof BTWIN_ROUTES];

export interface NavigationItem {
  readonly id:
    | "dashboard"
    | "datasets"
    | "simulator"
    | "lab"
    | "evaluation"
    | "tissue-context"
    | "neuron-explorer";
  readonly label: string;
  readonly href: BtwinRoutePath;
  readonly description: string;
}

export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: BTWIN_ROUTES.DASHBOARD,
    description: "KPI overview, dataset readiness, and active-learning status",
  },
  {
    id: "datasets",
    label: "Datasets",
    href: BTWIN_ROUTES.DATASETS,
    description: "Approved .h5ad catalog, split hygiene, and live oracle upload",
  },
  {
    id: "simulator",
    label: "Perturbation Explorer",
    href: BTWIN_ROUTES.SIMULATOR,
    description: "Unseen CRISPRi delta-y prediction and epistemic uncertainty",
  },
  {
    id: "lab",
    label: "Experiment Planner",
    href: BTWIN_ROUTES.LAB,
    description: "Closed-loop 10-round x 20-gene virtual wet-lab oracle",
  },
  {
    id: "evaluation",
    label: "Benchmarks",
    href: BTWIN_ROUTES.EVALUATION,
    description: "Mandatory baseline comparison and EVAL_REPORT.md export",
  },
  {
    id: "tissue-context",
    label: "Tissue Context",
    href: BTWIN_ROUTES.TISSUE_CONTEXT,
    description:
      "Human Protein Atlas reference tissue RNA filtering and comparison",
  },
  {
    id: "neuron-explorer",
    label: "Neuron Experiment Explorer",
    href: BTWIN_ROUTES.NEURON_EXPLORER,
    description:
      "Published Tian et al. (GSE152988) PSAP knockout differential expression in human neurons",
  },
] as const;

export const ROUNDS_TOTAL = 10 as const;
export const BATCH_SIZE = 20 as const;
export const MAX_BUDGET = 200 as const;
export const RANDOM_SEEDS_COUNT = 5 as const;

export const DEFAULT_DATASET_ID = "k562" as const;
export const DEFAULT_TOP_HVG_COUNT = 2000 as const;

export const EXPERIMENT_EXECUTION_STATES = [
  "Idle",
  "Initializing",
  "Selecting",
  "Revealing",
  "Training",
  "Evaluating",
  "Completed",
  "Failed",
  "Cancelled",
] as const;

export const ACTIVE_EXPERIMENT_STATES = [
  "Initializing",
  "Selecting",
  "Revealing",
  "Training",
  "Evaluating",
] as const;

export const TERMINAL_EXPERIMENT_STATES = [
  "Completed",
  "Failed",
  "Cancelled",
] as const;
