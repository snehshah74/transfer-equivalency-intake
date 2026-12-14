'use strict';
// Checks for the intake logic. No model involved.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const D = require('../lib/domain'); const S = require('../lib/sample');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const ctx = () => D.prepare({}).ctx;
const R = D.base(ctx()), K = D.build(ctx(), {}, 'rules'), P = D.build(ctx(), D.keywordReading(ctx()), 'rules');
const held = (r, src) => r.held.find(h => h.source.startsWith(src));

t('the sample loads: 38 rows, 34 catalog courses, 18 agreement lines, 24 demand courses', () => { const c = ctx(); assert.equal(c.rows.length, 38); assert.equal(c.catalog.size, 34); assert.equal(c.lines.length, 18); assert.equal(c.demand.length, 24); assert.equal(c.partner, 'Cedar Ridge Community College'); assert.equal(c.isSample, true); });
t('pasting the sample back counts as the sample, Windows line endings too', () => assert.equal(D.prepare({ equivalencies: S.EQUIV.replace(/\n/g, '\r\n'), catalog: S.CATALOG, agreement: S.AGREEMENT, demand: S.DEMAND }).ctx.isSample, true));
t('demo files match the built-in sample', () => { const rd = f => fs.readFileSync(path.join(__dirname, '../demo', f), 'utf8'); assert.equal(rd('equivalencies.csv'), S.EQUIV); assert.equal(rd('catalog.csv'), S.CATALOG); assert.equal(rd('agreement.txt'), S.AGREEMENT); assert.equal(rd('prospect-demand.csv'), S.DEMAND); });
t('course codes are cleaned up whatever the spelling', () => { assert.equal(D.normCode('engl1302'), 'ENGL 1302'); assert.equal(D.normCode('ENGL-1302'), 'ENGL 1302'); assert.equal(D.normCode('Eng 2xx'), 'ENG 2XX'); assert.equal(D.normCode('see dept'), null); assert.equal(D.normCode('Intro to Sociology'), null); });
t('codes on an agreement line are found, and term names are not', () => assert.deepEqual(D.codesIn('HIST 1301 and HIST 1302 transfer as HIST 111 and HIST 112 under the 2025 catalog, Fall 2025.'), ['HIST 1301', 'HIST 1302', 'HIST 111', 'HIST 112']));
t('title match spells out abbreviations and ignores lecture and lab', () => { assert.equal(D.similarity('United States History II', 'American History II'), 1); assert.equal(D.similarity('General Chemistry I (lecture)', 'General Chemistry I'), 1); assert.ok(D.similarity('History I', 'History II') < 1); });

t('table checks: retired, missing, unreadable, expired, shortfall, conflict and duplicate', () => {
  const rows = D.checkRows(ctx()), by = r => rows.find(x => x.row === r);
  assert.equal(by(11).issues[0].type, 'retired target'); assert.equal(by(11).issues[0].successor, 'HIST 111');
  assert.equal(by(21).issues[0].type, 'missing target'); assert.equal(by(24).issues[0].type, 'unreadable code');
  assert.equal(by(20).issues[0].type, 'expired'); assert.equal(by(28).issues[0].type, 'credit shortfall');
  assert.deepEqual([by(14).status, by(15).status], ['held', 'held']); assert.equal(by(14).issues[0].type, 'conflict');
  assert.equal(by(4).status, 'merged'); assert.equal(by(4).dup_of, 3); assert.equal(by(37).issues[0].type, 'retired target'); });

t('the hook: as is 66% answered with a third pointing at retired or conflicting rules; checks only 44%; agent 85%; approvals 98%', () => {
  assert.deepEqual([R.coverage.total, R.coverage.as_is_pct, R.coverage.wrong_pct], [530, 66, 32]);
  assert.equal(K.coverage.after_pct, 44); assert.equal(R.coverage.after_pct, 85); assert.equal(R.coverage.approved_pct, 98); assert.equal(P.coverage.after_pct, 70); });
t('sample: 38 rules load, 11 from the agreement, 6 held', () => { assert.deepEqual([R.counts.load, R.counts.from_agreement, R.counts.held, R.counts.superseded, R.counts.merged], [38, 11, 6, 5, 1]); });
t('a combined lecture and lab rule loads as one rule that needs both', () => { const e = R.load.find(x => x.target === 'CHEM 131' && x.inst.startsWith('Cedar')); assert.deepEqual(e.sources, ['CHEM 1311', 'CHEM 1111']); assert.equal(e.all_required, true); assert.equal(e.credits, 4); });
t('the agreement replaces retired targets, settles the conflict and changes a grade, each with its line', () => {
  const txt = R.changes.map(c => c.text).join(' | ');
  assert.match(txt, /Row 11 moves HIST 1301 from HIST 110 \(retired\) to HIST 111/); assert.match(txt, /Drops row 15 \(PSYC 2301 to SOC 101\); line 15 keeps PSY 101/); assert.match(txt, /MATH 1342 from C to D/);
  assert.equal(R.load.find(e => e.sources[0] === 'MATH 1342').min_grade, 'D'); assert.equal(R.load.filter(e => e.sources[0] === 'PSYC 2301' && e.inst.startsWith('Cedar')).length, 1); });
t('agreement rules carry the agreement dates and default grade', () => { const e = R.load.find(x => x.sources[0] === 'BIOL 2401'); assert.deepEqual([e.from, e.to, e.min_grade], ['2025-08-01', '2028-08-31', 'C']); });
t('a rule whose target is not in the catalog is held, not loaded', () => { const h = held(R, 'ENGL 2322'); assert.equal(h.type, 'not in catalog'); assert.ok(!R.load.some(e => e.target === 'LIT 210')); });
t('rows the agreement does not touch stay held: AP US History still points at a retired course', () => { assert.equal(held(R, 'AP United States History').type, 'retired target'); assert.ok(R.questions.some(q => /AP United States History \(score 3\) maps to HIST 110.*HIST 111 American History I/.test(q.question))); });
t('every loaded target is an active catalog course', () => { const c = ctx(); for (const e of R.load) assert.ok(c.catalog.get(e.target).active, e.target); });
t('gaps are ranked by prospect questions and proposals get a code-run title score', () => { assert.equal(R.gaps[0].source, 'BCIS 1305'); assert.equal(R.gaps[0].proposal.course, 'BUS 150'); assert.equal(R.gaps[0].proposal.score, 1);
  const k = R.gaps.find(g => g.source === 'KINE 1164'); assert.equal(k.proposal.score, 0.5); assert.ok(!R.gaps.find(g => g.source === 'MATH 1316').candidate); });
t('questions name the row, the course and the closest fix', () => { const qs = R.questions.map(q => q.question).join('\n'); assert.match(qs, /Row 21: PHIL 1301 .* "see dept" .* PHIL 110 Introduction to Philosophy is the closest title/); assert.match(qs, /1-credit shortfall/); assert.match(qs, /ended on 2024-05-31/); assert.match(qs, /Line 8 says CHEM 1311 or CHEM 1111 taken alone/); });

t('pattern reading: one source and one target per clause; lines with more become questions', () => { const k = D.keywordReading(ctx()); assert.ok(k.rules.some(r => r.line === 11 && r.target === 'SPAN 102')); assert.ok(!k.rules.some(r => r.line === 16 || r.line === 8)); assert.deepEqual(k.default_min_grade, { grade: 'C', line: 4 });
  assert.ok(P.questions.some(q => /^Line 16 names HIST 1301, HIST 1302, HIST 111, HIST 112/.test(q.question))); });
t('a rule citing a line that does not name its courses is rejected', () => { const r = D.build(ctx(), { rules: [{ line: 6, sources: ['BIOL 2403'], target: 'BIO 231' }, { line: 99, sources: ['BIOL 2401'], target: 'BIO 231' }, { line: 6, sources: ['BIOL 2401'], target: 'BIO 231', min_grade: 'D' }] }, 'x');
  assert.equal(r.rejected.length, 3); assert.match(r.rejected[0].why, /BIOL 2403 is not written on line 6/); assert.match(r.rejected[1].why, /Line 99 is not in the agreement/); assert.match(r.rejected[2].why, /not written on line 6/);
  assert.equal(r.load.find(e => e.sources[0] === 'BIOL 2401').min_grade, ''); });
t('dates and grades must be written on the cited line', () => { const r = D.build(ctx(), { agreement_dates: { from: '2024-08-01', to: '2028-08-31', line: 2 }, default_min_grade: { grade: 'B', line: 4 } }, 'x'); assert.equal(r.rejected.length, 2); assert.equal(r.agreement.dates, null); });
t('a gap proposal must be a real gap and an active course', () => { const r = D.build(ctx(), Object.assign({}, S.READING, { gap_proposals: [{ source: 'BCIS 1305', target: 'NURS 101', reason: 'x' }, { source: 'ENGL 1301', target: 'ENG 101', reason: 'x' }, { source: 'PHIL 1301', target: 'HIST 110', reason: 'x' }] }), 'x');
  assert.equal(r.rejected.length, 3); assert.equal(r.counts.proposals, 0); });
t('a conflict nobody settles becomes one question', () => { const r = D.base(D.prepare({ equivalencies: 'source_institution,source_course,target_course\nX College,PSYC 2301,PSY 101\nX College,PSYC 2301,SOC 101\n', catalog: 'course,title\nPSY 101,Psych\nSOC 101,Soc\n' }).ctx);
  assert.equal(r.counts.load, 0); assert.equal(r.questions.length, 1); assert.match(r.questions[0].question, /Rows 2 and 3: PSYC 2301 from X College maps to more than one course \(PSY 101 and SOC 101\)/); });
t('an agreement that names no sending school from the table attaches no rules, and says why', () => { const r = D.base(D.prepare({ equivalencies: 'institution,course,equivalent\nA College,ENGL 1301,ENG 101\n', catalog: 'course\nENG 101\n', agreement: 'Agreement with B College\nENGL 1302 transfers as ENG 101.' }).ctx);
  assert.equal(r.counts.from_agreement, 0); assert.ok(r.warnings.some(w => /does not name any sending school/.test(w))); assert.ok(r.rejected.some(x => /sending school is not known/.test(x.why))); });
t('missing or unreadable files get a plain error', () => { assert.match(D.prepare({ equivalencies: 'a,b\n1,2' }).error, /catalog/); assert.match(D.prepare({ catalog: 'course\nENG 101', equivalencies: 'foo,bar\n1,2' }).error, /source course column/); });
t('the load file CSV has one row per rule and quotes commas', () => { const c = D.loadCSV(R).trim().split('\n'); assert.equal(c.length, R.load.length + 1); assert.ok(c[0].startsWith('source_institution,source_courses,all_required')); assert.ok(D.gapsCSV(R).includes('"Same title. The table has ""see dept"" here, so the department never answered."')); });
t('the built page bundles the same checks', () => { const h = fs.readFileSync(path.join(__dirname, '../docs/index.html'), 'utf8'); assert.ok(h.includes('function checkRows') && !h.includes('/*BUNDLE*/')); });
console.log(n + ' intake tests passed');
