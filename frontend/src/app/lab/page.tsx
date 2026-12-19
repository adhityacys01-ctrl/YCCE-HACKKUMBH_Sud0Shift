"use client";
import { useState } from "react";
import {
  Play,
  Plus,
  History,
  Settings,
  CalendarRange,
} from "lucide-react";
import { useWorkspace, running, type Tab } from "@/stores/workspace";
import {
  Header,
  Metric,
  Panel,
  CandidateTable,
  CellLine,
  Seed,
  Problem,
  fmt,
  Empty,
} from "@/components/shared/ScienceUI";
import { LearningCurve, Calibration } from "@/components/charts/Charts";
import { useScience } from "@/hooks/useScience";
import { Configuration, RunHistory } from "@/components/shared/LabTools";
import Link from "next/link";
const tabs = [
  ["Planner", CalendarRange],
  ["Run History", History],
  ["Settings", Settings],
] as const;
export default function Lab() {
  const {
    rounds,
    metrics,
    uncertainty,
    next,
    phase,
    round,
    datasetId,
    enabled,
    error,
    retry,
  } = useScience();
  const {
    tab,
    start,
    reset,
    change,
    live,
    error: runError,
    options,
    continuous,
  } = useWorkspace();
  const [inspect, setInspect] = useState<number | null>(null);
  const busy = running(phase);
  const current = rounds.find((r) => r.round === inspect);
  const done = ["Failed", "Cancelled", "Completed"].includes(phase);
  function newRun() {
    reset(datasetId);
    change({ tab: "Planner" });
    setInspect(null);
  }
  const titles: Record<Tab, [string, string]> = {
    Planner: [
      "Experiment Planner",
      "Select the next batch of genes to acquire using the active learning policy.",
    ],
    "Run History": [
      "Run History",
      "View past experiment runs and performance metrics.",
    ],
    Settings: [
      "Settings",
      "Configure experiment, model, and reproducibility options.",
    ],
  };
  return (
    <div className="stack">
      <Header title={titles[tab][0]} description={titles[tab][1]}>
        <CellLine />
        <Seed />
        {tab !== "Settings" && (
          <button className="secondary" disabled={busy} onClick={newRun}>
            <Plus size={16} />
            New run
          </button>
        )}
      </Header>
      <div className="tabs">
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => change({ tab: name })}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      {tab === "Settings" ? (
        <Configuration />
      ) : tab === "Run History" ? (
        <RunHistory />
      ) : (
        <>
          <Problem error={error} retry={retry} />
          <div className="lab-kpis">
            <Metric label="Current round" value={round + " of 10"} />
            <Metric
              label="Remaining budget"
              value={200 - round * 20 + " genes"}
            />
            <Metric
              label="Batch size (this round)"
              value={round === 10 ? "Complete" : "20 genes"}
            />
            <div className="run-actions">
              {busy ? (
                <button
                  className="secondary"
                  disabled={!continuous}
                  onClick={() => change({ continuous: false })}
                >
                  {continuous ? "Pause after round" : "Running round…"}
                </button>
              ) : done ? (
                <button className="primary" onClick={newRun}>
                  Reset to idle
                </button>
              ) : (
                <>
                  <button
                    className="primary"
                    disabled={!enabled}
                    onClick={() => {
                      setInspect(null);
                      start(false);
                    }}
                  >
                    <Play size={15} fill="currentColor" />
                    Acquire batch
                  </button>
                  <button
                    className="text-link"
                    disabled={!enabled}
                    onClick={() => {
                      setInspect(null);
                      start(true);
                    }}
                  >
                    Run all remaining rounds
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="statusline" aria-live="polite">
            <b>{phase}</b> · {datasetId.toUpperCase()} · Seed {options.seed} ·{" "}
            {round * 20} of 200 genes acquired{" "}
            {!live && rounds.length > 0 && "· Showing saved baseline benchmark"}
            {busy && " · Round " + Math.min(10, round + 1)}{" "}
            {runError && <span role="alert">{runError}</span>}
            {!enabled && (
              <Link className="text-link" href="/datasets">
                Connect a ready dataset
              </Link>
            )}
          </div>
          <div className="twocol planner">
            <Panel
              title={
                current
                  ? "Round " + current.round + " selections"
                  : round === 10
                    ? "Experiment complete"
                    : "Latest batch"
              }
              action={
                current && (
                  <button
                    className="text-link"
                    onClick={() => setInspect(null)}
                  >
                    Back to planner
                  </button>
                )
              }
            >
              {round === 10 && !current ? (
                <Empty>
                  <Link className="text-link" href="/evaluation">
                    View benchmarks and export report ↗
                  </Link>
                </Empty>
              ) : (
                <CandidateTable rows={current?.selectedGenes ?? next} />
              )}
            </Panel>
            <Panel title="Selection rationale">
              <ul className="reasons compact-list">
                {(current?.selectedGenes ?? next).map((c, idx) => (
                  <li key={`${c.geneSymbol}-${idx}`}>
                    <span className="gene">{c.geneSymbol}</span> · {c.priorSummary}
                  </li>
                ))}
                {!next.length && !current && (
                  <li>Selection reasons appear with the first batch.</li>
                )}
              </ul>
            </Panel>
          </div>
          <div className="twocol">
            <Panel
              title="Active learning performance"
              action={
                <span>
                  {round < 10 ? "Partial " : ""}ALC-AUC{" "}
                  {fmt(metrics?.alcAuc, 3)}
                </span>
              }
            >
              <LearningCurve rounds={rounds} />
            </Panel>
            <Panel title="Uncertainty calibration">
              <Calibration value={uncertainty} />
            </Panel>
          </div>
          <Panel title="Round history">
            {rounds.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Round",
                        "Acquired",
                        "Remaining",
                        "PDS",
                        "MAE",
                        "DES",
                        "Spearman ρ",
                        "Batch",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rounds.map((r) => (
                      <tr key={r.round}>
                        <td>{r.round}</td>
                        <td>{r.cumulativeRevealedCount}</td>
                        <td>{r.remainingBudget}</td>
                        <td>{fmt(r.pds)}</td>
                        <td>{fmt(r.mae)}</td>
                        <td>{fmt(r.des)}</td>
                        <td>{fmt(r.spearmanRho)}</td>
                        <td>
                          <button
                            className="text-link"
                            onClick={() => {
                              setInspect(r.round);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Acquire a batch to start the round history.</Empty>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
