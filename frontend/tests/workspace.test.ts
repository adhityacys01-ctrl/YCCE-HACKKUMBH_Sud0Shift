import { describe, test, expect, beforeEach } from "bun:test";
import { useWorkspace, defaults, running } from "../src/stores/workspace";
import {
  demoRounds,
  demoMetrics,
  demoPrediction,
  demoReport,
  candidates,
} from "../src/mocks/workspace";
import {
  ExperimentRoundSchema,
  MetricsResponseSchema,
} from "../src/lib/validation/schemas";
import { DEMO_BADGE_LABEL } from "../src/mocks/demoData";

const state = useWorkspace.getState;
describe("Interactive frontend", () => {
  beforeEach(() => {
    state().change({ options: defaults, archive: [] });
    state().reset(true, "k562", true);
  });
  test("dashboard, report and planned batch agree at round four", () => {
    const rounds = demoRounds(state().round, 42, "k562", 0.7);
    const metrics = MetricsResponseSchema.parse(demoMetrics("k562", rounds));
    expect(metrics.pds).toBe(0.71);
    expect(metrics.mae).toBe(0.28);
    expect(metrics.provenance).toBe("illustrative_mock");
    expect(demoReport(metrics, 42, 4)).toContain(DEMO_BADGE_LABEL);
    expect(candidates(5, 42, "k562", 0.7)[0].geneSymbol).toBe("RPL5");
    expect(demoPrediction("MYC", "rpe1", 42).topDegs[0].geneSymbol).toBe("MYC");
  });
  test("one batch advances once, continuous mode respects the 200-gene cap", () => {
    state().reset(true, "k562");
    state().start(false);
    for (const step of [
      "Initializing",
      "Selecting",
      "Revealing",
      "Training",
      "Evaluating",
    ] as const) {
      expect(state().phase).toBe(step);
      state().tick();
    }
    expect(state().phase).toBe("Idle");
    expect(state().round).toBe(1);
    state().start(true);
    for (let i = 0; i < 55; i++) state().tick();
    expect(state().phase).toBe("Completed");
    state().start(true);
    state().tick();
    expect(state().round).toBe(10);
    const rounds = demoRounds(10, 42, "k562", 0.7).map((r) =>
      ExperimentRoundSchema.parse(r),
    );
    expect(
      new Set(rounds.flatMap((r) => r.selectedGenes.map((c) => c.geneSymbol)))
        .size,
    ).toBe(200);
    expect(candidates(11, 42, "k562", 0.7)).toHaveLength(0);
  });
  test("cancel and reset preserve the archived run, clearing current results", () => {
    state().start(true);
    expect(running(state().phase)).toBe(true);
    state().change({ phase: "Cancelled" });
    state().tick();
    expect(state().round).toBe(4);
    state().reset(true, "k562");
    expect(state().archive[0]).toMatchObject({
      datasetId: "k562",
      round: 4,
      phase: "Cancelled",
    });
    expect(state().round).toBe(0);
    expect(state().phase).toBe("Idle");
    expect(demoMetrics("rpe1", []).pds).toBeNull();
  });
});
