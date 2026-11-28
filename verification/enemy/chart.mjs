import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const PHASE_ORDER = [
  "逼近", "待命", "近战蓄力", "红圈蓄力", "拔锤虚弱", "吟唱回血",
  "紫电麻痹", "破盾僵直", "弹反眩晕",
];

const parseArgs = (argv) => {
  const opts = {
    java: process.env.JAVA || "java",
    jar: path.join(here, "..", ".tools", "tla2tools.jar"),
    cfg: path.join(here, "chart.cfg"),
    out: path.join(here, "chart.mmd"),
    report: path.join(here, "chart-report.md"),
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key.startsWith("--") || !(key.slice(2) in opts) || value === undefined) {
      throw new Error(`usage: node chart.mjs [--java PATH] [--jar PATH] [--cfg PATH] [--out PATH] [--report PATH] (bad argument: ${key})`);
    }
    opts[key.slice(2)] = path.resolve(value);
  }
  return opts;
};

const runTlc = (opts, workDir) => {
  const dotPath = path.join(workDir, "graph.dot");
  const result = spawnSync(
    opts.java,
    [
      "-XX:+UseParallelGC", "-cp", opts.jar, "tlc2.TLC", "-workers", "auto",
      "-metadir", path.join(workDir, "meta"),
      "-dump", "dot,actionlabels", dotPath,
      "-config", opts.cfg, "EnemyFSM.tla",
    ],
    { cwd: here, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  if (result.error) throw new Error(`cannot run ${opts.java}: ${result.error.message}`);
  const log = `${result.stdout}${result.stderr}`;
  if (!log.includes("Model checking completed. No error has been found.")) {
    throw new Error(`TLC did not finish clean on ${path.basename(opts.cfg)}:\n${log.split("\n").slice(-40).join("\n")}`);
  }
  const counts = /(\d+) states generated, (\d+) distinct states found/.exec(log);
  if (!counts) throw new Error("TLC output has no state counts");
  return { dotPath, generated: Number(counts[1]), distinct: Number(counts[2]) };
};

const unescapeDot = (s) => s.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");

const parseValue = (text) => {
  const txt = text.trim();
  if (txt.startsWith('"')) return JSON.parse(txt);
  if (txt === "TRUE") return true;
  if (txt === "FALSE") return false;
  if (txt.startsWith("{")) return [...txt.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  if (txt.startsWith("[")) {
    const rec = {};
    for (const m of txt.matchAll(/(\w+) \|-> ("[^"]*"|TRUE|FALSE|-?\d+)/g)) rec[m[1]] = parseValue(m[2]);
    return rec;
  }
  return Number(txt);
};

const parseState = (label) => {
  const parts = unescapeDot(label).split(/\n?\/\\ /).filter(Boolean);
  const v = {};
  for (const p of parts) {
    const i = p.indexOf(" = ");
    v[p.slice(0, i)] = parseValue(p.slice(i + 3));
  }
  return v;
};

const readDot = async (dotPath) => {
  const nodeRe = /^(-?\d+) \[label="((?:[^"\\]|\\.)*)"/;
  const edgeRe = /^(-?\d+) -> (-?\d+) \[label="([^"]*)"/;
  const states = new Map();
  const seen = new Set();
  const edges = [];
  const lines = readline.createInterface({ input: fs.createReadStream(dotPath, "utf8"), crlfDelay: Infinity });
  for await (const line of lines) {
    const edge = edgeRe.exec(line);
    if (edge) {
      const key = `${edge[1]}|${edge[2]}|${edge[3]}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push({ from: edge[1], to: edge[2], action: edge[3] });
      }
      continue;
    }
    const node = nodeRe.exec(line);
    if (node && !states.has(node[1])) states.set(node[1], parseState(node[2]));
  }
  return { states, edges };
};

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const phaseRank = (label) => {
  const i = PHASE_ORDER.findIndex((p) => label.startsWith(p));
  return i < 0 ? PHASE_ORDER.length : i;
};

const mermaidEscape = (s) => s.replace(/[→（），]/g, (c) => `#${c.codePointAt(0)};`);

const buildChart = (view, states, edges) => {
  const nodeOf = (v) => {
    const s = view.state(v);
    return Array.isArray(s) ? { group: s[0], label: s[1] } : { group: null, label: s };
  };
  const keyOfNode = (n) => `${n.group ?? ""}::${n.label}`;

  const nodes = new Map();
  const flagNodes = new Map();
  for (const v of states.values()) {
    const n = nodeOf(v);
    nodes.set(keyOfNode(n), n);
    const f = view.flag(v);
    if (f !== null) flagNodes.set(`${n.group}::flag::${f}`, { group: n.group, label: f });
  }

  const arrows = new Map();
  const flagArrows = new Map();
  for (const e of edges) {
    const a = states.get(e.from);
    const b = states.get(e.to);
    if (!a || !b) throw new Error(`edge ${e.from} -> ${e.to} refers to a state TLC did not dump`);
    const na = nodeOf(a);
    const nb = nodeOf(b);
    const label = view.step(e.action, a, b);
    if (label) {
      const lifted = view.groupEdge(label);
      const fa = lifted && na.group ? `group:${na.group}` : keyOfNode(na);
      const fb = lifted && nb.group && label.startsWith("chooseSplice") ? `group:${nb.group}` : keyOfNode(nb);
      arrows.set(`${fa}>>${fb}>>${label}`, { fa, fb, label });
    }
    const flagLabel = view.flagStep(e.action, a, b);
    if (flagLabel && na.group && na.group === nb.group) {
      const fa = `${na.group}::flag::${view.flag(a)}`;
      const fb = `${na.group}::flag::${view.flag(b)}`;
      flagArrows.set(`${fa}>>${fb}>>${flagLabel}`, { fa, fb, label: flagLabel });
    }
  }

  const groups = [...new Set([...nodes.values()].map((n) => n.group).filter((g) => g !== null))].sort(byText);
  if (groups.length === 0) throw new Error("no wave groups in the TLC state graph");
  const topLevel = [...nodes.entries()].filter(([, n]) => n.group === null);
  const draftNodes = topLevel.filter(([, n]) => n.label.startsWith("选牌")).sort((x, y) => byText(x[1].label, y[1].label));
  const endNodes = topLevel.filter(([, n]) => !n.label.startsWith("选牌")).sort((x, y) => byText(x[1].label, y[1].label));

  let id = 0;
  const ids = new Map();
  const lines = ["---", `title: "${view.title}"`, "---", "stateDiagram-v2"];

  const emitGroup = (group) => {
    const members = [...nodes.entries()]
      .filter(([, n]) => n.group === group)
      .sort((x, y) => phaseRank(x[1].label) - phaseRank(y[1].label) || byText(x[1].label, y[1].label));
    const gid = `s${id++}`;
    ids.set(`group:${group}`, gid);
    lines.push(`  state "${group}" as ${gid} {`);
    const memberIds = [];
    for (const [k, n] of members) {
      const nid = `s${id++}`;
      ids.set(k, nid);
      memberIds.push(nid);
      lines.push(`    ${nid}: ${n.label}`);
    }
    lines.push(`    [*] --> ${memberIds[0]}`);
    const flags = [...flagNodes.entries()]
      .filter(([, n]) => n.group === group)
      .sort((x, y) => (x[1].label === y[1].label ? 0 : x[1].label === "无蓄势" ? -1 : 1));
    if (flags.length) {
      lines.push("    --");
      const flagIds = [];
      for (const [k, n] of flags) {
        const nid = `s${id++}`;
        ids.set(k, nid);
        flagIds.push(nid);
        lines.push(`    ${nid}: ${n.label}`);
      }
      lines.push(`    [*] --> ${flagIds[0]}`);
    }
    lines.push("  }");
  };

  const emitTop = ([k, n]) => {
    const nid = `s${id++}`;
    ids.set(k, nid);
    lines.push(`  ${nid}: ${n.label}`);
  };

  groups.forEach((group, i) => {
    emitGroup(group);
    if (i < groups.length - 1 && draftNodes[i]) emitTop(draftNodes[i]);
  });
  for (const n of endNodes) emitTop(n);
  lines.push(`  [*] --> ${ids.get(`group:${groups[0]}`)}`);

  const num = (k) => Number(ids.get(k).slice(1));
  const drawn = [...arrows.values(), ...flagArrows.values()].sort(
    (x, y) => num(x.fa) - num(y.fa) || num(x.fb) - num(y.fb) || byText(x.label, y.label),
  );
  for (const a of drawn) lines.push(`  ${ids.get(a.fa)} --> ${ids.get(a.fb)}: ${mermaidEscape(a.label)}`);

  return {
    mermaid: `${lines.join("\n")}\n`,
    nodeCount: nodes.size + flagNodes.size + groups.length,
    arrowCount: drawn.length,
  };
};

const readInvariants = (cfgPath) => {
  const names = [];
  let inBlock = false;
  for (const line of fs.readFileSync(cfgPath, "utf8").split("\n")) {
    const text = line.trim();
    if (text === "INVARIANTS") {
      inBlock = true;
    } else if (inBlock && /^[A-Za-z0-9_]+$/.test(text) && !/^[A-Z_]+$/.test(text)) {
      names.push(text);
    } else if (inBlock) {
      inBlock = false;
    }
  }
  return names;
};

const buildReport = (cfgPath, tlc, edgeCount, chart) => {
  const invariants = readInvariants(path.resolve(cfgPath));
  return [
    "# EnemyFSM 状态图报告",
    "",
    "由 `verification/enemy/chart.mjs` 对 `chart.cfg` 生成，不手改。`npm run verify` 会重新生成并与本文件和 `chart.mmd` 比对。",
    "",
    `TLC 生成 ${tlc.generated} 个状态，去重后 ${tlc.distinct} 个，导出 ${edgeCount} 条迁移（按起点、终点、动作去重）。`,
    `图画 ${chart.nodeCount} 个节点、${chart.arrowCount} 条箭头。`,
    "不改变 `phase`、蓄势、选牌或胜负的迁移没有画，文字相同的箭头合并成一条。",
    "",
    "## 成立的性质",
    `${invariants.join("、")}、无死锁`,
    "",
  ].join("\n");
};

const main = async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.jar)) throw new Error(`missing ${opts.jar}`);
  const view = await import(pathToFileURL(path.join(here, "chart.view.mjs")).href);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "necro-jockey-chart-"));
  try {
    const tlc = runTlc(opts, workDir);
    const { states, edges } = await readDot(tlc.dotPath);
    if (states.size !== tlc.distinct) {
      throw new Error(`dot dump has ${states.size} states, TLC reported ${tlc.distinct}`);
    }
    const chart = buildChart(view, states, edges);
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    fs.mkdirSync(path.dirname(opts.report), { recursive: true });
    fs.writeFileSync(opts.out, chart.mermaid);
    fs.writeFileSync(opts.report, buildReport(opts.cfg, tlc, edges.length, chart));
    console.log(JSON.stringify({ states: states.size, edges: edges.length, nodes: chart.nodeCount, arrows: chart.arrowCount }));
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
