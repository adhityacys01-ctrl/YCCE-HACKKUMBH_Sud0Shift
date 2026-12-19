import { describe, test, expect, beforeEach } from "bun:test";
import { useWorkspace, defaults, running } from "../src/stores/workspace";

const state = useWorkspace.getState;
describe("Workspace state machine", () => {
  beforeEach(() => {
    state().change({ options: defaults, archive: [], round: 0, phase: "Idle" });
    state().reset("k562");
  });

  test("one batch advances once, continuous mode respects the 10-round cap", () => {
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
  });

  test("cancel and reset preserve the archived run, clearing current results", () => {
    state().change({ round: 4, phase: "Idle" });
    state().start(true);
    expect(running(state().phase)).toBe(true);
    state().change({ phase: "Cancelled" });
    state().tick();
    expect(state().round).toBe(4);
    state().reset("k562");
    expect(state().archive[0]).toMatchObject({
      datasetId: "k562",
      round: 4,
      phase: "Cancelled",
    });
    expect(state().round).toBe(0);
    expect(state().phase).toBe("Idle");
    expect(state().target).toBe("");
    expect(state().prediction).toBe("");
  });
});
