// node --test: a job page's HTML as parts, then as a posting (./jobScraper.ts + lib/core/posting.mjs).
// The pages are made up, in the shapes the big job boards serve. No network.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../data/test/support.mjs';

const { pageFromHtml, pageFromMarkdown, workdayApi, workdayPosting } = await import('./jobScraper.ts');
const { readPosting } = await import('../../core/index.mjs');

const TODAY = '2026-11-20';
const filler = (n) => Array.from({ length: n }, (_, i) => `You will own part ${i + 1} of the platform and work with the team.`).join(' ');
const read = (html, url) => {
  const page = pageFromHtml(html, url);
  return { page, posting: readPosting({ ...page, url, today: TODAY }) };
};

test('a page that needs JavaScript but carries a JobPosting (Ashby): every field, and the copy from its description', () => {
  const ld = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: 'Senior / Staff Fullstack Engineer',
    description: `<p>Acme is a remote-first company.</p><h2>What we’re looking for</h2><ul><li>5+ years of experience building products</li></ul><p>${filler(5)}</p>`,
    hiringOrganization: { '@type': 'Organization', name: 'Acme' },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: 'Germany' } },
    jobLocationType: 'TELECOMMUTE',
  };
  const html = `<html><head><title>Senior / Staff Fullstack Engineer @ Acme</title>
    <script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><div id="root"></div><script>window.__appData={}</script></body></html>`;
  const { page, posting } = read(html, 'https://jobs.ashbyhq.com/acme/0b1c');
  assert.ok(page.markdown?.includes('## What we’re looking for'), 'the description as markdown, headings kept');
  assert.ok(page.markdown?.includes('5+ years'));
  assert.equal(posting.company, 'Acme');
  assert.equal(posting.role, 'Senior / Staff Fullstack Engineer');
  assert.equal(posting.location, 'Germany');
  assert.equal(posting.countryCode, 'DE');
  assert.equal(posting.workMode, 'remote');
  assert.deepEqual(posting.seniority, { level: 'Senior / Staff', from: 'title' });
  assert.equal(posting.yearsRequired, 5);
});

test('a page with no JobPosting (Greenhouse): the title, the place in og:description, the pay range in the page', () => {
  const html = `<html><head><title>Job Application for Platform Engineer at Globex</title>
    <meta property="og:title" content="Platform Engineer"><meta property="og:description" content="London, United Kingdom"></head>
    <body><main><div class="image-container"><a href="https://globex.example/careers" class="logo"><img src="/logo.png" alt="Globex Logo"></a></div>
    <a class="link" href="https://job-boards.greenhouse.io/globex"><svg viewBox="0 0 24 24"><path d="M1 1"/></svg>Back to jobs</a>
    <div class="job__header"><h1>Platform Engineer</h1><div>London, United Kingdom</div></div>
    <div class="job__description"><p>${filler(8)}</p><p>This is a hybrid role with 2 days a week in the office.</p></div>
    <div class="job__pay-ranges"><div>UK Salary Range</div><div>£70,000 - £85,000 GBP</div></div>
    <form><label>First Name*</label><input name="first_name"><button>Submit application</button></form></main>
    <footer>Powered by a job board</footer></body></html>`;
  const { page, posting } = read(html, 'https://job-boards.greenhouse.io/globex/jobs/42');
  assert.ok(page.markdown && !page.markdown.includes('First Name'), 'the application form is not part of the copy');
  assert.ok(!page.markdown.includes('Powered by'), 'nor is the footer');
  assert.ok(!/Logo|Back to jobs|!\[/.test(page.markdown), 'nor the logo and the board’s own links');
  assert.match(page.markdown, /^# Platform Engineer/, 'the copy opens with the job');
  assert.equal(page.heading, 'Platform Engineer');
  assert.equal(posting.company, 'Globex');
  assert.equal(posting.role, 'Platform Engineer');
  assert.equal(posting.location, 'London, United Kingdom');
  assert.equal(posting.countryCode, 'GB');
  assert.equal(posting.workMode, 'hybrid');
  assert.deepEqual(posting.salary, { text: '£70,000 - £85,000 GBP', min: 70000, max: 85000, currency: 'GBP', period: 'year' });
});

test('Lever: the page copy wins when the JobPosting leaves the lists out; its label line gives the work mode', () => {
  const ld = {
    '@context': 'http://schema.org',
    '@type': 'JobPosting',
    title: 'Account Executive',
    hiringOrganization: { '@type': 'Organization', name: 'Initech' },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'New York, NY', addressCountry: null } },
    description: `<p>${filler(4)}</p>`,
  };
  const html = `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>
    <div class="posting-page"><div class="posting-headline"><h2>Account Executive</h2>
    <div class="posting-categories"><div>New York, NY</div><div>Sales /</div><div>Permanent /</div><div>Hybrid</div></div></div>
    <div class="section"><p>${filler(4)}</p></div><div class="section"><h3>Who you are</h3><ul><li>You have 4+ years of experience in sales.</li>
    <li>${filler(6)}</li></ul></div><div class="section"><p>The base range for this position is $87,000-$124,000 plus equity.</p></div></div></body></html>`;
  const { page, posting } = read(html, 'https://jobs.lever.co/initech/5f2e');
  assert.ok(page.markdown?.includes('Who you are'), 'the lists are in the copy');
  assert.equal(posting.company, 'Initech');
  assert.equal(posting.location, 'New York, NY');
  assert.equal(posting.countryCode, 'US');
  assert.equal(posting.workMode, 'hybrid');
  assert.equal(posting.yearsRequired, 4);
  assert.deepEqual(posting.seniority, { level: 'Mid-level', from: 'years' });
  assert.equal(posting.salary?.max, 124000);
});

test('Workday: the legal entity matched to the link, the place turned round, an escaped description', () => {
  const ld = {
    '@context': 'http://schema.org',
    '@type': 'JobPosting',
    title: 'Technical Product Manager',
    hiringOrganization: { '@type': 'Organization', name: '2100 HOOLI USA' },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: 'United States of America', addressLocality: 'US, CA, Santa Clara' } },
    description: `&lt;p&gt;${filler(5)} 12+ years total experience. #LI-Hybrid&lt;/p&gt;`,
  };
  const html = `<html><head><meta property="og:title" content="Technical Product Manager"><script type="application/ld+json">
    ${JSON.stringify(ld)}</script></head><body></body></html>`;
  const { page, posting } = read(html, 'https://hooli.wd5.myworkdayjobs.com/en-US/External/job/US-CA-Santa-Clara/Technical-Product-Manager_JR1');
  assert.ok(page.markdown && !page.markdown.includes('&lt;'), 'the escaped HTML is read as HTML');
  assert.equal(posting.company, 'HOOLI');
  assert.equal(posting.location, 'Santa Clara, CA, US');
  assert.equal(posting.countryCode, 'US');
  assert.equal(posting.workMode, 'hybrid');
  assert.deepEqual(posting.seniority, { level: 'Senior', from: 'years' });
});

test('a shell with only a title (Workable without Tavily): fields from the title, no copy', () => {
  const html = `<html><head><title>ML Engineer - EMEA Remote - Initech</title><meta property="og:title" content="ML Engineer - EMEA Remote - Initech">
    </head><body><div id="app"></div></body></html>`;
  const { page, posting } = read(html, 'https://apply.workable.com/j/81B46579FE');
  assert.equal(page.markdown, null);
  assert.equal(posting.company, 'Initech');
  assert.equal(posting.role, 'ML Engineer');
  assert.equal(posting.location, 'EMEA Remote');
  assert.equal(posting.workMode, 'remote');
});

test('a page wrapped in one big form (ASP.NET) keeps its posting; its fields do not', () => {
  const html = `<html><head><title>Senior Engineer - Contoso Careers</title></head><body><form id="form1" method="post">
    <input type="hidden" name="__VIEWSTATE" value="abc"><main><h1>Senior Engineer</h1><p>${filler(10)}</p><p>Location: Leeds, United Kingdom</p></main>
    <button type="submit">Apply</button></form></body></html>`;
  const { page, posting } = read(html, 'https://careers.contoso.example/job.aspx?id=12');
  assert.ok(page.markdown?.includes('# Senior Engineer'));
  assert.ok(!/__VIEWSTATE|Apply/.test(page.markdown));
  assert.equal(page.heading, 'Senior Engineer');
  assert.equal(posting.role, 'Senior Engineer');
  assert.equal(posting.company, 'Contoso');
});

test('an application form longer than the description is still left out', () => {
  const question = (q) => `<label>${q}</label><input type="text">`;
  const html = `<html><head><title>Job Application for Data Engineer at Globex</title></head><body><main>
    <h1>Data Engineer</h1><div class="job__description"><p>${filler(6)}</p><p>This is a hybrid role with 3 days a week in the office.</p></div>
    <form id="application-form">${['First Name*', 'Last Name*', 'Resume/CV*', 'Which locations are you open to? New York Remote'].map(question).join('')}
    <p>${'Voluntary self-identification. '.repeat(80)}</p><input type="file"></form></main></body></html>`;
  const { page, posting } = read(html, 'https://job-boards.greenhouse.io/globex/jobs/9');
  assert.ok(page.markdown && !/First Name|Resume\/CV|self-identification/.test(page.markdown));
  assert.equal(posting.workMode, 'hybrid');
});

test('broken JSON-LD is skipped; the rest of the page still counts', () => {
  const html = `<html><head><title>Data Analyst | Acme Careers</title><script type="application/ld+json">{ not json</script></head>
    <body><article><h1>Data Analyst</h1><p>${filler(6)}</p></article></body></html>`;
  const { page, posting } = read(html, 'https://careers.acme.example/jobs/7');
  assert.deepEqual(page.blocks, []);
  assert.equal(posting.company, 'Acme');
  assert.equal(posting.role, 'Data Analyst');
});

test('Tavily’s markdown: the first heading is the role; too few words is no copy', () => {
  const md = `# Senior Data Engineer\n\nAcme · Berlin, Germany · Hybrid\n\n${filler(5)}`;
  const page = pageFromMarkdown(md, 'https://example.com/jobs/1');
  assert.equal(page.heading, 'Senior Data Engineer');
  assert.ok(page.markdown);
  const posting = readPosting({ ...page, url: page.finalUrl, today: TODAY });
  assert.equal(posting.role, 'Senior Data Engineer');
  assert.equal(pageFromMarkdown('# Sign in', 'https://example.com').markdown, null);
});

test('LinkedIn’s signed-out page: the top card and the description, not the “Similar jobs” rail', () => {
  const html = `<html><head><title>Backend Engineer at Initech — Amsterdam, North Holland, Netherlands | LinkedIn Jobs</title>
    <meta property="og:site_name" content="LinkedIn"></head><body><main>
    <section class="top-card-layout"><h1 class="top-card-layout__title">Backend Engineer</h1>
    <a class="topcard__org-name-link" href="#">Initech</a><span class="topcard__flavor topcard__flavor--bullet">Amsterdam, North Holland, Netherlands</span></section>
    <section class="description"><div class="description__text"><div class="show-more-less-html__markup"><p>${filler(6)}</p><ul><li>You have 4+ years of experience.</li></ul></div></div></section>
    <section class="similar-jobs"><h2>Similar jobs</h2><p>Data Engineer · Globex · Berlin · €90,000/yr - €110,000/yr</p></section>
    <section class="right-rail people-also-viewed"><h2>People also viewed</h2><p>Hooli · London · $200,000/yr</p></section></main></body></html>`;
  const { page, posting } = read(html, 'https://www.linkedin.com/jobs/view/4000000001/');
  assert.ok(page.markdown && !/Similar jobs|People also viewed|Globex|Hooli/.test(page.markdown));
  assert.equal(posting.company, 'Initech', 'not LinkedIn');
  assert.equal(posting.role, 'Backend Engineer');
  assert.equal(posting.countryCode, 'NL');
  assert.equal(posting.salary, null, 'another job’s pay is not this one’s');
  assert.equal(posting.yearsRequired, 4);
});

test('SmartRecruiters’ microdata JobPosting: company, place and every section of the description', () => {
  const html = `<html><head><title>Globex Werkstudent Data - Data | SmartRecruiters</title></head><body>
    <main itemscope itemtype="http://schema.org/JobPosting"><h1 itemprop="title">Werkstudent Data</h1>
    <ul><li itemprop="jobLocation" itemscope itemtype="http://schema.org/Place"><span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress">
      <meta itemprop="addressLocality" content="Leonberg"><meta itemprop="addressRegion" content="Baden-Württemberg"><meta itemprop="addressCountry" content="Germany"></span></li></ul>
    <div itemprop="hiringOrganization" itemscope itemtype="http://schema.org/Organization"><meta itemprop="name" content="Globex Group"></div>
    <div itemprop="description"><p>${filler(4)}</p></div><div itemprop="qualifications"><ul><li>Studium der Informatik</li></ul></div></main></body></html>`;
  const { page, posting } = read(html, 'https://jobs.smartrecruiters.com/GlobexGroup/744000000000001');
  assert.equal(posting.company, 'Globex Group');
  assert.equal(posting.location, 'Leonberg, Baden-Württemberg, Germany');
  assert.equal(posting.countryCode, 'DE');
  assert.deepEqual(posting.seniority, { level: 'Intern', from: 'title' });
  assert.ok(page.markdown?.includes('Studium der Informatik'), 'the qualifications section is in the copy');
});

test('Workday: the API address from a posting link, its answer as a JobPosting, and a flat copy flagged for Tavily', () => {
  const url = 'https://hooli.wd5.myworkdayjobs.com/en-US/External/job/Germany-Munich/Account-Manager_JR1';
  assert.equal(workdayApi(url), 'https://hooli.wd5.myworkdayjobs.com/wday/cxs/hooli/External/job/Germany-Munich/Account-Manager_JR1');
  assert.equal(workdayApi('https://hooli.wd5.myworkdayjobs.com/External/job/Munich/X_JR2'), 'https://hooli.wd5.myworkdayjobs.com/wday/cxs/hooli/External/job/Munich/X_JR2');
  assert.equal(workdayApi('https://jobs.lever.co/hooli/1'), null);
  const flatLd = { '@type': 'JobPosting', title: 'Account Manager', hiringOrganization: { name: 'DE01 HOOLI Germany' }, description: `${filler(30)} 8+ years of experience.` };
  const shell = `<html><head><script type="application/ld+json">${JSON.stringify(flatLd)}</script></head><body></body></html>`;
  assert.equal(pageFromHtml(shell, url).flat, true, 'one long line: worth asking Tavily');
  const api = workdayPosting({ body: JSON.stringify({ jobPostingInfo: { title: 'Account Manager', jobDescription: `<p>${filler(10)}</p><ul><li>8+ years of experience.</li><li>German and English.</li></ul>`, location: 'Germany, Munich', country: { descriptor: 'Germany' }, timeType: 'Full time' }, hiringOrganization: { name: 'DE01 HOOLI Germany' } }) });
  const page = pageFromHtml(shell, url, [api]);
  assert.equal(page.flat, false);
  assert.match(page.markdown ?? '', /^-\s+German and English\.$/m, 'the lists are kept');
  const posting = readPosting({ ...page, url, today: TODAY });
  assert.equal(posting.company, 'HOOLI');
  assert.equal(posting.location, 'Munich, Germany');
  assert.equal(posting.yearsRequired, 8);
  assert.equal(workdayPosting({ body: 'not json' }), null);
});
