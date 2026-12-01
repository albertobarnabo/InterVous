"use client";
// One company's applications as a timeline, newest first. Each node is one application: a dot in its
// status colour (a dashed orange ring while it is not sent: a draft is something you are about to
// send), the day it went out, the role, then the Applications list's marks in place of sentences:
// the status pill, a dot per interview round, the wait on its clock and the next interview's leaf
// (Marks.tsx). The whole node is one link to the application page, so nothing interactive nests.
import { ChevronRight, FilePen, FileText, Send, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { formatDay, formatShort } from "../../../../../lib/core";
import { StatusPill, TONES, WAITING_FOR_RESULT, cx, phaseVars, type Tone } from "@/ui";
import { DateLeaf, RoundDots, WaitClock } from "@/features/applications/Marks";
import type { AppItem } from "@/features/applications/model";

/** The newest first: by the day it was sent, else the CV's day, else the day it was added. */
export function byNewest(a: AppItem, b: AppItem): number {
  const da = a.d.appliedOn ?? a.d.cvBuiltOn ?? a.d.windowDate ?? "";
  const db = b.d.appliedOn ?? b.d.cvBuiltOn ?? b.d.windowDate ?? "";
  return da < db ? 1 : da > db ? -1 : b.id - a.id;
}

/** The node's first line: when it went out (or when its CV was made), with what you sent as the icon. */
function dateLine(it: AppItem, today: string): { icon: LucideIcon; text: string } {
  const d = it.d;
  if (d.appliedOn) return { icon: Send, text: `Sent ${formatShort(d.appliedOn, { today })}` };
  if (d.cvBuiltOn) return { icon: FileText, text: `CV made ${formatShort(d.cvBuiltOn, { today })}` };
  if (d.windowDate) return { icon: FilePen, text: `Added ${formatShort(d.windowDate, { today })}` };
  return { icon: FilePen, text: "No date recorded" };
}

/** A wait for their answer after an interview is the company's move (secondary); every other wait is on what you sent (tertiary). */
const clockTone = (it: AppItem): Tone => (it.group === "result" ? "secondary" : "tertiary");

const interviewWords = (on: string, inDays: number) =>
  inDays === 0 ? "Interview today" : inDays === 1 ? "Interview tomorrow" : `Interview ${formatDay(on)}`;

export function CompanyTimeline({ items, today }: { items: readonly AppItem[]; today: string }) {
  return (
    <ol className="mt-2 flex flex-col">
      {items.map((it, i) => {
        const draft = it.phase === "draft";
        const date = dateLine(it, today);
        const DateIcon = date.icon;
        const next = it.d.nextInterviewOn && it.nextInDays !== null ? { on: it.d.nextInterviewOn, inDays: it.nextInDays } : null;
        return (
          <li key={it.id} className="relative pl-6">
            {/* The rail runs from this node's centre to the next one's (the date line's middle, 19px down). */}
            {i < items.length - 1 ? <span aria-hidden className="absolute top-[19px] -bottom-[19px] left-[5px] w-px bg-ink/[0.12]" /> : null}
            <span
              aria-hidden
              className={cx(
                "absolute top-[13.5px] left-0 size-[11px] rounded-full",
                draft ? "border-2 border-dashed border-tertiary-vivid bg-white" : "shadow-[0_0_0_3px_rgba(255,255,255,0.9)]",
              )}
              style={draft ? undefined : { background: phaseVars(it.phase).fg }}
            />
            <Link
              href={it.href}
              className="group flex min-w-0 cursor-pointer items-start gap-3 rounded-[14px] px-2 py-2.5 transition-colors hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-caption text-ink-2">
                  <DateIcon aria-hidden size={13} strokeWidth={2.25} className={TONES.tertiary.text} />
                  {date.text}
                </span>
                <span className="mt-0.5 block truncate text-body font-medium text-ink">{it.role}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <StatusPill status={it.phase} label={it.awaiting ? WAITING_FOR_RESULT : undefined} size="sm" />
                  <RoundDots rounds={it.rounds} end={it.awaiting ? "awaiting" : undefined} />
                  {it.clock ? <WaitClock clock={it.clock} tone={clockTone(it)} barClassName="w-40 max-w-full" /> : null}
                  {/* Where a closed one stopped ("Technical interview"), or that the post is gone: plain words. */}
                  {(it.group === "closed" || it.detailKind === "post_gone") && it.detail ? (
                    <span className="text-caption text-ink-2">{it.detail}</span>
                  ) : null}
                </span>
              </span>
              {next ? (
                <>
                  <DateLeaf on={next.on} inDays={next.inDays} className="mt-0.5" />
                  {/* The leaf is drawn for the eye only; this says the same in words. */}
                  <span className="sr-only">{interviewWords(next.on, next.inDays)}</span>
                </>
              ) : null}
              <ChevronRight aria-hidden size={18} className="mt-3 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
