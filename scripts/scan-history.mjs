import { execFileSync, spawnSync } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ZERO_SHA = /^0+$/;
const MIN_ENTROPY = 3.5;
const MIN_ASSIGNMENT_LEN = 16;

const SENSITIVE_NAME_PATTERNS = [
  /^\.env(?:\..+)?$/i,
  /\.(?:pem|p12|pfx|ppk|key)$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)$/i,
];

const TOKEN_RULES = [
  {
    rule: 'private_key',
    regex: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    rule: 'github_token',
    regex: /\b(?:github_pat_[A-Za-z0-9_]{20,}|gh[po]_[A-Za-z0-9]{16,})\b/g,
  },
  {
    rule: 'sk_token',
    regex: /(?<![A-Za-z0-9_-])sk-(?:proj-|ant-|live-|test-|svcacct-)?[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])/g,
  },
  {
    rule: 'aws_key',
    regex: /\b(?:AKIA|ASIA|ABIA|ACCA|AGPA|AIDA|AIPA|ANPA|ANVA|APKA|AROA|ASCA|AVPA)[0-9A-Z]{16}\b/g,
  },
];

const ASSIGNMENT_REGEX =
  /(?<![A-Za-z0-9_])([A-Za-z0-9_.-]*(?:key|token|secret))\s*[:=]\s*(['"]?)([A-Za-z0-9+/=._-]{16,})\2/gi;

const NON_SECRET_PATH_SUFFIX = /\.(?:ts|tsx|js|mjs|cjs|py|md|json|html|css|png|mp3|cfg|tla|patch|ya?ml)$/i;

export function shannonEntropy(value) {
  if (!value) return 0;
  const counts = new Map();
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function charClassCount(value) {
  let classes = 0;
  if (/[a-z]/.test(value)) classes += 1;
  if (/[A-Z]/.test(value)) classes += 1;
  if (/[0-9]/.test(value)) classes += 1;
  if (/[^A-Za-z0-9_]/.test(value)) classes += 1;
  return classes;
}

function isLikelyPathOrUrl(value) {
  if (/^(?:\/|\.\.?\/|https?:\/\/)/i.test(value)) return true;
  if (value.includes('://')) return true;
  if (NON_SECRET_PATH_SUFFIX.test(value)) return true;
  return false;
}

export function isHighEntropySecret(value) {
  if (value.length < MIN_ASSIGNMENT_LEN) return false;
  if (isLikelyPathOrUrl(value)) return false;
  if (charClassCount(value) < 2) return false;
  return shannonEntropy(value) >= MIN_ENTROPY;
}

export function isSensitiveFilePath(filePath) {
  const name = basename(filePath);
  return SENSITIVE_NAME_PATTERNS.some((re) => re.test(name));
}

export function maskSecret(secret) {
  if (/-----BEGIN .*PRIVATE KEY/i.test(secret)) {
    return '-----BEGIN [REDACTED] PRIVATE KEY-----';
  }
  const knownPrefixes = [
    'github_pat_',
    'ghp_',
    'gho_',
    'sk-proj-',
    'sk-ant-',
    'sk-live-',
    'sk-test-',
    'sk-svcacct-',
    'sk-',
    'AKIA',
    'ASIA',
    'ABIA',
    'ACCA',
    'AGPA',
    'AIDA',
    'AIPA',
    'ANPA',
    'ANVA',
    'APKA',
    'AROA',
    'ASCA',
    'AVPA',
  ];
  for (const prefix of knownPrefixes) {
    if (secret.startsWith(prefix)) {
      return `${prefix}***`;
    }
  }
  if (secret.length <= 6) return '***';
  return `${secret.slice(0, 3)}***`;
}

function redactLine(lineText, spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const merged = [];
  for (const span of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && span.start < prev.end) {
      if (span.end > prev.end) {
        prev.end = span.end;
        prev.masked = maskSecret(lineText.slice(prev.start, prev.end));
      }
    } else {
      merged.push({ ...span, masked: maskSecret(lineText.slice(span.start, span.end)) });
    }
  }
  let out = '';
  let cursor = 0;
  for (const span of merged) {
    out += lineText.slice(cursor, span.start) + span.masked;
    cursor = span.end;
  }
  out += lineText.slice(cursor);
  const trimmed = out.trim();
  if (trimmed.length <= 140) return trimmed;
  return `${trimmed.slice(0, 137)}...`;
}

export function scanLineContent(lineText) {
  const spans = [];
  for (const { rule, regex } of TOKEN_RULES) {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(lineText)) !== null) {
      spans.push({
        rule,
        start: m.index,
        end: m.index + m[0].length,
        secret: m[0],
      });
    }
  }
  ASSIGNMENT_REGEX.lastIndex = 0;
  let m;
  while ((m = ASSIGNMENT_REGEX.exec(lineText)) !== null) {
    const value = m[3];
    if (!isHighEntropySecret(value)) continue;
    const valOffset = m[0].lastIndexOf(value);
    const start = m.index + valOffset;
    const end = start + value.length;
    const overlapsKnown = spans.some((s) => !(end <= s.start || start >= s.end));
    if (!overlapsKnown) {
      spans.push({
        rule: 'high_entropy_assignment',
        start,
        end,
        secret: value,
      });
    }
  }
  if (spans.length === 0) return [];
  const snippet = redactLine(lineText, spans);
  const seenRules = new Set();
  const matches = [];
  for (const span of spans) {
    if (seenRules.has(span.rule)) continue;
    seenRules.add(span.rule);
    matches.push({ rule: span.rule, snippet });
  }
  return matches;
}

export function scanText(text, filePath, commit = '0000000') {
  const findings = [];
  if (isSensitiveFilePath(filePath)) {
    findings.push({
      commit,
      path: filePath,
      line: 0,
      rule: 'sensitive_file',
      snippet: `[sensitive filename] ${basename(filePath)}`,
    });
  }
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const lineMatches = scanLineContent(lines[i]);
    for (const match of lineMatches) {
      findings.push({
        commit,
        path: filePath,
        line: i + 1,
        rule: match.rule,
        snippet: match.snippet,
      });
    }
  }
  return findings;
}

export function formatFinding(finding) {
  const shortCommit = finding.commit.slice(0, 7);
  return `${shortCommit} ${finding.path}:${finding.line} [${finding.rule}] ${finding.snippet}`;
}

function isBinaryBuffer(buf) {
  const limit = Math.min(buf.length, 8000);
  for (let i = 0; i < limit; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function readBlobsBatch(repoRoot, blobShas) {
  const result = new Map();
  if (blobShas.length === 0) return result;
  const input = `${blobShas.join('\n')}\n`;
  const proc = spawnSync('git', ['cat-file', '--batch'], {
    cwd: repoRoot,
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (proc.status !== 0) {
    throw new Error(`git cat-file --batch failed: ${proc.stderr?.toString('utf8') ?? ''}`);
  }
  const buf = proc.stdout;
  let offset = 0;
  while (offset < buf.length) {
    const nl = buf.indexOf(10, offset);
    if (nl === -1) break;
    const header = buf.subarray(offset, nl).toString('utf8');
    offset = nl + 1;
    const parts = header.split(' ');
    if (parts[1] === 'missing') continue;
    const sha = parts[0];
    const type = parts[1];
    const size = Number(parts[2]);
    const body = buf.subarray(offset, offset + size);
    offset += size + 1;
    if (type === 'blob') {
      result.set(sha, body);
    }
  }
  return result;
}

export function scanRepoHistory(repoRoot) {
  const revOut = execFileSync('git', ['rev-list', '--all', '--reverse'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  const commits = revOut.split('\n').filter((line) => line !== '');
  if (commits.length === 0) {
    return { commits: 0, objects: 0, findings: [] };
  }

  const diffProc = spawnSync(
    'git',
    ['diff-tree', '--stdin', '--root', '-r', '-m', '--no-renames', '-z'],
    {
      cwd: repoRoot,
      input: `${commits.join('\n')}\n`,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (diffProc.status !== 0) {
    throw new Error(`git diff-tree failed: ${diffProc.stderr?.toString('utf8') ?? ''}`);
  }

  const raw = diffProc.stdout.toString('utf8');
  const tokens = raw.split('\0');
  let currentCommit = '';
  const seenPairs = new Set();
  const entries = [];
  const uniqueBlobs = new Set();

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === '') {
      i += 1;
      continue;
    }
    if (tok.startsWith(':')) {
      const meta = tok.slice(1).split(' ');
      const newMode = meta[1];
      const newSha = meta[3];
      const status = meta[4];
      const filePath = tokens[i + 1] ?? '';
      i += 2;
      if (
        status === 'D' ||
        newMode === '160000' ||
        ZERO_SHA.test(newSha) ||
        !filePath
      ) {
        continue;
      }
      const pairKey = `${newSha}\0${filePath}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      uniqueBlobs.add(newSha);
      entries.push({ commit: currentCommit, blobSha: newSha, path: filePath });
    } else {
      const commitMatch = tok.match(/^([0-9a-f]{40,64})(?:\s|$)/i);
      if (commitMatch) {
        currentCommit = commitMatch[1];
      }
      i += 1;
    }
  }

  const blobs = readBlobsBatch(repoRoot, [...uniqueBlobs]);
  const findings = [];

  for (const entry of entries) {
    if (isSensitiveFilePath(entry.path)) {
      findings.push({
        commit: entry.commit,
        path: entry.path,
        line: 0,
        rule: 'sensitive_file',
        snippet: `[sensitive filename] ${basename(entry.path)}`,
      });
    }
    const body = blobs.get(entry.blobSha);
    if (!body || isBinaryBuffer(body)) continue;
    const text = body.toString('utf8');
    const lines = text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const matches = scanLineContent(lines[idx]);
      for (const m of matches) {
        findings.push({
          commit: entry.commit,
          path: entry.path,
          line: idx + 1,
          rule: m.rule,
          snippet: m.snippet,
        });
      }
    }
  }

  return {
    commits: commits.length,
    objects: uniqueBlobs.size,
    findings,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..');
  const report = scanRepoHistory(root);
  for (const finding of report.findings) {
    console.log(formatFinding(finding));
  }
  console.log(
    `scan-history: scanned ${report.commits} commit(s), ${report.objects} object(s), ${report.findings.length} finding(s)`,
  );
  if (report.findings.length > 0) {
    process.exit(1);
  }
}
