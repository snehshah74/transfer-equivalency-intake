'use strict';
// A made-up receiving university (Brazos Plains University) and the four files its registrar sends at kickoff.
// The schools, rows and counts are invented. The feeder course numbers follow the Texas common course numbering style.

const AS_OF = '2026-12-14';
const CR = 'Cedar Ridge Community College', MH = 'Mesquite Hill College';

const EQUIV = `source_institution,source_course,source_title,source_credits,target_course,min_grade,effective_from,effective_to,notes
${CR},ENGL 1301,Composition I,3,ENG 101,C,2019-08-01,,
${CR},engl1302,Composition II,3,ENG 102,C,2019-08-01,,
${CR},ENGL 1302,Composition II,3,ENG 102,C,2019-08-01,,
${CR},MATH 1314,College Algebra,3,MATH 120,C,2019-08-01,,
${CR},MATH 2413,Calculus I,4,MATH 151,C,2019-08-01,,
${CR},MATH 2414,Calculus II,4,MATH 152,C,2019-08-01,,
${CR},MATH 1342,Elementary Statistical Methods,3,STAT 210,C,2019-08-01,,
${CR},BIOL 1406,Biology for Science Majors I,4,BIO 120,C,2019-08-01,,
${CR},BIOL 1407,Biology for Science Majors II,4,BIO 121,C,2019-08-01,,
${CR},HIST 1301,United States History I,3,HIST 110,C,2019-08-01,,
${CR},HIST 1302,United States History II,3,HIST 120,C,2019-08-01,,
${CR},GOVT 2305,Federal Government,3,GOVT 201,C,2019-08-01,,
${CR},PSYC 2301,General Psychology,3,PSY 101,C,2019-08-01,,
${CR},PSYC 2301,General Psychology,3,SOC 101,C,2023-01-15,,entered during 2023 backlog
${CR},SPCH 1315,Public Speaking,3,COMM 110,C,2019-08-01,,
${CR},ECON 2301,Principles of Macroeconomics,3,ECON 201,C,2019-08-01,,
${CR},ECON 2302,Principles of Microeconomics,3,ECON 202,C,2019-08-01,,
${CR},COSC 1436,Programming Fundamentals I,4,CS 110,C,2019-08-01,,
${CR},ARTS 1301,Art Appreciation,3,ART 100,C,2019-08-01,2024-05-31,
${CR},PHIL 1301,Introduction to Philosophy,3,see dept,C,2019-08-01,,ask Dr. Alvarez
${CR},ACCT 2301,Principles of Financial Accounting,3,ACCT 201,C,2019-08-01,,
${CR},ACCT 2302,Principles of Managerial Accounting,3,ACCT 202,C,2019-08-01,,
${CR},Intro to Sociology,Introduction to Sociology,3,SOC 101,C,2021-08-01,,
${MH},ENGL 1301,Composition I,3,ENG 101,C,2020-08-01,,
${MH},ENGL-1302,Composition II,3,ENG 102,C,2020-08-01,,
${MH},MATH 1314,College Algebra,3,MATH 120,C,2020-08-01,,
${MH},MATH 1316,Plane Trigonometry,3,MATH 140,C,2020-08-01,,
${MH},BIOL 1406,Biology for Science Majors I,4,BIO 120,C,2020-08-01,,
${MH},HIST 1301,United States History I,3,HIST 111,C,2025-08-01,,
${MH},MUSI 1306,Music Appreciation,3,MUS 100,C,2020-08-01,,
${MH},PSYC 2301,General Psychology,3,PSY 101,C,2020-08-01,,
${MH},CHEM 1411,General Chemistry I,4,CHEM 131,C,2020-08-01,,
AP,Calculus AB,,,MATH 151,3,2018-08-01,,
AP,English Language and Composition,,,ENG 101,3,2018-08-01,,
AP,Biology,,,BIO 120,4,2018-08-01,,
AP,United States History,,,HIST 110,3,2018-08-01,,
AP,Psychology,,,PSY 101,3,2018-08-01,,
CLEP,College Algebra,,,MATH 120,50,2018-08-01,,
`;

const CATALOG = `course,title,credits,status,replaced_by
ENG 101,Composition I,3,active,
ENG 102,Composition II,3,active,
ENG 210,Survey of World Literature,3,active,
MATH 120,College Algebra,3,active,
MATH 140,Precalculus,4,active,
MATH 151,Calculus I,4,active,
MATH 152,Calculus II,4,active,
STAT 210,Elementary Statistics,3,active,
BIO 120,General Biology I,4,active,
BIO 121,General Biology II,4,active,
BIO 231,Human Anatomy and Physiology I,4,active,
BIO 232,Human Anatomy and Physiology II,4,active,
CHEM 131,General Chemistry I,4,active,
CHEM 132,General Chemistry II,4,active,
HIST 110,United States History I,3,inactive,HIST 111
HIST 111,American History I,3,active,
HIST 112,American History II,3,active,
HIST 120,United States History II,3,inactive,HIST 112
GOVT 201,American Government,3,active,
PSY 101,Introduction to Psychology,3,active,
SOC 101,Introduction to Sociology,3,active,
COMM 110,Public Speaking,3,active,
ECON 201,Principles of Macroeconomics,3,active,
ECON 202,Principles of Microeconomics,3,active,
CS 110,Introduction to Programming,3,active,
BUS 150,Business Computer Applications,3,active,
ART 100,Art Appreciation,3,active,
MUS 100,Music Appreciation,3,active,
PHIL 110,Introduction to Philosophy,3,active,
SPAN 101,Beginning Spanish I,4,active,
SPAN 102,Beginning Spanish II,4,active,
KIN 100,Wellness and Fitness,2,active,
ACCT 201,Financial Accounting,3,active,
ACCT 202,Managerial Accounting,3,active,
`;

const AGREEMENT = `Articulation Agreement between Cedar Ridge Community College and Brazos Plains University
Effective for students entering Fall 2025 through Summer 2028.
Section 1. General terms
Courses completed with a grade of C or better transfer. A grade of D is accepted only where noted below.
Section 2. Course equivalencies (additions and corrections to the existing transfer table)
BIOL 2401 Anatomy and Physiology I transfers as BIO 231.
BIOL 2402 Anatomy and Physiology II transfers as BIO 232.
CHEM 1311 and CHEM 1111 taken together transfer as CHEM 131 (4 credits). Either course alone transfers as elective credit only.
CHEM 1312 and CHEM 1112 taken together transfer as CHEM 132.
SOCI 1301 Introduction to Sociology is equivalent to SOC 101.
SPAN 1411 Beginning Spanish I = SPAN 101; SPAN 1412 Beginning Spanish II = SPAN 102.
ENGL 2322 British Literature I transfers as LIT 210.
MATH 1342 Elementary Statistical Methods transfers as STAT 210 with a grade of D or better.
Section 3. Notes
PSYC 2301 transfers as PSY 101 only.
HIST 1301 and HIST 1302 transfer as HIST 111 and HIST 112 under the 2025 catalog.
Courses numbered below 1000 are developmental and do not transfer.
Contacts: Cedar Ridge transfer office and the Brazos Plains Office of the Registrar.
`;

const DEMAND = `source_institution,source_course,source_title,questions
${CR},ENGL 1301,Composition I,64
${CR},MATH 1314,College Algebra,51
${CR},PSYC 2301,General Psychology,41
${CR},ENGL 1302,Composition II,40
${CR},BIOL 2401,Anatomy and Physiology I,37
${CR},HIST 1301,United States History I,33
${CR},BIOL 2402,Anatomy and Physiology II,29
${CR},GOVT 2305,Federal Government,26
${CR},HIST 1302,United States History II,22
${CR},MATH 1342,Elementary Statistical Methods,20
${CR},SOCI 1301,Introduction to Sociology,18
${CR},BCIS 1305,Business Computer Applications,16
${CR},CHEM 1311,General Chemistry I (lecture),14
${CR},CHEM 1111,General Chemistry I (lab),14
${CR},SPAN 1411,Beginning Spanish I,12
${CR},PHIL 1301,Introduction to Philosophy,9
${CR},ENGL 2322,British Literature I,6
${MH},ENGL 1301,Composition I,22
${MH},HIST 1302,United States History II,11
${MH},KINE 1164,Introduction to Physical Fitness and Wellness,8
${MH},SPCH 1315,Public Speaking,7
${MH},MATH 1316,Plane Trigonometry,5
AP,United States History,,15
AP,Calculus AB,,10
`;

// The agent's reading of the sample agreement, stored so the page shows the full result when no model key is set.
// It goes through the same checks as a live run.
const READING = {
  agreement_dates: { from: '2025-08-01', to: '2028-08-31', line: 2 },
  default_min_grade: { grade: 'C', line: 4 },
  rules: [
    { line: 6, sources: ['BIOL 2401'], target: 'BIO 231' },
    { line: 7, sources: ['BIOL 2402'], target: 'BIO 232' },
    { line: 8, sources: ['CHEM 1311', 'CHEM 1111'], target: 'CHEM 131' },
    { line: 9, sources: ['CHEM 1312', 'CHEM 1112'], target: 'CHEM 132' },
    { line: 10, sources: ['SOCI 1301'], target: 'SOC 101' },
    { line: 11, sources: ['SPAN 1411'], target: 'SPAN 101' },
    { line: 11, sources: ['SPAN 1412'], target: 'SPAN 102' },
    { line: 12, sources: ['ENGL 2322'], target: 'LIT 210' },
    { line: 13, sources: ['MATH 1342'], target: 'STAT 210', min_grade: 'D' },
    { line: 15, sources: ['PSYC 2301'], target: 'PSY 101' },
    { line: 16, sources: ['HIST 1301'], target: 'HIST 111' },
    { line: 16, sources: ['HIST 1302'], target: 'HIST 112' },
  ],
  gap_proposals: [
    { institution: CR, source: 'BCIS 1305', target: 'BUS 150', reason: 'Same title and the same 3 credits.' },
    { institution: CR, source: 'PHIL 1301', target: 'PHIL 110', reason: 'Same title. The table has "see dept" here, so the department never answered.' },
    { institution: MH, source: 'HIST 1302', target: 'HIST 112', reason: 'Cedar Ridge\'s HIST 1302 maps to HIST 112 under line 16, and Mesquite Hill\'s HIST 1301 already maps to HIST 111.' },
    { institution: MH, source: 'SPCH 1315', target: 'COMM 110', reason: 'Cedar Ridge\'s SPCH 1315 already maps to COMM 110.' },
    { institution: 'AP', source: 'United States History', target: 'HIST 111', reason: 'The table maps it to HIST 110, which the catalog says HIST 111 replaced.' },
    { institution: MH, source: 'KINE 1164', target: 'KIN 100', reason: 'Closest title, but the source is likely 1 credit and KIN 100 is 2, so it may be elective credit instead.' },
  ],
  questions: [
    { question: 'Line 8 says CHEM 1311 or CHEM 1111 taken alone is elective credit only. Which elective course code should those get?', line: 8 },
  ],
  summary: 'The agreement adds 7 rules the table lacks, moves the two Cedar Ridge history courses off retired targets, settles the PSYC 2301 conflict and lowers the MATH 1342 grade to D. Line 12 points at LIT 210, which is not in the catalog.',
};

module.exports = { AS_OF, EQUIV, CATALOG, AGREEMENT, DEMAND, READING };
