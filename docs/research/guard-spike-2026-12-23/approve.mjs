// Stands in for the page where the owner signs in and says yes.
// Posts the same check as passed, as the app.
//
//   node approve.mjs <owner/repo> <pull number> [--kind own|shared]
import { parseArgs, readCreds, asApp, CHECK_NAME } from './lib.mjs';

const { flags, rest } = parseArgs(process.argv.slice(2));
const [repo, number] = rest;
if (!repo || !number) { console.error('Usage: node approve.mjs <owner/repo> <pull number>'); process.exit(2); }

const gh = await asApp(readCreds(flags.kind ?? 'own'));
const pull = await gh(`/repos/${repo}/pulls/${number}`);
if (!pull.ok) { console.error(`Pull request: HTTP ${pull.status} ${JSON.stringify(pull.json)}`); process.exit(1); }

const check = await gh(`/repos/${repo}/check-runs`, {
  method: 'POST',
  body: JSON.stringify({
    name: CHECK_NAME, head_sha: pull.json.head.sha, status: 'completed', conclusion: 'success', details_url: pull.json.html_url,
    output: { title: 'The owner said yes', summary: 'Approved outside GitHub, by a person.' },
  }),
});
console.log(`Check run: HTTP ${check.status}${check.ok ? ` id ${check.json.id}, from app ${check.json.app?.slug}` : ` ${JSON.stringify(check.json)}`}`);
process.exit(check.ok ? 0 : 1);
