# Equivalency intake

An onboarding agent for a transfer credit platform. It covers the step before the platform can answer "will my credits transfer?" for a new college: turning whatever the registrar sends into one clean set of equivalency rules, and saying what still needs a person.

The college sends four things:

- **The equivalency table:** its current transfer rules, exported from the SIS as a CSV. AP, CLEP and IB rows use the exam name as the course and the score as the grade.
- **The course catalog:** course, title, credits, status, and what replaced a retired course.
- **An articulation agreement** with one sending school, pasted as text.
- **The courses prospects ask about** (optional): sending school, course and how many times it came up.

You get back:

- **A load file** (CSV): one rule per row, with the minimum grade, the dates, whether a lecture and lab must both be taken, and where each rule came from.
- **What is held for the registrar,** and why: a retired target, a target that is not in the catalog, a blank or "see dept" target, a row with no course code, an expired rule, a credit shortfall, or two rows that map the same course to different places.
- **What the agreement changes** in the current table, each change citing its line.
- **A gap report:** the courses prospects ask about that still have no rule, most asked first, with a proposed match for each (CSV).
- **Questions for the registrar,** one per decision, naming the row and the closest fix.

## How the agent works

Code runs every check and every number. The model does the part that needs reading:

1. `get_overview`, `get_agreement` and `get_table_issues` show what was sent, the agreement as numbered lines with the course codes found on each, and every row the checks flagged.
2. The agent turns the agreement's prose into rules: "CHEM 1311 and CHEM 1111 taken together transfer as CHEM 131" becomes one rule that needs both courses; "with a grade of D or better" sets that rule's grade; "PSYC 2301 transfers as PSY 101 only" settles a conflict in the table.
3. `lookup_courses` reads the catalog by code or by title, and the agent proposes a match for each gap.
4. `check_plan` runs everything on its draft and returns what was rejected. The agent fixes the draft and calls `submit_plan`.

The server rebuilds the result from the submission. A rule has to cite a line that names every course in it; a grade or a date has to be written on the line it cites; a target that is retired or missing from the catalog is held, never swapped; a gap proposal has to be an active course, and its title match is scored in code. The model cannot change what loads or any number.

## Try it

The demo college is made up: Brazos Plains University, 38 table rows from two community colleges plus AP and CLEP, a 34-course catalog, an 18-line agreement and 530 prospect questions. Files are in `demo/`, and the page loads them by default.

```
npm test        # 41 tests, no model needed
npm start       # http://localhost:3000
```

Sample result, as a share of prospects' course questions that get an instant answer:

| Step | Answered |
| --- | --- |
| Load the table as it is | 66%, and a third of those answers point at a retired course or a conflicting rule |
| Code checks only | 44%, all correct, because the bad rows are held |
| With the agent reading the agreement | 85%, all pointing at active courses |
| If the registrar approves the 6 proposed matches | 98% |

The agreement adds Anatomy and Physiology I and II (66 prospect questions between them), the chemistry lecture and lab pairs, Sociology and Spanish; moves Cedar Ridge's two history courses off retired targets; and settles the PSYC 2301 rule that the table maps to both Psychology and Sociology. Its line on British Literature points at LIT 210, which is not in the catalog, so that rule is held and asked about.

With no model key the page still works: the sample shows a stored reading of its agreement, and other input gets a pattern reading that only takes lines with one source and one target.

## Deploy on Cloudflare

```
npm run build
npx wrangler secret put GEMINI_API_KEY     # or GROQ_API_KEY; both have free tiers
npx wrangler secret put ACCESS_CODE        # optional, gates agent runs
npx wrangler deploy
```

Optional: `LLM_PROVIDER` and `LLM_MODEL` to pick a model, `ALLOWED_ORIGIN`, `RUNS_PER_HOUR` (default 12 per address). Keys live only in Cloudflare secrets or a local `.env`, never in the repo. The page in `docs/` also runs on GitHub Pages; set `apiBase` in `docs/config.js` to the Worker's address for the agent.

## Limits

- One agreement, with one sending school, per run. Agreements as scanned PDFs need their text extracted first.
- Each rule has one target course. A rule that grants two receiving courses, or a range of AP scores to different courses, is asked about rather than loaded.
- The load file is a neutral CSV. Mapping it to a particular SIS's transfer tables is the next step and is not built.
- It drafts the registrar's review. It does not connect to anyone's systems.
