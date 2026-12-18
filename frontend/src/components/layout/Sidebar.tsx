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
  Unplug,
  Radio,
} from "lucide-react";
import { NAVIGATION_ITEMS } from "@/lib/constants/navigation";
import { useWorkspace } from "@/stores/workspace";
const icons = {
  dashboard: LayoutGrid,
  datasets: Database,
  simulator: FlaskConical,
  lab: CalendarRange,
  evaluation: ChartNoAxesColumn,
};
export function Sidebar({
  demo,
  onMode,
  busy,
}: {
  demo: boolean;
  onMode: () => void;
  busy: boolean;
}) {
  const path = usePathname();
  const change = useWorkspace((s) => s.change);
  return (
    <aside>
      <Link href={demo ? "/?demo=1" : "/"} className="brand">
        <Hexagon strokeWidth={2.8} size={32} />
        Btwin
      </Link>
      <nav aria-label="Main">
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = icons[item.id];
          return (
            <Link
              key={item.id}
              href={demo ? item.href + "?demo=1" : item.href}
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
      <button className="mode" disabled={busy} onClick={onMode}>
        {demo ? <Unplug size={16} /> : <Radio size={16} />}
        {demo ? "Exit demo" : "Open demo"}
      </button>
    </aside>
  );
}
