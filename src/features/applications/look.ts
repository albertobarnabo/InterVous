// The colour family and icon of each thing on /applications, in one place (families: @/ui tone.ts).
//   secondary (indigo)  what companies send back: interviews, replies
//   tertiary  (orange)  what you send: applications sent and waiting, drafts, CVs, job posts
//   null                neutral (closed things, plain facts), drawn in ink greys
import {
  Archive,
  CalendarCheck,
  CalendarClock,
  Clock,
  FilePen,
  FileText,
  Hourglass,
  Link2Off,
  Send,
  type LucideIcon,
} from "lucide-react";
import { TONES, type Tone } from "@/ui";
import type { DetailKind, StatusGroupId } from "./model";

export type Look = { icon: LucideIcon; tone: Tone | null };

/** The status groups: Interviews come from companies; Waiting and Not sent are what you send. */
export const GROUP_LOOK: Record<StatusGroupId, Look> = {
  interviews: { icon: CalendarClock, tone: "secondary" },
  // Interviewed, their answer pending: the next move is the company's.
  result: { icon: Hourglass, tone: "secondary" },
  waiting: { icon: Send, tone: "tertiary" },
  not_sent: { icon: FilePen, tone: "tertiary" },
  closed: { icon: Archive, tone: null },
};

/** A row's short fact ("Interview tomorrow", "Waiting 17 days", "CV made 3 Nov"). */
export const DETAIL_LOOK: Record<DetailKind, { icon: LucideIcon | null; tone: Tone | null; strong?: boolean }> = {
  // The next interview is the one fact worth reading first: its words take the colour too.
  interview_next: { icon: CalendarClock, tone: "secondary", strong: true },
  interview_past: { icon: CalendarCheck, tone: "secondary" },
  waiting: { icon: Hourglass, tone: "tertiary" },
  sent: { icon: Send, tone: "tertiary" },
  closes: { icon: Clock, tone: "tertiary" },
  cv: { icon: FileText, tone: "tertiary" },
  post_gone: { icon: Link2Off, tone: null },
  // Where a rejection stopped ("Technical interview"): plain words beside the status.
  stage: { icon: null, tone: null },
};

/** An icon chip's classes: the family's tint and colour, or a neutral grey. */
export const chipClass = (tone: Tone | null) => (tone ? TONES[tone].chip : "bg-ink/[0.05] text-ink-2");

/** An icon's colour on glass or white. */
export const iconClass = (tone: Tone | null) => (tone ? TONES[tone].text : "text-ink-3");
