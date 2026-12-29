#!/usr/bin/env node
// PreToolUse hook: stops git and gh commands that destroy work nobody can get back, or
// that go around the merge check. It reads the command text only, so it catches the
// slip an agent usually makes, not a deliberate disguise.
// Exit 2 blocks the command and shows the reason; anything unexpected lets it through.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const readInput = () => {
  try { return JSON.parse(readFileSync(0, 'utf8')); } catch { return {}; }
};

// Text that is data, not commands: bash here-documents and PowerShell here-strings.
const stripHereDocs = (text) => text
  .replace(/<<-?\s*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\n|$)/g, '$3\n')
  .replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, '""');

// Git Bash writes C:\repo as /c/repo, which Node on Windows can't resolve.
const resolveDir = (from, to) => path.resolve(from, process.platform === 'win32' ? to.replace(/^\/([a-z])(?=\/|$)/i, '$1:/') : to);

/** Splits a command line into its simple commands, each a list of words. */
const parse = (text) => {
  const commands = [];
  let words = [], word = '', open = false, quote = '';
  const endWord = () => { if (open) words.push(word); word = ''; open = false; };
  const endCommand = () => { endWord(); if (words.length) commands.push(words); words = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"' && '"\\$`'.includes(text[i + 1])) word += text[++i];
      else word += c;
    } else if (c === '"' || c === "'") { quote = c; open = true; }
    // Outside quotes a backslash escapes only shell characters, so Windows paths survive.
    else if (c === '\\' && /[\s"'\\;&|()]/.test(text[i + 1] ?? '')) { if (text[++i] !== '\n') { word += text[i]; open = true; } }
    else if (c === '#' && !open) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; }
    else if (/[;&|\n(){}`]/.test(c)) endCommand();
    else if (/\s/.test(c)) endWord();
    else { word += c; open = true; }
  }
  endCommand();
  return commands;
};

const has = (args, ...flags) => args.some((a) => flags.includes(a));
const shortFlag = (args, letter) => args.some((a) => new RegExp(`^-[A-Za-z]*${letter}`).test(a));
const isWholeTree = (a) => ['.', './', ':/', ':/.', '*', ':(top)'].includes(a);

// Once cicd has set up the merge gate, state.md carries a `merge:` line. Before that,
// the scaffold commit goes straight to main on purpose.
const mergeGateIsUp = (projectDir) => {
  const state = path.join(projectDir, 'team', 'state.md');
  return existsSync(state) && /^merge:\s*\S/m.test(readFileSync(state, 'utf8'));
};

const repoOf = (dir) => {
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return path.resolve(dir, common).toLowerCase();
  } catch { return ''; }
};

const currentBranch = (dir) => {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
};

const pushesToMain = (args, dir) => {
  const [, ...refs] = args.filter((a) => !a.startsWith('-'));
  if (!refs.length) return currentBranch(dir) === 'main';
  return refs.some((ref) => {
    const target = ref.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//, '');
    return target === 'main' || (target === 'HEAD' && currentBranch(dir) === 'main');
  });
};

const checkGit = (sub, args, dir, projectDir) => {
  if (sub === 'reset' && has(args, '--hard')) return 'git reset --hard throws away uncommitted work. Undo a commit with `git revert`, or one file with `git restore <file>`.';
  if (sub === 'clean' && (shortFlag(args, 'f') || has(args, '--force')) && !shortFlag(args, 'n') && !has(args, '--dry-run')) return 'git clean -f deletes files git never saved. Delete the files you made by name.';
  if (sub === 'checkout' && args.some(isWholeTree)) return 'This throws away every uncommitted change. Restore the files you mean by name.';
  if (sub === 'checkout' && (shortFlag(args, 'f') || has(args, '--force'))) return 'A forced checkout throws away uncommitted work. Commit first.';
  if (sub === 'switch' && (shortFlag(args, 'f') || has(args, '--force', '--discard-changes'))) return 'A forced switch throws away uncommitted work. Commit first.';
  if (sub === 'restore' && args.some(isWholeTree) && !(has(args, '--staged', '-S') && !has(args, '--worktree', '-W'))) return 'This throws away every uncommitted change. Restore the files you mean by name.';
  if (sub === 'stash' && has(args.slice(0, 1), 'drop', 'clear')) return 'Dropping a stash loses the work in it. Leave it, and tell the Overseer it is there.';
  if (sub === 'worktree' && args[0] === 'remove' && (shortFlag(args.slice(1), 'f') || has(args, '--force'))) return 'A forced removal deletes uncommitted work in that worktree. Commit and push it, or escalate.';
  if (sub === 'commit' && (has(args, '--no-verify') || args.some((a) => /^-[aeiopqsvz]*n/.test(a)))) return '--no-verify skips the project\'s own checks. Fix what they report.';
  if (sub === 'push') {
    if (has(args, '--no-verify')) return '--no-verify skips the project\'s own checks. Fix what they report.';
    if (shortFlag(args.filter((a) => !a.startsWith('--')), 'f') || args.some((a) => /^--force/.test(a) || a === '--mirror' || /^\+\S/.test(a))) return 'A forced push can erase commits on GitHub. Add a new commit, or merge origin into the branch.';
    if (mergeGateIsUp(projectDir) && repoOf(dir) === repoOf(projectDir) && pushesToMain(args, dir)) return 'Main only changes through a PR that passed the full test suite. Push the ticket branch.';
  }
  return '';
};

const checkGh = (args) => {
  if (args[0] === 'pr' && args[1] === 'merge' && has(args, '--admin')) return '--admin merges without the required check. Wait for it to pass.';
  if (args[0] === 'repo' && args[1] === 'delete') return 'Deleting a repository is the User\'s to do.';
  if (args[0] === 'api' && args.some((a) => /\/protection(\/|$)/.test(a)) && args.some((a, i) => /^(-X|--method)=?DELETE$/i.test(a) || (/^(-X|--method)$/.test(a) && /^DELETE$/i.test(args[i + 1] ?? '')))) return 'Branch protection is what keeps untested code off main. Changing it is the User\'s call.';
  return '';
};

const SHELLS = /^(ba|z|da)?sh(\.exe)?$|^(pwsh|powershell)(\.exe)?$|^cmd(\.exe)?$/i;
const PREFIXES = new Set(['sudo', 'command', 'exec', 'time', 'env', 'nohup', 'then', 'do', 'else', 'if', 'while', '!', '&']);

/** The reason to block, or '' when every command in `text` is fine. */
const inspect = (text, cwd, projectDir, depth = 0) => {
  let dir = cwd;
  for (let words of parse(stripHereDocs(text))) {
    while (words.length && (PREFIXES.has(words[0]) || /^\w+=/.test(words[0]))) words = words.slice(1);
    if (!words.length) continue;
    const name = path.basename(words[0].replace(/\\/g, '/')).toLowerCase().replace(/\.exe$/, '');
    let args = words.slice(1);
    if (['cd', 'pushd', 'set-location'].includes(name) && args.length) { dir = resolveDir(dir, args.at(-1)); continue; }
    if (SHELLS.test(name) && depth < 3) {
      const at = args.findIndex((a) => /^(-[a-z]*c|-command|\/c)$/i.test(a));
      const reason = at >= 0 && args[at + 1] ? inspect(args.slice(at + 1).join(' '), dir, projectDir, depth + 1) : '';
      if (reason) return reason;
      continue;
    }
    if (name === 'gh') { const reason = checkGh(args); if (reason) return reason; continue; }
    if (name !== 'git') continue;
    let at = dir;
    while (args.length && args[0].startsWith('-')) {
      if (args[0] === '-C') at = resolveDir(at, args[1] ?? '.');
      args = args.slice(['-C', '-c', '--git-dir', '--work-tree'].includes(args[0]) ? 2 : 1);
    }
    const reason = checkGit(args[0], args.slice(1), at, projectDir);
    if (reason) return reason;
  }
  return '';
};

const main = () => {
  const input = readInput();
  const command = input.tool_input?.command;
  if (typeof command !== 'string' || !/\b(git|gh)\b/i.test(command)) return;
  const cwd = input.cwd || process.cwd();
  const reason = inspect(command, cwd, process.env.CLAUDE_PROJECT_DIR || cwd);
  if (!reason) return;
  console.error(`Blocked by teamclaude (.claude/hooks/guard-git.mjs): ${reason} Don't look for another way to run it. If nothing else works, ask the User to run it.`);
  process.exitCode = 2;
};

try { main(); } catch { /* a broken guard must not stop the work */ }
