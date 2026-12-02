import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

function parseArgs(argv) {
  const opts = {
    java: process.env.JAVA || 'java',
    jar: process.env.TLA2TOOLS_JAR || '',
    cfg: path.join(here, 'chart.cfg'),
    out: path.join(here, 'chart.mmd'),
    report: path.join(here, 'chart-report.md'),
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const val = argv[i + 1];
    if (!val) {
      throw new Error(`missing value for argument ${key}`);
    }
    if (key === '--java') opts.java = val;
    else if (key === '--jar') opts.jar = val;
    else if (key === '--cfg') opts.cfg = path.resolve(val);
    else if (key === '--out') opts.out = path.resolve(val);
    else if (key === '--report') opts.report = path.resolve(val);
    else {
      throw new Error(
        `usage: node chart.mjs [--java PATH] [--jar PATH] [--cfg PATH] [--out PATH] [--report PATH] (bad argument: ${key})`,
      );
    }
  }
  return opts;
}

function resolveJar(explicit) {
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`jar not found: ${explicit}`);
    return explicit;
  }
  const localJar = path.join(root, 'verification', '.tools', 'tla2tools.jar');
  if (!existsSync(localJar)) {
    throw new Error(`tla2tools.jar not found at ${localJar} (pass --jar or set TLA2TOOLS_JAR)`);
  }
  const lockPath = path.join(root, 'verification', 'tools.lock');
  if (existsSync(lockPath)) {
    const m = readFileSync(lockPath, 'utf8').match(/^sha256=(.+)$/m);
    if (m) {
      const got = createHash('sha256').update(readFileSync(localJar)).digest('hex');
      if (got !== m[1].trim()) {
        throw new Error(`sha256 mismatch for ${localJar}: got ${got}, want ${m[1].trim()}`);
      }
    }
  }
  return localJar;
}

function parseDotState(rawLabel) {
  const label = rawLabel
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/\\\\/g, '\\');
  const v = {};
  const scalarRe = /\/\\\s+([A-Za-z0-9_]+)\s*=\s*(-?\d+|TRUE|FALSE)(?=\s|$)/g;
  let m;
  while ((m = scalarRe.exec(label)) !== null) {
    const [, k, val] = m;
    if (val === 'TRUE') v[k] = true;
    else if (val === 'FALSE') v[k] = false;
    else v[k] = Number(val);
  }
  const kindMatch = label.match(/kind\s*\|->\s*"([^"]+)"/);
  v.stepKind = kindMatch ? kindMatch[1] : 'none';
  return v;
}

function parseDot(dotText) {
  const nodes = new Map();
  const initNodes = new Set();
  const edges = [];

  const lines = dotText.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const edgeMatch = line.match(/^(-?\d+)\s*->\s*(-?\d+)\s*\[/);
    if (edgeMatch) {
      edges.push([edgeMatch[1], edgeMatch[2]]);
      i += 1;
      continue;
    }
    const nodeStart = line.match(/^(-?\d+)\s*\[label="(.*)$/);
    if (nodeStart) {
      const id = nodeStart[1];
      let chunk = line;
      while (!/"(?:\s*,\s*style\s*=\s*filled)?\];?\s*$/.test(chunk) && i + 1 < lines.length) {
        i += 1;
        chunk += '\n' + lines[i];
      }
      const fullMatch = chunk.match(/^(-?\d+)\s*\[label="([\s\S]*?)"(?:\s*,\s*(style\s*=\s*filled))?\];?\s*$/);
      if (fullMatch) {
        nodes.set(id, parseDotState(fullMatch[2]));
        if (fullMatch[3]) initNodes.add(id);
      }
      i += 1;
      continue;
    }
    i += 1;
  }

  return { nodes, initNodes, edges };
}

function escapeMermaid(text) {
  return text.replace(/"/g, "'");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const jar = resolveJar(opts.jar);
  const view = await import(pathToFileURL(path.join(here, 'chart.view.mjs')).href);

  const tmp = mkdtempSync(path.join(tmpdir(), 'lockframe-chart-'));
  try {
    const dotPath = path.join(tmp, 'states.dot');
    const metadir = path.join(tmp, 'meta');
    const cfgName = path.relative(here, opts.cfg);
    const tlcOut = execFileSync(
      opts.java,
      [
        '-XX:+UseParallelGC',
        '-cp',
        jar,
        'tlc2.TLC',
        '-workers',
        '1',
        '-metadir',
        metadir,
        '-dump',
        'dot',
        dotPath,
        '-config',
        cfgName,
        'LockFrame.tla',
      ],
      { cwd: here, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );

    const { nodes, initNodes, edges } = parseDot(readFileSync(dotPath, 'utf8'));
    const groups = new Map();
    const stateToGroup = new Map();

    for (const [id, v] of nodes) {
      const g = view.stateGroup(v);
      stateToGroup.set(id, g.id);
      if (!groups.has(g.id)) {
        groups.set(g.id, { id: g.id, label: g.label, order: g.order, count: 0, isInit: false });
      }
      const rec = groups.get(g.id);
      rec.count += 1;
      if (initNodes.has(id)) rec.isInit = true;
    }

    const edgeSet = new Map();
    for (const [src, dst] of edges) {
      const sg = stateToGroup.get(src);
      const dg = stateToGroup.get(dst);
      if (!sg || !dg || sg === dg) continue;
      const key = `${sg}->${dg}`;
      if (!edgeSet.has(key)) {
        edgeSet.set(key, {
          from: sg,
          to: dg,
          label: view.edgeText(sg, dg),
          count: 0,
        });
      }
      edgeSet.get(key).count += 1;
    }

    const sortedGroups = [...groups.values()].sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    );
    const sortedEdges = [...edgeSet.values()].sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    );

    const mmdLines = [
      'flowchart TD',
      `  %% ${view.title}`,
      '  START(( ))',
    ];
    for (const g of sortedGroups) {
      mmdLines.push(`  ${g.id}["${escapeMermaid(g.label)}"]`);
      if (g.isInit) {
        mmdLines.push(`  START --> ${g.id}`);
      }
    }
    for (const e of sortedEdges) {
      mmdLines.push(`  ${e.from} -->|"${escapeMermaid(e.label)}"| ${e.to}`);
    }
    const mmd = mmdLines.join('\n') + '\n';
    writeFileSync(opts.out, mmd);

    const generatedMatch = tlcOut.match(/(\d+)\s+states generated,\s+(\d+)\s+distinct states found/);
    const totalGenerated = generatedMatch ? generatedMatch[1] : String(nodes.size);
    const totalDistinct = generatedMatch ? generatedMatch[2] : String(nodes.size);

    const reportLines = [
      `# ${view.title}`,
      '',
      '由 `verification/lockframe/chart.mjs` 对 `chart.cfg` 生成，不手改。`npm run verify` 会重新生成并与本文件和 `chart.mmd` 比对。',
      '',
      `- 导出配置：\`${path.relative(here, opts.cfg)}\``,
      `- TLC 展开：${totalDistinct} 个不同状态（生成 ${totalGenerated} 个状态，原始迁移 ${edges.length} 条）`,
      `- 状态图归并：${sortedGroups.length} 个阶段节点，${sortedEdges.length} 条跨阶段箭头`,
      '',
      '## 阶段分布',
      '',
      '| 节点 ID | 说明 | 包含模型状态数 |',
      '|---|---|---:|',
      ...sortedGroups.map((g) => `| \`${g.id}\` | ${g.label} | ${g.count} |`),
      '',
      '## 阶段迁移',
      '',
      '| 起点 | 终点 | 标签 | 原始迁移数 |',
      '|---|---|---|---:|',
      ...sortedEdges.map((e) => `| \`${e.from}\` | \`${e.to}\` | ${e.label} | ${e.count} |`),
      '',
    ];
    writeFileSync(opts.report, reportLines.join('\n'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

await main();
