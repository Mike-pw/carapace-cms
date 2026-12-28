import { axePages } from './axe.js';

/**
 * The second opinion, as a program of its own: `node axe-run.js <dist> <installed>`.
 * `carapace check` starts it and gives it a time limit, so a page that axe-core
 * can't get through ends this program and not the check. It prints the result as JSON.
 */
const [dist, installed] = process.argv.slice(2);
if (!dist || !installed) {
  process.exitCode = 1;
} else {
  process.stdout.write(JSON.stringify(await axePages(dist, installed)));
}
