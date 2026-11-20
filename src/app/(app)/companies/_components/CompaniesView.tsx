"use client";
// /companies: a filter rail beside a dense list. The rail filters by tags, by where your applications
// stand and by what a company is missing, with a live number on every option; each row shows marks
// instead of sentences (AppDots, a date leaf, a status pill). Rows can be checked and tagged together.
// "Applied to" is the companies of your applications, filtered and counted here (lib/core
// companies.mjs). "All companies" is a server page of every company, A to Z.
// Everything about the view lives in the URL (useCompanyState), including ?company=<name>, the open
// panel, which the palette and the application page link to.
// Keys (besides the app's own n, /, ?, g): ↑/↓ move through the rows, Enter opens one, x checks it,
// t tags it, [ and ] turn the page, Esc clears the checks and then the search.
import { Building2, ChevronLeft, ChevronRight, Plus, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  COMPANY_STANDINGS,
  companyRecord,
  facetCounts,
  industrySuggestions,
  matchesCompany,
  sortCompanies,
  type CompanyFilters,
} from "../../../../../lib/core";
import { useApplications, useToday } from "../../../../../lib/data";
import {
  Button,
  Callout,
  Chip,
  EmptyState,
  GlassCard,
  IconButton,
  Kbd,
  SegmentedControl,
  Sheet,
  Skeleton,
  controlClass,
  cx,
  isTypingTarget,
} from "@/ui";
import { paginate, type AppItem } from "@/features/applications/model";
import { useApplicationItems } from "@/features/applications/useApplicationItems";
import {
  getCompanyByName,
  keysStatus,
  listCompanies,
  listCompaniesOf,
  listIndustries,
  listTagsWithCounts,
  onCompaniesChanged,
  type CompanyTagWithCount,
  type CompanyWithTags,
} from "../_lib/companies";
import { appsForCompany, belongsTo } from "../_lib/match";
import { useCompanyState, useSearchBox, type CompanySort } from "../_lib/useCompanyState";
import { AppPicker } from "./AppPicker";
import { BulkBar } from "./BulkBar";
import { CompanyEditor } from "./CompanyEditor";
import { CompanyPanel } from "./CompanyPanel";
import { CompanyRow, type CompanyRowData } from "./CompanyRow";
import { FilterRail, RailCard } from "./FilterRail";
import { LogoDialog } from "./LogoDialog";
import { TagManager } from "./TagManager";
import { UnlinkedApps } from "./UnlinkedApps";

const PAGE_SIZE = 30;

const SORTS: Array<{ value: CompanySort; label: string }> = [
  { value: "live", label: "Live first" },
  { value: "az", label: "A–Z" },
];

const companiesWord = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** The row's open button, by company id. */
const rowButton = (id: string) => document.querySelector<HTMLElement>(`[data-row-open="${CSS.escape(id)}"]`);

/**
 * Runs once every dialog has left the page. A dialog hands focus back as it unmounts, so this waits a
 * moment longer to have the last word. Gives up after a few seconds (another dialog opened instead).
 */
function afterDialogsGone(run: () => void) {
  const done = () => {
    watch.disconnect();
    clearTimeout(stop);
    setTimeout(run, 50);
  };
  const watch = new MutationObserver(() => {
    if (!document.querySelector("[role=dialog]")) done();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  const stop = setTimeout(() => watch.disconnect(), 4000);
}

export default function CompaniesView() {
  const apps = useApplications();
  const { items } = useApplicationItems();
  const today = useToday();
  const [state, update] = useCompanyState();
  const [q, setQ] = useSearchBox(state.q, update);
  const mineScope = state.scope === "mine";

  // data
  const [version, setVersion] = useState(0);
  const [mine, setMine] = useState<CompanyWithTags[] | null>(null);
  const [mineError, setMineError] = useState<string | null>(null);
  const [industries, setIndustries] = useState<Record<string, string>>({});
  const [tags, setTags] = useState<CompanyTagWithCount[] | null>(null);
  const [server, setServer] = useState<{ data: CompanyWithTags[]; count: number } | null>(null);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [tavily, setTavily] = useState(false);

  // overlays
  const [selected, setSelected] = useState<CompanyWithTags | null>(null);
  const [editor, setEditor] = useState<{ open: boolean; company: CompanyWithTags | null }>({ open: false, company: null });
  const [logoFor, setLogoFor] = useState<CompanyWithTags | null>(null);
  const [linkFor, setLinkFor] = useState<CompanyWithTags | null>(null);
  const [managing, setManaging] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const openEditor = (company: CompanyWithTags | null) => setEditor({ open: true, company });
  const closeEditor = () => setEditor((e) => ({ ...e, open: false }));

  // checked rows (kept with their company, so the bar can still name them once they leave the page)
  const [checked, setChecked] = useState<ReadonlyMap<string, CompanyWithTags>>(new Map());
  const [selectMode, setSelectMode] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusFirstRow = useRef(false);

  useEffect(() => onCompaniesChanged(() => setVersion((v) => v + 1)), []);
  useEffect(() => {
    keysStatus()
      .then((k) => setTavily(Boolean(k?.tavily)))
      .catch(() => {});
  }, []);

  // Your companies: refetched when your applications change (appKey) or after any write.
  const appKey = useMemo(
    () => (apps.data ?? []).map((a) => `${a.id}:${a.company_id ?? ""}:${a.company_name ?? ""}`).join("|"),
    [apps.data],
  );
  useEffect(() => {
    if (!apps.data) {
      if (apps.error) setMineError(apps.error.message);
      return;
    }
    let live = true;
    listCompaniesOf(apps.data)
      .then((list) => {
        if (!live) return;
        setMine(list);
        setMineError(null);
      })
      .catch((e) => live && setMineError(message(e, "The companies did not load.")));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- appKey stands for apps.data
  }, [appKey, version, apps.error]);

  // Their About industries feed the Suggested tags.
  const mineIds = useMemo(() => (mine ?? []).map((c) => c.id).join(","), [mine]);
  useEffect(() => {
    if (!mineIds) return;
    let live = true;
    listIndustries(mineIds.split(","))
      .then((r) => live && setIndustries(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [mineIds, version]);

  // Every tag with everyone's count: the rail's names, and its numbers in All companies.
  useEffect(() => {
    let live = true;
    listTagsWithCounts()
      .then((t) => live && setTags(t))
      .catch(() => live && setTags((t) => t ?? []));
    return () => {
      live = false;
    };
  }, [version]);

  // All companies: one server page.
  const tagsKey = state.tags.join(",");
  const missingKey = state.missing.join(",");
  useEffect(() => {
    if (mineScope) return;
    let live = true;
    setServerLoading(true);
    setServerError(null);
    listCompanies({ page: state.page, pageSize: PAGE_SIZE, query: state.q, tagIds: state.tags, missing: state.missing, sort: "name_asc" })
      .then((r) => live && setServer(r))
      .catch((e) => live && setServerError(message(e, "The companies did not load.")))
      .finally(() => live && setServerLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keys stand for the arrays
  }, [mineScope, state.page, state.q, tagsKey, missingKey, version]);

  // Every company this page knows, by id.
  const byId = useMemo(() => {
    const m = new Map<string, CompanyWithTags>();
    for (const c of mine ?? []) m.set(c.id, c);
    for (const c of server?.data ?? []) m.set(c.id, c);
    return m;
  }, [mine, server]);

  // Each company's applications as list items (belongsTo: by company_id, by name for older rows).
  const itemsByCompany = useMemo(() => {
    const m = new Map<string, AppItem[]>();
    for (const c of byId.values()) m.set(c.id, (items ?? []).filter((it) => belongsTo(it.app, c)));
    return m;
  }, [items, byId]);
  // The panel also gets the open company when the list does not hold it (a deep link to a company
  // outside this scope). Kept apart, so opening a company does not rebuild every row.
  const panelItems = useMemo(() => {
    if (!selected || itemsByCompany.has(selected.id)) return itemsByCompany;
    const m = new Map(itemsByCompany);
    m.set(selected.id, (items ?? []).filter((it) => belongsTo(it.app, selected)));
    return m;
  }, [itemsByCompany, selected, items]);

  const toRow = useCallback(
    (c: CompanyWithTags): CompanyRowData => {
      const its = itemsByCompany.get(c.id) ?? [];
      return {
        id: c.id,
        name: c.name,
        tags: c.tags,
        hasLogo: !!c.logo_url,
        hasCareers: !!c.website,
        industry: industries[c.id] ?? null,
        record: companyRecord(its.map((it) => it.d)),
        company: c,
        items: its,
      };
    },
    [itemsByCompany, industries],
  );

  const mineRows = useMemo(() => (mine ?? []).map(toRow), [mine, toRow]);
  const filters = useMemo<CompanyFilters>(
    () => ({ q, tagIds: state.tags, untagged: state.untagged, standing: state.standing, missing: state.missing }),
    [q, state.tags, state.untagged, state.standing, state.missing],
  );
  const facets = useMemo(() => (mineScope ? facetCounts(mineRows, filters) : null), [mineScope, mineRows, filters]);
  const sorted = useMemo(
    () => (mineScope ? sortCompanies(mineRows.filter((r) => matchesCompany(r, filters)), state.sort) : []),
    [mineScope, mineRows, filters, state.sort],
  );
  const suggestions = useMemo(() => (mineScope ? industrySuggestions(mineRows, null, tags ?? []) : []), [mineScope, mineRows, tags]);
  const serverRows = useMemo(() => (server?.data ?? []).map(toRow), [server, toRow]);

  // A search typed but not yet in the URL already starts again from the first page.
  const page = mineScope && q.trim() !== state.q ? 1 : state.page;
  const view = useMemo(() => {
    if (mineScope) return paginate(sorted, page, PAGE_SIZE);
    const total = server?.count ?? 0;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const start = (state.page - 1) * PAGE_SIZE;
    return { items: serverRows, page: state.page, pages, from: serverRows.length ? start + 1 : 0, to: start + serverRows.length, total };
  }, [mineScope, sorted, page, server, serverRows, state.page]);
  const rows = view.items;
  // The order Next (j) follows in the panel: the whole filtered list, not only this page.
  const visibleIds = useMemo(() => (mineScope ? sorted : serverRows).map((r) => r.id), [mineScope, sorted, serverRows]);

  // A server page past the end (companies deleted, a stale link): go to the last one.
  useEffect(() => {
    if (!mineScope && server && !server.data.length && server.count > 0 && state.page > 1) {
      update({ page: Math.max(1, Math.ceil(server.count / PAGE_SIZE)) });
    }
  }, [mineScope, server, state.page, update]);

  const loading = mineScope ? !mineError && (mine === null || items === undefined) : serverLoading && !server;
  const error = mineScope ? mineError : serverError;
  const activeTags = useMemo(() => new Set(state.tags), [state.tags]);
  const filterCount = state.tags.length + (state.untagged ? 1 : 0) + state.standing.length + state.missing.length;
  const filtered = filterCount > 0 || !!q.trim();

  // ── the open company (?company=<name>) ─────────────────────────────────────

  const companyParam = state.company;
  useEffect(() => {
    if (!companyParam) {
      setSelected(null);
      return;
    }
    const want = companyParam.toLowerCase();
    const local = [...byId.values()].find((c) => c.name.toLowerCase() === want);
    if (local) {
      setSelected(local);
      return;
    }
    let live = true;
    getCompanyByName(companyParam)
      .then((c) => {
        if (!live) return;
        if (c) setSelected(c);
        else update({ company: null });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [companyParam, byId, version, update]);

  useEffect(() => {
    if (!state.add) return;
    openEditor(null);
    // Any write leaves ?add=1 out, so it opens once.
    update({});
  }, [state.add, update]);

  const open = useCallback(
    (c: CompanyWithTags) => {
      setSelected(c);
      setActiveId(c.id);
      update({ company: c.name });
    },
    [update],
  );
  /**
   * For the panel's Next and Previous (j / k): a company id. The list turns to the page that company
   * is on, so the list keeps up with the panel and its row is there to return to when the panel closes.
   */
  const openById = useCallback(
    (id: string) => {
      const c = byId.get(id);
      if (!c) return;
      open(c);
      const i = mineScope ? visibleIds.indexOf(id) : -1;
      const onPage = i < 0 ? null : Math.floor(i / PAGE_SIZE) + 1;
      if (onPage && onPage !== view.page) update({ page: onPage });
    },
    [byId, open, mineScope, visibleIds, view.page, update],
  );
  const closePanel = () => {
    const id = selected?.id ?? null;
    setSelected(null);
    update({ company: null });
    // Back to the row of the company that was open (j may have moved on from the one first opened).
    // A company tagged out of the list (Untagged on) or deleted has no row any more: the row now in
    // its place takes the focus, so the keyboard carries on from the list instead of the page top.
    if (id) afterDialogsGone(() => (rowButton(id) ?? document.querySelector<HTMLElement>('[data-row-open][tabindex="0"]'))?.focus());
  };

  // ── checks ─────────────────────────────────────────────────────────────────

  const selecting = selectMode || checked.size > 0;
  const toggleCheck = useCallback((c: CompanyWithTags, on: boolean) => {
    setChecked((m) => {
      const n = new Map(m);
      if (on) n.set(c.id, c);
      else n.delete(c.id);
      return n;
    });
  }, []);
  const clearChecks = useCallback(() => {
    setChecked(new Map());
    setSelectMode(false);
  }, []);
  // A new search, filter or scope is a new list: checks made on the old one would act out of sight.
  const listKey = `${state.scope}|${q.trim().toLowerCase()}|${tagsKey}|${state.untagged}|${state.standing.join(",")}|${missingKey}`;
  useEffect(() => {
    setChecked((m) => (m.size ? new Map() : m));
  }, [listKey]);
  const checkedNow = useMemo(() => [...checked.keys()].map((id) => byId.get(id) ?? checked.get(id)!), [checked, byId]);
  const assignedOf = useCallback(
    (tagId: string): boolean | "some" => {
      const n = checkedNow.filter((c) => c.tags.some((t) => t.id === tagId)).length;
      return n === 0 ? false : n === checkedNow.length ? true : "some";
    },
    [checkedNow],
  );

  // ── keys ───────────────────────────────────────────────────────────────────

  const goPage = useCallback(
    (p: number) => {
      // Turned from the keyboard inside the list: the first row of the new page takes the focus.
      focusFirstRow.current = !!listRef.current?.contains(document.activeElement);
      update({ page: p });
    },
    [update],
  );
  useEffect(() => {
    if (!focusFirstRow.current) return;
    focusFirstRow.current = false;
    const first = rows[0];
    if (first) rowButton(first.id)?.focus();
  }, [view.page, rows]);

  // A row can leave the list under the keyboard (tagged while Untagged is on, say), taking the focus
  // with it. The row now in its place takes the focus, so ↑/↓ carry on from there.
  const activeIndex = useRef(0);
  useEffect(() => {
    const i = rows.findIndex((r) => r.id === activeId);
    if (i >= 0) {
      activeIndex.current = i;
      return;
    }
    if (!activeId || !rows.length) return;
    const focused = document.activeElement?.closest<HTMLElement>("[data-company-row]")?.dataset.companyRow;
    if (focused && rows.some((r) => r.id === focused)) {
      setActiveId(focused);
      return;
    }
    const lost = !document.activeElement || document.activeElement === document.body;
    const next = rows[Math.min(activeIndex.current, rows.length - 1)];
    setActiveId(next.id);
    if (lost && !document.querySelector("[role=dialog]")) rowButton(next.id)?.focus();
  }, [rows, activeId]);

  const clearSearch = useCallback(() => {
    setQ("");
    update({ q: "" });
  }, [setQ, update]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (isTypingTarget(e.target)) return;
      // A dialog, a sheet or a tag picker has the keys.
      if (document.querySelector("[role=dialog]")) return;
      if (e.key === "[" && view.page > 1) {
        e.preventDefault();
        goPage(view.page - 1);
      } else if (e.key === "]" && view.page < view.pages) {
        e.preventDefault();
        goPage(view.page + 1);
      } else if (e.key === "Escape") {
        if (selecting) {
          e.preventDefault();
          clearChecks();
        } else if (q) {
          e.preventDefault();
          clearSearch();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view.page, view.pages, goPage, selecting, clearChecks, q, clearSearch]);

  /** ↑/↓ between rows, x checks the row, t opens its tag picker. */
  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || isTypingTarget(e.target)) return;
    const li = (e.target as HTMLElement).closest<HTMLElement>("[data-company-row]");
    const id = li?.dataset.companyRow;
    if (!li || !id) return;
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) return;
    const move = (j: number) => {
      const r = rows[Math.max(0, Math.min(rows.length - 1, j))];
      setActiveId(r.id);
      rowButton(r.id)?.focus();
    };
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? i + 1 : i - 1);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      move(e.key === "Home" ? 0 : rows.length - 1);
    } else if (e.key === "x") {
      e.preventDefault();
      toggleCheck(rows[i].company, !checked.has(id));
    } else if (e.key === "t") {
      e.preventDefault();
      li.querySelector<HTMLElement>("[data-tag-trigger]")?.click();
    }
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    if (q) clearSearch();
    else e.currentTarget.blur();
  };

  // ── filters ────────────────────────────────────────────────────────────────

  const tagName = (id: string) => tags?.find((t) => t.id === id)?.name ?? "Tag";
  const chips: Array<{ key: string; label: string; remove: () => void }> = [
    ...state.tags.map((id) => ({ key: `t-${id}`, label: tagName(id), remove: () => update({ tags: state.tags.filter((x) => x !== id) }) })),
    ...(state.untagged ? [{ key: "untagged", label: "Untagged", remove: () => update({ untagged: false }) }] : []),
    ...state.standing.map((id) => ({
      key: `s-${id}`,
      label: COMPANY_STANDINGS.find((s) => s.id === id)?.label ?? id,
      remove: () => update({ standing: state.standing.filter((x) => x !== id) }),
    })),
    ...state.missing.map((g) => ({
      key: `g-${g}`,
      label: g === "logo" ? "No logo" : "No careers link",
      remove: () => update({ missing: state.missing.filter((x) => x !== g) }),
    })),
  ];
  const clearFilters = () => update({ tags: [], untagged: false, standing: [], missing: [] });
  const clearAll = () => {
    setQ("");
    update({ q: "", tags: [], untagged: false, standing: [], missing: [] });
  };
  const toggleTagFilter = (id: string) => update({ tags: activeTags.has(id) ? state.tags.filter((x) => x !== id) : [...state.tags, id] });

  const rail = (
    <FilterRail
      scope={state.scope}
      state={state}
      onChange={update}
      tags={tags}
      facets={facets}
      suggestions={suggestions}
      onManage={() => {
        // One dialog at a time: the phone's filter sheet steps aside for the tag manager.
        setFiltersOpen(false);
        setManaging(true);
      }}
    />
  );
  const sortControl = mineScope ? (
    <SegmentedControl<CompanySort> aria-label="Sort" size="sm" value={state.sort} onChange={(sort) => update({ sort })} options={SORTS} />
  ) : null;
  const resultCount = mineScope ? (facets?.total ?? null) : (server?.count ?? null);
  const tabbableId = rows.some((r) => r.id === activeId) ? activeId : (rows[0]?.id ?? null);
  const selectedApps = useMemo(() => appsForCompany(apps.data, selected), [apps.data, selected]);

  return (
    <div className="iv-page pb-10">
      <div className="mx-auto w-full max-w-[1240px]">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-3 pt-8 pb-5 sm:pt-10">
          <h1 className="flex min-w-0 flex-1 items-baseline gap-2.5 text-h1-sm text-ink sm:text-h1">
            Companies
            {resultCount !== null && !loading ? (
              <span className="iv-num text-h3 font-medium text-ink-2" aria-live="polite">
                {resultCount}
                <span className="sr-only"> {resultCount === 1 ? "company" : "companies"}</span>
              </span>
            ) : null}
          </h1>
          <div className="relative max-md:order-last max-md:basis-full md:w-72">
            <label htmlFor="companies-search" className="sr-only">
              Search companies
            </label>
            <Search aria-hidden size={18} strokeWidth={2} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" />
            <input
              id="companies-search"
              data-page-search
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Search companies"
              autoComplete="off"
              spellCheck={false}
              className={cx(controlClass, "h-11 rounded-full pr-11 pl-11 text-[16px] [&::-webkit-search-cancel-button]:hidden")}
            />
            {q ? (
              <span className="absolute top-1/2 right-1.5 -translate-y-1/2">
                <IconButton size="sm" label="Clear search" icon={X} onClick={clearSearch} />
              </span>
            ) : (
              <Kbd aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 pointer-coarse:hidden">
                /
              </Kbd>
            )}
          </div>
          <Button variant="primary" icon={Plus} onClick={() => openEditor(null)} className="max-md:hidden">
            Add company
          </Button>
          <IconButton variant="primary" label="Add company" icon={Plus} onClick={() => openEditor(null)} className="md:hidden" />
        </header>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<"mine" | "all">
            aria-label="Which companies"
            value={state.scope}
            onChange={(scope) => update({ scope })}
            options={[
              { value: "mine", label: "Applied to", count: mine?.length },
              {
                value: "all",
                label: (
                  <>
                    <span className="sm:hidden">All</span>
                    <span className="max-sm:hidden">All companies</span>
                  </>
                ),
              },
            ]}
          />
          <Button icon={SlidersHorizontal} onClick={() => setFiltersOpen(true)} className="lg:hidden" aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"}>
            <span className="inline-flex items-center gap-1.5">
              Filters
              {filterCount ? <span className="iv-num rounded-full bg-accent px-1.5 text-caption text-accent-ink">{filterCount}</span> : null}
            </span>
          </Button>
          {chips.length ? (
            <div
              aria-label="Filters on"
              role="group"
              className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] max-md:order-last max-md:basis-full md:flex-1 [&::-webkit-scrollbar]:hidden"
            >
              {chips.map((c) => (
                <Chip key={c.key} selected onClick={c.remove} aria-label={`Remove the filter ${c.label}`} className="h-8 pointer-coarse:min-h-9">
                  <X aria-hidden size={14} strokeWidth={2.25} />
                  {c.label}
                </Chip>
              ))}
              <Button size="sm" variant="quiet" onClick={clearFilters} className="shrink-0">
                Clear
              </Button>
            </div>
          ) : (
            <span className="flex-1 max-md:hidden" />
          )}
          {sortControl ? (
            <div className="flex items-center gap-2 max-md:hidden">
              <span aria-hidden className="text-small text-ink-2">
                Sort
              </span>
              {sortControl}
            </div>
          ) : null}
        </div>

        <div className="mt-4">
          <UnlinkedApps apps={apps.data} />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
          <RailCard className="max-lg:hidden">{rail}</RailCard>

          <div className={cx("min-w-0", checked.size && "max-md:pb-20")}>
            <div className="mb-2 flex items-center justify-between gap-2 md:hidden">
              {sortControl ?? <span />}
              <Button size="sm" variant="quiet" aria-pressed={selecting} onClick={() => (selecting ? clearChecks() : setSelectMode(true))}>
                {selecting ? "Done" : "Select"}
              </Button>
            </div>

            {error && !rows.length ? (
              <Callout
                tone="danger"
                title="The companies did not load"
                action={
                  <Button size="sm" onClick={() => setVersion((v) => v + 1)}>
                    Try again
                  </Button>
                }
              >
                {error}
              </Callout>
            ) : loading ? (
              <GlassCard padding="none" aria-busy="true" aria-label="Loading companies" className="divide-y divide-ink/[0.06] overflow-hidden">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} aria-hidden className="flex h-[64px] items-center gap-3 px-4">
                    <div className="size-10 shrink-0 rounded-[11px] bg-ink/[0.07]" />
                    <div className="flex flex-1 flex-col gap-2">
                      <Skeleton className="h-3.5 w-1/3" />
                      <Skeleton className="h-3 w-1/5" />
                    </div>
                  </div>
                ))}
              </GlassCard>
            ) : rows.length === 0 ? (
              filtered ? (
                <EmptyState
                  icon={SearchX}
                  title="No company matches."
                  body={q.trim() ? `Nothing matches “${q.trim()}”${filterCount ? " with these filters" : ""}.` : "Try fewer filters."}
                  action={<Button onClick={clearAll}>Clear search and filters</Button>}
                />
              ) : (
                <EmptyState
                  icon={Building2}
                  title={mineScope ? "No companies yet." : "No companies saved."}
                  body="A company is added when you add a job. You can also add one here."
                  action={
                    <Button variant="primary" icon={Plus} onClick={() => openEditor(null)}>
                      Add company
                    </Button>
                  }
                />
              )
            ) : (
              <GlassCard padding="none" className={cx("@container overflow-hidden transition-opacity", serverLoading && "opacity-60")}>
                <h2 className="sr-only">Companies</h2>
                <ul ref={listRef} aria-label="Companies" onKeyDown={onListKey} className="divide-y divide-ink/[0.06]">
                  {rows.map((r) => (
                    <CompanyRow
                      key={r.id}
                      row={r}
                      today={today}
                      activeTags={activeTags}
                      selected={checked.has(r.id)}
                      selecting={selecting}
                      tabbable={r.id === tabbableId}
                      onOpen={open}
                      onSelect={toggleCheck}
                      onToggleTag={toggleTagFilter}
                      onAddLogo={setLogoFor}
                      onFocusRow={setActiveId}
                    />
                  ))}
                </ul>
              </GlassCard>
            )}

            {view.total > 0 && rows.length ? (
              <nav aria-label="Pages" className="mt-3 flex items-center justify-center gap-2 md:justify-end">
                <p aria-live="polite" className="iv-num px-1 text-small text-ink-2">
                  {view.from}–{view.to} of {view.total}
                </p>
                <IconButton size="sm" variant="secondary" label="Previous page" icon={ChevronLeft} disabled={view.page <= 1} onClick={() => goPage(view.page - 1)} />
                <IconButton size="sm" variant="secondary" label="Next page" icon={ChevronRight} disabled={view.page >= view.pages} onClick={() => goPage(view.page + 1)} />
              </nav>
            ) : null}

            <BulkBar ids={[...checked.keys()]} assignedOf={assignedOf} onClear={clearChecks} className="md:mt-4" />
          </div>
        </div>
      </div>

      <Sheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        side="bottom"
        title="Filters"
        footer={
          <>
            <Button variant="quiet" onClick={clearFilters} disabled={!filterCount} className="mr-auto">
              Clear
            </Button>
            <Button variant="primary" onClick={() => setFiltersOpen(false)}>
              {resultCount === null ? "Show companies" : `Show ${companiesWord(resultCount)}`}
            </Button>
          </>
        }
      >
        {rail}
      </Sheet>

      <CompanyPanel
        company={selected}
        apps={selectedApps}
        appsLoading={apps.loading}
        today={today}
        tavily={tavily}
        onClose={closePanel}
        onEdit={(c) => openEditor(c)}
        onLogo={setLogoFor}
        onLinkApp={setLinkFor}
        // The same items as the rows (for the timeline), and the list's order for Next (j) and
        // Previous (k). With only Untagged on, Next walks the untagged companies: tag one, press j.
        itemsByCompany={panelItems}
        visibleIds={visibleIds}
        onOpen={openById}
        untaggedMode={state.untagged && !state.tags.length}
      />

      <CompanyEditor
        tavily={tavily}
        open={editor.open}
        company={editor.company}
        onClose={closeEditor}
        onSaved={async (saved, opts) => {
          const wasOpen = selected?.id === saved.id;
          closeEditor();
          if (wasOpen || opts?.open) {
            const fresh = await getCompanyByName(saved.name).catch(() => null);
            if (fresh) open(fresh);
          }
        }}
      />

      <TagManager open={managing} onClose={() => setManaging(false)} />
      <LogoDialog open={!!logoFor} onClose={() => setLogoFor(null)} company={logoFor} />
      <AppPicker open={!!linkFor} onClose={() => setLinkFor(null)} company={linkFor} apps={apps.data} />
    </div>
  );
}
