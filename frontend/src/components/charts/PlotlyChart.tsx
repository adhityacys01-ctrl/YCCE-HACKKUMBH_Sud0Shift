"use client";

import * as React from "react";
import type { Config, Data, Layout } from "plotly.js-dist-min";
import { BTWIN_TOKENS } from "@/styles/tokens";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

export interface PlotlyChartProps {
  data: Data[];
  layout?: Partial<Layout>;
  config?: Partial<Config>;
  /** Accessible summary describing what the scientific chart shows */
  ariaLabel: string;
  /** Optional concise caption rendered below the plot for screen-reader & judge clarity */
  caption?: string;
  className?: string;
  height?: number;
}

export function PlotlyChart({
  data,
  layout,
  config,
  ariaLabel,
  caption,
  className,
  height = 300,
}: PlotlyChartProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    let resizeObserver: ResizeObserver | null = null;
    const node = containerRef.current;
    if (!node) return;

    const renderPlot = async () => {
      const Plotly = (await import("plotly.js-dist-min")).default;
      if (!active || !containerRef.current) return;

      const mergedLayout: Partial<Layout> = {
        autosize: true,
        height,
        paper_bgcolor: BTWIN_TOKENS.color.surface,
        plot_bgcolor: BTWIN_TOKENS.color.surface,
        font: {
          family: "var(--font-geist-sans), Inter, system-ui, sans-serif",
          size: 12,
          color: BTWIN_TOKENS.color.textPrimary,
        },
        margin: { l: 52, r: 20, t: 24, b: 44 },
        ...layout,
      };

      const mergedConfig: Partial<Config> = {
        responsive: true,
        displaylogo: false,
        modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"],
        ...config,
      };

      await Plotly.react(containerRef.current, data, mergedLayout, mergedConfig);
      if (active) {
        setIsReady(true);
      }

      if (typeof ResizeObserver !== "undefined" && containerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (containerRef.current) {
            Plotly.Plots.resize(containerRef.current);
          }
        });
        resizeObserver.observe(containerRef.current);
      }
    };

    void renderPlot();

    return () => {
      active = false;
      resizeObserver?.disconnect();
      if (node) {
        void import("plotly.js-dist-min").then((mod) => {
          mod.default.purge(node);
        });
      }
    };
  }, [data, layout, config, height]);

  return (
    <figure className={cn("relative w-full", className)}>
      {!isReady ? (
        <Skeleton className="w-full rounded-lg" style={{ height }} />
      ) : null}
      <div
        ref={containerRef}
        role="img"
        aria-label={ariaLabel}
        className={cn("w-full", !isReady && "sr-only")}
        style={{ minHeight: isReady ? height : undefined }}
      />
      {caption ? (
        <figcaption className="mt-2 text-xs text-muted">{caption}</figcaption>
      ) : null}
    </figure>
  );
}
