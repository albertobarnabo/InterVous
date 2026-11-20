"use client";
// The light glass surfaces of the application page, /companies and /settings.
//   glass  translucent white over the page backdrop (cards, the summary)
//   solid  near-opaque white for long text (job description, notes, answers)
// Both fall back to opaque white without backdrop-filter or with reduced transparency.
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ElementType, ReactNode } from "react";
import { TONES, cx, phaseVars, type Tone } from "@/ui";
import type { Phase } from "../../../lib/types";
import { statusLabel } from "./status";

// The material itself (.iv-glass, .iv-glass-solid in src/app/globals.css) carries the blur, the
// border, the edge highlight and the opaque fallbacks; these add the radius.
export const glassClass = "iv-glass rounded-[20px]";
export const solidClass = "iv-glass-solid rounded-[16px]";

/** A colour family (see @/ui tone.ts), or plain ink for what is neither (notes, closing events). */
export type DossierTone = Tone | "neutral";

/** An icon chip's tint and colour for a family; neutral is a faint ink wash. */
export function toneChip(tone: DossierTone): string {
  return tone === "neutral" ? "bg-ink/[0.06] text-ink-2" : TONES[tone].chip;
}

type CardProps<T extends ElementType> = { as?: T; tone?: "glass" | "solid"; className?: string; children?: ReactNode } & Omit<
  ComponentProps<T>,
  "as" | "className" | "children"
>;

/** A glass (or solid) card. Padding is the caller's. */
export function Card<T extends ElementType = "div">({ as, tone = "glass", className, children, ...rest }: CardProps<T>) {
  const El = (as ?? "div") as ElementType;
  return (
    <El className={cx(tone === "glass" ? glassClass : solidClass, className)} {...rest}>
      {children}
    </El>
  );
}

/** A titled glass section: 20px title, optional plain one-line description and a right-hand action. */
export function Section({
  id,
  title,
  description,
  action,
  icon: Icon,
  tone = "primary",
  children,
  className,
}: {
  id?: string;
  title: ReactNode;
  /** An icon chip before the title, in the colour family of what the section is about (see @/ui tone.ts). */
  icon?: LucideIcon;
  tone?: DossierTone;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const titleId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={titleId} className={cx(glassClass, "scroll-mt-24 p-5 sm:p-6", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={titleId} className="flex items-center gap-2.5 text-[20px] leading-7 font-semibold text-ink">
            {Icon ? (
              <span aria-hidden className={cx("flex size-8 shrink-0 items-center justify-center rounded-[10px]", toneChip(tone))}>
                <Icon size={16} strokeWidth={2.25} />
              </span>
            ) : null}
            {title}
          </h2>
          {description ? <p className="mt-1 text-[15px] leading-6 text-ink-2">{description}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

/** Where an application stands, in plain words, on the status tint. Never colour alone. */
export function StatusPill({ phase, label, className }: { phase: Phase | string | null | undefined; label?: string; className?: string }) {
  const v = phaseVars(phase ?? "draft");
  return (
    <span
      className={cx("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] leading-none font-medium whitespace-nowrap", className)}
      style={{ color: v.fg, background: v.bg }}
    >
      <span aria-hidden className="size-2 rounded-full" style={{ background: v.fg }} />
      {label ?? statusLabel(phase)}
    </span>
  );
}
