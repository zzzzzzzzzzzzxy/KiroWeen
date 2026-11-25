import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const verificationDir = join(root, 'verification');

function listPatches() {
  const patches = [];
  for (const area of readdirSync(verificationDir, { withFileTypes: true })) {
    if (!area.isDirectory()) continue;
    const mutantsDir = join(verificationDir, area.name, 'mutants');
    let names;
    try {
      names = readdirSync(mutantsDir);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    for (const name of names.sort()) {
      if (name.endsWith('.patch')) patches.push(join(mutantsDir, name));
    }
  }
  return patches;
}

const failed = [];
const patches = listPatches();
for (const patch of patches) {
  const label = relative(root, patch);
  try {
    execFileSync('git', ['apply', '--check', patch], { cwd: root, stdio: 'pipe' });
    console.log(`ok    ${label}`);
  } catch (error) {
    const reason = String(error.stderr ?? error.message).trim().split('\n')[0];
    console.log(`FAIL  ${label}  ${reason}`);
    failed.push(label);
  }
}

if (patches.length === 0) {
  console.error('check-mutants: no mutant patches found');
  process.exit(1);
}
if (failed.length > 0) {
  console.error(`check-mutants: ${failed.length} of ${patches.length} patch(es) do not apply`);
  process.exit(1);
}
console.log(`check-mutants: all ${patches.length} patches apply`);
