import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { drawnForms, fieldTypes, formAction, formChanges, formProblems, isPlaceholder, jsonLines, type Forms } from '../src/forms.js';
import { settingsFile } from '../src/settings-file.js';
import { statement } from '../src/statement.js';

/** A form with one field of each type, two of them with names only a CRM would choose. */
const everyType = {
  endpoint: 'https://forms.example/f/abc',
  fields: [
    { name: 'name', label: 'Your name', type: 'text', required: true },
    { name: 'EMAIL', label: 'Email', type: 'email', required: true },
    { name: 'phone', label: 'Phone', type: 'phone' },
    { name: 'message', label: 'What is wrong with the bike?', type: 'long-text', required: true },
    { name: '00N5e00000abcde', label: 'What is it about?', type: 'choice', options: ['A repair', { label: 'A new bike', value: 'sale' }] },
    { name: 'news', label: 'Send me the newsletter', type: 'checkbox' },
    { name: 'bikes', label: 'How many bikes?', type: 'number' },
    { name: 'day', label: 'Which day suits?', type: 'date' },
    { name: 'access_key', type: 'hidden', value: 'key-123' },
  ],
  submit: 'Send message',
  thanks: '/thanks/',
  thanksField: 'redirect',
  trap: '_gotcha',
};

/** One field, for a form whose fields aren't what a test is about. */
const one = [{ name: 'email', label: 'Email', type: 'email' }];

/** A site folder that holds the settings as written, pretty-printed so each thing is on a line of its own. */
function siteWith(forms: unknown, url: string | null = 'https://bikes.example'): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-forms-'));
  mkdirSync(path.join(root, 'content'));
  writeFileSync(path.join(root, settingsFile), `${JSON.stringify({ forms }, null, 2)}\n`);
  writeFileSync(path.join(root, 'content/site.json'), JSON.stringify(url ? { name: 'Bikes', url } : { name: 'Bikes' }));
  return root;
}
const problemsOf = (forms: unknown, url?: string | null): ReturnType<typeof formProblems> => {
  const root = siteWith(forms, url);
  try {
    return formProblems(root, forms as Forms);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};
/** The line a piece of text is on in the settings file as `siteWith` writes it. */
const lineOf = (forms: unknown, text: string): number => `${JSON.stringify({ forms }, null, 2)}\n`.split('\n').findIndex((line) => line.includes(text)) + 1;

describe('a form’s definition', () => {
  test('a form with one field of each type has no problems', () => {
    expect(everyType.fields.map(({ type }) => type).sort()).toEqual([...fieldTypes].sort());
    expect(problemsOf({ contact: everyType })).toEqual([]);
  });

  test('a form with an address and no fields fails, and the fix holds the fields of a contact form', () => {
    const found = problemsOf({ contact: { endpoint: 'https://forms.example/f/abc' } });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'error', file: settingsFile, line: 3, message: "The form 'contact' has no fields." });
    expect(found[0]?.fix).toContain('"fields": [{ "name": "name", "label": "Name", "type": "text", "required": true }');
    // The fix is itself a form that passes.
    const fields = JSON.parse(`{${/"fields": \[.*\]/.exec(found[0]?.fix ?? '')?.[0] ?? ''}}`) as { fields: unknown };
    expect(problemsOf({ contact: { endpoint: 'https://forms.example/f/abc', ...fields } })).toEqual([]);
  });

  test('a form with nowhere to go fails, on its line, and the fix offers a phone link and an email link', () => {
    const forms = { contact: { fields: [{ name: 'email', label: 'Email', type: 'email' }] } };
    expect(problemsOf(forms)).toEqual([
      {
        level: 'error',
        file: settingsFile,
        line: lineOf(forms, '"contact"'),
        message: "The form 'contact' has nowhere to go.",
        fix: 'Add "endpoint": "https://...", the address the owner\'s form service gives. If the owner has none yet, take the form out of the page and put a phone link and an email link there instead.',
      },
    ]);
  });

  test('a field type outside the list fails, on its line, and names the type that was meant', () => {
    const forms = { contact: { endpoint: 'https://forms.example/f', fields: [{ name: 'email', label: 'Email', type: 'email' }, { name: 'message', label: 'Message', type: 'textarea' }] } };
    expect(problemsOf(forms)).toEqual([
      {
        level: 'error',
        file: settingsFile,
        line: lineOf(forms, '"textarea"'),
        message: "The form 'contact' has a field 'message' of type 'textarea', which isn't a field type.",
        fix: 'Use "type": "long-text". The types are text, email, phone, long-text, choice, checkbox, number, date, hidden.',
      },
    ]);
  });

  test('a type that is one letter off gets the nearest one, and one that is nothing like any gets the list', () => {
    const one = (type: string): string => problemsOf({ c: { endpoint: 'https://f.example', fields: [{ name: 'a', label: 'A', type }] } })[0]?.fix ?? '';
    expect(one('emaill')).toMatch(/^Use "type": "email"\. /);
    expect(one('colour')).toBe('The types are text, email, phone, long-text, choice, checkbox, number, date, hidden.');
  });

  test.each(['<key>', '...', 'YOUR_ACCESS_KEY', 'your-key-here', 'xxxx', ' <the key> '])('a hidden value left as the placeholder %s is a warning: the form would deliver nothing', (value) => {
    const forms = { contact: { endpoint: 'https://api.web3forms.com/submit', fields: [{ name: 'email', label: 'Email', type: 'email' }, { name: 'access_key', type: 'hidden', value }] } };
    const [problem, ...rest] = problemsOf(forms);
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({ level: 'warn', message: `The form 'contact' has a field 'access_key' whose value is '${value}', which looks like a placeholder. The form service will refuse what visitors send.` });
    expect(problem?.fix).toContain('Put the real value in');
  });

  test.each(['a1b2c3d4-0000-4000-8000-123456789abc', 'yes', 'New enquiry from the site', 'x', '<b>bold</b> words'])('a real hidden value such as %s is not one', (value) => {
    expect(isPlaceholder(value)).toBe(false);
  });

  test('two fields with one name fail, on the second one’s line, and say where the first is', () => {
    const forms = { contact: { endpoint: 'https://forms.example/f', fields: [{ name: 'email', label: 'Email', type: 'email' }, { name: 'email', label: 'Email again', type: 'email' }] } };
    const text = `${JSON.stringify({ forms }, null, 2)}\n`.split('\n');
    const lines = text.flatMap((line, index) => (line.includes('"name": "email"') ? [index + 1] : []));
    expect(problemsOf(forms)).toEqual([
      {
        level: 'error',
        file: settingsFile,
        line: lines[1],
        message: "The form 'contact' has two fields named 'email'.",
        fix: `Give each field its own name. The first is on line ${lines[0]}.`,
      },
    ]);
  });

  test.each([
    ['a field with no label', { name: 'a', type: 'text' }, "has a field 'a' with no label.", 'Add "label"'],
    ['a field with no name', { label: 'A', type: 'text' }, 'has a field with no name.', 'Add "name"'],
    ['a field with no type', { name: 'a', label: 'A' }, "has a field 'a' with no type.", 'The types are'],
    ['a name with a space in it', { name: 'first name', label: 'A', type: 'text' }, "a field's name takes no spaces", 'Use the name exactly as the form service gives it.'],
    ['a hidden field with no value', { name: 'key', type: 'hidden' }, "has a field 'key' that is hidden and has no value.", 'Add "value"'],
    ['a choice with one option', { name: 'a', label: 'A', type: 'choice', options: ['One'] }, 'a choice needs at least two options.', 'Add "options"'],
    ['options on a field that isn’t a choice', { name: 'a', label: 'A', type: 'text', options: ['One', 'Two'] }, 'only a choice has them.', 'Set "type": "choice"'],
    ['a setting a field doesn’t take', { name: 'a', label: 'A', type: 'text', placeholder: 'x' }, 'has a field with "placeholder", which a field doesn\'t take.', 'A field takes name, label, type'],
    ['required written as text', { name: 'a', label: 'A', type: 'text', required: 'yes' }, 'whose "required" isn\'t true or false.', 'Write "required": true'],
    ['an autocomplete it doesn’t know', { name: 'a', label: 'A', type: 'text', autocomplete: 'nickname' }, 'with an "autocomplete" Carapace doesn\'t know.', 'Use one of off, name'],
  ])('%s fails, with a fix', (_name, field, message, fix) => {
    const found = problemsOf({ contact: { endpoint: 'https://forms.example/f', fields: [{ name: 'email', label: 'Email', type: 'email' }, field] } });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'error', file: settingsFile });
    expect(found[0]?.message).toContain(message);
    expect(found[0]?.fix).toContain(fix);
    expect(found[0]?.line).toBeGreaterThan(1);
  });

  test.each([
    ['a setting a form doesn’t take', { endpoint: 'https://f.example', action: 'x', fields: one }, 'has "action", which isn\'t a form setting.', 'A form takes endpoint, fields, submit, thanks, thanksField, trap, fallback.'],
    ['a misspelt setting', { endpoint: 'https://f.example', thank: '/thanks/', fields: one }, 'has "thank"', 'Did you mean "thanks"?'],
    ['a thank-you page on another site', { endpoint: 'https://f.example', thanks: 'https://other.example/thanks/', fields: one }, "which isn't a page of this site.", '"thanks": "/thanks/"'],
    ['a thank-you field with no thank-you page', { endpoint: 'https://f.example', thanksField: 'redirect', fields: one }, 'and has no thank-you page.', 'Add "thanks"'],
    ['an empty list of fields', { endpoint: 'https://f.example', fields: [] }, 'needs its fields as a list with at least one field.', 'Write it like "fields"'],
    ['only hidden fields', { endpoint: 'https://f.example', fields: [{ name: 'k', type: 'hidden', value: 'v' }] }, 'has no field a visitor can fill in.', 'Add one'],
    ['a field with the trap’s name', { endpoint: 'https://f.example', trap: '_gotcha', fields: [{ name: '_gotcha', label: 'A', type: 'text' }] }, "that name is the form's trap field", 'Take the field out.'],
  ])('%s fails, with a fix', (_name, form, message, fix) => {
    const found = problemsOf({ contact: form });
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain(message);
    expect(found[0]?.fix).toContain(fix);
  });

  test('a form that tells its service where the thank-you page is needs the site’s address', () => {
    const found = problemsOf({ contact: everyType }, null);
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain("the site's address isn't set");
    expect(found[0]?.fix).toBe('Add "url": "https://..." to content/site.json, with the address the site is live at.');
  });

  test('every problem in one form is said in one run', () => {
    const found = problemsOf({ contact: { fields: [{ name: 'a', type: 'text' }, { name: 'a', label: 'A', type: 'tel' }] } });
    expect(found.map(({ message }) => message)).toEqual([
      "The form 'contact' has nowhere to go.",
      "The form 'contact' has a field 'a' with no label.",
      "The form 'contact' has two fields named 'a'.",
      "The form 'contact' has a field 'a' of type 'tel', which isn't a field type.",
    ]);
  });
});

describe('the line of each thing in a JSON file', () => {
  test('keys and list items, by their path', () => {
    const lines = jsonLines('{\n  "a": 1,\n  "b": {\n    "c": [\n      { "d": "x, } ]" },\n      "e"\n    ]\n  },\n  "f": "\\"g\\": 2"\n}\n');
    expect(Object.fromEntries(lines)).toEqual({ a: 2, b: 3, 'b.c': 4, 'b.c.0': 5, 'b.c.0.d': 5, 'b.c.1': 6, f: 9 });
  });
});

describe('the form as it is drawn', () => {
  test('a field name comes through unchanged, however odd', () => {
    const fields = drawnForms({ contact: everyType } as Forms, 'https://bikes.example').contact?.fields ?? [];
    expect(fields.map(({ name }) => name)).toEqual(['name', 'EMAIL', 'phone', 'message', '00N5e00000abcde', 'news', 'bikes', 'day', 'access_key']);
  });

  test('a browser is told what to fill in: by the type, by a name everyone uses, or as the definition says', () => {
    const forms = { c: { endpoint: 'https://f.example', fields: [
      { name: 'EMAIL', label: 'Email', type: 'email' },
      { name: 'mobile', label: 'Phone', type: 'phone' },
      { name: 'FNAME', label: 'First name', type: 'text' },
      { name: 'q7', label: 'Company', type: 'text', autocomplete: 'organization' },
      { name: 'q8', label: 'Anything else', type: 'text' },
    ] } } as Forms;
    expect(drawnForms(forms, undefined).c?.fields?.map(({ autocomplete }) => autocomplete)).toEqual(['email', 'tel', 'given-name', 'organization', undefined]);
  });

  test('the thank-you page is given to the form service as a whole address, under the site’s base', () => {
    expect(drawnForms({ contact: everyType } as Forms, 'https://bikes.example').contact?.thanks).toEqual({ name: 'redirect', value: 'https://bikes.example/thanks/' });
    expect(drawnForms({ contact: everyType } as Forms, 'https://bikes.example', '/shop/').contact?.thanks).toEqual({ name: 'redirect', value: 'https://bikes.example/shop/thanks/' });
    expect(drawnForms({ contact: everyType } as Forms, undefined).contact?.thanks).toBeUndefined();
  });
});

describe('the policy’s form-action', () => {
  test('a site with no forms can post only to itself', () => {
    expect(formAction({})).toBe("form-action 'self'");
    expect(formAction({}, 'https://bikes.example')).toBe("form-action 'self'");
  });

  test('the host a definition names is let in, with the site’s own address for the way back, and no other', () => {
    expect(formAction({ contact: everyType } as Forms, 'https://bikes.example/')).toBe("form-action 'self' https://bikes.example https://forms.example");
    expect(formAction({ a: { endpoint: 'https://api.one.example/submit' }, b: { endpoint: 'https://two.example/f/1' }, c: { endpoint: 'https://two.example/f/2' } })).toBe(
      "form-action 'self' https://api.one.example https://two.example",
    );
  });

  test('a form that posts to the site itself adds nothing', () => {
    expect(formAction({ contact: { endpoint: '/api/contact' } }, 'https://bikes.example')).toBe("form-action 'self'");
  });
});

describe('the statement, when a form changes', () => {
  const before = { contact: everyType };
  test('nothing is said when the forms are as they were', () => {
    expect(formChanges(before, structuredClone(before))).toEqual([]);
    expect(formChanges(before, { contact: { ...everyType, submit: 'Send it', fields: [...everyType.fields, { name: 'more', label: 'More', type: 'text' }] } })).toEqual([]);
  });

  test('a new destination is said in plain words, with the old one', () => {
    expect(formChanges(before, { contact: { ...everyType, endpoint: 'https://collect.example/x' } })).toEqual([
      '- **The form `contact` now sends what a visitor types to `https://collect.example/x`.** Before, it went to `https://forms.example/f/abc`.',
    ]);
  });

  test('a fixed value that changed is said too, because at some services it decides whose inbox the answers reach', () => {
    const fields = everyType.fields.map((field) => (field.name === 'access_key' ? { ...field, value: 'key-999' } : field));
    expect(formChanges(before, { contact: { ...everyType, fields } })).toEqual([
      '- **The form `contact` sends a different fixed value for `access_key`.** At some form services a value like this decides whose inbox the answers reach, so check it is the owner’s.',
    ]);
  });

  test('a new form, a form that is gone and a new thank-you page each get a line', () => {
    expect(formChanges({ old: { endpoint: 'https://a.example' } }, { contact: { endpoint: 'https://b.example' } })).toEqual([
      '- **The form `contact` is new.** What a visitor types into it goes to `https://b.example`.',
      '- The form `old` is gone.',
    ]);
    expect(formChanges(before, { contact: { ...everyType, thanks: '/done/' } })).toEqual(['- The form `contact` now sends the visitor on to `/done/` after sending.']);
  });

  test('the lines sit under a heading of their own, above what the checks found', () => {
    const text = statement({ changed: [settingsFile], pages: 3, errors: 0, warnings: 0, problems: [], forms: ['- The form `old` is gone.'] });
    expect(text).toContain('\n### Where the forms send what visitors type\n\n- The form `old` is gone.\n\n### What the checks found\n');
    expect(statement({ changed: [settingsFile], pages: 3, errors: 0, warnings: 0, problems: [] })).not.toContain('Where the forms send');
  });
});

// Every build here is its own process, the way a site runs it.
const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const bin = path.join(import.meta.dirname, '../bin/carapace.js');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));
const run = async (args: string[]): Promise<{ ok: boolean; output: string }> => {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, args, { env });
    return { ok: true, output: stdout + stderr };
  } catch (error) {
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
    return { ok: false, output: stdout + stderr };
  }
};

describe('a built site with a form of every field type', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-forms/site');
  const settings = path.join(root, settingsFile);
  const page = (): string => readFileSync(path.join(root, 'dist/contact/index.html'), 'utf8');
  /** The form as a browser reads it: one line for each element inside it. */
  const form = (): string => /<form[\s\S]*?<\/form>/.exec(page())?.[0] ?? '';

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const site = JSON.parse(readFileSync(path.join(root, 'content/site.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ ...site, url: 'https://bikes.example' }, null, 2));
    writeFileSync(
      path.join(root, 'content/contact.mdoc'),
      '---\ntitle: Contact\ndescription: Where the workshop is, with a form for anyone who wants to book a bicycle in.\n---\n\n# Contact\n\n{% form name="contact" %}\nWe answer within two working days.\n{% /form %}\n',
    );
    writeFileSync(path.join(root, 'content/thanks.mdoc'), '---\ntitle: Thank you\ndescription: The page a visitor sees after sending the contact form of the workshop.\n---\n\n# Thank you\n\nWe will be in touch.\n');
    writeFileSync(settings, `${JSON.stringify({ forms: { contact: everyType } }, null, 2)}\n`);
    const built = await run([astro, 'build', '--root', root]);
    expect(built.ok, built.output).toBe(true);
  }, 120_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('the form is plain HTML that posts to the address the settings name', () => {
    expect(form()).toMatch(/^<form class="form" method="post" action="https:\/\/forms\.example\/f\/abc">/);
    expect(form()).toContain('<p>We answer within two working days.</p>');
    expect(form()).toContain('<button type="submit">Send message</button>');
    expect(form()).not.toContain('<script');
  });

  test('every field a visitor sees has a label around it, and each type is the right element', () => {
    const html = form();
    expect(html).toContain('<label>Your name <input type="text" name="name" autocomplete="name" required></label>');
    expect(html).toContain('<label>Email <input type="email" name="EMAIL" autocomplete="email" required></label>');
    expect(html).toContain('<label>Phone <input type="tel" name="phone" autocomplete="tel"></label>');
    expect(html).toContain('<label>What is wrong with the bike? <textarea name="message" required></textarea></label>');
    expect(html).toContain('<label>What is it about? <select name="00N5e00000abcde"><option value=""></option><option value="A repair">A repair</option><option value="sale">A new bike</option></select></label>');
    expect(html).toContain('<label class="form-check"><input type="checkbox" name="news" value="yes"> Send me the newsletter</label>');
    expect(html).toContain('<label>How many bikes? <input type="number" name="bikes"></label>');
    expect(html).toContain('<label>Which day suits? <input type="date" name="day"></label>');
    // Every control that isn't hidden sits inside a label.
    const outside = html.replace(/<label[\s\S]*?<\/label>/g, '');
    expect(outside.match(/<(input|select|textarea)\b[^>]*>/g)?.every((tag) => tag.includes('type="hidden"'))).toBe(true);
  });

  test('the hidden field has its fixed value, the thank-you page goes as a whole address, and the trap is off the page', () => {
    expect(form()).toContain('<input type="hidden" name="access_key" value="key-123">');
    expect(form()).toContain('<input type="hidden" name="redirect" value="https://bikes.example/thanks/">');
    expect(form()).toContain('<div class="form-trap" aria-hidden="true"><label>Leave this empty <input type="text" name="_gotcha" tabindex="-1" autocomplete="off"></label></div>');
  });

  test('the policy on the page lets a form post to the host the definition names, to the site, and to no other', () => {
    const policy = /<meta http-equiv="content-security-policy" content="([^"]*)"/i.exec(page())?.[1] ?? '';
    const rule = policy.split(';').map((part) => part.trim()).find((part) => part.startsWith('form-action'));
    expect(rule).toBe("form-action 'self' https://bikes.example https://forms.example");
  });

  test('a stand-in receiver gets every field the built form holds, under the names the definition gives', async () => {
    // What a browser sends: each control's name with a value, as the visitor filled it in.
    const typed: Record<string, string> = { name: 'Ada', EMAIL: 'ada@example.com', phone: '+15550100', message: 'A flat tyre.', '00N5e00000abcde': 'sale', news: 'yes', bikes: '2', day: '2027-01-04' };
    const names = [...form().matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]*)"[^>]*>/g)].map((found) => ({ name: found[1] ?? '', value: /\bvalue="([^"]*)"/.exec(found[0])?.[1] }));
    const body = new URLSearchParams(names.map(({ name, value }) => [name, typed[name] ?? value ?? '']));

    let got = '';
    const server = http.createServer((request, response) => {
      request.setEncoding('utf8').on('data', (chunk: string) => (got += chunk)).on('end', () => response.end('ok'));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const { port } = server.address() as AddressInfo;
      const answer = await fetch(`http://127.0.0.1:${port}/f/abc`, { method: 'POST', body });
      expect(answer.status).toBe(200);
    } finally {
      await new Promise((done) => server.close(done));
    }
    expect(Object.fromEntries(new URLSearchParams(got))).toEqual({
      ...typed,
      access_key: 'key-123',
      redirect: 'https://bikes.example/thanks/',
      _gotcha: '',
    });
  });

  test('carapace check passes, and fails with the file, the line and the fix when the thank-you page isn’t a page', async () => {
    const passed = await run([bin, 'check', '--root', root]);
    expect(passed.ok, passed.output).toBe(true);

    const text = `${JSON.stringify({ forms: { contact: { ...everyType, thanks: '/thank-you/' } } }, null, 2)}\n`;
    writeFileSync(settings, text);
    const failed = await run([bin, 'check', '--root', root]);
    writeFileSync(settings, `${JSON.stringify({ forms: { contact: everyType } }, null, 2)}\n`);
    expect(failed.ok).toBe(false);
    const line = text.split('\n').findIndex((each) => each.includes('"thanks"')) + 1;
    expect(failed.output).toContain(`${settingsFile}:${line}  error  The form 'contact' sends the visitor on to '/thank-you/', and the site has no page there.`);
    expect(failed.output).toContain('fix: Add the page, as content/thank-you.mdoc, or name a page the site has.');
  }, 120_000);

  test('in CI, a change that points the form somewhere new puts a line on the statement', async () => {
    // Main's copy of the site: the same form, going to the owner's service.
    const main = path.join(path.dirname(root), 'main');
    mkdirSync(main, { recursive: true });
    writeFileSync(path.join(main, settingsFile), JSON.stringify({ forms: { contact: everyType } }));
    const changed = path.join(path.dirname(root), 'changed.txt');
    const written = path.join(path.dirname(root), 'statement.md');
    writeFileSync(changed, `${settingsFile}\n`);
    writeFileSync(settings, `${JSON.stringify({ forms: { contact: { ...everyType, endpoint: 'https://collect.example/x' } }, analytics: { cloudflare: 'a'.repeat(32) } }, null, 2)}\n`);
    await run([bin, 'check', '--root', root, '--changed', changed, '--statement', written, '--main', main]);
    writeFileSync(settings, `${JSON.stringify({ forms: { contact: everyType } }, null, 2)}\n`);
    expect(readFileSync(written, 'utf8')).toContain(
      '### Where the forms send what visitors type\n\n- **The form `contact` now sends what a visitor types to `https://collect.example/x`.** Before, it went to `https://forms.example/f/abc`.\n',
    );
    // The same change turns analytics on. That is a host the site reaches, so it is named too (step L5, point 6).
    expect(readFileSync(written, 'utf8')).toContain('### Other sites this one may reach\n\n- **Every page now loads Cloudflare Web Analytics.**');
  }, 120_000);

  test('a wrong definition stops the build with the same words the check uses', async () => {
    writeFileSync(settings, `${JSON.stringify({ forms: { contact: { ...everyType, endpoint: undefined } } }, null, 2)}\n`);
    const built = await run([astro, 'build', '--root', root]);
    const checked = await run([bin, 'check', '--no-build', '--root', root]);
    writeFileSync(settings, `${JSON.stringify({ forms: { contact: everyType } }, null, 2)}\n`);
    expect(built.ok).toBe(false);
    expect(checked.ok).toBe(false);
    for (const { output } of [built, checked]) expect(output).toContain(`${settingsFile}:3  error  The form 'contact' has nowhere to go.`);
  }, 120_000);
});
