"use client";
// A company's applications as dots instead of the sentence "3 applications · 1 waiting for a reply":
// one dot each, best standing first, in the colour of its standing (the same colours as the Standing
// list of the filter rail, so the rail is the legend). Not sent yet is a hollow ring: nothing has gone
// out. The sentence stays, as the label screen readers hear and the hover title.
import { COMPANY_STANDINGS, standingOf, standingRank, type Derived } from "../../../../../lib/core";
import { cx, phaseVars } from "@/ui";
import { summaryLine } from "../_lib/match";

/** Dots drawn before "+n". */
const SHOWN = 5;

const PHASE_OF = new Map(COMPANY_STANDINGS.map((s) => [s.id, s.phase]));

export type AppDotsProps = {
  /** The company's applications (AppItem.d fits). */
  apps: ReadonlyArray<Pick<Derived, "id" | "phase" | "awaitingResult">>;
  className?: string;
};

export function AppDots({ apps, className }: AppDotsProps) {
  if (!apps.length) {
    return (
      <span className={cx("text-caption text-ink-3", className)}>
        <span aria-hidden>–</span>
        <span className="sr-only">No applications yet</span>
      </span>
    );
  }
  const ordered = apps
    .map((d) => ({ id: Number(d.id), standing: standingOf(d) }))
    .sort((a, b) => standingRank(a.standing) - standingRank(b.standing) || b.id - a.id);
  const shown = ordered.slice(0, SHOWN);
  const more = ordered.length - shown.length;
  const words = summaryLine([...apps]);
  return (
    <span role="img" aria-label={words} title={words} className={cx("inline-flex shrink-0 items-center gap-1", className)}>
      {shown.map((d) => {
        const color = phaseVars(PHASE_OF.get(d.standing) ?? "draft").fg;
        return (
          <span
            key={d.id}
            aria-hidden
            className="block size-2.5 rounded-full"
            style={d.standing === "not_sent" ? { boxShadow: `inset 0 0 0 2px ${color}` } : { background: color }}
          />
        );
      })}
      {more > 0 ? (
        <span aria-hidden className="iv-num ml-0.5 text-caption text-ink-2">
          +{more}
        </span>
      ) : null}
    </span>
  );
}
