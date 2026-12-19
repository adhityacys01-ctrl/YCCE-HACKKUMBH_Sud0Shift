"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { ApiError } from "@/lib/api/client";
import { useAppStore } from "@/stores/appStore";
import { running, useWorkspace } from "@/stores/workspace";
import type { AcquisitionCandidate } from "@/types/scientific";
export const fmt = (v?: number | null, places = 2) =>
  v == null ? "—" : v.toFixed(places);
export function Header({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <header>
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="actions">{children}</div>}
    </header>
  );
}
export function Panel({
  title,
  children,
  action,
  className = "",
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      <div className="heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Metric({
  label,
  value,
  children,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
  accent?: boolean;
}) {
  return (
    <section className="panel metric">
      <h3>{label}</h3>
      <strong className={accent ? "blue" : ""}>{value}</strong>
      {children}
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Problem({
  error,
  retry,
}: {
  error?: Error | null;
  retry: () => void;
}) {
  if (!error || (error instanceof ApiError && error.code === "ABORTED")) {
    return null;
  }
  return (
    <div className="problem" role="alert">
      <span>{error.message}</span>
      <button className="secondary" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
export function CellLine() {
  const { activeDatasetId: id, datasets } = useDatasets();
  const request = useAppStore((s) => s.requestDatasetSwitch);
  const phase = useWorkspace((s) => s.phase);
  return (
    <label>
      Cell line
      <select
        value={id}
        onChange={(e) => request(e.target.value)}
        disabled={running(phase) || !datasets.length}
      >
        {!datasets.some((d) => d.id === id) && (
          <option value={id}>
            {datasets.length ? "Choose…" : id.toUpperCase()}
          </option>
        )}
        {datasets.map((d) => (
          <option key={d.id} value={d.id} disabled={d.status !== "ready"}>
            {d.cellLine}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Seed() {
  const { options, phase, change, reset, round } = useWorkspace();
  const { activeDatasetId } = useDatasets();
  return (
    <label>
      Seed
      <input
        aria-label="Seed"
        type="number"
        min={0}
        max={2147483647}
        key={options.seed}
        defaultValue={options.seed}
        disabled={running(phase)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const seed = e.target.valueAsNumber;
          if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) {
            e.target.value = String(options.seed);
            return;
          }
          if (seed !== options.seed) {
            if (round || phase !== "Idle") reset(activeDatasetId);
            change({ options: { ...options, seed } });
          }
        }}
      />
    </label>
  );
}
export function Meter({ value }: { value: number }) {
  return (
    <span className="meter">
      <span style={{ width: Math.max(0, Math.min(100, value * 100)) + "%" }} />
    </span>
  );
}
type Sort = "acquisitionScore" | "epistemicSigma";
export function CandidateTable({
  rows,
  compact = false,
}: {
  rows: AcquisitionCandidate[];
  compact?: boolean;
}) {
  const [sort, setSort] = useState<Sort>("acquisitionScore");
  const [desc, setDesc] = useState(true);
  const change = useWorkspace((s) => s.change);
  function sortButton(key: Sort, label: string) {
    const Icon = sort !== key ? ChevronsUpDown : desc ? ArrowDown : ArrowUp;
    return (
      <button
        onClick={() => {
          setSort(key);
          setDesc(sort === key ? !desc : true);
        }}
      >
        {label}
        <Icon size={12} />
      </button>
    );
  }
  const sorted = [...rows].sort(
    (a, b) => (a[sort] - b[sort]) * (desc ? -1 : 1),
  );
  return !rows.length ? (
    <Empty>No batch is available.</Empty>
  ) : (
    <div className={"table-wrap " + (compact ? "compact" : "ranked")}>
      <table>
        <thead>
          <tr>
            {!compact && <th>#</th>}
            <th>Gene</th>
            <th>{sortButton("acquisitionScore", "Information gain")}</th>
            <th>{sortButton("epistemicSigma", "Uncertainty")}</th>
            {compact && <th>Selection reason</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, compact ? 5 : 20).map((c, i) => (
            <tr key={`${c.geneSymbol}-${i}`}>
              {!compact && <td>{i + 1}</td>}
              <td>
                <Link
                  className="gene"
                  href="/simulator"
                  onClick={() =>
                    change({ target: c.geneSymbol, prediction: c.geneSymbol })
                  }
                >
                  {c.geneSymbol}
                </Link>
              </td>
              <td>
                <div className="meter-cell">
                  {fmt(c.acquisitionScore, 3)}
                  <Meter value={c.acquisitionScore / 0.18} />
                </div>
              </td>
              <td>
                <div className="meter-cell">
                  {fmt(c.epistemicSigma)}
                  <Meter value={c.epistemicSigma / 0.85} />
                </div>
              </td>
              {compact && <td>{c.priorSummary}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
