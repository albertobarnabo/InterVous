"use client";
// One company in the list, as marks instead of sentences: a checkbox, the logo (with a badge to add one
// when it is missing), the name and careers site, two tags and "+n", then its applications as dots, the
// next interview as a date leaf and the status of the application that leads.
// The name is the row's button: its ::after covers the whole row, so a click anywhere opens the company.
// The checkbox, the tags and the logo badge sit above it (relative z-10), side by side with it, never
// inside it. The row lays itself out by the width of the list card (container query at 720px): its
// own columns when wide, the marks under the name when narrow (phones, tablets with the rail open).
// Keyboard: the list is one Tab stop (roving tabindex). Only the active row's controls are tabbable;
// ↑/↓ move between rows (CompaniesView handles the keys).
import { Briefcase, ImagePlus, Plus } from "lucide-react";
import { daysBetween, formatDay } from "../../../../../lib/core";
import type { AppItem } from "@/features/applications/model";
import { DateLeaf } from "@/features/applications/Marks";
import { Chip, CompanyMark, StatusPill, Tag, WAITING_FOR_RESULT, cx } from "@/ui";
import { displayUrl, type CompanyWithTags } from "../_lib/companies";
import type { CompanyRowModel } from "../../../../../lib/core";
import { AppDots } from "./AppDots";
import { TagPicker } from "./TagPicker";

/** Tags drawn on a row before "+n". */
const TAGS_SHOWN = 2;

export type CompanyRowData = CompanyRowModel & { company: CompanyWithTags; items: AppItem[] };

export type CompanyRowProps = {
  row: CompanyRowData;
  today: string | null;
  /** The tags the filter rail has on, so a tag chip shows pressed when it is filtering. */
  activeTags: ReadonlySet<string>;
  selected: boolean;
  /** Checkboxes show (always on wide screens; on phones once Select is on). */
  selecting: boolean;
  /** This row holds the list's one Tab stop. */
  tabbable: boolean;
  onOpen: (c: CompanyWithTags) => void;
  onSelect: (c: CompanyWithTags, on: boolean) => void;
  onToggleTag: (tagId: string) => void;
  onAddLogo: (c: CompanyWithTags) => void;
  onFocusRow: (id: string) => void;
};

export function CompanyRow({ row, today, activeTags, selected, selecting, tabbable, onOpen, onSelect, onToggleTag, onAddLogo, onFocusRow }: CompanyRowProps) {
  const c = row.company;
  const r = row.record;
  const tab = tabbable ? 0 : -1;
  const careers = displayUrl(c.website);
  const shownTags = row.tags.slice(0, TAGS_SHOWN);
  const moreTags = row.tags.slice(TAGS_SHOWN);
  const leadIn = r.nextInterviewOn && today ? daysBetween(today, r.nextInterviewOn) : null;
  const assigned = new Set(row.tags.map((t) => t.id));

  return (
    <li
      data-company-row={c.id}
      onFocus={() => onFocusRow(c.id)}
      className={cx(
        "group relative flex min-h-[60px] items-start gap-3 px-3 py-2.5 transition-colors duration-150 sm:px-4 @[720px]:items-center",
        selected ? "bg-accent-soft/60" : "hover:bg-white/45",
        "has-[button[data-row-open]:focus-visible]:bg-white/60 has-[button[data-row-open]:focus-visible]:shadow-[inset_0_0_0_2px_var(--accent)]",
      )}
    >
      <label
        className={cx(
          "relative z-10 -mx-1 size-8 shrink-0 cursor-pointer items-center justify-center self-center rounded-full pointer-coarse:size-11",
          selecting || selected ? "flex" : "hidden md:flex",
        )}
      >
        <input
          type="checkbox"
          checked={selected}
          onChange={(e) => onSelect(c, e.target.checked)}
          tabIndex={tab}
          aria-label={`Select ${c.name}`}
          className="size-[18px] cursor-pointer accent-accent"
        />
      </label>

      {c.logo_url ? (
        <CompanyMark key={c.logo_url} name={c.name} logoUrl={c.logo_url} size={40} className="shrink-0" />
      ) : (
        // No logo yet: the mark itself adds one (a badge says so), above the row's open button.
        <button
          type="button"
          onClick={() => onAddLogo(c)}
          tabIndex={tab}
          aria-label={`Add a logo for ${c.name}`}
          title="Add a logo"
          className="relative z-10 shrink-0 cursor-pointer rounded-[11px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <CompanyMark name={c.name} size={40} />
          <span
            aria-hidden
            className="absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full bg-white text-ink-2 shadow-[0_0_0_0.5px_rgba(15,23,42,0.16),0_1px_3px_rgba(15,23,42,0.14)]"
          >
            <ImagePlus size={12} strokeWidth={2.25} />
          </span>
        </button>
      )}

      <div
        className={cx(
          "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5",
          "@[720px]:grid-cols-[minmax(0,0.85fr)_minmax(0,1.3fr)_4.5rem_2.75rem_8.75rem] @[720px]:items-center",
        )}
      >
        <div className="col-start-1 row-start-1 min-w-0">
          <h3 className="truncate text-body leading-6 font-semibold text-ink">
            <button
              type="button"
              data-row-open={c.id}
              tabIndex={tab}
              onClick={() => onOpen(c)}
              className="cursor-pointer text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {c.name}
            </button>
          </h3>
          {careers ? (
            <p className="flex min-w-0 items-center gap-1.5 text-small leading-5 text-ink-2">
              {/* The careers site is where you send applications: its mark is in the tertiary colour. */}
              <Briefcase aria-hidden size={13} strokeWidth={2.25} className="shrink-0 text-tertiary" />
              <span className="sr-only">Careers website: </span>
              <span className="truncate">{careers}</span>
            </p>
          ) : null}
        </div>

        {/* The status of the application that leads (its best standing). */}
        <div className="col-start-2 row-start-1 justify-self-end @[720px]:col-start-5">
          {r.lead ? (
            r.standing === "result" ? (
              <StatusPill status="interviewing" label={WAITING_FOR_RESULT} size="sm" />
            ) : (
              <StatusPill status={r.lead.phase} size="sm" />
            )
          ) : (
            <span aria-hidden className="text-caption text-ink-3 @[720px]:pr-2">
              –
            </span>
          )}
        </div>

        {/* Dots and date leaf: a line of their own when narrow, two columns when wide. */}
        <div className="col-span-2 row-start-2 flex min-h-6 items-center gap-3 @[720px]:contents">
          <span className="flex items-center @[720px]:col-start-3 @[720px]:row-start-1">
            <AppDots apps={row.items.map((it) => it.d)} />
          </span>
          <span className="flex items-center @[720px]:col-start-4 @[720px]:row-start-1">
            {r.nextInterviewOn && leadIn !== null ? (
              <>
                <DateLeaf on={r.nextInterviewOn} inDays={leadIn} />
                <span className="sr-only">
                  Next interview {leadIn === 0 ? "today" : leadIn === 1 ? "tomorrow" : formatDay(r.nextInterviewOn)}
                </span>
              </>
            ) : null}
          </span>
        </div>

        {/* Tags: two, then "+n". A tag chip filters the list by that tag; "+ Tag" adds one. */}
        <div className="relative z-10 col-span-2 row-start-3 flex min-w-0 flex-wrap items-center gap-1.5 @[720px]:col-[2/3] @[720px]:row-start-1 @[720px]:-m-1 @[720px]:flex-nowrap @[720px]:overflow-hidden @[720px]:p-1">
          {shownTags.map((t) => (
            <Chip
              key={t.id}
              selected={activeTags.has(t.id)}
              tabIndex={tab}
              onClick={() => onToggleTag(t.id)}
              aria-label={activeTags.has(t.id) ? `Stop filtering by ${t.name}` : `Filter by ${t.name}`}
              className="h-7 max-w-[10rem] min-w-0 shrink px-2.5 pointer-coarse:min-h-9"
            >
              <span className="truncate">{t.name}</span>
            </Chip>
          ))}
          {moreTags.length ? (
            <Tag title={moreTags.map((t) => t.name).join(", ")} className="iv-num h-7 text-ink-2">
              +{moreTags.length}
              <span className="sr-only">: {moreTags.map((t) => t.name).join(", ")}</span>
            </Tag>
          ) : null}
          <TagPicker
            companyIds={[c.id]}
            assigned={assigned}
            label={`Tags of ${c.name}`}
            trigger={(open) => (
              <Chip
                data-tag-trigger
                tabIndex={tab}
                onClick={open}
                aria-label={`Tags for ${c.name}`}
                title="Add or remove tags (t)"
                className={cx(
                  "h-7 border border-dashed border-ink/25 bg-transparent px-2.5 text-ink-2 shadow-none hover:bg-white/80 pointer-coarse:min-h-9",
                  // Shown on hover or focus; always when the company has no tag, and always on touch.
                  row.tags.length ? "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" : null,
                  // In the wide row's tag column it keeps its place while hidden, so beside tags it is
                  // just the + (the word would take the room the tag names need).
                  row.tags.length ? "@[720px]:w-7 @[720px]:justify-center @[720px]:px-0" : null,
                )}
              >
                <Plus aria-hidden size={14} strokeWidth={2.25} />
                <span className={row.tags.length ? "@[720px]:hidden" : undefined}>Tag</span>
              </Chip>
            )}
          />
        </div>
      </div>
    </li>
  );
}
