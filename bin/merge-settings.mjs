#!/usr/bin/env node
// Adds the team's hooks to a project's .claude/settings.json and changes nothing else in
// it. Shared by both installers: cli.mjs imports it, install.sh runs it.
//   node bin/merge-settings.mjs <check|write> <template settings.json> <project settings.json>
// Prints one word: add | merge | same | unreadable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const SCRIPT = /\.claude\/hooks\/[\w-]+\.mjs/;
const scriptOf = (hook) => JSON.stringify([hook.command, hook.args]).match(SCRIPT)?.[0];

/** What installing would do to the project's settings: { status, text }. */
export const planSettings = (templateFile, projectFile) => {
  const template = readFileSync(templateFile, 'utf8');
  if (!existsSync(projectFile)) return { status: 'add', text: template };
  const current = readFileSync(projectFile, 'utf8');
  let settings;
  try { settings = JSON.parse(current.replace(/^\uFEFF/, '')); } catch { return { status: 'unreadable', text: current }; }
  const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
  if (!isObject(settings) || (settings.hooks !== undefined && !isObject(settings.hooks))) return { status: 'unreadable', text: current };

  const wanted = JSON.parse(template).hooks;
  const existing = settings.hooks ?? {};
  const isInstalled = Object.entries(wanted).every(([event, groups]) =>
    groups.every((group) => (existing[event] ?? []).some((g) => isDeepStrictEqual(g, group))));
  if (isInstalled) return { status: 'same', text: current };

  // Ours are recognised by script path, so an older version of an entry is replaced.
  const ours = new Set(Object.values(wanted).flat().flatMap((group) => group.hooks.map(scriptOf)));
  const hooks = {};
  for (const [event, groups] of Object.entries(existing)) {
    const kept = groups.flatMap((group) => {
      const theirs = (group.hooks ?? []).filter((hook) => !ours.has(scriptOf(hook)));
      if (theirs.length === (group.hooks ?? []).length) return [group];
      return theirs.length ? [{ ...group, hooks: theirs }] : [];
    });
    if (kept.length) hooks[event] = kept;
  }
  for (const [event, groups] of Object.entries(wanted)) hooks[event] = [...(hooks[event] ?? []), ...groups];
  const indent = current.match(/^([ \t]+)"/m)?.[1] ?? '  ';
  return { status: 'merge', text: `${JSON.stringify({ ...settings, hooks }, null, indent)}\n` };
};

export const applySettings = (plan, projectFile) => {
  if (plan.status !== 'add' && plan.status !== 'merge') return;
  mkdirSync(path.dirname(projectFile), { recursive: true });
  writeFileSync(projectFile, plan.text);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, templateFile, projectFile] = process.argv.slice(2);
  const plan = planSettings(templateFile, projectFile);
  if (mode === 'write') applySettings(plan, projectFile);
  console.log(plan.status);
}
