#!/usr/bin/env node
// Checks the standards a script can judge reliably, so they don't depend on a reviewer noticing.
//   node .claude/skills/standards/check-standards.mjs         what this branch adds, against origin/main
//   node .claude/skills/standards/check-standards.mjs --all   the whole repo, as a report (always exits 0)
// Only new lines and new files count: what main already holds never fails a card. A rule
// that would often be wrong is left out on purpose and stays with the reviewer.
// Exits 0 when clean, 1 with one line per violation, 2 when it couldn't check.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';

const MAX_COMPONENT_LINES = 150;
const EXCEPTIONS_FILE = '.claude/standards-exceptions.json';
const RULES = ['names', 'types', 'constants', 'readme', 'length', 'header', 'tests', 'comments', 'todo'];
const TS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts'];
const SLASH = [...TS, 'cs', 'rs'];
const HASH = ['py', 'sh', 'rb'];

// Banned for one domain term, yet normal words in any code (`isLoading`, `userSession`).
// Matching them by name alone would be wrong more often than right.
const EVERYDAY = new Set(`action activity app array base block body box call card case category change check class client
  code collection config content context count create data date day delete detail document edit element entity entry error
  event field file filter form format get group handler history id index info input instance item job key kind label level
  line link list load log map message meta method mode model module name node note number object option order output owner
  page parent part path period plan point position process profile program query range record reference report request
  resource response result role row run schedule score section series service session set setting slot source stage start
  state status step stop store sum summary system tag target task template test text time title token total track type
  unit update user value version view week work year`.split(/\s+/));

const git = (...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] });
const quiet = (...args) => { try { return git(...args); } catch { return ''; } };
const stop = (message) => { console.error(`standards: ${message}`); process.exit(2); };

const extension = (file) => path.posix.extname(file).slice(1).toLowerCase();
const folders = (file) => file.split('/').slice(0, -1);
const isIn = (file, ...names) => folders(file).some((folder) => names.includes(folder.toLowerCase()));

/** Splits code from comments, line by line. Strings are blanked in the code half. */
const separate = (text, ext) => {
  const code = [''], comments = [''];
  const slash = SLASH.includes(ext);
  let i = 0;
  const newline = () => { code.push(''); comments.push(''); };
  const blankTo = (end) => {
    for (; i < Math.min(end, text.length); i++) if (text[i] === '\n') newline();
    code[code.length - 1] += '""';
  };
  const endOf = (mark, from) => { const at = text.indexOf(mark, from); return at < 0 ? text.length : at + mark.length; };
  const quoted = (quote) => {
    let end = i + 1;
    while (end < text.length && text[end] !== quote && (quote === '`' || text[end] !== '\n')) end += text[end] === '\\' ? 2 : 1;
    return text[end] === quote ? end + 1 : end;
  };
  while (i < text.length) {
    const rest = text.slice(i, i + 12);
    if (text[i] === '\n') { newline(); i++; }
    else if ((slash && rest.startsWith('//')) || (HASH.includes(ext) && text[i] === '#' && (i === 0 || /\s/.test(text[i - 1])))) {
      const end = text.indexOf('\n', i);
      comments[comments.length - 1] += text.slice(i, end < 0 ? text.length : end);
      i = end < 0 ? text.length : end;
    } else if (slash && rest.startsWith('/*')) {
      for (const end = endOf('*/', i + 2); i < end; i++) {
        if (text[i] === '\n') newline();
        else comments[comments.length - 1] += text[i];
      }
    } else if (rest.startsWith('"""')) blankTo(endOf('"""', i + 3));
    else if (ext === 'cs' && /^(@\$?|\$@)"/.test(rest)) blankTo(endOf('"', text.indexOf('"', i) + 1));
    else if (ext === 'rs' && /^r#*"/.test(rest)) blankTo(endOf(`"${rest.match(/^r(#*)/)[1]}`, text.indexOf('"', i) + 1));
    else if (text[i] === '"' || (text[i] === '`' && TS.includes(ext))) blankTo(quoted(text[i]));
    // A lone ' is a lifetime in Rust and an apostrophe in JSX text.
    else if (text[i] === "'" && (!['rs', 'cs'].includes(ext) || /^'(\\.[^']{0,8}|[^\\'])'/.test(rest))) blankTo(quoted("'"));
    else { code[code.length - 1] += text[i]; i++; }
  }
  return { code, comments };
};

const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const plain = (text) => text.replace(/[*_`|]|^\s*-\s*/g, '').trim();
const bannedIn = (text) => text.match(/\bbanned:?[*_]*:?\s*([^·|]+)/i)?.[1];

/** The glossary's terms with their banned words, from lines (`Term — meaning · banned: a, b`) or a table with a Banned column. */
const readEntries = (lines) => {
  const entries = [];
  let columns = null;
  for (const line of lines) {
    const cells = /^\s*\|/.test(line) ? line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim()) : null;
    if (!cells) {
      columns = null;
      if (line.trim()) entries.push({ term: plain(line.split(/\s[—–-]\s|:/)[0]), list: bannedIn(line) });
    } else if (!columns) {
      columns = { term: Math.max(0, cells.findIndex((cell) => /^\W*(?:term|name|word)\b/i.test(cell))), banned: cells.findIndex((cell) => /\bbanned\b/i.test(cell)) };
    } else if (!cells.every((cell) => /^:?-+:?$/.test(cell))) {
      const cell = cells[columns.banned];
      // A list written inside another column still counts.
      entries.push({ term: plain(cells[columns.term] ?? ''), list: cell === undefined ? bannedIn(line) : cell.split(/\bjudge\b/i)[0].replace(/^\W*banned:?/i, '').replace(/^[\s·—–-]+$/, 'none') });
    }
  }
  return entries;
};

// team/ stays on the User's machine and only in the main checkout, never in a worktree or CI.
const readGlossary = (top) => {
  const main = path.dirname(path.resolve(top, git('rev-parse', '--git-common-dir').trim()));
  const file = [top, main].map((dir) => path.join(dir, 'team', 'architecture.md')).find(existsSync);
  if (!file) return null;
  const section = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').split(/^## /m).find((part) => /^Glossary\b/.test(part)) ?? '';
  const entries = readEntries(section.split(/\r?\n/).slice(1));
  // A longer one is a sentence about the glossary, not a term.
  const terms = entries.map(({ term }) => words(term)).filter((name) => name.length <= 5).map((name) => ` ${name.join(' ')} `);
  const banned = [], left = new Set();
  for (const { term, list } of entries) {
    for (const item of list?.split(/<br\s*\/?>|(?:[,;/·]|\bor\b)(?![^(]*\))/i) ?? []) {
      const word = words(item.replace(/\(.*?\)|[*_`"']/g, '')).join(' ');
      if (!word || word === 'none') continue;
      // An exception in brackets, or a word another term is made of, takes judgment.
      const isAmbiguous = /\([^)]*\b(?:except|unless|only|outside|allowed)/i.test(item) || terms.some((name) => name.includes(` ${word} `));
      if (EVERYDAY.has(word) || isAmbiguous) left.add(word);
      else banned.push({ word, term });
    }
  }
  return { banned, left: [...left], hasTerms: entries.length > 0, isListed: entries.some(({ list }) => list) };
};

const findBanned = (name, glossary) => {
  const text = ` ${words(name).join(' ')} `;
  return glossary?.banned.find(({ word }) => [word, `${word}s`, `${word}es`].some((form) => text.includes(` ${form} `)));
};

const DECLARED = {
  ts: [/\b(?:function\*?|class|interface|type|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/g],
  rs: [/\b(?:fn|struct|enum|trait|mod|type|const|static|let(?:\s+mut)?)\s+([A-Za-z_]\w*)/g],
  cs: [
    /\b(?:class|struct|record|interface|enum)\s+([A-Za-z_]\w*)/g,
    /\b(?:public|private|protected|internal)\b[^=({;]*?\b([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*[({=;]/g,
  ],
};
const languageOf = (ext) => (TS.includes(ext) ? 'ts' : ext);

const LOCAL_REFERENCES = [
  [/\bUS-\d+\b/, 'a story ID'],
  [/\b(?:bug|bug card|fix(?:es|ed)?(?: for)?) B\d{1,4}\b|\(B\d{1,4}\)/i, 'a bug ID'],
  [/\b(?:card|story|ticket) #?\d{1,3}\b(?![ -]?\d)(?! of\b)/i, 'a card number'],
  [/\b(?:decision D|invariant I|feature F)\d{1,3}\b|\([DI]\d{1,2}\)/i, 'an ID from team/'],
  [/\bcriteri(?:on|a) #?\d+\b/i, 'a criterion number'],
  [/\bteam\/(?:plans\/|(?:architecture|board|bug-board|lessons|plan|state|map|design|test-report|review-report|tech-options)\b)/, 'a team/ file'],
];

const isGenerated = (file, text) =>
  /(^|\/)(_?generated|node_modules|vendor|dist|build|Plugins|Library|obj|bin)\//.test(file) || /\.(gen|generated|g|designer)\.\w+$|\.d\.ts$|\.min\.js$/i.test(file)
  || /@generated|do not edit|auto-?generated/i.test(text.slice(0, 600));

const isTest = (file) => isIn(file, 'tests', 'test', '__tests__', 'e2e') || folders(file).some((folder) => /\.Tests$/.test(folder));

// Where the standards' `types/` and `constants/` homes apply, per language.
const isAppCode = (file, ext) => !isTest(file) && (ext === 'cs' || isIn(file, 'src') || (TS.includes(ext) && file.startsWith('convex/')));

const checkLine = (file, ext, code, comment, name) => {
  const found = [];
  const add = (rule, message) => found.push({ rule, message });
  const app = isAppCode(file, ext);
  if (app && TS.includes(ext) && !isIn(file, 'types')) {
    const type = code.match(/^(?:export\s+)?(?:declare\s+)?(?:type\s+([A-Za-z_$][\w$]*)\s*(<)?.*|interface\s+([A-Za-z_$][\w$]*).*)/);
    const typeName = type?.[1] ?? type?.[3];
    // The type that belongs to a component or hook, and a generic helper shipped with its functions.
    const isOwn = /Props$/.test(typeName) || (/^Use[A-Z]/.test(typeName) && /(^|\/)use-?[A-Za-z]/.test(file)) || (type?.[2] && isIn(file, 'lib'));
    if (typeName && !isOwn && typeName !== 'from') add('types', `type ${typeName} belongs in types/`);
  }
  if (app && ext === 'cs' && !isIn(file, 'types') && !/\bprivate\b/.test(code)) {
    const type = code.match(/^\s*(?:(?:public|internal|readonly|sealed|abstract|partial)\s+)*(enum|record)\s+(?:struct\s+|class\s+)?([A-Za-z_]\w*)/);
    if (type) add('types', `${type[1]} ${type[2]} belongs in Types/`);
  }
  if (app && !isIn(file, 'constants')) {
    // A shared one always, a private one when it is a bare number, text or pattern. A table
    // or schema only its own file uses, and class names, are the reviewer's call.
    const constant = TS.includes(ext) ? code.match(/^\s*(?:export\s+const\s+([A-Z][A-Z0-9_]*[A-Z0-9])\s*[:=]|const\s+(?!\w+_(?:CLASS|CLASSES|STYLES)\b)([A-Z][A-Z0-9_]*[A-Z0-9])\s*(?::[^=]*)?=\s*(?:""|-?[\d.]|\/))/)
      : ext === 'rs' ? code.match(/^(?:pub(?:\([^)]*\))?\s+)?const\s+([A-Z]\w+)\s*:/)
      : ext === 'cs' ? code.match(/\b(?:public|internal)\s+const\s+[\w<>.?[\]]+\s+(\w+)/) : null;
    if (constant) add('constants', `constant ${constant[1] ?? constant[2]} belongs in constants/`);
  }
  if (app && ext === 'rs' && /^\s*#\[cfg\(test\)\]/.test(code)) add('tests', 'tests go in the separate tests/ tree');
  for (const [pattern, what] of LOCAL_REFERENCES) {
    if (pattern.test(comment)) { add('comments', `the comment names ${what} the repo doesn't hold: state the reason itself`); break; }
  }
  if (/\b(?:TODO|FIXME)\b(?!\()/.test(comment)) add('todo', 'a TODO names its owner: TODO(user): <what and why>');
  for (const pattern of DECLARED[languageOf(ext)] ?? []) {
    for (const [, declared] of code.matchAll(pattern)) {
      const hit = name(declared);
      if (hit) add('names', hit);
    }
  }
  return found;
};

const checkFile = ({ file, isNew, added, text, baseLines }, glossary) => {
  const ext = extension(file);
  const found = [];
  const report = (line, rule, message) => found.push({ file, line, rule, message });
  const name = (declared) => {
    const hit = findBanned(declared, glossary);
    return hit && `${declared} uses "${hit.word}", banned in the glossary: the word is ${hit.term}`;
  };
  const { code, comments } = separate(text, ext);
  const app = isAppCode(file, ext);
  if (isNew) {
    const hit = file.split('/').map((part) => name(part.replace(/\.\w+$/, ''))).find(Boolean);
    if (hit) report(1, 'names', hit);
    if (app && TS.includes(ext) && /\.(test|spec)\.\w+$/.test(file)) report(1, 'tests', 'tests go in the separate tests/ tree');
    const first = code.findIndex((line, i) => (line.trim() && !/^\s*""\s*;?\s*$/.test(line) && !line.startsWith('#!')) || comments[i].trim());
    if (app && first >= 0 && !comments[first].trim()) report(first + 1, 'header', 'the file starts with one line on why it exists');
  }
  const lines = text.replace(/\n$/, '').split('\n').length;
  if (app && /^[jt]sx$/.test(ext) && lines > MAX_COMPONENT_LINES && baseLines() <= MAX_COMPONENT_LINES) {
    report(lines, 'length', `${lines} lines: a component file holds ${MAX_COMPONENT_LINES} at most, so split it`);
  }
  for (let i = 0; i < code.length; i++) {
    if (added === null || added.has(i + 1)) for (const { rule, message } of checkLine(file, ext, code[i], comments[i], name)) report(i + 1, rule, message);
  }
  return found;
};

// Every top-level folder of src/ and tests/, and every feature, explains itself.
const checkReadmes = (newFiles, baseFiles, present) => {
  const homes = new Map();
  for (const file of newFiles) {
    const parts = folders(file);
    if (!['src', 'tests'].includes(parts[0]) || parts.length < 2) continue;
    homes.set(parts.slice(0, 2).join('/'), file);
    if (parts[0] === 'src' && parts[1] === 'features' && parts[2]) homes.set(parts.slice(0, 3).join('/'), file);
  }
  return [...homes].filter(([home]) => !baseFiles.some((file) => file.startsWith(`${home}/`)) && !present.has(`${home}/readme.md`))
    .map(([home]) => ({ file: `${home}/`, line: 0, rule: 'readme', message: 'a new folder needs its README.md: what belongs here, what doesn\'t' }));
};

// Where this project differs on purpose: [{ "path": "src/components/ui/", "rules": ["length"], "why": "…" }]
const readExceptions = () => {
  if (!existsSync(EXCEPTIONS_FILE)) return [];
  let list;
  try { list = JSON.parse(readFileSync(EXCEPTIONS_FILE, 'utf8')); } catch { stop(`${EXCEPTIONS_FILE} isn't valid JSON`); }
  if (!Array.isArray(list)) stop(`${EXCEPTIONS_FILE} holds a list`);
  for (const { path: prefix, rules, why } of list) {
    if (!prefix || !why || !Array.isArray(rules) || !rules.length || rules.some((rule) => !RULES.includes(rule))) {
      stop(`${EXCEPTIONS_FILE}: each entry needs "path", "why", and "rules" from ${RULES.join(', ')}`);
    }
  }
  return list;
};

// Line numbers each file gained since the base, committed or not.
const readAdded = (base) => {
  const added = new Map();
  let file = '';
  for (const line of git('diff', '-U0', '-M', '--no-color', '--no-ext-diff', '--no-prefix', '--diff-filter=ACMR', base, '--').split('\n')) {
    if (line.startsWith('+++ ')) added.set(file = line.slice(4).replace(/\t$/, ''), new Set());
    const hunk = line.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/);
    if (hunk) for (let i = 0; i < Number(hunk[2] ?? 1); i++) added.get(file)?.add(Number(hunk[1]) + i);
  }
  return added;
};

const main = () => {
  const all = process.argv.includes('--all');
  const top = quiet('rev-parse', '--show-toplevel').trim();
  if (!top) stop('not a git repository');
  process.chdir(top);
  const target = ['origin/main', 'main'].find((ref) => quiet('rev-parse', '--verify', '-q', `${ref}^{commit}`));
  if (!target && process.env.CI) stop('origin/main is missing: the checkout step needs fetch-depth: 0');
  if (!target && !all) { console.log('standards: ok · nothing to compare with yet, no main branch'); return; }
  const base = all ? '' : quiet('merge-base', 'HEAD', target).trim();
  if (!all && !base) stop(`no common history with ${target}: the checkout step needs fetch-depth: 0`);

  const list = (...args) => git(...args).split('\0').filter(Boolean);
  const files = [...new Set(list('ls-files', '-z', '--cached', '--others', '--exclude-standard'))].filter((file) => existsSync(file) && lstatSync(file).isFile());
  const baseFiles = base ? list('ls-tree', '-r', '-z', '--name-only', base) : [];
  const known = new Set(baseFiles);
  const added = base ? readAdded(base) : new Map();
  const exceptions = readExceptions();
  const glossary = readGlossary(top);
  // design/ holds the User's finished screens: material to follow, not code the team wrote.
  const isChecked = (file) => !['.claude/', 'team/', 'design/'].some((folder) => file.startsWith(folder));
  const found = [];
  let count = 0;
  for (const file of files) {
    const isNew = !known.has(file);
    if (![...SLASH, ...HASH].includes(extension(file)) || !isChecked(file) || !(isNew || added.has(file))) continue;
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    if (isGenerated(file, text)) continue;
    count++;
    const baseLines = () => (isNew ? 0 : git('show', `${base}:${file}`).replace(/\n$/, '').split('\n').length);
    found.push(...checkFile({ file, isNew, added: added.get(file) ?? null, text, baseLines }, glossary));
  }
  found.push(...checkReadmes(files.filter((file) => !known.has(file) && isChecked(file)), baseFiles, new Set(files.map((file) => file.replace(/[^/]+$/, (n) => n.toLowerCase())))));

  const violations = found.filter(({ file, rule }) => !exceptions.some((e) => file.startsWith(e.path) && e.rules.includes(rule)));
  for (const { file, line, rule, message } of violations) console.log(`${file}${line ? `:${line}` : ''}  [${rule}] ${message}`);
  const names = !glossary ? 'names not checked: no team/architecture.md here' : `${glossary.banned.length} banned names checked`;
  console.log(`standards: ${violations.length ? `${violations.length} to fix` : 'ok'} · ${count} files · ${names}`);
  if (glossary?.hasTerms && !glossary.isListed) {
    console.log('NAMES NOT CHECKED: the glossary in team/architecture.md has terms, but no banned words this script can read. Write "· banned: a, b" on a term\'s line, or give its table a column named Banned ("none" where a term has none).');
  }
  if (glossary?.left.length) console.log(`left to the reviewer, too common to match by name: ${glossary.left.join(', ')}`);
  process.exitCode = violations.length && !all ? 1 : 0;
};

main();
