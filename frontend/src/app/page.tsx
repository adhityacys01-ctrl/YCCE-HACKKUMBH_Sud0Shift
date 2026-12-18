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
import { targets } from "@/mocks/workspace";
export default function Dashboard() {
  const router = useRouter();
  const {
    demo,
    rounds,
    metrics,
    uncertainty,
    next,
    phase,
    round,
    enabled,
    error,
    retry,
    loading,
  } = useScience();
  const { prediction: target, change, start, reset } = useWorkspace();
  const { activeDataset, activeDatasetId } = useDatasets();
  const prediction = usePrediction(target);
  const count = demo ? round : (rounds.at(-1)?.round ?? 0);
  const busy = running(phase);
  const available = demo || enabled;
  function run() {
    change({ tab: "Planner" });
    if (available && !busy) {
      if (phase !== "Idle") reset(demo, activeDatasetId);
      start(true);
    }
    router.push(demo ? "/lab?demo=1" : "/lab");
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
            : available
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
              href={demo ? "/evaluation?demo=1" : "/evaluation"}
            >
              <ArrowUpRight size={17} />
            </Link>
          }
        >
          {loading ? (
            <div className="chart-loading" />
          ) : (
            <LearningCurve rounds={rounds} demo={demo} />
          )}
        </Panel>
        <Panel
          title="Prediction summary"
          action={
            demo ? (
              <label>
                Target gene
                <select
                  value={target}
                  onChange={(e) =>
                    change({
                      target: e.target.value,
                      prediction: e.target.value,
                    })
                  }
                >
                  {[...new Set([target, ...targets])].map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
            ) : (
              <Link
                className="text-link"
                href={demo ? "/simulator?demo=1" : "/simulator"}
              >
                Explore genes ↗
              </Link>
            )
          }
        >
          <Problem error={prediction.error} retry={prediction.refetch} />
          {prediction.isLoading ? (
            <div className="chart-loading" />
          ) : prediction.data ? (
            <ShiftChart genes={prediction.data.topDegs} />
          ) : (
            <Empty>
              <Link
                className="text-link"
                href={demo ? "/simulator?demo=1" : "/simulator"}
              >
                Choose a target in the explorer
              </Link>
            </Empty>
          )}
        </Panel>
      </div>
      <div className="twocol recommendations">
        <Panel
          title={
            demo && round < 10 ? "Recommended experiments" : "Latest selections"
          }
          action={
            <Link
              href={demo ? "/lab?demo=1" : "/lab"}
              onClick={() => change({ tab: "Planner" })}
              className="icon-link"
              aria-label="Open experiment planner"
            >
              <ArrowUpRight size={17} />
            </Link>
          }
        >
          {round === 10 && demo ? (
            <Empty>
              All 200 genes acquired.{" "}
              <Link
                href={demo ? "/evaluation?demo=1" : "/evaluation"}
                className="text-link"
              >
                View benchmarks
              </Link>
            </Empty>
          ) : (
            <CandidateTable rows={next} compact />
          )}
        </Panel>
        <Panel title="Uncertainty calibration">
          <Calibration value={uncertainty} />
        </Panel>
      </div>
      <div className="summary">
        <Link href={demo ? "/datasets?demo=1" : "/datasets"}>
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
        <Link
          href={demo ? "/simulator?demo=1" : "/simulator"}
          className="text-link"
        >
          Perturbation Explorer ↗
        </Link>
      </div>
    </div>
  );
}
