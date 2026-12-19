"use client";
import Plotly, { type Data, type Layout } from "plotly.js-dist-min";
import { useEffect, useRef, useState } from "react";
export function PlotlyChart({
  data,
  layout,
  ariaLabel,
  height = 230,
}: {
  data: Data[];
  layout: Partial<Layout>;
  ariaLabel: string;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let cancelled = false;
    const useResizeHandler = new ResizeObserver(() => {
      if (!cancelled && node.clientWidth && node.clientHeight)
        void Promise.resolve(Plotly.Plots.resize(node)).catch(() => undefined);
    });
    void Plotly.react(
      node,
      data,
      {
        height,
        autosize: true,
        paper_bgcolor: "transparent",
        plot_bgcolor: "#fff",
        font: {
          family: "Geist, Arial, sans-serif",
          size: 12,
          color: "#111827",
        },
        margin: { l: 54, r: 16, t: 10, b: 44 },
        hoverlabel: { bgcolor: "#fff" },
        ...layout,
      },
      {
        responsive: true,
        displayModeBar: false,
        scrollZoom: false,
        displaylogo: false,
      },
    )
      .then(() => {
        if (!cancelled && ref.current === node) useResizeHandler.observe(node);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
      useResizeHandler.disconnect();
      Plotly.purge(node);
    };
  }, [data, layout, height]);
  return error ? (
    <p role="alert">Unable to render chart. Reload to try again.</p>
  ) : (
    <div
      ref={ref}
      style={{ height, width: "100%" }}
      role="img"
      aria-label={ariaLabel}
    />
  );
}
