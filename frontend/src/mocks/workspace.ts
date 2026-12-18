import type {
  AcquisitionCandidate,
  ExperimentRound,
  PredictedGeneShift,
  UncertaintyResponse,
  MetricsResponse,
} from "@/types/scientific";
import {
  createDemoMetricsResponse,
  createDemoUncertaintyResponse,
  DEMO_BADGE_LABEL,
} from "./demoData";

export const targets =
  "RPL5 DDX21 NOLC1 MYC CDKN1A RPLP0 RPS3 NPM1 EIF3B BCL2 TP53 EEF2 ACTB GAPDH CDK1 RPS6 RPL11 HSP90AA1 KDM5B".split(
    " ",
  );
const reasons = [
  "High uncertainty and impact",
  "High uncertainty",
  "Broad pathway coverage",
  "Expected variance reduction",
  "High information gain",
];
export const sampleRound = 4;
export const sampleRuns = [
  { id: "EXP-0248", datasetId: "k562", seed: 42 },
  { id: "EXP-0247", datasetId: "k562", seed: 7 },
  { id: "EXP-0246", datasetId: "rpe1", seed: 42 },
  { id: "EXP-0245", datasetId: "k562", seed: 123 },
  { id: "EXP-0244", datasetId: "rpe1", seed: 7 },
];
export function candidates(
  round: number,
  seed: number,
  datasetId: string,
  weight: number,
): AcquisitionCandidate[] {
  if (round > 10) return [];
  const offset =
    (seed + (datasetId === "rpe1" ? 5 : 0) + Math.round(weight * 10)) % 7;
  return Array.from({ length: 20 }, (_, i) => {
    const rank = (i + offset) % 20;
    const geneSymbol =
      (round === 5 && targets[rank]) ||
      "DEMO" + String((round - 1) * 20 + rank + 1).padStart(3, "0");
    const epistemicSigma = 0.68 - i * 0.013;
    const acquisitionScore =
      ([0.142, 0.128, 0.116, 0.102, 0.096][i] ?? 0.095 - (i - 4) * 0.003) *
      (weight + 0.3);
    return {
      geneSymbol,
      acquisitionScore,
      epistemicSigma,
      diversityBonus: 0,
      priorSummary: reasons[(i + offset) % 5],
      selectedInRound: round,
      ensemblId: null,
      predictedImpactNorm: 0,
      revealedObservedDeltaNorm: null,
      provenance: "illustrative_mock",
    };
  });
}
export function demoRounds(
  count: number,
  seed: number,
  datasetId: string,
  weight: number,
): ExperimentRound[] {
  const adjustment = (datasetId === "rpe1" ? 0.04 : 0) + (seed % 7) * 0.003;
  return Array.from({ length: count }, (_, i) => {
    const round = i + 1;
    const pds =
      [0.46, 0.56, 0.65, 0.71, 0.73, 0.75, 0.76, 0.77, 0.78, 0.79][i] -
      adjustment;
    return {
      round,
      state: "Completed",
      genesSelectedCount: 20,
      cumulativeRevealedCount: round * 20,
      remainingBudget: 200 - round * 20,
      pds,
      mae:
        [0.71, 0.5, 0.38, 0.28, 0.26, 0.25, 0.24, 0.23, 0.22, 0.21][i] +
        adjustment,
      des: pds - 0.09,
      deltaPearsonDegs: pds - 0.37,
      alcAucSoFar: null,
      randomBaselineMeanPds: [
        0.46, 0.5, 0.55, 0.58, 0.59, 0.61, 0.62, 0.63, 0.64, 0.65,
      ][i],
      randomBaselineStdPds: null,
      spearmanRho: 0.84 + 0.02 * Math.min(6, round),
      durationMs: null,
      selectedGenes: candidates(round, seed, datasetId, weight),
      completedAt: null,
      provenance: "illustrative_mock",
    };
  });
}
export const sampleCurves = {
  ridge: [0.71, 0.58, 0.53, 0.5, 0.46, 0.43, 0.41, 0.39, 0.38, 0.37],
  random: [0.71, 0.64, 0.59, 0.56, 0.52, 0.5, 0.47, 0.46, 0.44, 0.43],
};
export function demoMetrics(
  datasetId: string,
  rounds: ExperimentRound[],
): MetricsResponse {
  const base = createDemoMetricsResponse(datasetId);
  const last = rounds.at(-1);
  if (!last) return base;
  const scores = [
    [last.pds, last.des, last.mae, last.deltaPearsonDegs],
    [0.47, 0.36, 0.62, 0],
    [0.55, 0.43, 0.48, 0.18],
    [0.68, 0.59, 0.34, 0.31],
    [null, null, null, null],
  ];
  const area = (values: number[]) =>
    values.slice(1).reduce((sum, v, i) => sum + (v + values[i]) / 2, 0);
  const alcAuc = rounds.length > 1 ? area(rounds.map((r) => r.pds ?? 0)) : null;
  const random =
    rounds.length > 1
      ? area(rounds.map((r) => r.randomBaselineMeanPds ?? 0))
      : null;
  return {
    ...base,
    pds: last.pds,
    mae: last.mae,
    des: last.des,
    deltaPearsonDegs: last.deltaPearsonDegs,
    spearmanRho: last.spearmanRho,
    alcAuc,
    baselines: base.baselines.map((row, i) => ({
      ...row,
      modelName: i ? row.modelName : "Btwin",
      pds: scores[i][0],
      des: scores[i][1],
      mae: scores[i][2],
      deltaPearsonDegs: scores[i][3],
      alcAuc: i === 0 ? alcAuc : i === 4 ? random : null,
    })),
  };
}
export function demoCalibration(
  datasetId: string,
  round: ExperimentRound,
): UncertaintyResponse {
  return {
    ...createDemoUncertaintyResponse(datasetId),
    spearmanRho: round.spearmanRho,
    estimator: "Illustrative ensemble",
    points: Array.from({ length: 58 }, (_, i) => ({
      geneSymbol: targets[i] ?? "DEMO" + (i + 1),
      predictedSigma: (i + 1) / 60,
      observedError: Math.max(
        0,
        (i + 1) / 65 + Math.sin(i * 17) * 0.043 + Math.cos(i) * 0.021,
      ),
      uncertaintyBin: "Demo",
      split: "dev",
    })),
  };
}
export function demoPrediction(
  target: string,
  datasetId: string,
  seed: number,
) {
  const index = targets.indexOf(target);
  const scale =
    1 -
    ((Math.abs(index) + (seed % 7) + (datasetId === "rpe1" ? 3 : 0)) % 9) *
      0.046;
  const genes = [
    target,
    ...[
      "RPLP0",
      "RPS3",
      "NPM1",
      "EIF3B",
      "MYC",
      "CDKN1A",
      "BCL2",
      "RPL5",
    ].filter((g) => g !== target),
  ];
  const topDegs: PredictedGeneShift[] = [
    1.32, 0.87, 0.62, 0.48, 0.35, -0.41, -0.67, -0.85,
  ].map((v, i) => ({
    geneSymbol: genes[i],
    deltaY: v * scale,
    epistemicSigma: [0.102, 0.083, 0.08, 0.071, 0.076, 0.094, 0.11, 0.13][i],
    ensemblId: null,
    zScore: 0,
    isDeg: true,
    fdr: null,
  }));
  return {
    targetGene: target,
    topDegs,
    deltaYDistribution: topDegs.map((g) => g.deltaY),
    priorContext:
      target === "RPL5"
        ? [
            {
              source: "Pathways (GO)",
              label:
                "Ribosome biogenesis (GO:0042254), translation (GO:0006412)",
            },
            {
              source: "Interactions (STRING)",
              label: "RPLP0, RPS3, NPM1, EIF3B",
            },
          ]
        : [],
    modelVersion: "Illustrative example",
  };
}
export function demoReport(
  metrics: MetricsResponse,
  seed: number,
  count: number,
) {
  return [
    "# Btwin evaluation preview",
    DEMO_BADGE_LABEL,
    "",
    "These illustrative values cannot be used as benchmark results.",
    "",
    "Dataset " +
      metrics.datasetId.toUpperCase() +
      " · Seed " +
      seed +
      " · Rounds " +
      count,
    "",
    "| Method | PDS | DES | MAE | Δ Pearson | ALC-AUC |",
    "|---|---|---|---|---|---|",
    ...metrics.baselines.map(
      (row) =>
        "| " +
        row.modelName +
        " | " +
        [row.pds, row.des, row.mae, row.deltaPearsonDegs, row.alcAuc]
          .map((v) => v?.toFixed(3) ?? "—")
          .join(" | ") +
        " |",
    ),
    "",
    "No live evaluation, offline verification or submission freeze has been performed.",
  ].join("\n");
}
