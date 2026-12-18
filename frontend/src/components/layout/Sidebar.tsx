"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Database,
  Dna,
  FlaskConical,
  LayoutDashboard,
  X,
} from "lucide-react";
import {
  NAVIGATION_ITEMS,
  type NavigationItem,
} from "@/lib/constants/navigation";
import { useBtwinHealth } from "@/hooks/useBtwinHealth";
import { useAppStore } from "@/stores/appStore";
import { cn } from "@/lib/utils";

const NAV_ICONS: Record<
  NavigationItem["id"],
  React.ComponentType<{ className?: string }>
> = {
  dashboard: LayoutDashboard,
  datasets: Database,
  simulator: Activity,
  lab: FlaskConical,
  evaluation: BarChart3,
};

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const { connectionState, health } = useBtwinHealth();

  const statusLabel =
    connectionState === "connected"
      ? "Backend Online"
      : connectionState === "mock_demo"
        ? "Demo Mock Mode"
        : connectionState === "checking"
          ? "Checking API"
          : "Backend Offline";

  const statusDotClass =
    connectionState === "connected"
      ? "bg-success"
      : connectionState === "mock_demo" || connectionState === "checking"
        ? "bg-warning"
        : "bg-error";

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-surface">
      <div>
        <div
          className={cn(
            "flex h-14 items-center border-b border-border-subtle px-3",
            sidebarCollapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg px-1 py-1 focus-visible:outline-none"
            onClick={onCloseMobile}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
              <Dna className="h-4 w-4" aria-hidden="true" />
            </span>
            {!sidebarCollapsed ? (
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight text-ink leading-none">
                  Btwin
                </div>
                <div className="mt-0.5 text-[11px] text-muted truncate">
                  Predict. Experiment. Learn.
                </div>
              </div>
            ) : null}
          </Link>

          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded-md p-1.5 text-muted hover:bg-surface-subtle hover:text-ink lg:inline-flex"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-muted hover:bg-surface-subtle hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="p-2.5">
          <ul className="space-y-1">
            {NAVIGATION_ITEMS.map((item) => {
              const Icon = NAV_ICONS[item.id];
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={onCloseMobile}
                    title={sidebarCollapsed ? item.label : undefined}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary-soft text-primary"
                        : "text-muted hover:bg-surface-subtle hover:text-ink",
                      sidebarCollapsed && "justify-center px-2"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!sidebarCollapsed ? (
                      <span className="truncate">{item.label}</span>
                    ) : (
                      <span className="sr-only">{item.label}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="border-t border-border-subtle p-3">
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg bg-canvas px-2.5 py-2 text-xs",
            sidebarCollapsed && "justify-center px-1.5"
          )}
        >
          <span
            className={cn("h-2 w-2 shrink-0 rounded-full", statusDotClass)}
            aria-hidden="true"
          />
          {!sidebarCollapsed ? (
            <div className="min-w-0">
              <div className="font-medium text-ink truncate">{statusLabel}</div>
              <div className="text-[11px] text-muted truncate tabular-nums">
                {health?.gpuAvailable && health.gpuName
                  ? health.gpuName
                  : `MED-01 • v${health?.version ?? "0.1.0"}`}
              </div>
            </div>
          ) : (
            <span className="sr-only">{statusLabel}</span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          "hidden shrink-0 border-r border-border-subtle bg-surface transition-[width] duration-150 lg:block",
          sidebarCollapsed ? "w-16" : "w-60"
        )}
      >
        {sidebarContent}
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 border-r border-border-subtle bg-surface">
            {sidebarContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
