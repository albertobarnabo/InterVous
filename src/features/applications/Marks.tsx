"use client";
// The small marks a row shows instead of sentences (lib/core pipeline.mjs computes what they say):
//   WaitClock  how long it has waited, on a bar with the user's own thresholds marked
//   RoundDots  one dot per interview round: done, today, booked
//   DateLeaf   the day of the next interview, as a calendar leaf
// Marks are drawn in the -vivid shades; every word stays in ink or a text-safe family colour.
import type { Clock, RoundMark } from "../../../lib/core";
import { TONES, cx, type Tone } from "@/ui";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dateParts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { day: d, month: MONTH[m - 1], weekday: WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

/** "17 days", in words, for screen readers and titles. */
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const CLOCK_WORDS: Record<Clock["kind"], (c: Clock) => string> = {
  reply: (c) => `${days(c.days)} since the last message${c.bucket === "likely_closed" ? ", probably closed" : c.bucket === "follow_up" ? ", time to follow up" : ""}`,
  result: (c) => `${days(c.days)} since the interview${c.late ? ", time to ask how it went" : ""}`,
  closes: (c) => (c.days === 0 ? "The post closes today" : `The post closes in ${days(c.days)}`),
  draft: (c) => `CV made ${days(c.days)} ago${c.late ? ", time to send it or drop it" : ""}`,
};

/**
 * A wait on a scale: the fill is how far it has gone, the ticks are the user's thresholds (follow-up,
 * no reply; or the day Home asks how an interview went), and the number is the days. Past the line, a
 * reply fades to grey (going cold); a result, a draft or a closing post keeps its colour and its
 * number turns caution amber.
 */
export function WaitClock({ clock, tone, className }: { clock: Clock; tone: Tone; className?: string }) {
  const countdown = clock.kind === "closes";
  const share = Math.max(0.04, Math.min(1, countdown ? 1 - clock.days / clock.max : clock.days / clock.max));
  const words = CLOCK_WORDS[clock.kind](clock);
  return (
    <span role="img" aria-label={words} title={words} className={cx("flex min-w-0 items-center gap-2", className)}>
      <span aria-hidden className={cx("relative h-1.5 w-full min-w-12 max-w-36 flex-1 rounded-full", TONES[tone].soft)}>
        {/* A reply past the no-reply line is going cold: it fades to grey. Other late waits keep their colour; the label warns. */}
        <span className={cx("absolute inset-y-0 left-0 rounded-full", clock.late && clock.kind === "reply" ? "bg-ink/25" : TONES[tone].mark)} style={{ width: `${share * 100}%` }} />
        {clock.ticks.map((t) => (
          <span key={t.at} className="absolute -top-1 h-3.5 w-px bg-ink/35" style={{ left: `${Math.min(100, (t.at / clock.max) * 100)}%` }} />
        ))}
      </span>
      <span aria-hidden className={cx("iv-num shrink-0 text-caption font-semibold", !clock.late ? "text-ink-2" : clock.kind === "reply" ? "text-ink-3" : "text-caution")}>
        {countdown ? (clock.days === 0 ? "today" : `${clock.days} d left`) : `${clock.days} d`}
      </span>
    </span>
  );
}

/** One dot per interview round, at most four and "+n": filled when done, ringed when booked. */
export function RoundDots({ rounds, end, className }: { rounds: RoundMark[]; end?: "awaiting"; className?: string }) {
  if (!rounds.length) return null;
  const shown = rounds.slice(-4);
  const hidden = rounds.length - shown.length;
  const words = `${rounds.length} interview ${rounds.length === 1 ? "round" : "rounds"}: ${rounds
    .map((r) => `${r.label} (${r.state === "done" ? "done" : r.state === "today" ? "today" : "booked"})`)
    .join(", ")}${end === "awaiting" ? "; waiting for the result" : ""}`;
  return (
    <span role="img" aria-label={words} title={words} className={cx("flex shrink-0 items-center gap-1", className)}>
      {hidden > 0 ? <span className="iv-num text-caption text-ink-3">+{hidden}</span> : null}
      {shown.map((r, i) => (
        <span
          key={`${r.on}-${i}`}
          aria-hidden
          className={cx(
            "block size-2.5 rounded-full",
            r.state === "done" && "bg-secondary-vivid",
            r.state === "today" && "bg-secondary-vivid ring-2 ring-secondary-vivid/30 motion-safe:animate-pulse",
            r.state === "booked" && "border-2 border-secondary-vivid",
          )}
        />
      ))}
      {end === "awaiting" ? <span aria-hidden className="ml-0.5 block h-px w-3 bg-ink/25" /> : null}
      {end === "awaiting" ? <span aria-hidden className="block size-2.5 rounded-full border-2 border-dashed border-ink/30" /> : null}
    </span>
  );
}

/** The day of the next interview: weekday over the day number; solid indigo two days ahead or less. */
export function DateLeaf({ on, inDays, className }: { on: string; inDays: number; className?: string }) {
  const p = dateParts(on);
  const soon = inDays <= 2;
  return (
    <span
      aria-hidden
      className={cx(
        "flex w-11 shrink-0 flex-col items-center rounded-[11px] py-1 leading-none",
        soon ? "bg-secondary text-secondary-ink shadow-[0_6px_16px_rgba(75,75,196,0.28)]" : "bg-white/85 text-ink shadow-[0_0_0_0.5px_rgba(15,23,42,0.12)]",
        className,
      )}
    >
      <span className={cx("text-caption", soon ? "text-secondary-ink/90" : "text-ink-2")}>{p.weekday}</span>
      <span className="mt-0.5 text-[18px] font-semibold tracking-[-0.02em]">{p.day}</span>
    </span>
  );
}

export { dateParts };
