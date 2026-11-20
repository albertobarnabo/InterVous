
import { fetchAll, likeLiteral } from '../data/client';
import { supabase } from '../supbaseClient';
import { Company, CompanyTag, CompanyWithTags, SortOption } from '../types';

/** What a company record can lack: its logo, or its careers website (companies.website). */
export type CompanyGap = 'logo' | 'careers';

/** A tag with the number of companies that carry it. The tag tables are shared, so this counts every account's companies. */
export type CompanyTagWithCount = CompanyTag & { count: number };

// Long id lists go in chunks: a few hundred uuids keep the request URL well under the proxy's limit.
const CHUNK = 200;
const chunks = <T>(xs: T[], n = CHUNK): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
    return out;
};
const uniq = <T>(xs: T[]): T[] => [...new Set(xs)];

/**
 * One page of companies. `tagId` is one tag id or several: a company with any of them matches.
 * `missing` keeps the companies that lack every listed gap (a logo, a careers website).
 */
export async function getCompanies(
    page: number = 1,
    pageSize: number = 20,
    searchQuery: string = '',
    tagId: string | string[] | null = null,
    sortBy: SortOption = 'name_asc',
    letter: string | null = null,
    missing: CompanyGap[] = []
): Promise<{ data: CompanyWithTags[]; count: number }> {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
        .from('companies')
        .select('*', { count: 'exact' });

    const tagIds = uniq((Array.isArray(tagId) ? tagId : [tagId]).filter((x): x is string => !!x));
    if (tagIds.length) {
        // Filter by tag using an inner join on the junction table
        query = supabase
            .from('companies')
            // Using !inner ensures we only get companies that have a matching record in company_tag_map.
            // PostgREST embeds the matching map rows as one JSON array per company, so a company with
            // two of the tags still comes back once and the exact count counts companies, not pairs.
            .select('*, company_tag_map!inner(tag_id)', { count: 'exact' })
            .in('company_tag_map.tag_id', tagIds);
    }

    // Each gap is a filter of its own: with No logo and No careers link both on, a company must lack
    // both. lib/core matchesCompany reads the gaps the same way for "Applied to", so the scopes agree.
    const gapColumn = { logo: 'logo_url', careers: 'website' } as const;
    const gaps = uniq(missing).filter((g) => g in gapColumn);
    for (const g of gaps) query = query.is(gapColumn[g], null);

    // searchQuery is the raw text the user typed: % _ \ and * are escaped here, once, so they match
    // literally (callers must not escape it themselves).
    const q = searchQuery.trim();
    if (q) {
        query = query.ilike('name', `%${likeLiteral(q)}%`);
    }

    // The A–Z rail: one letter or digit, nothing that could widen the pattern.
    if (letter && /^[\p{L}\p{N}]$/u.test(letter)) {
        query = query.ilike('name', `${likeLiteral(letter)}%`);
    }

    // 'shuffle' orders by uuid: effectively random but stable, so pages never repeat
    const orderColumn = sortBy === 'recent' ? 'created_at' : sortBy === 'shuffle' ? 'id' : 'name';
    const ascending = sortBy !== 'name_desc';

    const { data: companies, error, count } = await query
        .order(orderColumn, { ascending })
        .range(from, to);

    if (error) throw new Error(error.message);

    if (!companies || companies.length === 0) {
        return { data: [], count: count || 0 };
    }

    const companyIds = companies.map((c) => c.id);

    const { data: tagMaps, error: tagMapsError } = await supabase
        .from('company_tag_map')
        .select('company_id, tag_id, company_tags(id, name, description)')
        .in('company_id', companyIds);

    if (tagMapsError) throw new Error(tagMapsError.message);

    const companiesWithTags = companies.map((company) => {
        const tags = tagMaps
            .filter((map) => map.company_id === company.id)
            .map((map) => map.company_tags) as unknown as CompanyTag[];

        // Remove duplicates just in case
        const uniqueTags = Array.from(new Map(tags.map((tag) => [tag.id, tag])).values());
        
        // Clean up internal join property if it exists
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { company_tag_map, ...cleanCompany } = company as unknown as { company_tag_map: unknown } & CompanyWithTags;

        return {
            ...cleanCompany,
            tags: uniqueTags,
        };
    });

    return { data: companiesWithTags, count: count || 0 };
}

export async function createCompany(company: Omit<Company, 'id' | 'created_by'>, tagIds: string[], userId: string): Promise<CompanyWithTags> {
    const { data: newCompany, error: createError } = await supabase
        .from('companies')
        .insert([{ ...company, created_by: userId }])
        .select()
        .single();

    if (createError) throw new Error(createError.message);

    if (tagIds.length > 0) {
        const tagMaps = tagIds.map(tagId => ({
            company_id: newCompany.id,
            tag_id: tagId,
        }));

        const { error: tagError } = await supabase
            .from('company_tag_map')
            .insert(tagMaps);

        if (tagError) throw new Error(tagError.message);
    }

    // Fetch the created company with tags to return consistent data
    // For simplicity, we can just construct it since we know the tags
    // But fetching tags details is safer if we only have IDs.
    
    // minimal return for now, full fetch might be better but let's see usage
    // optimize by fetching only the tags we just added
    const { data: tagsData, error: tagsFetchError } = await supabase
        .from('company_tags')
        .select('*')
        .in('id', tagIds);
        
    if (tagsFetchError) throw new Error(tagsFetchError.message);

    return {
        ...newCompany,
        tags: tagsData || []
    };
}

export async function getCompanyTags(): Promise<CompanyTag[]> {
    const { data, error } = await supabase
        .from('company_tags')
        .select('*')
        .order('name');

    if (error) throw new Error(error.message);
    return data;
}

/**
 * Every tag with how many companies carry it, A to Z. One request with PostgREST's embedded count;
 * if the server refuses that, the map's tag column is read and counted here instead.
 */
export async function getCompanyTagsWithCounts(): Promise<CompanyTagWithCount[]> {
    const { data, error } = await supabase
        .from('company_tags')
        .select('id, name, description, company_tag_map(count)')
        .order('name');
    if (!error) {
        return ((data ?? []) as unknown as Array<CompanyTag & { company_tag_map: Array<{ count: number }> | null }>).map(
            ({ company_tag_map, ...t }) => ({ ...t, count: Number(company_tag_map?.[0]?.count ?? 0) }),
        );
    }
    const [tags, pairs] = await Promise.all([
        getCompanyTags(),
        fetchAll<{ tag_id: string; company_id: string }>((from, to) =>
            supabase.from('company_tag_map').select('tag_id, company_id').range(from, to),
        ),
    ]);
    // A pair stored twice still counts its company once.
    const byTag = new Map<string, Set<string>>();
    for (const p of pairs) {
        if (!byTag.has(p.tag_id)) byTag.set(p.tag_id, new Set());
        byTag.get(p.tag_id)!.add(p.company_id);
    }
    return tags.map((t) => ({ ...t, count: byTag.get(t.id)?.size ?? 0 }));
}

/** The tag with this name whatever its capitals, or null. Tags are shared, so a name is checked before it is used. */
export async function findCompanyTagByName(name: string, exceptId: string | null = null): Promise<CompanyTag | null> {
    let query = supabase.from('company_tags').select('id, name, description').ilike('name', likeLiteral(name.trim()));
    if (exceptId) query = query.neq('id', exceptId);
    const { data, error } = await query.limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0] as CompanyTag | undefined) ?? null;
}

export async function createCompanyTag(name: string, description: string | null): Promise<CompanyTag> {
     const { data, error } = await supabase
        .from('company_tags')
        .insert([{ name, description }])
        .select()
        .single();

    if (error) throw new Error(error.message);
    return data;
}

export async function updateCompanyTag(id: string, name: string): Promise<CompanyTag> {
    // No .single(): a rename the database refuses comes back with no row, and that deserves a plain sentence.
    const { data, error } = await supabase
        .from('company_tags')
        .update({ name })
        .eq('id', id)
        .select();

    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('The tag was not renamed. It may be gone, or you may not have access to change it.');
    return data[0];
}

export async function deleteCompanyTag(id: string): Promise<void> {
    // Remove assignments first so the FK constraint doesn't block the delete
    const { error: mapError } = await supabase
        .from('company_tag_map')
        .delete()
        .eq('tag_id', id);

    if (mapError) throw new Error(mapError.message);

    const { data, error } = await supabase
        .from('company_tags')
        .delete()
        .eq('id', id)
        .select('id');

    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('The tag was not deleted. It may already be gone, or you may not have access to it.');
}

/** The tag ids on these companies, as company_id to tag ids. */
async function tagIdsOf(companyIds: string[], tagIds: string[] | null = null): Promise<Map<string, Set<string>>> {
    const out = new Map<string, Set<string>>();
    for (const part of chunks(uniq(companyIds))) {
        let query = supabase.from('company_tag_map').select('company_id, tag_id').in('company_id', part);
        if (tagIds) query = query.in('tag_id', tagIds);
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        for (const m of (data ?? []) as Array<{ company_id: string; tag_id: string }>) {
            if (!out.has(m.company_id)) out.set(m.company_id, new Set());
            out.get(m.company_id)!.add(m.tag_id);
        }
    }
    return out;
}

/**
 * Adds and removes tags on one company, leaving its other tags alone (updateCompany would rewrite the
 * whole set). Only the pairs that change are written, so nothing depends on the map having a unique key.
 * Returns what actually changed, which is exactly what an Undo has to reverse.
 */
export async function changeCompanyTags(
    companyId: string,
    add: string[],
    remove: string[],
): Promise<{ added: string[]; removed: string[] }> {
    const has = (await tagIdsOf([companyId])).get(companyId) ?? new Set<string>();
    const toAdd = uniq(add).filter((t) => !has.has(t) && !remove.includes(t));
    const toRemove = uniq(remove).filter((t) => has.has(t));
    const added: string[] = [];
    const removed: string[] = [];
    if (toAdd.length) {
        const { data, error } = await supabase
            .from('company_tag_map')
            .insert(toAdd.map((tag_id) => ({ company_id: companyId, tag_id })))
            .select('tag_id');
        if (error) throw new Error(error.message);
        added.push(...uniq(((data ?? []) as Array<{ tag_id: string }>).map((r) => r.tag_id)));
    }
    if (toRemove.length) {
        // .select() returns the rows really deleted: a delete the database refuses removes none and says nothing.
        const { data, error } = await supabase
            .from('company_tag_map')
            .delete()
            .eq('company_id', companyId)
            .in('tag_id', toRemove)
            .select('tag_id');
        if (error) throw new Error(error.message);
        removed.push(...uniq(((data ?? []) as Array<{ tag_id: string }>).map((r) => r.tag_id)));
        if (removed.length < toRemove.length) throw new Error('A tag was not removed. You may not have access to change it.');
    }
    return { added, removed };
}

/**
 * Puts one tag on these companies (`on`), or takes it off. Companies that already are as asked are
 * left alone. The writes go in chunks, so a refused chunk does not stop the others: `changed` lists
 * the companies really changed (an Undo reverses only those) and `failed` the ones still not as asked.
 */
export async function setTagOnCompanies(
    tagId: string,
    companyIds: string[],
    on: boolean,
): Promise<{ changed: string[]; failed: string[]; error: string | null }> {
    const ids = uniq(companyIds);
    const has = await tagIdsOf(ids, [tagId]);
    const todo = ids.filter((id) => (has.get(id)?.has(tagId) ?? false) !== on);
    const changed: string[] = [];
    const failed: string[] = [];
    let error: string | null = null;
    for (const part of chunks(todo)) {
        const res = on
            ? await supabase
                  .from('company_tag_map')
                  .insert(part.map((company_id) => ({ company_id, tag_id: tagId })))
                  .select('company_id')
            : await supabase.from('company_tag_map').delete().eq('tag_id', tagId).in('company_id', part).select('company_id');
        if (res.error) {
            error ??= res.error.message;
            failed.push(...part);
            continue;
        }
        const done = new Set(((res.data ?? []) as Array<{ company_id: string }>).map((r) => r.company_id));
        for (const id of part) (done.has(id) ? changed : failed).push(id);
        if (done.size < part.length) error ??= `Some companies were not ${on ? 'tagged' : 'untagged'}. You may not have access to change them.`;
    }
    return { changed, failed, error };
}

/** Each company's industry as written in its About section (company_info), for the companies that have one. */
export async function getCompanyIndustries(companyIds: string[]): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const part of chunks(uniq(companyIds))) {
        const { data, error } = await supabase
            .from('company_info')
            .select('company_id, industry')
            .in('company_id', part)
            .not('industry', 'is', null);
        if (error) throw new Error(error.message);
        for (const r of (data ?? []) as Array<{ company_id: string; industry: string | null }>) {
            const text = r.industry?.trim();
            if (text) out[r.company_id] = text;
        }
    }
    return out;
}

export async function getCompanyByName(name: string): Promise<CompanyWithTags | null> {
    const { data: company, error } = await supabase
        .from('companies')
        .select('*')
        .eq('name', name)
        .maybeSingle();

    if (error) throw new Error(error.message);
    if (!company) return null;

    const { data: tagMaps, error: tagError } = await supabase
        .from('company_tag_map')
        .select('tag_id, company_tags(id, name, description)')
        .eq('company_id', company.id);

    if (tagError) throw new Error(tagError.message);

    const tags = (tagMaps || []).map((m) => m.company_tags) as unknown as CompanyTag[];
    return { ...company, tags };
}

export async function getAllCompanyNames(): Promise<string[]> {
    const { data, error } = await supabase
        .from('companies')
        .select('name');

    if (error) throw new Error(error.message);
    return (data || []).map((r) => r.name);
}

/* name → logo_url for every tracked company; used to decorate job rows */
export async function getCompanyLogoMap(): Promise<Record<string, string | null>> {
    const { data, error } = await supabase
        .from('companies')
        .select('name, logo_url');

    if (error) throw new Error(error.message);
    const map: Record<string, string | null> = {};
    for (const row of data || []) {
        map[row.name] = row.logo_url;
    }
    return map;
}

export async function getJobCountsByCompanyNames(
    companyNames: string[],
    userId: string
): Promise<Record<string, number>> {
    if (companyNames.length === 0) return {};

    const { data, error } = await supabase
        .from('jobs')
        .select('company_name')
        .eq('user_id', userId)
        .in('company_name', companyNames);

    if (error) throw new Error(error.message);

    const counts: Record<string, number> = {};
    for (const row of data || []) {
        counts[row.company_name] = (counts[row.company_name] || 0) + 1;
    }
    return counts;
}

export async function updateCompany(id: string, company: Partial<Omit<Company, 'id' | 'created_by'>>, tagIds: string[]): Promise<void> {
    // 1. Update company details
    const { error: updateError } = await supabase
        .from('companies')
        .update(company)
        .eq('id', id);

    if (updateError) throw new Error(updateError.message);

    // 2. Sync tags
    if (tagIds) {
        // First delete existing mappings
        const { error: deleteError } = await supabase
            .from('company_tag_map')
            .delete()
            .eq('company_id', id);

        if (deleteError) throw new Error(deleteError.message);

        // Then insert new mappings
        if (tagIds.length > 0) {
            // We need the user ID for created_by. For now, we'll try to get it from auth.getUser() or pass it in.
            // Since we are in a server/client mixed context, let's rely on the RLS or pass it if needed.
            // But wait, the previous createCompany took userId. 
            // Ideally we should pass userId here too, or fetch it.
            // Let's fetch current user to be safe if not passed, although typically we might just utilize RLS defaults if set up.
            // However, company_tag_map likely requires created_by.
            
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error("User not authenticated for tag update");

            const tagMaps = tagIds.map(tagId => ({
                company_id: id,
                tag_id: tagId,
            }));

            const { error: insertError } = await supabase
                .from('company_tag_map')
                .insert(tagMaps);

            if (insertError) throw new Error(insertError.message);
        }
    }
}
