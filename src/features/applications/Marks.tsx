"use client";
// The small marks a row shows instead of sentences (lib/core pipeline.mjs computes what they say):
//   WaitClock  how long it has waited, on a bar that ends at the user's own line; past the line, words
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

/** The whole story of a clock, for its title and for screen readers. */
const CLOCK_WORDS: Record<Clock["kind"], (c: Clock) => string> = {
  reply: (c) =>
    c.late
      ? `No reply for ${days(c.days)}. That is past your ${c.limit}-day line, so it is probably a no.`
      : `${days(c.days)} with no reply. At ${c.limit} days it is probably a no (you can change this in Settings).`,
  result: (c) =>
    c.late
      ? `${days(c.days)} since the interview: time to ask how it went.`
      : `${days(c.days)} since the interview. At ${c.limit} days, it is time to ask how it went.`,
  closes: (c) => (c.days === 0 ? "The job post closes today" : `The job post closes in ${days(c.days)}`),
  draft: (c) =>
    c.late
      ? `CV made ${days(c.days)} ago and not sent yet: send it or drop it.`
      : `CV made ${days(c.days)} ago. At ${c.limit} days, send it or drop it.`,
};

/** What a clock past its line says instead of a bar. */
const LATE_WORDS: Record<"reply" | "result" | "draft", (n: number) => string> = {
  reply: (n) => `No reply for ${days(n)}`,
  result: (n) => `${days(n)} since the interview`,
  draft: (n) => `${days(n)} unsent`,
};

/**
 * A wait as a bar that fills up to one line, the user's own: the no-reply line (Settings), the day
 * Home asks how an interview went, the day a draft should be sent or dropped. The label reads
 * "22 of 45 days". Past the line there is no bar, just words ("No reply for 48 days"); a reply past it
 * stays grey (it has gone cold), anything else turns caution amber. A closing post counts down
 * instead: its bar fills as the last day nears, and its label turns amber two days before.
 * `barClassName` applies to the bar only (a fixed width there would cut the words off).
 */
export function WaitClock({ clock, tone, className, barClassName }: { clock: Clock; tone: Tone; className?: string; barClassName?: string }) {
  const words = CLOCK_WORDS[clock.kind](clock);
  if (clock.late && clock.kind !== "closes") {
    // The short words for the eye, the whole sentence for screen readers (read once, not twice).
    return (
      <span title={words} className={cx("iv-num block min-w-0 truncate text-caption font-medium", clock.kind === "reply" ? "text-ink-2" : "text-caution", className)}>
        <span aria-hidden>{LATE_WORDS[clock.kind](clock.days)}</span>
        <span className="sr-only">{words}</span>
      </span>
    );
  }
  const countdown = clock.kind === "closes";
  // Full means "now": the line reached, or the post's last day.
  const share = Math.max(0.04, Math.min(1, countdown ? 1 - clock.days / clock.limit : clock.days / clock.limit));
  return (
    <span role="img" aria-label={words} title={words} className={cx("flex min-w-0 items-center gap-2", className, barClassName)}>
      <span aria-hidden className={cx("relative h-1.5 w-full min-w-12 max-w-36 flex-1 overflow-hidden rounded-full", TONES[tone].soft)}>
        <span className={cx("absolute inset-y-0 left-0 rounded-full", TONES[tone].mark)} style={{ width: `${share * 100}%` }} />
      </span>
      <span aria-hidden className={cx("iv-num shrink-0 text-caption font-semibold", clock.late ? "text-caution" : "text-ink-2")}>
        {countdown ? (clock.days === 0 ? "Closes today" : `${days(clock.days)} left`) : `${clock.days} of ${clock.limit} days`}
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
