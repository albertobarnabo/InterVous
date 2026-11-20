"use client";
// The four status groups as tiles: the count, who is in it (a stack of company logos), and a link to
// the Applications list filtered to it.
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Board, StatusGroupId } from "../../../../lib/core";
import { CompanyMark, cx, glassClass, phaseVars } from "@/ui";

/** The colour of each group: the status it mostly holds. */
const GROUP_PHASE: Record<StatusGroupId, string> = { waiting: "applied", interviews: "interviewing", result: "interviewing", not_sent: "draft", closed: "no_reply" };
const SHOWN_LOGOS = 3;

export type AppMark = { name: string; logoUrl: string | null };

export function StatusTiles({ groups, marks, className }: { groups: Board["groups"]; marks: (id: number) => AppMark | null; className?: string }) {
  return (
    // Phones: two a row, the odd last one full width. Tablets: three, then two wider ones (a 6-column
    // grid), so no cell is left empty. Wide: five in a row.
    <ul aria-label="Where things stand" className={cx("grid grid-cols-2 gap-3 sm:grid-cols-6 lg:grid-cols-5 lg:gap-4", className)}>
      {groups.map((g, i) => {
        const color = phaseVars(GROUP_PHASE[g.id]);
        const people = g.ids.map(marks).filter((m): m is AppMark => !!m);
        const shown = people.slice(0, SHOWN_LOGOS);
        const rest = g.count - shown.length;
        return (
          <li
            key={g.id}
            className={cx(
              "min-w-0 lg:col-span-1",
              i < 3 ? "sm:col-span-2" : "sm:col-span-3",
              i === groups.length - 1 && groups.length % 2 === 1 && "col-span-2",
            )}
          >
            <Link
              href={`/applications?show=${g.id}`}
              aria-label={`${g.count} ${g.label.toLowerCase()}: open the list`}
              className={cx(
                glassClass("glass"),
                "group relative flex h-full min-h-[148px] cursor-pointer flex-col justify-between overflow-hidden p-4 sm:p-5 lg:p-4 xl:p-5",
                "transition-[translate,box-shadow,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:bg-white/75",
                "hover:shadow-[0_0_0_0.5px_rgba(15,23,42,0.1),0_1px_0_rgba(255,255,255,0.9)_inset,0_18px_40px_rgba(15,23,42,0.12)] motion-reduce:hover:translate-y-0",
              )}
            >
              {/* A wash of the group's colour in the corner. */}
              <span
                aria-hidden
                className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full opacity-70 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
                style={{ background: color.bg }}
              />
              <span className="relative flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-small font-medium text-ink-2">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color.fg }} />
                  <span className="truncate">{g.short}</span>
                </span>
                <ArrowUpRight
                  aria-hidden
                  size={15}
                  strokeWidth={2}
                  className="shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
                />
              </span>
              <span className="relative mt-3 block text-[44px] leading-none font-semibold tracking-[-0.03em] text-ink">{g.count}</span>
              <span aria-hidden className="relative mt-4 flex h-[30px] items-center">
                {shown.map((m, i) => (
                  <span key={`${m.name}-${i}`} className={cx("rounded-[10px] ring-2 ring-white", i > 0 && "-ml-1.5")} style={{ zIndex: SHOWN_LOGOS - i }}>
                    <CompanyMark name={m.name} logoUrl={m.logoUrl} size={30} />
                  </span>
                ))}
                {rest > 0 ? (
                  <span className="-ml-1.5 flex h-[30px] min-w-[30px] items-center justify-center rounded-[10px] bg-white px-1.5 text-caption text-ink-2 ring-2 ring-white">
                    +{rest}
                  </span>
                ) : null}
                {g.count === 0 ? <span className="text-caption text-ink-3">None</span> : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
