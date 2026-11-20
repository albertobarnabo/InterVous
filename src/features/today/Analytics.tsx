"use client";
// "Your numbers" on /home: one row of controls (which applications count), then the funnel from
// application to offer, the pass rate by kind of interview, and the applications sent per week, all
// counted over the same applications. Every number and sentence comes from lib/core
// (computeAnalytics, buildBoard); this file lays them out.
import { useMemo, useState } from "react";
import { buildBoard, computeAnalytics, type AnalyticsOptions, type CoreInput } from "../../../lib/core";
import { GlassCard, SegmentedControl } from "@/ui";
import { Funnel } from "./board/Funnel";
import { KindMeters } from "./board/KindMeters";
import { WeeklyChart } from "./board/WeeklyChart";

type Scope = NonNullable<AnalyticsOptions["window"]>;

const SCOPE_KEY = "iv.homeWindow";

function readScope(): Scope {
  try {
    return localStorage.getItem(SCOPE_KEY) === "all" ? "all" : "campaign";
  } catch {
    return "campaign";
  }
}

function saveScope(scope: Scope) {
  try {
    localStorage.setItem(SCOPE_KEY, scope);
  } catch {
    // private mode: the choice lasts until the page is left
  }
}

export function Analytics({ input }: { input: CoreInput }) {
  const [scope, setScope] = useState<Scope>(readScope);
  const a = useMemo(() => computeAnalytics(input, { window: scope }), [input, scope]);
  const board = useMemo(() => buildBoard(input, { window: scope }), [input, scope]);
  const kinds = a.byType.length > 0 || a.untyped > 0;
  const notes = [a.intro, a.scope.note, a.scope.unconfirmedNote].filter(Boolean).join(" ");

  return (
    <section aria-labelledby="numbers-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id="numbers-title" className="text-h3 text-ink">
            Your numbers
          </h2>
          {a.hasData && notes ? <p className="mt-1 max-w-3xl text-small text-ink-2">{notes}</p> : null}
        </div>
        {a.scope.older > 0 ? (
          <SegmentedControl
            aria-label="Which applications to count"
            size="sm"
            value={scope}
            onChange={(next) => {
              setScope(next);
              saveScope(next);
            }}
            options={[
              { value: "campaign", label: `Since ${a.scope.since}`, count: a.scope.campaign },
              { value: "all", label: "All time", count: a.scope.all },
            ]}
          />
        ) : null}
      </div>

      {!a.hasData ? (
        <GlassCard padding="md">
          <p className="text-body text-ink-2">
            {a.scope.all > 0 ? `No applications since ${a.scope.since} yet.` : "Your numbers show up here once you add a job."}
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Funnel a={a} className="lg:col-span-7" />
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
            {kinds ? <KindMeters a={a} /> : null}
            <WeeklyChart weeks={board.weeks} target={board.week.target} older={board.olderWeeks} className="flex-1" />
          </div>
        </div>
      )}
    </section>
  );
}
