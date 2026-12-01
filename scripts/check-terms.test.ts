import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkGlossaryCoverage,
  checkRepo,
  checkText,
  findComments,
  findPythonComments,
  findTypeLiterals,
  formatViolation,
  glossaryTicks,
  parseObsoleteTerms,
  SCAN_ROOTS,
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

describe('check-terms: python comments', () => {
  const py = (text: string) => kinds(text, 'tests/e2e/a.py');

  it('flags full-line and trailing # comments', () => {
    expect(py('# note\nx = 1  # y\n')).toEqual(['comment@1', 'comment@2']);
  });

  it('ignores # inside strings, f-strings and triple-quoted strings', () => {
    const text = [
      "a = 'x # y'",
      'b = "x # y"',
      "c = r'\\\\' # real",
      'd = f"{a} # {b!r:>{3}} #"',
      "e = '''multi # line",
      "# still string'''",
      'f = b"#"',
    ].join('\n');
    expect(py(text)).toEqual(['comment@3']);
  });

  it('skips a first-line shebang only', () => {
    expect(py('#!/usr/bin/env python3\nx = 1\n')).toEqual([]);
    expect(py('x = 1\n#!/usr/bin/env python3\n')).toEqual(['comment@2']);
  });

  it('flags module, class and function docstrings', () => {
    const text = [
      '"""module doc',
      'more"""',
      'import os',
      'class A:',
      "    'class doc'",
      '    def f(self,',
      '          a):',
      '        """function doc"""',
      '        return a',
      '    async def g(self):',
      "        '''x''' '''y'''",
      '    def h(self): """one line"""',
    ].join('\n');
    expect(py(text)).toEqual([
      'comment@1',
      'comment@5',
      'comment@8',
      'comment@11',
      'comment@12',
    ]);
  });

  it('does not flag strings that are not docstrings', () => {
    const text = [
      'import os',
      '"""not module doc"""',
      'def f():',
      '    x = 1',
      '    """not doc"""',
      '    return f"""{x}"""',
      'g = lambda: """s"""',
      'if x:',
      '    """not doc either"""',
    ].join('\n');
    expect(py(text)).toEqual([]);
  });

  it('does not treat a python comment as a ts directive', () => {
    expect(py('# @ts-ignore\n')).toEqual(['comment@1']);
  });

  it('returns line and docstring kinds from findPythonComments', () => {
    const found = findPythonComments('"""d"""\nx = 1  # a\n');
    expect(found.map((c) => c.kind)).toEqual(['docstring', 'line']);
  });

  it('finds no comment in the e2e python files of the repository', () => {
    expect(checkRepo(root).filter((v) => v.file.endsWith('.py'))).toEqual([]);
  });
});

describe('check-terms: mjs comments', () => {
  const mjs = (text: string) => kinds(text, 'verification/x.mjs');

  it('flags line and block comments in mjs files', () => {
    expect(mjs('const a = 1; // why\n/* b */\nconst c = "//";\n')).toEqual([
      'comment@1',
      'comment@2',
    ]);
  });

  it('finds no comment in the mjs files of the repository', () => {
    expect(checkRepo(root).filter((v) => v.file.endsWith('.mjs'))).toEqual([]);
  });
});

describe('check-terms: GLOSSARY coverage of type literals', () => {
  const sourceText = [
    "export type RunPhase = 'playing' | 'drafting';",
    'export type BattleFeedback =',
    "  | { type: 'hit'; actionType: 'slash' | 'saw'; damage: number }",
    "  | { type: 'dodge' };",
    "type EnemyPhase = 'approaching' | 'idle_ready';",
    "export type BattleOutcome = 'ongoing' | 'victory';",
    "export type ActionEventType = 'slash' | 'saw';",
    "export type SpliceId = 'double_edge_saw';",
    "export type SectorId = 'move' | 'discharge';",
  ].join('\n');
  const sources = [{ file: 'src/x.ts', text: sourceText }];
  const fullGlossary = [
    '`playing` `drafting` `hit` `dodge` `approaching` `idle_ready`',
    "`ongoing` `victory` `'slash'` `'saw'` `double_edge_saw` `move` `discharge`",
  ].join('\n');

  it('reads literals from the declaration, not from a fixed list', () => {
    const runPhase = findTypeLiterals(sourceText, { name: 'RunPhase' });
    expect(runPhase?.map((l) => l.literal)).toEqual(['playing', 'drafting']);
    const feedback = findTypeLiterals(sourceText, { name: 'BattleFeedback', field: 'type' });
    expect(feedback?.map((l) => l.literal)).toEqual(['hit', 'dodge']);
    expect(findTypeLiterals(sourceText, { name: 'NoSuchType' })).toBeNull();
  });

  it('accepts backticked literals with or without quotes', () => {
    const ticks = glossaryTicks('`a` `\'b\'` `"c"` plain');
    expect([...ticks].sort()).toEqual(['"c"', "'b'", 'a', 'b', 'c']);
    expect(checkGlossaryCoverage(sources, fullGlossary)).toEqual([]);
  });

  it('reports a RunPhase literal missing from the glossary', () => {
    const glossary = fullGlossary.replace('`drafting`', 'drafting');
    const violations = checkGlossaryCoverage(sources, glossary);
    expect(violations.map((v) => `${v.kind}@${v.file}:${v.line}`)).toEqual(['glossary@src/x.ts:1']);
    expect(violations[0].detail).toContain('drafting');
  });

  it('reports a feedback type, a phase and a sector id that are missing', () => {
    const glossary = fullGlossary
      .replace('`hit`', '')
      .replace('`approaching`', '')
      .replace('`move`', '');
    const details = checkGlossaryCoverage(sources, glossary).map((v) => v.detail);
    expect(details).toEqual([
      expect.stringContaining('BattleFeedback.type 字面量 hit'),
      expect.stringContaining('EnemyPhase 字面量 approaching'),
      expect.stringContaining('SectorId 字面量 move'),
    ]);
  });

  it('requires a backtick span, not a bare word', () => {
    const glossary = fullGlossary.replace('`ongoing`', 'ongoing');
    const details = checkGlossaryCoverage(sources, glossary).map((v) => v.detail);
    expect(details).toEqual([expect.stringContaining('BattleOutcome 字面量 ongoing')]);
  });

  it('reports a type that cannot be found in the source', () => {
    const violations = checkGlossaryCoverage(
      [{ file: 'src/y.ts', text: 'export const a = 1;\n' }],
      fullGlossary,
    );
    expect(violations).toHaveLength(7);
    expect(violations[0].detail).toContain('找不到类型');
  });

  it('formats a glossary violation as file:line:col', () => {
    const [v] = checkGlossaryCoverage(sources, fullGlossary.replace('`playing`', ''));
    expect(formatViolation(v)).toMatch(/^src\/x\.ts:1:\d+ 术语表漏收 {2}RunPhase 字面量 playing/);
  });

  it('finds every type literal of the real source in GLOSSARY.md', () => {
    const real = checkRepo(root).filter((v) => v.kind === 'glossary');
    expect(real.map(formatViolation)).toEqual([]);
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

describe('check-terms: scripts scanning', () => {
  it('includes scripts in SCAN_ROOTS', () => {
    expect(SCAN_ROOTS).toContain('scripts');
  });

  it('scans scripts/*.mjs and scripts/*.ts for comments but skips obsolete-term checks', () => {
    const sample = 'const x = "Cleave";\n// line\n/* block */\n';
    expect(kinds(sample, 'scripts/tool.mjs')).toEqual(['comment@2', 'comment@3']);
    expect(kinds(sample, 'scripts/tool.ts')).toEqual(['comment@2', 'comment@3']);
    expect(kinds(sample, 'src/tool.ts')).toEqual(['comment@2', 'comment@3', 'term@1']);
  });

  it('catches comments in scripts/*.mjs and scripts/*.ts via checkRepo while ignoring obsolete terms there', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-terms-scripts-'));
    try {
      writeFileSync(join(dir, 'GLOSSARY.md'), glossary);
      mkdirSync(join(dir, 'scripts'));
      writeFileSync(join(dir, 'scripts', 'a.mjs'), 'const x = "Cleave";\n// mjs comment\n');
      writeFileSync(join(dir, 'scripts', 'b.ts'), 'const y = "Penitent";\n/* ts comment */\n');
      const scriptViolations = checkRepo(dir).filter((v) => v.file.startsWith('scripts/'));
      expect(scriptViolations).toEqual([
        expect.objectContaining({ file: 'scripts/a.mjs', line: 2, kind: 'comment' }),
        expect.objectContaining({ file: 'scripts/b.ts', line: 2, kind: 'comment' }),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('check-terms: repository', () => {
  it('src, tests, verification and scripts have no violations', () => {
    const violations = checkRepo(root).map(formatViolation);
    expect(violations).toEqual([]);
  });
});
