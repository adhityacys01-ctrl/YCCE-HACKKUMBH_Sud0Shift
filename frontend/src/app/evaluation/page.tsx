import { PhaseFoundationShell } from "@/components/shared/PhaseFoundationShell";

export default function EvaluationPage() {
  return (
    <PhaseFoundationShell
      routeTitle="Evaluation & Reproducibility"
      phaseLabel="Screen 05 • /evaluation"
      scientificScope="Compare Btwin against all four mandatory MED-01 baselines using ArcInstitute/cell-eval2 metrics and generate EVAL_REPORT.md strictly from measured backend outputs."
      plannedCapabilities={[
        "Mandatory baseline table: Control, Perturbation-Mean, Ridge-Linear, 5-seed Uniform Random",
        "Official metrics: PDS, DES, delta_pearson_degs (FDR ≤ 0.05), MAE, ALC-AUC, Spearman rho",
        "Dataset split provenance, random seeds, commit SHA, and RTX 3050 runtime/VRAM telemetry",
        "Export EVAL_REPORT.md directly from verified evaluation responses",
      ]}
      nextRoute={{ href: "/", label: "Return to Dashboard" }}
    />
  );
}
