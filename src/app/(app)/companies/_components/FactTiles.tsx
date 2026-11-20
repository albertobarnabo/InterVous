"use client";
// About, as read in the panel: what the company does, four lines of it and then More, and its facts
// as tiles with an icon each (industry, headquarters, founded, size). Facts are plain information,
// neither yours nor theirs, so their icons stay neutral grey; only the words carry the content.
import { CalendarDays, Factory, MapPin, Users, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/ui";
import type { CompanyInfo } from "../_lib/companies";

export type FactKey = "industry" | "headquarters" | "founded" | "employee_count";

/** The four facts in reading order, with the label the editor and the tiles both use. */
export const FACTS: ReadonlyArray<{ key: FactKey; label: string; icon: LucideIcon }> = [
  { key: "industry", label: "Industry", icon: Factory },
  { key: "headquarters", label: "Headquarters", icon: MapPin },
  { key: "founded", label: "Founded", icon: CalendarDays },
  { key: "employee_count", label: "Employees", icon: Users },
];

type Facts = Pick<CompanyInfo, "description" | FactKey>;

/** The description (clamped) and the facts that are filled in. Facts left empty are not drawn. */
export function FactTiles({ info }: { info: Facts }) {
  const facts = FACTS.filter((f) => info[f.key]?.trim());
  return (
    <div className="flex flex-col gap-4">
      {info.description?.trim() ? <ClampedText text={info.description.trim()} /> : null}
      {facts.length ? (
        <dl className="grid grid-cols-2 gap-2">
          {facts.map(({ key, label, icon: Icon }) => (
            <div
              key={key}
              className="relative min-h-[60px] min-w-0 rounded-[14px] bg-white/60 py-2.5 pr-3 pl-[52px] shadow-[0_0_0_0.5px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.8)]"
            >
              <dt className="text-caption text-ink-2">
                <span aria-hidden className="absolute top-3 left-3 flex size-8 items-center justify-center rounded-[10px] bg-ink/[0.05] text-ink-2">
                  <Icon size={16} strokeWidth={2} />
                </span>
                {label}
              </dt>
              <dd className="text-small font-medium break-words text-ink">{info[key]}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/**
 * Long text cut at four lines, with More to read the rest. More only shows when the text really is
 * longer than four lines at the panel's current width (measured, and measured again on resize).
 */
function ClampedText({ text }: { text: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  // Another company's text starts folded again.
  useEffect(() => setOpen(false), [text]);

  useEffect(() => {
    const el = ref.current;
    // While open, the button has to stay (it now reads Less), so there is nothing to measure.
    if (!el || open) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);

  return (
    <div className="flex flex-col items-start gap-1">
      <p id={id} ref={ref} className={open ? "text-body leading-[1.6] text-ink" : "line-clamp-4 text-body leading-[1.6] text-ink"}>
        {text}
      </p>
      {overflows || open ? (
        <Button size="sm" variant="quiet" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="-ml-3.5">
          {open ? "Less" : "More"}
        </Button>
      ) : null}
    </div>
  );
}
