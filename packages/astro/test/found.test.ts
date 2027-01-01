import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { changedOn, llmsFull, llmsTxt, siteUrl, sitemap, writeCopies, writeFound } from '../src/found.js';
import { registry } from '../src/registry/index.js';

let dir: string;
const put = (file: string, text: string): void => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
};
const read = (file: string): string => readFileSync(path.join(dir, file), 'utf8');
const page = '<!doctype html><html><head><title>x</title></head><body></body></html>';
const hidden = '<!doctype html><html><head><meta name="robots" content="noindex"></head><body></body></html>';

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'carapace-found-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('the address in content/site.json', () => {
  const withUrl = (url: unknown): string | undefined => {
    put('content/site.json', JSON.stringify({ name: 'Shop', url }));
    return siteUrl(dir);
  };

  test('is the site’s address, without a last slash', () => {
    expect(withUrl('https://example.com')).toBe('https://example.com');
    expect(withUrl('https://example.com/')).toBe('https://example.com');
  });

  test('is nothing when the file or the key isn’t there', () => {
    expect(siteUrl(dir)).toBeUndefined();
    put('content/site.json', JSON.stringify({ name: 'Shop' }));
    expect(siteUrl(dir)).toBeUndefined();
  });

  test.each([
    [42, '"url" must be the site\'s address, such as "url": "https://example.com".'],
    ['example.com', '"url" must be the site\'s whole address, such as "url": "https://example.com". Got "example.com" instead.'],
    ['ftp://example.com', '"url" must start with https://, such as "url": "https://example.com". Got "ftp://example.com" instead.'],
    ['https://example.com/shop/', '"url" is the site\'s address with nothing after it, such as "url": "https://example.com". Got "https://example.com/shop/" instead.'],
  ])('%s is refused, in plain words', (url, message) => {
    expect(() => withUrl(url)).toThrow(`content/site.json: ${message}`);
  });
});

describe('sitemap.xml and robots.txt', () => {
  beforeEach(() => {
    put('index.html', page);
    put('about/index.html', page);
    put('thanks/index.html', hidden);
    put('404.html', page);
  });

  test('the sitemap lists every page but the 404 page and a page that says noindex', () => {
    expect(writeFound(dir, 'https://example.com', '/')).toEqual({ sitemap: 'sitemap.xml', listed: 2, robots: 'written', llms: true });
    expect(read('sitemap.xml')).toBe(sitemap(['https://example.com/', 'https://example.com/about/']));
    expect(read('robots.txt')).toBe('User-agent: *\nAllow: /\n\nSitemap: https://example.com/sitemap.xml\n');
  });

  test('a base path is in every address', () => {
    writeFound(dir, 'https://example.com', '/shop/');
    expect(read('sitemap.xml')).toContain('<loc>https://example.com/shop/about/</loc>');
    expect(read('robots.txt')).toContain('Sitemap: https://example.com/shop/sitemap.xml');
  });

  test('with no address there is no sitemap, and robots.txt still lets everyone in', () => {
    expect(writeFound(dir, undefined, '/')).toEqual({ sitemap: undefined, listed: 0, robots: 'written', llms: true });
    expect(existsSync(path.join(dir, 'sitemap.xml'))).toBe(false);
    expect(read('robots.txt')).toBe('User-agent: *\nAllow: /\n');
  });

  test('a robots.txt the site has keeps its words and gains the Sitemap line', () => {
    put('robots.txt', 'User-agent: *\nDisallow: /private/\n');
    expect(writeFound(dir, 'https://example.com', '/').robots).toBe('pointed');
    expect(read('robots.txt')).toBe('User-agent: *\nDisallow: /private/\n\nSitemap: https://example.com/sitemap.xml\n');
  });

  test('a robots.txt that already names a sitemap is left as it is', () => {
    const theirs = 'User-agent: *\nAllow: /\n\nSitemap: https://example.com/other.xml\n';
    put('robots.txt', theirs);
    expect(writeFound(dir, 'https://example.com', '/').robots).toBe('left');
    expect(read('robots.txt')).toBe(theirs);
  });

  test('a sitemap the site has is left as it is', () => {
    put('sitemap.xml', '<mine/>');
    expect(writeFound(dir, 'https://example.com', '/')).toEqual({ sitemap: 'sitemap.xml', listed: 0, robots: 'written', llms: true });
    expect(read('sitemap.xml')).toBe('<mine/>');
  });

  test('when another integration writes the sitemap, none is written and robots.txt points to that one', () => {
    expect(writeFound(dir, 'https://example.com', '/', 'sitemap-index.xml')).toEqual({ sitemap: 'sitemap-index.xml', listed: 0, robots: 'written', llms: true });
    expect(existsSync(path.join(dir, 'sitemap.xml'))).toBe(false);
    expect(read('robots.txt')).toContain('Sitemap: https://example.com/sitemap-index.xml');
  });

  test('an address with & in it is written so the file stays valid', () => {
    expect(sitemap(['https://example.com/?a=1&b=2'])).toContain('<loc>https://example.com/?a=1&amp;b=2</loc>');
  });
});

describe('llms.txt', () => {
  const full = (title: string, description: string, extra = ''): string =>
    `<!doctype html><html><head><title>${title} | Shop</title><meta name="description" content="${description}"><meta property="og:title" content="${title}">${extra}</head><body></body></html>`;

  beforeEach(() => {
    put('index.html', full('Riverside Bikes', 'Repairs &amp; sales by the river.'));
    put('about/index.html', full('About [us]', 'Who runs the &quot;workshop&quot;.'));
    put('thanks/index.html', full('Thanks', 'Hidden.', '<meta name="robots" content="noindex">'));
    put('404.html', full('Not found', 'No page here.'));
  });

  test('lists every page with its title and description, under the site’s name and the home page’s line', () => {
    expect(writeFound(dir, 'https://example.com', '/', undefined, 'Shop').llms).toBe(true);
    expect(read('llms.txt')).toBe(
      '# Shop\n\n> Repairs & sales by the river.\n\n## Pages\n\n' +
        '- [Riverside Bikes](https://example.com/): Repairs & sales by the river.\n' +
        '- [About \\[us\\]](https://example.com/about/): Who runs the "workshop".\n',
    );
  });

  test('a page with no title is listed by its address', () => {
    put('bare/index.html', '<!doctype html><html><head><title></title><meta name="description" content="No title."></head><body></body></html>');
    writeFound(dir, undefined, '/');
    expect(read('llms.txt')).toContain('- [/bare/](/bare/): No title.');
  });

  test('with no address the links are paths, and with no name the heading is the home page’s title', () => {
    writeFound(dir, undefined, '/');
    expect(read('llms.txt')).toContain('# Riverside Bikes\n');
    expect(read('llms.txt')).toContain('- [About \\[us\\]](/about/): ');
  });

  test('an llms.txt the site has is left as it is', () => {
    put('llms.txt', '# Mine\n');
    expect(writeFound(dir, 'https://example.com', '/').llms).toBe(false);
    expect(read('llms.txt')).toBe('# Mine\n');
  });

  test('a page with no description is a link and nothing after it', () => {
    expect(llmsTxt('Shop', [{ url: '/', title: 'Home', description: '' }])).toBe('# Shop\n\n## Pages\n\n- [Home](/)\n');
  });
});

describe('the Markdown copy of each page', () => {
  const source = (body: string): string => `---\ntitle: T\ndescription: D\n---\n\n${body}`;
  const pages = ['content/index.mdoc', 'content/about.mdoc', 'content/guides/index.mdoc', 'content/draft.mdoc', 'content/thanks.mdoc', 'content/404.mdoc'];

  beforeEach(() => {
    put('content/index.mdoc', source('# Home\n\n{% button href="/about/" label="About us" /%}\n'));
    put('content/about.mdoc', source('# About\n\nWho we are.\n'));
    put('content/guides/index.mdoc', source('# Guides\n'));
    put('content/draft.mdoc', source('# Draft\n'));
    put('content/thanks.mdoc', source('# Thanks\n'));
    put('content/404.mdoc', source('# Not found\n'));
    put('dist/index.html', page);
    put('dist/about/index.html', page);
    put('dist/guides/index.html', page);
    put('dist/thanks/index.html', hidden);
    put('dist/404.html', page);
  });

  const out = (): string => path.join(dir, 'dist');

  test('sits next to the built page, and a block in it reads as Markdown', () => {
    expect(writeCopies(out(), dir, pages, registry)).toEqual(['index.md', 'about/index.md', 'guides/index.md']);
    expect(read('dist/index.md')).toBe('# Home\n\n[About us](/about/)\n');
    expect(read('dist/about/index.md')).toBe('# About\n\nWho we are.\n');
  });

  test('a page that wasn’t built, the 404 page and a page that says noindex get none', () => {
    writeCopies(out(), dir, pages, registry);
    for (const file of ['draft/index.md', 'thanks/index.md', '404.md', '404/index.md']) {
      expect(existsSync(path.join(out(), file)), file).toBe(false);
    }
  });

  test('a copy the site has is left as it is', () => {
    put('dist/about/index.md', 'Mine.\n');
    expect(writeCopies(out(), dir, pages, registry)).not.toContain('about/index.md');
    expect(read('dist/about/index.md')).toBe('Mine.\n');
  });

  test('llms.txt sends a reader to the copy, and llms-full.txt holds every copy under its page’s address', () => {
    writeCopies(out(), dir, pages, registry);
    writeFound(out(), 'https://example.com', '/', undefined, 'Shop');
    expect(read('dist/llms.txt')).toContain('](https://example.com/about/index.md)');
    expect(read('dist/llms-full.txt')).toBe(
      'Source: https://example.com/\n\n# Home\n\n[About us](/about/)\n\n---\n\n' +
        'Source: https://example.com/about/\n\n# About\n\nWho we are.\n\n---\n\n' +
        'Source: https://example.com/guides/\n\n# Guides\n',
    );
  });

  test('with no copies there is no llms-full.txt', () => {
    writeFound(out(), 'https://example.com', '/');
    expect(existsSync(path.join(out(), 'llms-full.txt'))).toBe(false);
    expect(llmsFull([])).toBe('');
  });
});

describe('the day a page last changed', () => {
  test('a page that says a day has it in the sitemap, and a page that says none has no lastmod', () => {
    const changed = new Map([['https://example.com/about/', '2026-08-01']]);
    expect(sitemap(['https://example.com/', 'https://example.com/about/'], changed)).toContain(
      '  <url><loc>https://example.com/</loc></url>\n  <url><loc>https://example.com/about/</loc><lastmod>2026-08-01</lastmod></url>',
    );
  });

  test('the day is the page’s `updated`, or else its `date`, as its data block holds them', () => {
    expect(changedOn('{"datePublished":"2026-07-10","dateModified":"2026-08-01"}')).toBe('2026-08-01');
    expect(changedOn('{"datePublished":"2026-07-10"}')).toBe('2026-07-10');
    expect(changedOn('<p>No data.</p>')).toBeUndefined();
  });
});
