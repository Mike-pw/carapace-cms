import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defaultEmbeds } from './embeds.js';
import { settingsFile } from './settings-file.js';

/**
 * The other sites a change lets this one reach, for the statement on the pull request (step L5, point 6).
 * The settings file is data, so a change to it may pass with nobody asked. A host it adds is still the
 * owner's to know about: each one added or taken out is said by name, with what it is for. The forms say
 * their own (`formChanges`).
 */

export interface Services {
  /** The hosts a frame may come from. */
  embeds: readonly string[];
  /** The token of the site's Cloudflare Web Analytics, when it has one. */
  analytics?: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const quoted = (text: string): string => `\`${text.replaceAll('`', "'")}\``;

/** What a site's settings file says about the services it reaches. A file that is missing or broken says nothing, and the check says so itself. */
export function servicesIn(root: string): Services {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(root, settingsFile), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    raw = {};
  }
  const file = isObject(raw) ? raw : {};
  const embeds = Array.isArray(file.embeds) ? file.embeds.filter((host): host is string => typeof host === 'string') : defaultEmbeds;
  const token = isObject(file.analytics) && typeof file.analytics.cloudflare === 'string' ? file.analytics.cloudflare : undefined;
  return { embeds: [...new Set(embeds)], ...(token === undefined ? {} : { analytics: token }) };
}

const analyticsHosts = '`static.cloudflareinsights.com` and `cloudflareinsights.com`';

/** What a change does to the other sites this one may reach, as lines for the statement. Empty when it does nothing to them. */
export function serviceChanges(before: Services, after: Services): string[] {
  const lines: string[] = [];
  for (const host of after.embeds.filter((each) => !before.embeds.includes(each))) {
    lines.push(`- **A page may now show a frame from ${quoted(host)}.** A frame is another site’s page inside this one, such as a video, a map or a booking form. That site sees each visitor who opens the page.`);
  }
  for (const host of before.embeds.filter((each) => !after.embeds.includes(each))) {
    lines.push(`- A page may no longer show a frame from ${quoted(host)}. A page that still has one fails the check.`);
  }
  if (before.analytics === undefined && after.analytics !== undefined) {
    lines.push(`- **Every page now loads Cloudflare Web Analytics.** It counts visits, with a script from ${analyticsHosts}. The numbers go to the Cloudflare account the token belongs to, so check it is the owner’s.`);
  } else if (before.analytics !== undefined && after.analytics === undefined) {
    lines.push(`- The pages no longer load Cloudflare Web Analytics, so visits stop being counted. Nothing is sent to ${analyticsHosts} any more.`);
  } else if (before.analytics !== after.analytics) {
    lines.push('- **The token for Cloudflare Web Analytics changed.** Visits are now counted in the Cloudflare account the new token belongs to, so check it is the owner’s.');
  }
  return lines;
}
