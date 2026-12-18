"use client";
import { useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, PlugZap, Play } from "lucide-react";
import { useAppStore } from "@/stores/appStore";
import { defaults, running, useWorkspace } from "@/stores/workspace";
import { useExperimentController } from "@/hooks/useScience";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { Sidebar } from "./Sidebar";
import { Dialog } from "@/components/ui/dialog";
import { DEMO_BADGE_LABEL } from "@/mocks/demoData";
import { z } from "zod";

const savedSettings = z.object({
  seed: z.number().int().min(0).max(2147483647),
  weight: z.number().min(0).max(1),
  priors: z.array(z.string()),
  log: z.boolean(),
});
function loadConfiguration(demo: boolean) {
  try {
    const saved = savedSettings.safeParse(
      JSON.parse(
        localStorage.getItem(demo ? "btwin-demo" : "btwin-live") ?? "null",
      ),
    );
    if (saved.success) return saved.data;
  } catch {
    /* Browser storage is optional. */
  }
  return defaults;
}
function Controller() {
  useExperimentController();
  return null;
}
export function AppShell({ children }: { children: ReactNode }) {
  const store = useAppStore();
  const {
    isDemoMock: demo,
    activeDatasetId: id,
    isError,
    isFetching,
    refetch,
    error,
    datasets,
  } = useDatasets();
  const { reset, phase, change } = useWorkspace();
  const cache = useQueryClient();

  function switchMode(mock: boolean) {
    cache.clear();
    useAppStore.setState({
      dataSourceMode: mock ? "mock" : "live",
      activeDatasetId: "k562",
      pendingDatasetSwitchId: null,
    });
    change({
      archive: [],
      options: loadConfiguration(mock),
      phase: "Idle",
      round: 0,
      tab: "Planner",
    });
    reset(mock, "k562", mock);
    const url = new URL(window.location.href);
    if (mock) url.searchParams.set("demo", "1");
    else url.searchParams.delete("demo");
    window.history.replaceState(null, "", url);
  }
  useEffect(() => {
    const mock =
      new URLSearchParams(location.search).get("demo") === "1" ||
      useAppStore.getState().dataSourceMode === "mock";
    if (mock) {
      useAppStore.getState().setDataSourceMode("mock");
      reset(true, "k562", true);
    }
    change({ options: loadConfiguration(mock) });
  }, [change, reset]);
  const pending = store.pendingDatasetSwitchId;
  return (
    <div className="shell">
      <Sidebar
        demo={demo}
        onMode={() => switchMode(!demo)}
        busy={running(phase)}
      />
      <main>
        <Controller />
        {demo ? (
          <div className="demo-tag">{DEMO_BADGE_LABEL}</div>
        ) : (
          <div className="connection" role="status">
            <span>
              <PlugZap size={16} />
              {isError
                ? error?.name === "ZodError"
                  ? "Invalid dataset response"
                  : "Backend unavailable"
                : isFetching
                  ? "Connecting to backend…"
                  : datasets.length
                    ? "Live dataset catalog"
                    : "No datasets registered"}
            </span>
            {isError && (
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
            <button
              className="primary"
              disabled={running(phase)}
              onClick={() => switchMode(true)}
            >
              <Play size={13} fill="currentColor" />
              Try interactive demo
            </button>
          </div>
        )}
        <div key={String(demo) + id}>{children}</div>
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
              reset(demo, id);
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
