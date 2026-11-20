import { NextResponse } from "next/server";
import { INVALID_KEY, KEY_LIMIT, tavilyAnswer, tavilyExtract } from "../../../../lib/backend/tavily";
import { pageFromMarkdown, readJobPage, type JobPage } from "../../../../lib/backend/scrapers/jobScraper";
import { FetchError } from "../../../../lib/backend/scrapers/safeFetch";
import { getUserAndKeys } from "../../../../lib/backend/serverKeys";
import { nameFromAnswer, readPosting, todayIn } from "../../../../lib/core";
import type { ReadJob, ReadJobResponse } from "@/features/new-application/readJob";

// "From link": reads a job post with no AI model. The server fetches the page (through the SSRF guard)
// and reads the fields from its structure and wording (lib/core/posting.mjs). With a Tavily key, Tavily
// reads the pages the server cannot (JavaScript-only pages, sites that refuse servers), and answers a
// search when the company or role is still missing.

// The SSRF guard needs node:dns / node:http(s).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Our fetch (10 s), then Tavily's extract (up to 25 s) and a search, at worst.
export const maxDuration = 60;

/** Why Tavily could not help, once it was asked: what the server read is all there is, or nothing was read. */
const KEY_NOTES: Record<string, { partial: string; none: string }> = {
  [INVALID_KEY]: {
    partial: "Tavily rejected your key, so InterVous read only what the page shows to a server. Check the key in Settings → API keys.",
    none: "Tavily rejected your key, so it could not read the page either. Check the key in Settings → API keys.",
  },
  [KEY_LIMIT]: {
    partial: "Your Tavily key is over its plan’s limit, so InterVous read only what the page shows to a server. Check the key in Settings → API keys, or your plan on Tavily.",
    none: "Your Tavily key is over its plan’s limit, so Tavily could not read the page either. Check the key in Settings → API keys, or your plan on Tavily.",
  },
};
const keyProblem = (e: unknown) => (e instanceof Error && Object.hasOwn(KEY_NOTES, e.message) ? e.message : null);

/** Every failure answers `{error}` with a sentence the browser shows as it is. */
function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function clip(v: unknown, max = 200): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/**
 * A link to one job that now lands on the list it sits in: Greenhouse sends a closed posting to the
 * company's jobs (even across its two domains), so the page is the list, not the job.
 */
function landedOnList(from: string, to: string): boolean {
  try {
    const a = new URL(from);
    const b = new URL(to);
    const site = (h: string) => h.split(".").slice(-2).join(".");
    if (site(a.hostname) !== site(b.hostname)) return false;
    const pa = a.pathname.split("/").filter(Boolean);
    const pb = b.pathname.split("/").filter(Boolean);
    // The part left behind names the job (it has its id), so ".../123/apply" → ".../123" is not this.
    return pb.length < pa.length && pb.every((seg, i) => seg === pa[i]) && pa.slice(pb.length).some((seg) => /\d/.test(seg));
  } catch {
    return false;
  }
}

/** A job title out of a search answer, or "" when it reads like a non-answer. */
function roleFromAnswer(v: string | undefined): string {
  const t = clip((v ?? "").replace(/\*\*|__|`/g, "").replace(/^["'“‘]+|["'”’.]+$/g, ""), 160);
  if (!t || t.length > 120) return "";
  return /\b(unknown|unsure|not (?:specified|available|found|provided|mentioned)|n\/a|none|cannot|can't|unable|no information)\b/i.test(t) ? "" : t;
}

export async function POST(request: Request) {
  let body: { url?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return fail("The request was not valid JSON.", 400);
  }

  // The body is checked first (it reveals nothing); nothing is fetched before the caller is known.
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (!/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url)) {
    return fail("Enter a valid link, starting with http:// or https://.", 400);
  }

  try {
    // Keys are read server-side from the caller's account, never sent by the browser.
    const auth = await getUserAndKeys(request);
    if (!auth) return fail("You are signed out. Sign in again, then try the link.", 401);
    const tavilyKey = typeof auth.keys?.tavily === "string" && auth.keys.tavily.trim() ? auth.keys.tavily.trim() : null;

    let page: JobPage | null = null;
    let fetchFailure: FetchError | null = null;
    try {
      page = await readJobPage(url);
    } catch (e) {
      if (e instanceof FetchError && !e.siteFailed) return fail(e.message, e.status);
      if (!(e instanceof FetchError)) console.error("scrape-job: fetch failed:", e instanceof Error ? e.name : typeof e);
      fetchFailure = e instanceof FetchError ? e : new FetchError("The page could not be fetched. Check the link, or use Paste.", 502, true);
    }

    if (page && landedOnList(url, page.finalUrl)) {
      return fail("The posting was not found: the link now opens the list of jobs. It may have been taken down.", 422);
    }

    let readBy: ReadJob["readBy"] = "page";
    /** INVALID_KEY or KEY_LIMIT once Tavily turned the key away. */
    let keyIssue: string | null = null;
    // No words on the page (it needs JavaScript), only one flat line of them, or no page at all (the site
    // refused us): Tavily may read it.
    if ((!page?.markdown || page.flat) && tavilyKey) {
      const target = page?.finalUrl ?? url;
      try {
        const md = await tavilyExtract(tavilyKey, target);
        if (md) {
          const read = pageFromMarkdown(md, target);
          if (read.markdown || !page) {
            page = page
              ? { ...page, heading: page.heading || read.heading, text: [page.text, read.text].filter(Boolean).join("\n\n"), markdown: read.markdown, flat: false }
              : read;
            readBy = "tavily";
          }
        }
      } catch (e) {
        keyIssue = keyProblem(e);
        if (!keyIssue) console.error("scrape-job: Tavily extract failed:", e instanceof Error ? e.message.slice(0, 80) : typeof e);
      }
    }

    if (!page) {
      const why = fetchFailure?.message ?? "The page could not be fetched.";
      if (keyIssue) return fail(`${why} ${KEY_NOTES[keyIssue].none}`, 400);
      return fail(
        tavilyKey ? `${why} Tavily could not read it either.` : `${why} Add a Tavily key in Settings → API keys to read pages like this one, or use Paste.`,
        fetchFailure?.status ?? 502,
      );
    }

    const posting = readPosting({
      url: page.finalUrl || url,
      blocks: page.blocks,
      meta: page.meta,
      heading: page.heading,
      text: page.text,
      today: todayIn(),
    });
    let company = clip(posting.company, 120);
    let role = clip(posting.role);

    // The page named no company or no role: ask Tavily's search, which may know the posting.
    if ((!company || !role) && tavilyKey && !keyIssue) {
      try {
        const answer = await tavilyAnswer(
          tavilyKey,
          `Which company is hiring, and for which job title, in the job posting at ${url}? Answer exactly in this form: Company: <name>; Role: <job title>`,
        );
        company ||= nameFromAnswer(/company:\s*([^;\n]+)/i.exec(answer)?.[1] ?? "") ?? "";
        role ||= roleFromAnswer(/role:\s*([^;\n]+)/i.exec(answer)?.[1]);
      } catch (e) {
        keyIssue = keyProblem(e);
      }
    }
    const note = keyIssue ? KEY_NOTES[keyIssue].partial : null;

    if (!company && !role) {
      const why = page.markdown
        ? "No company or role was found on that page. Check the link, or use Paste."
        : tavilyKey
          ? "That page shows almost nothing without JavaScript or a sign-in. Use Paste instead."
          : "That page shows almost nothing without JavaScript or a sign-in. Add a Tavily key in Settings → API keys to read pages like this one, or use Paste.";
      // A refused Tavily key is why it could not try harder: say so, with the way to fix it.
      return fail(note ? `${why} ${note}` : why, 422);
    }

    const job: ReadJob = {
      company,
      role,
      location: clip(posting.location),
      url,
      countryCode: posting.countryCode,
      workMode: posting.workMode,
      seniority: posting.seniority,
      yearsRequired: posting.yearsRequired,
      salary: posting.salary,
      closesOn: posting.closesOn,
      sponsorship: posting.sponsorship,
      description: page.markdown,
      readBy,
      note,
    };
    return NextResponse.json({ job } satisfies ReadJobResponse);
  } catch (error) {
    console.error("scrape-job failed:", error instanceof Error ? error.name : typeof error);
    return fail("Something went wrong while reading the posting. Try again.", 500);
  }
}
