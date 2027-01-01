import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { builtAddresses, key } from './addresses.js';
import type { Problem } from './check/page.js';
import { closest, isNear } from './closest.js';
import { configFile } from './legacy.js';
import type { Site } from './plugin.js';
import { siteUrl } from './found.js';
import { siteFile } from './site.js';
import { fieldTypes, type DrawnField, type DrawnForm, type FieldType } from './form-fields.js';
import { isSafeUrl } from './url.js';

export { fieldTypes, type DrawnField, type DrawnForm, type FieldType } from './form-fields.js';

/** The settings file, named here too: `settings-file.ts` reads this file's types. */
const settingsFile = 'carapace.settings.json';

/**
 * A form, written once, in the site's settings. The page, the check, the
 * policy and the statement on a pull request all read this one definition,
 * so they can't disagree. Carapace ships no receiver: a form posts to a form
 * service the owner names.
 */

/** What an agent tends to write for a type, and the type it meant. */
const meant: Readonly<Record<string, FieldType>> = {
  textarea: 'long-text',
  longtext: 'long-text',
  message: 'long-text',
  tel: 'phone',
  telephone: 'phone',
  select: 'choice',
  radio: 'choice',
  dropdown: 'choice',
  tick: 'checkbox',
  'tick-box': 'checkbox',
  boolean: 'checkbox',
  string: 'text',
  input: 'text',
};

/** What a browser may fill in for the visitor. A short list: what a contact form asks for. */
export const autocompletes = [
  'off',
  'name',
  'given-name',
  'family-name',
  'email',
  'tel',
  'organization',
  'street-address',
  'address-line1',
  'address-line2',
  'address-level2',
  'address-level1',
  'postal-code',
  'country-name',
  'url',
  'bday',
] as const;

/** A field as the site writes it. Nothing here is trusted until `formProblems` has read it. */
export interface FieldSetting {
  name?: unknown;
  label?: unknown;
  type?: unknown;
  required?: unknown;
  options?: unknown;
  value?: unknown;
  autocomplete?: unknown;
}

/** A form as the site writes it, in `carapace.settings.json` under `forms`. */
export interface FormSetting {
  /** Where it posts. The address a form service gives the owner. */
  endpoint?: string;
  /** The fields, in order. */
  fields?: readonly FieldSetting[];
  /** The words on the button. */
  submit?: string;
  /** The site's own page a visitor lands on after sending, such as `/thanks/`. */
  thanks?: string;
  /** The name of the hidden field the form service reads that page's address from, such as `redirect`. */
  thanksField?: string;
  /** The name of the trap field the form service reads: one a person never sees and a spam robot fills in. */
  trap?: string;
  /** A second place for the message when `endpoint` refuses it or can't be reached: a second service, or a second account at the same one. */
  fallback?: FallbackSetting;
}

/** A form's fallback as the site writes it. Its fields are hidden ones only: the fixed values the second place asks for. */
export interface FallbackSetting {
  endpoint?: unknown;
  fields?: unknown;
}

export type Forms = Readonly<Record<string, FormSetting>>;

const formKeys = ['endpoint', 'fields', 'submit', 'thanks', 'thanksField', 'trap', 'fallback'] as const;
const fallbackKeys = ['endpoint', 'fields'] as const;
const fieldKeys = ['name', 'label', 'type', 'required', 'options', 'value', 'autocomplete'] as const;

/** A field name is the receiver's to choose (`EMAIL`, `00N5e00000abcde`, `entry.1234`), so only what would break the HTML is refused. */
const fieldName = /^[^\s"'<>]{1,100}$/;
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const listed = (names: readonly string[]): string => names.join(', ');

/** What a browser fills in when the definition doesn't say: by the type, then by a name everyone uses. */
function autocompleteOf(type: FieldType, name: string): string | undefined {
  if (type === 'email') return 'email';
  if (type === 'phone') return 'tel';
  if (type !== 'text') return undefined;
  const plain = name.toLowerCase().replace(/[^a-z]/g, '');
  const known: Record<string, string> = {
    name: 'name',
    fullname: 'name',
    firstname: 'given-name',
    fname: 'given-name',
    lastname: 'family-name',
    lname: 'family-name',
    company: 'organization',
    organization: 'organization',
    organisation: 'organization',
    postcode: 'postal-code',
    postalcode: 'postal-code',
    zip: 'postal-code',
    city: 'address-level2',
  };
  return known[plain];
}

const option = (value: unknown): { label: string; value: string } | undefined =>
  isText(value)
    ? { label: value, value }
    : isObject(value) && isText(value.label) && typeof value.value === 'string'
      ? { label: value.label, value: value.value }
      : undefined;

/** The site's address with the thank-you page on the end: a form service is on another host, so it needs the whole address. */
function thanksAddress(site: string | undefined, base: string, thanks: string): string | undefined {
  if (!site) return undefined;
  try {
    return new URL(base.replace(/\/$/, '') + thanks, site).href;
  } catch {
    return undefined;
  }
}

/**
 * The forms as the component draws them. It leaves out what the check
 * refuses, so a page in dev shows the fields that are right, and the build,
 * which runs the check first, never gets this far with one that is wrong.
 */
export function drawnForms(forms: Forms, site: string | undefined, base = '/'): Record<string, DrawnForm> {
  const drawn: Record<string, DrawnForm> = {};
  for (const [name, form] of Object.entries(forms)) {
    if (!isObject(form) || typeof form.endpoint !== 'string') continue;
    const fields = Array.isArray(form.fields)
      ? form.fields.flatMap((field: FieldSetting): DrawnField[] => {
          if (!isObject(field) || !isText(field.name) || !fieldName.test(field.name)) return [];
          const type = fieldTypes.find((each) => each === field.type);
          if (!type || (type !== 'hidden' && !isText(field.label))) return [];
          const autocomplete = isText(field.autocomplete) ? field.autocomplete : autocompleteOf(type, field.name);
          return [
            {
              name: field.name,
              label: isText(field.label) ? field.label : '',
              type,
              required: field.required === true,
              options: Array.isArray(field.options) ? field.options.flatMap((each) => option(each) ?? []) : [],
              value: typeof field.value === 'string' ? field.value : type === 'checkbox' ? 'yes' : '',
              ...(autocomplete ? { autocomplete } : {}),
            },
          ];
        })
      : [];
    const address = isText(form.thanks) && isText(form.thanksField) ? thanksAddress(site, base, form.thanks) : undefined;
    const fallback = isObject(form.fallback) && isText(form.fallback.endpoint) && isSafeUrl(form.fallback.endpoint) ? form.fallback : undefined;
    drawn[name] = {
      action: form.endpoint,
      fields,
      ...(isText(form.submit) ? { submit: form.submit } : {}),
      ...(isText(form.trap) ? { trap: form.trap } : {}),
      ...(address && isText(form.thanksField) ? { thanks: { name: form.thanksField, value: address } } : {}),
      ...(isText(form.thanks) && form.thanks.startsWith('/') && !form.thanks.startsWith('//') ? { thanksPage: base.replace(/\/$/, '') + form.thanks } : {}),
      ...(fallback ? { fallback: { action: String(fallback.endpoint), fields: [...fixedValues(fallback as FormSetting)].map(([field, value]) => ({ name: field, value })) } } : {}),
    };
  }
  return drawn;
}

const origin = (address: unknown): string | undefined => {
  try {
    const url = new URL(typeof address === 'string' ? address : '');
    return /^https?:$/.test(url.protocol) ? url.origin : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The policy's `form-action`, written from the forms the settings hold, the
 * way `frame-src` is written from the embed list. A form can post to the
 * site itself and to the hosts the definitions name, and to no other.
 *
 * The site is always in it. Measured in Chrome (2026-12-27): the rule also
 * holds the address a form service sends the visitor on to, so without the
 * site here the answers arrive and the visitor never sees the thank-you
 * page. The site's own address is named too, because on a preview the page
 * is on another host than the one the service sends the visitor back to.
 */
export function formAction(forms: Forms, site?: string): `form-action ${string}` {
  const hosts = new Set<string>();
  for (const form of Object.values(forms)) {
    const host = isObject(form) ? origin(form.endpoint) : undefined;
    if (host) hosts.add(host);
  }
  const own = hosts.size > 0 ? origin(site) : undefined;
  if (own) hosts.add(own);
  return `form-action ${["'self'", ...[...hosts].sort()].join(' ')}`;
}

/**
 * The policy's `connect-src`: where a script on a page may send or fetch.
 * The site itself, both addresses of each form that has a fallback, since a
 * script sends that form, and whatever else Carapace's own scripts call
 * (`also`). A script can reach no other host.
 */
export function connectSrc(forms: Forms, also: readonly string[] = []): `connect-src ${string}` {
  const hosts = new Set<string>(also);
  for (const form of Object.values(forms)) {
    const second = isObject(form) && isObject(form.fallback) ? origin(form.fallback.endpoint) : undefined;
    const first = second ? origin(form.endpoint) : undefined;
    if (first && second) hosts.add(first).add(second);
  }
  return `connect-src ${["'self'", ...[...hosts].sort()].join(' ')}`;
}

/**
 * The line each key and each list item starts on, by its path: `forms.contact.fields.2.type`.
 * The text is JSON that has already been read once, so this only has to walk it.
 */
export function jsonLines(text: string): Map<string, number> {
  const lines = new Map<string, number>();
  let at = 0;
  const line = (): number => text.slice(0, at).split('\n').length;
  const space = (): void => {
    while (/\s/.test(text[at] ?? '')) at++;
  };
  const string = (): string => {
    const start = at++;
    while (at < text.length && text[at] !== '"') at += text[at] === '\\' ? 2 : 1;
    at++;
    try {
      return JSON.parse(text.slice(start, at)) as string;
    } catch {
      return '';
    }
  };
  const value = (where: string): void => {
    space();
    if (text[at] === '{') {
      at++;
      for (space(); at < text.length && text[at] !== '}'; space()) {
        if (text[at] === ',') {
          at++;
          continue;
        }
        const start = line();
        const name = string();
        const inner = where ? `${where}.${name}` : name;
        lines.set(inner, start);
        space();
        at++; // the colon
        value(inner);
      }
      at++;
    } else if (text[at] === '[') {
      at++;
      let index = 0;
      for (space(); at < text.length && text[at] !== ']'; space()) {
        if (text[at] === ',') {
          at++;
          continue;
        }
        const inner = `${where}.${index++}`;
        lines.set(inner, line());
        value(inner);
      }
      at++;
    } else if (text[at] === '"') {
      string();
    } else {
      while (at < text.length && !/[,\]}\s]/.test(text[at] ?? '')) at++;
    }
  };
  value('');
  return lines;
}

/** Where the forms are written: the settings file, or the Astro config of a site that sets them there. */
function whereWritten(root: string): { file: string; lineOf: (...parts: (string | number)[]) => number } {
  const file = path.join(root, settingsFile);
  if (existsSync(file)) {
    const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    if (/"forms"\s*:/.test(text)) {
      const lines = jsonLines(text);
      return {
        file: settingsFile,
        // The nearest line there is: the field, then the form, then the list of forms.
        lineOf: (...parts) => {
          for (let length = parts.length; length >= 0; length--) {
            const found = lines.get(['forms', ...parts.slice(0, length)].join('.'));
            if (found !== undefined) return found;
          }
          return 1;
        },
      };
    }
  }
  const config = configFile(root);
  return { file: config ? path.basename(config) : settingsFile, lineOf: () => 1 };
}

/** A value nobody filled in: `<key>`, `...`, `YOUR_KEY`, `xxxx`. */
export const isPlaceholder = (value: unknown): boolean =>
  typeof value === 'string' && (/^\s*<[^<>]*>\s*$/.test(value) || /^\s*(\.{3,}|…+|x{3,}|todo|tbd|changeme)\s*$/i.test(value) || /^\s*(your|my)[-_ ]/i.test(value));

const example =
  '{ "name": "email", "label": "Email", "type": "email", "required": true }';

/** What is wrong with the forms as they are written, before anything is built. */
export function formProblems(root: string, forms: Forms): Problem[] {
  const names = Object.keys(forms);
  if (names.length === 0) return [];
  const { file, lineOf } = whereWritten(root);
  const problems: Problem[] = [];
  const error = (parts: (string | number)[], message: string, fix: string): void => {
    problems.push({ level: 'error', file, line: lineOf(...parts), message, fix });
  };

  for (const [form, setting] of Object.entries(forms)) {
    const said = `The form '${form}'`;
    if (!isObject(setting)) {
      error([form], `${said} must hold its settings.`, `Write it like "${form}": { "endpoint": "https://...", "fields": [${example}] }.`);
      continue;
    }
    const odd = Object.keys(setting).find((name) => !(formKeys as readonly string[]).includes(name));
    if (odd !== undefined) {
      const near = closest(odd, formKeys);
      error([form, odd], `${said} has "${odd}", which isn't a form setting.`, `${isNear(odd, near) ? `Did you mean "${near}"? ` : ''}A form takes ${listed(formKeys)}.`);
    }

    // Nowhere to go. No form is better than one that looks right and sends nothing.
    if (!isText(setting.endpoint)) {
      error(
        [form],
        `${said} has nowhere to go.`,
        `Add "endpoint": "https://...", the address the owner's form service gives. If the owner has none yet, take the form out of the page and put a phone link and an email link there instead.`,
      );
    } else if (!isSafeUrl(setting.endpoint)) {
      error([form, 'endpoint'], `${said} posts to '${setting.endpoint}', which isn't an address a form can post to.`, 'Use the https address the form service gives.');
    } else if (/^http:/i.test(setting.endpoint.trim())) {
      // What a visitor writes in a form is theirs. Over http anyone between them and the service can read it.
      error([form, 'endpoint'], `${said} posts to '${setting.endpoint}', which isn't https, so what a visitor writes can be read on the way.`, 'Use the https address the form service gives.');
    }

    for (const name of ['submit', 'thanks', 'thanksField', 'trap'] as const) {
      if (setting[name] !== undefined && !isText(setting[name])) error([form, name], `${said} has a "${name}" that isn't text.`, `Write it in quote marks, or take it out.`);
    }
    if (isText(setting.thanks) && (!setting.thanks.startsWith('/') || setting.thanks.startsWith('//'))) {
      error([form, 'thanks'], `${said} sends the visitor on to '${setting.thanks}', which isn't a page of this site.`, 'Name a page of the site by its address, such as "thanks": "/thanks/".');
    }
    if (isText(setting.thanksField) && !isText(setting.thanks)) {
      error([form, 'thanksField'], `${said} names the field '${setting.thanksField}' for its thank-you page, and has no thank-you page.`, 'Add "thanks": "/thanks/", and a page at that address.');
    }
    if (isText(setting.thanksField) && isText(setting.thanks) && !siteUrl(root)) {
      error(
        [form, 'thanksField'],
        `${said} tells its form service where to send the visitor, and the site's address isn't set, so there is no whole address to give.`,
        `Add "url": "https://..." to ${siteFile}, with the address the site is live at.`,
      );
    }

    // A second place for the message. It is written like the first: an address, and the fixed values it asks for.
    if (setting.fallback !== undefined) {
      const fallback = setting.fallback as unknown;
      const sample = `"fallback": { "endpoint": "https://...", "fields": [{ "name": "access_key", "type": "hidden", "value": "..." }] }`;
      if (!isObject(fallback)) {
        error([form, 'fallback'], `${said} has a "fallback" that doesn't hold its settings.`, `Write it like ${sample}, or take it out.`);
      } else {
        const oddKey = Object.keys(fallback).find((name) => !(fallbackKeys as readonly string[]).includes(name));
        if (oddKey !== undefined) error([form, 'fallback', oddKey], `${said} has a fallback with "${oddKey}", which a fallback doesn't take.`, `A fallback takes ${listed(fallbackKeys)}. It sends the same fields as the form.`);
        if (!isText(fallback.endpoint)) {
          error([form, 'fallback'], `${said} has a fallback with nowhere to go.`, `Add "endpoint": "https://...", the address of the second form service or the second account, or take the fallback out.`);
        } else if (!isSafeUrl(fallback.endpoint) || origin(fallback.endpoint) === undefined) {
          error([form, 'fallback', 'endpoint'], `${said} has a fallback that posts to '${fallback.endpoint}', which isn't an address a form can post to.`, 'Use the https address the form service gives.');
        } else if (/^http:/i.test(fallback.endpoint.trim())) {
          error([form, 'fallback', 'endpoint'], `${said} has a fallback that posts to '${fallback.endpoint}', which isn't https, so what a visitor writes can be read on the way.`, 'Use the https address the form service gives.');
        }
        const fields: unknown[] = fallback.fields === undefined ? [] : Array.isArray(fallback.fields) ? fallback.fields : [undefined];
        fields.forEach((field, index) => {
          if (!isObject(field) || !isText(field.name) || !fieldName.test(field.name) || field.type !== 'hidden' || typeof field.value !== 'string' || Object.keys(field).some((key) => !['name', 'type', 'value'].includes(key))) {
            error(
              [form, 'fallback', 'fields', ...(Array.isArray(fallback.fields) ? [index] : [])],
              `${said} has a fallback with a field that isn't a hidden field with a name and a value.`,
              `A fallback sends what the visitor typed, and adds only fixed values of its own. Write each like { "name": "access_key", "type": "hidden", "value": "..." }.`,
            );
          } else if (isPlaceholder(field.value)) {
            problems.push({
              level: 'warn',
              file,
              line: lineOf(form, 'fallback', 'fields', index, 'value'),
              message: `${said} has a fallback with a field '${field.name}' whose value is '${field.value}', which looks like a placeholder. The second form service will refuse what visitors send.`,
              fix: 'Put the real value in. If the owner hasn’t given it to you yet, ask, and say in your hand-over that the fallback can’t deliver until they do.',
            });
          }
        });
        // A fallback's fixed value under a name the form already uses would be sent twice, and the service keeps one of them.
        const taken = new Map<string, string>([
          ...(Array.isArray(setting.fields) ? setting.fields : []).flatMap((field: FieldSetting): [string, string][] => (isObject(field) && isText(field.name) && field.type !== 'hidden' ? [[field.name, 'a field a visitor fills in']] : [])),
          ...(isText(setting.trap) ? ([[setting.trap, "the form's trap field"]] as [string, string][]) : []),
          ...(isText(setting.thanksField) ? ([[setting.thanksField, "the form's thank-you field"]] as [string, string][]) : []),
          ['carapace_note', 'the note Carapace sends with a message that reaches the fallback'],
        ]);
        fields.forEach((field, index) => {
          const used = isObject(field) && isText(field.name) ? taken.get(field.name) : undefined;
          if (used && isObject(field)) error([form, 'fallback', 'fields', index, 'name'], `${said} has a fallback with a field '${String(field.name)}', and that name is ${used}.`, 'Give the fallback\'s field another name, or take it out.');
        });
        // The same place twice is no fallback: when the first is down, so is the second. It is the same
        // place when the address is the same and the fallback has no fixed value that differs from the form's.
        const whole = (address: unknown): string | undefined => {
          try {
            return new URL(String(address)).href.replace(/\/$/, '');
          } catch {
            return undefined;
          }
        };
        const [mine, theirs] = [fixedValues(setting), fixedValues(fallback as FormSetting)];
        if (isText(fallback.endpoint) && whole(fallback.endpoint) !== undefined && whole(fallback.endpoint) === whole(setting.endpoint) && [...theirs].every(([key, value]) => mine.get(key) === value)) {
          error([form, 'fallback'], `${said} has a fallback that is the same place as the form itself.`, 'Name a second form service, or the same service with the fixed values of a second account, or take the fallback out.');
        }
        if (isText(setting.endpoint) && origin(setting.endpoint) === undefined) {
          error([form, 'endpoint'], `${said} has a fallback, and posts to '${setting.endpoint}', which a script can't send to.`, 'A form with a fallback needs the whole https address of its form service. Use it, or take the fallback out.');
        }
      }
    }

    // One way to write a form: its fields are in its definition. Before 0.2 the block's `type` gave them.
    if (setting.fields === undefined) {
      error(
        [form],
        `${said} has no fields.`,
        `Add the fields a visitor fills in. A contact form has: "fields": [{ "name": "name", "label": "Name", "type": "text", "required": true }, ${example}, { "name": "message", "label": "Message", "type": "long-text", "required": true }].`,
      );
      continue;
    }
    if (!Array.isArray(setting.fields) || setting.fields.length === 0) {
      error([form, 'fields'], `${said} needs its fields as a list with at least one field.`, `Write it like "fields": [${example}].`);
      continue;
    }
    const seen = new Map<string, number>();
    const reserved = [setting.trap, setting.thanksField].filter(isText);
    let visible = 0;
    setting.fields.forEach((field: FieldSetting, index: number) => {
      const at = [form, 'fields', index];
      if (!isObject(field)) {
        error(at, `${said} has a field that isn't written as a field.`, `Write it like ${example}.`);
        return;
      }
      const oddKey = Object.keys(field).find((name) => !(fieldKeys as readonly string[]).includes(name));
      if (oddKey !== undefined) {
        const near = closest(oddKey, fieldKeys);
        error([...at, oddKey], `${said} has a field with "${oddKey}", which a field doesn't take.`, `${isNear(oddKey, near) ? `Did you mean "${near}"? ` : ''}A field takes ${listed(fieldKeys)}.`);
      }
      if (!isText(field.name)) {
        error(at, `${said} has a field with no name.`, `Add "name": "...", the name the form service receives the answer under.`);
        return;
      }
      const name = field.name;
      const what = `${said} has a field '${name}'`;
      if (!fieldName.test(name)) {
        error([...at, 'name'], `${what}, and a field's name takes no spaces, quote marks or angle brackets.`, 'Use the name exactly as the form service gives it. If it is your own, use letters, digits, - and _.');
      }
      // Two fields with one name: the receiver gets one answer, or two it can't tell apart.
      const first = seen.get(name);
      if (first !== undefined) {
        error([...at, 'name'], `${said} has two fields named '${name}'.`, `Give each field its own name. The first is on line ${first}.`);
      } else {
        seen.set(name, lineOf(...at, 'name'));
      }
      if (reserved.includes(name)) {
        error([...at, 'name'], `${what}, and that name is the form's ${setting.trap === name ? 'trap field' : 'thank-you field'}, which Carapace writes itself.`, `Take the field out. The "${setting.trap === name ? 'trap' : 'thanksField'}" setting already adds it.`);
      }

      const type = fieldTypes.find((each) => each === field.type);
      if (!type) {
        const given = typeof field.type === 'string' ? field.type : undefined;
        const guess = given === undefined ? undefined : (meant[given.toLowerCase()] ?? (isNear(given, closest(given, fieldTypes)) ? closest(given, fieldTypes) : undefined));
        error(
          [...at, given === undefined ? 'name' : 'type'],
          given === undefined ? `${what} with no type.` : `${what} of type '${given}', which isn't a field type.`,
          `${guess ? `Use "type": "${guess}". ` : ''}The types are ${listed(fieldTypes)}.`,
        );
        return;
      }
      if (type !== 'hidden') visible++;
      if (type !== 'hidden' && !isText(field.label)) {
        error(at, `${what} with no label.`, 'Add "label": "...", the words a visitor reads beside the field. A screen reader reads them out.');
      }
      if (type === 'hidden' && typeof field.value !== 'string') {
        error(at, `${what} that is hidden and has no value.`, 'Add "value": "...", the fixed value the form service asks for.');
      } else if (type === 'hidden' && isPlaceholder(field.value)) {
        // A guide's `<key>` left as it was: the form builds, passes, and delivers nothing (a fresh agent's review, 2026-12-31).
        problems.push({
          level: 'warn',
          file,
          line: lineOf(...at, 'value'),
          message: `${what} whose value is '${field.value}', which looks like a placeholder. The form service will refuse what visitors send.`,
          fix: 'Put the real value in, such as the access key the owner was sent. If they haven’t given it to you yet, ask, and say in your hand-over that the form can’t deliver until they do.',
        });
      }
      if (type === 'hidden' && field.label !== undefined) {
        error([...at, 'label'], `${what} that is hidden and has a label.`, 'Take the label out. A visitor never sees a hidden field.');
      }
      if (type !== 'hidden' && type !== 'checkbox' && field.value !== undefined) {
        error([...at, 'value'], `${what} with a value, and only a hidden field or a checkbox has a fixed one.`, 'Take "value" out.');
      } else if (type === 'checkbox' && field.value !== undefined && !isText(field.value)) {
        error([...at, 'value'], `${what} whose value isn't text.`, 'Write what is sent when the box is ticked, such as "value": "yes", or take it out.');
      }
      if (type === 'choice') {
        const options = Array.isArray(field.options) ? field.options : [];
        if (options.length < 2 || options.some((each) => option(each) === undefined)) {
          error([...at, field.options === undefined ? 'name' : 'options'], `${what} that is a choice, and a choice needs at least two options.`, 'Add "options": ["First", "Second"], the answers a visitor picks from.');
        }
      } else if (field.options !== undefined) {
        error([...at, 'options'], `${what} with options, and only a choice has them.`, 'Set "type": "choice", or take "options" out.');
      }
      if (field.required !== undefined && typeof field.required !== 'boolean') {
        error([...at, 'required'], `${what} whose "required" isn't true or false.`, 'Write "required": true, with no quote marks, or take it out.');
      }
      if (type === 'hidden' && field.required !== undefined) {
        error([...at, 'required'], `${what} that is hidden and required.`, 'Take "required" out. A hidden field is always sent.');
      }
      if (field.autocomplete !== undefined && !(autocompletes as readonly unknown[]).includes(field.autocomplete)) {
        error([...at, 'autocomplete'], `${what} with an "autocomplete" Carapace doesn't know.`, `Use one of ${listed(autocompletes)}, or take it out.`);
      }
    });
    if (visible === 0 && problems.every(({ line }) => line !== lineOf(form, 'fields'))) {
      error([form, 'fields'], `${said} has no field a visitor can fill in.`, `Add one, like ${example}.`);
    }
  }
  return problems;
}

/** After the build: the thank-you page of each form has to be a page the site has. */
export function builtFormProblems(site: Site, forms: Forms): Problem[] {
  if (!site.built) return [];
  const pages = new Set(builtAddresses(site.built.dir, site.built.base).map(key));
  const { file, lineOf } = whereWritten(site.root);
  return Object.entries(forms).flatMap(([form, setting]): Problem[] => {
    const thanks = isObject(setting) ? setting.thanks : undefined;
    if (!isText(thanks) || !thanks.startsWith('/') || thanks.startsWith('//') || pages.has(key(thanks))) return [];
    return [
      {
        level: 'error',
        file,
        line: lineOf(form, 'thanks'),
        message: `The form '${form}' sends the visitor on to '${thanks}', and the site has no page there.`,
        fix: `Add the page, as content${thanks.replace(/\/$/, '') || '/index'}.mdoc, or name a page the site has.`,
      },
    ];
  });
}

/** The forms a settings file holds, for comparing two copies of a site. Nothing when there is no file or it can't be read. */
export function formsIn(root: string): Record<string, FormSetting> {
  try {
    const raw: unknown = JSON.parse(readFileSync(path.join(root, settingsFile), 'utf8').replace(/^\uFEFF/, ''));
    const forms = isObject(raw) ? raw.forms : undefined;
    return isObject(forms) ? (Object.fromEntries(Object.entries(forms).filter(([, form]) => isObject(form))) as Record<string, FormSetting>) : {};
  } catch {
    return {};
  }
}

const quoted = (text: string): string => `\`${text.replaceAll('`', "'")}\``;

/** The fixed values a form sends with every answer, by field name. At some form services one of them decides whose inbox the answers reach. */
const fixedValues = (form: FormSetting): Map<string, string> =>
  new Map(
    (Array.isArray(form.fields) ? form.fields : [])
      .filter((field: FieldSetting) => isObject(field) && field.type === 'hidden' && typeof field.name === 'string')
      .map((field: FieldSetting) => [String(field.name), typeof field.value === 'string' ? field.value : '']),
  );

/**
 * What a change does to where the forms send their answers, as lines for the
 * statement on the pull request. Pointing a form somewhere new is how
 * customer details leak, so each such change is said in plain words.
 */
export function formChanges(before: Record<string, FormSetting>, after: Record<string, FormSetting>): string[] {
  const lines: string[] = [];
  const goes = (form: FormSetting): string => (isText(form.endpoint) ? quoted(form.endpoint) : 'nowhere yet');
  for (const [name, form] of Object.entries(after)) {
    const was = Object.hasOwn(before, name) ? before[name] : undefined;
    if (!was) {
      const spare = isObject(form.fallback) && isText(form.fallback.endpoint) ? ` When that refuses a message, it goes to ${quoted(form.fallback.endpoint)}.` : '';
      lines.push(`- **The form ${quoted(name)} is new.** What a visitor types into it goes to ${goes(form)}.${spare}`);
      continue;
    }
    if (was.endpoint !== form.endpoint) {
      lines.push(`- **The form ${quoted(name)} now sends what a visitor types to ${goes(form)}.** Before, it went to ${goes(was)}.`);
    }
    const old = fixedValues(was);
    const now = fixedValues(form);
    const moved = [...new Set([...old.keys(), ...now.keys()])].filter((field) => old.get(field) !== now.get(field));
    if (moved.length > 0) {
      lines.push(
        `- **The form ${quoted(name)} sends ${moved.length === 1 ? 'a different fixed value' : 'different fixed values'} for ${moved.map(quoted).join(', ')}.** At some form services a value like this decides whose inbox the answers reach, so check it is the owner’s.`,
      );
    }
    // The fallback gets the same words, so a change to it is said the same way.
    const second = (each: FormSetting): string | undefined => (isObject(each.fallback) && isText(each.fallback.endpoint) ? each.fallback.endpoint : undefined);
    const [wasSecond, nowSecond] = [second(was), second(form)];
    if (wasSecond !== nowSecond) {
      lines.push(
        nowSecond === undefined
          ? `- The form ${quoted(name)} no longer has a fallback. Before, a message its form service refused went to ${quoted(wasSecond ?? '')}.`
          : `- **The form ${quoted(name)} now sends a message its form service refuses to ${quoted(nowSecond)}.** ${wasSecond === undefined ? 'Before, it had no fallback.' : `Before, that was ${quoted(wasSecond)}.`}`,
      );
    } else if (nowSecond !== undefined) {
      const [oldSecond, newSecond] = [fixedValues(was.fallback as FormSetting), fixedValues(form.fallback as FormSetting)];
      const changed = [...new Set([...oldSecond.keys(), ...newSecond.keys()])].filter((field) => oldSecond.get(field) !== newSecond.get(field));
      if (changed.length > 0) {
        lines.push(`- **The fallback of the form ${quoted(name)} sends ${changed.length === 1 ? 'a different fixed value' : 'different fixed values'} for ${changed.map(quoted).join(', ')}.** At some form services a value like this decides whose inbox the answers reach, so check it.`);
      }
    }
    if (was.thanks !== form.thanks && (isText(was.thanks) || isText(form.thanks))) {
      lines.push(`- The form ${quoted(name)} now sends the visitor on to ${isText(form.thanks) ? quoted(form.thanks) : 'no page of the site'} after sending.`);
    }
  }
  for (const name of Object.keys(before)) {
    if (!Object.hasOwn(after, name)) lines.push(`- The form ${quoted(name)} is gone.`);
  }
  return lines;
}
