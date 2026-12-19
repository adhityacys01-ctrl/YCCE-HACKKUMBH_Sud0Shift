"use client";
import { useState } from "react";
import {
  Activity,
  ChartNoAxesColumn,
  Download,
  FileText,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Calibration, LearningCurve } from "@/components/charts/Charts";
import {
  Header,
  Metric,
  Panel,
  CellLine,
  fmt,
  Empty,
  Problem,
} from "@/components/shared/ScienceUI";
import { exportEvaluation } from "@/lib/api/endpoints";
import { useScience } from "@/hooks/useScience";
type EvalStageTab = "Stage 1" | "Stage 2";
const stageTabs = [
  ["Stage 1", ChartNoAxesColumn],
  ["Stage 2", Activity],
] as const;
export default function Evaluation() {
  const {
    metrics,
    uncertainty,
    rounds,
    error,
    retry,
    enabled,
    params,
    round,
  } = useScience();
  const [stageTab, setStageTab] = useState<EvalStageTab>("Stage 1");
  const [preview, setPreview] = useState(false);
  const report = useQuery({
    queryKey: [
      "science",
      "export",
      params.datasetId,
      params.experimentId ?? "baseline",
      round,
    ],
    queryFn: ({ signal }) => exportEvaluation(params, { signal }),
    enabled,
  });
  const markdown = report.data?.markdownReport;
  const rows = metrics?.baselines ?? [];
  const proposed = rows.find((r) => !r.isMandatoryBaseline);
  const random = rows.find((r) => r.modelName.toLowerCase().includes("random"));
  const stage1Rows = rows
    .filter((r) => r !== random)
    .sort(
      (a, b) =>
        Number(b.isMandatoryBaseline) - Number(a.isMandatoryBaseline),
    );
  const runtimeLabel =
    report.data?.totalRuntimeMs != null
      ? report.data.totalRuntimeMs >= 1000
        ? (report.data.totalRuntimeMs / 1000).toFixed(1) + " s"
        : report.data.totalRuntimeMs + " ms"
      : "Unmeasured";
  function download() {
    if (!markdown) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
    );
    link.download = "EVAL_REPORT.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className="stack">
      <Header
        title="Model evaluation"
        description="Compare Stage 1 perturbation baselines, Stage 2 active-learning efficiency, and export EVAL_REPORT.md."
      >
        <CellLine />
        <button className="primary" disabled={!markdown} onClick={download}>
          <Download size={16} />
          Export EVAL_REPORT.md
        </button>
      </Header>
      <Problem error={error} retry={retry} />
      <div className="tabs">
        {stageTabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-pressed={stageTab === name}
            onClick={() => setStageTab(name)}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      {stageTab === "Stage 1" ? (
        <>
          <div className="kpis">
            <Metric label="PDS ↑" value={fmt(metrics?.pds, 3)} accent />
            <Metric label="DES ↑" value={fmt(metrics?.des, 3)} />
            <Metric label="MAE ↓" value={fmt(metrics?.mae, 3)} accent />
            <Metric
              label="Calibration Spearman ρ"
              value={fmt(metrics?.spearmanRho ?? uncertainty?.spearmanRho, 3)}
            />
          </div>
          <div className="twocol benchmarks">
            <Panel title="Stage 1 · Mandatory baseline comparison (held-out perturbations)">
              {metrics ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Method",
                          "PDS ↑",
                          "DES ↑",
                          "MAE ↓",
                          "Δ Pearson ↑",
                          "Beats Pert. Mean",
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {stage1Rows.map((r) => (
                        <tr
                          key={r.modelName}
                          className={r.isMandatoryBaseline ? "" : "highlight"}
                        >
                          <td>
                            {r.modelName === "Perturbation-Mean"
                              ? "Pert. Mean"
                              : r.modelName}
                          </td>
                          <td>{fmt(r.pds, 3)}</td>
                          <td>{fmt(r.des, 3)}</td>
                          <td>{fmt(r.mae, 3)}</td>
                          <td>{fmt(r.deltaPearsonDegs, 3)}</td>
                          <td>
                            {r.beatsPerturbationMean === true
                              ? "Yes"
                              : r.beatsPerturbationMean === false
                                ? "No"
                                : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>Connect the evaluator to compare baselines.</Empty>
              )}
              <p className="note">
                {metrics?.evaluator ?? "ArcInstitute/cell-eval2"} ·{" "}
                {metrics?.leakageVerified
                  ? "Split hygiene verified (zero blind overlap)."
                  : "Split hygiene unverified."}
              </p>
            </Panel>
            <Panel title="Uncertainty calibration (blind holdout)">
              <Calibration value={uncertainty} />
            </Panel>
          </div>
        </>
      ) : (
        <>
          <div className="kpis">
            <Metric
              label="Btwin ALC-AUC ↑"
              value={fmt(proposed?.alcAuc ?? metrics?.alcAuc, 3)}
              accent
            />
            <Metric
              label="Random (5 seeds) ALC-AUC"
              value={fmt(random?.alcAuc, 3)}
            />
            <Metric
              label="Final round PDS"
              value={fmt(rounds.at(-1)?.pds ?? proposed?.pds, 3)}
              accent
            />
            <Metric
              label="Final round MAE"
              value={fmt(rounds.at(-1)?.mae ?? proposed?.mae, 3)}
            />
          </div>
          <div className="twocol benchmarks">
            <Panel
              title={
                (rounds.length < 10 ? "Partial " : "") +
                "Stage 2 · ALC-AUC comparison (200-gene budget)"
              }
            >
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Method",
                        "ALC-AUC (PDS) ↑",
                        "Final PDS ↑",
                        "Final MAE ↓",
                        "Seeds",
                        "Beats Random",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="highlight">
                      <td>{proposed?.modelName ?? "Btwin"}</td>
                      <td className="blue">
                        {fmt(proposed?.alcAuc ?? metrics?.alcAuc, 3)}
                      </td>
                      <td>{fmt(rounds.at(-1)?.pds ?? proposed?.pds, 3)}</td>
                      <td>{fmt(rounds.at(-1)?.mae ?? proposed?.mae, 3)}</td>
                      <td>{proposed?.seedsEvaluated ?? 5}</td>
                      <td>
                        {proposed?.beatsRandomAcquisition === true
                          ? "Yes"
                          : proposed?.beatsRandomAcquisition === false
                            ? "No"
                            : "—"}
                      </td>
                    </tr>
                    <tr>
                      <td>Random (5 seeds)</td>
                      <td>{fmt(random?.alcAuc, 3)}</td>
                      <td>
                        {fmt(
                          rounds.at(-1)?.randomBaselineMeanPds ?? random?.pds,
                          3,
                        )}
                      </td>
                      <td>{fmt(random?.mae, 3)}</td>
                      <td>{random?.seedsEvaluated ?? 5}</td>
                      <td>—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="note">
                {rounds.length} of 10 rounds ·{" "}
                {random
                  ? `${random.seedsEvaluated} fixed random seeds`
                  : "Awaiting evaluation"}
              </p>
            </Panel>
            <Panel title="Stage 2 · Active learning performance">
              <LearningCurve rounds={rounds} />
            </Panel>
          </div>
        </>
      )}
      <Panel
        title="Evaluation report"
        action={
          <button
            className="secondary"
            disabled={!markdown}
            onClick={() => setPreview(!preview)}
          >
            <FileText size={15} />
            {preview ? "Hide preview" : "Preview EVAL_REPORT.md"}
          </button>
        }
      >
        <Problem error={report.error} retry={report.refetch} />
        <dl>
          <div>
            <dt>Offline test</dt>
            <dd>{report.data?.offlineVerified ? "Verified" : "Unverified"}</dd>
          </div>
          <div>
            <dt>Peak VRAM</dt>
            <dd>
              {report.data?.vramPeakMb != null
                ? report.data.vramPeakMb + " MB"
                : "Unmeasured"}
            </dd>
          </div>
          <div>
            <dt>Runtime</dt>
            <dd>{runtimeLabel}</dd>
          </div>
          <div>
            <dt>Freeze commit</dt>
            <dd>
              <code>{report.data?.commitSha ?? "Unavailable"}</code>
            </dd>
          </div>
          <div>
            <dt>Reproducibility</dt>
            <dd>
              <code>
                {report.data?.reproducibilityCommand ?? "Awaiting evaluation"}
              </code>
            </dd>
          </div>
          <div>
            <dt>Ablation notes</dt>
            <dd>{proposed?.notes ?? "Awaiting evaluation"}</dd>
          </div>
        </dl>
        {preview && <pre>{markdown}</pre>}
      </Panel>
    </div>
  );
}
