"use client";
// Company data for /companies, the palette, the link-company dialogs and the application page.
// Live: lib/backend/companies + company_info (RLS as the signed-in user).
// Dev fixture mode: the fixture's company list (lib/data/fixture.ts adds one per company name its
// applications use), with tags and About kept in memory, seeded from the fixture's optional
// companyTags, companyTagMap and companyInfo. A reload resets it.
// Tags are one table shared by every account (company_tags has no owner), so a tag's count, name and
// deletion reach everyone; the screens say so.
import { apiJson } from "../../../../../lib/api";
import {
  changeCompanyTags as beChangeCompanyTags,
  createCompany as beCreateCompany,
  createCompanyTag as beCreateTag,
  deleteCompanyTag as beDeleteTag,
  findCompanyTagByName as beFindTag,
  getCompanies as beGetCompanies,
  getCompanyByName as beGetCompanyByName,
  getCompanyIndustries as beGetIndustries,
  getCompanyTags as beGetTags,
  getCompanyTagsWithCounts as beGetTagsWithCounts,
  setTagOnCompanies as beSetTagOnCompanies,
  updateCompany as beUpdateCompany,
  updateCompanyTag as beUpdateTag,
  type CompanyGap,
  type CompanyTagWithCount,
} from "../../../../../lib/backend/companies";
import { getCompanyInfo as beGetInfo, upsertCompanyInfo as beUpsertInfo } from "../../../../../lib/backend/companyInfo";
import { companyCore, slugify } from "../../../../../lib/core";
import { refetchAll, removeCompanyLogo, setCompanyLogo } from "../../../../../lib/data";
import { FIXTURE_MODE } from "../../../../../lib/data/env";
import { loadFixture, type FixtureCompany } from "../../../../../lib/data/fixture";
import { getKeysStatus as beKeysStatus, type KeysStatus } from "../../../../../lib/keyService";
import { likeLiteral } from "../../../../../lib/data/client";
import { supabase } from "../../../../../lib/supbaseClient";
import type { CompanyInfo, CompanyTag, CompanyWithTags, SortOption } from "../../../../../lib/types";

export type { CompanyInfo, CompanyTag, CompanyWithTags, SortOption, KeysStatus, CompanyGap, CompanyTagWithCount };

/** What one company's tag change really did: exactly what an Undo has to reverse. */
export type TagDelta = { added: string[]; removed: string[] };

/**
 * A tag put on (or taken off) several companies. `changed`: the companies really changed, the ones an
 * Undo reverses. `failed`: the ones still not as asked ("Tagged 7 of 9"). `total`: how many were asked.
 */
export type BulkTagResult = { total: number; changed: string[]; failed: string[]; error: string | null };

export type CompanyDraft = { name: string; website: string | null; logo_url: string | null };

const listeners = new Set<() => void>();

/** Called after every write so open lists refetch. */
export function onCompaniesChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function changed() {
  for (const l of listeners) l();
}

const norm = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase();

// ── fixture store ───────────────────────────────────────────────────────────

type Extra = { tags: string[]; created_at: string };
type Store = { companies: FixtureCompany[]; extra: Map<string, Extra>; tags: CompanyTag[]; info: Map<string, CompanyInfo> };
let store: Promise<Store> | null = null;

const FIXTURE_CREATED = "2026-08-01T00:00:00Z";

function fixtureStore(): Promise<Store> {
  if (!store) {
    store = loadFixture().then((f) => {
      const s: Store = { companies: f.companies, extra: new Map(), tags: [], info: new Map() };
      // Optional fixture keys: older fixtures have none, and the page then starts with no tags.
      for (const t of f.companyTags) {
        if (t?.id && t.name?.trim() && !s.tags.some((x) => x.id === t.id)) s.tags.push({ id: t.id, name: t.name.trim(), description: t.description ?? null });
      }
      const tagIds = new Set(s.tags.map((t) => t.id));
      const byName = new Map(s.companies.map((c) => [norm(c.name), c.id]));
      const companyIds = new Set(s.companies.map((c) => c.id));
      // A row names its company by id, or by name for the companies loadFixture made up from the applications' names.
      const companyOf = (r: { company_id?: string | null; company_name?: string | null } | null) =>
        r?.company_id && companyIds.has(r.company_id) ? r.company_id : byName.get(norm(r?.company_name));
      for (const m of f.companyTagMap) {
        const id = companyOf(m);
        if (!id || !tagIds.has(m.tag_id)) continue;
        const x = extraOf(s, id);
        if (!x.tags.includes(m.tag_id)) x.tags.push(m.tag_id);
      }
      for (const i of f.companyInfo) {
        const id = companyOf(i);
        if (!id) continue;
        s.info.set(id, {
          company_id: id,
          description: i.description ?? null,
          industry: i.industry ?? null,
          headquarters: i.headquarters ?? null,
          founded: i.founded ?? null,
          employee_count: i.employee_count ?? null,
          updated_at: FIXTURE_CREATED,
          updated_by: "fixture-user",
        });
      }
      return s;
    });
    // A failed load is not cached, so the next read tries again (loadFixture does the same).
    store.catch(() => {
      store = null;
    });
  }
  return store;
}

/** The company's tags and creation time in the fixture store, made on first use. */
function extraOf(s: Store, id: string): Extra {
  let x = s.extra.get(id);
  if (!x) {
    x = { tags: [], created_at: FIXTURE_CREATED };
    s.extra.set(id, x);
  }
  return x;
}

/** "logo" | "careers" | a list of them, as one list without repeats. */
function gapList(missing: CompanyGap | CompanyGap[] | null | undefined): CompanyGap[] {
  return [...new Set((Array.isArray(missing) ? missing : missing ? [missing] : []).filter((g) => g === "logo" || g === "careers"))];
}

function withTags(s: Store, c: FixtureCompany): CompanyWithTags & { created_at: string } {
  const x = s.extra.get(c.id);
  return {
    ...c,
    created_by: "fixture-user",
    created_at: x?.created_at ?? FIXTURE_CREATED,
    tags: s.tags.filter((t) => x?.tags.includes(t.id)),
  };
}

function sortCompanies<T extends CompanyWithTags & { created_at: string }>(list: T[], sort: SortOption) {
  const out = [...list];
  if (sort === "recent") out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  else if (sort === "shuffle") out.sort((a, b) => (a.id < b.id ? -1 : 1));
  else out.sort((a, b) => a.name.localeCompare(b.name) * (sort === "name_desc" ? -1 : 1));
  return out;
}

// ── reads ───────────────────────────────────────────────────────────────────

/**
 * One page of companies, filtered by name search, tags, gaps and first letter.
 * Tags: `tagIds` and `tagId` (the palette's single tag) together; a company with any of them matches.
 * Gaps: `missing` keeps the companies lacking every gap listed (no logo, no careers website), as
 * lib/core matchesCompany does for the companies you applied to.
 */
export async function listCompanies(opts: {
  page: number;
  pageSize: number;
  query?: string;
  tagId?: string | null;
  tagIds?: string[] | null;
  missing?: CompanyGap | CompanyGap[] | null;
  sort?: SortOption;
  letter?: string | null;
}): Promise<{ data: CompanyWithTags[]; count: number }> {
  const { page, pageSize, query = "", tagId = null, sort = "name_asc", letter = null } = opts;
  const tags = [...new Set([...(opts.tagIds ?? []), ...(tagId ? [tagId] : [])])];
  const gaps = gapList(opts.missing);
  // lib/backend/companies escapes % _ \ in the ilike pattern itself: pass the raw text.
  if (!FIXTURE_MODE) return beGetCompanies(page, pageSize, query.trim(), tags, sort, letter, gaps);
  const s = await fixtureStore();
  const q = norm(query);
  const lacks = (c: FixtureCompany) => gaps.every((g) => !(g === "logo" ? c.logo_url : c.website));
  const rows = sortCompanies(
    s.companies
      .map((c) => withTags(s, c))
      .filter(
        (c) =>
          (!q || norm(c.name).includes(q)) &&
          (!letter || c.name.toUpperCase().startsWith(letter)) &&
          (!tags.length || c.tags.some((t) => tags.includes(t.id))) &&
          (!gaps.length || lacks(c)),
      ),
    sort,
  );
  const from = (page - 1) * pageSize;
  return { data: rows.slice(from, from + pageSize), count: rows.length };
}

/**
 * The companies of these applications (by company_id, and by name for applications without one),
 * with their tags, A to Z.
 */
export async function listCompaniesOf(apps: Array<{ company_id: string | null; company_name: string | null }>): Promise<CompanyWithTags[]> {
  const ids = [...new Set(apps.map((a) => a.company_id).filter((x): x is string => !!x))];
  const names = [...new Set(apps.filter((a) => !a.company_id && a.company_name?.trim()).map((a) => String(a.company_name).trim()))];
  if (FIXTURE_MODE) {
    const s = await fixtureStore();
    const nameSet = new Set(names.map(norm));
    return s.companies
      .filter((c) => ids.includes(c.id) || nameSet.has(norm(c.name)))
      .map((c) => withTags(s, c))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  const rows = new Map<string, CompanyWithTags>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("companies").select("*").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const c of data ?? []) rows.set(c.id, { ...c, tags: [] });
  }
  for (let i = 0; i < names.length; i += 100) {
    const { data, error } = await supabase.from("companies").select("*").in("name", names.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const c of data ?? []) rows.set(c.id, { ...c, tags: [] });
  }
  const all = [...rows.values()];
  const companyIds = all.map((c) => c.id);
  for (let i = 0; i < companyIds.length; i += 200) {
    const { data, error } = await supabase
      .from("company_tag_map")
      .select("company_id, company_tags(id, name, description)")
      .in("company_id", companyIds.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const m of (data ?? []) as unknown as Array<{ company_id: string; company_tags: CompanyTag | null }>) {
      const c = rows.get(m.company_id);
      if (c && m.company_tags && !c.tags.some((t) => t.id === m.company_tags?.id)) c.tags.push(m.company_tags);
    }
  }
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getCompanyByName(name: string): Promise<CompanyWithTags | null> {
  if (!FIXTURE_MODE) return beGetCompanyByName(name);
  const s = await fixtureStore();
  const c = s.companies.find((x) => norm(x.name) === norm(name));
  return c ? withTags(s, c) : null;
}

/**
 * A company with this name, whatever its capitals or legal form ("Elastic" finds "Elastic N.V."); null
 * when there is none. Checked before adding one.
 */
export async function findCompanyByName(name: string): Promise<{ id: string; name: string } | null> {
  const core = norm(companyCore(name));
  if (!core) return null;
  const same = (x: { name: string }) => norm(companyCore(x.name)) === core;
  if (FIXTURE_MODE) {
    const c = (await fixtureStore()).companies.find(same);
    return c ? { id: c.id, name: c.name } : null;
  }
  // Every name that starts with the core, then the legal forms compared here.
  const { data, error } = await supabase.from("companies").select("id,name").ilike("name", `${likeLiteral(companyCore(name).trim())}%`).limit(50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; name: string }[]).find(same) ?? null;
}

/** Which of these names have a company record (case-insensitive). Used to find unlinked applications. */
export async function knownCompanyNames(names: string[]): Promise<Set<string>> {
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const out = new Set<string>();
  if (!wanted.length) return out;
  if (FIXTURE_MODE) {
    const s = await fixtureStore();
    const have = new Set(s.companies.map((c) => norm(c.name)));
    for (const n of wanted) if (have.has(norm(n))) out.add(norm(n));
    return out;
  }
  for (let i = 0; i < wanted.length; i += 100) {
    const { data, error } = await supabase.from("companies").select("name").in("name", wanted.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { name: string }[]) out.add(norm(r.name));
  }
  return out;
}

export async function listTags(): Promise<CompanyTag[]> {
  if (!FIXTURE_MODE) return beGetTags();
  const s = await fixtureStore();
  return [...s.tags].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every tag with how many companies carry it, A to Z. The count is global: tags are shared by every
 * account, so it includes companies this account never applied to.
 */
export async function listTagsWithCounts(): Promise<CompanyTagWithCount[]> {
  if (!FIXTURE_MODE) return beGetTagsWithCounts();
  const s = await fixtureStore();
  const live = new Set(s.companies.map((c) => c.id));
  const count = new Map<string, number>();
  for (const [id, x] of s.extra) {
    if (!live.has(id)) continue;
    for (const t of new Set(x.tags)) count.set(t, (count.get(t) ?? 0) + 1);
  }
  return [...s.tags].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ ...t, count: count.get(t.id) ?? 0 }));
}

/**
 * Each company's industry as written in its About section, for those of these companies that have
 * one (company_id to text, not normalised: lib/core industryKey does that).
 */
export async function listIndustries(companyIds: string[]): Promise<Record<string, string>> {
  if (!FIXTURE_MODE) return beGetIndustries(companyIds);
  const s = await fixtureStore();
  const out: Record<string, string> = {};
  for (const id of new Set(companyIds)) {
    const text = s.info.get(id)?.industry?.trim();
    if (text) out[id] = text;
  }
  return out;
}

// ── writes ──────────────────────────────────────────────────────────────────

async function currentUid(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) throw new Error("You are signed out. Sign in again to save.");
  return uid;
}

export async function createCompany(draft: CompanyDraft, tagIds: string[]): Promise<CompanyWithTags> {
  const name = draft.name.trim();
  if (!name) throw new Error("A company needs a name.");
  try {
    if (!FIXTURE_MODE) return await beCreateCompany({ ...draft, name }, tagIds, await currentUid());
    const s = await fixtureStore();
    if (s.companies.some((c) => norm(c.name) === norm(name))) throw new Error(`${name} is already in your companies.`);
    const c: FixtureCompany = { id: `fx-${slugify(name)}-${Date.now().toString(36)}`, name, website: draft.website, logo_url: draft.logo_url };
    s.companies.push(c);
    s.extra.set(c.id, { tags: [...tagIds], created_at: new Date().toISOString() });
    return withTags(s, c);
  } finally {
    changed();
  }
}

export async function updateCompany(id: string, draft: CompanyDraft, tagIds: string[]): Promise<void> {
  const name = draft.name.trim();
  if (!name) throw new Error("A company needs a name.");
  try {
    if (!FIXTURE_MODE) return await beUpdateCompany(id, { ...draft, name }, tagIds);
    const s = await fixtureStore();
    const c = s.companies.find((x) => x.id === id);
    if (!c) throw new Error("That company no longer exists.");
    Object.assign(c, draft, { name });
    s.extra.set(id, { created_at: s.extra.get(id)?.created_at ?? FIXTURE_CREATED, tags: [...tagIds] });
  } finally {
    changed();
    void refetchAll();
  }
}

/**
 * Delete a company record. Its applications stay: they lose the link (jobs.company_id is set to
 * NULL by the database) and keep the company name as written.
 */
export async function deleteCompany(id: string): Promise<void> {
  try {
    if (FIXTURE_MODE) {
      const f = await loadFixture();
      const s = await fixtureStore();
      const i = s.companies.findIndex((c) => c.id === id);
      if (i < 0) throw new Error("That company is already gone.");
      s.companies.splice(i, 1);
      s.extra.delete(id);
      s.info.delete(id);
      for (const j of f.jobs) if (j.company_id === id) j.company_id = null;
      for (const a of f.apps) if (a.company_id === id) a.company_id = null;
      return;
    }
    const maps = await supabase.from("company_tag_map").delete().eq("company_id", id);
    if (maps.error) throw new Error(maps.error.message);
    const { data, error } = await supabase.from("companies").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("The company was not deleted. It may already be gone, or you may not have access to it.");
  } finally {
    changed();
    void refetchAll();
  }
}

/** Upload a logo file or save a pasted image link (lib/data setCompanyLogo), then refresh the lists. */
export async function saveLogo(companyId: string, source: File | string): Promise<string> {
  try {
    return await setCompanyLogo(companyId, source);
  } finally {
    changed();
  }
}

/**
 * Save (or clear, with null) the careers website on its own: companies.website holds it. An update the
 * database refuses comes back with no row, so that is an error here, not a silent no-op.
 */
export async function saveWebsite(companyId: string, website: string | null): Promise<void> {
  try {
    if (FIXTURE_MODE) {
      const c = (await fixtureStore()).companies.find((x) => x.id === companyId);
      if (!c) throw new Error("That company no longer exists.");
      c.website = website;
      return;
    }
    const { data, error } = await supabase.from("companies").update({ website }).eq("id", companyId).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("The careers website was not saved. You may not have access to this company.");
  } finally {
    changed();
    void refetchAll();
  }
}

export async function clearLogo(companyId: string): Promise<void> {
  try {
    await removeCompanyLogo(companyId);
  } finally {
    changed();
  }
}

/**
 * A tag of this name. Tags are shared, so when one already exists whatever its capitals (someone else
 * may have just made it), that one is returned instead of a second "Fintech".
 */
export async function createTag(name: string): Promise<CompanyTag> {
  const n = name.trim();
  if (!n) throw new Error("A tag needs a name.");
  try {
    if (!FIXTURE_MODE) return (await beFindTag(n)) ?? (await beCreateTag(n, null));
    const s = await fixtureStore();
    const same = s.tags.find((x) => norm(x.name) === norm(n));
    if (same) return { ...same };
    const t = { id: `tag-${slugify(n) || "tag"}-${Date.now().toString(36)}`, name: n, description: null };
    s.tags.push(t);
    return { ...t };
  } finally {
    changed();
  }
}

/** Renames a tag for everyone. Refused when another tag already has that name, whatever its capitals. */
export async function renameTag(id: string, name: string): Promise<CompanyTag> {
  const n = name.trim();
  if (!n) throw new Error("A tag needs a name.");
  try {
    if (!FIXTURE_MODE) {
      const other = await beFindTag(n, id);
      if (other) throw new Error(`There is already a tag called ${other.name}.`);
      return await beUpdateTag(id, n);
    }
    const s = await fixtureStore();
    const t = s.tags.find((x) => x.id === id);
    if (!t) throw new Error("That tag no longer exists.");
    const other = s.tags.find((x) => x.id !== id && norm(x.name) === norm(n));
    if (other) throw new Error(`There is already a tag called ${other.name}.`);
    t.name = n;
    return { ...t };
  } finally {
    changed();
  }
}

export async function deleteTag(id: string): Promise<void> {
  try {
    if (!FIXTURE_MODE) return await beDeleteTag(id);
    const s = await fixtureStore();
    s.tags = s.tags.filter((t) => t.id !== id);
    for (const x of s.extra.values()) x.tags = x.tags.filter((t) => t !== id);
  } finally {
    changed();
  }
}

/**
 * Adds and removes tags on one company and keeps its others (updateCompany rewrites every field and
 * the whole tag set). Returns what really changed; `setCompanyTags(id, d.removed, d.added)` undoes it.
 */
export async function setCompanyTags(companyId: string, add: string[], remove: string[]): Promise<TagDelta> {
  try {
    if (!FIXTURE_MODE) return await beChangeCompanyTags(companyId, add, remove);
    const s = await fixtureStore();
    if (!s.companies.some((c) => c.id === companyId)) throw new Error("That company no longer exists.");
    const known = new Set(s.tags.map((t) => t.id));
    if (add.some((t) => !known.has(t))) throw new Error("That tag no longer exists.");
    const x = extraOf(s, companyId);
    const added = [...new Set(add)].filter((t) => !x.tags.includes(t) && !remove.includes(t));
    const removed = [...new Set(remove)].filter((t) => x.tags.includes(t));
    x.tags = [...x.tags.filter((t) => !removed.includes(t)), ...added];
    return { added, removed };
  } finally {
    changed();
  }
}

/**
 * Puts one tag on these companies (`on`) or takes it off. Companies already as asked are skipped, and
 * a refused write does not stop the rest: the result says how many made it ("Tagged 7 of 9").
 * `tagCompanies(tagId, r.changed, !on)` undoes it. Throws only when nothing could be changed.
 */
export async function tagCompanies(tagId: string, companyIds: string[], on: boolean): Promise<BulkTagResult> {
  const ids = [...new Set(companyIds)];
  try {
    if (!FIXTURE_MODE) {
      const r = await beSetTagOnCompanies(tagId, ids, on);
      if (r.failed.length && !r.changed.length) throw new Error(r.error ?? `No company was ${on ? "tagged" : "untagged"}.`);
      return { total: ids.length, ...r };
    }
    const s = await fixtureStore();
    if (!s.tags.some((t) => t.id === tagId)) throw new Error("That tag no longer exists.");
    const live = new Set(s.companies.map((c) => c.id));
    const out: BulkTagResult = { total: ids.length, changed: [], failed: [], error: null };
    for (const id of ids) {
      if (!live.has(id)) {
        out.failed.push(id);
        out.error ??= "Some of these companies no longer exist.";
        continue;
      }
      const x = extraOf(s, id);
      if (x.tags.includes(tagId) === on) continue;
      x.tags = on ? [...x.tags, tagId] : x.tags.filter((t) => t !== tagId);
      out.changed.push(id);
    }
    if (out.failed.length && !out.changed.length) throw new Error(out.error ?? "No company was changed.");
    return out;
  } finally {
    changed();
  }
}

export async function getCompanyInfo(companyId: string): Promise<CompanyInfo | null> {
  if (!FIXTURE_MODE) return beGetInfo(companyId);
  return (await fixtureStore()).info.get(companyId) ?? null;
}

export async function saveCompanyInfo(info: Omit<CompanyInfo, "updated_at" | "updated_by">): Promise<CompanyInfo> {
  if (!FIXTURE_MODE) return beUpsertInfo(info, await currentUid());
  const saved = { ...info, updated_at: new Date().toISOString(), updated_by: "fixture-user" };
  (await fixtureStore()).info.set(info.company_id, saved);
  return saved;
}

export type ResearchResult = Pick<CompanyInfo, "description" | "industry" | "headquarters" | "founded" | "employee_count"> & {
  /** The company's name: the one asked about, or the one found from its website. */
  name?: string;
  /** The careers website and an image link to the logo, when the search found them. */
  website?: string | null;
  logo_url?: string | null;
};

/** Tavily web search through /intervous/api/company-research. Errors carry the server's {error} text. */
export async function researchCompany(company: { name?: string; website?: string | null; homepage?: string | null }): Promise<ResearchResult> {
  if (FIXTURE_MODE) throw new Error("Auto-fill searches the web with your Tavily key, so it is off in preview mode.");
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("You are signed out. Sign in again to use Auto-fill.");
  return apiJson<ResearchResult>("company-research", {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ companyName: company.name ?? "", website: company.website ?? "", homepage: company.homepage ?? "" }),
  });
}

/** Which API keys are saved (booleans only). Fixture mode pretends OpenAI and Tavily are set. */
export async function keysStatus(): Promise<KeysStatus | null> {
  if (FIXTURE_MODE) return { open_ai: true, deep_seek: false, mistral: false, tavily: true };
  return beKeysStatus();
}

/** "acme.com" from "https://www.acme.com/about". */
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** "acme.com/careers" from "https://www.acme.com/careers/": short enough to show, long enough to tell pages apart. */
export function displayUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return url;
  }
}

/** Adds https:// when a link was typed without a scheme. */
export function normalizeWebsite(url: string): string | null {
  const t = url.trim();
  if (!t) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}
