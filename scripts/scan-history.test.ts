import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  formatFinding,
  isHighEntropySecret,
  isSensitiveFilePath,
  maskSecret,
  scanRepoHistory,
  scanText,
  shannonEntropy,
} from './scan-history.mjs';

function runGit(cwd: string, args: string[]) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Author',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Author',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

describe('scan-history: pattern detection and masking', () => {
  const privateHeader = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
  const openSshHeader = '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----';
  const ghpToken = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  const ghoToken = 'gho_' + 'z9Y8x7W6v5U4t3S2r1Q0p9O8n7M6l5K4j3I2';
  const patToken = 'github_' + 'pat_' + '11ABCDEFG_0123456789abcdefghijklmnopqrstuvwxyz';
  const skToken = 'sk-' + 'proj-' + 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  const awsKey = 'AK' + 'IA0123456789ABCDEF';
  const highEntropyVal = '9fK2mP8qR4vW7xZ1bN5cT3yL8dJ6hG0s';

  it('detects private key headers and redacts them', () => {
    const sample = `${privateHeader}\nline2\n${openSshHeader}\n`;
    const findings = scanText(sample, 'src/fake.txt', '1234567890abcdef');
    expect(findings.map((f) => [f.line, f.rule])).toEqual([
      [1, 'private_key'],
      [3, 'private_key'],
    ]);
    for (const f of findings) {
      const formatted = formatFinding(f);
      expect(formatted).toContain('1234567 src/fake.txt:');
      expect(formatted).toContain('[REDACTED]');
      expect(formatted).not.toContain('RSA PRIVATE KEY');
      expect(formatted).not.toContain('OPENSSH PRIVATE KEY');
    }
  });

  it('detects ghp_, gho_, and github_pat_ tokens without printing raw values', () => {
    const sample = [
      `token_a=${ghpToken}`,
      `token_b="${ghoToken}"`,
      `PAT=${patToken}`,
    ].join('\n');
    const findings = scanText(sample, 'ci.yml', 'abcdef1234567');
    expect(findings.map((f) => [f.line, f.rule])).toEqual([
      [1, 'github_token'],
      [2, 'github_token'],
      [3, 'github_token'],
    ]);
    const formatted = findings.map(formatFinding);
    expect(formatted[0]).toContain('ghp_***');
    expect(formatted[0]).not.toContain(ghpToken);
    expect(formatted[1]).toContain('gho_***');
    expect(formatted[1]).not.toContain(ghoToken);
    expect(formatted[2]).toContain('github_pat_***');
    expect(formatted[2]).not.toContain(patToken);
  });

  it('detects sk- tokens and AWS keys and masks raw values', () => {
    const sample = `openai="${skToken}"\naws_access_key_id=${awsKey}\n`;
    const findings = scanText(sample, 'cfg.txt', 'fedcba9876543');
    expect(findings.map((f) => [f.line, f.rule])).toEqual([
      [1, 'sk_token'],
      [2, 'aws_key'],
    ]);
    const out0 = formatFinding(findings[0]);
    const out1 = formatFinding(findings[1]);
    expect(out0).toContain('sk-proj-***');
    expect(out0).not.toContain(skToken);
    expect(out1).toContain('AKIA***');
    expect(out1).not.toContain(awsKey);
  });

  it('detects sensitive filenames while ignoring safe files', () => {
    expect(isSensitiveFilePath('.env')).toBe(true);
    expect(isSensitiveFilePath('deploy/.env.production')).toBe(true);
    expect(isSensitiveFilePath('certs/server.pem')).toBe(true);
    expect(isSensitiveFilePath('ssh/id_rsa')).toBe(true);
    expect(isSensitiveFilePath('ssh/id_ed25519')).toBe(true);
    expect(isSensitiveFilePath('ssh/id_rsa.pub')).toBe(false);
    expect(isSensitiveFilePath('src/config.ts')).toBe(false);
    expect(isSensitiveFilePath('public/audio/LICENSE.md')).toBe(false);

    const findings = scanText('ok=1\n', 'config/.env.local', '1122334455');
    expect(findings).toEqual([
      expect.objectContaining({
        commit: '1122334455',
        path: 'config/.env.local',
        line: 0,
        rule: 'sensitive_file',
      }),
    ]);
  });

  it('flags high-entropy key=/token= assignments and ignores low-entropy placeholders', () => {
    expect(shannonEntropy('aaaaaaaaaaaaaaaaaaaa')).toBe(0);
    expect(isHighEntropySecret('aaaaaaaaaaaaaaaaaaaa')).toBe(false);
    expect(isHighEntropySecret('12341234123412341234')).toBe(false);
    expect(isHighEntropySecret('example_secret_name')).toBe(false);
    expect(isHighEntropySecret('/Users/test/.ssh/id_ed25519.pub')).toBe(false);
    expect(isHighEntropySecret(highEntropyVal)).toBe(true);

    const sample = [
      'api_key=aaaaaaaaaaaaaaaaaaaa',
      'placeholder_token=your_token_here_please',
      'signing_key=/Users/test/keys/id_ed25519.pub',
      `api_key="${highEntropyVal}"`,
      `auth_token=${highEntropyVal}`,
    ].join('\n');
    const findings = scanText(sample, 'app.env.txt', '9988776655');
    expect(findings.map((f) => [f.line, f.rule])).toEqual([
      [4, 'high_entropy_assignment'],
      [5, 'high_entropy_assignment'],
    ]);
    for (const f of findings) {
      const formatted = formatFinding(f);
      expect(formatted).toContain(`${highEntropyVal.slice(0, 3)}***`);
      expect(formatted).not.toContain(highEntropyVal);
    }
  });

  it('masks short and generic secrets without returning raw text', () => {
    expect(maskSecret('abc')).toBe('***');
    expect(maskSecret('secret123456789')).toBe('sec***');
    expect(maskSecret(ghpToken)).toBe('ghp_***');
  });
});

describe('scan-history: git rev-list --all traversal on synthetic repo', () => {
  it('finds secrets removed in later commits across git history and stays clean when none exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scan-history-repo-'));
    try {
      runGit(dir, ['init']);
      runGit(dir, ['config', 'commit.gpgsign', 'false']);

      const secretVal = 'Zx9Qp3Mn7Lk2Vj8Hc4Bg6Df1Ws5Rt0Ya';
      const ghp = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
      const pem = '-----BEGIN ' + 'PRIVATE KEY-----';

      mkdirSync(join(dir, 'nested'), { recursive: true });
      writeFileSync(join(dir, '.env'), `SECRET_TOKEN=${secretVal}\n`);
      writeFileSync(join(dir, 'nested', 'leak.txt'), `gh=${ghp}\n${pem}\n`);
      runGit(dir, ['add', '.']);
      runGit(dir, ['commit', '-m', 'add synthetic secrets']);
      const leakCommit = runGit(dir, ['rev-parse', 'HEAD']).trim();

      rmSync(join(dir, '.env'));
      writeFileSync(join(dir, 'nested', 'leak.txt'), 'clean now\n');
      runGit(dir, ['add', '-A']);
      runGit(dir, ['commit', '-m', 'remove synthetic secrets']);

      const report = scanRepoHistory(dir);
      expect(report.commits).toBe(2);
      expect(report.objects).toBeGreaterThanOrEqual(3);
      for (const f of report.findings) {
        expect(f.commit).toBe(leakCommit);
      }
      const rules = report.findings.map((f) => f.rule);
      expect(rules).toContain('sensitive_file');
      expect(rules).toContain('high_entropy_assignment');
      expect(rules).toContain('github_token');
      expect(rules).toContain('private_key');

      const lines = report.findings.map(formatFinding).join('\n');
      expect(lines).not.toContain(secretVal);
      expect(lines).not.toContain(ghp);
      expect(lines).toContain(leakCommit.slice(0, 7));
      expect(lines).toContain('ghp_***');
      expect(lines).toContain('[REDACTED]');

      const cliScript = join(dirname(fileURLToPath(import.meta.url)), 'scan-history.mjs');
      const cliFail = spawnSync('node', [cliScript, dir], { encoding: 'utf8' });
      expect(cliFail.status).toBe(1);
      expect(cliFail.stdout).toContain(`${leakCommit.slice(0, 7)} nested/leak.txt:1`);
      expect(cliFail.stdout).not.toContain(secretVal);
      expect(cliFail.stdout).not.toContain(ghp);

      const cleanDir = mkdtempSync(join(tmpdir(), 'scan-history-clean-'));
      try {
        runGit(cleanDir, ['init']);
        runGit(cleanDir, ['config', 'commit.gpgsign', 'false']);
        writeFileSync(join(cleanDir, 'index.ts'), 'export const ok = 1;\n');
        runGit(cleanDir, ['add', '.']);
        runGit(cleanDir, ['commit', '-m', 'clean']);
        const cleanReport = scanRepoHistory(cleanDir);
        expect(cleanReport.commits).toBe(1);
        expect(cleanReport.findings).toEqual([]);
        const cliOk = spawnSync('node', [cliScript, cleanDir], { encoding: 'utf8' });
        expect(cliOk.status).toBe(0);
        expect(cliOk.stdout).toContain('0 finding(s)');
      } finally {
        rmSync(cleanDir, { recursive: true, force: true });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
