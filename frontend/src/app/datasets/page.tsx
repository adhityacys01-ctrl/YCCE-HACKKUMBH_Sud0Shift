import { PhaseFoundationShell } from "@/components/shared/PhaseFoundationShell";

export default function DatasetsPage() {
  return (
    <PhaseFoundationShell
      routeTitle="Biological Datasets & Split Hygiene"
      phaseLabel="Screen 02 • /datasets"
      scientificScope="Explore Replogle et al. (2022) K562 and RPE1 pseudobulk datasets, validate uploaded .h5ad splits, and inspect paginated top-2000 HVG gene directories without loading full matrices into browser memory."
      plannedCapabilities={[
        "Select K562_essential_normalized_bulk_01.h5ad or rpe1_normalized_bulk_01.h5ad",
        "Upload and validate unseen .h5ad oracle splits live on stage",
        "Inspect train/dev/blind/control counts and zero-leakage verification",
        "Searchable gene directory and bounded paginated expression preview",
      ]}
      nextRoute={{ href: "/simulator", label: "Open Simulator" }}
    />
  );
}
