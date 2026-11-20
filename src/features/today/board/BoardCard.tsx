"use client";
// The frame every Home card shares: a glass card, a short title with an optional icon, and room on
// the right of the title for a count, a link or the "how it is counted" button.
import { Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { GlassCard, TONES, Tooltip, cx, type Tone } from "@/ui";

/** The colour family a card belongs to (see @/ui tone.ts). */
export type { Tone };

const TONE: Record<Tone, { chip: string; wash: string; pill: string }> = {
  primary: { chip: TONES.primary.chip, wash: TONES.primary.css.soft, pill: TONES.primary.chip },
  secondary: { chip: TONES.secondary.chip, wash: TONES.secondary.css.soft, pill: TONES.secondary.chip },
  tertiary: { chip: TONES.tertiary.chip, wash: TONES.tertiary.css.soft, pill: TONES.tertiary.chip },
};

export function BoardCard({
  id,
  title,
  icon: Icon,
  tone = "primary",
  aside,
  className,
  bodyClassName,
  children,
}: {
  id: string;
  title: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  /** Right of the title: a count, a link, <HowCounted />. */
  aside?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <GlassCard as="section" padding="none" aria-labelledby={`${id}-title`} className={cx("relative flex min-w-0 flex-col", className)}>
      {/* A glow of the card's colour in its corner, clipped to the card (the card itself does not
          clip, so its tooltips can reach past its edge). */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <span className="absolute -top-16 -left-16 size-48 rounded-full opacity-80 blur-3xl" style={{ background: TONE[tone].wash }} />
      </span>
      <header className="relative flex min-h-12 items-center justify-between gap-3 px-5 pt-4 sm:px-6">
        <h2 id={`${id}-title`} className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.005em] text-ink">
          {Icon ? (
            <span aria-hidden className={cx("flex size-7 items-center justify-center rounded-[9px]", TONE[tone].chip)}>
              <Icon size={15} strokeWidth={2.25} />
            </span>
          ) : null}
          {title}
        </h2>
        {aside ? <div className="flex shrink-0 items-center gap-2">{aside}</div> : null}
      </header>
      <div className={cx("relative flex min-w-0 flex-1 flex-col px-5 pt-3 pb-5 sm:px-6 sm:pb-6", bodyClassName)}>{children}</div>
    </GlassCard>
  );
}

/** The ⓘ beside a title: how the numbers under it are counted, on hover or focus. */
export function HowCounted({ title, text }: { title: string; text: string }) {
  return (
    <Tooltip content={text} className="right-0 left-auto w-72 translate-x-0">
      <button
        type="button"
        aria-label={`How "${title}" is counted`}
        className="flex size-8 cursor-help items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink pointer-coarse:size-11"
      >
        <Info size={16} strokeWidth={2} aria-hidden />
      </button>
    </Tooltip>
  );
}

/** A small count pill beside a title ("3 of 9"). */
export function CountPill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | Tone }) {
  return (
    <span className={cx("rounded-full px-2.5 py-0.5 text-caption", tone === "neutral" ? "bg-ink/[0.06] text-ink-2" : TONE[tone].pill)}>
      {children}
    </span>
  );
}
