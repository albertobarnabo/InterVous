"use client";
// The slide-over for one company. At the top its logo, careers website and tags, with at most two
// more its About industry suggests (dashed: one click puts them on). Then its record as four numbers,
// its applications as a timeline of marks, and About as fact tiles. The footer keeps Delete, Edit and
// Add a job here, and adds Next (j) and Previous (k), so a list can be worked through without closing
// the panel: with Untagged on, tag a company, press j, and the next untagged one opens.

import { ArrowUpRight, Briefcase, Building2, ChevronLeft, ChevronRight, ImagePlus, Link2, Pencil, Plus, Send, Sparkles, Trash2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { companyRecord, nextAfter, prevBefore, suggestTags, type TagSuggestion } from "../../../../../lib/core";
import { useSettings, type Application } from "../../../../../lib/data";
import { Button, Callout, CompanyMark, ConfirmDialog, Field, IconButton, Input, Sheet, Skeleton, TONES, Textarea, cx, isTypingTarget, useToast, type Tone } from "@/ui";
import { buildItems, type AppItem } from "@/features/applications/model";
import { openNewApplicationWith } from "@/features/new-application/events";
import {
  createTag,
  deleteCompany,
  displayUrl,
  getCompanyByName,
  getCompanyInfo,
  listTags,
  normalizeWebsite,
  onCompaniesChanged,
  researchCompany,
  saveLogo,
  saveCompanyInfo,
  saveWebsite,
  setCompanyTags,
  type CompanyInfo,
  type CompanyTag,
  type CompanyWithTags,
  type TagDelta,
} from "../_lib/companies";
import { CompanyRecordTiles } from "./CompanyRecord";
import { CompanyTimeline, byNewest } from "./CompanyTimeline";
import { FACTS, FactTiles, type FactKey } from "./FactTiles";
import { TagPicker } from "./TagPicker";

/** Every company's application items by company id: a Map (as CompaniesView memoizes it) or a plain record. */
export type ItemsByCompany = ReadonlyMap<string, readonly AppItem[]> | Readonly<Record<string, readonly AppItem[] | undefined>>;

export type CompanyPanelProps = {
  /** The company to show; null closes the sheet (the last company stays drawn while it slides out). */
  company: CompanyWithTags | null;
  /** The company's applications. Read only when `itemsByCompany` has no entry for it. */
  apps?: Application[];
  appsLoading: boolean;
  today: string;
  tavily: boolean;
  onClose: () => void;
  onEdit: (c: CompanyWithTags) => void;
  onLogo: (c: CompanyWithTags) => void;
  onLinkApp: (c: CompanyWithTags) => void;
  /**
   * Every company's applications as list items (useApplicationItems, split with belongsTo), so the
   * panel shows the same marks as the list without building them again. Without it, the panel
   * builds the open company's items from `apps`.
   */
  itemsByCompany?: ItemsByCompany;
  /** The ids the list shows, in its order and across all its pages: where Next (j) and Previous (k) go. */
  visibleIds?: readonly string[];
  /** Opens another company in the panel, for Next and Previous. Without it (or `visibleIds`) there is no Next. */
  onOpen?: (companyId: string) => void;
  /** The list shows untagged companies only: Next reads "Next untagged". */
  untaggedMode?: boolean;
};

type Draft = { description: string } & Record<FactKey, string>;

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** The icon chip before a section title, in the colour family of what the section is about (as on Home). */
function TitleChip({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return (
    <span aria-hidden className={cx("flex size-8 shrink-0 items-center justify-center rounded-[10px]", TONES[tone].chip)}>
      <Icon size={16} strokeWidth={2.25} />
    </span>
  );
}

/** The careers website label, with the briefcase in the tertiary colour: you send your applications there. */
const careersLabel = (
  <span className="inline-flex items-center gap-1.5">
    <Briefcase aria-hidden size={14} strokeWidth={2} className={TONES.tertiary.text} />
    Careers website
  </span>
);

const toDraft = (i: Partial<CompanyInfo> | null): Draft => ({
  description: i?.description ?? "",
  industry: i?.industry ?? "",
  headquarters: i?.headquarters ?? "",
  founded: i?.founded ?? "",
  employee_count: i?.employee_count ?? "",
});

function itemsOf(map: ItemsByCompany | undefined, id: string): readonly AppItem[] | undefined {
  if (!map) return undefined;
  return map instanceof Map ? map.get(id) : (map as Readonly<Record<string, readonly AppItem[] | undefined>>)[id];
}

export function CompanyPanel({
  company,
  apps,
  appsLoading,
  today,
  tavily,
  onClose,
  onEdit,
  onLogo,
  onLinkApp,
  itemsByCompany,
  visibleIds,
  onOpen,
  untaggedMode = false,
}: CompanyPanelProps) {
  const { show } = useToast();
  const settings = useSettings();
  const [last, setLast] = useState<CompanyWithTags | null>(company);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (company) setLast(company);
  }, [company]);
  const c = company ?? last;

  // The open company's applications, newest first: the list's own items when it passes them,
  // otherwise built here from its applications (each item depends only on its own application).
  const items = useMemo(() => {
    if (!c) return [];
    const given = itemsOf(itemsByCompany, c.id);
    const list = given ? [...given] : apps?.length ? buildItems(apps, settings.data, today) : [];
    return list.sort(byNewest);
  }, [c, itemsByCompany, apps, settings.data, today]);

  // The list as it last stood with the open company in it. When tagging makes the company drop out
  // (Untagged on), its old place is still known, so Next opens the one that came after it.
  const [before, setBefore] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (company && visibleIds?.includes(company.id)) setBefore(visibleIds);
  }, [company, visibleIds]);

  const canStep = !!(c && visibleIds && onOpen);
  const step = useCallback(
    (dir: 1 | -1) => {
      if (!c || !visibleIds || !onOpen) return;
      const id = dir > 0 ? nextAfter(visibleIds, c.id, before) : prevBefore(visibleIds, c.id, before);
      if (id) onOpen(id);
      else
        show({
          kind: "info",
          text:
            dir < 0
              ? "This is the first company in the list."
              : untaggedMode
                ? "No untagged company is left in this list."
                : "That was the last company in the list.",
        });
    },
    [c, visibleIds, onOpen, before, untaggedMode, show],
  );

  // j / k step through the list and t opens the tag picker, while the panel has the focus (not a
  // dialog opened over it, not a text field). Focus can fall to the page body when the element that
  // had it goes away (a timeline row of the previous company), so the body counts as the panel too.
  useEffect(() => {
    if (!company) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || confirm || isTypingTarget(e.target)) return;
      if (e.key !== "j" && e.key !== "k" && e.key !== "t") return;
      const dialog = rootRef.current?.closest('[role="dialog"]');
      const t = e.target;
      if (!(t instanceof Node) || !(dialog?.contains(t) || t === document.body)) return;
      if (e.key === "t") {
        const trigger = rootRef.current?.querySelector<HTMLButtonElement>("[data-panel-tag-trigger]");
        if (!trigger) return;
        e.preventDefault();
        trigger.click();
        return;
      }
      if (!canStep) return;
      e.preventDefault();
      step(e.key === "j" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [company, confirm, canStep, step]);

  const position = c && visibleIds ? visibleIds.indexOf(c.id) : -1;
  const count = visibleIds?.length ?? 0;

  return (
    <>
      <Sheet
        open={!!company}
        onClose={onClose}
        title={c?.name ?? ""}
        footer={
          c ? (
            <>
              {canStep ? (
                // Its own line, above the actions: Next is pressed over and over while working through a list.
                <div className="flex w-full items-center gap-2">
                  <span className="iv-num mr-auto text-caption text-ink-2">
                    {position >= 0
                      ? `${position + 1} of ${count}`
                      : untaggedMode
                        ? `${count} untagged ${count === 1 ? "company" : "companies"} left`
                        : `${count} ${count === 1 ? "company" : "companies"} in the list`}
                  </span>
                  <IconButton label="Previous company" title="Previous company (k)" icon={ChevronLeft} variant="secondary" aria-keyshortcuts="k" onClick={() => step(-1)} />
                  <Button onClick={() => step(1)} title={`${untaggedMode ? "Next untagged company" : "Next company"} (j)`} aria-keyshortcuts="j" className="pr-3.5">
                    <span className="inline-flex items-center gap-1">
                      {untaggedMode ? "Next untagged" : "Next"}
                      <ChevronRight aria-hidden size={16} strokeWidth={2} />
                    </span>
                  </Button>
                </div>
              ) : null}
              {/* On a phone the word goes, so Delete, Edit and Add a job here still fit on one line. */}
              <IconButton label="Delete company" icon={Trash2} onClick={() => setConfirm(true)} className="mr-auto text-ink-2 hover:text-danger sm:hidden" />
              <Button variant="quiet" icon={Trash2} onClick={() => setConfirm(true)} className="mr-auto text-ink-2 hover:text-danger max-sm:hidden">
                Delete
              </Button>
              <Button icon={Pencil} onClick={() => onEdit(c)}>
                Edit
              </Button>
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => {
                  onClose();
                  openNewApplicationWith({ company: c.name });
                }}
              >
                Add a job here
              </Button>
            </>
          ) : null
        }
      >
        {c ? (
          <div ref={rootRef}>
            <PanelBody company={c} items={items} itemsLoading={appsLoading && !items.length} today={today} tavily={tavily} onLogo={onLogo} onLinkApp={onLinkApp} />
          </div>
        ) : null}
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={c ? `Delete ${c.name}?` : "Delete this company?"}
        body={
          items.length
            ? `Its ${items.length === 1 ? "application stays" : `${items.length} applications stay`}, just without a company link. This cannot be undone.`
            : "This cannot be undone."
        }
        confirmLabel="Delete company"
        loading={deleting}
        onConfirm={async () => {
          if (!c) return;
          setDeleting(true);
          try {
            await deleteCompany(c.id);
            show({ text: `${c.name} deleted.` });
            setConfirm(false);
            onClose();
          } catch (e) {
            show({ kind: "error", text: message(e, "It was not deleted. Try again.") });
          } finally {
            setDeleting(false);
          }
        }}
      />
    </>
  );
}

function PanelBody({
  company,
  items,
  itemsLoading,
  today,
  tavily,
  onLogo,
  onLinkApp,
}: {
  company: CompanyWithTags;
  items: readonly AppItem[];
  itemsLoading: boolean;
  today: string;
  tavily: boolean;
  onLogo: (c: CompanyWithTags) => void;
  onLinkApp: (c: CompanyWithTags) => void;
}) {
  // About is read here, not only in its section: its industry suggests the hero's tags.
  const [info, setInfo] = useState<CompanyInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setInfoLoading(true);
    getCompanyInfo(company.id)
      .then((i) => live && setInfo(i))
      .catch(() => live && setInfo(null))
      .finally(() => live && setInfoLoading(false));
    return () => {
      live = false;
    };
  }, [company.id]);

  const record = useMemo(() => companyRecord(items.map((it) => it.d)), [items]);

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <CompanyMark key={company.logo_url ?? "none"} name={company.name} logoUrl={company.logo_url} size={64} className="rounded-[16px]" />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <CareersLink company={company} />
            <Button size="sm" variant="secondary" icon={ImagePlus} onClick={() => onLogo(company)}>
              {company.logo_url ? "Change logo" : "Add logo"}
            </Button>
          </div>
        </div>
        <PanelTags company={company} industry={infoLoading ? null : (info?.industry ?? null)} />
      </div>

      {record.total ? <CompanyRecordTiles record={record} /> : null}

      <section aria-labelledby="company-apps">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="company-apps" className="flex items-center gap-2.5 text-[18px] font-semibold text-ink">
            <TitleChip icon={Send} tone="tertiary" />
            Applications
          </h3>
          <Button size="sm" variant="secondary" icon={Link2} onClick={() => onLinkApp(company)}>
            Link an application
          </Button>
        </div>
        {itemsLoading ? (
          <div className="mt-3 flex flex-col gap-2">
            <Skeleton className="h-16 rounded-[14px]" />
            <Skeleton className="h-16 rounded-[14px]" />
          </div>
        ) : items.length === 0 ? (
          <p className="mt-2 text-[15px] text-ink-2">None yet. Add a job here, or link one of your applications.</p>
        ) : (
          <CompanyTimeline items={items} today={today} />
        )}
      </section>

      <About company={company} tavily={tavily} info={info} loading={infoLoading} onSaved={setInfo} />
    </div>
  );
}

/**
 * The company's tags as chips with ×, "+ Tag" (the shared TagPicker), and at most two dashed
 * suggestions read from its About industry. Every change saves at once and says so, with Undo.
 * The chips are drawn from a local copy so a removal shows at once; the copy is replaced by the
 * saved tags whenever the page refetches the company, and after any company change (a change made
 * in the TagPicker, an Undo, a tag renamed in the manager) it is read again from the server.
 */
function PanelTags({ company, industry }: { company: CompanyWithTags; industry: string | null }) {
  const { show } = useToast();
  const [tags, setTags] = useState<CompanyTag[]>(company.tags);
  const [allTags, setAllTags] = useState<CompanyTag[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  useEffect(() => setTags(company.tags), [company]);

  const refresh = useCallback(() => {
    const n = ++seq.current;
    getCompanyByName(company.name)
      .then((fresh) => {
        if (seq.current === n && fresh?.id === company.id) setTags(fresh.tags);
      })
      .catch(() => {});
    listTags()
      .then((all) => seq.current === n && setAllTags(all))
      .catch(() => {});
  }, [company.id, company.name]);

  useEffect(() => {
    listTags()
      .then(setAllTags)
      .catch(() => {});
  }, []);
  useEffect(() => onCompaniesChanged(refresh), [refresh]);

  const companyIds = useMemo(() => [company.id], [company.id]);
  const assigned = useMemo(() => new Set(tags.map((t) => t.id)), [tags]);
  const suggestions = useMemo(() => (industry ? suggestTags(industry, allTags, assigned) : []), [industry, allTags, assigned]);

  /** Puts back what a change did. An Undo is a write too, so it says how it went. */
  const undo = (d: TagDelta) =>
    setCompanyTags(company.id, d.removed, d.added)
      .then(() => show({ text: "Undone." }))
      .catch((e) => show({ kind: "error", text: message(e, "It was not undone. Try again.") }));

  /** After a chip goes away its button goes too: keep the keyboard where it was, not on the page. */
  const refocus = (index: number) =>
    requestAnimationFrame(() => {
      const root = groupRef.current;
      if (!root) return;
      const removes = root.querySelectorAll<HTMLButtonElement>("[data-tag-remove]");
      (removes[index] ?? removes[index - 1] ?? root.querySelector<HTMLButtonElement>("[data-panel-tag-trigger]"))?.focus();
    });

  const remove = async (t: CompanyTag, index: number) => {
    const was = tags;
    setBusy(t.id);
    setTags((ts) => ts.filter((x) => x.id !== t.id));
    refocus(index);
    try {
      const d = await setCompanyTags(company.id, [], [t.id]);
      show({ text: `${t.name} removed from ${company.name}.`, action: d.removed.length ? { label: "Undo", run: () => undo(d) } : undefined });
    } catch (e) {
      setTags(was);
      show({ kind: "error", text: message(e, `${t.name} was not removed. Try again.`) });
    } finally {
      setBusy(null);
    }
  };

  const addSuggested = async (s: TagSuggestion) => {
    setBusy(`suggested:${s.name}`);
    try {
      // createTag reuses a tag of the same name (someone may have just made it), so no twin appears.
      const tag = (s.tagId && allTags.find((t) => t.id === s.tagId)) || (await createTag(s.name));
      const d = await setCompanyTags(company.id, [tag.id], []);
      setTags((ts) => (ts.some((x) => x.id === tag.id) ? ts : [...ts, tag]));
      show({
        text: s.tagId ? `${tag.name} added to ${company.name}.` : `New tag ${tag.name}, added to ${company.name}.`,
        action: d.added.length ? { label: "Undo", run: () => undo(d) } : undefined,
      });
      // The suggestions go once one is taken: the keyboard moves to "+ Tag".
      requestAnimationFrame(() => groupRef.current?.querySelector<HTMLButtonElement>("[data-panel-tag-trigger]")?.focus());
    } catch (e) {
      show({ kind: "error", text: message(e, `${s.name} was not added. Try again.`) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={groupRef} role="group" aria-label={`Tags of ${company.name}`} className="flex flex-wrap items-center gap-2">
      {tags.map((t, i) => (
        <span
          key={t.id}
          className="inline-flex h-8 max-w-full min-w-0 items-center gap-0.5 rounded-full bg-white/70 pr-1 pl-3 text-small font-medium text-ink-2 shadow-[0_0_0_0.5px_rgba(15,23,42,0.12)] pointer-coarse:h-10"
        >
          <span className="truncate">{t.name}</span>
          <button
            type="button"
            data-tag-remove
            disabled={busy === t.id}
            onClick={() => void remove(t, i)}
            aria-label={`Remove the tag ${t.name}`}
            title={`Remove ${t.name}`}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-ink/[0.08] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 pointer-coarse:size-8"
          >
            <X aria-hidden size={14} strokeWidth={2.25} />
          </button>
        </span>
      ))}
      {/* No onChanged: every tag write announces itself (onCompaniesChanged), and refresh listens to that. */}
      <TagPicker
        companyIds={companyIds}
        assigned={assigned}
        align="start"
        label={`Tags of ${company.name}`}
        trigger={(open) => (
          <button
            type="button"
            data-panel-tag-trigger
            onClick={open}
            aria-keyshortcuts="t"
            title="Add or remove tags (t)"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-small font-medium text-ink-2 shadow-[inset_0_0_0_1px_rgba(15,23,42,0.14)] transition-colors hover:bg-white/80 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent pointer-coarse:h-10"
          >
            <Plus aria-hidden size={14} strokeWidth={2.25} />
            <span className="sr-only">Add or remove a </span>
            {tags.length ? "Tag" : "Add a tag"}
          </button>
        )}
      />
      {suggestions.length ? (
        <>
          <span aria-hidden className="ml-1 text-caption text-ink-2">
            Suggested
          </span>
          {suggestions.map((s) => (
            <button
              key={s.name}
              type="button"
              disabled={busy !== null}
              aria-busy={busy === `suggested:${s.name}` || undefined}
              onClick={() => void addSuggested(s)}
              title={`Suggested by its industry${industry ? ` (${industry})` : ""}`}
              className={cx(
                "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-dashed border-accent-vivid px-3 text-small font-medium transition-colors",
                "hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 pointer-coarse:h-10",
                TONES.primary.text,
              )}
            >
              <Plus aria-hidden size={14} strokeWidth={2.25} />
              <span className="sr-only">Add the suggested tag </span>
              {s.name}
            </button>
          ))}
        </>
      ) : null}
    </div>
  );
}

/** The careers website, where the company posts its jobs: a link, added or changed right here. */
function CareersLink({ company }: { company: CompanyWithTags }) {
  const { show } = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setEditing(false);
    setError(null);
  }, [company.id]);

  const start = () => {
    setValue(company.website ?? "");
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const link = normalizeWebsite(value);
      await saveWebsite(company.id, link);
      setEditing(false);
      show({ text: link ? "Careers website saved." : "Careers website removed." });
    } catch (e) {
      setError(message(e, "It was not saved. Try again."));
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <form
        className="flex w-full flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={careersLabel} hint="Where they post their jobs. Leave it empty to remove it.">
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              // Esc leaves the field, not the whole panel.
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setEditing(false);
              }
            }}
            placeholder="acme.com/careers"
            inputMode="url"
            autoComplete="off"
            autoFocus
          />
        </Field>
        {error ? (
          <p role="alert" className="text-[14px] text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" size="sm" variant="primary" loading={saving}>
            Save
          </Button>
          <Button size="sm" variant="quiet" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }
  if (!company.website) {
    return (
      <Button size="sm" variant="secondary" icon={Briefcase} onClick={start} className="[&>svg]:text-tertiary">
        Add careers website
      </Button>
    );
  }
  return (
    <div className="flex max-w-full items-center gap-1">
      <a
        href={company.website}
        target="_blank"
        rel="noopener noreferrer"
        className={cx("inline-flex min-w-0 cursor-pointer items-center gap-1 text-[15px] font-medium underline-offset-4 hover:underline", TONES.tertiary.text)}
      >
        <Briefcase aria-hidden size={15} className="shrink-0" />
        <span className="truncate">{displayUrl(company.website)}</span>
        <ArrowUpRight aria-hidden size={15} className="shrink-0" />
        <span className="sr-only">(careers website, opens in a new tab)</span>
      </a>
      <IconButton size="sm" label="Change careers website" icon={Pencil} onClick={start} className="text-ink-3" />
    </div>
  );
}

function About({
  company,
  tavily,
  info,
  loading,
  onSaved,
}: {
  company: CompanyWithTags;
  tavily: boolean;
  info: CompanyInfo | null;
  loading: boolean;
  onSaved: (info: CompanyInfo) => void;
}) {
  const { show } = useToast();
  const [editing, setEditing] = useState(false);
  const [fromWeb, setFromWeb] = useState(false);
  const [draft, setDraft] = useState<Draft>(toDraft(null));
  const [researching, setResearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditing(false);
    setFromWeb(false);
    setError(null);
  }, [company.id]);

  const hasInfo = useMemo(() => !!info && Object.values(toDraft(info)).some((v) => v.trim()), [info]);

  const research = async () => {
    setResearching(true);
    setError(null);
    try {
      const r = await researchCompany(company);
      setDraft(toDraft(r));
      setFromWeb(true);
      setEditing(true);
      // A found careers website and logo are saved straight away, but never replace what the company has.
      if (r.website && !company.website) {
        await saveWebsite(company.id, r.website)
          .then(() => show({ text: "Careers website found on the web. Change it any time." }))
          .catch(() => undefined);
      }
      if (r.logo_url && !company.logo_url) {
        await saveLogo(company.id, r.logo_url)
          .then(() => show({ text: "Logo added from the web. Change it any time." }))
          .catch(() => undefined);
      }
    } catch (e) {
      setError(message(e, "Auto-fill found nothing. Try again or fill it in yourself."));
    } finally {
      setResearching(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const t = (s: string) => s.trim() || null;
      const saved = await saveCompanyInfo({
        company_id: company.id,
        description: t(draft.description),
        industry: t(draft.industry),
        headquarters: t(draft.headquarters),
        founded: t(draft.founded),
        employee_count: t(draft.employee_count),
      });
      onSaved(saved);
      setEditing(false);
      setFromWeb(false);
      show({ text: "Saved." });
    } catch (e) {
      setError(message(e, "It was not saved. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="about-company">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="about-company" className="flex items-center gap-2.5 text-[18px] font-semibold text-ink">
          <TitleChip icon={Building2} tone="primary" />
          About
        </h3>
        {!editing ? (
          <div className="flex gap-2">
            <Button size="sm" icon={Sparkles} loading={researching} disabled={!tavily} onClick={research} className="[&>svg]:text-accent">
              {researching ? "Searching the web…" : "Auto-fill"}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              icon={Pencil}
              onClick={() => {
                setDraft(toDraft(info));
                setFromWeb(false);
                setEditing(true);
              }}
            >
              Edit
            </Button>
          </div>
        ) : null}
      </div>
      {!tavily && !editing ? (
        <p className="mt-1 text-[14px] text-ink-2">
          Auto-fill needs a Tavily key.{" "}
          <Link href="/settings#api-keys" className="cursor-pointer font-medium text-accent underline underline-offset-4">
            Add it in Settings
          </Link>
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      {editing ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {fromWeb ? (
            <Callout tone="info" icon={Sparkles}>
              Found on the web. Check it before you save: nothing is stored until you do.
            </Callout>
          ) : null}
          <Field label="What they do">
            <Textarea
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
              rows={4}
              placeholder="One or two sentences"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {FACTS.map(({ key, label }) => (
              <Field key={key} label={label}>
                <Input value={draft[key]} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
              </Field>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="quiet"
              onClick={() => {
                setEditing(false);
                setFromWeb(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save
            </Button>
          </div>
        </form>
      ) : loading ? (
        <Skeleton lines={3} className="mt-3" />
      ) : hasInfo && info ? (
        <div className="mt-3">
          <FactTiles info={info} />
        </div>
      ) : (
        <p className="mt-2 text-[15px] text-ink-2">Nothing saved yet. Auto-fill searches the web for you; Edit lets you write it yourself.</p>
      )}
    </section>
  );
}
