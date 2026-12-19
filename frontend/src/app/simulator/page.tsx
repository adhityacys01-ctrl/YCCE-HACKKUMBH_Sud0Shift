"use client";
import { useEffect, useState } from "react";
import { Download, Play } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getGenes } from "@/lib/api/endpoints";
import { usePrediction } from "@/hooks/useScience";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { useWorkspace } from "@/stores/workspace";
import {
  Header,
  Metric,
  Panel,
  CellLine,
  Empty,
  Problem,
  fmt,
} from "@/components/shared/ScienceUI";
import {
  ShiftChart,
  ShiftHeatmap,
  Distribution,
} from "@/components/charts/Charts";
type ChartView = "chart" | "heatmap" | "distribution";
type GeneFilter = "all" | "up" | "down" | "deg";
function triggerDownload(filename: string, content: string, mime: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: mime }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export default function Simulator() {
  const { target, prediction, options, change } = useWorkspace();
  const { activeDataset, activeDatasetId: datasetId } = useDatasets();
  const enabled = activeDataset?.status === "ready";
  const [page, setPage] = useState(0);
  const [view, setView] = useState<ChartView>("chart");
  const [geneFilter, setGeneFilter] = useState<GeneFilter>("all");
  const [debouncedSearch, setDebouncedSearch] = useState(target.trim());
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(target.trim()), 200);
    return () => clearTimeout(timer);
  }, [target]);
  const directory = useQuery({
    queryKey: ["science", "genes", datasetId, debouncedSearch],
    queryFn: ({ signal }) =>
      getGenes(
        {
          datasetId,
          search: debouncedSearch || undefined,
          limit: 50,
        },
        { signal },
      ),
    enabled,
  });
  const blindSamples = useQuery({
    queryKey: ["science", "genes-blind-samples", datasetId],
    queryFn: ({ signal }) =>
      getGenes({ datasetId, split: "blind", limit: 4 }, { signal }),
    enabled,
  });
  const trainSamples = useQuery({
    queryKey: ["science", "genes-train-samples", datasetId],
    queryFn: ({ signal }) =>
      getGenes({ datasetId, split: "train", limit: 4 }, { signal }),
    enabled,
  });
  const result = usePrediction(prediction);
  const data = result.data;
  const genes = data?.topDegs ?? [];
  const hasObserved =
    data?.split !== "blind" &&
    (data?.observedAvailable === true ||
      genes.some((g) => g.observedDeltaY != null));
  const filteredGenes = genes.filter((g) => {
    if (geneFilter === "up") return g.deltaY > 0;
    if (geneFilter === "down") return g.deltaY < 0;
    if (geneFilter === "deg") return g.isDeg;
    return true;
  });
  const contexts = data?.priorContext ?? [];
  const enrichedPathways = contexts.filter(
    (c) => c.source === "GO Pathway Enrichment",
  );
  const upstreamPriors = contexts.filter(
    (c) => c.source !== "GO Pathway Enrichment",
  );
  const symbols =
    directory.data?.genes
      .filter((g) => g.isPerturbable)
      .map((g) => g.symbol) ?? [];
  const quickBlindTargets = blindSamples.data?.genes.map((g) => g.symbol) ?? [];
  const quickTrainTargets = trainSamples.data?.genes.map((g) => g.symbol) ?? [];
  function runTarget(gene: string) {
    const trimmed = gene.trim();
    if (!trimmed) return;
    setPage(0);
    change({ target: trimmed, prediction: trimmed });
    if (prediction === trimmed) void result.refetch();
  }
  function exportJson() {
    if (!data) return;
    triggerDownload(
      `${data.targetGene}_${datasetId}_prediction.json`,
      JSON.stringify(data, null, 2),
      "application/json;charset=utf-8",
    );
  }
  function exportCsv() {
    if (!data) return;
    const header = hasObserved
      ? "geneSymbol,ensemblId,deltaY,observedDeltaY,epistemicSigma,zScore,fdr,isDeg"
      : "geneSymbol,ensemblId,deltaY,epistemicSigma,zScore,fdr,isDeg";
    const rows = filteredGenes.map((g) =>
      (hasObserved
        ? [
            g.geneSymbol,
            g.ensemblId ?? "",
            g.deltaY,
            g.observedDeltaY ?? "",
            g.epistemicSigma,
            g.zScore,
            g.fdr ?? "",
            g.isDeg,
          ]
        : [
            g.geneSymbol,
            g.ensemblId ?? "",
            g.deltaY,
            g.epistemicSigma,
            g.zScore,
            g.fdr ?? "",
            g.isDeg,
          ]
      ).join(","),
    );
    triggerDownload(
      `${data.targetGene}_${datasetId}_degs.csv`,
      [header, ...rows].join("\n"),
      "text/csv;charset=utf-8",
    );
  }
  return (
    <div className="stack">
      <Header
        title="Perturbation Explorer"
        description="Explore model predictions for a specific perturbation."
      >
        <button className="secondary" disabled={!data} onClick={exportJson}>
          <Download size={15} />
          Export JSON
        </button>
        <button className="secondary" disabled={!data} onClick={exportCsv}>
          <Download size={15} />
          Export CSV
        </button>
      </Header>
      <form
        className="actions filters"
        onSubmit={(e) => {
          e.preventDefault();
          runTarget(target);
        }}
      >
        <CellLine />
        <label>
          Target gene
          <input
            required
            list="gene-symbols"
            value={target}
            onChange={(e) => change({ target: e.target.value.toUpperCase() })}
            placeholder="Gene symbol (e.g. AATF)"
          />
          <datalist id="gene-symbols">
            {symbols.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
        </label>
        <button
          className="primary"
          disabled={!target.trim() || !enabled || result.isFetching}
        >
          <Play size={15} fill="currentColor" />
          {result.isFetching ? "Predicting…" : "Predict"}
        </button>
      </form>
      {(quickBlindTargets.length > 0 || quickTrainTargets.length > 0) && (
        <div className="quick-genes">
          {quickBlindTargets.length > 0 && (
            <>
              <span>Held-out blind targets:</span>
              {quickBlindTargets.map((sym) => (
                <button
                  key={`blind-${sym}`}
                  type="button"
                  className="gene"
                  disabled={!enabled || result.isFetching}
                  onClick={() => runTarget(sym)}
                >
                  {sym}
                </button>
              ))}
            </>
          )}
          {quickTrainTargets.length > 0 && (
            <>
              <span>Train targets (observed):</span>
              {quickTrainTargets.map((sym) => (
                <button
                  key={`train-${sym}`}
                  type="button"
                  className="gene"
                  disabled={!enabled || result.isFetching}
                  onClick={() => runTarget(sym)}
                >
                  {sym}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      <Problem error={directory.error} retry={directory.refetch} />
      <Problem error={result.error} retry={result.refetch} />
      {data && (
        <div className="kpis">
          <Metric label="Target split" value={data.split} />
          <Metric
            label="Predicted Δy norm"
            value={fmt(data.predictedDeltaYNorm, 3)}
            accent
          />
          <Metric
            label="Mean epistemic σ"
            value={fmt(data.meanEpistemicSigma, 4)}
            accent
          />
          <Metric
            label="Max epistemic σ"
            value={fmt(data.maxEpistemicSigma, 4)}
          />
        </div>
      )}
      {data && (
        <div className="statusline" role="status">
          {data.split === "blind" ? (
            <>
              <b>Blind holdout</b> — observed values withheld to prevent leakage
            </>
          ) : hasObserved ? (
            <>
              <span className="success">Predicted vs. Observed</span> ·{" "}
              {data.split} split ground-truth shift comparison enabled
            </>
          ) : (
            <>
              <b>{data.split}</b> split prediction
            </>
          )}
        </div>
      )}
      {result.isFetching ? (
        <div className="chart-loading" />
      ) : (
        <div className="twocol explorer">
          <Panel
            title={
              view === "distribution"
                ? "Expression distribution"
                : view === "heatmap"
                  ? "Perturbation shift heatmap"
                  : "Predicted expression shifts"
            }
            action={
              data && (
                <label>
                  View
                  <select
                    aria-label="Chart view"
                    value={view}
                    onChange={(e) => setView(e.target.value as ChartView)}
                  >
                    <option value="chart">Top genes</option>
                    <option value="heatmap">Heatmap</option>
                    <option value="distribution">Distribution</option>
                  </select>
                </label>
              )
            }
          >
            {data && view === "distribution" ? (
              <Distribution values={data.deltaYDistribution} />
            ) : data && view === "heatmap" ? (
              <ShiftHeatmap genes={genes} height={276} />
            ) : (
              <ShiftChart genes={genes} height={276} />
            )}
          </Panel>
          <Panel
            title={
              "Gene-level predictions" + (data ? " · " + data.targetGene : "")
            }
            action={
              data && (
                <label>
                  Filter
                  <select
                    aria-label="Filter genes"
                    value={geneFilter}
                    onChange={(e) => {
                      setGeneFilter(e.target.value as GeneFilter);
                      setPage(0);
                    }}
                  >
                    <option value="all">All ({genes.length})</option>
                    <option value="up">
                      Upregulated ({genes.filter((g) => g.deltaY > 0).length})
                    </option>
                    <option value="down">
                      Downregulated ({genes.filter((g) => g.deltaY < 0).length})
                    </option>
                    <option value="deg">
                      DEGs ({genes.filter((g) => g.isDeg).length})
                    </option>
                  </select>
                </label>
              )
            }
          >
            {filteredGenes.length ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Gene</th>
                        <th>Pred. log₂FC</th>
                        {hasObserved && <th>Obs. log₂FC</th>}
                        <th>σ</th>
                        <th>FDR</th>
                        <th>DEG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGenes
                        .slice(page * 6, page * 6 + 6)
                        .map((g, idx) => (
                          <tr key={`${g.geneSymbol}-${page}-${idx}`}>
                            <td className="gene">{g.geneSymbol}</td>
                            <td>{fmt(g.deltaY)}</td>
                            {hasObserved && <td>{fmt(g.observedDeltaY)}</td>}
                            <td>{fmt(g.epistemicSigma, 3)}</td>
                            <td>{fmt(g.fdr, 3)}</td>
                            <td>{g.isDeg ? "Yes" : "No"}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <div className="pager">
                  <span>
                    {page * 6 + 1}–
                    {Math.min(page * 6 + 6, filteredGenes.length)} of{" "}
                    {filteredGenes.length}
                  </span>
                  <button
                    className="text-link"
                    disabled={!page}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <button
                    className="text-link"
                    disabled={(page + 1) * 6 >= filteredGenes.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : (
              <Empty>
                {genes.length
                  ? "No genes match this filter."
                  : "Run a prediction to inspect shifts and uncertainty."}
              </Empty>
            )}
          </Panel>
        </div>
      )}
      <div className="twocol">
        <Panel title="Downstream Enriched Pathways">
          {data ? (
            enrichedPathways.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Pathway (GO Biological Process)</th>
                      <th>ID</th>
                      <th>-log₁₀(p)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrichedPathways.map((p, idx) => (
                      <tr key={`${p.identifier}-${idx}`}>
                        <td>{p.label}</td>
                        <td className="gene">{p.identifier}</td>
                        <td>{fmt(p.score, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>
                No significantly enriched downstream GO pathways returned for{" "}
                {data.targetGene}.
              </Empty>
            )
          ) : (
            <Empty>
              Run a prediction to compute downstream pathway enrichment.
            </Empty>
          )}
        </Panel>
        <Panel title="Biological context (upstream priors)">
          {data ? (
            <dl>
              {upstreamPriors.map((c, idx) => (
                <div key={`${c.source}-${c.label}-${idx}`}>
                  <dt>{c.source}</dt>
                  <dd>{c.label}</dd>
                </div>
              ))}
              {!upstreamPriors.length && (
                <p>No upstream prior annotations available for this target.</p>
              )}
              <div>
                <dt>Summary</dt>
                <dd>
                  {genes.filter((g) => g.deltaY > 0).length} positive and{" "}
                  {genes.filter((g) => g.deltaY < 0).length} negative shifts
                  among {genes.length} returned genes for{" "}
                  <b>{data.targetGene}</b>.
                </dd>
              </div>
              <div>
                <dt>Model</dt>
                <dd>
                  {data.modelVersion} · Seed {options.seed}
                </dd>
              </div>
            </dl>
          ) : (
            <Empty>Choose a target to view available biological priors.</Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}
