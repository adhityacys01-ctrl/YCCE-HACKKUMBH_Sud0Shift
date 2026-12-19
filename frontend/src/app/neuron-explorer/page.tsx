"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownUp,
  Download,
  ExternalLink,
  Info,
  Network,
  Play,
  ShieldCheck,
} from "lucide-react";
import {
  analyzeNeurons,
  getNeuronExperiments,
  getNeuronExportUrl,
  getNeuronGeneDetail,
  getNeuronMetadata,
  getNeuronStatus,
} from "@/lib/api/endpoints";
import { Empty, Header, Metric, Panel, Problem, fmt } from "@/components/shared/ScienceUI";
import {
  NeuronTopChangesChart,
  NeuronVolcanoPlot,
} from "@/components/charts/Charts";
import type {
  NeuronClassification,
  NeuronPValueScale,
  NeuronSortField,
} from "@/types/scientific";

type ClassificationFilter = "all" | NeuronClassification;

const PAGE_SIZE = 12;

function formatSci(value: number | null): string {
  if (value == null) return "Missing (NA)";
  if (value === 0) return "0";
  if (value < 0.001) return value.toExponential(2);
  return value.toFixed(4);
}

export default function NeuronExplorerPage() {
  const [experiment] = useState("PSAP_KO_vs_WT");
  const [draftPadj, setDraftPadj] = useState(0.05);
  const [draftAbsLfc, setDraftAbsLfc] = useState(1.0);
  const [topK, setTopK] = useState(20);
  const [pvalueScale, setPvalueScale] = useState<NeuronPValueScale>("padj");
  const [sortTopBy, setSortTopBy] = useState<"abs_log2fc" | "padj">("abs_log2fc");

  const [appliedPadj, setAppliedPadj] = useState(0.05);
  const [appliedAbsLfc, setAppliedAbsLfc] = useState(1.0);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [clsFilter, setClsFilter] = useState<ClassificationFilter>("all");
  const [sortBy, setSortBy] = useState<NeuronSortField>("padj");
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [selectedGene, setSelectedGene] = useState("PSAP");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const statusQuery = useQuery({
    queryKey: ["neurons", "status"],
    queryFn: ({ signal }) => getNeuronStatus({ signal }),
  });

  const experimentsQuery = useQuery({
    queryKey: ["neurons", "experiments"],
    queryFn: ({ signal }) => getNeuronExperiments({ signal }),
  });

  const metadataQuery = useQuery({
    queryKey: ["neurons", "metadata"],
    queryFn: ({ signal }) => getNeuronMetadata({ signal }),
  });

  const analyzeQuery = useQuery({
    queryKey: [
      "neurons",
      "analyze",
      experiment,
      appliedPadj,
      appliedAbsLfc,
      topK,
      pvalueScale,
      sortTopBy,
      debouncedSearch,
      clsFilter,
      sortBy,
      sortAsc,
      page,
    ],
    queryFn: ({ signal }) =>
      analyzeNeurons(
        {
          experiment,
          max_adjusted_pvalue: appliedPadj,
          min_absolute_log2fc: appliedAbsLfc,
          top_k: topK,
          pvalue_scale: pvalueScale,
          sort_top_by: sortTopBy,
          search: debouncedSearch || undefined,
          classification: clsFilter,
          sort_by: sortBy,
          sort_asc: sortAsc,
          page,
          page_size: PAGE_SIZE,
        },
        { signal, timeoutMs: 25_000 },
      ),
  });

  const geneDetailQuery = useQuery({
    queryKey: ["neurons", "gene-detail", selectedGene],
    queryFn: ({ signal }) => getNeuronGeneDetail(selectedGene, { signal }),
    enabled: !!selectedGene,
  });

  const data = analyzeQuery.data;
  const meta = metadataQuery.data;
  const expInfo = experimentsQuery.data?.experiments[0];

  function handleAnalyzeSubmit(e: React.FormEvent) {
    e.preventDefault();
    const safeP =
      Number.isFinite(draftPadj) && draftPadj > 0 && draftPadj <= 1
        ? draftPadj
        : 0.05;
    const safeLfc =
      Number.isFinite(draftAbsLfc) && draftAbsLfc >= 0 ? draftAbsLfc : 1.0;
    setAppliedPadj(safeP);
    setAppliedAbsLfc(safeLfc);
    setPage(1);
  }

  function toggleSort(field: NeuronSortField) {
    if (sortBy === field) {
      setSortAsc((v) => !v);
    } else {
      setSortBy(field);
      setSortAsc(field === "padj" || field === "pvalue" || field === "gene_symbol");
    }
    setPage(1);
  }

  const totalPages = data
    ? Math.max(1, Math.ceil(data.table_total / data.page_size))
    : 1;

  const exportUrl = getNeuronExportUrl({
    experiment,
    max_adjusted_pvalue: appliedPadj,
    min_absolute_log2fc: appliedAbsLfc,
    classification: clsFilter,
    search: debouncedSearch,
  });

  return (
    <div className="stack">
      <Header
        title="Neuron Experiment Explorer"
        description="Explore published RNA-seq differential gene expression measurements following PSAP knockout in human iPSC-derived neurons."
      >
        <span className="ref-pill">
          <Network size={14} />
          Tian et al. (2021) · GEO {statusQuery.data?.accession ?? "GSE152988"}
        </span>
        <a
          className="secondary"
          href={exportUrl}
          download="btwin_neuron_gse152988_psap_ko_vs_wt.csv"
        >
          <Download size={15} />
          Export CSV
        </a>
      </Header>

      <div className="safeguard-banner" role="note">
        <ShieldCheck size={18} style={{ flexShrink: 0, color: "#0757ec" }} />
        <span>
          {data?.safeguard_notice ??
            statusQuery.data?.safeguard_notice ??
            "Experimentally measured neuronal gene expression changes from Tian et al. are provided as a biological reference. These are not predictions produced by the Btwin model."}
        </span>
      </div>

      {/* Section A: Experiment Controls */}
      <form className="actions filters panel" onSubmit={handleAnalyzeSubmit}>
        <label>
          Cell type
          <select aria-label="Neuron cell type" value="Human iPSC-derived neurons" disabled>
            <option value="Human iPSC-derived neurons">Human iPSC-derived neurons</option>
          </select>
        </label>

        <label>
          Target gene
          <select aria-label="Target gene" value="PSAP" disabled>
            <option value="PSAP">PSAP</option>
          </select>
        </label>

        <label>
          Experiment
          <select aria-label="Experiment comparison" value={experiment} disabled>
            <option value="PSAP_KO_vs_WT">
              {expInfo?.label ?? "PSAP Knockout vs. Wild Type"}
            </option>
          </select>
        </label>

        <label>
          Adjusted p-value
          <input
            aria-label="Maximum adjusted p-value threshold"
            type="number"
            min={0.000001}
            max={1}
            step="any"
            style={{ width: 92 }}
            value={Number.isNaN(draftPadj) ? "" : draftPadj}
            onChange={(e) => setDraftPadj(e.target.valueAsNumber)}
          />
        </label>

        <label>
          Min |log₂FC|
          <input
            aria-label="Minimum absolute log2 fold change threshold"
            type="number"
            min={0}
            step={0.25}
            style={{ width: 80 }}
            value={Number.isNaN(draftAbsLfc) ? "" : draftAbsLfc}
            onChange={(e) => setDraftAbsLfc(e.target.valueAsNumber)}
          />
        </label>

        <button
          className="primary"
          type="submit"
          disabled={analyzeQuery.isFetching}
        >
          <Play size={15} fill="currentColor" />
          {analyzeQuery.isFetching ? "Analyzing…" : "Analyze"}
        </button>
      </form>

      <Problem
        error={
          (statusQuery.error as Error | null) ??
          (analyzeQuery.error as Error | null) ??
          (metadataQuery.error as Error | null)
        }
        retry={() => {
          void analyzeQuery.refetch();
        }}
      />

      {/* Section B: Summary Cards */}
      {data && (
        <div className="kpis">
          <Metric
            label="Total measured genes"
            value={data.summary.total_measured_genes.toLocaleString()}
          >
            <small>
              {data.summary.valid_padj_genes.toLocaleString()} valid padj ·{" "}
              {data.summary.missing_significance_genes.toLocaleString()} missing padj
            </small>
          </Metric>
          <Metric
            label="Significant genes"
            value={data.summary.significant_genes.toLocaleString()}
            accent
          >
            <small>
              padj &lt; {data.max_adjusted_pvalue} &amp; |log₂FC| ≥{" "}
              {data.min_absolute_log2fc}
            </small>
          </Metric>
          <Metric
            label="Upregulated genes"
            value={data.summary.upregulated_genes.toLocaleString()}
            accent
          >
            <small>Measured log₂FC ≥ +{data.min_absolute_log2fc} (PSAP KO / WT)</small>
          </Metric>
          <Metric
            label="Downregulated genes"
            value={data.summary.downregulated_genes.toLocaleString()}
          >
            <small>Measured log₂FC ≤ −{data.min_absolute_log2fc} (PSAP KO / WT)</small>
          </Metric>
        </div>
      )}

      {/* Section C & D: Volcano Plot + Top Measured Expression Changes */}
      <div className="twocol">
        <Panel
          title={
            pvalueScale === "padj"
              ? "Differential expression volcano plot (adjusted p-value)"
              : "Differential expression volcano plot (raw p-value)"
          }
          action={
            <label>
              Y-axis
              <select
                aria-label="Volcano p-value statistic"
                value={pvalueScale}
                onChange={(e) => setPvalueScale(e.target.value as NeuronPValueScale)}
              >
                <option value="padj">Adjusted p-value (padj)</option>
                <option value="pvalue">Raw p-value (pvalue)</option>
              </select>
            </label>
          }
        >
          {analyzeQuery.isLoading ? (
            <div className="chart-loading" />
          ) : data ? (
            <>
              <NeuronVolcanoPlot
                volcano={data.volcano}
                maxAdjustedPvalue={data.max_adjusted_pvalue}
                minAbsLog2Fc={data.min_absolute_log2fc}
              />
              <p className="sub-caption">
                Plotting {data.volcano.plotted_count.toLocaleString()} genes with finite{" "}
                {data.volcano.pvalue_scale}; {data.volcano.excluded_missing_count.toLocaleString()}{" "}
                genes with missing {data.volcano.pvalue_scale} are omitted (never zero-imputed).
                Classification uses adjusted padj &lt; {data.max_adjusted_pvalue} &amp; |log₂FC| ≥{" "}
                {data.min_absolute_log2fc}.
              </p>
            </>
          ) : (
            <Empty>Loading volcano plot…</Empty>
          )}
        </Panel>

        <Panel
          title={`Top measured expression changes (top ${topK})`}
          action={
            <div className="actions">
              <label>
                Sort by
                <select
                  aria-label="Sort top expression changes"
                  value={sortTopBy}
                  onChange={(e) =>
                    setSortTopBy(e.target.value as "abs_log2fc" | "padj")
                  }
                >
                  <option value="abs_log2fc">|Measured log₂FC|</option>
                  <option value="padj">Adjusted p-value</option>
                </select>
              </label>
              <label>
                Top K
                <select
                  aria-label="Top K changed genes"
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                >
                  <option value={15}>15</option>
                  <option value={20}>20</option>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                </select>
              </label>
            </div>
          }
        >
          {analyzeQuery.isLoading ? (
            <div className="chart-loading" />
          ) : data ? (
            <>
              <NeuronTopChangesChart genes={data.top_changes} />
              <p className="sub-caption">
                Original measured DESeq2 log₂ fold changes normalized to PSAP knockout vs. wild type (blue = increase, red = decrease).
              </p>
            </>
          ) : (
            <Empty>Loading measured expression changes…</Empty>
          )}
        </Panel>
      </div>

      {/* Section E: Searchable, Sortable, Paginated Experimental Table */}
      <Panel
        title={
          data
            ? `Gene-level experimental results (${data.table_total.toLocaleString()} matching genes)`
            : "Gene-level experimental results"
        }
        action={
          <div className="actions">
            <label>
              Search
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Symbol or ENSG..."
              />
            </label>
            <label>
              Regulation
              <select
                aria-label="Filter by regulation status"
                value={clsFilter}
                onChange={(e) => {
                  setClsFilter(e.target.value as ClassificationFilter);
                  setPage(1);
                }}
              >
                <option value="all">
                  All ({data?.summary.total_measured_genes ?? 0})
                </option>
                <option value="Upregulated">
                  Upregulated ({data?.summary.upregulated_genes ?? 0})
                </option>
                <option value="Downregulated">
                  Downregulated ({data?.summary.downregulated_genes ?? 0})
                </option>
                <option value="Not significant">
                  Not significant ({data?.summary.not_significant_genes ?? 0})
                </option>
                <option value="Unknown">
                  Missing padj / Unknown ({data?.summary.missing_significance_genes ?? 0})
                </option>
              </select>
            </label>
          </div>
        }
      >
        {data && data.genes_page.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("gene_symbol")}
                      >
                        Gene symbol <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>Ensembl ID</th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("base_mean")}
                      >
                        Mean expr. <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("log2fc")}
                      >
                        Measured log₂FC <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("lfc_se")}
                      >
                        Std. error <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("pvalue")}
                      >
                        P-value <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => toggleSort("padj")}
                      >
                        Adjusted p <ArrowDownUp size={13} />
                      </button>
                    </th>
                    <th>Regulation status</th>
                    <th>Context</th>
                  </tr>
                </thead>
                <tbody>
                  {data.genes_page.map((row) => (
                    <tr key={row.ensembl_id}>
                      <td className="gene">{row.gene_symbol}</td>
                      <td className="mono-id">{row.ensembl_id}</td>
                      <td>{fmt(row.base_mean, 2)}</td>
                      <td>
                        {row.log2fc >= 0 ? "+" : ""}
                        {fmt(row.log2fc, 4)}
                      </td>
                      <td>{fmt(row.lfc_se, 4)}</td>
                      <td>{formatSci(row.pvalue)}</td>
                      <td>{formatSci(row.padj)}</td>
                      <td>
                        <span
                          className={
                            row.classification === "Upregulated"
                              ? "pill-up"
                              : row.classification === "Downregulated"
                                ? "pill-down"
                                : row.classification === "Unknown"
                                  ? "pill-warn"
                                  : "pill-muted"
                          }
                        >
                          {row.classification}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => setSelectedGene(row.ensembl_id)}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span>
                {(data.page - 1) * data.page_size + 1}–
                {Math.min(data.page * data.page_size, data.table_total)} of{" "}
                {data.table_total.toLocaleString()}
              </span>
              <button
                type="button"
                className="text-link"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="text-link"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </>
        ) : (
          <Empty>
            {data
              ? "No genes match the current search or classification filter."
              : "Loading gene-level differential expression results…"}
          </Empty>
        )}
      </Panel>

      {/* Section F & G: Biological Context + Gene Annotation Inspector + Provenance */}
      <div className="twocol">
        <Panel
          title={
            geneDetailQuery.data
              ? `Biological context & gene inspector · ${geneDetailQuery.data.matches[0]?.gene_symbol ?? selectedGene}`
              : "Biological context & published study findings"
          }
        >
          <div className="stack">
            {data && <p>{data.biological_context_summary}</p>}
            <p className="sub-caption">
              <Info size={13} style={{ display: "inline", marginRight: 5 }} />
              {meta?.geo_summary}
            </p>

            {geneDetailQuery.data && (
              <>
                <dl>
                  <div>
                    <dt>Experimental (GSE152988)</dt>
                    <dd>
                      <b>{geneDetailQuery.data.matches[0]?.gene_symbol}</b> (
                      {geneDetailQuery.data.matches[0]?.ensembl_id}) · log₂FC{" "}
                      {geneDetailQuery.data.matches[0]?.log2fc.toFixed(4)} · padj{" "}
                      {formatSci(geneDetailQuery.data.matches[0]?.padj ?? null)} ·{" "}
                      {geneDetailQuery.data.matches[0]?.classification}
                    </dd>
                  </div>
                  <div>
                    <dt>GO Biological Process</dt>
                    <dd>
                      {geneDetailQuery.data.go_biological_process.length
                        ? geneDetailQuery.data.go_biological_process.slice(0, 4).join(" · ")
                        : "No GO Biological Process annotations present in local prior table."}
                    </dd>
                  </div>
                  <div>
                    <dt>HPA Reference RNA</dt>
                    <dd>
                      {geneDetailQuery.data.hpa_reference_expression
                        .map((t) =>
                          t.ntpm == null
                            ? `${t.tissue_name}: ${t.status.replace("_", " ")}`
                            : `${t.tissue_name}: ${t.ntpm.toFixed(1)} nTPM`,
                        )
                        .join(" · ")}
                    </dd>
                  </div>
                </dl>
                <p className="sub-caption">
                  {geneDetailQuery.data.source_separation_notice}
                </p>
              </>
            )}
          </div>
        </Panel>

        <Panel title="Dataset provenance & contrast verification">
          {meta ? (
            <dl>
              <div>
                <dt>Study</dt>
                <dd>
                  {meta.study} — <i>{meta.title}</i> (PMID {meta.pubmed_id})
                </dd>
              </div>
              <div>
                <dt>GEO Accession</dt>
                <dd>
                  <a
                    className="text-link"
                    href={meta.geo_page_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {meta.accession} <ExternalLink size={12} style={{ display: "inline" }} />
                  </a>{" "}
                  · {meta.cell_type}
                </dd>
              </div>
              <div>
                <dt>Verified Contrast</dt>
                <dd>
                  <b>{meta.normalized_contrast_label}</b>
                  <br />
                  <span className="sub-caption">{meta.verification_detail}</span>
                </dd>
              </div>
              <div>
                <dt>Original File</dt>
                <dd className="mono-id">{meta.original_filename}</dd>
              </div>
              <div>
                <dt>SHA-256 (GZ)</dt>
                <dd className="mono-id">{meta.gz_sha256 ?? "—"}</dd>
              </div>
              <div>
                <dt>Missingness</dt>
                <dd>
                  {meta.missing_padj_count.toLocaleString()} genes missing adjusted padj and{" "}
                  {meta.missing_pvalue_count.toLocaleString()} missing raw pvalue are preserved as NA.
                  baseMean reflects average normalized count across all WT &amp; KO samples, not WT baseline alone.
                </dd>
              </div>
            </dl>
          ) : (
            <Empty>Loading dataset provenance…</Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}
