"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Cpu, Database, Server } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StateBoundary, type FeatureViewState } from "@/components/shared/StateBoundary";
import { ProvenanceBadge } from "@/components/shared/ProvenanceBadge";
import { useBtwinHealth, useDatasets } from "@/hooks/useBtwinHealth";
import { useAppStore } from "@/stores/appStore";

interface PhaseFoundationShellProps {
  routeTitle: string;
  phaseLabel: string;
  scientificScope: string;
  plannedCapabilities: readonly string[];
  nextRoute?: { href: string; label: string };
}

export function PhaseFoundationShell({
  routeTitle,
  phaseLabel,
  scientificScope,
  plannedCapabilities,
  nextRoute,
}: PhaseFoundationShellProps) {
  const activeDatasetId = useAppStore((state) => state.activeDatasetId);
  const { connectionState, health, isDemoMock, refetch } = useBtwinHealth();
  const { activeDataset, isLoading: datasetsLoading } = useDatasets();

  const boundaryState: FeatureViewState =
    connectionState === "checking" || datasetsLoading
      ? "loading"
      : connectionState === "disconnected"
        ? "disconnected"
        : "success";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary">{phaseLabel}</Badge>
              <Badge variant="outline">Phase 1 Foundation Shell</Badge>
              {isDemoMock ? (
                <ProvenanceBadge provenance="illustrative_mock" />
              ) : null}
            </div>
            <CardTitle className="text-lg">{routeTitle}</CardTitle>
            <CardDescription>{scientificScope}</CardDescription>
          </div>
          {nextRoute ? (
            <Link
              href={nextRoute.href}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
            >
              <span>{nextRoute.label}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border-subtle bg-canvas p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Confirmed Route Scope
              </h2>
              <ul className="mt-2.5 space-y-2 text-xs text-ink">
                {plannedCapabilities.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-border-subtle bg-canvas p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Session & Hardware Context
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <Database className="h-3.5 w-3.5" aria-hidden="true" />
                    Selected Dataset
                  </span>
                  <span className="font-mono font-medium text-ink">
                    {activeDataset?.filename ?? activeDatasetId.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <Server className="h-3.5 w-3.5" aria-hidden="true" />
                    API Connection
                  </span>
                  <span className="font-medium text-ink capitalize">
                    {connectionState.replace("_", " ")}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    Compute Device
                  </span>
                  <span className="font-mono text-ink">
                    {health?.gpuAvailable && health.gpuName
                      ? health.gpuName
                      : "Pending live /health"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <StateBoundary
        state={boundaryState}
        title={
          connectionState === "disconnected"
            ? "FastAPI backend is not connected yet"
            : undefined
        }
        description={
          connectionState === "disconnected"
            ? "Phase 1 frontend foundation is active. Start the FastAPI backend or toggle Demo Mode in the header to inspect isolated placeholder schemas."
            : undefined
        }
        onRetry={() => void refetch()}
      >
        <Card>
          <CardContent className="py-5 text-xs text-muted">
            API contract validated for <code className="font-mono text-ink">{routeTitle}</code>.{" "}
            Full interactive visualizations and backend bindings are scheduled for subsequent implementation phases.
          </CardContent>
        </Card>
      </StateBoundary>
    </div>
  );
}
