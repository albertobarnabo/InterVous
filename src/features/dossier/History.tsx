"use client";

import {
  ArrowRightLeft,
  Ban,
  CalendarCheck,
  CalendarClock,
  CircleX,
  ClipboardList,
  FileText,
  Forward,
  History as HistoryIcon,
  Lock,
  MailCheck,
  MessageSquareReply,
  Send,
  StickyNote,
  Trash2,
  Trophy,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { deleteEvent, type JobEvent } from "../../../lib/data";
import { ConfirmDialog, IconButton, Tag, cx, useToast } from "@/ui";
import { shortDate } from "./format";
import { Section, toneChip, type DossierTone } from "./glass";
import type { DossierModel } from "./model";
import { eventLine } from "./status";

// Each event's marker is in the colour of which way it went (see @/ui tone.ts): what the company
// sent back is secondary (indigo), what you sent is tertiary (orange), the offer is primary (teal),
// and closings, notes and status changes stay plain ink.
const MARK: Record<string, { icon: LucideIcon; tone: DossierTone }> = {
  cv_built: { icon: FileText, tone: "tertiary" },
  applied: { icon: Send, tone: "tertiary" },
  follow_up_sent: { icon: Forward, tone: "tertiary" },
  auto_ack: { icon: MailCheck, tone: "secondary" },
  reply: { icon: MessageSquareReply, tone: "secondary" },
  assessment: { icon: ClipboardList, tone: "secondary" },
  interview_scheduled: { icon: CalendarClock, tone: "secondary" },
  interview_done: { icon: CalendarCheck, tone: "secondary" },
  offer: { icon: Trophy, tone: "primary" },
  rejection: { icon: CircleX, tone: "neutral" },
  withdrawn: { icon: Undo2, tone: "neutral" },
  skipped: { icon: Ban, tone: "neutral" },
  posting_closed: { icon: Lock, tone: "neutral" },
  phase_change: { icon: ArrowRightLeft, tone: "neutral" },
  note: { icon: StickyNote, tone: "neutral" },
};

/** The marker of an event: by its kind, else by its direction (in, out, or your own). */
function mark(e: Pick<JobEvent, "kind" | "direction">): { icon: LucideIcon; tone: DossierTone } {
  return MARK[e.kind] ?? { icon: StickyNote, tone: e.direction === "in" ? "secondary" : e.direction === "out" ? "tertiary" : "neutral" };
}

/** A booked event that has not happened yet: a white marker ringed in its colour. */
const UPCOMING: Record<DossierTone, string> = {
  primary: "bg-white text-accent ring-1 ring-accent-vivid/60",
  secondary: "bg-white text-secondary ring-1 ring-secondary-vivid/60",
  tertiary: "bg-white text-tertiary ring-1 ring-tertiary-vivid/60",
  neutral: "bg-white text-ink-2 ring-1 ring-ink/20",
};

/** "History": what happened with this application, newest first, one dated line each. */
export function History({ model }: { model: DossierModel }) {
  const { today } = model;
  const toast = useToast();
  const [confirm, setConfirm] = useState<JobEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const events = [...model.dossier.events].reverse();

  return (
    <Section id="history" title="History" icon={HistoryIcon} tone="secondary">
      {events.length === 0 ? (
        <p className="text-[16px] text-ink-2">Nothing yet. Use “What happened?” above when something changes.</p>
      ) : (
        <ol className="flex flex-col">
          {events.map((e, i) => {
            const { label, detail } = eventLine(e);
            const upcoming = e.occurred_on > today;
            const { icon: Icon, tone } = mark(e);
            const date = shortDate(e.occurred_on, today);
            return (
              <li
                key={e.id}
                className="group grid grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-x-3 py-3 sm:grid-cols-[72px_24px_minmax(0,1fr)_auto]"
              >
                <span className="hidden pt-px text-[14px] leading-6 text-ink-2 tabular-nums sm:block">{date}</span>
                <span className="relative flex justify-center self-stretch">
                  <span aria-hidden className={cx("flex size-6 items-center justify-center rounded-full", upcoming ? UPCOMING[tone] : toneChip(tone))}>
                    <Icon size={13} strokeWidth={2.25} />
                  </span>
                  {/* The rail to the next (older) event, with a little air around both markers. */}
                  {i < events.length - 1 ? <span aria-hidden className="absolute top-7 -bottom-5 left-1/2 w-px -translate-x-1/2 rounded-full bg-ink/10" /> : null}
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] leading-6 text-ink-2 tabular-nums sm:hidden">{date}</p>
                  <p className="text-[16px] leading-6 text-ink">
                    {label}
                    {upcoming ? (
                      <Tag tone="secondary" className="ml-2 h-5 px-2">
                        Upcoming
                      </Tag>
                    ) : null}
                  </p>
                  {detail ? <p className="mt-0.5 text-[15px] leading-6 text-ink-2">{detail}</p> : null}
                  {e.body ? <p className="mt-0.5 max-w-[68ch] text-[15px] leading-6 whitespace-pre-line text-ink-2">{e.body}</p> : null}
                </div>
                <IconButton
                  label={`Remove “${label}” from the history`}
                  icon={Trash2}
                  size="sm"
                  onClick={() => setConfirm(e)}
                  className="-my-1 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                />
              </li>
            );
          })}
        </ol>
      )}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Remove this from the history?"
        body={confirm ? `${eventLine(confirm).label}, ${shortDate(confirm.occurred_on, today)}. The status stays as it is.` : null}
        confirmLabel="Remove"
        loading={busy}
        onConfirm={async () => {
          if (!confirm) return;
          setBusy(true);
          try {
            await deleteEvent(confirm.id);
            toast.show({ text: "Removed from the history." });
            setConfirm(null);
          } catch (err) {
            toast.show({ kind: "error", text: err instanceof Error ? err.message : "It was not removed. Try again." });
          } finally {
            setBusy(false);
          }
        }}
      />
    </Section>
  );
}
