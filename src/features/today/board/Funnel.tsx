"use client";
// "From application to offer": the two answers as big figures, then each stage as a bar from one
// baseline (longest = sent), coloured by what it is: sending orange, interviews indigo, the offer
// teal; each bar is labelled, and the share that went on is printed between the bars.
import { ArrowDown, Route } from "lucide-react";
import type { AnalyticsResult } from "../../../../lib/core";
import { Tooltip } from "@/ui";
import { BoardCard, HowCounted } from "./BoardCard";

type Answer = AnalyticsResult["perInterview"];
type Step = AnalyticsResult["steps"][number];

/** Each stage in the colour of what it is: sending (tertiary), interviews (secondary), the offer (primary). */
const stageColor = (id: string) => (id === "sent" ? "bg-tertiary-vivid" : id === "offer" ? "bg-accent-vivid" : "bg-secondary-vivid");

function Figure({ label, answer, dot }: { label: string; answer: Answer; dot: string }) {
  return (
    <div className="min-w-0 rounded-[16px] bg-white/55 px-4 py-3.5 shadow-[0_0_0_0.5px_rgba(15,23,42,0.08)]">
      <p className="flex items-center gap-1.5 text-caption text-ink-2">
        <span aria-hidden className={`size-2 rounded-full ${dot}`} />
        {label}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-[40px] leading-none font-semibold tracking-[-0.03em] text-ink">{answer.value}</span>
        {answer.unit ? <span className="text-small text-ink-2">{answer.unit}</span> : null}
      </p>
      <p className="mt-2 text-caption text-ink-3">{answer.answer}</p>
    </div>
  );
}

function verb(step: Step) {
  return step.to === "round1" ? "got an interview" : step.to === "offer" ? "got an offer" : "went further";
}

function StepChip({ step }: { step: Step }) {
  const extra = [step.waiting ? `${step.waiting} waiting` : null, step.withdrew ? `${step.withdrew} withdrawn` : null].filter(Boolean).join(" · ");
  const detail = step.percent
    ? `${step.percent} ${verb(step)}: ${step.passed} of ${step.decided} with an outcome${step.offers && step.to !== "offer" ? `, ${step.offers} straight to an offer` : ""}.${extra ? ` ${extra}.` : ""}`
    : `No outcome yet.${extra ? ` ${extra}.` : ""}`;
  return (
    <Tooltip content={detail} className="left-0 translate-x-0">
      <span
        tabIndex={0}
        aria-label={detail}
        className="inline-flex cursor-default items-center gap-1 rounded-full bg-white/80 py-0.5 pr-2.5 pl-1.5 text-caption text-ink shadow-[0_0_0_0.5px_rgba(15,23,42,0.1)] outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <ArrowDown aria-hidden size={13} strokeWidth={2.25} className="text-ink-2" />
        <span className="font-semibold">{step.percent ?? "–"}</span>
        {step.decided ? <span className="text-ink-3">{`${step.passed}/${step.decided}`}</span> : null}
      </span>
    </Tooltip>
  );
}

export function Funnel({ a, className }: { a: AnalyticsResult; className?: string }) {
  const sent = a.stages[0]?.count ?? 0;
  return (
    <BoardCard id="funnel" title="From application to offer" icon={Route} className={className} aside={<HowCounted title="From application to offer" text={a.howCounted} />}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Figure label="Getting an interview" answer={a.perInterview} dot="bg-secondary-vivid" />
        <Figure label="Getting an offer" answer={a.perOffer} dot="bg-accent-vivid" />
      </div>
      {sent ? (
        <ol aria-label="Applications at each stage, and the share that went on" className="mt-5 flex flex-col">
          {a.stages.map((s, i) => {
            const width = sent ? Math.max(s.count ? 1.5 : 0, (s.count / sent) * 100) : 0;
            return (
              <li key={s.id} className="flex flex-col">
                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_2.5rem]">
                  <span className="truncate text-small font-medium text-ink">{s.label}</span>
                  <span aria-hidden className="block h-5 overflow-hidden rounded-r-[4px] bg-ink/[0.04]">
                    <span
                      className={`block h-full rounded-r-[4px] transition-[width] duration-700 ease-out motion-reduce:transition-none ${stageColor(s.id)}`}
                      style={{ width: `${width}%` }}
                    />
                  </span>
                  <span className="text-right text-small font-semibold text-ink">{s.count}</span>
                </div>
                {a.steps[i] ? (
                  <div className="py-1.5 pl-[6.5rem] sm:pl-[8rem]">
                    <span className="ml-3 inline-flex">
                      <StepChip step={a.steps[i]} />
                    </span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {a.smallNote || a.unloggedNote ? <p className="mt-3 text-caption text-ink-3">{[a.smallNote, a.unloggedNote].filter(Boolean).join(" ")}</p> : null}
    </BoardCard>
  );
}
