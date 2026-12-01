import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCAN_ROOTS = ['src', 'tests', 'verification', 'scripts'];
export const COMMENT_EXTENSIONS = ['.ts', '.tsx', '.mjs', '.py'];
export const TERM_EXTENSIONS = ['.ts', '.tsx', '.py'];
const TERM_SKIP_PREFIXES = ['scripts/'];
const SKIP_DIRS = new Set(['node_modules', 'dist', '.tools', 'out', 'states']);

export const GLOSSARY_TYPES = [
  { name: 'BattleFeedback', field: 'type' },
  { name: 'EnemyPhase' },
  { name: 'RunPhase' },
  { name: 'BattleOutcome' },
  { name: 'ActionEventType' },
  { name: 'SpliceId' },
  { name: 'SectorId' },
];

export const COMMENT_WHITELIST = [];

export const TERM_WHITELIST = [
  { term: "'discharge'", file: 'src/record/sector.ts' },
  { term: "'discharge'", line: /sector/i },
  { term: "'discharge'", line: /\bid\s*(===?|!==?|:)\s*'discharge'/ },
];

const REGEX_PREFIX_KEYWORDS = new Set([
  'return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'void',
  'delete', 'throw', 'new', 'instanceof', 'yield', 'await',
]);

function regexAllowedAfter(prev) {
  if (prev === '') return true;
  if (/^[(,=:[!&|?{;+\-*%<>~^]$/.test(prev)) return true;
  return REGEX_PREFIX_KEYWORDS.has(prev);
}

function isIdentChar(c) {
  return /[A-Za-z0-9_$]/.test(c);
}

export function findComments(text) {
  const found = [];
  const n = text.length;
  const templateResume = [];
  let depth = 0;
  let prev = '';
  let i = 0;

  function readTemplate() {
    while (i < n) {
      const c = text[i];
      if (c === '\\') {
        i += 2;
      } else if (c === '`') {
        i += 1;
        prev = '`';
        return;
      } else if (c === '$' && text[i + 1] === '{') {
        templateResume.push(depth);
        depth += 1;
        i += 2;
        prev = '{';
        return;
      } else {
        i += 1;
      }
    }
  }

  function readQuoted(quote) {
    i += 1;
    while (i < n) {
      const c = text[i];
      if (c === '\\') i += 2;
      else if (c === quote) {
        i += 1;
        break;
      } else if (c === '\n') break;
      else i += 1;
    }
    prev = quote;
  }

  function readRegex() {
    i += 1;
    let inClass = false;
    while (i < n) {
      const c = text[i];
      if (c === '\\') i += 2;
      else if (c === '\n') break;
      else if (c === '[') {
        inClass = true;
        i += 1;
      } else if (c === ']') {
        inClass = false;
        i += 1;
      } else if (c === '/' && !inClass) {
        i += 1;
        break;
      } else i += 1;
    }
    while (i < n && /[a-z]/.test(text[i])) i += 1;
    prev = '/re/';
  }

  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i += 1;
    } else if (c === '/' && d === '/') {
      let end = text.indexOf('\n', i);
      if (end === -1) end = n;
      found.push({ index: i, kind: 'line', text: text.slice(i, end) });
      i = end;
    } else if (c === '/' && d === '*') {
      let end = text.indexOf('*/', i + 2);
      end = end === -1 ? n : end + 2;
      found.push({ index: i, kind: 'block', text: text.slice(i, end) });
      i = end;
    } else if (c === '"' || c === "'") {
      readQuoted(c);
    } else if (c === '`') {
      i += 1;
      readTemplate();
    } else if (c === '/') {
      if (regexAllowedAfter(prev)) readRegex();
      else {
        i += 1;
        prev = '/';
      }
    } else if (c === '{') {
      depth += 1;
      i += 1;
      prev = '{';
    } else if (c === '}') {
      depth -= 1;
      i += 1;
      prev = '}';
      if (templateResume.length > 0 && templateResume[templateResume.length - 1] === depth) {
        templateResume.pop();
        readTemplate();
      }
    } else if (isIdentChar(c)) {
      const start = i;
      while (i < n && isIdentChar(text[i])) i += 1;
      prev = text.slice(start, i);
    } else {
      prev = c;
      i += 1;
    }
  }
  return found;
}

const PY_STRING_PREFIX = /^(?:[rR][bB]?|[bB][rR]?|[uU]|[fF][rR]?|[rR][fF])$/;

function isPyIdentStart(c) {
  return /[A-Za-z_]/.test(c) || c > '\x7f';
}

function isPyIdentChar(c) {
  return /[A-Za-z0-9_]/.test(c) || c > '\x7f';
}

export function findPythonComments(text) {
  const found = [];
  const n = text.length;
  let i = 0;
  let depth = 0;
  let expectDoc = true;
  let tokens = [];

  function note(kind, value, start, end) {
    tokens.push({ kind, value, start, end, depth });
  }

  function pushDocstring(from, to) {
    found.push({
      index: from.start,
      kind: 'docstring',
      text: text.slice(from.start, to.end),
    });
  }

  function endLine() {
    if (tokens.length === 0) return;
    const allStrings = (list) => list.every((t) => t.kind === 'string');
    const first = tokens[0];
    const isHeader = first.kind === 'token' && ['def', 'class', 'async'].includes(first.value);
    const wasExpecting = expectDoc;
    expectDoc = false;
    if (wasExpecting && allStrings(tokens)) {
      pushDocstring(first, tokens[tokens.length - 1]);
    } else if (isHeader) {
      const colon = tokens.findIndex((t) => t.kind === 'token' && t.value === ':' && t.depth === 0);
      const rest = colon === -1 ? [] : tokens.slice(colon + 1);
      if (colon !== -1 && rest.length === 0) expectDoc = true;
      else if (colon !== -1 && allStrings(rest)) pushDocstring(rest[0], rest[rest.length - 1]);
    }
    tokens = [];
  }

  function readFieldExpression() {
    let braces = 1;
    while (i < n && braces > 0) {
      const c = text[i];
      if (c === '"' || c === "'") {
        readString(i, false);
      } else if (isPyIdentStart(c)) {
        const start = i;
        while (i < n && isPyIdentChar(text[i])) i += 1;
        const word = text.slice(start, i);
        if ((text[i] === '"' || text[i] === "'") && PY_STRING_PREFIX.test(word)) {
          readString(i, /[fF]/.test(word));
        }
      } else if (c === '{') {
        braces += 1;
        i += 1;
      } else if (c === '}') {
        braces -= 1;
        i += 1;
      } else {
        i += 1;
      }
    }
  }

  function readString(quoteIndex, isFormat) {
    const quote = text[quoteIndex];
    const triple = text.startsWith(quote.repeat(3), quoteIndex);
    i = quoteIndex + (triple ? 3 : 1);
    while (i < n) {
      const c = text[i];
      if (c === '\\') {
        i += 2;
      } else if (triple ? text.startsWith(quote.repeat(3), i) : c === quote) {
        i += triple ? 3 : 1;
        return;
      } else if (!triple && c === '\n') {
        return;
      } else if (isFormat && c === '{') {
        if (text[i + 1] === '{') {
          i += 2;
        } else {
          i += 1;
          readFieldExpression();
        }
      } else {
        i += 1;
      }
    }
  }

  while (i < n) {
    const c = text[i];
    if (c === '\n') {
      if (depth === 0) endLine();
      i += 1;
    } else if (c === ' ' || c === '\t' || c === '\r' || c === '\f') {
      i += 1;
    } else if (c === '\\' && (text[i + 1] === '\n' || text[i + 1] === '\r')) {
      i += text[i + 1] === '\r' && text[i + 2] === '\n' ? 3 : 2;
    } else if (c === '#') {
      let end = text.indexOf('\n', i);
      if (end === -1) end = n;
      const isShebang = i === 0 && text[1] === '!';
      if (!isShebang) found.push({ index: i, kind: 'line', text: text.slice(i, end).replace(/\r$/, '') });
      i = end;
    } else if (c === '"' || c === "'") {
      const start = i;
      readString(i, false);
      note('string', 'string', start, i);
    } else if (isPyIdentStart(c)) {
      const start = i;
      while (i < n && isPyIdentChar(text[i])) i += 1;
      const word = text.slice(start, i);
      if ((text[i] === '"' || text[i] === "'") && PY_STRING_PREFIX.test(word)) {
        readString(i, /[fF]/.test(word));
        note('string', 'string', start, i);
      } else {
        note('token', word, start, i);
      }
    } else {
      if (c === '(' || c === '[' || c === '{') depth += 1;
      else if (c === ')' || c === ']' || c === '}') depth = Math.max(0, depth - 1);
      note('token', c, i, i + 1);
      i += 1;
    }
  }
  endLine();
  return found;
}

function isDirective(comment) {
  if (comment.kind === 'line') {
    const body = comment.text.slice(2);
    if (/^\s*@ts-(expect-error|ignore|nocheck|check)\b/.test(body)) return true;
    if (/^\/\s*<(reference|amd-module|amd-dependency)\b/.test(body)) return true;
  }
  return false;
}

export function locate(text, index) {
  let line = 1;
  let lineStart = 0;
  for (let k = 0; k < index; k += 1) {
    if (text.charCodeAt(k) === 10) {
      line += 1;
      lineStart = k + 1;
    }
  }
  return { line, col: index - lineStart + 1 };
}

function lineText(text, line) {
  return text.split('\n')[line - 1] ?? '';
}

export function parseObsoleteTerms(glossaryText) {
  const terms = [];
  const seen = new Set();
  const add = (raw, entry) => {
    let term = raw.trim();
    if (term === '' || term === '—' || term === '-') return;
    if (/#N\b/.test(term)) {
      terms.push({ term, entry, pattern: escapeRegExp(term).replace('#N', '#\\d+') });
      return;
    }
    const key = term;
    if (seen.has(key)) return;
    seen.add(key);
    terms.push({ term, entry });
  };

  const lines = glossaryText.split('\n');
  let obsoleteColumn = -1;
  for (const line of lines) {
    if (!line.startsWith('|')) {
      obsoleteColumn = -1;
      const bullet = line.match(/^-\s*作废写法[：:](.*)$/);
      if (bullet) {
        for (const piece of bullet[1].split('、')) {
          const word = piece.split(/[（(。]/)[0].trim();
          if (/^[A-Za-z][A-Za-z -]*$/.test(word)) add(word, '作废写法说明');
        }
      }
      continue;
    }
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    const headerIndex = cells.indexOf('作废写法');
    if (headerIndex !== -1) {
      obsoleteColumn = headerIndex;
      continue;
    }
    if (obsoleteColumn === -1 || /^:?-+:?$/.test(cells[0] ?? '')) continue;
    const cell = cells[obsoleteColumn] ?? '';
    const entry = cells[0].replace(/`/g, '');
    for (const piece of cell.split('、')) {
      const ticks = [...piece.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      if (ticks.length > 0) ticks.forEach((t) => add(t, entry));
      else add(piece, entry);
    }
  }
  return terms;
}

export function glossaryTicks(glossaryText) {
  const ticks = new Set();
  for (const m of glossaryText.matchAll(/`([^`\n]+)`/g)) {
    ticks.add(m[1]);
    const quoted = m[1].match(/^(['"])(.+)\1$/);
    if (quoted) ticks.add(quoted[2]);
  }
  return ticks;
}

function declarationEnd(text, from) {
  let depth = 0;
  let i = from;
  while (i < text.length) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') {
      i += 1;
      while (i < text.length && text[i] !== c) i += text[i] === '\\' ? 2 : 1;
    } else if (c === '{' || c === '(' || c === '[') {
      depth += 1;
    } else if (c === '}' || c === ')' || c === ']') {
      depth -= 1;
    } else if (c === ';' && depth <= 0) {
      return i;
    }
    i += 1;
  }
  return text.length;
}

export function findTypeLiterals(text, spec) {
  const declaration = new RegExp(`(?<![A-Za-z0-9_$])type\\s+${spec.name}\\s*=`, 'g');
  const literal = spec.field
    ? new RegExp(`(?<![A-Za-z0-9_$])${spec.field}\\s*:\\s*(['"])([^'"\\n]+)\\1`, 'g')
    : /(['"])([^'"\n]+)\1/g;
  const out = [];
  let declared = false;
  let m;
  while ((m = declaration.exec(text)) !== null) {
    declared = true;
    const start = m.index + m[0].length;
    const body = text.slice(start, declarationEnd(text, start));
    for (const found of body.matchAll(literal)) {
      out.push({ literal: found[2], index: start + found.index });
    }
  }
  return declared ? out : null;
}

export function checkGlossaryCoverage(sources, glossaryText, specs = GLOSSARY_TYPES) {
  const ticks = glossaryTicks(glossaryText);
  const violations = [];
  for (const spec of specs) {
    const label = spec.field ? `${spec.name}.${spec.field}` : spec.name;
    const reported = new Set();
    let declared = false;
    for (const source of sources) {
      const literals = findTypeLiterals(source.text, spec);
      if (literals === null) continue;
      declared = true;
      for (const item of literals) {
        if (ticks.has(item.literal) || reported.has(item.literal)) continue;
        reported.add(item.literal);
        const { line, col } = locate(source.text, item.index);
        violations.push({
          file: source.file,
          line,
          col,
          kind: 'glossary',
          detail: `${label} 字面量 ${item.literal} 没有以反引号收进 GLOSSARY.md`,
        });
      }
    }
    if (!declared) {
      violations.push({
        file: 'src',
        line: 1,
        col: 1,
        kind: 'glossary',
        detail: `找不到类型 ${spec.name} 的声明`,
      });
    }
  }
  return violations;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termRegExp({ term, pattern }) {
  const body = pattern ?? escapeRegExp(term);
  const head = /^[A-Za-z0-9_]/.test(term) ? '(?<![A-Za-z0-9_])' : '';
  const tail = /[A-Za-z0-9_]$/.test(term) || pattern ? '(?![A-Za-z0-9_])' : '';
  return new RegExp(head + body + tail, 'g');
}

function whitelisted(rules, file, term, line) {
  return rules.some((rule) => {
    if (rule.term !== undefined && rule.term !== term) return false;
    if (rule.file !== undefined && rule.file !== file) return false;
    if (rule.line !== undefined && !rule.line.test(line)) return false;
    return true;
  });
}

export function checkText(file, text, obsolete, options = {}) {
  const commentWhitelist = options.commentWhitelist ?? COMMENT_WHITELIST;
  const termWhitelist = options.termWhitelist ?? TERM_WHITELIST;
  const violations = [];
  const dot = file.lastIndexOf('.');
  const ext = dot === -1 ? '' : file.slice(dot);

  if (COMMENT_EXTENSIONS.includes(ext) && !whitelisted(commentWhitelist, file, undefined, '')) {
    const comments = ext === '.py' ? findPythonComments(text) : findComments(text);
    for (const comment of comments) {
      if (ext !== '.py' && isDirective(comment)) continue;
      const { line, col } = locate(text, comment.index);
      violations.push({
        file,
        line,
        col,
        kind: 'comment',
        detail: comment.text.split('\n')[0].slice(0, 80),
      });
    }
  }

  const normalizedFile = file.replace(/\\/g, '/');
  const skipTerms = TERM_SKIP_PREFIXES.some((prefix) => normalizedFile.startsWith(prefix));
  if (TERM_EXTENSIONS.includes(ext) && !skipTerms) {
    for (const item of obsolete) {
      const re = termRegExp(item);
      let m;
      while ((m = re.exec(text)) !== null) {
        const { line, col } = locate(text, m.index);
        if (whitelisted(termWhitelist, file, item.term, lineText(text, line))) continue;
        violations.push({
          file,
          line,
          col,
          kind: 'term',
          detail: `${m[0]} (GLOSSARY 作废写法，词条：${item.entry})`,
        });
      }
    }
  }
  return violations;
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, out);
    else out.push(full);
  }
}

export function checkRepo(root, options = {}) {
  const glossary = readFileSync(join(root, 'GLOSSARY.md'), 'utf8');
  const obsolete = parseObsoleteTerms(glossary);
  const files = [];
  for (const scanRoot of SCAN_ROOTS) {
    const dir = join(root, scanRoot);
    try {
      walk(dir, files);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  files.sort();
  const violations = [];
  const sources = [];
  for (const full of files) {
    const rel = relative(root, full).split(sep).join('/');
    const ext = rel.slice(rel.lastIndexOf('.'));
    if (!COMMENT_EXTENSIONS.includes(ext) && !TERM_EXTENSIONS.includes(ext)) continue;
    const text = readFileSync(full, 'utf8');
    violations.push(...checkText(rel, text, obsolete, options));
    if (rel.startsWith('src/') && /\.tsx?$/.test(rel) && !/\.test\.tsx?$/.test(rel)) {
      sources.push({ file: rel, text });
    }
  }
  violations.push(...checkGlossaryCoverage(sources, glossary));
  return violations;
}

export function formatViolation(v) {
  const labels = { comment: '零注释', glossary: '术语表漏收' };
  const label = labels[v.kind] ?? '作废写法';
  return `${v.file}:${v.line}:${v.col} ${label}  ${v.detail}`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const violations = checkRepo(root);
  if (violations.length > 0) {
    for (const v of violations) console.error(formatViolation(v));
    console.error(`check-terms: ${violations.length} violation(s)`);
    process.exit(1);
  }
  console.log('check-terms: ok');
}
