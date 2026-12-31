import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { planFor } from '../src/plan.js';
import { ORIGIN, SENSITIVE, fixture, forPull, jobToken, logged, proof, send, sign, webhook, world } from './helpers.js';

const src = fileURLToPath(new URL('../src/', import.meta.url));

describe('logging', () => {
  it('only log.ts touches the console', () => {
    const offenders = readdirSync(src)
      .filter((file) => file !== 'log.ts')
      .filter((file) => /\bconsole\s*[.[]/.test(readFileSync(src + file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('log.ts writes in one place', () => {
    expect(readFileSync(src + 'log.ts', 'utf8').match(/\bconsole\.\w+\(/g)).toHaveLength(1);
  });

  it('every line holds four fields and nothing about the change, the person or a token', async () => {
    const code = fixture('pull_request.opened.code');
    const sha = JSON.parse(code).pull_request.head.sha;
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }], 2: [{ filename: 'src/layouts/Site.astro' }] }, pulls: { 2: { sha, changed_files: 1, state: 'open' } } });

    let state = '';
    let grant = '';
    const lines = await logged(async () => {
      // Every road through the Worker, good and bad.
      await send(w, webhook('pull_request', code, sign(code, 'wrong')));
      await send(w, webhook('pull_request', 'not json'));
      await send(w, webhook('ping', fixture('ping')));
      await send(w, webhook('pull_request', fixture('pull_request.opened.content')));
      await send(w, proof(['unlisted']));
      await send(w, proof());
      await send(w, proof([], jobToken({}, 'stranger')));
      await send(w, proof(['a page name']));
      await send(w, proof([], jobToken(forPull(2))));
      await send(w, webhook('pull_request', code));
      const yesUrl = w.checks.at(-1).details_url as string;
      state = new URL(yesUrl).searchParams.get('t')!;
      await send(w, new Request(yesUrl));
      await send(w, new Request(`${ORIGIN}/yes?t=made-up`));
      await send(w, new Request(`${ORIGIN}/callback?code=made-up&state=${state}`));
      await send(w, new Request(`${ORIGIN}/callback?error=access_denied&state=${state}`));
      await send(w, new Request(`${ORIGIN}/callback?code=sign-in-code&installation_id=3003&setup_action=install`));
      const review = (await send(w, new Request(`${ORIGIN}/callback?code=sign-in-code&state=${state}`))).res.headers.get('Location')!;
      await send(w, new Request(`${ORIGIN}/review?g=made-up`));
      const html = await (await send(w, new Request(review))).res.text();
      grant = html.match(/name="grant" value="([^"]+)"/)![1]!;
      await send(w, new Request(`${ORIGIN}/approve`, { method: 'POST', body: new URLSearchParams({ grant }), headers: { Origin: ORIGIN } }));
      w.down = true;
      await send(w, webhook('pull_request', code));
      await send(w, new Request(`${ORIGIN}/callback?code=sign-in-code&state=${state}`));
    });

    expect(lines.length).toBeGreaterThanOrEqual(12);
    for (const line of lines) {
      const fields = JSON.parse(line);
      expect(Object.keys(fields).sort()).toEqual(['installation', 'kind', 'ms', 'outcome']);
      expect(typeof fields.ms).toBe('number');
      expect(fields.installation === null || typeof fields.installation === 'number').toBe(true);
      for (const word of [...SENSITIVE, sha, state, grant]) expect(line).not.toContain(word);
    }
    expect(lines.map((line) => JSON.parse(line).outcome)).toEqual(
      expect.arrayContaining(['bad-signature', 'not-json', 'ignored', 'waiting', 'held-search', 'bad-token', 'bad-body', 'not-needed', 'passed', 'held', 'shown', 'bad-link', 'sign-in-again', 'no-sign-in', 'installed', 'may', 'yes', 'github-failed']),
    );
  });
});

describe('the plan', () => {
  it('is free for everyone until Pro is built', () => {
    for (const installation of [1, 3003, 999_999_999]) expect(planFor(installation)).toBe('free');
  });

  it('is asked wherever the answer would differ by plan', () => {
    for (const file of ['webhook.ts', 'yes.ts']) expect(readFileSync(src + file, 'utf8')).toContain('planFor(');
    // Nothing reads `pro` yet.
    const readers = readdirSync(src).filter((file) => file !== 'plan.ts' && /'pro'/.test(readFileSync(src + file, 'utf8')));
    expect(readers).toEqual([]);
  });
});
