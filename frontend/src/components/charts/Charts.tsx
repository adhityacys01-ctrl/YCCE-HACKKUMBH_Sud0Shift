"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Data, Layout } from "plotly.js-dist-min";
import type {
  ExperimentRound,
  NeuronGeneRecord,
  NeuronVolcanoData,
  PredictedGeneShift,
  TissueGeneResult,
  TissueHeatmapColumn,
  TissueHeatmapRow,
  UncertaintyResponse,
} from "@/types/scientific";
import { fmt, Empty } from "@/components/shared/ScienceUI";
const Plot = dynamic(() => import("./PlotlyChart").then((m) => m.PlotlyChart), {
  ssr: false,
  loading: () => <div className="chart-loading" />,
});
const axis = (text: string) => ({
  title: { text, font: { size: 12 }, standoff: 8 },
  gridcolor: "#E5E7EB",
  tickfont: { color: "#586579", size: 12 },
  linecolor: "#67748b",
  fixedrange: true,
  zeroline: false,
});
const blue = "#075cff";
export function LearningCurve({ rounds }: { rounds: ExperimentRound[] }) {
  const { data, layout } = useMemo(() => {
    const x = rounds.map((r) => r.round);
    const series = (
      name: string,
      values: (number | null)[],
      color: string,
      dash: "solid" | "dot" | "dash",
    ): Data => ({
      type: "scatter",
      mode: "lines+markers",
      x,
      y: values.slice(0, x.length),
      name,
      line: { color, width: 2, dash },
      marker: { size: 7 },
      hovertemplate: "Round %{x}<br>PDS %{y:.3f}<extra>" + name + "</extra>",
    });
    const data = [
      series(
        "Btwin",
        rounds.map((r) => r.pds),
        blue,
        "solid",
      ),
    ];
    if (rounds.some((r) => r.randomBaselineMeanPds != null)) {
      data.push(
        series(
          "Random",
          rounds.map((r) => r.randomBaselineMeanPds),
          "#9ca3af",
          "dot",
        ),
      );
    }
    const layout: Partial<Layout> = {
      xaxis: { ...axis("Round"), range: [0.85, 10.25], dtick: 1, tick0: 1 },
      yaxis: {
        ...axis("PDS"),
        tickformat: ".2f",
      },
      legend: {
        x: 0.99,
        y: 0.02,
        xanchor: "right",
        yanchor: "bottom",
        bgcolor: "rgba(255,255,255,.9)",
        bordercolor: "#dce3ef",
        borderwidth: 1,
        font: { size: 11 },
      },
    };
    return { data, layout };
  }, [rounds]);
  return rounds.length ? (
    <Plot
      data={data}
      layout={layout}
      height={200}
      ariaLabel="Active learning performance by round"
    />
  ) : (
    <Empty>Run a batch to compare learning curves.</Empty>
  );
}
export function ShiftChart({
  genes,
  height = 200,
}: {
  genes: PredictedGeneShift[];
  height?: number;
}) {
  const { data, layout } = useMemo(() => {
    const rows = genes.slice(0, 8).reverse();
    const data: Data[] = [
      {
        type: "bar",
        orientation: "h",
        y: rows.map((g) => g.geneSymbol),
        x: rows.map((g) => g.deltaY),
        text: rows.map((g) => fmt(g.epistemicSigma, 3)),
        textposition: "none",
        marker: { color: rows.map((g) => (g.deltaY > 0 ? blue : "#8da0be")) },
        hovertemplate: "%{y}<br>Δy %{x:.3f}<br>σ %{text}<extra></extra>",
      },
    ];
    const layout: Partial<Layout> = {
      margin: { l: 76, r: 18, t: 6, b: 44 },
      bargap: 0.26,
      xaxis: {
        ...axis("Expression change (log₂FC)"),
        zeroline: true,
        zerolinecolor: "#485368",
        tickformat: ".1f",
      },
      yaxis: {
        ...axis("Gene"),
        showgrid: false,
        showline: false,
        automargin: true,
      },
    };
    return { data, layout };
  }, [genes]);
  return genes.length ? (
    <Plot
      data={data}
      layout={layout}
      height={height}
      ariaLabel="Predicted expression shifts by gene"
    />
  ) : (
    <Empty>Select a target and run a prediction.</Empty>
  );
}
export function Calibration({ value }: { value?: UncertaintyResponse }) {
  const chart = useMemo(() => {
    const points = value?.points.filter((p) => p.observedError !== null) ?? [];
    const data: Data[] = [
      {
        type: "scatter",
        mode: "markers",
        x: points.map((p) => p.predictedSigma),
        y: points.map((p) => p.observedError),
        text: points.map((p) => p.geneSymbol),
        marker: { size: 5, color: blue },
        hovertemplate: "%{text}<br>σ %{x:.3f}<br>Error %{y:.3f}<extra></extra>",
      },
    ];
    const max = points.reduce(
      (n, p) => Math.max(n, p.predictedSigma, p.observedError ?? 0),
      0,
    );
    const layout: Partial<Layout> = {
      margin: { l: 52, r: 13, t: 8, b: 46 },
      xaxis: { ...axis("Predicted uncertainty (σ)"), rangemode: "tozero" },
      yaxis: { ...axis("Observed error (|Δy|)"), rangemode: "tozero" },
      shapes: [
        {
          type: "line",
          x0: 0,
          y0: 0,
          x1: max,
          y1: max,
          line: { color: "#91adff", width: 1.5, dash: "dash" },
          layer: "below",
        },
      ],
    };
    return { data, layout };
  }, [value]);
  return value?.points.some((p) => p.observedError !== null) ? (
    <div className="calibration">
      <div>
        <Plot
          {...chart}
          ariaLabel="Epistemic uncertainty against observed absolute error"
          height={165}
        />
      </div>
      <div className="statistics">
        <span>Spearman ρ</span>
        <strong>{fmt(value.spearmanRho)}</strong>
        <span>Genes</span>
        <b>{value.points.length}</b>
        {value.ece != null ? (
          <>
            <span>ECE</span>
            <b>{fmt(value.ece, 3)}</b>
          </>
        ) : value.pValue != null ? (
          <>
            <span>p-value</span>
            <b>
              {value.pValue < 0.001
                ? value.pValue.toExponential(1)
                : fmt(value.pValue, 4)}
            </b>
          </>
        ) : (
          <>
            <span>ECE</span>
            <b>—</b>
          </>
        )}
      </div>
    </div>
  ) : (
    <Empty>Calibration appears after evaluation.</Empty>
  );
}
export function Distribution({ values }: { values: number[] }) {
  const chart = useMemo(
    () => ({
      data: [
        {
          type: "histogram",
          x: values,
          marker: { color: blue },
          hovertemplate: "Δy %{x}<br>Count %{y}<extra></extra>",
        },
      ] satisfies Data[],
      layout: {
        xaxis: axis("Expression change (log₂FC)"),
        yaxis: axis("Gene count"),
        bargap: 0.05,
      },
    }),
    [values],
  );
  return (
    <Plot {...chart} ariaLabel="Distribution of predicted expression shifts" />
  );
}
export function ShiftHeatmap({
  genes,
  height = 200,
}: {
  genes: PredictedGeneShift[];
  height?: number;
}) {
  const chart = useMemo(() => {
    const rows = genes.slice(0, 20);
    const maxAbs = Math.max(
      0.1,
      ...rows.map((g) => Math.abs(g.deltaY)),
    );
    const data: Data[] = [
      {
        type: "heatmap",
        z: [rows.map((g) => g.deltaY)],
        x: rows.map((g) => g.geneSymbol),
        y: ["Pred. log₂FC"],
        zmin: -maxAbs,
        zmax: maxAbs,
        colorscale: [
          [0, "#64748b"],
          [0.5, "#f8fafc"],
          [1, "#075cff"],
        ],
        hovertemplate: "%{x}<br>Δy %{z:.3f}<extra></extra>",
      },
    ];
    const layout: Partial<Layout> = {
      margin: { l: 96, r: 18, t: 10, b: 64 },
      xaxis: { ...axis("Top perturbed HVGs"), tickangle: -35 },
      yaxis: {
        ...axis(""),
        showgrid: false,
        showline: false,
        automargin: true,
      },
    };
    return { data, layout };
  }, [genes]);
  return genes.length ? (
    <Plot
      {...chart}
      height={height}
      ariaLabel="Heatmap of predicted expression shifts"
    />
  ) : (
    <Empty>Select a target and run a prediction.</Empty>
  );
}
export function TissueDivergingBarChart({
  genes,
  tissueName,
  height = 285,
}: {
  genes: TissueGeneResult[];
  tissueName: string;
  height?: number;
}) {
  const { data, layout } = useMemo(() => {
    const rows = genes.slice(0, 15).reverse();
    const xVals = rows.map((g) => g.predicted_delta);
    const maxAbs = Math.max(0.25, ...xVals.map((v) => Math.abs(v))) * 1.18;
    const data: Data[] = [
      {
        type: "bar",
        orientation: "h",
        y: rows.map((g) => g.gene),
        x: xVals,
        customdata: rows.map((g) => [
          g.ensembl_id ?? "—",
          g.ntpm != null ? `${g.ntpm.toFixed(1)} nTPM` : "Missing",
          fmt(g.predicted_uncertainty, 3),
        ]),
        marker: {
          color: rows.map((g) => (g.predicted_delta >= 0 ? "#0757ec" : "#dc2626")),
        },
        hovertemplate:
          "<b>%{y}</b> (%{customdata[0]})<br>" +
          "Predicted Δy: %{x:+.4f}<br>" +
          `${tissueName}: %{customdata[1]}<br>` +
          "Uncertainty σ: %{customdata[2]}<extra></extra>",
      },
    ];
    const layout: Partial<Layout> = {
      margin: { l: 84, r: 22, t: 10, b: 46 },
      bargap: 0.28,
      xaxis: {
        ...axis("Predicted Δ expression (cell-line model output)"),
        range: [-maxAbs, maxAbs],
        zeroline: true,
        zerolinecolor: "#334155",
        zerolinewidth: 1.5,
        tickformat: ".2f",
      },
      yaxis: {
        ...axis(""),
        showgrid: false,
        showline: false,
        automargin: true,
      },
    };
    return { data, layout };
  }, [genes, tissueName]);
  return genes.length ? (
    <Plot
      data={data}
      layout={layout}
      height={height}
      ariaLabel={`Tissue-relevant predicted expression changes in ${tissueName}`}
    />
  ) : (
    <Empty>No tissue-relevant genes met the current nTPM threshold.</Empty>
  );
}
export function TissueExpressionHeatmap({
  tissues,
  rows,
  height = 285,
}: {
  tissues: TissueHeatmapColumn[];
  rows: TissueHeatmapRow[];
  height?: number;
}) {
  const { data, layout } = useMemo(() => {
    const orderedRows = [...rows].reverse();
    const xLabels = tissues.map((t) => t.tissue_name);
    const yLabels = orderedRows.map((r) => r.gene);
    const zVals = orderedRows.map((r) =>
      r.ntpm_by_tissue.map((v) => (v == null ? null : Math.log10(v + 1))),
    );
    const customText = orderedRows.map((r) =>
      r.ntpm_by_tissue.map((v) =>
        v == null
          ? "Missing measurement (NA)"
          : `${v.toFixed(1)} nTPM`,
      ),
    );
    const missingX: string[] = [];
    const missingY: string[] = [];
    orderedRows.forEach((r, ri) => {
      r.ntpm_by_tissue.forEach((v, ci) => {
        if (v == null && tissues[ci]) {
          missingX.push(tissues[ci].tissue_name);
          missingY.push(yLabels[ri]);
        }
      });
    });

    const traces: Data[] = [
      {
        type: "heatmap",
        x: xLabels,
        y: yLabels,
        z: zVals,
        customdata: customText,
        zmin: 0,
        zmax: 3.1,
        hoverongaps: false,
        colorscale: [
          [0.0, "#ffffff"],
          [0.25, "#dbeafe"],
          [0.55, "#60a5fa"],
          [0.8, "#0757ec"],
          [1.0, "#082f7a"],
        ],
        colorbar: {
          title: { text: "nTPM", font: { size: 11 } },
          tickvals: [
            0,
            Math.log10(4),
            Math.log10(11),
            Math.log10(31),
            Math.log10(101),
            Math.log10(301),
            Math.log10(1001),
          ],
          ticktext: ["0", "3", "10", "30", "100", "300", "1,000"],
          len: 0.92,
          thickness: 13,
        },
        hovertemplate:
          "<b>%{y}</b> in %{x}<br>HPA Reference: %{customdata}<extra></extra>",
      },
    ];

    if (missingX.length > 0) {
      traces.push({
        type: "scatter",
        mode: "markers",
        x: missingX,
        y: missingY,
        marker: {
          symbol: "x-thin",
          size: 8,
          color: "#64748b",
          line: { width: 1.4, color: "#64748b" },
        },
        hovertemplate:
          "<b>%{y}</b> in %{x}<br>HPA Reference: Missing measurement<extra></extra>",
        showlegend: false,
      });
    }

    const layout: Partial<Layout> = {
      margin: { l: 84, r: 58, t: 10, b: 64 },
      plot_bgcolor: "#e2e8f0",
      xaxis: {
        ...axis(""),
        showgrid: false,
        tickangle: -25,
        side: "bottom",
      },
      yaxis: {
        ...axis(""),
        showgrid: false,
        showline: false,
        automargin: true,
      },
    };
    return { data: traces, layout };
  }, [tissues, rows]);

  return rows.length && tissues.length ? (
    <Plot
      data={data}
      layout={layout}
      height={height}
      ariaLabel="Human Protein Atlas reference tissue expression heatmap (nTPM)"
    />
  ) : (
    <Empty>Run Tissue Context analysis to populate the tissue expression heatmap.</Empty>
  );
}
export function NeuronVolcanoPlot({
  volcano,
  maxAdjustedPvalue,
  minAbsLog2Fc,
  height = 310,
}: {
  volcano: NeuronVolcanoData;
  maxAdjustedPvalue: number;
  minAbsLog2Fc: number;
  height?: number;
}) {
  const { data, layout } = useMemo(() => {
    const upIdx: number[] = [];
    const downIdx: number[] = [];
    const nsIdx: number[] = [];

    volcano.classifications.forEach((cls, idx) => {
      if (cls === "Upregulated") upIdx.push(idx);
      else if (cls === "Downregulated") downIdx.push(idx);
      else nsIdx.push(idx);
    });

    const pick = (indices: number[]) => ({
      x: indices.map((i) => volcano.log2fc[i]),
      y: indices.map((i) => volcano.neg_log10_p[i]),
      customdata: indices.map((i) => [
        volcano.genes[i],
        volcano.ensembl_ids[i],
        volcano.padj_values[i] != null
          ? volcano.padj_values[i]!.toExponential(2)
          : "NA",
        volcano.pvalue_values[i].toExponential(2),
      ]),
    });

    const up = pick(upIdx);
    const down = pick(downIdx);
    const ns = pick(nsIdx);
    const tip =
      "<b>%{customdata[0]}</b> (%{customdata[1]})<br>" +
      "log₂FC (KO vs WT): %{x:+.3f}<br>" +
      "Adjusted p: %{customdata[2]}<br>" +
      "Raw p: %{customdata[3]}<extra></extra>";

    const traces: Data[] = [
      {
        type: "scattergl",
        mode: "markers",
        name: `Not significant (${nsIdx.length.toLocaleString()})`,
        x: ns.x,
        y: ns.y,
        customdata: ns.customdata,
        marker: { size: 4, color: "#94a3b8", opacity: 0.55 },
        hovertemplate: tip,
      },
      {
        type: "scattergl",
        mode: "markers",
        name: `Significantly increased (${upIdx.length.toLocaleString()})`,
        x: up.x,
        y: up.y,
        customdata: up.customdata,
        marker: { size: 6.5, color: "#0757ec", opacity: 0.9 },
        hovertemplate: tip,
      },
      {
        type: "scattergl",
        mode: "markers",
        name: `Significantly decreased (${downIdx.length.toLocaleString()})`,
        x: down.x,
        y: down.y,
        customdata: down.customdata,
        marker: { size: 6.5, color: "#dc2626", opacity: 0.9 },
        hovertemplate: tip,
      },
    ];

    const yThresh = -Math.log10(Math.max(maxAdjustedPvalue, 1e-300));
    const maxY = Math.max(5, yThresh * 1.2, ...volcano.neg_log10_p) * 1.06;
    const shapes: Layout["shapes"] = [
      {
        type: "line",
        x0: -minAbsLog2Fc,
        x1: -minAbsLog2Fc,
        y0: 0,
        y1: maxY,
        line: { color: "#475569", width: 1.2, dash: "dash" },
      },
      {
        type: "line",
        x0: minAbsLog2Fc,
        x1: minAbsLog2Fc,
        y0: 0,
        y1: maxY,
        line: { color: "#475569", width: 1.2, dash: "dash" },
      },
    ];
    if (volcano.pvalue_scale === "padj") {
      shapes.push({
        type: "line",
        x0: -28,
        x1: 28,
        y0: yThresh,
        y1: yThresh,
        line: { color: "#475569", width: 1.2, dash: "dash" },
      });
    }

    const yLabel =
      volcano.pvalue_scale === "padj"
        ? "−log₁₀ adjusted p-value (padj)"
        : "−log₁₀ raw p-value";

    const layout: Partial<Layout> = {
      margin: { l: 58, r: 16, t: 10, b: 48 },
      xaxis: {
        ...axis("Measured log₂ fold change (PSAP KO vs. WT)"),
        fixedrange: false,
        zeroline: true,
        zerolinecolor: "#cbd5e1",
      },
      yaxis: {
        ...axis(yLabel),
        fixedrange: false,
        rangemode: "tozero",
      },
      shapes,
      legend: {
        x: 0.99,
        y: 0.99,
        xanchor: "right",
        yanchor: "top",
        bgcolor: "rgba(255,255,255,0.92)",
        bordercolor: "#dce3ef",
        borderwidth: 1,
        font: { size: 11 },
      },
    };
    return { data: traces, layout };
  }, [volcano, maxAdjustedPvalue, minAbsLog2Fc]);

  return volcano.plotted_count ? (
    <Plot
      data={data}
      layout={layout}
      height={height}
      ariaLabel="Differential expression volcano plot for PSAP KO vs WT human neurons"
    />
  ) : (
    <Empty>No genes with finite significance values at the current selection.</Empty>
  );
}
export function NeuronTopChangesChart({
  genes,
  height = 310,
}: {
  genes: NeuronGeneRecord[];
  height?: number;
}) {
  const { data, layout } = useMemo(() => {
    const rows = genes.slice(0, 15).reverse();
    const xVals = rows.map((g) => g.log2fc);
    const maxAbs = Math.max(1.0, ...xVals.map((v) => Math.abs(v))) * 1.15;
    const data: Data[] = [
      {
        type: "bar",
        orientation: "h",
        y: rows.map((g) => g.gene_symbol),
        x: xVals,
        customdata: rows.map((g) => [
          g.ensembl_id,
          g.padj != null ? g.padj.toExponential(2) : "Missing",
          g.classification,
        ]),
        marker: {
          color: rows.map((g) => (g.log2fc >= 0 ? "#0757ec" : "#dc2626")),
        },
        hovertemplate:
          "<b>%{y}</b> (%{customdata[0]})<br>" +
          "Measured log₂FC: %{x:+.3f}<br>" +
          "Adjusted p: %{customdata[1]}<br>" +
          "Status: %{customdata[2]}<extra></extra>",
      },
    ];
    const layout: Partial<Layout> = {
      margin: { l: 98, r: 18, t: 10, b: 48 },
      bargap: 0.28,
      xaxis: {
        ...axis("Measured log₂ fold change (PSAP KO vs. WT)"),
        range: [-maxAbs, maxAbs],
        zeroline: true,
        zerolinecolor: "#334155",
        zerolinewidth: 1.5,
      },
      yaxis: {
        ...axis(""),
        showgrid: false,
        showline: false,
        automargin: true,
      },
    };
    return { data, layout };
  }, [genes]);

  return genes.length ? (
    <Plot
      data={data}
      layout={layout}
      height={height}
      ariaLabel="Top measured expression changes in PSAP KO human neurons"
    />
  ) : (
    <Empty>No genes matched current thresholds.</Empty>
  );
}
