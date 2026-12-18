"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Database,
  FlaskConical,
  Layers,
} from "lucide-react";
import { MetricCard } from "@/components/shared/MetricCard";
import { PhaseFoundationShell } from "@/components/shared/PhaseFoundationShell";
import { useBtwinHealth, useDatasets } from "@/hooks/useBtwinHealth";
import {
  BATCH_SIZE,
  MAX_BUDGET,
  NAVIGATION_ITEMS,
  ROUNDS_TOTAL,
} from "@/lib/constants/navigation";

export default function DashboardPage() {
  const { isDemoMock } = useBtwinHealth();
  const { activeDataset } = useDatasets();
  const provenance = isDemoMock ? "illustrative_mock" : undefined;

  return (
    <div className="space-y-5">
      <section aria-label="Session foundation metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Active Dataset"
          value={activeDataset?.cellLine ?? "K562"}
          subtitle={activeDataset?.fileSizeLabel ?? "Awaiting live backend"}
          provenance={provenance}
          icon={<Database className="h-4 w-4" />}
        />
        <MetricCard
          label="Active Learning Budget"
          value={`0 / ${MAX_BUDGET}`}
          subtitle={`${ROUNDS_TOTAL} rounds × ${BATCH_SIZE} genes/round`}
          provenance={provenance}
          icon={<FlaskConical className="h-4 w-4" />}
        />
        <MetricCard
          label="Perturbation Discrimination (PDS)"
          value="—"
          subtitle="Requires live cell-eval2 run"
          provenance={provenance}
          icon={<Activity className="h-4 w-4" />}
        />
        <MetricCard
          label="Active Learning ALC-AUC"
          value="—"
          subtitle="vs. 5-seed Uniform Random"
          provenance={provenance}
          icon={<BarChart3 className="h-4 w-4" />}
        />
      </section>

      <PhaseFoundationShell
        routeTitle="Btwin Research Overview"
        phaseLabel="Screen 01 • /"
        scientificScope="Predict. Experiment. Learn. Central command view for MED-01 virtual cell perturbation fidelity, active-learning budget utilization, and baseline comparisons."
        plannedCapabilities={[
          "Global K562 / RPE1 dataset switching with automatic session invalidation",
          "Active-learning performance curves vs. Ridge-Linear and 5-seed Random Acquisition",
          "Predicted pseudobulk expression heatmap and recommended 20-gene batch",
          "Experiment progress timeline across 10 rounds (200-gene budget)",
        ]}
        nextRoute={{ href: "/datasets", label: "Explore Datasets" }}
      />

      <section aria-label="Approved application screens" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {NAVIGATION_ITEMS.filter((item) => item.href !== "/").map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className="group rounded-xl border border-border-subtle bg-surface p-4 transition-colors hover:border-primary/40 hover:bg-surface-subtle/50"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-ink">
              <span className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {item.label}
              </span>
              <ArrowRight
                className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              {item.description}
            </p>
          </Link>
        ))}
      </section>
    </div>
  );
}
