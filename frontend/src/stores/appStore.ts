"use client";

import { create } from "zustand";
import { DEFAULT_DATASET_ID } from "@/lib/constants/navigation";

export type DataSourceMode = "live" | "mock";

export interface AppStoreState {
  activeDatasetId: string;
  pendingDatasetSwitchId: string | null;
  sidebarCollapsed: boolean;
  dataSourceMode: DataSourceMode;
  requestDatasetSwitch: (datasetId: string) => void;
  confirmDatasetSwitch: () => void;
  cancelDatasetSwitch: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setDataSourceMode: (mode: DataSourceMode) => void;
}

const INITIAL_DATA_SOURCE_MODE: DataSourceMode =
  typeof process !== "undefined" &&
  process.env.NEXT_PUBLIC_USE_MOCK_DATA === "true"
    ? "mock"
    : "live";

export const useAppStore = create<AppStoreState>((set) => ({
  activeDatasetId: DEFAULT_DATASET_ID,
  pendingDatasetSwitchId: null,
  sidebarCollapsed: false,
  dataSourceMode: INITIAL_DATA_SOURCE_MODE,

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

  setDataSourceMode: (mode: DataSourceMode) => set({ dataSourceMode: mode }),
}));
