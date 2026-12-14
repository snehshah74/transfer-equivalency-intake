'use strict';
// Equivalency intake: the step where a registrar's transfer files become one clean load file.
// A college sends its current equivalency table (an SIS export), its course catalog, an articulation agreement and,
// if it has one, a count of the courses prospects ask about. This file does every check and every number:
// course codes, retired and missing targets, conflicts, duplicates, expired rules, credit shortfalls, what the
// agreement changes, and how many prospect questions get an instant answer before and after.
// The model only reads the agreement's prose into rules and proposes matches for gaps; nothing it says reaches the
// result without passing validate().

const S = require('./sample');
const MAX = { rows: 5000, catalog: 5000, lines: 400, demand: 5000 };

const clean = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n || 120);
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s]/g, '')); return isFinite(n) ? n : null; };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const isExam = inst => /^(AP|CLEP|IB|DSST|College Board|International Baccalaureate)\b/i.test(clean(inst));
const instKey = s => clean(s, 120).toLowerCase();

function splitCSV(text) {
  text = String(text || '').replace(/^﻿/, ''); const first = text.split(/\r?\n/)[0] || '';
  const cnt = c => first.split(c).length - 1; const d = [',', '\t', '|', ';'].sort((a, b) => cnt(b) - cnt(a))[0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === undefined) { row.push(cur); if (row.some(x => x.trim())) rows.push(row); break; }
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === d) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  return rows;
}
// Finds a column by any of its usual names.
function columns(header, spec) {
  const h = header.map(x => clean(x).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  const out = {}; for (const [k, names] of Object.entries(spec)) out[k] = h.findIndex(x => names.includes(x)); return out;
}
const cell = (r, i) => i >= 0 ? clean(r[i], 160) : '';

// "engl1302", "ENGL-1302", "Engl 1302" all become "ENGL 1302". Elective codes like "ENG 2XX" are kept.
function normCode(s) {
  const t = clean(s, 40).toUpperCase().replace(/[\s\-_.\/]+/g, '');
  const m = t.match(/^([A-Z]{2,5})(\d{3,4}[A-Z]?|\dXX)$/); return m ? m[1] + ' ' + m[2] : null;
}
// Every course code written in a piece of text, in order, normalized.
function codesIn(text) {
  const out = []; const re = /\b([A-Z]{2,5})[\s-]?(\d{3,4}[A-Z]?|\dXX)\b/g; let m;
  while ((m = re.exec(String(text || '')))) { const c = m[1] + ' ' + m[2]; if (!out.includes(c)) out.push(c); }
  return out;
}
// Title similarity for gap candidates: shared words over all words, after common abbreviations are spelled out.
const SYN = { us: 'american', 'u.s.': 'american', united: 'american', states: 'american', intro: 'introduction', fund: 'fundamentals', gen: 'general', i: '1', ii: '2', iii: '3', iv: '4', prin: 'principles' };
const STOP = new Set(['and', 'of', 'the', 'to', 'for', 'in', 'a', 'an', 'with', 'lecture', 'lab', 'laboratory']);
const words = t => new Set(String(t || '').toLowerCase().replace(/[^a-z0-9. ]+/g, ' ').split(/\s+/).map(w => SYN[w] || w.replace(/\.$/, '')).filter(w => w && !STOP.has(w)));
function similarity(a, b) { const x = words(a), y = words(b); if (!x.size || !y.size) return 0; let s = 0; x.forEach(w => { if (y.has(w)) s++; }); return Math.round(s / (x.size + y.size - s) * 100) / 100; }

// Reads the four inputs. All empty means the built-in sample.
function prepare(body) {
  body = body || {}; const nl = s => String(s || '').replace(/\r\n?/g, '\n').trim();
  const blank = !nl(body.equivalencies) && !nl(body.catalog) && !nl(body.agreement) && !nl(body.demand);
  const inp = blank ? { equivalencies: S.EQUIV, catalog: S.CATALOG, agreement: S.AGREEMENT, demand: S.DEMAND } : body;
  const isSample = blank || (nl(inp.equivalencies) === nl(S.EQUIV) && nl(inp.catalog) === nl(S.CATALOG) && nl(inp.agreement) === nl(S.AGREEMENT) && nl(inp.demand) === nl(S.DEMAND));
  const warnings = [];

  const cr = splitCSV(inp.catalog);
  if (cr.length < 2) return { error: 'Add the course catalog: a CSV with at least a "course" column and one course per row.' };
  const cc = columns(cr[0], { course: ['course', 'course_code', 'code', 'course_number', 'number'], title: ['title', 'course_title', 'name'], credits: ['credits', 'credit_hours', 'hours', 'units'], status: ['status', 'active'], replaced_by: ['replaced_by', 'successor', 'replacement', 'new_course'] });
  if (cc.course < 0) return { error: 'The catalog needs a "course" column.' };
  if (cr.length - 1 > MAX.catalog) return { error: 'The catalog has more than ' + MAX.catalog + ' courses. Send one department or level at a time.' };
  const catalog = new Map();
  cr.slice(1).forEach(r => { const code = normCode(cell(r, cc.course)); if (!code) return;
    const st = cell(r, cc.status).toLowerCase();
    catalog.set(code, { course: code, title: cell(r, cc.title), credits: num(cell(r, cc.credits)), active: !/inactive|retired|deleted|discontinued|^no$|^false$|^n$/.test(st), replaced_by: normCode(cell(r, cc.replaced_by)) }); });
  if (!catalog.size) return { error: 'No course codes could be read from the catalog. Codes look like "ENG 101".' };

  const er = splitCSV(inp.equivalencies);
  if (er.length < 2) return { error: 'Add the equivalency table: a CSV export with one transfer rule per row.' };
  const ec = columns(er[0], { inst: ['source_institution', 'institution', 'school', 'transfer_institution', 'sending_institution', 'college'], source: ['source_course', 'transfer_course', 'external_course', 'course', 'sending_course'], title: ['source_title', 'transfer_title', 'title', 'course_title'], credits: ['source_credits', 'transfer_credits', 'credits', 'hours'], target: ['target_course', 'equivalent', 'equivalent_course', 'target', 'internal_course', 'receiving_course'], grade: ['min_grade', 'minimum_grade', 'grade', 'min_score', 'score'], from: ['effective_from', 'start', 'start_date', 'from', 'effective'], to: ['effective_to', 'end', 'end_date', 'to', 'expires'], notes: ['notes', 'note', 'comments', 'comment'] });
  if (ec.source < 0 || ec.target < 0) return { error: 'The equivalency table needs a source course column (like "source_course") and a target column (like "target_course").' };
  if (er.length - 1 > MAX.rows) return { error: 'The equivalency table has more than ' + MAX.rows + ' rows. Send one sending school at a time.' };
  const rows = er.slice(1).map((r, i) => {
    const inst = cell(r, ec.inst) || 'Unknown institution', exam = isExam(inst), raw = cell(r, ec.source), tRaw = cell(r, ec.target);
    const date = k => { const v = cell(r, ec[k]); if (v && !isDate(v)) warnings.push('Row ' + (i + 2) + ': "' + v + '" is not a date (YYYY-MM-DD), so it was ignored.'); return isDate(v) ? v : ''; };
    return { row: i + 2, inst, ik: instKey(inst), exam, raw, source: exam ? clean(raw, 80) : normCode(raw), title: cell(r, ec.title), credits: num(cell(r, ec.credits)), target_raw: tRaw, target: normCode(tRaw), grade: cell(r, ec.grade).toUpperCase(), from: date('from'), to: date('to'), notes: cell(r, ec.notes) };
  });

  const lines = nl(inp.agreement).split('\n').map(x => clean(x, 400)).filter(Boolean).slice(0, MAX.lines).map((text, i) => ({ line: i + 1, text, codes: codesIn(text) }));
  // The agreement partner is the sending school named near the top of the agreement.
  const names = [...new Set(rows.filter(r => !r.exam).map(r => r.inst))];
  const head = lines.slice(0, 5).map(l => l.text.toLowerCase()).join(' ');
  const partner = names.filter(n => head.includes(n.toLowerCase())).sort((a, b) => b.length - a.length)[0] || null;
  if (lines.length && !partner) warnings.push('The agreement does not name any sending school from the table in its first lines, so its rules cannot be attached to one.');

  const demand = [];
  const dr = splitCSV(inp.demand);
  if (dr.length > 1) {
    const dc = columns(dr[0], { inst: ['source_institution', 'institution', 'school', 'college'], source: ['source_course', 'course', 'transfer_course'], title: ['source_title', 'title', 'course_title'], n: ['questions', 'count', 'inquiries', 'requests', 'n'] });
    if (dc.source >= 0) dr.slice(1, MAX.demand + 1).forEach(r => { const inst = cell(r, dc.inst) || 'Unknown institution', exam = isExam(inst), src = exam ? cell(r, dc.source) : normCode(cell(r, dc.source)), n = num(cell(r, dc.n));
      if (src && n > 0) demand.push({ inst, ik: instKey(inst), exam, source: src, title: cell(r, dc.title), questions: Math.round(n) }); });
    else warnings.push('The demand file needs a "source_course" column, so it was ignored.');
  }
  const asOf = isDate(body.as_of) ? body.as_of : isSample ? S.AS_OF : new Date().toISOString().slice(0, 10);
  return { ctx: { rows, catalog, lines, partner, demand, asOf, isSample, warnings } };
}

const label = r => r.exam ? r.inst + ' ' + r.source + (r.grade ? ' (score ' + r.grade + ')' : '') : (r.source ? r.source + (r.title ? ' ' + r.title : '') : '"' + r.raw + '"' + (r.title && r.title !== r.raw ? ' (' + r.title + ')' : ''));
const courseText = (ctx, c) => { const k = ctx.catalog.get(c); return k ? c + ' ' + k.title : c; };
function bestMatch(ctx, title, n) {
  return [...ctx.catalog.values()].filter(c => c.active).map(c => ({ course: c.course, title: c.title, credits: c.credits, score: similarity(title, c.title) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.course.localeCompare(b.course)).slice(0, n || 1);
}

// Code checks on every row of the table, before any agreement rule is applied.
function checkRows(ctx) {
  const out = ctx.rows.map(r => {
    const issues = [], cat = r.target && ctx.catalog.get(r.target);
    if (!r.source) issues.push({ type: 'unreadable code', text: '"' + r.raw + '" is not a course code.' });
    if (!r.target) issues.push({ type: 'missing target', text: r.target_raw ? 'The target is "' + r.target_raw + '", not a course.' : 'The target is blank.' });
    else if (!cat) issues.push({ type: 'not in catalog', text: r.target + ' is not in the catalog.' });
    else if (!cat.active) issues.push({ type: 'retired target', text: r.target + ' is retired' + (cat.replaced_by ? '; the catalog says ' + cat.replaced_by + ' replaced it.' : '.'), successor: cat.replaced_by });
    if (r.to && r.to < ctx.asOf) issues.push({ type: 'expired', text: 'The rule ended on ' + r.to + '.' });
    if (cat && cat.credits != null && r.credits != null && r.credits < cat.credits) issues.push({ type: 'credit shortfall', text: r.credits + ' credits in, ' + cat.credits + ' credits out.' });
    return Object.assign({}, r, { issues, status: issues.length ? 'held' : 'ready' });
  });
  const seen = new Map();
  out.forEach(r => { if (!r.source || !r.target) return; const k = [r.ik, r.source, r.target, r.grade].join('|');
    if (seen.has(k)) { r.status = 'merged'; r.dup_of = seen.get(k); } else seen.set(k, r.row); });
  const groups = new Map();
  out.filter(r => r.status === 'ready').forEach(r => { const k = r.ik + '|' + r.source; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  groups.forEach(g => { const t = [...new Set(g.map(r => r.target))]; if (t.length > 1) g.forEach(r => { r.status = 'held'; r.issues.push({ type: 'conflict', text: 'Rows ' + g.map(x => x.row).join(' and ') + ' map ' + r.source + ' to ' + t.join(' and ') + '.', rows: g.map(x => x.row) }); }); });
  return out;
}

// Checks a draft from the agent (or the stored sample reading) against the inputs. Anything that names a line,
// course or date the inputs do not contain is rejected and listed.
function validateRules(ctx, d) {
  d = d || {}; const rejected = [], line = n => ctx.lines.find(l => l.line === +n), out = { rules: [], dates: null, grade: null, partner: ctx.partner, questions: [] };
  if (!out.partner && d.partner && d.partner.name) { const l = line(d.partner.line), nm = clean(d.partner.name, 120);
    if (l && l.text.toLowerCase().includes(nm.toLowerCase()) && ctx.rows.some(r => r.inst.toLowerCase() === nm.toLowerCase())) out.partner = ctx.rows.find(r => r.inst.toLowerCase() === nm.toLowerCase()).inst;
    else rejected.push({ what: 'Partner ' + nm, why: 'Not a sending school in the table, or not written on the line cited.' }); }
  const dd = d.agreement_dates;
  if (dd && (dd.from || dd.to)) { const l = line(dd.line), ok = v => !v || (isDate(v) && l && l.text.includes(v.slice(0, 4)));
    if (l && ok(dd.from) && ok(dd.to)) out.dates = { from: dd.from || '', to: dd.to || '', line: l.line }; else rejected.push({ what: 'Agreement dates ' + [dd.from, dd.to].filter(Boolean).join(' to '), why: 'The years are not written on line ' + dd.line + '.' }); }
  const g = d.default_min_grade;
  if (g && g.grade) { const l = line(g.line), gr = clean(g.grade, 4).toUpperCase(); if (l && new RegExp('\\b' + gr + '\\b').test(l.text)) out.grade = { grade: gr, line: l.line }; else rejected.push({ what: 'Default minimum grade ' + gr, why: 'Not written on line ' + g.line + '.' }); }
  const keys = new Set();
  (Array.isArray(d.rules) ? d.rules : []).slice(0, 200).forEach(r => {
    const l = line(r && r.line), srcs = [...new Set((Array.isArray(r && r.sources) ? r.sources : [r && r.source]).map(normCode).filter(Boolean))].slice(0, 4), t = normCode(r && r.target);
    const what = (srcs.join(' + ') || '?') + ' to ' + (t || clean(r && r.target, 20) || '?');
    if (!l) return rejected.push({ what, why: 'Line ' + (r && r.line) + ' is not in the agreement.' });
    if (!srcs.length || !t) return rejected.push({ what, why: 'A source or target is not a course code.' });
    const missing = srcs.concat(t).filter(c => !l.codes.includes(c));
    if (missing.length) return rejected.push({ what, why: missing.join(', ') + ' is not written on line ' + l.line + '.' });
    if (!out.partner) return rejected.push({ what, why: 'The agreement\'s sending school is not known.' });
    let grade = out.grade ? out.grade.grade : '', gline = out.grade ? out.grade.line : null;
    if (r.min_grade) { const gr = clean(r.min_grade, 4).toUpperCase(); if (new RegExp('\\b' + gr + '\\b').test(l.text)) { grade = gr; gline = l.line; } else rejected.push({ what: what + ', minimum grade ' + gr, why: 'That grade is not written on line ' + l.line + '; the default was used.' }); }
    const k = srcs.slice().sort().join('+') + '>' + t; if (keys.has(k)) return; keys.add(k);
    const cat = ctx.catalog.get(t), issue = !cat ? { type: 'not in catalog', text: t + ' is not in the catalog.' } : !cat.active ? { type: 'retired target', text: t + ' is retired' + (cat.replaced_by ? '; the catalog says ' + cat.replaced_by + ' replaced it.' : '.'), successor: cat.replaced_by } : null;
    out.rules.push({ line: l.line, inst: out.partner, ik: instKey(out.partner), sources: srcs, target: t, grade, grade_line: gline, from: out.dates ? out.dates.from : '', to: out.dates ? out.dates.to : '', issue });
  });
  (Array.isArray(d.questions) ? d.questions : []).slice(0, 12).forEach(q => { const t = clean(q && (q.question || q), 300); if (t) out.questions.push({ question: t, line: line(q.line) ? +q.line : null, from: 'agent' }); });
  return { v: out, rejected };
}

const entryOf = (ctx, x) => { const c = ctx.catalog.get(x.target) || {}; return { inst: x.inst, sources: x.sources, target: x.target, target_title: c.title || '', credits: c.credits, min_grade: x.grade, from: x.from, to: x.to, all_required: x.sources.length > 1, origin: x.origin }; };

function build(ctx, draft, source) {
  const { v, rejected } = validateRules(ctx, draft);
  const rows = checkRows(ctx), changes = [];
  // An agreement rule for one source course replaces the table's rows for that course from the same school.
  v.rules.filter(r => r.sources.length === 1).forEach(rule => {
    const hit = rows.filter(r => r.ik === rule.ik && r.source === rule.sources[0] && r.status !== 'superseded');
    hit.forEach(r => {
      const conflict = r.issues.find(i => i.type === 'conflict'), retired = r.issues.find(i => i.type === 'retired target');
      let what = null;
      if (conflict) what = r.target === rule.target ? null : 'Drops row ' + r.row + ' (' + r.source + ' to ' + r.target + '); line ' + rule.line + ' keeps ' + rule.target + ' only.';
      else if (r.target !== rule.target) what = 'Row ' + r.row + ' moves ' + r.source + ' from ' + r.target + (retired ? ' (retired)' : '') + ' to ' + rule.target + '.';
      else if (r.grade !== rule.grade) what = 'Row ' + r.row + ' changes the minimum grade for ' + r.source + ' from ' + (r.grade || 'none') + ' to ' + (rule.grade || 'none') + '.';
      if (what) changes.push({ row: r.row, line: rule.line, text: what });
      r.status = 'superseded'; r.by_line = rule.line;
    });
  });
  const load = rows.filter(r => r.status === 'ready').map(r => entryOf(ctx, { inst: r.inst, sources: [r.source], target: r.target, grade: r.grade, from: r.from, to: r.to, origin: 'row ' + r.row }))
    .concat(v.rules.filter(r => !r.issue).map(r => entryOf(ctx, Object.assign({}, r, { origin: 'agreement line ' + r.line }))))
    .sort((a, b) => a.inst.localeCompare(b.inst) || a.sources[0].localeCompare(b.sources[0]));
  const held = rows.filter(r => r.status === 'held').map(r => ({ origin: 'row ' + r.row, row: r.row, code: r.source, exam: r.exam, source: label(r), inst: r.inst, target: r.target || r.target_raw || '(blank)', type: r.issues[0].type, issues: r.issues }))
    .concat(v.rules.filter(r => r.issue).map(r => ({ origin: 'agreement line ' + r.line, line: r.line, code: r.sources.join(' + '), source: r.sources.join(' + '), inst: r.inst, target: r.target, type: r.issue.type, issues: [r.issue] })));

  // Prospect questions: how many get an instant answer if the table is loaded as it is, how many of those answers
  // point at a retired course or a conflicting rule, and how many get an answer from the checked load file.
  const total = ctx.demand.reduce((a, d) => a + d.questions, 0); let asIs = 0, wrong = 0, after = 0; const gaps = [];
  const raw = checkRows(ctx);
  ctx.demand.forEach(d => {
    const rs = raw.filter(r => r.ik === d.ik && r.source === d.source && r.target && !r.issues.some(i => i.type === 'expired' || i.type === 'unreadable code'));
    if (rs.length) { asIs += d.questions; if (rs.some(r => r.issues.some(i => ['retired target', 'not in catalog', 'conflict'].includes(i.type)))) wrong += d.questions; }
    if (load.some(e => instKey(e.inst) === d.ik && e.sources.includes(d.source))) after += d.questions;
    else { const why = held.find(h => instKey(h.inst) === d.ik && h.code && h.code.split(' + ').includes(d.source));
      const title = d.title || (raw.find(r => r.ik === d.ik && r.source === d.source) || {}).title || d.source;
      gaps.push({ inst: d.inst, source: d.source, exam: d.exam, title, questions: d.questions, held: why ? why.origin + ': ' + why.issues[0].text : '', candidate: bestMatch(ctx, title).filter(m => m.score >= 0.34)[0] || null }); }
  });
  gaps.sort((a, b) => b.questions - a.questions); changes.sort((a, b) => a.row - b.row);
  // Matches the agent proposes for gaps: the course must be active in the catalog; the code scores the title match.
  const proposals = [];
  (Array.isArray(draft && draft.gap_proposals) ? draft.gap_proposals : []).slice(0, 60).forEach(p => {
    const src = normCode(p && p.source) || clean(p && p.source, 80), t = normCode(p && p.target), what = (src || '?') + ' to ' + (t || clean(p && p.target, 20) || '?');
    const gap = gaps.find(x => x.source === src && (!p.institution || instKey(p.institution) === instKey(x.inst)));
    if (!gap) return rejected.push({ what, why: 'Not a gap in the demand list.' });
    const c = t && ctx.catalog.get(t); if (!c || !c.active) return rejected.push({ what, why: (t || 'That target') + ' is not an active course in the catalog.' });
    if (gap.proposal) return;
    const score = similarity(gap.title, c.title);
    gap.proposal = { course: t, title: c.title, credits: c.credits, score, weak: score < 0.25, reason: clean(p.reason, 220) }; proposals.push(gap);
  });

  // Questions for the registrar, written by code from the held rows, plus the agent's own.
  const questions = [], asked = new Set(), ask = (question, ref, from) => { if (!asked.has(question)) { asked.add(question); questions.push({ question, ref, from: from || 'check' }); } };
  held.forEach(h => {
    const i = h.issues[0], at = h.row ? 'Row ' + h.row : 'Line ' + h.line, s = h.source + (h.row && !h.exam ? ' from ' + h.inst : '');
    if (i.type === 'unreadable code') ask(at + ': ' + h.source + ' from ' + h.inst + ' has no course code. Which course is it?', h.origin);
    else if (i.type === 'missing target') { const m = bestMatch(ctx, (rows.find(r => r.row === h.row) || {}).title || '')[0]; ask(at + ': ' + s + ' has "' + h.target + '" as its target. Which course should it map to?' + (m && m.score >= 0.5 ? ' ' + m.course + ' ' + m.title + ' is the closest title.' : ''), h.origin); }
    else if (i.type === 'not in catalog') ask(at + ': ' + s + ' maps to ' + h.target + ', which is not in the catalog. Which course should it be?', h.origin);
    else if (i.type === 'retired target') ask(at + ': ' + s + ' maps to ' + h.target + ', which is retired.' + (i.successor ? ' Should it map to ' + courseText(ctx, i.successor) + ', which replaced it?' : ' Which course replaced it?'), h.origin);
    else if (i.type === 'expired') ask(at + ': the rule taking ' + s + ' to ' + h.target + ' ended on ' + (rows.find(r => r.row === h.row) || {}).to + '. Was that on purpose, or should it be renewed?', h.origin);
    else if (i.type === 'credit shortfall') { const r = rows.find(x => x.row === h.row), c = ctx.catalog.get(r.target); ask(at + ': ' + s + ' (' + r.credits + ' credits) maps to ' + r.target + ' (' + c.credits + ' credits). Do you accept the ' + (c.credits - r.credits) + '-credit shortfall, or should it be elective credit?', h.origin); }
    else if (i.type === 'conflict') ask('Rows ' + i.rows.join(' and ') + ': ' + h.code + ' from ' + h.inst + ' maps to more than one course (' + held.filter(x => x.type === 'conflict' && i.rows.includes(x.row)).map(x => x.target).join(' and ') + '). Which one is right?', 'rows ' + i.rows.join(', '));
  });
  const cited = new Set(v.rules.map(r => r.line).concat(v.questions.map(q => q.line)));
  ctx.lines.filter(l => l.codes.length && !cited.has(l.line)).forEach(l => ask('Line ' + l.line + ' names ' + l.codes.join(', ') + ' but no rule was read from it: "' + clean(l.text, 160) + '"', 'line ' + l.line, 'unused'));
  v.questions.forEach(q => ask(q.question, q.line ? 'line ' + q.line : '', 'agent'));

  const n = { rows: rows.length, ready: rows.filter(r => r.status === 'ready').length, held: held.length, merged: rows.filter(r => r.status === 'merged').length, superseded: rows.filter(r => r.status === 'superseded').length,
    load: load.length, from_agreement: load.filter(e => e.origin.startsWith('agreement')).length, gaps: gaps.length, proposals: proposals.length, questions: questions.length };
  const approved = after + proposals.reduce((a, g) => a + g.questions, 0);
  const cov = { total, as_is: asIs, wrong, after, approved, as_is_pct: pct(asIs, total), wrong_pct: pct(wrong, asIs), after_pct: pct(after, total), approved_pct: pct(approved, total) };
  const byType = {}; held.forEach(h => { byType[h.type] = (byType[h.type] || 0) + 1; });
  const summary = 'Ready to load ' + n.load + ' rules' + (n.from_agreement ? ', ' + n.from_agreement + ' of them from the agreement' : '') + '. ' + n.held + ' held for the registrar'
    + (total ? '. Loaded as it is, the table answers ' + cov.as_is_pct + '% of prospects\' course questions and ' + cov.wrong_pct + '% of those answers point at a retired course or a conflicting rule. The checked load file answers ' + cov.after_pct + '%, all pointing at active courses' + (n.proposals ? ', and ' + cov.approved_pct + '% if the registrar approves the ' + n.proposals + ' proposed matches.' : '.') : '.');
  return { source, note: source === 'sample' ? 'No model key is set, so this shows the agent\'s stored reading of the sample agreement, run through the same checks.' : source === 'rules' ? 'No model is connected, so the agreement was read with simple patterns: only lines with one source and one target became rules.' : '',
    partner: v.partner, as_of: ctx.asOf, agreement: { dates: v.dates, default_grade: v.grade, lines: ctx.lines.length }, counts: n, held_by_type: byType, coverage: cov, summary,
    load, held, changes, merged: rows.filter(r => r.status === 'merged').map(r => ({ row: r.row, dup_of: r.dup_of, source: label(r) })), gaps, questions, rejected, warnings: ctx.warnings.slice(0, 20),
    agent_summary: clean(draft && draft.summary, 300) };
}

// Without a model: rules from agreement clauses that name exactly one source and one target with a transfer phrase.
function keywordReading(ctx) {
  const rules = [], out = { rules };
  ctx.lines.forEach(l => {
    if (!l.codes.length) { const m = l.text.match(/grade of ([A-F]) or better/i); if (m && !out.default_min_grade) out.default_min_grade = { grade: m[1].toUpperCase(), line: l.line }; return; }
    l.text.split(';').forEach(cl => { const cs = codesIn(cl), m = cl.match(/(transfers? as|=|is equivalent to|equals|satisfies)/i);
      if (cs.length === 2 && m) { const a = cl.indexOf(cl.match(/\b[A-Z]{2,5}[\s-]?\d/)[0]); if (a < m.index) rules.push({ line: l.line, sources: [cs[0]], target: cs[1] }); } });
  });
  return out;
}
function base(ctx) { return ctx.isSample ? build(ctx, S.READING, 'sample') : build(ctx, keywordReading(ctx), 'rules'); }

const q = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v == null ? '' : v);
const csv = (head, rows) => head.join(',') + '\n' + rows.map(r => r.map(q).join(',')).join('\n') + '\n';
const loadCSV = r => csv(['source_institution', 'source_courses', 'all_required', 'target_course', 'target_title', 'target_credits', 'min_grade', 'effective_from', 'effective_to', 'origin'], r.load.map(e => [e.inst, e.sources.join(' + '), e.all_required ? 'yes' : '', e.target, e.target_title, e.credits, e.min_grade, e.from, e.to, e.origin]));
const heldCSV = r => csv(['origin', 'source_institution', 'source', 'target', 'issue', 'detail'], r.held.map(h => [h.origin, h.inst, h.source, h.target, h.type, h.issues.map(i => i.text).join(' ')]));
const gapsCSV = r => csv(['source_institution', 'source_course', 'title', 'prospect_questions', 'proposed_target', 'title_match', 'reason', 'closest_title_in_catalog', 'held_because'], r.gaps.map(g => [g.inst, g.source, g.title, g.questions, g.proposal ? g.proposal.course : '', g.proposal ? g.proposal.score : '', g.proposal ? g.proposal.reason : '', g.candidate ? g.candidate.course + ' ' + g.candidate.title + ' (' + g.candidate.score + ')' : '', g.held]));

module.exports = { MAX, prepare, build, base, keywordReading, checkRows, validateRules, normCode, codesIn, similarity, bestMatch, splitCSV, loadCSV, heldCSV, gapsCSV, label };
