import { PhaseFoundationShell } from "@/components/shared/PhaseFoundationShell";

export default function SimulatorPage() {
  return (
    <PhaseFoundationShell
      routeTitle="Perturbation Simulator"
      phaseLabel="Screen 03 • /simulator"
      scientificScope="Predict pseudobulk gene expression shifts (delta-y) and per-gene epistemic uncertainty for unseen CRISPRi knockdowns, clearly distinguishing predicted shifts from observed ground truth."
      plannedCapabilities={[
        "Debounced searchable target-gene selector grounded in active dataset priors",
        "Interactive Plotly diverging heatmap centered at zero for predicted delta-y",
        "Sortable/filterable upregulated and downregulated DEG tables",
        "Per-gene epistemic uncertainty visualization and JSON/CSV prediction export",
      ]}
      nextRoute={{ href: "/lab", label: "Open Active Learning Lab" }}
    />
  );
}
