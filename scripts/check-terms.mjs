import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCAN_ROOTS = ['src', 'tests', 'verification'];
export const COMMENT_EXTENSIONS = ['.ts', '.tsx'];
export const TERM_EXTENSIONS = ['.ts', '.tsx', '.py'];
const SKIP_DIRS = new Set(['node_modules', 'dist', '.tools', 'out', 'states']);

export const COMMENT_WHITELIST = [
  { file: 'verification/lockframe/conformance.test.ts' },
];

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
    for (const comment of findComments(text)) {
      if (isDirective(comment)) continue;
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

  if (TERM_EXTENSIONS.includes(ext)) {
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
  for (const full of files) {
    const rel = relative(root, full).split(sep).join('/');
    const ext = rel.slice(rel.lastIndexOf('.'));
    if (!COMMENT_EXTENSIONS.includes(ext) && !TERM_EXTENSIONS.includes(ext)) continue;
    violations.push(...checkText(rel, readFileSync(full, 'utf8'), obsolete, options));
  }
  return violations;
}

export function formatViolation(v) {
  const label = v.kind === 'comment' ? '零注释' : '作废写法';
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
