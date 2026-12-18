"use client";

import * as React from "react";
import {
  AlertCircle,
  Inbox,
  Loader2,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type FeatureViewState =
  | "initial"
  | "loading"
  | "empty"
  | "success"
  | "error"
  | "disconnected"
  | "running";

interface StateBoundaryProps {
  state: FeatureViewState;
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
  children?: React.ReactNode;
}

export function StateBoundary({
  state,
  title,
  description,
  onRetry,
  retryLabel = "Retry request",
  className,
  children,
}: StateBoundaryProps) {
  if (state === "success") {
    return <>{children}</>;
  }

  if (state === "loading") {
    return (
      <Card className={cn("p-5", className)} aria-busy="true" aria-live="polite">
        <div className="space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-24 w-full" />
          <div className="grid grid-cols-3 gap-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      </Card>
    );
  }

  if (state === "running") {
    return (
      <Card className={cn(className)} aria-live="polite">
        <CardContent className="flex items-center gap-3 py-6">
          <Loader2 className="h-5 w-5 animate-spin text-primary shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">
              {title ?? "Running scientific computation"}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {description ?? "Waiting for backend model or active-learning execution."}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (state === "disconnected") {
    return (
      <Card className={cn("border-warning/30 bg-warning-soft/30", className)} role="status">
        <CardContent className="flex flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-ink">
                {title ?? "Backend disconnected"}
              </p>
              <p className="mt-0.5 text-xs text-muted leading-relaxed">
                {description ??
                  "The FastAPI service is unreachable. No live scientific data can be verified while disconnected."}
              </p>
            </div>
          </div>
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {retryLabel}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  if (state === "error") {
    return (
      <Card className={cn("border-error/30 bg-error-soft/30", className)} role="alert">
        <CardContent className="flex flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-ink">
                {title ?? "Unable to load scientific data"}
              </p>
              <p className="mt-0.5 text-xs text-muted leading-relaxed">
                {description ?? "Verify backend health and schema compatibility, then retry."}
              </p>
            </div>
          </div>
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {retryLabel}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn(className)}>
      <CardContent className="flex flex-col items-center justify-center py-8 text-center">
        <Inbox className="h-6 w-6 text-muted" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-ink">
          {title ?? (state === "initial" ? "Ready to begin" : "No records available")}
        </p>
        <p className="mt-1 max-w-md text-xs text-muted leading-relaxed">
          {description ??
            "Select a dataset or connect the backend service to populate real measurements."}
        </p>
      </CardContent>
    </Card>
  );
}
