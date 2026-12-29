// The guard blocks what destroys work or skips the merge check, and nothing else.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const GUARD = fileURLToPath(new URL('../template/hooks/guard-git.mjs', import.meta.url));
const root = mkdtempSync(path.join(os.tmpdir(), 'guard-'));
const project = path.join(root, 'project');
const other = path.join(root, 'other');
after(() => rmSync(root, { recursive: true, force: true }));

const git = (cwd, ...args) => spawnSync('git', args, { cwd });
for (const dir of [project, other]) {
  mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init');
}
mkdirSync(path.join(project, 'team'));
const setMergeGate = (up) => writeFileSync(path.join(project, 'team/state.md'), up ? 'merge: manual\n' : 'wip: 4\n');
setMergeGate(true);
git(project, 'worktree', 'add', '-q', path.join(project, '.worktrees/us-1'), '-b', 'us-1');

const run = (input) => spawnSync(process.execPath, [GUARD], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
const guard = (command, cwd = project) => run(JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd }));

const BLOCKED = [
  'git reset --hard',
  'git reset --hard origin/main',
  'cd x && git reset --hard HEAD~1',
  'git -C .worktrees/us-1 reset --hard',
  'git clean -fd',
  'git clean -xdf',
  'git clean --force',
  'git checkout -- .',
  'git checkout .',
  'git checkout -f main',
  'git restore .',
  'git restore --staged --worktree .',
  'git stash drop',
  'git stash clear',
  'git stash drop stash@{0}',
  'git worktree remove --force .worktrees/us-1',
  'git worktree remove -f x',
  'git push --force',
  'git push -f origin us-1',
  'git push origin +us-1',
  'git push --force-with-lease',
  'git push --no-verify',
  'git commit --no-verify -m "x"',
  'git commit -nm x',
  'git push origin main',
  'git push -u origin main',
  'git push origin HEAD:main',
  'git push origin us-1:refs/heads/main',
  'git push',
  'bash -c "git reset --hard"',
  'sh -lc \'git clean -fd\'',
  'sudo git reset --hard',
  'FOO=1 git reset --hard',
  'echo $(git stash clear)',
  'git.exe reset --hard',
  '"C:\\Program Files\\Git\\cmd\\git.exe" reset --hard',
  'powershell -Command "git reset --hard"',
  'if true; then git reset --hard; fi',
  'gh pr merge 3 --squash --admin',
  'gh repo delete a/b --yes',
  'gh api -X DELETE repos/a/b/branches/main/protection',
  'git status\ngit reset --hard',
  'git switch --discard-changes main',
];

const ALLOWED = [
  'git status',
  'git reset HEAD~1',
  'git reset --soft HEAD~1',
  'git clean -n',
  'git clean -fdn',
  'git checkout -b us-2',
  'git checkout main',
  'git checkout src/a.ts',
  'git restore src/a.ts',
  'git restore --staged .',
  'git stash',
  'git stash pop',
  'git stash list',
  'git worktree remove .worktrees/us-1',
  'git worktree add --no-track .worktrees/us-1 -b us-1-x origin/main',
  'git push -u origin us-1',
  'git -C .worktrees/us-1 push',
  'git push origin --delete us-1',
  'git commit -m "undo git reset --hard"',
  'git commit -am "never use --force"',
  "git commit -F - <<'EOF'\ngit reset --hard\ngit push --force\nEOF",
  'cat > b.md <<EOF\ngit clean -fd\nEOF\ngh pr create --body-file b.md',
  'grep -rn "git push --force" .',
  'echo "git reset --hard"',
  'gh pr merge 3 --squash --auto --delete-branch --subject "feat: x (#3)"',
  'gh api repos/a/b/branches/main/protection',
  'gh api -X PUT "repos/a/b/branches/main/protection"',
  'git merge --ff-only origin/main',
  'git add . && git commit -m x',
  'git add -A',
  '# git reset --hard',
  'npm test',
  'git log --format=%H -n 1',
  'git branch -D us-1',
  'git revert HEAD',
  'git fetch origin main',
  'git diff origin/main...HEAD --name-only',
  '$body = @"\ngit reset --hard\n"@\ngh pr create --body $body',
];

for (const command of BLOCKED) {
  test(`blocks ${JSON.stringify(command)}`, () => {
    const result = guard(command);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Blocked by teamclaude/);
  });
}

for (const command of ALLOWED) {
  test(`allows ${JSON.stringify(command)}`, () => assert.equal(guard(command).status, 0));
}

test('the scaffold may go to main before the merge gate exists', () => {
  setMergeGate(false);
  assert.equal(guard('git push -u origin main').status, 0);
  setMergeGate(true);
});

test('main of another repo is not guarded', () => {
  const dir = other.replaceAll('\\', '/');
  assert.equal(guard('git push origin main', other).status, 0);
  assert.equal(guard(`git -C "${dir}" push origin main`).status, 0);
  assert.equal(guard(`cd "${dir}" && git push`).status, 0);
});

test('a plain push from a story worktree is fine', () => {
  assert.equal(guard('git push', path.join(project, '.worktrees/us-1')).status, 0);
});

test('input it cannot read lets the command through', () => {
  for (const input of ['', '{}', 'nope', '{"tool_input":{"command":5}}']) assert.equal(run(input).status, 0);
});
