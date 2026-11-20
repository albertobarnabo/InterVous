"use client";
// The two small dialogs behind the list's and Home's buttons:
//   UpdateDialog  "What happened with Apple?": pick what happened, the date, Save.
//   SentDialog    "When did you send it?": the date, Save.
// Both write through useUpdates() (one undoable recordUpdate each). Each choice wears its colour
// family (updates.ts): a reply or an interview indigo, an offer teal; sending is orange.
import { Send, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { InterviewType, Phase } from "../../../lib/core";
import { Button, CompanyMark, DateInput, Dialog, Field, TONES, cx, type Tone } from "@/ui";
import { InterviewTypePicker } from "./InterviewTypePicker";
import { chipClass } from "./look";
import { choicesFor, useUpdates, type UpdateChoice } from "./updates";

export type DialogTarget = {
  id: number;
  company: string;
  role: string;
  phase: Phase;
  logoUrl?: string | null;
  /** The last interview's day, when the application is waiting for its result. */
  awaitedInterviewOn?: string | null;
};

/** The company and role; `badge` pins a small icon in its family's colour to the logo. */
function Who({ t, badge }: { t: DialogTarget; badge?: { icon: LucideIcon; tone: Tone } }) {
  const Badge = badge?.icon;
  return (
    <div className="flex items-center gap-3">
      {/* flex, so the logo sits on no text baseline and the badge meets its corner. */}
      <span className="relative flex shrink-0">
        <CompanyMark name={t.company} logoUrl={t.logoUrl ?? null} size={40} />
        {badge && Badge ? (
          <span
            aria-hidden
            className={cx("absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full ring-2 ring-white", TONES[badge.tone].solid)}
          >
            <Badge size={11} strokeWidth={2.5} />
          </span>
        ) : null}
      </span>
      <div className="min-w-0">
        <p className="truncate text-body font-semibold text-ink">{t.company}</p>
        <p className="truncate text-small text-ink-2">{t.role}</p>
      </div>
    </div>
  );
}

const isInterview = (c: UpdateChoice) => c === "interview" || c === "interview_done";

function message(e: unknown) {
  return e instanceof Error ? e.message : "It was not saved. Try again.";
}

/** "What happened?" for one application. `title` overrides the heading (Home's interview card). */
export function UpdateDialog({
  target,
  today,
  onClose,
  title,
}: {
  target: DialogTarget | null;
  today: string;
  onClose: () => void;
  title?: string;
}) {
  // Keep the last target and title while the dialog fades out.
  const last = useRef<{ target: DialogTarget; title?: string } | null>(null);
  if (target) last.current = { target, title };
  const t = target ?? last.current?.target ?? null;
  const heading = target ? title : last.current?.title;
  const { record } = useUpdates();
  const [choice, setChoice] = useState<UpdateChoice | null>(null);
  const [date, setDate] = useState(today);
  const [type, setType] = useState<InterviewType | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setChoice(null);
    setType(null);
    setDate(today);
    setError(null);
    setBusy(false);
  }, [target, today]);

  const choices = t ? choicesFor(t.phase) : [];
  const picked = choices.find((c) => c.id === choice) ?? null;

  const save = async (c: UpdateChoice, on: string) => {
    if (!t) return;
    setBusy(true);
    setError(null);
    try {
      await record({ id: t.id, company: t.company, phase: t.phase }, c, on, today, isInterview(c) ? type : null);
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!picked || !date) return;
    void save(picked.id, date);
  };

  return (
    <Dialog
      open={!!target}
      onClose={onClose}
      title={heading ?? (t ? `What happened with ${t.company}?` : "What happened?")}
      description="Pick what happened. InterVous updates the status and keeps the history."
    >
      {t ? (
        <form onSubmit={submit} className="flex flex-col gap-5">
          <Who t={t} />
          <div role="radiogroup" aria-label="What happened" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {choices.map((c) => {
              const on = choice === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={busy}
                  onClick={() => {
                    if (c.immediate) void save(c.id, today);
                    else {
                      setChoice(c.id);
                      // "Interview done" after an interview that already happened means that interview.
                      if (c.id === "interview_done" && t.awaitedInterviewOn) setDate(t.awaitedInterviewOn);
                    }
                  }}
                  className={cx(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl py-2 pr-4 pl-2 text-left text-body font-medium transition-[background-color,box-shadow] duration-150",
                    on
                      ? "bg-accent-soft text-ink shadow-[0_0_0_1.5px_var(--accent)]"
                      : "bg-white/70 text-ink shadow-[0_0_0_0.5px_rgba(15,23,42,0.14)] hover:bg-white",
                  )}
                >
                  {/* The selection itself stays teal; the chip says what kind of news it is, solid once picked. */}
                  <span
                    aria-hidden
                    className={cx(
                      "flex size-8 shrink-0 items-center justify-center rounded-[10px] transition-colors duration-150",
                      on ? (c.tone ? TONES[c.tone].solid : "bg-white text-ink-2 shadow-[0_0_0_0.5px_rgba(15,23,42,0.12)]") : chipClass(c.tone),
                    )}
                  >
                    <c.icon size={16} strokeWidth={2.25} />
                  </span>
                  {c.label}
                </button>
              );
            })}
          </div>
          {picked && isInterview(picked.id) ? <InterviewTypePicker value={type} onChange={setType} /> : null}
          {picked ? (
            <div className="flex flex-wrap items-end gap-3">
              <Field label={picked.when}>
                <DateInput value={date} max={picked.future ? undefined : today} onChange={(e) => setDate(e.target.value)} required autoFocus />
              </Field>
              <Button type="submit" variant="primary" loading={busy} disabled={!date}>
                Save
              </Button>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-small text-danger">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </Dialog>
  );
}

/** "When did you send it?" for a CV that is not marked as sent yet. */
export function SentDialog({ target, today, onClose }: { target: DialogTarget | null; today: string; onClose: () => void }) {
  const last = useRef<DialogTarget | null>(null);
  if (target) last.current = target;
  const t = target ?? last.current;
  const { markSent } = useUpdates();
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setDate(today);
    setError(null);
    setBusy(false);
  }, [target, today]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!t || !date) return;
    setBusy(true);
    setError(null);
    try {
      await markSent({ id: t.id, company: t.company, phase: t.phase }, date, today);
      onClose();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={!!target}
      onClose={onClose}
      title="When did you send it?"
      description="InterVous then counts the days until they reply."
      size="sm"
    >
      {t ? (
        <form onSubmit={submit} className="flex flex-col gap-5">
          {/* Sending is yours: the orange family. */}
          <Who t={t} badge={{ icon: Send, tone: "tertiary" }} />
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Date sent">
              <DateInput value={date} max={today} onChange={(e) => setDate(e.target.value)} required autoFocus />
            </Field>
            <Button type="submit" variant="primary" loading={busy} disabled={!date}>
              Mark as sent
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-small text-danger">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </Dialog>
  );
}
