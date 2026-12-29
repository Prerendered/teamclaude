#!/usr/bin/env node
// Runs test commands and records the real result against the exact code they ran on,
// so the next agent can read a result instead of repeating the run.
//   node .claude/skills/standards/run-tests.mjs --by <agent> --scope <related|everything> [--first "<command>" …] "<command>" …
// --first is for the cheap checks (lint, typecheck): one that fails stops the run before
// any test starts. check-standards.mjs always goes before them, so nobody can forget it.
//   node .claude/skills/standards/run-tests.mjs --by <agent> --repeat <n> "<command>"
//   node .claude/skills/standards/run-tests.mjs --check --by <agent>[,<agent>]
// A record is tied to the content of the files, not the commit: committing what was
// tested keeps it valid, and any later change to a file makes it stale. Records live
// in the git folder, shared by every worktree and never committed.
// --check exits 0 when the last run on the committed code passed, 1 when it failed, 2
// when there is none, and 3 when it passed only after failing on that same code (flaky).
// --repeat runs a command n times to measure a flaky test; it never counts as a run.
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TAIL_LINES = 15;
const TAIL_CHARS = 2000;
const STANDARDS = 'node .claude/skills/standards/check-standards.mjs';

const git = (cwd, args, env = {}) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const recordFile = (cwd) => path.join(path.resolve(cwd, git(cwd, ['rev-parse', '--git-common-dir'])), 'teamclaude', 'test-runs.jsonl');

// The files as they are on disk, new ones included, without touching the real index.
const workingTree = (cwd) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'teamclaude-index-'));
  const index = path.join(dir, 'index');
  try {
    const real = path.resolve(cwd, git(cwd, ['rev-parse', '--git-path', 'index']));
    if (existsSync(real)) copyFileSync(real, index);
    const top = git(cwd, ['rev-parse', '--show-toplevel']);
    git(top, ['add', '-A'], { GIT_INDEX_FILE: index });
    return git(top, ['write-tree'], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// Every counted run on exactly these files, oldest first.
const runsOn = (cwd, tree) => {
  const file = recordFile(cwd);
  if (!existsSync(file)) return [];
  const runs = readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
  return runs.filter((run) => run.tree === tree);
};

/**
 * The last recorded run on the code committed in `cwd` by one of `agents`, or null.
 * `failedBefore` lists the commands it passed that had failed on the same code, whoever
 * ran them: nothing changed in between, so the pass proves nothing yet.
 */
export const lastRun = (cwd, agents) => {
  const runs = runsOn(cwd, git(cwd, ['rev-parse', 'HEAD^{tree}']));
  const at = runs.findLastIndex((run) => agents.includes(run.by));
  if (at < 0) return null;
  // The standards check also reads the glossary, which changes without the code changing.
  const earlier = runs.slice(0, at).flatMap((run) => run.commands).filter((c) => c.exit !== 0 && c.command !== STANDARDS);
  const passed = runs[at].commands.filter((c) => c.exit === 0).map((c) => c.command);
  const failedBefore = [...new Map(earlier.filter((c) => passed.includes(c.command)).map((c) => [c.command, c])).values()];
  return { ...runs[at], failedBefore };
};

const runCommand = (command, run = command) => new Promise((resolve) => {
  const started = Date.now();
  const child = spawn(run, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  const keep = (stream) => (chunk) => {
    stream.write(chunk);
    output = (output + chunk).slice(-TAIL_CHARS * 4);
  };
  child.stdout.on('data', keep(process.stdout));
  child.stderr.on('data', keep(process.stderr));
  child.on('error', () => resolve({ command, exit: 127, seconds: 0, tail: 'could not start' }));
  child.on('close', (code) => resolve({
    command,
    exit: code ?? 1,
    seconds: Math.round((Date.now() - started) / 1000),
    tail: output.replace(/\u001b\[[0-9;]*m/g, '').trimEnd().split(/\r?\n/).slice(-TAIL_LINES).join('\n').slice(-TAIL_CHARS),
  }));
});

const usage = (message) => {
  console.error(`error: ${message}\nusage: run-tests.mjs --by <agent> --scope <related|everything> [--first "<command>" …] "<command>" …\n       run-tests.mjs --by <agent> --repeat <n> "<command>"\n       run-tests.mjs --check --by <agent>[,<agent>]`);
  process.exit(2);
};

const statusOf = (run) => {
  if (run.exit !== 0) return 'FAILED';
  return run.failedBefore.length ? 'FLAKY' : 'PASSED';
};

const describe = (run) => [
  `${statusOf(run)} · by ${run.by} · ${run.scope} · ${run.commit.slice(0, 7)} · ${run.ts}`,
  ...run.commands.map((c) => `$ ${c.command}\n  exit ${c.exit} · ${c.seconds}s\n${c.tail.replace(/^/gm, '  | ')}`),
  ...run.failedBefore.map((c) => `\nfailed earlier on this same code:\n$ ${c.command}\n  exit ${c.exit}\n${c.tail.replace(/^/gm, '  | ')}`),
].join('\n');

const main = async () => {
  const args = process.argv.slice(2);
  let by = '', scope = '', check = false, repeat = 0;
  const commands = [];
  const first = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === '--by') by = args.shift() ?? '';
    else if (arg === '--scope') scope = args.shift() ?? '';
    else if (arg === '--check') check = true;
    else if (arg === '--first') first.push(args.shift() ?? usage('--first needs a command'));
    else if (arg === '--repeat') repeat = Number(args.shift());
    else if (arg.startsWith('--')) usage(`unknown flag ${arg}`);
    else commands.push(arg);
  }
  if (!by) usage('--by is required');
  const cwd = process.cwd();

  if (check) {
    const run = lastRun(cwd, by.split(','));
    if (!run) {
      console.log(`NONE · no run by ${by} on the committed code (${git(cwd, ['rev-parse', '--short', 'HEAD'])})`);
      process.exit(2);
    }
    console.log(describe(run));
    process.exitCode = { PASSED: 0, FAILED: 1, FLAKY: 3 }[statusOf(run)];
    return;
  }

  if (!commands.length && !first.length) usage('no command to run');
  if (repeat) {
    if (!Number.isInteger(repeat) || repeat < 2) usage('--repeat is a number, 2 or more');
    let failed = 0;
    for (let i = 0; i < repeat; i++) {
      for (const command of commands) if ((await runCommand(command)).exit !== 0) { failed++; break; }
    }
    console.log(`\nrepeated: ${failed} of ${repeat} failed`);
    process.exitCode = failed ? 1 : 0;
    return;
  }
  if (!['related', 'everything'].includes(scope)) usage('--scope is related or everything');
  const tree = workingTree(cwd);
  const commit = git(cwd, ['rev-parse', 'HEAD']);
  const results = [];
  const script = fileURLToPath(new URL('./check-standards.mjs', import.meta.url));
  for (const [command, run] of [[STANDARDS, `"${process.execPath}" "${script}"`], ...first.map((c) => [c])]) {
    results.push(await runCommand(command, run));
    if (results.at(-1).exit !== 0) break;
  }
  if (results.every((r) => r.exit === 0)) {
    for (const command of commands) results.push(await runCommand(command));
  } else console.log('\nStopped before the tests: fix this first.');
  const exit = results.find((r) => r.exit !== 0)?.exit ?? 0;
  const run = { ts: new Date().toISOString(), by, scope, commit, tree, exit, commands: results };
  const file = recordFile(cwd);
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(run)}\n`);
  const failedBefore = runsOn(cwd, tree).some((r) => r.commands.some((c) => c.exit !== 0 && c.command !== STANDARDS && results.some((r) => r.command === c.command)));
  if (exit === 0 && failedBefore) console.log('\nThis failed before on the same code: it is flaky, not fixed. See standards, Flaky tests.');
  console.log(`\nrecorded: ${exit === 0 ? 'PASSED' : `FAILED (exit ${exit})`} · by ${by} · ${scope} · ${commit.slice(0, 7)}`);
  process.exitCode = exit;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
