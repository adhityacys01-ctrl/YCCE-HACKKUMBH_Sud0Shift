import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  ProvenanceBadge,
  type ProvenanceType,
} from "@/components/shared/ProvenanceBadge";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string;
  subtitle?: string;
  provenance?: ProvenanceType;
  icon?: React.ReactNode;
  className?: string;
}

export function MetricCard({
  label,
  value,
  subtitle,
  provenance,
  icon,
  className,
}: MetricCardProps) {
  return (
    <Card className={cn("transition-colors", className)}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-medium text-muted">{label}</span>
          {icon ? (
            <span className="text-muted" aria-hidden="true">
              {icon}
            </span>
          ) : null}
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {value}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {subtitle ? (
            <span className="text-xs text-muted tabular-nums">{subtitle}</span>
          ) : (
            <span />
          )}
          {provenance ? <ProvenanceBadge provenance={provenance} /> : null}
        </div>
      </CardContent>
    </Card>
  );
}
