"use client";
import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { LearningCurve } from "@/components/charts/Charts";
import {
  Header,
  Panel,
  fmt,
  Empty,
  Problem,
} from "@/components/shared/ScienceUI";
import { exportEvaluation } from "@/lib/api/endpoints";
import { useScience } from "@/hooks/useScience";
import { useWorkspace } from "@/stores/workspace";
import { demoReport } from "@/mocks/workspace";
export default function Evaluation() {
  const { demo, metrics, rounds, error, retry, enabled, params, round } =
    useScience();
  const { options } = useWorkspace();
  const [preview, setPreview] = useState(false);
  const report = useQuery({
    queryKey: ["science", "export", params, round],
    queryFn: ({ signal }) => exportEvaluation(params, { signal }),
    enabled,
  });
  const markdown =
    demo && metrics
      ? demoReport(metrics, options.seed, round)
      : report.data?.markdownReport;
  const rows = metrics?.baselines ?? [];
  const proposed = rows.find((r) => !r.isMandatoryBaseline);
  const random = rows.find((r) => r.modelName.toLowerCase().includes("random"));
  function download() {
    if (!markdown) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
    );
    link.download = demo ? "DEMO_EVAL_REPORT.md" : "EVAL_REPORT.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className="stack">
      <Header
        title="Benchmarks"
        description="Compare model performance and active learning efficiency."
      >
        <button className="primary" disabled={!markdown} onClick={download}>
          <Download size={16} />
          Export report
        </button>
      </Header>
      <Problem error={error} retry={retry} />
      <div className="twocol benchmarks">
        <div className="stack">
          <Panel title="Stage 1 · Model comparison (held-out perturbations)">
            {metrics ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {["Method", "PDS ↑", "DES ↑", "MAE ↓", "Δ Pearson ↑"].map(
                        (h) => (
                          <th key={h}>{h}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .filter((r) => r !== random)
                      .sort(
                        (a, b) =>
                          Number(b.isMandatoryBaseline) -
                          Number(a.isMandatoryBaseline),
                      )
                      .map((r) => (
                        <tr
                          key={r.modelName}
                          className={r.isMandatoryBaseline ? "" : "highlight"}
                        >
                          <td>{r.modelName}</td>
                          <td>{fmt(r.pds)}</td>
                          <td>{fmt(r.des)}</td>
                          <td>{fmt(r.mae)}</td>
                          <td>{fmt(r.deltaPearsonDegs)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Connect the evaluator to compare baselines.</Empty>
            )}
          </Panel>
          <Panel
            title={
              (rounds.length < 10 ? "Partial " : "") +
              "ALC-AUC comparison (higher is better)"
            }
          >
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Btwin</th>
                    <th>Uniform Random</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>ALC-AUC (PDS)</td>
                    <td className="blue">
                      {fmt(proposed?.alcAuc ?? metrics?.alcAuc, 3)}
                    </td>
                    <td>{fmt(random?.alcAuc, 3)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="note">
              {rounds.length} of 10 rounds ·{" "}
              {demo
                ? "Illustrative comparison"
                : random
                  ? random.seedsEvaluated + " random seeds"
                  : "Awaiting evaluation"}
            </p>
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Stage 2 · Active learning performance">
            <LearningCurve rounds={rounds} demo={demo} />
          </Panel>
          <section className="panel">
            <b>Spearman ρ</b> {fmt(metrics?.spearmanRho)}{" "}
            <p className="note">
              {demo
                ? "Illustrative values only. No live benchmark has been run."
                : metrics?.leakageVerified
                  ? "Split hygiene verified."
                  : "Split hygiene unverified."}
            </p>
          </section>
        </div>
      </div>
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
            <dd>
              {report.data?.totalRuntimeMs != null
                ? report.data.totalRuntimeMs + " ms"
                : "Unmeasured"}
            </dd>
          </div>
          <div>
            <dt>Ablation notes</dt>
            <dd>
              {demo
                ? "No ablation performed."
                : (proposed?.notes ?? "Awaiting evaluation")}
            </dd>
          </div>
        </dl>
        {preview && <pre>{markdown}</pre>}
      </Panel>
    </div>
  );
}
