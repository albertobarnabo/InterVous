"use client";
// "Coming up": the interviews booked in the next three weeks, as a date column and the company, and
// under them the interviews whose answer has not come yet.
import { CalendarClock, Hourglass } from "lucide-react";
import Link from "next/link";
import { appPath, type Board } from "../../../../lib/core";
import { CompanyMark, cx } from "@/ui";
import { BoardCard, CountPill } from "./BoardCard";
import type { AppMark } from "./StatusTiles";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { day: d, month: MONTH[m - 1], weekday: WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

const when = (n: number) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`);
const ago = (n: number) => (n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

const rowLink =
  "group -mx-2 flex cursor-pointer items-center gap-3 rounded-[14px] px-2 py-2 transition-colors hover:bg-white/60 focus-visible:outline-2 focus-visible:outline-secondary";

export function ComingUp({
  upcoming,
  more,
  awaiting,
  marks,
  className,
}: {
  upcoming: Board["upcoming"];
  more: number;
  awaiting: Board["awaiting"];
  marks: (id: number) => AppMark | null;
  className?: string;
}) {
  const nothing = upcoming.length === 0 && awaiting.length === 0;
  return (
    <BoardCard
      id="coming-up"
      title="Coming up"
      icon={CalendarClock}
      tone="secondary"
      className={className}
      aside={upcoming.length ? <CountPill tone="secondary">{upcoming.length + more} booked</CountPill> : null}
    >
      {nothing ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
          <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-ink/[0.05] text-ink-3">
            <CalendarClock size={22} strokeWidth={1.75} />
          </span>
          <p className="text-small text-ink-2">No interviews booked.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {upcoming.length ? (
            <ol aria-label="Interviews booked" className="flex flex-col">
              {upcoming.map((u) => {
                const p = parts(u.on);
                const mark = marks(u.id);
                return (
                  <li key={`${u.id}-${u.on}-${u.label}`}>
                    <Link href={appPath({ id: u.id, slug: u.slug })} className={rowLink}>
                      <span
                        className={cx(
                          "flex w-12 shrink-0 flex-col items-center rounded-[12px] py-1.5 leading-none",
                          u.inDays <= 2 ? "bg-secondary text-secondary-ink shadow-[0_6px_16px_rgba(75,75,196,0.28)]" : "bg-white/80 text-ink shadow-[0_0_0_0.5px_rgba(15,23,42,0.1)]",
                        )}
                      >
                        <span className={cx("text-caption", u.inDays <= 2 ? "text-secondary-ink/90" : "text-ink-2")}>{p.weekday}</span>
                        <span className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em]">{p.day}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          {mark ? <CompanyMark name={mark.name} logoUrl={mark.logoUrl} size={20} /> : null}
                          <span className="truncate text-small font-semibold text-ink">{u.company}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-caption text-ink-2">
                          {u.label} · {when(u.inDays)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : null}
          {more > 0 ? <p className="text-caption text-ink-3">{more === 1 ? "1 more later on." : `${more} more later on.`}</p> : null}
          {awaiting.length ? (
            <div className="flex flex-col gap-1.5 border-t border-ink/[0.07] pt-3">
              <p className="flex items-center gap-1.5 text-caption text-ink-2">
                <Hourglass aria-hidden size={13} strokeWidth={2} />
                Waiting for an answer
              </p>
              <ul className="flex flex-col">
                {awaiting.map((a) => {
                  const mark = marks(a.id);
                  return (
                    <li key={a.id}>
                      <Link href={appPath({ id: a.id, slug: a.slug })} className={cx(rowLink, "py-1.5")}>
                        {mark ? <CompanyMark name={mark.name} logoUrl={mark.logoUrl} size={24} /> : null}
                        <span className="min-w-0 flex-1 truncate text-small text-ink">{a.company}</span>
                        <span className="shrink-0 text-caption text-ink-3">Interview {ago(a.days)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </BoardCard>
  );
}
