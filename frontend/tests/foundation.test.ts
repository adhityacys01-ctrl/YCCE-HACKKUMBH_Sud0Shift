import { describe, expect, test } from "bun:test";
import {
  BATCH_SIZE,
  EXPERIMENT_EXECUTION_STATES,
  MAX_BUDGET,
  NAVIGATION_ITEMS,
  RANDOM_SEEDS_COUNT,
  ROUNDS_TOTAL,
} from "../src/lib/constants/navigation";
import {
  DatasetSummarySchema,
  EvaluationExportResponseSchema,
  ExperimentStatusResponseSchema,
  HealthResponseSchema,
  MetricsResponseSchema,
  UncertaintyResponseSchema,
} from "../src/lib/validation/schemas";
import {
  createDemoEvaluationExport,
  createDemoExperimentStatus,
  createDemoMetricsResponse,
  createDemoUncertaintyResponse,
  DEMO_DATASETS,
  DEMO_HEALTH_RESPONSE,
} from "../src/mocks/demoData";
import { ApiClient, ApiError } from "../src/lib/api/client";
import { useAppStore } from "../src/stores/appStore";

describe("Btwin Phase 1 Foundation", () => {
  test("navigation is strictly locked to the 5 approved routes", () => {
    expect(NAVIGATION_ITEMS.map((item) => item.href)).toEqual([
      "/",
      "/datasets",
      "/simulator",
      "/lab",
      "/evaluation",
    ]);
    expect(ROUNDS_TOTAL).toBe(10);
    expect(BATCH_SIZE).toBe(20);
    expect(MAX_BUDGET).toBe(200);
    expect(RANDOM_SEEDS_COUNT).toBe(5);
    expect(EXPERIMENT_EXECUTION_STATES).toEqual([
      "Idle",
      "Initializing",
      "Selecting",
      "Revealing",
      "Training",
      "Evaluating",
      "Completed",
      "Failed",
      "Cancelled",
    ]);
  });

  test("Zod schemas validate isolated demo fixtures and reject malformed payloads", () => {
    expect(HealthResponseSchema.parse(DEMO_HEALTH_RESPONSE).provenance).toBe(
      "illustrative_mock"
    );
    for (const dataset of DEMO_DATASETS) {
      expect(DatasetSummarySchema.parse(dataset).provenance).toBe(
        "illustrative_mock"
      );
    }
    expect(
      ExperimentStatusResponseSchema.parse(createDemoExperimentStatus("k562"))
        .state
    ).toBe("Idle");
    expect(
      MetricsResponseSchema.parse(createDemoMetricsResponse("k562")).baselines
        .length
    ).toBe(5);
    expect(
      UncertaintyResponseSchema.parse(createDemoUncertaintyResponse("k562"))
        .provenance
    ).toBe("illustrative_mock");
    expect(
      EvaluationExportResponseSchema.parse(createDemoEvaluationExport("k562"))
        .offlineVerified
    ).toBe(false);

    expect(() =>
      HealthResponseSchema.parse({ status: "ok", version: 123 })
    ).toThrow();
  });

  test("ApiClient surfaces network errors without silent mock fallback", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    try {
      const client = new ApiClient({
        baseUrl: "http://127.0.0.1:1",
        defaultTimeoutMs: 500,
        maxGetRetries: 0,
      });

      await expect(client.get("/health")).rejects.toBeInstanceOf(ApiError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("dataset switch guard requires explicit confirmation", () => {
    useAppStore.setState({
      activeDatasetId: "k562",
      pendingDatasetSwitchId: null,
    });

    useAppStore.getState().requestDatasetSwitch("rpe1");
    expect(useAppStore.getState().activeDatasetId).toBe("k562");
    expect(useAppStore.getState().pendingDatasetSwitchId).toBe("rpe1");

    useAppStore.getState().cancelDatasetSwitch();
    expect(useAppStore.getState().activeDatasetId).toBe("k562");
    expect(useAppStore.getState().pendingDatasetSwitchId).toBeNull();

    useAppStore.getState().requestDatasetSwitch("rpe1");
    useAppStore.getState().confirmDatasetSwitch();
    expect(useAppStore.getState().activeDatasetId).toBe("rpe1");
    expect(useAppStore.getState().pendingDatasetSwitchId).toBeNull();
  });
});
