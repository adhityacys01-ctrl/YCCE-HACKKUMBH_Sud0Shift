"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Play } from "lucide-react";
import {
  Calibration,
  LearningCurve,
  ShiftChart,
} from "@/components/charts/Charts";
import {
  Header,
  Panel,
  Metric,
  Meter,
  CandidateTable,
  CellLine,
  Seed,
  Problem,
  fmt,
  Empty,
} from "@/components/shared/ScienceUI";
import { usePrediction, useScience } from "@/hooks/useScience";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { running, useWorkspace } from "@/stores/workspace";
export default function Dashboard() {
  const router = useRouter();
  const {
    rounds,
    metrics,
    uncertainty,
    next,
    phase,
    enabled,
    error,
    retry,
    loading,
  } = useScience();
  const { prediction: target, change, start, reset } = useWorkspace();
  const { activeDataset, activeDatasetId } = useDatasets();
  const prediction = usePrediction(target);
  const count = rounds.at(-1)?.round ?? 0;
  const busy = running(phase);
  function run() {
    change({ tab: "Planner" });
    if (enabled && !busy) {
      if (phase !== "Idle") reset(activeDatasetId);
      start(true);
    }
    router.push("/lab");
  }
  return (
    <div className="stack dashboard">
      <Header
        title="Experiment overview"
        description="Monitor perturbation predictions and acquisition performance."
      >
        <CellLine />
        <Seed />
        <button className="primary" onClick={run}>
          <Play size={15} fill="currentColor" />
          {busy
            ? "View experiment"
            : enabled
              ? "Run experiment"
              : "Open planner"}
        </button>
      </Header>
      <Problem error={error} retry={retry} />
      <div className="kpis">
        <Metric
          label="Acquired genes"
          value={
            <>
              {count * 20} / 200 <small>{count * 10}%</small>
            </>
          }
        >
          <Meter value={count / 10} />
        </Metric>
        <Metric label="Current round" value={count + " of 10"}>
          {busy && <span role="status">{phase}</span>}
        </Metric>
        <Metric label="PDS" value={fmt(metrics?.pds)} accent />
        <Metric label="MAE" value={fmt(metrics?.mae)} accent />
      </div>
      <div className="twocol overview">
        <Panel
          title="Active learning performance"
          action={
            <Link
              className="icon-link"
              aria-label="View benchmarks"
              href="/evaluation"
            >
              <ArrowUpRight size={17} />
            </Link>
          }
        >
          {loading ? (
            <div className="chart-loading" />
          ) : (
            <LearningCurve rounds={rounds} />
          )}
        </Panel>
        <Panel
          title="Prediction summary"
          action={
            <Link className="text-link" href="/simulator">
              Explore genes ↗
            </Link>
          }
        >
          <Problem error={prediction.error} retry={prediction.refetch} />
          {prediction.isLoading ? (
            <div className="chart-loading" />
          ) : prediction.data ? (
            <ShiftChart genes={prediction.data.topDegs} />
          ) : (
            <Empty>
              <Link className="text-link" href="/simulator">
                Choose a target in the explorer
              </Link>
            </Empty>
          )}
        </Panel>
      </div>
      <div className="twocol recommendations">
        <Panel
          title="Latest selections"
          action={
            <Link
              href="/lab"
              onClick={() => change({ tab: "Planner" })}
              className="icon-link"
              aria-label="Open experiment planner"
            >
              <ArrowUpRight size={17} />
            </Link>
          }
        >
          <CandidateTable rows={next} compact />
        </Panel>
        <Panel title="Uncertainty calibration">
          <Calibration value={uncertainty} />
        </Panel>
      </div>
      <div className="summary">
        <Link href="/datasets">
          {activeDataset?.cellLine ?? "Dataset"} ·{" "}
          {activeDataset?.status ?? "Unavailable"}
        </Link>
        <span>
          {count < 10 ? "Partial " : ""}ALC-AUC <b>{fmt(metrics?.alcAuc, 3)}</b>
        </span>
        <span>
          DES <b>{fmt(metrics?.des)}</b>
        </span>
        <span>
          Δ Pearson (DEGs) <b>{fmt(metrics?.deltaPearsonDegs)}</b>
        </span>
        <span>
          Spearman ρ{" "}
          <b>{fmt(metrics?.spearmanRho ?? uncertainty?.spearmanRho, 3)}</b>
        </span>
        <Link href="/simulator" className="text-link">
          Perturbation Explorer ↗
        </Link>
      </div>
    </div>
  );
}
