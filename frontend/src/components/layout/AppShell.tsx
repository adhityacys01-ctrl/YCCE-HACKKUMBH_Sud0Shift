"use client";

import * as React from "react";
import { FlaskConical } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { ContextHeader } from "@/components/layout/ContextHeader";
import { DatasetSwitchGuardDialog } from "@/components/shared/DatasetSwitchGuardDialog";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/appStore";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const dataSourceMode = useAppStore((state) => state.dataSourceMode);
  const setDataSourceMode = useAppStore((state) => state.setDataSourceMode);

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <a
        href="#btwin-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <ContextHeader onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        {dataSourceMode === "mock" ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-xs text-ink lg:px-6"
          >
            <div className="flex items-center gap-2">
              <FlaskConical
                className="h-3.5 w-3.5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>
                <strong>Demonstration Mock Mode:</strong> Displaying isolated
                placeholder metadata only — not live backend predictions or{" "}
                <code>cell-eval2</code> evaluation metrics.
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDataSourceMode("live")}
            >
              Switch to Live API
            </Button>
          </div>
        ) : null}

        <main
          id="btwin-main-content"
          className="flex-1 px-4 py-5 lg:px-6 lg:py-6"
        >
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>

      <DatasetSwitchGuardDialog />
    </div>
  );
}
