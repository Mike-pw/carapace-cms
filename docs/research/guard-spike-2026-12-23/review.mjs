// The reviewer, run by hand. Reads what a pull request changes and posts
// one check as the app.
//
//   node review.mjs <owner/repo> <pull number> [--kind own|shared] [--open content/,public/images/]
//
// Content only: the check passes. Anything else: the check is held, and
// names the files, until approve.mjs says yes.
import { parseArgs, readCreds, asApp, classify, CHECK_NAME } from './lib.mjs';

const { flags, rest } = parseArgs(process.argv.slice(2));
const [repo, number] = rest;
if (!repo || !number) { console.error('Usage: node review.mjs <owner/repo> <pull number>'); process.exit(2); }
const open = String(flags.open ?? 'content/').split(',').map((s) => s.trim()).filter(Boolean);

const gh = await asApp(readCreds(flags.kind ?? 'own'));

const pull = await gh(`/repos/${repo}/pulls/${number}`);
if (!pull.ok) { console.error(`Pull request: HTTP ${pull.status} ${JSON.stringify(pull.json)}`); process.exit(1); }

const files = [];
for (let page = 1; ; page++) {
  const res = await gh(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`);
  if (!res.ok) { console.error(`Files: HTTP ${res.status} ${JSON.stringify(res.json)}`); process.exit(1); }
  files.push(...res.json.map((f) => f.filename));
  if (res.json.length < 100) break;
}

const verdict = classify(files, open);
const body = verdict.contentOnly
  ? {
      conclusion: 'success',
      output: { title: 'Content only', summary: `All ${files.length} changed files are under ${open.join(', ')}.` },
    }
  : {
      conclusion: 'action_required',
      output: {
        title: 'Held for the owner',
        summary: `This change touches ${verdict.held.length} file(s) outside ${open.join(', ')}:\n\n${verdict.held.map((f) => `- \`${f}\``).join('\n')}\n\nIt can't be merged until the owner says yes.`,
      },
    };

const check = await gh(`/repos/${repo}/check-runs`, {
  method: 'POST',
  body: JSON.stringify({ name: CHECK_NAME, head_sha: pull.json.head.sha, status: 'completed', details_url: pull.json.html_url, ...body }),
});
console.log(`Files: ${files.join(', ') || '(none)'}`);
console.log(`Verdict: ${verdict.contentOnly ? 'content only, passed' : `held (${verdict.held.join(', ')})`}`);
console.log(`Check run: HTTP ${check.status}${check.ok ? ` id ${check.json.id}, from app ${check.json.app?.slug}` : ` ${JSON.stringify(check.json)}`}`);
process.exit(check.ok ? 0 : 1);
