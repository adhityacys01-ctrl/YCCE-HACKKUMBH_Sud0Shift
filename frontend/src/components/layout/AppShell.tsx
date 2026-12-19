"use client";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, PlugZap } from "lucide-react";
import { useAppStore } from "@/stores/appStore";
import { defaults, useWorkspace } from "@/stores/workspace";
import { useExperimentController } from "@/hooks/useScience";
import { useBtwinHealth, useDatasets } from "@/hooks/useBtwinHealth";
import { Sidebar } from "./Sidebar";
import { Dialog } from "@/components/ui/dialog";
import { z } from "zod";

const savedSettings = z.object({
  seed: z.number().int().min(0).max(2147483647),
  weight: z.number().min(0).max(1),
  priors: z.array(z.string()),
  log: z.boolean(),
});
function loadConfiguration() {
  try {
    const saved = savedSettings.safeParse(
      JSON.parse(localStorage.getItem("btwin-live") ?? "null"),
    );
    if (saved.success) return saved.data;
  } catch {
    /* Browser storage is optional. */
  }
  return defaults;
}
const emptySubscribe = () => () => {};
function useIsHydrated() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}
function Controller() {
  useExperimentController();
  return null;
}
export function AppShell({ children }: { children: ReactNode }) {
  const store = useAppStore();
  const mounted = useIsHydrated();
  const { health } = useBtwinHealth();
  const {
    activeDatasetId: id,
    isError,
    isFetching,
    refetch,
    error,
    datasets,
  } = useDatasets();
  const { reset, change } = useWorkspace();
  const cache = useQueryClient();

  useEffect(() => {
    change({ options: loadConfiguration() });
  }, [change]);
  useEffect(() => {
    if (datasets.length > 0 && !datasets.some((d) => d.id === id)) {
      const preferred =
        datasets.find((d) => d.isActive && d.status === "ready") ??
        datasets.find((d) => d.status === "ready") ??
        datasets[0];
      if (preferred) {
        useAppStore.setState({ activeDatasetId: preferred.id });
      }
    }
  }, [datasets, id]);
  const pending = store.pendingDatasetSwitchId;
  const statusText = !mounted
    ? "Connecting to backend…"
    : isError
      ? error?.name === "ZodError"
        ? "Invalid dataset response"
        : "Backend unavailable"
      : isFetching
        ? "Connecting to backend…"
        : datasets.length
          ? `Live backend connected · ${datasets.length} ${datasets.length === 1 ? "dataset" : "datasets"}${health?.gpuAvailable && health.gpuName ? ` · ${health.gpuName}` : ""}`
          : "No datasets registered";
  return (
    <div className="shell">
      <Sidebar />
      <main>
        <Controller />
        <div className="connection" role="status">
          <span>
            <PlugZap size={16} />
            {statusText}
          </span>
          {mounted && isError && (
            <button
              className="secondary"
              title={error?.message}
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw size={14} />
              Retry
            </button>
          )}
        </div>
        <div key={id}>{children}</div>
      </main>
      <Dialog
        open={!!pending}
        title="Switch cell line?"
        onClose={store.cancelDatasetSwitch}
        description={
          "Switching to " +
          (datasets.find((d) => d.id === pending)?.cellLine ?? pending) +
          " resets the current run and prediction. Logged runs stay in Run History."
        }
      >
        <div className="actions end">
          <button className="secondary" onClick={store.cancelDatasetSwitch}>
            Cancel
          </button>
          <button
            className="primary"
            onClick={() => {
              reset(id);
              void cache.cancelQueries({ queryKey: ["science"] });
              cache.removeQueries({ queryKey: ["science"] });
              store.confirmDatasetSwitch();
            }}
          >
            Switch dataset
          </button>
        </div>
      </Dialog>
    </div>
  );
}
