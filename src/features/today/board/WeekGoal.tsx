"use client";
// "This week": applications sent since Monday against the weekly goal from Settings, as a ring (a
// meter: the track is a lighter step of the same orange, the tertiary colour of your sending), and
// one dot per day.
import { CalendarCheck2, Settings2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Board } from "../../../../lib/core";
import { cx } from "@/ui";
import { BoardCard } from "./BoardCard";

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SIZE = 120;
const STROKE = 12;

function Ring({ value, max }: { value: number; max: number }) {
  const r = (SIZE - STROKE) / 2;
  const length = 2 * Math.PI * r;
  const share = max > 0 ? Math.min(1, value / max) : 0;
  // Fills from empty once mounted (the transition is off with reduced motion).
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(share));
    return () => cancelAnimationFrame(id);
  }, [share]);
  return (
    <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="shrink-0 -rotate-90">
      <circle cx={SIZE / 2} cy={SIZE / 2} r={r} fill="none" stroke="var(--tertiary-soft)" strokeWidth={STROKE} />
      {share > 0 ? (
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={r}
          fill="none"
          stroke="var(--tertiary-vivid)"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - shown)}
          className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
        />
      ) : null}
    </svg>
  );
}

export function WeekGoal({ week, className }: { week: Board["week"]; className?: string }) {
  const { sent, target, toGo, days } = week;
  const status =
    target === null ? `${sent} sent since Monday` : toGo === 0 ? (sent > target ? `Goal beaten by ${sent - target}` : "Goal met") : `${toGo} to go`;
  return (
    <BoardCard
      id="this-week"
      title="This week"
      icon={CalendarCheck2}
      tone="tertiary"
      className={className}
      aside={
        <Link
          href="/settings#reminders"
          aria-label="Change the weekly goal in Settings"
          className="flex size-8 cursor-pointer items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink pointer-coarse:size-11"
        >
          <Settings2 size={16} strokeWidth={2} aria-hidden />
        </Link>
      }
    >
      <div className="flex flex-1 items-center gap-5">
        <div className="relative grid place-items-center">
          <Ring value={sent} max={target ?? Math.max(sent, 1)} />
          <span className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[30px] leading-none font-semibold tracking-[-0.02em] text-ink">
              {sent}
              {target !== null ? <span className="text-[18px] font-medium text-ink-3">/{target}</span> : null}
            </span>
            <span className="mt-1 text-caption text-ink-2">sent</span>
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <p className={cx("text-[17px] leading-tight font-semibold", toGo === 0 ? "text-tertiary" : "text-ink")}>{status}</p>
          <ol aria-label="Applications sent each day this week" className="grid grid-cols-7 gap-1">
            {days.map((d, i) => (
              <li key={d.date} className="flex flex-col items-center gap-1">
                <span
                  aria-label={`${DAY[i]}: ${d.ahead ? "still to come" : `${d.sent} sent`}`}
                  title={`${DAY[i]}: ${d.ahead ? "still to come" : `${d.sent} sent`}`}
                  className={cx(
                    "flex aspect-square w-full max-w-7 min-w-5 items-center justify-center rounded-full text-caption font-semibold",
                    d.sent > 0 ? "bg-tertiary text-tertiary-ink" : d.ahead ? "border border-dashed border-ink/15" : "bg-ink/[0.06]",
                    d.today && "ring-2 ring-tertiary-vivid/50 ring-offset-2 ring-offset-white/60",
                  )}
                >
                  {d.sent > 1 ? d.sent : null}
                </span>
                <span aria-hidden className={cx("text-caption leading-none", d.today ? "font-semibold text-ink" : "text-ink-3")}>
                  {DAY[i].slice(0, 1)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </BoardCard>
  );
}
