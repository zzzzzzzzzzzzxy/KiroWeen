import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { badSubjects, COMMIT_PREFIX, pushedSubjects } from './check-commit-prefix.mjs';

describe('check-commit-prefix: subjects', () => {
  it('accepts execution and non-execution ticket prefixes', () => {
    const ok = [
      'M4-T2: 护栏',
      'M12-T10: x',
      'M4-grill: x',
      'M4-fix: x',
      'M3-retro: x',
      'M4-review: x',
    ];
    expect(badSubjects(ok)).toEqual([]);
  });

  it('rejects other prefixes and a missing space after the colon', () => {
    const bad = ['feat: x', 'M4: x', 'M4-T2:x', 'M4-chore: x', 'm4-T2: x', 'Merge branch main', 'M4-T: x'];
    expect(badSubjects(bad)).toEqual(bad);
  });

  it('anchors the prefix at the start of the subject', () => {
    expect(COMMIT_PREFIX.test('fix M4-T2: x')).toBe(false);
  });
});

describe('check-commit-prefix: pushed commits', () => {
  let dir: string;
  const git = (args: string[]) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      encoding: 'utf8',
    });
  const commit = (subject: string) => {
    git(['commit', '--allow-empty', '-m', subject]);
    return git(['rev-parse', 'HEAD']).trim();
  };
  const setRemote = (branch: string, sha: string) =>
    git(['update-ref', `refs/remotes/origin/${branch}`, sha]);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'commit-prefix-'));
    git(['init', '-q', '-b', 'main']);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('checks only the commits added after before', () => {
    const old = commit('legacy subject');
    commit('M4-T2: a');
    const tip = commit('wrong: b');
    setRemote('exec/x', tip);
    const subjects = pushedSubjects({ before: old, after: tip, ref: 'refs/heads/exec/x' }, git);
    expect(subjects).toEqual(['wrong: b', 'M4-T2: a']);
    expect(badSubjects(subjects)).toEqual(['wrong: b']);
  });

  it('checks only this push when before is all zeros and other branches hold older commits', () => {
    commit('legacy subject');
    const base = git(['rev-parse', 'HEAD']).trim();
    setRemote('exec/base', base);
    commit('M4-T2: new');
    const tip = commit('bad new');
    setRemote('exec/new', tip);
    const zero = '0'.repeat(40);
    const subjects = pushedSubjects({ before: zero, after: tip, ref: 'refs/heads/exec/new' }, git);
    expect(subjects).toEqual(['bad new', 'M4-T2: new']);
  });

  it('treats an unknown before sha like a first push', () => {
    const base = commit('legacy subject');
    setRemote('exec/base', base);
    const tip = commit('M4-fix: ok');
    setRemote('exec/new', tip);
    const subjects = pushedSubjects({ before: 'f'.repeat(40), after: tip, ref: 'refs/heads/exec/new' }, git);
    expect(subjects).toEqual(['M4-fix: ok']);
  });

  it('skips merge commits and commits that already live on another branch when pushing main', () => {
    const base = commit('M3-T1: base');
    setRemote('main', base);
    git(['checkout', '-q', '-b', 'exec/x']);
    const feature = commit('M4-T2: feature');
    setRemote('exec/x', feature);
    git(['checkout', '-q', 'main']);
    commit('chore: on main only');
    git(['merge', '--no-ff', '-m', 'Merge branch exec/x', 'exec/x']);
    const merged = git(['rev-parse', 'HEAD']).trim();
    setRemote('main', merged);
    const subjects = pushedSubjects({ before: base, after: merged, ref: 'refs/heads/main' }, git);
    expect(subjects).toEqual(['chore: on main only']);
  });
});
