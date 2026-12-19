"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Hexagon,
  LayoutGrid,
  Database,
  FlaskConical,
  CalendarRange,
  ChartNoAxesColumn,
  Layers,
  Network,
} from "lucide-react";
import { NAVIGATION_ITEMS } from "@/lib/constants/navigation";
import { useWorkspace } from "@/stores/workspace";
const icons = {
  dashboard: LayoutGrid,
  datasets: Database,
  simulator: FlaskConical,
  lab: CalendarRange,
  evaluation: ChartNoAxesColumn,
  "tissue-context": Layers,
  "neuron-explorer": Network,
};
export function Sidebar() {
  const path = usePathname();
  const change = useWorkspace((s) => s.change);
  return (
    <aside>
      <Link href="/" className="brand">
        <Hexagon strokeWidth={2.8} size={32} />
        Btwin
      </Link>
      <nav aria-label="Main">
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = icons[item.id];
          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => {
                if (item.id === "lab") change({ tab: "Planner" });
              }}
              aria-current={item.href === path ? "page" : undefined}
            >
              <Icon size={18} strokeWidth={2.3} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
