// What POST /intervous/api/scrape-job answers for "From link": the fields read off the job post, with
// no AI model (lib/core/posting.mjs reads them). Shared by the route and the Add-a-job sheet.
import type { Salary, Seniority, Sponsorship, WorkMode } from "../../../lib/core";

export type ReadJob = {
  company: string;
  role: string;
  location: string;
  url: string;
  /** ISO code of the country the job is in, when the location names one. */
  countryCode: string | null;
  workMode: WorkMode | null;
  seniority: Seniority | null;
  yearsRequired: number | null;
  salary: Salary | null;
  closesOn: string | null;
  /** What the post says about sponsoring a work visa. */
  sponsorship: Sponsorship | null;
  /** The posting as markdown, saved with the application; null when the page showed no text. */
  description: string | null;
  /** Who read the page: the server itself, or Tavily (pages that need JavaScript or refuse servers). */
  readBy: "page" | "tavily";
  /** Something to tell you about how it was read (a Tavily key that was refused), or null. */
  note: string | null;
};

export type ReadJobResponse = { job: ReadJob };
