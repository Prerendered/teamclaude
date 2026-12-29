// Both installers put the same files down and leave a project's own settings alone.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HOOKS = JSON.parse(readFileSync(path.join(ROOT, 'template/settings.json'), 'utf8')).hooks;
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const INSTALLERS = {
  'cli.mjs': {
    init: (cwd, ...flags) => spawnSync(process.execPath, [path.join(ROOT, 'bin/cli.mjs'), 'init', ...flags], { cwd, encoding: 'utf8' }),
    update: (cwd, ...flags) => spawnSync(process.execPath, [path.join(ROOT, 'bin/cli.mjs'), 'update', ...flags], { cwd, encoding: 'utf8' }),
  },
  'install.sh': {
    init: (cwd, ...flags) => spawnSync('bash', [path.join(ROOT, 'install.sh'), '--local', ...flags], { cwd, encoding: 'utf8' }),
    update: (cwd, ...flags) => spawnSync('bash', [path.join(ROOT, 'install.sh'), '--local', '--update', ...flags], { cwd, encoding: 'utf8' }),
  },
};

const newProject = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'install-'));
  roots.push(dir);
  spawnSync('git', ['init', '-q'], { cwd: dir });
  return dir;
};
const settingsOf = (dir) => JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'));
const writeSettings = (dir, text) => {
  mkdirSync(path.join(dir, '.claude'), { recursive: true });
  writeFileSync(path.join(dir, '.claude/settings.json'), text);
};
const ok = (result) => { assert.equal(result.status, 0, result.stderr); return result.stdout; };

for (const [name, installer] of Object.entries(INSTALLERS)) {
  test(`${name}: a new install has the hooks, and they load`, () => {
    const dir = newProject();
    ok(installer.init(dir));
    assert.deepEqual(settingsOf(dir).hooks, HOOKS);
    assert.deepEqual(readdirSync(path.join(dir, '.claude/hooks')).sort(), ['check-stop.mjs', 'guard-git.mjs']);
    assert.ok(existsSync(path.join(dir, '.claude/skills/project-setup/SKILL.md')));
    assert.ok(existsSync(path.join(dir, '.claude/skills/design-system/serve-screens.mjs')));
    assert.match(readFileSync(path.join(dir, 'team/design.md'), 'utf8'), /^## Screens\n[\s\S]*?^Source: none$/m);
    for (const hook of ['check-stop.mjs', 'guard-git.mjs']) {
      const run = spawnSync(process.execPath, [path.join(dir, '.claude/hooks', hook)], { input: '{}', encoding: 'utf8' });
      assert.equal(run.status, 0);
      assert.equal(run.stderr, '');
    }
  });

  test(`${name}: update keeps the project's settings and hooks, backs up, and repeats cleanly`, () => {
    const dir = newProject();
    ok(installer.init(dir));
    const own = { type: 'command', command: 'bun run lint' };
    const old = { matcher: 'Bash', hooks: [{ type: 'command', command: 'node .claude/hooks/guard-git.mjs' }, own] };
    writeSettings(dir, JSON.stringify({ model: 'opus', permissions: { deny: ['Read(.env)'] }, hooks: { PreToolUse: [old], Stop: [{ hooks: [own] }] } }, null, 4));
    writeFileSync(path.join(dir, '.claude/hooks/mine.sh'), 'echo mine');
    const before = readFileSync(path.join(dir, '.claude/settings.json'), 'utf8');

    assert.match(ok(installer.update(dir, '--dry-run')), /merge\s+\.claude\/settings\.json/);
    assert.equal(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'), before);

    ok(installer.update(dir));
    const settings = settingsOf(dir);
    assert.equal(settings.model, 'opus');
    assert.deepEqual(settings.permissions, { deny: ['Read(.env)'] });
    assert.deepEqual(settings.hooks.Stop, [{ hooks: [own] }]);
    assert.deepEqual(settings.hooks.PreToolUse, [{ matcher: 'Bash', hooks: [own] }, ...HOOKS.PreToolUse]);
    assert.deepEqual(settings.hooks.SubagentStop, HOOKS.SubagentStop);
    assert.ok(existsSync(path.join(dir, '.claude/hooks/mine.sh')));
    const backup = path.join(dir, '.teamclaude-backup', readdirSync(path.join(dir, '.teamclaude-backup'))[0]);
    assert.equal(readFileSync(path.join(backup, '.claude/settings.json'), 'utf8'), before);

    const merged = readFileSync(path.join(dir, '.claude/settings.json'), 'utf8');
    ok(installer.update(dir));
    assert.equal(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'), merged);
  });

  test(`${name}: settings it can't parse are left alone, and it says so`, () => {
    const dir = newProject();
    ok(installer.init(dir));
    const text = '{\n  // my note\n  "model": "opus"\n}\n';
    writeSettings(dir, text);
    assert.match(ok(installer.update(dir)), /isn't plain JSON/);
    assert.equal(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'), text);
  });
}

test('both installers produce the same tree', () => {
  const tree = (dir) => spawnSync('git', ['ls-files', '-o', '-c'], { cwd: dir, encoding: 'utf8' }).stdout;
  const [a, b] = Object.values(INSTALLERS).map((installer) => { const dir = newProject(); ok(installer.init(dir)); return tree(dir); });
  assert.equal(a, b);
});
