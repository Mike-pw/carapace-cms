import { describe, expect, it } from 'vitest';
import { firstLines } from '../src/first-lines.js';
import { statement } from '../src/statement.js';

const clean = { problems: [], builtRead: true, settingsLines: 0, packages: 'same' as const, code: { changed: 0, named: 0, read: true }, gone: 0 };

describe('the statement’s first lines', () => {
  it('have one sentence for each row, and never a verdict', () => {
    const lines = firstLines(clean);
    expect(lines).toHaveLength(6);
    expect(lines.map((line) => /^- \*\*(.+?):\*\*/.exec(line)?.[1])).toEqual(['Secrets', 'Outside sites', 'Packages', 'Code that runs in the build', 'Out of place', 'Harm you wouldn’t notice']);
    expect(lines.join('\n')).not.toMatch(/\bsafe\b/i);
    expect(lines[0]).toContain('No key in a known format and no secret file, in the site’s files or the built pages.');
    expect(lines[1]).toContain('The settings list no new one.');
    expect(lines[5]).toContain('No page is gone.');
  });

  it('say what wasn’t read', () => {
    const lines = firstLines({ problems: [], builtRead: false, packages: 'unread', code: { changed: 2, named: 0, read: false } });
    expect(lines[0]).toContain('The built pages weren’t read.');
    expect(lines[1]).not.toContain('settings');
    expect(lines[2]).toContain('It wasn’t read here.');
    expect(lines[3]).toContain('They weren’t read, because Astro isn’t installed here.');
    expect(lines[4]).not.toContain('password');
    expect(lines[5]).not.toContain('gone');
  });

  it('name a finding under its row, and never more than three', () => {
    const key = (line: number) => ({ file: 'src/a.ts', line, message: 'This looks like a Stripe test key.', about: 'secrets' as const });
    const lines = firstLines({ ...clean, problems: [key(1), key(2), key(3), key(4), { file: 'x.mdoc', line: 1, message: 'Not a row.' }], gone: 2, settingsLines: 1 });
    expect(lines[0]).toBe('- **Secrets:** 4 findings.');
    expect(lines[1]).toBe('  - `src/a.ts:1` This looks like a Stripe test key.');
    expect(lines[4]).toBe('  - and 1 more, in the check’s own output');
    expect(lines.join('\n')).not.toContain('Not a row.');
    expect(lines.find((line) => line.startsWith('- **Outside sites'))).toContain('in 1 line below');
    expect(lines.at(-1)).toContain('2 pages are gone, named below.');
  });

  it('say how the packages and the code stand', () => {
    expect(firstLines({ ...clean, packages: 2 })[2]).toBe('- **Packages:** What the site installs changed, and nothing in it was refused. Each new package is under “What this change installs”.');
    expect(firstLines({ ...clean, code: { changed: 1, named: 0, read: true } })[3]).toBe('- **Code that runs in the build:** 1 file changed. As written, it reaches no network, file, program or setting of the build.');
    expect(firstLines({ ...clean, code: { changed: 3, named: 2, read: true } })[3]).toBe('- **Code that runs in the build:** 3 files changed. What 2 of them can reach is below.');
  });

  it('come first on the statement', () => {
    const text = statement({ changed: ['content/index.mdoc'], pages: 1, errors: 0, warnings: 0, problems: [], first: firstLines(clean) });
    expect(text.indexOf('### What was looked for, and what was found')).toBeLessThan(text.indexOf('### What this change touches'));
    expect(statement({ changed: [], pages: 0, errors: 0, warnings: 0, problems: [] })).not.toContain('What was looked for');
  });
});
