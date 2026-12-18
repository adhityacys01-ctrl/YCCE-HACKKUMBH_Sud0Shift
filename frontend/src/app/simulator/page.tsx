"use client";
import { useState } from "react";
import { Play } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getGenes } from "@/lib/api/endpoints";
import { usePrediction } from "@/hooks/useScience";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { useWorkspace } from "@/stores/workspace";
import { targets } from "@/mocks/workspace";
import {
  Header,
  Panel,
  CellLine,
  Empty,
  Problem,
  fmt,
} from "@/components/shared/ScienceUI";
import { ShiftChart, Distribution } from "@/components/charts/Charts";
export default function Simulator() {
  const { target, prediction, options, change } = useWorkspace();
  const {
    isDemoMock: demo,
    activeDataset,
    activeDatasetId: datasetId,
  } = useDatasets();
  const enabled = activeDataset?.status === "ready";
  const [page, setPage] = useState(0);
  const [view, setView] = useState(false);
  const [message, setMessage] = useState("");
  const directory = useQuery({
    queryKey: ["science", "genes", datasetId, target],
    queryFn: ({ signal }) =>
      getGenes({ datasetId, search: target, limit: 50 }, { signal }),
    enabled: enabled && !demo,
  });
  const result = usePrediction(prediction);
  const data = result.data;
  const genes = data?.topDegs ?? [];
  const contexts =
    data?.priorContext.filter(
      (c) => !demo || options.priors.some((p) => c.source.includes(p)),
    ) ?? [];
  const symbols = demo
    ? [...new Set([...targets, prediction])]
    : (directory.data?.genes
        .filter((g) => g.isPerturbable)
        .map((g) => g.symbol) ?? []);
  return (
    <div className="stack">
      <Header
        title="Perturbation Explorer"
        description="Explore model predictions for a specific perturbation."
      />
      <form
        className="actions filters"
        onSubmit={(e) => {
          e.preventDefault();
          if (!target.trim()) return;
          setPage(0);
          change({ prediction: target.trim() });
          if (prediction === target && !demo) void result.refetch();
          setMessage(
            demo ? "Showing " + target + " · " + activeDataset?.cellLine : "",
          );
        }}
      >
        <CellLine />
        <label>
          Target gene
          {demo ? (
            <select
              value={target}
              onChange={(e) => {
                change({ target: e.target.value });
                setMessage("");
              }}
            >
              {symbols.filter(Boolean).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          ) : (
            <>
              <input
                required
                list="gene-symbols"
                value={target}
                onChange={(e) =>
                  change({ target: e.target.value.toUpperCase() })
                }
                placeholder="Gene symbol"
              />
              <datalist id="gene-symbols">
                {symbols.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </datalist>
            </>
          )}
        </label>
        <button
          className="primary"
          disabled={!target.trim() || !enabled || result.isFetching}
        >
          <Play size={15} fill="currentColor" />
          {result.isFetching ? "Predicting…" : "Predict"}
        </button>
        <span role="status">{message}</span>
      </form>
      <Problem error={directory.error} retry={directory.refetch} />
      <Problem error={result.error} retry={result.refetch} />
      {result.isFetching ? (
        <div className="chart-loading" />
      ) : (
        <div className="twocol explorer">
          <Panel
            title={
              view ? "Expression distribution" : "Predicted expression shifts"
            }
            action={
              data && (
                <button className="text-link" onClick={() => setView(!view)}>
                  {view ? "Top genes" : "Distribution"}
                </button>
              )
            }
          >
            {data && view ? (
              <Distribution values={data.deltaYDistribution} />
            ) : (
              <ShiftChart genes={genes} height={276} />
            )}
          </Panel>
          <Panel
            title={
              "Gene-level predictions" + (data ? " · " + data.targetGene : "")
            }
          >
            {genes.length ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Gene</th>
                        <th>Pred. log₂FC</th>
                        <th>σ</th>
                        <th>FDR</th>
                        <th>DEG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {genes.slice(page * 6, page * 6 + 6).map((g) => (
                        <tr key={g.geneSymbol}>
                          <td className="gene">{g.geneSymbol}</td>
                          <td>{fmt(g.deltaY)}</td>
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
                    {page * 6 + 1}–{Math.min(page * 6 + 6, genes.length)} of{" "}
                    {genes.length}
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
                    disabled={(page + 1) * 6 >= genes.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : (
              <Empty>Run a prediction to inspect shifts and uncertainty.</Empty>
            )}
          </Panel>
        </div>
      )}
      <Panel title="Biological context">
        {data ? (
          <dl>
            {contexts.map((c) => (
              <div key={c.source + c.label}>
                <dt>{c.source}</dt>
                <dd>{c.label}</dd>
              </div>
            ))}
            {!contexts.length && (
              <p>No prior annotations available for this target.</p>
            )}
            <div>
              <dt>Summary</dt>
              <dd>
                {genes.filter((g) => g.deltaY > 0).length} positive and{" "}
                {genes.filter((g) => g.deltaY < 0).length} negative shifts among{" "}
                {genes.length} returned genes for <b>{data.targetGene}</b>.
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
  );
}
