"use client";
// One row of /applications: logo, company and role, then marks instead of sentences (look.ts and
// Marks.tsx): the next interview as a date leaf, the rounds as dots, the wait as a bar that fills up
// to your own line. Then at most one next step (Prepare, Close as no reply) and ONE button
// (Mark as sent / How did it go? / Update). The whole row opens the application page; the buttons sit
// above the row's link; delete shows on hover or focus (always on touch).
// The row lays itself out by the width of its card (container queries): marks in their own column
// when the card is wide, under the name when it is narrow (two groups side by side, phones).
import { CalendarCheck, Hourglass, MessageSquareReply, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import { Button, ButtonLink, CompanyMark, IconButton, StatusPill, Tag, cx } from "@/ui";
import { DateLeaf, RoundDots, WaitClock } from "./Marks";
import type { AppItem } from "./model";

export type RowHandlers = {
  onMarkSent: (item: AppItem) => void;
  onUpdate: (item: AppItem) => void;
  onDelete: (item: AppItem) => void;
  /** Close it as no reply (with Undo). */
  onNoReply: (item: AppItem) => void;
};

const label = (item: AppItem) => `${item.company}, ${item.role}`;

/** The row's main button: what to tell InterVous next. Offers and closed rows have none (the row opens). */
function MainButton({ item, h }: { item: AppItem; h: RowHandlers }) {
  if (item.phase === "draft") {
    return (
      <Button size="sm" variant="primary" onClick={() => h.onMarkSent(item)} aria-label={`Mark as sent: ${label(item)}`}>
        Mark as sent
      </Button>
    );
  }
  if (item.group === "result") {
    return (
      <Button size="sm" icon={MessageSquareReply} onClick={() => h.onUpdate(item)} aria-label={`How did it go: ${label(item)}`} className="[&>svg]:text-secondary">
        How did it go?
      </Button>
    );
  }
  if (item.action === "update") {
    return (
      <Button size="sm" icon={MessageSquareReply} onClick={() => h.onUpdate(item)} aria-label={`Update: ${label(item)}`} className="[&>svg]:text-secondary">
        Update
      </Button>
    );
  }
  return null;
}

/** The one next step, when there is one (lib/core nextStepOf). */
function NextStep({ item, h }: { item: AppItem; h: RowHandlers }) {
  switch (item.next) {
    case "prepare":
      return (
        <ButtonLink size="sm" variant="quiet" href={item.href} icon={CalendarCheck} aria-label={`Prepare for the interview: ${label(item)}`} className="text-accent">
          Prepare
        </ButtonLink>
      );
    case "mark_no_reply":
      return (
        <Button size="sm" variant="quiet" icon={Hourglass} onClick={() => h.onNoReply(item)} aria-label={`Close as no reply: ${label(item)}`} className="text-ink-2">
          Close as no reply
        </Button>
      );
    default:
      return null;
  }
}

/** What the row shows instead of a sentence, by its group. */
function RowMarks({ item }: { item: AppItem }) {
  const d = item.d;
  switch (item.group) {
    case "interviews": {
      if (item.phase === "offer") {
        return (
          <span className="flex items-center gap-2">
            <StatusPill status="offer" size="sm" />
            <Trophy aria-hidden size={15} strokeWidth={2.25} className="text-accent" />
            <RoundDots rounds={item.rounds} />
          </span>
        );
      }
      const next = item.rounds.find((r) => r.state !== "done") ?? null;
      return (
        <span className="flex min-w-0 items-center gap-3">
          {d.nextInterviewOn && item.nextInDays !== null ? <DateLeaf on={d.nextInterviewOn} inDays={item.nextInDays} /> : null}
          <span className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-small font-medium text-secondary">{next ? next.label : "Interviewing"}</span>
            <span className="flex items-center gap-2">
              <RoundDots rounds={item.rounds} />
              {item.nextInDays !== null ? (
                <span className="truncate text-caption text-ink-2">{item.nextInDays === 0 ? "Today" : item.nextInDays === 1 ? "Tomorrow" : `In ${item.nextInDays} days`}</span>
              ) : item.detail ? (
                <span className="truncate text-caption text-ink-2">{item.detail}</span>
              ) : null}
            </span>
          </span>
        </span>
      );
    }
    case "result":
      return (
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="flex items-center gap-2">
            <RoundDots rounds={item.rounds} end="awaiting" />
            <span className="truncate text-caption text-ink-2">{item.rounds.at(-1)?.label ?? "Interview"} done</span>
          </span>
          {item.clock ? <WaitClock clock={item.clock} tone="secondary" /> : null}
        </span>
      );
    case "waiting":
      return (
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {item.phase === "screening" ? (
              <Tag tone="secondary" className="h-5">
                <MessageSquareReply aria-hidden size={12} strokeWidth={2.25} />
                Replied
              </Tag>
            ) : null}
            {item.d.statusUnconfirmed ? (
              <Tag tone="caution" className="h-5" title="InterVous is not sure this was sent">
                Unconfirmed
              </Tag>
            ) : null}
            {/* A gone post makes a long silence a no sooner (lib/core likelyNoReply): it explains "Close as no reply" on a bar not yet full. */}
            {d.app.posting_live === false ? (
              <Tag className="h-5" title="The job post has been taken down">
                Post gone
              </Tag>
            ) : null}
            {!item.clock && item.detail ? <span className="text-caption text-ink-2">{item.detail}</span> : null}
          </span>
          {item.clock ? <WaitClock clock={item.clock} tone="tertiary" /> : null}
        </span>
      );
    case "not_sent":
      return (
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-1.5">
            {d.app.posting_live === false ? <Tag className="h-5">Post gone</Tag> : null}
            {item.clock?.kind === "draft" && d.cvBuiltOn ? <span className="text-caption text-ink-2">{item.detail}</span> : null}
          </span>
          {item.clock ? <WaitClock clock={item.clock} tone="tertiary" /> : null}
        </span>
      );
    default:
      return (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill status={item.phase} size="sm" />
          {item.detail ? <span className="truncate text-caption text-ink-2">{item.detail}</span> : null}
        </span>
      );
  }
}

export function AppRow({ item, h }: { item: AppItem; h: RowHandlers }) {
  const where = item.location ? ` · ${item.location}` : "";
  const remove = (
    <IconButton
      label={`Delete: ${label(item)}`}
      icon={Trash2}
      size="sm"
      onClick={() => h.onDelete(item)}
      className="text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger focus-visible:opacity-100 pointer-coarse:opacity-100"
    />
  );
  return (
    <div
      className={cx(
        "group relative grid items-center gap-x-4 gap-y-2.5 px-4 py-3.5 transition-colors duration-150 sm:px-5",
        // narrow card: name, marks, then the buttons on their own line · medium: buttons beside the name ·
        // wide: marks in their own column · wider still: the buttons' column has one width on every row
        // (the widest strip, "Close as no reply" + Update + delete), so the bars line up down the card
        "grid-cols-[40px_minmax(0,1fr)] @lg:grid-cols-[40px_minmax(0,1fr)_auto] @3xl:grid-cols-[40px_minmax(0,1.15fr)_minmax(0,1fr)_auto]",
        "@4xl:grid-cols-[40px_minmax(0,1.15fr)_minmax(0,1fr)_19.5rem]",
        "hover:bg-white/45 has-[a[data-row-link]:focus-visible]:bg-white/60",
        "has-[a[data-row-link]:focus-visible]:shadow-[inset_0_0_0_2px_var(--accent)]",
      )}
    >
      <span className="row-span-2 block self-start @3xl:row-span-1 @3xl:self-center">
        <CompanyMark name={item.company} logoUrl={item.logoUrl} size={40} />
      </span>

      <div className="min-w-0">
        <Link
          href={item.href}
          data-row-link
          data-item-link={item.id}
          className="block min-w-0 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
        >
          <span className="block truncate text-body font-semibold text-ink">{item.company}</span>
          <span className="line-clamp-2 text-small text-ink-2 @3xl:line-clamp-1">
            {item.role}
            <span className="hidden @5xl:inline">{where}</span>
          </span>
        </Link>
      </div>

      {/* The marks: under the name in a narrow card, their own column in a wide one. */}
      <div className="col-start-2 row-start-2 min-w-0 @lg:col-end-4 @3xl:col-start-3 @3xl:col-end-4 @3xl:row-start-1">
        <RowMarks item={item} />
      </div>

      {/* Medium and wide cards: the buttons beside the name (the next step joins them when wide). */}
      <div className="pointer-events-none relative z-10 hidden items-center justify-end gap-1 self-start @lg:col-start-3 @lg:row-start-1 @lg:flex @3xl:col-start-4 @3xl:self-center [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <span className="hidden @3xl:inline-flex">
          <NextStep item={item} h={h} />
        </span>
        <MainButton item={item} h={h} />
        {remove}
      </div>

      {/* Narrow cards: every button on a line of its own; medium cards: the next step under the marks. */}
      {/* Above the row's link for its buttons only: the empty part of the strip still opens the row. */}
      <div className="pointer-events-none relative z-10 col-start-2 row-start-3 flex flex-wrap items-center gap-1 @lg:col-end-4 @3xl:hidden [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <NextStep item={item} h={h} />
        <span className="contents @lg:hidden">
          <MainButton item={item} h={h} />
          <span className="ml-auto">{remove}</span>
        </span>
      </div>
    </div>
  );
}
