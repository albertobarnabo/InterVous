"use client";
// "Applications per week": one column per week from a single baseline (24px at most, 4px rounded
// top), orange (the tertiary colour of your sending) where the week met the weekly goal and grey where it fell short, the goal as a solid
// hairline. Each column shows its week and count on hover and keyboard focus; a table carries the same.
import { BarChart3 } from "lucide-react";
import { useState } from "react";
import type { Board } from "../../../../lib/core";
import { cx } from "@/ui";
import { BoardCard, CountPill } from "./BoardCard";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTH[m - 1]}`;
};
const HEIGHT = 148;

export function WeeklyChart({ weeks, target, older, className }: { weeks: Board["weeks"]; target: number | null; older: number; className?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = weeks.reduce((n, w) => n + w.sent, 0);
  const max = Math.max(1, target ?? 0, ...weeks.map((w) => w.sent)) * 1.15;
  const met = (w: Board["weeks"][number]) => target === null || w.sent >= target;
  const labelEvery = weeks.length > 10 ? 4 : weeks.length > 5 ? 2 : 1;
  const tip = (w: Board["weeks"][number]) =>
    `${w.current ? "This week so far" : `Week of ${short(w.start)}`}: ${w.sent} sent${
      target === null ? "" : w.sent >= target ? ", goal met" : w.current ? `, ${target - w.sent} to go` : `, ${target - w.sent} short of the goal`
    }`;

  return (
    <BoardCard
      id="per-week"
      title="Applications per week"
      icon={BarChart3}
      tone="tertiary"
      className={className}
      aside={<CountPill>{total} sent</CountPill>}
    >
      {weeks.length === 0 ? (
        <p className="text-small text-ink-2">Your weeks show up here once you send an application.</p>
      ) : (
        <>
          {target !== null ? (
            <p aria-hidden className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-2">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-tertiary-vivid" /> Goal met
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-ink/20" /> Below goal
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-tertiary-vivid/25 shadow-[inset_0_0_0_1.5px_var(--tertiary-vivid)]" /> This week so far
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-px w-4 bg-ink/45" /> Goal ({target})
              </span>
            </p>
          ) : null}
          <div className="relative" style={{ height: HEIGHT }}>
            {/* baseline and goal: hairlines, recessive */}
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-ink/15" />
            {target !== null ? (
              <span aria-hidden className="absolute inset-x-0 h-px bg-ink/45" style={{ bottom: `${(target / max) * 100}%` }} />
            ) : null}
            <ol aria-hidden className="absolute inset-0 flex items-end gap-1 sm:gap-1.5">
              {weeks.map((w, i) => (
                <li key={w.start} className="relative flex h-full min-w-0 flex-1 items-end justify-center">
                  <span
                    className={cx(
                      "block w-full max-w-6 rounded-t-[4px] transition-[height,opacity] duration-500 ease-out motion-reduce:transition-none",
                      w.current && !met(w) ? "bg-tertiary-vivid/25 shadow-[inset_0_0_0_1.5px_var(--tertiary-vivid)]" : met(w) ? "bg-tertiary-vivid" : "bg-ink/20",
                      hover !== null && hover !== i && "opacity-50",
                    )}
                    style={{ height: w.sent ? `${(w.sent / max) * 100}%` : 2 }}
                  />
                  {w.current || hover === i ? (
                    <span
                      className="pointer-events-none absolute z-10 -translate-y-1.5 text-caption font-semibold whitespace-nowrap text-ink"
                      style={{ bottom: `${(w.sent / max) * 100}%` }}
                    >
                      {w.sent}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
            {/* keyboard: one focusable stop per week, over its column */}
            <div role="list" aria-label="Applications sent per week" className="absolute inset-0 flex gap-1 sm:gap-1.5">
              {weeks.map((w, i) => (
                <span
                  key={w.start}
                  role="listitem"
                  tabIndex={0}
                  aria-label={tip(w)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                  className="h-full min-w-0 flex-1 cursor-default rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-tertiary-vivid"
                />
              ))}
            </div>
          </div>
          <div aria-hidden className="mt-2 flex gap-1 sm:gap-1.5">
            {weeks.map((w, i) => (
              <span key={w.start} className="relative flex h-[18px] min-w-0 flex-1 justify-center">
                {/* Wider than its column: centred under it, over the empty neighbours. */}
                <span className={cx("absolute text-caption whitespace-nowrap", w.current ? "font-semibold text-ink" : "text-ink-3")}>
                  {w.current ? "Now" : i % labelEvery === 0 && i < weeks.length - 2 ? short(w.start) : ""}
                </span>
              </span>
            ))}
          </div>
          <p className="mt-2 min-h-[18px] text-caption text-ink-2" aria-live="polite">
            {hover !== null && weeks[hover] ? tip(weeks[hover]) : older > 0 ? `The ${older} weeks before these are left out.` : ""}
          </p>
        </>
      )}
    </BoardCard>
  );
}
