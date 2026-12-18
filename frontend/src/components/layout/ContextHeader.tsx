"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Database, FlaskConical, Menu, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { NAVIGATION_ITEMS } from "@/lib/constants/navigation";
import { useBtwinHealth, useDatasets } from "@/hooks/useBtwinHealth";
import { useAppStore } from "@/stores/appStore";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

interface ContextHeaderProps {
  onOpenMobileMenu: () => void;
}

const FALLBACK_DATASET_OPTIONS = [
  { id: "k562", label: "K562 (Replogle 2022)" },
  { id: "rpe1", label: "RPE1 (Replogle 2022)" },
];

export function ContextHeader({ onOpenMobileMenu }: ContextHeaderProps) {
  const pathname = usePathname();
  const currentRoute =
    NAVIGATION_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAVIGATION_ITEMS[0];

  const activeDatasetId = useAppStore((state) => state.activeDatasetId);
  const dataSourceMode = useAppStore((state) => state.dataSourceMode);
  const requestDatasetSwitch = useAppStore(
    (state) => state.requestDatasetSwitch
  );
  const setDataSourceMode = useAppStore((state) => state.setDataSourceMode);

  const { connectionState, isFetching, refetch } = useBtwinHealth();
  const { datasets } = useDatasets();

  const datasetOptions =
    datasets.length > 0
      ? datasets.map((dataset) => ({
          id: dataset.id,
          label: `${dataset.cellLine} — ${dataset.filename}`,
        }))
      : FALLBACK_DATASET_OPTIONS;

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle text-muted hover:bg-surface-subtle hover:text-ink lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-ink truncate">
            {currentRoute.label}
          </h1>
          <p className="hidden text-xs text-muted truncate sm:block">
            {currentRoute.description}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <Database className="hidden h-3.5 w-3.5 text-muted sm:block" aria-hidden="true" />
          <label htmlFor="global-dataset-switcher" className="sr-only">
            Active biological dataset
          </label>
          <Select
            id="global-dataset-switcher"
            value={activeDatasetId}
            onChange={(event) => requestDatasetSwitch(event.target.value)}
            className="h-8 text-xs font-medium"
          >
            {datasetOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setDataSourceMode(dataSourceMode === "live" ? "mock" : "live")
          }
          title="Toggle between live FastAPI backend and explicit demonstration mock mode"
          className="hidden sm:inline-flex"
        >
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          {dataSourceMode === "mock" ? "Demo Mode On" : "Live API Mode"}
        </Button>

        {connectionState === "connected" ? (
          <Badge variant="success">
            <Wifi className="h-3 w-3" aria-hidden="true" />
            <span>Connected</span>
          </Badge>
        ) : connectionState === "mock_demo" ? (
          <Badge variant="warning">
            <FlaskConical className="h-3 w-3" aria-hidden="true" />
            <span>Mock Demo</span>
          </Badge>
        ) : connectionState === "checking" ? (
          <Badge variant="neutral">
            <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            <span>Checking</span>
          </Badge>
        ) : (
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center rounded-full focus-visible:outline-none"
            title="Backend unreachable. Click to retry /health check."
          >
            <Badge variant="error">
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              <span>{isFetching ? "Retrying…" : "Disconnected"}</span>
            </Badge>
          </button>
        )}
      </div>
    </header>
  );
}
