"use client";
// The panel's four numbers for one company: how many applications went out, how many got an answer,
// how many reached an interview and how many ended in an offer (lib/core companyRecord, so they
// agree with the Applications list). Each tile's icon is in the family of what it counts: what you
// send is tertiary, what the company sends back secondary, the outcome primary. The numbers and
// their labels stay in ink, so colour never has to be read.
import { CalendarCheck, MessageSquareReply, Send, Trophy, type LucideIcon } from "lucide-react";
import { useId } from "react";
import type { CompanyRecord } from "../../../../../lib/core";
import { TONES, cx, type Tone } from "@/ui";

type Count = "sent" | "replied" | "interviewed" | "offers";

const TILES: ReadonlyArray<{ key: Count; label: string; icon: LucideIcon; tone: Tone }> = [
  { key: "sent", label: "Sent", icon: Send, tone: "tertiary" },
  { key: "replied", label: "Replied", icon: MessageSquareReply, tone: "secondary" },
  { key: "interviewed", label: "Interviewed", icon: CalendarCheck, tone: "secondary" },
  { key: "offers", label: "Offers", icon: Trophy, tone: "primary" },
];

/**
 * Four tiles in a row when the panel is wide enough, two by two on a phone (container query, so it
 * follows the panel's width, not the window's).
 */
export function CompanyRecordTiles({ record, className }: { record: CompanyRecord; className?: string }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cx("@container", className)}>
      <h3 id={titleId} className="sr-only">
        How your applications here went
      </h3>
      <dl className="grid grid-cols-2 gap-1.5 @sm:grid-cols-4">
        {TILES.map(({ key, label, icon: Icon, tone }) => (
          <div
            key={key}
            className="relative flex min-w-0 flex-col rounded-[14px] bg-white/60 px-3 pt-2 pb-2.5 shadow-[0_0_0_0.5px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.8)]"
          >
            {/* The label comes first for screen readers ("Sent, 3"); the number is drawn on top. */}
            <dt className="text-caption text-ink-2">
              <span aria-hidden className={cx("absolute top-2.5 right-2.5 flex size-6 items-center justify-center rounded-[8px]", TONES[tone].chip)}>
                <Icon size={13} strokeWidth={2.25} />
              </span>
              {label}
            </dt>
            <dd className="iv-num order-first text-[24px] leading-8 font-semibold tracking-[-0.01em] text-ink">{record[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
