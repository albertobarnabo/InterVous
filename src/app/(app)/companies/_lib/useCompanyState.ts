"use client";
// The Companies page keeps its filters in the URL, so a filtered view can be shared, reloaded or linked:
//   ?scope=all  ?q=text  ?tags=id,id  ?untagged=1  ?standing=offer,interviews  ?missing=logo,careers
//   ?sort=az  ?page=2  ?company=<name> (the open panel)  ?add=1 (opens Add company once)
// Every write goes through here, with the browser's own replaceState, so two writes in a row (a filter
// click right after typing, or opening a company) never race and drop each other's params. The
// palette and the application page link to ?company=<name>, so that param is always carried along;
// useListState (Applications) would drop it.
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COMPANY_STANDINGS, type CompanyGap, type CompanyStanding } from "../../../../../lib/core";

export type CompanyScope = "mine" | "all";
export type CompanySort = "live" | "az";
export type Standing = Exclude<CompanyStanding, "none">;

export type CompanyState = {
  scope: CompanyScope;
  q: string;
  tags: string[];
  untagged: boolean;
  standing: Standing[];
  missing: CompanyGap[];
  sort: CompanySort;
  page: number;
  /** The open company's name (the panel), or null. */
  company: string | null;
  /** ?add=1 was in the URL: open Add company. Any write strips it, so it fires once. */
  add: boolean;
};

export type CompanyPatch = Partial<Omit<CompanyState, "add">>;

const STANDING_IDS = new Set<string>(COMPANY_STANDINGS.map((s) => s.id));
const GAPS: CompanyGap[] = ["logo", "careers"];

/** "a,b" (and "a|b", the spelling the spec used for gaps) as a list without blanks or repeats. */
const list = (v: string | null) => [...new Set((v ?? "").split(/[,|]/).map((x) => x.trim()).filter(Boolean))];

function parse(params: URLSearchParams): CompanyState {
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  const missing = list(params.get("missing"));
  const scope: CompanyScope = params.get("scope") === "all" ? "all" : "mine";
  // Standing and Untagged need your applications: a link that pairs them with All companies would
  // show chips that filter nothing, so they are read as off there (as update() writes them).
  const mine = scope === "mine";
  return {
    scope,
    q: params.get("q") ?? "",
    tags: list(params.get("tags")),
    untagged: mine && params.get("untagged") === "1",
    standing: mine ? list(params.get("standing")).filter((s): s is Standing => STANDING_IDS.has(s)) : [],
    // Kept in a fixed order so the same two gaps always make the same URL.
    missing: GAPS.filter((g) => missing.includes(g)),
    sort: params.get("sort") === "az" ? "az" : "live",
    page: Number.isFinite(page) && page > 1 ? page : 1,
    company: params.get("company")?.trim() || null,
    add: params.get("add") === "1",
  };
}

function serialize(s: CompanyState): string {
  const p = new URLSearchParams();
  if (s.scope === "all") p.set("scope", "all");
  if (s.q.trim()) p.set("q", s.q.trim());
  if (s.tags.length) p.set("tags", s.tags.join(","));
  if (s.untagged) p.set("untagged", "1");
  if (s.standing.length) p.set("standing", s.standing.join(","));
  if (s.missing.length) p.set("missing", s.missing.join(","));
  if (s.sort === "az") p.set("sort", "az");
  if (s.page > 1) p.set("page", String(s.page));
  if (s.company) p.set("company", s.company);
  // `add` is never written back: reading it once is the whole point.
  return p.toString();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function useCompanyState(): [CompanyState, (patch: CompanyPatch) => void] {
  const params = useSearchParams();
  const state = useMemo(() => parse(new URLSearchParams(params?.toString() ?? "")), [params]);

  const update = useCallback((patch: CompanyPatch) => {
    // Read the URL as it is right now, not the last render's copy, so this write keeps the one before it.
    const current = parse(new URLSearchParams(window.location.search));
    const next: CompanyState = { ...current, ...patch, add: false };
    // A different list starts again from its first page; turning a page or opening a company does not.
    const listChanged = (Object.keys(patch) as Array<keyof CompanyPatch>).some(
      (k) => k !== "page" && k !== "company" && !same(patch[k], current[k]),
    );
    if (listChanged && !("page" in patch)) next.page = 1;
    // Standing and Untagged only exist for the companies you applied to: left on, they would hide
    // behind a disabled rail and narrow nothing. (All companies always sorts A to Z; `sort` is kept
    // for the way back.)
    if (next.scope === "all") {
      next.standing = [];
      next.untagged = false;
    }
    const qs = serialize(next);
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, []);

  return [state, update];
}

/**
 * The search box: the list follows every keystroke, the URL gets the text after a short pause (so the
 * history is not rewritten per letter). A change of ?q= from outside (a link, Clear) is followed.
 */
export function useSearchBox(urlQ: string, update: (patch: CompanyPatch) => void) {
  const [q, setQ] = useState(urlQ);
  const pushed = useRef(urlQ);

  useEffect(() => {
    if (urlQ !== pushed.current) {
      pushed.current = urlQ;
      setQ(urlQ);
    }
  }, [urlQ]);

  useEffect(() => {
    if (q.trim() === pushed.current) return;
    const t = setTimeout(() => {
      pushed.current = q.trim();
      update({ q: q.trim() });
    }, 250);
    return () => clearTimeout(t);
  }, [q, update]);

  return [q, setQ] as const;
}
