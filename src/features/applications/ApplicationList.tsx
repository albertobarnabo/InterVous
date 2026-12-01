"use client";
// The rows, in one glass card per status group ("All"), or one card for a single filter. The Closed
// group shows ten rows a page, with chips for why they closed ("Rejected at screening", "No reply").
// Each group heading has an icon chip in its colour family (look.ts): Interviews and Waiting for a
// result indigo (the next move is the company's), Waiting for a reply and Not sent orange (yours),
// Closed grey. On wide screens Interviews and Waiting for a result sit side by side. Each card is a
// size container, so its rows lay out by the card's width, not the window's.
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { Button, Chip, GlassCard, cx } from "@/ui";
import { AppRow, type RowHandlers } from "./AppRow";
import { GROUP_LOOK, chipClass } from "./look";
import { CLOSES_SOON_DAYS, OUTCOME_MISSING_DAYS } from "../../../lib/core";
import { closedView, type AppItem, type Group, type Page, type StatusGroupId } from "./model";

/** The Closed group's place in the URL: which reason it is filtered to, and the page. */
export type ClosedControls = { why: string; page: number; onChange: (patch: { why?: string; page?: number }) => void };

function Rows({ items, h }: { items: AppItem[]; h: RowHandlers }) {
  return (
    <GlassCard as="ul" padding="none" className="@container overflow-hidden divide-y divide-ink/[0.06]">
      {items.map((it) => (
        <li key={it.id} data-item-id={it.id}>
          <AppRow item={it} h={h} />
        </li>
      ))}
    </GlassCard>
  );
}

function Pager({ page, onGo }: { page: Page<AppItem>; onGo: (page: number) => void }) {
  return (
    <nav aria-label="Pages of closed applications" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
      <p aria-live="polite" className="iv-num text-small text-ink-2">
        {`${page.from}–${page.to} of ${page.total}`}
      </p>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" icon={ChevronLeft} disabled={page.page <= 1} onClick={() => onGo(page.page - 1)}>
          Previous
        </Button>
        <span className="iv-num px-1 text-small text-ink-2">
          <span className="font-semibold text-accent">{page.page}</span> / {page.pages}
        </span>
        <Button size="sm" variant="secondary" disabled={page.page >= page.pages} onClick={() => onGo(page.page + 1)}>
          {/* The label sits in a span of its own, so the arrow goes with it on one line. */}
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            Next
            <ChevronRight aria-hidden size={16} strokeWidth={2} className="-mr-1" />
          </span>
        </Button>
      </div>
    </nav>
  );
}

/** Closed rows: why they closed, as filter chips with counts, then ten rows a page. */
function ClosedRows({ items, h, controls }: { items: AppItem[]; h: RowHandlers; controls: ClosedControls }) {
  const region = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const { reasons, active, page } = closedView(items, controls.why, controls.page);

  const go = (next: number) => {
    controls.onChange({ page: next });
    // Back to the first row of the new page; focus follows, for the keyboard and screen readers.
    requestAnimationFrame(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      rows.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      region.current?.focus({ preventScroll: true });
    });
  };

  return (
    <div
      ref={region}
      tabIndex={-1}
      role="region"
      aria-label="Closed applications"
      className="flex flex-col gap-3 rounded-2xl outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
    >
      {reasons.length > 1 ? (
        <div role="group" aria-label="Why they closed" className="flex flex-wrap gap-1.5">
          <Chip selected={!active} onClick={() => controls.onChange({ why: "" })}>
            All <span className="iv-num opacity-75">{items.length}</span>
          </Chip>
          {/* Closed is neutral information: the reasons stay grey, like the Rejected and No reply choices. */}
          {reasons.map((r) => (
            <Chip key={r.id} selected={active === r.id} onClick={() => controls.onChange({ why: active === r.id ? "" : r.id })}>
              {r.label} <span className="iv-num opacity-75">{r.count}</span>
            </Chip>
          ))}
        </div>
      ) : null}
      <div ref={rows} className="scroll-mt-28">
        <Rows items={page.items} h={h} />
      </div>
      {page.pages > 1 ? <Pager page={page} onGo={go} /> : null}
    </div>
  );
}

/** The icon chip before a group's heading, as on Home's section titles. */
function GroupIcon({ id }: { id: StatusGroupId }) {
  const { icon: Icon, tone } = GROUP_LOOK[id];
  return (
    <span aria-hidden className={cx("flex size-8 shrink-0 items-center justify-center rounded-[10px]", chipClass(tone))}>
      <Icon size={16} strokeWidth={2.25} />
    </span>
  );
}

/** The settings a group's bars are measured against. */
type BarSettings = { no_reply_after_days: number; draft_stale_after_days: number };

/** What a group's bars mean, once in its heading rather than on every row, with the line's value. */
function Legend({ id, settings }: { id: StatusGroupId; settings: BarSettings }) {
  const text =
    id === "waiting"
      ? `Bars fill up over ${settings.no_reply_after_days} days with no reply. Past that, it is probably a no.`
      : id === "result"
        ? `Bars fill up over ${OUTCOME_MISSING_DAYS} days after the interview. Past that, ask how it went.`
        : id === "not_sent"
          ? `Bars fill up over ${settings.draft_stale_after_days} days after the CV. Past that, send it or drop it. A post closing within ${CLOSES_SOON_DAYS} days counts down instead.`
          : null;
  if (!text) return null;
  return (
    <p className="text-caption text-ink-3">
      {text}
      {id === "waiting" || id === "not_sent" ? (
        <>
          {" "}
          <Link
            href="/settings#reminders"
            aria-label={id === "waiting" ? "Change the no-reply line in Settings" : "Change the send-or-drop line in Settings"}
            className="cursor-pointer font-medium text-ink-2 underline decoration-ink/25 underline-offset-2 hover:text-ink hover:decoration-ink/50"
          >
            Change
          </Link>
        </>
      ) : null}
    </p>
  );
}

function GroupSection({ g, h, closed, settings }: { g: Group; h: RowHandlers; closed: ClosedControls; settings: BarSettings }) {
  return (
    <section aria-labelledby={`group-${g.id}`} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
        <h2 id={`group-${g.id}`} className="flex items-center gap-2.5 text-h3 text-ink">
          <GroupIcon id={g.id} />
          {g.label}
          <span className="iv-num text-small font-medium text-ink-3">{g.items.length}</span>
        </h2>
        <Legend id={g.id} settings={settings} />
      </div>
      {g.id === "closed" ? <ClosedRows items={g.items} h={h} controls={closed} /> : <Rows items={g.items} h={h} />}
    </section>
  );
}

export function ApplicationList({
  groups,
  grouped,
  h,
  closed,
  settings,
}: {
  groups: Group[];
  grouped: boolean;
  h: RowHandlers;
  closed: ClosedControls;
  settings: BarSettings;
}) {
  const shown = groups.filter((g) => g.items.length > 0);
  if (!grouped) {
    const only = shown.length === 1 ? shown[0] : null;
    return only?.id === "closed" ? <ClosedRows items={only.items} h={h} controls={closed} /> : <Rows items={shown.flatMap((g) => g.items)} h={h} />;
  }
  // Interviews and Waiting for a result side by side on wide screens: both are "after a real
  // conversation", and both are usually short. The longer lists keep the full width.
  const pair = shown.filter((g) => g.id === "interviews" || g.id === "result");
  const rest = shown.filter((g) => g.id !== "interviews" && g.id !== "result");
  return (
    <div className="flex flex-col gap-8">
      {pair.length ? (
        <div className={cx("grid grid-cols-1 gap-8 xl:gap-5", pair.length === 2 && "xl:grid-cols-2")}>
          {pair.map((g) => (
            <GroupSection key={g.id} g={g} h={h} closed={closed} settings={settings} />
          ))}
        </div>
      ) : null}
      {rest.map((g) => (
        <GroupSection key={g.id} g={g} h={h} closed={closed} settings={settings} />
      ))}
    </div>
  );
}
