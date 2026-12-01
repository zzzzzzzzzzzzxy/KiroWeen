import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function runList(args: string[]) {
  const result = spawnSync('bash', ['verification/run.sh', ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  expect(result.status).toBe(0);
  return result.stdout
    .trim()
    .split('\n')
    .filter((line) => line !== '');
}

describe('verification/run.sh --list and --shard', () => {
  it('shards enemy mutants into 3 disjoint sets whose union equals --only enemy --list', () => {
    const full = runList(['--only', 'enemy', '--list']);
    const fullMutants = full.filter((line) => line.includes('/mutants/'));
    expect(full).toContain('verification/enemy/baseline.cfg');
    expect(fullMutants.length).toBe(21);

    const shards = [1, 2, 3].map((i) => runList(['--only', 'enemy', '--shard', `${i}/3`, '--list']));

    expect(shards[0]).toContain('verification/enemy/baseline.cfg');
    expect(shards[1]).not.toContain('verification/enemy/baseline.cfg');
    expect(shards[2]).not.toContain('verification/enemy/baseline.cfg');

    const shardMutants = shards.map((lines) => lines.filter((line) => line.includes('/mutants/')));
    expect(shardMutants[0].length + shardMutants[1].length + shardMutants[2].length).toBe(
      fullMutants.length,
    );

    const seen = new Set<string>();
    for (const part of shardMutants) {
      expect(part.length).toBeGreaterThan(0);
      for (const cfg of part) {
        expect(seen.has(cfg)).toBe(false);
        seen.add(cfg);
      }
    }
    expect([...seen].sort()).toEqual([...fullMutants].sort());

    const unionAll = new Set(shards.flat());
    expect([...unionAll].sort()).toEqual([...full].sort());
  });

  it('filters lockframe vs enemy and honours --quick in --list', () => {
    const lockframe = runList(['--only', 'lockframe', '--list']);
    expect(lockframe).toContain('verification/lockframe/moves.cfg');
    expect(lockframe).toContain('verification/lockframe/hits.cfg');
    expect(lockframe.every((line) => line.startsWith('verification/lockframe/'))).toBe(true);

    const quickLockframe = runList(['--only', 'lockframe', '--quick', '--list']);
    expect(quickLockframe).toContain('verification/lockframe/moves.cfg');
    expect(quickLockframe).not.toContain('verification/lockframe/hits.cfg');

    const both = runList(['--list']);
    const enemy = runList(['--only', 'enemy', '--list']);
    expect(both).toEqual([...lockframe, ...enemy]);
  });

  it('rejects invalid --only and --shard options with exit code 2', () => {
    for (const args of [
      ['--only', 'other', '--list'],
      ['--only'],
      ['--shard', '0/3', '--list'],
      ['--shard', '4/3', '--list'],
      ['--shard', '1/0', '--list'],
      ['--shard', 'abc', '--list'],
      ['--shard'],
    ]) {
      const result = spawnSync('bash', ['verification/run.sh', ...args], {
        cwd: root,
        encoding: 'utf8',
      });
      expect(result.status).toBe(2);
    }
  });

  it('prefers TLA2TOOLS_JAR and enforces tools.lock sha256 with exit code 3', () => {
    const dir = mkdtempSync(join(tmpdir(), 'verify-jar-'));
    try {
      const fakeJava = join(dir, 'java');
      writeFileSync(fakeJava, '#!/bin/sh\nexit 0\n');
      chmodSync(fakeJava, 0o755);

      const missingJar = join(dir, 'missing.jar');
      const missingRes = spawnSync('bash', ['verification/run.sh'], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, JAVA: fakeJava, TLA2TOOLS_JAR: missingJar },
      });
      expect(missingRes.status).toBe(3);
      expect(missingRes.stderr).toContain(missingJar);

      const badJar = join(dir, 'bad.jar');
      writeFileSync(badJar, 'not-a-valid-jar');
      const badRes = spawnSync('bash', ['verification/run.sh'], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, JAVA: fakeJava, TLA2TOOLS_JAR: badJar },
      });
      expect(badRes.status).toBe(3);
      expect(badRes.stderr).toContain('sha256');
      expect(badRes.stderr).toContain(badJar);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
