// Tavily, called with the signed-in user's own key (read server-side by ./serverKeys). Two uses:
// a one-line answer from a web search (company research), and a page's text as markdown (job posts
// that need JavaScript, or that refuse our own fetch). https://docs.tavily.com/documentation/api-reference
const BASE = 'https://api.tavily.com';

/** Tavily refused the key (401/403). The routes turn this into "check the key in Settings". */
export const INVALID_KEY = 'INVALID_KEY';
/** The key is over its plan's or its pay-as-you-go limit (432/433). */
export const KEY_LIMIT = 'KEY_LIMIT';

/** The sentinel error for a key Tavily will not serve, or null. */
function keyError(status: number): Error | null {
    if (status === 401 || status === 403) return new Error(INVALID_KEY);
    if (status === 432 || status === 433) return new Error(KEY_LIMIT);
    return null;
}

/** The answer Tavily's search writes for a question, or '' when it has none. Throws Error(INVALID_KEY) or Error(KEY_LIMIT). */
export async function tavilyAnswer(apiKey: string, query: string, depth: 'basic' | 'advanced' = 'basic'): Promise<string> {
    const res = await fetch(`${BASE}/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ query, search_depth: depth, include_answer: true, max_results: 3 }),
        signal: AbortSignal.timeout(20_000),
    });
    const refused = keyError(res.status);
    if (refused) throw refused;
    if (!res.ok) throw new Error(`Tavily request failed (${res.status})`);
    const data = await res.json();
    return typeof data.answer === 'string' ? data.answer.trim() : '';
}

/**
 * One page's content as markdown, read by Tavily ("advanced" also reads tables and embedded content).
 * null when Tavily could not read it. Throws Error(INVALID_KEY) or Error(KEY_LIMIT) for the key, and Error for the rest.
 * Costs 2 credits per 5 pages read; a page it fails on costs nothing.
 */
export async function tavilyExtract(apiKey: string, url: string): Promise<string | null> {
    const res = await fetch(`${BASE}/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ urls: [url], extract_depth: 'advanced', format: 'markdown', timeout: 20 }),
        signal: AbortSignal.timeout(25_000),
    });
    const refused = keyError(res.status);
    if (refused) throw refused;
    if (!res.ok) throw new Error(`Tavily extract failed (${res.status})`);
    const data = (await res.json()) as { results?: Array<{ raw_content?: unknown }> };
    const text = data.results?.find((r) => typeof r.raw_content === 'string')?.raw_content;
    return typeof text === 'string' && text.trim() ? text : null;
}
