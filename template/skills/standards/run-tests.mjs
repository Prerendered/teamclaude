#!/usr/bin/env node
// Runs test commands and records the real result against the exact code they ran on,
// so the next agent can read a result instead of repeating the run.
//   node .claude/skills/standards/run-tests.mjs --by <agent> --scope <related|everything> "<command>" ["<command>" …]
//   node .claude/skills/standards/run-tests.mjs --check --by <agent>[,<agent>]
// A record is tied to the content of the files, not the commit: committing what was
// tested keeps it valid, and any later change to a file makes it stale. Records live
// in the git folder, shared by every worktree and never committed.
// --check exits 0 when the last run on the committed code passed, 1 when it failed,
// and 2 when there is none.
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TAIL_LINES = 15;
const TAIL_CHARS = 2000;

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

/** The last recorded run on the code committed in `cwd` by one of `agents`, or null. */
export const lastRun = (cwd, agents) => {
  const file = recordFile(cwd);
  if (!existsSync(file)) return null;
  const tree = git(cwd, ['rev-parse', 'HEAD^{tree}']);
  const runs = readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
  return runs.filter((run) => run.tree === tree && agents.includes(run.by)).at(-1) ?? null;
};

const runCommand = (command) => new Promise((resolve) => {
  const started = Date.now();
  const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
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
  console.error(`error: ${message}\nusage: run-tests.mjs --by <agent> --scope <related|everything> "<command>" …\n       run-tests.mjs --check --by <agent>[,<agent>]`);
  process.exit(2);
};

const describe = (run) => [
  `${run.exit === 0 ? 'PASSED' : 'FAILED'} · by ${run.by} · ${run.scope} · ${run.commit.slice(0, 7)} · ${run.ts}`,
  ...run.commands.map((c) => `$ ${c.command}\n  exit ${c.exit} · ${c.seconds}s\n${c.tail.replace(/^/gm, '  | ')}`),
].join('\n');

const main = async () => {
  const args = process.argv.slice(2);
  let by = '', scope = '', check = false;
  const commands = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === '--by') by = args.shift() ?? '';
    else if (arg === '--scope') scope = args.shift() ?? '';
    else if (arg === '--check') check = true;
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
    process.exitCode = run.exit === 0 ? 0 : 1;
    return;
  }

  if (!['related', 'everything'].includes(scope)) usage('--scope is related or everything');
  if (!commands.length) usage('no command to run');
  const tree = workingTree(cwd);
  const commit = git(cwd, ['rev-parse', 'HEAD']);
  const results = [];
  for (const command of commands) results.push(await runCommand(command));
  const exit = results.find((r) => r.exit !== 0)?.exit ?? 0;
  const run = { ts: new Date().toISOString(), by, scope, commit, tree, exit, commands: results };
  const file = recordFile(cwd);
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(run)}\n`);
  console.log(`\nrecorded: ${exit === 0 ? 'PASSED' : `FAILED (exit ${exit})`} · by ${by} · ${scope} · ${commit.slice(0, 7)}`);
  process.exitCode = exit;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
