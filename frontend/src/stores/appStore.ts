"use client";

import { create } from "zustand";
import { DEFAULT_DATASET_ID } from "@/lib/constants/navigation";

export interface AppStoreState {
  activeDatasetId: string;
  pendingDatasetSwitchId: string | null;
  sidebarCollapsed: boolean;
  requestDatasetSwitch: (datasetId: string) => void;
  confirmDatasetSwitch: () => void;
  cancelDatasetSwitch: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useAppStore = create<AppStoreState>((set) => ({
  activeDatasetId: DEFAULT_DATASET_ID,
  pendingDatasetSwitchId: null,
  sidebarCollapsed: false,

  requestDatasetSwitch: (datasetId: string) =>
    set((state) => {
      if (!datasetId || datasetId === state.activeDatasetId) {
        return { pendingDatasetSwitchId: null };
      }
      return { pendingDatasetSwitchId: datasetId };
    }),

  confirmDatasetSwitch: () =>
    set((state) => {
      if (!state.pendingDatasetSwitchId) {
        return state;
      }
      return {
        activeDatasetId: state.pendingDatasetSwitchId,
        pendingDatasetSwitchId: null,
      };
    }),

  cancelDatasetSwitch: () => set({ pendingDatasetSwitchId: null }),

  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setSidebarCollapsed: (collapsed: boolean) =>
    set({ sidebarCollapsed: collapsed }),
}));
