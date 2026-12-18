/**
 * Btwin semantic design tokens for TypeScript consumers (e.g., Plotly.js layouts and chart legends).
 * Keep synchronized with CSS custom properties in `src/app/globals.css`.
 */
export const BTWIN_TOKENS = {
  color: {
    canvas: "#F7F8FA",
    surface: "#FFFFFF",
    surfaceSubtle: "#F1F3F7",
    primary: "#635BFF",
    primaryHover: "#5148E5",
    primarySoft: "#F0EEFF",
    textPrimary: "#111827",
    textSecondary: "#64748B",
    border: "#E5E7EB",
    borderStrong: "#CBD5E1",
    success: "#16A34A",
    successSoft: "#ECFDF5",
    warning: "#D97706",
    warningSoft: "#FFFBEB",
    error: "#DC2626",
    errorSoft: "#FEF2F2",
  },
  chart: {
    /** Consistent model comparison palette (distinct hues + line dash support for color-blind accessibility) */
    series: {
      btwin: "#635BFF",
      ridgeLinear: "#0F766E",
      perturbationMean: "#D97706",
      randomAcquisition: "#64748B",
      controlZero: "#94A3B8",
    },
    /** Diverging scale centered at zero for expression shifts (delta-y) */
    divergingColorscale: [
      [0, "#2563EB"],
      [0.5, "#F8FAFC"],
      [1, "#DC2626"],
    ] as [number, string][],
  },
} as const;
