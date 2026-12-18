"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { Data, Layout } from "plotly.js-dist-min";
import type {
  ExperimentRound,
  PredictedGeneShift,
  UncertaintyResponse,
} from "@/types/scientific";
import { sampleCurves } from "@/mocks/workspace";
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
export function LearningCurve({
  rounds,
  demo,
}: {
  rounds: ExperimentRound[];
  demo: boolean;
}) {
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
      hovertemplate:
        "Round %{x}<br>" +
        (demo ? "MAE" : "PDS") +
        " %{y:.3f}<extra>" +
        name +
        "</extra>",
    });
    const data = [
      series(
        "Btwin",
        rounds.map((r) => (demo ? r.mae : r.pds)),
        blue,
        "solid",
      ),
    ];
    if (demo) data.push(series("Ridge", sampleCurves.ridge, "#8092b0", "dash"));
    data.push(
      series(
        "Random",
        demo ? sampleCurves.random : rounds.map((r) => r.randomBaselineMeanPds),
        "#9ca3af",
        "dot",
      ),
    );
    const layout: Partial<Layout> = {
      xaxis: { ...axis("Round"), range: [0.85, 10.25], dtick: 1, tick0: 1 },
      yaxis: {
        ...axis(demo ? "MAE" : "PDS"),
        tickformat: ".2f",
        dtick: demo ? 0.1 : undefined,
        range: demo ? [0.18, 0.8] : undefined,
      },
      legend: {
        x: 0.995,
        y: 0.995,
        xanchor: "right",
        bgcolor: "rgba(255,255,255,.9)",
        bordercolor: "#dce3ef",
        borderwidth: 1,
        font: { size: 11 },
      },
    };
    return { data, layout };
  }, [rounds, demo]);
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
        <span>ECE</span>
        <b>{fmt(value.ece, 3)}</b>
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
