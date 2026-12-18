"use client";
import { useState } from "react";
import { Check, Search } from "lucide-react";
import { useWorkspace, running, type Run } from "@/stores/workspace";
import { useDatasets } from "@/hooks/useBtwinHealth";
import { CellLine, Empty, Panel, fmt } from "./ScienceUI";
import { demoRounds } from "@/mocks/workspace";
import { Dialog } from "@/components/ui/dialog";
export function Configuration() {
  const { options, phase, change, reset, round } = useWorkspace();
  const { activeDatasetId: id, isDemoMock: demo } = useDatasets();
  const [draft, setDraft] = useState(options);
  const [message, setMessage] = useState("");
  const locked = running(phase);
  return (
    <form
      onChange={() => setMessage("")}
      onSubmit={(e) => {
        e.preventDefault();
        if (
          (round || phase !== "Idle") &&
          (draft.seed !== options.seed || draft.weight !== options.weight)
        )
          reset(demo, id);
        change({ options: draft });
        try {
          localStorage.setItem(
            demo ? "btwin-demo" : "btwin-live",
            JSON.stringify(draft),
          );
          setMessage("Configuration saved.");
        } catch {
          setMessage("Saved for this session. Browser storage is unavailable.");
        }
      }}
    >
      <fieldset className="twocol settings" disabled={locked}>
        <div className="stack">
          <Panel title="Experiment configuration">
            <CellLine />
            <label>
              Blind seed
              <input
                required
                type="number"
                min="0"
                max="2147483647"
                value={Number.isNaN(draft.seed) ? "" : draft.seed}
                onChange={(e) =>
                  setDraft({ ...draft, seed: e.target.valueAsNumber })
                }
              />
            </label>
            <label>
              Genes per round (locked)
              <input readOnly value="20" />
            </label>
            <label>
              Total rounds
              <input readOnly value="10" />
            </label>
          </Panel>
          <Panel title="Acquisition strategy">
            <label>
              Model
              <input readOnly value="Btwin" />
            </label>
            {demo ? (
              <>
                <label>
                  Information gain
                  <input
                    required
                    type="number"
                    min={0}
                    max={1}
                    step={0.01}
                    value={Number.isNaN(draft.weight) ? "" : draft.weight}
                    onChange={(e) =>
                      setDraft({ ...draft, weight: e.target.valueAsNumber })
                    }
                  />
                </label>
                <label>
                  Uncertainty
                  <input
                    readOnly
                    value={
                      Number.isNaN(draft.weight) ? "" : fmt(1 - draft.weight)
                    }
                  />
                </label>
                <p>
                  Weights adjust the illustrative ranking. Changing weights or
                  seed starts a fresh run.
                </p>
              </>
            ) : (
              <p>The live service controls model weights and priors.</p>
            )}
          </Panel>
        </div>
        <div className="stack">
          {demo && (
            <Panel title="Knowledge sources">
              {[
                ["GO", "Gene Ontology"],
                ["STRING", "Protein interactions"],
                ["ESM2", "Protein language model"],
              ].map(([key, label]) => (
                <label className="check" key={key}>
                  <input
                    type="checkbox"
                    checked={draft.priors.includes(key)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        priors: e.target.checked
                          ? [...draft.priors, key]
                          : draft.priors.filter((p) => p !== key),
                      })
                    }
                  />
                  {key} ({label})
                </label>
              ))}
              <p>Show selected annotations in the explorer.</p>
            </Panel>
          )}
          <Panel title="Reproducibility">
            <label className="check">
              <input type="checkbox" checked readOnly disabled />
              Deterministic data splits (seeded)
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={draft.log}
                onChange={(e) => setDraft({ ...draft, log: e.target.checked })}
              />
              Keep run history for this session
            </label>
          </Panel>
          <button className="primary save" type="submit">
            <Check size={18} />
            Save configuration
          </button>
          <p role="status">
            {locked
              ? "Finish or cancel the current run to edit settings."
              : message}
          </p>
        </div>
      </fieldset>
    </form>
  );
}
export function RunHistory() {
  const { archive, live, round, serial, options, phase } = useWorkspace();
  const { isDemoMock: demo, activeDatasetId: id } = useDatasets();
  const [filter, setFilter] = useState("");
  const [cell, setCell] = useState("");
  const [status, setStatus] = useState("");
  const [selected, select] = useState<Run | null>(null);
  const current: Run = {
    id: live?.experimentId ?? "EXP-" + String(serial).padStart(4, "0"),
    datasetId: id,
    round,
    phase,
    seed: options.seed,
    weight: options.weight,
  };
  const history = round || phase !== "Idle" ? [current, ...archive] : archive;
  const visible = history.filter(
    (r) =>
      r.id.toLowerCase().includes(filter.toLowerCase()) &&
      (!cell || cell === r.datasetId) &&
      (!status || status === r.phase),
  );
  return (
    <>
      <div className="actions filters">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Search run ID"
            placeholder="Search run ID…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        <label>
          Cell line
          <select value={cell} onChange={(e) => setCell(e.target.value)}>
            <option value="">All</option>
            {[...new Set(history.map((r) => r.datasetId))].map((c) => (
              <option value={c} key={c}>
                {c.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {[...new Set(history.map((r) => r.phase))].map((s) => (
              <option key={s} value={s}>
                {s === "Idle" ? "Paused" : s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="panel">
        {visible.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    "Run ID",
                    "Cell line",
                    "Seed",
                    "Rounds",
                    "Acquired",
                    "Status",
                    "PDS ↑",
                    "MAE ↓",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const last = demo
                    ? demoRounds(r.round, r.seed, r.datasetId, r.weight).at(-1)
                    : r.id === live?.experimentId
                      ? live.latestRound
                      : null;
                  return (
                    <tr key={r.id}>
                      <td>
                        <button className="text-link" onClick={() => select(r)}>
                          {r.id}
                        </button>
                      </td>
                      <td>{r.datasetId.toUpperCase()}</td>
                      <td>{r.seed}</td>
                      <td>{r.round}</td>
                      <td>{r.round * 20}</td>
                      <td>
                        <span
                          className={r.phase === "Completed" ? "success" : ""}
                        >
                          {r.phase === "Idle" && r.round ? "Paused" : r.phase}
                        </span>
                      </td>
                      <td>{fmt(last?.pds ?? r.pds)}</td>
                      <td>{fmt(last?.mae ?? r.mae)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No matching runs. Clear the filters or start a new run.</Empty>
        )}
      </section>
      <Dialog
        open={!!selected}
        title={selected?.id ?? "Run details"}
        onClose={() => select(null)}
      >
        {selected && (
          <dl>
            <div>
              <dt>Cell line</dt>
              <dd>{selected.datasetId.toUpperCase()}</dd>
            </div>
            <div>
              <dt>Seed</dt>
              <dd>{selected.seed}</dd>
            </div>
            <div>
              <dt>Rounds</dt>
              <dd>{selected.round} / 10</dd>
            </div>
            <div>
              <dt>Budget used</dt>
              <dd>{selected.round * 20} / 200</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{selected.phase === "Idle" ? "Paused" : selected.phase}</dd>
            </div>
            <div>
              <dt>Information gain</dt>
              <dd>{demo ? fmt(selected.weight) : "Managed by backend"}</dd>
            </div>
          </dl>
        )}
        {demo && selected && selected.round > 0 && (
          <div className="table-wrap history-log">
            <table>
              <thead>
                <tr>
                  <th>Round</th>
                  <th>PDS</th>
                  <th>MAE</th>
                  <th>Genes</th>
                </tr>
              </thead>
              <tbody>
                {demoRounds(
                  selected.round,
                  selected.seed,
                  selected.datasetId,
                  selected.weight,
                ).map((row) => (
                  <tr key={row.round}>
                    <td>{row.round}</td>
                    <td>{fmt(row.pds)}</td>
                    <td>{fmt(row.mae)}</td>
                    <td>
                      <details>
                        <summary>{row.genesSelectedCount} genes</summary>
                        {row.selectedGenes.map((g) => (
                          <div key={g.geneSymbol} className="gene">
                            {g.geneSymbol}
                          </div>
                        ))}
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Dialog>
    </>
  );
}
