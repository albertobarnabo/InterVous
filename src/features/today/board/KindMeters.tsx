"use client";
// "By kind of interview": a meter per kind (how often you went further after it), in the secondary
// indigo of interviews, the track a lighter step of it; the kind that stops you most is named on top.
import { Target } from "lucide-react";
import type { AnalyticsResult } from "../../../../lib/core";
import { BoardCard, HowCounted } from "./BoardCard";

export function KindMeters({ a, className }: { a: AnalyticsResult; className?: string }) {
  const small = a.byType.some((row) => row.small);
  // The weakest kinds are the ones the line names; mark them.
  const lowest = a.byType.filter((r) => r.decided > 0).reduce((m, r) => Math.min(m, r.passed / r.decided), Infinity);
  return (
    <BoardCard id="by-kind" title="By kind of interview" icon={Target} tone="secondary" className={className} aside={<HowCounted title="By kind of interview" text={a.howCounted} />}>
      {a.byTypeLine ? (
        <p className="mb-4 text-small text-ink-2">{a.byTypeLine}</p>
      ) : null}
      {a.byType.length ? (
        <ul aria-label="How often you went further after each kind of interview" className="flex flex-col gap-3.5">
          {a.byType.map((row) => {
            const share = row.decided ? row.passed / row.decided : 0;
            const weakest = row.decided > 0 && share === lowest && a.byType.length > 1;
            const extra = [row.waiting ? `${row.waiting} waiting` : null, row.withdrew ? `${row.withdrew} withdrawn` : null].filter(Boolean).join(" · ");
            return (
              <li key={row.id} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-small font-medium text-ink">{row.label}</span>
                    {weakest ? <span className="shrink-0 rounded-full bg-caution-soft px-2 py-px text-caption text-caution">Weakest</span> : null}
                  </span>
                  <span className="flex shrink-0 items-baseline gap-1.5">
                    <span className="text-small font-semibold text-ink">{row.percent ?? "–"}</span>
                    <span className="text-caption text-ink-3">{row.decided ? `${row.passed}/${row.decided}` : extra || "no outcome yet"}</span>
                  </span>
                </div>
                <span
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share * 100)}
                  aria-label={`${row.label}: ${row.percent ?? "no outcome yet"}${extra ? `, ${extra}` : ""}`}
                  className="block h-2 overflow-hidden rounded-full bg-secondary-soft"
                >
                  <span
                    className="block h-full rounded-full bg-secondary-vivid transition-[width] duration-700 ease-out motion-reduce:transition-none"
                    style={{ width: `${share * 100}%` }}
                  />
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {small || a.untypedNote ? (
        <p className="mt-auto pt-4 text-caption text-ink-3">
          {[small ? "A percentage from fewer than 20 outcomes can still move a lot with the next one." : null, a.untypedNote].filter(Boolean).join(" ")}
        </p>
      ) : null}
    </BoardCard>
  );
}
