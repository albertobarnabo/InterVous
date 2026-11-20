"use client";

import { ArrowLeft, ClipboardPaste, Link2, PenLine, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import {
  appPath,
  countryCodeOf,
  fieldsFromText,
  formatSalary,
  normalizeUrl,
  salaryOf,
  visaFromHistory,
  type Salary,
  type Seniority,
  type Sponsorship,
  type WorkMode,
} from "../../../lib/core";
import { apiJson } from "../../../lib/api";
import { FIXTURE_MODE, useApplications, useToday, type Application } from "../../../lib/data";
import { supabase } from "../../../lib/supbaseClient";
import type { KeysStatus } from "../../../lib/keyService";
import { Button, ButtonLink, Callout, DateInput, Field, Input, SegmentedControl, Select, Sheet, Textarea, cx, useToast } from "@/ui";
import { OPEN_NEW_APPLICATION } from "@/ui/events";
import { keysStatus as loadKeysStatus } from "@/app/(app)/companies/_lib/companies";
import { createApplication } from "./create";
import { prefillOf, type NewApplicationMode, type NewApplicationPrefill } from "./events";
import type { ReadJob, ReadJobResponse } from "./readJob";

const MODE_KEY = "iv.newApplication.mode";

function readMode(): NewApplicationMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === "paste" || v === "manual" ? v : "link";
  } catch {
    return "link";
  }
}

type Visa = "yes" | "no" | "unsure";

type Draft = {
  company: string;
  role: string;
  location: string;
  url: string;
  sent: boolean;
  sentOn: string;
  jd: string;
  /** The country of the job: read from the post, or from the location you typed. */
  countryCode: string | null;
};

const empty = (today: string): Draft => ({ company: "", role: "", location: "", url: "", sent: false, sentOn: today, jd: "", countryCode: null });

/** The fields under "From the job post". The link and the pasted text each keep their own. */
type Facts = {
  workMode: WorkMode | "";
  seniority: string;
  pay: string;
  closesOn: string;
  /** null: from your own applications in that country. */
  visa: Visa | null;
};
type Source = "link" | "paste";
const NO_FACTS: Facts = { workMode: "", seniority: "", pay: "", closesOn: "", visa: null };

/** The fields a link fills in: what you corrected for one posting is not kept for the next. */
const READ_FIELDS = new Set<keyof Draft>(["company", "role", "location", "countryCode"]);

/** What was read beyond the form's fields: they explain the fields, and the copy of the post is saved. */
type Found = {
  /** The pay as read, with its exact amounts: used while the Pay text is the one read. */
  salary: Salary | null;
  seniorityFrom: Seniority["from"] | null;
  years: number | null;
  sponsorship: Sponsorship | null;
  /** The job post as markdown (From link). */
  description: string | null;
  readBy: ReadJob["readBy"] | null;
  note: string | null;
};

const WORK_MODES: Array<{ value: WorkMode | ""; label: string }> = [
  { value: "", label: "Not stated" },
  { value: "onsite", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "remote", label: "Remote" },
];

/** Countries whose English name takes "the". */
const WITH_THE = new Set(["GB", "US", "NL", "AE", "PH", "DO", "BS", "GM", "MV", "SC", "CF", "KM", "VA"]);

/** "the United Kingdom", "Germany". */
function countryName(code: string): string {
  let name = code;
  try {
    name = new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {}
  return WITH_THE.has(code) ? `the ${name}` : name;
}

/**
 * The "Add a job" sheet, opened by `n`, the palette, or any page through OPEN_NEW_APPLICATION
 * (optionally with a prefill: see ./events). Three ways:
 * From link (InterVous reads the job post, with no AI model, then lets you check it),
 * Paste (keeps the pasted text as the saved job description, and reads the same facts from it), Manual.
 * Saving opens the new application's page, where "What happened?" takes it from there.
 */
export function NewApplicationSheet() {
  const router = useRouter();
  const { show } = useToast();
  const today = useToday();
  const apps = useApplications();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<NewApplicationMode>("link");
  const [d, setD] = useState<Draft>(() => empty(today));
  const [facts, setFacts] = useState<Record<Source, Facts>>({ link: NO_FACTS, paste: NO_FACTS });
  // What the link read and what the pasted text says are kept apart, so visiting one tab leaves the other alone.
  const [linkFound, setLinkFound] = useState<Found | null>(null);
  const [pasteFound, setPasteFound] = useState<Found | null>(null);
  const [linkStep, setLinkStep] = useState<"link" | "review">("link");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const [keys, setKeys] = useState<KeysStatus | null>(null);
  const [focusRole, setFocusRole] = useState(false);
  /** Fields you changed yourself: what is read later (a paste, another link) leaves them alone. */
  const touched = useRef(new Set<keyof Draft>());
  /** What came filled in when the sheet opened (a company from /companies): it outlasts any link. */
  const prefilled = useRef(new Set<keyof Draft>());
  const factsTouched = useRef<Record<Source, Set<keyof Facts>>>({ link: new Set(), paste: new Set() });
  /** The read in flight: a newer read, or closing the sheet, makes an older answer stale. */
  const readId = useRef(0);
  /** The link in the box now, and the last link read: an answer for another link is not used. */
  const urlNow = useRef("");
  const lastRead = useRef<string | null>(null);

  const start = (prefill: NewApplicationPrefill) => {
    const m = prefill.mode ?? (prefill.url ? "link" : prefill.company ? "manual" : readMode());
    readId.current += 1;
    prefilled.current = new Set(prefill.company ? ["company"] : []);
    touched.current = new Set(prefilled.current);
    factsTouched.current = { link: new Set(), paste: new Set() };
    urlNow.current = prefill.url ?? "";
    lastRead.current = null;
    setMode(m);
    setFocusRole(!!prefill.company);
    setD({ ...empty(today), company: prefill.company ?? "", url: prefill.url ?? "" });
    setFacts({ link: NO_FACTS, paste: NO_FACTS });
    setLinkFound(null);
    setPasteFound(null);
    setLinkStep("link");
    setError(null);
    setReading(false);
    setSaving(false);
    setOpen(true);
    loadKeysStatus()
      .then(setKeys)
      .catch(() => setKeys(null));
  };

  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const onOpen = (e: Event) => startRef.current(prefillOf(e));
    window.addEventListener(OPEN_NEW_APPLICATION, onOpen);
    return () => window.removeEventListener(OPEN_NEW_APPLICATION, onOpen);
  }, []);

  const close = () => {
    readId.current += 1;
    setReading(false);
    setOpen(false);
  };

  const changeMode = (m: NewApplicationMode) => {
    setMode(m);
    setError(null);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };

  /** A change you made: it stays, whatever is read afterwards. */
  const edit = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    touched.current.add(k);
    if (k === "url") urlNow.current = String(v);
    setD((x) => {
      const next = { ...x, [k]: v };
      // A location you type names the country, unless you set the country yourself.
      if (k === "location") next.countryCode = countryCodeOf(String(v));
      return next;
    });
  };

  /** Fills what was read, leaving alone the fields you changed. */
  const fill = (patch: Partial<Draft>) =>
    setD((x) => {
      const next = { ...x };
      for (const [k, v] of Object.entries(patch) as Array<[keyof Draft, Draft[keyof Draft]]>) {
        if (!touched.current.has(k)) (next as Record<keyof Draft, unknown>)[k] = v;
      }
      if (touched.current.has("location")) next.countryCode = countryCodeOf(next.location);
      return next;
    });

  /** A fact you changed, for the tab you are on. */
  const editFact = <K extends keyof Facts>(k: K, v: Facts[K]) => {
    if (mode === "manual") return;
    const source: Source = mode;
    factsTouched.current[source].add(k);
    setFacts((x) => ({ ...x, [source]: { ...x[source], [k]: v } }));
  };

  /** Facts read for one source; `fresh` starts it over (a link read again), else your changes stay. */
  const fillFacts = (source: Source, patch: Facts, fresh = false) => {
    if (fresh) factsTouched.current[source] = new Set();
    setFacts((x) => {
      const next = { ...(fresh ? NO_FACTS : x[source]) };
      for (const k of Object.keys(patch) as Array<keyof Facts>) {
        if (!factsTouched.current[source].has(k)) (next as Record<keyof Facts, unknown>)[k] = patch[k];
      }
      return { ...x, [source]: next };
    });
  };

  // Paste: the pasted job description says the level, pay, closing date and way of working too.
  // It fills the Paste tab's own facts, so what a link read stays as it was.
  useEffect(() => {
    if (!open || mode !== "paste") return;
    const t = setTimeout(() => {
      const f = fieldsFromText(d.jd, { role: d.role, location: d.location, today });
      fillFacts("paste", { workMode: f.workMode ?? "", seniority: f.seniority?.level ?? "", pay: f.salary?.text ?? "", closesOn: f.closesOn ?? "", visa: null });
      setPasteFound({ salary: f.salary, seniorityFrom: f.seniority?.from ?? null, years: f.yearsRequired, sponsorship: f.sponsorship, description: null, readBy: null, note: null });
    }, 250);
    return () => clearTimeout(t);
  }, [open, mode, d.jd, d.role, d.location, today]);

  const duplicate = useMemo<Application | null>(() => {
    const u = normalizeUrl(d.url);
    if (!u || !/^https?:\/\//i.test(u)) return null;
    return apps.data?.find((a) => a.url && normalizeUrl(a.url) === u) ?? null;
  }, [d.url, apps.data]);

  const knownCompany = useMemo(() => {
    const c = d.company.trim().toLowerCase();
    if (!c) return null;
    return apps.data?.find((a) => String(a.company_name ?? "").trim().toLowerCase() === c)?.company_name ?? null;
  }, [d.company, apps.data]);

  // Visa: what your own applications in that country say, unless you choose.
  const history = useMemo(() => visaFromHistory(apps.data ?? [], d.countryCode), [apps.data, d.countryCode]);
  const found = mode === "link" ? linkFound : mode === "paste" ? pasteFound : null;
  const f = mode === "manual" ? NO_FACTS : facts[mode];
  const visa: Visa = f.visa ?? (history ? (history.needed ? "yes" : "no") : "unsure");
  // The pay as read keeps its exact amounts ($139,200, not "$139K"); a Pay you change is read again.
  const readPay = found?.salary ?? null;
  const pay = useMemo(() => {
    const text = f.pay.trim();
    if (!text) return null;
    return readPay && text === readPay.text.trim() ? readPay : salaryOf(text, { field: true });
  }, [f.pay, readPay]);

  const read = async () => {
    setError(null);
    const url = d.url.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      setError("Paste the full link, starting with https://");
      return;
    }
    const id = (readId.current += 1);
    // What you had corrected when the read started; what you type while it runs (in Paste, say) stays.
    const touchedBefore = new Set(touched.current);
    setReading(true);
    try {
      if (FIXTURE_MODE) throw new Error("Reading a link goes through the server with your account, so it is off in preview mode. Use Paste or Manual.");
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("You are signed out. Sign in again, then try the link.");
      const res = await apiJson<ReadJobResponse>("scrape-job", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ url }),
      });
      // Stale: a newer read, the sheet closed, or the box now holds another link.
      if (id !== readId.current || urlNow.current.trim() !== url) return;
      const j = res.job;
      // Another posting than the last one read: what you corrected for that one does not carry over (a
      // prefilled company does, and so does what you typed before any link was read).
      const sameLink = url === lastRead.current;
      if (lastRead.current !== null && !sameLink) {
        touched.current = new Set([...touched.current].filter((k) => !READ_FIELDS.has(k) || prefilled.current.has(k) || !touchedBefore.has(k)));
      }
      lastRead.current = url;
      // What this link did not say is left empty, not kept from an earlier link.
      fill({
        company: j.company?.trim() ?? "",
        role: j.role?.trim() ?? "",
        location: j.location?.trim() ?? "",
        countryCode: j.countryCode ?? null,
      });
      // The same link read again keeps your changes to its facts (and your visa answer); another starts afresh.
      fillFacts("link", { workMode: j.workMode ?? "", seniority: j.seniority?.level ?? "", pay: j.salary?.text ?? "", closesOn: j.closesOn ?? "", visa: null }, !sameLink);
      setLinkFound({
        salary: j.salary,
        seniorityFrom: j.seniority?.from ?? null,
        years: j.yearsRequired,
        sponsorship: j.sponsorship,
        description: j.description,
        readBy: j.readBy,
        note: j.note,
      });
      setLinkStep("review");
    } catch (e) {
      if (id !== readId.current) return;
      const msg = e instanceof Error ? e.message : "The job post could not be read.";
      setError(
        /key/i.test(msg) ? (
          <>
            {msg}{" "}
            <Link href="/settings#api-keys" onClick={close} className="underline underline-offset-4">
              Open Settings
            </Link>
          </>
        ) : (
          msg
        ),
      );
    } finally {
      if (id === readId.current) setReading(false);
    }
  };

  const save = async () => {
    setError(null);
    if (!d.company.trim() || !d.role.trim()) {
      setError("Add the company and the role.");
      return;
    }
    if (mode === "paste" && !d.jd.trim()) {
      setError("Paste the job description first, or switch to Manual.");
      return;
    }
    // The country comes from the location, in every mode; the rest from the job post, in Link and Paste.
    const facts = {
      countryCode: d.countryCode,
      ...(mode === "manual"
        ? {}
        : {
            workMode: f.workMode || null,
            seniority: f.seniority,
            yearsRequired: found?.years ?? null,
            visaNeeded: visa === "yes" ? true : visa === "no" ? false : null,
            closesOn: f.closesOn || null,
            salary: f.pay.trim() ? (pay ?? ({ text: f.pay.trim(), min: null, max: null, currency: null, period: null } satisfies Salary)) : null,
          }),
    };
    setSaving(true);
    try {
      const created = await createApplication(
        {
          company: d.company,
          role: d.role,
          location: d.location,
          url: d.url,
          sentOn: d.sent ? d.sentOn || today : null,
          jd: mode === "paste" ? d.jd : mode === "link" ? found?.description ?? null : null,
          jdFrom: mode === "link" ? "link" : "paste",
          ...facts,
        },
        (apps.data ?? []).map((a) => a.slug).filter((s): s is string => !!s),
      );
      setOpen(false);
      router.push(appPath({ id: created.id, slug: created.slug }));
      show({
        text: d.sent
          ? `Added ${created.company} · ${created.role}.`
          : `Added ${created.company} · ${created.role}. Tap “Sent it” once you send it.`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The application was not saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const onPasteJd = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData.getData("text/html");
    if (!html) return;
    e.preventDefault();
    const target = e.currentTarget;
    const { default: TurndownService } = await import("turndown");
    const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" });
    td.remove(["script", "style", "noscript", "iframe", "img"]);
    const md = td.turndown(html).replace(/\n{3,}/g, "\n\n").trim();
    const start = target.selectionStart ?? d.jd.length;
    const end = target.selectionEnd ?? d.jd.length;
    edit("jd", d.jd.slice(0, start) + md + d.jd.slice(end));
  };

  const reviewing = mode !== "link" || linkStep === "review";

  const footer =
    mode === "link" && linkStep === "link" ? (
      <>
        <Button variant="quiet" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" form="new-app-form" variant="primary" icon={Sparkles} loading={reading} disabled={!d.url.trim()}>
          {reading ? "Reading the job post…" : linkFound && d.url.trim() === lastRead.current ? "Back to what was read" : "Read the job post"}
        </Button>
      </>
    ) : (
      <>
        {mode === "link" ? (
          <Button variant="quiet" icon={ArrowLeft} onClick={() => setLinkStep("link")} className="mr-auto">
            Change link
          </Button>
        ) : (
          <Button variant="quiet" onClick={close}>
            Cancel
          </Button>
        )}
        <Button type="submit" form="new-app-form" variant="primary" loading={saving}>
          Add job
        </Button>
      </>
    );

  const seniorityHint = found?.years
    ? found.seniorityFrom === "years"
      ? `From “${found.years}+ years of experience” in the post.`
      : `The post asks for ${found.years}+ years of experience.`
    : found?.seniorityFrom === "type"
      ? "The post is for an internship."
      : undefined;
  const payHint = f.pay.trim() ? (pay && (pay.min !== null || pay.max !== null) ? `Read as ${formatSalary({ salary_min: pay.min, salary_max: pay.max, salary_currency: pay.currency, salary_period: pay.period })}.` : "Kept as written.") : undefined;
  const visaHint = [
    f.visa === null && history
      ? `From your ${history.count === 1 ? "other application" : `${history.count} other applications`} in ${countryName(d.countryCode ?? "")}.`
      : null,
    found?.sponsorship === "offered" ? "The post says they can sponsor a visa." : found?.sponsorship === "not_offered" ? "The post says they can’t sponsor a visa." : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Add a job"
      description={
        mode === "link"
          ? "Paste the link to the job post. InterVous reads it and fills in the details for you to check."
          : mode === "paste"
            ? "Paste the whole job description. It is saved with the application, so you can read it later."
            : "Type the company and the role. You can add the rest later."
      }
      width="md"
      footer={footer}
    >
      <SegmentedControl<NewApplicationMode>
        aria-label="How to add it"
        value={mode}
        onChange={changeMode}
        className="w-full [&>button]:flex-1"
        options={[
          { value: "link", label: <ModeLabel icon={<Link2 aria-hidden size={16} />}>From link</ModeLabel> },
          { value: "paste", label: <ModeLabel icon={<ClipboardPaste aria-hidden size={16} />}>Paste</ModeLabel> },
          { value: "manual", label: <ModeLabel icon={<PenLine aria-hidden size={16} />}>Manual</ModeLabel> },
        ]}
      />

      <form
        id="new-app-form"
        className="mt-5 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          // "Change link" and back with the same link: the review as it was, with no second read.
          if (mode === "link" && linkStep === "link") {
            if (linkFound && d.url.trim() === lastRead.current) setLinkStep("review");
            else void read();
          } else void save();
        }}
      >
        {mode === "link" && linkStep === "link" ? (
          <>
            <Field label="Link to the job post" hint="InterVous reads the company, role, place, seniority, pay and closing date from the page.">
              <Input
                type="url"
                inputMode="url"
                value={d.url}
                onChange={(e) => edit("url", e.target.value)}
                disabled={reading}
                placeholder="https://jobs.ashbyhq.com/…"
                autoFocus
                data-autofocus
                autoComplete="off"
                className="h-11 text-[16px]"
              />
            </Field>
            <p className="text-[15px] text-ink-2">You check what it found before anything is saved.</p>
            {keys && !keys.tavily ? (
              <p className="text-small text-ink-2">
                Some job sites show the post only in a browser. With a Tavily key, InterVous reads those too.{" "}
                <Link href="/settings#api-keys" onClick={close} className="cursor-pointer font-medium text-accent underline-offset-4 hover:underline">
                  Add one in Settings
                </Link>
              </p>
            ) : null}
          </>
        ) : null}

        {mode === "paste" ? (
          <Field label="Job description" hint={d.jd ? `${d.jd.length.toLocaleString("en")} characters.` : "Paste the whole job post. Headings and lists are kept."}>
            <Textarea
              value={d.jd}
              onChange={(e) => edit("jd", e.target.value)}
              onPaste={onPasteJd}
              rows={9}
              autoFocus
              data-autofocus
              placeholder="Paste the job description"
              className="text-[16px] leading-7"
            />
          </Field>
        ) : null}

        {reviewing ? (
          <>
            {mode === "link" ? (
              <Callout tone="info" title="Check what was read, then add it">
                <span className="break-all">{d.url}</span>
                <span className="mt-1 block text-ink-2">
                  {found?.description
                    ? `A copy of the job post is saved with it${found.readBy === "tavily" ? " (read with Tavily)" : ""}.`
                    : "The page showed no text to a server, so no copy of the job post is saved."}
                </span>
              </Callout>
            ) : null}
            {mode === "link" && found?.note ? <Callout tone="caution">{found.note}</Callout> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Company"
                hint={d.company.trim() ? (knownCompany ? (knownCompany === d.company.trim() ? "Already in your companies." : `Matches ${knownCompany} in your companies.`) : "It is added to your companies too.") : undefined}
              >
                <Input value={d.company} onChange={(e) => edit("company", e.target.value)} autoComplete="off" data-autofocus={(mode === "manual" && !focusRole) || undefined} required className="h-11 text-[16px]" />
              </Field>
              <Field label="Role">
                <Input value={d.role} onChange={(e) => edit("role", e.target.value)} autoComplete="off" data-autofocus={(mode === "manual" && focusRole) || undefined} required className="h-11 text-[16px]" />
              </Field>
              <Field label="Location" className={mode === "link" ? "sm:col-span-2" : undefined}>
                <Input value={d.location} onChange={(e) => edit("location", e.target.value)} placeholder="City, country" autoComplete="off" className="h-11 text-[16px]" />
              </Field>
              {mode !== "link" ? (
                <Field label="Link to the job post" hint="Optional">
                  <Input type="url" inputMode="url" value={d.url} onChange={(e) => edit("url", e.target.value)} placeholder="https://" autoComplete="off" className="h-11 text-[16px]" />
                </Field>
              ) : null}
            </div>

            {mode !== "manual" ? (
              <fieldset className="flex flex-col gap-4">
                <legend className="mb-1.5 text-[15px] font-medium text-ink">From the job post</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Work mode">
                    <Select<WorkMode | "">
                      value={f.workMode || null}
                      onChange={(v) => editFact("workMode", v)}
                      placeholder="Not stated"
                      options={WORK_MODES}
                    />
                  </Field>
                  <Field label="Seniority" hint={seniorityHint}>
                    <Input value={f.seniority} onChange={(e) => editFact("seniority", e.target.value)} placeholder="Not stated" autoComplete="off" className="h-11 text-[16px]" />
                  </Field>
                  <Field label="Pay" hint={payHint}>
                    <Input value={f.pay} onChange={(e) => editFact("pay", e.target.value)} placeholder="As the post writes it" autoComplete="off" className="h-11 text-[16px]" />
                  </Field>
                  <Field label="Applications close" hint={f.closesOn ? undefined : "Optional"}>
                    <DateInput value={f.closesOn} onChange={(e) => editFact("closesOn", e.target.value)} />
                  </Field>
                </div>
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1.5 text-small font-medium text-ink">Do you need a visa for it?</legend>
                  <SegmentedControl<Visa>
                    aria-label="Do you need a visa for it?"
                    className="self-start"
                    value={visa}
                    onChange={(v) => editFact("visa", v)}
                    options={[
                      { value: "yes", label: "Yes" },
                      { value: "no", label: "No" },
                      { value: "unsure", label: "Not sure" },
                    ]}
                  />
                  {visaHint ? <p className="text-small text-ink-2">{visaHint}</p> : null}
                </fieldset>
                {visa === "yes" && found?.sponsorship === "not_offered" ? (
                  <Callout tone="caution">You need a visa for this job, and the post says they can’t sponsor one.</Callout>
                ) : null}
              </fieldset>
            ) : null}

            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1.5 text-[15px] font-medium text-ink">Did you send it already?</legend>
              <SegmentedControl<"no" | "yes">
                aria-label="Did you send it already?"
                className="self-start"
                value={d.sent ? "yes" : "no"}
                onChange={(v) => edit("sent", v === "yes")}
                options={[
                  { value: "no", label: "Not yet" },
                  { value: "yes", label: "Yes, I sent it" },
                ]}
              />
              {d.sent ? (
                <Field label="Sent on">
                  <DateInput value={d.sentOn} max={today} onChange={(e) => edit("sentOn", e.target.value)} className="max-w-44" />
                </Field>
              ) : null}
            </fieldset>
          </>
        ) : null}

        {duplicate ? (
          <Callout
            tone="caution"
            title="You already have this job"
            action={
              <ButtonLink size="sm" href={appPath({ id: Number(duplicate.id), slug: duplicate.slug })} onClick={close}>
                Open {duplicate.company_name}
              </ButtonLink>
            }
          >
            {duplicate.company_name} · {duplicate.role}. Adding it again makes a second copy.
          </Callout>
        ) : null}

        {error ? (
          <p role="alert" className={cx("rounded-[12px] bg-danger-soft px-3 py-2 text-[15px] text-danger")}>
            {error}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}

function ModeLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center justify-center gap-1.5">
      {icon}
      {children}
    </span>
  );
}
