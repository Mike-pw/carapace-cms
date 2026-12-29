import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { CarapaceOptions } from './settings.js';

/**
 * The site's settings, as data, at its root. It holds the options a site may want to change
 * that aren't code, so `astro.config.mjs` has no reason to change. A setting here can turn a
 * service on. None turns a check off.
 */
export const settingsFile = 'carapace.settings.json';

type FromFile = Pick<CarapaceOptions, 'layout' | 'forms' | 'embeds' | 'analytics' | 'collections' | 'lists'>;

const wrong = (what: string, fix: string): Error => new Error(`${settingsFile}: ${what}\n  fix: ${fix}`);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const listed = (names: readonly string[]): string => names.map((name) => `"${name}"`).join(', ');

/** Stops on a name that isn't known, so a typing mistake is never a setting that quietly does nothing. */
function only(value: Record<string, unknown>, known: readonly string[], where: string): void {
  const odd = Object.keys(value).find((name) => !known.includes(name));
  if (odd !== undefined) throw wrong(`${where} has "${odd}", which isn't a setting.`, `Use ${listed(known)}, or take it out.`);
}

function collections(value: unknown): void {
  // Only the outline is read here. What a collection may hold is checked in `lists.ts`, once the page fields are known.
  if (!isObject(value)) throw wrong('"collections" must hold each collection by the name of its folder in content/.', 'Write it like "collections": { "recipes": { "pages": true, "fields": { } } }.');
}

/** What each setting has to look like. What it may say (a safe address, a real host) is checked in `settings.ts`, for both places. */
const shapes: { [name in keyof Required<FromFile>]: (value: unknown) => void } = {
  layout(value) {
    if (typeof value !== 'string' || !/^\.\/src\/(?!.*\.\.)[\w./ -]+\.astro$/.test(value)) {
      throw wrong('"layout" must be an .astro file inside src/.', 'Write it from the site’s root, such as "layout": "./src/layouts/Site.astro".');
    }
  },
  forms(value) {
    // Only the outline is read here. What a form may hold is the check's to say, with the line it is on (`forms.ts`).
    const example = '"forms": { "contact": { "endpoint": "https://...", "fields": [ ... ] } }';
    if (!isObject(value)) throw wrong('"forms" must hold each form by its name.', `Write it like ${example}.`);
    for (const [name, form] of Object.entries(value)) {
      if (!isObject(form)) throw wrong(`the form "${name}" must hold its settings.`, `Write it like ${example}.`);
      if (form.endpoint !== undefined && typeof form.endpoint !== 'string') throw wrong(`the "endpoint" of the form "${name}" must be text, the address it posts to.`, `Write it like ${example}.`);
    }
  },
  embeds(value) {
    if (!Array.isArray(value)) throw wrong('"embeds" must be a list of hosts.', 'Write it like "embeds": ["player.vimeo.com"].');
  },
  collections,
  // The old name of the same setting. It is read until 1.0, and the check warns.
  lists: collections,
  analytics(value) {
    const example = '"analytics": { "cloudflare": "<token>" }';
    if (!isObject(value)) throw wrong('"analytics" must name the service.', `Write it like ${example}.`);
    only(value, ['cloudflare'], '"analytics"');
    if (value.cloudflare !== undefined && typeof value.cloudflare !== 'string') throw wrong('"analytics.cloudflare" must be text.', `Write it like ${example}.`);
  },
};

/** What `carapace.settings.json` says, checked. Nothing when the site has no such file. */
export function readSettingsFile(root: string): FromFile {
  const file = path.join(root, settingsFile);
  if (!existsSync(file)) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw wrong(`it isn't valid JSON. ${error instanceof Error ? error.message : String(error)}`, 'Look for a missing comma or quote mark. JSON takes no comments and no comma after the last item.');
  }
  if (!isObject(raw)) throw wrong('it must hold one object.', 'Start from {} and add a setting.');
  if ('plugins' in raw) throw wrong('"plugins" can\'t be set here, because a plugin is code.', 'Put it in src/blocks.mjs: export const plugins = [ ... ].');
  if ('legacy' in raw) throw wrong('"legacy" can\'t be set here.', "Set it in astro.config.mjs, in the call that takes Carapace's options: { legacy: [...] }.");

  // The old name is let through and never offered.
  const { lists: _old, ...named } = raw;
  only(named, Object.keys(shapes).filter((name) => name !== 'lists'), 'it');
  for (const [name, shape] of Object.entries(shapes)) if (name in raw) shape(raw[name]);
  return raw as FromFile;
}

/** The options from the config and the ones from the settings file, as one. A setting has one home, so the same one in both is an error. */
export function withSettingsFile(root: string, options: CarapaceOptions): CarapaceOptions {
  const file = readSettingsFile(root);
  const twice = Object.keys(file).find((name) => options[name as keyof CarapaceOptions] !== undefined);
  if (twice !== undefined) {
    throw wrong(`"${twice}" is set here and in the site's Astro config too.`, `Keep the one in ${settingsFile}, and take ${twice} out of astro.config.mjs.`);
  }
  return { ...options, ...file };
}
