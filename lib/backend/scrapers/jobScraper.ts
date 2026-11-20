// A job page as parts for lib/core/posting.mjs (readPosting): the schema.org JSON-LD blocks, the
// title and meta tags, the first heading, the posting's words, and a markdown copy to save with the
// application. No AI model: the fields are read from these by plain rules.
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';
import { decodeEntities, jobPostingsIn } from '../../core';
import { safeFetchText } from './safeFetch';

export type PageMeta = { title?: string; ogTitle?: string; ogSiteName?: string; ogDescription?: string };

export type JobPage = {
    /** Where the page ended up, after redirects. */
    finalUrl: string;
    /** Parsed JSON-LD blocks (a JobPosting among them, on most job boards). */
    blocks: unknown[];
    meta: PageMeta;
    /** The first h1, or the first markdown "# " line. */
    heading: string;
    /** The posting's words, as markdown, for the rules that read them. */
    text: string;
    /** The copy saved with the application, or null when the page has almost no words (it needs JavaScript). */
    markdown: string | null;
    /** The copy is one long line (a JobPosting description stripped of its tags): Tavily may read it better. */
    flat?: boolean;
};

/** The saved copy is cut here; a posting is rarely a tenth of it. */
export const MAX_MARKDOWN = 60_000;
/** Fewer characters of words than this and the page is a shell (JavaScript-only, a sign-in wall), not a posting. */
export const MIN_CHARS = 200;

function turndown() {
    const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
    td.remove(['script', 'style', 'noscript', 'iframe', 'button', 'input', 'select', 'textarea']);
    return td;
}

/** Markdown as saved: no runs of blank lines, no trailing spaces, capped. */
export function tidyMarkdown(md: string): string {
    const out = md
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    return out.length > MAX_MARKDOWN ? `${out.slice(0, MAX_MARKDOWN).replace(/\s+\S*$/, '')}\n\n…` : out;
}

/** The words of some markdown, without its marks: their length is what counts. */
const wordsOf = (md: string) => md.replace(/[#*_>`\\|-]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * What is not part of a posting's words. Images go here, not in Turndown's remove(): its built-in
 * image rule wins over remove(), and a logo would open the saved copy.
 */
const JUNK = 'script, style, noscript, template, svg, iframe, img, picture, video, audio, canvas, nav, footer, button, input, select, textarea, [aria-hidden="true"]';
/** Text that is code, not words: gone before forms are weighed against the page. */
const SCRIPTS = 'script, style, noscript, template';
const NAV_LINK = /^(?:back to (?:all )?(?:jobs|openings|positions|careers)|(?:view |see )?all (?:jobs|openings)|apply(?: now| here| for this (?:job|position|role))?|share(?: this job)?)$/i;

/**
 * Application forms go (their labels: "First Name*", "Resume/CV", the EEO survey), however long they
 * are. A form that wraps the posting stays: old ASP.NET career sites put the whole page in one, so it
 * holds the page's heading or its main container, or almost nothing is outside it.
 */
function removeForms($: cheerio.CheerioAPI) {
    const words = (t: string) => t.replace(/\s+/g, ' ').trim().length;
    const total = words($('body').text());
    $('form').each((_, el) => {
        const form = $(el);
        const outside = total - words(form.text());
        const holdsPosting = form.find('h1, main, article, [role="main"]').length > 0;
        // A CV upload, or a form named for applying, is the application, not the page.
        const applying = form.find('input[type="file"]').length > 0 || /apply|application|candidate/i.test(`${form.attr('id') ?? ''} ${form.attr('class') ?? ''} ${form.attr('action') ?? ''}`);
        const wraps = holdsPosting || (!applying && outside < Math.max(MIN_CHARS, total * 0.15));
        if (wraps) form.replaceWith(form.contents());
        else form.remove();
    });
}

/** Links with no words (a logo), and the board's own "Back to jobs" / "Apply" links. */
function removeNavLinks($: cheerio.CheerioAPI) {
    $('a').each((_, el) => {
        const a = $(el);
        const text = a.text().replace(/\s+/g, ' ').trim();
        if (!text || NAV_LINK.test(text)) a.remove();
    });
}

/** An HTML fragment without its images and scripts. */
function stripped(html: string): string {
    const $ = cheerio.load(html);
    $(SCRIPTS).remove();
    removeForms($);
    $(JUNK).remove();
    removeNavLinks($);
    return $('body').html() ?? '';
}

/** A JobPosting description is HTML; some boards escape it once more ("&lt;p&gt;"). */
function descriptionHtml(v: unknown): string {
    if (typeof v !== 'string' || !v.trim()) return '';
    return !/<[a-z]/i.test(v) && /&lt;[a-z]/i.test(v) ? decodeEntities(v) : v;
}

/** Microdata properties whose HTML is kept (the words of the posting), not just their text. */
const HTML_PROPS = new Set(['description', 'responsibilities', 'qualifications', 'incentives', 'skills', 'jobBenefits']);

/**
 * A schema.org item written as microdata (itemscope / itemprop), as an object like JSON-LD's:
 * SmartRecruiters writes its JobPosting this way. Each property's value is its content attribute, its
 * nested item, or its text (HTML for the posting's sections).
 */
function readScope($: cheerio.CheerioAPI, el: ReturnType<cheerio.CheerioAPI>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const type = (el.attr('itemtype') ?? '').split('/').pop();
    if (type) out['@type'] = type;
    el.find('[itemprop]').each((_, node) => {
        const c = $(node);
        // A property of this item, not of an item inside it.
        if (c.parents('[itemscope]').first().get(0) !== el.get(0)) return;
        const name = c.attr('itemprop') ?? '';
        if (!name || name in out) return;
        out[name] = c.is('[itemscope]')
            ? readScope($, c)
            : HTML_PROPS.has(name)
              ? (c.html() ?? '')
              : (c.attr('content') ?? c.attr('datetime') ?? (c.is('a, link') ? c.attr('href') : undefined) ?? c.text().replace(/\s+/g, ' ').trim());
    });
    return out;
}

/** JobPostings written as microdata, with SmartRecruiters' sections joined into one description. */
function microdataPostings($: cheerio.CheerioAPI): unknown[] {
    return $('[itemscope][itemtype$="schema.org/JobPosting"]')
        .toArray()
        .map((el) => {
            const item = readScope($, $(el));
            const parts = ['description', 'responsibilities', 'qualifications', 'incentives', 'jobBenefits'].map((k) => item[k]).filter((v) => typeof v === 'string' && v.trim());
            return { ...item, description: parts.join('\n') };
        });
}

/**
 * LinkedIn's signed-out job page has no JobPosting: its top card says the role, the company and the
 * place, and only its description box is the posting (the rest is "Similar jobs" and sign-in prompts).
 */
function linkedInPosting($: cheerio.CheerioAPI, url: string): Record<string, unknown> | null {
    if (!/(^|\.)linkedin\.com$/i.test(new URL(url).hostname)) return null;
    const title = $('.top-card-layout__title, .topcard__title').first().text().replace(/\s+/g, ' ').trim();
    if (!title) return null;
    const company = $('.topcard__org-name-link, .topcard__flavor a').first().text().replace(/\s+/g, ' ').trim();
    const place = $('.topcard__flavor--bullet').first().text().replace(/\s+/g, ' ').trim();
    const description = $('.show-more-less-html__markup').first().html() ?? $('.description__text').first().html() ?? '';
    return { '@type': 'JobPosting', title, hiringOrganization: { name: company }, jobLocation: { address: place }, description };
}
const LINKEDIN_ROOT = ['.description__text', '.show-more-less-html__markup'];
/** LinkedIn's other jobs and prompts around the posting. */
const LINKEDIN_RAILS = '.similar-jobs, .right-rail, .people-also-viewed, .similar-searches, [class*="similar-jobs"], .job-alert-redirect-section, .modal, .sub-nav-cta';

/** The part of the page that holds the posting: the first big main/article/posting container, else the body. */
function postingRoot($: cheerio.CheerioAPI, first: string[] = []) {
    // A board's own description box counts with any words in it; a generic container needs a posting's worth.
    for (const sel of first) {
        const el = $(sel).first();
        if (el.length && el.text().trim()) return el;
    }
    for (const sel of ['main', 'article', '[role="main"]', '.posting-page', '#content', '.content', '#job-description', '.job-description']) {
        const el = $(sel).first();
        if (el.length && el.text().replace(/\s+/g, ' ').trim().length >= 500) return el;
    }
    return $('body').length ? $('body') : $.root();
}

/**
 * The parts of a job page's HTML. `extra` are JobPostings read elsewhere for this page (Workday's own
 * API), put first so they win over the page's.
 */
export function pageFromHtml(html: string, finalUrl: string, extra: unknown[] = []): JobPage {
    const $ = cheerio.load(html);
    const blocks: unknown[] = [...extra];
    $('script[type="application/ld+json"]').each((_, el) => {
        const raw = $(el)
            .text()
            .trim()
            .replace(/^<!--|-->$/g, '')
            .replace(/^\s*(?:\/\/\s*)?<!\[CDATA\[|(?:\/\/\s*)?\]\]>\s*$/g, '');
        try {
            blocks.push(JSON.parse(raw));
        } catch {
            // A broken block says nothing; the rest of the page still does.
        }
    });
    const metaOf = (...names: string[]) => {
        for (const n of names) {
            const v = $(`meta[property="${n}"], meta[name="${n}"]`).first().attr('content')?.trim();
            if (v) return v;
        }
        return undefined;
    };
    const meta: PageMeta = {
        title: $('title').first().text().replace(/\s+/g, ' ').trim() || undefined,
        ogTitle: metaOf('og:title', 'twitter:title'),
        ogSiteName: metaOf('og:site_name', 'application-name'),
        ogDescription: metaOf('og:description', 'twitter:description', 'description'),
    };

    // No JobPosting in JSON-LD: one written as microdata, or LinkedIn's top card.
    const linkedIn = linkedInPosting($, finalUrl);
    if (!jobPostingsIn(blocks).length) blocks.push(...microdataPostings($), ...(linkedIn ? [linkedIn] : []));

    const td = turndown();
    const ld = jobPostingsIn(blocks)[0];
    const ldHtml = descriptionHtml(ld?.description);
    const ldMd = ldHtml ? tidyMarkdown(td.turndown(stripped(ldHtml))) : '';

    $(SCRIPTS).remove();
    if (linkedIn) $(LINKEDIN_RAILS).remove();
    removeForms($);
    $(JUNK).remove();
    removeNavLinks($);
    const heading = $('h1').toArray().map((e) => $(e).text().replace(/\s+/g, ' ').trim()).find(Boolean) ?? '';
    const root = postingRoot($, linkedIn ? LINKEDIN_ROOT : []);
    const bodyMd = tidyMarkdown(td.turndown($.html(root) ?? ''));

    const ldWords = wordsOf(ldMd).length;
    const bodyWords = wordsOf(bodyMd).length;
    // The JobPosting's own copy, unless the page shows clearly more (Lever leaves its lists out of it).
    const markdown = ldWords >= MIN_CHARS && ldWords >= bodyWords * 0.6 ? ldMd : bodyWords >= MIN_CHARS ? bodyMd : ldWords >= MIN_CHARS ? ldMd : null;
    // Workday's JobPosting description has lost its tags and line breaks: one wall of text.
    const flat = !!markdown && markdown === ldMd && !markdown.includes('\n') && markdown.length > 1500;
    return { finalUrl, blocks, meta, heading, text: [ldMd, bodyMd].filter(Boolean).join('\n\n'), markdown, flat };
}

/** The parts of a page Tavily read (markdown, no tags or structured data). */
export function pageFromMarkdown(md: string, finalUrl: string): JobPage {
    const text = tidyMarkdown(md);
    const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.replace(/[*_`]/g, '').trim() ?? '';
    return { finalUrl, blocks: [], meta: {}, heading, text, markdown: wordsOf(text).length >= MIN_CHARS ? text : null };
}

/**
 * Fetches a job page through the SSRF guard (./safeFetch) and returns its parts. Throws FetchError,
 * whose message is safe to show; `siteFailed` says whether Tavily is worth a try.
 */
export async function readJobPage(url: string): Promise<JobPage> {
    // Workday's page is an empty shell; its own API has the posting with its formatting.
    const api = workdayApi(url);
    const [page, workday] = await Promise.all([safeFetchText(url), api ? safeFetchText(api).then(workdayPosting, () => null) : null]);
    if (/html|xml/i.test(page.contentType) || /^\s*</.test(page.body)) return pageFromHtml(page.body, page.url, workday ? [workday] : []);
    const text = tidyMarkdown(page.body);
    return { finalUrl: page.url, blocks: [], meta: {}, heading: '', text, markdown: wordsOf(text).length >= MIN_CHARS ? text : null };
}

/**
 * The API address of a Workday posting: https://acme.wd5.myworkdayjobs.com/en-US/Site/job/City/Title_JR1
 * → https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Site/job/City/Title_JR1. null for other links.
 */
export function workdayApi(url: string): string | null {
    let u: URL;
    try {
        u = new URL(url);
    } catch {
        return null;
    }
    const tenant = /^([^.]+)\.wd\d+\.myworkdayjobs\.com$/i.exec(u.hostname)?.[1];
    if (!tenant) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (/^[a-z]{2}(?:-[A-Z]{2})?$/.test(parts[0] ?? '')) parts.shift();
    if (parts.length < 3 || parts[1] !== 'job') return null;
    return `https://${u.hostname}/wday/cxs/${tenant}/${parts[0]}/job/${parts.slice(2).join('/')}`;
}

/** Workday's API answer as a JobPosting, or null when it is not one. */
export function workdayPosting(res: { body: string }): Record<string, unknown> | null {
    let j: { jobPostingInfo?: Record<string, unknown>; hiringOrganization?: { name?: unknown } };
    try {
        j = JSON.parse(res.body);
    } catch {
        return null;
    }
    const p = j?.jobPostingInfo;
    if (!p || typeof p.title !== 'string' || typeof p.jobDescription !== 'string') return null;
    const country = typeof (p.country as { descriptor?: unknown } | undefined)?.descriptor === 'string' ? String((p.country as { descriptor: string }).descriptor) : '';
    // "Germany, Munich" with country Germany: the place is Munich.
    const locality = String(p.location ?? '')
        .split(/,\s*/)
        .filter((x) => x && x !== country)
        .join(', ');
    return {
        '@type': 'JobPosting',
        title: p.title,
        description: p.jobDescription,
        hiringOrganization: { name: typeof j.hiringOrganization?.name === 'string' ? j.hiringOrganization.name : '' },
        jobLocation: { address: { addressLocality: locality, addressCountry: country } },
        employmentType: p.timeType,
    };
}
