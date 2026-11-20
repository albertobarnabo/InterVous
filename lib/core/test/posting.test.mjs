// node --test: reading a job post with no AI model (posting.mjs). Every posting here is made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  closingDateOf,
  formatSalary,
  countryCodeOf,
  employerFromJobBoard,
  fieldsFromText,
  readPosting,
  salaryOf,
  seniorityOf,
  splitTitle,
  sponsorshipOf,
  visaFromHistory,
  workModeOf,
  yearsRequiredOf,
} from '../index.mjs';

const TODAY = '2026-11-20';

test('pay: ranges and single amounts as written, with currency and period when they are plain', () => {
  const cases = [
    ['Salary Range$139,200 - $235,200 USD', { min: 139200, max: 235200, currency: 'USD', period: 'year', text: '$139,200 - $235,200 USD' }],
    ['The base range for this position is $87,069-$124,385 plus equity.', { min: 87069, max: 124385, currency: 'USD', period: 'year' }],
    ['base salary ranges are: 195,000 USD – 377,000 USD for Level 5', { min: 195000, max: 377000, currency: 'USD', period: 'year' }],
    ['Gehalt: €60.000–80.000 brutto/Jahr', { min: 60000, max: 80000, currency: 'EUR', period: 'year', text: '€60.000–80.000 brutto/Jahr' }],
    ['Salary: £45k per annum', { min: 45000, max: 45000, currency: 'GBP', period: 'year', text: '£45k per annum' }],
    ['Salary: €4,982 net per month', { min: 4982, max: 4982, currency: 'EUR', period: 'month', text: '€4,982 net per month' }],
    ['Compensation: $45–60/hour', { min: 45, max: 60, currency: 'USD', period: 'hour' }],
    ["pay CHF 120'000 - 140'000", { min: 120000, max: 140000, currency: 'CHF', period: 'year' }],
    ['Salary: €3,500 – €4,000', { min: 3500, max: 4000, currency: 'EUR', period: null }],
  ];
  for (const [text, want] of cases) {
    const got = salaryOf(text);
    assert.ok(got, text);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `${text}: ${k}`);
  }
});

test('pay: funding, budgets, stipends and amounts with nothing saying pay are not pay', () => {
  for (const text of [
    'We raised $50M from top investors.',
    'Series B: $120 million.',
    'A €1,000 learning budget every year.',
    'Our $500 home office stipend.',
    'We have 2,000 customers in 40 countries.',
    'Costs went up by $3,000 last year.',
  ])
    assert.equal(salaryOf(text), null, text);
  // A range never runs onto the next line, and the top's "k" does not multiply a full number.
  assert.deepEqual(salaryOf('## Benefits\n\n-   Salary: £45,000\n-   25 days holiday'), { text: '£45,000', min: 45000, max: 45000, currency: 'GBP', period: 'year' });
  assert.deepEqual(salaryOf('Compensation\n\n$150,000\n\n- 401k matching'), { text: '$150,000', min: 150000, max: 150000, currency: 'USD', period: 'year' });
  assert.equal(salaryOf('Salary: $150,000 - $200k')?.max, 200000);
  assert.equal(salaryOf('Salary: £45-60k per annum')?.min, 45000);
  assert.deepEqual(salaryOf('Salary: £45,000 a 12 month contract'), { text: '£45,000', min: 45000, max: 45000, currency: 'GBP', period: 'year' });
  // A smaller second number is something else (a contract length, holiday, a bonus %, a retirement plan).
  for (const [text, amount] of [
    ['Salary: £45k a 12 month contract', 45000], ['Salary: £40k - 25 days holiday', 40000], ['Salary: $150k – 20% target bonus', 150000],
    ['Salary: £35k to 5 days in office', 35000], ['Pay: $65,000 - 401k - PTO', 65000], ['Compensation: $50,000 - 401(k) match', 50000],
  ]) {
    const got = salaryOf(text);
    assert.equal(got?.min, amount, text);
    assert.equal(got?.max, amount, text);
  }
  // A grade or band before the pay is not its bottom; a bare bottom takes the top's thousands.
  assert.deepEqual([salaryOf('Salary: Grade 7 - £55,000 - £65,000')?.min, salaryOf('Salary: Grade 7 - £55,000 - £65,000')?.max], [55000, 65000]);
  assert.equal(salaryOf('Salary: Band 6 - £35,392 to £42,618 per annum')?.min, 35392);
  assert.deepEqual([salaryOf('RAL: 30-35.000 €')?.min, salaryOf('RAL: 30-35.000 €')?.max], [30000, 35000]);
  assert.deepEqual([salaryOf('Vergütung: 60 - 70 Tsd. € p.a.')?.min, salaryOf('Vergütung: 60 - 70 Tsd. € p.a.')?.period], [60000, 'year']);
  assert.deepEqual(salaryOf('Salary: £500 - 2k per month'), { text: '£500 - 2k per month', min: 500, max: 2000, currency: 'GBP', period: 'month' });
  // A line may break after the separator.
  assert.equal(salaryOf('The base salary range for this role is $120,000 to\n$150,000 per year.')?.max, 150000);
  // As a field of its own, an amount is pay; text that is not money stays text.
  assert.deepEqual(salaryOf('€55,000', { field: true }), { text: '€55,000', min: 55000, max: 55000, currency: 'EUR', period: 'year' });
  assert.equal(salaryOf('Competitive', { field: true }), null);
});

test('years of experience: the first one asked, in five languages; a company bragging is not a requirement', () => {
  assert.equal(yearsRequiredOf('What we’re looking for:\n- 5+ years of experience building products'), 5);
  assert.equal(yearsRequiredOf('You have 4+ years of experience in sales, including 2+ years closing.'), 4);
  assert.equal(yearsRequiredOf('What We Need To See: 12+ years total experience. 5+ years in product.'), 12);
  assert.equal(yearsRequiredOf('3-5 years of professional software engineering experience'), 3);
  assert.equal(yearsRequiredOf('mindestens 3 Jahre Berufserfahrung'), 3);
  assert.equal(yearsRequiredOf('almeno 2 anni di esperienza'), 2);
  assert.equal(yearsRequiredOf("3 ans d'expérience"), 3);
  assert.equal(yearsRequiredOf('Our team has 10 years of experience in fintech.'), null);
  assert.equal(yearsRequiredOf('With over 25 years of experience, Acme leads the market.'), null);
  assert.equal(yearsRequiredOf('Paid month off after 4 years at Acme'), null);
});

test('seniority: from the title (ranges, ladders, other languages), else from the years asked', () => {
  const level = (title, years = null) => seniorityOf({ title, years })?.level ?? null;
  assert.equal(level('Senior / Staff Fullstack Engineer'), 'Senior / Staff');
  assert.equal(level('Senior Staff Engineer'), 'Senior Staff');
  assert.equal(level('Mid-Senior Backend Developer'), 'Mid-level / Senior');
  assert.equal(level('Software Engineer II'), 'Mid-level');
  assert.equal(level('Sr. Product Manager'), 'Senior');
  assert.equal(level('Werkstudent Data Science'), 'Intern');
  assert.equal(level('Junior Data Analyst'), 'Junior');
  assert.equal(level('Head of Engineering'), 'Head');
  assert.equal(level('Lead Generation Specialist'), null, 'not a lead');
  assert.equal(level('Staff Accountant'), null, 'a job title, not a level');
  assert.equal(level('Data Engineer'), null);
  assert.deepEqual(seniorityOf({ title: 'Data Engineer', years: 5 }), { level: 'Senior', from: 'years' });
  assert.deepEqual(seniorityOf({ title: 'Data Engineer', years: 3 }), { level: 'Mid-level', from: 'years' });
  assert.deepEqual(seniorityOf({ title: 'Data Engineer', internship: true }), { level: 'Intern', from: 'type' });
});

test('work mode: a short label wins over the body; the body counts only when it names one way', () => {
  assert.equal(workModeOf({ title: 'Engineer', place: 'Remote, United States' }), 'remote');
  assert.equal(workModeOf({ title: 'Engineer (Hybrid)' }), 'hybrid');
  assert.equal(workModeOf({ text: 'Department\nPermanent /\nHybrid\nAbout the role' }), 'hybrid', 'a board’s own label line');
  assert.equal(workModeOf({ text: 'Apply now. #LI-Hybrid' }), 'hybrid');
  assert.equal(workModeOf({ text: 'This is a hybrid role: 3 days a week in the office.' }), 'hybrid');
  assert.equal(workModeOf({ text: 'Acme is a remote-first company.' }), 'remote');
  assert.equal(workModeOf({ text: 'This role is fully on-site in Munich.' }), 'onsite');
  assert.equal(workModeOf({ remote: true }), 'remote', 'schema.org TELECOMMUTE');
  assert.equal(workModeOf({ text: 'You will build our hybrid cloud platform.' }), null, 'a hybrid cloud is not a hybrid job');
  assert.equal(workModeOf({ text: 'We work with remote teams across Europe.' }), null);
});

test('closing date: next to a deadline word, in several forms; not in the past, not over a year ahead', () => {
  assert.equal(closingDateOf('Closing date for applications: 30 November 2026', TODAY), '2026-11-30');
  assert.equal(closingDateOf('Apply by Nov. 30', TODAY), '2026-11-30');
  assert.equal(closingDateOf('Apply by 10 November', TODAY), '2027-11-10', 'a date with no year is the next one');
  assert.equal(closingDateOf('Bewerbungsfrist: 15.01.2027', TODAY), '2027-01-15');
  assert.equal(closingDateOf('Applications close on 2026-12-05.', TODAY), '2026-12-05');
  assert.equal(closingDateOf('Deadline: 25/12/2026', TODAY), '2026-12-25');
  assert.equal(closingDateOf('Deadline: 05/11/2026', TODAY), null, 'day and month could be either way round');
  assert.equal(closingDateOf('Closing date: 1 June 2025', TODAY), null, 'in the past');
  assert.equal(closingDateOf('Founded on 30 November 2026', TODAY), null, 'no deadline word');
});

test('visa sponsorship: what the post says, or null when it says nothing or both', () => {
  assert.equal(sponsorshipOf('We are unable to sponsor visas for this role.'), 'not_offered');
  assert.equal(sponsorshipOf('Visa sponsorship is not available.'), 'not_offered');
  assert.equal(sponsorshipOf('You must be able to work without sponsorship.'), 'not_offered');
  assert.equal(sponsorshipOf('Visa sponsorship is available for this position.'), 'offered');
  assert.equal(sponsorshipOf('We sponsor visas and help with relocation.'), 'offered');
  assert.equal(sponsorshipOf('We offer relocation and visa support.'), 'offered');
  assert.equal(sponsorshipOf('We can sponsor visas in the UK. We are unable to sponsor in the US.'), null);
  assert.equal(sponsorshipOf('Great benefits.'), null);
  // Sponsoring a ticket, a gym or a course is a benefit, not a visa.
  assert.equal(sponsorshipOf('We sponsor your Deutschlandticket and Urban Sports Club membership.'), null);
  assert.equal(sponsorshipOf('We will sponsor your AWS certification.'), null);
  assert.equal(sponsorshipOf('We are able to sponsor work visas.'), 'offered');
  for (const yes of ['We can sponsor an H-1B visa.', 'We sponsor UK Skilled Worker visas.', 'We sponsor green cards for eligible employees.', 'We will fully sponsor your visa.', 'We can also sponsor visas.', 'Sponsorship available.'])
    assert.equal(sponsorshipOf(yes), 'offered', yes);
  for (const no of ['We do not offer visa sponsorship.', 'We cannot offer visa sponsorship.', 'Unfortunately we are not able to provide visa sponsorship.', 'No sponsorship available.', 'Visa sponsorship available: No'])
    assert.equal(sponsorshipOf(no), 'not_offered', no);
  for (const neither of ['Conference sponsorship available.', 'Sponsorship available for professional certifications.', 'Is visa sponsorship available? Unfortunately not.'])
    assert.equal(sponsorshipOf(neither), null, neither);
});

test('country: from the last place named, US states, big cities; regions name none', () => {
  const cases = {
    'London, United Kingdom': 'GB', 'London, UK': 'GB', 'Santa Clara, CA': 'US', 'New York, NY': 'US', 'Remote, Germany': 'DE',
    'Remote - United States': 'US', 'Amsterdam, NL': 'NL', 'Milano, Italia': 'IT', Berlin: 'DE', 'London or Berlin': 'GB',
    'Zürich, Schweiz': 'CH', 'EMEA Remote': null, 'European Union': null, Remote: null, '': null,
    // Codes that are states and countries: the city decides, then a province, then the usual meaning.
    'Berlin, DE': 'DE', 'Remote, DE': 'DE', 'Tel Aviv, IL': 'IL', 'Chicago, IL': 'US', 'Bangalore, IN': 'IN', 'Toronto, ON, CA': 'CA',
    'Austin, TX': 'US', 'Atlanta, Georgia': 'US', Georgia: 'GE', 'Portland, OR': 'US',
    'Cambridge, MA': 'US', 'Vienna, VA': 'US', 'Dublin, CA': 'US', 'Cambridge, ON, CA': 'CA', 'Haifa, IL': 'IL', 'Bogota, CO': 'CO',
    'Indianapolis, IN': 'US', 'Wilmington, DE': 'US', 'Perth, WA': 'AU', 'Porto Alegre, RS': 'BR', 'Mumbai, MH': 'IN', 'Monterrey, NL': 'MX',
    'London, ON': 'CA', 'Tbilisi, Georgia': 'GE', 'Bosnien und Herzegowina': 'BA', 'Remote (Germany)': 'DE',
  };
  for (const [place, code] of Object.entries(cases)) assert.equal(countryCodeOf(place), code, place);
});

test('visa from your own applications in that country, when they agree', () => {
  const apps = [
    { country_code: 'GB', visa_needed: true },
    { country_code: 'GB', visa_needed: true },
    { country_code: 'DE', visa_needed: false },
    { country_code: 'US', visa_needed: true },
    { country_code: 'US', visa_needed: false },
    { country_code: 'NL', visa_needed: null },
  ];
  assert.deepEqual(visaFromHistory(apps, 'GB'), { needed: true, count: 2 });
  assert.deepEqual(visaFromHistory(apps, 'DE'), { needed: false, count: 1 });
  assert.equal(visaFromHistory(apps, 'US'), null, 'they disagree');
  assert.equal(visaFromHistory(apps, 'NL'), null, 'none records it');
  assert.equal(visaFromHistory(apps, null), null);
});

test('page titles: role, company and place in the shapes job boards write them', () => {
  assert.deepEqual(splitTitle('Job Application for Data Engineer, Platform at Globex'), { role: 'Data Engineer, Platform', company: 'Globex', place: '' });
  assert.deepEqual(splitTitle('Senior / Staff Engineer @ Acme'), { role: 'Senior / Staff Engineer', company: 'Acme', place: '' });
  assert.deepEqual(splitTitle('Machine Learning Engineer - EMEA Remote - Initech'), { role: 'Machine Learning Engineer', company: 'Initech', place: 'EMEA Remote' });
  assert.deepEqual(splitTitle('Acme - Account Executive - Commercial, Acme Labs', 'Acme'), { role: 'Account Executive - Commercial, Acme Labs', company: 'Acme', place: '' });
  assert.deepEqual(splitTitle('Senior Engineer | Acme Careers'), { role: 'Senior Engineer', company: 'Acme', place: '' });
  assert.deepEqual(splitTitle('Data Scientist – Careers at Acme'), { role: 'Data Scientist', company: 'Acme', place: '' });
  assert.deepEqual(splitTitle('Senior Engineer - Berlin'), { role: 'Senior Engineer', company: '', place: 'Berlin' });
  assert.equal(employerFromJobBoard('https://apply.workable.com/j/81B46579FE'), null, 'a Workable /j/ link names no employer');
});

test('a whole posting from its JobPosting, title and words', () => {
  const ld = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: 'Senior Data Engineer',
    hiringOrganization: { '@type': 'Organization', name: '2100 ACME Europe' },
    jobLocation: [
      { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'Berlin', addressCountry: 'DE' } },
      { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'Munich', addressCountry: 'Germany' } },
    ],
    baseSalary: { '@type': 'MonetaryAmount', currency: 'EUR', value: { '@type': 'QuantitativeValue', minValue: 70000, maxValue: 90000, unitText: 'YEAR' } },
    validThrough: '2026-12-31T23:59:59Z',
    description: '<p>Hybrid, 2 days a week in the office.</p>',
  };
  const p = readPosting({
    url: 'https://acme.wd3.myworkdayjobs.com/en-US/External/job/Berlin/Senior-Data-Engineer_R123',
    blocks: [{ '@graph': [{ '@type': 'WebPage' }, ld] }],
    meta: { ogTitle: 'Senior Data Engineer' },
    text: 'Hybrid, 2 days a week in the office. You have 5+ years of experience. We are unable to sponsor visas.',
    today: TODAY,
  });
  assert.equal(p.company, 'ACME', 'the legal entity, matched to the link’s employer');
  assert.equal(p.role, 'Senior Data Engineer');
  assert.equal(p.location, 'Berlin, Germany or Munich, Germany', '"DE" is also Delaware, so the country is named');
  assert.equal(p.countryCode, 'DE');
  assert.equal(p.workMode, 'hybrid');
  assert.deepEqual(p.seniority, { level: 'Senior', from: 'title' });
  assert.equal(p.yearsRequired, 5);
  assert.deepEqual(p.salary, { text: '€70K–90K a year', min: 70000, max: 90000, currency: 'EUR', period: 'year' });
  assert.equal(p.closesOn, '2026-12-31');
  assert.equal(p.sponsorship, 'not_offered');
});

test('a posting with no structured data: the title and its meta tags', () => {
  const p = readPosting({
    url: 'https://job-boards.greenhouse.io/globex/jobs/42',
    meta: { title: 'Job Application for Platform Engineer at GloBex', ogTitle: 'Platform Engineer', ogDescription: 'Remote, United States' },
    text: 'Salary Range\n$150,000 - $180,000 USD',
    today: TODAY,
  });
  assert.equal(p.company, 'GloBex', 'the title’s spelling, which matches the link');
  assert.equal(p.role, 'Platform Engineer');
  assert.equal(p.location, 'Remote, United States');
  assert.equal(p.countryCode, 'US');
  assert.equal(p.workMode, 'remote');
  assert.equal(p.salary?.min, 150000);
  assert.equal(p.description, null);
});

test('a role with a dash in it stays whole when the title names the employer', () => {
  const p = readPosting({
    url: 'https://job-boards.greenhouse.io/acme/jobs/8',
    meta: { title: 'Job Application for Team Lead - Regional UKI (German Speaking) at Acme', ogTitle: 'Team Lead - Regional UKI (German Speaking)' },
    today: TODAY,
  });
  assert.equal(p.company, 'Acme');
  assert.equal(p.role, 'Team Lead - Regional UKI (German Speaking)');
  assert.deepEqual(p.seniority, { level: 'Lead', from: 'title' });
  // A jobs list that only names the company has no role.
  assert.equal(readPosting({ url: 'https://careers.acme.example/', meta: { title: 'Acme Careers', ogSiteName: 'Acme' }, today: TODAY }).role, '');
});

test('pasted text: the level, pay, closing date, way of working and sponsorship', () => {
  const f = fieldsFromText('We are hybrid (3 days a week in the office).\nRequirements: 3+ years of experience.\nSalary: €55,000 - €65,000\nClosing date: 15 December 2026\nVisa sponsorship is available.', {
    role: 'Backend Engineer',
    location: 'Amsterdam',
    today: TODAY,
  });
  assert.equal(f.workMode, 'hybrid');
  assert.deepEqual(f.seniority, { level: 'Mid-level', from: 'years' });
  assert.equal(f.yearsRequired, 3);
  assert.equal(f.salary?.min, 55000);
  assert.equal(f.closesOn, '2026-12-15');
  assert.equal(f.sponsorship, 'offered');
});

test('pay, round three: perks before the range, "between … and", LinkedIn\'s "/yr", "up to" and "from"', () => {
  // A learning stipend with "annual" is a perk; the range at the bottom is the pay.
  const benefits = '## Benefits\n-   Competitive salary and meaningful equity\n-   $1,500 annual learning stipend\n\n## Pay Range\n$150,000—$180,000 USD';
  assert.deepEqual([salaryOf(benefits)?.min, salaryOf(benefits)?.max], [150000, 180000]);
  for (const perk of ['-   €1,000 yearly learning budget', '$2,000 annual home office budget', 'Up to $5,250 per year in tuition reimbursement', 'Competitive salary.\n- €1,000 yearly learning budget'])
    assert.equal(salaryOf(perk), null, perk);
  const ranges = [
    ['The expected salary range for this role is between $120,000 and $150,000 per year.', 120000, 150000, 'year'],
    ['Das Jahresgehalt liegt zwischen 60.000 € und 75.000 € brutto.', 60000, 75000, 'year'],
    ['RAL tra 30.000 € e 38.000 €', 30000, 38000, 'year'],
    ['Base pay range\n$120,000.00/yr - $150,000.00/yr', 120000, 150000, 'year'],
    ['$45.00/hr - $55.00/hr', 45, 55, 'hour'],
    ['Gehalt: 60.000 bis zu 75.000 €', 60000, 75000, 'year'],
  ];
  for (const [text, min, max, period] of ranges) assert.deepEqual([salaryOf(text)?.min, salaryOf(text)?.max, salaryOf(text)?.period], [min, max, period], text);
  assert.deepEqual(salaryOf('Salary: up to £65,000 per annum'), { text: 'up to £65,000 per annum', min: null, max: 65000, currency: 'GBP', period: 'year' });
  assert.deepEqual(salaryOf('Gehalt: ab 55.000 € brutto im Jahr'), { text: 'ab 55.000 € brutto im Jahr', min: 55000, max: null, currency: 'EUR', period: 'year' });
  assert.equal(salaryOf('Salary: Up to £600 per day (Outside IR35)')?.period, 'day');
  assert.deepEqual([salaryOf('Salary: $100,000–$120,000 + bonus')?.min, salaryOf('Salary: $100,000–$120,000 + bonus')?.max], [100000, 120000], 'a bonus after the range does not make it a perk');
  assert.equal(formatSalary({ salary_min: null, salary_max: 65000, salary_currency: 'GBP', salary_period: 'year' }), 'up to £65K a year');
  assert.equal(formatSalary({ salary_min: 55000, salary_max: null, salary_currency: 'EUR', salary_period: 'year' }), 'from €55K a year');
});

test('wording, round three: negations a few words away, "we\'re looking for" years, ranges abroad, "hybrid" that is not about work', () => {
  for (const no of [
    'We do not currently offer visa sponsorship.', 'This position does not currently offer visa sponsorship.', 'We are not currently able to offer visa sponsorship.',
    'We won’t be able to offer visa sponsorship for this role.', 'Unfortunately, we cannot currently offer visa sponsorship.', 'We do not, at this time, offer visa sponsorship.',
  ])
    assert.equal(sponsorshipOf(no), 'not_offered', no);
  assert.equal(yearsRequiredOf('We’re looking for a Senior Engineer with 5+ years of experience in backend development.'), 5);
  assert.equal(yearsRequiredOf('We expect 3+ years of professional experience.'), 3);
  assert.equal(yearsRequiredOf('In this role on our Platform team, you bring 5+ years of experience.'), 5);
  assert.equal(yearsRequiredOf('We have over 10 years of experience building products.'), null);
  for (const [text, n] of [['3–5 Jahre Berufserfahrung', 3], ['3 bis 5 Jahre Berufserfahrung', 3], ['Je hebt 3 tot 5 jaar ervaring', 3], ['2-3 anni di esperienza', 2], ['da 2 a 4 anni di esperienza', 2]])
    assert.equal(yearsRequiredOf(text), n, text);
  assert.equal(workModeOf({ place: 'Munich, Germany', text: 'This role is fully on-site in Munich. You have experience with hybrid and multi-cloud environments.' }), 'onsite');
  assert.equal(workModeOf({ text: 'This is a fully remote role. You will organise virtual and hybrid events.' }), 'remote');
  assert.equal(workModeOf({ text: 'Experience building hybrid mobile apps with React Native.' }), null);
  assert.equal(workModeOf({ text: 'Wir entwickeln Antriebe für Hybrid- und Elektrofahrzeuge.' }), null);
  assert.equal(workModeOf({ text: 'Die Stelle ist 100% vor Ort.' }), 'onsite');
  assert.equal(workModeOf({ text: 'Hybrid working: 2 days in the office.' }), 'hybrid');
  assert.equal(seniorityOf({ title: 'Pflichtpraktikum im internationalen Personalwesen' })?.level, 'Intern');
});

test('places, round three: Italian provinces, the first of several countries, "Remote" glued to a country', () => {
  const cases = {
    'Milano, MI': 'IT', 'Milano (MI)': 'IT', 'Torino (TO)': 'IT', 'Bologna (BO)': 'IT', 'Firenze (FI)': 'IT', 'Genova, GE': 'IT', 'Cagliari, CA': 'IT',
    'Venice, CA': 'US', 'Milan, MI': 'US', 'Rome, GA': 'US',
    'Berlin, Germany; London, United Kingdom - Deliveroo': 'DE', 'Berlin, Germany or London, UK': 'DE', 'Remote, Canada or Remote, US': 'CA',
    'Dublin, Ireland or United Kingdom, Remote': 'IE', 'Birmingham, United Kingdom; Bristol, United Kingdom; Dublin, Ireland and 4 more': 'GB',
    'Remote Ireland': 'IE', 'Republic of Ireland (Remote)': 'IE', 'US-Remote': 'US', 'Remote-USA': 'US', 'Remote in the US': 'US', 'UK Remote': 'GB',
    'US-San Francisco': 'US', 'Berlin or Remote': 'DE', 'Sarajevo, Bosnien und Herzegowina': 'BA',
  };
  for (const [place, code] of Object.entries(cases)) assert.equal(countryCodeOf(place), code, place);
});

test('places, round three (2): Greenhouse’s own location line, "UK/Ireland", "London UK", ISO-3 codes, LinkedIn areas', () => {
  const read = (og, url = 'https://job-boards.greenhouse.io/acme/jobs/1') =>
    readPosting({ url, meta: { title: 'Job Application for Data Engineer at Acme', ogTitle: 'Data Engineer', ogDescription: og }, today: TODAY });
  assert.equal(read('Leipzig').location, 'Leipzig', 'a city not on the list, on Greenhouse');
  assert.deepEqual([read('Berlin; Leipzig').location, read('Berlin; Leipzig').countryCode], ['Berlin or Leipzig', 'DE']);
  assert.deepEqual([read('Washington, D.C.').location, read('Washington, D.C.').countryCode], ['Washington, D.C.', 'US']);
  assert.equal(read('At Acme we build tools. Join us.').location, '', 'a sentence is not a place');
  assert.equal(read('Leipzig', 'https://jobs.lever.co/acme/1').location, '', 'elsewhere an unknown word is not taken as a place');
  const cases = {
    'London, UK / Dublin, Ireland': 'GB', 'UK/Ireland': 'GB', 'US / Canada': 'US', 'US, Canada': 'US', 'New York, US, Canada, Remote': 'US',
    'Berlin Germany': 'DE', 'London UK': 'GB', 'Milan Italy': 'IT', 'Remote DEU': 'DE', 'Remote ITA': 'IT',
    'Greater Munich Metropolitan Area': 'DE', 'Amsterdam Area': 'NL', 'Washington D.C.': 'US', 'New Mexico': 'US', 'Frankfurt/Main': 'DE',
  };
  for (const [place, code] of Object.entries(cases)) assert.equal(countryCodeOf(place), code, place);
});
