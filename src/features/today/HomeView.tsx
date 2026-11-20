"use client";
// /home (the old Today and Insights pages, made simple), a bento board on wide screens:
//   header     a greeting, the date and the week of the search, the next interview
//   row 1      the five status groups (count + who is in them)
//   row 2      "Do this now": at most 3 actions, one button each · this week against the weekly goal, and
//              "Coming up": interviews booked, answers awaited
//              ("What we've learned", at most 3 short insights, under "Do this now")
//   numbers    the funnel from application to offer, pass rate by kind of interview, applications per week
//   (new users) "How InterVous works": the three steps, and Add a job
// Every sentence and number comes from lib/core (buildHome, buildBoard, computeAnalytics). This file
// renders and wires the buttons to lib/data writes (each with Undo). "Not now" lives in localStorage.
import { CalendarClock, Plus, RotateCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useAuth } from "../../../contexts/AuthContext";
import { addDays, appPath, buildBoard, buildContext, buildHome, buildToday, formatDay, type ConfirmQuestion, type HomeAction } from "../../../lib/core";
import { updateApplication } from "../../../lib/data";
import { BRAND_GRADIENT, Button, Callout, CompanyMark, GlassCard, Skeleton, Steps, cx, openNewApplication, useToast } from "@/ui";
import { SentDialog, UpdateDialog, type DialogTarget } from "@/features/applications/UpdateDialog";
import { useUpdates } from "@/features/applications/updates";
import { copyText, followUpLine } from "./actions";
import { Analytics } from "./Analytics";
import { ComingUp } from "./board/ComingUp";
import { DoThisNow } from "./board/DoThisNow";
import { Learned } from "./board/Learned";
import { StatusTiles, type AppMark } from "./board/StatusTiles";
import { WeekGoal } from "./board/WeekGoal";
import { ConfirmFlow } from "./ConfirmFlow";
import { FOREVER, snoozeUntil, SNOOZE_DAYS, useDismissed } from "./dismissed";
import { useCoreInput } from "./useCoreInput";
import { useDeferred } from "./useDeferred";
import { useLogos } from "./useLogos";

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-8">
      <div className="flex flex-col gap-6 lg:gap-8">{children}</div>
    </div>
  );
}

function Loading() {
  return (
    <Frame>
      <div aria-busy="true" aria-label="Loading Home" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-9 w-72" />
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 lg:col-span-12 lg:grid-cols-5 lg:gap-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className={cx("h-[148px] rounded-[20px] lg:col-span-1", i < 3 ? "sm:col-span-2" : "sm:col-span-3", i === 4 && "col-span-2")} />
            ))}
          </div>
          <Skeleton className="h-96 rounded-[20px] lg:col-span-8" />
          <Skeleton className="h-96 rounded-[20px] lg:col-span-4" />
        </div>
      </div>
    </Frame>
  );
}

function greeting(name: string | null) {
  const h = new Date().getHours();
  const part = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

/** "alberto.barnabo@…" -> "Alberto"; the profile's name when there is one. */
function firstName(user: { email?: string | null; user_metadata?: Record<string, unknown> } | null): string | null {
  const meta = user?.user_metadata ?? {};
  const full = [meta.full_name, meta.name, meta.first_name].find((v): v is string => typeof v === "string" && v.trim() !== "");
  const raw = full?.trim().split(/\s+/)[0] ?? user?.email?.split("@")[0]?.split(/[._+-]/)[0] ?? "";
  if (!/^[\p{L}]{2,}$/u.test(raw)) return null;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Friday, 20 November". */
function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${WEEKDAY_LONG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${MONTH_LONG[m - 1]}`;
}

export function HomeView() {
  const core = useCoreInput();
  const logos = useLogos();
  const { user } = useAuth();
  const today = core.raw?.today ?? null;
  const { dismissed, set } = useDismissed(today);
  const deferred = useDeferred();
  const updates = useUpdates();
  const toast = useToast();
  // The question keys of the confirm batch being answered; the questions themselves are read live,
  // so an answered one drops out once it is saved.
  const [confirmKeys, setConfirmKeys] = useState<ReadonlySet<string> | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [updateFor, setUpdateFor] = useState<{ target: DialogTarget; title?: string } | null>(null);
  const [sentFor, setSentFor] = useState<DialogTarget | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const home = useMemo(() => (core.input ? buildHome(core.input, { dismissed }) : null), [core.input, dismissed]);
  const board = useMemo(() => (core.input ? buildBoard(core.input) : null), [core.input]);
  // Applications waiting for an interview's result, with that interview's day ("Interview done" defaults to it).
  const awaited = useMemo(
    () => new Map(core.input ? buildContext(core.input).all.filter((d) => d.awaitingResult).map((d) => [d.id, d.lastInterviewOn]) : []),
    [core.input],
  );
  const allQuestions = useMemo<ConfirmQuestion[]>(() => {
    if (!core.input) return [];
    const item = buildToday(core.input).items.find((it) => it.type === "confirm_facts");
    return item && item.type === "confirm_facts" ? item.questions : [];
  }, [core.input]);
  const confirmQuestions = useMemo(() => (confirmKeys ? allQuestions.filter((q) => confirmKeys.has(q.key)) : []), [allQuestions, confirmKeys]);

  if (core.error && !core.input) {
    return (
      <Frame>
        <Callout
          tone="danger"
          title="Home could not load"
          action={
            <Button size="sm" icon={RotateCw} onClick={() => void core.refetch()}>
              Try again
            </Button>
          }
        >
          {core.error.message}
        </Callout>
      </Frame>
    );
  }
  if (!home || !board || !today || !core.raw || !core.input) return <Loading />;

  const apps = core.raw.apps;
  const target = (a: { appId: number; company: string; role: string; phase: string }): DialogTarget => ({
    id: a.appId,
    company: a.company,
    role: a.role,
    phase: a.phase as DialogTarget["phase"],
    logoUrl: logos.get(a.appId) ?? null,
    awaitedInterviewOn: awaited.get(a.appId) ?? null,
  });

  // A confirm batch whose answers are all waiting for their Undo window is done for now.
  const actions = home.actions.filter((a) => !(a.questions?.length && a.questions.every((q) => deferred.hidden.has(q.key))));

  const run = async (key: string, write: () => Promise<void>) => {
    setBusy(key);
    try {
      await write();
    } catch (e) {
      toast.show({ kind: "error", text: `Not saved: ${e instanceof Error ? e.message : "try again."}` });
    } finally {
      setBusy(null);
    }
  };

  const notNow = (a: HomeAction) => {
    set(a.key, snoozeUntil(today));
    toast.show({
      kind: "info",
      text: `Hidden for now. It comes back on ${formatDay(addDays(today, SNOOZE_DAYS))}.`,
      action: { label: "Undo", run: () => set(a.key, null) },
    });
  };

  const press = (a: HomeAction) => {
    const app = a.app;
    switch (a.button.id) {
      case "update":
        if (app) setUpdateFor({ target: target(app), title: a.type === "outcome_missing" ? `How did the ${app.company} interview go?` : undefined });
        return;
      case "mark_sent":
        if (app) setSentFor(target(app));
        return;
      case "confirm":
        setConfirmKeys(new Set((a.questions ?? []).map((q) => q.key)));
        setConfirmOpen(true);
        return;
      case "copy_follow_up": {
        if (!app) return;
        const row = apps.find((x) => Number(x.id) === app.appId);
        // No name in the greeting: a contact on file is not always the person to write to
        // (colleagues, notes such as "his team lead"). He adds the name when he pastes it.
        const line = followUpLine({ contactName: null, role: app.role, appliedOn: row?.applied_on ?? null, today });
        void copyText(line).then((ok) =>
          toast.show({
            kind: ok ? "success" : "info",
            text: ok
              ? `Copied. Paste it into an email to your contact: “${line}”`
              : `Copy this line into an email: “${line}”`,
            duration: 12000,
            action: { label: "I sent it", run: () => void run(a.key, () => updates.followedUp(target(app), today)) },
          }),
        );
        return;
      }
      case "mark_no_reply":
        void run(a.key, () => updates.markNoReply(a.apps.map(target), today));
        return;
      case "drop":
        if (app) void run(a.key, () => updates.notApplying(target(app), today));
        return;
      case "done": {
        if (!app) return;
        const row = apps.find((x) => Number(x.id) === app.appId);
        const before = { next_action: row?.next_action ?? null, next_action_due: row?.next_action_due ?? null };
        void run(a.key, async () => {
          await updateApplication(app.appId, { next_action: null, next_action_due: null });
          toast.show({
            kind: "success",
            text: `Done: ${app.company}.`,
            action: { label: "Undo", run: () => void updateApplication(app.appId, before).catch(() => undefined) },
          });
        });
        return;
      }
      case "checklist_done":
        set(a.key, FOREVER);
        toast.show({ kind: "success", text: "Main CV updated. Nice.", action: { label: "Undo", run: () => set(a.key, null) } });
        return;
      default:
        return;
    }
  };

  const name = firstName(user as Parameters<typeof firstName>[0]);
  const byId = new Map(apps.map((x) => [Number(x.id), x]));
  const marks = (id: number): AppMark | null => {
    const row = byId.get(id);
    return row ? { name: row.company_name ?? "?", logoUrl: logos.get(id) ?? null } : null;
  };
  const next = board.upcoming[0] ?? null;
  const fewApps = apps.length < 3;

  return (
    <Frame>
      {/* Greeting */}
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="text-small font-medium text-ink-2">
            {longDate(today)}
            {board.campaignWeek ? <span className="text-ink-3">{` · week ${board.campaignWeek} of your search`}</span> : null}
          </p>
          <h1 className="mt-1 text-h1-sm tracking-[-0.02em] text-ink sm:text-h1">
            {name ? (
              <>
                {greeting(null)},{" "}
                <span className="bg-clip-text text-transparent" style={{ backgroundImage: BRAND_GRADIENT }}>
                  {name}
                </span>
              </>
            ) : (
              <span className="bg-[linear-gradient(100deg,var(--ink)_35%,var(--secondary)_80%,var(--tertiary))] bg-clip-text text-transparent">{greeting(null)}</span>
            )}
          </h1>
          <p className="sr-only">{home.summary}</p>
        </div>
        {next ? (
          <Link
            href={appPath({ id: next.id, slug: next.slug })}
            className="group flex cursor-pointer items-center gap-3 rounded-full bg-white/70 py-1.5 pr-4 pl-1.5 shadow-[0_0_0_0.5px_rgba(15,23,42,0.1),0_6px_20px_rgba(15,23,42,0.08)] backdrop-blur-xl transition-[background-color,box-shadow] duration-200 hover:bg-white/90 hover:shadow-[0_0_0_0.5px_rgba(15,23,42,0.12),0_10px_28px_rgba(15,23,42,0.12)]"
          >
            <span className="relative">
              <CompanyMark name={next.company} logoUrl={logos.get(next.id) ?? null} size={36} className="rounded-full" />
              <span aria-hidden className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full bg-secondary text-secondary-ink ring-2 ring-white">
                <CalendarClock size={9} strokeWidth={2.5} />
              </span>
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-caption text-ink-2">Next interview · {next.inDays === 0 ? "today" : next.inDays === 1 ? "tomorrow" : `in ${next.inDays} days`}</span>
              <span className="text-small font-semibold text-ink">
                {next.company} <span className="font-normal text-ink-2">· {next.label}</span>
              </span>
            </span>
          </Link>
        ) : null}
      </header>

      {/* The board: the five status tiles on top; then what to do (and what we've learned) beside this
          week and what is coming. */}
      {/* Two stacks that end at their own content (no card is stretched to match the other column). */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8 lg:row-start-2">
          <DoThisNow
            actions={actions}
            more={home.more}
            hidden={home.hiddenKeys.length}
            logo={(id) => logos.get(id) ?? null}
            busy={busy}
            snoozeDays={SNOOZE_DAYS}
            detail={detailOf}
            onPress={press}
            onNotNow={notNow}
            onShowHidden={() => {
              for (const k of home.hiddenKeys) set(k, null);
            }}
          />
          {home.learned.length ? <Learned items={home.learned} /> : null}
        </div>
        <StatusTiles groups={board.groups} marks={marks} className="lg:col-span-12 lg:row-start-1" />
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-4 lg:row-start-2">
          <WeekGoal week={board.week} />
          <ComingUp upcoming={board.upcoming} more={board.moreUpcoming} awaiting={board.awaiting} marks={marks} />
        </div>
      </div>

      <Analytics input={core.input} />

      {fewApps ? (
        <GlassCard padding="md" className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-3">
            <h2 className="text-h3 text-ink">How InterVous works</h2>
            <Steps aria-label="How InterVous works" items={["Add a job (paste the link)", "Mark it as sent", "Tell InterVous what happened"]} />
          </div>
          <Button icon={Plus} variant="primary" onClick={openNewApplication} className="self-start md:self-auto">
            Add a job
          </Button>
        </GlassCard>
      ) : null}

      <ConfirmFlow
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        questions={confirmQuestions}
        apps={apps}
        logos={logos}
        today={today}
        deferred={deferred}
      />
      <UpdateDialog target={updateFor?.target ?? null} title={updateFor?.title} today={today} onClose={() => setUpdateFor(null)} />
      <SentDialog target={sentFor} today={today} onClose={() => setSentFor(null)} />
    </Frame>
  );
}

/** The quiet second line of a card: which job it is, or which companies a group covers. */
function detailOf(a: HomeAction): ReactNode {
  const link = a.link ? (
    <a href={a.link.href} target="_blank" rel="noreferrer" className="font-medium text-tertiary underline-offset-2 hover:underline">
      {a.link.label}
    </a>
  ) : null;
  if (a.app) {
    return (
      <>
        {a.app.role}
        {link ? <> · {link}</> : null}
      </>
    );
  }
  if (a.type === "confirm_facts" && a.apps.length > 1) {
    const names = [...new Set(a.apps.map((x) => x.company))];
    return names.length <= 5 ? names.join(", ") : `${names.slice(0, 4).join(", ")} and ${names.length - 4} more`;
  }
  return link;
}
