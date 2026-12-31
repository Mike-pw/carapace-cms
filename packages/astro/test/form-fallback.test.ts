import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { browserPost, deliver, noteField, watchForms, type Pair, type Sending } from '../src/form-send.js';
import { connectSrc, drawnForms, formChanges, formProblems, type Forms } from '../src/forms.js';
import { settingsFile } from '../src/settings-file.js';
import { defaultWords } from '../src/words.js';

/** A form's optional fallback (step F1): a second place for the message when the first refuses it or can't be reached. */

const contact = {
  endpoint: 'https://one.example/submit',
  fields: [
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'message', label: 'Message', type: 'long-text', required: true },
    { name: 'access_key', type: 'hidden', value: 'key-one' },
  ],
  trap: 'botcheck',
  fallback: { endpoint: 'https://two.example/f/abc', fields: [{ name: 'access_key', type: 'hidden', value: 'key-two' }] },
};

const sending: Sending = {
  main: 'https://one.example/submit',
  fallback: 'https://two.example/f/abc',
  fields: [
    ['email', 'ada@example.com'],
    ['message', 'A flat tyre.'],
    ['access_key', 'key-one'],
    ['redirect', 'https://bikes.example/thanks/'],
    ['botcheck', ''],
  ],
  own: ['access_key'],
  fallbackFields: [['access_key', 'key-two']],
  note: 'The main form did not take this message.',
  thanksField: 'redirect',
  trap: 'botcheck',
};

/** A stand-in for the two services: what each was sent, and whether it takes a message. */
function services(takes: { main: boolean; fallback: boolean }) {
  const got: { address: string; fields: Pair[] }[] = [];
  const post = async (address: string, fields: readonly Pair[]): Promise<boolean> => {
    got.push({ address, fields: [...fields] });
    return address === sending.main ? takes.main : takes.fallback;
  };
  return { got, post };
}

describe('where a message goes', () => {
  test('to the form’s own address when that takes it, and the fallback hears nothing', async () => {
    const { got, post } = services({ main: true, fallback: true });
    expect(await deliver(sending, post)).toBe('main');
    expect(got).toEqual([{ address: sending.main, fields: [['email', 'ada@example.com'], ['message', 'A flat tyre.'], ['access_key', 'key-one'], ['botcheck', '']] }]);
  });

  test('to the fallback when the main address fails: the same words, the fallback’s own key, and a note for the owner', async () => {
    const { got, post } = services({ main: false, fallback: true });
    expect(await deliver(sending, post)).toBe('fallback');
    expect(got[1]).toEqual({
      address: sending.fallback,
      fields: [['email', 'ada@example.com'], ['message', 'A flat tyre.'], ['access_key', 'key-two'], [noteField, 'The main form did not take this message.']],
    });
  });

  test('nowhere when both fail', async () => {
    const { got, post } = services({ main: false, fallback: false });
    expect(await deliver(sending, post)).toBe('failed');
    expect(got.map(({ address }) => address)).toEqual([sending.main, sending.fallback]);
  });

  test('a message with the trap filled in is a robot’s, and is never passed on to the fallback', async () => {
    const { got, post } = services({ main: false, fallback: true });
    expect(await deliver({ ...sending, fields: sending.fields.map(([name, value]) => [name, name === 'botcheck' ? 'x' : value]) }, post)).toBe('failed');
    expect(got).toHaveLength(1);
  });
});

describe('two real addresses, one that refuses', () => {
  const got: Record<string, string[]> = { main: [], fallback: [] };
  const answers: Record<string, { status: number; body: string; to?: string }> = { main: { status: 403, body: '{"success":false,"message":"This method is not allowed."}' }, fallback: { status: 200, body: '{"ok":true}' } };
  const listen = async (which: 'main' | 'fallback'): Promise<http.Server> => {
    const server = http.createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8').on('data', (chunk: string) => (body += chunk)).on('end', () => {
        got[which]?.push(body);
        const { status, body: text, to } = answers[which] ?? { status: 500, body: '' };
        response.writeHead(status, { 'content-type': 'application/json', ...(to ? { location: to } : {}) }).end(text);
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return server;
  };
  let servers: http.Server[] = [];
  const address = (server: http.Server | undefined): string => `http://127.0.0.1:${(server?.address() as AddressInfo).port}/submit`;
  beforeAll(async () => {
    servers = [await listen('main'), await listen('fallback')];
  });
  afterAll(async () => {
    await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
  });

  test('the message is found at the fallback, as a plain form sends it, with the note', async () => {
    const sent = await deliver({ ...sending, main: address(servers[0]), fallback: address(servers[1]) }, browserPost);
    expect(sent).toBe('fallback');
    expect(got.main).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(got.fallback[0]))).toEqual({
      email: 'ada@example.com',
      message: 'A flat tyre.',
      access_key: 'key-two',
      [noteField]: 'The main form did not take this message.',
    });
  });

  const taken = async (answer: { status: number; body: string; to?: string }): Promise<boolean> => {
    answers.main = answer;
    return browserPost(address(servers[0]), [['a', 'b']]);
  };

  test('a message is taken when the answer says so as data, is empty by design, or sends the visitor on', async () => {
    expect(await taken({ status: 200, body: '{"success":true,"message":"Form submitted successfully!"}' })).toBe(true);
    expect(await taken({ status: 200, body: '{"ok":true}' })).toBe(true);
    expect(await taken({ status: 204, body: '' })).toBe(true);
    // How a service answers a plain form it has taken. The page it names is never fetched.
    expect(await taken({ status: 303, body: '', to: 'http://127.0.0.1:1/thanks/' })).toBe(true);
  });

  test('it is not taken when the answer says it failed, in any of the shapes services use, or can’t be read as data', async () => {
    expect(await taken({ status: 200, body: '{"success":false}' })).toBe(false);
    expect(await taken({ status: 200, body: '{"ok":false}' })).toBe(false);
    expect(await taken({ status: 200, body: '{"errors":[{"message":"no"}]}' })).toBe(false);
    expect(await taken({ status: 200, body: '{"error":"no"}' })).toBe(false);
    // A page in place of an answer: a sign-in page, a challenge, a host's own "not found" that says 200.
    expect(await taken({ status: 200, body: '<html>Thanks</html>' })).toBe(false);
    expect(await taken({ status: 500, body: '{"error":"down"}' })).toBe(false);
    expect(await taken({ status: 429, body: '{"success":false}' })).toBe(false);
    expect(await browserPost('http://127.0.0.1:1/submit', [['a', 'b']])).toBe(false);
  });
});

describe('the form on the page, with the script', () => {
  const html = (thanks = ''): string =>
    `<!doctype html><html><body><form class="form" method="post" action="https://one.example/submit" data-fallback="https://two.example/f/abc" data-fallback-fields='[{"name":"access_key","value":"key-two"}]' data-own='["access_key"]' data-trap="botcheck" data-note="Check the main form." data-sent="Sent." data-failed="Not sent."${thanks}>` +
    '<label>Email <input type="email" name="email" required></label><label>Message <textarea name="message" required></textarea></label>' +
    // A service's own field names can be anything, and these three shadow what a form has by itself.
    '<input type="hidden" name="action" value="subscribe"><input type="hidden" name="reset" value="1"><input type="hidden" name="dataset" value="x">' +
    '<input type="hidden" name="access_key" value="key-one"><input type="text" name="botcheck"><button type="submit">Send</button><p class="form-status" role="status" tabindex="-1"></p></form></body></html>';
  const page = (thanks?: string) => {
    const { window } = new JSDOM(html(thanks), { url: 'https://bikes.example/contact/' });
    const { document } = window;
    const form = document.querySelector('form') as HTMLFormElement;
    (form.elements.namedItem('email') as HTMLInputElement).value = 'ada@example.com';
    (form.elements.namedItem('message') as HTMLTextAreaElement).value = 'A flat tyre.';
    const send = async (): Promise<void> => {
      form.dispatchEvent(new window.Event('submit', { cancelable: true }));
      // The sending is two awaits deep at most.
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    };
    return { document, form, send, status: () => form.querySelector('.form-status')?.textContent };
  };

  test('both fail: the visitor is told, and the words are still in the form', async () => {
    const { document, form, send, status } = page();
    const { got, post } = services({ main: false, fallback: false });
    watchForms(document, post);
    await send();
    expect(got).toHaveLength(2);
    expect(status()).toBe('Not sent.');
    expect((form.elements.namedItem('email') as HTMLInputElement).value).toBe('ada@example.com');
    expect((form.elements.namedItem('message') as HTMLTextAreaElement).value).toBe('A flat tyre.');
    // The button is never disabled, so the keyboard keeps its place, and the status line gets it once there is something to read.
    expect(form.querySelector('button')?.hasAttribute('aria-disabled')).toBe(false);
    expect(document.activeElement).toBe(form.querySelector('.form-status'));
    expect(got[0]?.address).toBe('https://one.example/submit');
  });

  test('a field named like something a form has (action, reset, dataset) changes nothing', async () => {
    const { document, form, send, status } = page();
    const { got, post } = services({ main: true, fallback: true });
    watchForms(document, post);
    await send();
    expect(got).toEqual([{ address: 'https://one.example/submit', fields: expect.arrayContaining([['action', 'subscribe'], ['reset', '1'], ['dataset', 'x'], ['email', 'ada@example.com']]) }]);
    expect(status()).toBe('Sent.');
    expect((form.elements.namedItem('message') as HTMLTextAreaElement).value).toBe('');
  });

  test('a stand-in that throws counts as not sent, and the form can be sent again', async () => {
    const { document, form, send, status } = page();
    watchForms(document, async () => {
      throw new Error('down');
    });
    await send();
    expect(status()).toBe('Not sent.');
    expect(form.hasAttribute('data-sending')).toBe(false);
  });

  test('in a browser too old to send this way, the form is left to post the plain way', () => {
    const { document, form } = page();
    const timeout = AbortSignal.timeout;
    try {
      // @ts-expect-error A browser from before 2022 has no such function.
      AbortSignal.timeout = undefined;
      watchForms(document);
      expect(form.hasAttribute('data-watched')).toBe(false);
    } finally {
      AbortSignal.timeout = timeout;
    }
  });

  test('the fallback takes it: the visitor is told it was sent, and the form is empty again', async () => {
    const { document, form, send, status } = page();
    const { got, post } = services({ main: false, fallback: true });
    watchForms(document, post);
    await send();
    expect(got[1]?.fields).toEqual([['email', 'ada@example.com'], ['message', 'A flat tyre.'], ['action', 'subscribe'], ['reset', '1'], ['dataset', 'x'], ['access_key', 'key-two'], [noteField, 'Check the main form.']]);
    expect(status()).toBe('Sent.');
    expect((form.elements.namedItem('message') as HTMLTextAreaElement).value).toBe('');
  });

  test('a form with a thank-you page sends the visitor there, and not when it failed', async () => {
    const went: string[] = [];
    const sent = page(' data-thanks="/thanks/" data-thanks-field="redirect"');
    watchForms(sent.document, services({ main: true, fallback: true }).post, (address) => went.push(address));
    await sent.send();
    expect(went).toEqual(['/thanks/']);
    const failed = page(' data-thanks="/thanks/"');
    watchForms(failed.document, services({ main: false, fallback: false }).post, (address) => went.push(address));
    await failed.send();
    expect(went).toEqual(['/thanks/']);
  });

  test('a second press while the first is on its way sends nothing more, and a form is taken over once', async () => {
    const { document, form, send } = page();
    const { got, post } = services({ main: true, fallback: true });
    watchForms(document, post);
    watchForms(document, post);
    form.dispatchEvent(new (document.defaultView as unknown as { Event: typeof Event }).Event('submit', { cancelable: true }));
    await send();
    expect(got).toHaveLength(1);
  });
});

describe('a fallback in the settings', () => {
  const problems = (forms: unknown): string[] => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-fallback-'));
    try {
      mkdirSync(path.join(root, 'content'));
      writeFileSync(path.join(root, settingsFile), `${JSON.stringify({ forms }, null, 2)}\n`);
      writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ name: 'Bikes', url: 'https://bikes.example' }));
      return formProblems(root, forms as Forms).map(({ level, line, message }) => `${level} ${line} ${message}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
  const withFallback = (fallback: unknown): unknown => ({ contact: { ...contact, fallback } });

  test('a second service, or a second account at the same one, passes', () => {
    expect(problems({ contact })).toEqual([]);
    expect(problems(withFallback({ endpoint: contact.endpoint, fields: [{ name: 'access_key', type: 'hidden', value: 'key-two' }] }))).toEqual([]);
    expect(problems(withFallback({ endpoint: 'https://two.example/f/abc' }))).toEqual([]);
  });

  test('a form that posts over http is an error, with a fallback or without', () => {
    const plain = problems({ contact: { ...contact, endpoint: 'http://one.example/f' } });
    expect(plain).toHaveLength(1);
    expect(plain[0]).toMatch(/^error \d+ /);
    expect(plain[0]).toContain("posts to 'http://one.example/f', which isn't https, so what a visitor writes can be read on the way.");
    expect(problems(withFallback({ endpoint: 'https://two.example/f' })).length).toBe(0);
  });

  test.each([
    ['is no settings', 'https://two.example/f/abc', "The form 'contact' has a \"fallback\" that doesn't hold its settings."],
    ['has nowhere to go', { fields: [] }, "The form 'contact' has a fallback with nowhere to go."],
    ['goes to an address that is no form address', { endpoint: 'javascript:alert(1)' }, "The form 'contact' has a fallback that posts to 'javascript:alert(1)', which isn't an address a form can post to."],
    ['has a setting it doesn’t take', { endpoint: 'https://two.example/f', thanks: '/thanks/' }, "The form 'contact' has a fallback with \"thanks\", which a fallback doesn't take."],
    ['has a field a visitor would fill in', { endpoint: 'https://two.example/f', fields: [{ name: 'phone', label: 'Phone', type: 'phone' }] }, "The form 'contact' has a fallback with a field that isn't a hidden field with a name and a value."],
    ['is the same place as the form', { endpoint: contact.endpoint, fields: [{ name: 'access_key', type: 'hidden', value: 'key-one' }] }, "The form 'contact' has a fallback that is the same place as the form itself."],
    ['is the same address with nothing of its own', { endpoint: `${contact.endpoint}/` }, "The form 'contact' has a fallback that is the same place as the form itself."],
    ['has a fixed value under the name of a field a visitor fills in', { endpoint: 'https://two.example/f', fields: [{ name: 'email', type: 'hidden', value: 'owner@example.com' }] }, "has a fallback with a field 'email', and that name is a field a visitor fills in."],
    ['has a fixed value under the name of the trap', { endpoint: 'https://two.example/f', fields: [{ name: 'botcheck', type: 'hidden', value: 'x' }] }, "has a fallback with a field 'botcheck', and that name is the form's trap field."],
    ['is not https', { endpoint: 'http://two.example/f' }, "has a fallback that posts to 'http://two.example/f', which isn't https, so what a visitor writes can be read on the way."],
  ])('one that %s is an error', (_, fallback, message) => {
    const found = problems(withFallback(fallback));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^error \d+ /);
    expect(found[0]).toContain(message);
  });

  test('a form that posts to the site itself can’t have one, since a script needs the whole address', () => {
    expect(problems({ contact: { ...contact, endpoint: '/api/contact' } })).toEqual([expect.stringContaining("has a fallback, and posts to '/api/contact', which a script can't send to.")]);
  });

  test('the drawn form holds the fallback’s address and its fixed values, and a form without one holds none', () => {
    const drawn = drawnForms({ contact: { ...contact, thanks: '/thanks/' }, plain: { ...contact, fallback: undefined } } as unknown as Forms, 'https://bikes.example', '/shop/');
    expect(drawn.contact?.fallback).toEqual({ action: 'https://two.example/f/abc', fields: [{ name: 'access_key', value: 'key-two' }] });
    expect(drawn.contact?.thanksPage).toBe('/shop/thanks/');
    expect(drawn.plain?.fallback).toBeUndefined();
  });
});

describe('the policy’s connect-src', () => {
  test('a site with no fallback lets a script reach the site and nothing else', () => {
    expect(connectSrc({})).toBe("connect-src 'self'");
    expect(connectSrc({ plain: { ...contact, fallback: undefined } } as unknown as Forms)).toBe("connect-src 'self'");
  });

  test('a form with a fallback adds its two hosts, and no other', () => {
    expect(connectSrc({ contact } as unknown as Forms)).toBe("connect-src 'self' https://one.example https://two.example");
  });

  test('the count of visitors adds the host its beacon reports to', () => {
    expect(connectSrc({}, ['https://cloudflareinsights.com'])).toBe("connect-src 'self' https://cloudflareinsights.com");
  });
});

describe('the statement, when a fallback changes', () => {
  const plain = { ...contact, fallback: undefined } as unknown as Forms[string];
  const changes = (before: unknown, after: unknown): string[] => formChanges({ contact: before } as Forms, { contact: after } as Forms);

  test('a new form with one says where a refused message goes', () => {
    expect(formChanges({}, { contact } as unknown as Forms)).toEqual([
      '- **The form `contact` is new.** What a visitor types into it goes to `https://one.example/submit`. When that refuses a message, it goes to `https://two.example/f/abc`.',
    ]);
  });

  test('one that is added, moved or taken away is said, with the address', () => {
    expect(changes(plain, contact)).toEqual(['- **The form `contact` now sends a message its form service refuses to `https://two.example/f/abc`.** Before, it had no fallback.']);
    expect(changes(contact, { ...contact, fallback: { ...contact.fallback, endpoint: 'https://three.example/f' } })).toEqual([
      '- **The form `contact` now sends a message its form service refuses to `https://three.example/f`.** Before, that was `https://two.example/f/abc`.',
    ]);
    expect(changes(contact, plain)).toEqual(['- The form `contact` no longer has a fallback. Before, a message its form service refused went to `https://two.example/f/abc`.']);
  });

  test('a different key at the same fallback is said, since it can decide whose inbox the message reaches', () => {
    expect(changes(contact, { ...contact, fallback: { ...contact.fallback, fields: [{ name: 'access_key', type: 'hidden', value: 'key-three' }] } })).toEqual([
      '- **The fallback of the form `contact` sends a different fixed value for `access_key`.** At some form services a value like this decides whose inbox the answers reach, so check it.',
    ]);
    expect(changes(contact, contact)).toEqual([]);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('a built site with a form that has a fallback', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-fallback/site');
  const page = (name: string): string => readFileSync(path.join(root, 'dist', name, 'index.html'), 'utf8');
  const policy = (name: string): string[] => (/<meta http-equiv="content-security-policy" content="([^"]*)"/i.exec(page(name))?.[1] ?? '').split(';').map((part) => part.trim());

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const site = JSON.parse(readFileSync(path.join(root, 'content/site.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ ...site, url: 'https://bikes.example' }, null, 2));
    const form = (name: string): string => `---\ntitle: The ${name} form\ndescription: A page of the workshop's site that holds the ${name} form and nothing else, for a test.\n---\n\n# The ${name} form\n\n{% form name="${name}" /%}\n`;
    writeFileSync(path.join(root, 'content/contact.mdoc'), form('contact'));
    writeFileSync(path.join(root, 'content/plain.mdoc'), form('plain'));
    writeFileSync(path.join(root, settingsFile), `${JSON.stringify({ forms: { contact, plain: { ...contact, fallback: undefined } } }, null, 2)}\n`);
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site didn't build.\n${stdout}${stderr}`);
    }
  }, 120_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('the policy lets a script send to both addresses and to no other', () => {
    expect(policy('contact').find((part) => part.startsWith('connect-src'))).toBe("connect-src 'self' https://one.example https://two.example");
    // The plain post, for a visitor with scripts off, goes to the form's own address only.
    expect(policy('contact').find((part) => part.startsWith('form-action'))).toBe("form-action 'self' https://bikes.example https://one.example");
  });

  test('the form still posts the plain way, and holds what the script reads', () => {
    const form = /<form[\s\S]*?<\/form>/.exec(page('contact'))?.[0] ?? '';
    expect(form).toMatch(/^<form class="form" method="post" action="https:\/\/one\.example\/submit" data-fallback="https:\/\/two\.example\/f\/abc"/);
    expect(form).toContain('data-fallback-fields="[{&quot;name&quot;:&quot;access_key&quot;,&quot;value&quot;:&quot;key-two&quot;}]"');
    expect(form).toContain('data-own="[&quot;access_key&quot;]"');
    expect(form).toContain(`data-failed="${defaultWords.formFailed}"`);
    // The line is on the page from the start, empty, so a screen reader reads its words out when they arrive.
    expect(form).toContain('<p class="form-status" role="status" tabindex="-1"></p>');
  });

  test('the page of the form with a fallback has the script, and the page of the form without one has none', () => {
    const scripts = (name: string): number => (page(name).match(/<script(?![^>]*application\/ld\+json)/g) ?? []).length;
    expect(scripts('contact')).toBe(1);
    expect(scripts('plain')).toBe(0);
    expect(page('plain')).not.toContain('data-fallback');
  });
});
