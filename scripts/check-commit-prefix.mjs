import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const COMMIT_PREFIX = /^M\d+-(T\d+|grill|fix|retro|review): /;
const ZERO_SHA = /^0+$/;

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function badSubjects(subjects) {
  return subjects.filter((subject) => !COMMIT_PREFIX.test(subject));
}

function commitExists(sha, git) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

export function pushedSubjects({ before, after, ref }, git = runGit) {
  const branch = ref.replace(/^refs\/heads\//, '');
  const own = `refs/remotes/origin/${branch}`;
  const otherRefs = git(['for-each-ref', '--format=%(refname)', 'refs/remotes/origin'])
    .split('\n')
    .filter((name) => name !== '' && name !== own && name !== 'refs/remotes/origin/HEAD');
  const known = before && !ZERO_SHA.test(before) && commitExists(before, git) ? [before] : [];
  const out = git([
    'log',
    '--no-merges',
    '--format=%s',
    after,
    '--not',
    ...known,
    ...otherRefs,
  ]);
  return out.split('\n').filter((subject) => subject !== '');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [before, after, ref] = process.argv.slice(2);
  if (!after || !ref) {
    console.error('usage: check-commit-prefix.mjs <before> <after> <ref>');
    process.exit(2);
  }
  const subjects = pushedSubjects({ before, after, ref });
  const bad = badSubjects(subjects);
  if (bad.length > 0) {
    for (const subject of bad) console.error(`提交前缀不合规: ${subject}`);
    console.error(`check-commit-prefix: ${bad.length} of ${subjects.length} commit(s) violate ${COMMIT_PREFIX}`);
    process.exit(1);
  }
  console.log(`check-commit-prefix: ok (${subjects.length} commit(s) checked)`);
}
