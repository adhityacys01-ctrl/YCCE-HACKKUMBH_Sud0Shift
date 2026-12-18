import * as React from "react";
import { FlaskConical, Sparkles, TestTube2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export type ProvenanceType = "observed" | "predicted" | "illustrative_mock";

interface ProvenanceBadgeProps {
  provenance: ProvenanceType;
  className?: string;
}

const PROVENANCE_CONFIG: Record<
  ProvenanceType,
  {
    label: string;
    variant: "success" | "primary" | "warning";
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  observed: {
    label: "Observed",
    variant: "success",
    icon: TestTube2,
  },
  predicted: {
    label: "Predicted",
    variant: "primary",
    icon: Sparkles,
  },
  illustrative_mock: {
    label: "Mock Demo (Non-Scientific)",
    variant: "warning",
    icon: FlaskConical,
  },
};

export function ProvenanceBadge({ provenance, className }: ProvenanceBadgeProps) {
  const config = PROVENANCE_CONFIG[provenance];
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} className={className}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </Badge>
  );
}
