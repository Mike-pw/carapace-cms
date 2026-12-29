import Markdoc from '@markdoc/markdoc';
import { describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { formatPage } from '../src/format.js';
import { shownPictures } from '../src/found.js';
import { toMarkdown } from '../src/markdown.js';
import { registry } from '../src/registry/index.js';
import { settingsFrom } from '../src/settings.js';

/**
 * A picture that adds nothing to the meaning: a line that holds the picture and nothing else, and ends
 * {% decorative=true %}. It is the one way a picture in the page goes without alt text, so a picture whose alt
 * text was forgotten still fails.
 */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one picture, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const said = (body: string): string[] =>
  checkPage(page(body), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error').map(({ message }) => message);

describe('a decorative picture, in the check', () => {
  test('a picture alone on its line passes with no alt text', () => {
    expect(said('![](./swirl.png){% decorative=true %}')).toEqual([]);
    expect(said('{% card %}\n![](./swirl.png){% decorative=true %}\n\n## Repairs\n\nWhile you wait.\n{% /card %}')).toEqual([]);
  });

  test('a picture with no alt text and no word still fails, and the fix names the word', () => {
    const found = checkPage(page('![](./swirl.png)'), 'content/index.mdoc', settingsFrom(), there);
    expect(found.map(({ message }) => message)).toEqual(['The image has no alt text.']);
    expect(found[0]?.fix).toContain('{% decorative=true %}');
    expect(said('![](./swirl.png){% decorative=false %}')).toEqual(['The image has no alt text.']);
  });

  test('alt text and the word together is refused', () => {
    expect(said('![A swirl](./swirl.png){% decorative=true %}')).toEqual(['A decorative picture has alt text.']);
  });

  test('a line with words in it is refused', () => {
    expect(said('Repairs ![](./swirl.png){% decorative=true %}')).toEqual([`'decorative' goes on a line that holds a picture and nothing else.`]);
    expect(said('Only words here.{% decorative=true %}')).toEqual([`'decorative' goes on a line that holds a picture and nothing else.`]);
  });

  test('a picture that is a link is refused, since the picture is all the link says', () => {
    expect(said('[![](./swirl.png)](/repairs/){% decorative=true %}')).toContain(`A picture that is a link can't be decorative.`);
  });

  test.each(['gallery', 'carousel', 'logos', 'figure'])('a picture in %s is refused', (tag) => {
    expect(said(`{% ${tag} %}\n![](./swirl.png){% decorative=true %}\n{% /${tag} %}`)).toContain(`A picture in '${tag}' can't be decorative.`);
  });
});

describe('a decorative picture, drawn and copied', () => {
  test('the word is not drawn, and the picture has an empty alt', () => {
    const config = { nodes: { paragraph: { ...Markdoc.nodes.paragraph, attributes: { decorative: { type: Boolean, render: false } } } } };
    const html = Markdoc.renderers.html(Markdoc.transform(Markdoc.parse('![](./swirl.png){% decorative=true %}'), config));
    expect(html).toBe('<article><p><img src="./swirl.png" alt=""></p></article>');
  });

  test('the Markdown copy leaves it out', () => {
    expect(toMarkdown(page('Before.\n\n![](./swirl.png){% decorative=true %}\n\nAfter.'), registry)).toBe('# A page\n\nBefore.\n\nAfter.\n');
  });

  test('the copy gives a picture the address the page shows it at, and its words alone when the page shows none', () => {
    const html = '<img data-src="/x/workshop.no.png" alt=""><picture><source srcset="/_astro/workshop.Ab12_x.avif 80w"><img src="/_astro/workshop.Ab12_y.webp" alt="Two people"></picture><img src="/_astro/my%20dog.Cd34.webp">';
    const shown = shownPictures(html);
    expect(shown('./workshop.png')).toBe('/_astro/workshop.Ab12_y.webp');
    expect(shown('../pictures/my dog.jpeg')).toBe('/_astro/my%20dog.Cd34.webp');
    expect(shown('./work.png')).toBeUndefined();
    const source = page('![Two people](./workshop.png) and ![A hill](./hill.jpg) and ![Far](https://example.com/far.png) and ![Own](/own.svg)\n\n```markdoc\n![alt](./file.jpg)\n```');
    expect(toMarkdown(source, registry, { forms: {}, picture: shown })).toBe(
      '# A page\n\n![Two people](/_astro/workshop.Ab12_y.webp) and A hill and ![Far](https://example.com/far.png) and ![Own](/own.svg)\n\n```markdoc\n![alt](./file.jpg)\n```\n',
    );
    // With no built page to ask, a picture stays as the source has it.
    expect(toMarkdown(page('![Two people](./workshop.png)'), registry)).toBe('# A page\n\n![Two people](./workshop.png)\n');
  });

  test('carapace format keeps the line as written', () => {
    const source = page('![](./swirl.png){% decorative=true %}');
    const result = formatPage(source);
    expect(['formatted', 'changed']).toContain(result.status);
    expect(result.status === 'changed' ? result.text : source).toContain('![](./swirl.png){% decorative=true %}');
  });
});
