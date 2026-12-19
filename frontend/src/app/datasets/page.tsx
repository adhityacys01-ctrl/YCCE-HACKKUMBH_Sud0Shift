"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Search, Upload } from "lucide-react";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { useWorkspace, running } from "@/stores/workspace";
import { useAppStore } from "@/stores/appStore";
import {
  Header,
  Panel,
  Problem,
  CellLine,
  Empty,
  fmt,
} from "@/components/shared/ScienceUI";
import { getDatasetById, getGenes, uploadDataset } from "@/lib/api/endpoints";
import { z } from "zod";
const GENE_PAGE_SIZE = 10;
type SplitFilter = "" | "train" | "dev" | "blind" | "unassigned";
export default function Datasets() {
  const {
    datasets,
    activeDatasetId: id,
    activeDataset,
    refetch,
    isLoading,
  } = useDatasets();
  const { options, phase, change } = useWorkspace();
  const request = useAppStore((s) => s.requestDatasetSwitch);
  const [file, setFile] = useState<File>();
  const [cell, setCell] = useState("K562");
  const [seed, setSeed] = useState(String(options.seed));
  const [geneSearch, setGeneSearch] = useState("");
  const [geneSplit, setGeneSplit] = useState<SplitFilter>("");
  const [hvgOnly, setHvgOnly] = useState(false);
  const [genePage, setGenePage] = useState(0);
  const detail = useQuery({
    queryKey: ["science", "dataset", id],
    queryFn: ({ signal }) => getDatasetById(id, { signal }),
    enabled: !!activeDataset,
  });
  const genes = useQuery({
    queryKey: [
      "science",
      "genes-directory",
      id,
      geneSearch.trim(),
      geneSplit,
      hvgOnly,
      genePage,
    ],
    queryFn: ({ signal }) =>
      getGenes(
        {
          datasetId: id,
          search: geneSearch.trim() || undefined,
          split: geneSplit || undefined,
          hvgOnly: hvgOnly || undefined,
          limit: GENE_PAGE_SIZE,
          offset: genePage * GENE_PAGE_SIZE,
        },
        { signal },
      ),
    enabled: !!activeDataset && activeDataset.status === "ready",
  });
  const data = detail.data;
  const upload = useMutation({
    mutationFn: async () => {
      const input = z
        .object({
          file: z
            .file()
            .min(8)
            .refine((f) => /\.h5ad$/i.test(f.name), "Choose an .h5ad file."),
          cellLine: z.enum(["K562", "RPE1", "Arc"]),
          splitSeed: z.number().int().min(0).max(2147483647),
        })
        .parse({ file, cellLine: cell, splitSeed: Number(seed) });
      const signature = new Uint8Array(
        await input.file.slice(0, 8).arrayBuffer(),
      );
      if (
        ![137, 72, 68, 70, 13, 10, 26, 10].every((v, i) => v === signature[i])
      )
        throw new Error("Missing HDF5 signature. Choose a valid .h5ad file.");
      return uploadDataset(
        { ...input, activate: false },
        { timeoutMs: 120000 },
      );
    },
    onSuccess: async (result) => {
      await refetch();
      if (result.id !== id) request(result.id);
      else await detail.refetch();
    },
  });
  const locked = running(phase);
  return (
    <div className="stack">
      <Header
        title="Datasets"
        description="Inspect local data, split hygiene, and cell-line readiness."
      >
        <CellLine />
      </Header>
      <Panel title="Dataset catalog">
        {isLoading ? (
          <div className="chart-loading" />
        ) : datasets.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    "Cell line",
                    "Source file",
                    "Size",
                    "HVGs",
                    "Status",
                    "Selection",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {datasets.map((d) => (
                  <tr key={d.id} className={id === d.id ? "highlight" : ""}>
                    <td>
                      <b>{d.cellLine}</b>
                    </td>
                    <td>
                      <code>{d.filename}</code>
                    </td>
                    <td>{d.fileSizeLabel}</td>
                    <td>{d.hvgCount.toLocaleString("en-US")}</td>
                    <td>{d.status}</td>
                    <td>
                      {id === d.id ? (
                        "Active"
                      ) : (
                        <button
                          className="text-link"
                          disabled={locked || d.status !== "ready"}
                          onClick={() => request(d.id)}
                        >
                          Select
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Connect the live service to see registered datasets.</Empty>
        )}
        {!datasets.some((d) => /arc/i.test(d.cellLine)) && (
          <p className="note">
            Arc Virtual Cell Challenge · Cross-cell-line benchmark unavailable
            in this catalog.
          </p>
        )}
      </Panel>
      <div className="twocol">
        <Panel title="Split inspector">
          <Problem error={detail.error} retry={detail.refetch} />
          {data ? (
            <dl>
              <div>
                <dt>Split seed</dt>
                <dd>{data.splits.splitSeed}</dd>
              </div>
              <div>
                <dt>Train / dev / blind</dt>
                <dd>
                  {[
                    data.splits.trainCount,
                    data.splits.devCount,
                    data.splits.blindCount,
                  ].join(" / ")}
                </dd>
              </div>
              <div>
                <dt>Control cells</dt>
                <dd>
                  {data.splits.controlCount} · {data.controlLabel}
                </dd>
              </div>
              <div>
                <dt>Leakage check</dt>
                <dd>
                  {data.splits.leakageVerified ? "Verified" : "Unverified"}
                </dd>
              </div>
              <div>
                <dt>HVG preview</dt>
                <dd className="gene">{data.topHvgPreview.join(", ") || "—"}</dd>
              </div>
              <div>
                <dt>Frozen priors</dt>
                <dd>{data.priorSources.join(", ") || "—"}</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>{data.citation}</dd>
              </div>
              <div>
                <dt>SHA-256</dt>
                <dd>
                  <code>{data.sha256 ?? "Unavailable"}</code>
                </dd>
              </div>
              {data.notes && (
                <div>
                  <dt>Notes</dt>
                  <dd>{data.notes}</dd>
                </div>
              )}
            </dl>
          ) : (
            <Empty>Choose a registered dataset to inspect its splits.</Empty>
          )}
        </Panel>
        <Panel title="Register local dataset">
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              upload.mutate();
            }}
          >
            <label>
              Cell line
              <select value={cell} onChange={(e) => setCell(e.target.value)}>
                <option>K562</option>
                <option>RPE1</option>
                <option>Arc</option>
              </select>
            </label>
            <label>
              Split seed
              <input
                type="number"
                required
                min={0}
                max={2147483647}
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
              />
            </label>
            <label>
              AnnData file
              <input
                type="file"
                required
                accept=".h5ad"
                onChange={(e) => {
                  upload.reset();
                  setFile(e.target.files?.[0]);
                }}
              />
            </label>
            <button
              className="primary"
              disabled={!file || locked || upload.isPending}
            >
              <Upload size={16} />
              {upload.isPending ? "Registering…" : "Upload and register"}
            </button>
            {upload.error && <p role="alert">{upload.error.message}</p>}
            {upload.data && (
              <p role="status">Registered {upload.data.filename}.</p>
            )}
          </form>
        </Panel>
      </div>
      <Panel title="Gene directory">
        <div className="actions filters">
          <label>
            <Search size={16} />
            <input
              type="search"
              aria-label="Search gene symbol"
              placeholder="Filter gene symbol…"
              value={geneSearch}
              onChange={(e) => {
                setGeneSearch(e.target.value.toUpperCase());
                setGenePage(0);
              }}
            />
          </label>
          <label>
            Split
            <select
              value={geneSplit}
              onChange={(e) => {
                setGeneSplit(e.target.value as SplitFilter);
                setGenePage(0);
              }}
            >
              <option value="">All</option>
              <option value="train">train</option>
              <option value="dev">dev</option>
              <option value="blind">blind</option>
              <option value="unassigned">unassigned</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={hvgOnly}
              onChange={(e) => {
                setHvgOnly(e.target.checked);
                setGenePage(0);
              }}
            />
            HVGs only
          </label>
        </div>
        <Problem error={genes.error} retry={genes.refetch} />
        {genes.isLoading ? (
          <div className="chart-loading" />
        ) : genes.data?.genes.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {[
                      "Gene",
                      "Split",
                      "HVG",
                      "Perturbable",
                      "Blind σ",
                      "Pathway / Priors",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {genes.data.genes.map((g) => (
                    <tr key={g.geneId}>
                      <td>
                        {g.isPerturbable ? (
                          <Link
                            href="/simulator"
                            className="gene text-link"
                            onClick={() =>
                              change({
                                target: g.symbol,
                                prediction: g.symbol,
                              })
                            }
                          >
                            {g.symbol}
                          </Link>
                        ) : (
                          <span className="gene">{g.symbol}</span>
                        )}
                      </td>
                      <td>{g.split}</td>
                      <td>{g.isHvg ? "Yes" : "No"}</td>
                      <td>{g.isPerturbable ? "Yes" : "No"}</td>
                      <td>{fmt(g.uncertaintyScore, 4)}</td>
                      <td>
                        {g.pathway ?? (g.priorSources.join(", ") || "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span>
                {genes.data.offset + 1}–
                {genes.data.offset + genes.data.genes.length} of{" "}
                {genes.data.total.toLocaleString("en-US")}
              </span>
              <button
                className="text-link"
                disabled={genePage === 0}
                onClick={() => setGenePage(genePage - 1)}
              >
                Previous
              </button>
              <button
                className="text-link"
                disabled={(genePage + 1) * GENE_PAGE_SIZE >= genes.data.total}
                onClick={() => setGenePage(genePage + 1)}
              >
                Next
              </button>
            </div>
          </>
        ) : (
          <Empty>No matching genes found in {id.toUpperCase()}.</Empty>
        )}
      </Panel>
    </div>
  );
}
