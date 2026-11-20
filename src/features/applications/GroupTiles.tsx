"use client";
// The filter of /applications as tiles, like Home's: All and the five status groups, each with its
// count, who is in it (a stack of logos) and one headline (the next interview, the longest wait for a
// result, how many to follow up). Pressing a tile shows that group; pressing it again shows all.
import { Layers } from "lucide-react";
import { formatDay, type GroupHints, type StatusGroupId } from "../../../lib/core";
import { CompanyMark, TONES, cx, glassClass, type Tone } from "@/ui";
import { GROUP_LOOK } from "./look";
import type { AppItem, Show } from "./model";

const SHOWN_LOGOS = 3;

/** The tile's one-line headline, from lib/core's group hints. */
function hintOf(id: StatusGroupId, h: GroupHints, today: string): string | null {
  switch (id) {
    case "interviews":
      if (h.interviews.next) {
        const n = h.interviews.next.inDays;
        return n === 0 ? "Next: today" : n === 1 ? "Next: tomorrow" : `Next: ${formatDay(h.interviews.next.on)}`;
      }
      return h.interviews.offers ? `${h.interviews.offers} ${h.interviews.offers === 1 ? "offer" : "offers"}` : "None booked";
    case "result":
      return h.result.longestDays === null ? null : `Longest: ${h.result.longestDays} ${h.result.longestDays === 1 ? "day" : "days"}`;
    case "waiting":
      if (h.waiting.nudge) return `${h.waiting.nudge} to follow up`;
      return h.waiting.likelyClosed ? `${h.waiting.likelyClosed} probably closed` : null;
    case "not_sent":
      return h.not_sent.closingSoon ? `${h.not_sent.closingSoon} closing soon` : null;
    case "closed":
      return h.closed.reachedInterview ? `${h.closed.reachedInterview} reached an interview` : null;
  }
  void today;
  return null;
}

type Tile = { value: Show; label: string; count: number; tone: Tone | null; icon: typeof Layers; people: AppItem[]; hint: string | null };

export function GroupTiles({
  groups,
  counts,
  hints,
  items,
  today,
  value,
  onChange,
}: {
  groups: ReadonlyArray<{ id: StatusGroupId; short: string; label: string }>;
  counts: Record<Show, number>;
  hints: GroupHints;
  items: AppItem[];
  today: string;
  value: Show;
  onChange: (show: Show) => void;
}) {
  const tiles: Tile[] = [
    { value: "all", label: "All", count: counts.all, tone: "primary", icon: Layers, people: [], hint: null },
    ...groups.map((g) => ({
      value: g.id as Show,
      label: g.short,
      count: counts[g.id],
      tone: GROUP_LOOK[g.id].tone,
      icon: GROUP_LOOK[g.id].icon,
      people: items.filter((it) => it.group === g.id),
      hint: hintOf(g.id, hints, today),
    })),
  ];
  return (
    <div role="group" aria-label="Show" className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:grid-cols-6">
      {tiles.map((t) => {
        const on = value === t.value;
        const Icon = t.icon;
        const shown = t.people.slice(0, SHOWN_LOGOS);
        const rest = t.count - shown.length;
        const tone = t.tone ? TONES[t.tone] : null;
        return (
          <button
            key={t.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on && t.value !== "all" ? "all" : t.value)}
            className={cx(
              glassClass("glass"),
              "group relative flex min-h-[92px] cursor-pointer flex-col items-start overflow-hidden p-3 text-left sm:min-h-[132px] sm:p-4",
              "transition-[translate,box-shadow,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:bg-white/75 motion-reduce:hover:translate-y-0",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              on && cx("bg-white/85 ring-2", tone?.ring ?? "ring-ink/30"),
            )}
          >
            {/* A wash of the group's colour in the corner, brighter when chosen. */}
            <span
              aria-hidden
              className={cx("pointer-events-none absolute -top-10 -right-10 size-28 rounded-full blur-2xl transition-opacity duration-300", on ? "opacity-100" : "opacity-60 group-hover:opacity-90")}
              style={{ background: tone?.css.soft ?? "rgba(15,23,42,0.06)" }}
            />
            <span className="relative flex w-full items-center justify-between gap-2">
              <span aria-hidden className={cx("flex size-7 shrink-0 items-center justify-center rounded-[9px]", tone?.chip ?? "bg-ink/[0.06] text-ink-2")}>
                <Icon size={15} strokeWidth={2.25} />
              </span>
              <span className="text-[26px] leading-none font-semibold tracking-[-0.03em] text-ink sm:text-[32px]">{t.count}</span>
            </span>
            <span className={cx("relative mt-auto pt-2 text-caption leading-tight font-medium sm:text-small", on ? "text-ink" : "text-ink-2")}>{t.label}</span>
            {t.value !== "all" ? (
              <span aria-hidden className="relative mt-2 hidden h-6 items-center sm:flex">
                {shown.map((m, i) => (
                  <span key={m.id} className={cx("rounded-[8px] ring-2 ring-white", i > 0 && "-ml-1.5")} style={{ zIndex: SHOWN_LOGOS - i }}>
                    <CompanyMark name={m.company} logoUrl={m.logoUrl} size={24} />
                  </span>
                ))}
                {rest > 0 && shown.length ? (
                  <span className="-ml-1.5 flex h-6 min-w-6 items-center justify-center rounded-[8px] bg-white px-1 text-caption text-ink-2 ring-2 ring-white">+{rest}</span>
                ) : null}
              </span>
            ) : (
              <span aria-hidden className="mt-2 hidden h-6 sm:block" />
            )}
            {t.hint ? <span className="relative mt-1.5 hidden truncate text-caption text-ink-3 sm:block">{t.hint}</span> : <span className="mt-1.5 hidden h-[18px] sm:block" />}
          </button>
        );
      })}
    </div>
  );
}
