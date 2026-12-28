// Runs Lighthouse on a built site and holds its four scores to a floor. For this repository's CI, on the starter:
//   node scripts/lighthouse.mjs starter/dist
// It serves the folder itself, so nothing else has to run. Lighthouse comes from npm at a fixed version and
// needs Chrome on the machine, which GitHub's Ubuntu runner has. No site installs it and `carapace check`
// doesn't use it: a site's owner who wants the same runs Lighthouse on their live site.
//
// The floors leave a margin, since a score moves a little from run to run. Three of the four come from
// rules on the page and don't move. Performance is timed on a shared machine and does, so its floor is lower.
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const version = '13.8.0';
const floors = { performance: 80, accessibility: 95, 'best-practices': 95, seo: 95 };
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon' };

const folder = path.resolve(process.argv[2] ?? '');
if (!existsSync(path.join(folder, 'index.html'))) {
  console.error(`No built site at ${folder}. Build it first, then: node scripts/lighthouse.mjs <its dist folder>`);
  process.exit(2);
}

const server = createServer((request, response) => {
  const asked = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  let file = path.join(folder, asked);
  // Never a file outside the folder.
  if (!file.startsWith(folder)) file = path.join(folder, '404.html');
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
  const found = existsSync(file);
  if (!found) file = path.join(folder, '404.html');
  if (!existsSync(file)) return void response.writeHead(404).end();
  response.writeHead(found ? 200 : 404, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `http://127.0.0.1:${server.address().port}/`;

const report = path.join(mkdtempSync(path.join(tmpdir(), 'carapace-lighthouse-')), 'report.json');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
// GitHub's runner has no sandbox for Chrome to use.
const chrome = process.env.CI ? '--headless=new --no-sandbox' : '--headless=new';
// Performance is timed, and a busy runner once scored 75 on a page that scores 96. So a run under a floor is
// tried again, up to three runs, and each score is the best of them. A page that is really slow fails all three.
const tries = 3;
const runs = [];
const best = () => Object.fromEntries(Object.keys(floors).map((name) => [name, Math.max(...runs.map((run) => run[name]))]));
try {
  while (runs.length < tries && (runs.length === 0 || Object.keys(floors).some((name) => best()[name] < floors[name]))) {
    await promisify(execFile)(npx, ['--yes', `lighthouse@${version}`, address, '--quiet', `--chrome-flags=${chrome}`, '--only-categories=performance,accessibility,best-practices,seo', '--output=json', `--output-path=${report}`], { maxBuffer: 64 * 1024 * 1024 });
    const { categories } = JSON.parse(readFileSync(report, 'utf8'));
    runs.push(Object.fromEntries(Object.keys(floors).map((name) => [name, Math.round(categories[name].score * 100)])));
  }
} finally {
  server.close();
}
const scores = best();
const ran = runs.length === 1 ? '' : `, the best of ${runs.length} runs (performance ${runs.map((run) => run.performance).join(', ')})`;

const lines = Object.entries(scores).map(([name, score]) => `| ${name} | ${score} | ${floors[name]} |`);
const table = ['| Lighthouse | Score | Floor |', '| --- | --- | --- |', ...lines].join('\n');
console.log(`Lighthouse ${version} on the home page of ${path.relative(process.cwd(), folder)}${ran}\n\n${table}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Lighthouse ${version}, the starter's home page${ran}\n\n${table}\n`);

const under = Object.entries(scores).filter(([name, score]) => score < floors[name]);
if (under.length > 0) {
  console.error(`\nUnder its floor: ${under.map(([name, score]) => `${name} ${score}`).join(', ')}.`);
  process.exit(1);
}
