'use strict';
// Scripted stand-in for an OpenAI-compatible chat API, for tests. Not a real model.
// It reads the overview and agreement, looks up a course, checks a plan that adds a rule citing a line that does not
// name its course, a grade the line does not give, and a gap proposal to a course that is not in the catalog, then
// submits that plan. The server must drop all three and keep the rest.
const S = require('../lib/sample');
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const plan = Object.assign({}, S.READING, {
  rules: S.READING.rules.concat([{ line: 6, sources: ['BIOL 2403'], target: 'BIO 231' }, { line: 7, sources: ['BIOL 2402'], target: 'BIO 232', min_grade: 'D' }]),
  gap_proposals: S.READING.gap_proposals.concat([{ institution: 'Cedar Ridge Community College', source: 'ENGL 2322', target: 'LIT 210', reason: 'The agreement says so.' }]),
});
const steps = [[call('a1', 'get_overview', {}), call('a2', 'get_agreement', {})], [call('a3', 'lookup_courses', { codes: ['LIT 210', 'HIST 110'], title: 'Business Computer Applications' })], [call('a4', 'check_plan', plan)], [call('a5', 'submit_plan', plan)]];
function fetchImpl() {
  return async (url, o) => {
    const m = JSON.parse(o.body), nt = m.messages.filter(x => x.role === 'assistant').length;
    return { ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: steps[Math.min(nt, steps.length - 1)] } }], usage: { prompt_tokens: 50, completion_tokens: 20 } }) };
  };
}
module.exports = { fetchImpl, plan };
