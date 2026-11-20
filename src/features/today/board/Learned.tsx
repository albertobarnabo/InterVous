"use client";
// "What we've learned": the insight sentences from lib/core (buildHome), one per row with its icon.
import { Hourglass, Lightbulb, MessageSquareReply, Send, Target, type LucideIcon } from "lucide-react";
import { BoardCard } from "./BoardCard";

const ICON: Record<string, { icon: LucideIcon; tone: string }> = {
  replies: { icon: MessageSquareReply, tone: "bg-secondary-soft text-secondary" },
  reply_time: { icon: Lightbulb, tone: "bg-secondary-soft text-secondary" },
  gap: { icon: Target, tone: "bg-accent-soft text-accent" },
  likely_closed: { icon: Hourglass, tone: "bg-tertiary-soft text-tertiary" },
  sent_within: { icon: Send, tone: "bg-tertiary-soft text-tertiary" },
};

export function Learned({ items, className }: { items: Array<{ id: string; text: string }>; className?: string }) {
  return (
    <BoardCard id="learned" title="What we've learned" icon={Lightbulb} className={className}>
      {items.length ? (
        <ul className="grid gap-2.5 md:grid-cols-3">
          {items.map((l) => {
            const { icon: Icon, tone } = ICON[l.id] ?? { icon: Lightbulb, tone: "bg-accent-soft text-accent" };
            return (
              <li key={l.id} className="flex items-start gap-3 rounded-[14px] bg-white/55 px-3.5 py-3 shadow-[0_0_0_0.5px_rgba(15,23,42,0.07)]">
                <span aria-hidden className={`mt-px flex size-7 shrink-0 items-center justify-center rounded-[9px] ${tone}`}>
                  <Icon size={14} strokeWidth={2.25} />
                </span>
                <p className="text-small text-ink">{l.text}</p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-small text-ink-2">Once a few applications have been out for 3 weeks, this fills in.</p>
      )}
    </BoardCard>
  );
}
