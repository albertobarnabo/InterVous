"use client";
// "Do this now": the actions from lib/core (buildHome) as rows in one card, each a logo or icon, the
// sentence, and one button; "Not now" hides one for a few days.
import { CheckCircle2, FileText, Hourglass, ListChecks, Sparkles, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { appPath, type HomeAction } from "../../../../lib/core";
import { Button, ButtonLink, CompanyMark, IconButton } from "@/ui";
import { BoardCard, CountPill } from "./BoardCard";

const GROUP_ICON: Partial<Record<HomeAction["type"], LucideIcon>> = {
  confirm_facts: ListChecks,
  no_reply: Hourglass,
  fix_base_cv: FileText,
};

/** "Your X interview is on Mon 23 Nov." and "Read the CV … before you go.": the news, then the advice. */
const sentences = (t: string) => t.split(/(?<=[.!?])\s+(?=[A-Z])/);
const lead = (t: string) => sentences(t)[0] ?? t;
const rest = (t: string) => sentences(t).slice(1).join(" ");

export function DoThisNow({
  actions,
  more,
  hidden,
  logo,
  busy,
  snoozeDays,
  detail,
  onPress,
  onNotNow,
  onShowHidden,
  className,
}: {
  actions: HomeAction[];
  more: number;
  hidden: number;
  logo: (appId: number) => string | null;
  busy: string | null;
  snoozeDays: number;
  detail: (a: HomeAction) => ReactNode;
  onPress: (a: HomeAction) => void;
  onNotNow: (a: HomeAction) => void;
  onShowHidden: () => void;
  className?: string;
}) {
  const total = actions.length + more;
  return (
    <BoardCard
      id="do-this-now"
      title="Do this now"
      icon={Sparkles}
      className={className}
      aside={
        <>
          {hidden > 0 ? (
            <Button size="sm" variant="quiet" onClick={onShowHidden}>
              Show {hidden} hidden
            </Button>
          ) : null}
          {total > 0 ? <CountPill tone="primary">{more > 0 ? `${actions.length} of ${total}` : total}</CountPill> : null}
        </>
      }
    >
      {actions.length === 0 ? (
        <div className="flex flex-1 items-center gap-4 rounded-[16px] bg-accent-soft/60 px-4 py-5">
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-accent shadow-[0_1px_2px_rgba(15,23,42,0.08)]">
            <CheckCircle2 size={22} strokeWidth={2} />
          </span>
          <div>
            <p className="text-body font-semibold text-ink">All clear.</p>
            <p className="text-small text-ink-2">Nothing needs you today. New things show up here.</p>
          </div>
        </div>
      ) : (
        <ul className="-mx-2 flex flex-col divide-y divide-ink/[0.06]">
          {actions.map((a) => {
            const Icon = GROUP_ICON[a.type] ?? ListChecks;
            const button =
              a.button.id === "open" && a.app ? (
                <ButtonLink size="sm" variant="primary" href={appPath({ id: a.app.appId, slug: a.app.slug })}>
                  {a.button.label}
                </ButtonLink>
              ) : (
                <Button size="sm" variant="primary" loading={busy === a.key} onClick={() => onPress(a)}>
                  {a.button.label}
                </Button>
              );
            return (
              <li key={a.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-[14px] px-2 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
                {a.app ? (
                  <CompanyMark name={a.app.company} logoUrl={logo(a.app.appId)} size={40} />
                ) : (
                  <span aria-hidden className="flex size-10 items-center justify-center rounded-[11px] bg-accent-soft text-accent">
                    <Icon size={18} strokeWidth={2} />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-[15px] leading-snug font-semibold text-ink">{lead(a.text)}</p>
                  <p className="mt-0.5 text-small text-ink-2">
                    {detail(a)}
                    {rest(a.text) ? <span className="text-ink-3">{` · ${rest(a.text)}`}</span> : null}
                  </p>
                </div>
                <div className="col-start-2 row-start-2 sm:col-start-3 sm:row-start-1">{button}</div>
                <IconButton
                  label={`Not now: hide this for ${snoozeDays} days`}
                  icon={X}
                  size="sm"
                  variant="quiet"
                  onClick={() => onNotNow(a)}
                  className="col-start-3 row-start-1 self-start text-ink-3 sm:col-start-4 sm:self-center"
                />
              </li>
            );
          })}
        </ul>
      )}
      {more > 0 ? (
        <p className="mt-2 text-caption text-ink-3">{more === 1 ? "1 more comes up after these." : `${more} more come up after these.`}</p>
      ) : null}
    </BoardCard>
  );
}
