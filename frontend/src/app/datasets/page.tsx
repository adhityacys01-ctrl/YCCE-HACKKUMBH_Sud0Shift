"use client";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { useWorkspace, running } from "@/stores/workspace";
import { useAppStore } from "@/stores/appStore";
import { DEMO_DATASET_DETAILS } from "@/mocks/demoData";
import {
  Header,
  Panel,
  Problem,
  CellLine,
  Empty,
} from "@/components/shared/ScienceUI";
import { getDatasetById, uploadDataset } from "@/lib/api/endpoints";
import { z } from "zod";
export default function Datasets() {
  const {
    isDemoMock: demo,
    datasets,
    activeDatasetId: id,
    activeDataset,
    refetch,
    isLoading,
  } = useDatasets();
  const { options, phase } = useWorkspace();
  const request = useAppStore((s) => s.requestDatasetSwitch);
  const [file, setFile] = useState<File>();
  const [cell, setCell] = useState("K562");
  const [seed, setSeed] = useState(String(options.seed));
  const detail = useQuery({
    queryKey: ["science", "dataset", id],
    queryFn: ({ signal }) => getDatasetById(id, { signal }),
    enabled: !!activeDataset && !demo,
  });
  const data = demo ? DEMO_DATASET_DETAILS[id] : detail.data;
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
                <dd>{demo ? options.seed : data.splits.splitSeed}</dd>
              </div>
              <div>
                <dt>Train / dev / blind</dt>
                <dd>
                  {demo
                    ? "Unavailable in demo"
                    : [
                        data.splits.trainCount,
                        data.splits.devCount,
                        data.splits.blindCount,
                      ].join(" / ")}
                </dd>
              </div>
              <div>
                <dt>Control cells</dt>
                <dd>
                  {demo ? "—" : data.splits.controlCount} · {data.controlLabel}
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
            </dl>
          ) : (
            <Empty>Choose a registered dataset to inspect its splits.</Empty>
          )}
        </Panel>
        <Panel title="Register local dataset">
          {demo ? (
            <p>
              Exit demo to register an .h5ad file with the live service. Demo
              mode does not upload files.
            </p>
          ) : (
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
          )}
        </Panel>
      </div>
    </div>
  );
}
