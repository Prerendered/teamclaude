#!/usr/bin/env node
// SubagentStop hook for the builders (dev, refactor): sends one back to work when it
// finishes with failing or missing tests. It runs no tests, it only reads what
// run-tests.mjs recorded, so it costs no test time. Tester is left out on purpose: a red
// test is often its correct result.
// After three tries it lets the agent go, so a check that can't pass never traps it;
// tester, the reviewer, and the merge check still follow.
// Exit 2 sends the agent back; anything unexpected lets it finish.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { lastRun } from '../skills/standards/run-tests.mjs';

const MAX_TRIES = 3;

const readInput = () => {
  try { return JSON.parse(readFileSync(0, 'utf8')); } catch { return {}; }
};

// The dispatch names the worktree on a `Workdir:` line, which is the agent's prompt.
const workdirOf = (transcript) => {
  if (!transcript || !existsSync(transcript)) return '';
  let found = '';
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    if (!line.includes('Workdir:')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.type !== 'user') continue;
    const content = entry.message?.content;
    const text = typeof content === 'string' ? content
      : (content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n');
    found = text.match(/^\s*Workdir:\s*[`"']?(.+?)[`"']?\s*(?:\(.*)?$/m)?.[1].trim() ?? found;
  }
  // Git Bash writes C:\repo as /c/repo, which Node on Windows can't open.
  return process.platform === 'win32' ? found.replace(/^\/([a-z])\//i, '$1:/') : found;
};

const main = () => {
  const input = readInput();
  // A QUESTION means the work is paused on purpose.
  if (/^\W*QUESTION\b/m.test(input.last_assistant_message ?? '')) return;
  const workdir = workdirOf(input.agent_transcript_path);
  if (!workdir || !existsSync(workdir)) return;

  const run = lastRun(workdir, ['dev', 'refactor']);
  const triesFile = path.join(tmpdir(), `teamclaude-stop-${String(input.agent_id ?? 'agent').replace(/\W/g, '')}`);
  if (run?.exit === 0) { rmSync(triesFile, { force: true }); return; }

  const tries = existsSync(triesFile) ? Number(readFileSync(triesFile, 'utf8')) || 0 : 0;
  const problem = run
    ? `the last recorded run on your committed code failed:\n${run.commands.filter((c) => c.exit !== 0).map((c) => `$ ${c.command} (exit ${c.exit})\n${c.tail}`).join('\n')}`
    : 'there is no recorded test run on your committed code. Commit, then run your step\'s checks and tests through .claude/skills/standards/run-tests.mjs.';
  if (tries >= MAX_TRIES) {
    rmSync(triesFile, { force: true });
    console.log(JSON.stringify({ systemMessage: `teamclaude: ${input.agent_type ?? 'an agent'} finished without passing tests in ${path.basename(workdir)} after ${MAX_TRIES} tries.` }));
    return;
  }
  writeFileSync(triesFile, String(tries + 1));
  console.log('teamclaude: tests are not passing');
  console.error(`You can't finish yet: ${problem}\nFix the code, commit, and run them again. Never edit a test to make it pass. If a failing old test contradicts the plan and isn't on its list of old tests that change, or you can't fix it, return a QUESTION instead.`);
  process.exitCode = 2;
};

try { main(); } catch { /* a broken check must not trap an agent */ }
