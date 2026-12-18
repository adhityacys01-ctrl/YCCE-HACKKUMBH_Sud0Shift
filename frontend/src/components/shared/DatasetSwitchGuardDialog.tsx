"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAppStore } from "@/stores/appStore";

export function DatasetSwitchGuardDialog() {
  const activeDatasetId = useAppStore((state) => state.activeDatasetId);
  const pendingDatasetSwitchId = useAppStore(
    (state) => state.pendingDatasetSwitchId
  );
  const confirmDatasetSwitch = useAppStore(
    (state) => state.confirmDatasetSwitch
  );
  const cancelDatasetSwitch = useAppStore(
    (state) => state.cancelDatasetSwitch
  );

  return (
    <Dialog
      open={Boolean(pendingDatasetSwitchId)}
      onClose={cancelDatasetSwitch}
      title="Switch active biological dataset?"
      description={`Switching from ${activeDatasetId.toUpperCase()} to ${
        pendingDatasetSwitchId?.toUpperCase() ?? ""
      } will cancel in-flight requests and reset incompatible predictions, active-learning session state, and cached evaluation metrics.`}
    >
      <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft/50 p-3 text-xs text-ink">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-warning"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          To prevent cross-dataset leakage or mismatched gene splits, Btwin
          invalidates cached predictions, experiment rounds, and evaluation
          tables whenever the active dataset changes.
        </p>
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={cancelDatasetSwitch}>
          Keep {activeDatasetId.toUpperCase()}
        </Button>
        <Button variant="primary" size="sm" onClick={confirmDatasetSwitch}>
          Switch to {pendingDatasetSwitchId?.toUpperCase()}
        </Button>
      </div>
    </Dialog>
  );
}
