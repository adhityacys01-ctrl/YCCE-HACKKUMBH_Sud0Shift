import { PhaseFoundationShell } from "@/components/shared/PhaseFoundationShell";

export default function LabPage() {
  return (
    <PhaseFoundationShell
      routeTitle="Active Learning Lab"
      phaseLabel="Screen 04 • /lab"
      scientificScope="Execute and monitor the strict 10-round × 20-gene (200 total budget) virtual wet-lab oracle loop governed by the explicit execution state machine."
      plannedCapabilities={[
        "Explicit state machine: Idle → Initializing → Selecting → Revealing → Training → Evaluating → Completed (plus Failed / Cancelled)",
        "Reproducible seed configuration and duplicate-execution / budget-overrun guards",
        "Batch acquisition reasoning (epistemic uncertainty + diversity scores)",
        "Round-by-round learning curves and uncertainty vs. observed error calibration",
      ]}
      nextRoute={{ href: "/evaluation", label: "View Evaluation" }}
    />
  );
}
