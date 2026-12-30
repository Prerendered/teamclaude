// A recorded run counts only for the exact files it ran on, and the builder check reads it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const RUNNER = fileURLToPath(new URL('../template/skills/standards/run-tests.mjs', import.meta.url));
const CHECK = fileURLToPath(new URL('../template/hooks/check-stop.mjs', import.meta.url));
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const setUp = () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'runner-'));
  roots.push(root);
  const repo = path.join(root, 'my repo');
  mkdirSync(repo);
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: repo, encoding: 'utf8' });
  const commit = (file, text) => { writeFileSync(path.join(repo, file), text); git('add', '-A'); git('commit', '-q', '-m', 'x'); };
  git('init', '-q', '-b', 'main');
  commit('a.txt', '1');
  const record = (by, ...commands) => spawnSync(process.execPath, [RUNNER, '--by', by, ...commands], { cwd: repo, encoding: 'utf8' });
  const check = (by) => spawnSync(process.execPath, [RUNNER, '--check', '--by', by], { cwd: repo, encoding: 'utf8' });
  let agents = 0;
  const newAgent = (prompt = `Task: x\nWorkdir: ${repo}  (the story worktree)\nBranch: us-1`) => {
    const transcript = path.join(root, `agent-${++agents}.jsonl`);
    writeFileSync(transcript, `${JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })}\n`);
    const id = `test-${process.pid}-${path.basename(root)}-${agents}`;
    return (message = 'DEV — US-1') => spawnSync(process.execPath, [CHECK], {
      encoding: 'utf8',
      input: JSON.stringify({ hook_event_name: 'SubagentStop', agent_type: 'dev', agent_id: id, agent_transcript_path: transcript, last_assistant_message: message, cwd: root }),
    });
  };
  return { repo, git, commit, record, check, newAgent };
};

test('passes the real exit code through and stops nothing on the first failure', () => {
  const { record, check } = setUp();
  const run = record('tester', 'echo one', 'exit 3', 'echo three');
  assert.equal(run.status, 3);
  assert.match(run.stdout, /three/);
  assert.equal(check('tester').status, 1);
  assert.match(check('tester').stdout, /^FAILED/);
});

test('a pass stays valid when the tested files are committed, and is stale after a change', () => {
  const { repo, git, commit, record, check } = setUp();
  writeFileSync(path.join(repo, 'b.txt'), 'new and untracked');
  assert.equal(record('tester', 'echo ok').status, 0);
  assert.equal(check('tester').status, 2, 'the commit does not hold b.txt yet');
  git('add', '-A'); git('commit', '-q', '-m', 'x');
  assert.equal(check('tester').status, 0);
  commit('a.txt', '2');
  assert.equal(check('tester').status, 2);
});

test('one agent\'s run does not count as another\'s, and the latest run wins', () => {
  const { record, check } = setUp();
  record('dev', 'echo ok');
  assert.equal(check('tester,reviewer').status, 2);
  record('tester', 'exit 1');
  record('reviewer', 'echo ok');
  assert.equal(check('tester,reviewer').status, 0);
});

test('a pass after a failure on the same code is flaky, until the code changes', () => {
  const { repo, commit, record, check } = setUp();
  const flip = path.join(repo, '..', 'flip');
  const flaky = `node -e "const f=require('fs'),p='../flip';if(!f.existsSync(p)){f.writeFileSync(p,'');process.exit(1)}"`;
  assert.equal(record('dev', flaky).status, 1);
  const second = record('tester', flaky);
  assert.equal(second.status, 0);
  assert.match(second.stdout, /flaky, not fixed/);
  assert.equal(check('tester').status, 3);
  assert.match(check('tester').stdout, /^FLAKY/);
  commit('a.txt', '2');
  assert.doesNotMatch(record('tester', flaky).stdout, /flaky/);
  assert.equal(check('tester').status, 0);
  rmSync(flip);
});

test('repeating a command counts its failures and is never a card\'s run', () => {
  const { repo, check } = setUp();
  const repeat = (command, times = '4') => spawnSync(process.execPath, [RUNNER, '--by', 'tester', '--repeat', times, command], { cwd: repo, encoding: 'utf8' });
  const everySecond = `node -e "const f=require('fs'),p='../n',n=f.existsSync(p)?+f.readFileSync(p):0;f.writeFileSync(p,String(n+1));process.exit(n%2)"`;
  const run = repeat(everySecond);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /repeated: 2 of 4 failed/);
  assert.equal(repeat('echo ok').status, 0);
  assert.equal(repeat('echo ok', '1').status, 2);
  assert.equal(check('tester').status, 2);
});

test('leaves the staged files alone and is visible from another worktree', () => {
  const { repo, git, record } = setUp();
  writeFileSync(path.join(repo, 'c.txt'), 'c');
  record('dev', 'echo ok');
  assert.equal(git('status', '--porcelain').stdout.trim(), '?? c.txt');
  git('add', '-A'); git('commit', '-q', '-m', 'x');
  git('worktree', 'add', '-q', '--detach', '../wt');
  assert.equal(spawnSync(process.execPath, [RUNNER, '--check', '--by', 'dev'], { cwd: path.join(repo, '../wt') }).status, 0);
});

test('a cheap check that fails stops the run before the tests', () => {
  const { record, check } = setUp();
  const run = record('tester', '--first', 'exit 4', '--first', 'echo typecheck', 'echo slow-tests');
  assert.equal(run.status, 4);
  assert.doesNotMatch(run.stdout, /slow-tests|typecheck/);
  assert.equal(check('tester').status, 1);
  assert.match(record('tester', '--first', 'echo lint', 'echo slow-tests').stdout, /lint[\s\S]*slow-tests/);
  assert.equal(record('dev', '--first', 'echo only-typecheck').status, 0);
});

test('refuses a run with no command, and an agent asking for a whole suite', () => {
  const { repo, record } = setUp();
  assert.equal(record('dev').status, 2);
  const run = (scope) => spawnSync(process.execPath, [RUNNER, '--by', 'tester', '--scope', scope, 'echo ran'], { cwd: repo, encoding: 'utf8' });
  assert.equal(run('related').status, 0);
  assert.equal(run('everything').status, 2);
  assert.doesNotMatch(run('everything').stdout, /ran/);
});

const FULL = 'echo full-suite';
const setUpWithOrigin = () => {
  const it = setUp();
  const origin = path.join(it.repo, '..', 'origin.git');
  spawnSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  it.git('remote', 'add', 'origin', origin);
  it.git('push', '-q', '-u', 'origin', 'main');
  it.git('checkout', '-q', '-b', 'us-7-files');
  const mergeCheck = (...commands) => spawnSync(process.execPath, [RUNNER, '--merge-check', ...commands], { cwd: it.repo, encoding: 'utf8' });
  return { ...it, mergeCheck };
};

test('the merge check runs once on the same files, on the branch and then on main', () => {
  const { git, commit, mergeCheck } = setUpWithOrigin();
  commit('a.txt', '2');
  const first = mergeCheck('--first', 'echo lint', FULL);
  assert.equal(first.status, 0);
  assert.match(first.stdout, /full-suite[\s\S]*recorded: PASSED · by merge-check · merge/);
  const again = mergeCheck('--first', 'echo lint', FULL);
  assert.equal(again.status, 0);
  assert.match(again.stdout, /^ALREADY PASSED/);
  git('checkout', '-q', 'main');
  git('merge', '-q', '--squash', 'us-7-files');
  git('commit', '-q', '-m', 'squashed');
  git('push', '-q');
  assert.match(mergeCheck('--first', 'echo lint', FULL).stdout, /^ALREADY PASSED/, 'the squash put the same files on main');
  assert.match(mergeCheck('echo another suite').stdout, /recorded: PASSED/, 'a pass of other commands proves nothing about these');
  commit('a.txt', '3');
  assert.match(mergeCheck('--first', 'echo lint', FULL).stdout, /recorded: PASSED/);
});

test('a card\'s pass never stands in for the feature\'s full run, and the full run covers the next session start', () => {
  const { git, commit, mergeCheck } = setUpWithOrigin();
  const card = ['echo code-tests', 'echo smoke'];
  commit('a.txt', '2');
  assert.equal(mergeCheck(...card).status, 0);
  const full = mergeCheck(...card, 'echo browser-tests');
  assert.match(full.stdout, /code-tests[\s\S]*smoke[\s\S]*browser-tests[\s\S]*recorded: PASSED/);
  commit('a.txt', '3');
  assert.equal(mergeCheck(...card, 'exit 6').status, 1, 'a red browser test stops the merge');
  commit('a.txt', '4');
  assert.equal(mergeCheck(...card, 'echo browser-tests').status, 0);
  git('push', '-q', 'origin', 'HEAD:main');
  assert.match(mergeCheck(...card).stdout, /^ALREADY PASSED/);
});

test('related tests, a failure and a flaky pass never stand in for the merge check', () => {
  const { repo, commit, record, mergeCheck } = setUpWithOrigin();
  commit('a.txt', '2');
  record('tester', 'echo related');
  assert.match(mergeCheck(FULL).stdout, /recorded: PASSED/);
  commit('a.txt', '3');
  const flaky = `node -e "process.exit(require('fs').existsSync('../fixed') ? 0 : 5)"`;
  assert.equal(mergeCheck(flaky).status, 1);
  writeFileSync(path.join(repo, '..', 'fixed'), '');
  assert.equal(mergeCheck(flaky).status, 3, 'passed after failing on the same files');
  const again = mergeCheck(flaky);
  assert.equal(again.status, 3, 'still flaky, without a new run');
  assert.match(again.stdout, /^ALREADY PASSED after failing/);
  assert.equal(mergeCheck('--first', FULL).status, 2, 'cheap checks alone are no suite');
  commit('a.txt', '4');
  assert.equal(mergeCheck(FULL).status, 0);
  record('tester', 'exit 1');
  assert.doesNotMatch(mergeCheck(FULL).stdout, /ALREADY PASSED/, 'something failed on these files after the pass');
});

test('the merge check refuses files that would not reach main as they are', () => {
  const { repo, git, commit, mergeCheck } = setUpWithOrigin();
  writeFileSync(path.join(repo, 'forgotten.txt'), 'not committed');
  const dirty = mergeCheck(FULL);
  assert.equal(dirty.status, 2);
  assert.match(dirty.stderr, /forgotten\.txt/);
  mkdirSync(path.join(repo, 'team'));
  writeFileSync(path.join(repo, 'team', 'log.jsonl'), 'a tracked team/ changes with every step');
  git('add', '-A', '--', 'team'); git('commit', '-q', '-m', 'x');
  commit('a.txt', '2');
  assert.equal(mergeCheck(FULL).status, 0);
  writeFileSync(path.join(repo, 'team', 'log.jsonl'), 'one more line');
  assert.match(mergeCheck(FULL).stdout, /^ALREADY PASSED/);
  git('checkout', '-q', '--', 'team');
  git('checkout', '-q', 'main');
  commit('b.txt', 'main moved');
  git('push', '-q');
  git('checkout', '-q', 'us-7-files');
  const behind = mergeCheck(FULL);
  assert.equal(behind.status, 2, 'passed before, but main moved');
  assert.match(behind.stderr, /behind origin\/main/);
  git('merge', '-q', '--no-edit', 'main');
  assert.match(mergeCheck(FULL).stdout, /recorded: PASSED/);
  git('remote', 'set-url', 'origin', path.join(repo, '..', 'gone.git'));
  assert.equal(mergeCheck(FULL).status, 2);
});

test('a dev may finish while old tests the plan changes are still red, and no other failure is let through', () => {
  const { repo, git, record, check, newAgent } = setUpWithOrigin();
  const put = (file, text) => { mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); writeFileSync(path.join(repo, file), text); };
  const save = () => { git('add', '-A'); git('commit', '-q', '-m', 'x'); };
  const plan = (...lines) => put('team/plans/US-7.md', `## Test list\n1. x\n\n## Old tests that change\n${lines.join('\n')}\n\n## Amendments\n- tests/kept.txt — not part of the list\n`);
  git('checkout', '-q', 'main');
  put('.gitignore', '/team/\n');
  put('tests/old one.txt', 'old');
  put('tests/kept.txt', 'old');
  put('src/real.txt', 'old');
  save(); git('push', '-q'); git('checkout', '-q', 'us-7-files'); git('merge', '-q', 'main');
  put('src/real.txt', 'new'); save();
  // Fails when a test file still expects the old behavior.
  const suite = `node -e "const fs=require('fs');process.exit(fs.readdirSync('tests').some((f)=>f.endsWith('.txt')&&fs.readFileSync('tests/'+f,'utf8')==='old')?1:0)"`;

  plan('- `tests/old one.txt` — expects the new value');
  assert.equal(record('dev', suite).status, 1, 'tests/kept.txt is not on the list');
  assert.equal(newAgent()().status, 2);
  plan('- `tests/old one.txt` (1 case): expects the new value', '- tests/kept.txt: the same', '- src/real.txt — not a test', '- tests — a whole folder');
  const run = record('dev', suite);
  assert.equal(run.status, 0);
  assert.match(run.stdout, /left out[^\n]*\n  tests\/old one\.txt\n  tests\/kept\.txt\n\n/);
  assert.match(run.stdout, /but run: src\/real\.txt \(not a test file\)/);
  assert.doesNotMatch(run.stdout, /flaky/);
  assert.equal(newAgent()().status, 0);
  assert.equal(git('status', '--short').stdout, '', 'every file is back');
  assert.equal(record('dev', suite, 'exit 4').status, 4, 'another failure still counts');
  assert.equal(record('tester', suite).status, 1, 'only dev leaves them out');
  assert.equal(check('tester').status, 1);

  renameSync(path.join(repo, 'tests', 'kept.txt'), path.join(repo, 'tests', 'kept.txt.set-aside'));
  assert.equal(record('dev', suite).status, 0);
  assert.equal(git('status', '--short').stdout, '', 'a killed run is cleaned up by the next one');

  put('tests/kept.txt', 'old, edited by tester'); put('tests/old one.txt', 'old'); save();
  assert.match(record('dev', suite).stdout, /but run: tests\/kept\.txt \(already updated/);

  // Another card changes the same test on main: here it is still the old one.
  git('checkout', '-q', 'main'); put('tests/old one.txt', 'changed by another card'); save(); git('push', '-q'); git('checkout', '-q', 'us-7-files');
  assert.equal(record('dev', suite).status, 0);
});

test('a builder with passing tests may finish', () => {
  const { record, newAgent } = setUp();
  record('dev', 'echo ok');
  assert.equal(newAgent()().status, 0);
});

test('a builder with failing or missing tests goes back, three times at most', () => {
  const { record, newAgent } = setUp();
  const stop = newAgent();
  assert.equal(stop().status, 2);
  assert.match(stop().stderr, /no recorded test run/);
  record('dev', 'echo broken && exit 1');
  const third = stop();
  assert.equal(third.status, 2);
  assert.match(third.stderr, /broken/);
  const fourth = stop();
  assert.equal(fourth.status, 0);
  assert.match(JSON.parse(fourth.stdout).systemMessage, /without passing tests/);
});

test('a question, or a dispatch it cannot place, is never held back', () => {
  const { newAgent } = setUp();
  assert.equal(newAgent()('QUESTION — technical — the old test contradicts the plan').status, 0);
  assert.equal(newAgent('Task: no worktree named').status ?? newAgent('Task: no worktree named')().status, 0);
  assert.equal(spawnSync(process.execPath, [CHECK], { input: '' }).status, 0);
});

test('the standards check runs first by itself, reads the main checkout\'s glossary, and stops the tests', () => {
  const { repo, git, commit, record, check } = setUp();
  commit('.gitignore', '/team/\n/.worktrees/\n');
  mkdirSync(path.join(repo, 'team'));
  writeFileSync(path.join(repo, 'team', 'architecture.md'), '## Glossary\nWorkout — a planned set · banned: routine\n');
  git('worktree', 'add', '-q', '-b', 'us-1', '.worktrees/us-1');
  const worktree = path.join(repo, '.worktrees', 'us-1');
  const run = (...args) => spawnSync(process.execPath, [RUNNER, '--by', 'dev', ...args], { cwd: worktree, encoding: 'utf8' });
  const save = (text) => {
    writeFileSync(path.join(worktree, 'a.ts'), text);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'x'], { cwd: worktree });
  };
  writeFileSync(path.join(worktree, 'a.ts'), '');
  git('-C', worktree, 'add', '-A');
  save('const routine = 1\n');
  const red = run('echo tests-ran');
  assert.equal(red.status, 1);
  assert.match(red.stdout, /a\.ts:1  \[names\]/);
  assert.doesNotMatch(red.stdout, /tests-ran/);
  save('const workout = 1\n');
  assert.equal(run('echo tests-ran').status, 0);
  const read = run('--check');
  assert.equal(read.status, 0);
  assert.match(read.stdout, /check-standards\.mjs\n  exit 0/);
  assert.equal(record('tester', 'echo ok').status, 0);
  assert.equal(check('tester').status, 0);
});
