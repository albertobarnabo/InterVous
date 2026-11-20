"use client";
// The filter rail: Tags (with Untagged, and a box to find or add a tag), tags Suggested by the About
// industries, Standing, and Gaps. Every option is a toggle with a number: how many companies you get by
// turning it on, counting every other filter but not its own facet (lib/core facetCounts), so picking
// Fintech leaves the other tags' numbers alone. Inside a facet the picks widen the list ("any of
// these"); across facets they narrow it.
// "All companies" is a server list: tag numbers are then everyone's (tags are shared), Standing,
// Untagged and Suggested need your applications so they are off, and the gaps filter without numbers.
// The same component fills the phone's Filters sheet.
import { Check, Plus, Settings2, Sparkles } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { COMPANY_STANDINGS, type CompanyGap, type FacetCounts, type IndustrySuggestion } from "../../../../../lib/core";
import { Button, TONES, controlClass, cx, phaseVars, useToast } from "@/ui";
import { createTag, tagCompanies, type CompanyTagWithCount } from "../_lib/companies";
import type { CompanyPatch, CompanyScope, CompanyState } from "../_lib/useCompanyState";

/** Tags listed before "Show all". */
const TAGS_SHOWN = 8;
/** Suggestions listed at most. */
const SUGGESTIONS_SHOWN = 3;

const ONLY_MINE = "Only for companies you applied to";

export type FilterRailProps = {
  scope: CompanyScope;
  state: Pick<CompanyState, "tags" | "untagged" | "standing" | "missing">;
  onChange: (patch: CompanyPatch) => void;
  /** Every tag, with how many companies carry it (everyone's). null while loading. */
  tags: CompanyTagWithCount[] | null;
  /** The numbers for "Applied to"; null in All companies. */
  facets: FacetCounts | null;
  suggestions: IndustrySuggestion[];
  onManage: () => void;
  className?: string;
};

const companiesWord = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;

/** A toggle row: a check square, the label, the number. A 0 is greyed out, and off unless it is on. */
function Option({
  on,
  label,
  count,
  disabled,
  title,
  onToggle,
}: {
  on: boolean;
  label: ReactNode;
  count: number | null;
  disabled?: boolean;
  title?: string;
  onToggle: () => void;
}) {
  // A pick that would show nothing is greyed out; a pick already on stays clickable so it can go off.
  const off = !on && (disabled || count === 0);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-disabled={off || undefined}
      title={title}
      onClick={() => {
        if (!off) onToggle();
      }}
      className={cx(
        "flex min-h-9 w-full items-center gap-2.5 rounded-[10px] px-2 text-left text-small text-ink transition-colors duration-150 pointer-coarse:min-h-11",
        on ? "bg-accent-soft font-medium" : !off && "hover:bg-ink/[0.05]",
        off ? "cursor-default opacity-50" : "cursor-pointer",
      )}
    >
      <span
        aria-hidden
        className={cx(
          "flex size-[18px] shrink-0 items-center justify-center rounded-[5px]",
          on ? "bg-accent text-accent-ink" : "bg-white/70 shadow-[inset_0_0_0_1.5px_rgba(15,23,42,0.22)]",
        )}
      >
        {on ? <Check size={13} strokeWidth={3} /> : null}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2">{label}</span>
      {count !== null ? (
        <span className="iv-num shrink-0 text-caption text-ink-2">
          {count}
          <span className="sr-only"> {count === 1 ? "company" : "companies"}</span>
        </span>
      ) : null}
    </button>
  );
}

function Heading({ children, action, id }: { children: ReactNode; action?: ReactNode; id: string }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-2 px-2">
      <h3 id={id} className="text-caption font-semibold tracking-[0.06em] text-ink-2 uppercase">
        {children}
      </h3>
      {action}
    </div>
  );
}

export function FilterRail({ scope, state, onChange, tags, facets, suggestions, onManage, className }: FilterRailProps) {
  const { show } = useToast();
  // The rail is drawn twice (beside the list, and in the phone's sheet), so its ids are per copy.
  const uid = useId();
  const mine = scope === "mine";
  const [find, setFind] = useState("");
  const [allShown, setAllShown] = useState(false);
  const [making, setMaking] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const picked = new Set(state.tags);
  const countOf = (t: CompanyTagWithCount) => (mine ? (facets?.tags[t.id] ?? 0) : t.count);
  const q = find.trim().toLowerCase();
  const exact = (tags ?? []).find((t) => t.name.trim().toLowerCase() === q) ?? null;
  // Tags no company here carries would only list dead ends: they show when picked or searched for.
  const listed = (tags ?? []).filter((t) => (q ? t.name.toLowerCase().includes(q) : picked.has(t.id) || countOf(t) > 0));
  const shown = q || allShown ? listed : listed.slice(0, TAGS_SHOWN);
  const facetPicks = state.tags.length + (state.untagged ? 1 : 0);

  const toggleTag = (id: string) => onChange({ tags: picked.has(id) ? state.tags.filter((x) => x !== id) : [...state.tags, id] });
  const toggleStanding = (id: (typeof COMPANY_STANDINGS)[number]["id"]) =>
    onChange({ standing: state.standing.includes(id) ? state.standing.filter((x) => x !== id) : [...state.standing, id] });
  const toggleGap = (g: CompanyGap) => onChange({ missing: state.missing.includes(g) ? state.missing.filter((x) => x !== g) : [...state.missing, g] });

  /** Enter in the box: filter by the tag of that name, or make the tag when there is none. */
  const findOrAdd = async () => {
    const name = find.trim();
    if (!name || creating) return;
    if (exact) {
      if (!picked.has(exact.id)) toggleTag(exact.id);
      setFind("");
      return;
    }
    setCreating(true);
    try {
      const t = await createTag(name);
      show({ text: `Tag ${t.name} is ready. Put it on companies with + Tag, or select several.` });
      setFind("");
    } catch (e) {
      show({ kind: "error", text: e instanceof Error ? e.message : "The tag was not created. Try again." });
    } finally {
      setCreating(false);
    }
  };

  /** Make tag: the industry's tag (made if needed) on exactly the companies listed, with Undo. */
  const makeTag = async (s: IndustrySuggestion) => {
    setMaking(s.name);
    try {
      const tag = s.tagId ? { id: s.tagId, name: s.name } : await createTag(s.name);
      const r = await tagCompanies(tag.id, s.ids, true);
      const done = r.total - r.failed.length;
      show({
        kind: r.failed.length ? "error" : "success",
        text: r.failed.length
          ? `${tag.name} put on ${done} of ${r.total} companies. ${r.error ?? "The others were refused."}`
          : `${tag.name} put on ${companiesWord(r.total)}.`,
        action: r.changed.length
          ? {
              label: "Undo",
              run: () =>
                tagCompanies(tag.id, r.changed, false)
                  .then(() => show({ text: "Undone." }))
                  .catch((e) => show({ kind: "error", text: e instanceof Error ? e.message : "It was not undone. Try again." })),
            }
          : undefined,
      });
    } catch (e) {
      show({ kind: "error", text: e instanceof Error ? e.message : "The tag was not made. Try again." });
    } finally {
      setMaking(null);
    }
  };

  return (
    <div className={cx("flex flex-col gap-5", className)}>
      <section aria-labelledby={`${uid}-tags`} className="flex flex-col gap-0.5">
        <Heading
          id={`${uid}-tags`}
          action={
            <Button size="sm" variant="quiet" icon={Settings2} onClick={onManage} aria-label="Manage tags" className="-mr-2 h-7 px-2.5">
              Manage
            </Button>
          }
        >
          Tags
        </Heading>
        {tags === null ? (
          <p className="px-2 py-1 text-small text-ink-2">Loading tags…</p>
        ) : (
          <>
            {shown.map((t) => (
              <Option key={t.id} on={picked.has(t.id)} label={<span className="truncate">{t.name}</span>} count={countOf(t)} onToggle={() => toggleTag(t.id)} />
            ))}
            {!q && !allShown && listed.length > TAGS_SHOWN ? (
              <button type="button" onClick={() => setAllShown(true)} className="cursor-pointer rounded-[10px] px-2 py-1.5 text-left text-small font-medium text-accent hover:bg-ink/[0.05]">
                Show all {listed.length} tags
              </button>
            ) : null}
            {q && !listed.length ? <p className="px-2 py-1 text-small text-ink-2">No tag called “{find.trim()}” yet.</p> : null}
            <Option
              on={state.untagged}
              label="Untagged"
              count={mine ? (facets?.untagged ?? 0) : null}
              disabled={!mine}
              title={mine ? undefined : ONLY_MINE}
              onToggle={() => onChange({ untagged: !state.untagged })}
            />
            {!mine ? <p className="px-2 text-caption text-ink-2">Untagged: {ONLY_MINE.toLowerCase()}.</p> : null}
            <form
              className="mt-1.5 flex gap-1.5 px-0.5"
              onSubmit={(e) => {
                e.preventDefault();
                void findOrAdd();
              }}
            >
              <label htmlFor={`${uid}-find-tag`} className="sr-only">
                Find or add a tag
              </label>
              <input
                id={`${uid}-find-tag`}
                value={find}
                onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && find) {
                    e.preventDefault();
                    e.stopPropagation();
                    setFind("");
                  }
                }}
                placeholder="Find or add a tag…"
                autoComplete="off"
                spellCheck={false}
                className={cx(controlClass, "h-10 min-w-0 flex-1 text-[16px] lg:text-small")}
              />
              {q && !exact ? (
                <Button type="submit" size="sm" icon={Plus} loading={creating} className="h-10" aria-label={`Add the tag ${find.trim()}`}>
                  Add
                </Button>
              ) : null}
            </form>
            {facetPicks >= 2 ? <p className="px-2 pt-1 text-caption text-ink-2">Any of these</p> : null}
          </>
        )}
      </section>

      {mine && suggestions.length ? (
        <section aria-labelledby={`${uid}-suggested`} className="flex flex-col gap-1">
          <Heading id={`${uid}-suggested`}>Suggested</Heading>
          <p className="px-2 text-caption text-ink-2">From the industries in About.</p>
          <ul className="flex flex-col gap-1.5 px-1 pt-1">
            {suggestions.slice(0, SUGGESTIONS_SHOWN).map((s) => (
              // The name gets the whole line (a narrow rail would cut it); the button sits under it, at its end.
              <li key={s.name} className="flex flex-col items-stretch gap-1.5 rounded-[14px] border border-dashed border-accent/40 p-2">
                <span title={s.name} className="inline-flex min-w-0 items-center gap-1.5 px-1 text-small text-ink">
                  <Sparkles aria-hidden size={13} strokeWidth={2.25} className="shrink-0 text-accent" />
                  <span className="truncate">{s.name}</span>
                  <span className="iv-num shrink-0 text-caption text-ink-2">
                    {s.ids.length}
                    <span className="sr-only"> {s.ids.length === 1 ? "company" : "companies"}</span>
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="primary"
                  loading={making === s.name}
                  disabled={!!making && making !== s.name}
                  onClick={() => void makeTag(s)}
                  aria-label={`${s.tagId ? "Put the tag" : "Make the tag"} ${s.name} on ${companiesWord(s.ids.length)}`}
                  className="h-8 self-end"
                >
                  {s.tagId ? "Tag them" : "Make tag"}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby={`${uid}-standing`} className="flex flex-col gap-0.5">
        <Heading id={`${uid}-standing`}>Standing</Heading>
        {!mine ? <p className="px-2 pb-1 text-caption text-ink-2">{ONLY_MINE}.</p> : null}
        {COMPANY_STANDINGS.map((s) => {
          const color = phaseVars(s.phase).fg;
          return (
            <Option
              key={s.id}
              on={state.standing.includes(s.id)}
              disabled={!mine}
              title={mine ? undefined : ONLY_MINE}
              label={
                <>
                  {/* The dot is the colour the row's application dots use (Not sent is a ring: nothing went out). */}
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={s.id === "not_sent" ? { boxShadow: `inset 0 0 0 2px ${color}` } : { background: color }}
                  />
                  <span className="truncate">{s.label}</span>
                </>
              }
              count={mine ? (facets?.standing[s.id] ?? 0) : null}
              onToggle={() => toggleStanding(s.id)}
            />
          );
        })}
      </section>

      <section aria-labelledby={`${uid}-gaps`} className="flex flex-col gap-0.5">
        <Heading id={`${uid}-gaps`}>Gaps</Heading>
        <Option on={state.missing.includes("logo")} label="No logo" count={mine ? (facets?.noLogo ?? 0) : null} onToggle={() => toggleGap("logo")} />
        <Option
          on={state.missing.includes("careers")}
          label="No careers link"
          count={mine ? (facets?.noCareers ?? 0) : null}
          onToggle={() => toggleGap("careers")}
        />
      </section>
    </div>
  );
}

/** The rail as a sticky glass card beside the list (wide screens), with its one teal corner glow. */
export function RailCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <aside
      aria-label="Filters"
      className={cx("iv-glass sticky top-6 max-h-[calc(100dvh-48px)] self-start overflow-y-auto overscroll-contain rounded-lg p-3", className)}
    >
      <span aria-hidden className={cx("pointer-events-none absolute -top-20 -left-20 size-52 rounded-full opacity-60 blur-3xl", TONES.primary.soft)} />
      <div className="relative">{children}</div>
    </aside>
  );
}
