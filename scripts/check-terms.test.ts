import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkRepo,
  checkText,
  findComments,
  formatViolation,
  parseObsoleteTerms,
} from './check-terms.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const glossary = readFileSync(join(root, 'GLOSSARY.md'), 'utf8');
const obsolete = parseObsoleteTerms(glossary);
const noWhitelist = { commentWhitelist: [], termWhitelist: [] };

function kinds(text: string, file = 'src/x.ts') {
  return checkText(file, text, obsolete, noWhitelist).map((v) => `${v.kind}@${v.line}`);
}

describe('check-terms: comments', () => {
  it('flags line and block comments with line numbers', () => {
    expect(kinds('const a = 1;\n// note\nconst b = 2; /* x */\n')).toEqual([
      'comment@2',
      'comment@3',
    ]);
  });

  it('flags a trailing comment after code', () => {
    expect(kinds('const a = 1; // why\n')).toEqual(['comment@1']);
  });

  it('allows compiler directives', () => {
    expect(kinds('// @ts-expect-error bad\nconst a: number = "x";\n')).toEqual([]);
    expect(kinds('// @ts-ignore\nfoo();\n')).toEqual([]);
    expect(kinds('/// <reference types="vite/client" />\n')).toEqual([]);
  });

  it('ignores // and /* inside strings, templates and regex literals', () => {
    const text = [
      "const url = 'https://example.com/a';",
      'const u2 = "http://x//y";',
      'const t = `a // b ${"/*"} c /* d */`;',
      'const n = `outer ${`inner // ${1 + 2}`} tail`;',
      'const r = /\\/\\/|\\/\\*/.test(s);',
      'const c = /[/*]/g;',
      'const d = a / b / c;',
      'const e = (a + b) / 2 / 3;',
      'const f = x.length / 2;',
    ].join('\n');
    expect(kinds(text)).toEqual([]);
  });

  it('keeps scanning correctly after a template with nested braces', () => {
    const text = 'const t = `${ {a: 1}.a }`;\n// after\n';
    expect(kinds(text)).toEqual(['comment@2']);
  });

  it('does not scan comments in python files', () => {
    expect(kinds('# note\nx = 1  # y\n', 'tests/e2e/a.py')).toEqual([]);
  });

  it('honours the comment whitelist by file', () => {
    const violations = checkText('verification/x.ts', '// c\n', obsolete, {
      commentWhitelist: [{ file: 'verification/x.ts' }],
      termWhitelist: [],
    });
    expect(violations).toEqual([]);
  });

  it('finds comment positions in findComments', () => {
    const found = findComments('a // b\n/* c */');
    expect(found.map((c) => c.kind)).toEqual(['line', 'block']);
  });
});

describe('check-terms: GLOSSARY obsolete terms', () => {
  it('reads the obsolete column and the obsolete-phrase bullet from GLOSSARY.md', () => {
    const names = obsolete.map((o) => o.term);
    for (const expected of [
      'Penitent',
      'Shieldbearer',
      'Guillotine Executioner',
      'Cleave',
      'Tendon Burnout',
      "'discharge'",
      'equippedPatches',
      'hudPatches',
      'patch',
      'Patch #N',
      'approach',
      'charge',
      'stagger',
    ]) {
      expect(names).toContain(expected);
    }
  });

  it('flags obsolete words with word boundaries and case sensitivity', () => {
    expect(kinds('const x = "Cleave";\n')).toEqual(['term@1']);
    expect(kinds('const equippedPatches = [];\n')).toEqual(['term@1']);
    expect(kinds("it('Patch #4 backstep', () => {});\n")).toEqual(['term@1']);
    expect(kinds('export const PENITENT_MAX_HP = 200;\n')).toEqual([]);
    expect(kinds("const id = 'penitent';\n")).toEqual([]);
    expect(kinds("const s = 'approaching';\n")).toEqual([]);
    expect(kinds('const charged_iron_maiden = 1;\n')).toEqual([]);
    expect(kinds("const e = 'overload';\n")).toEqual([]);
  });

  it('flags the obsolete action event name but allows the SectorId usage', () => {
    expect(kinds("const e = { type: 'discharge' };\n")).toEqual(['term@1']);
    const text = [
      "export type SectorId = 'move' | 'discharge';",
      "const a = { id: 'discharge' };",
      "if (sec.id === 'discharge') {}",
      "const e = { type: 'discharge' };",
    ].join('\n');
    const violations = checkText('src/x.ts', text, obsolete);
    expect(violations.map((v) => v.line)).toEqual([4]);
  });

  it('allows the discharge sector id anywhere in the sector definition file', () => {
    const violations = checkText('src/record/sector.ts', "return 'discharge';\n", obsolete);
    expect(violations).toEqual([]);
  });

  it('formats a violation as file:line:col', () => {
    const [v] = checkText('src/x.ts', 'const a = 1;\n  // c\n', obsolete, noWhitelist);
    expect(formatViolation(v)).toMatch(/^src\/x\.ts:2:3 零注释 {2}\/\/ c$/);
  });
});

describe('check-terms: repository', () => {
  it('src, tests and verification have no comment or obsolete-term violations', () => {
    const violations = checkRepo(root).map(formatViolation);
    expect(violations).toEqual([]);
  });
});
