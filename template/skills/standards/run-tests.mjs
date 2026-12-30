#!/usr/bin/env node
// Runs test commands and records the real result against the exact code they ran on,
// so the next agent can read a result instead of repeating the run.
//   node .claude/skills/standards/run-tests.mjs --by <agent> [--first "<command>" …] "<command>" …
// --first is for the cheap checks (lint, typecheck): one that fails stops the run before
// any test starts. check-standards.mjs always goes before them, so nobody can forget it.
//   node .claude/skills/standards/run-tests.mjs --merge-check [--first "<command>" …] "<command>" …
//   node .claude/skills/standards/run-tests.mjs --by <agent> --repeat <n> "<command>"
//   node .claude/skills/standards/run-tests.mjs --check --by <agent>[,<agent>]
// A record is tied to the content of the files, not the commit: committing what was
// tested keeps it valid, and any later change to a file makes it stale. Records live
// in the git folder, shared by every worktree and never committed.
// --check exits 0 when the last run on the committed code passed, 1 when it failed, 2
// when there is none, and 3 when it passed only after failing on that same code (flaky).
// --repeat runs a command n times to measure a flaky test; it never counts as a run.
// A dev's run leaves out the old tests that the plan says will change, because only tester
// may edit them. Everything else still has to pass, and no other agent's run leaves them out.
// --merge-check is a card's run of every code test and the smoke set, on this machine, and of
// the browser tests too on a feature's test-f<n> branch. It refuses code that isn't
// committed or is behind origin/main, because that isn't what would reach main. It skips
// the run when these same commands already passed on these same files and nothing failed on
// them since. Exits 0 passed (now or before), 1 failed, 2 not run, and 3 flaky: it passed
// after failing on these files. It says that too without a new run.
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TAIL_LINES = 15;
const TAIL_CHARS = 2000;
const STANDARDS = 'node .claude/skills/standards/check-standards.mjs';

const git = (cwd, args, env = {}) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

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

const failedTests = (run) => run.commands.filter((c) => c.exit !== 0 && c.command !== STANDARDS);

// A pass that left tests out says nothing about a failure that didn't.
const leftOutSame = (a, b) => String(a.setAside ?? '') === String(b.setAside ?? '');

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
  const earlier = runs.slice(0, at).filter((run) => leftOutSame(run, runs[at])).flatMap(failedTests);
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
  console.error(`error: ${message}\nusage: run-tests.mjs --by <agent> [--first "<command>" …] "<command>" …\n       run-tests.mjs --merge-check [--first "<command>" …] "<command>" …\n       run-tests.mjs --by <agent> --repeat <n> "<command>"\n       run-tests.mjs --check --by <agent>[,<agent>]`);
  process.exit(2);
};

const statusOf = (run) => {
  if (run.exit !== 0) return 'FAILED';
  return run.failedBefore.length ? 'FLAKY' : 'PASSED';
};

const describe = (run) => [
  `${statusOf(run)} · by ${run.by} · ${run.scope} · ${run.commit.slice(0, 7)} · ${run.ts}`,
  ...(run.setAside ? [`left out, the plan changes them: ${run.setAside.join(', ')}`] : []),
  ...run.commands.map((c) => `$ ${c.command}\n  exit ${c.exit} · ${c.seconds}s\n${c.tail.replace(/^/gm, '  | ')}`),
  ...run.failedBefore.map((c) => `\nfailed earlier on this same code:\n$ ${c.command}\n  exit ${c.exit}\n${c.tail.replace(/^/gm, '  | ')}`),
].join('\n');

/**
 * The old tests this branch's plan says will change. The planner writes the list and dev
 * can't add to it: it is read from the plan in the main checkout. Only a file nobody has
 * changed on this branch is left out, so the list stops counting once tester updates it.
 */
const plannedOldTests = (cwd) => {
  const story = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']).match(/^us-(\d+)/i)?.[1];
  if (!story) return [];
  const main = path.dirname(path.resolve(cwd, git(cwd, ['rev-parse', '--git-common-dir'])));
  const plan = path.join(main, 'team', 'plans', `US-${story}.md`);
  if (!existsSync(plan)) return [];
  const section = readFileSync(plan, 'utf8').replace(/<!--[\s\S]*?-->/g, '').split(/^## /m).find((part) => part.startsWith('Old tests that change')) ?? '';
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  // `- path — why`, with the path in backticks or not.
  return [...section.matchAll(/^\s*- +(?:`([^`\n]+)`|(.+?)(?=:?\s+[—–-]\s|:\s|\s*$))/gm)]
    .map((match) => path.join(top, (match[1] ?? match[2]).trim().replaceAll('\\', '/')));
};

const TEST_PATH = /(^|[/.])(tests?|__tests__|e2e|specs?)\/|[._-](test|spec)s?\.\w+$|Tests?\.cs$/i;

// Why dev has to run this file after all, or '' when it is left out.
const keepReason = (cwd, file) => {
  const name = path.relative(git(cwd, ['rev-parse', '--show-toplevel']), file).replaceAll('\\', '/');
  if (!TEST_PATH.test(name)) return 'not a test file';
  try {
    const base = git(cwd, ['merge-base', 'origin/main', 'HEAD']);
    if (git(cwd, ['cat-file', '-t', `${base}:${name}`]) !== 'blob') return 'a folder: the plan has to name files';
    return git(cwd, ['diff', '--name-only', base, '--', file]) ? 'already updated on this branch' : '';
  } catch { return 'not on main'; }
};

const awayName = (file) => `${file}.set-aside`;
const putBack = (files) => files.forEach((file) => { if (existsSync(awayName(file)) && !existsSync(file)) renameSync(awayName(file), file); });

/** Runs `work` with these files out of the way, and always puts them back. */
const without = async (files, work) => {
  const stop = () => { putBack(files); process.exit(130); };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  signals.forEach((signal) => process.on(signal, stop));
  try {
    files.forEach((file) => renameSync(file, awayName(file)));
    return await work();
  } finally {
    putBack(files);
    signals.forEach((signal) => process.off(signal, stop));
  }
};

const refuse = (message) => { console.error(`merge check not run: ${message}`); process.exit(2); };

/** The tree a squash merge would put on main. Stops when the files on disk are not that. */
const requireMergeable = (cwd) => {
  try { git(cwd, ['fetch', '--quiet', 'origin', 'main']); } catch (error) { refuse(`origin/main could not be fetched, so nobody can tell whether main moved:\n${String(error.stderr).trim()}`); }
  try { git(cwd, ['merge-base', '--is-ancestor', 'origin/main', 'HEAD']); } catch { refuse('this branch is behind origin/main. Bring main in first: the run has to be on the code that will be on main.'); }
  const committed = git(cwd, ['rev-parse', 'HEAD^{tree}']);
  // team/ is the team's own record: a project that tracks it changes it all the time.
  if (git(cwd, ['diff', '--name-only', committed, workingTree(cwd), '--', ':(top)', ':(top,exclude)team'])) {
    refuse(`the files on disk are not the committed ones. Commit them, or list a file that isn't the project's in .git/info/exclude:\n${git(cwd, ['status', '--short'])}`);
  }
  return committed;
};

const main = async () => {
  const args = process.argv.slice(2);
  let by = '', scope = 'related', check = false, repeat = 0;
  const commands = [];
  const first = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === '--by') by = args.shift() ?? '';
    // 4.0.0 asked for it. An agent that still sends it gets the one scope agents have.
    else if (arg === '--scope') { if (args.shift() !== 'related') usage('only the merge check runs a whole suite (standards, Which tests to run)'); }
    else if (arg === '--check') check = true;
    else if (arg === '--merge-check') { scope = 'merge'; by = 'merge-check'; }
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
  // A run that was killed can have left them aside.
  const planned = plannedOldTests(cwd);
  putBack(planned);
  if (scope === 'merge' && !commands.length) usage('--merge-check needs the commands of the tests');
  const tree = scope === 'merge' ? requireMergeable(cwd) : workingTree(cwd);
  if (scope === 'merge') {
    const wanted = [...first, ...commands];
    const runs = runsOn(cwd, tree);
    const at = runs.findLastIndex((run) => run.exit === 0 && !run.setAside && wanted.every((w) => run.commands.some((c) => c.command === w)));
    if (at >= 0 && !runs.slice(at).some((run) => failedTests(run).length)) {
      const isFlaky = runs.slice(0, at).some((run) => failedTests(run).some((c) => wanted.includes(c.command)));
      console.log(`ALREADY PASSED${isFlaky ? ' after failing on the same files: flaky' : ''} · by ${runs[at].by} · ${runs[at].commit.slice(0, 7)} · ${runs[at].ts}\nThese are the same files, so nothing is run again.`);
      process.exitCode = isFlaky ? 3 : 0;
      return;
    }
  }
  const commit = git(cwd, ['rev-parse', 'HEAD']);
  const script = fileURLToPath(new URL('./check-standards.mjs', import.meta.url));
  const runAll = async () => {
    const results = [];
    for (const [command, run] of [[STANDARDS, `"${process.execPath}" "${script}"`], ...first.map((c) => [c])]) {
      results.push(await runCommand(command, run));
      if (results.at(-1).exit !== 0) break;
    }
    if (results.every((r) => r.exit === 0)) {
      for (const command of commands) results.push(await runCommand(command));
    } else console.log('\nStopped before the tests: fix this first.');
    return results;
  };
  const shown = (file) => path.relative(cwd, file).replaceAll('\\', '/');
  const reasons = by === 'dev' ? planned.map((file) => [file, keepReason(cwd, file)]) : [];
  const outdated = reasons.filter(([, reason]) => !reason).map(([file]) => file);
  const setAside = outdated.map(shown);
  if (setAside.length) console.log(`left out, the plan changes them and tester updates them:\n${setAside.map((file) => `  ${file}`).join('\n')}\n`);
  for (const [file, reason] of reasons) if (reason) console.log(`on the plan's list of old tests, but run: ${shown(file)} (${reason})`);
  const results = await without(outdated, runAll);
  const exit = results.find((r) => r.exit !== 0)?.exit ?? 0;
  const run = { ts: new Date().toISOString(), by, scope, commit, tree, exit, commands: results, ...(setAside.length && { setAside }) };
  const file = recordFile(cwd);
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(run)}\n`);
  const failedBefore = runsOn(cwd, tree).filter((r) => leftOutSame(r, run)).some((r) => failedTests(r).some((c) => results.some((r) => r.command === c.command)));
  if (exit === 0 && failedBefore) console.log('\nThis failed before on the same code: it is flaky, not fixed. See standards, Flaky tests.');
  console.log(`\nrecorded: ${exit === 0 ? 'PASSED' : `FAILED (exit ${exit})`} · by ${by} · ${scope} · ${commit.slice(0, 7)}`);
  if (scope !== 'merge') process.exitCode = exit;
  else if (exit !== 0) process.exitCode = 1;
  else process.exitCode = failedBefore ? 3 : 0;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
