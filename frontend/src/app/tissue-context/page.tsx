"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDownUp,
  Download,
  Info,
  Layers,
  Play,
  ShieldCheck,
} from "lucide-react";
import {
  analyzeTissueContext,
  compareTissueContext,
  getGenes,
  getTissueContextMetadata,
  getTissueContextStatus,
  getTissueDirectory,
} from "@/lib/api/endpoints";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { useWorkspace } from "@/stores/workspace";
import {
  CellLine,
  Empty,
  Header,
  Metric,
  Panel,
  Problem,
  fmt,
} from "@/components/shared/ScienceUI";
import {
  TissueDivergingBarChart,
  TissueExpressionHeatmap,
} from "@/components/charts/Charts";
import type {
  TissueComparisonCategory,
  TissueGeneResult,
} from "@/types/scientific";

type TableFilter = "relevant" | "all" | "below" | "unmapped";
type SortField = "abs_delta" | "delta" | "ntpm" | "sigma" | "gene";
type CompareFilter = "all" | TissueComparisonCategory;

const PAGE_SIZE = 10;

function triggerDownload(filename: string, content: string, mime: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: mime }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function escapeCsvCell(
  value: string | number | boolean | null | undefined,
): string {
  const str = value == null ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function TissueContextPage() {
  const { activeDataset, activeDatasetId } = useDatasets();
  const { options } = useWorkspace();
  const datasetReady = activeDataset?.status === "ready";
  const activeCellLine = activeDataset?.cellLine ?? activeDatasetId.toUpperCase();

  const [targetGene, setTargetGene] = useState("AATF");
  const [debouncedTarget, setDebouncedTarget] = useState("AATF");
  const [tissueA, setTissueA] = useState("liver");
  const [tissueB, setTissueB] = useState("cerebral_cortex");
  const [minNtpm, setMinNtpm] = useState<number>(1.0);
  const [topK, setTopK] = useState<number>(50);

  const [tableSearch, setTableSearch] = useState("");
  const [tableFilter, setTableFilter] = useState<TableFilter>("relevant");
  const [sortField, setSortField] = useState<SortField>("abs_delta");
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(0);

  const [compareFilter, setCompareFilter] = useState<CompareFilter>("only_a");
  const [comparePage, setComparePage] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedTarget(targetGene.trim()), 200);
    return () => clearTimeout(timer);
  }, [targetGene]);

  const statusQuery = useQuery({
    queryKey: ["tissue-context", "status"],
    queryFn: ({ signal }) => getTissueContextStatus({ signal }),
  });

  const tissuesQuery = useQuery({
    queryKey: ["tissue-context", "tissues"],
    queryFn: ({ signal }) => getTissueDirectory(undefined, { signal }),
  });

  const metadataQuery = useQuery({
    queryKey: ["tissue-context", "metadata"],
    queryFn: ({ signal }) => getTissueContextMetadata({ signal }),
  });

  const directoryQuery = useQuery({
    queryKey: ["science", "genes", activeDatasetId, debouncedTarget],
    queryFn: ({ signal }) =>
      getGenes(
        {
          datasetId: activeDatasetId,
          search: debouncedTarget || undefined,
          limit: 50,
        },
        { signal },
      ),
    enabled: datasetReady,
  });

  const quickTargetsQuery = useQuery({
    queryKey: ["science", "genes-blind-quick", activeDatasetId],
    queryFn: ({ signal }) =>
      getGenes({ datasetId: activeDatasetId, split: "blind", limit: 5 }, { signal }),
    enabled: datasetReady,
  });

  const analyzeMutation = useMutation({
    mutationFn: (vars: {
      cell_line: string;
      target_gene: string;
      tissue: string;
      min_ntpm: number;
      top_k: number;
      seed: number;
    }) => analyzeTissueContext(vars),
  });

  const compareMutation = useMutation({
    mutationFn: (vars: {
      cell_line: string;
      target_gene: string;
      tissue_a: string;
      tissue_b: string;
      min_ntpm: number;
      top_k: number;
      seed: number;
    }) => compareTissueContext(vars),
  });

  const tissues = useMemo(
    () => tissuesQuery.data?.tissues ?? [],
    [tissuesQuery.data],
  );

  const resolvedTissueA = useMemo(() => {
    if (!tissues.length) return tissueA;
    if (tissues.some((t) => t.tissue_id === tissueA)) return tissueA;
    return tissues.find((t) => t.tissue_id === "liver")?.tissue_id ?? tissues[0].tissue_id;
  }, [tissues, tissueA]);

  const resolvedTissueB = useMemo(() => {
    if (!tissues.length) return tissueB;
    if (tissues.some((t) => t.tissue_id === tissueB)) return tissueB;
    return (
      tissues.find((t) => t.tissue_id === "cerebral_cortex")?.tissue_id ??
      tissues[Math.min(1, tissues.length - 1)].tissue_id
    );
  }, [tissues, tissueB]);

  const runFullAnalysis = (overrideGene?: string) => {
    const gene = (overrideGene ?? targetGene).trim().toUpperCase();
    if (!gene || !datasetReady) return;
    const safeThreshold = Number.isFinite(minNtpm) && minNtpm >= 0 ? minNtpm : 1.0;
    setPage(0);
    setComparePage(0);
    const base = {
      cell_line: activeCellLine,
      target_gene: gene,
      min_ntpm: safeThreshold,
      top_k: topK,
      seed: options.seed,
    };
    analyzeMutation.mutate({ ...base, tissue: resolvedTissueA });
    compareMutation.mutate({
      ...base,
      tissue_a: resolvedTissueA,
      tissue_b: resolvedTissueB,
    });
  };

  const didAutoRun = useRef(false);
  useEffect(() => {
    if (
      !didAutoRun.current &&
      datasetReady &&
      statusQuery.data?.dataset_ready &&
      tissues.length > 0
    ) {
      didAutoRun.current = true;
      const base = {
        cell_line: activeCellLine,
        target_gene: "AATF",
        min_ntpm: 1.0,
        top_k: topK,
        seed: options.seed,
      };
      analyzeMutation.mutate({ ...base, tissue: resolvedTissueA });
      compareMutation.mutate({
        ...base,
        tissue_a: resolvedTissueA,
        tissue_b: resolvedTissueB,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetReady, statusQuery.data?.dataset_ready, tissues.length]);

  const analysis = analyzeMutation.data;
  const comparison = compareMutation.data;

  const filteredTableRows = useMemo(() => {
    const source: TissueGeneResult[] = analysis?.all_genes ?? [];
    const q = tableSearch.trim().toUpperCase();
    const byFilter = source.filter((r) => {
      if (tableFilter === "relevant" && !r.tissue_relevant) return false;
      if (
        tableFilter === "below" &&
        !(r.mapping_status === "matched" && !r.tissue_relevant)
      ) {
        return false;
      }
      if (
        tableFilter === "unmapped" &&
        r.mapping_status !== "unmatched" &&
        r.mapping_status !== "missing_measurement" &&
        r.mapping_status !== "ambiguous"
      ) {
        return false;
      }
      if (q) {
        const hitSym = r.gene.toUpperCase().includes(q);
        const hitEns = (r.ensembl_id ?? "").toUpperCase().includes(q);
        if (!hitSym && !hitEns) return false;
      }
      return true;
    });

    const sorted = [...byFilter].sort((a, b) => {
      let cmp = 0;
      if (sortField === "abs_delta") {
        cmp = a.ranking_score - b.ranking_score;
      } else if (sortField === "delta") {
        cmp = a.predicted_delta - b.predicted_delta;
      } else if (sortField === "ntpm") {
        cmp = (a.ntpm ?? -1) - (b.ntpm ?? -1);
      } else if (sortField === "sigma") {
        cmp = a.predicted_uncertainty - b.predicted_uncertainty;
      } else {
        cmp = a.gene.localeCompare(b.gene);
      }
      return sortAsc ? cmp : -cmp;
    });
    return sorted;
  }, [analysis, tableSearch, tableFilter, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredTableRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedTableRows = filteredTableRows.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  );

  const filteredCompareRows = useMemo(() => {
    const rows = comparison?.comparison_rows ?? [];
    if (compareFilter === "all") return rows;
    return rows.filter((r) => r.category === compareFilter);
  }, [comparison, compareFilter]);

  const compareTotalPages = Math.max(
    1,
    Math.ceil(filteredCompareRows.length / PAGE_SIZE),
  );
  const safeComparePage = Math.min(comparePage, compareTotalPages - 1);
  const pagedCompareRows = filteredCompareRows.slice(
    safeComparePage * PAGE_SIZE,
    safeComparePage * PAGE_SIZE + PAGE_SIZE,
  );

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === "gene");
    }
    setPage(0);
  }

  function exportCsv() {
    if (!analysis) return;
    const header = [
      "gene",
      "ensembl_id",
      "cell_line",
      "target_gene",
      "tissue",
      "min_ntpm",
      "predicted_delta",
      "predicted_uncertainty",
      "ntpm",
      "direction",
      "mapping_status",
      "tissue_relevant",
      "ranking_score",
    ].join(",");
    const lines = filteredTableRows.map((row) =>
      [
        row.gene,
        row.ensembl_id ?? "",
        analysis.cell_line,
        analysis.target_gene,
        analysis.tissue,
        analysis.min_ntpm,
        row.predicted_delta,
        row.predicted_uncertainty,
        row.ntpm ?? "",
        row.direction,
        row.mapping_status,
        row.tissue_relevant,
        row.ranking_score,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    triggerDownload(
      `btwin_tissue_context_${analysis.cell_line}_${analysis.target_gene}_${analysis.tissue_id}.csv`,
      [header, ...lines].join("\n"),
      "text/csv;charset=utf-8",
    );
  }

  const targetSymbols =
    directoryQuery.data?.genes
      .filter((g) => g.isPerturbable)
      .map((g) => g.symbol) ?? [];
  const quickTargets = quickTargetsQuery.data?.genes.map((g) => g.symbol) ?? [];
  const isRunning = analyzeMutation.isPending || compareMutation.isPending;

  return (
    <div className="stack">
      <Header
        title="Tissue Context"
        description="Filter and prioritize predicted cell-line gene shifts using Human Protein Atlas reference tissue RNA expression."
      >
        <span className="ref-pill">
          <Layers size={14} />
          HPA v{statusQuery.data?.hpa_version ?? "26.0"} ·{" "}
          {statusQuery.data?.unique_tissues ?? 51} Tissues · CC BY 4.0
        </span>
        <button
          className="secondary"
          type="button"
          disabled={!analysis || filteredTableRows.length === 0}
          onClick={exportCsv}
        >
          <Download size={15} />
          Export CSV
        </button>
      </Header>

      <div className="safeguard-banner" role="note">
        <ShieldCheck size={18} style={{ flexShrink: 0, color: "#0757ec" }} />
        <span>
          {analysis?.safeguard_notice ??
            statusQuery.data?.safeguard_notice ??
            "Tissue Context uses reference human tissue RNA expression to interpret cell-line perturbation predictions. It does not predict or validate the actual response of human tissues."}
        </span>
      </div>

      {/* Section A: Experiment Controls */}
      <form
        className="actions filters panel"
        onSubmit={(e) => {
          e.preventDefault();
          runFullAnalysis();
        }}
      >
        <CellLine />

        <label>
          Target gene
          <input
            required
            list="tc-gene-symbols"
            value={targetGene}
            onChange={(e) => setTargetGene(e.target.value.toUpperCase())}
            placeholder="e.g. AATF"
          />
          <datalist id="tc-gene-symbols">
            {targetSymbols.map((sym) => (
              <option key={sym} value={sym} />
            ))}
          </datalist>
        </label>

        <label>
          Tissue A
          <select
            aria-label="Primary tissue"
            value={resolvedTissueA}
            onChange={(e) => setTissueA(e.target.value)}
            disabled={!tissues.length}
          >
            {tissues.map((t) => (
              <option key={t.tissue_id} value={t.tissue_id}>
                {t.tissue_name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Compare Tissue B
          <select
            aria-label="Comparison tissue"
            value={resolvedTissueB}
            onChange={(e) => setTissueB(e.target.value)}
            disabled={!tissues.length}
          >
            {tissues.map((t) => (
              <option key={t.tissue_id} value={t.tissue_id}>
                {t.tissue_name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Min nTPM
          <input
            aria-label="Minimum nTPM threshold"
            type="number"
            min={0}
            step={0.5}
            style={{ width: 84 }}
            value={Number.isNaN(minNtpm) ? "" : minNtpm}
            onChange={(e) => setMinNtpm(e.target.valueAsNumber)}
          />
        </label>

        <label>
          Top K
          <select
            aria-label="Top K results"
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
          >
            <option value={20}>20</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
            <option value={250}>250</option>
            <option value={500}>500</option>
            <option value={2000}>2,000</option>
          </select>
        </label>

        <button
          className="primary"
          type="submit"
          disabled={!datasetReady || !targetGene.trim() || !tissues.length || isRunning}
        >
          <Play size={15} fill="currentColor" />
          {isRunning ? "Analyzing…" : "Analyze"}
        </button>
      </form>

      {quickTargets.length > 0 && (
        <div className="quick-genes">
          <span>Quick perturbation targets ({activeCellLine}):</span>
          {quickTargets.map((sym) => (
            <button
              key={sym}
              type="button"
              className="gene"
              disabled={isRunning || !datasetReady}
              onClick={() => {
                setTargetGene(sym);
                runFullAnalysis(sym);
              }}
            >
              {sym}
            </button>
          ))}
        </div>
      )}

      <Problem
        error={
          (statusQuery.error as Error | null) ??
          (tissuesQuery.error as Error | null) ??
          (analyzeMutation.error as Error | null) ??
          (compareMutation.error as Error | null)
        }
        retry={() => runFullAnalysis()}
      />

      {/* Section B: Summary Cards */}
      {analysis && (
        <div className="kpis">
          <Metric
            label="Total predicted genes"
            value={analysis.total_predicted_genes.toLocaleString()}
          >
            <small>
              {analysis.cell_line} · {analysis.target_gene} ({analysis.split} split)
            </small>
          </Metric>
          <Metric
            label="Matched genes"
            value={analysis.matched_genes.toLocaleString()}
          >
            <small>
              Exact Ensembl ID ({analysis.unmatched_genes} unmatched ·{" "}
              {analysis.ambiguous_genes} ambiguous)
            </small>
          </Metric>
          <Metric
            label={`Tissue-relevant (${analysis.tissue})`}
            value={analysis.tissue_relevant_genes.toLocaleString()}
            accent
          >
            <small>
              nTPM ≥ {analysis.min_ntpm} · {analysis.below_threshold_genes} below ·{" "}
              {analysis.missing_measurement_genes} missing
            </small>
          </Metric>
          <Metric
            label="Mapping coverage"
            value={`${(analysis.mapping_coverage * 100).toFixed(1)}%`}
            accent
          >
            <small>
              {analysis.prediction_cache_hit
                ? "Cached inference reused"
                : "Fresh model inference"}
            </small>
          </Metric>
        </div>
      )}

      {/* Section C & D: Diverging Bar Chart & Multi-Tissue Heatmap */}
      <div className="twocol">
        <Panel
          title={
            analysis
              ? `Predicted expression changes · ${analysis.tissue}`
              : "Predicted expression changes"
          }
          action={
            analysis && (
              <span className="sub-caption">
                Ranked by |Predicted Δy| · Showing top {Math.min(15, analysis.results.length)} of{" "}
                {analysis.results.length}
              </span>
            )
          }
        >
          {isRunning && !analysis ? (
            <div className="chart-loading" />
          ) : analysis ? (
            <>
              <TissueDivergingBarChart
                genes={analysis.results}
                tissueName={analysis.tissue}
              />
              <p className="sub-caption">
                Blue bars indicate predicted increases; red bars indicate predicted decreases. Tissue nTPM provides expression context in {analysis.tissue}.
              </p>
            </>
          ) : (
            <Empty>Select a cell line, target gene, and tissue, then click Analyze.</Empty>
          )}
        </Panel>

        <Panel
          title="Tissue expression heatmap (HPA nTPM)"
          action={
            analysis && (
              <span className="sub-caption">
                Reference expression across {analysis.heatmap_tissues.length} human tissues
              </span>
            )
          }
        >
          {isRunning && !analysis ? (
            <div className="chart-loading" />
          ) : analysis ? (
            <>
              <TissueExpressionHeatmap
                tissues={analysis.heatmap_tissues}
                rows={analysis.heatmap_rows}
              />
              <p className="sub-caption">
                White cells represent 0 nTPM; light slate cells marked with × represent missing HPA measurements.
              </p>
            </>
          ) : (
            <Empty>Multi-tissue HPA expression heatmap will appear after analysis.</Empty>
          )}
        </Panel>
      </div>

      {/* Section E: Gene-level Results Table */}
      <Panel
        title={
          analysis
            ? `Gene-level results (${filteredTableRows.length.toLocaleString()} shown)`
            : "Gene-level results"
        }
        action={
          <div className="actions">
            <label>
              Search
              <input
                type="search"
                value={tableSearch}
                onChange={(e) => {
                  setTableSearch(e.target.value);
                  setPage(0);
                }}
                placeholder="Symbol or ENSG..."
              />
            </label>
            <label>
              Filter
              <select
                aria-label="Filter gene results"
                value={tableFilter}
                onChange={(e) => {
                  setTableFilter(e.target.value as TableFilter);
                  setPage(0);
                }}
              >
                <option value="relevant">
                  Tissue-relevant ({analysis?.tissue_relevant_genes ?? 0})
                </option>
                <option value="all">
                  All predicted ({analysis?.total_predicted_genes ?? 0})
                </option>
                <option value="below">
                  Below threshold ({analysis?.below_threshold_genes ?? 0})
                </option>
                <option value="unmapped">
                  Unmatched / Missing (
                  {(analysis?.unmatched_genes ?? 0) +
                    (analysis?.missing_measurement_genes ?? 0) +
                    (analysis?.ambiguous_genes ?? 0)}
                  )
                </option>
              </select>
            </label>
          </div>
        }
      >
        {analysis && pagedTableRows.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("gene")}
                      >
                        Gene symbol <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>Ensembl ID</th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("delta")}
                      >
                        Predicted Δy <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("sigma")}
                      >
                        Uncertainty (σ) <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("ntpm")}
                      >
                        {analysis.tissue} nTPM <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>Direction</th>
                    <th>Mapping status</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTableRows.map((row, idx) => (
                    <tr key={`${row.gene}-${row.ensembl_id ?? idx}`}>
                      <td className="gene">{row.gene}</td>
                      <td className="mono-id">{row.ensembl_id ?? "—"}</td>
                      <td>
                        {row.predicted_delta >= 0 ? "+" : ""}
                        {fmt(row.predicted_delta, 4)}
                      </td>
                      <td>{fmt(row.predicted_uncertainty, 4)}</td>
                      <td>
                        {row.ntpm == null
                          ? row.mapping_status === "missing_measurement"
                            ? "Missing (NA)"
                            : "—"
                          : fmt(row.ntpm, 2)}
                      </td>
                      <td>
                        <span
                          className={
                            row.direction === "increase"
                              ? "pill-up"
                              : row.direction === "decrease"
                                ? "pill-down"
                                : "pill-muted"
                          }
                        >
                          {row.direction === "increase"
                            ? "Increase"
                            : row.direction === "decrease"
                              ? "Decrease"
                              : "Neutral"}
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            row.mapping_status === "matched"
                              ? "pill-matched"
                              : row.mapping_status === "missing_measurement" ||
                                  row.mapping_status === "ambiguous"
                                ? "pill-warn"
                                : "pill-muted"
                          }
                        >
                          {row.mapping_status.replace("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span>
                {safePage * PAGE_SIZE + 1}–
                {Math.min((safePage + 1) * PAGE_SIZE, filteredTableRows.length)} of{" "}
                {filteredTableRows.length.toLocaleString()}
              </span>
              <button
                type="button"
                className="text-link"
                disabled={safePage === 0}
                onClick={() => setPage(safePage - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="text-link"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                Next
              </button>
            </div>
          </>
        ) : (
          <Empty>
            {analysis
              ? "No genes match the current search and filter criteria."
              : "Run Tissue Context analysis to populate gene-level mapping results."}
          </Empty>
        )}
      </Panel>

      {/* Section F: Two-Tissue Side-by-Side Comparison */}
      <Panel
        title={
          comparison
            ? `Tissue comparison: ${comparison.tissue_a} vs. ${comparison.tissue_b}`
            : "Tissue comparison"
        }
        action={
          comparison && (
            <label>
              Category
              <select
                aria-label="Filter tissue comparison category"
                value={compareFilter}
                onChange={(e) => {
                  setCompareFilter(e.target.value as CompareFilter);
                  setComparePage(0);
                }}
              >
                <option value="both">
                  Expressed in both ({comparison.expressed_both_count})
                </option>
                <option value="only_a">
                  Only in {comparison.tissue_a} ({comparison.only_tissue_a_count})
                </option>
                <option value="only_b">
                  Only in {comparison.tissue_b} ({comparison.only_tissue_b_count})
                </option>
                <option value="below_both">
                  Below threshold in both ({comparison.below_threshold_both_count})
                </option>
                <option value="unmatched_or_missing">
                  Unmatched / Missing ({comparison.unmatched_or_missing_count})
                </option>
                <option value="all">
                  All ({comparison.total_predicted_genes})
                </option>
              </select>
            </label>
          )
        }
      >
        {comparison ? (
          <div className="stack">
            <div className="cmp-kpis">
              <Metric
                label="Expressed in both"
                value={comparison.expressed_both_count.toLocaleString()}
                accent
              >
                <small>≥ {comparison.min_ntpm} nTPM in both</small>
              </Metric>
              <Metric
                label={`Only ${comparison.tissue_a}`}
                value={comparison.only_tissue_a_count.toLocaleString()}
              >
                <small>Total qualifying: {comparison.tissue_a_relevant_count}</small>
              </Metric>
              <Metric
                label={`Only ${comparison.tissue_b}`}
                value={comparison.only_tissue_b_count.toLocaleString()}
              >
                <small>Total qualifying: {comparison.tissue_b_relevant_count}</small>
              </Metric>
              <Metric
                label="Below threshold (both)"
                value={comparison.below_threshold_both_count.toLocaleString()}
              >
                <small>Matched in both, &lt; {comparison.min_ntpm} nTPM</small>
              </Metric>
              <Metric
                label="Unmatched / Missing"
                value={comparison.unmatched_or_missing_count.toLocaleString()}
              >
                <small>Identical model output reused</small>
              </Metric>
            </div>

            {pagedCompareRows.length ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Gene symbol</th>
                        <th>Ensembl ID</th>
                        <th>Predicted Δy</th>
                        <th>{comparison.tissue_a} nTPM</th>
                        <th>{comparison.tissue_b} nTPM</th>
                        <th>Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedCompareRows.map((row, idx) => (
                        <tr key={`${row.gene}-${row.ensembl_id ?? idx}`}>
                          <td className="gene">{row.gene}</td>
                          <td className="mono-id">{row.ensembl_id ?? "—"}</td>
                          <td>
                            {row.predicted_delta >= 0 ? "+" : ""}
                            {fmt(row.predicted_delta, 4)}
                          </td>
                          <td>
                            {row.ntpm_a == null
                              ? row.mapping_status_a.replace("_", " ")
                              : fmt(row.ntpm_a, 2)}
                          </td>
                          <td>
                            {row.ntpm_b == null
                              ? row.mapping_status_b.replace("_", " ")
                              : fmt(row.ntpm_b, 2)}
                          </td>
                          <td>
                            <span
                              className={
                                row.category === "both"
                                  ? "pill-matched"
                                  : row.category === "only_a" || row.category === "only_b"
                                    ? "pill-up"
                                    : row.category === "unmatched_or_missing"
                                      ? "pill-warn"
                                      : "pill-muted"
                              }
                            >
                              {row.category === "both"
                                ? "Expressed in both"
                                : row.category === "only_a"
                                  ? `Only ${comparison.tissue_a}`
                                  : row.category === "only_b"
                                    ? `Only ${comparison.tissue_b}`
                                    : row.category === "below_both"
                                      ? "Below both"
                                      : "Unmatched / Missing"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="pager">
                  <span>
                    {safeComparePage * PAGE_SIZE + 1}–
                    {Math.min((safeComparePage + 1) * PAGE_SIZE, filteredCompareRows.length)} of{" "}
                    {filteredCompareRows.length.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    className="text-link"
                    disabled={safeComparePage === 0}
                    onClick={() => setComparePage(safeComparePage - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    disabled={safeComparePage + 1 >= compareTotalPages}
                    onClick={() => setComparePage(safeComparePage + 1)}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : (
              <Empty>No genes fall into this comparison category.</Empty>
            )}
          </div>
        ) : (
          <Empty>Run analysis to compare reference expression across two tissues.</Empty>
        )}
      </Panel>

      {/* Section G: Biological Interpretation & HPA Dataset Provenance */}
      <div className="twocol">
        <Panel title="Data-driven interpretation">
          {analysis || comparison ? (
            <div className="stack">
              {analysis && <p>{analysis.interpretation_summary}</p>}
              {comparison && <p>{comparison.interpretation_summary}</p>}
              <p className="sub-caption">
                <Info size={13} style={{ display: "inline", marginRight: 5 }} />
                Reference tissue expression never alters model weights or predicted Δy values, and below-threshold HPA nTPM does not prove gene absence.
              </p>
            </div>
          ) : (
            <Empty>Summary statistics appear once an analysis completes.</Empty>
          )}
        </Panel>

        <Panel title="HPA reference attribution & provenance">
          {metadataQuery.data ? (
            <dl>
              <div>
                <dt>Release</dt>
                <dd>Human Protein Atlas v{metadataQuery.data.hpa_version} (Consensus RNA)</dd>
              </div>
              <div>
                <dt>License</dt>
                <dd>{metadataQuery.data.license}</dd>
              </div>
              <div>
                <dt>Coverage</dt>
                <dd>
                  {metadataQuery.data.unique_ensembl_genes.toLocaleString()} Ensembl genes ×{" "}
                  {metadataQuery.data.unique_tissues} tissues (
                  {metadataQuery.data.processed_row_count.toLocaleString()} valid rows)
                </dd>
              </div>
              <div>
                <dt>ZIP SHA-256</dt>
                <dd className="mono-id">{metadataQuery.data.zip_sha256 ?? "—"}</dd>
              </div>
              <div>
                <dt>Attribution</dt>
                <dd>{metadataQuery.data.attribution}</dd>
              </div>
            </dl>
          ) : (
            <Empty>Loading HPA dataset metadata…</Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}
