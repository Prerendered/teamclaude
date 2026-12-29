// The standards script fails what a branch adds, never what main already holds, and stays quiet on correct code.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../template/skills/standards/check-standards.mjs', import.meta.url));
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const GLOSSARY = `# Architecture

## Glossary
- **Workout** — a planned set of exercises · banned: routine, training plan, session · judge: drill
- Volume — reps times weight · banned: \`tonnage\`, load

## Invariants
- Nobody sees another club's workouts. banned: nothing here
`;

// Builds a repo whose main holds `main`, on a branch that adds `branch`.
const check = (main, branch, { glossary = GLOSSARY, args = [], env = {} } = {}) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'standards-'));
  roots.push(root);
  const git = (...rest) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...rest], { cwd: root, encoding: 'utf8' });
  const write = (files) => Object.entries(files).forEach(([file, text]) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  });
  git('init', '-q', '-b', 'main');
  write({ '.gitignore': '/team/\n', ...main });
  git('add', '-A'); git('commit', '-q', '-m', 'x');
  git('checkout', '-q', '-b', 'us-1');
  write(branch);
  if (glossary) write({ 'team/architecture.md': glossary });
  const run = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '', ...env } });
  return { status: run.status, lines: run.stdout.trim().split('\n'), error: run.stderr, text: run.stdout };
};

const base = {
  'src/lib/README.md': 'Shared code.\n',
  'src/types/README.md': 'Types.\n',
  'src/features/clubs/README.md': 'Clubs.\n',
  'src/features/clubs/lib/a.ts': '// Adds.\nexport const add = (a: number, b: number) => a + b\n',
  'tests/features/README.md': 'Mirrors src/features.\n',
};
const file = 'src/features/clubs/lib/b.ts';
const inFile = (body) => check(base, { [file]: `// Explains itself.\n${body}\n` });
const expectOne = (result, rule, at) => {
  assert.equal(result.status, 1, result.text + result.error);
  assert.equal(result.lines.filter((line) => line.includes('  [')).length, 1, result.text);
  assert.ok(result.lines[0].startsWith(`${at}  [${rule}] `), result.lines[0]);
};
const expectClean = (result) => assert.equal(result.status, 0, result.text + result.error);

test('each rule catches its violation on the right line', () => {
  expectOne(inFile('export const getRoutine = () => 1'), 'names', `${file}:2`);
  expectOne(inFile('const training_plans = 1'), 'names', `${file}:2`);
  expectOne(inFile('export function toTonnageText() {}'), 'names', `${file}:2`);
  expectOne(inFile('export type Club = { id: string }'), 'types', `${file}:2`);
  expectOne(inFile('interface Club {\n  id: string\n}'), 'types', `${file}:2`);
  expectOne(inFile('const MAX_MEMBERS = 40'), 'constants', `${file}:2`);
  expectOne(inFile("export const CLUB_ROLES = ['owner']"), 'constants', `${file}:2`);
  expectOne(inFile('// Limits follow US-12.\nconst a = 1'), 'comments', `${file}:2`);
  expectOne(inFile('/**\n * Rounds down, see card 74.\n */\nconst a = 1'), 'comments', `${file}:3`);
  expectOne(inFile('const a = 1 // from team/plans/US-3.md'), 'comments', `${file}:2`);
  expectOne(inFile('// The count wins over the label (I4).'), 'comments', `${file}:2`);
  expectOne(inFile('// TODO: round it'), 'todo', `${file}:2`);
  expectOne(check(base, { [file]: 'export const b = 1\n' }), 'header', `${file}:1`);
  expectOne(check(base, { 'src/features/clubs/lib/b.test.ts': '// Checks b.\n' }), 'tests', 'src/features/clubs/lib/b.test.ts:1');
  expectOne(check(base, { 'src/features/clubs/lib/get-routine.ts': '// Gets it.\n' }), 'names', 'src/features/clubs/lib/get-routine.ts:1');
  expectOne(check(base, { 'src/features/members/lib/c.ts': '// Counts.\n' }), 'readme', 'src/features/members/');
  expectOne(check(base, { 'src/features/clubs/components/card.tsx': `// Shows a club.\n${'\n'.repeat(150)}` }), 'length', 'src/features/clubs/components/card.tsx:151');
});

test('correct code passes, however close it looks', () => {
  expectClean(inFile([
    'const userSession = useSession()', 'const isLoading = false', "const label = 'routine'", '// The routine check runs nightly.',
    "import type { Club } from '@/types/club'", 'export type { Club }', "const url = 'https://x.test/US-12'", 'const drillCount = 1',
    'export type Result<T> = { ok: true; value: T }', 'const FORM_SCHEMA = z.object({})', '// Pays with card 4242 4242 4242 4242.',
    '// Reloads on F5; vitamin B12 has its own unit.', '// TODO(brian): round it.', 'const text = `', '// US-12 inside a template', '`',
  ].join('\n')));
  expectClean(check(base, {
    'src/features/clubs/components/club-card.tsx': "'use client'\n\n// Shows one club.\ntype ClubCardProps = { id: string }\nexport function ClubCard() { return <p>Don't stop</p> }\n",
    'src/features/clubs/hooks/use-club.ts': '// Loads one club.\ntype UseClubResult = { isLoading: boolean }\n',
    'src/types/club.ts': '// The club shapes.\nexport type Club = { id: string }\n',
    'src/constants/README.md': 'Constants.\n',
    'src/constants/club.ts': '// Club limits.\nexport const MAX_MEMBERS = 40\n',
    'tests/features/clubs/lib/b.test.ts': '// Checks b.\nconst MAX = 3\ntype Row = { a: 1 }\n',
    'src/lib/api.gen.ts': 'export type Api = {}\n',
  }));
});

test('what main already holds never fails a card, and a new line in the same file does', () => {
  const old = { ...base, [file]: 'export type Club = { id: string }\nexport const getRoutine = () => 1\n' };
  expectClean(check(old, { [file]: `${old[file]}export const b = 1\n` }));
  expectOne(check(old, { [file]: `${old[file]}export type Member = { id: string }\n` }), 'types', `${file}:3`);
  const long = { ...base, 'src/lib/big.tsx': `// Big.\n${'\n'.repeat(200)}` };
  expectClean(check(long, { 'src/lib/big.tsx': `// Big.\n${'\n'.repeat(205)}` }));
  assert.match(check(old, {}, { args: ['--all'] }).text, /\[types\][^]*\[names\]/);
  assert.equal(check(old, {}, { args: ['--all'] }).status, 0);
});

test('C# and Rust follow their own homes, strings and lifetimes', () => {
  const cs = (body) => check({ 'Mod/A.cs': '// A.\n' }, { 'Mod/B.cs': `// Explains itself.\r\n${body}\r\n` });
  expectOne(cs('public enum LogLevel { Info }'), 'types', 'Mod/B.cs:2');
  expectOne(cs('    public const int MaxShelves = 5;'), 'constants', 'Mod/B.cs:2');
  expectOne(cs('    public Workout GetRoutine(string id)'), 'names', 'Mod/B.cs:2');
  expectClean(cs('var path = @"C:\\"; // plain\r\nprivate enum State { Open }\r\nprivate const string Extension = ".json";'));
  const rs = (body) => check(base, { 'src/lib/b.rs': `// Explains itself.\n${body}\n` });
  expectOne(rs('pub const MAX_SETS: u32 = 40;'), 'constants', 'src/lib/b.rs:2');
  expectOne(rs("fn first<'a>(x: &'a str) {} // for US-12"), 'comments', 'src/lib/b.rs:2');
  expectOne(rs('#[cfg(test)]\nmod tests {}'), 'tests', 'src/lib/b.rs:2');
  expectClean(rs('pub struct Store { id: u32 }'));
});

test('an exception needs a path, known rules and a reason', () => {
  const branch = { [file]: '// Explains itself.\nexport type Club = { id: string }\nexport const LIMIT = 1\n' };
  const except = (list) => check(base, { ...branch, '.claude/standards-exceptions.json': JSON.stringify(list) });
  expectOne(except([{ path: 'src/features/clubs/', rules: ['types'], why: 'club types live with their feature' }]), 'constants', `${file}:3`);
  assert.equal(except([{ path: 'src/', rules: ['types'] }]).status, 2);
  assert.equal(except([{ path: 'src/', rules: ['everything'], why: 'x' }]).status, 2);
});

test('CI says what it could not check, and fails instead of skipping without main', () => {
  const noGlossary = check(base, { [file]: '// Explains itself.\nconst routine = 1\n' }, { glossary: '' });
  expectClean(noGlossary);
  assert.match(noGlossary.text, /names not checked/);
  assert.match(inFile('const a = 1').text, /left to the reviewer[^\n]*session, load/);
  const root = mkdtempSync(path.join(os.tmpdir(), 'standards-'));
  roots.push(root);
  spawnSync('git', ['init', '-q', '-b', 'pr'], { cwd: root });
  const run = (CI) => spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8', env: { ...process.env, CI } }).status;
  assert.equal(run('true'), 2);
  assert.equal(run(''), 0);
});

test("the User's finished screens are material, not code to check", () => {
  expectClean(check(base, { 'design/routine.js': 'const session = 1 // TODO later\n' }));
  assert.equal(check(base, { 'src/lib/routine.js': 'const session = 1 // TODO later\n' }).status, 1);
});

test('reads banned names from a glossary table, and says so when it can read none', () => {
  const table = (...rows) => ({ glossary: `## Glossary\n\nOne name per concept: a routine is never a cleanup.\n\n${rows.join('\n')}\n\n## Invariants\n` });
  const one = (glossary, code) => check(base, { [file]: `// Explains itself.\n${code}\n` }, glossary);
  const glossary = table(
    '| Term | Meaning | Banned |', '|---|:---|---|',
    '| **Workout** | A planned set, or a \\| sign | routine, `training plan` |',
    '| Sign-in code | Signs a person in | OTP, passcode, token (library names, cookies excepted), pin (only in tests) |',
    '| Sign-in code sweep | Removes old ones | cleanup · purge<br>sweep · judge: drill |',
    '| Volume | Reps times weight | none |', '| Club | A gym | — |',
  );
  expectOne(one(glossary, 'const routine = 1'), 'names', `${file}:2`);
  expectOne(one(glossary, 'const lastTrainingPlan = 1'), 'names', `${file}:2`);
  expectOne(one(glossary, 'const purge = () => 1'), 'names', `${file}:2`);
  const clean = one(glossary, 'const pin = 1\nconst token = 2\nconst signInCodeSweep = 3\nconst drill = 4\nconst club = 5');
  expectClean(clean);
  assert.match(clean.text, /6 banned names checked/);
  assert.match(clean.text, /left to the reviewer[^\n]*: token, pin, sweep\n?/);
  assert.doesNotMatch(clean.text, /NOT CHECKED/);

  const unreadable = one(table('| Term | Meaning | Never say |', '|---|---|---|', '| Workout | A planned set | routine |'), 'const routine = 1');
  expectClean(unreadable);
  assert.match(unreadable.text, /NAMES NOT CHECKED: the glossary/);
  assert.doesNotMatch(one({ glossary: '## Glossary\n<!-- one name per concept: banned: x -->\n' }, 'const routine = 1').text, /NOT CHECKED/, 'nothing written yet');
  assert.doesNotMatch(one({ glossary: '## Glossary\nWorkout — a planned set · banned: none\n' }, 'const routine = 1').text, /NOT CHECKED/);
});
