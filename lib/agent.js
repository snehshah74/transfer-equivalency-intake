'use strict';
// The agent reads the articulation agreement and turns its prose into transfer rules, then proposes catalog matches
// for the courses prospects ask about that still have no rule. Code checks the table, runs every number and decides
// what loads. The agent calls check_plan, fixes what was rejected, then submits. The server rebuilds the result from
// the submission through build(), so a rule citing a line that does not say it, a course that is not in the
// catalog, or a grade the agreement never names never reaches the load file.
const { makeClient } = require('./llm'); const D = require('./domain');

const RULE = { type: 'object', properties: { line: { type: 'integer', description: 'The agreement line that states the rule' }, sources: { type: 'array', items: { type: 'string' }, description: 'Sending school course codes, as written on the line. More than one only when the line says they must all be taken (for example a lecture and its lab).' }, target: { type: 'string', description: 'The receiving course code, as written on the line' }, min_grade: { type: 'string', description: 'Only if the line itself names a grade' } }, required: ['line', 'sources', 'target'] };
const PROPOSAL = { type: 'object', properties: { institution: { type: 'string' }, source: { type: 'string', description: 'A gap course from check_plan' }, target: { type: 'string', description: 'An active catalog course' }, reason: { type: 'string', description: 'One plain sentence' } }, required: ['source', 'target', 'reason'] };
const PLAN = { rules: { type: 'array', items: RULE },
  agreement_dates: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' }, line: { type: 'integer' } } },
  default_min_grade: { type: 'object', properties: { grade: { type: 'string' }, line: { type: 'integer' } } },
  partner: { type: 'object', properties: { name: { type: 'string' }, line: { type: 'integer' } }, description: 'Only if get_overview says the sending school is unknown' },
  gap_proposals: { type: 'array', items: PROPOSAL } };

const TOOLS = [
  { name: 'get_overview', description: 'What the college sent: the sending schools and their row counts, the agreement partner, the code-run problems found in the equivalency table, catalog size, agreement length and prospect demand.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_agreement', description: 'The articulation agreement, one numbered line each, with the course codes the code found on each line. Every rule you submit must cite one of these lines.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_table_issues', description: 'Every row of the equivalency table that code held back, merged or found in conflict, with the reason.', input_schema: { type: 'object', properties: {} } },
  { name: 'lookup_courses', description: 'Catalog lookup. Give "codes" to read courses by code (status, credits, what replaced a retired course), or "title" to get the five active courses whose titles match best, with a match score from 0 to 1.', input_schema: { type: 'object', properties: { codes: { type: 'array', items: { type: 'string' } }, title: { type: 'string' } } } },
  { name: 'check_plan', description: 'Runs every check with your draft. Returns the counts, prospect coverage as is and after, what changes in the table, held rules, the remaining gaps with the closest catalog title, what was rejected and why, and agreement lines nothing uses yet.', input_schema: { type: 'object', properties: PLAN } },
  { name: 'submit_plan', description: 'Submit once, at the end. Same fields as check_plan plus "questions" for the registrar and a one-sentence "summary".', input_schema: { type: 'object', properties: Object.assign({}, PLAN, {
    questions: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, line: { type: 'integer' } }, required: ['question'] } },
    summary: { type: 'string' } }) } },
];

const SYSTEM = `You help an implementation specialist onboard a college onto a transfer credit platform. The registrar sent the current equivalency table, the course catalog, an articulation agreement with one sending school, and a count of the courses prospects ask about. Code has already checked the table.

Your job:
- rules: every course equivalency the agreement states, citing the line. When a line says two courses must be taken together for one course, put both in sources. When one line states two separate rules, submit two rules with the same line.
- min_grade: only when the line itself names a grade. Use default_min_grade for the agreement's general grade rule.
- agreement_dates: the dates the agreement covers, if a line gives them. Use the first day of the starting term's month and the last day of the ending term's month (Fall starts in August, Summer ends in August).
- gap_proposals: for each gap check_plan lists, the active catalog course that best matches, with one plain reason. Use lookup_courses. Skip a gap when nothing fits; a registrar decides every proposal.
- questions: anything in the agreement that is ambiguous, conditional or not expressible as a rule, written for the registrar in one plain sentence.

Rules:
- Use course codes exactly as the agreement writes them. Never add a course, line, grade or date that the tools did not show you.
- Code decides what loads. A rule whose target is retired or missing from the catalog is held for the registrar; do not swap in another target yourself, ask instead.
- If a line could mean two things, take the more cautious reading and ask about it.
- Call check_plan before you submit, fix what it rejected, and look at the unused lines. Finish by calling submit_plan once.
- Plain language, no exclamation marks.`;

function runTool(name, input, ctx) {
  input = input || {};
  if (name === 'get_overview') {
    const rows = D.checkRows(ctx), by = {}, insts = {};
    rows.forEach(r => { insts[r.inst] = (insts[r.inst] || 0) + 1; r.issues.forEach(i => { by[i.type] = (by[i.type] || 0) + 1; }); if (r.status === 'merged') by.duplicate = (by.duplicate || 0) + 1; });
    return { partner: ctx.partner || 'unknown: the agreement does not name a sending school from the table', sending_schools: insts, table_rows: rows.length, problems_found: by, catalog_courses: ctx.catalog.size, retired_courses: [...ctx.catalog.values()].filter(c => !c.active).length,
      agreement_lines: ctx.lines.length, prospect_questions: ctx.demand.reduce((a, d) => a + d.questions, 0), demand_courses: ctx.demand.length, as_of: ctx.asOf };
  }
  if (name === 'get_agreement') return { partner: ctx.partner, lines: ctx.lines.map(l => ({ line: l.line, text: l.text, codes: l.codes })) };
  if (name === 'get_table_issues') return { rows: D.checkRows(ctx).filter(r => r.status !== 'ready').slice(0, 120).map(r => ({ row: r.row, institution: r.inst, source: D.label(r), target: r.target || r.target_raw, status: r.status, issues: r.issues.map(i => i.type + ': ' + i.text), duplicate_of: r.dup_of })) };
  if (name === 'lookup_courses') {
    const out = {};
    if (Array.isArray(input.codes)) out.courses = input.codes.slice(0, 30).map(c => { const k = D.normCode(c), x = k && ctx.catalog.get(k); return x ? { course: x.course, title: x.title, credits: x.credits, status: x.active ? 'active' : 'retired', replaced_by: x.replaced_by } : { course: String(c).slice(0, 20), status: 'not in catalog' }; });
    if (input.title) out.matches = D.bestMatch(ctx, String(input.title).slice(0, 120), 5);
    return Object.keys(out).length ? out : { error: 'Give codes or a title.' };
  }
  if (name === 'check_plan') {
    const o = D.build(ctx, input, 'check');
    return { counts: o.counts, coverage: o.coverage, changes: o.changes.map(c => c.text), held: o.held.map(h => h.origin + ': ' + h.source + ' to ' + h.target + ' (' + h.type + ')'),
      gaps: o.gaps.map(g => ({ institution: g.inst, source: g.source, title: g.title, questions: g.questions, held: g.held || undefined, closest_title: g.candidate ? g.candidate.course + ' ' + g.candidate.title + ' (' + g.candidate.score + ')' : undefined, proposed: g.proposal ? g.proposal.course : undefined })),
      rejected: o.rejected, unused_lines: o.questions.filter(q => q.from === 'unused').map(q => q.ref) };
  }
  return { error: 'Unknown tool.' };
}
const describe = (n, i, o) => o && o.error ? n + ': ' + o.error
  : n === 'get_overview' ? 'Read the overview: ' + o.table_rows + ' table rows, ' + o.catalog_courses + ' catalog courses, ' + o.agreement_lines + ' agreement lines'
  : n === 'get_agreement' ? 'Read the agreement: ' + o.lines.length + ' lines, ' + o.lines.filter(l => l.codes.length).length + ' with course codes'
  : n === 'get_table_issues' ? 'Read ' + o.rows.length + ' table rows the checks flagged'
  : n === 'lookup_courses' ? 'Looked up ' + (o.courses ? o.courses.length + ' courses' : '') + (o.courses && o.matches ? ' and ' : '') + (o.matches ? 'title matches for "' + String(i.title).slice(0, 40) + '"' : '')
  : n === 'check_plan' ? 'Checked a plan: ' + o.counts.load + ' rules load, ' + o.counts.held + ' held, ' + o.coverage.after_pct + '% of prospect questions answered, ' + o.rejected.length + ' rejected, ' + o.unused_lines.length + ' lines unused' : n;

async function runAgent(o) {
  const ctx = o.ctx, client = o.client || makeClient(o.llm, { fetchImpl: o.fetchImpl, sleep: o.sleep }), maxTurns = o.maxTurns || 14;
  client.start(SYSTEM, TOOLS, 'New college: ' + ctx.rows.length + ' equivalency rows, ' + ctx.catalog.size + ' catalog courses, ' + ctx.lines.length + ' agreement lines, ' + ctx.demand.length + ' demand courses.\n\nRead the overview and the agreement, look up what you need, check your plan, then submit it.');
  const trace = [], usage = { input: 0, output: 0 }; let sub = null;
  for (let t = 0; t < maxTurns && !sub; t++) {
    if (t === maxTurns - 2) client.nudge('You are almost out of turns. Call submit_plan now with your best plan.');
    const x = await client.step(); usage.input += x.usage.input; usage.output += x.usage.output;
    if (!x.calls.length) { client.nudge('Call a tool. When you are done, call submit_plan.'); continue; }
    const results = [];
    for (const c of x.calls) {
      if (c.name === 'submit_plan') { sub = c.input || {}; trace.push({ tool: 'submit_plan', note: 'Plan submitted' }); results.push({ id: c.id, content: 'Received.' }); continue; }
      const out = runTool(c.name, c.input || {}, ctx); trace.push({ tool: c.name, note: describe(c.name, c.input || {}, out) }); results.push({ id: c.id, content: JSON.stringify(out).slice(0, 14000) });
    }
    client.addResults(results);
  }
  if (!sub) { const b = D.build(ctx, D.keywordReading(ctx), 'rules'); b.note = 'The agent did not finish, so the agreement was read with simple patterns instead.'; return { result: b, trace, usage }; }
  return { result: D.build(ctx, sub, 'agent'), trace, usage, model: client.label };
}

module.exports = { TOOLS, SYSTEM, runTool, runAgent };
